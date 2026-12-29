// crypto.js — /crypto: pretend trading at real prices (2026-12-29, from the owner's film). One coin of the server = 1 PLN.
// Prices, the 7-day chart and the exchanges come from the public CoinGecko API (no key), kept in memory so a busy evening
// makes a few requests an hour. No price = no trade: nobody buys at a made-up rate.
// Member data `crypto = { BTC: 0.0021 }`. Buying is free, selling costs FEE_PERCENT.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { getEconomyData, setEconomyData } from '../../utils/economy.js';
import { httpJson, userError } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';
import { getEconomySettings, money } from '../economySettings.js';
import { withEconomyLock } from '../economyUpgrades.js';
import { GREEN, authorOf, clubEmbed, plNumber } from './look.js';
import { drawChart } from './chart.js';

export const COINS = Object.freeze([
  { id: 'BTC', api: 'bitcoin', name: 'Bitcoin' }, { id: 'ETH', api: 'ethereum', name: 'Ethereum' }, { id: 'LTC', api: 'litecoin', name: 'Litecoin' },
  { id: 'SOL', api: 'solana', name: 'Solana' }, { id: 'XRP', api: 'ripple', name: 'XRP' }, { id: 'DOGE', api: 'dogecoin', name: 'Dogecoin' },
]);
export const coinOf = (id) => COINS.find((coin) => coin.id === String(id ?? '').toUpperCase()) ?? null;
export const FEE_PERCENT = 1;
export const PRICE_MS = 2 * 60_000;
const SLOW_MS = 30 * 60_000;
const API = 'https://api.coingecko.com/api/v3';

/** Replaceable in tests. */
export const source = { get: (path) => httpJson(`${API}${path}`, { timeoutMs: 8000 }) };
const cache = new Map(); // path -> { at, value }
export const clearCryptoCache = () => cache.clear();

async function cached(path, maxAge, now = Date.now()) {
  const hit = cache.get(path);
  if (hit && now - hit.at < maxAge) return hit.value;
  try {
    const value = await source.get(path);
    cache.set(path, { at: now, value });
    return value;
  } catch (error) {
    logger.debug(`Crypto ${path}: ${error.message}`);
    // An old chart is fine; an old price only for a few minutes.
    return hit && now - hit.at < Math.max(maxAge * 5, 10 * 60_000) ? hit.value : null;
  }
}

/** { BTC: { usd, pln } } or null when the prices are not known. */
export async function getPrices(now = Date.now()) {
  const data = await cached(`/simple/price?ids=${COINS.map((coin) => coin.api).join(',')}&vs_currencies=usd,pln`, PRICE_MS, now);
  if (!data) return null;
  const prices = {};
  for (const coin of COINS) {
    const { usd, pln } = data[coin.api] ?? {};
    if (usd > 0 && pln > 0) prices[coin.id] = { usd, pln };
  }
  return Object.keys(prices).length ? prices : null;
}

const history = async (coin) => ((await cached(`/coins/${coin.api}/market_chart?vs_currency=usd&days=7`, SLOW_MS))?.prices ?? []).map(([at, value]) => ({ at, value }));
const exchanges = async (coin) => ((await cached(`/coins/${coin.api}/tickers?order=volume_desc`, SLOW_MS))?.tickers ?? [])
  .filter((ticker) => ticker.base === coin.id && ticker.target === 'USDT' && ticker.last > 0).slice(0, 5)
  .map((ticker) => `${ticker.market.name} (${coin.id}/USDT) - $${ticker.last.toLocaleString('en-US', { maximumFractionDigits: 4 })}`);

export const holding = (userData, id) => Math.max(0, Number(userData?.crypto?.[id]) || 0);
/** What the member's coins are worth now, or null when prices are not known. */
export function cryptoValue(userData, prices) {
  if (!prices) return null;
  return Math.floor(COINS.reduce((sum, coin) => sum + holding(userData, coin.id) * (prices[coin.id]?.pln ?? 0), 0));
}
export const cryptoLines = (userData, prices) => COINS.filter((coin) => holding(userData, coin.id) > 0)
  .map((coin) => `**${coin.id}** ${plNumber(holding(userData, coin.id), 8)}${prices?.[coin.id] ? ` (${plNumber(holding(userData, coin.id) * prices[coin.id].pln)})` : ''}`);

export async function cryptoView({ client, guildId, user, coinId = 'BTC', notice = '' }) {
  const coin = coinOf(coinId) ?? COINS[0];
  const settings = await getEconomySettings(guildId);
  const [prices, userData, chart, places] = await Promise.all([getPrices(), getEconomyData(client, guildId, user.id), history(coin), exchanges(coin)]);
  const price = prices?.[coin.id];
  if (!price) throw userError('Nie udało się pobrać kursów. Spróbuj ponownie za chwilę.');
  const own = holding(userData, coin.id);
  const picture = chart.length > 1 ? await drawChart(chart, { label: `${coin.id}/USD` }) : null;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`krypto:kup:${user.id}:${coin.id}`).setLabel('Kup').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`krypto:sprzedaj:${user.id}:${coin.id}`).setLabel('Sprzedaj').setStyle(ButtonStyle.Danger).setDisabled(own <= 0),
    new ButtonBuilder().setCustomId(`krypto:odswiez:${user.id}:${coin.id}`).setLabel('Odśwież').setStyle(ButtonStyle.Secondary),
  );
  const menu = new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`krypto:wybierz:${user.id}`)
    .addOptions(COINS.map((entry) => ({ label: `${entry.id} (${entry.name})`, value: entry.id, default: entry.id === coin.id }))));
  return {
    embeds: [clubEmbed({
      author: authorOf(user, `${user.username} • Panel transakcyjny`),
      title: `🪙 ${coin.name} (${coin.id})`,
      description: [notice, 'Użyj przycisków poniżej, aby otworzyć formularz kupna lub sprzedaży.'].filter(Boolean).join('\n\n'),
      color: GREEN,
      fields: [
        ['Kurs USD', `$${price.usd.toLocaleString('en-US', { maximumFractionDigits: 4 })}`], ['Kurs PLN', `${plNumber(price.pln)} PLN`], ['Cena w ekonomii', `${plNumber(price.pln)} ${settings.currency.symbol}`],
        ['Masz', `${plNumber(own, 8)} ${coin.id}`], ['Wartość pozycji', money(guildId, Math.floor(own * price.pln))], ['Portfel', money(guildId, userData.wallet || 0)],
        ['Zakres wykresu', '7d', false],
        places.length ? ['Top 5 giełd', places.map((line, index) => `**${index + 1}.** ${line}`).join('\n'), false] : null,
      ],
      image: picture ? 'attachment://wykres.png' : null,
      footer: `Kupno: bez prowizji • Sprzedaż: ${FEE_PERCENT}% prowizji`,
    })],
    components: [row, menu],
    files: picture ? [{ attachment: picture, name: 'wykres.png' }] : [],
  };
}

export const tradeForm = (action, coinId) => new ModalBuilder().setCustomId(`krypto:${action}:${coinId}`).setTitle(`${action === 'kup' ? 'Kup' : 'Sprzedaj'} ${coinId}`).addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('ile').setLabel(action === 'kup' ? 'Za ile klub coinsów? (albo "wszystko")' : 'Ile procent sprzedać? (1-100)').setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(true),
));

/** Buy for `text` coins of the server or sell `text` percent. Returns the line to show. */
export async function trade({ client, guildId, userId, action, coinId, text }) {
  const coin = coinOf(coinId);
  const prices = await getPrices();
  const price = coin && prices?.[coin.id]?.pln;
  if (!price) throw userError('Nie udało się pobrać kursów. Spróbuj ponownie za chwilę.');
  const all = /^(wszystko|all|max)$/i.test(text.trim());
  const amount = Number(text.replace(/[\s%]/g, '').replace(',', '.'));
  return withEconomyLock(guildId, userId, async () => {
    await getEconomySettings(guildId);
    const userData = await getEconomyData(client, guildId, userId);
    const own = holding(userData, coin.id);
    if (action === 'kup') {
      const spend = all ? Math.floor(userData.wallet || 0) : Math.floor(amount);
      if (!(spend >= 1)) throw userError('Wpisz, za ile klub coinsów kupujesz, na przykład `500`.');
      if (spend > (userData.wallet || 0)) throw userError(`Masz w portfelu tylko ${money(guildId, userData.wallet || 0)}.`);
      const bought = spend / price;
      userData.wallet -= spend;
      userData.crypto = { ...(userData.crypto ?? {}), [coin.id]: own + bought };
      await setEconomyData(client, guildId, userId, userData);
      return `✅ Kupiono **${plNumber(bought, 8)} ${coin.id}** za **${money(guildId, spend)}**.`;
    }
    const percent = all ? 100 : amount;
    if (own <= 0) throw userError(`Nie masz ${coin.id}.`);
    if (!(percent > 0 && percent <= 100)) throw userError('Wpisz procent od 1 do 100.');
    const sold = own * percent / 100;
    const gross = Math.floor(sold * price);
    const fee = Math.ceil(gross * FEE_PERCENT / 100);
    if (gross - fee < 1) throw userError('To za mało, żeby sprzedać. Wybierz większy procent.');
    const left = percent === 100 ? 0 : own - sold;
    const { [coin.id]: gone, ...rest } = userData.crypto ?? {};
    userData.crypto = left > 0 ? { ...rest, [coin.id]: left } : rest;
    userData.wallet = (Number(userData.wallet) || 0) + gross - fee;
    await setEconomyData(client, guildId, userId, userData);
    return `✅ Sprzedano **${plNumber(sold, 8)} ${coin.id}** za **${money(guildId, gross - fee)}** (prowizja ${money(guildId, fee)}).`;
  });
}

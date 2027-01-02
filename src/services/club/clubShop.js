// clubShop.js — /shop from the owner's film (2026-12-29): a few things with a number of pieces and a time, bought by typing
// "Kupuję". A piece comes back on the shelf when its time ends. Tools and items for the economy stay in /sklep.
// Ranks need their role: settings.clubShop.roles { business, rich, advisor } (set by the rebuild); an item without one is not shown.
// Store guild:{id}:club-shop = { taken: { [itemId]: count } }.

import { ActionRowBuilder, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { getEconomyData, setEconomyData } from '../../utils/economy.js';
import { guildStore, userError } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';
import { getEconomySettings, money, moneyPlain } from '../economySettings.js';
import { spendMoney, withEconomyLock } from '../economyUpgrades.js';
import { placeColorRoles } from './colorRoles.js';
import { PURPLE, clubEmbed, inTime } from './look.js';
import { endTempRoles, getTempRoles, saveTempRole, tempRoleOf } from './tempRoles.js';

export const BUY_WORD = 'kupuję';
const DAY = 86_400_000;
const FOREVER = 8_640_000_000_000_000; // the last moment a Date can hold
export const XP_ITEM_FACTOR = 1.5;
export const SHOP = Object.freeze([
  { id: 'kolor', name: 'Dostęp do własnego koloru nicku', days: 30, price: 10_000, stock: 100, text: 'Odblokowuje ustawianie własnego koloru nicku przez `/kolor` na 30 dni.' },
  { id: 'xp', name: 'Mnożnik XP x1.5', days: 3, price: 30_000, stock: 50, text: 'Zwiększa zdobywane XP o 50%.' },
  { id: 'business', name: 'Ranga Biznesmen', role: 'business', days: 7, price: 2_000, stock: 100, text: 'Dostęp do komendy `/autocollect`, która automatycznie odbiera dzienną nagrodę.' },
  { id: 'rich', name: 'Ranga Bogacz', role: 'rich', days: 14, price: 2_500, stock: 80, text: 'Zwiększony przychód z `/collect` o 20%.' },
  { id: 'advisor', name: 'Ranga Doradca', role: 'advisor', days: 10, price: 1_000, stock: 100, text: 'Zwiększony przychód z `/collect` o 10%.' },
]);
export const itemOf = (id) => SHOP.find((item) => item.id === id) ?? null;

const store = guildStore('club-shop', { taken: {} });
const leftOf = (data, item) => Math.max(0, item.stock - (Number(data.taken[item.id]) || 0));
const roleFor = (settings, guild, item) => (item.role ? guild.roles.cache.get(settings.clubShop?.roles?.[item.role]) ?? null : null);
const onSale = (settings, guild) => SHOP.filter((item) => !item.role || roleFor(settings, guild, item));
const days = (item) => `(na ${item.days} dni)`;

export async function shopView(guild) {
  const settings = await getEconomySettings(guild.id);
  const data = await store.get(guild.id);
  const items = onSale(settings, guild);
  return {
    embeds: [clubEmbed({
      title: '🏛️ SKLEP',
      description: [
        'Wybierz przedmiot z listy. Po wyborze wpisz `Kupuję` w oknie potwierdzenia.',
        ...items.map((item, index) => `**${index + 1}.**\n**${item.name}** ${days(item)}\n*${item.text}*\nCena: **${money(guild.id, item.price)}**\nIlość: **${leftOf(data, item)} szt.**`),
      ].join('\n\n'),
      color: PURPLE,
      footer: 'Sklep Klubisia • Potwierdzenie zakupu przez modal',
    })],
    components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('sklepik:wybierz').setPlaceholder('Wybierz przedmiot').addOptions(items.map((item) => ({
      label: `${item.name} ${days(item)}`, value: item.id, description: `${item.text.replace(/`/g, '').slice(0, 55)} • ${moneyPlain(guild.id, item.price)} • ${leftOf(data, item)} szt.`.slice(0, 100),
    }))))],
  };
}

export const buyForm = (item) => new ModalBuilder().setCustomId(`sklepik:kup:${item.id}`).setTitle(item.name.slice(0, 45)).addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('slowo').setLabel('Wpisz: Kupuję').setPlaceholder('Kupuję').setStyle(TextInputStyle.Short).setMaxLength(10).setRequired(true),
));

/** The typed confirmation: takes the money and gives the thing. A thing the member still has gets longer. */
export async function buyItem({ client, guild, member, itemId, word, now = Date.now() }) {
  const item = itemOf(itemId);
  const settings = await getEconomySettings(guild.id);
  const role = item && roleFor(settings, guild, item);
  if (!item || (item.role && !role)) throw userError('Tego przedmiotu nie ma już w sklepie.');
  if (String(word).trim().toLowerCase().replace('ę', 'e') !== BUY_WORD.replace('ę', 'e')) throw userError('Zakup anulowany. Trzeba wpisać `Kupuję`.');
  if (role && !role.editable) throw userError('Nie mogę nadać tej rangi. Powiedz administracji, żeby rola bota była wyżej.');
  return withEconomyLock(guild.id, member.id, async () => {
    const owned = await tempRoleOf(guild.id, member.id, item.id, now);
    if (!owned && leftOf(await store.get(guild.id), item) <= 0) throw userError('Wyprzedane! Sztuki wracają, gdy komuś skończy się czas.');
    const userData = await getEconomyData(client, guild.id, member.id);
    if (!spendMoney(userData, item.price)) throw userError(`**${item.name}** kosztuje ${money(guild.id, item.price)}, a tyle nie masz.`);
    const until = Math.max(now, owned?.until ?? 0) + item.days * DAY;
    // The rank first: if Discord refuses, nothing is paid.
    if (role) await member.roles.add(role, `Sklep: ${item.name}`);
    if (item.id === 'xp') userData.clubXpUntil = until;
    await setEconomyData(client, guild.id, member.id, userData);
    await saveTempRole(guild.id, { userId: member.id, item: item.id, until, roleId: role?.id ?? owned?.roleId ?? null, own: owned?.own ?? false });
    if (!owned) await store.update(guild.id, (data) => { data.taken[item.id] = (Number(data.taken[item.id]) || 0) + 1; });
    return { item, until, embed: clubEmbed({
      title: '✅ Kupione!',
      description: `**${item.name}** jest Twoje do ${inTime(until)}.${item.id === 'kolor' ? '\nNadano Ci dostęp do funkcji własnego koloru nicku. Ustaw go przez `/kolor`.' : ''}${item.id === 'business' ? '\nWłącz automat przez `/autocollect`.' : ''}`,
      fields: [['Cena', money(guild.id, item.price)], ['Nowe saldo', money(guild.id, userData.wallet)]],
      footer: 'Sklep Klubisia',
    }) };
  });
}

/** /kolor: a role only for this member in the picked colour, above every rank that is not staff, so the nick really shows it (colorRoles.js). */
export async function setNickColor({ guild, member, hex, now = Date.now() }) {
  const settings = await getEconomySettings(guild.id);
  // Boosters, supporters and the highest levels have it for as long as they hold the rank (`perk`).
  const perk = (settings.clubShop?.colorRoles ?? []).some((id) => member.roles.cache.has(id));
  const access = await tempRoleOf(guild.id, member.id, 'kolor', now) ?? (perk ? { userId: member.id, item: 'kolor', until: FOREVER, perk: true } : null);
  if (!access) throw userError('Najpierw kup dostęp do własnego koloru nicku w `/shop`. Boosterzy i Wspierający mają go za darmo.');
  const color = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim())?.[1];
  if (!color) throw userError('Podaj kolor w zapisie HEX, na przykład `#2ecc71`.');
  const own = access.own ? guild.roles.cache.get(access.roleId) : null;
  // Black means "no colour" for Discord, so the darkest possible one goes in.
  const look = { name: `🎨 ${member.displayName}`.slice(0, 100), colors: { primaryColor: `#${color === '000000' ? '000001' : color}` }, reason: 'Własny kolor nicku' };
  const role = own ? await own.edit(look) : await guild.roles.create({ ...look, permissions: [] });
  if (!member.roles.cache.has(role.id)) await member.roles.add(role, 'Własny kolor nicku');
  await saveTempRole(guild.id, { ...access, roleId: role.id, own: true });
  await placeColorRoles(guild, now);
  return { role, until: access.perk ? null : access.until };
}

/** Every minute: what has ended goes away and the piece is back on the shelf. */
export async function runClubShop(client, now = Date.now()) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const list = await getTempRoles(guild.id);
      if (!list.length) continue;
      const { clubShop } = await getEconomySettings(guild.id);
      for (const entry of list.filter((one) => one.perk)) {
        const holder = guild.members.cache.get(entry.userId);
        if (!holder || !(clubShop?.colorRoles ?? []).some((id) => holder.roles.cache.has(id))) await saveTempRole(guild.id, { ...entry, until: 0 });
      }
      await endTempRoles(guild, { now, onEnd: async (entry) => !entry.perk && store.update(guild.id, (data) => { data.taken[entry.item] = Math.max(0, (Number(data.taken[entry.item]) || 0) - 1); }) });
      await placeColorRoles(guild, now);
    } catch (error) {
      logger.warn(`Club shop of guild ${guild.id}: ${error.message}`);
    }
  }
}

/** Economy reset: every piece is back, every bought rank ends with the next check. */
export async function clearClubShop(guild) {
  for (const entry of await getTempRoles(guild.id)) await saveTempRole(guild.id, { ...entry, until: 0 });
}

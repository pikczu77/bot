// clubWork.js — /work of the club economy (`settings.workCode` on; the name is from the first version, which made people retype a code.
// The owner threw that out on 2026-12-29: "Totalnie bez sensu, że trzeba wpisać kod, żeby odebrać pieniądze"). One command, paid at once,
// in the look of the film. Break, tools, Career, Overtime, Stamina and Fortune work as before, because the shift itself is still
// workShift(). The tax goes nowhere: it only takes money out of the economy.

import { randomInt } from 'node:crypto';
import { workShift } from '../../commands/Economy/modules/work_shift.js';
import { getEconomyData, setEconomyData } from '../../utils/economy.js';
import { userError } from '../../utils/featureKit.js';
import { getEconomySettings, money } from '../economySettings.js';
import { withEconomyLock, staminaCooldown, workShiftsInARow } from '../economyUpgrades.js';
import { cooldownMs } from '../economySettings.js';
import { assertNotJailed } from '../economyJail.js';
import { progressEmbeds } from '../progress.js';
import { earningsPercent } from '../roleIncome.js';
import { addSeasonReward, noteSeasonGifts, seasonGiftText } from '../seasonalEvents.js';
import { formatDuration } from '../../utils/embeds.js';
import { GREEN, clubEmbed } from './look.js';

export const WORK_TAX_PERCENT = 8;
export const CLUB_JOBS = Object.freeze(['Drwal', 'Rybak', 'Górnik', 'Listonosz', 'Farmer', 'Budowniczy', 'Kowal', 'Montażysta', 'Strażnik Klubu', 'Łowca diamentów', 'Zbieracz jabłek', 'Hodowca pszczół']);

/** /work: checks the break, works, takes the tax and pays. */
export async function clubWork({ client, guildId, user, member = null, now = Date.now(), random = Math.random }) {
  return withEconomyLock(guildId, user.id, async () => {
    const settings = await getEconomySettings(guildId);
    const userData = await getEconomyData(client, guildId, user.id);
    assertNotJailed(userData, now, { settings, guildId });
    const readyAt = (Number(userData.lastWork) || 0) + staminaCooldown(userData, cooldownMs(settings.commands.work.cooldownMinutes));
    const streak = Number.isInteger(userData.workStreak) ? userData.workStreak : 1;
    if (now < readyAt && streak >= workShiftsInARow(userData) && !(userData.inventory?.extra_work > 0)) {
      throw userError(`Odpocznij chwilę. Do pracy wrócisz za **${formatDuration(readyAt - now)}**.`);
    }
    const job = CLUB_JOBS[randomInt(CLUB_JOBS.length)];
    const result = workShift({ settings, userData, job: { id: 'klub', ...settings.commands.work }, guildId, now, random });
    const percent = earningsPercent(settings, member);
    const more = Math.floor(result.earned * (percent - 100) / 100);
    result.earned += more;
    userData.wallet += more;
    const tax = Math.floor(result.earned * WORK_TAX_PERCENT / 100);
    userData.wallet -= tax;
    const gifts = await addSeasonReward(guildId, userData, 'job');
    await setEconomyData(client, guildId, user.id, userData);
    await noteSeasonGifts(guildId, user.id, gifts);
    const bonus = [percent > 100 ? `Bonus rangi: **${percent / 100}x**` : '', result.extras.trim(), gifts.length ? seasonGiftText(gifts) : ''].filter(Boolean).join('\n');
    return {
      embeds: [clubEmbed({
        title: '✅ Praca ukończona!',
        description: `Wykonana praca: **${job}**${bonus ? `\n${bonus}` : ''}`,
        color: GREEN,
        fields: [
          ['Wypłata', money(guildId, result.earned)], ['Podatek', money(guildId, tax)], ['Na rękę', money(guildId, result.earned - tax)],
          ['Nowe saldo', money(guildId, userData.wallet)], result.nextAt ? ['Następna praca', `<t:${Math.floor(result.nextAt / 1000)}:R>`] : ['Następna praca', 'już teraz'],
        ],
      }), ...progressEmbeds(result.progress, guildId)],
      components: [],
      earned: result.earned,
      tax,
    };
  });
}

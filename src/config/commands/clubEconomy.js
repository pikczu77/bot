// clubEconomy.js — which commands exist (2026-12-29, owner: "pełna ekonomia ma być zrobiona identycznie. Bo mamy jakieś paczki i
// to wywalić w ogóle ... troszeczkę to rozpierdol zrobiło i nie wiadomo o co chodzi").
//
// The economy has only what the owner's film shows. The commands below are not registered on Discord, do not answer to the
// prefix, are not in the help and Klubiś does not mention them. Their code and tests stay, so one line here brings one back.

export const RETIRED_COMMANDS = new Set([
  'balans', 'hajs', 'topkasa', 'ruletka', // the same as /saldo, /topka, /roulette
  'bank', 'beg', 'booster', 'boosty', 'crime', 'daily', 'ekwipunek', 'eq', 'event', 'fish', 'gamble', 'index', 'klub', 'misje', 'nagraj', 'napad',
  'nieruchomosci', 'osiagniecia', 'paczka', 'pojedynek', 'polacz', 'pozwij', 'prestiz', 'profil', 'przypomnienia', 'rob', 'sklep', 'slots', 'slut',
  'ulepszenia', 'wisielec', 'wymiana',
]);

export const isRetired = (name) => RETIRED_COMMANDS.has(String(name ?? '').toLowerCase());

const MENTION_RE = new RegExp(`(^|[\\s\`(])/(${[...RETIRED_COMMANDS].join('|')})(?![\\p{L}\\d_-])`, 'u');
/** True for a text that sends people to a command that is gone. */
export const mentionsRetired = (text) => MENTION_RE.test(String(text ?? ''));

/** The economy of the film runs on this server (set by /bot przebuduj): no missions, badges, packs or holiday money. */
export const isClubEconomy = (settings) => settings?.workCode === true;

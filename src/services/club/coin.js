// coin.js — the picture of the "klub coins" (2026-12-29, owner sent the picture). It is an emoji of the bot itself (application
// emoji), so it takes no emoji slot of the server and works in every message the bot sends. Buttons, menus and forms cannot
// show it inside text: use moneyPlain() there.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const COIN_NAME = 'klubcoin';
const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/emoji/klubcoin.png');

/** "<:klubcoin:123>", made once. */
export async function ensureCoin(client) {
  const emojis = await client.application.emojis.fetch();
  const found = [...emojis.values()].find((emoji) => emoji.name === COIN_NAME) ?? await client.application.emojis.create({ attachment: FILE, name: COIN_NAME });
  return `<:${COIN_NAME}:${found.id}>`;
}

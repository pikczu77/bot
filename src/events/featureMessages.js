import { Events } from 'discord.js';
import { getCommandPrefix } from '../config/bot.js';
import { runAutomod } from '../services/automodService.js';
import { handleWhitelistMessage } from '../services/minecraftWhitelist.js';
import { handleConsoleMessage } from '../services/minecraftConsole.js';
import { noteQuizActivity } from '../services/quiz.js';
import { handleChatBridgeMessage } from '../services/minecraftChat.js';
import { handleMediaMessage } from '../services/mediaChannels.js';
import { handleChatMessage } from '../services/chatEngagement.js';
import { handleSeasonMessage } from '../services/seasonalEvents.js';
import { BOOST_MESSAGE_TYPES, handleBoostMessage } from '../services/serverBoost.js';
import { bumpSticky, handleTagMessage } from '../services/tagService.js';
import { handleKlubisMessage } from '../services/klubis.js';
import { noteMessage } from '../services/activity.js';
import { noteChallengeMessage } from '../services/challenge.js';
import { handleGifMessage } from '../services/club/gifs.js';
import { handleTrapMessage } from '../services/club/trap.js';
import { getGuildConfig } from '../services/config/guildConfig.js';
import { logger } from '../utils/logger.js';

// Automod first (a removed message gets no reply), then tags/auto-responders,
// then sticky messages.
export default {
  name: Events.MessageCreate,
  async execute(message, client) {
    // The system message "X boosted the server": nothing else here is meant for it.
    if (message.guild && BOOST_MESSAGE_TYPES.has(message.type)) {
      await handleBoostMessage(message).catch((error) => logger.warn(`Boost message failed: ${error.message}`));
      return;
    }
    if (!message.guild || message.author?.bot) {
      // Keep stickies at the bottom even after bot messages (but never after our own sticky).
      if (message.guild && message.author?.id !== client.user.id) {
        await bumpSticky(message).catch(() => {});
      }
      return;
    }

    try {
      if (await handleTrapMessage(message)) return;
      if (await runAutomod(message)) return;
      noteQuizActivity(message);
      const guildConfig = await getGuildConfig(client, message.guild.id);
      const prefix = guildConfig?.prefix || getCommandPrefix();
      // The activity ranking and the hourly challenge; commands do not count.
      if (!message.content?.startsWith(prefix) && await noteMessage(message)) {
        await noteChallengeMessage(message).catch((error) => logger.warn(`Challenge failed: ${error.message}`));
      }
      // The Minecraft nick, console and chat channels handle every message themselves.
      if (await handleWhitelistMessage(message)) return;
      if (await handleConsoleMessage(message)) return;
      if (await handleChatBridgeMessage(message)) return;
      // The GIF archive puts every GIF up again as its own message.
      if (await handleGifMessage(message)) return;
      // Picture channels (fan art): reactions under pictures, other messages are deleted.
      if (await handleMediaMessage(message)) return;
      // Holiday events (Halloween, Christmas, Easter): currency for every message (never stops the other handlers).
      await handleSeasonMessage(message).catch((error) => logger.warn(`Holiday event currency failed: ${error.message}`));
      // Main chat: activity for drops and the Dead Chat ping, catching a drop.
      if (await handleChatMessage(message)) return;

      // Answers taught in the panel first, then Klubiś's own (services/klubis.js).
      if (!await handleTagMessage(message, prefix)) await handleKlubisMessage(message, { prefix });
      await bumpSticky(message);
    } catch (error) {
      logger.error('Error in feature message handler:', error);
    }
  },
};

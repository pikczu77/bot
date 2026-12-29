import { Events, PermissionFlagsBits } from 'discord.js';
import { getGuildConfig } from '../services/config/guildConfig.js';
import { getWelcomeConfig } from '../utils/database.js';
import { buildGreetingMessage } from '../utils/welcome.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { getServerCounters, updateCounter } from '../services/serverstatsService.js';
import { setBirthday as dbSetBirthday } from '../utils/database.js';
import { logger } from '../utils/logger.js';
import { resolveMemberJoin } from '../services/inviteService.js';
import { autoRoleDelayFor, autoRolesFor, getAutoRoleSettings } from '../services/autoRoleService.js';
import { restoreMember } from '../services/memberMemory.js';
import { restoreOg } from '../services/serverRebuild.js';
import { t } from '../i18n/index.js';

export default {
  name: Events.GuildMemberAdd,
  once: false,
  
  async execute(member) {
    try {
        const { guild, user } = member;
        
        const config = await getGuildConfig(member.client, guild.id);
        
        const welcomeConfig = await getWelcomeConfig(member.client, guild.id);
        
        const welcomeChannelId = welcomeConfig?.channelId;

        if (welcomeConfig?.enabled && welcomeChannelId) {
            const channel = guild.channels.cache.get(welcomeChannelId);
            const me = guild.members.me;
            const permissions = channel?.isTextBased?.() && me ? channel.permissionsFor(me) : null;
            // Skip only the welcome message if permissions are missing; the rest of the
            // join pipeline (auto-role, verification, logging, counters) must still run.
            if (permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
                // Who invited them (shared with the invite log, detected once per join).
                const invite = await resolveMemberJoin(member).catch(() => null);

                await channel.send(buildGreetingMessage('welcome', welcomeConfig, {
                    user,
                    guild,
                    member,
                    invite,
                    canEmbed: permissions.has(PermissionFlagsBits.EmbedLinks)
                }));
            }
        }
        
        const autoRoles = getAutoRoleSettings(welcomeConfig ?? {});
        const autoRoleIds = autoRolesFor(autoRoles, member);

        if (autoRoleIds.length > 0) {
            const delay = autoRoleDelayFor(autoRoles, member);
            const assignAutoRoles = async () => {
                for (const roleId of autoRoleIds) {
                    const role = guild.roles.cache.get(roleId);
                    if (role) {
                        await assignRoleSafely(member, role);
                    }
                }
            };

            if (delay > 0) {
                const timeout = setTimeout(assignAutoRoles, delay * 1000);
                if (typeof timeout.unref === 'function') {
                    timeout.unref();
                }
            } else {
                await assignAutoRoles();
            }
        }
        
        // Somebody who was here before finds their roles and nick again.
        await restoreMember(member).catch((error) => logger.warn(`Roles of ${user.id} not given back: ${error.message}`));
        // An OG who left before the roles were remembered.
        await restoreOg(member).catch((error) => logger.debug(`OG not restored for ${user.id}: ${error.message}`));

        if (config?.verification?.enabled || config?.verification?.autoVerify?.enabled) {
            await handleVerification(member, guild, config.verification, member.client);
        }

        try {
            await logEvent({
                client: member.client,
                guildId: guild.id,
                eventType: EVENT_TYPES.MEMBER_JOIN,
                data: {
                    title: t('User joined'),
                    lines: [
                        t`**User:** ${user.toString()} (${user.displayName !== user.username ? `@${user.displayName}` : user.tag})`,
                        t`**ID:** \`${user.id}\``,
                        t`**Created:** <t:${Math.floor(user.createdTimestamp / 1000)}:R>`,
                        t`**Members:** ${guild.memberCount}`,
                    ],
                    quoted: false,
                    thumbnail: user.displayAvatarURL({ dynamic: true }),
                    userId: user.id,
                }
            });
        } catch (error) {
            logger.debug('Error logging member join:', error);
        }

        try {
            const counters = await getServerCounters(member.client, guild.id);
            for (const counter of counters) {
                if (counter && counter.type && counter.channelId && counter.enabled !== false) {
                    await updateCounter(member.client, guild, counter);
                }
            }
        } catch (error) {
            logger.debug('Error updating counters on member join:', error);
        }

        try {
            const backupKey = `guild:${guild.id}:birthdays:left`;
            const backup = (await member.client.db.get(backupKey)) || {};
            if (backup[user.id]) {
                const { month, day } = backup[user.id];
                await dbSetBirthday(member.client, guild.id, user.id, month, day);
                delete backup[user.id];
                await member.client.db.set(backupKey, backup);
                logger.debug(`Birthday restored for user ${user.id} in guild ${guild.id}`);
            }
        } catch (error) {
            logger.debug('Error restoring birthday on member join:', error);
        }
        
    } catch (error) {
        logger.error('Error in guildMemberAdd event:', error);
    }
  }
};

async function handleVerification(member, guild, verificationConfig, client) {
    const { autoVerifyOnJoin } = await import('../services/verificationService.js');
    
    try {
        const result = await autoVerifyOnJoin(client, guild, member, verificationConfig);
        
        if (result.autoVerified) {
            logger.info('User auto-verified on join', {
                guildId: guild.id,
                userId: member.id,
                userTag: member.user.tag,
                roleName: result.roleName,
                criteria: result.criteria
            });
        } else {
            logger.debug('User not auto-verified on join', {
                guildId: guild.id,
                userId: member.id,
                reason: result.reason
            });
        }

    } catch (error) {
        logger.error('Error in auto-verification for member', {
            guildId: guild.id,
            userId: member.id,
            userTag: member.user.tag,
            error: error.message
        });
    }
}

async function assignRoleSafely(member, role) {
    try {
        await member.roles.add(role);
    } catch (error) {
        logger.warn(`Failed to assign role ${role.id} to member ${member.id}:`, error);
    }
}
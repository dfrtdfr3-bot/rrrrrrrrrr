/**
 * ExtraXiters Discord Bot (long-running worker for Render / Railway / Fly.io)
 * --------------------------------------------------------------------------
 *
 * ⚠️  This is the OPTIONAL long-running part of the system.
 * The website + OAuth API + role-assignment API + cron auto-purge all live
 * on Vercel (see ../extraxiters-vercel/). This bot is ONLY needed if you
 * want the in-Discord slash commands (/sync-all, /purge-expired, /check-user)
 * and the 5-minute auto-purge loop.
 *
 * Vercel cannot host this because it needs a persistent WebSocket connection
 * to Discord's gateway.
 *
 * What this bot does:
 *   1) Slash commands for admins: /sync-all, /purge-expired, /check-user
 *   2) Auto-purge of expired roles (polls Firebase every 5 minutes — more
 *      responsive than the daily Vercel Cron)
 *   3) KeepAlive self-ping (prevents Render free tier from sleeping)
 *   4) Optional: backup HTTP endpoints for /assign-role and /remove-role
 *      (the website talks to Vercel; these are just for redundancy)
 *
 * Required environment variables (set in Render dashboard or .env):
 *   BOT_TOKEN            Discord bot token
 *   CLIENT_ID            Discord application (client) ID
 *   CLIENT_SECRET        Discord OAuth2 client secret
 *   GUILD_ID             Discord server (guild) ID
 *   REDIRECT_URI         OAuth2 callback URL on VERCEL (https://YOUR-PROJECT.vercel.app/api/auth/discord/callback)
 *   WEBSITE_URL          Website base URL on VERCEL (https://YOUR-PROJECT.vercel.app)
 *   FIREBASE_DB_URL      Firebase Realtime DB URL
 *   FIREBASE_DB_SECRET   Firebase Database Secret (Project Settings → Database → Secret)
 *
 * Optional:
 *   LOG_CHANNEL_ID                Channel ID for logs (if not set, logs go to console only)
 *   PORT                          HTTP port (defaults to 3000, Render auto-injects this)
 *   KEEPALIVE_ENABLED             'false' to disable self-ping (default: enabled)
 *   KEEPALIVE_INTERVAL_MINUTES    Self-ping interval (default: 4)
 */

const express = require('express');
const { Client, GatewayIntentBits, SlashCommandBuilder, REST, Routes } = require('discord.js');
const axios = require('axios');
const { keepAliveLoop } = require('./keepalive');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const BOT_TOKEN          = process.env.BOT_TOKEN;
const CLIENT_ID          = process.env.CLIENT_ID;
const GUILD_ID           = process.env.GUILD_ID;
const WEBSITE_URL        = process.env.WEBSITE_URL || 'https://extraxiters.vercel.app';
const FIREBASE_DB_URL    = (process.env.FIREBASE_DB_URL || 'https://extraxiters-42bcb-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/$/, '');
const FIREBASE_DB_SECRET = process.env.FIREBASE_DB_SECRET;
const LOG_CHANNEL_ID     = process.env.LOG_CHANNEL_ID || null;
const PORT               = process.env.PORT || 3000;
const KEEPALIVE_ENABLED  = process.env.KEEPALIVE_ENABLED !== 'false'; // default: enabled

// Validate required env vars
const requiredVars = { BOT_TOKEN, CLIENT_ID, CLIENT_SECRET, GUILD_ID, REDIRECT_URI, FIREBASE_DB_SECRET };
const missing = Object.entries(requiredVars).filter(([k, v]) => !v).map(([k]) => k);
if (missing.length > 0) {
    console.error('[FATAL] Missing required environment variables:', missing.join(', '));
    console.error('Set them in Replit Secrets (lock icon on the left sidebar).');
    process.exit(1);
}

// ---------------------------------------------------------------------------
// Product ID -> Discord Role ID mapping
// ---------------------------------------------------------------------------
const PRODUCT_ROLES = {
    '1': '1463149331375984714', // InternalMax OB54
    '2': '1455818169313787985', // ByPass Emulator
    '3': '1455818167833067541', // AimLag
    '4': '1455818165522006158'  // Custom Panel / Optimization PC
};

// Reverse mapping: roleId -> productId (for lookups)
const ROLE_TO_PRODUCT = Object.fromEntries(
    Object.entries(PRODUCT_ROLES).map(([pid, rid]) => [rid, pid])
);

// ---------------------------------------------------------------------------
// Discord client setup
// ---------------------------------------------------------------------------
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers
    ]
});

client.once('ready', () => {
    console.log(`[DISCORD] Bot logged in as ${client.user.tag}`);
    console.log(`[DISCORD] Serving guild: ${GUILD_ID}`);
    registerSlashCommands();

    // Start auto-purge loop
    setInterval(autoPurgeExpiredRoles, 5 * 60 * 1000); // every 5 minutes
    // Run once at startup after 10s (let things settle)
    setTimeout(autoPurgeExpiredRoles, 10000);
});

client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    // Only allow admins (Manage Roles permission) to use these commands
    const member = interaction.member;
    if (!member || !member.permissions.has('ManageRoles')) {
        return interaction.reply({ content: 'You do not have permission to use this command.', ephemeral: true });
    }

    if (interaction.commandName === 'sync-all') {
        await interaction.deferReply({ ephemeral: true });
        const result = await syncAllRoles();
        return interaction.editReply(`Sync complete: ${result.success} success, ${result.fail} failed (out of ${result.total}).`);
    }

    if (interaction.commandName === 'purge-expired') {
        await interaction.deferReply({ ephemeral: true });
        const result = await purgeExpiredRoles();
        return interaction.editReply(`Purge complete: ${result.purged} purged, ${result.failed} failed (out of ${result.expired} expired).`);
    }

    if (interaction.commandName === 'check-user') {
        const discordId = interaction.options.getString('discord_id');
        const userInfo = await checkUserRoles(discordId);
        return interaction.reply({ content: userInfo, ephemeral: true });
    }
});

// ---------------------------------------------------------------------------
// Logging helper
// ---------------------------------------------------------------------------
async function logEvent(message, color = 0xff0033) {
    console.log(`[LOG] ${message}`);
    if (!LOG_CHANNEL_ID) return;
    try {
        const channel = await client.channels.fetch(LOG_CHANNEL_ID);
        if (!channel) return;
        const { EmbedBuilder } = require('discord.js');
        const embed = new EmbedBuilder()
            .setDescription(message)
            .setColor(color)
            .setTimestamp();
        await channel.send({ embeds: [embed] });
    } catch (err) {
        console.error('[LOG] Failed to send to log channel:', err.message);
    }
}

// ---------------------------------------------------------------------------
// Firebase REST API helpers
// ---------------------------------------------------------------------------
async function fbGet(path) {
    const url = `${FIREBASE_DB_URL}/${path}.json?auth=${FIREBASE_DB_SECRET}`;
    const res = await axios.get(url);
    return res.data;
}

async function fbRemove(path) {
    const url = `${FIREBASE_DB_URL}/${path}.json?auth=${FIREBASE_DB_SECRET}`;
    await axios.delete(url);
}

async function fbUpdate(path, data) {
    const url = `${FIREBASE_DB_URL}/${path}.json?auth=${FIREBASE_DB_SECRET}`;
    await axios.patch(url, data);
}

// ---------------------------------------------------------------------------
// Discord role management
// ---------------------------------------------------------------------------
async function assignRoleToUser(discordId, productId) {
    const roleId = PRODUCT_ROLES[String(productId)];
    if (!roleId) {
        return { success: false, error: `No role mapping for productId ${productId}` };
    }

    try {
        const guild = await client.guilds.fetch(GUILD_ID);
        if (!guild) {
            return { success: false, error: 'Guild not found' };
        }

        let member;
        try {
            member = await guild.members.fetch(discordId);
        } catch (e) {
            return { success: false, error: `User ${discordId} is not a member of the guild. They may need to join the server first.` };
        }

        if (member.roles.cache.has(roleId)) {
            return { success: true, message: 'User already has this role', alreadyAssigned: true };
        }

        await member.roles.add(roleId);
        return { success: true, message: `Role ${roleId} assigned to ${discordId}` };
    } catch (err) {
        console.error('[ASSIGN] Error:', err.message);
        return { success: false, error: err.message };
    }
}

async function removeRoleFromUser(discordId, productId) {
    const roleId = PRODUCT_ROLES[String(productId)];
    if (!roleId) {
        return { success: false, error: `No role mapping for productId ${productId}` };
    }

    try {
        const guild = await client.guilds.fetch(GUILD_ID);
        if (!guild) {
            return { success: false, error: 'Guild not found' };
        }

        let member;
        try {
            member = await guild.members.fetch(discordId);
        } catch (e) {
            // User left the server - nothing to remove
            return { success: true, message: 'User is no longer in the guild - role already gone' };
        }

        if (!member.roles.cache.has(roleId)) {
            return { success: true, message: 'User did not have this role', alreadyRemoved: true };
        }

        await member.roles.remove(roleId);
        return { success: true, message: `Role ${roleId} removed from ${discordId}` };
    } catch (err) {
        console.error('[REMOVE] Error:', err.message);
        return { success: false, error: err.message };
    }
}

// ---------------------------------------------------------------------------
// Auto-purge expired roles
// ---------------------------------------------------------------------------
async function autoPurgeExpiredRoles() {
    try {
        const data = await fbGet('discordRoles');
        if (!data) return;

        const now = Date.now();
        let purged = 0;
        let failed = 0;
        let totalExpired = 0;

        for (const [discordId, records] of Object.entries(data)) {
            if (!records || typeof records !== 'object') continue;
            for (const [recKey, rec] of Object.entries(records)) {
                if (rec && rec.expiresAt && (rec.expiresAt - now) <= 0) {
                    totalExpired++;
                    try {
                        // Remove role from Discord
                        await removeRoleFromUser(discordId, rec.productId);
                        // Remove record from Firebase
                        await fbRemove(`discordRoles/${discordId}/${recKey}`);
                        purged++;
                        await logEvent(`🗑️ Auto-purged expired role for <@${discordId}> (${rec.productName || rec.productId})`, 0xef4444);
                    } catch (err) {
                        failed++;
                        console.error('[AUTO-PURGE] Error purging', discordId, recKey, err.message);
                    }
                }
            }
        }

        if (totalExpired > 0) {
            console.log(`[AUTO-PURGE] Purged ${purged}/${totalExpired} expired roles (${failed} failed)`);
        }
    } catch (err) {
        console.error('[AUTO-PURGE] Error:', err.message);
    }
}

// ---------------------------------------------------------------------------
// Sync all roles (re-assign every active role in Firebase)
// ---------------------------------------------------------------------------
async function syncAllRoles() {
    let total = 0, success = 0, fail = 0;
    try {
        const data = await fbGet('discordRoles');
        if (!data) return { total: 0, success: 0, fail: 0 };

        const now = Date.now();
        for (const [discordId, records] of Object.entries(data)) {
            if (!records || typeof records !== 'object') continue;
            for (const [recKey, rec] of Object.entries(records)) {
                // Skip expired - they'll be purged separately
                if (rec.expiresAt && (rec.expiresAt - now) <= 0) continue;
                total++;
                const result = await assignRoleToUser(discordId, rec.productId);
                if (result.success) {
                    success++;
                    // Update lastSyncedAt
                    await fbUpdate(`discordRoles/${discordId}/${recKey}`, { lastSyncedAt: now });
                } else {
                    fail++;
                }
            }
        }
        await logEvent(`🔄 Sync-all completed: ${success}/${total} roles synced (${fail} failed)`, 0x22c55e);
    } catch (err) {
        console.error('[SYNC-ALL] Error:', err.message);
    }
    return { total, success, fail };
}

// ---------------------------------------------------------------------------
// Manual purge expired
// ---------------------------------------------------------------------------
async function purgeExpiredRoles() {
    let expired = 0, purged = 0, failed = 0;
    try {
        const data = await fbGet('discordRoles');
        if (!data) return { expired: 0, purged: 0, failed: 0 };

        const now = Date.now();
        for (const [discordId, records] of Object.entries(data)) {
            if (!records || typeof records !== 'object') continue;
            for (const [recKey, rec] of Object.entries(records)) {
                if (rec && rec.expiresAt && (rec.expiresAt - now) <= 0) {
                    expired++;
                    try {
                        await removeRoleFromUser(discordId, rec.productId);
                        await fbRemove(`discordRoles/${discordId}/${recKey}`);
                        purged++;
                    } catch (err) {
                        failed++;
                    }
                }
            }
        }
        await logEvent(`🧹 Manual purge: ${purged}/${expired} expired roles removed (${failed} failed)`, 0xf59e0b);
    } catch (err) {
        console.error('[PURGE] Error:', err.message);
    }
    return { expired, purged, failed };
}

// ---------------------------------------------------------------------------
// Check user roles
// ---------------------------------------------------------------------------
async function checkUserRoles(discordId) {
    try {
        const data = await fbGet(`discordRoles/${discordId}`);
        if (!data) {
            return `No Discord role records found for <@${discordId}> (${discordId}).`;
        }

        const now = Date.now();
        const lines = [`**Roles for <@${discordId}>:**`];
        for (const [recKey, rec] of Object.entries(data)) {
            let status = 'Unknown';
            if (rec.expiresAt) {
                const remainingMs = rec.expiresAt - now;
                if (remainingMs <= 0) status = '🔴 Expired';
                else {
                    const days = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
                    status = `🟢 Active (${days}d left)`;
                }
            } else {
                status = '♾️ Lifetime';
            }
            lines.push(`• **${rec.productName || rec.productId}** — ${status} (duration: ${rec.duration || 'unknown'})`);
        }
        return lines.join('\n');
    } catch (err) {
        return `Error fetching user data: ${err.message}`;
    }
}

// ---------------------------------------------------------------------------
// Slash command registration
// ---------------------------------------------------------------------------
async function registerSlashCommands() {
    const commands = [
        new SlashCommandBuilder()
            .setName('sync-all')
            .setDescription('Re-sync all active Discord roles from Firebase'),
        new SlashCommandBuilder()
            .setName('purge-expired')
            .setDescription('Manually purge all expired Discord roles'),
        new SlashCommandBuilder()
            .setName('check-user')
            .setDescription('Check Discord roles for a user')
            .addStringOption(opt =>
                opt.setName('discord_id')
                    .setDescription('The Discord user ID to check')
                    .setRequired(true))
    ].map(cmd => cmd.toJSON());

    try {
        const rest = new REST({ version: '10' }).setToken(BOT_TOKEN);
        await rest.put(
            Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
            { body: commands }
        );
        console.log('[SLASH] Registered guild slash commands');
    } catch (err) {
        console.error('[SLASH] Failed to register commands:', err.message);
    }
}

// ---------------------------------------------------------------------------
// Express HTTP server
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json());

// Trust Replit proxy (so req.protocol is https)
app.set('trust proxy', true);

// ---- Health check (for Uptime Robot) ----
app.get('/', (req, res) => {
    res.json({
        status: 'ok',
        bot: client.user ? client.user.tag : 'not-logged-in',
        uptime: process.uptime(),
        guild: GUILD_ID,
        timestamp: Date.now()
    });
});

app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() });
});

// Public health endpoints only. Role operations are intentionally not exposed over HTTP.
// ---- 404 fallback ----
app.use((req, res) => {
    res.status(404).json({ error: 'Not found', path: req.path });
});

// ---------------------------------------------------------------------------
// Start everything
// ---------------------------------------------------------------------------
client.login(BOT_TOKEN).catch(err => {
    console.error('[FATAL] Discord login failed:', err.message);
    process.exit(1);
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`[HTTP] Server listening on port ${PORT}`);
    console.log(`[HTTP] Website URL: ${WEBSITE_URL}`);

    // Start KeepAlive (self-ping) - prevents Replit from sleeping
    // Disabled automatically when running locally (no Replit URL detected)
    if (KEEPALIVE_ENABLED) {
        keepAliveLoop();
    } else {
        console.log('[KEEPALIVE] Disabled by KEEPALIVE_ENABLED=false');
    }
});

// Keep alive
process.on('unhandledRejection', (err) => {
    console.error('[UNHANDLED]', err);
});

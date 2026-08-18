/**
 * KeepAlive Module
 * ----------------
 * Self-pings the bot's own /health endpoint at regular intervals to prevent
 * the hosting platform (Render free tier, etc.) from going to sleep.
 *
 * Supports:
 *   - Render:    RENDER_EXTERNAL_URL env var (auto-injected by Render)
 *   - Replit:    REPL_SLUG + REPL_OWNER, or REPLIT_DEV_URL
 *   - Custom:    PUBLIC_URL env var (set manually)
 *   - Local:     skipped (no public URL detected)
 *
 * Set KEEPALIVE_ENABLED=false to disable (recommended for local dev).
 */

const http = require('http');
const https = require('https');

function getPublicUrl() {
    // 1) Render auto-injects RENDER_EXTERNAL_URL
    if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL;

    // 2) Generic PUBLIC_URL override (any platform)
    if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL;

    // 3) Replit
    if (process.env.REPLIT_DEV_URL) return process.env.REPLIT_DEV_URL;
    if (process.env.REPL_SLUG && process.env.REPL_OWNER) {
        return `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
    }
    if (process.env.REPLIT_URL) return process.env.REPLIT_URL;

    // 4) Railway auto-injects RAILWAY_PUBLIC_DOMAIN (without protocol)
    if (process.env.RAILWAY_PUBLIC_DOMAIN) {
        return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
    }

    // 5) Koyeb auto-injects KOYEB_PUBLIC_DOMAIN
    if (process.env.KOYEB_PUBLIC_DOMAIN) {
        return `https://${process.env.KOYEB_PUBLIC_DOMAIN}`;
    }

    return null;
}

function ping(url) {
    return new Promise((resolve) => {
        const client = url.startsWith('https') ? https : http;
        const start = Date.now();
        const req = client.get(url, (res) => {
            let body = '';
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => {
                resolve({
                    success: res.statusCode === 200,
                    statusCode: res.statusCode,
                    durationMs: Date.now() - start,
                    body: body.slice(0, 200)
                });
            });
        });
        req.on('error', (err) => {
            resolve({ success: false, error: err.message });
        });
        req.setTimeout(10000, () => {
            req.destroy();
            resolve({ success: false, error: 'timeout' });
        });
    });
}

let pingCount = 0;
let failCount = 0;

async function keepAliveLoop() {
    const publicUrl = getPublicUrl();
    if (!publicUrl) {
        console.log('[KEEPALIVE] No public URL detected - skipping (normal for local dev)');
        return null;
    }

    const intervalMin = parseInt(process.env.KEEPALIVE_INTERVAL_MINUTES || '4', 10);
    const intervalMs = intervalMin * 60 * 1000;
    const healthUrl = `${publicUrl}/health`;

    console.log(`[KEEPALIVE] Started - pinging ${healthUrl} every ${intervalMin} min`);

    async function doPing() {
        pingCount++;
        const result = await ping(healthUrl);
        if (result.success) {
            // Only log every 10th successful ping to avoid spam
            if (pingCount % 10 === 0) {
                console.log(`[KEEPALIVE] ${pingCount} pings sent, all OK (last: ${result.durationMs}ms)`);
            }
            failCount = 0;
        } else {
            failCount++;
            console.error(`[KEEPALIVE] Ping #${pingCount} failed: ${result.error || result.statusCode} (consecutive fails: ${failCount})`);
            // After 5 consecutive fails, log a warning
            if (failCount === 5) {
                console.warn('[KEEPALIVE] 5 consecutive failures - the bot may be sleeping or unreachable');
            }
        }
    }

    // Do first ping after 30 seconds (let the server fully start)
    setTimeout(doPing, 30000);

    // Then repeat every interval
    const interval = setInterval(doPing, intervalMs);

    return {
        stop: () => {
            clearInterval(interval);
            console.log('[KEEPALIVE] Stopped');
        },
        stats: () => ({ pingCount, failCount })
    };
}

module.exports = { keepAliveLoop, getPublicUrl, ping };

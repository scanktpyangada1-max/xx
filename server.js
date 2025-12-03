const WebSocket = require('ws');
const Pusher = require('pusher-js');
const fs = require('fs');

// --- CONFIGURATION ---
const PORT = process.env.PORT || 8080; // Railway akan set PORT otomatis
const PUSHER_APP_KEY = '32cbd69e4b950bf97679';
const PUSHER_CLUSTER = 'us2';
const KICK_CHAT_ID = 33024194;
const KICK_TARGET_USERNAME = 'omane544';

// Discord Config
const DISCORD_CHANNEL_ID = '1033807270582161468';
const DISCORD_GATEWAY = 'wss://gateway.discord.gg/?v=9&encoding=json';

// Colors
const colors = {
    reset: '\x1b[0m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    cyan: '\x1b[36m',
    red: '\x1b[31m',
    magenta: '\x1b[35m'
};

function log(msg, color = colors.reset) {
    console.log(`${color}[${new Date().toLocaleTimeString()}] ${msg}${colors.reset}`);
}

// --- WEBSOCKET SERVER (For Extension) ---
const wss = new WebSocket.Server({ port: PORT });
log(`🚀 WebSocket Server started on port ${PORT}`, colors.green);

wss.on('connection', (ws) => {
    log('✅ Extension connected!', colors.green);

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'CLAIM_RESULT') {
                const { code, result, timing } = data;
                const statusColor = result.success ? colors.green : colors.red;
                const statusText = result.success ? "SUCCESS" : "FAILED";

                console.log(`\n${colors.cyan}=== CLAIM REPORT ===${colors.reset}`);
                console.log(`Code: ${colors.yellow}${code}${colors.reset}`);
                console.log(`Status: ${statusColor}${statusText}${colors.reset}`);

                if (timing) {
                    console.log(`Speed: ${colors.magenta}${timing.totalMs}ms total${colors.reset} (${timing.claimMs}ms claim)`);
                }

                if (result.data) {
                    console.log(`Response: ${JSON.stringify(result.data, null, 2)}`);
                }
                if (result.message) {
                    console.log(`Message: ${colors.red}${result.message}${colors.reset}`);
                }
                console.log(`${colors.cyan}====================${colors.reset}\n`);
            }
        } catch (e) {
            log('Error parsing extension message: ' + e.message, colors.red);
        }
    });

    ws.on('close', () => log('❌ Extension disconnected', colors.yellow));
});

function broadcastCode(code, source) {
    log(`📢 Broadcasting code from ${source}: ${code}`, colors.cyan);
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'NEW_CODE', code: code, source: source }));
        }
    });
}

// --- KICK CHAT LISTENER ---
log('🎮 Starting Kick.com Chat Listener...', colors.cyan);
log(`📡 Chat ID: ${KICK_CHAT_ID}`, colors.reset);
log(`👤 Target User: @${KICK_TARGET_USERNAME}`, colors.reset);

const pusher = new Pusher(PUSHER_APP_KEY, {
    cluster: PUSHER_CLUSTER,
    forceTLS: true,
    enabledTransports: ['ws', 'wss'],
    wsHost: `ws-${PUSHER_CLUSTER}.pusher.com`,
    httpHost: `sockjs-${PUSHER_CLUSTER}.pusher.com`,
    disableStats: true
});

const kickChannel = pusher.subscribe(`chatrooms.${KICK_CHAT_ID}.v2`);

let waitingForKickCode = false;
let kickMessagesSincePromo = 0;
let kickLastPromoTime = 0;

kickChannel.bind('pusher:subscription_succeeded', () => {
    log('✅ Kick.com chat connected!', colors.green);
});

kickChannel.bind('pusher:subscription_error', (error) => {
    log('❌ Kick subscription error: ' + JSON.stringify(error), colors.red);
});

kickChannel.bind('App\\Events\\ChatMessageEvent', (data) => {
    try {
        const sender = data.sender?.username?.toLowerCase();
        const content = data.content || '';

        if (sender === KICK_TARGET_USERNAME.toLowerCase()) {
            log(`💬 [KICK] ${KICK_TARGET_USERNAME}: ${content}`, colors.magenta);
            processKickMessage(content);
        }
    } catch (error) {
        log('Error processing Kick message: ' + error.message, colors.red);
    }
});

function processKickMessage(content) {
    const promoPattern = /\$.*CLAIMS.*Wager/i;

    if (promoPattern.test(content)) {
        log('🎯 [KICK] Promo announcement detected!', colors.yellow);
        waitingForKickCode = true;
        kickMessagesSincePromo = 0;
        kickLastPromoTime = Date.now();
        return;
    }

    if (waitingForKickCode) {
        kickMessagesSincePromo++;
        const codePattern = /^[a-zA-Z0-9]{5,20}$/;

        if (Date.now() - kickLastPromoTime > 60000) {
            log('⏰ [KICK] Timeout', colors.red);
            waitingForKickCode = false;
            return;
        }

        const trimmed = content.trim();
        if (codePattern.test(trimmed)) {
            log(`🎉 [KICK] CODE: ${trimmed}`, colors.green);
            broadcastCode(trimmed, 'kick');
            waitingForKickCode = false;
        }

        if (kickMessagesSincePromo > 5) {
            waitingForKickCode = false;
        }
    }
}

pusher.connection.bind('state_change', (states) => {
    log(`🔄 [KICK] ${states.previous} -> ${states.current}`, colors.cyan);
});

// --- DISCORD LISTENER ---
const DISCORD_TOKEN = process.env.DISCORD_TOKEN || '';

if (DISCORD_TOKEN) {
    log('💬 Starting Discord Listener...', colors.cyan);

    class DiscordListener {
        constructor(token) {
            this.token = token;
            this.ws = null;
            this.heartbeatInterval = null;
        }

        connect() {
            this.ws = new WebSocket(DISCORD_GATEWAY);

            this.ws.on('open', () => {
                log('✅ Discord connected!', colors.green);
            });

            this.ws.on('message', (data) => {
                try {
                    const payload = JSON.parse(data);
                    this.handlePayload(payload);
                } catch (e) {
                    log('Discord parse error: ' + e.message, colors.red);
                }
            });

            this.ws.on('close', (code, reason) => {
                log(`❌ Discord closed: ${code} - ${reason}`, colors.red);
                if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
                setTimeout(() => this.connect(), 5000);
            });
        }

        handlePayload(payload) {
            const { op, d, t } = payload;

            if (op === 10) {
                this.startHeartbeat(d.heartbeat_interval);
                this.identify();
            } else if (op === 0 && t === 'READY') {
                log(`✅ Discord logged in as ${d.user.username}`, colors.green);
            } else if (op === 0 && t === 'MESSAGE_CREATE') {
                this.handleMessage(d);
            }
        }

        startHeartbeat(interval) {
            if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = setInterval(() => {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    this.ws.send(JSON.stringify({ op: 1, d: null }));
                }
            }, interval);
        }

        identify() {
            this.ws.send(JSON.stringify({
                op: 2,
                d: {
                    token: this.token,
                    properties: { $os: 'linux', $browser: 'chrome', $device: 'pc' }
                }
            }));
        }

        handleMessage(msg) {
            if (msg.channel_id !== DISCORD_CHANNEL_ID) return;

            const content = msg.content;
            log(`💬 [DISCORD] ${content}`, colors.magenta);

            const explicitMatch = content.match(/code\s*:\s*([a-zA-Z0-9]+)/i);

            if (explicitMatch) {
                const code = explicitMatch[1];
                log(`🎉 [DISCORD] CODE: ${code}`, colors.green);
                broadcastCode(code, 'discord');
                return;
            }

            if (content.length < 20 && /^[a-zA-Z0-9]+$/.test(content.trim())) {
                broadcastCode(content.trim(), 'discord');
            }
        }
    }

    const discord = new DiscordListener(DISCORD_TOKEN);
    discord.connect();
} else {
    log('⚠️  Discord token not found. Discord listener disabled.', colors.yellow);
}

log('\n💡 Server is running. Extension can connect now.\n', colors.green);

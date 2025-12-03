const WebSocket = require('ws');
const Pusher = require('pusher-js');

// --- CONFIGURATION ---
const PUSHER_APP_KEY = '32cbd69e4b950bf97679';
const PUSHER_CLUSTER = 'us2';
const CHAT_ID = 33024194;
const TARGET_USERNAME = 'omane544';

// WebSocket Server (for Extension)
const WS_PORT = 8081;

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
const wss = new WebSocket.Server({ port: WS_PORT });
log(`Kick Listener WebSocket Server started on port ${WS_PORT}`, colors.green);

wss.on('connection', (ws) => {
    log('Extension connected!', colors.green);

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'CLAIM_RESULT') {
                const { code, result, timing } = data;
                const statusColor = result.success ? colors.green : colors.red;
                const statusText = result.success ? "SUCCESS" : "FAILED";

                console.log(`\n${colors.cyan}=== CLAIM REPORT (KICK) ===${colors.reset}`);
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
                console.log(`${colors.cyan}==========================${colors.reset}\n`);
            }
        } catch (e) {
            log('Error parsing extension message: ' + e.message, colors.red);
        }
    });

    ws.on('close', () => log('Extension disconnected', colors.yellow));
});

function broadcastCode(code) {
    log(`Broadcasting code: ${code}`, colors.cyan);
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'NEW_CODE', code: code, source: 'kick' }));
        }
    });
}

// --- KICK CHAT LISTENER WITH PUSHER ---
log('🚀 Kick.com Chat Listener for Gamba Codes', colors.cyan);
log(`📡 Chat ID: ${CHAT_ID}`, colors.reset);
log(`👤 Target User: @${TARGET_USERNAME}`, colors.reset);
log('================================\n', colors.reset);

const pusher = new Pusher(PUSHER_APP_KEY, {
    cluster: PUSHER_CLUSTER,
    forceTLS: true,
    enabledTransports: ['ws', 'wss'],
    wsHost: `ws-${PUSHER_CLUSTER}.pusher.com`,
    httpHost: `sockjs-${PUSHER_CLUSTER}.pusher.com`,
    disableStats: true
});

const channelName = `chatrooms.${CHAT_ID}.v2`;
log(`🔌 Connecting to channel: ${channelName}...`, colors.yellow);

const channel = pusher.subscribe(channelName);

// State untuk tracking promo announcement
let waitingForCode = false;
let messagesSincePromo = 0;
let lastPromoTime = 0;

channel.bind('pusher:subscription_succeeded', () => {
    log('✅ Successfully connected to Kick.com chat!', colors.green);
    log(`👂 Listening for messages from @${TARGET_USERNAME}...\n`, colors.green);
});

channel.bind('pusher:subscription_error', (error) => {
    log('❌ Subscription error: ' + JSON.stringify(error), colors.red);
});

channel.bind('App\\Events\\ChatMessageEvent', (data) => {
    try {
        const sender = data.sender?.username?.toLowerCase();
        const content = data.content || '';

        if (sender === TARGET_USERNAME.toLowerCase()) {
            log(`💬 Message from ${TARGET_USERNAME}: ${content}`, colors.magenta);
            processMessage(content);
        }
    } catch (error) {
        log('Error processing message: ' + error.message, colors.red);
    }
});

function processMessage(content) {
    // Pattern 1: Detect promo announcement
    const promoPattern = /\$.*CLAIMS.*Wager/i;

    if (promoPattern.test(content)) {
        log('🎯 Promo announcement detected! Waiting for code...', colors.yellow);
        waitingForCode = true;
        messagesSincePromo = 0;
        lastPromoTime = Date.now();
        return;
    }

    // Pattern 2: If waiting for code, grab the next message(s)
    if (waitingForCode) {
        messagesSincePromo++;

        const codePattern = /^[a-zA-Z0-9]{5,20}$/;

        if (Date.now() - lastPromoTime > 60000) {
            log('⏰ Code wait timeout. Resetting...', colors.red);
            waitingForCode = false;
            return;
        }

        const trimmed = content.trim();
        if (codePattern.test(trimmed)) {
            log(`\n${'='.repeat(50)}`, colors.green);
            log(`🎉 CODE FOUND: ${trimmed}`, colors.green);
            log(`${'='.repeat(50)}\n`, colors.green);
            broadcastCode(trimmed);
            waitingForCode = false;
        }

        if (messagesSincePromo > 5) {
            log('❌ No code found in next 5 messages. Resetting...', colors.red);
            waitingForCode = false;
        }
    }
}

pusher.connection.bind('state_change', (states) => {
    log(`🔄 Connection state: ${states.previous} -> ${states.current}`, colors.cyan);
});

pusher.connection.bind('error', (error) => {
    log('❌ Connection error: ' + JSON.stringify(error), colors.red);
});

process.on('SIGINT', () => {
    log('\n\n👋 Shutting down...', colors.yellow);
    pusher.disconnect();
    setTimeout(() => process.exit(0), 500);
});

log('💡 Press Ctrl+C to stop the listener\n', colors.cyan);

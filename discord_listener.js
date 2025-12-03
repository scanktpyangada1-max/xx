const WebSocket = require('ws');
const fs = require('fs');

// --- CONFIGURATION ---
const PORT = 8080;
const TARGET_CHANNEL_ID = '1033807270582161468';
const GATEWAY_URL = 'wss://gateway.discord.gg/?v=9&encoding=json';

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
log(`WebSocket Server started on port ${PORT}`, colors.green);

wss.on('connection', (ws) => {
    log('Extension connected!', colors.green);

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

    ws.on('close', () => log('Extension disconnected', colors.yellow));
});

function broadcastCode(code) {
    log(`Broadcasting code: ${code}`, colors.cyan);
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'NEW_CODE', code: code }));
        }
    });
}

// --- DISCORD LISTENER (Self-Bot) ---
class DiscordListener {
    constructor(token) {
        this.token = token;
        this.ws = null;
        this.heartbeatInterval = null;
        this.reconnectAttempts = 0;
    }

    connect() {
        log('Connecting to Discord Gateway...', colors.yellow);
        this.ws = new WebSocket(GATEWAY_URL);

        this.ws.on('open', () => {
            log('Connected to Discord!', colors.green);
            this.reconnectAttempts = 0;
        });

        this.ws.on('message', (data) => {
            try {
                const payload = JSON.parse(data);
                this.handlePayload(payload);
            } catch (e) {
                log('Parse Error: ' + e.message, colors.red);
            }
        });

        this.ws.on('close', (code, reason) => {
            log(`Discord Closed: ${code} - ${reason}`, colors.red);
            this.cleanup();
            setTimeout(() => this.connect(), 5000);
        });
    }

    cleanup() {
        if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
        this.ws = null;
    }

    handlePayload(payload) {
        const { op, d, t } = payload;

        switch (op) {
            case 10:
                this.startHeartbeat(d.heartbeat_interval);
                this.identify();
                break;
            case 0:
                if (t === 'READY') {
                    log(`Logged in as ${d.user.username}`, colors.green);
                } else if (t === 'MESSAGE_CREATE') {
                    this.handleMessage(d);
                }
                break;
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
                properties: { $os: 'windows', $browser: 'chrome', $device: 'pc' }
            }
        }));
    }

    handleMessage(msg) {
        if (msg.channel_id !== TARGET_CHANNEL_ID) return;

        const content = msg.content;
        log(`Message in target channel: ${content}`, colors.reset);

        const explicitMatch = content.match(/code\s*:\s*([a-zA-Z0-9]+)/i);

        if (explicitMatch) {
            const code = explicitMatch[1];
            log(`Found Code: ${code}`, colors.green);
            broadcastCode(code);
            return;
        }

        if (content.length < 20 && /^[a-zA-Z0-9]+$/.test(content.trim())) {
            broadcastCode(content.trim());
            return;
        }
    }
}

// --- STARTUP ---
const TOKEN_FILE = 'token.txt';
let token = '';

if (fs.existsSync(TOKEN_FILE)) {
    token = fs.readFileSync(TOKEN_FILE, 'utf-8').trim().replace(/"/g, '');
} else {
    log(`File '${TOKEN_FILE}' not found!`, colors.red);
    process.exit(1);
}

if (!token) {
    log('Token is empty!', colors.red);
    process.exit(1);
}

const bot = new DiscordListener(token);
bot.connect();

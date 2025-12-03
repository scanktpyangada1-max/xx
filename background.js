// Connect to the local Discord/Kick Listener
const WS_URL = 'ws://localhost:8080'; // Discord listener port
const WS_URL_KICK = 'ws://localhost:8081'; // Kick listener port
let ws = null;

function connect() {
    console.log("Background: Connecting to WebSocket...");
    ws = new WebSocket(WS_URL);

    ws.onopen = () => {
        console.log("Background: Connected to Discord Listener");
    };

    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            if (data.type === 'NEW_CODE' && data.code) {
                const detectTime = Date.now();
                console.log("Background: Received code", data.code);
                triggerClaim(data.code, detectTime);
            }
        } catch (e) {
            console.error("Background: Parse error", e);
        }
    };

    ws.onclose = () => {
        console.log("Background: WebSocket closed. Reconnecting in 5s...");
        setTimeout(connect, 5000);
    };

    ws.onerror = (err) => {
        console.error("Background: WebSocket error", err);
    };
}

async function triggerClaim(code, detectTime) {
    const tabs = await chrome.tabs.query({ url: "*://gamba.com/*" });

    if (tabs.length === 0) {
        console.log("Background: No Gamba tab found!");
        return;
    }

    for (const tab of tabs) {
        console.log(`Background: Sending code to tab ${tab.id}`);
        try {
            await chrome.tabs.sendMessage(tab.id, { action: "claim", code: code, detectTime: detectTime });
        } catch (err) {
            console.log(`Background: Content script not ready, injecting...`);
            try {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['content.js']
                });

                await new Promise(resolve => setTimeout(resolve, 500));

                await chrome.tabs.sendMessage(tab.id, { action: "claim", code: code, detectTime: detectTime });
                console.log(`Background: Successfully sent after injection`);
            } catch (injectErr) {
                console.error(`Background: Failed to inject/send:`, injectErr);
            }
        }
    }
}

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "log_result") {
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'CLAIM_RESULT',
                code: request.code,
                result: request.result,
                timing: request.timing
            }));
        }
    }
});

// Start connection to Discord
connect();

// Connect to Kick Listener
let wsKick = null;

function connectKick() {
    console.log("Background: Connecting to Kick Listener...");
    wsKick = new WebSocket(WS_URL_KICK);

    wsKick.onopen = () => {
        console.log("Background: Connected to Kick Listener");
    };

    wsKick.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            if (data.type === 'NEW_CODE' && data.code) {
                const detectTime = Date.now();
                console.log("Background: Received code from Kick", data.code);
                triggerClaim(data.code, detectTime);
            }
        } catch (e) {
            console.error("Background: Parse error (Kick)", e);
        }
    };

    wsKick.onclose = () => {
        console.log("Background: Kick WebSocket closed. Reconnecting in 5s...");
        setTimeout(connectKick, 5000);
    };

    wsKick.onerror = (err) => {
        console.error("Background: Kick WebSocket error", err);
    };
}

connectKick();

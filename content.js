console.log("Gamba Claimer: Content Script Loaded & Ready!");

// --- FLOATING UI ---
let logContainer = null;

function createFloatingUI() {
    if (document.getElementById('gamba-claimer-logs')) return;

    logContainer = document.createElement('div');
    logContainer.id = 'gamba-claimer-logs';
    logContainer.style.position = 'fixed';
    logContainer.style.bottom = '20px';
    logContainer.style.right = '20px';
    logContainer.style.width = '300px';
    logContainer.style.maxHeight = '200px';
    logContainer.style.overflowY = 'auto';
    logContainer.style.backgroundColor = 'rgba(0, 0, 0, 0.85)';
    logContainer.style.color = '#fff';
    logContainer.style.padding = '10px';
    logContainer.style.borderRadius = '8px';
    logContainer.style.zIndex = '99999';
    logContainer.style.fontFamily = 'monospace';
    logContainer.style.fontSize = '12px';
    logContainer.style.boxShadow = '0 4px 6px rgba(0,0,0,0.3)';
    logContainer.style.pointerEvents = 'none';

    const title = document.createElement('div');
    title.innerText = '🎰 Gamba Claimer';
    title.style.fontWeight = 'bold';
    title.style.borderBottom = '1px solid #444';
    title.style.marginBottom = '5px';
    title.style.paddingBottom = '5px';
    title.style.color = '#7aa2f7';
    logContainer.appendChild(title);

    document.body.appendChild(logContainer);
}

function addLog(msg, type = 'info') {
    if (!logContainer) createFloatingUI();

    const line = document.createElement('div');
    const time = new Date().toLocaleTimeString();

    let icon = '🔵';
    if (type === 'success') icon = '✅';
    else if (type === 'error') icon = '❌';

    line.innerText = `${icon} [${time}] ${msg}`;
    line.style.marginBottom = '2px';

    if (type === 'success') line.style.color = '#9ece6a';
    else if (type === 'error') line.style.color = '#f7768e';
    else line.style.color = '#bb9af7';

    logContainer.appendChild(line);
    logContainer.scrollTop = logContainer.scrollHeight;
}

// Initialize UI when page loads
createFloatingUI();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "claim") {
        const receiveTime = Date.now();
        const networkLatency = request.detectTime ? receiveTime - request.detectTime : 0;

        addLog(`Code: ${request.code} (latency: ${networkLatency}ms)`, 'info');
        claimCode(request.code, request.detectTime, sendResponse);
        return true;
    }
});

function getAllElements(root = document) {
    const elements = [];
    const treeWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    while (treeWalker.nextNode()) {
        const node = treeWalker.currentNode;
        elements.push(node);
        if (node.shadowRoot) {
            elements.push(...getAllElements(node.shadowRoot));
        }
    }
    return elements;
}

function getTokens() {
    let authToken = null;
    let csrfToken = null;

    const csrfMeta = document.querySelector('meta[name="csrf-token"]') || document.querySelector('meta[name="x-csrf-token"]');
    if (csrfMeta) {
        csrfToken = csrfMeta.content;
    }

    if (document.cookie) {
        const cookies = document.cookie.split(';');
        for (let cookie of cookies) {
            const [name, value] = cookie.trim().split('=');
            if (name === 'apollo:default.token') {
                authToken = decodeURIComponent(value);
                break;
            }
        }
    }

    if (!authToken) {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            const val = localStorage.getItem(key);
            if (typeof val === 'string' && val.length > 20 && (key.includes('token') || key.includes('auth'))) {
                authToken = val;
                try {
                    const parsed = JSON.parse(val);
                    if (parsed.token) authToken = parsed.token;
                    if (parsed.access_token) authToken = parsed.access_token;
                } catch (e) { }
                break;
            }
        }
    }

    return { authToken, csrfToken };
}

async function claimViaAPI(code, tokens) {
    addLog(`Claiming...`, 'info');

    const body = JSON.stringify({
        operationName: "applyPromoCode",
        variables: { code: code },
        query: "mutation applyPromoCode($code: String!) {\n  applyPromoCode(code: $code) {\n    id\n    code\n    __typename\n  }\n}"
    });

    try {
        const response = await fetch("https://gamba.com/_api/@", {
            method: "POST",
            headers: {
                "accept": "*/*",
                "content-type": "application/json",
                "authorization": `Bearer ${tokens.authToken}`,
                "x-csrf-token": tokens.csrfToken || "",
            },
            body: body
        });

        const data = await response.json();
        console.log("API Response:", data);

        if (data.errors) {
            const validationMsg = data.errors[0]?.extensions?.validation?.code?.[0] || data.errors[0].message;
            return { success: false, message: validationMsg };
        }
        return { success: true, data: data };

    } catch (error) {
        console.error("API Claim Error:", error);
        return { success: false, message: error.message };
    }
}

async function claimCode(code, detectTime, sendResponse) {
    const claimStartTime = Date.now();
    const tokens = getTokens();

    if (tokens.authToken) {
        const apiResult = await claimViaAPI(code, tokens);
        const claimEndTime = Date.now();

        // Calculate timings
        const totalTime = detectTime ? claimEndTime - detectTime : 0;
        const claimDuration = claimEndTime - claimStartTime;

        try {
            chrome.runtime.sendMessage({
                action: "log_result",
                result: apiResult,
                code: code,
                timing: {
                    totalMs: totalTime,
                    claimMs: claimDuration
                }
            });
        } catch (e) {
            console.error("Failed to send log to background:", e);
        }

        if (apiResult.success) {
            addLog(`✅ BERHASIL! (${totalTime}ms total, ${claimDuration}ms claim)`, 'success');
            sendResponse({ status: "SUCCESS!" });
            return;
        } else {
            addLog(`❌ GAGAL: ${apiResult.message} (${totalTime}ms)`, 'error');
        }
    } else {
        addLog(`Token not found`, 'error');
    }

    sendResponse({ status: "Failed" });
}

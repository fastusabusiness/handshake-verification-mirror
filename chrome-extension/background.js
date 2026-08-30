// Background service worker - intercepts network requests to extract auth headers
let capturedData = {
  authHeaders: {},
  cookies: {},
  localStorage: {},
  lastRequest: null,
  apiResponse: null,
  verificationLink: null,
  verificationLinkHistory: []
};

chrome.runtime.onInstalled.addListener(() => {
  console.log('Handshake AI Token Extractor installed');
});

// Intercept requests to the persona API
chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    if (details.url.includes('inquiry.withpersona.com/api/internal/verify/v1/current-inquiry-session')) {
      capturedData.lastRequest = {
        url: details.url,
        method: details.method,
        headers: {},
        timestamp: Date.now()
      };

      details.requestHeaders.forEach(h => {
        const name = h.name.toLowerCase();
        if (['authorization', 'cookie', 'x-api-key', 'x-csrf-token', 'x-requested-with'].includes(name)) {
          capturedData.authHeaders[name] = h.value;
          capturedData.lastRequest.headers[name] = h.value;
        }
      });

      chrome.storage.local.set({ capturedData });
      notifyPopup();
    }
    return { requestHeaders: details.requestHeaders };
  },
  { urls: ["https://inquiry.withpersona.com/api/internal/verify/v1/*"] },
  ["requestHeaders", "extraHeaders"]
);

// Capture response to get token from response body
chrome.webRequest.onCompleted.addListener(
  (details) => {
    if (details.url.includes('inquiry.withpersona.com/api/internal/verify/v1/current-inquiry-session')) {
      capturedData.lastRequest.statusCode = details.statusCode;
      chrome.storage.local.set({ capturedData });
      notifyPopup();
    }
  },
  { urls: ["https://inquiry.withpersona.com/api/internal/verify/v1/*"] }
);

// Get cookies for persona domain
async function captureCookies() {
  try {
    const cookies = await chrome.cookies.getAll({ domain: 'withpersona.com' });
    capturedData.cookies = {};
    cookies.forEach(c => {
      capturedData.cookies[c.name] = c.value;
    });
    chrome.storage.local.set({ capturedData });
  } catch (e) {
    console.error('Cookie capture error:', e);
  }
}

// Periodically capture cookies
setInterval(captureCookies, 5000);
captureCookies();

function notifyPopup() {
  chrome.runtime.sendMessage({ type: 'DATA_UPDATED', data: capturedData }).catch(() => {});
}

// Listen for messages from popup/content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_DATA') {
    sendResponse(capturedData);
  } else if (message.type === 'CLEAR_DATA') {
    capturedData = { authHeaders: {}, cookies: {}, localStorage: {}, lastRequest: null, apiResponse: null, verificationLink: null, verificationLinkHistory: [] };
    chrome.storage.local.clear();
    sendResponse({ success: true });
  } else if (message.type === 'CAPTURE_COOKIES') {
    captureCookies().then(() => sendResponse(capturedData.cookies));
  } else if (message.type === 'SET_API_RESPONSE') {
    capturedData.apiResponse = message.data;
    chrome.storage.local.set({ capturedData });
    notifyPopup();
    sendResponse({ success: true });
  } else if (message.type === 'VERIFICATION_LINK_UPDATED') {
    capturedData.verificationLink = message.link;
    capturedData.verificationLinkHistory.unshift({
      link: message.link,
      timestamp: message.timestamp
    });
    // Keep only last 50 links
    if (capturedData.verificationLinkHistory.length > 50) {
      capturedData.verificationLinkHistory = capturedData.verificationLinkHistory.slice(0, 50);
    }
    chrome.storage.local.set({ capturedData });
    notifyPopup();
    sendResponse({ success: true });
  }
  return true;
});

// Load persisted data on startup
chrome.storage.local.get('capturedData').then(result => {
  if (result.capturedData) capturedData = result.capturedData;
});
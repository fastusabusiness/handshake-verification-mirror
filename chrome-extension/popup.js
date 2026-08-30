// Popup script for Handshake AI Token Extractor

let currentData = {
  authHeaders: {},
  cookies: {},
  localStorage: {},
  sessionStorage: {},
  tokens: {},
  fetchCalls: [],
  xhrCalls: [],
  lastRequest: null,
  apiResponse: null,
  verificationLink: null,
  verificationLinkHistory: []
};

const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.panel');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');

// Tab switching
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    panels.forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('panel-' + tab.dataset.tab).classList.add('active');
  });
});

// Load data from background
async function loadData() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_DATA' });
    if (response) {
      currentData = { ...currentData, ...response };
    }
  } catch (e) {
    console.error('Load data error:', e);
  }

  // Also try to get data from content scripts
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab.url && (tab.url.includes('handshake.ai') || tab.url.includes('withpersona.com'))) {
      const pageData = await chrome.tabs.sendMessage(tab.id, { type: 'GET_PAGE_DATA' });
      if (pageData) {
        currentData = mergeData(currentData, pageData);
      }
    }
  } catch (e) {
    // Content script not available
  }

  renderAll();
  updateStatus();
}

function mergeData(base, incoming) {
  const merged = { ...base };
  if (incoming.authHeaders) merged.authHeaders = { ...merged.authHeaders, ...incoming.authHeaders };
  if (incoming.cookies) merged.cookies = { ...merged.cookies, ...incoming.cookies };
  if (incoming.localStorage) merged.localStorage = { ...merged.localStorage, ...incoming.localStorage };
  if (incoming.sessionStorage) merged.sessionStorage = { ...merged.sessionStorage, ...incoming.sessionStorage };
  if (incoming.tokens) merged.tokens = { ...merged.tokens, ...incoming.tokens };
  if (incoming.fetchCalls) merged.fetchCalls = [...(merged.fetchCalls || []), ...incoming.fetchCalls].slice(-50);
  if (incoming.xhrCalls) merged.xhrCalls = [...(merged.xhrCalls || []), ...incoming.xhrCalls].slice(-50);
  if (incoming.lastRequest) merged.lastRequest = incoming.lastRequest;
  if (incoming.apiResponse) merged.apiResponse = incoming.apiResponse;
  if (incoming.verificationLink) merged.verificationLink = incoming.verificationLink;
  if (incoming.verificationLinkHistory) merged.verificationLinkHistory = incoming.verificationLinkHistory;
  return merged;
}

function renderAll() {
  renderVerification();
  renderAuth();
  renderCookies();
  renderStorage();
  renderRequests();
}

function renderAuth() {
  const authList = document.getElementById('authList');
  const tokenList = document.getElementById('tokenList');
  const authCount = document.getElementById('authCount');
  const tokenCount = document.getElementById('tokenCount');

  const headers = currentData.authHeaders || {};
  const tokens = currentData.tokens || {};

  authCount.textContent = Object.keys(headers).length;
  tokenCount.textContent = Object.keys(tokens).length;

  if (Object.keys(headers).length === 0) {
    authList.innerHTML = '<div class="empty-state"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" /></svg>No auth headers captured yet. Visit Handshake AI page.</div>';
  } else {
    authList.innerHTML = Object.entries(headers).map(([key, value]) => `
      <div class="kv-row">
        <span class="kv-key">${escapeHtml(key)}</span>
        <span class="kv-value token" title="${escapeHtml(value)}">${escapeHtml(truncate(value, 60))}</span>
        <button class="copy-btn" data-copy="${escapeHtml(value)}">Copy</button>
      </div>
    `).join('');
  }

  if (Object.keys(tokens).length === 0) {
    tokenList.innerHTML = '<div class="empty-state">No tokens found in storage</div>';
  } else {
    tokenList.innerHTML = Object.entries(tokens).map(([key, value]) => `
      <div class="kv-row">
        <span class="kv-key">${escapeHtml(key)}</span>
        <span class="kv-value token" title="${escapeHtml(value)}">${escapeHtml(truncate(value, 60))}</span>
        <button class="copy-btn" data-copy="${escapeHtml(value)}">Copy</button>
      </div>
    `).join('');
  }

  // Add copy listeners
  document.querySelectorAll('#authList .copy-btn, #tokenList .copy-btn').forEach(btn => {
    btn.addEventListener('click', () => copyToClipboard(btn.dataset.copy, btn));
  });
}

function renderCookies() {
  const cookieList = document.getElementById('cookieList');
  const cookieCount = document.getElementById('cookieCount');
  const cookies = currentData.cookies || {};

  cookieCount.textContent = Object.keys(cookies).length;

  if (Object.keys(cookies).length === 0) {
    cookieList.innerHTML = '<div class="empty-state"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" /></svg>No cookies captured. Make sure you\'re on a Handshake AI page.</div>';
  } else {
    cookieList.innerHTML = Object.entries(cookies).map(([key, value]) => `
      <div class="kv-row">
        <span class="kv-key">${escapeHtml(key)}</span>
        <span class="kv-value" title="${escapeHtml(value)}">${escapeHtml(truncate(value, 80))}</span>
        <button class="copy-btn" data-copy="${escapeHtml(value)}">Copy</button>
      </div>
    `).join('');

    document.querySelectorAll('#cookieList .copy-btn').forEach(btn => {
      btn.addEventListener('click', () => copyToClipboard(btn.dataset.copy, btn));
    });
  }
}

function renderStorage() {
  const lsList = document.getElementById('lsList');
  const ssList = document.getElementById('ssList');
  const lsCount = document.getElementById('lsCount');
  const ssCount = document.getElementById('ssCount');

  const ls = currentData.localStorage || {};
  const ss = currentData.sessionStorage || {};

  lsCount.textContent = Object.keys(ls).length;
  ssCount.textContent = Object.keys(ss).length;

  lsList.innerHTML = Object.keys(ls).length === 0
    ? '<div class="empty-state">No localStorage data</div>'
    : Object.entries(ls).map(([key, value]) => `
      <div class="kv-row">
        <span class="kv-key">${escapeHtml(key)}</span>
        <span class="kv-value" title="${escapeHtml(value)}">${escapeHtml(truncate(value, 80))}</span>
        <button class="copy-btn" data-copy="${escapeHtml(value)}">Copy</button>
      </div>
    `).join('');

  ssList.innerHTML = Object.keys(ss).length === 0
    ? '<div class="empty-state">No sessionStorage data</div>'
    : Object.entries(ss).map(([key, value]) => `
      <div class="kv-row">
        <span class="kv-key">${escapeHtml(key)}</span>
        <span class="kv-value" title="${escapeHtml(value)}">${escapeHtml(truncate(value, 80))}</span>
        <button class="copy-btn" data-copy="${escapeHtml(value)}">Copy</button>
      </div>
    `).join('');

  document.querySelectorAll('#lsList .copy-btn, #ssList .copy-btn').forEach(btn => {
    btn.addEventListener('click', () => copyToClipboard(btn.dataset.copy, btn));
  });
}

function renderRequests() {
  const requestList = document.getElementById('requestList');
  const reqCount = document.getElementById('reqCount');

  const allCalls = [
    ...(currentData.fetchCalls || []).map(c => ({ ...c, type: 'fetch' })),
    ...(currentData.xhrCalls || []).map(c => ({ ...c, type: 'xhr' }))
  ].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  reqCount.textContent = allCalls.length;

  if (allCalls.length === 0) {
    requestList.innerHTML = '<div class="empty-state"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" /></svg>No API calls captured yet. Trigger verification on Handshake AI page.</div>';
    return;
  }

  requestList.innerHTML = allCalls.slice(0, 20).map(call => {
    const isError = call.status >= 400 || call.error;
    const method = call.method || 'GET';
    const url = call.url || '';
    const shortUrl = url.split('/').pop() || url;

    let detailsHtml = '';
    if (call.headers) {
      detailsHtml += '<strong>Request Headers:</strong><pre>' + escapeHtml(JSON.stringify(call.headers, null, 2)) + '</pre>';
    }
    if (call.response) {
      detailsHtml += '<strong>Response:</strong><pre>' + escapeHtml(JSON.stringify(call.response, null, 2)).substring(0, 2000) + '</pre>';
    }
    if (call.responseHeaders) {
      detailsHtml += '<strong>Response Headers:</strong><pre>' + escapeHtml(call.responseHeaders) + '</pre>';
    }
    if (call.error) {
      detailsHtml += '<strong style="color:#ef4444">Error:</strong> ' + escapeHtml(call.error);
    }

    return `
      <div class="request-item">
        <div class="request-header">
          <span class="request-method method-${method}">${method}</span>
          <span class="request-url" title="${escapeHtml(url)}">${escapeHtml(shortUrl)}</span>
          <span class="request-status ${isError ? 'error' : ''}">${call.status || 'pending'}</span>
          <span style="color:rgba(255,255,255,0.3); font-size:10px;">${call.responseTime ? call.responseTime + 'ms' : ''}</span>
        </div>
        ${detailsHtml ? `<div class="request-details">${detailsHtml}</div>` : ''}
      </div>
    `;
  }).join('');
}

function updateStatus() {
  const hasAuth = Object.keys(currentData.authHeaders || {}).length > 0;
  const hasTokens = Object.keys(currentData.tokens || {}).length > 0;
  const hasCalls = (currentData.fetchCalls?.length || 0) + (currentData.xhrCalls?.length || 0) > 0;
  const hasVerificationLink = !!currentData.verificationLink;

  if (hasAuth || hasTokens || hasCalls || hasVerificationLink) {
    statusDot.className = 'status-dot active';
    statusText.textContent = hasVerificationLink ? 'Verification link captured' : 'Connected - Data captured';
  } else {
    statusDot.className = 'status-dot inactive';
    statusText.textContent = 'Waiting for Handshake AI page...';
  }
}

// Copy to clipboard
function copyToClipboard(text, button) {
  navigator.clipboard.writeText(text).then(() => {
    button.textContent = 'Copied!';
    button.classList.add('copied');
    setTimeout(() => {
      button.textContent = 'Copy';
      button.classList.remove('copied');
    }, 1500);
  });
}

// Copy server config
document.getElementById('copyConfig').addEventListener('click', () => {
  const config = {
    AUTH_HEADERS: currentData.authHeaders,
    cookies: currentData.cookies,
    verificationLink: currentData.verificationLink
  };

  const serverConfig = `// Paste this into server.js AUTH_HEADERS section
const AUTH_HEADERS = ${JSON.stringify(config.AUTH_HEADERS, null, 2)};

// Current verification link (rotates every 10s):
// ${config.verificationLink || 'Not captured yet'}

// Or use cookies:
// const AUTH_HEADERS = { Cookie: '${Object.entries(config.cookies).map(([k,v]) => k+'='+v).join('; ')}' };`;

  copyToClipboard(serverConfig, document.getElementById('copyConfig'));
  document.getElementById('copyConfig').textContent = 'Config Copied!';
  setTimeout(() => {
    document.getElementById('copyConfig').textContent = 'Copy Server Config';
  }, 2000);
});

// Clear data
document.getElementById('clearData').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'CLEAR_DATA' });
  currentData = { authHeaders: {}, cookies: {}, localStorage: {}, sessionStorage: {}, tokens: {}, fetchCalls: [], xhrCalls: [], verificationLink: null, verificationLinkHistory: [] };
  renderAll();
  updateStatus();
});

// Listen for updates from background
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'DATA_UPDATED') {
    currentData = { ...currentData, ...message.data };
    renderAll();
    updateStatus();
  }
});

// Initial load
loadData();

// Refresh every 2 seconds
setInterval(loadData, 2000);

// Helper functions
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function truncate(str, len) {
  if (!str) return '';
  return str.length > len ? str.substring(0, len) + '...' : str;
}

function formatTimeAgo(timestamp) {
  const now = Date.now();
  const diff = now - timestamp;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function renderVerification() {
  const linkDisplay = document.getElementById('verificationLinkDisplay');
  const historyList = document.getElementById('verificationHistoryList');
  const count = document.getElementById('verificationCount');
  const historyCount = document.getElementById('verificationHistoryCount');

  const currentLink = currentData.verificationLink;
  const history = currentData.verificationLinkHistory || [];

  count.textContent = currentLink ? 1 : 0;
  historyCount.textContent = history.length;

  // Current link display
  if (currentLink) {
    linkDisplay.innerHTML = `
      <div class="kv-row" style="background: rgba(16,185,129,0.1); border-color: rgba(16,185,129,0.3);">
        <span class="kv-key">Current Link</span>
        <a class="kv-value url" href="${escapeHtml(currentLink)}" target="_blank" title="${escapeHtml(currentLink)}">${escapeHtml(currentLink)}</a>
        <button class="copy-btn" data-copy="${escapeHtml(currentLink)}">Copy</button>
      </div>
      <div style="margin-top: 8px; font-size: 11px; color: rgba(255,255,255,0.4);">
        Link rotates every ~10 seconds. Auto-updates when detected on page.
      </div>
    `;
    document.querySelectorAll('#verificationLinkDisplay .copy-btn').forEach(btn => {
      btn.addEventListener('click', () => copyToClipboard(btn.dataset.copy, btn));
    });
  } else {
    linkDisplay.innerHTML = '<div class="empty-state"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>No verification link detected yet.<br>Visit the Handshake AI verification page.</div>';
  }

  // History display
  if (history.length === 0) {
    historyList.innerHTML = '<div class="empty-state">No link history yet</div>';
  } else {
    historyList.innerHTML = history.slice(0, 20).map((item, idx) => `
      <div class="kv-row" style="background: ${idx === 0 ? 'rgba(16,185,129,0.1)' : 'rgba(255,255,255,0.02)'}; border-color: ${idx === 0 ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.04)'};">
        <span class="kv-key">${idx === 0 ? 'Latest' : '#' + (idx + 1)}</span>
        <a class="kv-value url" href="${escapeHtml(item.link)}" target="_blank" title="${escapeHtml(item.link)}">${escapeHtml(item.link)}</a>
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="color: rgba(255,255,255,0.4); font-size: 10px;">${formatTimeAgo(item.timestamp)}</span>
          <button class="copy-btn" data-copy="${escapeHtml(item.link)}">Copy</button>
        </div>
      </div>
    `).join('');

    document.querySelectorAll('#verificationHistoryList .copy-btn').forEach(btn => {
      btn.addEventListener('click', () => copyToClipboard(btn.dataset.copy, btn));
    });
  }
}
// Content script for Handshake AI pages - extracts tokens from iframes and page
let extractedData = {};
let verificationLink = null;
let verificationLinkObserver = null;

function extractFromPage() {
  const data = {
    url: window.location.href,
    timestamp: Date.now(),
    localStorage: {},
    sessionStorage: {},
    cookies: document.cookie,
    iframes: [],
    meta: {},
    verificationLink: null
  };

  // Extract localStorage
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      data.localStorage[key] = localStorage.getItem(key);
    }
  } catch (e) {}

  // Extract sessionStorage
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      data.sessionStorage[key] = sessionStorage.getItem(key);
    }
  } catch (e) {}

  // Find persona iframes
  const iframes = document.querySelectorAll('iframe[src*="withpersona"], iframe[src*="persona"]');
  iframes.forEach((iframe, idx) => {
    data.iframes.push({
      index: idx,
      src: iframe.src,
      id: iframe.id,
      name: iframe.name
    });
  });

  // Look for meta tags with tokens
  document.querySelectorAll('meta[name*="token"], meta[name*="csrf"], meta[name*="auth"]').forEach(meta => {
    data.meta[meta.name] = meta.content;
  });

  // Look for data attributes with tokens
  document.querySelectorAll('[data-token], [data-auth], [data-csrf]').forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      if (attr.name.startsWith('data-') && (attr.name.includes('token') || attr.name.includes('auth') || attr.name.includes('csrf'))) {
        data.meta[attr.name] = attr.value;
      }
    });
  });

  // Extract verification link from the specific element
  const verificationLink = extractVerificationLink();
  if (verificationLink) {
    data.verificationLink = verificationLink;
  }

  extractedData = data;
  return data;
}

function extractVerificationLink() {
  // Primary selector from user's DevTools inspection
  const primarySelector = '[data-test="button__children"]';
  
  // Fallback selectors
  const fallbackSelectors = [
    '[data-test="button__children"]',
    '[data-testid="verification-link"]',
    '.verification-link',
    '[data-test="verification-url"]',
    'a[href*="perso.na"]',
    'button:contains("perso.na")',
    'code:contains("perso.na")',
    'pre:contains("perso.na")'
  ];

  // Try primary selector first
  let element = document.querySelector(primarySelector);
  
  if (!element) {
    // Try fallback selectors
    for (const selector of fallbackSelectors) {
      try {
        if (selector.includes(':contains')) {
          // Handle :contains pseudo-selector
          const text = selector.replace(':contains("', '').replace('")', '');
          const elements = document.querySelectorAll('*');
          for (const el of elements) {
            if (el.textContent?.includes(text)) {
              element = el;
              break;
            }
          }
        } else {
          element = document.querySelector(selector);
        }
        if (element) break;
      } catch (e) {}
    }
  }

  if (element) {
    const text = element.textContent || element.innerText || '';
    const urlMatch = text.match(/https?:\/\/perso\.na\/s\/[^\s]+/);
    if (urlMatch) {
      return urlMatch[0];
    }
  }

  return null;
}

function startVerificationLinkObserver() {
  // Stop existing observer
  if (verificationLinkObserver) {
    verificationLinkObserver.disconnect();
  }

  // Watch for changes to the verification link element
  const targetNode = document.body;
  const config = { childList: true, subtree: true, characterData: true };

  verificationLinkObserver = new MutationObserver((mutations) => {
    const newLink = extractVerificationLink();
    if (newLink && newLink !== verificationLink) {
      verificationLink = newLink;
      console.log('[Handshake Extractor] Verification link updated:', newLink);
      chrome.runtime.sendMessage({
        type: 'VERIFICATION_LINK_UPDATED',
        link: newLink,
        timestamp: Date.now()
      });
    }
  });

  verificationLinkObserver.observe(targetNode, config);
}

// Extract on load
const pageData = extractFromPage();
verificationLink = pageData.verificationLink || null;

// Send to background
chrome.runtime.sendMessage({ type: 'PAGE_DATA', data: pageData });
if (verificationLink) {
  chrome.runtime.sendMessage({
    type: 'VERIFICATION_LINK_UPDATED',
    link: verificationLink,
    timestamp: Date.now()
  });
}

// Start observer to catch link rotations
startVerificationLinkObserver();

// Re-extract periodically (backup for when observer misses changes)
setInterval(() => {
  const newLink = extractVerificationLink();
  if (newLink && newLink !== verificationLink) {
    verificationLink = newLink;
    console.log('[Handshake Extractor] Periodic check - link updated:', newLink);
    chrome.runtime.sendMessage({
      type: 'VERIFICATION_LINK_UPDATED',
      link: newLink,
      timestamp: Date.now()
    });
  }
}, 2000);

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_PAGE_DATA') {
    sendResponse(extractFromPage());
  } else if (message.type === 'EXTRACT_IFRAME') {
    extractFromIframe(message.iframeIndex).then(sendResponse);
    return true;
  } else if (message.type === 'GET_VERIFICATION_LINK') {
    sendResponse({ link: verificationLink });
  }
});

async function extractFromIframe(index) {
  const iframes = document.querySelectorAll('iframe[src*="withpersona"], iframe[src*="persona"]');
  const iframe = iframes[index];
  if (!iframe) return { error: 'Iframe not found' };

  try {
    // Try to access iframe content (may fail due to CORS)
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    return {
      url: iframe.src,
      cookies: doc.cookie,
      localStorage: getStorageFromIframe(doc, 'localStorage'),
      sessionStorage: getStorageFromIframe(doc, 'sessionStorage'),
      bodyText: doc.body?.innerText?.substring(0, 5000)
    };
  } catch (e) {
    return { error: 'Cannot access iframe (cross-origin): ' + e.message, src: iframe.src };
  }
}

function getStorageFromIframe(doc, storageType) {
  try {
    const storage = doc.defaultView[storageType];
    const result = {};
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      result[key] = storage.getItem(key);
    }
    return result;
  } catch (e) {
    return { error: e.message };
  }
}

// Also listen for postMessage from iframe
window.addEventListener('message', (event) => {
  if (event.origin.includes('withpersona.com') || event.origin.includes('persona')) {
    chrome.runtime.sendMessage({
      type: 'IFRAME_MESSAGE',
      origin: event.origin,
      data: event.data
    });
  }
});
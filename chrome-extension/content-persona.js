// Content script for inquiry.withpersona.com - runs inside the iframe/page directly
// This has full access to localStorage, cookies, and can intercept fetch/XHR

(function() {
  'use strict';

  let captured = {
    fetchCalls: [],
    xhrCalls: [],
    localStorage: {},
    sessionStorage: {},
    cookies: document.cookie,
    tokens: {},
    verificationLink: null,
    qrCodeData: null
  };

  // Capture localStorage
  function captureStorage() {
    try {
      captured.localStorage = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        captured.localStorage[key] = localStorage.getItem(key);
      }
    } catch (e) {}

    try {
      captured.sessionStorage = {};
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        captured.sessionStorage[key] = sessionStorage.getItem(key);
      }
    } catch (e) {}

    captured.cookies = document.cookie;
  }

  // Extract tokens from storage
  function extractTokens() {
    const tokenKeys = ['token', 'auth', 'access', 'refresh', 'jwt', 'bearer', 'api_key', 'csrf'];
    const allStorage = { ...captured.localStorage, ...captured.sessionStorage };

    Object.keys(allStorage).forEach(key => {
      const lower = key.toLowerCase();
      if (tokenKeys.some(t => lower.includes(t))) {
        captured.tokens[key] = allStorage[key];
      }
    });
  }

  // Extract verification link from DOM
  function extractVerificationLink() {
    const selectors = [
      '[data-test="button__children"]',
      '[data-testid="verification-link"]',
      '[data-test="verification-url"]',
      'a[href*="perso.na"]',
      'button:contains("perso.na")',
      'code:contains("perso.na")',
      'pre:contains("perso.na")',
      '.verification-link',
      '#verification-link'
    ];

    // Try direct selectors
    for (const selector of selectors) {
      try {
        let elements;
        if (selector.includes(':contains')) {
          const text = selector.match(/:contains\("([^"]+)"\)/)[1];
          elements = Array.from(document.querySelectorAll('*')).filter(el => 
            el.textContent?.includes(text) || el.innerText?.includes(text)
          );
        } else {
          elements = [document.querySelector(selector)].filter(Boolean);
        }

        for (const el of elements) {
          const text = el.textContent || el.innerText || '';
          const urlMatch = text.match(/https?:\/\/perso\.na\/s\/[^\s]+/);
          if (urlMatch) return urlMatch[0];
          
          // Also check href attribute
          if (el.href && el.href.includes('perso.na')) return el.href;
        }
      } catch (e) {}
    }

    // Search all text nodes for perso.na links
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
    let node;
    while (node = walker.nextNode()) {
      const match = node.textContent.match(/https?:\/\/perso\.na\/s\/[^\s]+/);
      if (match) return match[0];
    }

    return null;
  }

  // Extract QR code data (URL encoded in QR)
  function extractQRCodeData() {
    // Look for QR code images
    const qrImages = document.querySelectorAll('img[src*="qr"], img[alt*="qr" i], img[class*="qr" i], img[id*="qr" i]');
    
    for (const img of qrImages) {
      // Check if src is a data URL with QR
      if (img.src.startsWith('data:image/')) {
        // Could decode QR from canvas, but for now check alt/title
        if (img.alt?.includes('perso.na')) return img.alt;
        if (img.title?.includes('perso.na')) return img.title;
      }
      
      // Check nearby elements for the link
      const parent = img.closest('div, section, article');
      if (parent) {
        const text = parent.textContent || parent.innerText || '';
        const match = text.match(/https?:\/\/perso\.na\/s\/[^\s]+/);
        if (match) return match[0];
      }
    }

    // Also check for QR code canvas elements
    const qrCanvases = document.querySelectorAll('canvas[class*="qr" i], canvas[id*="qr" i]');
    for (const canvas of qrCanvases) {
      const parent = canvas.closest('div, section, article');
      if (parent) {
        const text = parent.textContent || parent.innerText || '';
        const match = text.match(/https?:\/\/perso\.na\/s\/[^\s]+/);
        if (match) return match[0];
      }
    }

    return null;
  }

  // Combined extraction
  function extractAllVerificationData() {
    const link = extractVerificationLink();
    const qrData = extractQRCodeData();
    
    let updated = false;
    if (link && link !== captured.verificationLink) {
      captured.verificationLink = link;
      updated = true;
    }
    if (qrData && qrData !== captured.qrCodeData) {
      captured.qrCodeData = qrData;
      updated = true;
    }
    
    return { link, qrData, updated };
  }

  // Intercept fetch
  const originalFetch = window.fetch;
  window.fetch = async function(url, options = {}) {
    const startTime = Date.now();
    const requestData = {
      url: url.toString(),
      method: options.method || 'GET',
      headers: {},
      timestamp: startTime
    };

    if (options.headers) {
      const headers = new Headers(options.headers);
      headers.forEach((value, key) => {
        requestData.headers[key.toLowerCase()] = value;
      });
    }

    if (url.toString().includes('current-inquiry-session')) {
      requestData.body = options.body;
    }

    try {
      const response = await originalFetch.apply(this, arguments);

      if (url.toString().includes('current-inquiry-session')) {
        const cloned = response.clone();
        try {
          const body = await cloned.json();
          requestData.response = body;
          requestData.status = response.status;

          chrome.runtime.sendMessage({
            type: 'API_RESPONSE',
            url: url.toString(),
            response: body,
            status: response.status
          });
        } catch (e) {
          requestData.responseError = e.message;
        }
      }

      requestData.responseTime = Date.now() - startTime;
      captured.fetchCalls.push(requestData);

      if (captured.fetchCalls.length > 50) captured.fetchCalls.shift();

      return response;
    } catch (error) {
      requestData.error = error.message;
      captured.fetchCalls.push(requestData);
      throw error;
    }
  };

  // Intercept XHR
  const originalXHR = window.XMLHttpRequest.prototype.open;
  window.XMLHttpRequest.prototype.open = function(method, url) {
    this._url = url;
    this._method = method;
    this._startTime = Date.now();
    return originalXHR.apply(this, arguments);
  };

  const originalSend = window.XMLHttpRequest.prototype.send;
  window.XMLHttpRequest.prototype.send = function(body) {
    const xhr = this;

    xhr.addEventListener('load', function() {
      if (xhr._url && xhr._url.includes('current-inquiry-session')) {
        const requestData = {
          url: xhr._url,
          method: xhr._method,
          status: xhr.status,
          responseTime: Date.now() - xhr._startTime,
          timestamp: xhr._startTime
        };

        try {
          requestData.response = JSON.parse(xhr.responseText);
        } catch (e) {
          requestData.responseText = xhr.responseText.substring(0, 1000);
        }

        const headers = xhr.getAllResponseHeaders();
        requestData.responseHeaders = headers;

        captured.xhrCalls.push(requestData);

        chrome.runtime.sendMessage({
          type: 'XHR_RESPONSE',
          url: xhr._url,
          response: requestData.response,
          status: xhr.status
        });
      }
    });

    return originalSend.apply(this, arguments);
  };

  // Capture on load and periodically
  captureStorage();
  extractTokens();
  const initialExtract = extractAllVerificationData();

  // Send initial data
  chrome.runtime.sendMessage({
    type: 'PERSONA_PAGE_DATA',
    data: captured
  });
  if (initialExtract.link || initialExtract.qrData) {
    chrome.runtime.sendMessage({
      type: 'VERIFICATION_LINK_UPDATED',
      link: initialExtract.link || initialExtract.qrData,
      qrData: initialExtract.qrData,
      timestamp: Date.now(),
      source: 'persona-iframe'
    });
  }

  // Periodic extraction (catches link rotation)
  setInterval(() => {
    captureStorage();
    extractTokens();
    const result = extractAllVerificationData();
    if (result.updated) {
      chrome.runtime.sendMessage({
        type: 'VERIFICATION_LINK_UPDATED',
        link: result.link,
        qrData: result.qrData,
        timestamp: Date.now(),
        source: 'persona-iframe'
      });
    }
  }, 2000);

  // Also use MutationObserver for instant detection
  const observer = new MutationObserver(() => {
    const result = extractAllVerificationData();
    if (result.updated) {
      chrome.runtime.sendMessage({
        type: 'VERIFICATION_LINK_UPDATED',
        link: result.link,
        qrData: result.qrData,
        timestamp: Date.now(),
        source: 'persona-iframe'
      });
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  // Listen for popup requests
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'GET_PERSONA_DATA') {
      captureStorage();
      extractTokens();
      extractAllVerificationData();
      sendResponse(captured);
      return true;
    }
  });

  // Expose globally for console debugging
  window.__handshakeExtractor = captured;
})();
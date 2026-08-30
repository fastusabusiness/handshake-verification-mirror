import fetch from 'node-fetch';

const API_BASE = 'https://inquiry.withpersona.com/api/internal/verify/v1';
const ENDPOINT = '/current-inquiry-session';

// Auth headers from environment variables
function getAuthHeaders() {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    'Accept': 'application/json',
  };

  if (process.env.AUTHORIZATION) {
    headers.Authorization = process.env.AUTHORIZATION;
  }
  if (process.env.X_API_KEY) {
    headers['x-api-key'] = process.env.X_API_KEY;
  }
  if (process.env.COOKIE) {
    headers.Cookie = process.env.COOKIE;
  }

  return headers;
}

function extractUrlFromResponse(data) {
  if (data.url) return data.url;
  if (data.link) return data.link;
  if (data.verificationUrl) return data.verificationUrl;
  if (data.session && data.session.url) return data.session.url;
  if (data.code) return `https://perso.na/s/${data.code}`;

  const text = JSON.stringify(data);
  const match = text.match(/https?:\/\/[^\s]+/);
  if (match) return match[0];

  return null;
}

export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    let sessionData = null;

    // Try GET first
    try {
      const getRes = await fetch(`${API_BASE}${ENDPOINT}`, {
        method: 'GET',
        headers: getAuthHeaders(),
      });

      if (getRes.ok) {
        sessionData = await getRes.json();
      }
    } catch (e) {
      console.log('GET failed:', e.message);
    }

    // Try PATCH with proper body if GET failed
    if (!sessionData) {
      try {
        const patchRes = await fetch(`${API_BASE}${ENDPOINT}`, {
          method: 'PATCH',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            data: {
              type: 'inquiry-session',
              id: 'iqse_AXpcAZtCFWqJWCD4jtrroAcnwf1gSv' // fallback, will be updated from GET if it worked
            }
          }),
        });

        if (patchRes.ok) {
          sessionData = await patchRes.json();
        }
      } catch (e) {
        console.log('PATCH failed:', e.message);
      }
    }

    if (!sessionData) {
      return res.status(500).json({ 
        error: 'Failed to fetch session data from Handshake AI API',
        hint: 'Check AUTHORIZATION, X_API_KEY, COOKIE environment variables'
      });
    }

    // Extract inquiry ID and session ID
    const sessionId = sessionData.data?.id;
    const inquiryId = sessionData.data?.relationships?.inquiry?.data?.id;

    // Construct verification link
    let verificationUrl = null;
    if (inquiryId) {
      const shortCode = inquiryId.replace('inq_', '');
      verificationUrl = `https://perso.na/s/${shortCode}`;
    } else if (sessionId) {
      const shortCode = sessionId.replace('iqse_', '');
      verificationUrl = `https://perso.na/s/${shortCode}`;
    }

    return res.status(200).json({
      url: verificationUrl,
      sessionId: sessionId,
      inquiryId: inquiryId,
      sessionData: sessionData,
      timestamp: Date.now(),
      note: 'Verification link rotates every 10s. Actual link must be captured from browser DOM via Chrome extension.'
    });
  } catch (error) {
    console.error('Proxy error:', error.message);
    return res.status(500).json({ error: error.message });
  }
}
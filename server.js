import express from 'express';
import fetch from 'node-fetch';

const app = express();
const PORT = 3001;
const API_BASE = 'https://inquiry.withpersona.com/api/internal/verify/v1';
const ENDPOINT = '/current-inquiry-session';

// CONFIGURE AUTH HEADERS BELOW - get these from your Handshake AI account
const AUTH_HEADERS = {
  // Option 1: Bearer token (JWT from Handshake AI)
  Authorization: 'Bearer eyJraWQiOiJlMzUyMzQ0ZGE0YjBjNmJmM2NkMjA1OWI4NGY3MjI0MzMzZDY0ZjI4MmMzNWZmYTZkNjYyZDAxZmY5OGY0NzlkIiwiYWxnIjoiUlMyNTYifQ.eyJzdWIiOiJpcXNlX0FYcGNBWnRDRldxSldDRDRqdHJyb0FjbndmMWdTdiIsImF1ZCI6InBlcnNvbmEtdmVyaWZ5IiwiaXNzIjoid2l0aHBlcnNvbmEuY29tIiwiaWF0IjoxNzg4MDQ3Njc3LCJuYmYiOjE3ODgwNDc2NzcsImV4cCI6MTc4ODEzNDA3NiwianRpIjoiYWQ0OWRjMmYtYTY2OC00MmU5LWJhMmMtZTgwMmQ1NzEzZDNhIiwiaW5xdWlyeV9pZCI6ImlucV9BWHBjQVp0RjE3TXJMMlZjejdlUnNkcFJEOGV2TlIiLCJlbnZpcm9ubWVudF9pZCI6ImVudl8zcnlSN1lqcTVSOFpDSm5LeFlxS1ZSRG1YNW11In0.hJ2izoYF2brTxyUnBJRz05IXAfLCtUIGB3S5PRYb-kJAGQ58JqZTFaYRrEUSM_PW6ItktRoH7BjdHVE2KZOiQTLRYwuv7lQsQlxHT3BPJ5IBPmaNZWHej47Pvx4SmsbzeZZgXY3gRDvZfHKqLJg_tHsdAciXf-eQ0cS5oVRdb5l4yH3lunOc2UnPQPQlsQbsUtRk9U7TKvG5bRoQWF7mrmFnTB-dadIjNNrU0OSl3m4cAyHsnsfkDO16ALnqJ9jOyruvOlaNkmaW39Gh4QTdFxw7N_g1zvwI1vm1kdlfE0PFhSK6jEawEgUSYS0xuuqEJDdpB5miH3C4TivvUp8gTA',

  // Option 3: Cookies (as backup)
  Cookie: '_hjSessionUser_3819523=eyJpZCI6IjY0OGNjYzU4LThiZjEtNTQ1ZC1iNjI2LWJkYWUwYTIyNjQ4MiIsImNyZWF0ZWQiOjE3ODgwNDI5Njg1NDQsImV4aXN0aW5nIjp0cnVlfQ==; __cf_bm=pkTjCnpUXcGc8d4tfrOnlUe0bv3Yfp6YqTTB4c1UZ5A-1788047675.555584-1.0.1.1-T_AUK7yWNrRMkG5geJ_UGdorwJ65Uu8cszucfeRM2kYtL9tmUEL08sDBtZ1S6IybjgEvEGtx8epUDKzSg9BjyKD8_uUfx.lhfI8Nr6Nz4dtXdER8dXoPtX1INyzhDbZI; _iidt=KC2kyG9TnEpyoq2m/6SOLC0F/26ucQ4/rAnRqjnwK3Fyhmw46oiAKLAbkjrB2rSJUM7j+l6Lsr8LrUH344gH6LeKciCtrtddrYsHsnQ='
};

// Build fetch headers from config
function getFetchHeaders() {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    'Accept': 'application/json',
  };

  if (AUTH_HEADERS.Authorization) {
    headers.Authorization = AUTH_HEADERS.Authorization;
  }
  if (AUTH_HEADERS['x-api-key']) {
    headers['x-api-key'] = AUTH_HEADERS['x-api-key'];
  }
  if (AUTH_HEADERS.Cookie) {
    headers.Cookie = AUTH_HEADERS.Cookie;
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

app.use(express.static('.'));

app.get('/api/link', async (req, res) => {
  try {
    let sessionData = null;

    // Try GET first
    try {
      const getRes = await fetch(`${API_BASE}${ENDPOINT}`, {
        method: 'GET',
        headers: getFetchHeaders(),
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
          headers: getFetchHeaders(),
          body: JSON.stringify({
            data: {
              type: 'inquiry-session',
              id: 'iqse_AXpcAZtCFWqJWCD4jtrroAcnwf1gSv'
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
        error: 'Failed to fetch session data from Handshake AI API' 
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

    res.json({
      url: verificationUrl,
      sessionId: sessionId,
      inquiryId: inquiryId,
      sessionData: sessionData,
      timestamp: Date.now(),
      note: 'Verification link rotates every 10s. Actual link must be captured from browser DOM via Chrome extension.'
    });
  } catch (error) {
    console.error('Proxy error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Proxy running at http://localhost:${PORT}`);
  console.log(`Frontend: http://localhost:${PORT}`);
});
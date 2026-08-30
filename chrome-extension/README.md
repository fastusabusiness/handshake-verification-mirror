# Handshake AI Token Extractor - Chrome Extension

Extracts auth tokens, cookies, and session data from Handshake AI verification pages/iframes.

## Installation

1. **Convert icon** (one-time):
   ```bash
   # Option 1: Online - use https://convertio.co/svg-png/
   # Option 2: CLI (if you have imagemagick)
   magick icon.svg -resize 128x128 icon.png
   
   # Create all sizes
   magick icon.svg -resize 16x16 icon16.png
   magick icon.svg -resize 48x48 icon48.png
   magick icon.svg -resize 128x128 icon128.png
   ```

2. **Load in Chrome**:
   - Open `chrome://extensions/`
   - Enable **Developer mode** (top right)
   - Click **Load unpacked**
   - Select the `chrome-extension` folder

3. **Use**:
   - Navigate to your Handshake AI verification page
   - Click the extension icon in toolbar
   - View captured auth headers, cookies, tokens, and API calls
   - Click **"Copy Server Config"** to get the exact config for `server.js`

## What it captures

| Tab | Data |
|-----|------|
| **Auth Headers** | `Authorization`, `Cookie`, `x-api-key`, `x-csrf-token` from network requests |
| **Cookies** | All cookies from `withpersona.com` domain |
| **Storage** | localStorage/sessionStorage from main page and iframes |
| **API Calls** | Full request/response for `current-inquiry-session` endpoint |

## Generated Server Config

The "Copy Server Config" button produces:
```javascript
const AUTH_HEADERS = {
  Authorization: 'Bearer eyJhbGciOiJIUzI1NiIs...',
  Cookie: 'session=abc123; csrf_token=xyz789',
  'x-api-key': 'your-api-key'
};
```

Paste this into your `server.js` to authenticate the proxy.

## Permissions

- `webRequest` - Intercept network requests to capture auth headers
- `cookies` - Read cookies from persona domain
- `host_permissions` - Access to Handshake AI and Persona domains

## Troubleshooting

- **No data showing?** Refresh the Handshake AI page after installing
- **Iframe data missing?** The extension also injects into `withpersona.com` directly
- **CORS errors?** The content script runs inside the iframe context for full access
/**
 * Chess Advisor — Background Service Worker
 *
 * Proxies analysis requests from the content script to the local
 * Stockfish backend.  Includes basic retry logic so transient
 * network hiccups don't surface as hard errors.
 */

const BACKEND_URL = 'http://localhost:8000/analyze';
const MAX_RETRIES = 2;
const RETRY_DELAY = 500; // ms

async function fetchWithRetry(url, options, retries = MAX_RETRIES) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, options);
      return await response.json();
    } catch (err) {
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, RETRY_DELAY));
      } else {
        throw err;
      }
    }
  }
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.action === 'analyze') {
    fetchWithRetry(BACKEND_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ fen: request.fen }),
    })
      .then(data => sendResponse(data))
      .catch(err  => sendResponse({ error: err.message }));

    return true; // keep message channel open for async response
  }
});

<![CDATA[<p align="center">
  <img src="banner.png" alt="Chess Advisor Banner" width="100%"/>
</p>

<h1 align="center">♟ Chess Advisor</h1>

<p align="center">
  <b>A real-time Chrome extension that suggests the best move for both White and Black while you play on Chess.com.</b><br>
  Powered by <b>Stockfish</b> running on a local Python backend.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Chess.com-green?style=flat-square&logo=google-chrome" />
  <img src="https://img.shields.io/badge/Engine-Stockfish-blue?style=flat-square" />
  <img src="https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square&logo=fastapi" />
  <img src="https://img.shields.io/badge/Manifest-V3-yellow?style=flat-square" />
</p>

---

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Setup & Installation](#setup--installation)
- [File-by-File Breakdown](#file-by-file-breakdown)
  - [manifest.json](#1-extensionmanifestjson)
  - [content.js](#2-extensioncontentjs)
  - [background.js](#3-extensionbackgroundjs)
  - [popup.html](#4-extensionpopuphtml)
  - [main.py](#5-backendmainpy)
- [API Reference](#api-reference)
- [How It Works](#how-it-works)
- [Troubleshooting](#troubleshooting)

---

## Features

| Feature | Description |
|---|---|
| 🎯 **Dual-side suggestions** | Shows best move for **both** White and Black simultaneously |
| ➡️ **Arrow overlay** | Draws a green arrow directly on the board for the current side's best move |
| ⚡ **Mid-game activation** | Works even if you enable the extension **after** a game has started |
| 🔄 **Auto-reconnect** | Detects when you navigate to a new game and re-attaches automatically |
| 🧊 **Glassmorphism UI** | Premium floating panel with blur effects and smooth animations |
| 🛡️ **Crash recovery** | Stockfish auto-restarts on crash; backend retries on network hiccups |
| 🔴 **Remote shutdown** | Terminate the Python backend directly from the extension popup |

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Chess.com Tab                     │
│                                                     │
│  ┌─────────────┐    chrome.runtime     ┌──────────┐ │
│  │ content.js  │ ──── .sendMessage ──▶ │background│ │
│  │ (reads DOM, │ ◀── (sendResponse) ── │   .js    │ │
│  │  draws UI)  │                       │ (proxy)  │ │
│  └─────────────┘                       └────┬─────┘ │
│                                             │       │
└─────────────────────────────────────────────┼───────┘
                                              │ HTTP POST
                                              ▼
                                   ┌──────────────────┐
                                   │  FastAPI Backend  │
                                   │   (main.py)       │
                                   │    port 8000      │
                                   │        │          │
                                   │        ▼          │
                                   │   ┌──────────┐    │
                                   │   │Stockfish │    │
                                   │   │ Engine   │    │
                                   │   └──────────┘    │
                                   └──────────────────┘
```

---

## Project Structure

```
chess-advisor/
├── extension/                # Chrome extension (Manifest V3)
│   ├── manifest.json         # Extension configuration & permissions
│   ├── content.js            # Injected into Chess.com — reads board, draws UI
│   ├── background.js         # Service worker — proxies API calls to backend
│   └── popup.html            # Extension popup — status panel & controls
│
├── backend/                  # Python REST API
│   ├── main.py               # FastAPI server with Stockfish integration
│   ├── requirements.txt      # Python dependencies
│   └── venv/                 # Virtual environment (not committed)
│
├── banner.png                # Repository banner image
└── README.md                 # This file
```

> **Note:** The `stockfish/` directory containing the Stockfish binary sits one level above `chess-advisor/` and is not part of the extension itself.

---

## Setup & Installation

### Prerequisites

- **Python 3.10+**
- **Google Chrome** (or Chromium-based browser)
- **Stockfish binary** — download from [stockfishchess.org](https://stockfishchess.org/download/)

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/chess-advisor.git
cd chess-advisor
```

### 2. Set up the backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS / Linux

pip install -r requirements.txt
```

### 3. Configure Stockfish path

Open `backend/main.py` and update the `STOCKFISH_PATH` variable to point to your Stockfish binary:

```python
STOCKFISH_PATH = r"C:\path\to\stockfish.exe"
```

### 4. Start the backend

```bash
python main.py
```

You should see:

```
INFO:     Uvicorn running on http://0.0.0.0:8000
```

### 5. Load the Chrome extension

1. Open `chrome://extensions/` in Chrome
2. Enable **Developer Mode** (top-right toggle)
3. Click **"Load unpacked"**
4. Select the `extension/` folder
5. Navigate to [chess.com](https://www.chess.com) and start a game

---

## File-by-File Breakdown

### 1. `extension/manifest.json`

The extension's configuration file — tells Chrome what the extension does, what permissions it needs, and which scripts to load.

```json
{
  "manifest_version": 3,
  "name": "Chess Advisor",
  "version": "1.0",
  "description": "Shows the best move while you play on Chess.com",
  "permissions": ["scripting", "activeTab"],
  "host_permissions": [
    "*://*.chess.com/*",
    "http://localhost/*"
  ],
  "content_scripts": [
    {
      "matches": ["*://*.chess.com/*"],
      "js": ["content.js"],
      "run_at": "document_idle"
    }
  ],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "Chess Advisor"
  }
}
```

**Key points:**

| Field | Purpose |
|---|---|
| `manifest_version: 3` | Uses the latest Chrome extension manifest format |
| `permissions` | `scripting` allows programmatic script injection; `activeTab` gives access to the current tab |
| `host_permissions` | Grants access to Chess.com pages and the local backend (`localhost`) |
| `content_scripts.matches` | Injects `content.js` into every Chess.com page |
| `content_scripts.run_at` | `"document_idle"` — injects after the page has finished loading |
| `background.service_worker` | Registers `background.js` as the Manifest V3 service worker |
| `action.default_popup` | Opens `popup.html` when the extension icon is clicked |

---

### 2. `extension/content.js`

**The core of the extension.** This script is injected into every Chess.com page. It reads the board, converts the position to FEN notation, sends it to the backend, and renders move suggestions.

#### 2.1 — Configuration & State

```javascript
const API_URL     = 'http://localhost:8000/analyze';
const POLL_MS     = 2000;   // Fallback polling interval
const DEBOUNCE_MS = 400;    // Debounce DOM mutations before re-analysing
const RETRY_MS    = 3000;   // How often to look for the board if missing

let lastFen       = '';     // Cache to avoid re-analysing unchanged positions
let overlayCanvas = null;   // Canvas element for drawing arrows
let statusBox     = null;   // Floating UI panel
let boardObserver = null;   // MutationObserver watching piece movements
```

#### 2.2 — Piece Map

Maps Chess.com's CSS class names to standard FEN characters:

```javascript
const PIECE_MAP = {
  wp: 'P', wr: 'R', wn: 'N', wb: 'B', wq: 'Q', wk: 'K',
  bp: 'p', br: 'r', bn: 'n', bb: 'b', bq: 'q', bk: 'k',
};
```

Chess.com assigns each piece element classes like `piece wp square-15` — `wp` = White Pawn, `square-15` = file 1, rank 5.

#### 2.3 — Board Reading

The `readBoard()` function queries all `.piece` elements and builds an 8×8 grid:

```javascript
function readBoard() {
  const pieces = document.querySelectorAll('.piece');
  if (!pieces.length) return null;

  const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
  let found = false;

  pieces.forEach(el => {
    const cls = [...el.classList];
    const typeClass = cls.find(c => PIECE_MAP[c]);   // Find "wp", "br", etc.
    if (!typeClass) return;

    const piece = PIECE_MAP[typeClass];
    const pos   = parsePiecePosition(el);             // Get file/rank from CSS
    if (pos) {
      grid[pos.rank][pos.file] = piece;
      found = true;
    }
  });

  return found ? grid : null;
}
```

`parsePiecePosition()` extracts coordinates using three fallback strategies:
1. **`square-XY` class** (primary) — e.g., `square-18` → file=0, rank=7
2. **CSS `transform: translate()`** — percentage-based positioning
3. **CSS `top/left` percentages** — older layout method

#### 2.4 — Turn Detection

```javascript
function getTurn() {
  // 1. Active clock indicator (most reliable)
  if (document.querySelector('.clock-white.clock-playerTurn, ...')) return ...;
  if (document.querySelector('.clock-black.clock-playerTurn, ...')) return ...;

  // 2. Move-list parity (even = White, odd = Black)
  const moves = document.querySelectorAll('.move, .white-move, .black-move, ...');
  if (moves.length > 0) return moves.length % 2 === 0 ? 'w' : 'b';

  // 3. Fallback to board orientation
  return getPlayerColor();
}
```

Uses a **priority chain** — clock indicators first (most reliable in live games), then move-list parity (works in all modes), then board orientation as fallback.

#### 2.5 — FEN Conversion

```javascript
function boardToFen(grid, activeColor = 'w') {
  const rows = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '', empty = 0;
    for (let file = 0; file < 8; file++) {
      const pc = grid[rank][file];
      if (pc) { if (empty) { row += empty; empty = 0; } row += pc; }
      else    { empty++; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${activeColor} KQkq - 0 1`;
}
```

Converts the 8×8 grid to [FEN notation](https://en.wikipedia.org/wiki/Forsyth%E2%80%93Edwards_Notation). Uses permissive defaults for castling (`KQkq`) since we can't determine castling rights from the DOM alone.

#### 2.6 — Arrow Overlay

Draws a green arrow on a transparent `<canvas>` overlaid on the board:

```javascript
function drawArrow(fromSq, toSq) {
  const canvas = ensureOverlay();
  const ctx    = canvas.getContext('2d');
  // ... calculate positions, account for board flip ...
  
  // Draw shaft
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  
  // Draw arrowhead
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(/* left wing */);
  ctx.lineTo(/* right wing */);
  ctx.closePath();
  ctx.fill();
}
```

Handles **board flipping** (when playing as Black, the board is rotated 180°).

#### 2.7 — Mid-Game Activation (MutationObserver)

This is the key feature that makes the extension work when enabled mid-game:

```javascript
function waitForBoard() {
  const board = findBoard();
  if (board) {
    attachBoardObserver();   // Watch for piece moves
    analyze();               // Run first analysis immediately
    startPolling();          // Start fallback polling
    return;
  }

  // Board not found — watch for it to appear
  const bodyObs = new MutationObserver((_mutations, obs) => {
    if (findBoard()) {
      obs.disconnect();
      attachBoardObserver();
      analyze();
      startPolling();
    }
  });
  bodyObs.observe(document.body, { childList: true, subtree: true });
}
```

**Two-layer observer pattern:**
- **Body observer** — watches `document.body` for the board element to appear (handles mid-game activation, SPA navigation)
- **Board observer** — watches piece DOM changes for instant move detection (no need to wait for the next poll)

If the board disappears (e.g., user navigates away from a game), the system goes back to "waiting for board" mode and automatically re-attaches when a new game starts.

---

### 3. `extension/background.js`

A **service worker** that acts as a proxy between the content script and the backend. Content scripts can't make cross-origin requests directly, so all API calls go through this service worker.

```javascript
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

    return true; // Keep message channel open for async response
  }
});
```

**Key points:**
- **Retry logic** — retries failed requests up to 2 times with a 500ms delay, preventing transient network errors from surfacing
- **`return true`** — critical for async `sendResponse`; tells Chrome to keep the message channel open
- **Error propagation** — sends `{ error: ... }` back to the content script so it can display a status

---

### 4. `extension/popup.html`

The popup that appears when you click the extension icon. Provides a **status dashboard** and **administrative controls**.

**UI Components:**
- **Backend status indicator** — shows "Online" (green) / "Offline" (red)
- **Engine info** — displays the Stockfish version
- **Check Connection button** — manually pings the backend health endpoint
- **Terminate Backend button** — sends a `POST /shutdown` request to gracefully stop the server

```javascript
async function checkStatus() {
  const statusEl = document.getElementById('backend-status');
  try {
    const resp = await fetch('http://localhost:8000/');
    if (resp.ok) {
      statusEl.innerText = 'Online';
      statusEl.style.color = '#22c55e';
    } else {
      statusEl.innerText = 'Error';
      statusEl.style.color = '#ef4444';
    }
  } catch (e) {
    statusEl.innerText = 'Offline';
    statusEl.style.color = '#ef4444';
  }
}
```

The popup checks connection status automatically on open and provides a manual refresh button.

---

### 5. `backend/main.py`

The **Python backend** that runs Stockfish and serves analysis results over HTTP.

#### 5.1 — Stockfish Lifecycle Management

```python
_sf_lock = threading.Lock()
_sf_instance: Stockfish | None = None

def get_stockfish() -> Stockfish:
    """Return the singleton Stockfish instance, recreating it if it died."""
    global _sf_instance
    if _sf_instance is None:
        _sf_instance = _create_stockfish()
    return _sf_instance

def _restart_stockfish() -> None:
    """Kill the current Stockfish process and mark it for re-creation."""
    global _sf_instance
    try:
        if _sf_instance is not None:
            del _sf_instance
    except Exception:
        pass
    _sf_instance = None
```

**Key design decisions:**
- **Singleton pattern** — one Stockfish process shared across all requests
- **Thread lock** (`_sf_lock`) — prevents concurrent access to the engine (Stockfish is not thread-safe)
- **Auto-recovery** — if Stockfish crashes, `_restart_stockfish()` cleans up and the next request creates a fresh instance

#### 5.2 — Safe Move Calculation

```python
def _safe_best_move(sf: Stockfish, fen: str) -> str | None:
    """
    Validates FEN before sending to engine, preventing crashes
    from illegal positions (e.g., flipped turns where the king is in check).
    """
    try:
        if not sf.is_fen_valid(fen):
            return None
        sf.set_fen_position(fen)
        return sf.get_best_move()
    except Exception as exc:
        logger.warning("Best-move failed for FEN %s: %s", fen, exc)
        return None
```

This wrapper is critical — when we flip the turn to get the *other* side's best move, the resulting FEN might represent an illegal position (e.g., a king in check from the "wrong" side). Validating before sending prevents Stockfish from hanging or crashing.

#### 5.3 — The `/analyze` Endpoint

```python
@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    with _sf_lock:
        sf = get_stockfish()
        try:
            # 1. Validate incoming FEN
            if not sf.is_fen_valid(req.fen):
                return {"white_best": None, "black_best": None, "error": "Invalid FEN"}

            # 2. Get best move for the current side
            current_best = _safe_best_move(sf, req.fen)

            # 3. Flip the turn and get best move for the other side
            other_fen = _flip_turn(req.fen)
            other_best = _safe_best_move(sf, other_fen)

            # 4. Map results to White/Black
            white_best = current_best if current_turn == "w" else other_best
            black_best = current_best if current_turn == "b" else other_best

            return {
                "white_best": white_best,
                "black_best": black_best,
                "current_turn": current_turn,
            }
        except Exception:
            _restart_stockfish()  # Auto-recover
            return {"error": "Engine restarted, retry shortly"}
```

The endpoint analyses the position for **both sides** — it first gets the best move for the side whose turn it is, then flips the turn to compute the other side's best response.

#### 5.4 — Graceful Shutdown

```python
@app.post("/shutdown")
def shutdown():
    def _exit():
        time.sleep(0.5)                        # Let the HTTP response be sent
        os.kill(os.getpid(), signal.SIGINT)     # Trigger graceful shutdown

    threading.Thread(target=_exit, daemon=True).start()
    return {"status": "Backend is shutting down..."}
```

Uses a delayed `SIGINT` on a daemon thread so the success response reaches the client before the process terminates.

---

## API Reference

### `GET /`

Health check endpoint.

**Response:**
```json
{
  "status": "running",
  "engine": "Stockfish",
  "depth": 12
}
```

### `POST /analyze`

Analyse a chess position.

**Request body:**
```json
{
  "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1"
}
```

**Response:**
```json
{
  "white_best": "d2d4",
  "black_best": "e7e5",
  "current_turn": "b"
}
```

### `POST /shutdown`

Gracefully terminates the backend process.

**Response:**
```json
{
  "status": "Backend is shutting down..."
}
```

---

## How It Works

```
1. content.js reads all .piece elements from the Chess.com DOM
                          │
2. Builds an 8×8 grid    │   Each piece has classes like:
   from CSS classes ◄─────┘   "piece wp square-15"
                                      │      │
3. Converts grid to FEN              type  position
   "rnbqkbnr/pppp... w KQkq - 0 1"
                          │
4. Sends FEN via          │
   chrome.runtime ────────┤
   .sendMessage()         │
                          ▼
5. background.js proxies to  POST http://localhost:8000/analyze
                          │
                          ▼
6. main.py feeds FEN to Stockfish, gets best moves for both sides
                          │
                          ▼
7. Response flows back:   { "white_best": "e2e4", "black_best": "d7d5" }
                          │
                          ▼
8. content.js updates the floating UI panel
   and draws a green arrow on the board canvas
```

---

## Troubleshooting

| Problem | Solution |
|---|---|
| **Popup shows "Offline"** | Make sure the backend is running: `python main.py` |
| **"Searching for Board…"** | Navigate to an active game on Chess.com |
| **Arrow not showing** | The overlay canvas may be blocked by another extension — try disabling others |
| **"Backend Error"** | Check the terminal running `main.py` for Stockfish errors |
| **Wrong Stockfish path** | Update `STOCKFISH_PATH` in `main.py` to your actual path |
| **Extension not loading** | Go to `chrome://extensions/`, check for errors, and click the refresh button |

---

<p align="center">
  <b>Built with ❤️ using Stockfish, FastAPI, and Chrome Manifest V3</b>
</p>
]]>

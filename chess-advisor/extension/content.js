/**
 * Chess Advisor — Content Script
 *
 * Reads the Chess.com board DOM, converts it to FEN, sends it to the
 * local Stockfish backend, and draws a move-suggestion arrow on the board.
 *
 * Works even when activated mid-game:
 *   • Uses a MutationObserver to detect board/piece changes instantly.
 *   • Falls back to polling every POLL_MS as a safety net.
 *   • Waits for the board element to appear if it isn't present yet.
 */

console.log('♟ CHESS ADVISOR: Extension loaded.');

// ── CONFIG ───────────────────────────────────────────────────────────
const API_URL      = 'http://localhost:8000/analyze';
const POLL_MS      = 2000;   // Fallback polling interval
const DEBOUNCE_MS  = 400;    // Debounce DOM mutations before re-analysing
const RETRY_MS     = 3000;   // How often to look for the board if missing

// ── STATE ────────────────────────────────────────────────────────────
let lastFen        = '';
let overlayCanvas  = null;
let statusBox      = null;
let boardObserver   = null;
let debounceTimer  = null;
let pollTimer      = null;
let boardSearchTimer = null;

// ── PIECE MAP ────────────────────────────────────────────────────────
const PIECE_MAP = {
  wp: 'P', wr: 'R', wn: 'N', wb: 'B', wq: 'Q', wk: 'K',
  bp: 'p', br: 'r', bn: 'n', bb: 'b', bq: 'q', bk: 'k',
};

// ═══════════════════════════════════════════════════════════════════════
//  UI
// ═══════════════════════════════════════════════════════════════════════

/** Inject a global <style> for the pulse animation. */
(function injectStyles() {
  const s = document.createElement('style');
  s.textContent = `
    @keyframes ca-pulse {
      0%, 100% { opacity: 1; }
      50%      { opacity: 0.5; }
    }
  `;
  document.head.appendChild(s);
})();

/** Create or return the floating status panel. */
function ensureStatusBox() {
  if (statusBox && document.body.contains(statusBox)) return statusBox;

  const box = document.createElement('div');
  box.id = 'chess-advisor-status';
  Object.assign(box.style, {
    position:            'fixed',
    top:                 '15px',
    right:               '20px',
    padding:             '0',
    background:          'rgba(13, 13, 20, 0.85)',
    backdropFilter:      'blur(20px) saturate(180%)',
    webkitBackdropFilter:'blur(20px) saturate(180%)',
    color:               '#fff',
    fontFamily:          "'Outfit','Inter',system-ui,-apple-system,sans-serif",
    borderRadius:        '16px',
    border:              '1px solid rgba(255,255,255,0.08)',
    zIndex:              '2147483647',
    pointerEvents:       'none',
    boxShadow:           '0 20px 50px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.05) inset',
    transition:          'all .5s cubic-bezier(.16,1,.3,1)',
    minWidth:            '240px',
    overflow:            'hidden',
  });

  box.innerHTML = `
    <div style="background:linear-gradient(90deg,rgba(34,197,94,.15) 0%,transparent 100%);
                padding:12px 16px;display:flex;align-items:center;gap:12px;
                border-bottom:1px solid rgba(255,255,255,.05)">
      <div style="background:#22c55e;width:32px;height:32px;border-radius:10px;
                  display:flex;align-items:center;justify-content:center;
                  box-shadow:0 0 15px rgba(34,197,94,.4)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
             stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2L19 7V17L12 22L5 17V7L12 2Z"/>
          <polyline points="12 22 12 12 19 7"/>
          <line x1="12" y1="12" x2="5" y2="7"/>
        </svg>
      </div>
      <div style="display:flex;flex-direction:column">
        <span style="font-weight:800;font-size:14px;letter-spacing:-0.02em;color:#fff">
          CHESS ADVISOR
        </span>
        <div style="display:flex;align-items:center;gap:5px">
          <div id="advisor-pulse"
               style="width:6px;height:6px;background:#22c55e;border-radius:50%"></div>
          <span id="advisor-status-text"
                style="font-weight:600;color:#22c55e;font-size:10px;
                       text-transform:uppercase;letter-spacing:.08em">
            Initialising…
          </span>
        </div>
      </div>
    </div>
    <div id="advisor-moves-container" style="padding:16px">
      <div style="color:rgba(255,255,255,.3);font-size:12px;text-align:center;padding:10px 0">
        Waiting for board…
      </div>
    </div>`;

  document.body.appendChild(box);
  statusBox = box;
  return box;
}

/** Update the small status line inside the panel. */
function updateStatus(msg, color = '#22c55e') {
  ensureStatusBox();
  const text  = document.getElementById('advisor-status-text');
  const pulse = document.getElementById('advisor-pulse');
  if (text)  { text.innerText = msg; text.style.color = color; }
  if (pulse) {
    pulse.style.background = color;
    pulse.style.boxShadow  = `0 0 8px ${color}`;
    pulse.style.animation  = msg.includes('Thinking') ? 'ca-pulse 1s infinite' : 'none';
  }
}

/** Render the recommended-move cards. */
function updateMoves(whiteMove, blackMove, turn) {
  ensureStatusBox();
  const container = document.getElementById('advisor-moves-container');
  if (!container) return;

  const active = (side) => side === turn;
  const accent = 'rgba(34,197,94,';

  function card(label, move, color, isActive) {
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;
                  padding:10px 14px;
                  background:${isActive ? accent + '.08)' : 'rgba(255,255,255,.02)'};
                  border-radius:12px;
                  border:1px solid ${isActive ? accent + '.2)' : 'rgba(255,255,255,.05)'}">
        <div style="display:flex;align-items:center;gap:10px">
          <div style="width:8px;height:8px;background:${color};border-radius:2px;
                      ${color === '#555' ? 'border:1px solid rgba(255,255,255,.2)' : ''}"></div>
          <span style="color:rgba(255,255,255,.8);font-size:13px;font-weight:500">${label}</span>
        </div>
        <span style="color:${isActive ? '#22c55e' : '#fff'};font-weight:800;
                     font-family:'JetBrains Mono','Fira Code',monospace;font-size:16px">
          ${move || '---'}
        </span>
      </div>`;
  }

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px">
      <span style="font-size:10px;font-weight:700;color:rgba(255,255,255,.4);
                   text-transform:uppercase;letter-spacing:.05em">Recommended Path</span>
      ${card('White', whiteMove, '#fff', active('w'))}
      ${card('Black', blackMove, '#555', active('b'))}
    </div>`;
}

// ═══════════════════════════════════════════════════════════════════════
//  BOARD READING
// ═══════════════════════════════════════════════════════════════════════

/** Return the board element or null. */
function findBoard() {
  return document.querySelector(
    'wc-chess-board, chess-board, .board, #board-single, #board-puzzles, [id^="board-"]'
  );
}

/** Determine which colour the local player is (board orientation). */
function getPlayerColor() {
  const board = findBoard();
  if (!board) return 'w';
  // Chess.com toggles a "flipped" class when playing black
  return board.classList.contains('flipped') ? 'b' : 'w';
}

/**
 * Infer whose turn it is.
 *
 * Priority:
 *  1. Active clock indicator (most reliable in live games).
 *  2. Move-list parity (works in any game mode).
 *  3. Fallback to board orientation.
 */
function getTurn() {
  // 1. Active clock
  if (document.querySelector('.clock-white.clock-playerTurn, .clock-bottom.clock-playerTurn'))
    return getPlayerColor();
  if (document.querySelector('.clock-black.clock-playerTurn, .clock-top.clock-playerTurn')) {
    return getPlayerColor() === 'w' ? 'b' : 'w';
  }

  // Also try the old class names
  const wClock = document.querySelector('.clock-white.clock-active');
  const bClock = document.querySelector('.clock-black.clock-active');
  if (wClock) return 'w';
  if (bClock) return 'b';

  // 2. Move-list parity — count <move> elements or vertical-move-list items
  const moves = document.querySelectorAll(
    '.move, .white-move, .black-move, vertical-move-list .move-text-component'
  );
  if (moves.length > 0) {
    // Even count → white to move, odd → black
    return moves.length % 2 === 0 ? 'w' : 'b';
  }

  // 3. Fallback
  return getPlayerColor();
}

/** Parse the file/rank of a piece element from its CSS classes or inline style. */
function parsePiecePosition(el) {
  const classList = [...el.classList];

  // Chess.com primary: class like "square-18" → file=1, rank=8
  const sqClass = classList.find(c => /^square-\d{2,}$/.test(c));
  if (sqClass) {
    const digits = sqClass.replace('square-', '');
    const file = parseInt(digits[0], 10) - 1;
    const rank = parseInt(digits[1], 10) - 1;
    if (file >= 0 && file < 8 && rank >= 0 && rank < 8) return { file, rank };
  }

  // Fallback: CSS transform translate (percentage-based, 100% per square)
  const style = el.getAttribute('style') || '';

  const trMatch =
    style.match(/translate\(\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*\)/) ||
    style.match(/translate3d\(\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*/);
  if (trMatch) {
    const file = Math.round(parseFloat(trMatch[1]) / 100);
    const rank = 7 - Math.round(parseFloat(trMatch[2]) / 100);
    if (file >= 0 && file < 8 && rank >= 0 && rank < 8) return { file, rank };
  }

  // Fallback: top/left percentage
  const leftM = style.match(/left:\s*([\d.]+)%/);
  const topM  = style.match(/top:\s*([\d.]+)%/);
  if (leftM && topM) {
    const file = Math.round(parseFloat(leftM[1]) / 12.5);
    const rank = 7 - Math.round(parseFloat(topM[1]) / 12.5);
    if (file >= 0 && file < 8 && rank >= 0 && rank < 8) return { file, rank };
  }

  return null;
}

/**
 * Read every piece on the board and return an 8×8 grid,
 * or null if no board / pieces are detected.
 */
function readBoard() {
  const pieces = document.querySelectorAll('.piece');
  if (!pieces.length) return null;

  const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
  let found = false;

  pieces.forEach(el => {
    const cls = [...el.classList];

    // Chess.com piece classes: two-char like "wp", "br", etc.
    const typeClass = cls.find(c => PIECE_MAP[c]);
    if (!typeClass) return;

    const piece = PIECE_MAP[typeClass];
    const pos   = parsePiecePosition(el);
    if (pos && pos.file >= 0 && pos.file < 8 && pos.rank >= 0 && pos.rank < 8) {
      grid[pos.rank][pos.file] = piece;
      found = true;
    }
  });

  return found ? grid : null;
}

// ═══════════════════════════════════════════════════════════════════════
//  FEN CONVERSION
// ═══════════════════════════════════════════════════════════════════════

function boardToFen(grid, activeColor = 'w') {
  const rows = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const pc = grid[rank][file];
      if (pc) {
        if (empty) { row += empty; empty = 0; }
        row += pc;
      } else {
        empty++;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  // We can't know castling/en-passant from DOM alone, so use permissive defaults
  return `${rows.join('/')} ${activeColor} KQkq - 0 1`;
}

// ═══════════════════════════════════════════════════════════════════════
//  ARROW OVERLAY
// ═══════════════════════════════════════════════════════════════════════

function ensureOverlay() {
  if (overlayCanvas && document.body.contains(overlayCanvas)) return overlayCanvas;
  const c = document.createElement('canvas');
  c.id = 'chess-advisor-overlay';
  Object.assign(c.style, {
    position:      'fixed',
    top:           '0',
    left:          '0',
    width:         '100vw',
    height:        '100vh',
    pointerEvents: 'none',
    zIndex:        '9999',
  });
  document.body.appendChild(c);
  overlayCanvas = c;
  return c;
}

function squareToXY(square, rect, flipped) {
  const file = square.charCodeAt(0) - 97;
  const rank = parseInt(square[1], 10) - 1;
  const sq   = rect.width / 8;
  const x = flipped
    ? rect.left + (7 - file) * sq + sq / 2
    : rect.left + file * sq + sq / 2;
  const y = flipped
    ? rect.top + rank * sq + sq / 2
    : rect.top + (7 - rank) * sq + sq / 2;
  return { x, y };
}

function drawArrow(fromSq, toSq) {
  const canvas = ensureOverlay();
  const ctx    = canvas.getContext('2d');
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const board = findBoard();
  if (!board) return;
  const rect = board.getBoundingClientRect();

  const flipped = getPlayerColor() === 'b';
  const from = squareToXY(fromSq, rect, flipped);
  const to   = squareToXY(toSq,   rect, flipped);

  const sq       = rect.width / 8;
  const headLen  = sq * 0.35;
  const lineW    = sq * 0.13;
  const angle    = Math.atan2(to.y - from.y, to.x - from.x);
  const shorten  = headLen * 0.6;
  const ex = to.x - Math.cos(angle) * shorten;
  const ey = to.y - Math.sin(angle) * shorten;

  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.strokeStyle = '#22c55e';
  ctx.fillStyle   = '#22c55e';
  ctx.lineWidth   = lineW;
  ctx.lineCap     = 'round';

  // Shaft
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - headLen * Math.cos(angle - Math.PI / 6),
             to.y - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(to.x - headLen * Math.cos(angle + Math.PI / 6),
             to.y - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function clearOverlay() {
  if (!overlayCanvas) return;
  const ctx = overlayCanvas.getContext('2d');
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
}

// ═══════════════════════════════════════════════════════════════════════
//  ANALYSIS LOOP
// ═══════════════════════════════════════════════════════════════════════

/** Core analysis: read board → build FEN → call backend → draw arrow. */
async function analyze() {
  const grid = readBoard();
  if (!grid) {
    updateStatus('Searching for Board…', '#aaa');
    clearOverlay();
    return;
  }

  const turn = getTurn();
  const fen  = boardToFen(grid, turn);

  // Skip if nothing changed
  if (fen === lastFen) return;
  lastFen = fen;

  console.log('♟ Analysing FEN:', fen);
  updateStatus('Thinking…');

  try {
    chrome.runtime.sendMessage({ action: 'analyze', fen }, (data) => {
      if (chrome.runtime.lastError) {
        console.warn('♟ Message error:', chrome.runtime.lastError.message);
        updateStatus('Extension Error', '#ef4444');
        return;
      }

      if (!data || data.error) {
        updateStatus('Backend Error', '#ef4444');
        return;
      }

      const { white_best: wMove, black_best: bMove, current_turn: rTurn } = data;
      updateMoves(wMove, bMove, rTurn);

      // Draw arrow for the side whose turn it currently is
      const move = rTurn === 'w' ? wMove : bMove;
      if (move && move.length >= 4) {
        drawArrow(move.slice(0, 2), move.slice(2, 4));
      } else {
        clearOverlay();
      }

      updateStatus('Analysing', '#22c55e');
    });
  } catch (e) {
    console.error('♟ Analysis error:', e);
    updateStatus('Extension Error', '#ef4444');
    clearOverlay();
  }
}

// ═══════════════════════════════════════════════════════════════════════
//  BOARD DETECTION & OBSERVERS
// ═══════════════════════════════════════════════════════════════════════

/**
 * Attach a MutationObserver to the board element so we react to
 * piece moves instantly rather than waiting for the next poll tick.
 */
function attachBoardObserver() {
  if (boardObserver) boardObserver.disconnect();

  const board = findBoard();
  if (!board) return false;

  boardObserver = new MutationObserver(() => {
    // Debounce rapid mutations (e.g. animations)
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(analyze, DEBOUNCE_MS);
  });

  boardObserver.observe(board, {
    childList:  true,
    subtree:    true,
    attributes: true,
    attributeFilter: ['class', 'style'],
  });

  console.log('♟ Board observer attached.');
  return true;
}

/**
 * Wait for the board element to appear in the DOM.
 * Keeps retrying until found, then starts analysis.
 */
function waitForBoard() {
  const board = findBoard();
  if (board) {
    console.log('♟ Board found — starting analysis.');
    ensureStatusBox();
    attachBoardObserver();
    analyze();
    startPolling();
    return;
  }

  // Board not present yet — watch for it
  updateStatus('Waiting for game…', '#aaa');
  console.log('♟ Board not found, retrying…');

  // Use a body-level MutationObserver to detect when the board element is added
  const bodyObs = new MutationObserver((_mutations, obs) => {
    if (findBoard()) {
      obs.disconnect();
      clearInterval(boardSearchTimer);
      console.log('♟ Board appeared via mutation.');
      ensureStatusBox();
      attachBoardObserver();
      analyze();
      startPolling();
    }
  });
  bodyObs.observe(document.body, { childList: true, subtree: true });

  // Also keep a slow interval as a fallback
  boardSearchTimer = setInterval(() => {
    if (findBoard()) {
      clearInterval(boardSearchTimer);
      bodyObs.disconnect();
      console.log('♟ Board appeared via polling.');
      ensureStatusBox();
      attachBoardObserver();
      analyze();
      startPolling();
    }
  }, RETRY_MS);
}

/** Start the fallback polling loop. */
function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    // Re-attach observer if it was lost (e.g. board DOM replaced after navigation)
    if (!findBoard()) {
      clearInterval(pollTimer);
      pollTimer = null;
      lastFen = '';
      updateStatus('Board lost — waiting…', '#aaa');
      clearOverlay();
      waitForBoard();
      return;
    }
    analyze();
  }, POLL_MS);
}

/** Handle window resize — redraw the arrow at the correct position. */
window.addEventListener('resize', () => {
  if (lastFen) analyze();
});

// ── BOOT ─────────────────────────────────────────────────────────────
ensureStatusBox();
waitForBoard();
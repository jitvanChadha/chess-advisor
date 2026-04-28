"""
Chess Advisor Backend
Serves best-move analysis via Stockfish over a local REST API.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import os
import signal
import threading
import time
import logging

from stockfish import Stockfish

# ── Logging ──────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("chess-advisor")

# ── App ──────────────────────────────────────────────────────────────
app = FastAPI(title="Chess Advisor", version="1.1")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "GET"],
    allow_headers=["Content-Type"],
)

# ── Stockfish Setup ──────────────────────────────────────────────────
STOCKFISH_PATH = (
    r"C:\Users\manan\OneDrive\Desktop\ChessProject"
    r"\stockfish\stockfish-windows-x86-64-avx2.exe"
)

if not os.path.exists(STOCKFISH_PATH):
    logger.error("Stockfish binary not found at %s", STOCKFISH_PATH)

SF_PARAMS = {
    "Threads": 2,
    "Minimum Thinking Time": 20,
    "Hash": 64,
}
SF_DEPTH = 12

_sf_lock = threading.Lock()
_sf_instance: Stockfish | None = None


def _create_stockfish() -> Stockfish:
    """Create a fresh Stockfish instance."""
    sf = Stockfish(path=STOCKFISH_PATH, depth=SF_DEPTH, parameters=SF_PARAMS)
    logger.info("Stockfish initialised  (depth=%d, threads=%d)", SF_DEPTH, SF_PARAMS["Threads"])
    return sf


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
    logger.warning("Stockfish instance reset — will recreate on next request")


# ── Request / Response Models ────────────────────────────────────────
class AnalyzeRequest(BaseModel):
    fen: str


# ── Helpers ──────────────────────────────────────────────────────────
def _flip_turn(fen: str) -> str:
    """
    Return a copy of *fen* with the side-to-move toggled.
    This is used to ask Stockfish for the *other* side's best reply.
    """
    parts = fen.split()
    if len(parts) < 2:
        return fen
    parts[1] = "b" if parts[1] == "w" else "w"
    return " ".join(parts)


def _safe_best_move(sf: Stockfish, fen: str) -> str | None:
    """
    Set the position and return the best move, or None on any error.
    Validates the FEN *before* sending it to the engine so we never
    feed an illegal position that could hang or crash the process.
    """
    try:
        if not sf.is_fen_valid(fen):
            return None
        sf.set_fen_position(fen)
        return sf.get_best_move()
    except Exception as exc:
        logger.warning("Best-move failed for FEN %s: %s", fen, exc)
        return None


# ── Routes ───────────────────────────────────────────────────────────
@app.get("/")
def health():
    """Health-check endpoint used by the popup and monitoring."""
    return {"status": "running", "engine": "Stockfish", "depth": SF_DEPTH}


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    """
    Accept a FEN string and return best moves for both sides.

    Response shape:
        {
            "white_best": "e2e4" | null,
            "black_best": "d7d5" | null,
            "current_turn": "w" | "b"
        }
    """
    global _sf_instance

    with _sf_lock:
        sf = get_stockfish()

        try:
            # Validate the incoming FEN
            if not sf.is_fen_valid(req.fen):
                logger.warning("Invalid FEN received: %s", req.fen)
                return {"white_best": None, "black_best": None, "error": "Invalid FEN"}

            parts = req.fen.split()
            current_turn = parts[1] if len(parts) >= 2 else "w"

            # Best move for the side whose turn it is
            current_best = _safe_best_move(sf, req.fen)

            # Best move for the *other* side (flip turn)
            other_fen = _flip_turn(req.fen)
            other_best = _safe_best_move(sf, other_fen)

            white_best = current_best if current_turn == "w" else other_best
            black_best = current_best if current_turn == "b" else other_best

            logger.info(
                "FEN analysed  turn=%s  white=%s  black=%s",
                current_turn, white_best, black_best,
            )
            return {
                "white_best": white_best,
                "black_best": black_best,
                "current_turn": current_turn,
            }

        except Exception as exc:
            logger.error("Stockfish crashed: %s — restarting engine", exc)
            _restart_stockfish()
            return {
                "white_best": None,
                "black_best": None,
                "error": "Engine restarted, retry shortly",
            }


@app.post("/shutdown")
def shutdown():
    """Gracefully terminate the backend process."""
    logger.info("Shutdown requested via API")

    def _exit():
        time.sleep(0.5)
        os.kill(os.getpid(), signal.SIGINT)

    threading.Thread(target=_exit, daemon=True).start()
    return {"status": "Backend is shutting down..."}


# ── Entry Point ──────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
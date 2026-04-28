![Chess Advisor Banner](banner.png)

# ♟️ Chess Advisor

A real-time Chrome extension that provides strategic move suggestions for both White and Black while you play on Chess.com. Powered by the world-class **Stockfish** engine via a high-performance Python backend.

---

## 🚀 Key Features

*   🎯 **Dual-Side Analysis**: Simultaneously view the best moves for both sides to anticipate your opponent's strategy.
*   ➡️ **Visual Overlays**: Draws clear, green arrows directly on the Chess.com board for immediate strategic insight.
*   ⚡ **Instant Activation**: Works mid-game—just enable the extension and it immediately picks up the current board state.
*   🔄 **Smart Detection**: Automatically detects new games, board flips, and navigation changes without requiring a refresh.
*   🧊 **Premium UI**: Features a modern, glassmorphism-inspired floating panel with smooth animations and real-time status.
*   🛡️ **Robust Backend**: Built-in crash recovery for Stockfish and automatic retry logic for network stability.

---

## 🏗️ Architecture

```mermaid
graph TD
    A[Chess.com Tab] -- "FEN (Board State)" --> B(Content Script)
    B -- "chrome.runtime" --> C(Background Service Worker)
    C -- "HTTP POST" --> D[FastAPI Backend]
    D -- "UCI Protocol" --> E[Stockfish Engine]
    E -- "Best Moves" --> D
    D -- "JSON Response" --> C
    C -- "Callback" --> B
    B -- "Draw Canvas/UI" --> A
```

---

## 📂 Project Structure

```text
ChessProject/
├── extension/          # Chrome Extension (Manifest V3)
│   ├── manifest.json   # Extension metadata & permissions
│   ├── content.js      # Board scraping & UI rendering logic
│   ├── background.js   # API proxy & communication hub
│   └── popup.html      # Status dashboard & controls
├── backend/            # Python Analysis Server
│   ├── main.py         # FastAPI implementation & Engine wrapper
│   └── requirements.txt# Python dependencies
└── stockfish/          # Engine Binaries (External)
```

---

## 🛠️ Setup & Installation

### 1. Prerequisites
*   **Python 3.10+**
*   **Google Chrome**
*   **Stockfish Binary**: Download from [stockfishchess.org](https://stockfishchess.org/download/)

### 2. Backend Configuration
1.  Navigate to the `backend` directory.
2.  Create a virtual environment:
    ```bash
    python -m venv venv
    source venv/bin/activate  # venv\Scripts\activate on Windows
    ```
3.  Install dependencies:
    ```bash
    pip install -r requirements.txt
    ```
4.  **Configure Path**: Open `backend/main.py` and set `STOCKFISH_PATH` to point to your downloaded Stockfish executable.

### 3. Running the Server
```bash
python main.py
```
*The server will start at `http://localhost:8000`.*

### 4. Installing the Extension
1.  Open `chrome://extensions/` in your browser.
2.  Toggle **Developer Mode** (top right).
3.  Click **Load unpacked** and select the `extension` folder from this project.
4.  Open [Chess.com](https://www.chess.com) and start a game!

---

## 📝 Technical Details

### Board Detection
The extension uses a `MutationObserver` to watch for DOM changes on Chess.com. It extracts piece positions from CSS classes (e.g., `square-55`) and converts the entire board state into **FEN (Forsyth-Edwards Notation)** in real-time.

### Engine Communication
The Python backend wraps the Stockfish binary using the UCI (Universal Chess Interface) protocol. It analyzes the current position and the "flipped" position to provide recommendations for both players.

---

## ⚖️ Disclaimer
This project is for **educational and analysis purposes only**. Using chess engines during live games on platforms like Chess.com is against their Fair Play Policy and will likely result in your account being banned. Use responsibly.

---

<p align="center">
  Built with ❤️ for the Chess Community
</p>

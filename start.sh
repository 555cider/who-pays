#!/usr/bin/env bash
# Linux·macOS terminal: ./start.sh (macOS double-click: start.command)
# If it is already running on port 3000, this only opens the browser.
cd "$(dirname "$0")" || exit 1

open_browser() {
  if command -v open >/dev/null; then open "$1"; else xdg-open "$1" >/dev/null 2>&1 & fi
}

if ! command -v npm >/dev/null; then
  echo "Node.js is not installed. Install the LTS version from https://nodejs.org and run this again."
  read -r -p "Press Enter to close."
  exit 1
fi

# 127.0.0.1 for the check (localhost may try IPv6 first); the browser opens localhost, where the saved members live
if curl -s --max-time 3 http://127.0.0.1:3000/ | grep -q who-pays; then
  open_browser http://localhost:3000/
  exit 0
fi

if [ ! -x node_modules/.bin/vite ]; then
  echo "Installing packages for the first run..."
  npm install || { read -r -p "Press Enter to close."; exit 1; }
fi

echo "The app runs at http://localhost:3000 - close this window (or press Ctrl+C) to stop it."
npm start || read -r -p "Press Enter to close."

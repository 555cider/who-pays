@echo off
rem Double-click to run the app and open it in the browser.
rem If it is already running on port 3000, this only opens the browser.
rem The check uses 127.0.0.1 (localhost tries IPv6 first and times out); the browser opens localhost, the address the saved members belong to.
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest http://127.0.0.1:3000/ -UseBasicParsing -TimeoutSec 3; if ($r.Content -match 'who-pays') { exit 0 } } catch {}; exit 1"
if not errorlevel 1 (
  start "" http://localhost:3000/
  exit /b 0
)

if not exist node_modules\.bin\vite.cmd (
  echo Installing packages for the first run...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo The app runs at http://localhost:3000 - close this window to stop it.
call npm start
if errorlevel 1 pause

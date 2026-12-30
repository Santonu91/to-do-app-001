# Mindful Tasks - Python Version

This is a standalone Python version of the Mindful Tasks app. It keeps the same UI, task features, JSON backup, folder sync, and automatic LAN synchronization as the Node version.

## Start

Python 3.9 or newer is required.

```powershell
cd python-version
python server.py
```

Open `http://localhost:3001`.

## LAN Sync

1. Find the laptop IPv4 address:

```powershell
ipconfig
```

2. Connect iPhone, Android, and computers to the same Wi-Fi.
3. Open `http://<laptop-ip>:3001` in their browsers.
4. Use the app normally. Changes sync through the server immediately.

Keep `server.py` running. Shared state is stored in `data/server-state.json`.

To stop the server, press `Ctrl+C`.

## Files

- `index.html`, `styles.css`, `app.js` - browser application
- `server.py` - static server, task API, and live updates
- `data/server-state.json` - runtime shared state

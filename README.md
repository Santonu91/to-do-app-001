# Mindful Tasks

Mindful Tasks is a responsive browser-based task manager.

## Features

- Add, complete, reopen, comment on, and delete tasks.
- Filter tasks by **My Tasks**, **Today**, and **Completed**.
- Reorder tasks with drag-and-drop or move-up/move-down controls.
- View daily task progress.
- Switch between light and dark themes.
- Save tasks locally in the browser.
- Export and import JSON backups.
- Synchronize browsers through the local LAN server.
- Optionally synchronize desktop browsers through a shared folder.

## Run Locally

The app requires no build step.

### With Python

```powershell
python -m http.server 8000
```

Open `http://localhost:8000`.

Python serves the static files only. It does not provide shared task synchronization.

### With VS Code Live Server

Open `index.html` in VS Code and select **Open with Live Server**.

## Automatic LAN Sync

LAN sync lets browsers on the same Wi-Fi network share live task data.

1. Open PowerShell in the project folder.
2. Run:

```powershell
npm start
```

3. Find the laptop IPv4 address:

```powershell
ipconfig
```

4. Open `http://<laptop-ip>:3000` in a browser on the laptop.
5. Open the same address on iPhone or Android, connected to the same Wi-Fi.

For example:

```text
http://192.168.1.10:3000
```

The laptop must remain running. Changes are sent immediately to connected browsers and stored in `data_sync/server-state.json`.

Allow Node.js through Windows Firewall if another device cannot connect. The LAN server has no authentication and should only be used on a trusted network.

Stop the server with `Ctrl+C` in the terminal.

## Desktop Folder Sync

In desktop Chrome or Edge:

1. Select **Choose sync folder**.
2. Choose the same local or cloud-backed folder in each browser.
3. Select **Refresh sync** to consolidate the shared state.

The desktop browser writes `mindful-tasks-sync.json` in the selected folder. This workflow is separate from LAN sync.

## iPhone and Android File Sync

Browsers on iOS and some Android browsers may not support folder selection.

To transfer a snapshot manually:

1. Select **Export backup** or **Share sync file**.
2. Save or share the downloaded JSON file.
3. Open the app on the destination browser.
4. Select **Import backup** and choose the JSON file.

Import replaces the destination browser's current task state.

## Project Files

- `index.html` — page structure.
- `styles.css` — layout, themes, and responsive styling.
- `app.js` — browser task behavior and sync client.
- `server.js` — local HTTP server and LAN sync API.
- `package.json` — npm start command.
- `data_sync/server-state.json` — shared LAN task state, created at runtime.
- `.gitignore` — excludes runtime data and local environment files.

## Architecture

- `index.html`, `styles.css`, and `app.js` form the browser application.
- `python -m http.server 8000` and Live Server serve only the static browser files.
- `npm start` runs `server.js`, which serves the application and provides automatic LAN synchronization.
- Browser storage remains a local fallback. The LAN server is the shared source while it is running.

## Final run command 
- `python server.py`

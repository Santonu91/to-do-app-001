# Mindful Tasks Desktop

Standalone Electron desktop app for Mindful Tasks. This folder has its own npm package and does not change the browser or Python setups in the parent folder.

## Run

From this folder:

```powershell
npm install
npm start
```

Tasks and theme preferences are stored locally in the Electron app profile. Import and export use the app's file controls. LAN synchronization is available when the existing Node server is running from the parent project; otherwise the app works offline.

## Files

- `main.js` — Electron window lifecycle and security settings.
- `index.html`, `styles.css`, `app.js` — desktop copy of the task interface.
- `package.json` — independent Electron dependency and start command.

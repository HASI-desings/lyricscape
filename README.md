# Lyricscape

A desktop app (macOS and Windows) that reads what you are playing on Spotify and turns it into a full-screen, animated lyric visualization. Eight distinct styles, a settings bar, lock and pin controls, and a mini player.

Built with **Electron** (one JavaScript codebase that produces both a `.dmg` and a Windows `.exe`) and plain HTML/CSS/JS in the window, so there is no front-end build step.

## Important Spotify limits (read first)

- **Spotify does not provide lyric text.** Spotify's Web API only returns track metadata and playback state. Lyrics here come from [LRCLIB](https://lrclib.net), a separate community API, with attribution shown in the app. When no lyrics are found (or Lyrics is switched off), the app animates the song title, artist and album instead.
- **Development Mode is small.** Since February 2026, a Spotify app in Development Mode needs the **app owner to have Premium**, allows **5 authorized users**, and each of those people must be added by email in the dashboard. Anyone else who signs in gets an error. Public distribution needs Spotify's "extended quota" approval, which currently requires a registered business and a large user base. So installers are great for you and a few friends; they can't be a public download today. Check the [current rules](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
- **Play, pause and skip need Premium.** Reading what's playing and the visuals work on free accounts.
- Spotify's API reports position about every 2.5 seconds; the app interpolates between updates. If lyrics feel early or late, press `[` or `]` to shift timing by 250 ms.

## 1. Put the code on GitHub

1. Create an empty repository at github.com/new (no README, no license; this repo has them).
2. In a terminal inside this folder:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/lyricscape.git
   git push -u origin main
   ```
   `.gitignore` already keeps secrets, `node_modules` and build output out.

## 2. Set up Spotify

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and log in with your **Premium** account.
2. **Create app.** Any name. Under **Redirect URIs** add exactly:
   ```
   http://127.0.0.1:53682/callback
   ```
   (Spotify requires `127.0.0.1`, not `localhost`.) Tick **Web API**, accept the terms, save.
3. Open the app's **Settings**, copy the **Client ID** (not the secret; this app never uses it).
4. Under **User Management**, add the name and Spotify email of each person who will use the app (up to 5, including you).
5. Scopes the app requests: `user-read-currently-playing`, `user-read-playback-state`, `user-modify-playback-state`.

The app uses Authorization Code with PKCE, so no secret exists to leak. Tokens are encrypted with your OS keychain (Keychain on macOS, DPAPI on Windows) and never sent to the window's JavaScript.

## 3. Run it locally

Needs [Node.js 20+](https://nodejs.org).

```bash
npm install
npm start
```

In the app, click **Set up Spotify**, paste your Client ID, then **Save and connect**. Your browser opens; approve access; return to the app and play a song in Spotify (any device).

Optional: the app can also read the Client ID from an environment variable (it does not read `.env` files; `.env.example` is only a template of the variable name). Run `SPOTIFY_CLIENT_ID=yourid npm start` (macOS/Linux) or set the variable in PowerShell with `$env:SPOTIFY_CLIENT_ID="yourid"; npm start`.

Run the unit tests with `npm test`.

## 4. Build a Windows installer (.exe)

On a Windows PC:
```bash
npm install
npm run dist:win
```
The installer is `dist/Lyricscape-Setup-1.0.0.exe`. Unsigned installers show a blue "Windows protected your PC" screen: click **More info → Run anyway**.

## 5. Build a macOS disk image (.dmg)

On a Mac:
```bash
npm install
npm run dist:mac
```
You get `dist/Lyricscape-1.0.0-mac-arm64.dmg` (Apple Silicon) and `...-mac-x64.dmg` (Intel). An unsigned app is blocked by Gatekeeper the first time: **right-click the app → Open → Open**, or allow it in **System Settings → Privacy & Security**.

To bake your Client ID into the installer so friends don't paste one, run with it set: `SPOTIFY_CLIENT_ID=yourid npm run dist:mac` (PowerShell: `$env:SPOTIFY_CLIENT_ID="yourid"; npm run dist:win`). A Client ID is public by design.

## 6. Build both installers with GitHub Actions

The workflow in `.github/workflows/build.yml` builds on a Mac runner and a Windows runner.

- **Manual run:** repo → **Actions → Build installers → Run workflow**. Download the `.dmg` / `.exe` from the run's **Artifacts**.
- **Release:** `git tag v1.0.0 && git push origin v1.0.0` builds both and attaches them to a GitHub Release.
- **Client ID (optional):** repo → Settings → Secrets and variables → Actions → **Variables** → New variable `SPOTIFY_CLIENT_ID`.

**Signing (optional, costs money, makes installs smooth):**

| Platform | What you need | Repo secrets to add |
| --- | --- | --- |
| macOS | Apple Developer Program ($99/yr), a "Developer ID Application" certificate exported as `.p12` | `MAC_CERT_P12_BASE64` (`base64 -i cert.p12`), `MAC_CERT_PASSWORD` |
| macOS notarization | App-specific password. Also add `"notarize": true` under `build.mac` in `package.json` | `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` (pass them in the workflow `env`) |
| Windows | A code-signing certificate (`.pfx`) | `WIN_CERT_PFX_BASE64`, `WIN_CERT_PASSWORD` |

Without these, builds still succeed; users just see the warnings described above.

## Using the app

- **Styles:** Drift wall, Fisheye, Iconic, Source, Branch, Constellation, Messages, Notifications. Switch with the gallery, the `‹ ›` buttons, or the Left/Right arrow keys.
- **Top bar:** text size, font, aesthetic (palettes, or colors matched to the album art), lyrics on/off, Lock, Pin, Mini, connection status.
- **Lock (`L`):** hides all controls and keeps the display awake. Press `L` or the corner button to unlock. This does not lock your computer.
- **Pin (`P`):** keeps the window above others. **Mini (`M`):** a small always-on-top player; `Esc` exits.
- Controls fade after a few seconds of no input; move the mouse to bring them back. `Space` plays/pauses (Premium).
- **Accessibility:** every control is keyboard reachable with visible focus; the current lyric line is announced to screen readers through a polite live region; the canvas is hidden from assistive tech; the system "reduce motion" setting turns off drifting backgrounds and makes changes instant instead of animated.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "INVALID_CLIENT: Invalid redirect URI" | The dashboard URI must match `http://127.0.0.1:53682/callback` exactly. |
| "Port 53682 is busy" | Quit other copies of Lyricscape, then retry. |
| Sign-in works then "Spotify blocked this request" (403) | Add your email under User Management, make sure the app owner has Premium, then Reconnect. |
| "Nothing playing" | Start playback in Spotify. Private sessions and some devices don't report. |
| Lyrics are early or late | `[` / `]` adjust by 250 ms. Plain-text lyrics use approximate timing. |
| "Spotify asked us to slow down" | You hit a rate limit; the app waits and resumes by itself. |
| "Access ended" | You removed access in your Spotify account or it expired. Click Reconnect. |
| App wants setup again after reinstall | The Client ID is stored per machine; paste it again. |

## Project layout

Flat on purpose: `main.js` (window, IPC), `spotify.js` (PKCE auth and API), `lyrics.js` (LRCLIB), `core.js` (pure helpers, unit-tested), `preload.js` (safe bridge), `index.html` + `styles.css` + `app.js` + `visuals.js` (the interface).

## Legal

MIT licensed (`LICENSE`). See `THIRD-PARTY-NOTICES.md`. Not affiliated with Spotify, LUMN or VERCI; the code and design are original. Lyric text belongs to its rights holders and is shown transiently, never stored or redistributed.

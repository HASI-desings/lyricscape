# Third-party notices

**Runtime / build dependencies** (installed from npm, not copied into this repo)

| Package | License |
| --- | --- |
| [Electron](https://www.electronjs.org) | MIT |
| [electron-builder](https://www.electron.build) | MIT |

Run `npx license-checker --production` after `npm install` for the full transitive list bundled in the installers.

**Services**

- **Spotify Web API**: now-playing metadata and playback controls, under the [Spotify Developer Terms](https://developer.spotify.com/terms). Spotify does not provide lyric text through this API. Album art is loaded from Spotify's CDN and belongs to its rights holders.
- **LRCLIB** ([lrclib.net](https://lrclib.net)): community lyrics database used for lyric text and timing. The app shows "Lyrics via LRCLIB" while lyrics are on. Lyric text is owned by its rights holders; this app displays it transiently for personal use and does not store or redistribute it. Turn lyrics off in the top bar to use track metadata only.

**Assets**: all code, layouts, palettes and CSS in this repo are original. No fonts are bundled; the app uses fonts already installed on the system. Icons in the "Iconic" style are Unicode emoji rendered by the operating system.

This project is not affiliated with, endorsed by, or derived from LUMN, VERCI, or Spotify. "Spotify" is a trademark of Spotify AB.

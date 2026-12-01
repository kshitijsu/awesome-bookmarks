# Awesome bookmarks

Your bookmarks as a Launchpad-style app grid on every new tab. Folders, a Dock, tasks, notes and a
clock — all kept in Chrome's own bookmarks and storage. No account, no analytics, no servers of the
developer's own.

![The home grid, with folders and the Dock](store/screenshot-1-home.png)

## What it does

- **Every bookmark is an app icon**, laid out in pages you swipe or drag through.
- **Folders open as a drawer.** Drop an icon on another to make a folder, drag to rearrange — changes
  go straight to your Chrome bookmarks.
- **A Dock** along the bottom for the sites you open all day.
- **Search** your bookmarks as you type, or press Enter to search the web.
- **Tasks** for a to-do list, and a **Notes** scratchpad, both synced across your computers.
- **Widgets**: clock (click to switch 12/24-hour), weather for a city you choose, your next Google
  Calendar meeting, a focus/break timer, and your most-visited sites.
- **Wallpapers**: five built in, Wikimedia's photo of the day, or your own photo.
- **Icons**: brand logos for known sites, site icons for the rest, or an emoji or picture you pick for
  any bookmark. Icons and your own wallpaper can sync through your own Google Drive.
- **Maintenance**: find duplicate bookmarks and links that no longer work.
- **Backup & Restore**: save bookmarks, settings, tasks, notes and icons to one file; restore from it;
  or import a browser's HTML export.
- **Keyboard first**: arrows to move, `/` to search, `⌥T` (Alt+T) for Tasks, `⌥D` (Alt+D) for the
  Dock, `⌘Z` to undo a delete.

![A folder opened as a drawer](store/screenshot-2-folder.png)

## Install

Chrome for desktop (Manifest V3). Edge and other Chromium browsers should work, but are not tested.

### From source

```sh
git clone https://github.com/kshitijsu/awesome-bookmarks.git
cd awesome-bookmarks
./configure.sh                      # writes manifest.json
```

Then open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick this
folder. Open a new tab.

`manifest.json` is generated and gitignored: Chrome has no environment at runtime, so the OAuth
client ID has to live in the manifest. Without one, everything works except Google Calendar and Drive
sync.

### Google features (optional)

Calendar and Drive sync use one OAuth client of your own:

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an OAuth client
   of type **Chrome Extension** with the ID of your loaded extension (shown on `chrome://extensions`).
2. Enable the **Google Calendar API** and the **Google Drive API**.
3. Put the client ID in `.env` as `OAUTH_CLIENT_ID=…` (see `.env.example`) and re-run `./configure.sh`.

Scopes requested: `calendar.events.readonly` (next meeting only) and `drive.appdata` (one hidden file
in your own Drive holding your icons and wallpaper). Both are asked for on **Connect**, never up front.

## Development

No build step and no runtime dependencies — plain HTML, CSS and JS, loaded as classic scripts in the
order each page lists them. There is no bundler and no module system.

- **Live reload**: `dev-reload.js` reloads a page when its files change on disk. It only runs for an
  unpacked install and is stripped from release builds.
- **Brand logos**: `brand/` is generated from [Simple Icons](https://simpleicons.org) by
  `tools/build-brand-icons.mjs`; see the header of that script and `THIRD_PARTY_NOTICES.md`.
  Regenerating it is only needed to pick up new icons.

### Tests

The suite drives a real Chrome over the DevTools protocol — no test framework, no npm install:

```sh
./configure.sh
node tests/run.mjs
```

It needs Node 22+ and Chrome for Testing (or Chromium); set `CHROME_BIN` if it isn't in Playwright's
cache. It loads the unpacked extension into a throwaway profile and checks ~90 behaviours: bookmarks,
folders, drag and drop, undo, search, icons, Dock, tasks, notes, widgets, settings, backup/restore,
HTML import, Drive sync (against a faked Drive) and that the pages log no errors. It prints every check
and exits non-zero if any failed.

### Packaging

```sh
./pack.sh                     # writes awesome-bookmarks-<version>.zip
ALLOW_NO_GOOGLE=1 ./pack.sh   # release without Google features
```

`pack.sh` writes `manifest.json` from the template, stages only the files the extension runs (no tests,
no store assets, no `dev-reload.js`), fails if the package is incomplete or the manifest points at a
missing file, and builds a reproducible archive.

## Files

| File | What it is |
|---|---|
| `newtab.html`, `app.js` | the new tab: grid, folders, Dock, drag and drop, search, menus |
| `options.html`, `options.js` | the settings page, cleanup tools and backup/restore |
| `settings.js` | shared defaults, sanitising, icons, tasks, notes, images, theme |
| `tasks.js` | Tasks panel and Notes |
| `widgets.js` | clock, weather, calendar, focus timer, frequent sites |
| `drive-sync.js` | optional icon and wallpaper sync through Google Drive |
| `history-import.js`, `html-import.js` | add bookmarks from history, or from an HTML export |
| `style.css`, `glass.css`, `wallpaper.css`, `options.css` | the UI |
| `brand/`, `icons/` | generated brand logos and the extension's own icons |
| `tests/run.mjs` | the browser checks |
| `store/` | Chrome Web Store listing text and screenshots |

## Privacy

Your bookmarks, settings, tasks, notes and icons stay in Chrome (and in your Chrome sync profile).
The only network traffic is what you switch on: Google Calendar, Google Drive, Open-Meteo for the
weather city, Wikimedia for the daily photo, and one request per page when you run **Check broken
links**. The full policy is in [PRIVACY.md](PRIVACY.md).

## Credits

Brand logos come from [Simple Icons](https://simpleicons.org) (CC0 1.0, with the caveats in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). All logos are trademarks of their respective
owners.

## Contact

Questions, bugs, feature requests: [open an issue](https://github.com/kshitijsu/awesome-bookmarks/issues).

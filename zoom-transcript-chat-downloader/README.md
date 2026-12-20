# Zoom Meeting Notes Saver

Saves the written content of a Zoom cloud recording page (summary, next steps, chapters, transcript, chat) into a folder, and remembers what it has already saved. It does **not** download the video or audio.

## Install / first run
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this folder (or **Reload** if already loaded; new permissions will be requested).
2. Click the extension icon. On first run it asks where to save:
   - **Choose a folder…** opens the settings tab with Chrome's folder picker (use *New Folder* to make e.g. `Zoom Meeting Notes` in Documents), or
   - **Use Downloads/Zoom Meeting Notes**, since an extension can't write outside a folder you pick, so this is the fallback.
3. Open a recording (sign in / passcode as usual), reload the tab once, click the icon → **Save this meeting**.

Change the location any time from the popup's *change* link (settings page).

## What gets saved
`<your folder>/<meeting title> (<YYYY-MM-DD>)/`

| File | Contents |
|---|---|
| `meeting.md` | Title, recording URL + share link, date/time, duration, location, **summary**, **next steps**, **smart chapters** (start, title, description) |
| `transcript.txt` | Full transcript, `[hh:mm:ss] Speaker: text` |
| `chat.txt` | In-meeting chat (only if there is any) |
| `meeting.json` | All of the above, machine-readable |

Two different meetings with the same title and date get the time appended to the folder name.

## Remembering saved meetings
Each save is recorded in `chrome.storage.local` (including the scraped data), keyed by title + date/time so it still matches when the play URL's token changes. On a saved meeting the popup shows **Already saved** with:
- **Show in folder** (Downloads mode only; Chrome can't open a picked folder from an extension),
- **Re-write files**: recreates the files from the stored copy, no scraping,
- **Scrape again**: reads the page again and overwrites the saved copy.

Every time the popup opens, each saved meeting in the **Saved meetings** list is checked against the disk (works from any tab):
- **✓ files found**
- **⚠ files missing** → **Re-write** (recreates them from the stored copy, no recording page needed) or **Remove** (forget the record). A header button re-writes all affected meetings at once.
- **saved in another location** (you changed the save folder) → **Write here**.

Meetings saved into a folder that is no longer the current one can't be verified (Chrome only lets the extension look inside the currently chosen folder), so they are flagged instead of reported missing.

## Copy path (optional)
Chrome doesn't tell an extension where a picked folder lives, so it can't reveal it in Finder. In **settings → Folder path**, paste the folder's full path once (Finder: right-click the folder, hold ⌥ Option, *Copy … as Pathname*). Each saved meeting then gets a **Copy path** button (popup and Saved meetings list) that copies `<that path>/<title> (<date>)`. Picking a different folder clears the stored path.

## Folder permission
Chrome may ask you to re-confirm access to a picked folder after a restart. The popup then shows **Folder access needs re-authorizing** → open settings → *Re-authorize access*. If a save happens without access, the scraped data is still kept; use **Re-write files** after re-authorizing.

## How it reads the page
- **Transcript:** `inject.js` (page world) reads all rows from the player's virtual scroller (~1,000 lines in about a second); falls back to scrolling the list.
- **Summary / next steps:** read straight from the DOM (the full text is there; only the display is truncated).
- **Chapters:** each chapter card is clicked to load its description; video position and paused state are restored.
- **Chat:** switches to the Chat tab, collects messages, switches back.

## Tests
```
node parsers.test.js
node background.test.js
```

## Transcript follow-along (workaround)

On some recordings Zoom's own transcript sync never advances while the video plays. With **Transcript follow-along** switched on (extension settings, on by default) the extension keeps the Audio Transcript scrolled to the current line. It only acts while the video is playing, waits a second for Zoom's own sync first, and stops if you scroll the transcript yourself. Turn it off in the settings page if you don't want it.

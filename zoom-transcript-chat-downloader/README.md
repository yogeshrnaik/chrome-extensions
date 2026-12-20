# Zoom Recording Saver

Saves everything on a Zoom cloud recording page into one named folder, and remembers what it has already saved.

## Install
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this folder (or **Reload** if already loaded; the new permissions will be requested).
2. Open the recording, sign in / enter the passcode as usual, and **reload the tab once** after the player appears.
3. Click the extension icon → **Save this meeting**.

## What gets saved
`Downloads/Zoom Recordings/<meeting title> (<YYYY-MM-DD>)/`

| File | Contents |
|---|---|
| `meeting.md` | Title, recording URL + share link, date/time, duration, location, **summary**, **next steps**, **smart chapters** (start, title, description) |
| `transcript.txt` | Full transcript, `[hh:mm:ss] Speaker: text` |
| `chat.txt` | In-meeting chat messages (only if there are any) |
| `meeting.json` | All of the above, machine-readable |

Chrome extensions can only write inside the Downloads folder, hence the subfolder. Two different meetings with the same title and date get the time appended to the folder name.

## Remembering saved meetings
Each save is recorded in `chrome.storage.local` (including the scraped data), keyed by title + date/time, so it still matches when the play URL's token changes. Opening the popup on a saved meeting shows **Already saved** with:
- **Show in folder**: reveals the files, no scraping.
- **Re-write files**: recreates the files from the stored copy (e.g. if you deleted them), no scraping.
- **Scrape again**: reads the page again and overwrites the saved copy.

The popup also lists previously saved meetings (works from any tab).

## How it reads the page
- **Transcript:** `inject.js` (page world) reads all rows from the player's virtual scroller, so ~1,000 lines come back in about a second. Falls back to scrolling the list if that isn't available.
- **Summary / next steps:** read straight from the DOM (the full text is there; only the display is truncated).
- **Chapters:** each chapter card is clicked to load its description; the video position and paused state are restored afterwards.
- **Chat:** switches to the Chat tab, collects messages, switches back.

## Tests
```
node parsers.test.js
node background.test.js
```

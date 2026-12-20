# Zoom Transcript & Chat Downloader

Downloads the full transcript and in-meeting chat from a Zoom cloud recording page (`*.zoom.us/rec/*`).

## Install
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this folder.
2. Open the recording (enter the passcode / sign in as usual) and **reload the tab once** so the extension can observe the player's requests.
3. Click the extension icon → pick a format → download.

## How it gets the data (first match wins)
1. **Network capture** – `inject.js` watches the player's fetch/XHR calls and keeps any VTT transcript or chat file it sees.
2. **`<track>` element** – fetches the video's caption track if present.
3. **Page scrape** – opens the Transcript / Chat panel, scrolls the (virtualized) list top to bottom and collects every row.

Output: `.txt`, `.json`, or `.vtt` (transcript only). Files are named after the recording title.

## Tests
`node parsers.test.js`

## Caveat
Built without access to a live recording, so the DOM-scrape selectors are heuristic. If a panel comes back empty, open that panel in the player and retry.

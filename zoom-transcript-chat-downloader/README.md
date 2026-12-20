# Zoom Meeting Notes Saver

A Chrome extension that saves everything *written* on a Zoom cloud-recording page (summary, next steps, chapters, transcript and chat) into a named folder on your computer, and remembers what it has already saved.

▶️ **Watch the intro (about 45 seconds):** [demo/zoom-meeting-notes-saver-demo.mp4](demo/zoom-meeting-notes-saver-demo.mp4)
(Narrated; the video uses made-up meeting data. The source is [demo/index.html](demo/index.html).)

![Demo poster](demo/poster.png)

---

## The problem

You ask the host of a Zoom meeting to send you the recording. They send a link. It opens a page with the summary, transcript and chat.

But you can't copy them out:

- There is no copy or export button for the transcript or chat.
- Selecting the text by hand is slow and tricky: the transcript is a long scrolling list (~1,000 lines), so a drag-select misses most of it.
- The page needs a sign-in or passcode, and the link can expire. So the notes can disappear.

## How this solves it

Open the recording, click the extension icon, press **Save this meeting**. In a few seconds you get a folder with the whole thing as plain files you own:

```
<your folder>/Q3 Roadmap Sync (2026-06-12)/
├── meeting.md      # title, URL, date, duration, summary, next steps, chapters
├── transcript.txt  # [hh:mm:ss] Speaker: text, every line
├── chat.txt        # in-meeting chat (only if there was any)
└── meeting.json    # everything above, machine-readable
```

It works with your already signed-in browser. Nothing is uploaded anywhere: the extension only reads the page you are on and writes to your disk. It saves **text only**; it does **not** download the video or audio.

---

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder (`zoom-transcript-chat-downloader`). After pulling updates, click **Reload** on the extension instead. Chrome may ask you to approve new permissions.
3. Pin the extension (puzzle-piece menu → pin) so the icon is easy to reach.

## First run: pick where to save

Click the icon. On first use it asks where to save:

- **Choose a folder…** opens the settings tab with Chrome's folder picker. Use *New Folder* to make something like `Zoom Meeting Notes` in Documents.
- **Use Downloads/Zoom Meeting Notes** is the fallback, because an extension can't write outside a folder you explicitly pick.

You can change the location any time with the **change** link at the bottom of the popup.

## Save a meeting

1. Open a recording (`…zoom.us/rec/play/…`) and sign in or enter the passcode as usual.
2. If the page was already open when you installed or reloaded the extension, reload the tab once.
3. Click the extension icon, then **Save this meeting**.
4. Wait a few seconds. The popup shows the progress and then **Already saved** with the folder path.

While it works, the extension briefly clicks through the chapters and the Chat tab to read them. When it finishes it puts the tab, chapter and video position back, and re-enables Zoom's transcript auto-scroll.

## What gets saved

| File | Contents |
|---|---|
| `meeting.md` | Title, recording URL and share link, date/time, duration, location, **summary**, **next steps**, **smart chapters** (start, title, description) |
| `transcript.txt` | Full transcript, one `[hh:mm:ss] Speaker: text` line each |
| `chat.txt` | In-meeting chat (only if there is any) |
| `meeting.json` | All of the above in one machine-readable file |

Folder name: `<meeting title> (<YYYY-MM-DD>)`. Two meetings with the same title and date get the time added to the folder name.

---

## Remembering saved meetings

Each save is recorded in the extension's storage, keyed by title and date/time so a recording is still recognised after its play URL's token changes. On a saved meeting the popup shows **Already saved** with:

| Button | Use it when |
|---|---|
| **Copy path** | You want the folder path on your clipboard (needs the optional full path, see below). |
| **Show in folder** | Downloads mode only. Chrome can't open a folder you picked from an extension. |
| **Re-write files** | You deleted or moved the files, changed the save folder, or a save failed on folder access. Recreates the files from the stored copy instantly, without reading the page. |
| **Scrape again** | The page changed since you saved (the summary or transcript was still processing, or something looks incomplete). Reads the live page again and overwrites the files. |

### Saved meetings list and verification

Every time the popup opens, each meeting in **Saved meetings** is checked against the disk (works from any tab):

- **✓ files found**
- **⚠ files missing** → **Re-write** (recreate from the stored copy) or **Remove** (forget the record). A header button re-writes all affected meetings at once.
- **saved in another location** (you changed the save folder) → **Write here**.

Meetings saved into a folder that is no longer the current one can't be verified (Chrome only lets the extension look inside the folder currently chosen), so they are flagged instead of reported missing.

### Copy path (optional)

Chrome doesn't tell an extension where a picked folder lives. In **settings → Folder path**, paste the folder's full path once (Finder: right-click the folder, hold ⌥ Option, *Copy … as Pathname*). Each saved meeting then gets a **Copy path** button that copies `<that path>/<title> (<date>)`. Picking a different folder clears the stored path.

### Folder permission

Chrome may ask you to re-confirm access to a picked folder after a restart. The popup then shows **Folder access needs re-authorizing**: open settings and choose *Re-authorize access*. If a save happens without access, the scraped data is still kept; use **Re-write files** after re-authorizing.

---

## Transcript follow-along (optional workaround)

On some recordings Zoom's own transcript sync never advances while the video plays. With **Keep transcript scrolled to the playing line** switched on (a checkbox in the popup and in settings; on by default) the extension keeps the Audio Transcript scrolled to the current line.

- It acts only while the video is **playing**.
- It waits about a second for Zoom's own sync first.
- It steps aside as soon as you scroll the transcript yourself.
- Changes take effect immediately, with no reload.

---

## Troubleshooting

| Symptom | Try |
|---|---|
| Popup says to open a recording page | Be on a `…zoom.us/rec/play/…` (or `zoomgov.com`) page, not the share-link landing screen. |
| Save fails or can't read the page | Reload the recording tab once (needed after installing or reloading the extension), wait for the transcript to appear, retry. |
| Summary or transcript is empty or short | Zoom may still be processing it. Try again later and use **Scrape again**. |
| **Folder access needs re-authorizing** | Settings → *Re-authorize access*, then **Re-write files**. |
| Video didn't download | By design: this extension saves text only. |

## How it reads the page

- **Transcript:** `inject.js` (page world) reads all rows from the player's virtual scroller (~1,000 lines in about a second); it falls back to scrolling the list.
- **Summary / next steps:** read straight from the DOM (the full text is there; only the display is truncated).
- **Chapters:** each chapter card is clicked to load its description; the video position and paused state are restored afterwards.
- **Chat:** switches to the Chat tab, collects the messages, switches back.

Permissions used: `activeTab`, `downloads`, `storage`, `unlimitedStorage`, `scripting`, and content scripts on `*.zoom.us/rec/*` and `*.zoomgov.com/rec/*` only.

## Project layout

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest |
| `background.js`, `folder.js` | Service worker: saving, history, verification, folder handling |
| `content.js`, `scraper.js`, `parsers.js` | Reads the recording page (isolated world) |
| `inject.js` | Page-world helper for the transcript scroller and follow-along |
| `popup.html/js`, `options.html/js` | Popup and settings page |
| `demo/` | Source and output of the intro video |

## Tests

```
node parsers.test.js
node background.test.js
node ui-ids.test.js
```

## Re-recording the demo video

`demo/index.html` is a time-driven animation (`?t=<seconds>` renders that instant; the animation spans about 65 s; the published video time-compresses the idle stretches between narration lines and runs about 45 s; the recipe below renders the uncompressed 65 s timeline). The video is made by rendering frames with headless Chrome and encoding them with `ffmpeg`:

```
mkdir -p frames
for i in $(seq 0 779); do
  t=$(python3 -c "print($i/12)")
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
    --window-size=1280,720 --screenshot=frames/f$(printf %04d $i).png "file://$PWD/demo/index.html?t=$t"
done
ffmpeg -framerate 12 -i frames/f%04d.png -c:v libx264 -pix_fmt yuv420p -crf 20 demo/zoom-meeting-notes-saver-demo.mp4
```

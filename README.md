# Duewise — Assignment Deadline Calendar

Duewise turns lecturer messages and assignment files into a reviewable calendar of deadlines. It is a small full-stack portfolio project built with Node.js, Express, plain JavaScript, and CSS.

## Run locally

Requirements: Node.js 20 or newer, pnpm 11, and Poppler (`pdftotext`) for the preferred PDF text extractor. If Poppler is unavailable, the app falls back to `pdf-parse`. From this directory:

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`. For a normal start without auto-reload, use `pnpm start`. Run the automated checks with `pnpm test`.

The server listens on `0.0.0.0` and uses `PORT` if supplied (otherwise port 3000). The reminder store defaults to `data/reminders.json`; set `DATA_FILE` to choose a different path. The file is created on first write and ignored by Git.

## What it does

- Extracts text from PDF and DOCX files, or scans pasted instructions.
- Finds ISO dates, numeric dates, and common month-name formats; lines containing due/submission language are preselected as likely deadlines.
- Lets you edit candidate titles and dates, choose which ones to save, and select an alert lead time.
- Shows saved deadlines in a month calendar and an upcoming list; mark them complete, filter them, or delete them.
- Exports one or all deadlines as `.ics` calendar events. Each event includes a calendar alarm based on the selected lead time.
- Can show browser notifications when permission is granted and the app is open on the reminder day.
- Accepts messages shared from WhatsApp through the installed PWA's Web Share Target, then scans them for review before any deadline is saved.

## Share a WhatsApp message to Duewise

1. Serve Duewise from HTTPS (or `localhost` while developing) and open it in a supported Android browser such as Chrome or Edge.
2. Install Duewise using the browser's **Install app** or **Add to Home screen** action.
3. In WhatsApp, select a message and choose **Share**, then choose **Duewise** from the Android share sheet.
4. Duewise opens with the shared message scanned. Review the suggested dates, uncheck non-deadlines, adjust names/dates if needed, and press **Add selected deadlines**. Nothing is saved until that final action.

The receiving integration uses the browser's standard PWA Web Share Target API, not private WhatsApp APIs; it does not read your chats. Receiving shares depends on the operating system/browser (Android installed PWAs are supported; iOS browsers generally do not expose installed websites as share-sheet targets). If Duewise is not listed, paste the message in the app instead. Shared content is held in short-lived server memory only until it is loaded for review; it is not written to the reminder store on receipt.

## Important behavior and limits

- An `.ics` export is the dependable way to get an alert from your own calendar after closing Duewise. Browser notifications are not a background service and can be blocked by browser or operating-system settings.
- PDF extraction reads embedded text. Image-only/scanned PDFs need OCR, which this version does not perform; paste the text instead.
- Poppler's `pdftotext` is used when installed; `PDFTOTEXT_PATH` can point to a nonstandard executable location. The bundled `pdf-parse` fallback is used if Poppler is not installed.
- Numeric dates with both first and second parts at or below 12 are interpreted as month/day/year. If one part exceeds 12, the date is interpreted as day/month/year. Prefer ISO dates (YYYY-MM-DD) when a message is ambiguous.
- Data is stored in a local JSON file for simple setup and portfolio demonstration. This is intended for a single-user local project, not concurrent multi-user hosting. A public deployment should replace the JSON store with a managed database and add authentication, backups, and privacy controls.
- Uploaded documents are kept in memory while they are parsed; no original upload is written to disk.

## Project structure

```text
server.js                 Express routes, validation, upload handling
src/date-parser.js        Date recognition and likely-deadline scoring
src/store.js              Atomic JSON-file persistence
public/index.html         Accessible app structure
public/styles.css         Responsive Duewise visual system
public/app.js             Calendar, scanning UI, notifications, .ics export
test/app.test.js          Parser, API, and persistence regression tests
```

## API overview

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/health` | Readiness check |
| `GET` | `/api/reminders` | List saved deadlines |
| `POST` | `/api/reminders` | Create a deadline |
| `PATCH` | `/api/reminders/:id` | Update completion, title, date, or reminder lead time |
| `DELETE` | `/api/reminders/:id` | Delete a deadline |
| `POST` | `/api/scan-text` | Extract date candidates from JSON `{ "text": "..." }` |
| `POST` | `/api/scan-file` | Extract candidates from multipart form field `file` (PDF/DOCX, max 15 MB) |

## Good next steps for a larger portfolio release

A strong next iteration would add OCR for scanned files, a real database and sign-in for multi-device use, timezone-aware due times, and a background notification integration. Keep the rule-based date candidates reviewable: students should confirm a deadline rather than trusting an unverified date extracted from a document.

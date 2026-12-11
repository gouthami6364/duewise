# Project outcomes

- [x] Detect assignment deadlines from lecturer messages and documents
  - Students can paste lecturer messages and scan text for dates and likely assignment/submission deadlines.
  - Students can upload PDF or DOCX assignment briefs and extract their text to find dates and likely deadlines.
  - The app distinguishes likely deadline lines from other detected dates and lets students review, edit, and select candidate deadlines before saving.
  - Unsupported, missing, oversized, or unreadable uploads and empty text show useful errors without crashing the server.

- [x] Manage deadlines in a calendar and upcoming list
  - Saved deadlines appear in a calendar and upcoming list with dates, due/overdue status, and completion state.
  - Students can add deadlines manually, mark them complete, and delete them.
  - Deadlines survive app restarts in the local development environment.

- [x] Provide reminder and calendar export actions
  - Students can choose a lead time for a reminder and receive a visible in-app/browser notification while the app is open and permission is enabled.
  - Students can export a saved deadline as a standard .ics calendar event that can be imported into calendar software.
  - The app clearly explains browser notification permission and does not claim to alert in the background when the app is closed.

- [x] Deliver a runnable, portfolio-ready codebase
  - The project includes readable modular source, setup/run instructions, an environment example, and tests for the date extraction and core API behavior.
  - The website is responsive and accessible with useful loading/error/success feedback.
  - The app runs from a single documented development command and serves a route manifest for its page routes.


- [x] Accept a WhatsApp message through the installed PWA share sheet
  - The PWA manifest registers a POST share target for shared titles, text, and URLs, and the server receives the shared content without writing it to the reminder store.
  - The app loads incoming text, scans it for candidate dates, and requires the student to review and explicitly add selected deadlines; share receipt alone never creates a reminder.
  - Share inbox entries are short-lived and one-time retrieval tokens cannot be reused.
  - The README explains Android PWA installation, HTTPS requirements, platform limitations, and the paste-message fallback.

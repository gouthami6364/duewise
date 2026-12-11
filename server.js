const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createStore } = require('./src/store');
const { findDates, toISO } = require('./src/date-parser');

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const REMINDER_DAYS = new Set([0, 1, 2, 7]);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

function extractPdfText(buffer) {
  return new Promise((resolve, reject) => {
    const command = process.env.PDFTOTEXT_PATH || 'pdftotext';
    const child = spawn(command, ['-layout', '-', '-'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const output = [], errors = [];
    child.stdout.on('data', chunk => output.push(chunk));
    child.stderr.on('data', chunk => errors.push(chunk));
    child.once('error', error => {
      if (error.code === 'ENOENT') {
        pdfParse(buffer).then(result => resolve(result.text), reject);
      } else reject(error);
    });
    child.once('close', code => {
      if (code === 0) resolve(Buffer.concat(output).toString('utf8'));
      else reject(new Error(Buffer.concat(errors).toString('utf8') || `pdftotext exited with ${code}`));
    });
    child.stdin.end(buffer);
  });
}

function createApp({ store = createStore() } = {}) {
  const app = express();
  const sharedMessages = new Map();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.post('/share-target', (req, res) => {
    const message = [req.body?.title, req.body?.text, req.body?.url]
      .filter(value => typeof value === 'string' && value.trim())
      .map(value => value.trim())
      .join('\n');
    if (!message) return res.redirect(303, '/?shareError=empty');
    const token = randomUUID();
    const now = Date.now();
    for (const [key, entry] of sharedMessages) if (entry.expiresAt <= now) sharedMessages.delete(key);
    sharedMessages.set(token, { message: message.slice(0, 100_000), expiresAt: now + 5 * 60_000 });
    return res.redirect(303, `/?shareToken=${token}`);
  });
  app.get('/api/share-inbox/:token', (req, res) => {
    const entry = sharedMessages.get(req.params.token);
    sharedMessages.delete(req.params.token);
    if (!entry || entry.expiresAt <= Date.now()) return res.status(404).json({ error: 'That shared message expired. Share it again or paste it into Duewise.' });
    return res.json({ text: entry.message });
  });

  app.get('/api/reminders', (_req, res) => {
    try { res.json(store.list()); }
    catch (error) { res.status(500).json({ error: 'Could not load reminders.' }); }
  });

  app.post('/api/reminders', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const remind = Number(req.body?.remind ?? 1);
    const source = ['manual', 'scan'].includes(req.body?.source) ? req.body.source : 'manual';
    if (!title || title.length > 180) return res.status(400).json({ error: 'Enter a title of 1–180 characters.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !toISO(...date.split('-').map(Number))) {
      return res.status(400).json({ error: 'Enter a valid deadline date.' });
    }
    if (!REMINDER_DAYS.has(remind)) return res.status(400).json({ error: 'Choose a reminder interval of 0, 1, 2, or 7 days.' });
    try { res.status(201).json(store.create({ title, date, remind, source })); }
    catch (error) { res.status(500).json({ error: 'Could not save this reminder.' }); }
  });

  app.patch('/api/reminders/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid reminder ID.' });
    const updates = {};
    if (Object.hasOwn(req.body || {}, 'done')) {
      if (typeof req.body.done !== 'boolean') return res.status(400).json({ error: 'The done value must be true or false.' });
      updates.done = req.body.done;
    }
    if (Object.hasOwn(req.body || {}, 'title')) {
      if (typeof req.body.title !== 'string' || !req.body.title.trim() || req.body.title.trim().length > 180) return res.status(400).json({ error: 'Enter a title of 1–180 characters.' });
      updates.title = req.body.title.trim();
    }
    if (Object.hasOwn(req.body || {}, 'date')) {
      const date = req.body.date;
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !toISO(...date.split('-').map(Number))) return res.status(400).json({ error: 'Enter a valid deadline date.' });
      updates.date = date;
    }
    if (Object.hasOwn(req.body || {}, 'remind')) {
      const remind = Number(req.body.remind);
      if (!REMINDER_DAYS.has(remind)) return res.status(400).json({ error: 'Choose a reminder interval of 0, 1, 2, or 7 days.' });
      updates.remind = remind;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'No supported fields to update.' });
    try {
      const item = store.update(id, updates);
      return item ? res.json(item) : res.status(404).json({ error: 'Reminder not found.' });
    } catch (error) { return res.status(500).json({ error: 'Could not update this reminder.' }); }
  });

  app.delete('/api/reminders/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid reminder ID.' });
    try { return store.remove(id) ? res.status(204).end() : res.status(404).json({ error: 'Reminder not found.' }); }
    catch (error) { return res.status(500).json({ error: 'Could not delete this reminder.' }); }
  });

  app.post('/api/scan-text', (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!text.trim()) return res.status(400).json({ error: 'Paste a message or assignment text first.' });
    if (text.length > 100_000) return res.status(413).json({ error: 'Text is too long. Please scan a shorter message.' });
    return res.json(findDates(text));
  });

  app.post('/api/scan-file', (req, res, next) => upload.single('file')(req, res, error => {
    if (error) return next(error);
    if (!req.file) return res.status(400).json({ error: 'Choose a PDF or DOCX file to scan.' });
    next();
  }), async (req, res) => {
    const filename = (req.file.originalname || '').toLowerCase();
    try {
      let text = '';
      if (filename.endsWith('.pdf')) text = await extractPdfText(req.file.buffer);
      else if (filename.endsWith('.docx')) text = (await mammoth.extractRawText({ buffer: req.file.buffer })).value;
      else return res.status(415).json({ error: 'Unsupported file. Upload a PDF or DOCX document.' });
      if (!text.trim()) return res.status(422).json({ error: 'No readable text was found. The file may be scanned or image-only; paste the assignment text instead.' });
      return res.json(findDates(text));
    } catch (error) {
      return res.status(422).json({ error: 'Could not read this document. Try another PDF or DOCX file.' });
    }
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File is too large. The maximum file size is 15 MB.' });
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Upload one PDF or DOCX file at a time.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large. Please send a shorter message.' });
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Invalid JSON request body.' });
    console.error(error);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  createApp().listen(port, host, () => console.log(`Deadline Calendar listening on http://${host}:${port}`));
}

module.exports = { createApp };

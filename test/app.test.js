const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');
const { createStore } = require('../src/store');
const { findDates } = require('../src/date-parser');

const referenceDate = new Date(2026, 11, 10);

test('date parser finds month names, ISO dates and unambiguous numeric dates', () => {
  const found = findDates('Submit project by 15 March 2027. Final review: 2027-04-02. Upload by 20/04/2027.', { referenceDate });
  assert.deepEqual(found.map(item => item.date), ['2027-03-15', '2027-04-02', '2027-04-20']);
  assert.equal(found[0].likely, true);
  assert.equal(found[1].likely, false);
  assert.equal(found[2].likely, true);
});

test('date parser handles month-first, ordinal, year rollover, and invalid dates', () => {
  const found = findDates('Due December 30. Submit on March 2nd, 2027. Deadline 31 February 2027.', { referenceDate });
  assert.deepEqual(found.map(item => item.date), ['2026-12-30', '2027-03-02']);
});

test('date parser returns no candidates for empty text and avoids duplicate dates', () => {
  assert.deepEqual(findDates('  ', { referenceDate }), []);
  const found = findDates('Assignment due 15 March 2027 (2027-03-15).', { referenceDate });
  assert.equal(found.length, 1);
  assert.equal(found[0].likely, true);
});

test('date parser preserves different assignments that share a due date', () => {
  const found = findDates('Math assignment due 15 March 2027. Physics lab due 15 March 2027.', { referenceDate });
  assert.equal(found.length, 2);
  assert.deepEqual(found.map(item => item.date), ['2027-03-15', '2027-03-15']);
});

async function withServer(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'duewise-test-'));
  const server = createApp({ store: createStore(path.join(directory, 'reminders.json')) }).listen(0);
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); fs.rmSync(directory, { recursive: true, force: true }); }
}

test('API creates, lists, updates, deletes reminders and validates input', async () => {
  await withServer(async base => {
    let response = await fetch(`${base}/api/reminders`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), []);

    response = await fetch(`${base}/api/reminders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Physics report', date: '2027-03-15', remind: 2, source: 'manual' }) });
    assert.equal(response.status, 201);
    const created = await response.json();
    assert.equal(created.title, 'Physics report');
    assert.equal(created.remind, 2);

    response = await fetch(`${base}/api/reminders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '', date: '2027-02-31' }) });
    assert.equal(response.status, 400);

    response = await fetch(`${base}/api/reminders/${created.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done: true }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).done, true);

    response = await fetch(`${base}/api/reminders/${created.id}`, { method: 'DELETE' });
    assert.equal(response.status, 204);
    response = await fetch(`${base}/api/reminders/${created.id}`);
    assert.equal(response.status, 404);
  });
});

test('API reports a missing file and scans pasted text without crashing', async () => {
  await withServer(async base => {
    let response = await fetch(`${base}/api/scan-file`, { method: 'POST', body: new FormData() });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /choose/i);

    response = await fetch(`${base}/api/scan-text`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Assignment 2 is due on 15 March 2027.' }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json())[0].date, '2027-03-15');

    response = await fetch(`${base}/api/scan-text`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '   ' }) });
    assert.equal(response.status, 400);
  });
});

test('share target receives text and makes the message available once for review', async () => {
  await withServer(async base => {
    const form = new URLSearchParams({ title: 'WhatsApp', text: 'Submit the lab report by 15 March 2027.', url: 'https://example.org/class' });
    const response = await fetch(`${base}/share-target`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form, redirect: 'manual' });
    assert.equal(response.status, 303);
    const location = new URL(response.headers.get('location'), base);
    const token = location.searchParams.get('shareToken');
    assert.ok(token);

    const inbox = await fetch(`${base}/api/share-inbox/${token}`);
    assert.equal(inbox.status, 200);
    assert.equal((await inbox.json()).text, 'WhatsApp\nSubmit the lab report by 15 March 2027.\nhttps://example.org/class');
    const reused = await fetch(`${base}/api/share-inbox/${token}`);
    assert.equal(reused.status, 404);
  });
});

test('reminders are persisted across store instances', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'duewise-store-'));
  try {
    const file = path.join(directory, 'reminders.json');
    createStore(file).create({ title: 'Lab report', date: '2027-05-01', remind: 1, source: 'manual' });
    assert.equal(createStore(file).list()[0].title, 'Lab report');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

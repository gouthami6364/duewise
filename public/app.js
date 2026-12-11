const $ = selector => document.querySelector(selector);
const state = { items: [], candidates: [], month: new Date(new Date().getFullYear(), new Date().getMonth(), 1), selectedDate: '', filter: 'open', toastTimer: null };
const pad = number => String(number).padStart(2, '0');
const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const today = () => dateKey(new Date());
const parseDate = key => { const [year, month, day] = key.split('-').map(Number); return new Date(year, month - 1, day); };
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const dateText = key => parseDate(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

async function request(url, options = {}) {
  let response;
  try { response = await fetch(url, options); }
  catch { throw new Error('Could not reach the app server. Check that it is running and try again.'); }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
function toast(message, isError = false) {
  const node = $('#toast'); node.textContent = message; node.classList.toggle('error', isError); node.hidden = false;
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => { node.hidden = true; }, 5000);
}
function setScanStatus(message, error = false) {
  const node = $('#scanStatus'); node.textContent = message; node.classList.toggle('error', error); node.hidden = !message;
}
async function loadItems() {
  try { state.items = await request('/api/reminders'); render(); checkReminders(); }
  catch (error) { toast(error.message, true); }
}
function render() { renderCalendar(); renderDeadlines(); $('#deadlineCount').textContent = state.items.filter(item => !item.done).length; }

function renderCalendar() {
  const year = state.month.getFullYear(), month = state.month.getMonth();
  $('#monthLabel').textContent = state.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('#weekdays').innerHTML = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(day => `<div class="weekday">${day}</div>`).join('');
  const first = new Date(year, month, 1), offset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - offset), html = [];
  for (let index = 0; index < 42; index++) {
    const day = new Date(start); day.setDate(start.getDate() + index);
    const key = dateKey(day), items = state.items.filter(item => item.date === key);
    const chips = items.slice(0, 2).map(item => `<span class="day-chip ${item.done ? 'complete' : key < today() ? 'late' : ''}">${escapeHTML(item.title)}</span>`).join('');
    const more = items.length > 2 ? `<span class="day-more">+${items.length - 2} more</span>` : '';
    const label = `${dateText(key)}${items.length ? `, ${items.length} deadline${items.length === 1 ? '' : 's'}` : ''}`;
    html.push(`<button class="calendar-day ${day.getMonth() !== month ? 'other-month' : ''} ${key === today() ? 'today' : ''} ${key === state.selectedDate ? 'selected' : ''}" type="button" role="gridcell" data-date="${key}" aria-label="${escapeHTML(label)}" aria-pressed="${key === state.selectedDate}"><span class="day-number">${day.getDate()}</span>${chips}${more}</button>`);
  }
  $('#calendar').innerHTML = html.join('');
  $('#calendar').querySelectorAll('[data-date]').forEach(button => button.addEventListener('click', () => selectDate(button.dataset.date)));
  renderSelectedDay();
}
function selectDate(key) {
  state.selectedDate = key;
  if (parseDate(key).getMonth() !== state.month.getMonth()) state.month = new Date(parseDate(key).getFullYear(), parseDate(key).getMonth(), 1);
  $('#manualDate').value = key;
  $('#manualDetails').open = true;
  renderCalendar();
  const title = $('#manualTitle'); title.focus();
}
function renderSelectedDay() {
  const panel = $('#selectedDay');
  if (!state.selectedDate) { panel.hidden = true; return; }
  const items = state.items.filter(item => item.date === state.selectedDate);
  panel.hidden = false;
  panel.innerHTML = `<strong>${escapeHTML(dateText(state.selectedDate))}</strong>${items.length ? ` · ${items.map(item => escapeHTML(item.title)).join(' · ')}` : ' · No deadlines scheduled.'}`;
}
function daysUntil(key) { const current = parseDate(today()), target = parseDate(key); return Math.round((target - current) / 86400000); }
function relativeDate(key) {
  const left = daysUntil(key);
  if (left < 0) return `${Math.abs(left)} day${left === -1 ? '' : 's'} overdue`;
  if (left === 0) return 'Due today';
  if (left === 1) return 'Due tomorrow';
  return `In ${left} days`;
}
function renderDeadlines() {
  const node = $('#deadlineList');
  const open = state.items.filter(item => !item.done).sort((a, b) => a.date.localeCompare(b.date));
  const done = state.items.filter(item => item.done).sort((a, b) => a.date.localeCompare(b.date));
  const items = state.filter === 'open' ? open : state.filter === 'done' ? done : [...open, ...done];
  if (!items.length) {
    const message = state.filter === 'done' ? 'Nothing completed yet.' : state.filter === 'all' ? 'Your calendar is clear.' : 'No deadlines on the list yet.';
    node.innerHTML = `<div class="empty-state"><strong>${message}</strong>Scan a brief or add an assignment to get started.</div>`; return;
  }
  node.innerHTML = items.map(item => {
    const left = daysUntil(item.date), stateClass = !item.done && left < 0 ? 'overdue' : !item.done && left <= 2 ? 'soon' : '';
    const reminder = Number(item.remind) === 0 ? 'Reminder: due date' : `${item.remind}-day reminder`;
    return `<article class="deadline-item"><input class="done-check" type="checkbox" data-done="${item.id}" ${item.done ? 'checked' : ''} aria-label="Mark ${escapeHTML(item.title)} complete"><div><div class="deadline-title">${escapeHTML(item.title)}</div><div class="deadline-meta ${stateClass}">${escapeHTML(dateText(item.date))} · ${item.done ? 'Completed' : relativeDate(item.date)} · ${reminder}</div></div><div class="deadline-actions"><button class="text-action" data-export="${item.id}" type="button" title="Export calendar event" aria-label="Export ${escapeHTML(item.title)} to calendar">↗</button><button class="text-action delete" data-delete="${item.id}" type="button" title="Delete deadline" aria-label="Delete ${escapeHTML(item.title)}">×</button></div></article>`;
  }).join('');
  node.querySelectorAll('[data-done]').forEach(input => input.addEventListener('change', async () => {
    try { await request(`/api/reminders/${input.dataset.done}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done: input.checked }) }); await loadItems(); }
    catch (error) { toast(error.message, true); input.checked = !input.checked; }
  }));
  node.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', async () => {
    const item = state.items.find(row => row.id === Number(button.dataset.delete));
    if (!item || !window.confirm(`Delete “${item.title}”?`)) return;
    try { await request(`/api/reminders/${item.id}`, { method: 'DELETE' }); await loadItems(); toast('Deadline deleted.'); }
    catch (error) { toast(error.message, true); }
  }));
  node.querySelectorAll('[data-export]').forEach(button => button.addEventListener('click', () => {
    const item = state.items.find(row => row.id === Number(button.dataset.export)); if (item) downloadCalendar([item]);
  }));
}

async function scanText() {
  const text = $('#messageInput').value;
  if (!text.trim()) { setScanStatus('Paste an assignment message first.', true); return; }
  setScanStatus('Looking for dates…'); $('#candidates').replaceChildren(); $('#addSelected').hidden = true;
  try { state.candidates = await request('/api/scan-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }); renderCandidates(); }
  catch (error) { setScanStatus(error.message, true); }
}
async function scanFile(file) {
  if (!file) return;
  if (!/\.(pdf|docx)$/i.test(file.name)) { setScanStatus('Please choose a PDF or DOCX file.', true); $('#fileInput').value = ''; return; }
  if (file.size > 15 * 1024 * 1024) { setScanStatus('That file is larger than 15 MB. Choose a smaller one.', true); $('#fileInput').value = ''; return; }
  setScanStatus(`Reading ${file.name}…`); $('#candidates').replaceChildren(); $('#addSelected').hidden = true;
  const form = new FormData(); form.append('file', file);
  try { state.candidates = await request('/api/scan-file', { method: 'POST', body: form }); renderCandidates(); }
  catch (error) { setScanStatus(error.message, true); }
  finally { $('#fileInput').value = ''; }
}
function renderCandidates() {
  const box = $('#candidates'); box.replaceChildren();
  if (!state.candidates.length) { setScanStatus('No dates found. You can add the assignment manually.'); return; }
  setScanStatus(`Found ${state.candidates.length} date${state.candidates.length === 1 ? '' : 's'}. Check the ones that are deadlines, then review the title and date.`);
  state.candidates.forEach((candidate, index) => {
    const article = document.createElement('div'); article.className = 'candidate';
    article.innerHTML = `<input type="checkbox" aria-label="Select deadline ${index + 1}" ${candidate.likely ? 'checked' : ''}><div class="candidate-fields"><input class="candidate-title" maxlength="180" aria-label="Deadline title ${index + 1}"><div class="candidate-date-row"><input class="candidate-date" type="date" aria-label="Deadline date ${index + 1}"><label class="candidate-hint">${candidate.likely ? 'Likely deadline' : 'Review date'}</label></div><label class="sr-only" for="remind-${index}">Reminder interval</label><select class="candidate-remind" id="remind-${index}" aria-label="Reminder for deadline ${index + 1}"><option value="0">Remind on due date</option><option value="1" selected>Remind 1 day before</option><option value="2">Remind 2 days before</option><option value="7">Remind 1 week before</option></select></div>`;
    article.querySelector('.candidate-title').value = candidate.title;
    article.querySelector('.candidate-date').value = candidate.date;
    candidate.elements = { checkbox: article.querySelector('input[type=checkbox]'), title: article.querySelector('.candidate-title'), date: article.querySelector('.candidate-date'), remind: article.querySelector('.candidate-remind') };
    box.append(article);
  });
  $('#addSelected').hidden = false;
}
async function addSelected() {
  const selected = state.candidates.filter(candidate => candidate.elements?.checkbox.checked && candidate.elements.date.value);
  if (!selected.length) { setScanStatus('Select at least one deadline with a valid date.', true); return; }
  const button = $('#addSelected'); button.disabled = true; button.textContent = 'Adding…';
  try {
    for (const candidate of selected) await request('/api/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: candidate.elements.title.value.trim() || 'Assignment deadline', date: candidate.elements.date.value, remind: Number(candidate.elements.remind.value), source: 'scan' }) });
    state.candidates = []; $('#candidates').replaceChildren(); $('#addSelected').hidden = true; $('#messageInput').value = ''; await loadItems(); setScanStatus(`Added ${selected.length} deadline${selected.length === 1 ? '' : 's'} to your calendar.`);
  } catch (error) { setScanStatus(error.message, true); }
  finally { button.disabled = false; button.innerHTML = 'Add selected deadlines <span aria-hidden="true">→</span>'; }
}
async function addManual(event) {
  event.preventDefault();
  const body = { title: $('#manualTitle').value.trim(), date: $('#manualDate').value, remind: Number($('#manualRemind').value), source: 'manual' };
  try { await request('/api/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); $('#manualForm').reset(); $('#manualRemind').value = '1'; await loadItems(); toast('Deadline added to your calendar.'); }
  catch (error) { toast(error.message, true); }
}

function icsEscape(text) { return String(text).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
function compactDate(key) { return key.replaceAll('-', ''); }
function downloadCalendar(items) {
  if (!items.length) { toast('There are no deadlines to export yet.', true); return; }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const events = items.map(item => {
    const next = parseDate(item.date); next.setDate(next.getDate() + 1);
    const remind = Number(item.remind) || 0;
    const trigger = remind ? `-P${remind}D` : 'PT0S';
    return ['BEGIN:VEVENT', `UID:duewise-${item.id}-${compactDate(item.date)}@local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compactDate(item.date)}`, `DTEND;VALUE=DATE:${compactDate(dateKey(next))}`, `SUMMARY:${icsEscape(item.title)}`, `DESCRIPTION:${icsEscape('Assignment deadline tracked with Duewise')}`, 'BEGIN:VALARM', `TRIGGER:${trigger}`, 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(item.title)}`, 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  const calendar = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Duewise//Assignment Deadlines//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR'].join('\r\n');
  const blob = new Blob([calendar], { type: 'text/calendar;charset=utf-8' }), link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = items.length === 1 ? `duewise-${items[0].date}.ics` : 'duewise-deadlines.ics'; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(link.href);
  toast(`Exported ${items.length} calendar event${items.length === 1 ? '' : 's'}. Import the .ics file into your calendar app.`);
}

function checkReminders() {
  const permission = 'Notification' in window ? Notification.permission : 'denied';
  const buttonLabel = permission === 'granted' ? 'Browser reminders on' : permission === 'denied' ? 'Notifications blocked' : 'Enable reminders';
  $('#notifyLabel').textContent = buttonLabel;
  $('#notifyButton').disabled = permission === 'denied';
  if (permission !== 'granted') return;
  for (const item of state.items) {
    const reminderDate = parseDate(item.date); reminderDate.setDate(reminderDate.getDate() - Number(item.remind || 0));
    if (!item.done && dateKey(reminderDate) === today()) {
      const key = `duewise-notified-${item.id}-${item.date}-${item.remind}`;
      if (localStorage.getItem(key)) continue;
      try { const notification = new Notification('Assignment deadline reminder', { body: `${item.title} · due ${dateText(item.date)}`, tag: key }); notification.onclick = () => { window.focus(); notification.close(); }; localStorage.setItem(key, 'sent'); }
      catch { /* Browser permission or platform settings can still block delivery. */ }
    }
  }
}
async function enableNotifications() {
  if (!('Notification' in window)) { toast('This browser does not support notifications. Export a calendar event instead.', true); return; }
  const permission = await Notification.requestPermission();
  checkReminders();
  if (permission === 'granted') toast('Browser reminders are on. Keep this app open on the reminder date.');
  else toast('Notifications were not enabled. You can still export deadlines to your calendar.', true);
}

$('#uploadTab').addEventListener('click', () => setTab('upload'));
$('#pasteTab').addEventListener('click', () => setTab('paste'));
function setTab(name) {
  const isUpload = name === 'upload';
  $('#uploadTab').classList.toggle('active', isUpload); $('#uploadTab').setAttribute('aria-selected', String(isUpload)); $('#uploadPane').hidden = !isUpload;
  $('#pasteTab').classList.toggle('active', !isUpload); $('#pasteTab').setAttribute('aria-selected', String(!isUpload)); $('#pastePane').hidden = isUpload;
}
$('#fileInput').addEventListener('change', event => scanFile(event.target.files[0]));
$('#scanText').addEventListener('click', scanText); $('#addSelected').addEventListener('click', addSelected); $('#manualForm').addEventListener('submit', addManual);
$('#prevMonth').addEventListener('click', () => { state.month.setMonth(state.month.getMonth() - 1); renderCalendar(); });
$('#nextMonth').addEventListener('click', () => { state.month.setMonth(state.month.getMonth() + 1); renderCalendar(); });
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  state.filter = button.dataset.filter; document.querySelectorAll('[data-filter]').forEach(node => node.classList.toggle('active', node === button)); renderDeadlines();
}));
$('#exportAll').addEventListener('click', () => downloadCalendar(state.items)); $('#notifyButton').addEventListener('click', enableNotifications);
const dropzone = $('#dropzone');
for (const name of ['dragenter', 'dragover']) dropzone.addEventListener(name, event => { event.preventDefault(); dropzone.classList.add('dragover'); });
for (const name of ['dragleave', 'drop']) dropzone.addEventListener(name, event => { event.preventDefault(); dropzone.classList.remove('dragover'); });
dropzone.addEventListener('drop', event => scanFile(event.dataTransfer.files[0]));

async function receiveSharedMessage() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('shareToken');
  if (params.has('shareError')) toast('No text came through. Paste the message into Duewise instead.', true);
  if (!token) return;
  window.history.replaceState({}, '', window.location.pathname);
  try {
    const result = await request(`/api/share-inbox/${encodeURIComponent(token)}`);
    setTab('paste');
    $('#messageInput').value = result.text;
    toast('Message received from Share. Check the dates below and add only the ones you want.');
    await scanText();
    $('#captureHeading').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (error) {
    setTab('paste');
    toast(error.message, true);
  }
}

if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
loadItems(); setInterval(checkReminders, 60_000); receiveSharedMessage();

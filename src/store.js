const fs = require('node:fs');
const path = require('node:path');

function createStore(filePath = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'reminders.json')) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  function readAll() {
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return Array.isArray(data) ? data : [];
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Error(`Could not read reminder store: ${error.message}`);
    }
  }

  function writeAll(items) {
    const temporary = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(items, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, filePath);
  }

  return {
    list() {
      return readAll().sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    },
    create(values) {
      const items = readAll();
      const item = {
        id: items.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1,
        title: values.title,
        date: values.date,
        remind: values.remind,
        done: false,
        source: values.source,
        createdAt: new Date().toISOString()
      };
      items.push(item);
      writeAll(items);
      return item;
    },
    update(id, values) {
      const items = readAll();
      const item = items.find(row => row.id === id);
      if (!item) return null;
      if (Object.hasOwn(values, 'done')) item.done = values.done;
      if (Object.hasOwn(values, 'title')) item.title = values.title;
      if (Object.hasOwn(values, 'date')) item.date = values.date;
      if (Object.hasOwn(values, 'remind')) item.remind = values.remind;
      writeAll(items);
      return item;
    },
    remove(id) {
      const items = readAll();
      const remaining = items.filter(row => row.id !== id);
      if (remaining.length === items.length) return false;
      writeAll(remaining);
      return true;
    }
  };
}

module.exports = { createStore };

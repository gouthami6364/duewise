const MONTH_PATTERN = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DEADLINE_WORDS = /\b(submit(?:ted|ting|sion)?|submission|due|deadline|before|last date|no later than|hand\s*in|upload|by\s+(?:the\s+)?\d|must be in|turn in)\b/i;
const pad = value => String(value).padStart(2, '0');

function toISO(year, month, day, referenceDate = new Date()) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 100) year += 2000;
  const result = new Date(year, month - 1, day);
  if (result.getFullYear() !== year || result.getMonth() !== month - 1 || result.getDate() !== day) return null;
  return `${result.getFullYear()}-${pad(result.getMonth() + 1)}-${pad(result.getDate())}`;
}

function withOptionalYear(year, month, day, referenceDate) {
  if (year) return toISO(Number(year), month, day, referenceDate);
  const currentYear = referenceDate.getFullYear();
  const today = new Date(currentYear, referenceDate.getMonth(), referenceDate.getDate());
  let result = new Date(currentYear, month - 1, day);
  if (result.getMonth() !== month - 1 || result.getDate() !== day) return null;
  if (result < today) result = new Date(currentYear + 1, month - 1, day);
  return toISO(result.getFullYear(), month, day, referenceDate);
}

function findDates(text, { referenceDate = new Date() } = {}) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const candidates = new Map();
  const add = (raw, date) => {
    if (!date) return;
    const line = raw.replace(/\s+/g, ' ').trim().replace(/^[,;:–—-]+|[,;:–—-]+$/g, '').trim();
    if (line.length < 4) return;
    const candidateKey = `${date}:${line.toLowerCase()}`;
    const existing = candidates.get(candidateKey);
    const likely = DEADLINE_WORDS.test(line);
    if (!existing || (likely && !existing.likely)) candidates.set(candidateKey, { date, title: line.slice(0, 180), likely });
  };

  const lines = text.split(/\n+|(?<=[.!?])\s+/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  for (const line of lines) {
    let match;
    const isoPattern = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g;
    while ((match = isoPattern.exec(line))) add(line, toISO(+match[1], +match[2], +match[3], referenceDate));

    // Prefer D/M/Y when the first number cannot be a month, otherwise support M/D/Y.
    const numericPattern = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b/g;
    while ((match = numericPattern.exec(line))) {
      const first = +match[1], second = +match[2], year = +match[3];
      const month = first > 12 ? second : second > 12 ? first : first;
      const day = first > 12 ? first : second > 12 ? second : second;
      add(line, toISO(year, month, day, referenceDate));
    }

    const dayMonthPattern = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_PATTERN})\\b\\.?[,]?(?:\\s+(\\d{4}))?`, 'gi');
    while ((match = dayMonthPattern.exec(line))) {
      const month = MONTHS.indexOf(match[2].slice(0, 3).toLowerCase()) + 1;
      add(line, withOptionalYear(match[3] ? +match[3] : null, month, +match[1], referenceDate));
    }

    const monthDayPattern = new RegExp(`\\b(${MONTH_PATTERN})\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'gi');
    while ((match = monthDayPattern.exec(line))) {
      const month = MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()) + 1;
      add(line, withOptionalYear(match[3] ? +match[3] : null, month, +match[2], referenceDate));
    }
  }
  return [...candidates.values()].sort((a, b) => a.date.localeCompare(b.date));
}

module.exports = { findDates, toISO };

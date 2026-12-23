import MarkdownIt from 'markdown-it';
import {topicTags} from '../collections/index.js';
import {formatDate, toDate} from '../utils/index.js';
import {renderPicture} from '../images/picture.js';
import content from './content.js';

const md = new MarkdownIt();

/** Returns all entries from the given array that match the specified key:value pair. */
const where = (items, key, value) =>
  items.filter(item => key.split('.').reduce((o, k) => o?.[k], item) === value);

/** Converts the given date string to ISO 8601 format. */
const toIsoString = date => toDate(date).toISOString();

/** Keep note URLs on UTC minutes, regardless of the build machine's time zone. */
const noteSlug = date => toIsoString(date).slice(0, 16).replace(/\D/g, '');

/** A date some months later, its day clamped to the length of that month. */
const addMonths = (date, months) => {
  const result = new Date(date);
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const daysInMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(date.getDate(), daysInMonth));
  return result;
};

/** Months from start to end, a part month as a fraction (moment.js and dayjs's method). */
const monthsBetween = (start, end) => {
  if (end.getDate() < start.getDate()) return -monthsBetween(end, start);
  const whole =
    (start.getFullYear() - end.getFullYear()) * 12 + (start.getMonth() - end.getMonth());
  const anchor = addMonths(end, whole);
  const before = start - anchor < 0;
  const anchor2 = addMonths(end, whole + (before ? -1 : 1));
  return (
    -(whole + (start - anchor) / (before ? anchor - anchor2 : anchor2 - anchor)) || 0
  );
};

const relativeTime = new Intl.RelativeTimeFormat('en');

// The warning starts at three full years, then quotes the nearest year.
function postAge(date) {
  const years = monthsBetween(toDate(date), new Date()) / 12;
  if (years >= 3) return relativeTime.format(-Math.round(years), 'year');
}

/** Render short feed footers inline, longer or multiline footers as blocks. */
const mdInline = content => {
  if (!content) return;
  return content.length > 200 || content.includes('\n')
    ? md.render(content)
    : md.renderInline(content);
};

export default function filters(config) {
  content(config);
  for (const fn of [where, toIsoString, noteSlug, formatDate, postAge, topicTags]) {
    config.addFilter(fn.name, fn);
  }
  config.addFilter('md', mdInline);
  config.addFilter('picture', (src, alt, className, sizes) =>
    renderPicture({src, alt, className, sizes})
  );
}

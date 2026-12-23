import {topicTags} from '../collections/index.js';
import {formatDate, siteDate, toDate} from '../utils/index.js';
import {renderPicture} from '../images/picture.js';
import content from './content.js';

/** Returns all entries from the given array that match the specified key:value pair. */
const where = (items, key, value) =>
  items.filter(item => key.split('.').reduce((o, k) => o?.[k], item) === value);

/** Converts the given date string to ISO 8601 format. */
const toIsoString = date => toDate(date).toISOString();

/** Keep note URLs on UTC minutes, regardless of the build machine's time zone. */
const noteSlug = date => toIsoString(date).slice(0, 16).replace(/\D/g, '');

const relativeTime = new Intl.RelativeTimeFormat('en');

// The warning starts at three full years, then quotes the nearest year.
export function postAge(date, now = new Date()) {
  const {months} = siteDate(date).until(siteDate(now), {
    largestUnit: 'month',
    smallestUnit: 'month'
  });
  if (months >= 36) return relativeTime.format(-Math.round(months / 12), 'year');
}

export default function filters(config) {
  content(config);
  for (const fn of [where, toIsoString, noteSlug, formatDate, postAge, topicTags]) {
    config.addFilter(fn.name, fn);
  }
  config.addFilter('picture', (src, alt, className, sizes) =>
    renderPicture({src, alt, className, sizes})
  );
}

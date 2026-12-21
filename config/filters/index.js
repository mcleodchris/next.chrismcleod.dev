import site from '../../src/_data/meta.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import { SYSTEM_TAGS } from '../collections/index.js';
import { formatDate, toDate } from '../utils/index.js';
import { makeTootText, makeBlueskyText } from './posse.js';
import { renderPicture } from '../images/picture.js';

const md = new MarkdownIt();

/** Returns all entries from the given array that match the specified key:value pair. */
const where = (items, key, value) =>
  items.filter(item => key.split('.').reduce((o, k) => o?.[k], item) === value);

/** Converts the given date string to ISO 8601 format. */
const toISOString = dateString => toDate(dateString).toISOString();

/** Keep note URLs on UTC minutes, regardless of the build machine's time zone. */
const noteSlug = date => toISOString(date).slice(0, 16).replace(/\D/g, '');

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
  const whole = (start.getFullYear() - end.getFullYear()) * 12 + (start.getMonth() - end.getMonth());
  const anchor = addMonths(end, whole);
  const before = start - anchor < 0;
  const anchor2 = addMonths(end, whole + (before ? -1 : 1));
  return -(whole + (start - anchor) / (before ? anchor - anchor2 : anchor2 - anchor)) || 0;
};

const yearsAgo = date => monthsBetween(toDate(date), new Date()) / 12;

const relativeTime = new Intl.RelativeTimeFormat('en');

/** How long ago a date was in years, such as "3 years ago"; meant for dates over 18 months ago. */
const longAgo = date => relativeTime.format(-Math.round(Math.abs(yearsAgo(date))), 'year');

/** Full years from a date until now. */
const dateDiff = date => Math.trunc(yearsAgo(date)) || 0;

/** Render short feed footers inline, longer or multiline footers as blocks. */
const mdInline = content => {
  if (!content) return;
  return content.length > 200 || content.includes('\n') ? md.render(content) : md.renderInline(content);
};

const excludeTag = (tags, tagToExclude) => {
  if (!Array.isArray(tags)) return [];
  return tags.filter(tag => tag !== tagToExclude);
};

const stripIndex = path => {
  if (!path) return '';
  return path.replace('/index.html', '/');
};
// 'bookmark' has always been kept in feed tags, so it stays.
const tagsToFilterFromFeeds = [
  ...SYSTEM_TAGS.filter(tag => tag !== 'bookmark'),
  'bookmarks',
  'feed',
  'personal',
  'site-meta'
];
const filterTagsFromFeeds = (array) => {
  return array.filter(item => !tagsToFilterFromFeeds.includes(item));
};

/** Removes the system tags, leaving the tags that describe a topic. */
const topicTags = tags => [].concat(tags ?? []).filter(tag => !SYSTEM_TAGS.includes(tag));

// Give social clients a fresh URL without changing the filename Sequoia reads.
const siteImageVersion = createHash('sha256')
  .update(readFileSync(new URL('../../src' + site.meta_data.opengraph_default, import.meta.url)))
  .digest('hex').slice(0, 16);
const socialImageUrl = data => {
  const path = data.ogImage ? '/assets/images/social-preview/' + data.ogImage : site.meta_data.opengraph_default;
  const version = data.ogImageVersion ?? (data.ogImage ? null : siteImageVersion);
  return site.url + path + (version ? '?v=' + version : '');
};

/** `{{ src | picture(alt, className, sizes) }}`: responsive markup from the image manifest. */
const picture = (src, alt, className, sizes) => renderPicture({ src, alt, className, sizes });

export { socialImageUrl };

export default eleventyConfig => {
  eleventyConfig.addFilter('where', where);
  eleventyConfig.addFilter('toIsoString', toISOString);
  eleventyConfig.addFilter('noteSlug', noteSlug);
  eleventyConfig.addFilter('formatDate', formatDate);
  eleventyConfig.addFilter('md', mdInline);
  eleventyConfig.addFilter('longAgo', longAgo);
  eleventyConfig.addFilter('dateDiff', dateDiff);
  eleventyConfig.addFilter('excludeTag', excludeTag);
  eleventyConfig.addFilter('stripIndex', stripIndex);
  eleventyConfig.addFilter('filterTagsFromFeeds', filterTagsFromFeeds);
  eleventyConfig.addFilter('topicTags', topicTags);
  eleventyConfig.addFilter('socialImageUrl', socialImageUrl);
  eleventyConfig.addFilter('makeTootText', makeTootText);
  eleventyConfig.addFilter('makeBlueskyText', makeBlueskyText);
  eleventyConfig.addFilter('picture', picture);
};

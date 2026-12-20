/*
 * A GitHub-style grid per year, newest year first, with a highlighted square
 * for each day that has a post. Styled by src/assets/css/blocks/postgraph.css.
 * Based on @rknightuk/eleventy-plugin-post-graph by Robb Knight (ISC), which
 * this site used with `noStyles: true, sort: 'desc'`.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 24 * 60 * 60 * 1000;

/** The day of the year, from 1, in local time. */
const dayOfYear = date =>
  Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / DAY_MS
  ) + 1;

const isLeapYear = year => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const yearGraph = (year, postDays) => {
  // Monday-first rows, so the first column starts with blanks before 1 January.
  const offset = (new Date(year, 0, 1).getDay() + 6) % 7;
  const days = isLeapYear(year) ? 366 : 365;
  const weeks = Math.ceil((offset + days) / 7);
  const lastRows = offset + days - (weeks - 1) * 7;

  // One SVG unit per day. Leave unused rows in the first and last weeks blank.
  const calendar = `M0 ${offset}H1V0H${weeks}V${lastRows}H${weeks - 1}V7H0Z`;
  const highlights = [...postDays].map(day => {
    const index = offset + day - 1;
    return `M${Math.floor(index / 7)} ${index % 7}h1v1h-1Z`;
  }).join('');
  const columns = Array.from({ length: weeks - 1 }, (_, i) => `M${i + 1} 0V7`).join('');
  const rows = Array.from({ length: 6 }, (_, i) => `M0 ${i + 1}H${weeks}`).join('');
  const months = MONTHS.map(month => `<div>${month}</div>`).join('');
  const label = `${postDays.size} ${postDays.size === 1 ? 'day' : 'days'} with posts in ${year}`;
  return `<div class="epg">
    <div class="epg__year">${year}</div>
    <div class="epg__months">${months}</div>
    <svg class="epg__squares" viewBox="0 0 ${weeks} 7" role="img" aria-label="${label}">
      <path d="${calendar}" />
      <path class="epg__hasPost" d="${highlights}" />
      <path class="epg__gaps" vector-effect="non-scaling-stroke" d="${columns}${rows}" />
    </svg>
  </div>`;
};

const postGraph = posts => {
  const postDaysByYear = new Map();
  for (const post of posts) {
    const date = new Date(post.date || post.data.date);
    const year = date.getFullYear();
    if (!postDaysByYear.has(year)) postDaysByYear.set(year, new Set());
    postDaysByYear.get(year).add(dayOfYear(date));
  }
  return [...postDaysByYear.keys()]
    .sort((a, b) => b - a)
    .map(year => yearGraph(year, postDaysByYear.get(year)))
    .join('');
};

export default postGraph;

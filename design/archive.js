import paths from './reading-paths.json' with {type: 'json'};
import {load} from 'cheerio';
import {formatDate} from '../config/utils/index.js';
import {SYSTEM_TAGS} from '../config/collections/index.js';

export const topics = item => item.data.tags.filter(tag => !SYSTEM_TAGS.includes(tag));

// Use the same calendar as the visible dates. The feed and JSON keep the full instant.
export function calendar(posts) {
  const years = Map.groupBy(posts, post => post.date.getFullYear());
  const first = Math.min(...years.keys());
  const last = Math.max(...years.keys());
  // Keep gaps in the scale, but don't make links to empty years or months.
  const columns = Array.from({length: last - first + 1}, (_, index) => {
    const year = first + index;
    const items = years.get(year) ?? [];
    const months = Map.groupBy(items, item => item.date.getMonth());
    return {
      year,
      count: items.length,
      cells: Array.from({length: 12}, (_, i) => months.get(i)?.length ?? 0),
      months: Array.from(months.values(), entries => ({
        id: formatDate(entries[0].date, 'YYYY-MM'),
        name: formatDate(entries[0].date, 'MMMM'),
        entries
      }))
    };
  });
  const ticks = Array.from({length: 5}, (_, i) =>
    Math.round(first + ((last - first) * i) / 4)
  );
  return {first, last, columns, ticks, years: columns.filter(col => col.count).reverse()};
}

export function opening(html, limit) {
  const $ = load(html);
  $('.markdown-alert, .footnotes, .footnote-ref').remove();
  const paragraphs = $('p')
    .toArray()
    .map(p => $(p).text().replace(/\s+/g, ' ').trim())
    .filter(text => text && !/^(?:Bookmarked )?https?:\/\/\S+$/.test(text));
  const copy = paragraphs.find(text => text.length > 40) ?? paragraphs[0] ?? '';
  if (copy.length <= limit) return copy;
  const fragment = copy.slice(0, limit);
  const sentence = fragment.match(/^.*[.!?](?=\s)/)?.[0];
  return sentence?.length >= limit / 2 ? sentence : fragment.replace(/\s+\S*$/, '') + '…';
}

export function topicIndex(posts) {
  const counts = new Map();
  for (const post of posts) {
    for (const tag of topics(post)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b));
}

// Keep editorial choices separate from the titles, dates and URLs in the blog.
export function readingPaths(posts) {
  const byUrl = new Map(posts.map(post => [post.url, post]));
  return Object.entries(paths).map(([id, {slugs, ...details}]) => {
    const items = slugs.map(slug => {
      const post = byUrl.get('/blog/' + slug + '/');
      if (!post)
        throw new Error('Check reading path ' + id + ' for missing post ' + slug);
      return post;
    });
    return {
      id,
      ...details,
      items,
      first: items[0].date.getFullYear(),
      last: items.at(-1).date.getFullYear()
    };
  });
}

export function neighbours(posts, url) {
  const i = posts.findIndex(post => post.url === url);
  const current = posts[i];
  const path = readingPaths(posts).find(path => path.items.includes(current));
  const position = path && path.items.indexOf(current) + 1;
  return {
    older: posts[i + 1],
    newer: posts[i - 1],
    path,
    position,
    following: path?.items[position]
  };
}

function metadata(item) {
  return {
    title: item.data.title,
    date: item.date.toISOString(),
    tags: topics(item)
  };
}

export function archiveData(items, origin) {
  const posts = items.map(item => ({
    ...metadata(item),
    url: new URL(item.url, origin),
    atUri: item.data.atUri,
    displayDate: formatDate(item.date, 'D MMMM YYYY'),
    summary: opening(item.templateContent, 170)
  }));
  return JSON.stringify({posts}, null, 2);
}

export function bookmarkData(index, origin) {
  const bookmarks = index.entries.map(({item, linkedIn, followUp}) => ({
    ...metadata(item),
    url: item.data.bookmarkOf,
    permalink: new URL(item.url, origin),
    linkedIn: linkedIn.map(post => new URL(post.url, origin)),
    followUp: followUp && {
      post: new URL(followUp.post.url, origin),
      note: followUp.note,
      readingPath: followUp.path && new URL('/paths/#' + followUp.path.id, origin)
    }
  }));
  return JSON.stringify({bookmarks}, null, 2);
}

// Index citations once per build, using the HTML the blog actually links from.
// Never infer a relationship from keywords or change the archived text.
export function references(posts, origin) {
  const links = new Map();
  function add(key, post) {
    if (!links.has(key)) links.set(key, new Set());
    links.get(key).add(post);
  }
  for (const source of posts) {
    const $ = load(source.templateContent);
    for (const anchor of $('a[href]')) {
      const href = $(anchor).attr('href');
      // Bookmark matches use the exact saved address, including query and fragment.
      if (/^https?:\/\//i.test(href)) add(href, source);
      const target = URL.parse(href, origin + source.url);
      if (
        !target ||
        target.origin !== origin ||
        !/^\/(blog|notes)\//.test(target.pathname)
      )
        continue;
      const path = target.pathname.replace(/\/?$/, '/');
      if (path === new URL(source.url, origin).pathname) continue;
      add(path, source);
    }
  }
  return links;
}

// Several recovered posts start with h3 or skip a level. Keep all anchors
// and heading text while nesting the sections under the page's h1.
export function postOutline(html, permalink = '') {
  if (!/<h[1-6]\b/.test(html)) return html;
  const $ = load(html, null, false);
  const ancestors = [];
  let changed = false;
  // Links copied from the homepage should still work after the next post.
  if (permalink) {
    for (const anchor of $('a.heading-anchor[href^="#"]')) {
      anchor.attribs.href = permalink + anchor.attribs.href;
      changed = true;
    }
  }
  for (const heading of $('h1,h2,h3,h4,h5,h6')) {
    const level = Number(heading.name[1]);
    while (ancestors.at(-1) >= level) ancestors.pop();
    const rank = Math.min(2 + ancestors.length, 6);
    if (rank !== level) {
      heading.name = 'h' + rank;
      changed = true;
    }
    ancestors.push(level);
  }
  return changed ? $.html() : html;
}

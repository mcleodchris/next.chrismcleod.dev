import {load} from 'cheerio';

const sixWeeks = 42 * 24 * 60 * 60 * 1000;
const context = (label, page) => ({label, title: page.data.title, url: page.url});

// Reuse the post citation index. Only shared external URLs need a time limit.
// A direct link is useful even when the destination is years older.
export function noteLinks({posts, allNotes, allBookmarks}, origin, hobby, citations) {
  const pages = new Map();
  const saved = new Map();
  for (const post of posts) {
    pages.set(new URL(post.url, origin).pathname, context('On the blog', post));
  }
  for (const bookmark of allBookmarks) {
    const entry = context('Bookmarked', bookmark);
    pages.set(new URL(bookmark.url, origin).pathname, entry);
    saved.set(bookmark.data.bookmarkOf, entry);
  }
  for (const year of Object.keys(hobby)) {
    const url = '/paintslam/' + year + '/';
    pages.set(url, {label: 'My painting log', title: 'Paintslam ' + year, url});
  }

  function match(note, hrefs) {
    const shared = new Set();
    for (const href of hrefs) {
      const target = URL.parse(href, new URL(note.url, origin));
      if (!target) continue;
      if (target.origin === origin) {
        const page = pages.get(target.pathname.replace(/\/?$/, '/'));
        if (page) return page;
        continue;
      }
      if (saved.has(href)) return saved.get(href);
      const sources = citations.get(href);
      if (sources?.size !== 1) continue;
      const [post] = sources;
      if (Math.abs(post.date - note.date) <= sixWeeks) shared.add(post);
    }

    const mentions = citations.get(note.url);
    if (mentions?.size === 1) return context('Mentioned in', [...mentions][0]);
    if (shared.size === 1) return context('Also linked in', [...shared][0]);
  }

  // Build both directions together. A given note appears only once, even
  // when the same link occurs several times in either piece of writing.
  const byNote = new Map();
  const byPage = new Map();
  for (const note of allNotes) {
    const $ = load(note.templateContent, null, false);
    const related = match(
      note,
      $('a[href]')
        .map((_, a) => $(a).attr('href'))
        .get()
    );
    if (!related) continue;
    byNote.set(note.url, related);
    if (!byPage.has(related.url)) byPage.set(related.url, []);
    // Quote just the note, preserving its paragraph breaks without re-embedding
    // links back to the current page or copying another h-entry into the post.
    $('br').replaceWith('\n');
    const text = $.root().text().trim();
    byPage.get(related.url).push({date: note.date, url: note.url, text});
  }
  for (const notes of byPage.values()) notes.sort((a, b) => a.date - b.date);
  return {byNote, byPage};
}

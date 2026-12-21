import {load} from 'cheerio';

// Keep editorial connections distinct from evidence that a post cites the URL.
export function bookmarkIndex(bookmarks, posts, links, paths) {
  const byUrl = new Map(posts.map(post => [post.url, post]));
  const sites = new Set();
  let featured;
  let withNotes = 0;

  const entries = bookmarks.map(item => {
    const {bookmarkOf, followUp} = item.data;
    const host = new URL(bookmarkOf).hostname.replace(/^www\./, '');
    sites.add(host);
    const comment = load(item.templateContent, null, false).text().trim();
    if (comment) withNotes++;
    const linkedIn = [...(links.get(bookmarkOf) ?? [])].filter(p => p.date > item.date);
    const entry = {item, host, comment, linkedIn};
    if (followUp !== undefined) {
      const post = byUrl.get('/blog/' + followUp?.post + '/');
      if (!post || post.date <= item.date) {
        throw new Error(
          `${item.inputPath}: followUp.post must name a later blog post (got "${followUp?.post}")`
        );
      }
      if (followUp.note !== undefined && typeof followUp.note !== 'string') {
        throw new Error(`${item.inputPath}: followUp.note must be text`);
      }
      const path = paths.find(path => path.items.includes(post));
      entry.followUp = {post, note: followUp.note?.trim(), path};
      if (!featured || post.date > featured.followUp.post.date) featured = entry;
    }
    // Show a follow-up only once, even when the post also links to the bookmark.
    entry.related = entry.followUp
      ? [entry.followUp.post, ...linkedIn.filter(p => p !== entry.followUp.post)]
      : linkedIn;
    return entry;
  });
  const others = entries.filter(entry => entry !== featured && entry.related.length);
  return {entries, sites: sites.size, withNotes, featured, others};
}

import {formerUrls} from '../identity/redirects.js';
import {paintingArchive} from './paintslam.js';
import {bookmarkIndex} from './bookmarks.js';
import {noteLinks} from './note-links.js';
import {
  calendar,
  opening,
  postOutline,
  topicIndex,
  postIndex,
  references
} from './archive.js';

export default function content(config) {
  for (const fn of [calendar, paintingArchive, opening, postOutline, topicIndex]) {
    config.addFilter(fn.name, fn);
  }

  // Reading paths need only metadata. Wait for rendered HTML before indexing
  // citations, comments and Note contexts. Drop both indexes on every rebuild.
  let blog, index;
  config.on('eleventy.before', () => {
    blog = index = undefined;
  });
  config.addFilter(
    'resolvePaths',
    (posts, definitions) => (blog ??= postIndex(posts, definitions)).paths
  );

  // Nunjucks supplies the global data in ctx. The JSON export passes it directly.
  config.addFilter('contentIndex', function (collections, data = this.ctx) {
    if (index) return index;
    const {meta, legacyRedirects, hobby, readingPaths} = data;
    const {all, posts, allBookmarks} = collections;
    blog ??= postIndex(posts, readingPaths);
    const {resolve} = formerUrls(all, legacyRedirects);
    const links = references(posts, meta.url, resolve);
    index = {
      posts: blog.byUrl,
      citedBy: url => [...(links.get(url) ?? [])],
      bookmarks: bookmarkIndex(allBookmarks, blog, links),
      notes: noteLinks(collections, meta.url, hobby, links, resolve)
    };
    return index;
  });
}

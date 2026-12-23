import {paintingArchive} from './paintslam.js';
import {bookmarkIndex} from './bookmarks.js';
import {noteLinks} from './note-links.js';
import {
  calendar,
  opening,
  postOutline,
  topicIndex,
  resolvePaths,
  neighbours,
  references
} from './archive.js';

export default function content(config) {
  for (const fn of [calendar, paintingArchive, opening, postOutline, topicIndex]) {
    config.addFilter(fn.name, fn);
  }

  // These indexes depend on the rendered content. Build each on first use
  // and discard it before the next render, including in watch mode.
  const cache = new Map();
  config.on('eleventy.before', () => cache.clear());
  function oncePerBuild(build) {
    return (...args) => cache.getOrInsertComputed(build, () => build(...args));
  }

  const paths = oncePerBuild(resolvePaths);
  const citations = oncePerBuild(references);
  const notes = oncePerBuild((collections, origin, hobby) =>
    noteLinks(collections, origin, hobby, citations(collections.posts, origin))
  );

  config.addFilter('resolvePaths', paths);
  config.addFilter('neighbours', (posts, url, definitions) =>
    neighbours(posts, url, paths(posts, definitions))
  );
  config.addFilter('citedBy', (posts, url, origin) => [
    ...(citations(posts, origin).get(new URL(url, origin).pathname) ?? [])
  ]);
  config.addFilter(
    'bookmarkIndex',
    oncePerBuild((items, posts, origin, definitions) =>
      bookmarkIndex(items, posts, citations(posts, origin), paths(posts, definitions))
    )
  );
  config.addFilter('noteContext', (collections, url, origin, hobby) =>
    notes(collections, origin, hobby).byNote.get(url)
  );
  config.addFilter(
    'notesFor',
    (collections, url, origin, hobby) =>
      notes(collections, origin, hobby).byPage.get(url) ?? []
  );
}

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

// Shared by the pages, layouts and JSON exports. Resolve links only once
// the post, bookmark and note bodies are available for this build.
export default function content(config) {
  for (const fn of [calendar, paintingArchive, opening, postOutline, topicIndex]) {
    config.addFilter(fn.name, fn);
  }
  let paths;
  let incoming;
  let saved;
  let connections;
  config.on('eleventy.before', () => {
    paths = undefined;
    incoming = undefined;
    saved = undefined;
    connections = undefined;
  });
  const pathsFor = (posts, definitions) => (paths ??= resolvePaths(posts, definitions));
  config.addFilter('resolvePaths', pathsFor);
  config.addFilter('neighbours', (posts, url, definitions) =>
    neighbours(posts, url, pathsFor(posts, definitions))
  );

  const citations = (posts, origin) => (incoming ??= references(posts, origin));
  config.addFilter('citedBy', (posts, url, origin) => {
    return [...(citations(posts, origin).get(new URL(url, origin).pathname) ?? [])];
  });
  function bookmarks(items, posts, origin, definitions) {
    saved ??= bookmarkIndex(items, posts, citations(posts, origin), pathsFor(posts, definitions));
    return saved;
  }
  config.addFilter('bookmarkIndex', bookmarks);
  function linkedNotes(collections, origin, hobby) {
    connections ??= noteLinks(
      collections,
      origin,
      hobby,
      citations(collections.posts, origin)
    );
    return connections;
  }
  config.addFilter('noteContext', (collections, url, origin, hobby) =>
    linkedNotes(collections, origin, hobby).byNote.get(url)
  );
  config.addFilter(
    'notesFor',
    (collections, url, origin, hobby) =>
      linkedNotes(collections, origin, hobby).byPage.get(url) ?? []
  );
}

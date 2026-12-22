import {identity} from '../config/identity/index.js';
import {socialImageUrl} from '../config/filters/index.js';
import {generateImages} from '../helpers/generate-og-images.js';
import {compiledAsset, registerAssets} from '../config/template-languages/assets.js';
import {compileStylesheet} from '../config/template-languages/css-config.js';
import {bundle} from '../config/template-languages/js-config.js';
import history from './history.js';
import {paintingArchive} from './paintslam.js';
import {bookmarkIndex} from './bookmarks.js';
import {noteLinks} from './note-links.js';
import {
  calendar,
  opening,
  postOutline,
  topicIndex,
  readingPaths,
  neighbours,
  archiveData,
  bookmarkData,
  references
} from './archive.js';

// Both entry points share the same layouts, routes and versioned assets.
export default function configureDesign(config, {preview}) {
  if (!preview) config.addPassthroughCopy('src/assets/images/portrait-*');
  config.addPassthroughCopy('src/assets/images/icn-external.svg');
  let versions;
  config.on('eleventy.before', async ({directories}) => {
    versions = await generateImages({previewDir: directories.output});
  });
  function cover(title) {
    const ogImage = title && identity('post', title).previewImage;
    return {ogImage, ogImageVersion: versions[ogImage || 'opengraph-default.jpg']};
  }
  config.addFilter('previewCard', cover);
  config.addFilter('coverPath', title => {
    const url = new URL(socialImageUrl(cover(title)));
    return url.pathname + url.search;
  });
  for (const name of ['base', 'post', 'note', 'bookmark', 'page', 'blog']) {
    config.addLayoutAlias(name, '../../design/' + name + '.njk');
  }
  config.addLayoutAlias('notes', '../../design/stream.njk');
  config.addLayoutAlias('bookmarks', '../../design/bookmarks.njk');
  config.addLayoutAlias('paintslam', '../../design/paintslam.njk');
  for (const file of [
    'pages/index.md',
    'pages/about.md',
    'pages/bookmarks.md',
    'pages/archive.md',
    'pages/paintslam-year.njk',
    'pages/tags.njk',
    'bookmarks/data.njk',
    'pages/follow.md'
  ]) {
    config.ignores.add('./src/' + file);
  }
  for (const [name, fn] of Object.entries({
    calendar,
    paintingArchive,
    opening,
    postOutline,
    topicIndex,
    readingPaths,
    neighbours
  })) {
    config.addFilter(name, fn);
  }
  let incoming;
  let saved;
  let connections;
  config.on('eleventy.before', () => {
    incoming = undefined;
    saved = undefined;
    connections = undefined;
  });
  const citations = (posts, origin) => (incoming ??= references(posts, origin));
  config.addFilter('citedBy', (posts, url, origin) => {
    return [...(citations(posts, origin).get(new URL(url, origin).pathname) ?? [])];
  });
  function bookmarks(items, posts, origin) {
    saved ??= bookmarkIndex(items, posts, citations(posts, origin), readingPaths(posts));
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
  config.addPassthroughCopy({
    'design/type': 'assets/fonts',
    'design/pixel-meadow/{4_icon.png,latest_little_thing.png,*.svg}': 'pixel-meadow'
  });

  registerAssets(config, {
    'sequoia-subscribe': compiledAsset('./src/assets/scripts/sequoia-subscribe.js', bundle),
    'sequoia-comments': compiledAsset('./src/assets/scripts/sequoia-comments.js', bundle),
    style: compiledAsset(
      './design/style.css',
      compileStylesheet,
      '/assets/css/design.css'
    ),
    paintslam: compiledAsset(
      './design/paintslam.css',
      compileStylesheet,
      '/assets/css/paintslam.css'
    ),
    notes: compiledAsset(
      './design/notes.css',
      compileStylesheet,
      '/assets/css/notes.css'
    ),
    script: compiledAsset('./design/site.js', bundle, '/assets/scripts/design.js'),
    pathsStyle: compiledAsset(
      './design/with-paths.css',
      compileStylesheet,
      '/assets/css/with-paths.css'
    ),
    follow: compiledAsset('./design/follow.js', bundle, '/assets/scripts/follow.js'),
    bookmarks: compiledAsset(
      './design/filter-bookmarks.js',
      bundle,
      '/assets/scripts/filter-bookmarks.js'
    )
  });

  function page(name, title, permalink, extra = {}) {
    config.addTemplate(
      'design-' + name + '.njk',
      '{% include "design/' + name + '.njk" %}',
      {
        title,
        permalink,
        layout: 'base',
        ...extra
      }
    );
  }
  page('home', 'Chris McLeod', '/', {
    description:
      'A personal blog about software, the web, miniature painting and life since 2002.'
  });
  page('about', 'Just what the Dickens is this all about?', '/about/', {
    description:
      'About Chris McLeod, with reading paths through work, Azure and learning new things.'
  });
  page('archive', 'Archives', '/blog/');
  page('topics', 'Topics', '/topics/');
  page('paths', 'Reading paths', '/paths/');
  // As with Bookmarks, resolve the note links in the layout after rendering.
  config.addTemplate('design-paintslam.njk', '', {
    layout: 'paintslam',
    permalink: '/paintslam/{{ theYear }}/',
    pagination: {
      data: 'hobby',
      size: 1,
      alias: 'theYear',
      addAllPagesToCollections: true
    },
    eleventyComputed: {title: 'Paintslam {{ theYear }}'}
  });
  page('search', 'Search', '/search/');
  if (preview) {
    history(config);
    page('history', 'Pixel Meadow in June 2005', '/archive/pixel-meadow/');
  }
  page('follow', 'Follow', '/follow/');
  // The layout runs after post links and bookmark comments have rendered.
  config.addTemplate('design-bookmarks.njk', '', {
    title: 'Bookmarks',
    permalink: '/bookmarks/0/',
    layout: 'bookmarks',
    description: 'Things I’ve saved around the web and the posts they led to.'
  });
  page('tag', 'Topic', '/tags/{{ tag }}/', {
    pagination: {data: 'collections.contentTags', size: 1, alias: 'tag'},
    eleventyComputed: {title: '{{ tag }}'}
  });

  function resource(name, permalink, body) {
    const extension = typeof body === 'function' ? '.11ty.js' : '.njk';
    config.addTemplate(name + extension, body, {
      permalink,
      eleventyExcludeFromCollections: true
    });
  }
  // Former URLs still linked from the writing. Keep source Markdown intact.
  const former = {
    '/archive/': '/blog/',
    '/bookmarks/': '/bookmarks/0/',
    '/bookmarks/1/': '/bookmarks/0/',
    '/sitemap/': '/blog/',
    '/2004/05/25/centrino-wireless-in-gentoo/': '/blog/centrino-wireless-in-gentoo/',
    '/2005/08/24/when-software-bugs-refuse-to-die/':
      '/blog/when-software-bugs-refuse-to-die/',
    '/blog/god-of-war/': '/blog/god-of-war-2018/',
    '/blog/sunsetting-a-decades-old-email-address.markdown/':
      '/blog/sunsetting-a-decades-old-email-address/',
    '/blog/how-i-use-generative-ai-to-write-blog-posts/':
      '/blog/how-i-use-generative-ai-to-help-write-blog-posts/',
    '/blog/returning-to-warhammer-40000-the-game/':
      '/blog/on-returning-to-warhammer-40000-the-game/',
    '/blog/armies-on-parade-painting-begins/': '/blog/armies-on-parade-painting-begins!/'
  };
  for (const [i, [from, to]] of Object.entries(former).entries()) {
    resource(
      'former-' + i,
      from,
      `<!doctype html><html lang="en">
      <meta charset="utf-8"><title>Redirecting…</title>
      <link rel="canonical" href="{{ meta.url }}${to}">
      <meta name="robots" content="noindex">
      <meta http-equiv="refresh" content="0; url=${to}">
      <a href="${to}">This page has moved.</a></html>`
    );
  }
  // A JS template lets Eleventy defer the summaries until the posts have rendered.
  resource('archive-data', '/archive/posts.json', ({collections, meta}) =>
    archiveData(collections.posts, meta.url)
  );
  resource('bookmark-data', '/bookmarks/data.json', ({collections, meta}) =>
    bookmarkData(
      bookmarks(collections.allBookmarks, collections.posts, meta.url),
      meta.url
    )
  );
  resource('opml', '/follow/feeds.opml', '{% include "design/feeds.opml.njk" %}');
  if (preview) {
    resource('branding', '/ideas/branding/', '{% include "design/branding.njk" %}');
  }
}

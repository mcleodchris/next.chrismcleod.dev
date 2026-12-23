import meta from './meta.js';

/**
 * Every published feed. Each entry is served at /follow/<key>/feed.{atom,rss,json};
 * an entry with `legacy` is also served as an older Atom feed whose contract
 * (URL, id, title, entry count and entry links) predates the /follow/ feeds.
 */
export default [
  {
    key: 'blog',
    home: '/',
    description: 'Longer pieces on software, the web and life in general.',
    name: 'Blog Posts',
    label: 'main blog feed',
    collection: 'posts',
    limit: 24,
    legacy: {
      url: '/feed.xml',
      limit: 24,
      title: meta.blog.name
    }
  },
  {
    key: 'bookmarks',
    home: '/bookmarks/0/',
    description: 'Interesting things I’ve found on other people’s sites.',
    name: 'Bookmarks',
    label: 'bookmarks feed',
    collection: 'allBookmarks',
    limit: 50,
    legacy: {
      url: '/bookmarks/feed.xml',
      limit: 24,
      title: "Chris McLeod's bookmarks",
      subtitle: 'Links saved by Chris McLeod',
      linkToBookmark: true
    }
  },
  {
    key: 'notes',
    home: '/notes/',
    description: 'Short updates and things I’m thinking about.',
    name: 'Notes',
    label: 'notes feed',
    collection: 'allNotes',
    limit: 50
  }
];

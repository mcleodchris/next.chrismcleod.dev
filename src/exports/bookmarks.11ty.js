import {bookmarkData} from '../../config/filters/archive.js';

export default class Bookmarks {
  data() {
    return {permalink: '/bookmarks/data.json', eleventyExcludeFromCollections: true};
  }

  render({collections, meta, readingPaths}) {
    const index = this.bookmarkIndex(
      collections.allBookmarks,
      collections.posts,
      meta.url,
      readingPaths
    );
    return bookmarkData(index, meta.url);
  }
}

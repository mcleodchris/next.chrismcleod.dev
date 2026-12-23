import {bookmarkData} from '../../config/filters/archive.js';

export default class Bookmarks {
  data() {
    return {permalink: '/bookmarks/data.json', eleventyExcludeFromCollections: true};
  }

  render(data) {
    const {bookmarks} = this.contentIndex(data.collections, data);
    return bookmarkData(bookmarks, data.meta.url);
  }
}

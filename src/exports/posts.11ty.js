import {archiveData} from '../../config/filters/archive.js';

export default class Posts {
  data() {
    return {permalink: '/archive/posts.json', eleventyExcludeFromCollections: true};
  }

  render({collections, meta}) {
    return archiveData(collections.posts, meta.url);
  }
}

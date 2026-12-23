/** Tags added by directory data to group content, rather than to describe a topic. */
export const SYSTEM_TAGS = ['posts', 'bookmark', 'notes', 'all'];
export const topicTags = tags =>
  [].concat(tags ?? []).filter(tag => !SYSTEM_TAGS.includes(tag));

export default function collections(config) {
  const newestFirst = folder => collection =>
    collection.getFilteredByGlob(`./src/${folder}/*.md`).reverse();
  config.addCollection('posts', newestFirst('posts'));
  config.addCollection('allBookmarks', newestFirst('bookmarks'));
  config.addCollection('allNotes', newestFirst('notes'));
  config.addCollection('contentTags', collection => {
    const tags = collection.getAll().flatMap(item => topicTags(item.data.tags));
    return [...new Set(tags)].sort((a, b) => a.localeCompare(b));
  });
}

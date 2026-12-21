/** Tags added by directory data to group content, rather than to describe a topic. */
const SYSTEM_TAGS = ['posts', 'timeline', 'bookmark', 'notes', 'all'];

const getAllPosts = collection => collection.getFilteredByGlob('./src/posts/*.md').reverse();
const getAllBookmarks = collection => collection.getFilteredByGlob('./src/bookmarks/*.md').reverse();
const getAllNotes = collection => collection.getFilteredByGlob('./src/notes/*.md').reverse();

// The regular archive lists post tags by popularity across the site.
const tagList = collection => {
  const counts = new Map();
  for (const post of getAllPosts(collection)) {
    for (const tag of post.data.tags ?? []) {
      if (!SYSTEM_TAGS.includes(tag) && !counts.has(tag)) {
        counts.set(tag, collection.getFilteredByTag(tag).length);
      }
    }
  }
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
};

const getGraph = collection =>
  getAllPosts(collection).concat(getAllBookmarks(collection), getAllNotes(collection)).sort((a, b) => b.date - a.date);

/** Every topic tag used by any item, alphabetically: one tag page each. */
const contentTags = collection => {
  const tags = new Set();
  collection.getAll().forEach(item => {
    [].concat(item.data.tags ?? []).forEach(tag => tags.add(tag));
  });
  SYSTEM_TAGS.forEach(tag => tags.delete(tag));
  return [...tags].sort((a, b) => a.localeCompare(b));
};

export { SYSTEM_TAGS };

export default (eleventyConfig, { preview = false } = {}) => {
  eleventyConfig.addCollection('posts', getAllPosts);
  eleventyConfig.addCollection('allBookmarks', getAllBookmarks);
  eleventyConfig.addCollection('allNotes', getAllNotes);
  eleventyConfig.addCollection('contentTags', contentTags);
  if (!preview) {
    eleventyConfig.addCollection('tagList', tagList);
    eleventyConfig.addCollection('graph', getGraph);
  }
};

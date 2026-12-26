// Vertical offsets in the original 600 × 3908 screenshot.
const positions = [
  ['diary', 146, '2005-06-20-diary-of-a-first-time-gambler'],
  ['fonts', 1392, '2005-06-16-desert-island-fonts'],
  ['home', 1798, '2005-06-15-six-tips-for-working-from-home'],
  ['eyeballs', 2456, '2005-06-10-up-to-my-eyeballs'],
  ['designer', 3038, '2005-05-30-looking-for-a-designer']
];

export default function history(config) {
  config.addPassthroughCopy({'src/assets/images/pixel-meadow/june-2005.jpg': 'pixel-meadow/june-2005.jpg'});
  config.addFilter('pixelMeadowContents', posts =>
    positions.map(([id, start, file]) => {
      const post = posts.find(item => item.inputPath === `./src/posts/${file}.md`);
      if (!post) throw new Error('Missing Pixel Meadow post: ' + file);
      return {id, start, title: post.data.title, date: post.date, url: post.url};
    })
  );
}

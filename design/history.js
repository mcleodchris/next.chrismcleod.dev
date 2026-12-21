import {readFileSync} from 'node:fs';
import {readFrontMatter} from '../helpers/front-matter.js';
import {formatDate} from '../config/utils/index.js';
import {slug} from '../config/identity/index.js';

// These coordinates are measured in the original 600 × 3908 screenshot.
// Six Tips already has a published URL. Only the other four need transcripts.
const positions = [
  ['diary', 146, 1217, '2005-06-20-diary-of-a-first-time-gambler'],
  ['fonts', 1392, 1766, '2005-06-16-desert-island-fonts'],
  ['home', 1798, 2417, '2005-06-15-six-tips-for-working-from-home'],
  ['eyeballs', 2456, 3008, '2005-06-10-up-to-my-eyeballs'],
  ['designer', 3038, 3433, '2005-05-30-looking-for-a-designer']
];

export default function history(config) {
  const folder = 'recovery/pixel-meadow';
  config.addPassthroughCopy({[folder + '/june-2005.jpg']: 'pixel-meadow/june-2005.jpg'});
  config.addLayoutAlias('transcript', '../../design/transcript.njk');
  const contents = positions.map(([id, start, end, file]) => {
    const recovered = id !== 'home';
    const path = (recovered ? folder : 'src/posts') + '/' + file + '.md';
    const source = readFileSync(path, 'utf8');
    const {title, date} = readFrontMatter(source);
    const url = (recovered ? '/archive/pixel-meadow/' : '/blog/') + slug(title) + '/';
    if (recovered) {
      // Keep the private comparison pages out of collections, feeds and search.
      config.addTemplate(
        'transcripts/' + file + '.md',
        source.replace(/^---[\s\S]*?\n---\s*/, ''),
        {
          layout: 'transcript',
          permalink: url,
          title,
          date,
          eleventyExcludeFromCollections: true,
          scan: {id, start, height: end - start}
        }
      );
    }
    return {id, title, date: formatDate(date, 'D MMM'), start, url};
  });
  config.addGlobalData('pixelMeadow', contents);
}

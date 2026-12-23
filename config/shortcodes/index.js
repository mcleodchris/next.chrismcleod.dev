import {formatDate} from '../utils/index.js';
import {renderPicture} from '../images/picture.js';

// Legacy widths after the lazy flag are ignored. The manifest supplies them.
function image(src, alt, caption, sizes, className, lazy = true) {
  if (!alt) throw new Error(`Missing \`alt\` on image from: ${src}`);
  const picture = renderPicture({
    src,
    alt,
    className: className || undefined,
    loading: lazy ? 'lazy' : 'eager',
    sizes: sizes || undefined
  });
  return `<figure>${picture}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
}

function youtube(id, label) {
  return `
  <div class="youtube-embed"> <lite-youtube videoid="${id}" style="background-image: url('https://i.ytimg.com/vi/${id}/hqdefault.jpg');">
  <button type="button" class="lty-playbtn">
    <span class="lyt-visually-hidden">${label}</span>
  </button>
</lite-youtube></div>
    `;
}

export default function shortcodes(config) {
  config.addShortcode('image', image);
  config.addShortcode('youtube', youtube);
  config.addShortcode('year', () => formatDate(new Date(), 'YYYY'));
}

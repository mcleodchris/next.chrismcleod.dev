import {formatDate} from '../utils/index.js';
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
  config.addShortcode('youtube', youtube);
  config.addShortcode('year', () => formatDate(new Date(), 'YYYY'));
}

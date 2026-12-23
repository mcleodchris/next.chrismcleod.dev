import {escapeAttribute, escapeText} from 'entities';
import {formatDate} from '../utils/index.js';

function youtube(id, label) {
  const title = label || 'Watch on YouTube';
  return `<div class="youtube-embed"><lite-youtube videoid="${escapeAttribute(id)}" videotitle="${escapeAttribute(title)}"></lite-youtube><a href="https://www.youtube.com/watch?v=${encodeURIComponent(id)}">${escapeText(title)}</a></div>`;
}

export default function shortcodes(config) {
  config.addShortcode('youtube', youtube);
  config.addShortcode('year', () => formatDate(new Date(), 'YYYY'));
}

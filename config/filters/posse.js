import {decodeHTML} from 'entities';
import TurndownService from 'turndown';
import {getMastodonLength} from './mastodonCounter.js';
import meta from '../../src/_data/meta.js';

// Based on Robb Knight’s implementation at https://github.com/rknightuk/rknight.me/blob/master/config/filters/indieweb.js
const markdown = new TurndownService();
markdown.addRule('link', {
  filter: 'a',
  replacement(text, {href}) {
    if (text.startsWith('@') && href.includes('/@')) {
      const url = new URL(href);
      return `${url.pathname.replace('/', '')}@${url.host}`;
    }
    return text === href ? text : `${text} (${href})`;
  }
});
markdown.addRule('blockquote', {
  filter: 'blockquote',
  replacement: text => `> "${text.trim()}"`
});
markdown.addRule('img', {filter: 'img', replacement: () => ''});

function posseText(post, limit) {
  const permalink = meta.url + post.permalink;
  const title = decodeHTML(post.title ?? '');
  if (!['bookmark', 'note'].includes(post.layout)) return `${title} ${permalink}`;

  const content = markdown.turndown(decodeHTML(post.content ?? ''));
  if (post.layout === 'note') {
    const available = limit - permalink.length;
    return getMastodonLength(content).length <= available - 1
      ? `${content}\n\n📌 ${permalink}`
      : `${content.slice(0, available - 13)}…\n\n${permalink}`;
  }

  const fits = text => (limit === 500 ? getMastodonLength(text) : text).length <= limit;
  const link = `🔗 ${title} ${post.bookmark}`;
  const full = content ? `${link}\n\n${content}` : link;
  if (fits(full)) return full;
  const short = `${link}\n\n${content.split('\n')[0]}…\n\n📌 ${permalink}`;
  return fits(short) ? short : link;
}

export const makeTootText = post => posseText(post, 500);
export const makeBlueskyText = post => posseText(post, 295);

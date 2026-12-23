import {decodeHTML} from 'entities';
import TurndownService from 'turndown';
import {getMastodonLength} from './mastodonCounter.js';
import meta from '../../src/_data/meta.js';

// Based on Robb Knight’s implementation at https://github.com/rknightuk/rknight.me/blob/master/config/filters/indieweb.js
const markdown = new TurndownService();
markdown.addRule('link', {
  filter: 'a',
  replacement(text, {href, textContent}) {
    if (!href) return text;
    if (text.startsWith('@') && href.includes('/@')) {
      const url = new URL(href);
      return `${url.pathname.replace('/', '')}@${url.host}`;
    }
    return textContent === href ? href : `${text} (${href})`;
  }
});
markdown.addRule('blockquote', {
  filter: 'blockquote',
  replacement: text => `> "${text.trim()}"`
});
markdown.addRule('img', {filter: 'img', replacement: () => ''});

const graphemes = new Intl.Segmenter('en', {granularity: 'grapheme'});
const length = text => [...graphemes.segment(text)].length;
const fitsBluesky = text => length(text) <= 295;
const fitsMastodon = text => length(getMastodonLength(text)) <= 500;

// Prefer whole words. Only split a single long word, never a link or an emoji.
function caption(text, suffix, fits) {
  if (fits(text + suffix)) return text + suffix;
  if (!fits('…' + suffix)) {
    if (fits(suffix.trim())) return suffix.trim();
    // An exceptionally long Post URL cannot be shared intact. Keep the title.
    suffix = '';
  }
  const tail = '…' + suffix;
  let copy = '';
  for (const [word] of text.matchAll(/\s*\S+/gu)) {
    if (fits(copy + word + tail)) {
      copy += word;
      continue;
    }
    if (!copy && !/(?:https?:\/\/|www\.)/i.test(word)) {
      for (const {segment} of graphemes.segment(word)) {
        if (!fits(copy + segment + tail)) break;
        copy += segment;
      }
    }
    break;
  }
  return copy ? copy + tail : suffix.trim();
}

function posseText(post, fits) {
  const permalink = meta.url + (post.permalink ?? '/');
  const title = decodeHTML(post.title ?? '');
  if (!['bookmark', 'note'].includes(post.layout))
    return caption(title, ' ' + permalink, fits);

  const content = markdown.turndown(post.content ?? '');
  const pin = '\n\n📌 ' + permalink;
  if (post.layout === 'note') return caption(content, pin, fits);

  const target = post.bookmark && fits(post.bookmark) ? post.bookmark : permalink;
  const link = `🔗 ${title} ${target}`;
  if (!fits(link)) return caption(title, ' ' + target, fits);
  const full = content ? `${link}\n\n${content}` : link;
  if (fits(full)) return full;
  const short = `${link}\n\n${content.split('\n')[0]}…${pin}`;
  return fits(short) ? short : link;
}

export const makeTootText = post => posseText(post, fitsMastodon);
export const makeBlueskyText = post => posseText(post, fitsBluesky);

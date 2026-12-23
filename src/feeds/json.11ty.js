import {absoluteUrl} from '@11ty/eleventy-plugin-rss';
import {SYSTEM_TAGS} from '../../config/collections/index.js';
import {makeTootText, makeBlueskyText} from '../../config/filters/posse.js';

// 'bookmark' has always been kept in feed tags.
const excludedTags = new Set([
  ...SYSTEM_TAGS,
  'bookmarks',
  'feed',
  'personal',
  'site-meta'
]);
excludedTags.delete('bookmark');

/** The JSON Feed (https://jsonfeed.org/version/1.1) for each entry in `feeds`. */
export default class JsonFeed {
  data() {
    return {
      pagination: {data: 'feeds', size: 1, alias: 'feed'},
      permalink: data => `/follow/${data.feed.key}/feed.json`
    };
  }

  render({feed, meta, collections, page, designPreview}) {
    const entries = collections[feed.collection].slice(0, feed.limit);
    const items = entries.map(({data, url, date, templateContent}) => {
      const {layout, title, bookmarkOf} = data;
      const tags = data.tags.filter(tag => !excludedTags.has(tag));
      const permalink = url?.replace('/index.html', '/') ?? '';
      const posse = {
        layout,
        title,
        bookmark: bookmarkOf,
        content: templateContent,
        permalink
      };
      return {
        id: url ?? '',
        title: title ?? '',
        url: absoluteUrl(permalink, meta.url),
        content_html: templateContent,
        summary: data.excerpt ?? '',
        image: data.image ? this.url(data.image) : '',
        ...(layout === 'bookmark' && {external_url: this.url(bookmarkOf ?? '')}),
        _posse: {
          masto_text: makeTootText(posse),
          bsky_text: makeBlueskyText(posse),
          tags,
          opengraph: this.coverUrl(feed.key === 'blog' && title)
        },
        date_published: date.toISOString(),
        tags
      };
    });

    return JSON.stringify(
      {
        version: 'https://jsonfeed.org/version/1.1',
        user_comment:
          'This is a JSON feed. Subscribe by copying the URL from the address bar into your newsreader.',
        title: `${meta.blog.name} — ${feed.name} — JSON Feed`,
        description: meta.siteDescription,
        home_page_url: meta.url,
        feed_url: absoluteUrl(page.url, meta.url),
        authors: [
          {
            name: meta.author,
            url: meta.url,
            avatar: designPreview ? undefined : meta.indieweb.avatar
          }
        ],
        items
      },
      null,
      2
    );
  }
}

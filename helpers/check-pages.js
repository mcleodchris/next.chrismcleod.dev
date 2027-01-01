// Check the actual output, including the HTML available before JavaScript runs.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {builtSite} from './built-site.js';
import {checkedCover, compiledAssets} from './check-assets.js';
import {checkFeeds} from './check-feeds.js';
import sharp from 'sharp';
import {identity} from '../config/identity/index.js';
import {XMLParser, XMLValidator} from 'fast-xml-parser';
import {SYSTEM_TAGS} from '../config/collections/index.js';
import {formatDate} from '../config/utils/index.js';
import hobby from '../src/_data/hobby.js';
import navigation from '../src/_data/navigation.js';
import syndication from '../src/_data/syndication.js';
import paths from '../src/_data/readingPaths.json' with {type: 'json'};
import legacyRedirects from '../src/_data/legacyRedirects.json' with {type: 'json'};

const preview = process.argv.includes('--preview');
const root = preview ? '.cache/design' : 'dist';
const {read, page, files, rel} = builtSite(root);
const count = dir =>
  readdirSync('src/' + dir).filter(name => name.endsWith('.md')).length;
const home = page('/');
const index = page('/blog/');
const {posts} = JSON.parse(read('/archive/posts.json'));
const {bookmarks} = JSON.parse(read('/bookmarks/data.json'));
const hrefs = links => links.toArray().map(link => link.attribs.href);
const pathname = url => decodeURI(new URL(url).pathname);

function checkRedirect(from, to) {
  const redirect = page(from);
  assert.equal(redirect('a').attr('href'), to, from);
  assert.equal(redirect('meta[http-equiv="refresh"]').attr('content'), '0; url=' + to, from);
  assert.ok(existsSync(root + to + 'index.html'), to);
}
for (const [from, to] of Object.entries(legacyRedirects)) checkRedirect(from, to);

// Match the exact files in this build, including the CSS inlined on the homepage.
const assets = compiledAssets(root);
function assetPath(name) {
  assert.ok(assets.has(name), `Missing compiled asset: ${name}`);
  return assets.get(name).path;
}
const stylesheet = name => `link[rel="stylesheet"][href="${assetPath(name + '.css')}"]`;
const moduleScript = name => `script[type="module"][src="${assetPath(name + '.js')}"]`;
const css = read(assetPath('design.css'));
assert.equal(home('head style').text(), css);
assert.equal(home('head link[rel=stylesheet]').length, Number(preview));
assert.equal(assets.has('recovery.css'), preview);
if (preview) assert.equal(home(stylesheet('recovery')).length, 1);
assert.doesNotMatch(css, /\.history\b/);
assert.match(css, /\.prose mark\{[^}]*background:var\(--mark\)/);
assert.match(css, /--mark:\s*light-dark\(/);
assert.ok(!existsSync(root + '/imprint/'));
assert.equal(home(moduleScript('design')).length, 1);
assert.equal(index(stylesheet('design')).length, 1);
assert.equal(index(stylesheet('paintslam')).length, 0);
const atkinson = '/assets/fonts/atkinson/AtkinsonHyperlegibleNextVF-Variable.woff2';
const settings = home('.mast .tools #reading-settings[popover]');
const settingsButton = home('.mast .tools button[popovertarget="reading-settings"]');
assert.equal(settingsButton.length, 1);
assert.equal(settingsButton.attr('aria-label'), settingsButton.text().trim());
assert.equal(settings.length, 1);
assert.equal(home('.colophon [name="theme"]').length, 0);
assert.deepEqual(
  settings.find('input[type="radio"][name="theme"]').map((_, el) => el.attribs.value).get(),
  ['auto', 'light', 'dark']
);
assert.deepEqual(
  settings.find('select[name="type"] option')
    .toArray()
    .map(option => [home(option).val(), home(option).text()]),
  [
    ['atkinson', 'Atkinson Hyperlegible Next'],
    ['serif', 'System Serif'],
    ['sans', 'System Sans-serif'],
    ['mono', 'Mono']
  ]
);
assert.ok(home('head script').text().includes(atkinson));
assert.deepEqual(
  readFileSync(root + atkinson),
  readFileSync('src' + atkinson)
);
assert.equal(css.split(atkinson).length - 1, 2, 'Share the variable file for italics');
assert.doesNotMatch(css, /Urbanist|Source Sans 3/i);
assert.match(
  css,
  /\/assets\/fonts\/duo\/[^}]+}[\s\S]*\/assets\/fonts\/latin\/text-400-normal\.woff2/
);
assert.equal(
  readdirSync(root + '/notes').filter(name => /^\d{12}$/.test(name)).length,
  count('notes'),
  'Unexpected note pages in build output. Check for stale pages before indexing.'
);

assert.equal(posts.length, count('posts'));
assert.equal(bookmarks.length, count('bookmarks'));

// The stream, individual note and destination should always agree. Use the
// live pagination links so adding a new page doesn't need a test change.
const notes = new Set();
const expectedNotes = new Map();
const notePages = new Set();
let nextPage = '/notes/';
let previousPage;
while (nextPage) {
  assert.ok(!notePages.has(nextPage), nextPage);
  notePages.add(nextPage);
  const stream = page(nextPage);
  assert.equal(stream(stylesheet('notes')).length, 1);
  assert.equal(stream('.pages [rel=prev]').attr('href'), previousPage);
  assert.equal(stream('.notebook header a[href="/follow/#notes"]').length, 1);
  let previousDay;
  for (const node of stream('body.h-feed .notebook article.h-entry')) {
    const entry = stream(node);
    const url = entry.find('.u-url').attr('href');
    assert.ok(!notes.has(url), url);
    notes.add(url);
    const note = page(url);
    const date = entry.find('.dt-published').attr('datetime');
    const day = formatDate(date, 'D MMMM YYYY');
    assert.equal(entry.hasClass('continued'), day === previousDay, url);
    previousDay = day;
    assert.equal(entry.attr('id'), 'note-' + url.split('/')[2]);
    assert.equal(note('.post .dt-published').attr('datetime'), date);
    assert.equal(entry.find('.e-content').html(), note('.post .e-content').html(), url);
    const copies = ['Mastodon', 'Bluesky'].map(key => syndication[url]?.[key]).filter(Boolean);
    for (const article of [entry, note('article.h-entry')]) {
      assert.equal(article.find('footer a[href^="mailto:"]').length, 0, url);
      assert.deepEqual(hrefs(article.find('footer .u-syndication')), copies, url);
      assert.equal(article.find('footer .note-copies').length, Number(copies.length > 0), url);
    }
    for (const network of ['mastodon', 'bluesky']) {
      assert.equal(note(`a[hidden][href="https://brid.gy/publish/${network}"]`).length, 1, url);
    }
    const targets = hrefs(entry.find('.context a'));
    assert.ok(targets.length <= 1);
    assert.deepEqual(hrefs(note('.context a')), targets);
    if (targets.length) {
      expectedNotes.getOrInsert(targets[0], []).push({date, url});
    }
  }
  previousPage = nextPage;
  nextPage = stream('.pages [rel=next]').attr('href');
}
assert.equal(notes.size, count('notes'));
for (const [target, items] of expectedNotes) {
  const doc = page(target);
  assert.equal(doc('.along').length, 1, target);
  assert.equal(doc('.along h2').text(), 'Notes along the way');
  assert.equal(doc('.along').closest('.h-entry,[data-pagefind-body]').length, 0);
  const ordered = items.sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(
    hrefs(doc('.along a')),
    ordered.map(note => note.url),
    target
  );
}
console.log(
  `Verified ${notes.size} notes and two-way links with ${expectedNotes.size} pages.`
);
assert.equal(
  home('.mast .p-author.h-card .p-name.u-url').text().trim(),
  'Chris McLeod'
);
assert.equal(home('.brand > svg').length, 1);
assert.equal(home('.brand :is(text, image, font)').length, 0);
assert.equal(
  readdirSync(root).some(name => /^podium.*\.ttf$/i.test(name)),
  false
);
const {photos, paintslam} = navigation();
const expectedNav = ['/', '/about/', '/notes/', '/bookmarks/0/', '/blog/', photos];
if (paintslam) expectedNav.push(paintslam);
assert.deepEqual(hrefs(home('.primary a')).sort(), expectedNav.sort());
for (const link of home('.primary a')) {
  const url = home(link).attr('href');
  if (!url.startsWith('/')) {
    assert.equal(home(link).attr('rel'), 'external');
    assert.match(home(link).text(), /external site/);
    continue;
  }
  const active = page(url)('.primary [aria-current="page"]');
  assert.equal(active.length, 1, url);
  assert.equal(active.attr('href'), url);
}
assert.equal(XMLValidator.validate(read('/pixel-meadow/wordmark.svg')), true);
for (const selector of ['.lead header img', '.recent h2 img']) {
  const src = home(selector).attr('src');
  assert.match(src, /^\/pixel-meadow\/.*\.svg$/);
  const badge = read(src);
  assert.equal(XMLValidator.validate(badge), true, src);
  assert.match(badge, /<svg[^>]+viewBox=/);
  assert.doesNotMatch(badge, /<(image|text|script)\b/);
}
assert.equal(home('.front > article.lead.h-entry, .shelf .recent > article.h-entry').length, 5);
const pick = home('.shelf .reading + #from-the-archives');
assert.equal(pick.find('button.another[hidden]').length, 1);
assert.equal(pick.find('.pick').length, 1);
assert.equal(pick.find('h3 a').attr('href'), pathname(posts.at(-1).url));
assert.equal(pick.find('p').text(), posts.at(-1).summary);
const leadUrl = pathname(posts[0].url);
assert.equal(home('.lead .u-url').attr('href'), leadUrl);
assert.equal(home('.lead .e-content').text(), page(leadUrl)('.post .e-content').text());
assert.equal(home('[data-pagefind-body]').length, 0);
for (const anchor of home('.lead a.heading-anchor')) {
  assert.ok(
    home(anchor)
      .attr('href')
      .startsWith(leadUrl + '#')
  );
}
assert.match(home('link[rel="icon"]').last().attr('href'), /^\/favicon\.svg\?v=\w+$/);
assert.equal(XMLValidator.validate(read('/favicon.svg')), true);
assert.equal(
  read('/favicon.svg').split('<defs>')[1],
  read('/pixel-meadow/landscape.svg').split('<defs>')[1]
);
const ico = readFileSync(root + '/favicon.ico');
assert.equal(ico.readUInt16LE(2), 1);
assert.equal(ico.readUInt16LE(4), 3);
const manifest = JSON.parse(read('/site.webmanifest'));
assert.equal(manifest.start_url, '/');
assert.equal(manifest.background_color, '#fbfcfd');
assert.equal(manifest.theme_color, manifest.background_color);
for (const icon of [
  ...manifest.icons,
  ...home('link[type="image/png"], link[rel="apple-touch-icon"]')
    .toArray()
    .map(el => el.attribs)
]) {
  const url = icon.src ?? icon.href;
  assert.ok(url.endsWith(home('link[rel="icon"]').last().attr('href').split('.svg')[1]));
  const file = root + url.split('?')[0];
  const {width, height, format} = await sharp(file).metadata();
  assert.equal(format, 'png');
  assert.equal(width + 'x' + height, icon.sizes);
}
const cardUrls = new Map();
async function checkCard(doc, path, alt) {
  const url = doc('meta[property="og:image"]');
  assert.equal(url.length, 1);
  const {body} = checkedCover(root, url.attr('content'), path);
  assert.equal(doc('meta[name="twitter:image"]').attr('content'), url.attr('content'));
  const label = doc('meta[property="og:image:alt"]').attr('content');
  assert.ok(label?.includes(alt), label);
  assert.equal(doc('meta[name="twitter:image:alt"]').attr('content'), label);
  const {format, width, height} = await sharp(body).metadata();
  assert.deepEqual([format, width, height], ['jpeg', 1200, 630]);
  assert.equal(doc('meta[property="og:image:width"]').attr('content'), String(width));
  assert.equal(doc('meta[property="og:image:height"]').attr('content'), String(height));
  return new URL(url.attr('content')).href;
}
const fallback = await checkCard(
  home,
  '/assets/images/opengraph-default.jpg',
  'Chris McLeod'
);
assert.equal(home('link[rel=alternate][href*="/feed."]').length, 9);
assert.equal(
  home('link[rel="site.standard.publication"]').attr('href'),
  read('/.well-known/site.standard.publication').trim()
);
assert.equal(index('.h-entry').length, posts.length);
assert.equal(new Set(posts.map(post => post.url)).size, posts.length);
const links = index('.h-entry .u-url').toArray();
const cited = new Map(bookmarks.map(entry => [entry.url, []]));
for (const [i, post] of posts.entries()) {
  const path = pathname(post.url);
  const link = index(links[i]);
  assert.equal(link.attr('href'), path);
  assert.equal(link.find('.dt-published').attr('datetime'), post.date);
  assert.equal(link.find('.p-name').text(), post.title);
  const doc = page(path);
  assert.equal(doc('link[rel="site.standard.document"]').attr('href'), post.atUri, path);
  const image =
    '/assets/images/social-preview/' + identity('post', post.title).previewImage;
  cardUrls.set(new URL(post.url).href, await checkCard(doc, image, post.title));
  for (const href of new Set(hrefs(doc('.post .e-content a[href]')))) {
    cited.get(href)?.push(post);
  }
  assert.equal(post.displayDate, doc('.post header .dt-published').text());
  assert.equal(typeof post.summary, 'string');
  assert.equal(doc('article.h-entry header a.u-url[rel=bookmark]').attr('href'), path);
  assert.equal(doc('article.h-entry h1.p-name').text(), post.title);
  assert.equal(doc('article.h-entry > .e-content').length, 1);
  assert.deepEqual(
    hrefs(doc('article.h-entry > a[hidden][href^="https://brid.gy/publish/"]')),
    ['https://brid.gy/publish/mastodon'],
    path
  );
  // Blank lines in a Markdown include can add stray paragraphs to the gallery grid.
  for (const item of doc('.prose .gallery > *')) {
    assert.equal(item.name, 'figure', path);
    assert.equal(doc(item).find('img').length, 1, path);
  }
  assert.equal(
    doc('.tags a').first().attr('href'),
    '/blog/#' + link.closest('.month').attr('id')
  );
  assert.ok(post.tags.every(tag => !SYSTEM_TAGS.includes(tag)));
}
// Every generated cover has one public URL. Catch stale versions and source
// JPEGs accidentally copied into the release alongside their hashed files.
const expectedCards = new Set([fallback, ...cardUrls.values()].map(url => pathname(url).normalize()));
const actualCards = new Set(files.map(file => '/' + rel(file)).filter(path =>
  path.startsWith('/assets/images/social-preview/') || path.startsWith('/assets/images/opengraph-default.')
));
assert.equal(expectedCards.size, posts.length + 1);
assert.deepEqual(actualCards, expectedCards, 'Cover files must match the published URLs exactly');

const saved = page('/bookmarks/0/');
const entries = saved('body.h-feed .saved article.h-entry');
assert.equal(entries.length, bookmarks.length);
assert.equal(saved('#bookmark-filter[hidden]').length, 1);
assert.equal(saved('.shelf .dt-published').length, 0);
const noted = entries.filter((_, el) =>
  saved(el).find('.e-content').text().trim()
).length;
assert.ok(
  saved('.filter-controls label')
    .text()
    .includes('(' + noted + ')')
);
const byUrl = new Map(posts.map(post => [post.url, post]));
let featured;
for (const [i, entry] of bookmarks.entries()) {
  const row = entries.eq(i);
  const local = pathname(entry.permalink);
  assert.ok(existsSync(root + local + 'index.html'));
  assert.equal(row.find('.u-url').attr('href'), local);
  assert.equal(row.find('.dt-published').attr('datetime'), entry.date);
  assert.equal(row.find('.u-bookmark-of.p-name').attr('href'), entry.url);
  const comment = row.find('.e-content');
  const individual = page(local)('.post .e-content');
  assert.equal(comment.length, Number(!!comment.html()?.trim()), local);
  assert.equal(individual.html(), comment.html(), local);
  assert.ok(entry.tags.every(tag => !SYSTEM_TAGS.includes(tag)));
  const expected = cited
    .get(entry.url)
    .filter(p => p.date > entry.date)
    .map(p => p.url);
  assert.deepEqual(entry.linkedIn, expected, local);
  if (entry.followUp) {
    const post = byUrl.get(entry.followUp.post);
    assert.ok(post && post.date > entry.date, local);
    if (!featured || post.date > byUrl.get(featured.followUp.post).date) featured = entry;
    expected.unshift(post.url);
    if (entry.followUp.readingPath) {
      const path = paths[new URL(entry.followUp.readingPath).hash.slice(1)];
      assert.ok(path.slugs.some(slug => '/blog/' + slug + '/' === pathname(post.url)));
    }
  }
  const related = [...new Set(expected.map(pathname))];
  assert.deepEqual(hrefs(row.find('.later a')), related, local);
  if (related.length) assert.deepEqual(hrefs(page(local)('.after .rows a')), related);
}
if (featured) {
  const story = saved('#shared .also').first();
  assert.equal(story.find('h3 a').first().attr('href'), pathname(featured.permalink));
  assert.equal(story.find('.stamp a').attr('href'), pathname(featured.followUp.post));
  if (featured.followUp.note) assert.ok(story.text().includes(featured.followUp.note));
  if (featured.followUp.readingPath)
    assert.equal(
      story.find('.story').attr('href'),
      '/paths/' + new URL(featured.followUp.readingPath).hash
    );
}
const plot = home('#archive-years.plot');
assert.equal(plot.length, 1);
assert.equal(
  home('.map-controls[hidden] button[aria-controls="archive-years"]').length,
  2
);
for (const column of plot.children()) {
  const year = home(column).attr('data-year');
  assert.match(year, /^\d{4}$/);
  assert.equal(home(column).children('i').length, 12);
  const entries = index('#year-' + year + ' .h-entry');
  if (entries.length) {
    assert.equal(home(column).attr('href'), '/blog/#year-' + year);
    const unit = entries.length === 1 ? 'post' : 'posts';
    assert.equal(home(column).attr('aria-label'), `${year} · ${entries.length} ${unit}`);
  } else {
    assert.equal(home(column).attr('aria-hidden'), 'true');
    assert.ok(!home(column).is('a'));
  }
}
assert.equal(home('.plot a').length, index('.year').length);
assert.equal(home('.plot i:not([data-level="0"])').length, index('.month').length);

const about = page('/about/');
const hub = page('/paths/');
const subscriptions = page('/follow/');
assert.equal(subscriptions('h2#follow-me-elsewhere').length, 1);
assert.equal(page('/roadmap/')('main a[href="/follow/feeds.opml"]').length, 1);
const sources = {
  about: [about, '/about/'],
  follow: [subscriptions, '/follow/'],
  bookmarks: [saved, '/bookmarks/0/']
};
for (const [key, [doc]] of Object.entries(sources)) {
  assert.equal(doc('.bio .path').length, Object.values(paths).filter(p => p[key]).length);
}
for (const [doc, script] of [
  [saved, 'filter-bookmarks'],
  [subscriptions, 'follow']
]) {
  assert.equal(doc(stylesheet('with-paths')).length, 1);
  assert.equal(doc(moduleScript(script)).length, 1);
}
assert.equal(hub('.paths > section').length, Object.keys(paths).length);
assert.equal(
  about('.bio .prose a[href^="/paintslam/"]').attr('href'),
  home('.primary a[href^="/paintslam/"]').attr('href')
);
for (const [id, path] of Object.entries(paths)) {
  const {name, slugs, topic} = path;
  const key = Object.keys(sources).find(key => path[key]);
  const [source, from] = sources[key] ?? [];
  const target = '/paths/#' + id;
  const urls = slugs.map(slug => '/blog/' + slug + '/');
  assert.equal(home(`.reading a[href="${target}"]`).length, 1, id);
  assert.equal(hub('#' + id + ' h2').text(), name);
  assert.deepEqual(hrefs(hub('#' + id + ' .rows a')), urls, id);
  const intro = path.intro ?? (source ? path[key] : '');
  assert.equal(hub('#' + id + ' .path-intro').text(), intro, id);
  if (source) {
    const section = source('.bio #' + id);
    assert.equal(source(`.bio a[href="#${id}"]`).length, 1, id);
    assert.equal(section.find('h3').text(), name);
    assert.equal(section.find('p').text(), path[key]);
    assert.equal(section.find('.more').attr('href'), urls[0]);
    assert.deepEqual(hrefs(section.find('details a')), urls);
  }
  if (topic) {
    const url = '/tags/' + topic + '/';
    assert.equal(hub('#' + id + ' .path-topic').attr('href'), url);
    if (source) assert.equal(source('#' + id + ' .path-topic').attr('href'), url);
    const tag = page(url);
    assert.equal(tag(`main a[href="${target}"]`).length, 1);
    const tagged = new Set(hrefs(tag('.rows a')));
    for (const post of posts.filter(post => post.tags.includes(topic))) {
      assert.ok(tagged.has(pathname(post.url)), post.title);
    }
  }
  for (const [i, url] of urls.entries()) {
    const article = page(url);
    assert.equal(article('.path-top a').attr('href'), target, url);
    assert.equal(
      article('.path-top .path-meta').text(),
      `Post ${i + 1} of ${urls.length}`
    );
    assert.deepEqual(hrefs(article('.path-end details a')), urls, url);
    assert.deepEqual(hrefs(article('.path-end [aria-current="page"]')), [url]);
    assert.equal(article('.path-end h2 a').attr('href'), urls[i + 1] ?? '/paths/', url);
    if (source) assert.equal(article(`.path-end a[href="${from}#${id}"]`).length, 1, url);
  }
}
console.log(
  `Verified About, Follow, Bookmarks and all ${Object.keys(paths).length} reading paths.`
);

checkFeeds(read, {posts, bookmarks, notes});
const opml = read('/follow/feeds.opml');
assert.equal(XMLValidator.validate(opml), true);
const feeds = new XMLParser({ignoreAttributes: false}).parse(opml).opml.body.outline;
assert.equal(feeds.length, 3);
const feedOrigin = new URL(subscriptions('link[rel=canonical]').attr('href')).origin;
assert.equal(subscriptions('a[download][href="/follow/feeds.opml"]').length, 1);
assert.equal(subscriptions('.feed-controls').length, feeds.length);
for (const key of ['blog', 'bookmarks', 'notes']) {
  const json = JSON.parse(read('/follow/' + key + '/feed.json'));
  for (const item of json.items) {
    if (key === 'blog') {
      assert.equal(new URL(item._posse.opengraph).href, cardUrls.get(new URL(item.url).href));
    } else {
      assert.equal(item._posse.opengraph, undefined, item.url);
    }
  }
  const section = subscriptions('.feeds #' + key);
  const rss = `${feedOrigin}/follow/${key}/feed.rss`;
  const outline = feeds.find(feed => feed['@_xmlUrl'] === rss);
  assert.ok(outline, rss);
  assert.equal(feedOrigin + section.find('h2 a').attr('href'), outline['@_htmlUrl']);
  const button = section.find('button[hidden][aria-label]');
  assert.equal(button.attr('data-copy-rss'), rss);
  assert.equal(section.find('[role=status]').length, 1);
  for (const format of ['rss', 'atom', 'json']) {
    const path = `/follow/${key}/feed.${format}`;
    assert.equal(section.find(`.feed-controls a[href="${path}"]`).length, 1, path);
    assert.equal(
      subscriptions(`link[rel=alternate][href="${feedOrigin}${path}"]`).length,
      1,
      path
    );
    assert.ok(existsSync(root + path), path);
  }
}
assert.deepEqual(hrefs(subscriptions('.shelf .also a')), [
  '/bookmarks/rss-blogrolls-are-a-federated-social-network/',
  '/bookmarks/three-reasons-why-i-subscribe-to-my-own-rss-feeds/'
]);
console.log(
  `Verified the homepage, ${posts.length} posts, ${index('.month').length} months, ` +
    `${bookmarks.length} bookmarks and ${feeds.length} OPML subscriptions.`
);

assert.ok(existsSync(root + '/pagefind/pagefind-entry.json'));
// Check the titles returned by Pagefind, including its choice of metadata over h1.
const indexedNotes = new Set();
for (const file of files.filter(file => file.endsWith('.pf_fragment'))) {
  const data = gunzipSync(readFileSync(file)).toString();
  const {url, meta} = JSON.parse(data.slice(data.indexOf('{')));
  if (!url.startsWith('/notes/')) continue;
  assert.ok(notes.has(url) && !indexedNotes.has(url), url);
  assert.match(meta.title, /^Note from /, url);
  assert.equal(meta.title, page(url)('meta[property="og:title"]').attr('content'), url);
  indexedNotes.add(url);
}
assert.deepEqual(indexedNotes, notes);
if (preview) {
  const proof = page('/ideas/branding/');
  const choices = proof('#posts option').toArray().map(option =>
    new URL(option.attribs.value, fallback).href
  );
  assert.deepEqual(choices, [...cardUrls.values()]);
  assert.equal(new URL(proof('#cover img').attr('src'), fallback).href, choices[0]);
  assert.equal(new URL(proof('.cards img').last().attr('src'), fallback).href, fallback);
  const history = page('/archive/pixel-meadow/');
  assert.equal(index('#month-2005-06 a[href="/archive/pixel-meadow/"]').length, 1);
  assert.deepEqual(readdirSync(root + '/archive/pixel-meadow/'), ['index.html']);
  const originals = history('.history li a[href^="/blog/"]');
  assert.equal(new Set(hrefs(originals)).size, 5);
  for (const link of originals) {
    const url = history(link).attr('href');
    assert.equal(page(url)('article.h-entry h1.p-name').text(), history(link).text());
    assert.equal(index(`.month .h-entry a.u-url[href="${url}"]`).length, 1);
  }
  console.log('Verified all five Pixel Meadow links to the blog archive.');
} else {
  for (const path of ['/archive/pixel-meadow/', '/pixel-meadow/june-2005.jpg', '/ideas/branding/']) {
    assert.ok(!existsSync(root + path), 'Preview content in production: ' + path);
    assert.ok(!read('/sitemap.xml').includes(path));
  }
  for (const doc of [index, page('/paths/')]) {
    assert.equal(doc('a[href^="/archive/pixel-meadow/"]').length, 0);
  }
  assert.ok(JSON.parse(read('/follow/blog/feed.json')).authors[0].avatar);
}

const logs = hobby();
const years = Object.keys(logs);
const activeYears = years.filter(year => logs[year].length);
if (activeYears.length) checkRedirect('/paintslam/', `/paintslam/${Math.max(...activeYears)}/`);
else assert.ok(!existsSync(root + '/paintslam/index.html'));
if (years.length) assert.match(read(assetPath('paintslam.css')), /\.logitem\{/);
const totals = new Map();
for (const {completedDate, modelCount} of Object.values(logs).flat()) {
  const month = formatDate(completedDate, 'YYYY-MM');
  totals.set(month, (totals.get(month) ?? 0) + modelCount);
}
for (const [year, entries] of Object.entries(logs)) {
  const url = `/paintslam/${year}/`;
  const doc = page(url);
  assert.equal(doc(stylesheet('paintslam')).length, 1);
  assert.equal(doc(stylesheet('design')).length, 1);
  assert.equal(doc('h1').text().trim(), 'Paintslam ' + year);
  for (const id of ['miniatures', 'hobby-backlog']) {
    const card = doc(`.then a[href="/paths/#${id}"]`).closest('section');
    assert.equal(card.find('h2').text(), paths[id].name, url);
    assert.equal(card.find('p').text(), paths[id].intro, url);
  }
  const links = doc('.paintmap a.yearname');
  assert.equal(links.length, years.length);
  const current = links.filter('[aria-current="page"]');
  assert.equal(current.length, 1);
  assert.equal(current.attr('href'), url);
  for (const y of years) {
    assert.equal(links.filter(`[href="/paintslam/${y}/"]`).text().trim(), y);
  }
  const cells = doc('.paintmap a.cell');
  assert.equal(cells.length, totals.size);
  for (const [month, total] of totals) {
    const href = `/paintslam/${month.slice(0, 4)}/#month-${month}`;
    assert.equal(cells.filter(`[href="${href}"]`).text().trim(), String(total), href);
  }

  // The diary and the full table show the same work in opposite directions.
  const months = new Set();
  const items = doc('.logitem');
  const rows = doc('details table tbody tr');
  assert.equal(items.length, entries.length);
  assert.equal(rows.length, entries.length);
  let cumulative = 0;
  for (const [i, entry] of entries.entries()) {
    const date = formatDate(entry.completedDate, 'YYYY-MM-DD');
    const id = 'month-' + date.slice(0, 7);
    months.add(id);
    const item = items.eq(entries.length - 1 - i);
    assert.equal(item.closest('.logmonth').attr('id'), id);
    assert.equal(item.find('time').attr('datetime'), date);
    assert.equal(item.find('h3').text().trim(), entry.item.trim());

    cumulative += entry.modelCount;
    const cells = rows.eq(i).children();
    assert.equal(cells.length, 5);
    assert.equal(cells.eq(0).text().trim(), entry.game.trim());
    assert.equal(cells.eq(1).text().trim(), entry.item.trim());
    assert.equal(Number(cells.eq(2).text()), entry.modelCount);
    assert.equal(Number(cells.eq(3).text()), cumulative);
    assert.equal(cells.eq(4).find('time').attr('datetime'), date);
  }
  const ids = doc('.logmonth')
    .toArray()
    .map(section => section.attribs.id);
  assert.deepEqual(ids, [...months].sort().reverse());
}
console.log(`Verified ${years.length} Paintslam logs and ${totals.size} monthly totals.`);

import assert from 'node:assert/strict';
import {mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import config from '../sequoia.json' with {type: 'json'};
import {markdownLib} from '../config/plugins/markdown.js';
import {readFrontMatter} from './front-matter.js';
import {originalSource, publicationSource} from './sequoia-content.js';

const header = '---\ntitle: Example\ndate: 2024-01-01\n---\n';
const include = '{% include "components/gallery.njk" %}';
const video = "{% youtube 'BHLhFrov_kY', 'MagPuck'%}";
const link = 'https://www.youtube.com/watch?v=BHLhFrov_kY';
const player = title => `<div class="youtube-embed"><a href="${link}">${title}</a></div>`;

function render(dir, body, html = markdownLib.render(body)) {
  const path = join(dir, 'blog/example');
  mkdirSync(path, {recursive: true});
  writeFileSync(
    join(path, 'index.html'),
    `<article class="h-entry">
    <aside>Old post warning</aside><div class="e-content">${html}</div>
    <footer>Reply by email</footer></article>`
  );
  const source = header + body;
  const input = publicationSource(source, readFrontMatter(source), dir);
  assert.equal(originalSource(input), source);
  return readFrontMatter(input)[config.textContentField];
}

test('plain Markdown and literal examples keep their exact Sequoia inputs', () => {
  for (const body of [
    'Ordinary text. [Inline link](https://example.org)',
    'An unused definition.\n\n[unused]: https://example.org',
    'An unmatched [^1] and a literal `[label][id]`.',
    `{% raw %}${video} ${include}{% endraw %}`
  ]) {
    const source = header + body;
    assert.equal(publicationSource(source, readFrontMatter(source)), source);
  }
});

test('footnotes follow first use, repeat the same number and retain their paragraphs', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  const body = [
    'One[^second], two[^first], again[^second].',
    '[^first]: The *other* explanation.',
    '[^second]: An explanation.\n\n    More **detail**.'
  ].join('\n\n');
  assert.equal(
    render(dir.path, body),
    [
      'One[1], two[2], again[1].',
      '[1] An explanation.',
      'More detail.',
      '[2] The other explanation.'
    ].join('\n\n')
  );
});

test('reference links expand in place, including collapsed, shortcut and relative links', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  const body = [
    '[Go *here*][go], [go][], [go], [ordinary](../other/) and [https://example.org/][site].',
    '[go]:../other/',
    '[site]: https://example.org/'
  ].join('\n\n');
  const target = config.siteUrl + '/blog/other/';
  assert.equal(
    render(dir.path, body),
    `Go here (${target}), go (${target}), go (${target}), ordinary and https://example.org/.`
  );
});

test('code survives highlighting, template evaluation and prose whitespace cleanup', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  const code = [
    '  run: |',
    '\t  echo "${{ secrets.EXAMPLE }}"',
    '',
    '',
    '    echo "$& $1 <a> ---"',
    '    literal: [a][b] [^1]',
    video
  ].join('\n');
  const body = [
    '~~~yaml',
    '{% raw %}',
    code,
    '{% endraw %}',
    '~~~',
    '',
    'Between.',
    '',
    '```html',
    '  <p>Hello & goodbye</p>',
    '```'
  ].join('\n');
  const html =
    '<pre><code><span>run</span>: |<br>echo "$"</code></pre>' +
    '<p>Between.</p><pre><code>  &lt;p&gt;Hello &amp; goodbye&lt;/p&gt;</code></pre>';
  assert.equal(
    render(dir.path, body, html),
    code + '\n\nBetween.\n\n  <p>Hello & goodbye</p>'
  );
});

test('a custom permalink locates the article and resolves references in footnotes', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  const body = 'Read this[^note].\n\n[^note]: See [details][d].\n\n[d]: ./extra/';
  const source =
    header.replace(
      'title: Example',
      'title: Renamed\npermalink: /blog/example/index.html'
    ) + body;
  render(dir.path, body);
  const input = publicationSource(source, readFrontMatter(source), dir.path);
  assert.equal(originalSource(input), source);
  assert.equal(
    readFrontMatter(input)[config.textContentField],
    'Read this[1].\n\n[1] See details (' + config.siteUrl + '/blog/example/extra/).'
  );
});

test('a stale article cannot silently drop notes, code or reference destinations', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  const stale = '<p>Old copy.</p>';
  assert.throws(() => render(dir.path, 'Post[^x]\n\n[^x]: Note.', stale), /footnote/);
  assert.throws(() => render(dir.path, '~~~\ncode\n~~~', stale), /code block/);
  assert.throws(
    () => render(dir.path, '[site][s]\n\n[s]: /path', stale),
    /reference link/
  );
});

test('video-only posts, empty labels and multiple embeds retain a title and a direct URL', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  assert.equal(render(dir.path, video, player('Watch on YouTube')), 'Example\n' + link);
  const text = render(
    dir.path,
    video + '\n' + video,
    `${player("Someone's clip")}<p>Prose &amp; <b>more</b>.</p>${player('Second')}`
  );
  assert.equal(text, `Someone's clip\n${link}\n\nProse & more.\n\nSecond\n${link}`);
});

test('a gallery-only post links to the canonical page and uses captions or alt text in order', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'text-'));
  const text = render(
    dir.path,
    include,
    `<div class="gallery">
    <figure><img alt="Cup"><figcaption>Morning coffee</figcaption></figure>
    <figure><img alt="Pancakes &amp; bacon"></figure></div>`
  );
  assert.equal(
    text,
    `View the gallery\n${config.siteUrl}/blog/example/\n• Morning coffee\n• Pancakes & bacon`
  );
  assert.throws(() => render(dir.path, include, '<p>Missing</p>'), /mismatched embeds/);
  assert.throws(
    () => render(dir.path, include, '<div class="gallery"></div>'),
    /Empty gallery/
  );
});

test('Soaring preserves the 13:33 British Summer Time publication instant', () => {
  const source = readFileSync(
    new URL('../src/posts/2024-05-19-soaring.md', import.meta.url),
    'utf8'
  );
  assert.equal(readFrontMatter(source).date.toISOString(), '2024-05-19T12:33:00.000Z');
});

import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {load} from 'cheerio';
import {identity} from '../config/identity/index.js';
import {pathKey} from '../config/identity/redirects.js';
import {markdownLib} from '../config/plugins/markdown.js';
import config from '../sequoia.json' with {type: 'json'};

const video = /{%-?\s*youtube\b/g;
const gallery = /{%-?\s*include\s+['"]components\/gallery\.njk['"]/g;

// Use the site's parser to distinguish actual Markdown features from examples.
// A link_open token has a label only when resolved from a reference definition.
function features(body) {
  const tokens = markdownLib.parse(body, {}).flatMap(token => token.children ?? token);
  const fences = tokens.filter(token => token.type === 'fence');
  const footnotes = tokens.filter(token => token.type === 'footnote_ref');
  const links = tokens.filter(token => token.type === 'link_open');
  const references = new Set(
    links.filter(link => link.meta?.label).map(link => link.attrGet('href'))
  );

  const lines = body.split(/\r?\n/);
  for (const {
    map: [start, end]
  } of fences)
    lines.fill('', start, end);
  const prose = lines
    .join('\n')
    .replace(/{%-?\s*raw\s*-?%}[\s\S]*?{%-?\s*endraw\s*-?%}/g, '');
  const videos = prose.match(video)?.length ?? 0;
  const galleries = prose.match(gallery)?.length ?? 0;
  return {fences, footnotes, links, references, videos, galleries};
}

function numberFootnotes($, article, footnotes, url) {
  const refs = article.find('.footnote-ref');
  const notes = article.find('.footnote-item');
  const ids = new Set(footnotes.map(token => token.meta.id));
  if (refs.length !== footnotes.length || notes.length !== ids.size)
    throw new Error('Mismatched footnotes in ' + url);
  // Repeated references have different back-links but point at the same note.
  refs.each((i, ref) => {
    const id = footnotes[i].meta.id;
    const target = notes.eq(id).attr('id');
    if (!target || $(ref).find('a').attr('href') !== '#' + target)
      throw new Error('Missing footnote target in ' + url);
    $(ref).text('[' + (id + 1) + ']');
  });
}

function expandReferences($, article, links, references, url) {
  for (const href of references) {
    // Inline and reference-style links can share a destination in one article.
    const occurrences = links.filter(link => link.attrGet('href') === href);
    const anchors = article.find('a[href]').filter((_, a) => a.attribs.href === href);
    if (anchors.length !== occurrences.length)
      throw new Error('Mismatched reference links in ' + url);
    const destination = new URL(href, new URL(url, config.siteUrl)).href;
    anchors.each((i, a) => {
      if (!occurrences[i].meta?.label) return;
      const label = $(a).text().trim() || $(a).find('img').attr('alt')?.trim();
      $(a).text(
        !label || URL.parse(label)?.href === destination
          ? destination
          : label + ' (' + destination + ')'
      );
    });
  }
}

// Nunjucks can swallow workflow expressions, and highlighted HTML can change
// whitespace. Take the actual code from Markdown, without the raw wrappers.
function codeText(fence) {
  return fence.content
    .replace(/^[ \t]*{%-?\s*(?:end)?raw\s*-?%}[ \t]*(?:\n|$)/gm, '')
    .replace(/\n$/, '');
}

export function publicationSource(source, data, outputDir) {
  if (Object.hasOwn(data, config.textContentField))
    throw new Error(`Reserved field ${config.textContentField} in ${data.title}`);
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const {videos, galleries, fences, footnotes, links, references} = features(body);
  if (!videos && !galleries && !fences.length && !footnotes.length && !references.size)
    return source;

  // Use Eleventy's rendered article, excluding navigation, the archive warning
  // and the footer. A Sequoia path can differ from the canonical blog URL.
  const url = data.permalink ? pathKey(data.permalink) : identity('post', data.title).url;
  const $ = load(
    readFileSync(join(outputDir, url, url.endsWith('/') ? 'index.html' : ''), 'utf8')
  );
  const article = $('article.h-entry .e-content');
  const players = article.find('.youtube-embed');
  const albums = article.find('.gallery');
  if (article.length !== 1 || players.length !== videos || albums.length !== galleries)
    throw new Error(`Missing or mismatched embeds in ${url}. Rebuild the site.`);

  for (const player of players) {
    const link = $(player).find('a');
    const href = link.attr('href');
    if (!href?.startsWith('https://www.youtube.com/watch?v='))
      throw new Error(`Missing YouTube link in ${url}`);
    const label = link.text().trim();
    const title = !label || label === 'Watch on YouTube' ? data.title : label;
    $(player).text(`${title}\n${href}`);
  }
  for (const album of albums) {
    const figures = $(album).find('figure');
    if (!figures.length) throw new Error(`Empty gallery in ${url}`);
    const lines = ['View the gallery', new URL(url, config.siteUrl).href];
    for (const figure of figures) {
      const caption = $(figure).find('figcaption').text().trim();
      const description = caption || $(figure).find('img').attr('alt')?.trim();
      if (description) lines.push('• ' + description);
    }
    $(album).text(lines.join('\n'));
  }

  article.find('script, style, .footnote-backref').remove();
  numberFootnotes($, article, footnotes, url);
  expandReferences($, article, links, references, url);
  const blocks = article.find('pre');
  if (blocks.length !== fences.length)
    throw new Error('Mismatched code blocks in ' + url);
  // HTML cannot contain a literal NUL. Restore each block after cleaning the
  // surrounding prose so indentation, blank lines and literal '$' survive.
  blocks.text('\n\n\0\n\n');
  article.find('br').replaceWith('\n');
  article.find('p, h1, h2, h3, h4, h5, h6, .youtube-embed, .gallery').append('\n\n');
  article.find('ul > li').prepend('• ').append('\n');
  for (const list of article.find('ol')) {
    $(list)
      .children('li')
      .each((i, item) => {
        const prefix = $(item).hasClass('footnote-item') ? `[${i + 1}]` : `${i + 1}.`;
        $(item)
          .prepend(prefix + ' ')
          .append('\n');
      });
  }
  let nextBlock = 0;
  const text = article
    .text()
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replaceAll('\0', () => codeText(fences[nextBlock++]));
  if (!text) throw new Error(`Empty publication text in ${url}`);

  // Sequoia 0.5.7 appends atUri at the first "---" after the opening line
  // and searches the entire file for "atUri:". Keep the generated YAML on
  // one line, before all original fields, so a create round-trips exactly.
  const value = JSON.stringify(text)
    .replaceAll('--', '\\u002d-')
    .replaceAll('atUri:', 'atUri\\u003a');
  return source.replace(
    /^---\r?\n/,
    opening => opening + config.textContentField + ': ' + value + '\n'
  );
}

// Strip only the temporary first field, including from recovery artifacts.
export function originalSource(input) {
  const start = input.indexOf('\n') + 1;
  if (!input.startsWith(config.textContentField + ': ', start)) return input;
  return input.slice(0, start) + input.slice(input.indexOf('\n', start) + 1);
}

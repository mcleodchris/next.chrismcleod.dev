import fs from 'fs';
import path from 'path';
import {randomInt, randomUUID} from 'node:crypto';
import readline from 'readline/promises';
import * as cheerio from 'cheerio';
import * as yaml from 'js-yaml';
import {identity, slug} from '../config/identity/index.js';
import {formatDate} from '../config/utils/index.js';

/**
 * Asks a question on the terminal. A default answer is pre-filled for editing,
 * and an answer that `validate` rejects (by returning a message) is asked again.
 */
async function ask({message, default: defaultAnswer = '', validate = () => true}) {
  const rl = readline.createInterface({input: process.stdin, output: process.stdout});
  try {
    for (;;) {
      const question = rl.question(`${message} `);
      if (defaultAnswer) rl.write(defaultAnswer);
      const answer = await question;
      const result = validate(answer);
      if (result === true) return answer;
      console.log(result);
    }
  } finally {
    rl.close();
  }
}

export function generateFrontmatter(fields = {}) {
  const data = {id: randomUUID(), date: new Date().toISOString(), ...fields};
  return `---\n${yaml.dump(data)}---\n\n`;
}

/** Comma-separated tags as slugs, empty ones dropped. */
export function parseTags(text) {
  return text
    .split(',')
    .map(tag => slug(tag.trim()))
    .filter(Boolean);
}

/** Writes a new file under src/<type>/, refusing to overwrite an existing one. */
export function createContentFile(type, filename, content) {
  const filePath = path.join(import.meta.dirname, '../src', type, filename);
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  fs.writeFileSync(filePath, content, {flag: 'wx'});
  console.log(`Created: ${filePath}`);
}

export function writeContent(kind, fields = {}) {
  const date = formatDate(new Date(), 'YYYY-MM-DD');
  const filename = fields.title
    ? identity(kind, fields.title).fileName(date)
    : `${date}-${randomInt(36 ** 5)
        .toString(36)
        .padStart(5, '0')}.md`;
  createContentFile(kind + 's', filename, generateFrontmatter(fields));
}

export async function promptForTitleAndTags(kind, defaultTitle) {
  const title = await ask({
    message: `Enter the ${kind} title:`,
    default: defaultTitle,
    validate: input => (input.trim() ? true : 'Title cannot be empty.')
  });
  const tags = await ask({message: 'Enter comma-separated tags (optional):'});
  return {title, tags: parseTags(tags)};
}

export async function promptForLink(kind) {
  const url = (
    await ask({
      message: `Enter the URL to ${kind}:`,
      validate: value => {
        if (!value.trim()) return 'URL cannot be empty.';
        return URL.canParse(value.trim()) || 'Please enter a valid URL.';
      }
    })
  ).trim();
  console.log('Fetching page metadata...');
  const {title, hEntry} = await fetchWebpageMetadata(url);
  const {hostname, pathname} = new URL(url);
  const key = (hostname + pathname).replace(/[^a-zA-Z0-9]/g, '');
  return {url, title, references: hEntry ? {[key]: hEntry} : undefined};
}

export async function fetchWebpageMetadata(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const $ = cheerio.load(await response.text());
    const title =
      $('title').text().trim() ||
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('meta[name="twitter:title"]').attr('content')?.trim() ||
      '';
    return {title, hEntry: extractHEntry($, url)};
  } catch (error) {
    console.warn(`Failed to fetch metadata for ${url}:`, error.message);
    return {title: '', hEntry: null};
  }
}

function extractHEntry($, url) {
  const hEntry = $('.h-entry');
  if (!hEntry.length) return null;
  const text = selector => hEntry.find(selector).first().text().trim();
  const content = text('.e-content');
  const entry = {
    url,
    type: 'entry',
    name: text('.p-name') || content.slice(0, 100) + '...',
    summary: text('.p-summary') || content.slice(0, 200) + '...'
  };
  const featured =
    hEntry.find('.u-featured img').attr('src') || hEntry.find('.u-photo img').attr('src');
  const author = text('.p-author .p-name') || text('.p-author');
  const publication =
    text('.p-publication') || $('meta[property="og:site_name"]').attr('content')?.trim();
  if (featured) entry.featured = featured;
  if (author) entry.author = author;
  if (publication) entry.publication = publication;
  return entry;
}

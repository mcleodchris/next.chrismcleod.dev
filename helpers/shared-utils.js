import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import readline from 'readline/promises';
import * as cheerio from 'cheerio';
import * as yaml from 'js-yaml';
import { slug } from '../config/identity/index.js';
import { formatDate } from '../config/utils/index.js';

/**
 * Asks a question on the terminal. A default answer is pre-filled for editing,
 * and an answer that `validate` rejects (by returning a message) is asked again.
 */
export async function ask({ message, default: defaultAnswer = '', validate = () => true }) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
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

export function getDateString() {
  return formatDate(new Date(), 'YYYY-MM-DD');
}

export function randomString(length = 5) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function generateFrontmatter(fields = {}) {
  const data = { id: randomUUID(), date: new Date().toISOString(), ...fields };
  return `---\n${yaml.dump(data)}---\n\n`;
}

/** Comma-separated tags as slugs, empty ones dropped. */
export function parseTags(text) {
  return text
    .split(',')
    .map(tag => slug(tag.trim()))
    .filter(tag => tag.length > 0);
}

/** Writes a new file under src/<type>/, refusing to overwrite an existing one. */
export function createContentFile(type, filename, content) {
  const filePath = path.join(import.meta.dirname, '../src', type, filename);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, { flag: 'wx' });
  console.log(`Created: ${filePath}`);
}

/** Prompts for a URL, then fetches the page's metadata. */
export async function promptForUrlWithMetadata(message) {
  const url = (await ask({
    message,
    validate: value => {
      if (!value.trim()) return 'URL cannot be empty.';
      if (!URL.canParse(value.trim())) return 'Please enter a valid URL.';
      return true;
    }
  })).trim();
  console.log('Fetching page metadata...');
  return { url, metadata: await fetchWebpageMetadata(url) };
}

/** A key for a page's microformat data in `references`, derived from its URL. */
export function referenceKey(url) {
  const { hostname, pathname } = new URL(url);
  return hostname.replace(/[^a-zA-Z0-9]/g, '') + pathname.replace(/[^a-zA-Z0-9]/g, '');
}

export async function fetchWebpageMetadata(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const $ = cheerio.load(await response.text());
    const title = $('title').text().trim() ||
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('meta[name="twitter:title"]').attr('content')?.trim() ||
      '';
    return { title, hEntry: extractHEntry($, url) };
  } catch (error) {
    console.warn(`Failed to fetch metadata for ${url}:`, error.message);
    return { title: '', hEntry: null };
  }
}

function extractHEntry($, url) {
  const hEntry = $('.h-entry');
  if (hEntry.length === 0) return null;
  
  const entry = {
    url: url,
    type: 'entry'
  };
  
  // Extract h-entry properties
  const name = hEntry.find('.p-name').first().text().trim() ||
              hEntry.find('.e-content').first().text().trim().substring(0, 100) + '...' ||
              '';
  if (name) entry.name = name;
  
  const summary = hEntry.find('.p-summary').first().text().trim() ||
                 hEntry.find('.e-content').first().text().trim().substring(0, 200) + '...' ||
                 '';
  if (summary) entry.summary = summary;
  
  const featured = hEntry.find('.u-featured img').attr('src') ||
                  hEntry.find('.u-photo img').attr('src') ||
                  '';
  if (featured) entry.featured = featured;
  
  const author = hEntry.find('.p-author .p-name').first().text().trim() ||
                hEntry.find('.p-author').first().text().trim() ||
                '';
  if (author) entry.author = author;
  
  const publication = hEntry.find('.p-publication').first().text().trim() ||
                     $('meta[property="og:site_name"]').attr('content')?.trim() ||
                     '';
  if (publication) entry.publication = publication;
  
  return entry;
}

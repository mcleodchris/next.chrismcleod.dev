import {readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {load} from 'cheerio';
import {walk} from './walk.js';

// Share one inventory and one parse of each document within a check run.
export function builtSite(root) {
  const files = walk(root, () => true);
  const htmlFiles = files.filter(file => file.endsWith('.html'));
  const rel = file => relative(root, file).normalize();
  const html = new Map();
  const documents = new Map();
  const readHtml = file => html.getOrInsertComputed(file, f => readFileSync(f, 'utf8'));
  const loadDom = file => documents.getOrInsertComputed(file, f => load(readHtml(f)));
  const read = url => readHtml(join(root, url));
  const page = url => loadDom(join(root, url, 'index.html'));
  return {files, htmlFiles, rel, readHtml, loadDom, read, page};
}

export function summarise(problems, detail) {
  if (!problems.length) return detail === undefined ? null : {detail};
  const sample = problems.slice(0, 5).join('; ');
  return `${problems.length} problem(s): ${sample}${problems.length > 5 ? '; …' : ''}`;
}

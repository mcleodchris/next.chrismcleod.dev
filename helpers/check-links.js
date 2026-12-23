import {XMLParser} from 'fast-xml-parser';
import meta from '../src/_data/meta.js';
import {summarise} from './built-site.js';

// These destinations have no identifiable surviving copy. Only ignore the
// original link in its own Post. Remove the exception when it is recovered.
const historical = [
  ['/blog/archive-digging/', '/2004/11/21/minor-site-tweaks/'],
  ['/blog/📺-watched-john-wick-chapter-2-2017/', '/blog/watched-john-wick-2014/'],
  [
    '/blog/reactivating-the-wordpress-links-manager/',
    '/blog/bookmarked-how-to-start-your-own-little-directory-on-wordpress-for-free/'
  ],
  ['/blog/unboxing-darkness-in-the-blood-by-guy-haley/', '/tag/book-unboxing']
];

const pathname = url => decodeURIComponent(url.pathname).normalize();

export function checkLinks({files, htmlFiles, rel, loadDom}, exceptions = historical) {
  const inventory = new Set(files.map(file => '/' + rel(file)));
  const pages = new Map();
  const problems = new Set();
  const reviewed = new Map(exceptions);
  const unused = new Set(reviewed.keys());
  for (const file of htmlFiles) {
    const $ = loadDom(file);
    const path = '/' + rel(file).replace(/(^|\/)index\.html$/, '$1');
    const redirect = $('meta[http-equiv="refresh"]').attr('content')?.split(/url=/i)[1];
    const ids = new Set(
      $('[id],a[name]')
        .toArray()
        .map(el => el.attribs.id || el.attribs.name)
    );
    pages.set(path, {$, redirect, ids});
  }

  function check(source, href) {
    let url = URL.parse(href, new URL(source, meta.url));
    const visited = new Set();
    while (url?.origin === meta.url) {
      const target = pathname(url);
      const path = inventory.has(target)
        ? target.replace(/\/index\.html$/, '/')
        : target.replace(/\/?$/, '/');
      const page = pages.get(path);
      if (!page) {
        if (inventory.has(target)) return;
        if (!visited.size && reviewed.get(source) === href) {
          unused.delete(source);
          return;
        }
        return 'missing ' + target;
      }
      if (visited.has(path)) return 'redirect loop at ' + path;
      if (!page.redirect) {
        const id = decodeURIComponent(url.hash.slice(1));
        if (id && !page.ids.has(id)) return 'missing fragment on ' + path;
        return;
      }
      visited.add(path);
      const next = URL.parse(page.redirect, url);
      if (next && !next.hash) next.hash = url.hash;
      url = next;
    }
    if (!url) return 'invalid URL';
  }

  for (const [path, {$, redirect}] of pages) {
    const links = new Set();
    if (redirect) links.add(redirect);
    for (const node of $('a[href],link[href],img[src],script[src]')) {
      const href = node.attribs.href ?? node.attribs.src;
      if (
        /^(mailto|tel):/i.test(href) &&
        (!/^[^:]+:[^?\s]+/.test(href) ||
          !($(node).text().trim() || node.attribs['aria-label']?.trim()))
      ) {
        problems.add(path + ' invalid contact link ' + href);
      }
      // AT Protocol identifiers use DID authorities, which aren't HTTP hosts.
      if (!href.startsWith('at://')) links.add(href);
    }
    for (const href of links) {
      const problem = check(path, href);
      if (problem) problems.add(path + ' → ' + href + ' (' + problem + ')');
    }
  }
  for (const source of unused) problems.add('stale exception for ' + source);
  return summarise(
    [...problems],
    pages.size + ' pages, ' + (reviewed.size - unused.size) + ' historical exceptions'
  );
}

export function checkSitemap({htmlFiles, loadDom, read, rel}) {
  const expected = new Set();
  const problems = [];
  for (const file of htmlFiles) {
    const $ = loadDom(file);
    if (
      $('meta[http-equiv="refresh"]').length ||
      /noindex/i.test($('meta[name=robots]').attr('content'))
    )
      continue;
    const path = '/' + rel(file).replace(/(^|\/)index\.html$/, '$1');
    const canonical = URL.parse($('link[rel=canonical]').attr('href'));
    if (canonical?.origin !== meta.url || pathname(canonical) !== path) {
      problems.push('incorrect canonical on ' + path);
    }
    expected.add(path);
  }
  const {urlset} = new XMLParser({isArray: name => name === 'url'}).parse(
    read('/sitemap.xml')
  );
  for (const {loc} of urlset.url) {
    const url = new URL(loc);
    if (
      url.origin !== meta.url ||
      url.search ||
      url.hash ||
      !expected.delete(pathname(url))
    ) {
      problems.push('unexpected or repeated ' + loc);
    }
  }
  for (const path of expected) problems.push('missing ' + path);
  return summarise(problems, urlset.url.length);
}

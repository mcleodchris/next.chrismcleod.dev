import markdownIt from 'markdown-it';
import markdownItAnchor from 'markdown-it-anchor';
import markdownItFootnote from 'markdown-it-footnote';
import markdownitMark from 'markdown-it-mark';
import markdownItGithubAlerts from 'markdown-it-github-alerts';
import markdownItImageFigures from 'markdown-it-image-figures';
import { slug } from '../identity/index.js';
import { isCdnImage } from '../images/manifest.js';
import { renderPicture } from '../images/picture.js';

export const markdownLib = markdownIt({
  html: true,
  breaks: true,
  linkify: true,
  typographer: true
})
  .disable('code')
  .use(markdownItAnchor, {
    slugify: slug,
    tabIndex: false,
    permalink: markdownItAnchor.permalink.headerLink({
      class: 'heading-anchor'
    })
  })
  .use(markdownItFootnote)
  .use(markdownitMark)
  .use(markdownItGithubAlerts)
  // A paragraph holding only an image becomes a <figure>; its title, the caption.
  .use(markdownItImageFigures, { figcaption: 'title' });

// Older entries rely on bare domains becoming links, including for note backlinks.
markdownLib.linkify.set({ fuzzyLink: true });

markdownLib.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const link = tokens[idx];
  if (/^https?:\/\//.test(link.attrGet('href'))) {
    link.attrSet('target', '_blank');
    link.attrSet('rel', 'noopener');
  }
  return self.renderToken(tokens, idx, options);
};

// CDN images become responsive <picture> markup from the image manifest. This
// runs when Markdown is rendered, so feeds get the same markup as pages.
const defaultImageRule = markdownLib.renderer.rules.image;
markdownLib.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const src = token.attrGet('src');
  if (!isCdnImage(src)) {
    token.attrSet('loading', 'lazy');
    token.attrSet('decoding', 'async');
    return defaultImageRule(tokens, idx, options, env, self);
  }
  return renderPicture({ src, alt: self.renderInlineAsText(token.children, options, env) });
};

export default markdownLib;

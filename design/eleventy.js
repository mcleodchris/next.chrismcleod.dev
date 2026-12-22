// The separate design server adds the unpublished comparison pages.
import configureSite from '../.eleventy.js';

export default function (config) {
  return configureSite(config, {preview: true});
}

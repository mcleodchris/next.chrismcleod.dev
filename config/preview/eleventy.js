// The separate design server adds the unpublished comparison pages.
import configureSite from '../../.eleventy.js';
import history from './history.js';

export default function (config) {
  const settings = configureSite(config, {preview: true});
  config.addPlugin(history);
  return settings;
}

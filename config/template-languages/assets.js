import { createHash } from 'node:crypto';

// Share the exact compiled bytes between Eleventy's file output and the URL shortcode.
export function compiledAsset(source, compile) {
  let result;
  const load = () => {
    result ??= compile(source).then(content => {
      const version = createHash('sha256').update(content).digest('hex').slice(0, 12);
      return { content, url: `${source.slice('./src'.length)}?v=${version}` };
    });
    return result;
  };
  return {
    content: async () => (await load()).content,
    url: async () => (await load()).url,
    reset: () => {
      result = undefined;
    }
  };
}

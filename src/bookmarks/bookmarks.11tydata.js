import { identity } from '../../config/identity/index.js';

export default {
  layout: 'bookmark',
  tags: ['bookmark'],
  permalink: data => `${identity('bookmark', data.title).url}index.html`
};

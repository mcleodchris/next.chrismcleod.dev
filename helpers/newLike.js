#!/usr/bin/env node

import {promptForLink, writeContent} from './shared-utils.js';

async function main() {
  const {url, references} = await promptForLink('like');
  writeContent('like', {likeOf: url, references});
}

main().catch(console.error);

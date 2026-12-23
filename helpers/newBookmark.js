#!/usr/bin/env node

import {promptForLink, promptForTitleAndTags, writeContent} from './shared-utils.js';

async function main() {
  const {url, title: pageTitle, references} = await promptForLink('bookmark');
  const {title, tags} = await promptForTitleAndTags('bookmark', pageTitle);
  const fields = {title, bookmarkOf: url};
  if (tags.length) fields.tags = tags;
  writeContent('bookmark', {...fields, references});
}

main().catch(console.error);

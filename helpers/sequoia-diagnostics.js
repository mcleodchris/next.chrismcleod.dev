import {basename} from 'node:path';
import {documentWrite, normaliseLog, uploadedBlob} from './check-sequoia-publish.js';
import {readFrontMatter} from './front-matter.js';

// Sequoia can include Markdown, response headers and credentials in its errors.
// Use the output only to select a fixed reason and a known publishing input.
// Never guess between Posts with the same basename.
function indexInputs(inputs) {
  const files = new Map();
  const covers = new Map();
  const documents = new Map();
  function index(map, name, post) {
    if (name) map.set(name, map.has(name) ? undefined : post);
  }
  for (const [file, source] of inputs) {
    const {ogImage, atUri} = readFrontMatter(source) ?? {};
    const post = {file};
    index(files, basename(file), post);
    index(documents, atUri, post);
    if (typeof ogImage === 'string' && /^[^/\\:?#\p{Cc}]+\.jpe?g$/iu.test(ogImage)) {
      post.cover = ogImage;
      index(covers, ogImage, post);
    }
  }
  return {files, covers, documents};
}

export function publicationIssues(inputs, stdout, stderr) {
  const {files, covers, documents} = indexInputs(inputs);
  const issues = new Map();
  const missing = new Set();
  const failedCovers = new Set();

  function report(reason, post, cover = false) {
    const issue = {reason};
    if (post) issue.file = post.file;
    if (cover) {
      failedCovers.add(post);
      if (post?.cover) issue.cover = post.cover;
    }
    issues.set(JSON.stringify(issue), issue);
  }

  // Console errors on stderr have no ordering relative to Clack's stdout.
  // Attribute those by filename only, never by the last document in the batch.
  for (const stream of [stdout, stderr]) {
    let coverOwner;
    let document;
    let uploaded = false;
    for (const line of normaliseLog(stream).split('\n')) {
      let match;
      if ((match = /^Error parsing (.+?):(?:\s|$)/.exec(line))) {
        const file = 'src/posts/' + match[1];
        report('Post parsing failed', inputs.has(file) ? {file} : undefined);
      } else if ((match = /^Error uploading image (.+?):(?:\s|$)/.exec(line))) {
        report('Cover upload failed', covers.get(basename(match[1])), true);
      } else if ((match = /^Cover image "(.+)" must be less than 1MB/.exec(line))) {
        report('Cover is 1 MB or larger', covers.get(basename(match[1])), true);
      } else if ((match = /^Cover image not found: (.+)/.exec(line))) {
        coverOwner = covers.get(basename(match[1]));
        report('Cover image not found', coverOwner, true);
        uploaded = false;
      } else if ((match = /^Error publishing "(.+)"$/.exec(line))) {
        report('Post publication failed', files.get(match[1]));
        coverOwner = undefined;
        uploaded = false;
      } else if ((match = /^Uploading cover image: (.+)$/.exec(line))) {
        coverOwner = covers.get(match[1]);
        uploaded = false;
      } else if (uploadedBlob.test(line)) {
        uploaded = true;
      } else if ((match = documentWrite.exec(line))) {
        document = match[1] === 'Updated' ? documents.get(match[2]) : coverOwner;
        if (!uploaded) missing.add(document);
        coverOwner = undefined;
        uploaded = false;
      } else if ((match = /^Updated frontmatter in (.+)$/.exec(line))) {
        document = files.get(match[1]);
      } else if (line.startsWith('Failed to create Bluesky post')) {
        report('Bluesky share or backlink failed', document);
      } else if (line.startsWith('Auto-sync failed')) {
        report('Automatic state sync failed');
      } else if (line.startsWith('Failed to login')) {
        report('Sequoia login failed');
      }
    }
  }
  for (const post of missing) {
    if (!failedCovers.has(post)) report('Cover upload unconfirmed', post, true);
  }
  return [...issues.values()];
}

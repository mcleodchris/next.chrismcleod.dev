import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

// Centre the original landscape in a square without stretching its curves.
const mark = readFileSync(
  new URL('../../src/assets/images/pixel-meadow/landscape.svg', import.meta.url),
  'utf8'
).replace('0 0 54.566 50.956', '0 -1.805 54.566 54.566');
export const iconVersion = createHash('sha256').update(mark).digest('hex').slice(0, 12);

// ICO allows a PNG per size. Reuse the tab icons, including their alpha.
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  for (const [i, png] of images.entries()) {
    const entry = 6 + i * 16;
    header[entry] = png.readUInt32BE(16);
    header[entry + 1] = png.readUInt32BE(20);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  }
  return Buffer.concat([header, ...images]);
}

export async function writeIcons(dir) {
  mkdirSync(dir, {recursive: true});
  const save = (file, data) => writeFileSync(join(dir, file), data);
  const png = (size, pad = 0) => {
    let image = sharp(Buffer.from(mark), {density: 1024}).resize(size - 2 * pad);
    if (pad)
      image = image
        .flatten({background: '#fcfbf6'})
        .extend({top: pad, bottom: pad, left: pad, right: pad, background: '#fcfbf6'});
    return image.png().toBuffer();
  };
  save('favicon.svg', mark);
  const tabs = await Promise.all([16, 32, 48].map(size => png(size)));
  save('favicon.ico', ico(tabs));
  save('favicon-16x16.png', tabs[0]);
  save('favicon-32x32.png', tabs[1]);
  save('apple-touch-icon.png', await png(180, 14));
  save('android-chrome-192x192.png', await png(192));
  const large = await png(512);
  save('favicon.png', large);
  save('android-chrome-512x512.png', large);
  save('maskable.png', await png(512, 64));
}

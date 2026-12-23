// The blog's social cards use the same vector wordmark, type and calendar as
// the HTML. Shape text from the checked-in fonts, independently of the host OS.
import {readFileSync} from 'node:fs';
import {openSync} from 'fontkit';
import {formatDate, siteDate} from '../config/utils/index.js';

const asset = path => new URL('../src/assets/' + path, import.meta.url);
const heading = openSync(
  asset('fonts/atkinson/AtkinsonHyperlegibleNextVF-Variable.woff2')
).getVariation({wght: 620});
const emoji = openSync(
  new URL(
    import.meta.resolve('@fontsource/noto-emoji/files/noto-emoji-emoji-500-normal.woff2')
  )
);
const mono = openSync(asset('fonts/duo/iAWriterDuoS-Regular.woff2'));
const wordmark = readFileSync(asset('images/pixel-meadow/wordmark.svg'), 'utf8').replace(
  'currentColor',
  '#132820'
);
const levels = ['#e3e7dc', '#c6dd62', '#9cc648', '#53b386', '#19948a', '#00656b'];
const colour = count => levels[Math.min(count, 5)];

function logo(x, y, width) {
  return wordmark.replace(
    '<svg ',
    `<svg x="${x}" y="${y}" width="${width}" height="${(width * 850) / 5888}" `
  );
}

// Only the glyph outlines enter the SVG, so a title like <pagefind-search>
// needs no XML escaping. Keep the full Unicode title in the HTML metadata.
function shape(text, font) {
  return text.split(/(\p{RGI_Emoji})/v).map((part, i) => {
    const face = i % 2 ? emoji : font;
    const run = face.layout(part);
    const scale = (face === emoji ? 0.84 : 1) / face.unitsPerEm;
    return {run, scale, width: run.advanceWidth * scale};
  });
}

function line(font, text, size, x, baseline, fill) {
  let offset = 0;
  const pieces = shape(text, font).map(({run, scale, width}) => {
    let pen = 0;
    const shapes = run.glyphs.map((glyph, i) => {
      const {xAdvance, xOffset, yOffset} = run.positions[i];
      const left = pen + xOffset;
      pen += xAdvance;
      return `<path transform="translate(${left} ${yOffset})" d="${glyph.path.toSVG()}"/>`;
    });
    const start = offset;
    offset += width * size;
    return `<g transform="translate(${start} 0) scale(${scale * size} ${-scale * size})">${shapes.join('')}</g>`;
  });
  return `<g transform="translate(${x} ${baseline})" fill="${fill}">${pieces.join('')}</g>`;
}

// Balance the line lengths before sizing. For each prefix of the title, keep
// the wrapping with the smallest sum of squared widths at each line count.
export function fitTitle(title) {
  const words = title.normalize().trim().split(/\s+/);
  const widths = words.map(word =>
    shape(word, heading).reduce((w, run) => w + run.width, 0)
  );
  const space = heading.layout(' ').advanceWidth / heading.unitsPerEm;
  let best = {size: 0};
  let previous = [{lines: [], cost: 0, widest: 0}];
  for (let count = 1; count <= Math.min(4, words.length); count++) {
    const current = [];
    for (let start = count - 1; start < previous.length; start++) {
      const prefix = previous[start];
      let width = 0;
      for (let end = start + 1; end <= words.length; end++) {
        width += widths[end - 1] + (end > start + 1 ? space : 0);
        const cost = prefix.cost + width ** 2;
        if (!current[end] || cost < current[end].cost) {
          current[end] = {
            cost,
            widest: Math.max(width, prefix.widest),
            lines: [...prefix.lines, words.slice(start, end).join(' ')]
          };
        }
      }
    }
    const {widest, lines} = current[words.length];
    const size = Math.min(126, 1040 / widest, 310 / (count * 1.04 - 0.15));
    if (size > best.size) best = {lines, size};
    previous = current;
  }
  return best;
}

function svg(body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#fcfbf6"/>${body}</svg>`;
}

function tile(x, y, size, fill) {
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="2" fill="${fill}"/>`;
}

export function renderOgTemplate({title, date, months}) {
  const {lines, size} = fitTitle(title);
  const top = 308 - (size * (0.67 + (lines.length - 1) * 1.04)) / 2;
  // January to December, frozen at publication so a new post won't change
  // older covers. The current month stands out in both colour and size.
  const month = siteDate(date).month - 1;
  const strip = months
    .map((count, i) => {
      const x = 755 + i * 31;
      return i === month
        ? tile(x - 2, 70, 30, '#e46a12')
        : tile(x, 72, 26, colour(i < month ? count : 0));
    })
    .join('');
  return svg(
    line(mono, formatDate(date, 'D MMMM YYYY'), 36, 76, 97, '#ac4302') +
      strip +
      lines
        .map((text, i) =>
          line(heading, text, size, 73, top + (0.67 + i * 1.04) * size, '#638900')
        )
        .join('') +
      logo(76, 508, 410) +
      line(mono, 'chrismcleod.dev', 32, 826, 550, '#00686f')
  );
}

export function renderSiteCard(columns) {
  const step = Math.min(22, 960 / columns.length);
  const x = 600 - (columns.length * step - 3) / 2;
  const map = columns
    .map(({cells}, i) =>
      cells
        .map((count, m) => tile(x + i * step, 202 + m * step, step - 3, colour(count)))
        .join('')
    )
    .join('');
  return svg(
    logo(244, 54, 712) + map + line(mono, 'chrismcleod.dev', 36, 433, 551, '#00686f')
  );
}

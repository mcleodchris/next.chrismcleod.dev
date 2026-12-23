import assert from 'node:assert/strict';
import test from 'node:test';
import {formatDate, toDate} from './index.js';
import filters, {postAge} from '../filters/index.js';
import {calendar} from '../filters/archive.js';
import {readFrontMatter} from '../../helpers/front-matter.js';
import {renderOgTemplate} from '../../helpers/og-template.js';

test('date-only and offset-free front matter keep the original Eleventy instants', () => {
  for (const [input, expected] of [
    ['2002-05-09', '2002-05-09T00:00:00.000Z'],
    ['2024-05-19T13:33', '2024-05-19T13:33:00.000Z'], // Soaring
    ['2024-02-24T23:46:00', '2024-02-24T23:46:00.000Z'] // It's Probably WordPress
  ]) {
    const {date} = readFrontMatter(`---\ndate: ${input}\n---\n`);
    assert.equal(toDate(date).toISOString(), expected);
    assert.equal(toDate(input).toISOString(), expected);
  }
  assert.equal(formatDate('2002-05-09', 'D MMMM YYYY'), '9 May 2002');
  assert.equal(formatDate('2025-02-29', 'D MMMM YYYY'), 'Invalid Date');
});

test('London skips the spring hour and repeats the autumn hour', () => {
  const clock = instant => formatDate(instant, 'dddd Do MMM [at] h:mma');
  assert.equal(clock('2025-03-30T00:59Z'), 'Sunday 30th Mar at 12:59am');
  assert.equal(clock('2025-03-30T01:00Z'), 'Sunday 30th Mar at 2:00am');
  assert.equal(clock('2025-10-26T00:59Z'), 'Sunday 26th Oct at 1:59am');
  assert.equal(clock('2025-10-26T01:00Z'), 'Sunday 26th Oct at 1:00am');
});

test('Note URLs retain the UTC minute during the repeated London hour', () => {
  const registered = {};
  filters({
    on() {},
    addFilter(name, filter) {
      registered[name] = filter;
    }
  });
  for (const [instant, slug] of [
    ['2025-10-26T01:30:00+01:00', '202510260030'],
    ['2025-10-26T01:30:00Z', '202510260130']
  ]) {
    assert.equal(formatDate(instant, 'HH:mm'), '01:30');
    assert.equal(registered.noteSlug(instant), slug);
  }
});

test('archive groups and covers share the London month across host time zones', () => {
  const date = new Date('2025-05-31T23:30Z');
  const january = new Date('2026-01-01T00:05Z');
  const months = Array(12).fill(0);
  const cover = date => renderOgTemplate({title: 'Example', date, months});
  const expected = cover(new Date('2025-06-01T12:00Z'));
  const original = process.env.TZ;
  try {
    for (const zone of ['UTC', 'Europe/London', 'America/New_York']) {
      process.env.TZ = zone;
      assert.equal(formatDate(date, 'dddd D MMMM YYYY'), 'Sunday 1 June 2025');
      const {years} = calendar([{date: january}, {date}]);
      assert.deepEqual(
        years.map(year => year.months[0].id),
        ['2026-01', '2025-06']
      );
      assert.equal(years[1].cells[5], 1);
      assert.equal(cover(date), expected);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('age warning starts on the third anniversary and rounds after six more months', () => {
  const date = '2020-02-29T12:00Z';
  assert.equal(postAge(date, '2023-02-28T11:59Z'), undefined);
  assert.equal(postAge(date, '2023-02-28T12:00Z'), '3 years ago');
  assert.equal(postAge(date, '2023-08-29T10:59Z'), '3 years ago');
  assert.equal(postAge(date, '2023-08-29T11:00Z'), '4 years ago');
});

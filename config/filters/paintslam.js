import {formatDate, siteDate} from '../utils/index.js';

// Optional copy for the last painting session. A new finish automatically
// switches the introduction back to the live figures from the hobby log.
const finishes = {
  '2018-09-27': 'The five Death Spectres Hellblasters I finished',
  '2019-12-26': 'Finishing Da Red Gobbo',
  '2020-11-02': 'The five Raptors Infiltrators I finished',
  '2021-05-16': 'The five Reivers I finished',
  '2022-12-31': 'The twenty Dark Eldar Warriors I finished',
  '2023-08-28': 'The 26 Sororitas models I finished',
  '2024-05-05': 'Finishing the Darkoath Chieftain',
  '2025-07-30': 'The three rocky hills I finished',
  '2026-10-20': 'The eight Vikings I finished'
};

function paintingYear([year, entries]) {
  const months = Array.from({length: 12}, (_, index) => {
    const date = new Date(Date.UTC(Number(year), index, 1));
    return {
      id: 'month-' + formatDate(date, 'YYYY-MM'),
      name: formatDate(date, 'MMMM'),
      items: [],
      count: 0
    };
  });

  // The snapshot is chronological. Retain every batch, even when two have
  // identical names and dates. The diary and the table share the same rows.
  let total = 0;
  const rows = entries.map(entry => {
    const date = formatDate(entry.completedDate, 'YYYY-MM-DD');
    const month = months[Number(date.slice(5, 7)) - 1];
    total += entry.modelCount;
    const row = {...entry, date, total};
    month.items.push(row);
    month.count += entry.modelCount;
    month.total = total;
    return row;
  });
  for (const month of months) {
    month.level = [0, 4, 9, 15, 29, Infinity].findIndex(limit => month.count <= limit);
  }
  return {year, months, total, rows};
}

export function paintingArchive(hobby, year) {
  const years = Object.entries(hobby).map(paintingYear).reverse();
  const log = years.find(entry => entry.year === String(year));
  const latest = log.rows.at(-1);
  return {
    years,
    total: years.reduce((sum, entry) => sum + entry.total, 0),
    log,
    latest,
    finish: finishes[latest?.date],
    thisYear: Number(year) === siteDate().year
  };
}

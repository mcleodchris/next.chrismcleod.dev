const timeZone = 'Europe/London';

// Match Eleventy's UTC interpretation of date-only and offset-free front matter.
// A Date supplied by Eleventy already represents the published instant.
export function toDate(value = new Date()) {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return new Date(value ?? NaN);
  if (/^\d{4}-\d\d-\d\d$/.test(value)) value += 'T00:00Z';
  else if (!/(Z|[+-]\d\d:?\d\d)$/i.test(value)) value += 'Z';
  try {
    return new Date(Temporal.Instant.from(value).epochMilliseconds);
  } catch {
    return new Date(NaN);
  }
}

// Display, group and draw the archive in London. Feed timestamps and Note
// URLs continue to use the original instant, including during British Summer Time.
export function siteDate(value) {
  return toDate(value).toTemporalInstant().toZonedDateTimeISO(timeZone);
}

const partName = options => {
  const formatter = new Intl.DateTimeFormat('en', {timeZone, ...options});
  return date => formatter.format(date.epochMilliseconds);
};
const ordinalSuffix = {one: 'st', two: 'nd', few: 'rd', other: 'th'};
const ordinalRules = new Intl.PluralRules('en', {type: 'ordinal'});
const pad = value => String(value).padStart(2, '0');

const dateTokens = {
  YYYY: date => date.year,
  MMMM: partName({month: 'long'}),
  MMM: partName({month: 'short'}),
  MM: date => pad(date.month),
  dddd: partName({weekday: 'long'}),
  Do: date => date.day + ordinalSuffix[ordinalRules.select(date.day)],
  DD: date => pad(date.day),
  D: date => date.day,
  HH: date => pad(date.hour),
  h: date => date.hour % 12 || 12,
  mm: date => pad(date.minute),
  a: date => (date.hour < 12 ? 'am' : 'pm')
};

export function formatDate(value, format) {
  const instant = toDate(value);
  if (Number.isNaN(instant.getTime())) return 'Invalid Date';
  const date = siteDate(instant);
  return format.replace(
    /\[([^\]]*)]|YYYY|MMMM|MMM|MM|dddd|Do|DD|D|HH|h|mm|a/g,
    (token, literal) => literal ?? dateTokens[token](date)
  );
}

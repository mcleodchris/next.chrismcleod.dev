import './lightbox.js';

const reader = document.querySelector('.reader');
if (reader && 'showPopover' in HTMLElement.prototype) {
  const panel = reader.querySelector('[popover]');
  const prefs = document.documentElement.dataset;
  panel.querySelector('select').value = prefs.type;
  for (const radio of panel.querySelectorAll('input[name="theme"]')) {
    radio.checked = radio.value === prefs.theme;
  }
  panel.addEventListener('change', ({target: {name, value}}) => {
    prefs[name] = value;
    try {
      localStorage.setItem(name + '-preference', value);
    } catch {}
  });
  reader.addEventListener('focusout', ({relatedTarget}) => {
    if (relatedTarget && !reader.contains(relatedTarget)) panel.hidePopover();
  });
  reader.hidden = false;
}

for (const map of document.querySelectorAll('.map, .paintmap')) {
  const counts = map.querySelector('.counts');
  for (const link of map.querySelectorAll('.plot a, a.cell')) {
    const show = () => {
      counts.textContent = link.getAttribute('aria-label');
    };
    const reset = () => {
      counts.textContent = counts.dataset.total;
    };
    link.addEventListener('pointerenter', show);
    link.addEventListener('pointerleave', reset);
    link.addEventListener('focus', show);
    link.addEventListener('blur', reset);
  }
}

async function enableShuffle(section) {
  let posts;
  try {
    const response = await fetch('/archive/posts.json', {priority: 'low'});
    if (!response.ok) return;
    posts = (await response.json()).posts;
  } catch {
    // The oldest post is already readable in the HTML.
    return;
  }
  if (!posts?.length) return;

  const shuffle = section.querySelector('.another');
  const pick = section.querySelector('.pick');
  const time = pick.querySelector('time');
  const title = pick.querySelector('h3 a');
  const summary = pick.querySelector('p');
  let remaining = posts.slice();
  let current;

  function draw() {
    // On a fresh round, put the last post back only after the first draw.
    const restart = !remaining.length;
    if (restart) remaining = posts.filter(post => post !== current);
    const index = Math.floor(Math.random() * remaining.length);
    const [post] = remaining.splice(index, 1);
    if (restart) remaining.push(current);
    current = post;

    time.dateTime = post.date;
    time.textContent = post.displayDate;
    title.href = new URL(post.url).pathname;
    title.textContent = post.title;
    summary.textContent = post.summary;
    summary.hidden = !post.summary;
  }

  draw();
  if (posts.length > 1) {
    pick.setAttribute('aria-live', 'polite');
    shuffle.addEventListener('click', draw);
    shuffle.hidden = false;
  }
}

const archivePick = document.getElementById('from-the-archives');
if (archivePick) enableShuffle(archivePick);

const browser = document.getElementById('browser');
if (browser) {
  // A fragment is both a usable link into the complete HTML index and the
  // selected column in the enhanced view. No fetch or second copy of the data.
  function selectPeriod() {
    const target = document.getElementById(location.hash.slice(1));
    const period = target?.matches('#browser .year, #browser .month')
      ? target
      : browser.querySelector('.year');
    const year = period.closest('.year');
    for (const node of browser.querySelectorAll('.year')) node.hidden = node !== year;
    for (const node of year.querySelectorAll('.month')) {
      node.hidden = period !== year && node !== period;
    }
    for (const link of browser.querySelectorAll('nav a')) {
      const active = link.closest('.years') ? year : period;
      if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  selectPeriod();
  window.addEventListener('hashchange', selectPeriod);
  window.addEventListener('popstate', selectPeriod);
  browser.addEventListener('click', event => {
    const link = event.target.closest('nav a');
    if (
      !link ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    selectPeriod();
    const period = document.getElementById(link.hash.slice(1));
    period.focus({preventScroll: true});
    if (
      period.getBoundingClientRect().top < 0 ||
      window.matchMedia('(max-width: 48rem)').matches
    ) {
      period.scrollIntoView({block: 'start'});
    }
  });
}

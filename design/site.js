import './archive-map.js';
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

// Keep short examples out of the tab order. Font swaps can change the width
// of the code without changing the width of its scroll container.
const examples = document.querySelectorAll('pre:not([tabindex])');
if (examples.length) {
  function updateFocus(block) {
    if (block.scrollWidth > block.clientWidth || block.scrollHeight > block.clientHeight) {
      block.tabIndex = 0;
    } else {
      block.removeAttribute('tabindex');
    }
  }
  const observer = new ResizeObserver(entries => {
    for (const {target} of entries) updateFocus(target);
  });
  examples.forEach(block => observer.observe(block));
  const refresh = () => examples.forEach(updateFocus);
  document.fonts.addEventListener('loadingdone', refresh);
  reader?.addEventListener('change', refresh);
}

function enableShuffle(section) {
  const shuffle = section.querySelector('.another');
  const pick = section.querySelector('.pick');
  const time = pick.querySelector('time');
  const title = pick.querySelector('h3 a');
  const summary = pick.querySelector('p');
  let posts;
  let remaining;
  let current;

  async function draw() {
    if (!posts) {
      if (shuffle.getAttribute('aria-busy') === 'true') return;
      shuffle.setAttribute('aria-busy', 'true');
      shuffle.textContent = 'Loading…';
      try {
        const response = await fetch('/archive/posts.json');
        if (!response.ok) throw new Error('Archive unavailable');
        const data = await response.json();
        if (!Array.isArray(data.posts)) throw new Error('Invalid archive');
        // Count the post already on the page as the first pick.
        remaining = data.posts.filter(post => new URL(post.url).pathname !== title.pathname);
        if (!remaining.length) {
          shuffle.hidden = true;
          return;
        }
        posts = data.posts;
        shuffle.textContent = 'Shuffle';
      } catch {
        shuffle.textContent = 'Retry shuffle';
        return;
      } finally {
        shuffle.removeAttribute('aria-busy');
      }
    }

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

  pick.setAttribute('aria-live', 'polite');
  shuffle.addEventListener('click', draw);
  shuffle.hidden = false;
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

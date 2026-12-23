function enableMap(map) {
  const plot = map.querySelector('.plot');
  const track = plot.parentElement;
  const controls = map.querySelector('.map-controls');
  const [earlier, later] = controls.querySelectorAll('button');
  const range = controls.querySelector('.map-range');
  const links = [...plot.querySelectorAll('a')];
  const columns = plot.children;
  let width;
  let atEnd = true;

  function update() {
    const left = plot.scrollLeft;
    const right = left + plot.clientWidth;
    atEnd = right >= plot.scrollWidth - 1;
    earlier.disabled = left < 1;
    later.disabled = atEnd;
    track.classList.toggle('earlier', !earlier.disabled);
    track.classList.toggle('later', !later.disabled);

    // Only include fully visible years, even when the viewport clips a column.
    const first = Math.max(0, Math.ceil(left / width));
    const last = Math.min(columns.length, Math.floor(right / width)) - 1;
    if (first <= last) {
      const label = columns[first].dataset.year + '–' + columns[last].dataset.year;
      if (range.textContent !== label) range.textContent = label;
    }
  }

  function resize() {
    width = columns[0].offsetWidth;
    if (!width) return;
    controls.hidden = plot.scrollWidth <= plot.clientWidth;
    if (atEnd) plot.scrollLeft = plot.scrollWidth;
    update();
  }
  // Reserve the controls' space while the observer measures the initial layout.
  controls.hidden = false;
  const observer = new ResizeObserver(resize);
  observer.observe(plot);
  observer.observe(columns[0]);
  plot.addEventListener('scroll', update);

  function page(direction) {
    const step = Math.max(1, Math.floor(plot.clientWidth / width) - 2);
    plot.scrollBy({
      left: direction * step * width,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth'
    });
  }
  earlier.addEventListener('click', () => page(-1));
  later.addEventListener('click', () => page(1));

  plot.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const index = links.indexOf(event.target);
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: links.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    links[next]?.focus();
  });

  // Leave touch and trackpad scrolling native. After a mouse drag starts,
  // capture on the scroller so releasing over a year won't follow its link.
  let drag;
  plot.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = {x: event.clientX, left: plot.scrollLeft};
  });
  plot.addEventListener('pointermove', event => {
    if (!drag || !(event.buttons & 1)) return;
    const delta = drag.x - event.clientX;
    if (!plot.hasPointerCapture(event.pointerId)) {
      if (Math.abs(delta) < 5) return;
      plot.setPointerCapture(event.pointerId);
      plot.classList.add('dragging');
    }
    plot.scrollLeft = drag.left + delta;
  });
  function finish() {
    drag = undefined;
    plot.classList.remove('dragging');
  }
  plot.addEventListener('pointerup', finish);
  plot.addEventListener('pointercancel', finish);
  plot.addEventListener('pointerleave', finish);
}

const map = document.querySelector('.map');
if (map) enableMap(map);

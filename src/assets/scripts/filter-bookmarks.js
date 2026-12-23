const filter = document.getElementById('bookmark-filter');
const search = filter.querySelector('[type=search]');
const notes = filter.querySelector('[type=checkbox]');
const count = filter.querySelector('[role=status]');
const entries = [...document.querySelectorAll('.saved .h-entry')].map(node => {
  const link = node.querySelector('.u-bookmark-of');
  const note = node.querySelector('.e-content')?.textContent.trim() ?? '';
  const words = [link.textContent, link.href, note]
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return {node, note, words};
});

function update() {
  const query = search.value.trim().toLowerCase().replace(/\s+/g, ' ');
  let visible = 0;
  for (const {node, note, words} of entries) {
    node.hidden = (notes.checked && !note) || !words.includes(query);
    if (!node.hidden) visible++;
  }
  count.textContent = !visible
    ? 'No matches'
    : visible + (visible === 1 ? ' bookmark' : ' bookmarks');
}

filter.hidden = false;
filter.addEventListener('input', update);
filter.addEventListener('submit', event => event.preventDefault());
window.addEventListener('pageshow', update);
update();

function openLightbox(source) {
  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.setAttribute('aria-label', 'Enlarged image');
  dialog.innerHTML = `
    <form method="dialog">
      <button type="button">Zoom in</button>
      <button autofocus>Close <span aria-hidden="true">×</span></button>
    </form>
    <div class="lightbox-view"><img></div>
    <p></p>`;

  const view = dialog.querySelector('.lightbox-view');
  const image = view.querySelector('img');
  const zoom = dialog.querySelector('button[type="button"]');
  const caption = source.closest('figure')?.querySelector('figcaption');
  dialog.querySelector('p').textContent = caption?.textContent ?? '';
  image.alt = source.alt;
  image.src = source.currentSrc || source.src;

  // Keep the inline copy visible while the original loads, or if it fails.
  if (source.dataset.original) {
    const original = new Image();
    original.onload = () => {
      image.src = original.src;
    };
    original.src = source.dataset.original;
  }

  function toggleZoom(event) {
    const {offsetX, offsetY} = event;
    const {width, height, naturalWidth} = image;
    const enlarged = view.classList.toggle('zoomed');
    zoom.textContent = enlarged ? 'Fit to screen' : 'Zoom in';
    view.tabIndex = enlarged ? 0 : -1;
    // Keep the zoom level steady even if the original arrives mid-zoom.
    image.style.width = enlarged ? Math.max(naturalWidth, width * 2) + 'px' : '';
    if (enlarged && event.target === image) {
      // Keep the detail the reader picked in view.
      view.scrollLeft = (offsetX / width) * image.width - view.clientWidth / 2;
      view.scrollTop = (offsetY / height) * image.height - view.clientHeight / 2;
    }
  }
  zoom.addEventListener('click', toggleZoom);
  image.addEventListener('click', toggleZoom);
  dialog.addEventListener('click', event => {
    if (event.target === view || event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

if ('showModal' in document.createElement('dialog')) {
  for (const image of document.querySelectorAll('.prose img')) {
    if (image.complete && !image.naturalWidth) continue;
    if (image.closest('a, button, dialog, summary')) continue;
    const media = image.closest('picture') ?? image;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'enlarge';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute(
      'aria-label',
      image.alt ? 'Enlarge image — ' + image.alt : 'Enlarge image'
    );
    button.addEventListener('click', () => openLightbox(image));
    image.addEventListener('error', () => button.replaceWith(media), {once: true});
    media.replaceWith(button);
    button.append(media);
  }
}

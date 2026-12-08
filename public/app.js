import { setupTerminal } from './terminal.js';

const state = {
  albums: [],
  stats: null,
  noteLinks: [],
  view: 'grade',
  album: null,
  authenticated: false,
  currentMedia: null,
};

const MEDIA_PAGE_SIZE = 48;
let viewController;
let overviewController;
let overviewReady;

const content = document.getElementById('content');
const navEl = document.getElementById('nav');
const essayLinksEl = document.getElementById('essayLinks');
const summaryEl = document.getElementById('summary');
const storageMeter = document.getElementById('storageMeter');
const storageBar = storageMeter.querySelector('[role="meter"]');
const storageFill = storageMeter.querySelector('.storage-meter__fill');
const storageSize = storageMeter.querySelector('.storage-meter__size');
const cameraEl = document.getElementById('camera');
const tabsEl = document.getElementById('tabs');

const lightbox = document.getElementById('lightbox');
const lbName = document.getElementById('lbName');
const lbImg = document.getElementById('lbImg');
const lbOriginal = document.getElementById('lbOriginal');
const lbAsciiToggle = document.getElementById('lbAsciiToggle');
const lbAscii = document.getElementById('lbAscii');
const lbAsciiMeta = document.getElementById('lbAsciiMeta');
const lbAsciiStatus = document.getElementById('lbAsciiStatus');
const lbVideo = document.getElementById('lbVideo');
const lbMeta = document.getElementById('lbMeta');
const lbClose = document.getElementById('lbClose');
const lbDelete = document.getElementById('lbDelete');
const lbMedia = document.getElementById('lbMedia');
const lbLoupe = document.getElementById('lbLoupe');
const lbLoupeBox = document.getElementById('lbLoupeBox');
const lbLoupeImg = document.getElementById('lbLoupeImg');
const lbLoupeZoom = document.getElementById('lbLoupeZoom');

const mediaByCard = new WeakMap();
const terminal = setupTerminal({
  content,
  lightbox,
  tabs: tabsEl,
  openMedia(card) {
    const item = mediaByCard.get(card);
    if (!item) return false;
    openLightbox(item);
    return true;
  },
  toggleAscii(card) {
    if (!lightbox.open) {
      const photo = mediaByCard.get(card);
      if (photo?.type !== 'photo') return false;
      openLightbox(photo);
    }
    if (state.currentMedia?.type !== 'photo') return false;
    if (lightbox.classList.contains('is-ascii')) lbOriginal.click();
    else lbAsciiToggle.click();
    return true;
  },
  async createAlbum(name) {
    const created = await api('/api/albums', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    loadOverview();
    if (state.view === 'albuns') await renderContent();
    return created.name;
  },
});

const LOUPE_MIN_ZOOM = 1.5;
const LOUPE_MAX_ZOOM = 6;
const LOUPE_ZOOM_STEP = 0.5;

function readLoupePref() {
  try {
    const value = localStorage.getItem('dsc06:loupe');
    return value === null ? true : value === '1';
  } catch {
    return true;
  }
}

function saveLoupePref(enabled) {
  try {
    localStorage.setItem('dsc06:loupe', enabled ? '1' : '0');
  } catch {
    /* preferência só não persiste */
  }
}

let loupeOn = readLoupePref();
let loupeZoomLevel = 2.5;
let loupeSrc = '';
let lastPointer = null;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatZoom(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function hideLoupe() {
  lbLoupeBox.hidden = true;
}

function updateLoupe(clientX, clientY) {
  if (!loupeOn || lbImg.hidden || !lbImg.getAttribute('src')) {
    hideLoupe();
    return;
  }

  const mediaRect = lbMedia.getBoundingClientRect();
  const imgRect = lbImg.getBoundingClientRect();
  if (imgRect.width < 1 || imgRect.height < 1) {
    hideLoupe();
    return;
  }

  const px = clientX - imgRect.left;
  const py = clientY - imgRect.top;
  if (px < 0 || py < 0 || px > imgRect.width || py > imgRect.height) {
    hideLoupe();
    return;
  }

  lbLoupeBox.hidden = false;
  const size = lbLoupeBox.offsetWidth || 200;
  const pointerX = clientX - mediaRect.left;
  const pointerY = clientY - mediaRect.top;

  const lensLeft = clamp(pointerX - size / 2, 0, Math.max(0, mediaRect.width - size));
  const lensTop = clamp(pointerY - size / 2, 0, Math.max(0, mediaRect.height - size));
  lbLoupeBox.style.left = `${lensLeft}px`;
  lbLoupeBox.style.top = `${lensTop}px`;

  if (loupeSrc && lbLoupeImg.getAttribute('src') !== loupeSrc) {
    lbLoupeImg.setAttribute('src', loupeSrc);
  }
  lbLoupeImg.style.width = `${imgRect.width * loupeZoomLevel}px`;
  lbLoupeImg.style.height = `${imgRect.height * loupeZoomLevel}px`;
  lbLoupeImg.style.left = `${size / 2 - px * loupeZoomLevel}px`;
  lbLoupeImg.style.top = `${size / 2 - py * loupeZoomLevel}px`;
  lbLoupeZoom.textContent = `${formatZoom(loupeZoomLevel)}x`;
}

function setLoupeEnabled(enabled) {
  loupeOn = enabled;
  saveLoupePref(enabled);
  lbLoupe.setAttribute('aria-pressed', String(enabled));
  lbLoupe.textContent = enabled ? '[ lupa: on ]' : '[ lupa: off ]';
  lbMedia.classList.toggle('is-loupe', enabled);
  if (!enabled) hideLoupe();
  else if (lastPointer) updateLoupe(lastPointer.x, lastPointer.y);
}

const COLLAGE_SPANS = [4, 3, 5, 3, 4, 3, 5, 4, 3, 4, 5, 3];

async function api(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `falha em ${url}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

function div(className, text) {
  const el = document.createElement('div');
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatStamp(iso) {
  if (!iso) return "'-- -- --";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "'-- -- --";
  return `'${pad2(d.getFullYear() % 100)} ${pad2(d.getMonth() + 1)} ${pad2(d.getDate())}`;
}

function formatMonth(key) {
  if (/^\d{4}-\d{2}$/.test(key)) return key.replace('-', '_');
  return key || 'sem_data';
}

function formatBytes(bytes) {
  if (!bytes || bytes < 0) return '0 kb';
  const mb = bytes / 1048576;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} gb`;
  if (mb >= 1) return `${mb.toFixed(1)} mb`;
  return `${Math.max(1, Math.round(bytes / 1024))} kb`;
}

function formatDuration(ms) {
  if (!ms || ms < 0) return '';
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

function formatExposure(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1) {
    const denom = Math.round(1 / n);
    return denom ? `1/${denom}s` : null;
  }
  return `${n}s`;
}

function exifLine(item) {
  if (item.type === 'video') return '';
  const parts = [];
  const { exif = {} } = item;
  if (exif.FNumber) parts.push(`f/${exif.FNumber}`);
  const exposure = formatExposure(exif.ExposureTime);
  if (exposure) parts.push(exposure);
  if (exif.ISO) parts.push(`iso ${exif.ISO}`);
  if (exif.FocalLength) parts.push(`${Math.round(Number(exif.FocalLength))}mm`);
  return parts.join(' · ');
}

function displayTitle(item) {
  return item.note?.title || item.title || item.name;
}

function displayDescription(item) {
  if (item.note?.body) return item.note.body;
  if (item.caption) return item.caption;
  if (item.type === 'video') {
    const duration = formatDuration(item.durationMs);
    return duration ? `vídeo ${duration}` : 'vídeo';
  }
  return exifLine(item) || 'sem legenda';
}

function shortText(value, max = 140) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function currentAlbum() {
  return state.albums.find((album) => album.id === state.album) || null;
}

function scopeMeta() {
  const album = currentAlbum();
  const count = state.album ? album?.count : state.stats?.count;
  if (count === undefined) return album?.name || '';
  const unit = count === 1 ? 'item' : 'itens';
  return `${album ? `${album.name} · ` : ''}${count} ${unit}`;
}

function applyAlbum(albumId, { updateUrl = true } = {}) {
  state.album = albumId || null;

  if (updateUrl) {
    const url = new URL(location.href);
    if (state.album) url.searchParams.set('album', String(state.album));
    else url.searchParams.delete('album');
    history.replaceState(null, '', url);
  }

  renderSidebar();
}

function renderSidebar() {
  navEl.replaceChildren(div('tree__label', '▾ álbuns'));
  navEl.append(albumNavItem('todos', state.stats?.count, null));
  for (const album of state.albums) {
    navEl.append(albumNavItem(album.name, album.count, album.id));
  }
  if (!state.albums.length) {
    navEl.append(div('tree__empty', 'nenhum ainda'));
  }
  const scopeCount = content.querySelector('[data-scope-count]');
  if (scopeCount) scopeCount.textContent = scopeMeta();
  const monthCount = content.querySelector('[data-month-count]');
  if (monthCount) monthCount.textContent = dateScopeMeta(Number(monthCount.dataset.monthCount));
  syncTerminal();
}

function albumNavItem(label, count, albumId) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tree__item';
  const active = (state.album || null) === (albumId || null);
  if (active) btn.classList.add('is-active');

  const caret = document.createElement('span');
  caret.className = 'tree__caret';
  caret.setAttribute('aria-hidden', 'true');

  const name = document.createTextNode(` ${label} `);
  const countEl = document.createElement('span');
  countEl.className = 'tree__count';
  if (count !== undefined) countEl.textContent = `(${pad2(count)})`;

  btn.append(caret, name, countEl);
  btn.addEventListener('click', () => {
    applyAlbum(albumId || null);
    if (state.view === 'albuns' || state.view === 'ensaios') setView('mesa');
    else renderContent();
  });
  return btn;
}

function renderEssayLinks() {
  essayLinksEl.replaceChildren();
  if (!state.noteLinks.length) {
    essayLinksEl.append(div('txt-link', '—'));
    return;
  }
  for (const note of state.noteLinks) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'txt-link';
    btn.textContent = `${note.slug}.txt`;
    btn.addEventListener('click', () => {
      setView('ensaios');
    });
    essayLinksEl.append(btn);
  }
}

function renderStorageMeter(bytes, capacity) {
  storageMeter.hidden = !Number.isFinite(capacity) || capacity <= 0;
  if (storageMeter.hidden) return;

  const percent = (bytes / capacity) * 100;
  const fill = Math.min(percent, 100);
  const label = percent > 0 && percent < 0.01
    ? 'menos de 0,01%'
    : `${percent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  const size = formatBytes(bytes);
  const description = `${size} de ${formatBytes(capacity)} do volume de uploads (${label})`;
  storageBar.setAttribute('aria-valuenow', String(fill));
  storageBar.setAttribute('aria-valuetext', description);
  storageMeter.title = description;
  storageFill.hidden = bytes === 0;
  storageFill.style.width = `${fill}%`;
  storageSize.textContent = size;
}

function renderSummary() {
  const s = state.stats || {};
  const range =
    s.firstTaken && s.lastTaken
      ? `${formatStamp(s.firstTaken)} → ${formatStamp(s.lastTaken)}`
      : '—';
  const photos = s.photoCount || 0;
  const videos = s.videoCount || 0;
  const albums = s.albumCount || 0;
  renderStorageMeter(s.bytes || 0, s.storageCapacityBytes);

  summaryEl.replaceChildren(
    div(
      '',
      `${photos} ${photos === 1 ? 'foto' : 'fotos'} · ${videos} ${
        videos === 1 ? 'vídeo' : 'vídeos'
      }`
    ),
    div('', `${albums} ${albums === 1 ? 'álbum' : 'álbuns'}`),
    div('', formatBytes(s.bytes)),
    div('', range),
    div('', s.cameraModel || '—')
  );
  cameraEl.textContent = s.cameraModel || 'sony compacta';
}

const VIEWS = new Set(['mesa', 'grade', 'albuns', 'por_data', 'ensaios']);

function syncTerminal() {
  const buffer = tabsEl.querySelector('.tab.is-active')?.dataset.buffer;
  terminal.update(buffer, currentAlbum()?.slug, state.stats?.cameraModel);
}

function setView(view, { updateHash = true } = {}) {
  state.view = VIEWS.has(view) ? view : 'grade';
  for (const tab of tabsEl.querySelectorAll('.tab[data-view]')) {
    const active = tab.dataset.view === state.view;
    tab.classList.toggle('is-active', active);
    if (active) tab.setAttribute('aria-current', 'true');
    else tab.removeAttribute('aria-current');
  }
  if (updateHash) {
    const url = new URL(location.href);
    url.hash = state.view;
    history.replaceState(null, '', url);
  }
  renderContent();
}

function viewHead(label, meta) {
  const head = div('view-head');
  const strong = document.createElement('strong');
  strong.textContent = label;
  const span = document.createElement('span');
  span.textContent = meta;
  head.append(strong, span);
  return head;
}

function emptyState(text, linkHref, linkLabel) {
  const box = div('empty', text);
  if (linkHref) {
    const a = document.createElement('a');
    a.href = linkHref;
    a.textContent = linkLabel;
    box.append(' ', a);
  }
  return box;
}

function mediaViewHead(label) {
  const head = viewHead(label, scopeMeta());
  head.lastElementChild.dataset.scopeCount = '';
  return head;
}

function emptyMedia() {
  return emptyState(
    state.album ? 'nada neste álbum ainda.' : 'nada no arquivo ainda.',
    '/admin',
    '[ subir arquivos ]'
  );
}

function mediaPage({ album, cursor, month, signal, limit = MEDIA_PAGE_SIZE }) {
  const query = new URLSearchParams({ limit });
  if (album) query.set('album', album);
  if (cursor) query.set('cursor', cursor);
  if (month) query.set('month', month);
  return api(`/api/media?${query}`, { signal });
}

function addMediaPager(container, { page, month, signal, appendItems }) {
  if (page && !page.nextCursor) return;
  const album = state.album;
  let cursor = page?.nextCursor;
  let count = page?.items.length || 0;
  const controls = div('media-pagination');
  const status = div('media-pagination__status');
  status.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.className = 'btn btn--ghost';
  button.type = 'button';
  button.textContent = page ? '[ carregar mais ]' : '[ carregar itens ]';
  controls.append(button, status);
  container.append(controls);

  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'carregando…';
    try {
      const next = await mediaPage({ album, cursor, month, signal });
      if (signal.aborted) return;
      appendItems(next.items, count);
      terminal.refresh();
      count += next.items.length;
      cursor = next.nextCursor;
      button.hidden = !cursor;
      button.textContent = '[ carregar mais ]';
      status.textContent = count ? '' : 'nenhum item disponível.';
    } catch (error) {
      if (!signal.aborted) status.textContent = `erro ao carregar itens: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });

  return button;
}

function spanFor(index) {
  return COLLAGE_SPANS[index % COLLAGE_SPANS.length];
}

function decorateFrame(media, date) {
  const corners = document.createElement('span');
  corners.className = 'frame-corners';
  corners.setAttribute('aria-hidden', 'true');
  for (const glyph of ['┌', '┐', '└', '┘']) {
    const corner = document.createElement('span');
    corner.textContent = glyph;
    corners.append(corner);
  }
  media.append(corners);
  if (date) {
    const stamp = document.createElement('span');
    stamp.className = 'stamp';
    stamp.textContent = formatStamp(date);
    media.append(stamp);
  }
}

function frame(photo, { featured = false, index = 0 } = {}) {
  const figure = document.createElement('figure');
  figure.className = 'frame-wrap';

  if (featured) {
    figure.classList.add('frame-wrap--lead');
  } else {
    figure.style.setProperty('--span', String(spanFor(index)));
    figure.style.setProperty('--span-sm', String(Math.min(spanFor(index), 4)));
    if (index % 4 === 1) figure.classList.add('offset-lg');
    else if (index % 6 === 3) figure.classList.add('offset-xl');
  }

  const isVideo = photo.type === 'video';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'frame';
  button.setAttribute(
    'aria-label',
    `${photo.name} — ${isVideo ? 'reproduzir' : 'ampliar'}`
  );

  const media = div('frame__media');
  media.style.aspectRatio =
    photo.width && photo.height ? `${photo.width} / ${photo.height}` : '4 / 3';

  const img = document.createElement('img');
  img.loading = featured ? 'eager' : 'lazy';
  img.decoding = 'async';
  img.src = photo.urls.display || photo.urls.thumb;
  img.alt = photo.caption || photo.name;

  media.append(img);
  decorateFrame(media, photo.takenAt);

  if (isVideo) {
    const play = document.createElement('span');
    play.className = 'play-mark';
    media.append(play);

    const duration = formatDuration(photo.durationMs);
    if (duration) {
      const durationEl = document.createElement('span');
      durationEl.className = 'duration';
      durationEl.textContent = duration;
      media.append(durationEl);
    }
  }

  button.append(media);

  const caption = document.createElement('figcaption');
  caption.className = 'caption';
  const name = document.createElement('span');
  name.className = 'caption__name';
  name.textContent = displayTitle(photo);
  caption.append(
    name,
    document.createTextNode(` · ${shortText(displayDescription(photo))}`)
  );

  figure.append(button, caption);
  mediaByCard.set(button, photo);
  button.addEventListener('click', () => openLightbox(photo));
  return figure;
}

function renderMesa(page, signal) {
  const photos = page.items;
  content.append(mediaViewHead('mesa_de_luz'));
  if (!photos.length) {
    content.append(emptyMedia());
    return;
  }

  const [lead, ...rest] = photos;
  const note = document.createElement('blockquote');
  note.className = 'note';
  note.append(
    document.createTextNode(`“${shortText(displayDescription(lead), 180)}”`)
  );
  const footer = document.createElement('footer');
  footer.textContent = `— ${displayTitle(lead)}, ${formatStamp(lead.takenAt)}`;
  note.append(footer);

  const leadGrid = div('mesa__lead');
  leadGrid.append(frame(lead, { featured: true }), note);

  const collage = div('collage');
  rest.forEach((photo, index) => collage.append(frame(photo, { index })));

  content.append(leadGrid, collage);
  addMediaPager(content, {
    page,
    signal,
    appendItems(items, offset) {
      items.forEach((photo, index) => collage.append(frame(photo, { index: offset - 1 + index })));
    },
  });
}

function countLabel(photoCount, videoCount) {
  const parts = [];
  if (photoCount) parts.push(`${photoCount} ${photoCount === 1 ? 'foto' : 'fotos'}`);
  if (videoCount) parts.push(`${videoCount} ${videoCount === 1 ? 'vídeo' : 'vídeos'}`);
  return parts.join(' · ') || '0 itens';
}

function albumCard({ name, meta, cover, coverType, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'album-card';

  const coverEl = document.createElement('span');
  coverEl.className = 'album-card__cover';

  if (cover) {
    const img = document.createElement('img');
    img.src = cover;
    img.alt = name;
    img.loading = 'lazy';
    img.decoding = 'async';
    coverEl.append(img);

    if (coverType === 'video') {
      const play = document.createElement('span');
      play.className = 'play-mark';
      coverEl.append(play);
    }
  } else {
    coverEl.append(div('album-card__empty', '[ vazio ]'));
  }
  decorateFrame(coverEl);

  button.append(
    coverEl,
    div('album-card__name', name),
    div('album-card__meta', meta)
  );
  button.addEventListener('click', onClick);
  return button;
}

function renderAlbuns(latest) {
  const stats = state.stats || {};

  const albumUnit = state.albums.length === 1 ? 'álbum' : 'álbuns';
  content.append(viewHead('albuns', `${state.albums.length} ${albumUnit}`));

  const grid = div('albums');

  grid.append(
    albumCard({
      name: 'geral',
      meta: countLabel(stats.photoCount || 0, stats.videoCount || 0),
      cover: latest ? latest.urls.display || latest.urls.thumb : null,
      coverType: latest ? latest.type : null,
      onClick: () => {
        applyAlbum(null);
        setView('mesa');
      },
    })
  );

  for (const album of state.albums) {
    grid.append(
      albumCard({
        name: album.name,
        meta: countLabel(album.photoCount, album.videoCount),
        cover: album.cover ? album.cover.display || album.cover.thumb : null,
        coverType: album.cover ? album.cover.type : null,
        onClick: () => {
          applyAlbum(album.id);
          setView('mesa');
        },
      })
    );
  }

  content.append(grid);

  if (!state.albums.length) {
    content.append(emptyState('nenhum álbum ainda. crie no', '/admin', '[ admin ]'));
  }
}

function dateScopeMeta(count) {
  const album = currentAlbum();
  const label = album ? `${album.name} · ` : '';
  return `${label}${count} ${count === 1 ? 'mês' : 'meses'}`;
}

function renderPorData(groups, signal) {
  const title = viewHead('por_data', dateScopeMeta(groups.length));
  title.lastElementChild.dataset.monthCount = String(groups.length);
  content.append(title);
  if (!groups.length) {
    content.append(emptyMedia());
    return;
  }

  for (const [index, { month, count }] of groups.entries()) {
    const section = document.createElement('section');
    section.className = 'album';

    const head = div('album__head');
    const strong = document.createElement('strong');
    strong.textContent = formatMonth(month);
    const countLabel = document.createElement('span');
    countLabel.textContent = `${count} ${count === 1 ? 'item' : 'itens'}`;
    head.append(strong, countLabel);

    const collage = div('collage');
    section.append(head, collage);
    content.append(section);
    const button = addMediaPager(section, {
      month,
      signal,
      appendItems(items, offset) {
        items.forEach((photo, itemIndex) => collage.append(frame(photo, { index: offset + itemIndex })));
      },
    });
    if (index === 0) button.click();
  }
}

function infoParts(item) {
  const parts = [];

  if (item.type === 'video') {
    const duration = formatDuration(item.durationMs);
    if (duration) parts.push(duration);
    const codecs = [item.videoCodec, item.audioCodec].filter(Boolean).join('/');
    if (codecs) parts.push(codecs);
  } else {
    const exif = exifLine(item);
    if (exif) parts.push(exif);
  }

  parts.push(formatStamp(item.takenAt));
  if (item.album) parts.push(item.album.name);
  if (item.roll) parts.push(item.roll);
  if (item.width && item.height) parts.push(`${item.width}×${item.height}`);
  parts.push(formatBytes(item.bytes));
  if (item.title || item.note) parts.push(item.name);

  return parts;
}

function gridItem(item) {
  const isVideo = item.type === 'video';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'grid-item';
  button.setAttribute(
    'aria-label',
    `${displayTitle(item)} — ${isVideo ? 'reproduzir' : 'ampliar'}`
  );

  const media = document.createElement('span');
  media.className = 'grid-item__media';

  const img = document.createElement('img');
  img.loading = 'lazy';
  img.decoding = 'async';
  img.src = item.urls.thumb;
  img.srcset = `${item.urls.thumb} 520w, ${item.urls.display} 1800w`;
  img.sizes = '(max-width: 560px) 55vw, 30vw';
  img.alt = displayTitle(item);
  media.append(img);
  decorateFrame(media, item.takenAt);

  if (isVideo) {
    const play = document.createElement('span');
    play.className = 'play-mark';
    media.append(play);
  }

  const caption = document.createElement('span');
  caption.className = 'grid-item__caption';

  const name = document.createElement('span');
  name.className = 'grid-item__name';
  name.textContent = displayTitle(item);
  caption.append(name);

  const descText =
    item.note?.body ||
    item.caption ||
    (isVideo ? `vídeo ${formatDuration(item.durationMs)}`.trim() : '');
  if (descText) {
    const desc = document.createElement('span');
    desc.className = 'grid-item__desc';
    desc.textContent = shortText(descText);
    caption.append(desc);
  }

  const info = document.createElement('span');
  info.className = 'grid-item__info';
  for (const part of infoParts(item)) {
    const span = document.createElement('span');
    span.textContent = part;
    info.append(span);
  }

  button.append(media, caption, info);
  mediaByCard.set(button, item);
  button.addEventListener('click', () => openLightbox(item));
  return button;
}

function renderGrade(page, signal) {
  content.append(mediaViewHead('grade'));
  if (!page.items.length) {
    content.append(emptyMedia());
    return;
  }

  const grid = div('grid-view');
  function appendItems(items) {
    for (const item of items) grid.append(gridItem(item));
  }
  appendItems(page.items);
  content.append(grid);
  addMediaPager(content, { page, signal, appendItems });
}

function renderEnsaios(notes, signal) {
  content.append(
    viewHead(
      'ensaios_e_notas',
      `${notes.length} ${notes.length === 1 ? 'nota' : 'notas'}`
    )
  );

  if (!notes.length) {
    content.append(emptyState('nenhum ensaio ainda. escreva no', '/admin', '[ admin ]'));
    return;
  }

  const wrap = div('essays');
  for (const note of notes) {
    const article = document.createElement('article');
    article.className = 'essay';

    const text = div('essay__text');
    const slug = div('essay__slug', `${note.slug}.txt`);

    const title = document.createElement('h2');
    title.className = 'essay__title';
    title.textContent = note.title;
    text.append(slug, title);

    if (note.body) {
      const body = document.createElement('p');
      body.className = 'essay__body';
      body.textContent = note.body;
      text.append(body);
    }

    const meta = [formatStamp(note.createdAt)];
    if (note.media) meta.push(note.media.title || note.media.name);
    meta.push(`${note.slug}.txt`);
    text.append(div('essay__date', meta.join(' · ')));
    article.append(text);

    if (note.media) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'essay__media';
      btn.setAttribute('aria-label', `abrir ${note.media.name}`);

      const img = document.createElement('img');
      img.src = note.media.thumb;
      img.alt = note.media.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      btn.append(img);
      decorateFrame(btn);

      if (note.media.type === 'video') {
        const play = document.createElement('span');
        play.className = 'play-mark';
        btn.append(play);
      }

      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const item = await api(`/api/media/${note.media.id}`, { signal });
          if (!signal.aborted) openLightbox(item);
        } catch (error) {
          if (!signal.aborted) window.alert(error.message);
        } finally {
          btn.disabled = false;
        }
      });
      article.append(btn);
    }

    wrap.append(article);
  }
  content.append(wrap);
}

async function renderContent() {
  viewController?.abort();
  viewController = new AbortController();
  const { signal } = viewController;
  const { view, album } = state;
  const loading = emptyState('carregando…');
  loading.setAttribute('role', 'status');
  content.replaceChildren(loading);
  syncTerminal();

  try {
    switch (view) {
      case 'albuns': {
        const [{ items }] = await Promise.all([mediaPage({ limit: 1, signal }), overviewReady]);
        if (!signal.aborted) {
          content.replaceChildren();
          renderAlbuns(items[0]);
        }
        break;
      }
      case 'por_data': {
        const query = album ? `?album=${album}` : '';
        const groups = await api(`/api/date-groups${query}`, { signal });
        if (!signal.aborted) {
          content.replaceChildren();
          renderPorData(groups, signal);
        }
        break;
      }
      case 'ensaios': {
        const notes = await api('/api/notes', { signal });
        if (!signal.aborted) {
          content.replaceChildren();
          renderEnsaios(notes, signal);
        }
        break;
      }
      default: {
        const page = await mediaPage({ album, signal });
        if (!signal.aborted) {
          content.replaceChildren();
          if (view === 'grade') renderGrade(page, signal);
          else renderMesa(page, signal);
        }
      }
    }
  } catch (error) {
    if (!signal.aborted) loading.textContent = `erro ao carregar o arquivo: ${error.message}`;
  } finally {
    if (!signal.aborted) terminal.refresh();
  }
}

function metaRow(list, label, value) {
  if (!value) return;
  const row = document.createElement('div');
  row.className = 'meta-row';
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  row.append(dt, dd);
  list.append(row);
}

function metadataRows(item) {
  const meta = document.createElement('dl');
  meta.style.margin = '0';
  metaRow(meta, 'arquivo', item.name);
  metaRow(meta, 'tipo', item.type === 'video' ? 'vídeo' : 'foto');
  metaRow(meta, 'álbum', item.album?.name || '—');
  if (item.title) metaRow(meta, 'título', item.title);
  if (item.note) metaRow(meta, 'ensaio', item.note.title);
  metaRow(meta, 'data', item.takenAt ? item.takenAt.slice(0, 10) : '—');

  if (item.type === 'video') {
    metaRow(meta, 'duração', formatDuration(item.durationMs) || '—');
    const codecs = [item.videoCodec, item.audioCodec].filter(Boolean).join(' / ');
    metaRow(meta, 'codecs', codecs || '—');
    metaRow(meta, 'web', 'mp4 · h264/aac');
  } else {
    metaRow(
      meta,
      'câmera',
      [item.camera?.make, item.camera?.model].filter(Boolean).join(' ') || '—'
    );
    metaRow(meta, 'exif', exifLine(item) || '—');
  }

  metaRow(
    meta,
    'dimensão',
    item.width && item.height ? `${item.width}×${item.height}` : '—'
  );
  metaRow(meta, 'tamanho', formatBytes(item.bytes));
  metaRow(meta, 'rolo', item.roll || '—');
  metaRow(meta, 'sha256', `${item.sha256.slice(0, 16)}…`);

  if (item.note?.body) {
    meta.append(div('meta-caption', item.note.body));
  }
  if (item.caption) {
    meta.append(div('meta-caption', item.caption));
  }
  return meta;
}

const ASCII_RAMP = ' .,:;-+=ox%O8#&@';
let asciiRequest;
const asciiResize = new ResizeObserver(([{ contentRect }]) => {
  if (lbAscii.hidden || !contentRect.width || !contentRect.height) return;
  try {
    lbAscii.replaceChildren(renderPhotoAsAscii(contentRect.width, contentRect.height));
  } catch {
    showAsciiError();
  }
});

function renderPhotoAsAscii(width, height) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const style = getComputedStyle(lbAscii);
  context.font = `${style.fontSize} ${style.fontFamily}`;
  const charWidth = context.measureText('M').width;
  const lineHeight = Number.parseFloat(style.lineHeight);
  const aspect = (lbImg.naturalWidth / lbImg.naturalHeight) * (lineHeight / charWidth);
  const maxColumns = Math.min(220, Math.floor(width / charWidth));
  const maxRows = Math.min(180, Math.floor(height / lineHeight));
  const columns = Math.max(1, Math.min(maxColumns, Math.floor(maxRows * aspect)));
  const rows = Math.max(1, Math.min(maxRows, Math.round(columns / aspect)));
  canvas.width = columns;
  canvas.height = rows;
  context.imageSmoothingQuality = 'high';
  context.drawImage(lbImg, 0, 0, columns, rows);

  const { data } = context.getImageData(0, 0, columns, rows);
  const luminance = new Uint8Array(columns * rows);
  const histogram = new Uint32Array(256);
  for (let index = 0; index < luminance.length; index += 1) {
    const pixel = index * 4;
    const light = Math.round(data[pixel] * 0.2126 + data[pixel + 1] * 0.7152 + data[pixel + 2] * 0.0722);
    luminance[index] = light;
    histogram[light] += 1;
  }
  const toneCurve = asciiToneCurve(histogram, luminance.length);

  const art = document.createDocumentFragment();
  let run = '';
  let color = 0;
  for (let row = 0; row < rows; row += 1) {
    if (row > 0) run += '\n';
    for (let col = 0; col < columns; col += 1) {
      const index = row * columns + col;
      const light = luminance[index];
      const neighbors = (
        luminance[index - (col > 0 ? 1 : 0)] +
        luminance[index + (col + 1 < columns ? 1 : 0)] +
        luminance[index - (row > 0 ? columns : 0)] +
        luminance[index + (row + 1 < rows ? columns : 0)]
      ) / 4;
      const tone = clamp(toneCurve[light] + (light - neighbors) * 0.002, 0, 1);
      const glyph = ASCII_RAMP[Math.round(tone * (ASCII_RAMP.length - 1))];
      if (glyph !== ' ') {
        // Let glyph density carry the shadows while keeping the colored ink readable.
        const pixel = index * 4;
        const ink = 112 + tone * 140;
        const red = clamp(ink + (data[pixel] - light) * 0.9, 0, 255);
        const green = clamp(ink + (data[pixel + 1] - light) * 0.9, 0, 255);
        const blue = clamp(ink + (data[pixel + 2] - light) * 0.9, 0, 255);
        const pixelColor = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4);
        if (pixelColor !== color) {
          if (run) appendAsciiRun(art, run, color);
          color = pixelColor;
          run = '';
        }
      }
      run += glyph;
    }
  }
  if (run) appendAsciiRun(art, run, color);
  return art;
}

function asciiToneCurve(histogram, count) {
  let seen = 0;
  let low;
  let high = 255;
  for (let light = 0; light < histogram.length; light += 1) {
    seen += histogram[light];
    if (low === undefined && seen >= count * 0.02) low = light;
    if (seen >= count * 0.98) {
      high = light;
      break;
    }
  }
  // Limit the stretch so low-contrast or nearly black photographs retain their mood.
  const black = Math.min(20, low * 0.6);
  const range = Math.max(156, high) - black;
  return Float32Array.from(histogram, (_, light) => (
    Math.pow(clamp((light - black) / range, 0, 1), 0.7)
  ));
}

function appendAsciiRun(art, text, color) {
  const red = (color >> 8) * 17;
  const green = ((color >> 4) & 15) * 17;
  const blue = (color & 15) * 17;
  const span = document.createElement('span');
  span.style.color = `rgb(${red}, ${green}, ${blue})`;
  span.textContent = text;
  art.append(span);
}

function renderAsciiMetadata(item) {
  const fields = [
    ['arquivo', item.name],
    ['data', item.takenAt?.slice(0, 19).replace('T', ' ')],
    ['câmera', [item.camera?.make, item.camera?.model].filter(Boolean).join(' ')],
    ['EXIF', exifLine(item)],
  ];
  lbAsciiMeta.replaceChildren(...fields
    .filter(([, value]) => value)
    .map(([label, value]) => {
      const field = document.createElement('span');
      field.textContent = `${label}: ${value}`;
      return field;
    }));
}

function setAsciiMode(enabled) {
  const isPhoto = state.currentMedia?.type === 'photo';
  const ascii = isPhoto && enabled;
  lightbox.classList.toggle('is-ascii', ascii);
  if (lightbox.open) terminal.setMode(ascii ? 'ASCII' : 'VISOR');
  lbImg.hidden = !isPhoto || ascii;
  lbLoupe.hidden = !isPhoto || ascii;
  lbOriginal.hidden = !isPhoto;
  lbAsciiToggle.hidden = !isPhoto;
  lbOriginal.setAttribute('aria-pressed', String(isPhoto && !ascii));
  lbAsciiToggle.setAttribute('aria-pressed', String(ascii));
  lbAscii.hidden = !ascii;
  lbAsciiMeta.hidden = !ascii;
  lbAsciiStatus.hidden = true;
  lbMedia.classList.toggle('is-loupe', isPhoto && !ascii && loupeOn);
  lastPointer = null;
  hideLoupe();

  if (ascii) {
    asciiResize.observe(lbMedia);
  } else {
    asciiRequest = null;
    asciiResize.disconnect();
    lbAscii.textContent = '';
    lbAsciiToggle.disabled = false;
  }
}

function showAsciiError() {
  setAsciiMode(false);
  lbAsciiStatus.textContent = 'não foi possível converter a foto em ASCII.';
  lbAsciiStatus.hidden = false;
}

function openLightbox(item) {
  const isVideo = item.type === 'video';
  const keepAscii = !isVideo && (asciiRequest || lightbox.classList.contains('is-ascii'));
  state.currentMedia = item;
  lbDelete.hidden = !state.authenticated;
  lbName.textContent = `${displayTitle(item)} · ${formatStamp(item.takenAt)}`;
  setAsciiMode(false);

  lbLoupeImg.removeAttribute('src');
  loupeSrc = '';

  if (isVideo) {
    lbImg.removeAttribute('src');
    lbImg.alt = '';

    lbVideo.poster = item.urls.display;
    if (lbVideo.getAttribute('src') !== item.urls.play) {
      lbVideo.setAttribute('src', item.urls.play);
      lbVideo.load();
    }
    lbVideo.hidden = false;
  } else {
    lbVideo.pause();
    lbVideo.hidden = true;
    lbVideo.removeAttribute('src');
    lbVideo.removeAttribute('poster');
    lbVideo.load();

    lbImg.src = item.urls.display;
    lbImg.alt = item.caption || item.name;
    lbAscii.setAttribute('aria-label', `Versão em ASCII de ${lbImg.alt}`);
    renderAsciiMetadata(item);

    loupeSrc = item.urls.zoom || item.urls.display;
    lbLoupeImg.dataset.fallback = item.urls.display;
  }

  lbMeta.replaceChildren(metadataRows(item));
  terminal.setMode('VISOR');
  if (!lightbox.open) lightbox.showModal();
  if (keepAscii) lbAsciiToggle.click();
}

lbClose.addEventListener('click', () => lightbox.close());

lbDelete.addEventListener('click', async () => {
  const item = state.currentMedia;
  if (!item) return;

  if (!window.confirm(`apagar ${item.name}? o original será removido do disco.`)) {
    return;
  }

  lbDelete.disabled = true;
  try {
    await api(`/api/media/${item.id}`, { method: 'DELETE' });
    lightbox.close();
    await refreshData();
  } catch (error) {
    if (error.status === 401) {
      state.authenticated = false;
      lbDelete.hidden = true;
    }
    window.alert(error.message);
  } finally {
    lbDelete.disabled = false;
  }
});

lightbox.addEventListener('click', (event) => {
  if (event.target === lightbox) lightbox.close();
});
lightbox.addEventListener('close', () => {
  lbImg.removeAttribute('src');
  lbLoupeImg.removeAttribute('src');
  lbVideo.pause();
  lbVideo.removeAttribute('src');
  lbVideo.removeAttribute('poster');
  lbVideo.load();
  state.currentMedia = null;
  setAsciiMode(false);
  terminal.setMode('NORMAL');
});

lbOriginal.addEventListener('click', () => setAsciiMode(false));
lbAsciiToggle.addEventListener('click', async () => {
  if (lightbox.classList.contains('is-ascii')) return;
  const request = {};
  asciiRequest = request;
  lbAsciiToggle.disabled = true;
  lbAsciiStatus.hidden = true;

  try {
    await lbImg.decode();
    if (asciiRequest === request) setAsciiMode(true);
  } catch {
    if (asciiRequest === request) showAsciiError();
  } finally {
    if (asciiRequest === request) {
      asciiRequest = null;
      lbAsciiToggle.disabled = false;
    }
  }
});

lbLoupe.addEventListener('click', () => setLoupeEnabled(!loupeOn));

lbMedia.addEventListener('pointermove', (event) => {
  lastPointer = { x: event.clientX, y: event.clientY };
  updateLoupe(event.clientX, event.clientY);
});

lbMedia.addEventListener('pointerleave', () => {
  lastPointer = null;
  hideLoupe();
});

lbMedia.addEventListener(
  'wheel',
  (event) => {
    if (!loupeOn || lbImg.hidden) return;
    event.preventDefault();
    loupeZoomLevel = clamp(
      loupeZoomLevel - Math.sign(event.deltaY) * LOUPE_ZOOM_STEP,
      LOUPE_MIN_ZOOM,
      LOUPE_MAX_ZOOM
    );
    if (lastPointer) updateLoupe(lastPointer.x, lastPointer.y);
  },
  { passive: false }
);

lbLoupeImg.addEventListener('error', () => {
  const fallback = lbLoupeImg.dataset.fallback;
  if (fallback && lbLoupeImg.getAttribute('src') !== fallback) {
    lbLoupeImg.setAttribute('src', fallback);
  }
});

tabsEl.addEventListener('click', (event) => {
  const tab = event.target.closest('.tab[data-view]');
  if (!tab) return;
  setView(tab.dataset.view);
});

window.addEventListener('hashchange', () => {
  const view = location.hash.replace('#', '');
  if (VIEWS.has(view) && view !== state.view) {
    setView(view, { updateHash: false });
  }
});

function loadOverview() {
  overviewController?.abort();
  overviewController = new AbortController();
  const { signal } = overviewController;
  const albums = api('/api/albums', { signal }).then((items) => {
    if (signal.aborted) return;
    state.albums = items;
    if (state.album && !currentAlbum()) {
      applyAlbum(null);
      renderContent();
    } else {
      renderSidebar();
    }
  });

  const stats = api('/api/stats', { signal }).then((summary) => {
    if (signal.aborted) return;
    state.stats = summary;
    renderSummary();
    renderSidebar();
  });
  overviewReady = Promise.allSettled([albums, stats]);

  api('/api/notes?summary=1', { signal }).then((links) => {
    if (signal.aborted) return;
    state.noteLinks = links;
    renderEssayLinks();
  }).catch(() => {});
}

function refreshData() {
  loadOverview();
  return renderContent();
}

function init() {
  const albumParam = Number(new URLSearchParams(location.search).get('album'));
  if (Number.isSafeInteger(albumParam) && albumParam > 0) state.album = albumParam;
  renderSidebar();
  renderEssayLinks();
  renderSummary();
  loadOverview();
  setView(location.hash.slice(1));

  api('/api/session').then((session) => {
    state.authenticated = Boolean(session.authenticated);
    lbDelete.hidden = !state.currentMedia || !state.authenticated;
  }).catch(() => {});
}

setLoupeEnabled(loupeOn);
init();

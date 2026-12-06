const state = {
  photos: [],
  albums: [],
  stats: null,
  notes: [],
  view: 'grade',
  album: null,
  authenticated: false,
  currentMedia: null,
};

const content = document.getElementById('content');
const navEl = document.getElementById('nav');
const essayLinksEl = document.getElementById('essayLinks');
const summaryEl = document.getElementById('summary');
const cameraEl = document.getElementById('camera');
const tabsEl = document.getElementById('tabs');

const lightbox = document.getElementById('lightbox');
const lbName = document.getElementById('lbName');
const lbImg = document.getElementById('lbImg');
const lbVideo = document.getElementById('lbVideo');
const lbMeta = document.getElementById('lbMeta');
const lbClose = document.getElementById('lbClose');
const lbDelete = document.getElementById('lbDelete');
const lbMedia = document.getElementById('lbMedia');
const lbLoupe = document.getElementById('lbLoupe');
const lbLoupeBox = document.getElementById('lbLoupeBox');
const lbLoupeImg = document.getElementById('lbLoupeImg');
const lbLoupeZoom = document.getElementById('lbLoupeZoom');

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

function scopeMeta(count) {
  const album = currentAlbum();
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

function visiblePhotos() {
  if (!state.album) return state.photos;
  return state.photos.filter(
    (item) => item.album && item.album.id === state.album
  );
}

function renderSidebar() {
  navEl.replaceChildren(div('tree__label', 'álbuns'));
  navEl.append(albumNavItem('todos', state.photos.length, null));
  for (const album of state.albums) {
    navEl.append(albumNavItem(album.name, album.count, album.id));
  }
  if (!state.albums.length) {
    navEl.append(div('tree__empty', 'nenhum ainda'));
  }
}

function albumNavItem(label, count, albumId) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tree__item';
  const active = (state.album || null) === (albumId || null);
  if (active) btn.classList.add('is-active');

  const caret = document.createElement('span');
  caret.className = 'tree__caret';
  caret.textContent = '>';

  const name = document.createTextNode(` ${label} `);
  const countEl = document.createElement('span');
  countEl.className = 'tree__count';
  countEl.textContent = `(${pad2(count)})`;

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
  if (!state.notes.length) {
    essayLinksEl.append(div('txt-link', '—'));
    return;
  }
  for (const note of state.notes) {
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

function renderSummary() {
  const s = state.stats || {};
  const range =
    s.firstTaken && s.lastTaken
      ? `${formatStamp(s.firstTaken)} → ${formatStamp(s.lastTaken)}`
      : '—';
  const photos = s.photoCount || 0;
  const videos = s.videoCount || 0;
  const albums = s.albumCount || 0;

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

function setView(view, { updateHash = true } = {}) {
  state.view = VIEWS.has(view) ? view : 'grade';
  for (const tab of tabsEl.querySelectorAll('.tab[data-view]')) {
    tab.classList.toggle('is-active', tab.dataset.view === state.view);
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

function spanFor(index) {
  return COLLAGE_SPANS[index % COLLAGE_SPANS.length];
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
  img.src = photo.urls.thumb;
  img.srcset = `${photo.urls.thumb} 520w, ${photo.urls.display} 1800w`;
  img.sizes = featured
    ? '(max-width: 980px) 100vw, 58vw'
    : '(max-width: 560px) 50vw, (max-width: 980px) 30vw, 24vw';
  img.alt = photo.caption || photo.name;

  const stamp = document.createElement('span');
  stamp.className = 'stamp';
  stamp.textContent = formatStamp(photo.takenAt);

  media.append(img, stamp);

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
  button.addEventListener('click', () => openLightbox(photo));
  return figure;
}

function renderMesa() {
  const photos = visiblePhotos();
  const album = currentAlbum();
  if (!photos.length) {
    content.append(
      viewHead('mesa_de_luz', scopeMeta(0)),
      emptyState(
        album ? 'nada neste álbum ainda.' : 'nada no arquivo ainda.',
        '/admin',
        '[ subir arquivos ]'
      )
    );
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

  content.append(
    viewHead('mesa_de_luz', scopeMeta(photos.length)),
    leadGrid,
    collage
  );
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

  button.append(
    coverEl,
    div('album-card__name', name),
    div('album-card__meta', meta)
  );
  button.addEventListener('click', onClick);
  return button;
}

function renderAlbuns() {
  const stats = state.stats || {};
  const latest = state.photos[0] || null;

  const albumUnit = state.albums.length === 1 ? 'álbum' : 'álbuns';
  content.append(viewHead('albuns', `${state.albums.length} ${albumUnit}`));

  const grid = div('albums');

  grid.append(
    albumCard({
      name: 'geral',
      meta: countLabel(stats.photoCount || 0, stats.videoCount || 0),
      cover: latest ? latest.urls.thumb : null,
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
        cover: album.cover ? album.cover.thumb : null,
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

function renderPorData() {
  const photos = visiblePhotos();
  const album = currentAlbum();
  if (!photos.length) {
    content.append(
      viewHead('por_data', '0 meses'),
      emptyState(
        album ? 'nada neste álbum ainda.' : 'nada no arquivo ainda.',
        '/admin',
        '[ subir arquivos ]'
      )
    );
    return;
  }

  const groups = new Map();
  for (const photo of photos) {
    const key = (photo.takenAt || photo.uploadedAt || '').slice(0, 7) || 'sem_data';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(photo);
  }

  const label = album ? `${album.name} · ` : '';
  const monthUnit = groups.size === 1 ? 'mês' : 'meses';
  content.append(viewHead('por_data', `${label}${groups.size} ${monthUnit}`));

  for (const [month, list] of groups) {
    const section = document.createElement('section');
    section.className = 'album';

    const head = div('album__head');
    const strong = document.createElement('strong');
    strong.textContent = formatMonth(month);
    const count = document.createElement('span');
    count.textContent = `${list.length} ${list.length === 1 ? 'item' : 'itens'}`;
    head.append(strong, count);

    const collage = div('collage');
    list.forEach((photo, index) => collage.append(frame(photo, { index })));

    section.append(head, collage);
    content.append(section);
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
  button.addEventListener('click', () => openLightbox(item));
  return button;
}

function renderGrade() {
  const photos = visiblePhotos();
  const album = currentAlbum();

  if (!photos.length) {
    content.append(
      viewHead('grade', scopeMeta(0)),
      emptyState(
        album ? 'nada neste álbum ainda.' : 'nada no arquivo ainda.',
        '/admin',
        '[ subir arquivos ]'
      )
    );
    return;
  }

  content.append(viewHead('grade', scopeMeta(photos.length)));

  const grid = div('grid-view');
  for (const item of photos) grid.append(gridItem(item));
  content.append(grid);
}

function renderEnsaios() {
  content.append(
    viewHead(
      'ensaios_e_notas',
      `${state.notes.length} ${state.notes.length === 1 ? 'nota' : 'notas'}`
    )
  );

  if (!state.notes.length) {
    content.append(emptyState('nenhum ensaio ainda. escreva no', '/admin', '[ admin ]'));
    return;
  }

  const wrap = div('essays');
  for (const note of state.notes) {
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

      if (note.media.type === 'video') {
        const play = document.createElement('span');
        play.className = 'play-mark';
        btn.append(play);
      }

      btn.addEventListener('click', () => {
        const item = state.photos.find((media) => media.id === note.media.id);
        if (item) openLightbox(item);
      });
      article.append(btn);
    }

    wrap.append(article);
  }
  content.append(wrap);
}

function renderContent() {
  content.replaceChildren();
  if (state.view === 'albuns') renderAlbuns();
  else if (state.view === 'grade') renderGrade();
  else if (state.view === 'por_data') renderPorData();
  else if (state.view === 'ensaios') renderEnsaios();
  else renderMesa();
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

function openLightbox(item) {
  const isVideo = item.type === 'video';
  state.currentMedia = item;
  lbDelete.hidden = !state.authenticated;
  lbName.textContent = `${displayTitle(item)} · ${formatStamp(item.takenAt)}`;

  lbLoupeImg.removeAttribute('src');
  loupeSrc = '';
  lastPointer = null;
  hideLoupe();

  if (isVideo) {
    lbImg.hidden = true;
    lbImg.removeAttribute('src');
    lbImg.alt = '';
    lbLoupe.hidden = true;
    lbMedia.classList.remove('is-loupe');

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

    lbImg.hidden = false;
    lbImg.src = item.urls.display;
    lbImg.alt = item.caption || item.name;
    lbLoupe.hidden = false;
    lbMedia.classList.toggle('is-loupe', loupeOn);

    loupeSrc = item.urls.zoom || item.urls.display;
    lbLoupeImg.dataset.fallback = item.urls.display;
  }

  lbMeta.replaceChildren(metadataRows(item));
  if (!lightbox.open) lightbox.showModal();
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
  lastPointer = null;
  hideLoupe();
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

async function fetchAll() {
  const [photos, albums, stats, notes, session] = await Promise.all([
    api('/api/media'),
    api('/api/albums'),
    api('/api/stats'),
    api('/api/notes'),
    api('/api/session'),
  ]);
  state.photos = photos;
  state.albums = albums;
  state.stats = stats;
  state.notes = notes;
  state.authenticated = Boolean(session.authenticated);
}

async function refreshData() {
  await fetchAll();

  if (state.album && !state.albums.some((album) => album.id === state.album)) {
    state.album = null;
  }

  renderSidebar();
  renderEssayLinks();
  renderSummary();
  renderContent();
}

async function init() {
  try {
    await fetchAll();

    const albumParam = Number(new URLSearchParams(location.search).get('album'));
    if (
      Number.isInteger(albumParam) &&
      state.albums.some((album) => album.id === albumParam)
    ) {
      state.album = albumParam;
    }

    renderSidebar();
    renderEssayLinks();
    renderSummary();
    const initial = location.hash.replace('#', '');
    setView(VIEWS.has(initial) ? initial : 'grade');
  } catch (error) {
    content.replaceChildren(
      emptyState(`erro ao carregar o arquivo: ${error.message}`)
    );
  }
}

setLoupeEnabled(loupeOn);
init();

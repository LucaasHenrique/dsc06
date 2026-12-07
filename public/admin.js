const loginView = document.getElementById('loginView');
const dashView = document.getElementById('dashView');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const loginHint = document.getElementById('loginHint');
const loginBtn = document.getElementById('loginBtn');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const loginCodeField = document.getElementById('twoFactorLoginField');
const loginCodeInput = document.getElementById('loginCode');
const whoami = document.getElementById('whoami');
const logoutBtn = document.getElementById('logoutBtn');

const twoFactorStatus = document.getElementById('twoFactorStatus');
const twoFactorStart = document.getElementById('twoFactorStart');
const twoFactorSetup = document.getElementById('twoFactorSetup');
const twoFactorQr = document.getElementById('twoFactorQr');
const twoFactorSecret = document.getElementById('twoFactorSecret');
const twoFactorCodeInput = document.getElementById('twoFactorCode');
const twoFactorConfirm = document.getElementById('twoFactorConfirm');
const twoFactorSetupResult = document.getElementById('twoFactorSetupResult');
const twoFactorEnabledBox = document.getElementById('twoFactorEnabledBox');
const twoFactorPassword = document.getElementById('twoFactorPassword');
const twoFactorCurrent = document.getElementById('twoFactorCurrent');
const twoFactorDisable = document.getElementById('twoFactorDisable');
const twoFactorDisableResult = document.getElementById('twoFactorDisableResult');
const recoveryCodesEl = document.getElementById('recoveryCodes');

let loginStep = 'password';

const uploadForm = document.getElementById('uploadForm');
const fileInput = document.getElementById('files');
const dropzone = document.getElementById('dropzone');
const dropLabel = document.getElementById('dropLabel');
const rollInput = document.getElementById('roll');
const titleInput = document.getElementById('mediaTitle');
const captionInput = document.getElementById('caption');
const uploadBtn = document.getElementById('uploadBtn');
const progressBar = document.getElementById('progressBar');
const uploadResult = document.getElementById('uploadResult');

const noteForm = document.getElementById('noteForm');
const noteTitle = document.getElementById('noteTitle');
const noteMedia = document.getElementById('noteMedia');
const noteBody = document.getElementById('noteBody');
const noteResult = document.getElementById('noteResult');
const noteAdminList = document.getElementById('noteAdminList');

const recentEl = document.getElementById('recent');
const mediaCount = document.getElementById('mediaCount');

const albumForm = document.getElementById('albumForm');
const albumNameInput = document.getElementById('albumName');
const albumResult = document.getElementById('albumResult');
const albumAdminList = document.getElementById('albumAdminList');
const albumSelect = document.getElementById('albumSelect');

const analyticsSummary = document.getElementById('analyticsSummary');
const analyticsDaily = document.getElementById('analyticsDaily');
const analyticsReferrers = document.getElementById('analyticsReferrers');
const analyticsDevices = document.getElementById('analyticsDevices');
const analyticsPaths = document.getElementById('analyticsPaths');
const analyticsResult = document.getElementById('analyticsResult');
const analyticsRefresh = document.getElementById('analyticsRefresh');
const analyticsReset = document.getElementById('analyticsReset');

let albums = [];
let mediaItems = [];
let noteItems = [];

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

function line(text, className) {
  const el = document.createElement('div');
  if (className) el.className = className;
  el.textContent = text;
  return el;
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

function shortDate(iso) {
  const [, month, day] = iso.split('-');
  return `${day}/${month}`;
}

function renderAnalytics(data) {
  analyticsSummary.replaceChildren(
    line(`hoje: ${plural(data.today.visitors, 'visitante', 'visitantes')} · ${plural(data.today.views, 'visita', 'visitas')}`),
    line(`7 dias: ${plural(data.last7.visitors, 'visitante', 'visitantes')} · ${plural(data.last7.views, 'visita', 'visitas')}`),
    line(`30 dias: ${plural(data.last30.visitors, 'visitante', 'visitantes')} · ${plural(data.last30.views, 'visita', 'visitas')}`),
    line(`total: ${plural(data.total.visitors, 'visitante', 'visitantes')} · ${plural(data.total.views, 'visita', 'visitas')}`),
    line(`bots ignorados: ${data.botViews}`)
  );

  const days = data.daily.slice(-14);
  const max = Math.max(1, ...days.map((day) => day.views));
  analyticsDaily.replaceChildren();
  for (const day of days) {
    const row = document.createElement('div');
    row.className = 'analytics-bar';

    const label = document.createElement('span');
    label.textContent = shortDate(day.date);

    const track = document.createElement('div');
    track.className = 'analytics-bar__track';
    const fill = document.createElement('i');
    fill.className = 'analytics-bar__fill';
    fill.style.width = `${Math.round((day.views / max) * 100)}%`;
    track.append(fill);

    const value = document.createElement('span');
    value.className = 'analytics-bar__value';
    value.textContent = `${day.views} · ${day.visitors} únicos`;

    row.append(label, track, value);
    analyticsDaily.append(row);
  }

  const fillList = (target, items, pick) => {
    target.replaceChildren();
    if (!items.length) {
      target.append(line('—'));
      return;
    }
    for (const item of items) target.append(line(pick(item)));
  };

  fillList(analyticsReferrers, data.referrers, (item) => `${item.source} · ${item.views}`);
  fillList(analyticsDevices, data.devices, (item) => `${item.device} · ${item.views}`);
  fillList(analyticsPaths, data.pages, (item) =>
    `${item.path === '/' ? '/ (arquivo)' : item.path} · ${item.views}`
  );
}

async function loadAnalytics() {
  try {
    const data = await api('/api/analytics');
    renderAnalytics(data);
  } catch (error) {
    if (error.status === 401) showLogin();
    else analyticsSummary.replaceChildren(line(error.message, 'err'));
  }
}

analyticsRefresh.addEventListener('click', loadAnalytics);

analyticsReset.addEventListener('click', async () => {
  if (!window.confirm('limpar todos os dados de acesso?')) return;
  try {
    await api('/api/analytics', { method: 'DELETE' });
    analyticsResult.replaceChildren(line('dados de acesso limpos.', 'ok'));
    await loadAnalytics();
  } catch (error) {
    if (error.status === 401) showLogin();
    else analyticsResult.replaceChildren(line(error.message, 'err'));
  }
});

async function loadAlbums() {
  try {
    albums = await api('/api/albums');
    renderAlbumAdmin();
    populateAlbumSelect();
  } catch (error) {
    if (error.status === 401) showLogin();
  }
}

function populateAlbumSelect(selected) {
  const current = selected ?? albumSelect.value;
  albumSelect.replaceChildren(new Option('— sem álbum —', ''));
  for (const album of albums) {
    albumSelect.append(new Option(`${album.name} (${album.count})`, String(album.id)));
  }
  if (current && albums.some((album) => String(album.id) === String(current))) {
    albumSelect.value = String(current);
  }
}

function renderAlbumAdmin() {
  albumAdminList.replaceChildren();
  if (!albums.length) {
    albumAdminList.append(line('nenhum álbum ainda.', ''));
    return;
  }

  for (const album of albums) {
    const row = document.createElement('div');
    row.className = 'album-admin__row';

    const info = document.createElement('span');
    info.textContent = `${album.name} · ${album.count} itens`;

    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '[ apagar ]';
    del.addEventListener('click', async () => {
      if (!window.confirm(`apagar o álbum "${album.name}"? as mídias continuam no arquivo.`)) {
        return;
      }
      try {
        await api(`/api/albums/${album.id}`, { method: 'DELETE' });
        albumResult.replaceChildren(line('álbum apagado.', 'ok'));
        await loadAlbums();
        loadRecent();
      } catch (error) {
        if (error.status === 401) showLogin();
        else albumResult.replaceChildren(line(error.message, 'err'));
      }
    });

    row.append(info, del);
    albumAdminList.append(row);
  }
}

albumForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  albumResult.replaceChildren();

  const name = albumNameInput.value.trim();
  if (!name) return;

  try {
    const created = await api('/api/albums', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    albumNameInput.value = '';
    albumResult.replaceChildren(line('álbum criado.', 'ok'));
    await loadAlbums();
    if (created?.id) albumSelect.value = String(created.id);
  } catch (error) {
    if (error.status === 401) showLogin();
    else albumResult.replaceChildren(line(error.message, 'err'));
  }
});

function setLoginStep(step) {
  loginStep = step;
  const codeOnly = step === 'code';

  usernameInput.closest('label').classList.toggle('hidden', codeOnly);
  passwordInput.closest('label').classList.toggle('hidden', codeOnly);
  loginCodeField.classList.toggle('hidden', !codeOnly);

  usernameInput.disabled = codeOnly;
  passwordInput.disabled = codeOnly;
  loginCodeInput.value = '';

  loginBtn.textContent = codeOnly ? '[ confirmar código ]' : '[ entrar ]';
  loginError.textContent = '';

  if (codeOnly) loginCodeInput.focus();
  else usernameInput.focus();
}

function showLogin({ codeOnly = false } = {}) {
  loginView.classList.remove('hidden');
  dashView.classList.add('hidden');
  loginError.textContent = '';
  loginHint.textContent = '';
  setLoginStep(codeOnly ? 'code' : 'password');

  if (codeOnly) {
    loginHint.textContent =
      'digite o código do autenticador ou um código de recuperação';
    loginCodeInput.focus();
  }
}

function showDashboard(username) {
  loginView.classList.add('hidden');
  dashView.classList.remove('hidden');
  whoami.textContent = username || 'admin';
  loadTwoFactorStatus();
  loadAnalytics();
}

async function checkSession() {
  try {
    const session = await api('/api/session');
    if (session.authenticated) {
      showDashboard(session.username);
      loadAlbums();
      refreshAdmin();
    } else if (session.twoFactorPending) {
      showLogin({ codeOnly: true });
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.textContent = '';
  loginHint.textContent = '';

  loginBtn.disabled = true;
  try {
    if (loginStep === 'code') {
      const code = loginCodeInput.value.trim();
      if (!/^\d{6}$/.test(code) && !/^[a-f0-9]{12}$/i.test(code)) {
        loginError.textContent =
          'informe o código de 6 dígitos ou um código de recuperação';
        return;
      }

      const data = await api('/api/login/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });

      loginCodeInput.value = '';
      showDashboard(data.username);
      loadAlbums();
      refreshAdmin();
      return;
    }

    const data = await api('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: usernameInput.value.trim(),
        password: passwordInput.value,
      }),
    });

    if (data.twoFactorRequired) {
      passwordInput.value = '';
      loginHint.textContent =
        'código do autenticador ou um código de recuperação';
      setLoginStep('code');
      return;
    }

    passwordInput.value = '';
    showDashboard(data.username);
    loadAlbums();
    refreshAdmin();
  } catch (error) {
    loginError.textContent = error.message;
  } finally {
    loginBtn.disabled = false;
  }
});

logoutBtn.addEventListener('click', async () => {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  whoami.textContent = '';
  recoveryCodesEl.classList.add('hidden');
  recoveryCodesEl.textContent = '';
  twoFactorSetup.classList.add('hidden');
  twoFactorEnabledBox.classList.add('hidden');
  twoFactorStatus.textContent = '';
  showLogin();
});

async function loadTwoFactorStatus() {
  try {
    const status = await api('/api/2fa/status');
    twoFactorStatus.textContent = status.enabled
      ? '2fa ativado neste admin.'
      : '2fa desativado.';
    twoFactorStart.classList.toggle('hidden', status.enabled);
    twoFactorEnabledBox.classList.toggle('hidden', !status.enabled);

    if (!status.enabled) {
      twoFactorSetup.classList.add('hidden');
      recoveryCodesEl.classList.add('hidden');
      recoveryCodesEl.textContent = '';
    }
  } catch (error) {
    if (error.status === 401) showLogin();
  }
}

twoFactorStart.addEventListener('click', async () => {
  twoFactorSetupResult.replaceChildren();
  twoFactorStart.disabled = true;

  try {
    const data = await api('/api/2fa/setup', { method: 'POST' });
    twoFactorQr.src = data.qr;
    twoFactorSecret.textContent = `chave manual: ${data.secret}`;
    twoFactorSetup.classList.remove('hidden');
    twoFactorStart.classList.add('hidden');
    twoFactorCodeInput.value = '';
    twoFactorCodeInput.focus();
  } catch (error) {
    if (error.status === 401) showLogin();
    else twoFactorStatus.textContent = error.message;
  } finally {
    twoFactorStart.disabled = false;
  }
});

twoFactorConfirm.addEventListener('click', async () => {
  const code = twoFactorCodeInput.value.trim();
  twoFactorSetupResult.replaceChildren();

  if (!/^\d{6}$/.test(code)) {
    twoFactorSetupResult.replaceChildren(
      line('informe o código de 6 dígitos', 'err')
    );
    return;
  }

  twoFactorConfirm.disabled = true;
  try {
    const data = await api('/api/2fa/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });

    twoFactorSetup.classList.add('hidden');
    twoFactorCodeInput.value = '';
    await loadTwoFactorStatus();

    recoveryCodesEl.textContent = data.recoveryCodes.join('\n');
    recoveryCodesEl.classList.remove('hidden');
    twoFactorStatus.textContent =
      '2fa ativado. guarde os códigos de recuperação abaixo; eles não serão exibidos novamente.';
  } catch (error) {
    if (error.status === 401) showLogin();
    else twoFactorSetupResult.replaceChildren(line(error.message, 'err'));
  } finally {
    twoFactorConfirm.disabled = false;
  }
});

twoFactorDisable.addEventListener('click', async () => {
  const password = twoFactorPassword.value;
  const code = twoFactorCurrent.value.trim();
  twoFactorDisableResult.replaceChildren();
  twoFactorDisable.disabled = true;

  try {
    await api('/api/2fa/disable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, code }),
    });

    twoFactorPassword.value = '';
    twoFactorCurrent.value = '';
    await loadTwoFactorStatus();
    twoFactorDisableResult.replaceChildren(line('2fa desativado.', 'ok'));
  } catch (error) {
    if (error.status === 401 && error.message === 'não autenticado') {
      showLogin();
    } else {
      twoFactorDisableResult.replaceChildren(line(error.message, 'err'));
    }
  } finally {
    twoFactorDisable.disabled = false;
  }
});

const DEFAULT_DROP_LABEL = 'arraste JPG, MP4, MOV, AVI… ou clique para escolher';

function isSupportedFile(file) {
  if (file.type === 'image/jpeg' || file.type.startsWith('video/')) return true;
  return /\.(jpe?g|mp4|m4v|mov|qt|avi|mkv|webm|3gp|3g2|mts|m2ts|mpe?g|ts|wmv|flv|ogv)$/i.test(
    file.name
  );
}

fileInput.addEventListener('change', () => {
  const files = Array.from(fileInput.files);
  if (!files.length) {
    dropLabel.textContent = DEFAULT_DROP_LABEL;
    return;
  }
  dropLabel.textContent = `${files.length} arquivo(s) selecionado(s)`;
});

for (const eventName of ['dragenter', 'dragover']) {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.add('is-over');
  });
}

for (const eventName of ['dragleave', 'drop']) {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-over');
  });
}

dropzone.addEventListener('drop', (event) => {
  const files = event.dataTransfer?.files;
  if (!files || !files.length) return;
  const transfer = new DataTransfer();
  for (const file of files) {
    if (isSupportedFile(file)) {
      transfer.items.add(file);
    }
  }
  fileInput.files = transfer.files;
  fileInput.dispatchEvent(new Event('change'));
});

uploadForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (uploadBtn.disabled) return;

  const files = fileInput.files;
  if (!files || !files.length) {
    uploadResult.replaceChildren(line('nenhum arquivo selecionado.', 'err'));
    return;
  }

  const form = new FormData();
  for (const file of files) form.append('files', file);
  form.append('roll', rollInput.value.trim());
  form.append('title', titleInput.value.trim());
  form.append('caption', captionInput.value.trim());
  form.append('album', albumSelect.value);

  uploadBtn.disabled = true;
  progressBar.hidden = false;
  progressBar.value = 0;
  progressBar.setAttribute('aria-label', 'progresso do envio');
  uploadResult.replaceChildren(line('enviando…'));

  const xhr = new XMLHttpRequest();
  let transferred = false;

  xhr.upload.addEventListener('progress', (progressEvent) => {
    if (progressEvent.lengthComputable && progressEvent.total > 0) {
      progressBar.value = (progressEvent.loaded / progressEvent.total) * 100;
    }
  });

  xhr.upload.addEventListener('load', () => {
    transferred = true;
    progressBar.removeAttribute('value');
    progressBar.setAttribute('aria-label', 'processando arquivos');
    uploadResult.replaceChildren(line('processando arquivos…'));
  });

  const lostResponse = 'envio concluído, mas o resultado não chegou. confira a lista de mídias antes de tentar novamente.';

  xhr.addEventListener('load', () => {
    let data;
    try {
      data = JSON.parse(xhr.responseText);
    } catch {
      // A proxy can return an HTML error page instead of an upload result.
    }

    if (xhr.status === 401) {
      showLogin();
      uploadResult.replaceChildren(line('sessão expirada. entre novamente.', 'err'));
      return;
    }

    if (xhr.status < 200 || xhr.status >= 300) {
      const message = data?.error || (transferred && xhr.status >= 500 ? lostResponse : `erro ${xhr.status}`);
      uploadResult.replaceChildren(line(message, 'err'));
      return;
    }

    if (!Array.isArray(data?.uploaded) || !Array.isArray(data?.duplicates) || !Array.isArray(data?.errors)) {
      uploadResult.replaceChildren(line(lostResponse, 'err'));
      return;
    }

    const lines = [];
    if (data.uploaded.length) {
      lines.push(line(`gravadas: ${data.uploaded.length}`, 'ok'));
      for (const photo of data.uploaded) {
        lines.push(line(`  ${photo.name} → ${photo.sha256.slice(0, 12)}…`));
      }
    }
    if (data.duplicates.length) {
      lines.push(line(`duplicadas (sha256 já existe): ${data.duplicates.length}`));
      for (const photo of data.duplicates) {
        lines.push(line(`  ${photo.name}`));
      }
    }
    if (data.errors.length) {
      lines.push(line(`erros: ${data.errors.length}`, 'err'));
      for (const error of data.errors) {
        lines.push(line(`  ${error.file}: ${error.error}`, 'err'));
      }
    }
    uploadResult.replaceChildren(...lines);

    fileInput.value = '';
    titleInput.value = '';
    dropLabel.textContent = DEFAULT_DROP_LABEL;
    loadAlbums();
    refreshAdmin();
  });

  function uploadInterrupted() {
    uploadResult.replaceChildren(line(transferred ? lostResponse : 'falha de rede no envio.', 'err'));
  }

  xhr.addEventListener('error', uploadInterrupted);
  xhr.addEventListener('timeout', uploadInterrupted);
  xhr.addEventListener('abort', uploadInterrupted);
  xhr.addEventListener('loadend', () => {
    uploadBtn.disabled = false;
    progressBar.hidden = true;
  });

  xhr.open('POST', '/api/media');
  xhr.send(form);
});

noteForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  noteResult.textContent = '';

  try {
    await api('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: noteTitle.value.trim(),
        body: noteBody.value.trim(),
        mediaId: noteMedia.value || null,
      }),
    });
    noteTitle.value = '';
    noteBody.value = '';
    noteMedia.value = '';
    noteResult.replaceChildren(line('nota publicada.', 'ok'));
    await refreshAdmin();
  } catch (error) {
    if (error.status === 401) showLogin();
    else noteResult.replaceChildren(line(error.message, 'err'));
  }
});

async function loadRecent() {
  try {
    mediaItems = await api('/api/media');
    renderRecent(mediaItems);
    populateNoteMediaSelect();
  } catch (error) {
    if (error.status === 401) showLogin();
  }
}

async function loadNotes() {
  try {
    noteItems = await api('/api/notes');
    renderNoteAdmin();
  } catch (error) {
    if (error.status === 401) showLogin();
  }
}

async function refreshAdmin() {
  await loadRecent();
  await loadNotes();
}

function populateNoteMediaSelect() {
  const current = noteMedia.value;
  noteMedia.replaceChildren(new Option('— nenhuma —', ''));

  for (const item of mediaItems) {
    const type = item.type === 'video' ? 'vídeo' : 'foto';
    const suffix = item.note ? ' · já tem ensaio' : '';
    const label = item.title ? `${item.title} · ${item.name}` : item.name;
    const option = new Option(`${label} (${type})${suffix}`, String(item.id));
    if (item.note) option.disabled = true;
    noteMedia.append(option);
  }

  if (
    current &&
    [...noteMedia.options].some(
      (option) => option.value === String(current) && !option.disabled
    )
  ) {
    noteMedia.value = String(current);
  }
}

function renderNoteAdmin() {
  noteAdminList.replaceChildren();

  if (!noteItems.length) {
    noteAdminList.append(line('nenhum ensaio ainda.', ''));
    return;
  }

  for (const note of noteItems) {
    const row = document.createElement('div');
    row.className = 'note-admin__row';

    const info = document.createElement('div');
    info.className = 'note-admin__info';
    const title = document.createElement('div');
    title.className = 'note-admin__title';
    title.textContent = note.title;
    const meta = document.createElement('div');
    meta.className = 'note-admin__meta';
    meta.textContent = note.media
      ? `${note.media.title || note.media.name}${
          note.media.title ? ` · ${note.media.name}` : ''
        }`
      : 'sem mídia';
    info.append(title, meta);

    const controls = document.createElement('div');
    controls.className = 'note-admin__controls';

    const select = document.createElement('select');
    select.append(new Option('— sem mídia —', ''));
    for (const item of mediaItems) {
      const type = item.type === 'video' ? 'vídeo' : 'foto';
      const label = item.title ? `${item.title} · ${item.name}` : item.name;
      const option = new Option(`${label} (${type})`, String(item.id));
      if (item.note && item.note.id !== note.id) option.disabled = true;
      select.append(option);
    }
    if (note.media) select.value = String(note.media.id);

    select.addEventListener('change', async () => {
      try {
        await api(`/api/notes/${note.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mediaId: select.value || null }),
        });
        await refreshAdmin();
      } catch (error) {
        if (error.status === 401) showLogin();
        else window.alert(error.message);
        await refreshAdmin();
      }
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '[ apagar ]';
    del.addEventListener('click', async () => {
      if (!window.confirm(`apagar o ensaio "${note.title}"?`)) return;
      try {
        await api(`/api/notes/${note.id}`, { method: 'DELETE' });
        await refreshAdmin();
      } catch (error) {
        if (error.status === 401) showLogin();
        else window.alert(error.message);
      }
    });

    controls.append(select, del);
    row.append(info, controls);
    noteAdminList.append(row);
  }
}

function renderRecent(photos) {
  recentEl.replaceChildren();
  if (mediaCount) {
    mediaCount.textContent = `${photos.length} ${photos.length === 1 ? 'item' : 'itens'}`;
  }

  if (!photos.length) {
    recentEl.append(line('nenhuma mídia ainda.', ''));
    return;
  }

  for (const photo of photos) {
    const figure = document.createElement('figure');

    const thumb = document.createElement('div');
    thumb.className = 'recent__thumb';

    const img = document.createElement('img');
    img.src = photo.urls.thumb;
    img.alt = photo.name;
    img.loading = 'lazy';
    thumb.append(img);

    if (photo.type === 'video') {
      const play = document.createElement('span');
      play.className = 'play-mark';
      thumb.append(play);
    }

    const caption = document.createElement('figcaption');
    caption.textContent = photo.title || photo.name;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'del';
    del.textContent = '[ apagar ]';
    del.addEventListener('click', async () => {
      if (!window.confirm(`apagar ${photo.name}? o original será removido do disco.`)) return;
      try {
        await api(`/api/media/${photo.id}`, { method: 'DELETE' });
        loadAlbums();
        refreshAdmin();
      } catch (error) {
        if (error.status === 401) showLogin();
        else window.alert(error.message);
      }
    });

    figure.append(thumb, caption, del);
    recentEl.append(figure);
  }
}

checkSession();

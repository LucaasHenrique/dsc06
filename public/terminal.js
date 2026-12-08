const MOVE_KEYS = new Map([
  ['h', [-1, 0]], ['ArrowLeft', [-1, 0]],
  ['j', [0, 1]], ['ArrowDown', [0, 1]],
  ['k', [0, -1]], ['ArrowUp', [0, -1]],
  ['l', [1, 0]], ['ArrowRight', [1, 0]],
]);

const CARD = '.grid-item, .frame, .album-card, .essay__media';

function nextCard(cards, current, [x, y]) {
  if (!current) return cards[0];
  const origin = current.getBoundingClientRect();
  let nearest;
  let best = Infinity;
  for (const card of cards) {
    if (card === current) continue;
    const rect = card.getBoundingClientRect();
    const dx = (rect.left + rect.right - origin.left - origin.right) / 2;
    const dy = (rect.top + rect.bottom - origin.top - origin.bottom) / 2;
    const forward = dx * x + dy * y;
    if (forward <= 1) continue;
    const sameTrack = x
      ? rect.top < origin.bottom && rect.bottom > origin.top
      : rect.left < origin.right && rect.right > origin.left;
    const score = forward + Math.abs(dx * y + dy * x) * 2 + (sameTrack ? 0 : 1000);
    if (score < best) {
      nearest = card;
      best = score;
    }
  }
  return nearest;
}

export function setupTerminal({ content, lightbox, tabs, openMedia, toggleAscii, createAlbum }) {
  const footer = document.getElementById('statusline');
  const statusMode = document.getElementById('statusMode');
  const statusPath = document.getElementById('statusPath');
  const statusPosition = document.getElementById('statusPosition');
  const statusCamera = document.getElementById('statusCamera');
  const commandline = document.getElementById('commandline');
  const commandInput = document.getElementById('commandInput');
  const commandOutput = document.getElementById('commandOutput');
  const rootPath = document.getElementById('archivePath').textContent;
  const buffers = [...tabs.querySelectorAll('[data-view]')];
  let selected;
  let returnFocus;
  let viewerReturnCard;
  let creatingAlbum = false;

  function cards() {
    return [...content.querySelectorAll(CARD)];
  }

  function refresh() {
    const items = cards();
    if (!items.includes(selected)) selected = items[0];
    statusPosition.textContent = items.length
      ? `${selected ? items.indexOf(selected) + 1 : 1}/${items.length}`
      : '—';
  }

  function update(buffer, album, camera) {
    statusPath.textContent = [rootPath, buffer, album].filter(Boolean).join('/');
    statusCamera.textContent = camera || '';
    statusCamera.hidden = !camera;
    refresh();
  }

  function setMode(mode) {
    statusMode.textContent = `[ ${mode} ]`;
    if (mode === 'NORMAL') {
      if (footer.parentElement === lightbox) lightbox.before(footer);
      commandInput.value = '';
      commandOutput.textContent = '';
      if (viewerReturnCard?.isConnected) viewerReturnCard.focus();
      viewerReturnCard = undefined;
    } else if (footer.parentElement !== lightbox) {
      lightbox.append(footer);
      commandInput.value = '';
      commandOutput.textContent = '';
    }
  }

  function select(event) {
    const card = event.target.closest(CARD);
    if (!card) return;
    selected = card;
    refresh();
  }

  function leaveCommand() {
    commandInput.value = '';
    commandInput.blur();
    if (returnFocus?.isConnected && !returnFocus.hidden) returnFocus.focus();
  }

  function switchBuffer(index) {
    const buffer = buffers[index];
    if (!buffer) {
      commandOutput.textContent = `buffer inválido. use :b 1–${buffers.length}`;
      return;
    }
    if (lightbox.open) lightbox.close();
    buffer.click();
  }

  async function createAlbumFromCommand(name = '') {
    const title = name.trim();
    if (!title || title.length > 80) {
      commandOutput.textContent = 'use :create album <nome> com até 80 caracteres';
      return;
    }
    if (creatingAlbum) return;
    creatingAlbum = true;
    commandOutput.textContent = 'criando álbum…';
    try {
      const created = await createAlbum(title);
      commandOutput.textContent = `álbum criado: ${created}`;
    } catch (error) {
      commandOutput.textContent = error.status === 401
        ? 'entre como admin para criar álbuns'
        : error.message;
    } finally {
      creatingAlbum = false;
    }
  }

  for (const area of document.querySelectorAll('.editor-eof')) {
    const lines = document.createDocumentFragment();
    for (let index = 0; index < 120; index += 1) {
      const line = document.createElement('span');
      line.textContent = '~';
      lines.append(line);
    }
    area.append(lines);
  }

  content.addEventListener('focusin', select);
  content.addEventListener('click', select, { capture: true });
  commandInput.addEventListener('focus', (event) => {
    returnFocus = event.relatedTarget;
    commandOutput.textContent = '';
  });
  commandline.addEventListener('submit', (event) => {
    event.preventDefault();
    const command = commandInput.value.trim().replace(/^:/, '').trim();
    leaveCommand();
    const buffer = /^(?:b|buffer)\s*(\d+)$/.exec(command);
    const album = /^create\s+album(?:\s+(.+))?$/.exec(command);
    if (buffer) {
      switchBuffer(Number(buffer[1]) - 1);
    } else if (['bn', 'bnext', 'bp', 'bprevious'].includes(command)) {
      const active = buffers.findIndex((tab) => tab.classList.contains('is-active'));
      const step = command.startsWith('bn') ? 1 : -1;
      switchBuffer((active + step + buffers.length) % buffers.length);
    } else if (album) {
      createAlbumFromCommand(album[1]);
    } else if (command === 'ascii') {
      commandOutput.textContent = toggleAscii(selected || cards()[0]) ? '' : 'selecione uma foto para usar :ascii';
    } else if (command) {
      commandOutput.textContent = `comando desconhecido: ${command}`;
    }
  });

  document.addEventListener('keydown', (event) => {
    const { key, target } = event;
    if (target === commandInput) {
      if (key === 'Escape') {
        event.preventDefault();
        leaveCommand();
      }
      return;
    }
    if (!(target instanceof Element) || event.defaultPrevented || event.isComposing) return;
    if (target.closest('input, textarea, select, [contenteditable]')) return;

    const altGraph = event.getModifierState('AltGraph');
    if (key === ':' && !event.metaKey && (!(event.ctrlKey || event.altKey) || altGraph)) {
      event.preventDefault();
      commandInput.focus();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || target.closest('video')) return;
    const direction = MOVE_KEYS.get(key);
    if (lightbox.open) {
      if (key === 'a' && !event.repeat && toggleAscii()) event.preventDefault();
      if (direction) {
        const items = cards();
        const index = items.indexOf(selected);
        const adjacent = index < 0 ? null : items[index + (direction[0] || direction[1])];
        if (adjacent && openMedia(adjacent)) {
          selected = adjacent;
          viewerReturnCard = adjacent;
          refresh();
        }
        event.preventDefault();
      }
      return;
    }

    if (key === 'Enter' && !target.closest('button, a')) {
      const card = selected || cards()[0];
      if (card) {
        event.preventDefault();
        card.focus();
        card.click();
      }
      return;
    }
    if (!direction) return;
    const items = cards();
    if (!items.length) return;
    event.preventDefault();
    const current = items.includes(selected) ? selected : undefined;
    (nextCard(items, current, direction) || current)?.focus();
  });

  return { update, refresh, setMode };
}

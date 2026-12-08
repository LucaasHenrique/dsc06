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

export function setupTerminal({ content, lightbox, toggleAscii }) {
  const footer = document.getElementById('statusline');
  const statusMode = document.getElementById('statusMode');
  const statusPath = document.getElementById('statusPath');
  const statusPosition = document.getElementById('statusPosition');
  const statusCamera = document.getElementById('statusCamera');
  const commandline = document.getElementById('commandline');
  const commandInput = document.getElementById('commandInput');
  const commandOutput = document.getElementById('commandOutput');
  const rootPath = document.getElementById('archivePath').textContent;
  let selected;
  let returnFocus;

  function cards() {
    return [...content.querySelectorAll(CARD)];
  }

  function refresh() {
    const items = cards();
    if (!items.includes(selected)) selected = undefined;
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
    if (returnFocus?.isConnected && !returnFocus.hidden) returnFocus.focus();
    else commandInput.blur();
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
    if (command === 'ascii') {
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
    if (
      !(target instanceof Element) || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey
    ) return;
    if (target.closest('input, textarea, select, [contenteditable], video')) return;

    if (key === ':') {
      event.preventDefault();
      commandInput.focus();
      return;
    }
    if (lightbox.open) {
      if (key === 'a' && !event.repeat && toggleAscii()) event.preventDefault();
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
    const direction = MOVE_KEYS.get(key);
    if (!direction || (key.startsWith('Arrow') && target.closest('button, a') && !target.closest(CARD))) return;
    const items = cards();
    if (!items.length) return;
    event.preventDefault();
    nextCard(items, items.includes(selected) ? selected : undefined, direction)?.focus();
  });

  return { update, refresh, setMode };
}

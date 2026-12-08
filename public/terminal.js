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
  const commandline = document.getElementById('commandline');
  const commandInput = document.getElementById('commandInput');
  const commandOutput = document.getElementById('commandOutput');
  const commandButton = document.getElementById('openCommand');
  const buffers = [...tabs.querySelectorAll('[data-view]')];
  let selected;
  let returnFocus;
  let viewerReturnCard;
  let creatingAlbum = false;

  function cards() {
    return [...content.querySelectorAll(CARD)];
  }

  function currentCard(items = cards()) {
    return items.includes(selected) ? selected : items[0];
  }

  function openCommand() {
    if (commandline.hidden) {
      returnFocus = document.activeElement;
      if (lightbox.open) lightbox.append(commandline);
      commandOutput.textContent = '';
      commandline.hidden = false;
      commandButton.setAttribute('aria-expanded', 'true');
    }
    commandInput.focus();
  }

  function closeCommand({ restoreFocus = true } = {}) {
    commandline.hidden = true;
    if (commandline.parentElement === lightbox) lightbox.before(commandline);
    commandInput.value = '';
    commandOutput.textContent = '';
    commandButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus && returnFocus?.isConnected) returnFocus.focus();
    returnFocus = undefined;
  }

  function closeViewer() {
    if (commandline.parentElement === lightbox) closeCommand({ restoreFocus: false });
    if (viewerReturnCard?.isConnected) viewerReturnCard.focus();
    viewerReturnCard = undefined;
  }

  function select(event) {
    const card = event.target.closest(CARD);
    if (!card) return;
    selected = card;
  }

  function switchBuffer(index) {
    const buffer = buffers[index];
    if (!buffer) {
      commandOutput.textContent = `buffer inválido. use :b 1–${buffers.length}`;
      return;
    }
    closeCommand();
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
  commandButton.addEventListener('click', openCommand);
  document.getElementById('closeCommand').addEventListener('click', () => closeCommand());
  document.addEventListener('pointerdown', (event) => {
    if (!commandline.hidden && !commandline.contains(event.target) && !commandButton.contains(event.target)) {
      closeCommand({ restoreFocus: false });
    }
  });
  commandline.addEventListener('submit', (event) => {
    event.preventDefault();
    const command = commandInput.value.trim().replace(/^:/, '').trim();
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
      if (toggleAscii(currentCard())) closeCommand();
      else commandOutput.textContent = 'selecione uma foto para usar :ascii';
    } else if (command) {
      commandOutput.textContent = `comando desconhecido: ${command}`;
    }
  });

  document.addEventListener('keydown', (event) => {
    const { key, target } = event;
    if (key === 'Escape' && !commandline.hidden) {
      event.preventDefault();
      closeCommand();
      return;
    }
    if (!(target instanceof Element) || commandline.contains(target) ||
      event.defaultPrevented || event.isComposing) return;
    if (target.closest('input, textarea, select, [contenteditable]')) return;

    const altGraph = event.getModifierState('AltGraph');
    if (key === ':' && !event.metaKey && (!(event.ctrlKey || event.altKey) || altGraph)) {
      event.preventDefault();
      openCommand();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || target.closest('video')) return;
    const direction = MOVE_KEYS.get(key);
    if (lightbox.open) {
      if (key === 'a' && !event.repeat && toggleAscii()) event.preventDefault();
      if (direction) {
        const items = cards();
        const index = items.indexOf(currentCard(items));
        const adjacent = index < 0 ? null : items[index + (direction[0] || direction[1])];
        if (adjacent && openMedia(adjacent)) {
          selected = adjacent;
          viewerReturnCard = adjacent;
        }
        event.preventDefault();
      }
      return;
    }

    if (key === 'Enter' && !target.closest('button, a')) {
      const card = currentCard();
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
    const current = currentCard(items);
    (nextCard(items, current, direction) || current)?.focus();
  });

  return { closeViewer };
}

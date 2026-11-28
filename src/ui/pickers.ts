import { opponents } from '../game/bots.ts';
import { CARD_DEFS, CARD_ORDER, cardLabel, makeCard, powerOf, type Card, type CardKind } from '../game/cards.ts';
import { activeHull, deleteHull, hulls, save, setActiveHull, upsertHull } from '../game/store.ts';
import { encodeHull, decodeHull } from '../game/hullCodec.ts';
import { MAX_DIM, Ship } from '../game/ship.ts';
import { drawSchematic } from '../render/schematic.ts';
import { el } from './app.ts';

let pickedBot = save().lastBot;

/** The bot selection menu: every hull in the roster with its stats and a plan view. */
export function renderBots(onDeploy: (botId: string, hullName: string) => void, onYard: () => void): void {
  const grid = el('bot-grid');
  const beaten = save().beaten;
  grid.textContent = '';

  for (const bot of opponents()) {
    const card = document.createElement('div');
    card.className = `bot${bot.id === pickedBot ? ' picked' : ''}`;
    card.tabIndex = 0;

    const heading = document.createElement('h3');
    heading.innerHTML = `<span>${bot.name}${beaten.includes(bot.id) ? ' &#10003;' : ''}</span><span class="tier">${'&#9733;'.repeat(bot.tier)}</span>`;
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.textContent = bot.tagline;

    const canvas = document.createElement('canvas');
    const stats = document.createElement('div');
    stats.className = 'stats';
    stats.innerHTML =
      `<span>lanes <b>${bot.ship.width}</b></span>` +
      `<span>rows <b>${bot.ship.height}</b></span>` +
      `<span>power <b>${bot.ship.totalPower}</b></span>` +
      `<span>weight <b>${bot.ship.weight}</b></span>` +
      bot.ship
        .manifest()
        .map((entry) => `<span>${CARD_DEFS[entry.kind as Exclude<CardKind, 'empty'>].plural} <b>${entry.count}</b></span>`)
        .join('');

    card.append(heading, tag, canvas, stats);
    const choose = (): void => {
      pickedBot = bot.id;
      for (const node of grid.querySelectorAll('.bot')) node.classList.remove('picked');
      card.classList.add('picked');
    };
    card.onclick = choose;
    card.onkeydown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') choose();
    };
    grid.append(card);
    requestAnimationFrame(() => drawSchematic(canvas, bot.ship));
  }

  const select = el<HTMLSelectElement>('my-hull');
  select.textContent = '';
  for (const hull of hulls()) {
    const option = document.createElement('option');
    option.value = hull.name;
    option.textContent = hull.name;
    option.selected = hull.name === (activeHull()?.name ?? '');
    select.append(option);
  }

  el<HTMLButtonElement>('deploy').onclick = () => {
    const hullName = select.value || activeHull()?.name || '';
    if (hullName) onDeploy(pickedBot, hullName);
  };
  el<HTMLButtonElement>('yard-link').onclick = onYard;
}

// --------------------------------------------------------------- shipyard

interface Yard {
  ship: Ship;
  brush: CardKind;
  rank: number;
  level: number;
}

let yard: Yard = { ship: Ship.empty('Racer', 3, 3), brush: 'thruster', rank: 1, level: 0 };

function currentBrush(): Card {
  return yard.brush === 'empty' ? makeCard('empty') : makeCard(yard.brush, yard.rank, yard.level);
}

/** Pull the hull the player fights with into the editor. Only on entering the screen. */
export function enterYard(): void {
  const saved = activeHull();
  if (saved) {
    const decoded = decodeHull(saved.hull, saved.name);
    if (decoded) yard.ship = decoded;
  }
  el<HTMLInputElement>('hull-name').value = yard.ship.name;
}

/** The hull editor: the "deck" a player will one day carry into a match. */
export function renderYard(onChange: () => void): void {
  el('palette').innerHTML =
    CARD_ORDER.map(
      (kind) => `<button class="chip${yard.brush === kind ? ' sel' : ''}" data-kind="${kind}">${CARD_DEFS[kind].name}</button>`,
    ).join('') +
    `<button class="chip${yard.brush === 'empty' ? ' sel' : ''}" data-kind="empty">Erase</button>` +
    `<select id="brush-rank">${[1, 2, 3].map((rank) => `<option value="${rank}"${yard.rank === rank ? ' selected' : ''}>rank ${rank}</option>`).join('')}</select>` +
    `<select id="brush-level">${[0, 1, 2, 3, 4, 5].map((level) => `<option value="${level}"${yard.level === level ? ' selected' : ''}>level ${level}</option>`).join('')}</select>`;

  for (const chip of el('palette').querySelectorAll<HTMLButtonElement>('.chip')) {
    chip.onclick = () => {
      yard.brush = (chip.dataset.kind ?? 'empty') as CardKind;
      renderYard(onChange);
    };
  }
  el<HTMLSelectElement>('brush-rank').onchange = (event) => {
    yard.rank = Number((event.target as HTMLSelectElement).value);
    paintGrid();
  };
  el<HTMLSelectElement>('brush-level').onchange = (event) => {
    yard.level = Number((event.target as HTMLSelectElement).value);
    paintGrid();
  };

  const grid = el('yard-grid');
  grid.textContent = '';
  grid.style.gridTemplateColumns = `repeat(${yard.ship.width}, auto)`;
  // The bow is drawn at the top, so rows go from the last row down to the stern.
  for (let y = yard.ship.height - 1; y >= 0; y--) {
    for (let x = 0; x < yard.ship.width; x++) {
      const cell = document.createElement('button');
      const card = yard.ship.at(x, y);
      cell.className = `cell${card.kind === 'empty' ? '' : ' filled'}${card.kind === 'hub' ? ' hub' : ''}`;
      cell.innerHTML =
        card.kind === 'empty'
          ? ''
          : `${cardLabel(card)}<div class="pw">p${powerOf(card)}</div>`;
      cell.onclick = () => {
        yard.ship.set(x, y, currentBrush());
        renderYard(onChange);
      };
      grid.append(cell);
    }
  }

  paintReadout();

  el<HTMLButtonElement>('grid-wide').onclick = () => {
    if (yard.ship.width < MAX_DIM) yard.ship.addColumnBack();
    renderYard(onChange);
  };
  el<HTMLButtonElement>('grid-narrow').onclick = () => {
    if (yard.ship.width > 1) yard.ship.removeColumnBack();
    renderYard(onChange);
  };
  el<HTMLButtonElement>('grid-tall').onclick = () => {
    if (yard.ship.height < MAX_DIM) yard.ship.addRowBottom();
    renderYard(onChange);
  };
  el<HTMLButtonElement>('grid-short').onclick = () => {
    if (yard.ship.height > 1) yard.ship.removeRowBottom();
    renderYard(onChange);
  };
  el<HTMLButtonElement>('clear-hull').onclick = () => {
    yard.ship = Ship.empty(el<HTMLInputElement>('hull-name').value || 'Hull', 3, 3);
    renderYard(onChange);
  };
  el<HTMLButtonElement>('save-hull').onclick = () => {
    yard.ship.name = el<HTMLInputElement>('hull-name').value || 'Hull';
    upsertHull(yard.ship.name, encodeHull(yard.ship));
    renderSaved(onChange);
    paintReadout();
  };
  el<HTMLButtonElement>('use-hull').onclick = () => {
    yard.ship.name = el<HTMLInputElement>('hull-name').value || 'Hull';
    upsertHull(yard.ship.name, encodeHull(yard.ship));
    setActiveHull(yard.ship.name);
    onChange();
  };

  renderSaved(onChange);
}

function paintGrid(): void {
  for (const cell of el('yard-grid').querySelectorAll<HTMLElement>('.cell')) cell.classList.add('sel');
  window.setTimeout(() => {
    for (const cell of el('yard-grid').querySelectorAll<HTMLElement>('.cell')) cell.classList.remove('sel');
  }, 220);
}

function paintReadout(): void {
  const legality = yard.ship.isLegal();
  const lanes = Array.from({ length: yard.ship.width }, (_, x) => `${x + 1}:${yard.ship.lanePower(x)}`).join('  ');
  el('yard-readout').innerHTML =
    `weight <b class="${yard.ship.weight <= 0 ? 'ok' : 'no'}">${yard.ship.weight}</b> &middot; ` +
    `power ${yard.ship.totalPower} &middot; lanes ${lanes}<br>` +
    (legality.ok
      ? '<span class="ok">Hull is legal.</span>'
      : legality.problems.map((problem) => `<span class="no">${problem}</span>`).join('<br>'));
  el<HTMLButtonElement>('save-hull').disabled = !legality.ok;
  el<HTMLButtonElement>('use-hull').disabled = !legality.ok;
}

function renderSaved(onChange: () => void): void {
  const list = el('saved-hulls');
  list.textContent = '';
  for (const hull of hulls()) {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('span');
    label.textContent = hull.name + (activeHull()?.name === hull.name ? ' (active)' : '');
    const actions = document.createElement('span');
    actions.className = 'inline';
    const load = document.createElement('button');
    load.className = 'btn tiny';
    load.textContent = 'Edit';
    load.onclick = () => {
      const decoded = decodeHull(hull.hull, hull.name);
      if (decoded) {
        yard.ship = decoded;
        el<HTMLInputElement>('hull-name').value = hull.name;
        renderYard(onChange);
      }
    };
    const use = document.createElement('button');
    use.className = 'btn tiny';
    use.textContent = 'Use';
    use.onclick = () => {
      setActiveHull(hull.name);
      renderSaved(onChange);
      onChange();
    };
    const remove = document.createElement('button');
    remove.className = 'btn tiny';
    remove.textContent = 'Delete';
    remove.onclick = () => {
      deleteHull(hull.name);
      renderSaved(onChange);
      onChange();
    };
    actions.append(load, use, remove);
    row.append(label, actions);
    list.append(row);
  }
}

export function yardShip(): Ship {
  return yard.ship;
}

import { CARD_DEFS, CARD_ORDER } from '../game/cards.ts';
import { ROUND_ORDER, ROUND_TYPES } from '../game/rounds.ts';
import { DEFAULTS, deleteHull, hulls, persist, save, setActiveHull, setOptions } from '../game/store.ts';

export type Screen = 'boot' | 'menu' | 'bots' | 'yard' | 'rules' | 'options';

export function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

function show(id: string, visible: boolean): void {
  el(id).hidden = !visible;
}

/** Shows one menu screen, hides the others and the battle HUD. */
export function showScreen(screen: Screen, inBattle: boolean): void {
  for (const name of ['boot', 'menu', 'bots', 'yard', 'rules', 'options'] as Screen[]) {
    show(`screen-${name}`, name === screen);
  }
  show('hud', inBattle);
  el('stage').style.visibility = inBattle ? 'visible' : 'hidden';
}

export const MENU_SCREENS = ['boot', 'menu', 'bots', 'yard', 'rules', 'options'] as const;

/** Hide every menu and bring up the battle HUD. */
export function goBattle(): void {
  for (const name of MENU_SCREENS) show(`screen-${name}`, false);
  show('hud', true);
  el('stage').style.visibility = 'visible';
}

export function buildRules(): void {
  const cards = CARD_ORDER.map((kind) => {
    const def = CARD_DEFS[kind];
    const powers = def.powers.map((power, index) => `R${index + 1}: ${power}${kind === 'turret' || kind === 'mortar' || kind === 'lance' ? ' +level' : ''}`).join(', ');
    const rounds = def.rounds.length ? def.rounds.map((round) => ROUND_TYPES[round].name).join(', ') : 'none';
    return `<li><b>${def.name}</b> - weight ${def.weights[0]}, power ${powers}, fires ${rounds}. ${def.description}</li>`;
  }).join('');

  const rounds = ROUND_ORDER.map((kind) => {
    const type = ROUND_TYPES[kind];
    return `<li><b>${type.name}</b> - damage x${type.damageMultiplier}, pierces ${type.pierce}, splash ${type.splash}, ` +
      `worth ${type.energyValue} energy to a Round-swallower. ${type.description}</li>`;
  }).join('');

  el('rules-body').innerHTML = `
    <p>A hull is a grid. Each column is a <b>lane</b>: a firing line that runs from the stern to the bow.
    Two hulls are lined up so their <b>Hub lanes</b> face each other, then every lane duels the lane opposite it.</p>
    <h3>Each round</h3>
    <ul>
      <li>A lane's power is the sum of the power of the cards standing in it.</li>
      <li>The hull with the higher lane power holds the lane and fires the round types its cards carry down that lane.</li>
      <li>A round enters at the enemy bow and travels inward until it is spent. Empty cells let it through; debris lets it through too.</li>
      <li>A card whose power is less than or equal to the round's damage is <b>Flipped</b>: it becomes wreckage, weighs on the hull and does nothing. The next round to reach it clears it away.</li>
    </ul>
    <h3>The Hub</h3>
    <ul>
      <li>Rank 1 Hub breaks to any round, Rank 2 needs 2 damage, Rank 3 needs 4.</li>
      <li>A Hub that breaks becomes Debris of Hub, and <b>debris still counts as a Hub</b>. The hit that clears the debris is what loses the duel.</li>
      <li>Because a Hub adds its own power to its lane, the only rounds that can actually test Hub ranks are the ones that arrive sideways or through two cards: Explosive splash and Energy lances.</li>
    </ul>
    <h3>Energy and repair</h3>
    <ul>
      <li>A Round-swallower captures the round that destroys it and banks it as energy of that type. A Rank 3 Relay in the same lane boosts what the lane banks.</li>
      <li>At the end of a round, a hull with energy restores one Flipped card, paying that energy. The Hub is always the most valuable thing to restore.</li>
    </ul>
    <h3>Weight</h3>
    <p>A hull may not weigh more than its thrusters can lift: total weight must be 0 or less. Thrusters weigh negative, everything else positive, and Flipped cards are dead weight.</p>
    <h3>Cards</h3>
    <ul>${cards}</ul>
    <h3>Rounds</h3>
    <ul>${rounds}</ul>
    <p>Everything above is data: <code>src/game/cards.ts</code> and <code>src/game/rounds.ts</code> hold the numbers, and <code>docs/RULES.md</code> explains what came from the original C++ and what is new.</p>
  `;
}

export function buildOptions(onChange: () => void): void {
  const options = save().options;
  el('options-body').innerHTML = `
    <div class="opt"><label for="opt-quality">Graphics quality</label>
      <select id="opt-quality">
        ${['auto', 'high', 'low'].map((value) => `<option value="${value}"${options.quality === value ? ' selected' : ''}>${value}</option>`).join('')}
      </select></div>
    <div class="opt"><label for="opt-shadows">Shadows</label>
      <select id="opt-shadows">
        <option value="on"${options.shadows ? ' selected' : ''}>on</option>
        <option value="off"${options.shadows ? '' : ' selected'}>off</option>
      </select></div>
    <div class="opt"><label for="opt-sound">Sound</label>
      <select id="opt-sound">
        <option value="on"${options.sound ? ' selected' : ''}>on</option>
        <option value="off"${options.sound ? '' : ' selected'}>off</option>
      </select></div>
    <div class="opt"><label for="opt-rotate">Turn the camera after a duel</label>
      <select id="opt-rotate">
        <option value="on"${options.autoRotate ? ' selected' : ''}>on</option>
        <option value="off"${options.autoRotate ? '' : ' selected'}>off</option>
      </select></div>
    <div class="opt"><button class="btn small" id="opt-reset">Reset saved hulls and options</button></div>
  `;

  const pick = (id: string): string => (el<HTMLSelectElement>(id).value ?? '');
  el<HTMLSelectElement>('opt-quality').onchange = () => {
    setOptions({ quality: pick('opt-quality') as 'auto' | 'high' | 'low' });
    onChange();
  };
  el<HTMLSelectElement>('opt-shadows').onchange = () => {
    setOptions({ shadows: pick('opt-shadows') === 'on' });
    onChange();
  };
  el<HTMLSelectElement>('opt-sound').onchange = () => {
    setOptions({ sound: pick('opt-sound') === 'on' });
    onChange();
  };
  el<HTMLSelectElement>('opt-rotate').onchange = () => {
    setOptions({ autoRotate: pick('opt-rotate') === 'on' });
    onChange();
  };
  el<HTMLButtonElement>('opt-reset').onclick = () => {
    for (const hull of hulls()) deleteHull(hull.name);
    setOptions(structuredClone(DEFAULTS.options));
    setActiveHull(DEFAULTS.activeHull);
    persist();
    onChange();
  };
}

export function menuFootnote(): string {
  const state = save();
  const beats = state.beaten.length;
  return `${state.hulls.length} hull${state.hulls.length === 1 ? '' : 's'} in your fleet - ${beats} bot${beats === 1 ? '' : 's'} beaten`;
}

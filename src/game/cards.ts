/**
 * Card definitions and instances.
 *
 * A card instance is a plain immutable value. Damage never mutates a card in
 * place: a destroyed card is replaced by the same value with `flipped: true`
 * (the tabletop "Flipped" state, also called Debris for the Hub), and the
 * original value is kept in `inside` so the card can be restored with energy.
 */

export type CardKind =
  | 'hub'
  | 'turret'
  | 'thruster'
  | 'wall'
  | 'relay'
  | 'swallower'
  | 'mortar'
  | 'lance'
  | 'empty';

export interface Card {
  readonly kind: CardKind;
  readonly rank: number;
  /** Turret upgrades, added straight onto its power. 0 for every other card. */
  readonly level: number;
  readonly flipped: boolean;
  /** Round kind that flipped this card; drives the energy cost of restoring it. */
  readonly destroyedBy?: RoundKind;
  /** The card this one was before it flipped, so it can be restored. */
  readonly inside?: Card;
}

export type RoundKind = 'ballistic' | 'explosive' | 'energy';

interface CardDef {
  name: string;
  shortName: string;
  /** Power per rank, index 0 is rank 1. */
  powers: number[];
  /** Weight per rank. Thrusters are negative: they carry everything else. */
  weights: number[];
  /** Round types this card fires when it wins its lane. */
  rounds: RoundKind[];
  maxRank: number;
  maxLevel: number;
  description: string;
  plural: string;
}

/**
 * Numbers taken from the original C++ sources (`Card.cpp`, kept in git history), which
 * are the only record of the tabletop balance. The one deliberate departure is
 * `rounds`: the C++ gave *every* card the Ballistic round, so walls and thrusters
 * shot back. Here only weapons shoot; power still wins lanes either way.
 */
export const CARD_DEFS: Record<Exclude<CardKind, 'empty'>, CardDef> = {
  hub: {
    name: 'Hub',
    shortName: 'Hub',
    powers: [1, 2, 4],
    weights: [1, 1, 1],
    rounds: [],
    maxRank: 3,
    maxLevel: 0,
    plural: 'Hubs',
    description:
      'The Hub is your life. Lose your Hub, lose the game. A Rank 1 Hub is destroyed by any round, ' +
      'a Rank 2 Hub is resistant, and a Rank 3 Hub is super resistant. A Debris of Hub still counts as a Hub: ' +
      'the second hit that clears it is what actually loses the game.',
  },
  turret: {
    name: 'Turret',
    shortName: 'Tur',
    powers: [2, 4, 6],
    weights: [1, 1, 1],
    rounds: ['ballistic'],
    maxRank: 3,
    maxLevel: 5,
    plural: 'Turrets',
    description:
      'The turret is the most basic weapon, firing only ballistic rounds. Its Level is added straight onto its ' +
      'power, so a Rank 1 Level 5 turret (7) outshoots a Rank 2 turret (4) while costing the same weight.',
  },
  thruster: {
    name: 'Thruster',
    shortName: 'Thr',
    powers: [0, 1, 2],
    weights: [-3, -5, -8],
    rounds: [],
    maxRank: 3,
    maxLevel: 0,
    plural: 'Thrusters',
    description:
      'Thrusters hold the hull together: a hull may not weigh more than its thrusters can lift. ' +
      'A Rank 1 Thruster supports 3 other cards, Rank 2 supports 5, Rank 3 supports 8.',
  },
  wall: {
    name: 'Wall',
    shortName: 'Wal',
    powers: [0, 0, 1],
    weights: [2, 2, 2],
    rounds: [],
    maxRank: 3,
    maxLevel: 0,
    plural: 'Walls',
    description:
      'The Wall is the cheapest body mass there is. It takes the first hit in its lane so something more ' +
      'valuable behind it survives, and a Rank 3 Wall adds a point of lane power.',
  },
  relay: {
    name: 'Relay',
    shortName: 'Rel',
    powers: [0, 0, 2],
    weights: [1, 1, 1],
    rounds: [],
    maxRank: 3,
    maxLevel: 0,
    plural: 'Relays',
    description:
      'The Power Relay is body mass that also carries energy: every round a Round-swallower in the same ' +
      'lane captures, the lane gets half again as much of it.',
  },
  swallower: {
    name: 'Round-swallower',
    shortName: 'Rsw',
    powers: [0, 0, 0],
    weights: [2, 2, 2],
    rounds: [],
    maxRank: 3,
    maxLevel: 0,
    plural: 'Round-swallowers',
    description:
      'The Round-swallower captures the round that destroys it: get hit by Explosive rounds and you bank ' +
      'Explosive energy. Energy pays to restore your own Flipped cards, one per round.',
  },
  mortar: {
    name: 'Mortar',
    shortName: 'Mor',
    powers: [1, 2, 3],
    weights: [3, 3, 3],
    rounds: ['explosive'],
    maxRank: 3,
    maxLevel: 3,
    plural: 'Mortars',
    description:
      'The Mortar lobs Explosive shells: low power for its weight, but every shell it lands showers half its ' +
      'power into the lanes either side of the one it hits.',
  },
  lance: {
    name: 'Lance',
    shortName: 'Lan',
    powers: [1, 1, 2],
    weights: [2, 3, 3],
    rounds: ['energy'],
    maxRank: 3,
    maxLevel: 4,
    plural: 'Lances',
    description:
      'The Lance burns Energy beams that carry through two cards. It needs a Relay-heavy lane to be worth its ' +
      'weight, and it is the only weapon that keeps biting after the first wall.',
  },
};

export const CARD_ORDER: Exclude<CardKind, 'empty'>[] = ['hub', 'turret', 'thruster', 'wall', 'relay', 'swallower', 'mortar', 'lance'];

export function makeCard(kind: CardKind, rank = 1, level = 0): Card {
  if (kind === 'empty') return { kind: 'empty', rank: 0, level: 0, flipped: false };
  const def = CARD_DEFS[kind];
  const r = Math.max(1, Math.min(def.maxRank, rank));
  return { kind, rank: r, level: Math.max(0, Math.min(def.maxLevel, level)), flipped: false };
}

export function flip(card: Card, by: RoundKind): Card {
  return { ...card, flipped: true, destroyedBy: by, inside: card };
}

export function unflip(card: Card): Card {
  return card.inside ?? { ...card, flipped: false, destroyedBy: undefined, inside: undefined };
}

export function powerOf(card: Card): number {
  if (card.flipped || card.kind === 'empty') return 0;
  const def = CARD_DEFS[card.kind];
  const base = def.powers[Math.min(card.rank, def.powers.length) - 1] ?? 0;
  return base + card.level;
}

export function weightOf(card: Card): number {
  if (card.kind === 'empty') return 0;
  const def = CARD_DEFS[card.kind];
  // A Flipped card is dead weight hanging off the hull.
  if (card.flipped) return 1;
  return def.weights[Math.min(card.rank, def.weights.length) - 1] ?? 0;
}

export function roundsOf(card: Card): RoundKind[] {
  if (card.flipped || card.kind === 'empty') return [];
  return CARD_DEFS[card.kind].rounds;
}

/** "having a Debris of Hub still counts as a Hub" - the old Qt `Ship.cpp` isHub() */
export function isHub(card: Card): boolean {
  if (card.kind === 'hub') return true;
  return card.flipped && (card.inside?.kind ?? 'empty') === 'hub';
}

export function isEmpty(card: Card): boolean {
  return card.kind === 'empty';
}

export function cardName(card: Card): string {
  if (card.kind === 'empty') return 'Empty';
  const def = CARD_DEFS[card.kind];
  return card.flipped ? `Debris of ${def.name}` : def.name;
}

export function cardLabel(card: Card): string {
  if (card.kind === 'empty') return '';
  const def = CARD_DEFS[card.kind];
  let label = `${def.name} ${card.rank}`;
  if (card.level > 0) label += ` +${card.level}`;
  if (card.flipped) label = `Flipped ${label}`;
  return label;
}

export function cardDescription(card: Card): string {
  if (card.kind === 'empty') return 'Nothing but hull vacuum here. Rounds travel straight through.';
  const def = CARD_DEFS[card.kind];
  if (card.flipped) {
    return `Flipped ${def.name}: no rank, no power, and it still weighs on the hull. ` +
      `Killed by ${card.destroyedBy ?? '?'} round energy; it can be restored for ${repairCost(card)} ` +
      `${card.destroyedBy ?? ''} energy.`;
  }
  return def.description;
}

export function cardDetails(card: Card): string {
  if (card.kind === 'empty') return 'Empty cell';
  return `power ${powerOf(card)}, rank ${card.rank}, weight ${weightOf(card)}`;
}

/** Energy of the kind that killed it needed to restore this card. */
export function repairCost(card: Card): number {
  if (!card.flipped || !card.inside) return 0;
  return Math.max(1, Math.ceil(powerOf(card.inside) / 2));
}


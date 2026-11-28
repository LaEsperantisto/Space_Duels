import type { RoundKind } from './cards.ts';

export interface RoundType {
  kind: RoundKind;
  name: string;
  /** Damage is lane power multiplied by this, applied per card it reaches. */
  damageMultiplier: number;
  /** How many cards the round passes through before it is spent. */
  pierce: number;
  /** Full power on the hit card, half power on cells this many lanes to either side. */
  splash: number;
  /** Energy a Round-swallower captures when this round destroys it. */
  energyValue: number;
  /** RGB, used for tracers, impacts and the combat log. */
  color: number;
  description: string;
}

/**
 * The C++ had exactly one round (`Round Ballistic`). Explosive and Energy are
 * the kinds the card text promises ("e.g. gets hit by Explosive Rounds,
 * produces Explosive Round Energy"); the numbers here are my design and live in
 * docs/RULES.md so they can be rebalanced without touching the engine.
 */
export const ROUND_TYPES: Record<RoundKind, RoundType> = {
  ballistic: {
    kind: 'ballistic',
    name: 'Ballistic',
    damageMultiplier: 1,
    pierce: 1,
    splash: 0,
    energyValue: 1,
    color: 0xffc45e,
    description: 'A slug. Stops in the first thing it hits.',
  },
  explosive: {
    kind: 'explosive',
    name: 'Explosive',
    damageMultiplier: 1,
    pierce: 1,
    splash: 1,
    energyValue: 2,
    color: 0xff6a3d,
    description: 'A shell. Stops in the first thing it hits, and showers half its power into the neighbouring lanes.',
  },
  energy: {
    kind: 'energy',
    name: 'Energy',
    damageMultiplier: 1,
    pierce: 2,
    splash: 0,
    energyValue: 1,
    color: 0x59e6ff,
    description: 'A lance. Burns through two cards before it is spent.',
  },
};

export const ROUND_ORDER: RoundKind[] = ['ballistic', 'explosive', 'energy'];

export function roundType(kind: RoundKind): RoundType {
  return ROUND_TYPES[kind];
}

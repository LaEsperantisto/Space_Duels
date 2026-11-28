import { describe, expect, it } from 'vitest';

import { flip, makeCard, powerOf, type RoundKind } from './cards.ts';
import { duel, type DuelResult } from './duel.ts';
import { decodeHull, encodeHull } from './hullCodec.ts';
import { alignShips, Ship } from './ship.ts';

function hull(text: string, name = 'Hull'): Ship {
  const ship = decodeHull(text, name);
  if (!ship) throw new Error(`bad hull ${text}`);
  return ship;
}

function flipsOf(result: DuelResult, kind: string) {
  return result.events.filter((event) => event.t === 'flip' && event.card.kind === kind);
}
describe('hull legality', () => {
  it('needs exactly one Hub and enough thrusters', () => {
    expect(hull('1x2;R1,H1').isLegal().ok).toBe(true);
    expect(hull('1x2;.,H1').isLegal().problems).toContain('Too heavy for its thrusters: weight 1, must be 0 or less.');
    expect(hull('1x3;R1,H1,H1').isLegal().ok).toBe(false);
    expect(hull('2x1;H1;R1').isLegal().ok).toBe(true);
    expect(hull('2x1;H1;.').isLegal().ok).toBe(false);
  });

  it('counts a Flipped Hub as still a Hub', () => {
    const ship = hull('1x2;R1,H1');
    ship.set(0, 1, flip(makeCard('hub', 1), 'ballistic'));
    expect(ship.hub()).toEqual({ x: 0, y: 1 });
    expect(ship.isLegal().ok).toBe(true);
  });
});

describe('lane alignment', () => {
  it('brings both Hub lanes to the same index without null cells', () => {
    const a = hull('1x2;R1,H1');
    const b = hull('3x2;R1,.;R1,H1;R1,.');
    const [left, right] = alignShips(a, b);
    expect(left.hub()?.x).toBe(right.hub()?.x);
    expect(left.width).toBe(right.width);
    left.forEach((card) => expect(card).toBeTruthy());
  });

  it('round-trips through the hull codec', () => {
    expect(encodeHull(hull('3x3;R1,.,.;R2,H1,T1+3;R1,.,.'))).toBe('3x3;R1,.,.;R2,H1,T1+3;R1,.,.');
  });
});

describe('volley combat', () => {
  it('the stronger lane breaks the bow card of the weaker lane', () => {
    const a = hull('1x3;R1,T2,H1'); // lane power 5
    const b = hull('1x3;R1,H1,W1'); // lane power 1, Wall at the bow
    const result = duel(a, b, 1);
    const flips = result.events.filter((event) => event.t === 'flip');
    expect(flips).toHaveLength(1);
    const only = flips[0];
    if (only?.t === 'flip') {
      expect(only.side).toBe('B');
      expect(only.x).toBe(0);
      expect(only.y).toBe(2);
      expect(only.card.kind).toBe('wall');
    }
  });

  it('a Rank 3 Hub shrugs off splash that kills a Rank 1 Hub', () => {
    // The mortar takes the empty lane and splashes half its power into the
    // neighbouring lane, where the Hub stands at the bow. A lane that is won
    // outright always hits with more than the Hub's own power, so the rank
    // ladder only shows up against splash and piercing rounds.
    const a = hull('3x3;R3,M3,.;R3,H1,.;R3,.,.');
    const weak = hull('3x3;R2,.,W1;R2,.,H1;R2,.,.');
    const tough = hull('3x3;R2,.,W1;R2,.,H3;R2,.,.');

    expect(flipsOf(duel(a, weak, 1), 'hub').length).toBe(1);
    const run = duel(a, tough, 1);
    expect(flipsOf(run, 'hub').length).toBe(0);
    expect(run.events.some((event) => event.t === 'resist' && event.card.kind === 'hub')).toBe(true);
  });

  it('clearing the Hub debris is what loses the duel', () => {
    const victim = hull('1x3;R1,H1,W1');
    const killer = hull('1x4;R1,T1+1,T1+1,H1');
    const result = duel(victim, killer, 6);
    expect(result.winner).toBe('B');
    expect(result.reason).toContain('Hub is gone');
    expect(result.rounds).toBeGreaterThanOrEqual(4);
  });

  it('explosive rounds splash half power into the neighbouring lanes', () => {
    const a = hull('3x3;R3,M3,.;R3,H1,.;R3,M3,.');
    const b = hull('3x3;R2,.,W1;R2,H1,W1;R2,.,W1');
    const result = duel(a, b, 1);
    const lanes = result.events.filter((event) => event.t === 'flip').map((event) => (event.t === 'flip' ? event.x : -1));
    expect(lanes).toContain(0);
    expect(lanes).toContain(1);
    expect(lanes).toContain(2);
  });

  it('energy rounds burn through two cards', () => {
    const a = hull('1x3;R2,H1,W1');
    const b = hull('1x3;R3,N1,H1');
    const result = duel(a, b, 1);
    const flipped = result.events.filter((event) => event.t === 'flip');
    expect(flipped.map((event) => (event.t === 'flip' ? event.y : -1))).toEqual([2, 1]);
  });

  it('a Round-swallower banks the energy of the round that killed it, and that energy repairs', () => {
    const a = hull('2x4;R3,T1+1,.,.;R3,H1,.,.');
    const b = hull('2x4;R3,W1,S1,.;R3,H1,T1,.');
    const result = duel(a, b, 4);
    const gained = result.events.filter((event) => event.t === 'energy');
    expect(gained.length).toBeGreaterThan(0);
    if (gained[0]?.t === 'energy') {
      expect(gained[0].side).toBe('B');
      expect(gained[0].kind satisfies RoundKind).toBe('ballistic');
    }
    expect(result.events.some((event) => event.t === 'repair' && event.side === 'B')).toBe(true);
  });

  it('a duel ends with an end event and never mutates the hulls it was given', () => {
    const a = hull('3x3;R1,.,.;R2,H1,T1+3;R1,.,.');
    const b = hull('3x4;R2,T1+5,.,.;R3,H2,T2+5,W1;R2,T1+5,.,.');
    const before = encodeHull(a);
    const result = duel(a, b);
    expect(encodeHull(a)).toBe(before);
    expect(result.events.at(-1)?.t).toBe('end');
    expect(result.rounds).toBeGreaterThan(0);
  });

  it('power scales with rank and level, and not at all once Flipped', () => {
    expect(powerOf(makeCard('turret', 2, 5))).toBe(9);
    expect(powerOf(makeCard('thruster', 3))).toBe(2);
    expect(powerOf(flip(makeCard('turret', 3, 5), 'ballistic'))).toBe(0);
  });
});

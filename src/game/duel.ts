import { cardLabel, flip, isEmpty, powerOf, repairCost, unflip, type Card, type RoundKind } from './cards.ts';
import { ROUND_TYPES } from './rounds.ts';
import { alignShips, type Ship } from './ship.ts';

export type Side = 'A' | 'B';
export type Winner = Side | 'draw';

export interface Cell {
  x: number;
  y: number;
}

export type DuelEvent =
  | { t: 'round'; index: number; text: string }
  | { t: 'lane'; round: number; lane: number; powerA: number; powerB: number; winner: Side | null; text: string }
  | {
      t: 'shot';
      round: number;
      side: Side;
      lane: number;
      kind: RoundKind;
      damage: number;
      path: Cell[];
      hit: Cell | null;
      text: string;
    }
  | { t: 'flip'; side: Side; x: number; y: number; card: Card; by: RoundKind; text: string }
  | { t: 'resist'; side: Side; x: number; y: number; card: Card; damage: number; text: string }
  | { t: 'clear'; side: Side; x: number; y: number; card: Card; text: string }
  | { t: 'energy'; side: Side; x: number; y: number; kind: RoundKind; gained: number; total: number; text: string }
  | { t: 'repair'; side: Side; x: number; y: number; card: Card; kind: RoundKind; cost: number; text: string }
  | { t: 'end'; winner: Winner; reason: string; text: string };

export type EnergyPool = Partial<Record<RoundKind, number>>;

export interface DuelResult {
  winner: Winner;
  reason: string;
  rounds: number;
  events: DuelEvent[];
  /** The aligned hulls before the first round, for replaying the duel. */
  start: Record<Side, Ship>;
  /** The aligned hulls as they stand at the end of the duel. */
  a: Ship;
  b: Ship;
  energy: Record<Side, EnergyPool>;
}

export const MAX_ROUNDS = 24;

/**
 * Simultaneous volley combat, resolved deterministically: lanes in ascending
 * order, A firing before B inside a round. Everything the renderer and the
 * combat log need is emitted as an event, so the 3D replay cannot drift from
 * the rules.
 */
export function duel(shipA: Ship, shipB: Ship, maxRounds = MAX_ROUNDS): DuelResult {
  const [a, b] = alignShips(shipA, shipB);
  const start: Record<Side, Ship> = { A: a.clone(), B: b.clone() };
  const events: DuelEvent[] = [];
  const energy: Record<Side, EnergyPool> = { A: {}, B: {} };

  let rounds = 0;
  let winner: Winner = 'draw';
  let reason = 'Out of rounds';

  for (let r = 1; r <= maxRounds; r++) {
    rounds = r;
    events.push({ t: 'round', index: r, text: `Round ${r}` });
    let changed = false;

    for (let lane = 0; lane < a.width; lane++) {
      const powerA = a.lanePower(lane);
      const powerB = b.lanePower(lane);
      const holder: Side | null = powerA === powerB ? null : powerA > powerB ? 'A' : 'B';
      events.push({
        t: 'lane',
        round: r,
        lane,
        powerA,
        powerB,
        winner: holder,
        text: `Lane ${lane + 1}: ${powerA} vs ${powerB}${holder ? ` - ${(holder === 'A' ? a : b).name} holds it` : ' - contested, nothing fires'}`,
      });
      if (!holder) continue;

      const attacker = holder === 'A' ? a : b;
      const defenderSide: Side = holder === 'A' ? 'B' : 'A';
      const defender = defenderSide === 'A' ? a : b;

      for (const kind of attacker.laneRounds(lane)) {
        changed = fireRound(attacker, defender, holder, defenderSide, lane, kind, energy, events, r) || changed;
      }
    }

    for (const side of ['A', 'B'] as Side[]) {
      changed = repair(side === 'A' ? a : b, side, energy[side], events) || changed;
    }

    const hubA = a.hub() !== null;
    const hubB = b.hub() !== null;
    if (!hubA || !hubB) {
      if (!hubA && !hubB) {
        winner = 'draw';
        reason = 'both Hubs gone on the same round';
      } else {
        winner = hubA ? 'A' : 'B';
        reason = `${(hubA ? b : a).name}'s Hub is gone`;
      }
      break;
    }
    if (!changed) {
      winner = a.totalPower === b.totalPower ? 'draw' : a.totalPower > b.totalPower ? 'A' : 'B';
      reason = winner === 'draw' ? 'neither side can land a hit' : 'nothing left to break on the other side';
      break;
    }
  }

  if (winner === 'draw' && reason === 'Out of rounds') {
    winner = a.totalPower === b.totalPower ? 'draw' : a.totalPower > b.totalPower ? 'A' : 'B';
    reason = winner === 'draw' ? 'evenly matched when the rounds ran out' : 'ahead on surviving power when the rounds ran out';
  }

  events.push({
    t: 'end',
    winner,
    reason,
    text: winner === 'draw' ? `Draw - ${reason}` : `${(winner === 'A' ? a : b).name} wins - ${reason}`,
  });

  return { winner, reason, rounds, events, start, a, b, energy };
}

/**
 * One round type down one lane, from the defender's bow inward. Debris does not
 * stop a round; a live card does, unless the round pierces.
 */
function fireRound(
  attacker: Ship,
  defender: Ship,
  attackerSide: Side,
  defenderSide: Side,
  lane: number,
  kind: RoundKind,
  energy: Record<Side, EnergyPool>,
  events: DuelEvent[],
  round: number,
): boolean {
  const type = ROUND_TYPES[kind];
  const damage = Math.round(attacker.lanePower(lane) * type.damageMultiplier);
  const path: Cell[] = [];
  const impact: DuelEvent[] = [];
  let hit: Cell | null = null;
  let spent = 0;

  for (let y = defender.frontRow; y >= 0; y--) {
    const card = defender.at(lane, y);
    if (isEmpty(card)) {
      path.push({ x: lane, y });
      continue;
    }
    path.push({ x: lane, y });
    hit = { x: lane, y };

    if (card.flipped) {
      defender.set(lane, y, { kind: 'empty', rank: 0, level: 0, flipped: false });
      impact.push({
        t: 'clear',
        side: defenderSide,
        x: lane,
        y,
        card,
        text: `${type.name} sweeps away the debris of ${cardLabel(card)} in lane ${lane + 1}`,
      });
      spent++;
      if (spent >= type.pierce) break;
      continue;
    }

    impact.push(...applyHit(defender, defenderSide, lane, y, card, kind, damage, energy));

    if (type.splash > 0) {
      for (let offset = 1; offset <= type.splash; offset++) {
        for (const neighbour of [lane - offset, lane + offset]) {
          if (neighbour < 0 || neighbour >= defender.width) continue;
          const near = defender.at(neighbour, y);
          if (isEmpty(near) || near.flipped) continue;
          impact.push(...applyHit(defender, defenderSide, neighbour, y, near, kind, Math.ceil(damage / 2), energy));
        }
      }
    }

    spent++;
    if (spent >= type.pierce) break;
  }

  events.push({
    t: 'shot',
    round,
    side: attackerSide,
    lane,
    kind,
    damage,
    path,
    hit,
    text:
      `${attacker.name} fires ${type.name} down lane ${lane + 1} at power ${damage}` +
      (hit ? '' : ' - it passes clean through the hull'),
  });
  events.push(...impact);
  return impact.length > 0;
}

/** Damage a single card. Returns the events describing what happened. */
function applyHit(
  defender: Ship,
  defenderSide: Side,
  x: number,
  y: number,
  card: Card,
  kind: RoundKind,
  damage: number,
  energy: Record<Side, EnergyPool>,
): DuelEvent[] {
  const guard = powerOf(card);
  if (damage < guard) {
    return [
      {
        t: 'resist',
        side: defenderSide,
        x,
        y,
        card,
        damage,
        text: `${cardLabel(card)} shrugs off ${damage} (${guard} needed)`,
      },
    ];
  }

  const destroyed = flip(card, kind);
  defender.set(x, y, destroyed);
  const out: DuelEvent[] = [
    {
      t: 'flip',
      side: defenderSide,
      x,
      y,
      card: destroyed,
      by: kind,
      text: `${cardLabel(card)} is destroyed in lane ${x + 1}`,
    },
  ];

  if (card.kind === 'swallower') {
    const type = ROUND_TYPES[kind];
    const bonus = 1 + defender.laneRelayBonus(x) * 0.5;
    const gained = Math.max(1, Math.round(type.energyValue * card.rank * bonus));
    energy[defenderSide][kind] = (energy[defenderSide][kind] ?? 0) + gained;
    out.push({
      t: 'energy',
      x,
      y,
      side: defenderSide,
      kind,
      gained,
      total: energy[defenderSide][kind] ?? 0,
      text: `${defender.name} swallows the ${type.name} round: +${gained} ${type.name} energy`,
    });
  }
  return out;
}

/**
 * "A Flipped card ... can sometimes be restored": one card per hull per round,
 * paid out of the energy banked by Round-swallowers, in the round type that
 * killed it. A Hub is always the most valuable thing to restore.
 */
function repair(ship: Ship, side: Side, pool: EnergyPool, events: DuelEvent[]): boolean {
  let best: { x: number; y: number; card: Card; cost: number; value: number } | null = null;

  for (let x = 0; x < ship.width; x++) {
    for (let y = 0; y < ship.height; y++) {
      const card = ship.at(x, y);
      const inside = card.inside;
      if (!card.flipped || !inside || !card.destroyedBy) continue;
      const cost = repairCost(card);
      if ((pool[card.destroyedBy] ?? 0) < cost) continue;
      const value = powerOf(inside) + (inside.kind === 'hub' ? 100 : 0);
      if (!best || value > best.value) best = { x, y, card, cost, value };
    }
  }

  if (!best) return false;
  const kind = best.card.destroyedBy as RoundKind;
  pool[kind] = (pool[kind] ?? 0) - best.cost;
  const restored = unflip(best.card);
  ship.set(best.x, best.y, restored);
  events.push({
    t: 'repair',
    side,
    x: best.x,
    y: best.y,
    card: restored,
    kind,
    cost: best.cost,
    text: `${ship.name} spends ${best.cost} ${ROUND_TYPES[kind].name} energy to restore ${cardLabel(restored)}`,
  });
  return true;
}

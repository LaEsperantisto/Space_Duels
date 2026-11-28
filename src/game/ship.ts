import { isHub, isEmpty, makeCard, powerOf, roundsOf, weightOf, type Card, type RoundKind } from './cards.ts';

export const MAX_DIM = 6;

export interface Legality {
  ok: boolean;
  problems: string[];
}

/**
 * A hull: a rectangular grid of cards, column-major.
 *
 * `cells[x][y]` - `x` is the lane (a firing line), `y` is the row from back to
 * front: y = 0 is the stern, y = height - 1 is the bow. Two hulls duel lane
 * against lane, so the Hub lane of both hulls is brought to the same index
 * before combat (the old Qt `utils.cpp` align_ships()).
 */
export class Ship {
  name: string;
  cells: Card[][];

  constructor(name: string, cells: Card[][]) {
    this.name = name;
    this.cells = cells.map((column) => column.slice());
  }

  static empty(name: string, width: number, height: number): Ship {
    const cells: Card[][] = [];
    for (let x = 0; x < width; x++) {
      const column: Card[] = [];
      for (let y = 0; y < height; y++) column.push(makeCard('empty'));
      cells.push(column);
    }
    return new Ship(name, cells);
  }

  clone(name = this.name): Ship {
    return new Ship(name, this.cells);
  }

  get width(): number {
    return this.cells.length;
  }

  get height(): number {
    return this.cells[0]?.length ?? 0;
  }

  at(x: number, y: number): Card {
    return this.cells[x][y];
  }

  set(x: number, y: number, card: Card): void {
    this.cells[x][y] = card;
  }

  forEach(callback: (card: Card, x: number, y: number) => void): void {
    for (let x = 0; x < this.width; x++) {
      for (let y = 0; y < this.height; y++) callback(this.cells[x][y], x, y);
    }
  }

  /** The front row, which is the first thing an incoming round meets. */
  get frontRow(): number {
    return this.height - 1;
  }

  hub(): { x: number; y: number } | null {
    for (let x = 0; x < this.width; x++) {
      for (let y = 0; y < this.height; y++) {
        if (isHub(this.cells[x][y])) return { x, y };
      }
    }
    return null;
  }

  lanePower(x: number): number {
    if (x < 0 || x >= this.width) return 0;
    let total = 0;
    for (let y = 0; y < this.height; y++) total += powerOf(this.cells[x][y]);
    return total;
  }

  laneRounds(x: number): RoundKind[] {
    const found: RoundKind[] = [];
    if (x < 0 || x >= this.width) return found;
    for (let y = 0; y < this.height; y++) {
      for (const kind of roundsOf(this.cells[x][y])) {
        if (!found.includes(kind)) found.push(kind);
      }
    }
    return found;
  }

  /** Rank 3 Relays in a lane boost the energy that lane's Round-swallower captures. */
  laneRelayBonus(x: number): number {
    if (x < 0 || x >= this.width) return 0;
    let bonus = 0;
    for (let y = 0; y < this.height; y++) {
      const card = this.cells[x][y];
      if (card.kind === 'relay' && !card.flipped) bonus += card.rank - 1;
    }
    return bonus;
  }

  get totalPower(): number {
    let total = 0;
    for (let x = 0; x < this.width; x++) total += this.lanePower(x);
    return total;
  }

  get weight(): number {
    let total = 0;
    this.forEach((card) => {
      total += weightOf(card);
    });
    return total;
  }

  /** Overweight hulls cannot lift: the old Qt `Ship.cpp` update_weight_count(). */
  isLegal(): Legality {
    const problems: string[] = [];
    if (this.width === 0 || this.height === 0) problems.push('A hull needs at least one cell.');
    if (this.width > MAX_DIM || this.height > MAX_DIM) problems.push(`A hull may not exceed ${MAX_DIM} x ${MAX_DIM}.`);
    let hubs = 0;
    let parts = 0;
    this.forEach((card) => {
      if (isHub(card)) hubs++;
      if (!isEmpty(card)) parts++;
    });
    if (hubs === 0) problems.push('A hull needs exactly one Hub.');
    if (hubs > 1) problems.push(`A hull needs exactly one Hub, this one has ${hubs}.`);
    if (parts === 0) problems.push('A hull needs more than just a Hub.');
    const weight = this.weight;
    if (weight > 0) problems.push(`Too heavy for its thrusters: weight ${weight}, must be 0 or less.`);
    return { ok: problems.length === 0, problems };
  }

  /**
   * Deck list for the shipyard and the bot cards: kind -> how many, plus the
   * cheapest-rank-only weight of the hull.
   */
  manifest(): { kind: Card['kind']; count: number }[] {
    const counts = new Map<Card['kind'], number>();
    this.forEach((card) => {
      if (isEmpty(card)) return;
      counts.set(card.kind, (counts.get(card.kind) ?? 0) + 1);
    });
    return [...counts.entries()]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count);
  }

  addColumnFront(): void {
    this.cells.unshift(this.newColumn());
  }

  addColumnBack(): void {
    this.cells.push(this.newColumn());
  }

  addRowTop(): void {
    for (const column of this.cells) column.unshift(makeCard('empty'));
  }

  addRowBottom(): void {
    for (const column of this.cells) column.push(makeCard('empty'));
  }

  removeColumnFront(): void {
    if (this.width > 0) this.cells.shift();
  }

  removeColumnBack(): void {
    if (this.width > 0) this.cells.pop();
  }

  removeRowTop(): void {
    if (this.height > 0) for (const column of this.cells) column.shift();
  }

  removeRowBottom(): void {
    if (this.height > 0) for (const column of this.cells) column.pop();
  }

  /**
   * The C++ add_column_* pre-sized the column to the old height and then pushed
   * height more cells onto it, so every aligned hull had a column of nulls in it.
   * The column is exactly as tall as the hull now.
   */
  private newColumn(): Card[] {
    const column: Card[] = [];
    for (let y = 0; y < this.height; y++) column.push(makeCard('empty'));
    return column;
  }
}

/**
 * Bring both hulls to the same lane count with their Hub lanes on the same
 * index, padding on the stern side (the left, on screen). Matches the original
 * align_ships(), and also pads the wider hull so lane indexing is uniform.
 */
export function alignShips(a: Ship, b: Ship): [Ship, Ship] {
  const left = a.clone();
  const right = b.clone();
  const hubA = left.hub()?.x ?? 0;
  const hubB = right.hub()?.x ?? 0;
  const hubIndex = Math.max(hubA, hubB);

  for (let lane = hubA; lane < hubIndex; lane++) left.addColumnFront();
  for (let lane = hubB; lane < hubIndex; lane++) right.addColumnFront();
  while (left.width < right.width) left.addColumnBack();
  while (right.width < left.width) right.addColumnBack();
  return [left, right];
}

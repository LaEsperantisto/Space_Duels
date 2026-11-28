import { makeCard, type Card, type CardKind } from './cards.ts';
import { MAX_DIM, Ship } from './ship.ts';

/**
 * A hull as one short string, used for the bot roster and for saving hulls to
 * localStorage (and later for sharing decks in a match):
 *
 *   "3x3;R1,.,.;R2,H1,T1+3;R1,.,."
 *    ^dims  ^column 0        ^column 2
 *
 * Rows are listed stern -> bow, so the last row of a column is the bow.
 */
const KIND_CODE: Record<CardKind, string> = {
  hub: 'H',
  turret: 'T',
  thruster: 'R',
  wall: 'W',
  relay: 'L',
  swallower: 'S',
  mortar: 'M',
  lance: 'N',
  empty: '.',
};

const CODE_KIND = new Map<string, CardKind>(Object.entries(KIND_CODE).map(([kind, code]) => [code, kind as CardKind]));

export function encodeHull(ship: Ship): string {
  const columns = ship.cells.map((column) =>
    column
      .map((card) => {
        if (card.kind === 'empty') return '.';
        const code = KIND_CODE[card.kind];
        return card.level > 0 ? `${code}${card.rank}+${card.level}` : `${code}${card.rank}`;
      })
      .join(','),
  );
  return `${ship.width}x${ship.height};${columns.join(';')}`;
}

/** Returns null when the string is not a well-formed hull. */
export function decodeHull(text: string, name = 'Hull'): Ship | null {
  const parts = text.trim().split(';');
  if (parts.length < 2) return null;
  const dims = /^(\d+)x(\d+)$/.exec(parts[0] ?? '');
  if (!dims) return null;
  const width = Number(dims[1]);
  const height = Number(dims[2]);
  if (width < 1 || height < 1 || width > MAX_DIM || height > MAX_DIM) return null;
  const columns = parts.slice(1);
  if (columns.length !== width) return null;

  const cells: Card[][] = [];
  for (const column of columns) {
    const tokens = column.split(',');
    if (tokens.length !== height) return null;
    const built: Card[] = [];
    for (const token of tokens) {
      const match = /^([.A-Z])(\d+)?(?:\+(\d+))?$/.exec(token.trim());
      if (!match) return null;
      const kind = CODE_KIND.get(match[1] ?? '');
      if (!kind) return null;
      if (kind === 'empty') {
        built.push(makeCard('empty'));
        continue;
      }
      built.push(makeCard(kind, Number(match[2] ?? 1), Number(match[3] ?? 0)));
    }
    cells.push(built);
  }
  return new Ship(name, cells);
}

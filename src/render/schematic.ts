import { CARD_DEFS, powerOf, type CardKind } from '../game/cards.ts';
import type { Ship } from '../game/ship.ts';

const TINT: Record<CardKind, string> = {
  hub: '#b58a3f',
  turret: '#6f7b8c',
  thruster: '#4d5665',
  wall: '#5c6470',
  relay: '#3d6b78',
  swallower: '#3d7566',
  mortar: '#7a5a48',
  lance: '#48607a',
  empty: '#0d1424',
};

/**
 * Flat top-down drawing of a hull, used on the bot cards and in the shipyard:
 * cheaper than a WebGL preview each and always legible on a phone. The bow is
 * at the top, because that is the edge that meets the enemy.
 */
export function drawSchematic(canvas: HTMLCanvasElement, ship: Ship): void {
  const cell = 46;
  const pad = 14;
  const width = ship.width * cell + pad * 2;
  const height = ship.height * cell + pad * 2 + 14;
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  ctx.font = '10px ui-monospace, monospace';
  ctx.fillStyle = '#93a4c4';
  ctx.textAlign = 'center';
  ctx.fillText('bow', width / 2, 10);

  for (let y = ship.height - 1; y >= 0; y--) {
    const row = pad + (ship.height - 1 - y) * cell + 14;
    for (let x = 0; x < ship.width; x++) {
      const card = ship.at(x, y);
      const left = pad + x * cell;
      ctx.fillStyle = card.kind === 'empty' ? TINT.empty : TINT[card.kind];
      ctx.globalAlpha = card.flipped ? 0.35 : 1;
      ctx.fillRect(left + 2, row + 2, cell - 4, cell - 4);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = card.kind === 'hub' ? '#ffd88a' : 'rgba(150,180,220,0.25)';
      ctx.lineWidth = card.kind === 'hub' ? 2 : 1;
      ctx.strokeRect(left + 2, row + 2, cell - 4, cell - 4);

      if (card.kind === 'empty') continue;
      const def = CARD_DEFS[card.kind as Exclude<CardKind, 'empty'>];
      ctx.fillStyle = '#e8eefc';
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText(def.shortName, left + cell / 2, row + cell / 2 - 2);
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillStyle = card.flipped ? '#ff6a6a' : '#93a4c4';
      const tag = card.level > 0 ? `${card.rank}+${card.level}` : `${card.rank}`;
      ctx.fillText(`${tag} p${powerOf(card)}`, left + cell / 2, row + cell / 2 + 12);
    }
  }

  ctx.fillStyle = '#93a4c4';
  ctx.font = '10px ui-monospace, monospace';
  for (let x = 0; x < ship.width; x++) {
    ctx.fillText(`lane ${x + 1}`, pad + x * cell + cell / 2, height - 4);
  }
}

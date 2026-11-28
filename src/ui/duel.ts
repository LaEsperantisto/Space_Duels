import { sound } from '../game/audio.ts';
import { opponents } from '../game/bots.ts';
import type { DuelEvent, EnergyPool } from '../game/duel.ts';
import { duel } from '../game/duel.ts';
import { decodeHull } from '../game/hullCodec.ts';
import { ROUND_ORDER, ROUND_TYPES } from '../game/rounds.ts';
import { activeHull, hulls, markBeaten, save, setLastBot } from '../game/store.ts';
import { DuelView, supportsWebGL, type Selection } from '../render/scene.ts';
import { el } from './app.ts';

const SPEEDS = [1, 2, 4, 8];

/** The battle screen: the 3D board, transport controls, log and result overlay. */
export class Battle {
  private view: DuelView | null = null;
  private speedIndex = 1;
  private startPower: Record<'A' | 'B', number> = { A: 1, B: 1 };
  private energy: Record<'A' | 'B', EnergyPool> = { A: {}, B: {} };
  private wired = false;

  constructor(private canvas: HTMLCanvasElement) {}

  applyQuality(): void {
    const options = save().options;
    sound.enabled = options.sound;
    if (this.view) this.view.setQuality(options.quality, options.shadows);
  }

  start(botId: string, hullName: string, onExit: () => void, onRematch: (botId: string) => void): void {
    el('log').textContent = '';
    el('card-info').hidden = true;
    el('result').hidden = true;

    const entry = hulls().find((hull) => hull.name === hullName) ?? activeHull();
    const bot = opponents().find((opponent) => opponent.id === botId) ?? opponents()[0];
    if (!entry || !bot) return;
    const mine = decodeHull(entry.hull, entry.name);
    if (!mine) return;
    if (!supportsWebGL()) {
      this.unavailable(onExit);
      return;
    }

    el('hud-top').hidden = false;
    el('transport').hidden = false;

    setLastBot(botId);
    const result = duel(mine, bot.ship);
    this.startPower = { A: result.start.A.totalPower, B: result.start.B.totalPower };
    this.energy = { A: {}, B: {} };

    const view = this.view ?? new DuelView(this.canvas);
    this.view = view;
    this.applyQuality();
    this.wire(onExit);

    view.showMatch(result, {
      onSelect: (selection) => this.describe(selection),
      onEvent: (event) => this.track(event),
      onRound: (round) => {
        el('hud-round').textContent = round ? `Round ${round}` : 'Stand by';
      },
      onEnd: (winner, reason) => this.finish(winner, reason, botId, onRematch, onExit),
    });

    view.speed = SPEEDS[this.speedIndex];
    el<HTMLButtonElement>('ctl-speed').textContent = `${SPEEDS[this.speedIndex]}×`;
    this.paintSides();
    this.setPlaying(true);
  }

  /** A browser that refuses a 3D context cannot show the battlefield; say so plainly. */
  private unavailable(onExit: () => void): void {
    const overlay = el('result');
    overlay.textContent = '';
    const title = document.createElement('h2');
    title.textContent = 'No 3D in this browser';
    const why = document.createElement('p');
    why.textContent =
      'Space Duels draws the battlefield with WebGL, and this browser would not give the canvas a 3D context. Turn on hardware acceleration, or open the game in another browser.';
    const row = document.createElement('div');
    row.className = 'row';
    const back = document.createElement('button');
    back.className = 'btn primary';
    back.textContent = 'Back to the fleet';
    back.onclick = onExit;
    row.append(back);
    overlay.append(title, why, row);
    overlay.hidden = false;
    el('hud-top').hidden = true;
    el('transport').hidden = true;
    el('hud-round').textContent = 'No battlefield';
  }

  private wire(onExit: () => void): void {
    if (this.wired) return;
    this.wired = true;

    el<HTMLButtonElement>('ctl-play').onclick = () => this.setPlaying(!this.view?.isPlaying);
    el<HTMLButtonElement>('ctl-step').onclick = () => this.view?.step();
    el<HTMLButtonElement>('ctl-start').onclick = () => {
      this.view?.restart();
      this.energy = { A: {}, B: {} };
      el('log').textContent = '';
      el('result').hidden = true;
      this.paintSides();
      this.setPlaying(true);
    };
    el<HTMLButtonElement>('ctl-speed').onclick = () => {
      this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
      if (this.view) this.view.speed = SPEEDS[this.speedIndex];
      el<HTMLButtonElement>('ctl-speed').textContent = `${SPEEDS[this.speedIndex]}×`;
    };
    el<HTMLButtonElement>('ctl-turn').onclick = () => this.view?.turnAround();
    el<HTMLButtonElement>('ctl-log').onclick = () => {
      el('log').hidden = !el('log').hidden;
    };
    el<HTMLButtonElement>('ctl-exit').onclick = onExit;
  }

  private setPlaying(playing: boolean): void {
    const view = this.view;
    if (!view) return;
    if (playing) view.play();
    else view.pause();
    el<HTMLButtonElement>('ctl-play').textContent = view.isPlaying ? '❙❙' : '▶';
  }

  private paintSides(): void {
    const view = this.view;
    if (!view) return;
    for (const side of ['A', 'B'] as const) {
      const box = el(`hud-${side.toLowerCase()}`);
      const power = view.boardPower(side);
      const pct = Math.max(0, Math.round((100 * power) / Math.max(1, this.startPower[side])));
      const pips = ROUND_ORDER.map((kind) => {
        const type = ROUND_TYPES[kind];
        const value = this.energy[side][kind] ?? 0;
        return `<span style="color:#${type.color.toString(16).padStart(6, '0')}">${type.name[0]} ${value}</span>`;
      }).join('');
      box.innerHTML =
        `<b>${view.hullName(side)}</b>` +
        `<span>power ${power}</span>` +
        `<div class="bar"><i style="width:${pct}%"></i></div>` +
        `<div class="energy">${pips}</div>`;
    }
  }

  private track(event: DuelEvent): void {
    if (event.t === 'lane') return;

    const log = el('log');
    const line = document.createElement('p');
    line.className = event.t;
    line.textContent = event.text;
    log.append(line);
    log.scrollTop = log.scrollHeight;

    if (event.t === 'energy') this.energy[event.side][event.kind] = event.total;
    if (event.t === 'repair') {
      const pool = this.energy[event.side][event.kind];
      if (pool !== undefined) this.energy[event.side][event.kind] = Math.max(0, pool - event.cost);
    }
    if (event.t === 'flip' || event.t === 'clear' || event.t === 'repair' || event.t === 'energy') this.paintSides();
  }

  private describe(selection: Selection | null): void {
    const box = el('card-info');
    const view = this.view;
    if (!selection || !view) {
      box.hidden = true;
      return;
    }
    const described = view.describeSelection(selection);
    box.hidden = false;
    box.innerHTML = `<b>${described.title}</b> &middot; ${described.details}<br>${described.description}`;
  }

  private finish(
    winner: 'A' | 'B' | 'draw',
    reason: string,
    botId: string,
    onRematch: (botId: string) => void,
    onExit: () => void,
  ): void {
    if (winner === 'A') markBeaten(botId);

    const overlay = el('result');
    overlay.textContent = '';
    const title = document.createElement('h2');
    title.textContent = winner === 'A' ? 'Victory' : winner === 'B' ? 'Defeat' : 'Draw';
    const why = document.createElement('p');
    why.textContent = reason;
    const row = document.createElement('div');
    row.className = 'row';
    const again = document.createElement('button');
    again.className = 'btn primary';
    again.textContent = 'Fight again';
    again.onclick = () => onRematch(botId);
    const back = document.createElement('button');
    back.className = 'btn';
    back.textContent = 'Back to the fleet';
    back.onclick = onExit;
    row.append(again, back);
    overlay.append(title, why, row);
    overlay.hidden = false;
    if (save().options.autoRotate) this.view?.turnAround();
  }

  dispose(): void {
    this.view?.dispose();
    this.view = null;
  }
}

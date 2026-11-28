import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { sound } from '../game/audio.ts';
import type { Card, RoundKind } from '../game/cards.ts';
import { cardDescription, cardDetails, cardLabel } from '../game/cards.ts';
import type { DuelEvent, DuelResult, Side } from '../game/duel.ts';
import { ROUND_TYPES } from '../game/rounds.ts';
import type { Ship } from '../game/ship.ts';
import { Effects } from './effects.ts';
import { deckMaterial, moduleModel } from './models.ts';
import { nebulaTexture, starSprite } from './textures.ts';

export const CELL = 1.18;
const GAP = 6.5;

export interface CellRef {
  side: Side;
  x: number;
  y: number;
}

export interface Selection extends CellRef {
  card: Card;
}

export interface ViewCallbacks {
  onSelect?: (selection: Selection | null) => void;
  onEvent?: (event: DuelEvent) => void;
  onRound?: (round: number) => void;
  onEnd?: (winner: Side | 'draw', reason: string) => void;
}

interface ModuleRef {
  group: THREE.Group;
  spin?: THREE.Object3D;
  glow?: THREE.Mesh;
  phase: number;
}

/** True when this browser can give a canvas a 3D context at all. */
export function supportsWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * The battlefield: two hulls bow to bow, lane against lane. The duel produced by
 * the rules engine is replayed here as animation - this layer decides nothing
 * about the fight, it only shows what the engine decided.
 */
export class DuelView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock = new THREE.Clock();
  private effects: Effects;
  private ray = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private hulls: Record<Side, THREE.Group> = { A: new THREE.Group(), B: new THREE.Group() };
  private modules = new Map<string, ModuleRef>();
  private laneMarks = new Map<string, THREE.Mesh>();

  private pristine: Record<Side, Ship> | null = null;
  private board: Record<Side, Ship> | null = null;
  private events: DuelEvent[] = [];
  private cursor = 0;
  private playing = false;
  private finished = true;
  private animTime = 0;
  private animTotal = 0;
  private lowQuality = false;
  private raf = 0;
  private callbacks: ViewCallbacks = {};

  speed = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 900);
    this.camera.position.set(0, 9, 16);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 70;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0.6, 0);

    this.effects = new Effects(this.scene);
    this.buildWorld();
    this.scene.add(this.hulls.A, this.hulls.B);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('resize', this.resize);
    this.resize();
    this.loop();
  }

  // ------------------------------------------------------------------ world

  private buildWorld(): void {
    this.scene.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(300, 32, 20),
        new THREE.MeshBasicMaterial({ map: nebulaTexture(), side: THREE.BackSide, depthWrite: false }),
      ),
    );

    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 120 + Math.random() * 120;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.6;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    this.scene.add(
      new THREE.Points(
        new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)),
        new THREE.PointsMaterial({ size: 1.6, map: starSprite(), transparent: true, depthWrite: false }),
      ),
    );

    this.scene.add(new THREE.HemisphereLight(0x9fb8ff, 0x0a0f1a, 0.9));
    const key = new THREE.DirectionalLight(0xfff2df, 2.1);
    key.position.set(14, 22, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 80;
    key.shadow.camera.left = -20;
    key.shadow.camera.right = 20;
    key.shadow.camera.top = 20;
    key.shadow.camera.bottom = -20;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x64b8ff, 1.1);
    rim.position.set(-12, 6, -14);
    this.scene.add(rim);
  }

  setQuality(quality: 'auto' | 'high' | 'low', shadows: boolean): void {
    const coarse = quality === 'low' || (quality === 'auto' && window.innerWidth < 720);
    this.lowQuality = coarse;
    this.renderer.setPixelRatio(coarse ? 1 : Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = shadows && !coarse;
    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) object.castShadow = shadows && !coarse;
    });
  }

  // ------------------------------------------------------------------ hulls

  showMatch(result: DuelResult, callbacks: ViewCallbacks = {}): void {
    this.callbacks = callbacks;
    this.pristine = { A: result.start.A, B: result.start.B };
    this.events = result.events;
    this.resetBoard();
    this.fitCamera();
    this.cursor = 0;
    this.finished = false;
    this.playing = false;
    this.animTime = 0;
    this.animTotal = 0;
  }

  restart(): void {
    this.effects.clear();
    this.resetBoard();
    this.cursor = 0;
    this.finished = false;
    this.playing = false;
    this.callbacks.onRound?.(0);
  }

  private resetBoard(): void {
    if (!this.pristine) return;
    for (const side of ['A', 'B'] as Side[]) this.hulls[side].clear();
    this.modules.clear();
    this.laneMarks.clear();
    this.board = { A: this.pristine.A.clone(), B: this.pristine.B.clone() };
    this.buildHull(this.board.A, 'A');
    this.buildHull(this.board.B, 'B');
  }

  boardPower(side: Side): number {
    return this.board?.[side].totalPower ?? 0;
  }

  hullName(side: Side): string {
    return this.pristine?.[side].name ?? '';
  }

  private laneCentre(ship: Ship): number {
    return (ship.width - 1) / 2;
  }

  private bowZ(side: Side): number {
    return side === 'A' ? GAP / 2 : -GAP / 2;
  }

  private cellAt(side: Side, x: number, y: number): THREE.Vector3 {
    const ship = this.board?.[side];
    if (!ship) return new THREE.Vector3();
    const sign = side === 'A' ? -1 : 1;
    return new THREE.Vector3((x - this.laneCentre(ship)) * CELL, 0.5, this.bowZ(side) + sign * (ship.height - 1 - y) * CELL);
  }

  private buildHull(ship: Ship, side: Side): void {
    const group = this.hulls[side];
    const depth = ship.height * CELL;
    const spineMat = deckMaterial();

    for (let x = 0; x < ship.width; x++) {
      const spine = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.72, 0.12, depth), spineMat);
      spine.position.set((x - this.laneCentre(ship)) * CELL, -0.14, this.bowZ(side) + (side === 'A' ? -1 : 1) * (depth - CELL) / 2);
      spine.receiveShadow = true;
      group.add(spine);
    }

    const box = new THREE.Box3();
    box.min.set(-ship.width * CELL, -1, -depth);
    box.max.set(ship.width * CELL, 2, depth);
    const outline = new THREE.Box3Helper(box, new THREE.Color(side === 'A' ? 0x3f6f8f : 0x8f5f3f));
    outline.position.set(0, 0, this.bowZ(side) + (side === 'A' ? -depth / 2 : depth / 2));
    group.add(outline);

    for (let x = 0; x < ship.width; x++) {
      const mark = new THREE.Mesh(
        new THREE.RingGeometry(CELL * 0.34, CELL * 0.44, 20),
        new THREE.MeshBasicMaterial({ color: side === 'A' ? 0x6fd3ff : 0xffa26a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set((x - this.laneCentre(ship)) * CELL, 0.04, this.bowZ(side) + (side === 'A' ? -0.3 : 0.3));
      group.add(mark);
      this.laneMarks.set(`${side}:${x}`, mark);
    }

    for (let x = 0; x < ship.width; x++) {
      for (let y = 0; y < ship.height; y++) this.placeModule(side, x, y, ship.at(x, y));
    }

    group.add(this.nameLabel(ship.name, side, depth));
  }

  private nameLabel(text: string, side: Side, depth: number): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = 'bold 56px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = side === 'A' ? '#9fe4ff' : '#ffb98a';
      ctx.fillText(text.toUpperCase(), 256, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    // A's label sits low near its own stern, B's high above the far hull: at one height the two
    // sprites stack on screen and read as one word. Portrait screens are narrow, so shrink them.
    const portrait = this.canvas.clientWidth < this.canvas.clientHeight;
    sprite.scale.set(portrait ? 3.2 : 4.4, portrait ? 0.8 : 1.1, 1);
    sprite.position.set(
      0,
      side === 'A' ? (portrait ? 0.7 : 1.05) : portrait ? 3.6 : 2.75,
      this.bowZ(side) + (side === 'A' ? -depth : depth),
    );
    return sprite;
  }

  private placeModule(side: Side, x: number, y: number, card: Card): void {
    const key = `${side}:${x}:${y}`;
    const existing = this.modules.get(key);
    if (existing) {
      this.hulls[side].remove(existing.group);
      this.modules.delete(key);
    }
    if (card.kind === 'empty') return;

    const group = moduleModel(card);
    group.position.copy(this.cellAt(side, x, y)).setY(0);
    group.rotation.y = side === 'A' ? Math.PI : 0;
    group.userData.cell = { side, x, y } satisfies CellRef;

    let spin: THREE.Object3D | undefined;
    let glow: THREE.Mesh | undefined;
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = !this.lowQuality;
        object.receiveShadow = !this.lowQuality;
      }
      const data = object.userData as { spin?: THREE.Object3D; glow?: THREE.Mesh };
      if (data.spin) spin = data.spin;
      if (data.glow) glow = data.glow;
    });

    this.hulls[side].add(group);
    this.modules.set(key, { group, spin, glow, phase: (x + y) * 0.7 });
  }

  // ---------------------------------------------------------------- camera

  fitCamera(): void {
    const box = new THREE.Box3();
    for (const side of ['A', 'B'] as Side[]) box.expandByObject(this.hulls[side]);
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 10);
    const portrait = this.canvas.clientWidth < this.canvas.clientHeight;
    // Straight down the lane axis the far hull hides behind the near one, so the camera sits off
    // to the side as well as above: both decks stay in their own band of the screen.
    const lateral = span * (portrait ? 0.55 : 0.62);
    const height = span * (portrait ? 1.1 : 0.8);
    const back = span * (portrait ? 1.25 : 0.72);
    this.camera.position.set(lateral, height, back);
    this.controls.target.set(0, 0.5, 0);
    this.controls.update();
  }

  turnAround(): void {
    const angle = Math.atan2(this.camera.position.x, this.camera.position.z) + Math.PI;
    const radius = Math.hypot(this.camera.position.x, this.camera.position.z);
    this.camera.position.set(Math.sin(angle) * radius, this.camera.position.y, Math.cos(angle) * radius);
    this.controls.update();
  }

  // -------------------------------------------------------------- playback

  play(): void {
    if (!this.finished) this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  step(): void {
    if (this.finished) return;
    this.playing = false;
    this.runNext();
  }

  private runNext(): void {
    if (this.cursor >= this.events.length) {
      this.finished = true;
      this.playing = false;
      return;
    }
    const event = this.events[this.cursor++];
    this.callbacks.onEvent?.(event);
    if (event.t === 'round') this.callbacks.onRound?.(event.index);
    if (event.t === 'end') {
      this.callbacks.onEnd?.(event.winner, event.reason);
      if (event.winner === 'A') sound.win();
      else if (event.winner === 'B') sound.lose();
      else sound.resist();
    }
    this.animate(event);
    this.animTotal = this.durationOf(event);
    this.animTime = 0;
  }

  private durationOf(event: DuelEvent): number {
    switch (event.t) {
      case 'round':
        return 0.5;
      case 'lane':
        return 0.09;
      case 'shot':
        return 0.45;
      case 'flip':
        return 0.3;
      case 'clear':
        return 0.24;
      case 'resist':
        return 0.15;
      case 'energy':
        return 0.26;
      case 'repair':
        return 0.42;
      case 'end':
        return 0.5;
    }
  }

  private animate(event: DuelEvent): void {
    if (!this.board) return;
    const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');

    switch (event.t) {
      case 'lane':
        this.markLane('A', event.lane, event.winner === 'A');
        this.markLane('B', event.lane, event.winner === 'B');
        return;
      case 'shot': {
        const shooter = this.board[event.side];
        const from = this.cellAt(event.side, event.lane, shooter.height - 1).setY(0.9);
        const target = event.hit ?? { x: event.lane, y: 0 };
        const to = this.cellAt(other(event.side), target.x, target.y);
        const color = ROUND_TYPES[event.kind].color;
        this.effects.tracer(from, to, color);
        if (event.hit) this.effects.flash(to, color);
        sound.shot(event.kind);
        return;
      }
      case 'flip':
        this.board[event.side].set(event.x, event.y, event.card);
        this.placeModule(event.side, event.x, event.y, event.card);
        this.effects.burst(this.cellAt(event.side, event.x, event.y), 0xff7a3a);
        sound.flip();
        return;
      case 'clear': {
        this.board[event.side].set(event.x, event.y, { kind: 'empty', rank: 0, level: 0, flipped: false });
        const key = `${event.side}:${event.x}:${event.y}`;
        const ref = this.modules.get(key);
        if (ref) {
          this.hulls[event.side].remove(ref.group);
          this.modules.delete(key);
        }
        this.effects.burst(this.cellAt(event.side, event.x, event.y), 0x9fb0c4);
        sound.flip();
        return;
      }
      case 'resist':
        this.effects.shield(this.cellAt(event.side, event.x, event.y));
        sound.resist();
        return;
      case 'energy':
        this.effects.ring(this.cellAt(event.side, event.x, event.y), ROUND_TYPES[event.kind as RoundKind].color);
        sound.energy();
        return;
      case 'repair':
        this.board[event.side].set(event.x, event.y, event.card);
        this.placeModule(event.side, event.x, event.y, event.card);
        this.effects.ring(this.cellAt(event.side, event.x, event.y));
        sound.repair();
        return;
      default:
        return;
    }
  }

  private markLane(side: Side, lane: number, on: boolean): void {
    const mark = this.laneMarks.get(`${side}:${lane}`);
    if (!mark) return;
    (mark.material as THREE.MeshBasicMaterial).opacity = on ? 0.55 : 0;
  }

  private update(dt: number): void {
    if (!this.playing || this.finished) return;
    this.animTime += dt * this.speed;
    while (this.playing && this.animTime >= this.animTotal) {
      this.animTime -= this.animTotal;
      this.runNext();
      if (this.finished) return;
    }
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.update(dt);
    this.effects.update(dt);

    const time = this.clock.elapsedTime;
    for (const [, ref] of this.modules) {
      ref.spin?.rotateZ(dt * 0.9);
      if (ref.glow) {
        const material = ref.glow.material as THREE.MeshStandardMaterial;
        material.emissiveIntensity = 0.8 + Math.sin(time * 2.6 + ref.phase) * 0.4;
      }
    }
    for (const [, mark] of this.laneMarks) {
      const material = mark.material as THREE.MeshBasicMaterial;
      if (material.opacity > 0) material.opacity = 0.35 + Math.sin(time * 6) * 0.18;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  // ----------------------------------------------------------------- input

  private onPointerDown = (event: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
    for (const hit of this.ray.intersectObjects([this.hulls.A, this.hulls.B], true)) {
      let node: THREE.Object3D | null = hit.object;
      while (node && !node.userData.cell) node = node.parent;
      const cell = node?.userData.cell as CellRef | undefined;
      const card = cell ? this.board?.[cell.side]?.at(cell.x, cell.y) : undefined;
      if (cell && card) {
        this.callbacks.onSelect?.({ ...cell, card });
        return;
      }
    }
    this.callbacks.onSelect?.(null);
  };

  // ---------------------------------------------------------------- layout

  resize = (): void => {
    // Measured from the slot, never from the canvas: a canvas sized in pixels feeds its own
    // intrinsic aspect ratio back into a percentage height, which then grows the page.
    const slot = this.canvas.parentElement?.getBoundingClientRect();
    const width = Math.max(1, Math.round(slot?.width ?? window.innerWidth));
    const height = Math.max(1, Math.round(slot?.height ?? window.innerHeight));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('resize', this.resize);
    this.controls.dispose();
    this.renderer.dispose();
  }

  describeSelection(selection: Selection): { title: string; details: string; description: string } {
    return {
      title: cardLabel(selection.card) || 'Empty cell',
      details: cardDetails(selection.card),
      description: cardDescription(selection.card),
    };
  }
}

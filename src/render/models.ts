import * as THREE from 'three';

import type { Card, CardKind } from '../game/cards.ts';
import { CARD_DEFS } from '../game/cards.ts';
import { debrisTexture, deckTexture, panelTexture } from './textures.ts';

/**
 * Procedural models. Every card kind is built from primitives here; swap a real
 * glTF in later by calling registerModel(kind, factory) at startup - nothing
 * else in the renderer changes.
 */
export type ModelFactory = (card: Card) => THREE.Group;

const TINTS: Record<Exclude<CardKind, 'empty'>, { base: string; edge: string; metal: number; rough: number }> = {
  hub: { base: '#b58a3f', edge: '#ffd88a', metal: 0.55, rough: 0.42 },
  turret: { base: '#6f7b8c', edge: '#cfe0f5', metal: 0.85, rough: 0.34 },
  thruster: { base: '#4d5665', edge: '#7fd3ff', metal: 0.8, rough: 0.4 },
  wall: { base: '#5c6470', edge: '#9fb0c4', metal: 0.6, rough: 0.62 },
  relay: { base: '#3d6b78', edge: '#7fe6ff', metal: 0.7, rough: 0.35 },
  swallower: { base: '#3d7566', edge: '#8ff0c8', metal: 0.65, rough: 0.4 },
  mortar: { base: '#7a5a48', edge: '#ffb27f', metal: 0.7, rough: 0.45 },
  lance: { base: '#48607a', edge: '#9fe0ff', metal: 0.75, rough: 0.3 },
};

const materials = new Map<string, THREE.MeshStandardMaterial>();

function material(key: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const hit = materials.get(key);
  if (hit) return hit;
  const created = make();
  materials.set(key, created);
  return created;
}

function hullMaterial(kind: Exclude<CardKind, 'empty'>, rank: number, glyph: string): THREE.MeshStandardMaterial {
  const tint = TINTS[kind];
  return material(`hull:${kind}:${rank}`, () =>
    new THREE.MeshStandardMaterial({
      map: panelTexture({ key: `panel:${kind}:${rank}`, base: tint.base, edge: tint.edge, glyph, rank, seed: kind.length * 977 + rank * 31 }),
      metalness: tint.metal,
      roughness: tint.rough,
    }),
  );
}

function debrisMaterial(seed: number): THREE.MeshStandardMaterial {
  return material(`debris:${seed % 3}`, () =>
    new THREE.MeshStandardMaterial({
      map: debrisTexture(`debris:${seed % 3}`, 31 + seed),
      metalness: 0.35,
      roughness: 0.9,
    }),
  );
}

function trimMaterial(edge: string, emissive = 0.0): THREE.MeshStandardMaterial {
  return material(`trim:${edge}:${emissive}`, () =>
    new THREE.MeshStandardMaterial({
      color: edge,
      metalness: 0.7,
      roughness: 0.3,
      emissive: new THREE.Color(edge),
      emissiveIntensity: emissive,
    }),
  );
}

export function deckMaterial(): THREE.MeshStandardMaterial {
  return material('deck', () =>
    new THREE.MeshStandardMaterial({ map: deckTexture(), metalness: 0.65, roughness: 0.72 }),
  );
}

function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(geometry, mat);
}

const PLATE = new THREE.BoxGeometry(0.94, 0.16, 0.94);

function basePlate(kind: Exclude<CardKind, 'empty'>, rank: number, glyph: string): THREE.Mesh {
  return mesh(PLATE, hullMaterial(kind, rank, glyph));
}

// ---------------------------------------------------------------- primitives

const CYL = new THREE.CylinderGeometry(0.18, 0.2, 0.62, 14);
const BARREL = new THREE.CylinderGeometry(0.07, 0.08, 0.78, 12);
const DRUM = new THREE.SphereGeometry(0.16, 14, 10);
const NOZZLE = new THREE.CylinderGeometry(0.1, 0.26, 0.42, 16, 1, true);
const GLOW = new THREE.CircleGeometry(0.22, 16);
const STRUT = new THREE.BoxGeometry(0.08, 0.34, 0.08);
const PLATE_TALL = new THREE.BoxGeometry(0.86, 0.44, 0.5);
const RIDGE = new THREE.BoxGeometry(0.9, 0.1, 0.16);
const PYLON = new THREE.CylinderGeometry(0.06, 0.1, 0.5, 10);
const RING = new THREE.TorusGeometry(0.2, 0.035, 8, 22);
const DISH = new THREE.SphereGeometry(0.34, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42);
const SPIKE = new THREE.ConeGeometry(0.05, 0.34, 8);
const MORTAR_TUBE = new THREE.CylinderGeometry(0.2, 0.22, 0.52, 16, 1, true);
const SHELL = new THREE.ConeGeometry(0.09, 0.22, 10);
const CRYSTAL = new THREE.OctahedronGeometry(0.24);
const DOME = new THREE.SphereGeometry(0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
const HUB_CORE = new THREE.IcosahedronGeometry(0.16, 1);

const registry: Partial<Record<CardKind, ModelFactory>> = {
  hub: (card) => {
    const group = new THREE.Group();
    const trim = trimMaterial(TINTS.hub.edge, 0.35);
    const dome = mesh(DOME, hullMaterial('hub', card.rank, 'H'));
    dome.position.y = 0.08;
    group.add(dome);
    const core = mesh(HUB_CORE, trim);
    core.position.y = 0.3;
    group.add(core);
    const ring = mesh(RING, trim);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.22;
    ring.scale.setScalar(1.15);
    group.add(ring);
    group.userData.spin = ring;
    for (let i = 0; i < card.rank; i++) {
      const fin = mesh(STRUT, trim);
      const angle = (i / card.rank) * Math.PI * 2;
      fin.position.set(Math.cos(angle) * 0.3, 0.16, Math.sin(angle) * 0.3);
      fin.rotation.y = -angle;
      group.add(fin);
    }
    return group;
  },

  turret: (card) => {
    const group = new THREE.Group();
    const trim = trimMaterial(TINTS.turret.edge);
    const mount = mesh(CYL, hullMaterial('turret', card.rank, 'T'));
    mount.position.y = 0.36;
    group.add(mount);
    const head = new THREE.Group();
    head.position.y = 0.6;
    head.rotation.x = -0.42 - card.level * 0.05;
    const barrel = mesh(BARREL, trim);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.34;
    head.add(barrel);
    const drum = mesh(DRUM, hullMaterial('turret', card.rank, 'T'));
    drum.position.set(-0.18, 0.02, -0.02);
    head.add(drum);
    group.add(head);
    group.userData.aim = head;
    for (let i = 0; i < Math.min(3, card.level); i++) {
      const brace = mesh(STRUT, trim);
      brace.position.set(0.14 - i * 0.14, 0.2, 0.1);
      group.add(brace);
    }
    return group;
  },

  thruster: (card) => {
    const group = new THREE.Group();
    const glow = trimMaterial(TINTS.thruster.edge, 1.4);
    const body = mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.34, 16), hullMaterial('thruster', card.rank, 'R'));
    body.position.y = 0.24;
    group.add(body);
    const nozzle = mesh(NOZZLE, hullMaterial('thruster', card.rank, 'R'));
    nozzle.position.y = -0.08;
    group.add(nozzle);
    const flame = mesh(GLOW, glow);
    flame.rotation.x = -Math.PI / 2;
    flame.position.y = -0.28;
    group.add(flame);
    group.userData.glow = flame;
    for (let i = 0; i < 2 + card.rank; i++) {
      const strut = mesh(STRUT, trimMaterial(TINTS.thruster.base));
      const angle = (i / (2 + card.rank)) * Math.PI * 2;
      strut.position.set(Math.cos(angle) * 0.3, 0.24, Math.sin(angle) * 0.3);
      group.add(strut);
    }
    return group;
  },

  wall: (card) => {
    const group = new THREE.Group();
    const body = mesh(PLATE_TALL, hullMaterial('wall', card.rank, 'W'));
    body.position.y = 0.3;
    group.add(body);
    for (let i = 0; i < card.rank; i++) {
      const ridge = mesh(RIDGE, trimMaterial(TINTS.wall.edge));
      ridge.position.set(0, 0.16 + i * 0.14, 0.28);
      group.add(ridge);
    }
    return group;
  },

  relay: (card) => {
    const group = new THREE.Group();
    const glow = trimMaterial(TINTS.relay.edge, 1.1);
    const pylon = mesh(PYLON, hullMaterial('relay', card.rank, 'L'));
    pylon.position.y = 0.32;
    group.add(pylon);
    const emitter = mesh(new THREE.SphereGeometry(0.12 + card.rank * 0.03, 14, 10), glow);
    emitter.position.y = 0.62;
    group.add(emitter);
    group.userData.glow = emitter;
    const ring = mesh(RING, glow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.44;
    group.add(ring);
    group.userData.spin = ring;
    return group;
  },

  swallower: (card) => {
    const group = new THREE.Group();
    const glow = trimMaterial(TINTS.swallower.edge, 0.9);
    const dish = mesh(DISH, hullMaterial('swallower', card.rank, 'S'));
    dish.rotation.x = Math.PI;
    dish.position.y = 0.5;
    group.add(dish);
    const spike = mesh(SPIKE, glow);
    spike.position.y = 0.6;
    group.add(spike);
    group.userData.glow = spike;
    const stem = mesh(PYLON, hullMaterial('swallower', card.rank, 'S'));
    stem.position.y = 0.28;
    group.add(stem);
    return group;
  },

  mortar: (card) => {
    const group = new THREE.Group();
    const trim = trimMaterial(TINTS.mortar.edge);
    const tube = mesh(MORTAR_TUBE, hullMaterial('mortar', card.rank, 'M'));
    tube.position.y = 0.5;
    tube.rotation.x = -0.55;
    group.add(tube);
    group.userData.aim = tube;
    for (let i = 0; i < card.rank; i++) {
      const shell = mesh(SHELL, trim);
      shell.position.set(-0.26 + i * 0.24, 0.2, -0.26);
      group.add(shell);
    }
    return group;
  },

  lance: (card) => {
    const group = new THREE.Group();
    const glow = trimMaterial(TINTS.lance.edge, 1.6);
    const body = mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.4, 12), hullMaterial('lance', card.rank, 'N'));
    body.position.y = 0.28;
    group.add(body);
    const crystal = mesh(CRYSTAL, glow);
    crystal.position.y = 0.62;
    crystal.scale.set(1, 1.5 + card.level * 0.12, 1);
    group.add(crystal);
    group.userData.glow = crystal;
    const focus = mesh(RING, trimMaterial(TINTS.lance.base));
    focus.rotation.x = Math.PI / 2;
    focus.position.y = 0.46;
    group.add(focus);
    group.userData.spin = focus;
    return group;
  },

  empty: () => new THREE.Group(),
};

export function registerModel(kind: CardKind, factory: ModelFactory): void {
  registry[kind] = factory;
}

/** Wreckage shown in place of a Flipped card. */
function debrisModel(card: Card): THREE.Group {
  const group = new THREE.Group();
  const mat = debrisMaterial(card.rank + card.kind.length);
  const rand = (n: number) => ((Math.sin(card.rank * 12.9898 + card.kind.length * 78.233 + n * 43.1234) * 43758.5453) % 1 + 1) % 1;
  for (let i = 0; i < 3; i++) {
    const shard = mesh(new THREE.BoxGeometry(0.3 + rand(i) * 0.3, 0.08 + rand(i + 5) * 0.14, 0.24 + rand(i + 9) * 0.3), mat);
    shard.position.set((rand(i + 2) - 0.5) * 0.5, 0.12 + i * 0.1, (rand(i + 4) - 0.5) * 0.5);
    shard.rotation.set(rand(i + 6) * 0.8 - 0.4, rand(i + 7) * 2, rand(i + 8) * 0.8 - 0.4);
    group.add(shard);
  }
  const ember = mesh(new THREE.SphereGeometry(0.09, 10, 8), trimMaterial('#ff7a3a', 2.2));
  ember.position.y = 0.2;
  group.add(ember);
  group.userData.glow = ember;
  return group;
}

/**
 * The full module: a deck plate plus the kind's model, or wreckage when the
 * card is Flipped. `userData.card` is kept in step by the scene when the duel
 * events change the board.
 */
export function moduleModel(card: Card): THREE.Group {
  const group = new THREE.Group();
  if (card.kind !== 'empty') {
    group.add(basePlate(card.kind, card.rank, CARD_DEFS[card.kind].shortName[0] ?? '?'));
  }
  const factory = registry[card.kind] ?? registry.empty;
  if (factory && !card.flipped) group.add(factory(card));
  if (card.flipped && card.kind !== 'empty') {
    const wreck = debrisModel(card);
    wreck.position.y = 0.1;
    group.add(wreck);
  }
  group.userData.card = card;
  return group;
}

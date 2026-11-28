import { decodeHull } from './hullCodec.ts';
import type { Ship } from './ship.ts';

/**
 * The bot roster. Hulls 0-5 are the six ships of the old Qt `bots.cpp`, kept
 * cell for cell; 6-7 exercise the Explosive and Energy rounds the original had
 * no weapon for. Row order in each string is stern -> bow.
 */
export interface Bot {
  id: string;
  name: string;
  tier: number;
  tagline: string;
  hull: string;
}

export interface Opponent extends Bot {
  ship: Ship;
}

export const BOTS: Bot[] = [
  {
    id: 'skiff',
    name: 'Skiff',
    tier: 1,
    tagline: 'A Hub with one thruster and no intentions.',
    hull: '1x2;R1,H1',
  },
  {
    id: 'shuttle',
    name: 'Shuttle',
    tier: 1,
    tagline: 'One lane, one turret, one idea.',
    hull: '1x3;R1,H1,T1+1',
  },
  {
    id: 'sloop',
    name: 'Sloop',
    tier: 2,
    tagline: 'Three lanes, but only the middle one is armed.',
    hull: '3x3;R1,.,.;R2,H1,T1+3;R1,.,.',
  },
  {
    id: 'corvette',
    name: 'Corvette',
    tier: 3,
    tagline: 'Everything one rank better than yours.',
    hull: '3x3;R2,.,.;R2,H2,T2+3;R2,.,.',
  },
  {
    id: 'frigate',
    name: 'Frigate',
    tier: 4,
    tagline: 'Three lanes of fire, a Wall in front of the Hub.',
    hull: '3x4;R2,T1+5,.,.;R3,H2,T2+5,W1;R2,T1+5,.,.',
  },
  {
    id: 'dreadnought',
    name: 'Dreadnought',
    tier: 5,
    tagline: 'Rank 3 turrets and a Round-swallower to pay for the damage.',
    hull: '3x5;R2,T2+5,T1+3,W1,.;R3,H2,L1,T3+5,S1;R2,T2+5,T1+3,W1,.',
  },
  {
    id: 'bombard',
    name: 'Bombard',
    tier: 6,
    tagline: 'Explosive shells that land in lanes you did not defend.',
    hull: '3x4;R3,M2+3,.,.;R3,H3,M3+3,W1;R3,M2+3,.,.',
  },
  {
    id: 'lance-cruiser',
    name: 'Lance Cruiser',
    tier: 7,
    tagline: 'Energy beams that keep burning through the second card.',
    hull: '3x5;R3,N2+4,L2,.,.;R3,H3,L3,N3+4,W1;R3,N2+4,S1,.,.',
  },
];

/** The hull a new player starts with, before they have built anything. */
export const STARTER_HULL = '3x3;R2,T1+1,.;R2,H1,.;R2,T1+1,.';

export function opponents(): Opponent[] {
  return BOTS.map((bot) => {
    const ship = decodeHull(bot.hull, bot.name);
    if (!ship) throw new Error(`Bot ${bot.id} has a malformed hull: ${bot.hull}`);
    return { ...bot, ship };
  });
}

export function starterShip(): Ship {
  const ship = decodeHull(STARTER_HULL, 'Racer');
  if (!ship) throw new Error('The starter hull is malformed');
  return ship;
}

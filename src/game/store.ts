import { STARTER_HULL } from './bots.ts';

const KEY = 'space-duels.v1';

export interface Options {
  quality: 'auto' | 'high' | 'low';
  shadows: boolean;
  sound: boolean;
  autoRotate: boolean;
}

export interface SavedHull {
  name: string;
  hull: string;
}

export interface Save {
  hulls: SavedHull[];
  activeHull: string;
  options: Options;
  beaten: string[];
  lastBot: string;
}

export const DEFAULTS: Save = {
  hulls: [{ name: 'Racer', hull: STARTER_HULL }],
  activeHull: 'Racer',
  options: { quality: 'auto', shadows: true, sound: true, autoRotate: true },
  beaten: [],
  lastBot: 'skiff',
};

function read(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<Save>;
    return {
      ...structuredClone(DEFAULTS),
      ...parsed,
      options: { ...DEFAULTS.options, ...(parsed.options ?? {}) },
      hulls: parsed.hulls?.length ? parsed.hulls : structuredClone(DEFAULTS.hulls),
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

let current: Save = read();

export function save(): Save {
  return current;
}

export function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode or a full quota: the game just starts fresh next time */
  }
}

export function setOptions(patch: Partial<Options>): void {
  current.options = { ...current.options, ...patch };
  persist();
}

export function hulls(): SavedHull[] {
  return current.hulls;
}

export function upsertHull(name: string, hull: string): void {
  const clean = name.trim().slice(0, 18) || 'Hull';
  const existing = current.hulls.find((entry) => entry.name === clean);
  if (existing) existing.hull = hull;
  else current.hulls.push({ name: clean, hull });
  current.activeHull = clean;
  persist();
}

export function deleteHull(name: string): void {
  current.hulls = current.hulls.filter((entry) => entry.name !== name);
  if (!current.hulls.some((entry) => entry.name === current.activeHull)) {
    current.activeHull = current.hulls[0]?.name ?? '';
  }
  if (current.hulls.length === 0) current.hulls = structuredClone(DEFAULTS.hulls);
  persist();
}

export function setActiveHull(name: string): void {
  current.activeHull = name;
  persist();
}

export function activeHull(): SavedHull | undefined {
  return current.hulls.find((entry) => entry.name === current.activeHull) ?? current.hulls[0];
}

export function markBeaten(botId: string): void {
  if (!current.beaten.includes(botId)) current.beaten.push(botId);
  persist();
}

export function setLastBot(botId: string): void {
  current.lastBot = botId;
  persist();
}

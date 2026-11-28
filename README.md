# Space Duels

**Space Duels** is a strategy card game I originally invented as a tabletop concept and am now converting into a
video game. Two hulls face each other bow to bow; each lane is a little contest of power, and the first side with
nothing left to break loses. This repository is the **browser remake** — TypeScript, Vite and Three.js. The
previous C++ and Qt implementation is kept in this repository's git history, and is what the card numbers came from.

Complete tabletop guide: <https://space-duels.fandom.com/wiki/Space_Duels_Wiki>

---

## Run it

```sh
npm install
npm run dev      # dev server
npm run build    # typecheck + production bundle in dist/
npm run preview  # serve the built game
npm test         # rules-engine tests (vitest)
```

The build is fully static — `dist/` can be dropped on GitHub Pages or any static host, and pushing to `main` deploys
it to <https://laesperantisto.github.io/Space_Duels/> via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).
The battlefield needs WebGL; a browser without it gets a plain message instead of a black screen.

`index.html` at the repo root is Vite source, not a page to open directly: its
`<script type="module" src="./src/main.ts">` needs the dev server or the built bundle, so serving the repository
as-is makes the browser fetch `main.ts` as a module and refuse it on the MIME type. Serve `dist/` instead.

---

## How it works

- **Hulls are grids.** A hull is up to 5 x 5 cells, one Hub, and enough Thrusters to lift everything else
  (a hull may not weigh more than its Thrusters can carry). Rows run stern to bow; columns are lanes.
- **Lanes are contests.** Each round, every lane compares power. The winner's round type — Ballistic (Turrets),
  Explosive (Mortars), Energy (Lances) — enters the loser's bow and travels inward until it is spent. Empty cells
  and debris let it through; a card of equal or higher rank resists it.
- **Cards flip before they die.** A hit turns a card into a Flipped card, which still weighs on the hull and can be
  repaired with the energy a Round-swallower captured. The Hub takes two hits: the Debris of Hub is the second.
- **Ranks and Levels.** Rank sets power, resistance and weight; a Turret's Level is added straight onto its power.
  The card numbers come from the original C++ sources, with one deliberate departure: only weapons shoot, so Walls
  and Thrusters no longer fire Ballistic rounds back.
- **Everything is procedural.** No downloaded assets: hulls, modules, textures, star field and the sound effects are
  generated in code (`src/render`, `src/game/audio.ts`).

| Module | What it owns |
| --- | --- |
| `src/game` | cards, hulls, the lane/round duel, energy, hull codec, bots, localStorage save |
| `src/render` | the Three.js battlefield, procedural models, effects, 2D hull schematics |
| `src/ui` | screens: menu, bot picker, shipyard editor, options, rules, battle HUD |

---

## Project status

**Playable, single player.** Battle the eight bots, build and save hulls in the shipyard, watch the duel replay with
speed controls, camera, log and card inspection. Not done yet: multiplayer, campaign, and any art beyond the
procedural placeholders.

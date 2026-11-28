import './style.css';

import { sound } from './game/audio.ts';
import { buildOptions, buildRules, el, goBattle, menuFootnote, showScreen, type Screen } from './ui/app.ts';
import { Battle } from './ui/duel.ts';
import { enterYard, renderBots, renderYard } from './ui/pickers.ts';

const canvas = el<HTMLCanvasElement>('stage');
const battle = new Battle(canvas);

let hullForBattle = '';

function go(screen: Screen): void {
  showScreen(screen, false);
  battle.applyQuality();
  switch (screen) {
    case 'bots':
      renderBots(deploy, () => go('yard'));
      break;
    case 'yard':
      enterYard();
      renderYard(() => go('bots'));
      break;
    case 'options':
      buildOptions(() => battle.applyQuality());
      break;
    case 'menu':
      el('menu-footnote').textContent = menuFootnote();
      break;
    default:
      break;
  }
}

function deploy(botId: string, hullName: string): void {
  hullForBattle = hullName;
  goBattle();
  battle.start(botId, hullName, () => go('bots'), (id) => {
    goBattle();
    battle.start(id, hullForBattle, () => go('bots'), () => go('bots'));
  });
}

for (const button of document.querySelectorAll<HTMLElement>('[data-go]')) {
  button.onclick = () => {
    sound.ui();
    go(button.dataset.go as Screen);
  };
}

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!el('hud').hidden) go('bots');
});

buildRules();
go('menu');
// The first sound has to come after a gesture; this just warms the flag.
document.addEventListener('pointerdown', () => sound.ui(), { once: true });

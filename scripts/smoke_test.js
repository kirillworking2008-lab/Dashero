/* Headless smoke test for DASHero using jsdom */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../game/index.html'), 'utf8');

const dom = new JSDOM(html, {
  url: 'http://localhost:8080/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});

const { window } = dom;

// stub canvas 2d context
const ctxStub = new Proxy({}, {
  get(target, prop) {
    if (prop === 'canvas') return {};
    if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
      return () => ({ addColorStop: () => {} });
    }
    if (typeof prop === 'string') {
      if (!(prop in target)) target[prop] = typeof prop === 'string' && /^(fill|stroke|font|textAlign|textBaseline|lineWidth|globalAlpha|lineCap|lineJoin|miterLimit|shadow|filter|imageSmoothing)/.test(prop)
        ? undefined
        : () => {};
      // property assignment style
      return target[prop] !== undefined && typeof target[prop] !== 'function' ? target[prop] : (target[prop] = target[prop] !== undefined ? target[prop] : (typeof target[prop] === 'function' ? target[prop] : undefined)), target[prop];
    }
  },
  set(target, prop, value) { target[prop] = value; return true; },
});

// Simpler ctx: object with no-op methods and settable props
function makeCtx() {
  const props = {};
  return new Proxy(props, {
    get(t, p) {
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (p in t) return t[p];
      // return a no-op function for unknown methods (called as methods)
      const fn = function () {};
      t[p] = fn;
      return fn;
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}

window.HTMLCanvasElement.prototype.getContext = function () { return makeCtx(); };
window.performance = window.performance || { now: () => Date.now() };

// localStorage already in jsdom

const errors = [];
window.addEventListener('error', e => errors.push(e.message));

// const/let in eval are scoped per-eval — concatenate and export globals
const files = ['js/data.js', 'js/core.js', 'js/game.js', 'js/ui.js'];
const bundle = files.map(f => fs.readFileSync(path.join(__dirname, '../game', f), 'utf8')).join('\n;\n')
  + '\n;window.DATA=DATA;window.Save=Save;window.AudioSys=AudioSys;window.Input=Input;window.Game=Game;window.UI=UI;';
try {
  window.eval(bundle);
} catch (e) {
  errors.push('bundle: ' + e.message + '\n' + e.stack);
}

// manually fire DOMContentLoaded handlers — jsdom already fired it? ensure
try {
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
} catch (e) { errors.push('DOMContentLoaded: ' + e.message); }

const $ = id => window.document.getElementById(id);

function assert(cond, msg) {
  if (!cond) errors.push('ASSERT: ' + msg);
}

// --- UI checks ---
assert($('screen-menu').classList.contains('active'), 'menu active at start');
assert($('btn-play'), 'btn-play exists');

// navigate screens
$('btn-play').click();
assert($('screen-modes').classList.contains('active'), 'modes screen after play');

$('mode-classic').click();
assert($('screen-run').classList.contains('active'), 'run screen after classic');
assert(window.Game && window.Game.state === 'playing', 'game state playing, got ' + (window.Game && window.Game.state));
assert(window.Game.player, 'player exists');
assert(window.Game.enemies !== undefined, 'enemies array exists');

// simulate frames
const G = window.Game;
let frames = 0;
try {
  for (let i = 0; i < 600; i++) {
    G.update(1 / 60);
    G.render(1 / 60);
    frames++;
  }
} catch (e) {
  errors.push('update/render loop: ' + e.message + '\n' + e.stack);
}

assert(G.enemies.length > 0 || G.spawnQueue.length > 0 || G.roomState === 'clear', 'some activity after 10s: enemies=' + G.enemies.length + ' queue=' + G.spawnQueue.length + ' state=' + G.roomState);

// force level up
try {
  G.gainXp(9999);
  assert(G.pendingLevelUps > 0, 'pending level ups after xp');
  G.pendingLevelUps = 0; // only one pick in this test
  if (G.state === 'playing') G.openAbilityPick();
  assert(G.state === 'ability', 'ability state after open, got ' + G.state);
  const cards = window.document.querySelectorAll('.ability-card');
  assert(cards.length >= 1, 'ability cards rendered: ' + cards.length);
  if (cards.length) {
    cards[0].click();
    assert(G.state === 'playing', 'back to playing after pick, got ' + G.state);
    const abilCount = Object.keys(G.abil).length;
    assert(abilCount >= 1, 'ability recorded: ' + JSON.stringify(G.abil));
  }
} catch (e) {
  errors.push('levelup flow: ' + e.message + '\n' + e.stack);
}

// pause / resume
try {
  G.pause(); assert(G.state === 'paused', 'paused');
  G.resume(); assert(G.state === 'playing', 'resumed');
} catch (e) { errors.push('pause: ' + e.message); }

// dash
try {
  window.Input.dashQueued = true;
  G.update(1 / 60);
} catch (e) { errors.push('dash: ' + e.message); }

// kill some enemies directly
try {
  for (let i = 0; i < 20; i++) {
    if (G.enemies.length) {
      const e = G.enemies[0];
      G.damageEnemy(e, 99999, i % 3 === 0);
    }
    G.update(1 / 60);
  }
} catch (e) { errors.push('kill loop: ' + e.message + '\n' + e.stack); }

// run more frames to progress rooms
try {
  for (let i = 0; i < 3000; i++) {
    G.update(1 / 60);
    if (i % 30 === 0) G.render(1 / 60);
    if (G.state !== 'playing') break;
  }
} catch (e) { errors.push('long loop: ' + e.message + '\n' + e.stack); }

console.log('After sim: room=' + G.room + ' roomState=' + G.roomState + ' kills=' + G.kills + ' level=' + (G.player && G.player.level) + ' state=' + G.state + ' enemies=' + G.enemies.length);

// game over flow
try {
  if (G.state === 'playing') {
    G.player.hp = 0;
    G.hurtPlayer(99999);
    // gameOver is called synchronously when hp<=0... actually hurtPlayer checks hp<=0 after subtract
  }
} catch (e) { errors.push('gameover trigger: ' + e.message); }

// force gameover directly
try {
  G.gameOver();
} catch (e) { errors.push('gameOver: ' + e.message + '\n' + e.stack); }

// wait for setTimeout game over screen (700ms) — use fake immediate
// Instead call UI directly:
try {
  setTimeout(() => {}, 0);
} catch (e) {}

// check save
try {
  const raw = window.localStorage.getItem('dashero_save_v1');
  assert(raw, 'save written to localStorage');
} catch (e) { errors.push('save: ' + e.message); }

// achievements screen
try {
  $('btn-achievements') && null;
  // navigate from gameover — may not be visible; call render directly
  window.UI.renderAchievements();
  assert(window.document.querySelectorAll('.ach-row').length === window.DATA.ACHIEVEMENTS.length, 'ach rows');
  window.UI.renderUpgrades();
  assert(window.document.querySelectorAll('.upg-row').length === window.DATA.UPGRADES.length, 'upg rows');
  window.UI.renderHeroes();
  assert(window.document.querySelectorAll('.hero-card').length === window.DATA.HEROES.length, 'hero rows');
} catch (e) { errors.push('renders: ' + e.message + '\n' + e.stack); }

// start another run (endless)
try {
  G.startRun('endless');
  assert(G.state === 'playing', 'endless playing');
  for (let i = 0; i < 600; i++) G.update(1 / 60);
} catch (e) { errors.push('endless: ' + e.message + '\n' + e.stack); }

// daily
try {
  G.startRun('daily');
  assert(G.state === 'playing', 'daily playing');
  assert(G.dailyMod, 'daily mod set: ' + (G.dailyMod && G.dailyMod.name));
  for (let i = 0; i < 600; i++) G.update(1 / 60);
} catch (e) { errors.push('daily: ' + e.message + '\n' + e.stack); }

// stop game loop so process can exit
try { cancelAnimationFrame(G.raf); } catch (e) {}

if (errors.length) {
  console.log('\n=== ERRORS (' + errors.length + ') ===');
  errors.forEach(e => console.log('- ' + e));
  process.exit(1);
} else {
  console.log('\nALL SMOKE TESTS PASSED ✓');
  process.exit(0);
}

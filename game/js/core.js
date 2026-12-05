/* ============================================================
   DASHero — core: storage, audio, input, helpers
   ============================================================ */

// ---------- helpers ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const dist2 = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; };
const dist = (x1, y1, x2, y2) => Math.sqrt(dist2(x1, y1, x2, y2));
const angleTo = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1);
const TAU = Math.PI * 2;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- SAVE / STORAGE ----------
const SAVE_KEY = 'dashero_save_v1';

const Save = {
  data: null,

  defaults() {
    return {
      gold: 0,
      gems: 0,
      sound: true,
      selectedHero: 'nova',
      ownedHeroes: ['nova'],
      upgrades: {},            // id -> level
      achievements: {},        // id -> true
      stats: {
        totalKills: 0,
        totalGold: 0,
        bestRoom: 0,
        bestScore: 0,
        bestCombo: 0,
        bestTime: 0,
        bossKills: 0,
        runs: 0,
        dailyPlays: 0,
        heroesOwned: 1,
        upgradeLevels: 0,
        epicPicks: 0,
        noHitRooms: 0,
      },
      lastDaily: '',           // last date played in daily
      lastDailyResult: null,
    };
  },

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = this.defaults();
        // deep merge
        this.data = Object.assign(def, parsed);
        this.data.stats = Object.assign(def.stats, parsed.stats || {});
        this.data.upgrades = parsed.upgrades || {};
        this.data.achievements = parsed.achievements || {};
        if (!Array.isArray(this.data.ownedHeroes) || !this.data.ownedHeroes.length) this.data.ownedHeroes = ['nova'];
        return;
      }
    } catch (e) { console.warn('save load failed', e); }
    this.data = this.defaults();
  },

  save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); }
    catch (e) { console.warn('save failed', e); }
  },
};

// ---------- AUDIO (WebAudio synth) ----------
const AudioSys = {
  ctx: null,
  enabled: true,

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  tone(freq, dur, type = 'square', vol = 0.5, slideTo = null) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== null) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  noise(dur, vol = 0.3, filterFreq = 1000) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  },

  sfx(name) {
    if (!this.enabled) return;
    this.init(); this.resume();
    switch (name) {
      case 'shoot':    this.tone(rand(420, 520), 0.08, 'square', 0.18, 220); break;
      case 'hit':      this.tone(rand(180, 240), 0.07, 'sawtooth', 0.22, 90); break;
      case 'crit':     this.tone(700, 0.12, 'square', 0.3, 300); this.noise(0.06, 0.15, 3000); break;
      case 'hurt':     this.tone(140, 0.2, 'sawtooth', 0.4, 60); this.noise(0.12, 0.25, 800); break;
      case 'kill':     this.tone(rand(300, 400), 0.1, 'triangle', 0.25, 600); break;
      case 'explode':  this.noise(0.3, 0.5, 600); this.tone(90, 0.3, 'sine', 0.4, 40); break;
      case 'dash':     this.tone(250, 0.15, 'sawtooth', 0.25, 900); break;
      case 'levelup':  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.15, 'triangle', 0.3), i * 70)); break;
      case 'coin':     this.tone(880, 0.07, 'square', 0.2); setTimeout(() => this.tone(1320, 0.09, 'square', 0.2), 50); break;
      case 'gem':      this.tone(1000, 0.1, 'sine', 0.3); setTimeout(() => this.tone(1500, 0.15, 'sine', 0.3), 80); break;
      case 'pickup':   this.tone(600, 0.06, 'triangle', 0.2, 900); break;
      case 'ui':       this.tone(500, 0.05, 'square', 0.15); break;
      case 'uiBack':   this.tone(350, 0.06, 'square', 0.15, 250); break;
      case 'boss':     this.tone(80, 0.6, 'sawtooth', 0.5, 40); this.noise(0.5, 0.3, 400); break;
      case 'roomClear':[440, 554, 659].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 'triangle', 0.28), i * 90)); break;
      case 'gameover': [400, 350, 300, 200].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'sawtooth', 0.3), i * 160)); break;
      case 'revive':   [200, 400, 600, 800, 1000].forEach((f, i) => setTimeout(() => this.tone(f, 0.2, 'triangle', 0.3), i * 80)); break;
      case 'freeze':   this.tone(1200, 0.15, 'sine', 0.2, 400); break;
      case 'chain':    this.tone(900, 0.1, 'sawtooth', 0.25, 200); this.noise(0.08, 0.2, 5000); break;
      case 'thorn':    this.tone(200, 0.08, 'square', 0.2, 150); break;
    }
  },
};

// ---------- INPUT ----------
const Input = {
  keys: {},
  joy: { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 },
  dashQueued: false,
  canvas: null,

  init(canvas) {
    this.canvas = canvas;

    // keyboard
    window.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.code === 'Space') { this.dashQueued = true; e.preventDefault(); }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (Game.state === 'playing') Game.pause();
        else if (Game.state === 'paused') Game.resume();
      }
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });

    const zone = document.getElementById('joystick-zone');
    const base = document.getElementById('joy-base');
    const stick = document.getElementById('joy-stick');

    const onStart = (x, y) => {
      this.joy.active = true;
      this.joy.ox = x; this.joy.oy = y;
      this.joy.dx = 0; this.joy.dy = 0;
      base.classList.remove('hidden');
      base.style.left = x + 'px';
      base.style.top = y + 'px';
      stick.style.transform = 'translate(-50%,-50%)';
    };
    const onMove = (x, y) => {
      if (!this.joy.active) return;
      let dx = x - this.joy.ox, dy = y - this.joy.oy;
      const d = Math.hypot(dx, dy);
      const max = 55;
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      this.joy.dx = dx / max;
      this.joy.dy = dy / max;
      stick.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const onEnd = () => {
      this.joy.active = false;
      this.joy.dx = 0; this.joy.dy = 0;
      base.classList.add('hidden');
    };

    zone.addEventListener('touchstart', e => {
      e.preventDefault();
      const t = e.changedTouches[0];
      onStart(t.clientX, t.clientY);
    }, { passive: false });
    zone.addEventListener('touchmove', e => {
      e.preventDefault();
      const t = e.changedTouches[0];
      onMove(t.clientX, t.clientY);
    }, { passive: false });
    zone.addEventListener('touchend', e => { e.preventDefault(); onEnd(); }, { passive: false });
    zone.addEventListener('touchcancel', () => onEnd());

    // mouse fallback for desktop
    let mouseDown = false;
    zone.addEventListener('mousedown', e => { mouseDown = true; onStart(e.clientX, e.clientY); });
    window.addEventListener('mousemove', e => { if (mouseDown) onMove(e.clientX, e.clientY); });
    window.addEventListener('mouseup', () => { if (mouseDown) { mouseDown = false; onEnd(); } });

    // dash button
    const dashBtn = document.getElementById('btn-dash');
    const dashFire = e => { e.preventDefault(); this.dashQueued = true; AudioSys.resume(); };
    dashBtn.addEventListener('touchstart', dashFire, { passive: false });
    dashBtn.addEventListener('mousedown', dashFire);
  },

  // movement vector, normalized-ish
  moveVector() {
    let x = 0, y = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) y -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) y += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) x -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) x += 1;
    if (this.joy.active && (Math.abs(this.joy.dx) > 0.12 || Math.abs(this.joy.dy) > 0.12)) {
      x = this.joy.dx; y = this.joy.dy;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, moving: len > 0.12 };
  },

  consumeDash() {
    if (this.dashQueued) { this.dashQueued = false; return true; }
    return false;
  },
};

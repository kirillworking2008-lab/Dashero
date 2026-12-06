/* ============================================================
   DASHero — game engine: entities, combat, rooms, rendering
   ============================================================ */

const Game = {
  state: 'idle', // idle | playing | paused | ability | gameover
  canvas: null,
  ctx: null,
  W: 0, H: 0,          // logical canvas size
  dpr: 1,

  mode: 'classic',     // classic | endless | daily
  dailyMod: null,

  // world
  player: null,
  enemies: [],
  projectiles: [],     // player bullets
  eProjectiles: [],    // enemy bullets
  particles: [],
  pickups: [],         // xp, gold, gems
  floats: [],          // damage numbers
  orbitals: [],
  drones: [],

  room: 1,
  roomState: 'spawn',  // spawn | fight | clear | bossIntro
  spawnQueue: [],
  spawnTimer: 0,
  clearTimer: 0,

  runGold: 0,
  kills: 0,
  combo: 0,
  comboTimer: 0,
  maxCombo: 0,
  score: 0,
  elapsed: 0,
  shakeT: 0,
  shakeMag: 0,
  hitStop: 0,
  roomDamageTaken: 0,
  noHitRooms: 0,
  epicPicks: 0,

  // ability levels in run
  abil: {},
  pendingLevelUps: 0,

  lastTime: 0,
  raf: 0,

  // ---------- lifecycle ----------
  sprites: {},

  loadSprites() {
    const paths = {
      player: 'assets/sprite_player.png',
      slime: 'assets/sprite_slime.png',
      runner: 'assets/sprite_runner.png',
      shooter: 'assets/sprite_skeleton.png',
      golem: 'assets/sprite_golem.png',
    };
    for (const [key, src] of Object.entries(paths)) {
      const img = new Image();
      img.src = src;
      this.sprites[key] = img;
    }
  },

  init() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.loadSprites();
    Input.init(this.canvas);

    document.getElementById('btn-pause').onclick = () => this.pause();
    document.getElementById('btn-resume').onclick = () => this.resume();
    document.getElementById('btn-quit').onclick = () => this.quitToMenu();
  },

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(480, rect.height || window.innerHeight);
    this.W = w; this.H = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // arena (playfield inside walls)
    this.wall = 34;
    this.arena = { x: this.wall, y: this.wall, w: w - this.wall * 2, h: h - this.wall * 2 };
    this.floor = { x: this.arena.x + 10, y: this.arena.y + 10, w: this.arena.w - 20, h: this.arena.h - 20 };
  },

  // clamp point inside playfield
  clampArena(o, r) {
    const f = this.floor;
    o.x = clamp(o.x, f.x + r, f.x + f.w - r);
    o.y = clamp(o.y, f.y + r, f.y + f.h - r);
    return o;
  },

  // ---------- run start ----------
  startRun(mode) {
    Save.load();
    this.mode = mode;
    this.dailyMod = null;
    if (mode === 'daily') {
      const today = DATA.todayStr();
      this.dailyMod = DATA.dailyModFor(today);
      Save.data.stats.dailyPlays++;
      Save.data.lastDaily = today;
    }

    const hero = DATA.HEROES.find(h => h.id === Save.data.selectedHero) || DATA.HEROES[0];
    const up = Save.data.upgrades;
    const lvl = id => up[id] || 0;

    const mods = Object.assign({}, hero.mods);
    // apply permanent upgrades
    const base = {
      dmg: 10 * (1 + lvl('dmg') * 0.08) * (mods.dmg || 1),
      hp: (100 + lvl('hp') * 12) * (mods.hp !== undefined ? 1 : 1),
      maxHp: 100 + lvl('hp') * 12 + (mods.hp || 0),
      fireRate: 1.4 * (1 + lvl('fireRate') * 0.06) * (mods.fireRate || 1),
      moveSpeed: 170 * (1 + lvl('moveSpeed') * 0.04),
      crit: 0.05 + lvl('crit') * 0.03 + (mods.crit || 0),
      critMult: 2.0,
      armor: lvl('armor') * 0.03,
      dashCdMax: 1.6 * (mods.dashCd || 1) * (1 - lvl('dash') * 0.05),
      goldMul: 1 + lvl('greed') * 0.07,
      pickupRange: 60,
      projSpeed: 420,
      homing: mods.homing || 0,
    };

    // daily modifiers
    if (this.dailyMod) {
      const m = {};
      this.dailyMod.apply(m);
      if (m.enemySpeed) this._modEnemySpeed = m.enemySpeed; else this._modEnemySpeed = 1;
      if (m.dmgTaken) this._modDmgTaken = m.dmgTaken; else this._modDmgTaken = 1;
      if (m.dmgDealt) base.dmg *= m.dmgDealt;
      if (m.enemyCount) this._modEnemyCount = m.enemyCount; else this._modEnemyCount = 1;
      if (m.enemyHp) this._modEnemyHp = m.enemyHp; else this._modEnemyHp = 1;
      if (m.playerSpeed) base.moveSpeed *= m.playerSpeed;
      if (m.playerHp) { base.maxHp = Math.round(base.maxHp * m.playerHp); }
      if (m.playerFireRate) base.fireRate *= m.playerFireRate;
      if (m.goldMul) base.goldMul *= m.goldMul;
    } else {
      this._modEnemySpeed = 1; this._modDmgTaken = 1;
      this._modEnemyCount = 1; this._modEnemyHp = 1;
    }

    this.player = {
      x: this.floor.x + this.floor.w / 2, y: this.floor.y + this.floor.h / 2,
      r: 16,
      hp: base.maxHp, maxHp: base.maxHp,
      ...base,
      facing: -Math.PI / 2,
      vx: 0, vy: 0,
      fireCd: 0,
      dashCd: 0,
      dashTime: 0,
      dashDx: 0, dashDy: 0,
      invuln: 0,
      hurtFlash: 0,
      secondWindUsed: false,
      xp: 0, xpNext: 12,
      level: 1,
      burn: null,
      heroColor: hero.color,
      heroId: hero.id,
      // animation state (pseudo-3D pose)
      anim: { phase: rand(TAU), lean: 0, bob: 0, stretch: 0, recoil: 0, hitSquash: 0 },
    };

    this.enemies = [];
    this.projectiles = [];
    this.eProjectiles = [];
    this.particles = [];
    this.pickups = [];
    this.floats = [];
    this.orbitals = [];
    this.drones = [];
    this.abil = {};
    this.pendingLevelUps = 0;

    this.room = 1;
    this.runGold = 0;
    this.kills = 0;
    this.combo = 0; this.comboTimer = 0; this.maxCombo = 0;
    this.score = 0;
    this.elapsed = 0;
    this.shakeT = 0; this.hitStop = 0;
    this.roomDamageTaken = 0;
    this.noHitRooms = 0;
    this.epicPicks = 0;

    Save.data.stats.runs++;
    Save.save();

    this.state = 'playing';
    UI.showScreen('screen-run');
    this.beginRoom();
    this.lastTime = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(t => this.loop(t));
    AudioSys.sfx('ui');
  },

  // ---------- rooms ----------
  beginRoom() {
    this.roomState = 'spawn';
    this.eProjectiles.length = 0;
    this.roomDamageTaken = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;

    const isBoss = this.mode !== 'endless' && this.room % 5 === 0;
    const isBossEndless = this.mode === 'endless' && this.room % 7 === 0;

    if (isBoss || isBossEndless) {
      const bossKeys = Object.keys(DATA.BOSSES);
      const bk = bossKeys[(Math.floor(this.room / 5) - 1 + bossKeys.length) % bossKeys.length];
      this.spawnQueue.push({ boss: bk, delay: 0.6 });
      UI.showBossBanner(DATA.BOSSES[bk].name);
      AudioSys.sfx('boss');
      this.roomState = 'bossIntro';
    } else {
      let pool = DATA.waveComp(this.room);
      let total = 0;
      const list = [];
      pool.forEach(p => {
        let n = Math.round(p.n * this._modEnemyCount);
        for (let i = 0; i < n; i++) { list.push(p.type); total++; }
      });
      // cap for perf
      if (list.length > 40) list.length = 40;
      shuffle(list).forEach((type, i) => {
        this.spawnQueue.push({ type, delay: 0.15 + i * 0.18 });
      });
      UI.showRoomBanner('КОМНАТА ' + this.room);
    }
  },

  spawnEnemy(type, bossKey) {
    const f = this.floor;
    const margin = 30;
    let x, y;
    // spawn at edges of arena floor
    const side = randInt(0, 3);
    if (side === 0) { x = rand(f.x + margin, f.x + f.w - margin); y = f.y + margin; }
    else if (side === 1) { x = f.x + f.w - margin; y = rand(f.y + margin, f.y + f.h - margin); }
    else if (side === 2) { x = rand(f.x + margin, f.x + f.w - margin); y = f.y + f.h - margin; }
    else { x = f.x + margin; y = rand(f.y + margin, f.y + f.h - margin); }
    // don't spawn on player
    if (this.player && dist(x, y, this.player.x, this.player.y) < 160) {
      x = f.x + f.w - (x - f.x); y = f.y + f.h - (y - f.y);
    }

    const scale = 1 + (this.room - 1) * 0.14;
    const scaleHp = 1 + (this.room - 1) * 0.17;

    if (bossKey) {
      const def = DATA.BOSSES[bossKey];
      this.enemies.push({
        ...def, key: bossKey, boss: true,
        x, y, maxHp: def.hp * scaleHp, hp: def.hp * scaleHp,
        dmg: def.dmg * scale, speed: def.speed * this._modEnemySpeed,
        phase: 0, timer: rand(0.5, 1.5), atkTimer: 1.5, spawnTimer: 3,
        freeze: 0, burnT: 0, burnDps: 0, flash: 0, ang: 0, state: 'idle',
        chargeDx: 0, chargeDy: 0,
      });
      return;
    }

    const def = DATA.ENEMIES[type];
    if (!def) return;
    this.enemies.push({
      ...def, type,
      x, y,
      maxHp: def.hp * scaleHp * this._modEnemyHp,
      hp: def.hp * scaleHp * this._modEnemyHp,
      dmg: def.dmg * scale,
      speed: def.speed * this._modEnemySpeed,
      freeze: 0, burnT: 0, burnDps: 0, flash: 0,
      atkTimer: rand(0.3, def.fireRate || 1),
      windupT: 0, charging: false, fuseT: -1,
      ang: 0, vx: 0, vy: 0,
    });
  },

  // ---------- MAIN LOOP ----------
  loop(t) {
    this.raf = requestAnimationFrame(tt => this.loop(tt));
    let dt = (t - this.lastTime) / 1000;
    this.lastTime = t;
    if (dt > 0.05) dt = 0.05; // clamp

    if (this.state === 'playing') {
      if (this.hitStop > 0) {
        this.hitStop -= dt;
      } else {
        this.update(dt);
      }
    }
    this.render(dt);
  },

  update(dt) {
    this.elapsed += dt;
    this._lastDt = dt;
    const p = this.player;

    // ---- spawn queue ----
    if (this.spawnQueue.length) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const s = this.spawnQueue.shift();
        this.spawnTimer = s.delay || 0.2;
        if (s.boss) this.spawnEnemy(null, s.boss);
        else this.spawnEnemy(s.type);
        if (this.roomState === 'bossIntro' && !this.spawnQueue.length) this.roomState = 'fight';
        if (this.roomState === 'spawn' && !this.spawnQueue.length) this.roomState = 'fight';
      }
    }

    // ---- combo timer ----
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // ---- shake ----
    if (this.shakeT > 0) this.shakeT -= dt;

    // ---- player ----
    this.updatePlayer(dt);

    // ---- orbitals ----
    const orbCount = this.abil['orbit'] || 0;
    while (this.orbitals.length < orbCount) this.orbitals.push({ ang: rand(TAU), hitCd: 0 });
    while (this.orbitals.length > orbCount) this.orbitals.pop();
    this.orbitals.forEach(o => {
      o.ang += dt * 2.4;
      if (o.hitCd > 0) o.hitCd -= dt;
      const ox = p.x + Math.cos(o.ang) * 58;
      const oy = p.y + Math.sin(o.ang) * 58;
      for (const e of this.enemies) {
        if (o.hitCd <= 0 && dist2(ox, oy, e.x, e.y) < (e.r + 12) ** 2) {
          this.damageEnemy(e, 8 + p.dmg * 0.5, false);
          o.hitCd = 0.35;
        }
      }
    });

    // ---- drones ----
    const droneCount = this.abil['drone'] || 0;
    while (this.drones.length < droneCount) this.drones.push({ x: p.x + rand(-40, 40), y: p.y - 40, fireCd: rand(0, 0.5), ang: rand(TAU) });
    while (this.drones.length > droneCount) this.drones.pop();
    this.drones.forEach(d => {
      d.ang += dt;
      const tx = p.x + Math.cos(d.ang) * 46;
      const ty = p.y + Math.sin(d.ang) * 46 - 14;
      d.x = lerp(d.x, tx, 1 - Math.pow(0.001, dt));
      d.y = lerp(d.y, ty, 1 - Math.pow(0.001, dt));
      d.fireCd -= dt;
      if (d.fireCd <= 0 && this.enemies.length) {
        d.fireCd = 1.1;
        let best = null, bd = Infinity;
        for (const e of this.enemies) {
          const dd = dist2(d.x, d.y, e.x, e.y);
          if (dd < bd) { bd = dd; best = e; }
        }
        if (best) {
          const a = angleTo(d.x, d.y, best.x, best.y);
          this.projectiles.push({
            x: d.x, y: d.y, vx: Math.cos(a) * 500, vy: Math.sin(a) * 500,
            r: 5, dmg: p.dmg * 0.6, life: 1.2, pierce: 0, bounce: 0,
            fromDrone: true, hitSet: new Set(),
          });
          AudioSys.sfx('shoot');
        }
      }
    });

    // ---- enemies ----
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.flash > 0) e.flash -= dt;
      const ex0 = e.x, ey0 = e.y;

      // burn
      if (e.burnT > 0) {
        e.burnT -= dt;
        e.hp -= e.burnDps * dt;
        if (Math.random() < dt * 8) this.spawnParticle(e.x + rand(-e.r, e.r), e.y + rand(-e.r, e.r), '#ff7043', 2, 40);
        if (e.hp <= 0) { this.killEnemy(e, i); continue; }
      }

      if (e.freeze > 0) {
        e.freeze -= dt;
        // frozen: skip movement
      } else {
        this.updateEnemyAI(e, dt, i);
        if (!this.enemies[i]) continue; // removed
      }
      e._vx = (e.x - ex0) / Math.max(dt, 1e-4);
      e._vy = (e.y - ey0) / Math.max(dt, 1e-4);

      // touch damage to player
      if (p.invuln <= 0 && p.dashTime <= 0) {
        const rr = (e.r + p.r);
        if (dist2(e.x, e.y, p.x, p.y) < rr * rr) {
          if (e.behavior === 'bomber' && e.fuseT < 0) {
            e.fuseT = e.fuse; // start fuse
          } else if (e.boss || e.behavior !== 'bomber') {
            this.hurtPlayer(e.dmg);
          }
          // thorns
          const thorns = this.abil['thorns'] || 0;
          if (thorns > 0) {
            this.damageEnemy(e, e.maxHp * 0.05 * thorns, false);
            AudioSys.sfx('thorn');
          }
        }
      }
      // dash damage
      if (p.dashTime > 0 && !e._dashHit) {
        const rr = e.r + p.r + 6;
        if (dist2(e.x, e.y, p.x, p.y) < rr * rr) {
          const dashLvl = this.abil['dashDmg'] || 0;
          if (dashLvl > 0) this.damageEnemy(e, 40 * dashLvl, false);
          e._dashHit = true;
          this.knockback(e, 260);
        }
      }
      if (p.dashTime <= 0) e._dashHit = false;
    }

    // ---- enemy projectiles ----
    const fl = this.floor;
    for (let i = this.eProjectiles.length - 1; i >= 0; i--) {
      const b = this.eProjectiles[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < fl.x - 20 || b.y < fl.y - 20 || b.x > fl.x + fl.w + 20 || b.y > fl.y + fl.h + 20) {
        this.eProjectiles.splice(i, 1); continue;
      }
      if (p.invuln <= 0 && p.dashTime <= 0) {
        const rr = b.r + p.r;
        if (dist2(b.x, b.y, p.x, p.y) < rr * rr) {
          this.hurtPlayer(b.dmg);
          this.eProjectiles.splice(i, 1);
        }
      }
    }

    // ---- player projectiles ----
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      // homing
      if (p.homing > 0 && !b.fromDrone) {
        let best = null, bd = 260 * 260;
        for (const e of this.enemies) {
          const dd = dist2(b.x, b.y, e.x, e.y);
          if (dd < bd) { bd = dd; best = e; }
        }
        if (best) {
          const desired = angleTo(b.x, b.y, best.x, best.y);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          const na = cur + clamp(diff, -4 * dt, 4 * dt) * (0.6 + p.homing);
          const sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
        }
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;

      // die at arena walls
      if (b.life <= 0 || b.x < fl.x - b.r || b.y < fl.y - b.r || b.x > fl.x + fl.w + b.r || b.y > fl.y + fl.h + b.r) {
        this.projectiles.splice(i, 1); continue;
      }

      // walls bounce
      if (b.bounce > 0) {
        let bounced = false;
        if (b.x < fl.x + b.r) { b.x = fl.x + b.r; b.vx = Math.abs(b.vx); bounced = true; }
        if (b.x > fl.x + fl.w - b.r) { b.x = fl.x + fl.w - b.r; b.vx = -Math.abs(b.vx); bounced = true; }
        if (b.y < fl.y + b.r) { b.y = fl.y + b.r; b.vy = Math.abs(b.vy); bounced = true; }
        if (b.y > fl.y + fl.h - b.r) { b.y = fl.y + fl.h - b.r; b.vy = -Math.abs(b.vy); bounced = true; }
        if (bounced) { b.bounce--; b.hitSet.clear(); }
      }

      // hit enemies
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (b.hitSet && b.hitSet.has(e)) continue;
        const rr = b.r + e.r;
        if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
          this.damageEnemy(e, b.dmg, b.crit);
          // effects
          if (this.abil['burn']) {
            e.burnT = 2; e.burnDps = 6 * this.abil['burn'];
          }
          if (this.abil['freeze'] && Math.random() < 0.15) {
            e.freeze = 1.5; AudioSys.sfx('freeze');
            this.spawnParticle(e.x, e.y, '#80deea', 8, 120);
          }
          if (b.hitSet) b.hitSet.add(e);
          if (b.pierce > 0) { b.pierce--; }
          else { this.projectiles.splice(i, 1); }
          break;
        }
      }
    }

    // ---- pickups ----
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      const pr = p.pickupRange * (1 + (this.abil['pickup'] || 0) * 0.4);
      const dd = dist2(pk.x, pk.y, p.x, p.y);
      // magnet
      if (dd < pr * pr) {
        const a = angleTo(pk.x, pk.y, p.x, p.y);
        const sp = 340 * dt;
        pk.x += Math.cos(a) * sp; pk.y += Math.sin(a) * sp;
      }
      if (dd < (p.r + 14) ** 2) {
        if (pk.kind === 'xp') this.gainXp(pk.val);
        else if (pk.kind === 'gold') {
          this.runGold += pk.val;
          AudioSys.sfx('coin');
        } else if (pk.kind === 'gem') {
          Save.data.gems += pk.val;
          AudioSys.sfx('gem');
        } else if (pk.kind === 'heal') {
          p.hp = Math.min(p.maxHp, p.hp + pk.val);
          AudioSys.sfx('pickup');
          this.addFloat(p.x, p.y - 20, '+' + pk.val, '#66bb6a');
        }
        this.pickups.splice(i, 1);
        continue;
      }
      if (pk.life <= 0) { this.pickups.splice(i, 1); }
    }

    // ---- particles / floats ----
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.05, dt); pt.vy *= Math.pow(0.05, dt);
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.y -= 40 * dt; f.life -= dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    // ---- room clear check ----
    if ((this.roomState === 'fight' || this.roomState === 'spawn') &&
        !this.spawnQueue.length && !this.enemies.length) {
      this.roomState = 'clear';
      this.clearTimer = 0.9;
      // no-hit bonus
      if (this.roomDamageTaken === 0) {
        this.noHitRooms++;
        this.addFloat(p.x, p.y - 40, 'БЕЗ УРОНА +50', '#ffd54f');
        this.score += 50;
      }
      // small heal on clear
      p.hp = Math.min(p.maxHp, p.hp + 4);
      AudioSys.sfx('roomClear');
      this.score += 100 * this.room;
      UI.showRoomBanner('КОМНАТА ПРОЙДЕНА!');
      // drop reward
      for (let g = 0; g < 2 + Math.floor(this.room / 3); g++) {
        this.pickups.push({ kind: 'gold', x: p.x + rand(-40, 40), y: p.y + rand(-40, 40), val: Math.ceil(rand(2, 5) * p.goldMul), r: 8, life: 12 });
      }
      if (this.room % 5 === 0) {
        this.pickups.push({ kind: 'gem', x: p.x, y: p.y - 30, val: 5 + this.room, r: 10, life: 20 });
      }
    }

    if (this.roomState === 'clear') {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        if (this.mode === 'classic' && this.room >= 30) {
          // victory after 30 rooms in classic? keep going endless after
          this.room++;
          this.beginRoom();
        } else {
          this.room++;
          this.beginRoom();
        }
      }
    }

    // ---- level ups queued ----
    if (this.pendingLevelUps > 0 && this.state === 'playing') {
      this.openAbilityPick();
    }

    // ---- regen from secondWind etc. handled in abilities ----
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (p.invuln > 0) p.invuln -= dt;

    UI.updateHud();
  },

  // ---------- PLAYER ----------
  updatePlayer(dt) {
    const p = this.player;
    const mv = Input.moveVector();

    // dash
    if (p.dashCd > 0) p.dashCd -= dt;

    if (Input.consumeDash() && p.dashCd <= 0 && p.dashTime <= 0) {
      let dx = mv.x, dy = mv.y;
      if (!mv.moving) { dx = Math.cos(p.facing); dy = Math.sin(p.facing); }
      const len = Math.hypot(dx, dy) || 1;
      p.dashDx = dx / len; p.dashDy = dy / len;
      p.dashTime = 0.18;
      p.dashCd = p.dashCdMax;
      p.invuln = Math.max(p.invuln, 0.28);
      AudioSys.sfx('dash');
      this.shake(4, 0.12);
      for (let i = 0; i < 8; i++) this.spawnParticle(p.x, p.y, p.heroColor, 3, 160);
    }

    // track velocity + pose animation
    const ox = p.x, oy = p.y;

    if (p.dashTime > 0) {
      p.dashTime -= dt;
      const sp = 620;
      p.x += p.dashDx * sp * dt;
      p.y += p.dashDy * sp * dt;
      if (Math.random() < 0.7) this.spawnParticle(p.x, p.y, p.heroColor, 4, 40);
    } else if (mv.moving) {
      const sp = p.moveSpeed;
      p.x += mv.x * sp * dt;
      p.y += mv.y * sp * dt;
      p.facing = Math.atan2(mv.y, mv.x);
    }

    // clamp to arena floor
    this.clampArena(p, p.r);

    p.vx = (p.x - ox) / Math.max(dt, 1e-4);
    p.vy = (p.y - oy) / Math.max(dt, 1e-4);
    this._updatePose(p.anim, dt, p.vx, p.vy, {
      dash: p.dashTime > 0,
      recoil: p.fireCd > 0.05 && p.fireCd < 0.18,
      hit: p.hurtFlash > 0,
    });

    // shooting when standing still
    p.fireCd -= dt;
    if (!mv.moving && p.dashTime <= 0 && this.enemies.length && p.fireCd <= 0) {
      // find nearest
      let best = null, bd = Infinity;
      for (const e of this.enemies) {
        const dd = dist2(p.x, p.y, e.x, e.y);
        if (dd < bd) { bd = dd; best = e; }
      }
      if (best) {
        p.fireCd = 1 / p.fireRate;
        p.facing = angleTo(p.x, p.y, best.x, best.y);
        this.fireAt(best);
      }
    }
  },

  fireAt(target) {
    const p = this.player;
    const baseAng = angleTo(p.x, p.y, target.x, target.y);
    const multi = this.abil['multishot'] || 0;
    const n = 1 + multi;
    const dmgMul = Math.pow(0.92, multi);
    const pierce = this.abil['pierce'] || 0;
    const bounce = this.abil['bounce'] || 0;
    const spread = n > 1 ? 0.16 : 0;

    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i - (n - 1) / 2) * spread : 0;
      const a = baseAng + off + rand(-0.03, 0.03);
      const crit = Math.random() < p.crit;
      let dmg = p.dmg * dmgMul;
      if (crit) dmg *= p.critMult;
      if (this.abil['rage'] && p.hp < p.maxHp * 0.5) dmg *= 1.25;

      this.projectiles.push({
        x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * p.projSpeed, vy: Math.sin(a) * p.projSpeed,
        r: 6, dmg, crit, life: 1.6,
        pierce, bounce, hitSet: new Set(),
      });
    }
    AudioSys.sfx('shoot');
    // muzzle
    this.spawnParticle(p.x + Math.cos(baseAng) * 20, p.y + Math.sin(baseAng) * 20, '#fff59d', 3, 90);
  },

  hurtPlayer(rawDmg) {
    const p = this.player;
    if (p.invuln > 0 || this.state !== 'playing') return;
    let dmg = rawDmg * this._modDmgTaken;
    dmg *= (1 - p.armor);
    dmg = Math.max(1, Math.round(dmg));
    p.hp -= dmg;
    p.invuln = 0.6;
    p.hurtFlash = 0.25;
    this.roomDamageTaken += dmg;
    this.combo = 0; this.comboTimer = 0;
    this.shake(8, 0.25);
    this.hitStop = 0.04;
    AudioSys.sfx('hurt');
    this.addFloat(p.x, p.y - 24, '-' + dmg, '#ef5350');
    for (let i = 0; i < 10; i++) this.spawnParticle(p.x, p.y, '#ef5350', 4, 180);
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) {} }

    if (p.hp <= 0) {
      const sw = this.abil['secondWind'] || 0;
      if (sw && !p.secondWindUsed) {
        p.secondWindUsed = true;
        p.hp = Math.ceil(p.maxHp * 0.4);
        p.invuln = 1.5;
        AudioSys.sfx('revive');
        this.shake(12, 0.4);
        UI.showToast('ВТОРОЕ ДЫХАНИЕ!');
        for (let i = 0; i < 30; i++) this.spawnParticle(p.x, p.y, '#ffd54f', 5, 260);
        return;
      }
      this.gameOver();
    }
  },

  // ---------- ENEMY AI ----------
  updateEnemyAI(e, dt, idx) {
    const p = this.player;
    if (!p) return;
    const d = dist(e.x, e.y, p.x, p.y);
    const a = angleTo(e.x, e.y, p.x, p.y);

    switch (e.behavior) {
      case 'chase': {
        const wobble = Math.sin(this.elapsed * 3 + e.x) * 0.3;
        e.x += Math.cos(a + wobble) * e.speed * dt;
        e.y += Math.sin(a + wobble) * e.speed * dt;
        break;
      }
      case 'shoot': {
        // keep distance ~ 200
        const want = 190;
        let move = 0;
        if (d > want + 30) move = 1;
        else if (d < want - 30) move = -1;
        e.x += Math.cos(a) * e.speed * move * dt;
        e.y += Math.sin(a) * e.speed * move * dt;
        // strafe
        e.x += Math.cos(a + Math.PI / 2) * e.speed * 0.5 * Math.sin(this.elapsed * 1.5 + e.x) * dt;
        e.y += Math.sin(a + Math.PI / 2) * e.speed * 0.5 * Math.sin(this.elapsed * 1.5 + e.x) * dt;

        e.atkTimer -= dt;
        if (e.atkTimer <= 0 && d < 420) {
          e.atkTimer = e.fireRate;
          if (e.radial) {
            const n = 8;
            for (let i = 0; i < n; i++) {
              const ang = (i / n) * TAU + this.elapsed;
              this.eProjectiles.push({ x: e.x, y: e.y, vx: Math.cos(ang) * e.projSpeed, vy: Math.sin(ang) * e.projSpeed, r: 7, dmg: e.dmg, life: 3 });
            }
          } else {
            const ang = a + rand(-0.08, 0.08);
            this.eProjectiles.push({ x: e.x, y: e.y, vx: Math.cos(ang) * e.projSpeed, vy: Math.sin(ang) * e.projSpeed, r: 7, dmg: e.dmg, life: 3 });
          }
          AudioSys.sfx('shoot');
        }
        break;
      }
      case 'bomber': {
        if (e.fuseT >= 0) {
          e.fuseT -= dt;
          e.speed = 0;
          if (e.fuseT <= 0) {
            // explode
            this.explode(e.x, e.y, e.blastR, e.dmg, false);
            AudioSys.sfx('explode');
            this.enemies.splice(idx, 1);
          }
        } else {
          e.x += Math.cos(a) * e.speed * dt;
          e.y += Math.sin(a) * e.speed * dt;
          if (d < e.blastR * 0.9) e.fuseT = e.fuse;
        }
        break;
      }
      case 'split': {
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
        break;
      }
      case 'charger': {
        if (e.charging) {
          e.x += e.chargeDx * dt;
          e.y += e.chargeDy * dt;
          e.chargingT -= dt;
          if (e.chargingT <= 0) { e.charging = false; e.windupT = 0.9; }
        } else if (e.windupT > 0) {
          e.windupT -= dt;
          if (e.windupT <= 0) {
            e.charging = true;
            e.chargingT = 0.55;
            e.chargeDx = Math.cos(a) * 340;
            e.chargeDy = Math.sin(a) * 340;
            AudioSys.sfx('dash');
          }
        } else {
          e.x += Math.cos(a) * e.speed * dt;
          e.y += Math.sin(a) * e.speed * dt;
          e.windupT = Math.max(0, (d < 300 ? 0.0 : -1));
          if (d < 300 && Math.random() < dt * 0.7) e.windupT = e.windup;
        }
        break;
      }
      case 'bossGolem': {
        e.timer -= dt;
        e.atkTimer -= dt;
        // slow chase
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
        if (e.atkTimer <= 0) {
          e.atkTimer = 2.2;
          // shockwave ring
          const n = 12;
          for (let i = 0; i < n; i++) {
            const ang = (i / n) * TAU;
            this.eProjectiles.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 170, vy: Math.sin(ang) * 170, r: 9, dmg: e.dmg, life: 3.5 });
          }
          AudioSys.sfx('explode');
          this.shake(6, 0.2);
        }
        break;
      }
      case 'bossWraith': {
        e.timer -= dt;
        e.atkTimer -= dt;
        // teleport-ish: fast strafe
        const strafe = Math.sin(this.elapsed * 1.2) ;
        e.x += Math.cos(a + strafe) * e.speed * 1.4 * dt;
        e.y += Math.sin(a + strafe) * e.speed * 1.4 * dt;
        if (e.atkTimer <= 0) {
          e.atkTimer = 1.4;
          // aimed burst
          for (let k = -1; k <= 1; k++) {
            const ang = a + k * 0.22;
            this.eProjectiles.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, r: 8, dmg: e.dmg, life: 3 });
          }
          AudioSys.sfx('shoot');
        }
        break;
      }
      case 'bossHive': {
        e.timer -= dt;
        e.spawnTimer -= dt;
        // mostly stationary, spawns minions
        e.x += Math.cos(a) * e.speed * 0.5 * dt;
        e.y += Math.sin(a) * e.speed * 0.5 * dt;
        if (e.spawnTimer <= 0) {
          e.spawnTimer = 3.2;
          for (let s = 0; s < 3; s++) {
            const ang = rand(TAU);
            const sx = e.x + Math.cos(ang) * 70;
            const sy = e.y + Math.sin(ang) * 70;
            const def = DATA.ENEMIES.runner;
            const scaleHp = 1 + (this.room - 1) * 0.17;
            this.enemies.push({
              ...def, type: 'runner', x: sx, y: sy,
              maxHp: def.hp * scaleHp, hp: def.hp * scaleHp,
              dmg: def.dmg, speed: def.speed * this._modEnemySpeed,
              freeze: 0, burnT: 0, burnDps: 0, flash: 0,
              atkTimer: 1, windupT: 0, charging: false, fuseT: -1, ang: 0, vx: 0, vy: 0,
            });
          }
          AudioSys.sfx('boss');
        }
        // slow contact pressure
        e.x += Math.cos(a) * 20 * dt;
        e.y += Math.sin(a) * 20 * dt;
        break;
      }
      default: {
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
      }
    }

    // keep in arena
    this.clampArena(e, e.r);
  },

  // ---------- DAMAGE ----------
  damageEnemy(e, dmg, crit) {
    if (e.hp <= 0) return;
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg;
    e.flash = 0.08;
    this.addFloat(e.x + rand(-8, 8), e.y - e.r - 4, String(dmg), crit ? '#ffeb3b' : '#eceff1', crit ? 18 : 14);
    if (crit) {
      AudioSys.sfx('crit');
      this.shake(3, 0.08);
      this.hitStop = 0.03;
      // chain lightning
      const chain = this.abil['chain'] || 0;
      if (chain > 0) {
        AudioSys.sfx('chain');
        let targets = 1 + chain;
        let fromX = e.x, fromY = e.y;
        const hitSet = new Set([e]);
        for (let c = 0; c < targets; c++) {
          let best = null, bd = 220 * 220;
          for (const other of this.enemies) {
            if (hitSet.has(other) || other.hp <= 0) continue;
            const dd = dist2(fromX, fromY, other.x, other.y);
            if (dd < bd) { bd = dd; best = other; }
          }
          if (!best) break;
          hitSet.add(best);
          // lightning visual
          this.particles.push({ x: fromX, y: fromY, vx: 0, vy: 0, r: 2, life: 0.12, maxLife: 0.12, color: '#80d8ff', lightning: { x2: best.x, y2: best.y } });
          this.damageEnemy(best, dmg * 0.5, false);
          fromX = best.x; fromY = best.y;
        }
      }
    } else {
      AudioSys.sfx('hit');
    }

    // lifesteal
    const ls = this.abil['lifesteal'] || 0;
    if (ls > 0 && Math.random() < 0.03 * ls) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
      this.addFloat(this.player.x, this.player.y - 26, '+2', '#66bb6a');
    }

    // knockback small
    if (!e.boss) this.knockback(e, crit ? 90 : 40);

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx >= 0) this.killEnemy(e, idx);
    }
  },

  knockback(e, force) {
    const a = angleTo(this.player.x, this.player.y, e.x, e.y);
    e.x += Math.cos(a) * force * 0.05;
    e.y += Math.sin(a) * force * 0.05;
  },

  killEnemy(e, idx) {
    this.enemies.splice(idx, 1);
    this.kills++;
    this.combo++;
    this.comboTimer = 2.5;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const comboBonus = 1 + Math.floor(this.combo / 5) * 0.1;
    this.score += Math.round((e.xp || 3) * 10 * comboBonus);

    AudioSys.sfx('kill');
    // particles
    const n = e.boss ? 40 : 12;
    for (let i = 0; i < n; i++) this.spawnParticle(e.x, e.y, e.color, e.boss ? 6 : 4, e.boss ? 300 : 160);

    // xp
    const xpVal = e.xp || 3;
    for (let i = 0; i < Math.min(6, Math.ceil(xpVal / 2)); i++) {
      this.pickups.push({ kind: 'xp', x: e.x + rand(-14, 14), y: e.y + rand(-14, 14), val: Math.ceil(xpVal / Math.min(6, Math.ceil(xpVal / 2))), r: 7, life: 14 });
    }
    // gold chance
    if (Math.random() < 0.35 || e.boss) {
      const g = e.boss ? 30 : randInt(1, 3);
      this.pickups.push({ kind: 'gold', x: e.x, y: e.y, val: Math.ceil(g * this.player.goldMul), r: 8, life: 14 });
    }
    // gem chance
    if (Math.random() < 0.03 || e.boss) {
      this.pickups.push({ kind: 'gem', x: e.x, y: e.y, val: e.boss ? 10 : 1, r: 9, life: 18 });
    }
    // heart drop
    if (Math.random() < 0.05) {
      this.pickups.push({ kind: 'heal', x: e.x, y: e.y, val: 15, r: 9, life: 14 });
    }

    // explosive death
    const expl = this.abil['explosive'] || 0;
    if (expl > 0) {
      this.explode(e.x, e.y, 60 + expl * 12, this.player.dmg * 0.25 * expl, true);
    }

    if (e.boss) {
      Save.data.stats.bossKills++;
      this.shake(14, 0.5);
      UI.showBossBanner('ПОБЕДА!');
      AudioSys.sfx('boss');
      // big loot
      for (let i = 0; i < 8; i++) {
        this.pickups.push({ kind: 'gold', x: e.x + rand(-50, 50), y: e.y + rand(-50, 50), val: Math.ceil(8 * this.player.goldMul), r: 8, life: 20 });
      }
      this.pickups.push({ kind: 'gem', x: e.x, y: e.y - 20, val: 15, r: 10, life: 30 });
    }

    if (e.type === 'splitter') {
      for (let s = 0; s < (e.spawnCount || 2); s++) {
        const def = DATA.ENEMIES[e.spawn];
        if (!def) continue;
        const scaleHp = 1 + (this.room - 1) * 0.17;
        this.enemies.push({
          ...def, type: e.spawn,
          x: e.x + rand(-20, 20), y: e.y + rand(-20, 20),
          maxHp: def.hp * scaleHp * 0.7, hp: def.hp * scaleHp * 0.7,
          dmg: def.dmg, speed: def.speed * this._modEnemySpeed,
          freeze: 0, burnT: 0, burnDps: 0, flash: 0,
          atkTimer: 1, windupT: 0, charging: false, fuseT: -1, ang: 0, vx: 0, vy: 0,
        });
      }
    }

    this.checkAchievements();
  },

  explode(x, y, radius, dmg, hurtOnlyEnemies) {
    this.shake(6, 0.18);
    AudioSys.sfx('explode');
    for (let i = 0; i < 16; i++) {
      const a = rand(TAU);
      this.spawnParticle(x, y, '#ffab40', 5, 240);
    }
    // visual ring
    this.particles.push({ x, y, vx: 0, vy: 0, r: radius, life: 0.3, maxLife: 0.3, color: '#ff8f00', ring: true });
    for (const e of this.enemies.slice()) {
      if (dist2(x, y, e.x, e.y) < (radius + e.r) ** 2) {
        this.damageEnemy(e, dmg, false);
      }
    }
    if (!hurtOnlyEnemies) {
      const p = this.player;
      if (p.invuln <= 0 && dist2(x, y, p.x, p.y) < (radius + p.r) ** 2) {
        this.hurtPlayer(dmg * 0.5);
      }
    }
  },

  // ---------- XP / LEVEL ----------
  gainXp(val) {
    const p = this.player;
    p.xp += val;
    AudioSys.sfx('pickup');
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = Math.round(p.xpNext * 1.28 + 4);
      this.pendingLevelUps++;
      AudioSys.sfx('levelup');
      this.spawnParticle(p.x, p.y, '#ce93d8', 20, 240);
    }
  },

  openAbilityPick() {
    if (this.state !== 'playing') return;
    this.pendingLevelUps--;
    this.state = 'ability';

    // build candidate list
    const pool = DATA.ABILITIES.filter(a => (this.abil[a.id] || 0) < a.max);
    // weight: try to show variety of tiers
    let choices = shuffle(pool).slice(0, 3);
    // ensure at least 1 if pool big enough
    if (choices.length < 3 && pool.length >= 3) choices = shuffle(pool).slice(0, 3);

    UI.showAbilityCards(choices, (abil) => {
      this.abil[abil.id] = (this.abil[abil.id] || 0) + 1;
      if (abil.tier === 3) { this.epicPicks++; }
      this.applyAbility(abil);
      AudioSys.sfx('levelup');
      if (this.pendingLevelUps > 0) {
        setTimeout(() => this.openAbilityPick(), 150);
      } else {
        this.state = 'playing';
        UI.hideAbilityCards();
        this.checkAchievements();
      }
    });
  },

  applyAbility(a) {
    const p = this.player;
    switch (a.id) {
      case 'dmg': p.dmg *= 1.12; break;
      case 'fireRate': p.fireRate *= 1.10; break;
      case 'moveSpeed': p.moveSpeed *= 1.08; break;
      case 'maxHp': p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); break;
      case 'projSpeed': p.projSpeed *= 1.15; break;
      case 'pickup': break; // handled in pickup radius calc
      case 'crit': p.crit += 0.08; break;
      case 'critDmg': p.critMult += 0.4; break;
      case 'secondWind': break; // handled on death
      default: break; // stack-based handled in systems
    }
  },

  // ---------- FX helpers ----------
  spawnParticle(x, y, color, size, speed) {
    const a = rand(TAU);
    const s = rand(speed * 0.3, speed);
    this.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      r: size, life: rand(0.2, 0.55), maxLife: 0.55, color,
    });
  },

  addFloat(x, y, text, color, size) {
    this.floats.push({ x, y, text, color, life: 0.9, size: size || 14 });
  },

  shake(mag, time) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeT = Math.max(this.shakeT, time);
  },

  // ---------- pause / resume / quit ----------
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    document.getElementById('overlay-pause').classList.remove('hidden');
    AudioSys.sfx('ui');
  },
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    document.getElementById('overlay-pause').classList.add('hidden');
    this.lastTime = performance.now();
    AudioSys.sfx('ui');
  },
  quitToMenu() {
    document.getElementById('overlay-pause').classList.add('hidden');
    document.getElementById('overlay-abilities').classList.add('hidden');
    // bank run gold on voluntary exit (like on death)
    if (this.runGold > 0) {
      Save.data.gold += this.runGold;
      Save.data.stats.totalGold += this.runGold;
      this.runGold = 0;
    }
    this.state = 'idle';
    cancelAnimationFrame(this.raf);
    UI.showScreen('screen-menu');
    UI.refreshMenu();
    AudioSys.sfx('uiBack');
  },

  gameOver() {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    AudioSys.sfx('gameover');
    this.shake(16, 0.6);
    for (let i = 0; i < 30; i++) this.spawnParticle(this.player.x, this.player.y, '#ef5350', 5, 300);

    // bank gold
    const gained = this.runGold;
    Save.data.gold += gained;
    Save.data.stats.totalGold += gained;
    Save.data.stats.totalKills += this.kills;
    Save.data.stats.bossKills = Save.data.stats.bossKills; // updated on kill
    const score = this.score + this.room * 150;
    const isRecord = score > Save.data.stats.bestScore;
    if (isRecord) Save.data.stats.bestScore = score;
    if (this.room > Save.data.stats.bestRoom) Save.data.stats.bestRoom = this.room;
    if (this.maxCombo > Save.data.stats.bestCombo) Save.data.stats.bestCombo = this.maxCombo;
    if (this.elapsed > Save.data.stats.bestTime) Save.data.stats.bestTime = Math.floor(this.elapsed);

    // daily result
    let dailyWon = null;
    if (this.mode === 'daily') {
      const prev = Save.data.lastDailyResult;
      dailyWon = { date: DATA.todayStr(), score, room: this.room, mod: this.dailyMod ? this.dailyMod.name : '' };
      const firstToday = !prev || prev.date !== dailyWon.date;
      if (firstToday || score > prev.score) {
        Save.data.lastDailyResult = dailyWon;
        Save.data.gems += 30;
        dailyWon.rewarded = true;
      }
    }

    // achievements check
    const newAch = this.checkAchievements(true);
    Save.save();

    setTimeout(() => {
      UI.showGameOver({
        room: this.room, level: this.player.level, kills: this.kills,
        combo: this.maxCombo, gold: gained, score, isRecord,
        dailyWon, newAch,
      });
    }, 700);
  },

  checkAchievements(silent) {
    const s = Save.data.stats;
    // augment live stats for checks
    const snapshot = Object.assign({}, s, {
      bestRoom: Math.max(s.bestRoom, this.room),
      bestScore: Math.max(s.bestScore, this.score + this.room * 150),
      bestCombo: Math.max(s.bestCombo, this.maxCombo),
      bestTime: Math.max(s.bestTime, Math.floor(this.elapsed)),
      epicPicks: (s.epicPicks || 0) + this.epicPicks,
      noHitRooms: (s.noHitRooms || 0) + this.noHitRooms,
      totalKills: s.totalKills + this.kills,
      heroesOwned: Save.data.ownedHeroes.length,
      upgradeLevels: Object.values(Save.data.upgrades).reduce((a, b) => a + b, 0),
    });
    const newly = [];
    for (const a of DATA.ACHIEVEMENTS) {
      if (Save.data.achievements[a.id]) continue;
      try {
        if (a.check(snapshot)) {
          Save.data.achievements[a.id] = true;
          Save.data.gems += a.reward;
          newly.push(a);
        }
      } catch (e) {}
    }
    if (newly.length && !silent) {
      UI.showToast('НАГРАДА: ' + newly[0].name + ' +' + newly[0].reward + ' ◆');
      AudioSys.sfx('gem');
    }
    if (newly.length) Save.save();
    return newly;
  },

  // ---------- RENDER ----------
  render(dt) {
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);

    // outer dark
    ctx.fillStyle = '#14100a';
    ctx.fillRect(0, 0, W, H);

    if (this.state === 'idle' && !this.player) { this._drawMenuDecor(ctx); return; }

    ctx.save();
    // screen shake
    if (this.shakeT > 0) {
      const m = this.shakeMag * (this.shakeT / 0.3);
      ctx.translate(rand(-m, m), rand(-m, m));
    }

    this._drawArena(ctx);
    const p = this.player;

    // ---- pickups ----
    for (const pk of this.pickups) {
      const pulse = 1 + Math.sin(this.elapsed * 6 + pk.x) * 0.15;
      ctx.save();
      ctx.translate(pk.x, pk.y);
      ctx.scale(pulse, pulse);
      ctx.shadowBlur = 10;
      if (pk.kind === 'xp') {
        ctx.shadowColor = '#b388ff';
        ctx.fillStyle = '#b388ff';
        ctx.beginPath();
        ctx.moveTo(0, -pk.r); ctx.lineTo(pk.r * 0.7, 0); ctx.lineTo(0, pk.r); ctx.lineTo(-pk.r * 0.7, 0);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(-1, -2, pk.r * 0.3, 0, TAU); ctx.fill();
      } else if (pk.kind === 'gold') {
        ctx.shadowColor = '#ffd54f';
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath(); ctx.arc(0, 0, pk.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#ff8f00'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#b26a00'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('¤', 0, 1);
      } else if (pk.kind === 'gem') {
        ctx.shadowColor = '#4dd0e1';
        ctx.fillStyle = '#4dd0e1';
        ctx.beginPath();
        ctx.moveTo(0, -pk.r); ctx.lineTo(pk.r, 0); ctx.lineTo(0, pk.r); ctx.lineTo(-pk.r, 0);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#00acc1'; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath(); ctx.arc(-2, -2, 2.5, 0, TAU); ctx.fill();
      } else if (pk.kind === 'heal') {
        ctx.shadowColor = '#66bb6a';
        ctx.fillStyle = '#e53935';
        // heart
        const r = pk.r;
        ctx.beginPath();
        ctx.moveTo(0, r * 0.75);
        ctx.bezierCurveTo(-r * 1.4, -r * 0.3, -r * 0.5, -r * 1.2, 0, -r * 0.35);
        ctx.bezierCurveTo(r * 0.5, -r * 1.2, r * 1.4, -r * 0.3, 0, r * 0.75);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.35, r * 0.2, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // ---- particles ----
    for (const pt of this.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      if (pt.lightning) {
        ctx.strokeStyle = pt.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#80d8ff'; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.moveTo(pt.x, pt.y);
        const mx = (pt.x + pt.lightning.x2) / 2 + rand(-10, 10);
        const my = (pt.y + pt.lightning.y2) / 2 + rand(-10, 10);
        ctx.lineTo(mx, my); ctx.lineTo(pt.lightning.x2, pt.lightning.y2);
        ctx.stroke(); ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        continue;
      }
      if (pt.ring) {
        ctx.strokeStyle = pt.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 3;
        const r = pt.r * (1.2 - alpha);
        ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(0.5, pt.r * alpha), 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // ---- enemy projectiles (fire orbs) ----
    for (const b of this.eProjectiles) {
      ctx.shadowColor = '#ff5252'; ctx.shadowBlur = 10;
      const g = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, b.r);
      g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#ff8a65'); g.addColorStop(1, '#d32f2f');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
    }

    // ---- actors (enemies + player), depth-sorted by y ----
    const actors = this.enemies.map(e => ({ y: e.y, draw: () => this._drawEnemy(ctx, e) }));
    if (p) actors.push({ y: p.y, draw: () => this._drawPlayer(ctx, p) });
    actors.sort((a, b) => a.y - b.y);
    for (const a of actors) a.draw();

    // boss HP bar (below HUD)
    const boss = this.enemies.find(e => e.boss);
    if (boss) {
      const bw = Math.min(W * 0.7, 420);
      const bx = (W - bw) / 2, by = 96;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeStyle = '#6d5233'; ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx - 3, by - 3, bw + 6, 16, 8); else ctx.rect(bx - 3, by - 3, bw + 6, 16);
      ctx.fill(); ctx.stroke();
      const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, '#d32f2f'); grad.addColorStop(1, '#ff5252');
      ctx.fillStyle = grad;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, bw * ratio, 10, 5); else ctx.rect(bx, by, bw * ratio, 10);
      ctx.fill();
      ctx.fillStyle = '#ffe082';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
      ctx.fillText(boss.name.toUpperCase(), W / 2, by + 30);
      ctx.shadowBlur = 0;
    }

    // ---- player projectiles (arrows) ----
    for (const b of this.projectiles) {
      const ang = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      if (b.crit) { ctx.shadowColor = '#ffd54f'; ctx.shadowBlur = 10; }
      else { ctx.shadowColor = '#4fc3f7'; ctx.shadowBlur = 6; }
      // shaft
      ctx.strokeStyle = '#d7ccc8';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(6, 0); ctx.stroke();
      // head
      ctx.fillStyle = b.crit ? '#ffd54f' : '#eceff1';
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(3, -4); ctx.lineTo(3, 4);
      ctx.closePath(); ctx.fill();
      // fletching
      ctx.fillStyle = b.crit ? '#ff8f00' : '#4fc3f7';
      ctx.beginPath();
      ctx.moveTo(-12, 0); ctx.lineTo(-17, -4); ctx.lineTo(-14, 0); ctx.lineTo(-17, 4);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // ---- drones ----
    for (const d of this.drones) {
      ctx.save(); ctx.translate(d.x, d.y);
      ctx.fillStyle = '#78909c';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + this.elapsed * 3;
        const rr = 9;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4fc3f7';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // ---- orbitals ----
    for (const o of this.orbitals) {
      const ox = p.x + Math.cos(o.ang) * 58;
      const oy = p.y + Math.sin(o.ang) * 58;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(o.ang + Math.PI / 2);
      ctx.shadowColor = '#eceff1'; ctx.shadowBlur = 8;
      ctx.fillStyle = '#eceff1';
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, 4); ctx.lineTo(0, 9); ctx.lineTo(-5, 4);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    }

    // ---- damage floats ----
    for (const f of this.floats) {
      const a = clamp(f.life / 0.9, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.font = `bold ${f.size}px 'Segoe UI', sans-serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000'; ctx.shadowBlur = 3;
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    // low HP vignette
    if (p && p.hp / p.maxHp < 0.3) {
      const t = 0.25 + Math.sin(this.elapsed * 6) * 0.1;
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(211,47,47,0)');
      g.addColorStop(1, `rgba(211,47,47,${t})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (p && p.hurtFlash > 0) {
      ctx.fillStyle = `rgba(211,47,47,${p.hurtFlash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore(); // shake
  },

  // ---------- arena (dungeon room) ----------
  _drawArena(ctx) {
    const W = this.W, H = this.H;
    const a = this.arena, f = this.floor;

    // floor base
    ctx.fillStyle = '#3e2f1f';
    ctx.fillRect(f.x, f.y, f.w, f.h);

    // floor tiles (two-tone checker)
    const ts = 44;
    const startCol = Math.floor(f.x / ts), startRow = Math.floor(f.y / ts);
    for (let row = 0; row * ts < f.y + f.h + ts; row++) {
      for (let col = 0; col * ts < f.x + f.w + ts; col++) {
        const x = col * ts, y = row * ts;
        if (x + ts < f.x || y + ts < f.y) continue;
        ctx.fillStyle = ((col + row) % 2 === 0) ? '#463624' : '#403120';
        ctx.fillRect(Math.max(x, f.x), Math.max(y, f.y),
          Math.min(ts, f.x + f.w - x), Math.min(ts, f.y + f.h - y));
      }
    }
    // subtle floor noise dots
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 40; i++) {
      const hx = f.x + ((i * 97) % Math.max(1, Math.floor(f.w)));
      const hy = f.y + ((i * 57) % Math.max(1, Math.floor(f.h)));
      ctx.fillRect(hx, hy, 3, 3);
    }

    // inner shadow of walls on floor
    const ig = ctx.createLinearGradient(0, f.y, 0, f.y + 30);
    ig.addColorStop(0, 'rgba(0,0,0,0.45)'); ig.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ig; ctx.fillRect(f.x, f.y, f.w, 30);
    const ig2 = ctx.createLinearGradient(0, f.y + f.h - 30, 0, f.y + f.h);
    ig2.addColorStop(0, 'rgba(0,0,0,0)'); ig2.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = ig2; ctx.fillRect(f.x, f.y + f.h - 30, f.w, 30);

    // walls: brick ring
    ctx.fillStyle = '#5d4328';
    // top wall
    ctx.fillRect(0, 0, W, a.y);
    // bottom
    ctx.fillRect(0, a.y + a.h, W, H - a.y - a.h);
    // left
    ctx.fillRect(0, 0, a.x, H);
    // right
    ctx.fillRect(a.x + a.w, 0, W - a.x - a.w, H);

    // brick pattern on walls
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    const bs = 26;
    // top wall bricks
    for (let y = 0; y < a.y; y += bs) {
      const off = (Math.floor(y / bs) % 2) * (bs / 2);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      for (let x = off; x < W; x += bs) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + bs); ctx.stroke();
      }
    }
    // bottom wall
    for (let y = a.y + a.h; y < H; y += bs) {
      const off = (Math.floor(y / bs) % 2) * (bs / 2);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      for (let x = off; x < W; x += bs) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + bs); ctx.stroke();
      }
    }
    // left wall
    for (let x = 0; x < a.x; x += bs) {
      const off = (Math.floor(x / bs) % 2) * (bs / 2);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      for (let y = off; y < H; y += bs) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + bs, y); ctx.stroke();
      }
    }
    // right wall
    for (let x = a.x + a.w; x < W; x += bs) {
      const off = (Math.floor(x / bs) % 2) * (bs / 2);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      for (let y = off; y < H; y += bs) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + bs, y); ctx.stroke();
      }
    }

    // wall top highlight
    ctx.strokeStyle = 'rgba(255,224,130,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(a.x, a.y, a.w, a.h);
    // outer edge
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    // corner torches
    this._drawTorch(ctx, a.x + 8, a.y + 8, 0);
    this._drawTorch(ctx, a.x + a.w - 8, a.y + 8, 1);
    this._drawTorch(ctx, a.x + 8, a.y + a.h - 8, 2);
    this._drawTorch(ctx, a.x + a.w - 8, a.y + a.h - 8, 3);
  },

  _drawTorch(ctx, x, y, corner) {
    const flick = 0.7 + Math.sin(this.elapsed * 9 + corner * 2.1) * 0.3;
    const g = ctx.createRadialGradient(x, y, 2, x, y, 60 * flick);
    g.addColorStop(0, 'rgba(255,193,77,0.55)');
    g.addColorStop(0.4, 'rgba(255,152,0,0.2)');
    g.addColorStop(1, 'rgba(255,152,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 60 * flick, 0, TAU); ctx.fill();
    // flame
    ctx.fillStyle = '#ff8f00';
    ctx.beginPath(); ctx.arc(x, y, 5 * flick + 2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe082';
    ctx.beginPath(); ctx.arc(x, y - 1, 2.5 * flick + 1, 0, TAU); ctx.fill();
  },

  _drawMenuDecor(ctx) {
    // dim dungeon hint behind menu (render called with idle state)
    ctx.fillStyle = '#1a120b';
    ctx.fillRect(0, 0, this.W, this.H);
  },

  // ---------- pose (pseudo-3D lean / bob / squash) ----------
  _updatePose(anim, dt, vx, vy, flags) {
    if (!anim) return;
    const speed = Math.hypot(vx, vy);
    const moving = speed > 20;

    // run cycle phase
    anim.phase += dt * (moving ? 7 + speed * 0.012 : 2.5);

    // lean into movement direction (rotation, like running tilt)
    const leanTarget = moving ? clamp((vx * 0.0009), -0.38, 0.38) : 0;
    anim.lean += (leanTarget - anim.lean) * Math.min(1, dt * 10);

    // vertical bob while moving (hop), gentle breath when idle
    const bobTarget = moving
      ? Math.abs(Math.sin(anim.phase)) * 6
      : Math.sin(anim.phase) * 1.5;
    anim.bob += (bobTarget - anim.bob) * Math.min(1, dt * 14);

    // dash = stretch along move, hit = squash
    anim.stretch = flags.dash ? 1 : Math.max(0, anim.stretch - dt * 6);
    if (flags.recoil) anim.recoil = 1;
    else anim.recoil = Math.max(0, anim.recoil - dt * 8);
    if (flags.hit) anim.hitSquash = 1;
    else anim.hitSquash = Math.max(0, anim.hitSquash - dt * 7);
  },

  // depth perspective: lower on screen = slightly bigger (closer to camera)
  _perspY(y) {
    return 1 + (y / Math.max(this.H, 1) - 0.5) * 0.14;
  },

  // ---------- enemy visual ----------
  _drawEnemy(ctx, e) {
    // ensure pose state
    if (!e.anim) e.anim = { phase: rand(TAU), lean: 0, bob: 0, stretch: 0, recoil: 0, hitSquash: 0 };
    const ed = e._vx || 0, eedy = e._vy || 0;
    this._updatePose(e.anim, Math.min(this._lastDt || 0.016, 0.05), ed, eedy, {
      dash: e.charging === true,
      recoil: false,
      hit: e.flash > 0,
    });

    const anim = e.anim;
    const persp = this._perspY(e.y);
    const bob = -anim.bob;
    const hitSq = anim.hitSquash;
    const sx = persp * (1 + anim.stretch * 0.25) * (1 + hitSq * 0.18);
    const sy = persp * (1 - anim.stretch * 0.18) * (1 - hitSq * 0.15);

    ctx.save();
    ctx.translate(e.x, e.y);

    // shadow stays on ground (no bob)
    const shAlpha = 0.35 - anim.bob * 0.02;
    ctx.fillStyle = `rgba(0,0,0,${Math.max(0.15, shAlpha)})`;
    ctx.beginPath(); ctx.ellipse(0, e.r * 0.7, e.r * 0.85 * persp, e.r * 0.35 * persp, 0, 0, TAU); ctx.fill();

    // body: bob up, lean, squash — pivot at feet
    ctx.save();
    ctx.translate(0, bob);
    ctx.translate(0, e.r * 0.55);
    ctx.rotate(anim.lean);
    ctx.scale(sx, sy);
    ctx.translate(0, -e.r * 0.55);

    const isFrozen = e.freeze > 0;
    const flashing = e.flash > 0;
    const r = e.r;

    // sprite map: enemy type → loaded image key
    const spriteKey = e.boss
      ? (e.key === 'golem' ? 'golem' : null)
      : ({ slime: 'slime', runner: 'runner', shooter: 'shooter' }[e.type] || null);
    const img = spriteKey ? this.sprites[spriteKey] : null;
    const spriteOk = img && img.complete && img.naturalWidth;

    if (spriteOk) {
      const look = angleTo(this.player.x, this.player.y, e.x, e.y);
      const flip = Math.cos(look) < 0;
      const size = r * 2.7;
      ctx.save();
      if (flip) ctx.scale(-1, 1);
      if (isFrozen) ctx.filter = 'hue-rotate(160deg) saturate(0.6) brightness(1.2)';
      else if (flashing) ctx.filter = 'brightness(2.4) saturate(0.2)';
      else if (e.behavior === 'bomber' && e.fuseT >= 0) {
        const t = 1 - e.fuseT / e.fuse;
        ctx.filter = `hue-rotate(${-40 * t}deg) saturate(${1 + t})`;
      }
      ctx.drawImage(img, -size / 2, -size / 2 - r * 0.25, size, size);
      ctx.restore();
    } else {
      // vector fallback for types without sprites
      let bodyColor = flashing ? '#ffffff' : (isFrozen ? '#80deea' : e.color);
      if (e.behavior === 'bomber' && e.fuseT >= 0) {
        const t = 1 - e.fuseT / e.fuse;
        bodyColor = `rgb(255, ${Math.floor(80 + 100 * (1 - t))}, ${Math.floor(80 * (1 - t))})`;
      }
      ctx.shadowColor = bodyColor; ctx.shadowBlur = e.boss ? 18 : 6;
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2.5;

      if (e.boss) {
        ctx.beginPath();
        const sides = 6;
        for (let i = 0; i < sides; i++) {
          const ang = (i / sides) * TAU + this.elapsed * 0.4;
          const rr = r * (1 + 0.07 * Math.sin(this.elapsed * 3 + i));
          if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, TAU); ctx.fill();
      } else if (e.type === 'tank') {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-r, -r, r * 2, r * 2, 7);
        else ctx.rect(-r, -r, r * 2, r * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(([ox, oy]) => {
          ctx.beginPath(); ctx.arc(r * ox, r * oy, 3, 0, TAU); ctx.fill();
        });
      } else if (e.type === 'charger') {
        const look = angleTo(this.player.x, this.player.y, e.x, e.y);
        ctx.rotate(look);
        ctx.beginPath();
        ctx.moveTo(r * 1.3, 0);
        ctx.lineTo(-r * 0.7, r * 0.9);
        ctx.lineTo(-r * 0.3, 0);
        ctx.lineTo(-r * 0.7, -r * 0.9);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.rotate(-look);
      } else {
        // generic blob (bomber/splitter/spinner/other)
        const squash = 1 + Math.sin(this.elapsed * 5 + e.x) * 0.07;
        ctx.beginPath();
        ctx.ellipse(0, 2, r * squash, r / squash, 0, 0, TAU);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.35, r * 0.3, r * 0.2, -0.5, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 0;

      // eyes
      if (!e.boss) {
        const look = angleTo(e.x, e.y, this.player.x, this.player.y);
        const ex = Math.cos(look) * 3, ey = Math.sin(look) * 3;
        const eyeR = Math.max(2.5, r * 0.22);
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(-r * 0.32 + ex * 0.4, -r * 0.15 + ey * 0.4, eyeR, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.32 + ex * 0.4, -r * 0.15 + ey * 0.4, eyeR, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath(); ctx.arc(-r * 0.32 + ex, -r * 0.15 + ey, eyeR * 0.5, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.32 + ex, -r * 0.15 + ey, eyeR * 0.5, 0, TAU); ctx.fill();
      } else {
        const look = angleTo(e.x, e.y, this.player.x, this.player.y);
        ctx.fillStyle = '#ffeb3b';
        ctx.shadowColor = '#ffeb3b'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(Math.cos(look) * 10 - r * 0.3, Math.sin(look) * 8, 6, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(Math.cos(look) * 10 + r * 0.3, Math.sin(look) * 8, 6, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // charger windup ring (always, over sprite)
    if (e.behavior === 'charger' && e.windupT > 0 && !e.charging) {
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffd54f'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(0, 0, r + 7, 0, TAU * (1 - e.windupT / e.windup)); ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.restore(); // end body transform (lean/bob/squash)

    // hp bar for non-boss — always upright, offset by bob+persp
    if (e.hp < e.maxHp && !e.boss) {
      const w = Math.max(r * 2, 26);
      const by = -r * persp - 12 + bob;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2 - 1, by - 1, w + 2, 6, 3); else ctx.rect(-w / 2 - 1, by - 1, w + 2, 6);
      ctx.fill();
      ctx.fillStyle = '#66bb6a';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2, by, w * clamp(e.hp / e.maxHp, 0, 1), 4, 2);
      else ctx.rect(-w / 2, by, w * clamp(e.hp / e.maxHp, 0, 1), 4);
      ctx.fill();
    }

    ctx.restore();
  },

  // ---------- player visual: full skeleton (2 legs, 2 arms, joints) ----------
  _drawPlayer(ctx, p) {
    if (!p.anim) p.anim = { phase: 0, lean: 0, bob: 0, stretch: 0, recoil: 0, hitSquash: 0 };
    const anim = p.anim;
    const persp = this._perspY(p.y);
    const bob = -anim.bob;
    const hitSq = anim.hitSquash;
    const dashStretch = anim.stretch;
    const sx = persp * (1 + dashStretch * 0.3) * (1 + hitSq * 0.18);
    const sy = persp * (1 - dashStretch * 0.2) * (1 - hitSq * 0.14);

    const speed = Math.hypot(p.vx, p.vy);
    const moving = speed > 20;
    const walk = anim.phase;
    const face = p.facing;
    const flip = Math.cos(face) < -0.05;
    const hurt = p.hurtFlash > 0;
    const aim = Math.sin(face);
    const aimX = Math.cos(face);

    ctx.save();
    ctx.translate(p.x, p.y);

    // soft ground shadow
    const shA = 0.38 - anim.bob * 0.025;
    const shScale = persp * (1 - anim.bob * 0.02);
    const shG = ctx.createRadialGradient(0, p.r * 0.85, 2, 0, p.r * 0.85, p.r * 1.15 * shScale);
    shG.addColorStop(0, `rgba(0,0,0,${Math.max(0.12, shA)})`);
    shG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shG;
    ctx.beginPath();
    ctx.ellipse(0, p.r * 0.85, p.r * 1.1 * shScale, p.r * 0.42 * shScale, 0, 0, TAU);
    ctx.fill();

    // dash ghosts
    if (p.dashTime > 0) {
      for (let g = 1; g <= 2; g++) {
        ctx.globalAlpha = 0.14 / g;
        ctx.fillStyle = p.heroColor;
        ctx.beginPath();
        ctx.ellipse(-Math.cos(face) * g * 12, bob - p.r - Math.sin(face) * g * 7, p.r * 0.85, p.r * 1.1, 0, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const blink = p.invuln > 0 && Math.floor(this.elapsed * 20) % 2 === 0;
    if (blink) ctx.globalAlpha = 0.45;

    // body transform
    ctx.translate(0, bob);
    const leanDraw = anim.lean + (p.dashTime > 0 ? p.dashDy * 0.2 : 0);
    ctx.rotate(leanDraw * 0.55);
    ctx.scale(sx, sy);
    if (flip) ctx.scale(-1, 1);

    const col = hurt ? '#ffffff' : p.heroColor;
    const dark = this._shade(col, -0.38);
    const deeper = this._shade(col, -0.58);
    const light = this._shade(col, 0.35);
    const skin = '#f2c9a0';
    const skinShade = '#dba87e';
    const outline = 'rgba(18,10,4,0.92)';
    const gold = '#ffd54f';
    const goldDark = '#c9971a';
    const leather = '#6d4c41';
    const leatherDark = '#4e342e';
    const metal = '#b0bec5';
    const metalDark = '#78909c';
    const clothGrad = (x0, y0, x1, y1) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, light);
      g.addColorStop(0.45, col);
      g.addColorStop(1, dark);
      return g;
    };

    // ============ SKELETON METRICS ============
    const H = p.r * 2.4;
    const hipY = -H * 0.40;           // hip center
    const shoulderY = -H * 0.70;
    const headY = -H * 0.90;
    const headR = p.r * 0.56;
    const bodyW = p.r * 1.0;
    const hipW = p.r * 0.30;          // hip joint half-width → TWO legs
    const shoulderW = p.r * 0.38;     // shoulder joint half-width → TWO arms
    const thighL = H * 0.22;
    const shinL = H * 0.20;
    const upperArmL = p.r * 0.72;
    const foreArmL = p.r * 0.68;

    const stride = moving ? 1 : 0;
    const breathe = Math.sin(walk) * 1.3 * (1 - stride);
    const bowTilt = aim * 0.9 * (flip ? -1 : 1);
    const drawPull = clamp(1 - p.fireCd * 6, 0, 1);

    // walk phases: legs opposite, arms opposite to legs
    const phA = walk * 2;             // front leg phase
    const phB = walk * 2 + Math.PI;   // back leg phase
    const swingA = Math.sin(phA) * 0.7 * stride;
    const swingB = Math.sin(phB) * 0.7 * stride;
    const liftA = Math.max(0, Math.sin(phA)) * 7 * stride;
    const liftB = Math.max(0, Math.sin(phB)) * 7 * stride;

    // solve leg IK-ish: hip → knee → foot
    const solveLeg = (hipX, swing, lift) => {
      // thigh angle: rest = straight down (PI/2 in screen), swing rotates forward/back
      const thighAng = Math.PI / 2 + swing; // 0=right, PI/2=down, PI=left
      const kneeX = hipX + Math.cos(thighAng) * thighL;
      const kneeY = hipY + Math.sin(thighAng) * thighL;
      // shin: bend knee when leg is lifting (swing forward)
      const kneeBend = Math.max(0, -Math.sin(swing)) * 0.55 + (lift / 7) * 0.4;
      const shinAng = thighAng + kneeBend * (swing >= 0 ? 1 : -1) * 0.7;
      const footX = kneeX + Math.cos(shinAng) * shinL;
      const footY = kneeY + Math.sin(shinAng) * shinL - lift;
      return { hipX, hipY, kneeX, kneeY, footX, footY };
    };

    const drawLimb = (a, b, c, w, color, withKnee) => {
      // outline pass
      ctx.strokeStyle = outline;
      ctx.lineWidth = w + 4;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      // color pass
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      // joint dots
      if (withKnee) {
        ctx.fillStyle = color;
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(b.x, b.y, w * 0.45, 0, TAU); ctx.fill(); ctx.stroke();
      }
    };

    const drawFoot = (fx, fy, back) => {
      ctx.fillStyle = outline;
      ctx.beginPath(); ctx.ellipse(fx + 2, fy, p.r * 0.38, p.r * 0.24, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = back ? leatherDark : leather;
      ctx.beginPath(); ctx.ellipse(fx + 2, fy - 1, p.r * 0.34, p.r * 0.19, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3e2723';
      ctx.beginPath(); ctx.ellipse(fx + 3, fy + p.r * 0.08, p.r * 0.34, p.r * 0.1, 0, 0, TAU); ctx.fill();
      if (!back) {
        ctx.fillStyle = gold;
        ctx.strokeStyle = goldDark; ctx.lineWidth = 1;
        ctx.fillRect(fx + p.r * 0.05, fy - p.r * 0.2, p.r * 0.15, p.r * 0.11);
        ctx.strokeRect(fx + p.r * 0.05, fy - p.r * 0.2, p.r * 0.15, p.r * 0.11);
      }
    };

    // ---------- BACK LEG (drawn first, darker) ----------
    const legB = solveLeg(-hipW * 0.35, swingB, liftB);
    drawLimb(
      { x: legB.hipX, y: legB.hipY },
      { x: legB.kneeX, y: legB.kneeY },
      { x: legB.footX, y: legB.footY - p.r * 0.12 },
      p.r * 0.36, deeper, true
    );
    drawFoot(legB.footX, legB.footY, true);
    // thigh mass
    ctx.strokeStyle = deeper;
    ctx.lineWidth = p.r * 0.44;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(legB.hipX, legB.hipY);
    ctx.lineTo(legB.kneeX, legB.kneeY);
    ctx.stroke();

    // ---------- BACK ARM + BOW ----------
    ctx.save();
    ctx.translate(-shoulderW, shoulderY + breathe * 0.3);
    ctx.rotate(bowTilt * 0.35);
    // upper arm
    const elbowBX = upperArmL * 0.85;
    const elbowBY = p.r * 0.22;
    drawLimb(
      { x: 0, y: 0 },
      { x: elbowBX, y: elbowBY },
      { x: elbowBX + foreArmL * 0.7, y: elbowBY + foreArmL * 0.15 },
      p.r * 0.3, dark, true
    );
    // bracer
    ctx.save();
    ctx.translate(elbowBX + foreArmL * 0.35, elbowBY + foreArmL * 0.08);
    ctx.rotate(0.25);
    ctx.fillStyle = leather;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-p.r * 0.14, -p.r * 0.18, p.r * 0.28, p.r * 0.36, p.r * 0.06);
    else ctx.rect(-p.r * 0.14, -p.r * 0.18, p.r * 0.28, p.r * 0.36);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = gold; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-p.r * 0.14, 0); ctx.lineTo(p.r * 0.14, 0); ctx.stroke();
    ctx.restore();

    // bow hand at end of back arm
    const bowHandX = elbowBX + foreArmL * 0.7;
    const bowHandY = elbowBY + foreArmL * 0.15;
    ctx.fillStyle = leather;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(bowHandX, bowHandY, p.r * 0.2, 0, TAU);
    ctx.fill(); ctx.stroke();

    // bow at hand, tilted with aim
    ctx.save();
    ctx.translate(bowHandX, bowHandY);
    ctx.rotate(bowTilt * 0.65);
    this._drawBow(ctx, p, col, hurt, { light, dark, gold, goldDark, leather, outline, metal });
    ctx.restore();
    ctx.restore();

    // ---------- CAPE ----------
    ctx.save();
    ctx.translate(0, hipY + breathe * 0.3);
    const flow = -aimX * 7 - (p.dashTime > 0 ? 10 : 0) - (moving ? 3 : 0);
    const wave = Math.sin(walk * 3) * 3 * stride;
    const capeG = ctx.createLinearGradient(-p.r, -H * 0.3, -p.r * 0.4 + flow, H * 0.1);
    capeG.addColorStop(0, deeper);
    capeG.addColorStop(1, dark);
    ctx.fillStyle = capeG;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-p.r * 0.35, -H * 0.3);
    ctx.bezierCurveTo(
      -p.r * 1.0 + flow * 0.5, -H * 0.12 + wave,
      -p.r * 1.1 + flow, H * 0.0 + wave,
      -p.r * 0.45 + flow * 1.5, H * 0.08 + wave * 1.5
    );
    ctx.bezierCurveTo(
      -p.r * 0.1 + flow * 0.6, H * 0.02,
      p.r * 0.1, -H * 0.1,
      p.r * 0.25, -H * 0.28
    );
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(-p.r * 0.35, -H * 0.28);
    ctx.quadraticCurveTo(-p.r * 0.7 + flow * 0.5, -H * 0.08, -p.r * 0.4 + flow, H * 0.04);
    ctx.quadraticCurveTo(-p.r * 0.2, -H * 0.08, -p.r * 0.1, -H * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ---------- QUIVER ----------
    ctx.save();
    ctx.translate(-p.r * 0.42, shoulderY + breathe * 0.3 + p.r * 0.1);
    ctx.rotate(-0.35 + (moving ? Math.sin(phA) * 0.1 : 0));
    ctx.fillStyle = leather;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-p.r * 0.16, -p.r * 0.1, p.r * 0.32, p.r * 0.85, p.r * 0.1);
    else ctx.rect(-p.r * 0.16, -p.r * 0.1, p.r * 0.32, p.r * 0.85);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = goldDark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-p.r * 0.16, p.r * 0.15); ctx.lineTo(p.r * 0.16, p.r * 0.15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-p.r * 0.16, p.r * 0.5); ctx.lineTo(p.r * 0.16, p.r * 0.5); ctx.stroke();
    for (let i = -1; i <= 1; i++) {
      const ax = i * p.r * 0.11;
      ctx.strokeStyle = '#d7ccc8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ax, p.r * 0.05); ctx.lineTo(ax + i * 2, -p.r * 0.45); ctx.stroke();
      ctx.fillStyle = i === 0 ? col : gold;
      ctx.beginPath();
      ctx.moveTo(ax + i * 2, -p.r * 0.45);
      ctx.lineTo(ax + i * 2 - 5, -p.r * 0.58);
      ctx.lineTo(ax + i * 2 + 1, -p.r * 0.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // ---------- TORSO ----------
    ctx.save();
    ctx.translate(0, hipY + breathe * 0.3);
    const torsoTop = shoulderY - hipY;
    const torsoH = (hipY - shoulderY) + breathe;
    const tw = bodyW / 2;

    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-tw, torsoTop, bodyW, torsoH, p.r * 0.42);
    else {
      ctx.moveTo(-tw + p.r * 0.3, torsoTop);
      ctx.lineTo(tw - p.r * 0.3, torsoTop);
      ctx.quadraticCurveTo(tw, torsoTop, tw, torsoTop + p.r * 0.35);
      ctx.lineTo(tw, -p.r * 0.25);
      ctx.quadraticCurveTo(tw, 0, tw - p.r * 0.3, 0);
      ctx.lineTo(-tw + p.r * 0.3, 0);
      ctx.quadraticCurveTo(-tw, 0, -tw, -p.r * 0.25);
      ctx.lineTo(-tw, torsoTop + p.r * 0.35);
      ctx.quadraticCurveTo(-tw, torsoTop, -tw + p.r * 0.3, torsoTop);
      ctx.closePath();
    }
    ctx.fillStyle = clothGrad(-tw, torsoTop, tw, 0);
    ctx.fill();
    ctx.strokeStyle = outline; ctx.lineWidth = 2.2;
    ctx.stroke();

    // tunic skirt
    ctx.fillStyle = dark;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.9, -p.r * 0.05);
    ctx.lineTo(tw * 0.9, -p.r * 0.05);
    ctx.lineTo(tw * 1.1, p.r * 0.32);
    ctx.quadraticCurveTo(0, p.r * 0.42, -tw * 1.1, p.r * 0.32);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = gold; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-tw * 1.0, p.r * 0.26);
    ctx.quadraticCurveTo(0, p.r * 0.36, tw * 1.0, p.r * 0.26);
    ctx.stroke();

    // chest harness
    ctx.strokeStyle = leather; ctx.lineWidth = p.r * 0.16; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-tw * 0.7, torsoTop + p.r * 0.15);
    ctx.lineTo(tw * 0.55, -p.r * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tw * 0.7, torsoTop + p.r * 0.15);
    ctx.lineTo(-tw * 0.55, -p.r * 0.15);
    ctx.stroke();

    // emblem
    const emX = 0, emY = torsoTop + torsoH * 0.42;
    ctx.fillStyle = gold;
    ctx.strokeStyle = goldDark; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(emX, emY - p.r * 0.16);
    ctx.lineTo(emX + p.r * 0.13, emY);
    ctx.lineTo(emX, emY + p.r * 0.16);
    ctx.lineTo(emX - p.r * 0.13, emY);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // shoulder pauldron (front)
    ctx.fillStyle = metal;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(shoulderW, torsoTop + p.r * 0.08, p.r * 0.34, p.r * 0.28, 0.3, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = metalDark;
    ctx.beginPath();
    ctx.ellipse(shoulderW, torsoTop + p.r * 0.1, p.r * 0.16, p.r * 0.12, 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(shoulderW, torsoTop + p.r * 0.03, p.r * 0.05, 0, TAU);
    ctx.fill();

    // belt
    const beltY = -p.r * 0.18;
    ctx.fillStyle = leatherDark;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-tw * 1.02, beltY, bodyW * 1.04, p.r * 0.26, p.r * 0.06);
    else ctx.rect(-tw * 1.02, beltY, bodyW * 1.04, p.r * 0.26);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = gold;
    ctx.strokeStyle = goldDark; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-p.r * 0.15, beltY - p.r * 0.03, p.r * 0.3, p.r * 0.32, p.r * 0.05);
    else ctx.rect(-p.r * 0.15, beltY - p.r * 0.03, p.r * 0.3, p.r * 0.32);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = leatherDark;
    ctx.fillRect(-p.r * 0.05, beltY + p.r * 0.05, p.r * 0.1, p.r * 0.16);
    // pouch
    ctx.fillStyle = leather;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(tw * 0.7, beltY + p.r * 0.28, p.r * 0.2, p.r * 0.22, 0.2, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#4dd0e1';
    ctx.beginPath();
    ctx.arc(tw * 0.7, beltY + p.r * 0.3, p.r * 0.08, 0, TAU);
    ctx.fill();

    // side shading
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.beginPath();
    ctx.moveTo(tw * 0.35, torsoTop + p.r * 0.2);
    ctx.quadraticCurveTo(tw * 1.05, torsoTop + torsoH * 0.5, tw * 0.9, -p.r * 0.05);
    ctx.lineTo(tw, -p.r * 0.05);
    ctx.lineTo(tw, torsoTop + p.r * 0.3);
    ctx.closePath();
    ctx.fill();

    // hip joints visible under skirt
    ctx.fillStyle = deeper;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(-hipW * 0.5, p.r * 0.2, p.r * 0.14, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(hipW * 0.5, p.r * 0.2, p.r * 0.14, 0, TAU); ctx.fill(); ctx.stroke();

    ctx.restore();

    // ---------- FRONT LEG (after torso so it's in front) ----------
    const legA = solveLeg(hipW * 0.55, swingA, liftA);
    // thigh mass first
    ctx.strokeStyle = outline;
    ctx.lineWidth = p.r * 0.5;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(legA.hipX, legA.hipY + p.r * 0.15);
    ctx.lineTo(legA.kneeX, legA.kneeY);
    ctx.lineTo(legA.footX, legA.footY - p.r * 0.12);
    ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = p.r * 0.38;
    ctx.beginPath();
    ctx.moveTo(legA.hipX, legA.hipY + p.r * 0.15);
    ctx.lineTo(legA.kneeX, legA.kneeY);
    ctx.stroke();
    // shin
    ctx.strokeStyle = outline; ctx.lineWidth = p.r * 0.44;
    ctx.beginPath();
    ctx.moveTo(legA.kneeX, legA.kneeY);
    ctx.lineTo(legA.footX, legA.footY - p.r * 0.12);
    ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = p.r * 0.32;
    ctx.beginPath();
    ctx.moveTo(legA.kneeX, legA.kneeY);
    ctx.lineTo(legA.footX, legA.footY - p.r * 0.12);
    ctx.stroke();
    // knee joint
    ctx.fillStyle = dark;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(legA.kneeX, legA.kneeY, p.r * 0.18, 0, TAU); ctx.fill(); ctx.stroke();
    // knee guard
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(legA.kneeX + 2, legA.kneeY - 2, p.r * 0.14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = metalDark;
    ctx.beginPath();
    ctx.arc(legA.kneeX + 2, legA.kneeY - 2, p.r * 0.06, 0, TAU);
    ctx.fill();
    drawFoot(legA.footX, legA.footY, false);

    // ---------- FRONT ARM (draws string) ----------
    const armSwing = moving ? Math.sin(phB) * 0.25 : 0; // counter-phase to front leg
    ctx.save();
    ctx.translate(shoulderW, shoulderY + breathe * 0.3);
    ctx.rotate(bowTilt * 0.4 + armSwing);

    // elbow target: reach toward bow string
    const handTX = p.r * (0.15 + drawPull * 0.05) - upperArmL * 0.2;
    const handTY = p.r * 0.55 - drawPull * p.r * 0.25;
    // elbow sticks out down-forward
    const elbowFX = upperArmL * 0.55;
    const elbowFY = p.r * 0.45;

    drawLimb(
      { x: 0, y: 0 },
      { x: elbowFX, y: elbowFY },
      { x: handTX + elbowFX * 0.3, y: handTY },
      p.r * 0.32, col, true
    );

    // bracer
    ctx.save();
    ctx.translate(elbowFX + (handTX - elbowFX) * 0.4, elbowFY + (handTY - elbowFY) * 0.4);
    ctx.rotate(Math.atan2(handTY - elbowFY, handTX - elbowFX));
    ctx.fillStyle = leather;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-p.r * 0.13, -p.r * 0.17, p.r * 0.26, p.r * 0.34, p.r * 0.05);
    else ctx.rect(-p.r * 0.13, -p.r * 0.17, p.r * 0.26, p.r * 0.34);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = gold; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-p.r * 0.13, 0); ctx.lineTo(p.r * 0.13, 0); ctx.stroke();
    ctx.restore();

    // glove / drawing hand
    const handX = handTX + elbowFX * 0.3;
    const handY = handTY;
    ctx.fillStyle = leather;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(handX, handY, p.r * 0.21, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(handX - 2, handY - 3, p.r * 0.1, 0, TAU);
    ctx.fill();
    // fingers pulling string
    if (drawPull > 0.15) {
      ctx.strokeStyle = leatherDark; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(handX - p.r * 0.2, handY - p.r * 0.05);
      ctx.stroke();
    }
    ctx.restore();

    // ---------- HEAD ----------
    ctx.save();
    ctx.translate(0, headY + breathe * 0.5);
    ctx.rotate(bowTilt * 0.22);

    // hair tuft
    ctx.fillStyle = '#5d4037';
    ctx.strokeStyle = outline; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(-headR * 0.35, headR * 0.15, headR * 0.5, headR * 0.55, -0.4, 0, TAU);
    ctx.fill(); ctx.stroke();

    // hood back
    const hoodG = ctx.createRadialGradient(-headR * 0.2, -headR * 0.3, headR * 0.2, 0, 0, headR * 1.3);
    hoodG.addColorStop(0, light);
    hoodG.addColorStop(0.5, col);
    hoodG.addColorStop(1, deeper);
    ctx.fillStyle = hoodG;
    ctx.strokeStyle = outline; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-headR * 0.1, -headR * 0.05, headR * 1.18, headR * 1.22, 0, 0, TAU);
    ctx.fill(); ctx.stroke();

    // face
    const faceG = ctx.createRadialGradient(headR * 0.2, 0, headR * 0.1, headR * 0.15, headR * 0.1, headR * 0.9);
    faceG.addColorStop(0, hurt ? '#fff' : '#ffe0c2');
    faceG.addColorStop(1, hurt ? '#fff' : skinShade);
    ctx.fillStyle = faceG;
    ctx.beginPath();
    ctx.ellipse(headR * 0.18, headR * 0.12, headR * 0.74, headR * 0.7, 0.05, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = outline; ctx.lineWidth = 1.6;
    ctx.stroke();

    // hood rim + gold trim
    const rimG = ctx.createLinearGradient(-headR, -headR, headR, 0);
    rimG.addColorStop(0, light);
    rimG.addColorStop(1, dark);
    ctx.fillStyle = rimG;
    ctx.strokeStyle = outline; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-headR * 0.12, -headR * 0.38, headR * 1.06, headR * 0.78, -0.12, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = gold; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-headR * 0.12, -headR * 0.38, headR * 0.98, headR * 0.7, -0.12, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    // hood feather
    ctx.fillStyle = light;
    ctx.strokeStyle = outline; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-headR * 0.5, -headR * 0.85);
    ctx.quadraticCurveTo(-headR * 1.1, -headR * 1.3, -headR * 0.7, -headR * 1.45);
    ctx.quadraticCurveTo(-headR * 0.55, -headR * 1.1, -headR * 0.25, -headR * 0.95);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // eyes
    const eyeLookX = aimX * 1.6 * (flip ? -1 : 1);
    const eyeLookY = aim * 2.2;
    const eyeY = headR * 0.1;
    const eyeX1 = 0, eyeX2 = headR * 0.42;
    const eyeW = headR * 0.23, eyeH = headR * 0.28;

    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(eyeX1, eyeY, eyeW, eyeH, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(eyeX2, eyeY, eyeW, eyeH, 0, 0, TAU); ctx.fill();
    const irisG = ctx.createRadialGradient(
      eyeX1 + eyeLookX, eyeY + eyeLookY, 1,
      eyeX1 + eyeLookX, eyeY + eyeLookY, eyeW * 0.75
    );
    irisG.addColorStop(0, '#3949ab');
    irisG.addColorStop(0.6, '#1a237e');
    irisG.addColorStop(1, '#0d1333');
    ctx.fillStyle = irisG;
    ctx.beginPath(); ctx.arc(eyeX1 + eyeLookX, eyeY + eyeLookY, eyeW * 0.62, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(eyeX2 + eyeLookX, eyeY + eyeLookY, eyeW * 0.62, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0a0a14';
    ctx.beginPath(); ctx.arc(eyeX1 + eyeLookX, eyeY + eyeLookY, eyeW * 0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(eyeX2 + eyeLookX, eyeY + eyeLookY, eyeW * 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(eyeX1 + eyeLookX - 2, eyeY + eyeLookY - 2.5, eyeW * 0.18, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(eyeX2 + eyeLookX - 2, eyeY + eyeLookY - 2.5, eyeW * 0.18, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(eyeX1 - eyeW, eyeY - eyeH * 0.5);
    ctx.quadraticCurveTo(eyeX1, eyeY - eyeH * 1.15, eyeX1 + eyeW, eyeY - eyeH * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(eyeX2 - eyeW, eyeY - eyeH * 0.5);
    ctx.quadraticCurveTo(eyeX2, eyeY - eyeH * 1.15, eyeX2 + eyeW, eyeY - eyeH * 0.5);
    ctx.stroke();

    // brows
    ctx.strokeStyle = '#4e342e'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeX1 - eyeW * 0.8, eyeY - eyeH * 1.35);
    ctx.lineTo(eyeX1 + eyeW * 0.7, eyeY - eyeH * 0.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(eyeX2 + eyeW * 0.8, eyeY - eyeH * 1.35);
    ctx.lineTo(eyeX2 - eyeW * 0.5, eyeY - eyeH * 0.95);
    ctx.stroke();

    // nose + smirk + blush
    ctx.strokeStyle = skinShade; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(headR * 0.28, eyeY + eyeH * 0.7);
    ctx.lineTo(headR * 0.22, eyeY + eyeH * 1.15);
    ctx.stroke();
    ctx.strokeStyle = '#bf360c'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(headR * 0.08, eyeY + eyeH * 1.7);
    ctx.quadraticCurveTo(headR * 0.28, eyeY + eyeH * 1.95, headR * 0.48, eyeY + eyeH * 1.6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,138,128,0.28)';
    ctx.beginPath();
    ctx.ellipse(headR * 0.02, eyeY + eyeH * 1.3, headR * 0.16, headR * 0.1, 0, 0, TAU);
    ctx.fill();

    ctx.restore(); // head

    // rim light
    if (!hurt) {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-bodyW * 0.5, shoulderY - hipY + p.r * 0.3);
      ctx.quadraticCurveTo(-bodyW * 0.62, hipY * 0.5, -bodyW * 0.48, hipY + p.r * 0.2);
      ctx.stroke();
    }

    // hurt flash
    if (hurt) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(0, -H * 0.55, p.r * 1.15, H * 0.55, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = blink ? 0.45 : 1;
    }

    ctx.globalAlpha = 1;
    ctx.restore(); // flip + body
    ctx.restore(); // world
  },

  // bow with string + optional nocked arrow — premium look
  _drawBow(ctx, p, col, hurt, palette) {
    const R = p.r * 1.25;
    const pull = clamp(1 - p.fireCd * 6, 0, 1);
    const { light, dark, gold, goldDark, leather, outline, metal } = palette || {};
    const wood = '#8d6e63';
    const woodDark = '#5d4037';

    // bow limb gradient (wood)
    const bowG = ctx.createLinearGradient(0, -R, 0, R);
    bowG.addColorStop(0, '#a1887f');
    bowG.addColorStop(0.5, wood);
    bowG.addColorStop(1, woodDark);

    // outer stroke (outline)
    ctx.strokeStyle = outline;
    ctx.lineWidth = p.r * 0.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, R, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.stroke();

    // wood limb
    ctx.strokeStyle = bowG;
    ctx.lineWidth = p.r * 0.2;
    ctx.beginPath();
    ctx.arc(0, 0, R, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.stroke();

    // recurve tips (small hooks toward -x)
    ctx.strokeStyle = outline; ctx.lineWidth = p.r * 0.16;
    ctx.beginPath(); ctx.arc(R * 0.15, -R, p.r * 0.22, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(R * 0.15, R, p.r * 0.22, Math.PI * 0.4, Math.PI * 1.1); ctx.stroke();
    ctx.strokeStyle = woodDark; ctx.lineWidth = p.r * 0.1;
    ctx.beginPath(); ctx.arc(R * 0.15, -R, p.r * 0.22, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(R * 0.15, R, p.r * 0.22, Math.PI * 0.4, Math.PI * 1.1); ctx.stroke();

    // string — tension V
    const nockX = -pull * p.r * 0.95;
    ctx.strokeStyle = '#f5f5f5';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-R * 0.05, -R * 0.98);
    ctx.lineTo(nockX, 0);
    ctx.lineTo(-R * 0.05, R * 0.98);
    ctx.stroke();
    // string shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-R * 0.05, -R * 0.98);
    ctx.lineTo(nockX, 0);
    ctx.lineTo(-R * 0.05, R * 0.98);
    ctx.stroke();

    // nocked arrow
    if (pull > 0.12) {
      const shaftLen = R * 0.7;
      ctx.strokeStyle = outline; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(nockX - p.r * 0.35, 0);
      ctx.lineTo(nockX + shaftLen, 0);
      ctx.stroke();
      ctx.strokeStyle = '#d7ccc8'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(nockX - p.r * 0.35, 0);
      ctx.lineTo(nockX + shaftLen, 0);
      ctx.stroke();
      // metal arrowhead
      const hx = nockX + shaftLen;
      const hG = ctx.createLinearGradient(hx, -p.r * 0.2, hx + p.r * 0.3, p.r * 0.2);
      hG.addColorStop(0, '#eceff1');
      hG.addColorStop(1, '#90a4ae');
      ctx.fillStyle = hG;
      ctx.strokeStyle = outline; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hx + p.r * 0.38, 0);
      ctx.lineTo(hx - p.r * 0.02, -p.r * 0.2);
      ctx.lineTo(hx + p.r * 0.1, 0);
      ctx.lineTo(hx - p.r * 0.02, p.r * 0.2);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // fletching (feathers)
      const fx = nockX - p.r * 0.2;
      const fCol = col || '#4fc3f7';
      ctx.fillStyle = fCol;
      ctx.strokeStyle = outline; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx, 0);
      ctx.lineTo(fx - p.r * 0.3, -p.r * 0.24);
      ctx.lineTo(fx - p.r * 0.12, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fx, 0);
      ctx.lineTo(fx - p.r * 0.3, p.r * 0.24);
      ctx.lineTo(fx - p.r * 0.12, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // nock
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(nockX - p.r * 0.35, 0, p.r * 0.07, 0, TAU);
      ctx.fill();
    }

    // grip: leather wrap + gold bands
    ctx.fillStyle = leather || '#6d4c41';
    ctx.strokeStyle = outline; ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-p.r * 0.14, -p.r * 0.3, p.r * 0.28, p.r * 0.6, p.r * 0.06);
    else ctx.rect(-p.r * 0.14, -p.r * 0.3, p.r * 0.28, p.r * 0.6);
    ctx.fill(); ctx.stroke();
    // wrap lines
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-p.r * 0.14, i * p.r * 0.16);
      ctx.lineTo(p.r * 0.14, i * p.r * 0.16 + p.r * 0.06);
      ctx.stroke();
    }
    // gold bands top/bottom of grip
    ctx.fillStyle = gold;
    ctx.strokeStyle = goldDark; ctx.lineWidth = 1;
    ctx.fillRect(-p.r * 0.16, -p.r * 0.34, p.r * 0.32, p.r * 0.08);
    ctx.strokeRect(-p.r * 0.16, -p.r * 0.34, p.r * 0.32, p.r * 0.08);
    ctx.fillRect(-p.r * 0.16, p.r * 0.26, p.r * 0.32, p.r * 0.08);
    ctx.strokeRect(-p.r * 0.16, p.r * 0.26, p.r * 0.32, p.r * 0.08);
  },

  // color shade helper: amt -1..1
  _shade(hex, amt) {
    const c = hex.replace('#', '');
    const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    return `rgb(${r | 0},${g | 0},${b | 0})`;
  },
};

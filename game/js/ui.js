/* ============================================================
   DASHero — UI: screens, menus, HUD, overlays
   ============================================================ */

const UI = {
  backStack: [],

  init() {
    Save.load();
    AudioSys.enabled = Save.data.sound;

    // navigation buttons
    document.getElementById('btn-play').onclick = () => { AudioSys.sfx('ui'); this.showScreen('screen-modes'); };
    document.getElementById('btn-heroes').onclick = () => { AudioSys.sfx('ui'); this.renderHeroes(); this.showScreen('screen-heroes'); };
    document.getElementById('btn-upgrades').onclick = () => { AudioSys.sfx('ui'); this.renderUpgrades(); this.showScreen('screen-upgrades'); };
    document.getElementById('btn-achievements').onclick = () => { AudioSys.sfx('ui'); this.renderAchievements(); this.showScreen('screen-achievements'); };
    document.getElementById('btn-modes').onclick = () => { AudioSys.sfx('ui'); this.renderDaily(); this.showScreen('screen-modes'); };
    document.getElementById('btn-howto').onclick = () => { AudioSys.sfx('ui'); this.showScreen('screen-howto'); };
    document.getElementById('btn-settings').onclick = () => {
      AudioSys.init(); AudioSys.resume();
      Save.data.sound = !Save.data.sound;
      AudioSys.enabled = Save.data.sound;
      Save.save();
      document.getElementById('sound-state').textContent = Save.data.sound ? 'вкл' : 'выкл';
      if (Save.data.sound) AudioSys.sfx('ui');
    };

    document.querySelectorAll('[data-back]').forEach(btn => {
      btn.onclick = () => { AudioSys.sfx('uiBack'); this.showScreen('screen-menu'); this.refreshMenu(); };
    });

    // modes
    document.getElementById('mode-classic').onclick = () => { AudioSys.sfx('ui'); Game.startRun('classic'); };
    document.getElementById('mode-endless').onclick = () => { AudioSys.sfx('ui'); Game.startRun('endless'); };
    document.getElementById('mode-daily').onclick = () => {
      const today = DATA.todayStr();
      if (Save.data.lastDaily === today && Save.data.stats.dailyPlays > 0) {
        // already played today — allow replay but no reward? keep simple: allow
        this.showToast('Сегодня уже была попытка — можно ещё, но награда только за первую!');
      }
      AudioSys.sfx('ui'); Game.startRun('daily');
    };

    // game over
    document.getElementById('btn-retry').onclick = () => { AudioSys.sfx('ui'); Game.startRun(Game.mode); };
    document.getElementById('btn-go-menu').onclick = () => {
      AudioSys.sfx('uiBack');
      this.showScreen('screen-menu');
      this.refreshMenu();
    };

    document.getElementById('sound-state').textContent = Save.data.sound ? 'вкл' : 'выкл';

    // unlock audio on first interaction
    const unlock = () => { AudioSys.init(); AudioSys.resume(); };
    document.addEventListener('touchstart', unlock, { once: true });
    document.addEventListener('mousedown', unlock, { once: true });

    this.refreshMenu();
  },

  showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
    if (id === 'screen-run') {
      // ensure canvas sized after becoming visible
      requestAnimationFrame(() => Game.resize());
    }
  },

  refreshMenu() {
    const s = Save.data.stats;
    document.getElementById('menu-gold').textContent = Save.data.gold;
    document.getElementById('menu-gems').textContent = Save.data.gems;
    document.getElementById('best-line').textContent =
      `Лучшая комната: ${s.bestRoom} · Рекорд: ${s.bestScore.toLocaleString('ru')} · Забегов: ${s.runs}`;
    document.getElementById('sound-state').textContent = Save.data.sound ? 'вкл' : 'выкл';
  },

  renderDaily() {
    const today = DATA.todayStr();
    const mod = DATA.dailyModFor(today);
    document.getElementById('daily-desc').innerHTML =
      `Сегодня: <b>${mod.name}</b> — ${mod.desc}.` +
      (Save.data.lastDailyResult && Save.data.lastDailyResult.date === today
        ? `<br>Твой результат: <b>${Save.data.lastDailyResult.score}</b>` : '');
  },

  // ---------- HEROES ----------
  renderHeroes() {
    const list = document.getElementById('hero-list');
    list.innerHTML = '';
    const selected = Save.data.selectedHero;
    DATA.HEROES.forEach(h => {
      const owned = Save.data.ownedHeroes.includes(h.id);
      const card = document.createElement('div');
      card.className = 'hero-card' + (selected === h.id ? ' selected' : '');
      card.style.setProperty('--hc', h.color);
      const portrait = `assets/hero_${h.id}.jpg`;
      card.innerHTML = `
        <div class="hero-top">
          <div class="hero-avatar" style="background:${h.color}"><img src="${portrait}" alt="${h.name}" onerror="this.style.display='none'"></div>
          <div class="hero-info">
            <div class="hero-name">${h.name}</div>
            <div class="hero-desc">${h.desc}</div>
          </div>
        </div>
        <div class="hero-action">${owned
          ? (selected === h.id ? '<span class="tag-selected">выбран</span>' : '<span class="tag-choose">выбрать</span>')
          : `<button class="btn btn-buy" data-hero="${h.id}">◆ ${h.cost}</button>`}</div>`;
      list.appendChild(card);

      const buyBtn = card.querySelector('[data-hero]');
      if (buyBtn) {
        buyBtn.onclick = (ev) => {
          ev.stopPropagation();
          if (Save.data.gems >= h.cost) {
            Save.data.gems -= h.cost;
            Save.data.ownedHeroes.push(h.id);
            Save.data.selectedHero = h.id;
            Save.data.stats.heroesOwned = Save.data.ownedHeroes.length;
            Save.save();
            AudioSys.sfx('gem');
            this.renderHeroes();
            Game.checkAchievements();
            this.showToast(`${h.name} открыт!`);
          } else {
            AudioSys.sfx('uiBack');
            this.showToast('Не хватает кристаллов ◆');
          }
        };
      } else {
        card.onclick = () => {
          Save.data.selectedHero = h.id;
          Save.save();
          AudioSys.sfx('ui');
          this.renderHeroes();
        };
      }
    });
  },

  // ---------- UPGRADES ----------
  renderUpgrades() {
    document.getElementById('upg-gold').textContent = Save.data.gold;
    const list = document.getElementById('upgrade-list');
    list.innerHTML = '';
    DATA.UPGRADES.forEach(u => {
      const lvl = Save.data.upgrades[u.id] || 0;
      const maxed = lvl >= u.max;
      const cost = Math.round(u.base * Math.pow(u.growth, lvl));
      const row = document.createElement('div');
      row.className = 'upg-row' + (maxed ? ' maxed' : '');
      row.innerHTML = `
        <div class="upg-info">
          <div class="upg-name">${u.name} <span class="upg-lvl">${lvl}/${u.max}</span></div>
          <div class="upg-desc">${u.desc}</div>
          <div class="upg-bar"><div class="upg-fill" style="width:${(lvl / u.max) * 100}%"></div></div>
        </div>
        ${maxed ? '<div class="tag-max">МАКС</div>' : `<button class="btn btn-buy" data-upg="${u.id}">◉ ${cost}</button>`}`;
      list.appendChild(row);

      const btn = row.querySelector('[data-upg]');
      if (btn) {
        btn.onclick = () => {
          if (Save.data.gold >= cost) {
            Save.data.gold -= cost;
            Save.data.upgrades[u.id] = lvl + 1;
            Save.data.stats.upgradeLevels = Object.values(Save.data.upgrades).reduce((a, b) => a + b, 0);
            Save.save();
            AudioSys.sfx('coin');
            this.renderUpgrades();
            Game.checkAchievements();
          } else {
            AudioSys.sfx('uiBack');
            this.showToast('Не хватает золота ◉');
          }
        };
      }
    });
  },

  // ---------- ACHIEVEMENTS ----------
  renderAchievements() {
    document.getElementById('ach-gems').textContent = Save.data.gems;
    const list = document.getElementById('ach-list');
    list.innerHTML = '';
    DATA.ACHIEVEMENTS.forEach(a => {
      const done = !!Save.data.achievements[a.id];
      const row = document.createElement('div');
      row.className = 'ach-row' + (done ? ' done' : '');
      row.innerHTML = `
        <div class="ach-check">${done ? '✓' : ''}</div>
        <div class="ach-info">
          <div class="ach-name">${a.name}</div>
          <div class="ach-desc">${a.desc}</div>
        </div>
        <div class="ach-reward">${done ? '' : '◆ ' + a.reward}</div>`;
      list.appendChild(row);
    });
  },

  // ---------- HUD ----------
  updateHud() {
    const p = Game.player;
    if (!p) return;
    const hpPct = clamp(p.hp / p.maxHp, 0, 1) * 100;
    const fill = document.getElementById('hp-fill');
    fill.style.width = hpPct + '%';
    fill.style.background = hpPct > 50 ? '#66bb6a' : hpPct > 25 ? '#ffb300' : '#ef5350';
    document.getElementById('hp-text').textContent = Math.ceil(p.hp) + '/' + Math.ceil(p.maxHp);

    const xpPct = clamp(p.xp / p.xpNext, 0, 1) * 100;
    document.getElementById('xp-fill').style.width = xpPct + '%';
    document.getElementById('level-num').textContent = p.level;

    const roomLabel = Game.mode === 'daily' ? 'ДЕНЬ · ' + Game.room : 'Комната ' + Game.room;
    document.getElementById('room-chip').textContent = roomLabel;
    document.getElementById('run-gold').textContent = Game.runGold;

    const comboEl = document.getElementById('combo-chip');
    if (Game.combo >= 3) {
      comboEl.textContent = 'x' + Game.combo + ' КОМБО';
      comboEl.classList.add('active');
    } else {
      comboEl.textContent = '';
      comboEl.classList.remove('active');
    }

    // dash cooldown
    const cool = document.getElementById('dash-cool');
    const pct = p.dashCd > 0 ? clamp(p.dashCd / p.dashCdMax, 0, 1) : 0;
    cool.style.height = (pct * 100) + '%';
    const readyText = document.getElementById('dash-ready-text');
    readyText.textContent = pct <= 0 ? 'ГОТОВ' : p.dashCd.toFixed(1) + 'с';
    readyText.classList.toggle('ready', pct <= 0);
  },

  // ---------- banners / toast ----------
  _bannerTimer: null,
  showRoomBanner(text) {
    const el = document.getElementById('room-banner');
    el.textContent = text;
    el.classList.remove('hidden');
    el.classList.remove('boss');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => el.classList.add('hidden'), 1600);
  },
  showBossBanner(text) {
    const el = document.getElementById('boss-banner');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => el.classList.add('hidden'), 2000);
  },
  _toastTimer: null,
  showToast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  },

  // ---------- ability cards ----------
  showAbilityCards(choices, onPick) {
    const wrap = document.getElementById('ability-cards');
    const overlay = document.getElementById('overlay-abilities');
    wrap.innerHTML = '';
    choices.forEach(a => {
      const color = DATA.TIER_COLORS[a.tier];
      const card = document.createElement('button');
      card.className = 'ability-card' + (a.tier === 3 ? ' tier-3' : a.tier === 2 ? ' tier-2' : '');
      card.style.setProperty('--tier', color);
      const cur = Game.abil[a.id] || 0;
      card.innerHTML = `
        <div class="ac-icon">${a.icon}</div>
        <div class="ac-name">${a.name}</div>
        <div class="ac-desc">${a.desc}</div>
        <div class="ac-meta"><span class="ac-tier">${DATA.TIER_NAMES[a.tier]}</span><span class="ac-stack">${cur > 0 ? 'уровень ' + (cur + 1) : 'новое'}</span></div>`;
      card.onclick = () => {
        AudioSys.sfx('ui');
        overlay.classList.add('hidden');
        onPick(a);
      };
      wrap.appendChild(card);
    });
    overlay.classList.remove('hidden');
  },
  hideAbilityCards() {
    document.getElementById('overlay-abilities').classList.add('hidden');
  },

  // ---------- game over ----------
  showGameOver(res) {
    document.getElementById('go-room').textContent = res.room;
    document.getElementById('go-level').textContent = res.level;
    document.getElementById('go-kills').textContent = res.kills;
    document.getElementById('go-combo').textContent = 'x' + res.combo;
    document.getElementById('go-gold').textContent = '◉ ' + res.gold;
    document.getElementById('go-score').textContent = res.score.toLocaleString('ru');

    document.getElementById('go-newrecord').classList.toggle('hidden', !res.isRecord);

    const dailyEl = document.getElementById('go-daily-result');
    if (res.dailyWon) {
      dailyEl.classList.remove('hidden');
      dailyEl.innerHTML = `Испытание дня: <b>${res.dailyWon.mod}</b> — счёт <b>${res.dailyWon.score}</b><br>+30 ◆ за лучший результат дня!`;
    } else {
      dailyEl.classList.add('hidden');
    }

    const achEl = document.getElementById('go-achievements');
    if (res.newAch && res.newAch.length) {
      achEl.innerHTML = res.newAch.map(a =>
        `<div class="go-ach-item">🏅 ${a.name} <span>+${a.reward} ◆</span></div>`).join('');
    } else {
      achEl.innerHTML = '';
    }

    this.showScreen('screen-gameover');
    this.refreshMenu();
  },
};

// ---------- BOOT ----------
window.addEventListener('DOMContentLoaded', () => {
  Game.init();
  UI.init();
});

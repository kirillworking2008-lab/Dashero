/* ============================================================
   DASHero — game data: heroes, abilities, enemies, upgrades
   ============================================================ */

const DATA = (() => {

  // ---------- HEROES ----------
  const HEROES = [
    { id: 'nova',   name: 'Нова',   desc: 'Сбалансированный охотник. +5% урон.',  cost: 0,
      mods: { dmg: 1.05 }, color: '#4fc3f7' },
    { id: 'brute',  name: 'Гром',    desc: 'Танк. +30 HP, -10% скорость атаки.', cost: 80,
      mods: { hp: 30, fireRate: 0.9 }, color: '#ff8a65' },
    { id: 'shade',  name: 'Тень',    desc: 'Ассассин. +15% крит, рывок быстрее.', cost: 150,
      mods: { crit: 0.15, dashCd: 0.75 }, color: '#b388ff' },
    { id: 'mystic', name: 'Мистик',  desc: 'Маг. Снаряды слегка преследуют врагов.', cost: 250,
      mods: { homing: 0.35 }, color: '#80deea' },
  ];

  // ---------- PERMANENT UPGRADES (gold) ----------
  const UPGRADES = [
    { id: 'dmg',      name: 'Урон',            desc: '+8% урона за уровень',      base: 40,  growth: 1.55, max: 15, key: 'dmg' },
    { id: 'hp',       name: 'Здоровье',        desc: '+12 HP за уровень',         base: 35,  growth: 1.5,  max: 15, key: 'hp' },
    { id: 'fireRate', name: 'Скорострельность',desc: '+6% скорострельности',      base: 50,  growth: 1.6,  max: 12, key: 'fireRate' },
    { id: 'moveSpeed',name: 'Скорость',        desc: '+4% скорости бега',         base: 30,  growth: 1.5,  max: 10, key: 'moveSpeed' },
    { id: 'crit',     name: 'Крит. шанс',      desc: '+3% шанса крита',           base: 60,  growth: 1.7,  max: 10, key: 'crit' },
    { id: 'armor',    name: 'Броня',           desc: '-3% получаемого урона',     base: 55,  growth: 1.65, max: 10, key: 'armor' },
    { id: 'dash',     name: 'Рывок',           desc: '-5% КД рывка',              base: 45,  growth: 1.6,  max: 8,  key: 'dash' },
    { id: 'greed',    name: 'Жадность',        desc: '+7% золота за уровень',     base: 35,  growth: 1.55, max: 10, key: 'greed' },
  ];

  // ---------- RUN ABILITIES (level-up picks) ----------
  // tier: 1=common 2=rare 3=epic ; max = stacks
  const ABILITIES = [
    { id: 'dmg',        name: 'Сила ярости',   desc: '+12% урона',                tier: 1, max: 8,  icon: '⚔' },
    { id: 'fireRate',   name: 'Быстрые руки',  desc: '+10% скорострельности',     tier: 1, max: 8,  icon: '⚡' },
    { id: 'moveSpeed',  name: 'Лёгкие ноги',   desc: '+8% скорости',              tier: 1, max: 5,  icon: '👟' },
    { id: 'maxHp',      name: 'Витальность',   desc: '+20 макс. HP и лечение 20',tier: 1, max: 6,  icon: '❤' },
    { id: 'projSpeed',  name: 'Разгон',        desc: '+15% скорость снарядов',    tier: 1, max: 4,  icon: '➹' },
    { id: 'pickup',     name: 'Магнит',        desc: '+40% радиус подбора',       tier: 1, max: 3,  icon: '🧲' },

    { id: 'multishot',  name: 'Двойной выстрел', desc: '+1 снаряд, -8% урона каждый', tier: 2, max: 3, icon: '🔱' },
    { id: 'pierce',     name: 'Пробой',        desc: 'Снаряды пробивают +1 врага', tier: 2, max: 4, icon: '🎯' },
    { id: 'bounce',     name: 'Рикошет',       desc: 'Снаряды отскакивают +1 раз',  tier: 2, max: 3, icon: '🔄' },
    { id: 'crit',       name: 'Уязвимое место',desc: '+8% шанса крита (x2 урона)', tier: 2, max: 5, icon: '💥' },
    { id: 'critDmg',    name: 'Смертельный удар', desc: '+40% урона крита',       tier: 2, max: 4, icon: '🗡' },
    { id: 'lifesteal',  name: 'Вампиризм',     desc: '3% шанс украсть 2 HP',      tier: 2, max: 4, icon: '🧛' },
    { id: 'thorns',     name: 'Шипы',          desc: 'Враги получают 15% урона при касании', tier: 2, max: 3, icon: '🌵' },
    { id: 'explosive',  name: 'Взрывные',      desc: 'Убийство = взрыв (25% урона)', tier: 2, max: 3, icon: '💣' },
    { id: 'dashDmg',    name: 'Таран',         desc: 'Рывок наносит 40 урона',     tier: 2, max: 3, icon: '🐂' },

    { id: 'orbit',      name: 'Орбитальный клинок', desc: 'Клинок кружит вокруг тебя', tier: 3, max: 3, icon: '⚔️' },
    { id: 'chain',      name: 'Цепная молния', desc: 'Крит = молния по 2 врагам',  tier: 3, max: 3, icon: '🌩' },
    { id: 'freeze',     name: 'Мороз',         desc: '15% шанс заморозить врага на 1.5с', tier: 3, max: 3, icon: '❄' },
    { id: 'burn',       name: 'Подпалин',      desc: 'Снаряды поджигают (6 урона/с)', tier: 3, max: 3, icon: '🔥' },
    { id: 'drone',      name: 'Боевой дрон',   desc: 'Дрон стреляет в ближайшего врага', tier: 3, max: 2, icon: '🤖' },
    { id: 'rage',       name: 'Ярость низкого HP', desc: 'Ниже 50% HP: +25% урона', tier: 3, max: 1, icon: '😡' },
    { id: 'secondWind', name: 'Второе дыхание', desc: '1 раз за забег: воскрешение с 40% HP', tier: 3, max: 1, icon: '凤凰' },
  ];

  // rarity colors by tier (Archero-like: gray / blue / gold-orange)
  const TIER_COLORS = { 1: '#90a4ae', 2: '#42a5f5', 3: '#ffb300' };
  const TIER_NAMES  = { 1: 'обычное', 2: 'редкое', 3: 'эпическое' };

  // ---------- ENEMIES ----------
  // type definitions; hp/dmg scale with room number
  const ENEMIES = {
    slime:   { hp: 30,  dmg: 10, speed: 55,  r: 40, xp: 3,  color: '#66bb6a', behavior: 'chase' },
    runner:  { hp: 22,  dmg: 8,  speed: 110, r: 32, xp: 3,  color: '#ffa726', behavior: 'chase' },
    shooter: { hp: 26,  dmg: 9,  speed: 45,  r: 37, xp: 4,  color: '#ef5350', behavior: 'shoot', fireRate: 1.6, projSpeed: 240 },
    tank:    { hp: 80,  dmg: 14, speed: 35,  r: 60, xp: 7,  color: '#5c6bc0', behavior: 'chase' },
    bomber:  { hp: 20,  dmg: 25, speed: 75,  r: 35, xp: 5,  color: '#ec407a', behavior: 'bomber', fuse: 1.1, blastR: 175 },
    splitter:{ hp: 40,  dmg: 9,  speed: 50,  r: 45, xp: 5,  color: '#26a69a', behavior: 'split', spawn: 'slime', spawnCount: 2 },
    spinner: { hp: 34,  dmg: 11, speed: 40,  r: 40, xp: 6,  color: '#7e57c2', behavior: 'shoot', fireRate: 2.4, projSpeed: 200, radial: true },
    charger: { hp: 55,  dmg: 18, speed: 40,  r: 47, xp: 7,  color: '#d4e157', behavior: 'charger', windup: 0.7, chargeSpeed: 340 },
  };

  const BOSSES = {
    golem:  { hp: 900,  dmg: 22, speed: 32, r: 115, xp: 60, color: '#8d6e63',
              behavior: 'bossGolem', name: 'Каменный Голем' },
    wraith: { hp: 750,  dmg: 18, speed: 55, r: 100, xp: 60, color: '#78909c',
              behavior: 'bossWraith', name: 'Призрак' },
    hive:   { hp: 1100, dmg: 16, speed: 28, r: 130, xp: 70, color: '#fdd835',
              behavior: 'bossHive', name: 'Улей' },
  };

  // wave composition per room tier (room%5!=0)
  function waveComp(room) {
    const pool = [];
    pool.push({ type: 'slime', n: 3 + Math.floor(room * 0.5) });
    if (room >= 2)  pool.push({ type: 'runner',  n: 1 + Math.floor(room * 0.35) });
    if (room >= 3)  pool.push({ type: 'shooter', n: 1 + Math.floor(room * 0.3) });
    if (room >= 5)  pool.push({ type: 'tank',    n: Math.floor(room * 0.22) });
    if (room >= 6)  pool.push({ type: 'bomber',  n: 1 + Math.floor(room * 0.25) });
    if (room >= 8)  pool.push({ type: 'splitter',n: Math.floor(room * 0.2) });
    if (room >= 10) pool.push({ type: 'spinner', n: Math.floor(room * 0.18) });
    if (room >= 12) pool.push({ type: 'charger', n: Math.floor(room * 0.16) });
    return pool;
  }

  // ---------- ACHIEVEMENTS ----------
  const ACHIEVEMENTS = [
    { id: 'firstBlood', name: 'Первая кровь',   desc: 'Убей первого врага',            reward: 10, check: s => s.totalKills >= 1 },
    { id: 'kill100',    name: 'Мясник',         desc: 'Убей 100 врагов',               reward: 20, check: s => s.totalKills >= 100 },
    { id: 'kill1000',   name: 'Бог войны',      desc: 'Убей 1000 врагов',              reward: 50, check: s => s.totalKills >= 1000 },
    { id: 'room5',      name: 'Входящий',       desc: 'Дойди до 5-й комнаты',          reward: 15, check: s => s.bestRoom >= 5 },
    { id: 'room10',     name: 'Продвинутый',    desc: 'Дойди до 10-й комнаты',         reward: 30, check: s => s.bestRoom >= 10 },
    { id: 'room20',     name: 'Несокрушимый',   desc: 'Дойди до 20-й комнаты',         reward: 60, check: s => s.bestRoom >= 20 },
    { id: 'boss1',      name: 'Убийца боссов',  desc: 'Победи первого босса',          reward: 25, check: s => s.bossKills >= 1 },
    { id: 'boss5',      name: 'Охотник за головами', desc: 'Победи 5 боссов',          reward: 50, check: s => s.bossKills >= 5 },
    { id: 'combo10',    name: 'Комбо-машина',   desc: 'Набери комбо x10',              reward: 20, check: s => s.bestCombo >= 10 },
    { id: 'combo25',    name: 'Беспрерывный',   desc: 'Набери комбо x25',              reward: 40, check: s => s.bestCombo >= 25 },
    { id: 'score5k',    name: 'Собиратель',     desc: 'Набери 5000 очков за забег',     reward: 30, check: s => s.bestScore >= 5000 },
    { id: 'score15k',   name: 'Легенда',        desc: 'Набери 15000 очков за забег',   reward: 70, check: s => s.bestScore >= 15000 },
    { id: 'rich',       name: 'Богач',          desc: 'Накопи 1000 золота',            reward: 25, check: s => s.totalGold >= 1000 },
    { id: 'hero2',      name: 'Коллекционер',   desc: 'Открой второго героя',          reward: 20, check: s => s.heroesOwned >= 2 },
    { id: 'allHeroes',  name: 'Полный отряд',   desc: 'Открой всех героев',            reward: 60, check: s => s.heroesOwned >= 4 },
    { id: 'upgrade10',  name: 'Прокачка',       desc: 'Купи 10 уровней прокачки',      reward: 25, check: s => s.upgradeLevels >= 10 },
    { id: 'daily1',     name: 'Дисциплина',     desc: 'Сыграй в испытание дня',        reward: 20, check: s => s.dailyPlays >= 1 },
    { id: 'epic3',      name: 'Магический сбор', desc: 'Возьми 3 эпических улучшения за забег', reward: 35, check: s => s.epicPicks >= 3 },
    { id: 'noHit',      name: 'Идеально',       desc: 'Пройди комнату без урона',      reward: 30, check: s => s.noHitRooms >= 1 },
    { id: 'survivor',   name: 'Выживший',       desc: 'Выживи 5 минут в одном забеге', reward: 30, check: s => s.bestTime >= 300 },
  ];

  // ---------- DAILY MODIFIERS ----------
  const DAILY_MODS = [
    { id: 'fast',    name: 'Ускоренные враги',  desc: 'Враги +25% скорости',      apply: m => { m.enemySpeed = 1.25; } },
    { id: 'fragile', name: 'Стеклянные пушки',  desc: 'Все получают x1.5 урона',  apply: m => { m.dmgTaken = 1.5; m.dmgDealt = 1.5; } },
    { id: 'swarm',   name: 'Орда',              desc: 'Врагов +40%, HP -20%',     apply: m => { m.enemyCount = 1.4; m.enemyHp = 0.8; } },
    { id: 'snail',   name: 'Улитка',            desc: 'Ты -20% скорости, урон +30%', apply: m => { m.playerSpeed = 0.8; m.dmgDealt = 1.3; } },
    { id: 'glass',   name: 'Хрупкость',         desc: 'HP x0.6, урон x1.8',       apply: m => { m.playerHp = 0.6; m.dmgDealt = 1.8; } },
    { id: 'frenzy',  name: 'Ярость',            desc: 'Скорострельность +30%, HP -15%', apply: m => { m.playerFireRate = 1.3; m.playerHp = 0.85; } },
    { id: 'tanky',   name: 'Броня',             desc: 'Враги +50% HP, золота x2', apply: m => { m.enemyHp = 1.5; m.goldMul = 2; } },
  ];

  function dailyModFor(dateStr) {
    let h = 0;
    for (let i = 0; i < dateStr.length; i++) h = (h * 31 + dateStr.charCodeAt(i)) >>> 0;
    return DAILY_MODS[h % DAILY_MODS.length];
  }

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  return { HEROES, UPGRADES, ABILITIES, TIER_COLORS, TIER_NAMES, ENEMIES, BOSSES, waveComp, ACHIEVEMENTS, DAILY_MODS, dailyModFor, todayStr };
})();

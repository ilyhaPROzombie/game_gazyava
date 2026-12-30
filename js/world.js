"use strict";

// ====================================================================
// 5. ПОИСК ПУТИ (BFS FLOW FIELD + LINE OF SIGHT ИЗ 5-Й ВЕРСИИ)
// ====================================================================
function hasLineOfSight(room, x1, y1, x2, y2, radius = 18) {
  if (!room || !room.obstacles || room.obstacles.length === 0) return true;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 4) return true;
  const steps = Math.max(5, Math.ceil(dist / 10));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    for (const o of room.obstacles) {
      if (
        (o.kind === "rock" ||
          o.kind === "pit" ||
          o.kind === "barrel" ||
          o.kind === "spikes") &&
        circleRectCollide(px, py, radius, o.x, o.y, o.w, o.h)
      ) {
        return false;
      }
    }
  }
  return true;
}

// Линия огня для стрелков: проверяет только твёрдые препятствия (камни и бочки), которые реально блокируют снаряды
function hasShotLineOfSight(room, x1, y1, x2, y2, pad = 8) {
  if (!room || !room.obstacles || room.obstacles.length === 0) return true;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(4, Math.ceil(dist / 16));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    for (const o of room.obstacles) {
      if (
        (o.kind === "rock" || o.kind === "barrel") &&
        circleRectCollide(px, py, pad, o.x, o.y, o.w, o.h)
      ) {
        return false;
      }
    }
  }
  return true;
}

// BFS-карта достижимых клеток от дверных проходов (гарантирует, что наземные мобы не спавнятся/телепортируются в замкнутые ловушки из шипов, ям и камней)
function computeReachableTiles(room) {
  const blocked = Array.from({ length: GRID_ROWS }, () =>
    Array(GRID_COLS).fill(false),
  );
  if (room && room.obstacles) {
    for (const o of room.obstacles) {
      if (
        o.kind === "rock" ||
        o.kind === "pit" ||
        o.kind === "barrel" ||
        o.kind === "spikes"
      ) {
        const t = worldToTile(o.x + o.w / 2, o.y + o.h / 2);
        blocked[t.r][t.c] = true;
      }
    }
  }
  const reachable = Array.from({ length: GRID_ROWS }, () =>
    Array(GRID_COLS).fill(false),
  );
  const queue = [];
  const seeds = [
    [6, 0],
    [6, GRID_ROWS - 1],
    [0, 3],
    [GRID_COLS - 1, 3],
  ];
  for (const [sc, sr] of seeds) {
    if (!blocked[sr][sc] && !reachable[sr][sc]) {
      reachable[sr][sc] = true;
      queue.push([sc, sr]);
    }
  }
  if (queue.length === 0) {
    for (let r = 0; r < GRID_ROWS && queue.length === 0; r++) {
      for (let c = 0; c < GRID_COLS && queue.length === 0; c++) {
        if (!blocked[r][c]) {
          reachable[r][c] = true;
          queue.push([c, r]);
        }
      }
    }
  }
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let head = 0;
  while (head < queue.length) {
    const [c, r] = queue[head++];
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      if (blocked[nr][nc] || reachable[nr][nc]) continue;
      reachable[nr][nc] = true;
      queue.push([nc, nr]);
    }
  }
  return reachable;
}

function isTileReachableForGround(room, x, y, cachedGrid = null) {
  if (!room || !room.obstacles || room.obstacles.length === 0) return true;
  const grid = cachedGrid || computeReachableTiles(room);
  const t = worldToTile(x, y);
  return !!(grid[t.r] && grid[t.r][t.c]);
}

const FLYING_ENEMY_KINDS = new Set([
  "fly",
  "cave_bat",
  "crypt_wraith",
  "frost_wisp",
  "bell_gargoyle",
  "void_eye",
]);

const TOWER_ENEMY_KINDS = new Set([
  "turret",
  "glacier_turret",
  "forge_brazier",
  "stained_idol",
  "void_obelisk",
]);

// Выбор моба из пула этажа с жёстким лимитом неподвижных башен (макс. 1 башня на комнату и пониженный шанс спавна)
function pickFloorEnemyKind(pool, existingEnemies = [], maxTowers = 1, towerSlotChance = 0.14) {
  const nonTowers = pool.filter((k) => !TOWER_ENEMY_KINDS.has(k));
  const towers = pool.filter((k) => TOWER_ENEMY_KINDS.has(k));
  if (towers.length === 0) return pool[randInt(0, pool.length - 1)];
  let towerCount = 0;
  for (const en of existingEnemies) {
    if (en && TOWER_ENEMY_KINDS.has(en.kind)) towerCount++;
  }
  if (towerCount >= maxTowers || nonTowers.length === 0) {
    const src = nonTowers.length > 0 ? nonTowers : pool;
    return src[randInt(0, src.length - 1)];
  }
  if (Math.random() < towerSlotChance) {
    return towers[randInt(0, towers.length - 1)];
  }
  return nonTowers[randInt(0, nonTowers.length - 1)];
}

function computeFlowField(room, targetX, targetY) {
  const blocked = Array.from({ length: GRID_ROWS }, () =>
    Array(GRID_COLS).fill(false),
  );
  const start = worldToTile(targetX, targetY);
  for (const o of room.obstacles) {
    if (
      o.kind === "rock" ||
      o.kind === "pit" ||
      o.kind === "barrel" ||
      o.kind === "spikes"
    ) {
      const t = worldToTile(o.x + o.w / 2, o.y + o.h / 2);
      if (o.kind === "spikes" && t.c === start.c && t.r === start.r) continue;
      blocked[t.r][t.c] = true;
    }
  }
  const dist = Array.from({ length: GRID_ROWS }, () =>
    Array(GRID_COLS).fill(999),
  );
  const queue = [[start.c, start.r]];
  dist[start.r][start.c] = 0;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let head = 0;
  while (head < queue.length) {
    const [c, r] = queue[head++];
    const d = dist[r][c] + 1;
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS)
        continue;
      if (blocked[nr][nc] || dist[nr][nc] <= d) continue;
      dist[nr][nc] = d;
      queue.push([nc, nr]);
    }
  }
  return { dist, blocked };
}

function getSmartDirection(room, flow, ent, targetX, targetY) {
  const clearR = Math.max(16, (ent.r || 17) + 4);
  if (hasLineOfSight(room, ent.x, ent.y, targetX, targetY, clearR)) {
    const dx = targetX - ent.x;
    const dy = targetY - ent.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, direct: true };
  }
  const cur = worldToTile(ent.x, ent.y);
  const pickBestNeighbor = (c, r) => {
    let bC = c;
    let bR = r;
    let bD = flow.blocked[r][c] ? 9999 : flow.dist[r][c];
    const neighbors = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    for (const [dc, dr] of neighbors) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      if (flow.blocked[nr][nc]) continue;
      if (
        dc !== 0 &&
        dr !== 0 &&
        (flow.blocked[r][nc] || flow.blocked[nr][c])
      )
        continue;
      const nd = flow.dist[nr][nc] + (dc !== 0 && dr !== 0 ? 0.18 : 0);
      if (nd < bD) {
        bD = nd;
        bC = nc;
        bR = nr;
      }
    }
    return { c: bC, r: bR };
  };

  const next1 = pickBestNeighbor(cur.c, cur.r);
  let wp = tileToWorld(next1.c, next1.r);
  const stepR = Math.max(14, (ent.r || 17) + 2);

  // Если прямой поворот в следующую клетку задевает угол блока — сначала выходим в центр текущей клетки
  if (
    (next1.c !== cur.c || next1.r !== cur.r) &&
    !flow.blocked[cur.r][cur.c] &&
    !hasLineOfSight(room, ent.x, ent.y, wp.x, wp.y, stepR)
  ) {
    const curCenter = tileToWorld(cur.c, cur.r);
    if (Math.hypot(curCenter.x - ent.x, curCenter.y - ent.y) > 5) {
      wp = curCenter;
    }
  } else if (next1.c !== cur.c || next1.r !== cur.r) {
    // Плавное сглаживание на шаг вперёд, если проход к следующей клетке полностью свободен
    const next2 = pickBestNeighbor(next1.c, next1.r);
    if (next2.c !== next1.c || next2.r !== next1.r) {
      const wp2 = tileToWorld(next2.c, next2.r);
      if (hasLineOfSight(room, ent.x, ent.y, wp2.x, wp2.y, clearR)) {
        wp = wp2;
      }
    }
  } else if (next1.c === cur.c && next1.r === cur.r) {
    const tgtTile = worldToTile(targetX, targetY);
    if (flow.blocked[tgtTile.r] && flow.blocked[tgtTile.r][tgtTile.c]) {
      wp = tileToWorld(cur.c, cur.r);
    } else {
      wp = { x: targetX, y: targetY };
    }
  }

  const dx = wp.x - ent.x;
  const dy = wp.y - ent.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.001) {
    const tdx = targetX - ent.x;
    const tdy = targetY - ent.y;
    const td = Math.hypot(tdx, tdy) || 1;
    return { x: tdx / td, y: tdy / td, direct: false };
  }
  return { x: dx / d, y: dy / d, direct: false };
}

// ====================================================================
// 6. СОЗДАНИЕ ВРАГОВ (УНИКАЛЬНЫЙ БЕСТИАРИЙ НА КАЖДЫЙ ЭТАЖ), БОССОВ И КОМНАТ
// ====================================================================
const FLOOR_ENEMY_POOLS = [
  ["fly", "gaper", "hopper", "spitter"], // 1. Подвал I
  ["clotty", "cave_bat", "stone_beetle", "spore_shroom"], // 2. Пещеры II
  ["hollow", "bomber", "bone_archer", "crypt_wraith"], // 3. Катакомбы III
  ["cultist", "turret", "chrono_tick", "deep_leech"], // 4. Глубины IV
  ["frost_wisp", "ice_golem", "glacier_turret", "snow_stalker"], // 5. Ледяной Чертог V
  ["cinder_imp", "slag_brute", "magma_slime", "forge_brazier"], // 6. Багровое Горнило VI
  ["shadow_acolyte", "bell_gargoyle", "censer_monk", "stained_idol"], // 7. Собор Теней VII
  ["void_eye", "rift_hound", "abyss_weaver", "void_obelisk"], // 8. Бездна VIII
];

function getFloorEnemyPool(floorIndex = 0) {
  return FLOOR_ENEMY_POOLS[Math.abs(floorIndex || 0) % FLOOR_ENEMY_POOLS.length];
}

function createEnemy(
  kind,
  x,
  y,
  floorIndex,
  coopMult = 1,
  allowChampion = true,
  opts = null,
) {
  const pacts = opts && opts.pacts ? opts.pacts : null;
  const modId = opts && opts.modId ? opts.modId : null;
  const pactHp = pacts && pacts.has("fury") ? 1.45 : 1;
  const pactSpd = pacts && pacts.has("fury") ? 1.22 : 1;
  const modSpd = modId === "blood_moon" ? 1.14 : 1;
  const hpMult = Math.pow(1.36, floorIndex) * coopMult * pactHp;
  const spdMult = (1 + Math.min(0.52, floorIndex * 0.06)) * pactSpd * modSpd;
  const soulMult = Math.pow(1.11, floorIndex) * (modId === "abyss_fog" ? 1.18 : 1) * 0.78;
  const cdBoost =
    (pacts && pacts.has("blood") ? 1.38 : 1) *
    (modId === "dark_pact" ? 1.22 : modId === "blood_moon" ? 1.12 : 1);
  const base = {
    kind,
    name: kind,
    x,
    y,
    vx: 0,
    vy: 0,
    r: 17,
    hp: Math.round(14 * hpMult),
    maxHp: Math.round(14 * hpMult),
    speed: 98 * spdMult,
    flying: false,
    immobile: false,
    champion: null,
    cdRate: cdBoost,
    shootTimer: randRange(0.75, 1.5),
    hopTimer: randRange(0.55, 1.15),
    jumpHeight: 0,
    jumpVel: 0,
    dashTimer: 0,
    dashWindup: 0,
    dashX: 0,
    dashY: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    shotToggle: 0,
    animOffset: Math.random() * 10,
    aiMode: "roam",
    aiTimer: randRange(0.4, 1.4),
    roamX: x,
    roamY: y,
    patrolDx: 0,
    patrolDy: 0,
    blinkCd: randRange(1.2, 2.6),
    focusSlot: -1,
    retargetTimer: randRange(0.5, 2.2),
    champCd: randRange(2.2, 3.6),
    champWindup: 0,
    champDashTimer: 0,
    champDashX: 0,
    champDashY: 0,
    champDodgeCd: 0,
    champShieldTimer: 0,
    champShieldHits: 0,
    _shieldPulseCd: 0,
    champEnraged: false,
    rallyTimer: 0,
    hitFlash: 0,
    slowTimer: 0,
    burnTimer: 0,
    poisonTimer: 0,
    _shockCd: 0,
    armorBroken: false,
    souls: Math.round(5 * soulMult),
    isBoss: false,
    isFinalBoss: false,
  };

  if (kind === "fly") {
    base.name = "Муха";
    base.r = 13;
    base.hp = base.maxHp = Math.round(9 * hpMult);
    base.speed = 130 * spdMult;
    base.flying = true;
    base.souls = Math.round(4 * soulMult);
  } else if (kind === "gaper") {
    base.name = "Бродяга";
    base.r = 17;
    base.hp = base.maxHp = Math.round(16 * hpMult);
    base.speed = 106 * spdMult;
  } else if (kind === "spitter") {
    base.name = "Плевака";
    base.r = 17;
    base.hp = base.maxHp = Math.round(15 * hpMult);
    base.speed = 88 * spdMult;
    base.souls = Math.round(6 * soulMult);
  } else if (kind === "hopper") {
    base.name = "Паук-прыгун";
    base.r = 14;
    base.hp = base.maxHp = Math.round(14 * hpMult);
    base.speed = 240 * spdMult;
    base.souls = Math.round(6 * soulMult);
  } else if (kind === "clotty") {
    base.name = "Сгусток";
    base.r = 19;
    base.hp = base.maxHp = Math.round(21 * hpMult);
    base.speed = 76 * spdMult;
    base.souls = Math.round(7 * soulMult);
  } else if (kind === "hollow") {
    base.name = "Полый рыцарь";
    base.r = 19;
    base.hp = base.maxHp = Math.round(26 * hpMult);
    base.speed = 108 * spdMult;
    base.souls = Math.round(9 * soulMult);
  } else if (kind === "cultist") {
    base.name = "Культист";
    base.r = 18;
    base.hp = base.maxHp = Math.round(20 * hpMult);
    base.speed = 86 * spdMult;
    base.shootTimer = randRange(0.9, 1.5);
    base.souls = Math.round(9 * soulMult);
  } else if (kind === "turret") {
    base.name = "Обелиск";
    base.r = 21;
    base.hp = base.maxHp = Math.round(28 * hpMult);
    base.speed = 0;
    base.immobile = true;
    base.shootTimer = randRange(0.8, 1.35);
    base.souls = Math.round(8 * soulMult);
  } else if (kind === "bomber") {
    base.name = "Подрывник";
    base.r = 16;
    base.hp = base.maxHp = Math.round(15 * hpMult);
    base.speed = 126 * spdMult;
    base.souls = Math.round(8 * soulMult);
  // --- ЭТАЖ 2: ПЕЩЕРЫ II ---
  } else if (kind === "cave_bat") {
    base.name = "Пещерная мышь";
    base.r = 14;
    base.hp = base.maxHp = Math.round(13 * hpMult);
    base.speed = 144 * spdMult;
    base.flying = true;
    base.shootTimer = randRange(1.2, 1.9);
    base.souls = Math.round(6 * soulMult);
  } else if (kind === "stone_beetle") {
    base.name = "Каменный жук";
    base.r = 19;
    base.hp = base.maxHp = Math.round(25 * hpMult);
    base.speed = 92 * spdMult;
    base.shootTimer = randRange(1.3, 2.0);
    base.souls = Math.round(8 * soulMult);
  } else if (kind === "spore_shroom") {
    base.name = "Споровик";
    base.r = 17;
    base.hp = base.maxHp = Math.round(18 * hpMult);
    base.speed = 76 * spdMult;
    base.shootTimer = randRange(1.1, 1.8);
    base.souls = Math.round(7 * soulMult);
  // --- ЭТАЖ 3: КАТАКОМБЫ III ---
  } else if (kind === "bone_archer") {
    base.name = "Костяной лучник";
    base.r = 17;
    base.hp = base.maxHp = Math.round(17 * hpMult);
    base.speed = 96 * spdMult;
    base.shootTimer = randRange(1.0, 1.7);
    base.souls = Math.round(8 * soulMult);
  } else if (kind === "crypt_wraith") {
    base.name = "Призрак склепа";
    base.r = 16;
    base.hp = base.maxHp = Math.round(18 * hpMult);
    base.speed = 114 * spdMult;
    base.flying = true;
    base.shootTimer = randRange(1.2, 1.9);
    base.souls = Math.round(9 * soulMult);
  // --- ЭТАЖ 4: ГЛУБИНЫ IV ---
  } else if (kind === "chrono_tick") {
    base.name = "Часовой клещ";
    base.r = 15;
    base.hp = base.maxHp = Math.round(16 * hpMult);
    base.speed = 136 * spdMult;
    base.shootTimer = randRange(1.1, 1.8);
    base.souls = Math.round(8 * soulMult);
  } else if (kind === "deep_leech") {
    base.name = "Глубинная пиявка";
    base.r = 17;
    base.hp = base.maxHp = Math.round(22 * hpMult);
    base.speed = 116 * spdMult;
    base.shootTimer = randRange(1.2, 1.8);
    base.souls = Math.round(8 * soulMult);
  // --- ЭТАЖ 5: ЛЕДЯНОЙ ЧЕРТОГ V ---
  } else if (kind === "frost_wisp") {
    base.name = "Ледяной огонёк";
    base.r = 15;
    base.hp = base.maxHp = Math.round(17 * hpMult);
    base.speed = 122 * spdMult;
    base.flying = true;
    base.shootTimer = randRange(1.1, 1.75);
    base.souls = Math.round(9 * soulMult);
  } else if (kind === "ice_golem") {
    base.name = "Ледяной голем";
    base.r = 22;
    base.hp = base.maxHp = Math.round(31 * hpMult);
    base.speed = 74 * spdMult;
    base.shootTimer = randRange(1.3, 2.0);
    base.souls = Math.round(11 * soulMult);
  } else if (kind === "glacier_turret") {
    base.name = "Ледяной шпиль";
    base.r = 21;
    base.hp = base.maxHp = Math.round(27 * hpMult);
    base.speed = 0;
    base.immobile = true;
    base.shootTimer = randRange(0.9, 1.45);
    base.souls = Math.round(9 * soulMult);
  } else if (kind === "snow_stalker") {
    base.name = "Снежный хищник";
    base.r = 17;
    base.hp = base.maxHp = Math.round(20 * hpMult);
    base.speed = 132 * spdMult;
    base.shootTimer = randRange(1.1, 1.7);
    base.souls = Math.round(9 * soulMult);
  // --- ЭТАЖ 6: БАГРОВОЕ ГОРНИЛО VI ---
  } else if (kind === "cinder_imp") {
    base.name = "Угольный бес";
    base.r = 15;
    base.hp = base.maxHp = Math.round(16 * hpMult);
    base.speed = 138 * spdMult;
    base.shootTimer = randRange(0.95, 1.6);
    base.souls = Math.round(8 * soulMult);
  } else if (kind === "slag_brute") {
    base.name = "Шлаковый громила";
    base.r = 22;
    base.hp = base.maxHp = Math.round(32 * hpMult);
    base.speed = 82 * spdMult;
    base.shootTimer = randRange(1.3, 2.0);
    base.souls = Math.round(11 * soulMult);
  } else if (kind === "magma_slime") {
    base.name = "Магмовый слизень";
    base.r = 19;
    base.hp = base.maxHp = Math.round(23 * hpMult);
    base.speed = 88 * spdMult;
    base.shootTimer = randRange(1.2, 1.8);
    base.souls = Math.round(9 * soulMult);
  } else if (kind === "forge_brazier") {
    base.name = "Жаровня горна";
    base.r = 21;
    base.hp = base.maxHp = Math.round(28 * hpMult);
    base.speed = 0;
    base.immobile = true;
    base.shootTimer = randRange(0.9, 1.4);
    base.souls = Math.round(9 * soulMult);
  // --- ЭТАЖ 7: СОБОР ТЕНЕЙ VII ---
  } else if (kind === "shadow_acolyte") {
    base.name = "Адепт теней";
    base.r = 17;
    base.hp = base.maxHp = Math.round(20 * hpMult);
    base.speed = 104 * spdMult;
    base.shootTimer = randRange(1.0, 1.65);
    base.souls = Math.round(10 * soulMult);
  } else if (kind === "bell_gargoyle") {
    base.name = "Соборная горгулья";
    base.r = 19;
    base.hp = base.maxHp = Math.round(24 * hpMult);
    base.speed = 122 * spdMult;
    base.flying = true;
    base.shootTimer = randRange(1.2, 1.85);
    base.souls = Math.round(10 * soulMult);
  } else if (kind === "censer_monk") {
    base.name = "Монах с кадилом";
    base.r = 18;
    base.hp = base.maxHp = Math.round(23 * hpMult);
    base.speed = 92 * spdMult;
    base.shootTimer = randRange(1.2, 1.85);
    base.souls = Math.round(10 * soulMult);
  } else if (kind === "stained_idol") {
    base.name = "Витражный идол";
    base.r = 21;
    base.hp = base.maxHp = Math.round(29 * hpMult);
    base.speed = 0;
    base.immobile = true;
    base.shootTimer = randRange(0.95, 1.45);
    base.souls = Math.round(10 * soulMult);
  // --- ЭТАЖ 8: БЕЗДНА VIII ---
  } else if (kind === "void_eye") {
    base.name = "Око пустоты";
    base.r = 17;
    base.hp = base.maxHp = Math.round(21 * hpMult);
    base.speed = 118 * spdMult;
    base.flying = true;
    base.shootTimer = randRange(1.0, 1.65);
    base.souls = Math.round(11 * soulMult);
  } else if (kind === "rift_hound") {
    base.name = "Гончая разлома";
    base.r = 17;
    base.hp = base.maxHp = Math.round(22 * hpMult);
    base.speed = 140 * spdMult;
    base.shootTimer = randRange(1.1, 1.7);
    base.souls = Math.round(10 * soulMult);
  } else if (kind === "abyss_weaver") {
    base.name = "Ткач бездны";
    base.r = 18;
    base.hp = base.maxHp = Math.round(24 * hpMult);
    base.speed = 98 * spdMult;
    base.shootTimer = randRange(1.25, 1.85);
    base.souls = Math.round(11 * soulMult);
  } else if (kind === "void_obelisk") {
    base.name = "Монолит бездны";
    base.r = 21;
    base.hp = base.maxHp = Math.round(30 * hpMult);
    base.speed = 0;
    base.immobile = true;
    base.shootTimer = randRange(0.95, 1.45);
    base.souls = Math.round(11 * soulMult);
  }

  if (allowChampion && !base.isBoss) {
    const champMult =
      (pacts && pacts.has("blood") ? 3.0 : 1) *
      (modId === "champion_call" ? 2.0 : 1);
    const champChance = Math.min(0.82, (0.14 + floorIndex * 0.045) * champMult);
    if (Math.random() < champChance) {
      const types = ["crimson", "swift", "armored"];
      applyChampionTrait(base, types[randInt(0, types.length - 1)]);
    }
  }
  return base;
}

function applyChampionTrait(en, ch) {
  if (!en || !ch || en.champion) return en;
  en.champion = ch;
  if (ch === "crimson") {
    en.hp = en.maxHp = Math.round(en.maxHp * 1.55);
    en.r = Math.round(en.r * 1.15);
    en.souls = Math.round((en.souls || 5) * 1.6);
    en.name = `${en.name} [Алый]`;
  } else if (ch === "swift") {
    en.hp = en.maxHp = Math.round(en.maxHp * 1.2);
    en.speed *= 1.32;
    en.cdRate = (en.cdRate || 1) * 1.35;
    en.souls = Math.round((en.souls || 5) * 1.5);
    en.name = `${en.name} [Быстрый]`;
  } else if (ch === "armored") {
    en.hp = en.maxHp = Math.round(en.maxHp * 1.8);
    en.souls = Math.round((en.souls || 5) * 1.7);
    en.name = `${en.name} [Броня]`;
  }
  return en;
}

function createBoss(floorIndex, itemCount = 0, coopMult = 1, pacts = null, modId = null) {
  const theme = FLOOR_THEMES[floorIndex % FLOOR_THEMES.length];
  const tier = floorIndex % FLOOR_THEMES.length;
  const titanMult = pacts && pacts.has("titan") ? 1.65 : 1;
  const titanSpd = pacts && pacts.has("titan") ? 1.15 : 1;
  const hpMult =
    Math.pow(1.42, floorIndex) * (1 + itemCount * 0.11) * coopMult * titanMult;
  const spdMult =
    (1 + Math.min(0.48, floorIndex * 0.055)) *
    (pacts && pacts.has("fury") ? 1.18 : 1) *
    titanSpd;
  const soulMult = Math.pow(1.11, floorIndex) * (modId === "abyss_fog" ? 1.18 : 1);
  const flyingBoss = tier === 2 || tier === 6 || tier === 7;
  return {
    kind: "boss",
    bossStyle: "standard",
    name:
      theme.bossName +
      (floorIndex >= FLOOR_THEMES.length
        ? ` (NG+${Math.floor(floorIndex / FLOOR_THEMES.length)})`
        : ""),
    x: CANVAS_W / 2,
    y: CANVAS_H / 2 - 40,
    vx: 0,
    vy: 0,
    r: 40,
    hp: Math.round(215 * hpMult),
    maxHp: Math.round(215 * hpMult),
    speed: 122 * spdMult,
    flying: flyingBoss,
    immobile: false,
    champion: null,
    cdRate: 1,
    phaseTimer: 1.0,
    attackIndex: -1,
    attackBag: [],
    lastAttack: -1,
    actType: null,
    actTimer: 0,
    actStep: 0,
    actData: null,
    burrowed: 0,
    phase2: false,
    jumpHeight: 0,
    jumpVel: 0,
    jumpsLeft: 0,
    dashTimer: 0,
    dashWindup: 0,
    dashesLeft: 0,
    dashX: 0,
    dashY: 0,
    slamWindup: 0,
    spiralTimer: 0,
    spiralAngle: 0,
    spiralDir: 1,
    animOffset: 0,
    hitFlash: 0,
    slowTimer: 0,
    burnTimer: 0,
    poisonTimer: 0,
    _shockCd: 0,
    armorBroken: false,
    souls: Math.round(20 * soulMult),
    isBoss: true,
    isFinalBoss: false,
    floorTier: tier,
  };
}

function createFinalBoss(
  endingId,
  floorIndex,
  itemCount = 0,
  coopMult = 1,
  pacts = null,
  modId = null,
) {
  const end = ENDINGS[endingId] || ENDINGS.mother;
  const titanMult = pacts && pacts.has("titan") ? 1.65 : 1;
  const titanSpd = pacts && pacts.has("titan") ? 1.15 : 1;
  const furySpd = pacts && pacts.has("fury") ? 1.15 : 1;
  const ngScale =
    Math.pow(1.42, Math.max(0, floorIndex - (FLOOR_THEMES.length - 1))) *
    (1 + itemCount * 0.08) *
    coopMult *
    titanMult;
  const baseHp = endingId === "delirium" ? 1360 : 1120;
  return {
    kind: "final_boss",
    bossStyle: endingId,
    endingId,
    name: end.bossName,
    x: CANVAS_W / 2,
    y: CANVAS_H / 2 - 50,
    vx: 0,
    vy: 0,
    r: 46,
    hp: Math.round(baseHp * ngScale),
    maxHp: Math.round(baseHp * ngScale),
    speed: endingId === "ancient" ? 0 : 148 * titanSpd * furySpd,
    flying: endingId === "delirium" || endingId === "mother",
    immobile: endingId === "ancient",
    champion: null,
    cdRate: 1,
    phaseTimer: 0.9,
    attackIndex: -1,
    attackBag: [],
    lastAttack: -1,
    actType: null,
    actTimer: 0,
    actStep: 0,
    actData: null,
    burrowed: 0,
    phase2: false,
    jumpHeight: 0,
    jumpVel: 0,
    jumpsLeft: 0,
    dashTimer: 0,
    dashWindup: 0,
    dashesLeft: 0,
    dashX: 0,
    dashY: 0,
    slamWindup: 0,
    spiralTimer: 0,
    spiralAngle: 0,
    spiralDir: 1,
    animOffset: 0,
    hitFlash: 0,
    slowTimer: 0,
    burnTimer: 0,
    poisonTimer: 0,
    _shockCd: 0,
    armorBroken: false,
    souls: Math.round(80 * (modId === "abyss_fog" ? 1.18 : 1)),
    isBoss: true,
    isFinalBoss: true,
    floorTier: Math.abs(floorIndex || 0) % FLOOR_THEMES.length,
  };
}

function pickRandomItem(gameInstance, source = "treasure") {
  const floorIdx = gameInstance ? gameInstance.floorIndex || 0 : 0;
  const stacksById = new Map();
  const recordStacks = (stacksObj, ownedSet) => {
    if (stacksObj && typeof stacksObj === "object") {
      for (const [id, cnt] of Object.entries(stacksObj)) {
        stacksById.set(id, Math.max(stacksById.get(id) || 0, Number(cnt) || 0));
      }
    }
    if (ownedSet) {
      for (const id of ownedSet) {
        if (!stacksById.has(id)) stacksById.set(id, 1);
      }
    }
  };
  if (gameInstance) {
    recordStacks(gameInstance.itemStacks, gameInstance.ownedItems);
    if (gameInstance.remotePlayers) {
      for (const rp of gameInstance.remotePlayers) {
        if (rp) recordStacks(rp.itemStacks, rp.ownedItems);
      }
    }
  }

  const baseWeights =
    source === "chest"
      ? { common: 68, rare: 24, epic: 7, legendary: 1 }
      : source === "boss"
        ? { common: 46, rare: 35, epic: 14, legendary: 5 }
        : source === "crypt" || source === "altar" || source === "secret"
          ? { common: 36, rare: 38, epic: 18, legendary: 8 }
          : { common: 56, rare: 28, epic: 12, legendary: 4 };

  const epicBoost = Math.min(7, floorIdx * 1.1);
  const legBoost = Math.min(4, floorIdx * 0.55);
  const rarityW = {
    common: Math.max(18, baseWeights.common - epicBoost - legBoost),
    rare: baseWeights.rare,
    epic: baseWeights.epic + epicBoost,
    legendary: baseWeights.legendary + legBoost,
  };

  const candidates = [];
  for (const it of ITEMS_DB) {
    const cur = stacksById.get(it.id) || 0;
    const maxS = it.maxStacks || 1;
    if (cur >= maxS) continue;
    // Уже собранный стакаемый предмет остаётся в пуле с весом 0.55 — игрок собирает стаки ×2/×3 вместо раздувания списка
    const stackFactor = cur > 0 ? 0.55 : 1.0;
    candidates.push({ it, w: (rarityW[it.rarity] || 40) * stackFactor });
  }

  const list =
    candidates.length > 0
      ? candidates
      : ITEMS_DB.filter((it) => (it.maxStacks || 1) > 1).map((it) => ({
          it,
          w: rarityW[it.rarity] || 30,
        }));
  const totalW = list.reduce((acc, x) => acc + x.w, 0);
  let r = Math.random() * totalW;
  for (const entry of list) {
    r -= entry.w;
    if (r <= 0) return entry.it;
  }
  return list[list.length - 1].it;
}

function pickRandomUsable(excludeId = null) {
  const list = USABLE_ITEMS_DB.filter((u) => u.id !== excludeId);
  return list[Math.floor(Math.random() * list.length)];
}

function populateShopRoom(room, gameInstance) {
  room.pedestals = (room.pedestals || []).filter(
    (ped) => ped && !(ped.price > 0 && !ped.taken),
  );
  room.pickups = (room.pickups || []).filter(
    (pk) => pk && !String(pk.kind || "").startsWith("shop_"),
  );
  const pacts = gameInstance ? gameInstance.activePacts : null;
  const modId = gameInstance ? gameInstance.floorModId : null;
  const priceMult =
    (pacts && pacts.has("greed") ? 1.65 : 1) *
    (modId === "gold_rush" ? 0.85 : 1);
  const pVal = (base) => Math.max(2, Math.round(base * priceMult));

  if (!Array.isArray(room.shopUsableSold)) room.shopUsableSold = [false, false];
  const u1 = pickRandomUsable();
  const u2 = pickRandomUsable(u1.id);
  if (!room.shopPedestalSold) {
    const it = pickRandomItem(gameInstance, "shop");
    const rarDef = ITEM_RARITIES[it.rarity] || ITEM_RARITIES.common;
    room.pedestals.push({
      x: CANVAS_W / 2 - 215,
      y: CANVAS_H / 2 + 12,
      item: it,
      price: pVal(rarDef.price),
      taken: false,
    });
  }
  if (!room.shopUsableSold[0]) {
    room.pickups.push({
      kind: "shop_usable",
      usable: u1,
      shopSlotIdx: 0,
      x: CANVAS_W / 2 - 100,
      y: CANVAS_H / 2 + 14,
      price: pVal(u1.price),
    });
  }
  if (!room.shopUsableSold[1]) {
    room.pickups.push({
      kind: "shop_usable",
      usable: u2,
      shopSlotIdx: 1,
      x: CANVAS_W / 2 + 15,
      y: CANVAS_H / 2 + 14,
      price: pVal(u2.price),
    });
  }
  if (!room.shopHeartSold) {
    room.pickups.push({
      kind: "shop_heart",
      x: CANVAS_W / 2 + 125,
      y: CANVAS_H / 2 + 14,
      price: pVal(5),
    });
  }
  if (!room.shopBombSold) {
    room.pickups.push({
      kind: "shop_bomb",
      x: CANVAS_W / 2 + 220,
      y: CANVAS_H / 2 + 14,
      price: pVal(6),
    });
  }
  if (!room.rerollMachine) {
    room.rerollMachine = {
      x: CANVAS_W / 2,
      y: WALL_Y + 116,
      cost: 4 + (pacts && pacts.has("greed") ? 4 : 0),
      uses: 0,
    };
  }
}

// 14 разнообразных шаблонов обычных комнат (дверные проходы всегда свободны)
const ROOM_PATTERNS = [
  [
    { c: 3, r: 2, k: "rock" },
    { c: 9, r: 2, k: "rock" },
    { c: 3, r: 4, k: "rock" },
    { c: 9, r: 4, k: "rock" },
  ],
  [
    { c: 5, r: 3, k: "pit" },
    { c: 6, r: 3, k: "pit" },
    { c: 7, r: 3, k: "pit" },
    { c: 2, r: 1, k: "rock" },
    { c: 10, r: 5, k: "rock" },
    { c: 10, r: 1, k: "rock" },
    { c: 2, r: 5, k: "rock" },
  ],
  [
    { c: 4, r: 2, k: "rock" },
    { c: 8, r: 2, k: "rock" },
    { c: 4, r: 4, k: "rock" },
    { c: 8, r: 4, k: "rock" },
    { c: 6, r: 3, k: "spikes" },
  ],
  [
    { c: 3, r: 3, k: "rock" },
    { c: 9, r: 3, k: "rock" },
    { c: 6, r: 2, k: "rock" },
    { c: 6, r: 4, k: "rock" },
    { c: 6, r: 3, k: "pit" },
  ],
  [
    { c: 4, r: 1, k: "pit" },
    { c: 4, r: 2, k: "pit" },
    { c: 4, r: 4, k: "pit" },
    { c: 4, r: 5, k: "pit" },
    { c: 8, r: 1, k: "pit" },
    { c: 8, r: 2, k: "pit" },
    { c: 8, r: 4, k: "pit" },
    { c: 8, r: 5, k: "pit" },
  ],
  [
    { c: 2, r: 1, k: "rock" },
    { c: 3, r: 2, k: "rock" },
    { c: 4, r: 3, k: "spikes" },
    { c: 8, r: 3, k: "spikes" },
    { c: 9, r: 4, k: "rock" },
    { c: 10, r: 5, k: "rock" },
  ],
  [
    { c: 1, r: 1, k: "rock" },
    { c: 2, r: 1, k: "rock" },
    { c: 1, r: 2, k: "rock" },
    { c: 11, r: 1, k: "rock" },
    { c: 10, r: 1, k: "rock" },
    { c: 11, r: 2, k: "rock" },
    { c: 1, r: 5, k: "rock" },
    { c: 2, r: 5, k: "rock" },
    { c: 1, r: 4, k: "rock" },
    { c: 11, r: 5, k: "rock" },
    { c: 10, r: 5, k: "rock" },
    { c: 11, r: 4, k: "rock" },
    { c: 5, r: 2, k: "spikes" },
    { c: 7, r: 4, k: "spikes" },
  ],
  [
    { c: 3, r: 1, k: "rock" },
    { c: 6, r: 2, k: "rock" },
    { c: 9, r: 1, k: "rock" },
    { c: 4, r: 3, k: "rock" },
    { c: 8, r: 3, k: "rock" },
    { c: 3, r: 5, k: "rock" },
    { c: 6, r: 4, k: "rock" },
    { c: 9, r: 5, k: "rock" },
  ],
  [
    { c: 4, r: 2, k: "pit" },
    { c: 5, r: 1, k: "pit" },
    { c: 7, r: 1, k: "pit" },
    { c: 8, r: 2, k: "pit" },
    { c: 4, r: 4, k: "pit" },
    { c: 5, r: 5, k: "pit" },
    { c: 7, r: 5, k: "pit" },
    { c: 8, r: 4, k: "pit" },
    { c: 6, r: 3, k: "rock" },
  ],
  [
    { c: 3, r: 2, k: "spikes" },
    { c: 3, r: 4, k: "spikes" },
    { c: 9, r: 2, k: "spikes" },
    { c: 9, r: 4, k: "spikes" },
    { c: 5, r: 3, k: "rock" },
    { c: 7, r: 3, k: "rock" },
  ],
  [
    { c: 3, r: 1, k: "rock" },
    { c: 3, r: 2, k: "rock" },
    { c: 3, r: 4, k: "rock" },
    { c: 3, r: 5, k: "rock" },
    { c: 9, r: 1, k: "rock" },
    { c: 9, r: 2, k: "rock" },
    { c: 9, r: 4, k: "rock" },
    { c: 9, r: 5, k: "rock" },
    { c: 6, r: 2, k: "spikes" },
    { c: 6, r: 4, k: "spikes" },
  ],
  [
    { c: 2, r: 2, k: "pit" },
    { c: 2, r: 4, k: "pit" },
    { c: 10, r: 2, k: "pit" },
    { c: 10, r: 4, k: "pit" },
    { c: 5, r: 2, k: "rock" },
    { c: 7, r: 2, k: "rock" },
    { c: 5, r: 4, k: "rock" },
    { c: 7, r: 4, k: "rock" },
  ],
  [
    { c: 5, r: 2, k: "rock" },
    { c: 6, r: 2, k: "rock" },
    { c: 7, r: 2, k: "rock" },
    { c: 5, r: 4, k: "rock" },
    { c: 6, r: 4, k: "rock" },
    { c: 7, r: 4, k: "rock" },
    { c: 2, r: 3, k: "spikes" },
    { c: 10, r: 3, k: "spikes" },
  ],
  [
    { c: 4, r: 3, k: "pit" },
    { c: 8, r: 3, k: "pit" },
    { c: 6, r: 1, k: "spikes" },
    { c: 6, r: 5, k: "spikes" },
  ],
  // 15. Мост над пропастью (горизонтальный перешеек)
  [
    { c: 5, r: 1, k: "pit" },
    { c: 5, r: 2, k: "pit" },
    { c: 7, r: 1, k: "pit" },
    { c: 7, r: 2, k: "pit" },
    { c: 5, r: 4, k: "pit" },
    { c: 5, r: 5, k: "pit" },
    { c: 7, r: 4, k: "pit" },
    { c: 7, r: 5, k: "pit" },
    { c: 2, r: 2, k: "rock" },
    { c: 10, r: 4, k: "rock" },
  ],
  // 16. Колизей-ромб из шипов и укрытий
  [
    { c: 6, r: 2, k: "spikes" },
    { c: 5, r: 3, k: "spikes" },
    { c: 7, r: 3, k: "spikes" },
    { c: 6, r: 4, k: "spikes" },
    { c: 2, r: 1, k: "rock" },
    { c: 10, r: 1, k: "rock" },
    { c: 2, r: 5, k: "rock" },
    { c: 10, r: 5, k: "rock" },
  ],
  // 17. Две крепости с бойницами
  [
    { c: 2, r: 1, k: "rock" },
    { c: 3, r: 1, k: "rock" },
    { c: 2, r: 2, k: "rock" },
    { c: 2, r: 4, k: "rock" },
    { c: 2, r: 5, k: "rock" },
    { c: 3, r: 5, k: "rock" },
    { c: 9, r: 1, k: "rock" },
    { c: 10, r: 1, k: "rock" },
    { c: 10, r: 2, k: "rock" },
    { c: 10, r: 4, k: "rock" },
    { c: 10, r: 5, k: "rock" },
    { c: 9, r: 5, k: "rock" },
    { c: 6, r: 3, k: "rock" },
  ],
  // 18. Шахматные колонны
  [
    { c: 2, r: 1, k: "rock" },
    { c: 4, r: 2, k: "rock" },
    { c: 2, r: 5, k: "rock" },
    { c: 4, r: 4, k: "rock" },
    { c: 8, r: 2, k: "rock" },
    { c: 10, r: 1, k: "rock" },
    { c: 8, r: 4, k: "rock" },
    { c: 10, r: 5, k: "rock" },
    { c: 6, r: 3, k: "spikes" },
  ],
  // 19. Змеиный лабиринт
  [
    { c: 3, r: 1, k: "rock" },
    { c: 3, r: 2, k: "rock" },
    { c: 3, r: 3, k: "rock" },
    { c: 6, r: 3, k: "rock" },
    { c: 6, r: 4, k: "rock" },
    { c: 6, r: 5, k: "rock" },
    { c: 9, r: 1, k: "rock" },
    { c: 9, r: 2, k: "rock" },
    { c: 9, r: 3, k: "rock" },
    { c: 4, r: 5, k: "spikes" },
    { c: 8, r: 5, k: "spikes" },
  ],
  // 20. Ямы по флангам и центральный коридор
  [
    { c: 1, r: 1, k: "pit" },
    { c: 2, r: 1, k: "pit" },
    { c: 3, r: 1, k: "pit" },
    { c: 9, r: 1, k: "pit" },
    { c: 10, r: 1, k: "pit" },
    { c: 11, r: 1, k: "pit" },
    { c: 1, r: 5, k: "pit" },
    { c: 2, r: 5, k: "pit" },
    { c: 3, r: 5, k: "pit" },
    { c: 9, r: 5, k: "pit" },
    { c: 10, r: 5, k: "pit" },
    { c: 11, r: 5, k: "pit" },
    { c: 5, r: 3, k: "rock" },
    { c: 7, r: 3, k: "rock" },
  ],
  // 21. Каменный крест в центре
  [
    { c: 6, r: 2, k: "rock" },
    { c: 6, r: 3, k: "rock" },
    { c: 6, r: 4, k: "rock" },
    { c: 5, r: 3, k: "rock" },
    { c: 7, r: 3, k: "rock" },
    { c: 3, r: 2, k: "spikes" },
    { c: 9, r: 2, k: "spikes" },
    { c: 3, r: 4, k: "spikes" },
    { c: 9, r: 4, k: "spikes" },
  ],
  // 22. Двойной ров с шипастыми мостами
  [
    { c: 4, r: 1, k: "pit" },
    { c: 4, r: 2, k: "rock" },
    { c: 4, r: 3, k: "spikes" },
    { c: 4, r: 4, k: "rock" },
    { c: 4, r: 5, k: "pit" },
    { c: 8, r: 1, k: "pit" },
    { c: 8, r: 2, k: "rock" },
    { c: 8, r: 3, k: "spikes" },
    { c: 8, r: 4, k: "rock" },
    { c: 8, r: 5, k: "pit" },
  ],
  // 23. Снайперские ниши
  [
    { c: 3, r: 2, k: "rock" },
    { c: 4, r: 2, k: "rock" },
    { c: 3, r: 3, k: "pit" },
    { c: 8, r: 4, k: "rock" },
    { c: 9, r: 4, k: "rock" },
    { c: 9, r: 3, k: "pit" },
    { c: 5, r: 5, k: "rock" },
    { c: 7, r: 1, k: "rock" },
  ],
  // 24. Открытая арена с 4 угловыми шипами и 2 укрытиями
  [
    { c: 2, r: 1, k: "spikes" },
    { c: 10, r: 1, k: "spikes" },
    { c: 2, r: 5, k: "spikes" },
    { c: 10, r: 5, k: "spikes" },
    { c: 4, r: 3, k: "rock" },
    { c: 8, r: 3, k: "rock" },
  ],
  // 25. Катакомбные саркофаги
  [
    { c: 2, r: 2, k: "rock" },
    { c: 3, r: 2, k: "rock" },
    { c: 2, r: 4, k: "rock" },
    { c: 3, r: 4, k: "rock" },
    { c: 9, r: 2, k: "rock" },
    { c: 10, r: 2, k: "rock" },
    { c: 9, r: 4, k: "rock" },
    { c: 10, r: 4, k: "rock" },
    { c: 6, r: 2, k: "pit" },
    { c: 6, r: 4, k: "pit" },
  ],
  // 26. Диагональный разлом
  [
    { c: 2, r: 1, k: "pit" },
    { c: 3, r: 2, k: "pit" },
    { c: 4, r: 2, k: "rock" },
    { c: 8, r: 4, k: "rock" },
    { c: 9, r: 4, k: "pit" },
    { c: 10, r: 5, k: "pit" },
    { c: 9, r: 1, k: "spikes" },
    { c: 3, r: 5, k: "spikes" },
  ],
  // 27. Песочные часы из ям
  [
    { c: 3, r: 1, k: "pit" },
    { c: 4, r: 2, k: "pit" },
    { c: 3, r: 5, k: "pit" },
    { c: 4, r: 4, k: "pit" },
    { c: 9, r: 1, k: "pit" },
    { c: 8, r: 2, k: "pit" },
    { c: 9, r: 5, k: "pit" },
    { c: 8, r: 4, k: "pit" },
    { c: 6, r: 3, k: "spikes" },
  ],
  // 28. Каменное кольцо-цитадель
  [
    { c: 4, r: 1, k: "rock" },
    { c: 5, r: 1, k: "rock" },
    { c: 7, r: 1, k: "rock" },
    { c: 8, r: 1, k: "rock" },
    { c: 4, r: 5, k: "rock" },
    { c: 5, r: 5, k: "rock" },
    { c: 7, r: 5, k: "rock" },
    { c: 8, r: 5, k: "rock" },
    { c: 2, r: 2, k: "pit" },
    { c: 2, r: 4, k: "pit" },
    { c: 10, r: 2, k: "pit" },
    { c: 10, r: 4, k: "pit" },
  ],
];

const FORGE_BLESSINGS = [
  {
    id: "fury",
    name: "Клеймо Ярости",
    short: "ЯРОСТЬ",
    color: "#ff4d6d",
    desc: "+25% урона и +8% крита, но -10 скорости",
    apply: (actor) => {
      actor.damage = +(actor.damage * 1.25).toFixed(2);
      const curCrit = actor.critChance || 0;
      actor.critChance = Math.min(Math.max(0.75, curCrit), curCrit + 0.08);
      const curSpd = actor.speed || 200;
      actor.speed = Math.max(Math.min(175, curSpd), curSpd - 10);
    },
  },
  {
    id: "wind",
    name: "Благословение Ветра",
    short: "ВЕТЕР",
    color: "#80ed99",
    desc: "+28 к скорости и +0.65 к скорострельности",
    apply: (actor) => {
      actor.speed += 28;
      actor.fireRate = +(actor.fireRate + 0.65).toFixed(2);
    },
  },
  {
    id: "vessel",
    name: "Сосуд Душ",
    short: "ДУШИ",
    color: "#4cc9f0",
    desc: "+1 сердце души, +30 маны и +1 заряд фляги (до 4)",
    apply: (actor) => {
      addSoulHearts(actor, 2);
      actor.maxMana += 30;
      actor.mana = actor.maxMana;
      actor.maxEstus = Math.min(MAX_ESTUS, (actor.maxEstus || 2) + 1);
      actor.estus = actor.maxEstus;
    },
  },
  {
    id: "greed",
    name: "Печать Алчности",
    short: "ЗОЛОТО",
    color: "#ffd166",
    desc: "+7 монет, +1 бомба и +20 душ",
    apply: (actor, game) => {
      if (game && game.player) {
        addCoins(game.player, 7);
        addBombs(game.player, 1);
        game.gainSouls(20);
      }
    },
  },
];

function createRoomData(
  gx,
  gy,
  type,
  floorIndex,
  gameInstance,
  patternIdx = null,
) {
  const room = {
    gx,
    gy,
    type,
    visited: type === "start",
    cleared:
      type === "start" ||
      type === "treasure" ||
      type === "shop" ||
      type === "secret" ||
      type === "altar",
    secretFound: type !== "secret",
    doors: { N: null, S: null, E: null, W: null },
    obstacles: [],
    enemies: [],
    pickups: [],
    pedestals: [],
    decals: [],
    bombs: [],
    trapdoor: null,
    endingPortals: [],
    rerollMachine: null,
    altar: null,
  };

  if (type === "normal") {
    const chosenIdx =
      patternIdx !== null
        ? patternIdx
        : randInt(0, ROOM_PATTERNS.length - 1);
    const layout = ROOM_PATTERNS[chosenIdx % ROOM_PATTERNS.length];
    const addObs = (c, r, kind) => {
      if (
        (c === 6 && (r === 0 || r === 6)) ||
        (r === 3 && (c === 0 || c === 12))
      )
        return;
      const p = tileToWorld(c, r);
      room.obstacles.push({
        kind,
        x: p.x - TILE_W * 0.44,
        y: p.y - TILE_H * 0.44,
        w: TILE_W * 0.88,
        h: TILE_H * 0.88,
      });
    };
    for (const cell of layout) addObs(cell.c, cell.r, cell.k);

    // Взрывные бочки Пепла (1-2 шт. в 65% обычных комнат)
    if (Math.random() < 0.65) {
      const barrelCount = Math.random() < 0.45 ? 2 : 1;
      for (let bi = 0; bi < barrelCount; bi++) {
        for (let tries = 0; tries < 25; tries++) {
          const bc = randInt(2, GRID_COLS - 3);
          const br = randInt(1, GRID_ROWS - 2);
          if ((bc === 6 && (br <= 1 || br >= 5)) || (br === 3 && (bc <= 1 || bc >= 11))) continue;
          const bwp = tileToWorld(bc, br);
          const occupied = room.obstacles.some((o) =>
            circleRectCollide(bwp.x, bwp.y, 26, o.x, o.y, o.w, o.h),
          );
          if (!occupied) {
            const barrelObj = {
              kind: "barrel",
              hp: 2,
              x: bwp.x - TILE_W * 0.36,
              y: bwp.y - TILE_H * 0.36,
              w: TILE_W * 0.72,
              h: TILE_H * 0.72,
            };
            room.obstacles.push(barrelObj);
            const testGrid = computeReachableTiles(room);
            const allDoorsOk =
              testGrid[0][6] &&
              testGrid[GRID_ROWS - 1][6] &&
              testGrid[3][0] &&
              testGrid[3][GRID_COLS - 1];
            if (allDoorsOk) break;
            room.obstacles.pop();
          }
        }
      }
    }

    const playerCount = gameInstance
      ? gameInstance.getAllPlayers().length
      : 1;
    const coopMult = 1 + (playerCount - 1) * 0.45;
    const pool = getFloorEnemyPool(floorIndex);
    const furyExtra =
      gameInstance && gameInstance.activePacts && gameInstance.activePacts.has("fury")
        ? 1
        : 0;
    const count =
      randInt(4, 6) +
      Math.min(3, floorIndex) +
      furyExtra +
      (playerCount > 1 && floorIndex >= 1 ? 1 : 0);
    const doorSpots = [
      [CANVAS_W / 2, WALL_Y + 26],
      [CANVAS_W / 2, CANVAS_H - WALL_Y - 26],
      [WALL_X + 26, CANVAS_H / 2],
      [CANVAS_W - WALL_X - 26, CANVAS_H / 2],
    ];
    const nearDoor = (x, y) =>
      doorSpots.some(([dx, dy]) => Math.hypot(x - dx, y - dy) < 155);
    const reachableGrid = computeReachableTiles(room);
    const safeGroundTiles = [];
    for (let r = 1; r <= GRID_ROWS - 2; r++) {
      for (let c = 1; c <= GRID_COLS - 2; c++) {
        if (!reachableGrid[r][c]) continue;
        const wp = tileToWorld(c, r);
        if (nearDoor(wp.x, wp.y)) continue;
        if (
          room.obstacles.some((o) =>
            circleRectCollide(wp.x, wp.y, 24, o.x, o.y, o.w, o.h),
          )
        )
          continue;
        safeGroundTiles.push(wp);
      }
    }
    for (let i = 0; i < count; i++) {
      const kind = pickFloorEnemyKind(pool, room.enemies, 1, 0.12);
      const isFlyKind = FLYING_ENEMY_KINDS.has(kind);
      let ex, ey;
      if (!isFlyKind && safeGroundTiles.length > 0) {
        const pick = safeGroundTiles[randInt(0, safeGroundTiles.length - 1)];
        ex = pick.x;
        ey = pick.y;
      } else {
        let tries = 0;
        do {
          const c = randInt(2, GRID_COLS - 3);
          const r = randInt(1, GRID_ROWS - 2);
          const wp = tileToWorld(c, r);
          ex = wp.x;
          ey = wp.y;
          tries++;
        } while (
          tries < 40 &&
          (nearDoor(ex, ey) ||
            (!isFlyKind &&
              (!reachableGrid[worldToTile(ex, ey).r][worldToTile(ex, ey).c] ||
                room.obstacles.some((o) =>
                  circleRectCollide(ex, ey, 24, o.x, o.y, o.w, o.h),
                ))))
        );
      }
      room.enemies.push(
        createEnemy(
          kind,
          ex,
          ey,
          floorIndex,
          coopMult,
          true,
          {
            pacts: gameInstance ? gameInstance.activePacts : null,
            modId: gameInstance ? gameInstance.floorModId : null,
          },
        ),
      );
    }
    // Печать Крови: гарантированный минимум 1 чемпион в каждой боевой комнате
    if (
      gameInstance &&
      gameInstance.activePacts &&
      gameInstance.activePacts.has("blood") &&
      room.enemies.length > 0 &&
      !room.enemies.some((en) => en.champion)
    ) {
      const pickE = room.enemies[randInt(0, room.enemies.length - 1)];
      const types = ["crimson", "swift", "armored"];
      const ch = types[randInt(0, types.length - 1)];
      pickE.champion = ch;
      if (ch === "crimson") {
        pickE.hp = pickE.maxHp = Math.round(pickE.maxHp * 1.55);
        pickE.r = Math.round(pickE.r * 1.15);
        pickE.name = `${pickE.name} [Алый]`;
      } else if (ch === "swift") {
        pickE.hp = pickE.maxHp = Math.round(pickE.maxHp * 1.2);
        pickE.speed *= 1.32;
        pickE.cdRate *= 1.35;
        pickE.name = `${pickE.name} [Быстрый]`;
      } else {
        pickE.hp = pickE.maxHp = Math.round(pickE.maxHp * 1.8);
        pickE.name = `${pickE.name} [Броня]`;
      }
    }
  } else if (type === "treasure") {
    const it = pickRandomItem(gameInstance, "treasure");
    room.pedestals.push({
      x: CANVAS_W / 2,
      y: CANVAS_H / 2,
      item: it,
      price: 0,
      taken: false,
    });
  } else if (type === "shop") {
    populateShopRoom(room, gameInstance);
  } else if (type === "secret") {
    if (Math.random() < 0.4) {
      const it = pickRandomItem(gameInstance, "secret");
      room.pedestals.push({
        x: CANVAS_W / 2,
        y: CANVAS_H / 2 - 20,
        item: it,
        price: 0,
        taken: false,
      });
    } else {
      room.pickups.push({
        kind: "chest_wood",
        x: CANVAS_W / 2,
        y: CANVAS_H / 2 - 14,
      });
    }
    if (Math.random() < 0.5) {
      room.pickups.push({
        kind: "soul_heart",
        x: CANVAS_W / 2 - 80,
        y: CANVAS_H / 2 + 50,
      });
    }
    for (let k = 0; k < 2; k++) {
      room.pickups.push({
        kind: "coin",
        x: CANVAS_W / 2 + 45 + k * 28,
        y: CANVAS_H / 2 + 50,
      });
    }
  } else if (type === "altar") {
    const variants = ["blood", "challenge", "forge"];
    const kind = variants[randInt(0, variants.length - 1)];
    if (kind === "blood") {
      const it1 = pickRandomItem(gameInstance, "altar");
      let it2 = pickRandomItem(gameInstance, "altar");
      for (let tries = 0; tries < 8 && it2.id === it1.id; tries++) {
        it2 = pickRandomItem(gameInstance, "altar");
      }
      room.altar = { kind: "blood", state: "ready" };
      room.pedestals.push(
        {
          x: CANVAS_W / 2 - 138,
          y: CANVAS_H / 2 + 12,
          item: it1,
          price: 0,
          bloodCost: 1,
          exclusiveGroup: "blood_altar",
          taken: false,
        },
        {
          x: CANVAS_W / 2 + 138,
          y: CANVAS_H / 2 + 12,
          item: it2,
          price: 0,
          bloodCost: 1,
          exclusiveGroup: "blood_altar",
          taken: false,
        },
      );
    } else if (kind === "challenge") {
      room.altar = {
        kind: "challenge",
        x: CANVAS_W / 2,
        y: CANVAS_H / 2 - 8,
        state: "ready",
        holdTimer: 0,
      };
    } else {
      const pool = FORGE_BLESSINGS.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      room.altar = {
        kind: "forge",
        state: "ready",
        options: [
          { id: pool[0].id, x: CANVAS_W / 2 - 130, y: CANVAS_H / 2 + 18, taken: false },
          { id: pool[1].id, x: CANVAS_W / 2 + 130, y: CANVAS_H / 2 + 18, taken: false },
        ],
      };
    }
  } else if (type === "crypt") {
    room.cryptWavesLeft = 1;
    const playerCount = gameInstance
      ? gameInstance.getAllPlayers().length
      : 1;
    const coopMult = 1 + (playerCount - 1) * 0.45;
    const eOpts = {
      pacts: gameInstance ? gameInstance.activePacts : null,
      modId: gameInstance ? gameInstance.floorModId : null,
    };
    const pillars = [
      [3, 2],
      [9, 2],
      [3, 4],
      [9, 4],
    ];
    for (const [pc, pr] of pillars) {
      const wp = tileToWorld(pc, pr);
      room.obstacles.push({
        kind: "rock",
        x: wp.x - TILE_W * 0.42,
        y: wp.y - TILE_H * 0.42,
        w: TILE_W * 0.84,
        h: TILE_H * 0.84,
      });
    }
    const cPool = getFloorEnemyPool(floorIndex);
    const spots = [
      [CANVAS_W / 2 - 140, CANVAS_H / 2 - 75],
      [CANVAS_W / 2 + 140, CANVAS_H / 2 - 75],
      [CANVAS_W / 2 - 140, CANVAS_H / 2 + 75],
      [CANVAS_W / 2 + 140, CANVAS_H / 2 + 75],
    ];
    for (let i = 0; i < 4; i++) {
      const [ex, ey] = spots[i];
      const en = createEnemy(
        pickFloorEnemyKind(cPool, room.enemies, 1, 0.14),
        ex,
        ey,
        floorIndex,
        coopMult,
        i > 0,
        eOpts,
      );
      if (i === 0 && !en.champion) {
        en.champion = "crimson";
        en.hp = en.maxHp = Math.round(en.maxHp * 1.45);
        en.r = Math.round(en.r * 1.12);
        en.name = `${en.name} [Алый]`;
      }
      room.enemies.push(en);
    }
  } else if (type === "boss") {
    let itemsCount = gameInstance ? gameInstance.ownedItems.size : 0;
    if (gameInstance && gameInstance.remotePlayers) {
      for (const rp of gameInstance.remotePlayers) {
        if (rp && rp.alive !== false && rp.ownedItems) {
          itemsCount += rp.ownedItems.size;
        }
      }
    }
    const pCnt = gameInstance ? gameInstance.getAllPlayers().length : 1;
    const coopMult = 1 + (pCnt - 1) * 0.45;
    room.enemies.push(
      createBoss(
        floorIndex,
        itemsCount,
        coopMult,
        gameInstance ? gameInstance.activePacts : null,
      ),
    );
    room.trapdoor = {
      x: CANVAS_W / 2 + 110,
      y: CANVAS_H / 2 + 10,
      closed: true,
      openAnim: 0,
      readyTimer: 1.25,
    };
  }
  return room;
}

function generateFloor(floorIndex, gameInstance) {
  const modId = gameInstance ? gameInstance.floorModId : null;
  const targetRooms =
    10 + Math.min(8, floorIndex) + (modId === "labyrinth" ? 3 : 0);
  const map = new Map();
  const key = (x, y) => `${x},${y}`;
  const coords = [{ x: 0, y: 0 }];
  map.set(key(0, 0), { x: 0, y: 0, type: "start" });

  const dirs = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ];
  let guard = 0;
  while (coords.length < targetRooms && guard < 250) {
    guard++;
    const base = coords[Math.floor(Math.random() * coords.length)];
    const [dx, dy] = dirs[Math.floor(Math.random() * 4)];
    const nx = base.x + dx;
    const ny = base.y + dy;
    if (map.has(key(nx, ny))) continue;
    let adj = 0;
    for (const [ax, ay] of dirs)
      if (map.has(key(nx + ax, ny + ay))) adj++;
    if (adj > 1 && Math.random() < 0.72) continue;
    map.set(key(nx, ny), { x: nx, y: ny, type: "normal" });
    coords.push({ x: nx, y: ny });
  }

  // Комната босса ВСЕГДА строгий тупик (ровно 1 вход, никогда не переходная!)
  const countNeighbors = (x, y) => {
    let n = 0;
    for (const [ax, ay] of dirs) {
      if (map.has(key(x + ax, y + ay))) n++;
    }
    return n;
  };
  const deadEnds = coords.filter(
    (c) => !(c.x === 0 && c.y === 0) && countNeighbors(c.x, c.y) === 1,
  );
  const farDeadEnds = deadEnds.filter((c) => Math.abs(c.x) + Math.abs(c.y) >= 2);
  const bossPool = farDeadEnds.length > 0 ? farDeadEnds : deadEnds;

  let bossNode = null;
  let bestDist = -1;
  for (const c of bossPool) {
    const d = Math.abs(c.x) + Math.abs(c.y);
    if (d > bestDist) {
      bestDist = d;
      bossNode = c;
    }
  }
  // Страховка: если случайный граф не дал ни одного тупика — пристраиваем отдельный 1-входовой тупик-босса снаружи
  if (!bossNode) {
    const sortedByDist = coords
      .filter((c) => !(c.x === 0 && c.y === 0))
      .sort((a, b) => Math.abs(b.x) + Math.abs(b.y) - (Math.abs(a.x) + Math.abs(a.y)));
    outerBoss: for (const base of sortedByDist) {
      for (const [dx, dy] of dirs) {
        const nx = base.x + dx;
        const ny = base.y + dy;
        if (map.has(key(nx, ny))) continue;
        if (countNeighbors(nx, ny) === 1) {
          bossNode = { x: nx, y: ny };
          map.set(key(nx, ny), { x: nx, y: ny, type: "boss" });
          coords.push(bossNode);
          break outerBoss;
        }
      }
    }
  }
  if (!bossNode) {
    bossNode = coords[coords.length - 1];
  }
  map.get(key(bossNode.x, bossNode.y)).type = "boss";

  const normalList = coords.filter(
    (c) => map.get(key(c.x, c.y)).type === "normal",
  );
  // Единственная гарантированная комната с предметом — Сокровищница (1 на этаж)
  if (normalList.length > 0) {
    const tr = normalList.pop();
    map.get(key(tr.x, tr.y)).type = "treasure";
  }
  // Все остальные комнаты, потенциально дающие предмет, появляются с шансом
  if (normalList.length > 0 && Math.random() < 0.45) {
    const sh = normalList.shift();
    map.get(key(sh.x, sh.y)).type = "shop";
  }
  if (normalList.length > 1 && Math.random() < 0.28) {
    const alt = normalList.pop();
    map.get(key(alt.x, alt.y)).type = "altar";
  }
  if (floorIndex >= 1 && normalList.length > 2 && Math.random() < 0.22) {
    const cr = normalList.pop();
    map.get(key(cr.x, cr.y)).type = "crypt";
  }

  const secretSpawnChance = modId === "labyrinth" ? 0.52 : 0.32;
  if (Math.random() < secretSpawnChance) {
    const candidates = [];
    for (const c of coords) {
      const node = map.get(key(c.x, c.y));
      if (node.type === "boss") continue;
      for (const [dx, dy] of dirs) {
        const sx = c.x + dx;
        const sy = c.y + dy;
        if (map.has(key(sx, sy))) continue;
        let adjBoss = false,
          adjCount = 0;
        for (const [ax, ay] of dirs) {
          const nb = map.get(key(sx + ax, sy + ay));
          if (nb) {
            adjCount++;
            if (nb.type === "boss") adjBoss = true;
          }
        }
        if (!adjBoss) candidates.push({ x: sx, y: sy, adjCount });
      }
    }
    candidates.sort((a, b) => b.adjCount - a.adjCount);
    if (candidates.length > 0) {
      const sec = candidates[0];
      map.set(key(sec.x, sec.y), { x: sec.x, y: sec.y, type: "secret" });
      coords.push({ x: sec.x, y: sec.y });
    }
  }

  const rooms = new Map();
  const patternDeck = Array.from(
    { length: ROOM_PATTERNS.length },
    (_, idx) => idx,
  );
  for (let i = patternDeck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [patternDeck[i], patternDeck[j]] = [patternDeck[j], patternDeck[i]];
  }
  let deckCursor = 0;

  for (const c of coords) {
    const info = map.get(key(c.x, c.y));
    const pIdx =
      info.type === "normal"
        ? patternDeck[deckCursor++ % patternDeck.length]
        : null;
    rooms.set(
      key(c.x, c.y),
      createRoomData(
        c.x,
        c.y,
        info.type,
        floorIndex,
        gameInstance,
        pIdx,
      ),
    );
  }

  const dirMap = [
    { dx: 0, dy: -1, d: "N" },
    { dx: 0, dy: 1, d: "S" },
    { dx: 1, dy: 0, d: "E" },
    { dx: -1, dy: 0, d: "W" },
  ];
  for (const [, room] of rooms.entries()) {
    for (const dm of dirMap) {
      const nb = rooms.get(key(room.gx + dm.dx, room.gy + dm.dy));
      if (!nb) continue;
      const isSecretWall =
        room.type === "secret" || nb.type === "secret";
      room.doors[dm.d] = {
        targetKey: key(nb.gx, nb.gy),
        targetType: nb.type,
        secret: isSecretWall,
        opened: !isSecretWall,
      };
    }
  }

  return { rooms, startKey: key(0, 0) };
}

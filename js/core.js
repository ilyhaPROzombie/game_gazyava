"use strict";

// ====================================================================
// 1. КОНСТАНТЫ, СОСТОЯНИЯ И ГЕОМЕТРИЯ (ИЗ 5-Й ВЕРСИИ)
// ====================================================================
const CANVAS_W = 960;
const CANVAS_H = 600;
const WALL_X = 76;
const WALL_Y = 64;
const GRID_COLS = 13;
const GRID_ROWS = 7;
const TILE_W = (CANVAS_W - WALL_X * 2) / GRID_COLS;
const TILE_H = (CANVAS_H - WALL_Y * 2) / GRID_ROWS;

const STATE = {
  MENU: "MENU",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  LEVELUP: "LEVELUP",
  DEAD: "DEAD",
  VICTORY: "VICTORY",
};

let gameState = STATE.MENU;
const LAST_HERO_KEY = "doa_last_hero_v1";
function loadLastHeroId() {
  try {
    const v = localStorage.getItem(LAST_HERO_KEY);
    return v && typeof v === "string" ? v : "alchemist";
  } catch (_) {
    return "alchemist";
  }
}
function saveLastHeroId(id) {
  if (!id || typeof id !== "string") return;
  try {
    localStorage.setItem(LAST_HERO_KEY, id);
  } catch (_) {}
}
let selectedCharId = loadLastHeroId();
let menuPreviewCharId = selectedCharId;
let activeRunCharId = null;

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const miniCanvas = document.getElementById("minimap");
const miniCtx = miniCanvas.getContext("2d");

function getViewSize() {
  const shell = document.getElementById("game-shell");
  if (shell && shell.clientWidth > 0 && shell.clientHeight > 0) {
    return { w: shell.clientWidth, h: shell.clientHeight };
  }
  return { w: window.innerWidth || 800, h: window.innerHeight || 600 };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function drawRoundRect(c, x, y, w, h, r = 8) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}
function randRange(a, b) {
  return a + Math.random() * (b - a);
}
function randInt(a, b) {
  return Math.floor(randRange(a, b + 1));
}

function tileToWorld(c, r) {
  return {
    x: WALL_X + (c + 0.5) * TILE_W,
    y: WALL_Y + (r + 0.5) * TILE_H,
  };
}

function worldToTile(x, y) {
  return {
    c: clamp(Math.floor((x - WALL_X) / TILE_W), 0, GRID_COLS - 1),
    r: clamp(Math.floor((y - WALL_Y) / TILE_H), 0, GRID_ROWS - 1),
  };
}

function circleRectCollide(cx, cy, cr, rx, ry, rw, rh) {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < cr * cr;
}

// Выталкивание наземной сущности из камней/ям (пауки и боссы никогда не застревают в блоках)
function pushOutOfObstacles(ent, room) {
  if (!room || ent.flying) return;
  for (let pass = 0; pass < 4; pass++) {
    let overlapped = false;
    for (const o of room.obstacles) {
      if (o.kind !== "rock" && o.kind !== "pit" && o.kind !== "barrel") continue;
      if (!circleRectCollide(ent.x, ent.y, ent.r, o.x, o.y, o.w, o.h))
        continue;
      overlapped = true;

      const leftPen = ent.x + ent.r - o.x;
      const rightPen = o.x + o.w - (ent.x - ent.r);
      const topPen = ent.y + ent.r - o.y;
      const bottomPen = o.y + o.h - (ent.y - ent.r);
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

      if (minPen === leftPen) ent.x = o.x - ent.r - 1;
      else if (minPen === rightPen) ent.x = o.x + o.w + ent.r + 1;
      else if (minPen === topPen) ent.y = o.y - ent.r - 1;
      else ent.y = o.y + o.h + ent.r + 1;

      ent.x = clamp(ent.x, WALL_X + ent.r, CANVAS_W - WALL_X - ent.r);
      ent.y = clamp(ent.y, WALL_Y + ent.r, CANVAS_H - WALL_Y - ent.r);
    }
    if (!overlapped) return;
  }
  const cur = worldToTile(ent.x, ent.y);
  let bestPos = null,
    bestD = Infinity;
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const wp = tileToWorld(c, r);
      const blocked = room.obstacles.some(
        (o) =>
          (o.kind === "rock" || o.kind === "pit" || o.kind === "barrel") &&
          circleRectCollide(wp.x, wp.y, ent.r, o.x, o.y, o.w, o.h),
      );
      if (!blocked) {
        const d = Math.hypot(c - cur.c, r - cur.r);
        if (d < bestD) {
          bestD = d;
          bestPos = wp;
        }
      }
    }
  }
  if (bestPos) {
    ent.x = bestPos.x;
    ent.y = bestPos.y;
  }
}

// Безопасная позиция для выпадения расходников (выталкивает из ям, камней и шипов)
function findSafeDropPos(room, x, y, r = 14) {
  let sx = clamp(x, WALL_X + r + 4, CANVAS_W - WALL_X - r - 4);
  let sy = clamp(y, WALL_Y + r + 4, CANVAS_H - WALL_Y - r - 4);
  if (!room || !room.obstacles || room.obstacles.length === 0) {
    return { x: sx, y: sy };
  }
  const isBlocked = (px, py) =>
    room.obstacles.some(
      (o) =>
        (o.kind === "rock" || o.kind === "pit" || o.kind === "spikes" || o.kind === "barrel") &&
        circleRectCollide(px, py, r, o.x, o.y, o.w, o.h),
    );
  if (!isBlocked(sx, sy)) return { x: sx, y: sy };

  // Сначала пробуем мягко вытолкнуть за границу препятствия
  for (let pass = 0; pass < 4; pass++) {
    let hit = false;
    for (const o of room.obstacles) {
      if (o.kind !== "rock" && o.kind !== "pit" && o.kind !== "spikes" && o.kind !== "barrel") continue;
      if (!circleRectCollide(sx, sy, r, o.x, o.y, o.w, o.h)) continue;
      hit = true;
      const leftPen = sx + r - o.x;
      const rightPen = o.x + o.w - (sx - r);
      const topPen = sy + r - o.y;
      const bottomPen = o.y + o.h - (sy - r);
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
      if (minPen === leftPen) sx = o.x - r - 3;
      else if (minPen === rightPen) sx = o.x + o.w + r + 3;
      else if (minPen === topPen) sy = o.y - r - 3;
      else sy = o.y + o.h + r + 3;
      sx = clamp(sx, WALL_X + r + 4, CANVAS_W - WALL_X - r - 4);
      sy = clamp(sy, WALL_Y + r + 4, CANVAS_H - WALL_Y - r - 4);
    }
    if (!hit && !isBlocked(sx, sy)) return { x: sx, y: sy };
  }

  // Если точка внутри группы ям/камней — ищем ближайшую полностью свободную клетку
  let best = null;
  let bestDist = Infinity;
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const wp = tileToWorld(col, row);
      if (!isBlocked(wp.x, wp.y)) {
        const d = Math.hypot(wp.x - x, wp.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = wp;
        }
      }
    }
  }
  return best || { x: sx, y: sy };
}

function addSafePickup(room, pk) {
  const pos = findSafeDropPos(room, pk.x, pk.y, 14);
  room.pickups.push({ ...pk, x: pos.x, y: pos.y });
}

// Жёсткие лимиты ресурсов (исключают раздувание сердец, монет и бомб к финалу)
const MAX_RED_HP = 16; // 8 красных сердец
const MAX_SOUL_HEARTS_NORMAL = 8; // 4 синих сердца для героев с красным HP
const MAX_SOUL_HEARTS_SPIRIT = 14; // 7 синих сердец для чистых духов
const MAX_COINS = 45;
const MAX_BOMBS = 9;
const MAX_ESTUS = 4;

function getMaxSoulHearts(actor) {
  return actor && (actor.maxHp || 0) === 0
    ? MAX_SOUL_HEARTS_SPIRIT
    : MAX_SOUL_HEARTS_NORMAL;
}

function addSoulHearts(actor, amount) {
  if (!actor || amount <= 0) return 0;
  const cap = getMaxSoulHearts(actor);
  const before = actor.soulHearts || 0;
  const next = Math.min(cap, before + amount);
  actor.soulHearts = next;
  return next - before;
}

function addCoins(player, amount) {
  if (!player || amount <= 0) return 0;
  const before = player.coins || 0;
  const next = Math.min(MAX_COINS, before + amount);
  player.coins = next;
  return next - before;
}

function addBombs(player, amount) {
  if (!player || amount <= 0) return 0;
  const before = player.bombs || 0;
  const next = Math.min(MAX_BOMBS, before + amount);
  player.bombs = next;
  return next - before;
}

function clampPlayerResources(actor, sharedPlayer = null) {
  if (!actor) return;
  if ((actor.maxHp || 0) > MAX_RED_HP) actor.maxHp = MAX_RED_HP;
  if ((actor.hp || 0) > (actor.maxHp || 0)) actor.hp = actor.maxHp || 0;
  const sCap = getMaxSoulHearts(actor);
  if ((actor.soulHearts || 0) > sCap) actor.soulHearts = sCap;
  if ((actor.soulHearts || 0) < 0) actor.soulHearts = 0;
  if ((actor.maxEstus || 0) > MAX_ESTUS) actor.maxEstus = MAX_ESTUS;
  if ((actor.estus || 0) > (actor.maxEstus || 0)) actor.estus = actor.maxEstus || 0;
  const wallet = sharedPlayer || actor;
  if (wallet.coins !== undefined) {
    wallet.coins = clamp(wallet.coins || 0, 0, MAX_COINS);
  }
  if (wallet.bombs !== undefined) {
    wallet.bombs = clamp(wallet.bombs || 0, 0, MAX_BOMBS);
  }
}

function getTotalItemStacks(stacksObj, ownedSet = null) {
  if (stacksObj && typeof stacksObj === "object") {
    let sum = 0;
    for (const v of Object.values(stacksObj)) sum += Number(v) || 0;
    if (sum > 0) return sum;
  }
  return ownedSet ? ownedSet.size : 0;
}

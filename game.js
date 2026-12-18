(function () {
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
  let selectedCharId = "alchemist";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = document.getElementById("minimap");
  const miniCtx = miniCanvas.getContext("2d");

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

  // ====================================================================
  // 2. ПРОЦЕДУРНЫЙ ЗВУК (WEB AUDIO API)
  // ====================================================================
  // Блокируем контекстное меню браузера (ПКМ и длинный тап) и перетаскивание
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());

  // Настройки производительности, звука и музыки
  const DEFAULT_GAME_SETTINGS = {
    maxFps: 0,
    showFps: false,
    sfxVolume: 75,
    musicVolume: 55,
    musicEnabled: true,
  };

  function loadGameSettings() {
    try {
      const raw = JSON.parse(
        localStorage.getItem("tears_dungeon_settings") || "{}",
      );
      const fpsVal = Number(raw.maxFps);
      const maxFps = [0, 30, 60, 120].includes(fpsVal) ? fpsVal : 0;
      const sfxVol = Number.isFinite(Number(raw.sfxVolume))
        ? clamp(Math.round(Number(raw.sfxVolume)), 0, 100)
        : 75;
      const musVol = Number.isFinite(Number(raw.musicVolume))
        ? clamp(Math.round(Number(raw.musicVolume)), 0, 100)
        : 55;
      return {
        maxFps,
        showFps: !!raw.showFps,
        sfxVolume: sfxVol,
        musicVolume: musVol,
        musicEnabled: raw.musicEnabled !== undefined ? !!raw.musicEnabled : true,
      };
    } catch (e) {
      return { ...DEFAULT_GAME_SETTINGS };
    }
  }

  let gameSettings = loadGameSettings();

  function saveGameSettings() {
    try {
      localStorage.setItem(
        "tears_dungeon_settings",
        JSON.stringify(gameSettings),
      );
    } catch (e) {}
  }

  let audioCtx = null;
  let muted = false;
  let appAudioSuspended = false;
  let audioGestureUnlocked = false;

  function ensureAudio(fromGesture = false) {
    if (fromGesture) audioGestureUnlocked = true;
    if (muted || appAudioSuspended || document.hidden) return null;
    if (!audioGestureUnlocked && (!audioCtx || audioCtx.state !== "running")) {
      return null;
    }
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      if (fromGesture || audioGestureUnlocked) {
        audioCtx.resume().catch(() => {});
      }
    }
    return audioCtx;
  }

  let audioMaster = null;
  let audioDryBus = null;
  let audioDelayBus = null;
  let audioBank = null;
  const audioLastPlay = new Map();

  function _seedRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Тёплая челеста / маримба: чистые гармоники с быстрым затуханием обертонов и мягким ударом молоточка
  function _addWarmNote(out, sr, startSec, freq, durSec, amp, style = "marimba", rnd = Math.random) {
    const startIdx = Math.floor(startSec * sr);
    const len = Math.floor(durSec * sr);
    const harmonics =
      style === "celesta"
        ? [
            [1.0, 1.0, 1.0],
            [2.0, 0.34, 0.45],
            [3.0, 0.12, 0.24],
            [4.0, 0.05, 0.14],
          ]
        : style === "glass"
          ? [
              [1.0, 1.0, 1.0],
              [2.0, 0.22, 0.6],
              [3.0, 0.08, 0.32],
            ]
          : [
              // marimba / kalimba
              [1.0, 1.0, 1.0],
              [2.0, 0.18, 0.32],
              [4.0, 0.09, 0.12],
            ];
    const atkSec = style === "glass" ? 0.014 : 0.004;
    const decBase = Math.max(0.03, durSec * 0.34);

    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= out.length) break;
      const t = i / sr;
      const atk = Math.min(1, t / atkSec);
      const tail = Math.min(1, (len - i) / (sr * 0.025));
      let s = 0;
      for (let h = 0; h < harmonics.length; h++) {
        const [mult, weight, dMul] = harmonics[h];
        const f = freq * mult;
        if (f > sr * 0.42) continue;
        s += Math.sin(2 * Math.PI * f * t) * weight * Math.exp(-t / (decBase * dMul));
      }
      // Едва заметный деревянный/войлочный щелчок молоточка в первые 3 мс
      if (style !== "glass" && t < 0.0035) {
        s += (rnd() * 2 - 1) * 0.12 * (1 - t / 0.0035);
      }
      out[idx] += s * amp * atk * tail;
    }
  }

  // Плавный сглаженный фоли-шум (2-полюсный низкочастотный / полосовой фильтр без резкого свиста)
  function _addSoftNoise(out, sr, startSec, durSec, fLow, fHigh, amp, atkSec = 0.006, rnd = Math.random) {
    const startIdx = Math.floor(startSec * sr);
    const len = Math.floor(durSec * sr);
    let lp1 = 0, lp2 = 0, hpLp = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= out.length) break;
      const u = i / Math.max(1, len);
      const t = i / sr;
      const w = rnd() * 2 - 1;
      const fcHi = clamp(fHigh * (1 - u * 0.45), 80, sr * 0.35);
      const aHi = 1 - Math.exp((-2 * Math.PI * fcHi) / sr);
      lp1 += aHi * (w - lp1);
      lp2 += aHi * (lp1 - lp2);

      let sig = lp2;
      if (fLow > 25) {
        const aLo = 1 - Math.exp((-2 * Math.PI * clamp(fLow, 25, fcHi * 0.8)) / sr);
        hpLp += aLo * (lp2 - hpLp);
        sig = lp2 - hpLp;
      }

      const atk = Math.min(1, t / Math.max(0.002, atkSec));
      const rel = Math.pow(Math.max(0, 1 - u), 1.65);
      out[idx] += sig * amp * atk * rel;
    }
  }

  // Плотный короткий ударный импульс (body thump) с плавным спадом частоты
  function _addBodyThump(out, sr, startSec, durSec, fStart, fEnd, amp) {
    const startIdx = Math.floor(startSec * sr);
    const len = Math.floor(durSec * sr);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= out.length) break;
      const u = i / Math.max(1, len);
      const t = i / sr;
      const f = fEnd + (fStart - fEnd) * Math.exp(-u * 5.2);
      phase += (2 * Math.PI * f) / sr;
      const env = Math.min(1, t / 0.003) * Math.exp(-u * 4.4);
      out[idx] += Math.sin(phase) * amp * env;
    }
  }

  function _bakeBuf(ac, durSec, fn) {
    const sr = ac.sampleRate;
    const len = Math.max(64, Math.ceil(durSec * sr));
    const buf = ac.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    fn(data, sr);
    // Нормализация при необходимости и мягкое ограничение без искажений
    let peak = 0;
    for (let i = 0; i < len; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
    const norm = peak > 0.88 ? 0.88 / peak : 1;
    for (let i = 0; i < len; i++) {
      data[i] = Math.tanh(data[i] * norm);
    }
    return buf;
  }

  function _initAudioEngine(ac) {
    if (audioMaster && audioBank) return;
    // Чистая мастер-шина: мягкий компрессор + очень деликатное эхо только для мелодических событий
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.12;
    comp.connect(ac.destination);

    const dry = ac.createGain();
    dry.gain.value = 0.96;
    dry.connect(comp);

    // Аккуратное мягкое эхо (95 мс, срезанное сверху на 1800 Гц) — без грязного «ведра»
    const delIn = ac.createGain();
    delIn.gain.value = 0.22;
    const del = ac.createDelay(0.25);
    del.delayTime.value = 0.095;
    const delFlt = ac.createBiquadFilter();
    delFlt.type = "lowpass";
    delFlt.frequency.value = 1800;
    const delFb = ac.createGain();
    delFb.gain.value = 0.22;
    delIn.connect(del);
    del.connect(delFlt);
    delFlt.connect(comp);
    delFlt.connect(delFb);
    delFb.connect(del);

    audioMaster = comp;
    audioDryBus = dry;
    audioDelayBus = delIn;

    const rnd = _seedRand(9042);
    audioBank = {
      // 1. Выстрел слезой: сверхкороткий мягкий воздушный «чпок» (не утомляет даже при высокой скорострельности)
      tear: _bakeBuf(ac, 0.055, (d, sr) => {
        _addBodyThump(d, sr, 0, 0.042, 370, 175, 0.22);
        _addSoftNoise(d, sr, 0, 0.036, 420, 1350, 0.24, 0.003, rnd);
      }),

      // 2. Попадание по врагу: сухой, чёткий и мягкий «тук» (дерево/кожа, без резины и писка)
      hit: _bakeBuf(ac, 0.07, (d, sr) => {
        _addBodyThump(d, sr, 0, 0.052, 175, 68, 0.34);
        _addSoftNoise(d, sr, 0, 0.04, 240, 1100, 0.32, 0.002, rnd);
      }),

      // 3. Крит: плотный удар + чистая хрустальная квинта (сразу читается)
      crit: _bakeBuf(ac, 0.24, (d, sr) => {
        _addBodyThump(d, sr, 0, 0.06, 195, 72, 0.34);
        _addWarmNote(d, sr, 0.004, 880, 0.16, 0.24, "celesta", rnd);
        _addWarmNote(d, sr, 0.016, 1318.51, 0.2, 0.22, "celesta", rnd);
      }),

      // 4. Урон по герою: глухой сердечный импульс + приглушённый удар по доспеху
      hurt: _bakeBuf(ac, 0.22, (d, sr) => {
        _addBodyThump(d, sr, 0, 0.18, 108, 42, 0.5);
        _addSoftNoise(d, sr, 0, 0.12, 80, 480, 0.38, 0.004, rnd);
        _addWarmNote(d, sr, 0.008, 185, 0.13, 0.14, "marimba", rnd);
      }),

      // 5. Монета: мягкий, нейтральный и спокойный двойной тон маримбы (G5 -> B5, без резкого звона)
      coin: _bakeBuf(ac, 0.24, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 587.33, 0.11, 0.24, "marimba", rnd);
        _addWarmNote(d, sr, 0.052, 783.99, 0.17, 0.26, "marimba", rnd);
      }),

      // 6. Артефакт: благородная тёплая мелодия на челесте/маримбе (Ре-мажор 9)
      item: _bakeBuf(ac, 0.78, (d, sr) => {
        const notes = [
          [0.0, 587.33, 0.34],
          [0.075, 739.99, 0.36],
          [0.15, 880.0, 0.42],
          [0.23, 1174.66, 0.52],
        ];
        for (const [st, f, dur] of notes) {
          _addWarmNote(d, sr, st, f, dur, 0.26, "celesta", rnd);
          _addWarmNote(d, sr, st, f * 0.5, dur * 0.85, 0.14, "marimba", rnd);
        }
      }),

      // 7. Перекат: тихий и естественный взмах плаща + лёгкий шаг
      roll: _bakeBuf(ac, 0.19, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.13, 240, 1150, 0.32, 0.022, rnd);
        _addBodyThump(d, sr, 0.075, 0.06, 95, 48, 0.16);
      }),

      // 8. Эстус: мягкий хлопок пробки + тёплый восходящий аккорд исцеления
      estus: _bakeBuf(ac, 0.58, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.038, 420, 210, 0.2);
        _addWarmNote(d, sr, 0.045, 523.25, 0.28, 0.22, "glass", rnd);
        _addWarmNote(d, sr, 0.11, 659.25, 0.32, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.18, 783.99, 0.38, 0.26, "celesta", rnd);
      }),

      // 9. Красное сердце: мягкий тёплый двойной тон маримбы (F4 -> A4)
      heart: _bakeBuf(ac, 0.32, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 349.23, 0.18, 0.34, "marimba", rnd);
        _addWarmNote(d, sr, 0.075, 440.0, 0.23, 0.34, "marimba", rnd);
      }),

      // 10. Сердце души: нежный воздушный стеклянный аккорд (E5 + B5)
      soulHeart: _bakeBuf(ac, 0.46, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 659.25, 0.34, 0.26, "glass", rnd);
        _addWarmNote(d, sr, 0.065, 987.77, 0.38, 0.24, "glass", rnd);
      }),

      // 11. Постановка бомбы: плотный щелчок постановки + тихий фитиль
      bombPlace: _bakeBuf(ac, 0.26, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.055, 130, 56, 0.32);
        _addSoftNoise(d, sr, 0.025, 0.21, 900, 2400, 0.18, 0.015, rnd);
      }),

      // 12. Взрыв бомбы/бочки: чистый кинематографичный низкий «бум» без режущего треска
      bombExplode: _bakeBuf(ac, 0.56, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.42, 88, 26, 0.56);
        _addSoftNoise(d, sr, 0.0, 0.48, 45, 560, 0.48, 0.006, rnd);
        _addSoftNoise(d, sr, 0.02, 0.22, 320, 1200, 0.18, 0.01, rnd);
      }),

      // 13. Сундук: мягкий щелчок замка + три радостные ноты сокровища
      chest: _bakeBuf(ac, 0.48, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.045, 220, 110, 0.24);
        _addSoftNoise(d, sr, 0.0, 0.05, 300, 900, 0.2, 0.004, rnd);
        _addWarmNote(d, sr, 0.055, 783.99, 0.18, 0.26, "celesta", rnd);
        _addWarmNote(d, sr, 0.125, 987.77, 0.2, 0.28, "celesta", rnd);
        _addWarmNote(d, sr, 0.195, 1174.66, 0.27, 0.3, "celesta", rnd);
      }),

      // 14. Защитный барьер / Набат: глубокий тёплый аккорд-резонанс
      bkb: _bakeBuf(ac, 0.62, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 220.0, 0.56, 0.3, "glass", rnd);
        _addWarmNote(d, sr, 0.012, 329.63, 0.52, 0.22, "glass", rnd);
        _addWarmNote(d, sr, 0.024, 440.0, 0.44, 0.16, "celesta", rnd);
      }),

      // 15. Магический/электрический разряд: чистый быстрый свуш + мягкий щелчок
      finger: _bakeBuf(ac, 0.26, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.12, 320, 95, 0.26);
        _addSoftNoise(d, sr, 0.0, 0.18, 650, 2200, 0.3, 0.005, rnd);
        _addWarmNote(d, sr, 0.01, 587.33, 0.16, 0.16, "celesta", rnd);
      }),

      // 16. Луч Горнила: ровный бархатный гул пламени (приятный, не жужжит)
      brimstone: _bakeBuf(ac, 0.5, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.45, 140, 1050, 0.44, 0.028, rnd);
        _addBodyThump(d, sr, 0.0, 0.42, 92, 58, 0.28);
      }),

      // 17. Секретная комната: таинственная мелодия на челесте
      secret: _bakeBuf(ac, 0.85, (d, sr) => {
        [587.33, 739.99, 880.0, 1108.73].forEach((f, idx) => {
          _addWarmNote(d, sr, idx * 0.095, f, 0.44, 0.26, "celesta", rnd);
        });
      }),

      // 18. Повышение уровня: светлый мягкий мажорный перелив
      levelUp: _bakeBuf(ac, 0.9, (d, sr) => {
        [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((f, idx) => {
          _addWarmNote(d, sr, idx * 0.068, f, 0.46, 0.24, "celesta", rnd);
        });
      }),

      // 19. Закрытие дверей: глухой сдвиг тяжёлого камня
      doorClose: _bakeBuf(ac, 0.28, (d, sr) => {
        _addBodyThump(d, sr, 0.02, 0.2, 86, 38, 0.38);
        _addSoftNoise(d, sr, 0.0, 0.22, 60, 380, 0.32, 0.015, rnd);
      }),

      // 20. Открытие дверей: мягкий откат камня + лёгкий деревянный щелчок
      doorOpen: _bakeBuf(ac, 0.3, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.2, 90, 460, 0.22, 0.025, rnd);
        _addWarmNote(d, sr, 0.04, 392.0, 0.16, 0.2, "marimba", rnd);
        _addWarmNote(d, sr, 0.105, 523.25, 0.19, 0.18, "marimba", rnd);
      }),

      // 21. Смерть героя: глухой нисходящий колокол + затухающий эхо-аккорд
      death: _bakeBuf(ac, 1.35, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.45, 92, 34, 0.44);
        _addSoftNoise(d, sr, 0.0, 0.36, 55, 380, 0.22, 0.012, rnd);
        _addWarmNote(d, sr, 0.02, 220.0, 0.85, 0.26, "glass", rnd);
        _addWarmNote(d, sr, 0.16, 174.61, 0.95, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.34, 146.83, 0.98, 0.26, "marimba", rnd);
      }),

      // 22. Победа: торжественный восходящий перелив на челесте и маримбе
      victory: _bakeBuf(ac, 1.45, (d, sr) => {
        const notes = [
          [0.0, 523.25, 0.42],
          [0.1, 659.25, 0.46],
          [0.2, 783.99, 0.54],
          [0.32, 1046.5, 0.95],
          [0.44, 1318.51, 0.95],
        ];
        for (const [st, f, dur] of notes) {
          _addWarmNote(d, sr, st, f, dur, 0.24, "celesta", rnd);
          _addWarmNote(d, sr, st, f * 0.5, dur * 0.85, 0.14, "marimba", rnd);
        }
      }),
    };
  }

  function _playSample(name, gainVal = 0.65, rateJitter = 0.05, delaySend = 0, minGapMs = 0) {
    const vol = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
    if (vol <= 0.001) return;
    if (minGapMs > 0) {
      const nowMs = performance.now();
      const last = audioLastPlay.get(name) || 0;
      if (nowMs - last < minGapMs) return;
      audioLastPlay.set(name, nowMs);
    }
    const ac = ensureAudio();
    if (!ac) return;
    try {
      _initAudioEngine(ac);
      const buf = audioBank && audioBank[name];
      if (!buf) return;
      const src = ac.createBufferSource();
      src.buffer = buf;
      if (rateJitter > 0) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * rateJitter;
      }
      const gDry = ac.createGain();
      gDry.gain.value = gainVal * vol;
      src.connect(gDry);
      gDry.connect(audioDryBus);
      if (delaySend > 0 && audioDelayBus) {
        const gDel = ac.createGain();
        gDel.gain.value = gainVal * vol * delaySend;
        src.connect(gDel);
        gDel.connect(audioDelayBus);
      }
      src.start(ac.currentTime);
    } catch (e) {}
  }

  function tone(freq, endFreq, dur, type = "sine", gainVal = 0.06) {
    const vol = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
    if (vol <= 0.001) return;
    const ac = ensureAudio();
    if (!ac) return;
    try {
      _initAudioEngine(ac);
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freq), now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal * vol, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      osc.connect(g);
      g.connect(audioDryBus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (e) {}
  }

  // Нейтральные, сбалансированные по громкости звуки (не бьют по ушам)
  const sfx = {
    tear: () => _playSample("tear", 0.24, 0.09, 0.0, 48),
    brimstone: () => _playSample("brimstone", 0.34, 0.04, 0.1, 95),
    hit: () => _playSample("hit", 0.28, 0.11, 0.0, 38),
    crit: () => _playSample("crit", 0.32, 0.05, 0.08, 42),
    hurt: () => _playSample("hurt", 0.38, 0.04, 0.0, 95),
    coin: () => _playSample("coin", 0.22, 0.04, 0.08, 40),
    item: () => _playSample("item", 0.34, 0.01, 0.22, 95),
    roll: () => _playSample("roll", 0.26, 0.08, 0.0, 70),
    estus: () => _playSample("estus", 0.32, 0.02, 0.16, 95),
    heart: () => _playSample("heart", 0.26, 0.03, 0.08, 50),
    soulHeart: () => _playSample("soulHeart", 0.26, 0.03, 0.18, 50),
    bombPlace: () => _playSample("bombPlace", 0.28, 0.05, 0.0, 70),
    chest: () => _playSample("chest", 0.32, 0.02, 0.14, 75),
    bkb: () => _playSample("bkb", 0.32, 0.02, 0.18, 95),
    finger: () => _playSample("finger", 0.3, 0.06, 0.08, 60),
    bombExplode: () => _playSample("bombExplode", 0.42, 0.05, 0.1, 70),
    secret: () => _playSample("secret", 0.36, 0.01, 0.24, 100),
    levelUp: () => _playSample("levelUp", 0.34, 0.01, 0.22, 100),
    doorClose: () => _playSample("doorClose", 0.32, 0.04, 0.06, 85),
    doorOpen: () => _playSample("doorOpen", 0.3, 0.04, 0.1, 85),
    death: () => _playSample("death", 0.4, 0.01, 0.26, 250),
    victory: () => _playSample("victory", 0.38, 0.01, 0.28, 250),
  };

  // Мягкий процедурный саундтрек: отдельная тема для меню, всех 8 этажей и финальной арены
  const MUSIC_THEMES = {
    menu: {
      bpm: 78,
      padWave: "sine",
      leadWave: "triangle",
      cutoff: 920,
      chords: [
        [146.83, 220.0, 261.63, 329.63], // Dm9
        [116.54, 174.61, 220.0, 293.66], // Bbmaj7
        [130.81, 196.0, 246.94, 329.63], // Cmaj7
        [110.0, 164.81, 220.0, 261.63],  // Am7
      ],
      arp: [293.66, 349.23, 440.0, 523.25, 440.0, 329.63, 392.0, 329.63],
    },
    floor_0: {
      // Подвал I — тёплый приглушённый ре-минор, осторожная поступь
      bpm: 88,
      padWave: "triangle",
      leadWave: "sine",
      cutoff: 820,
      chords: [
        [146.83, 220.0, 261.63],
        [130.81, 196.0, 261.63],
        [116.54, 174.61, 220.0],
        [110.0, 164.81, 220.0],
      ],
      arp: [293.66, 0, 349.23, 329.63, 293.66, 220.0, 261.63, 0],
    },
    floor_1: {
      // Пещеры II — эхо сырых гротов, до-минор
      bpm: 82,
      padWave: "sine",
      leadWave: "sine",
      cutoff: 760,
      chords: [
        [130.81, 196.0, 233.08],
        [103.83, 155.56, 207.65],
        [116.54, 174.61, 233.08],
        [98.0, 146.83, 196.0],
      ],
      arp: [261.63, 311.13, 0, 392.0, 349.23, 0, 311.13, 233.08],
    },
    floor_2: {
      // Катакомбы III — таинственный ми-минор с мягким басом
      bpm: 92,
      padWave: "triangle",
      leadWave: "triangle",
      cutoff: 840,
      chords: [
        [164.81, 246.94, 293.66],
        [130.81, 196.0, 246.94],
        [146.83, 220.0, 293.66],
        [123.47, 185.0, 246.94],
      ],
      arp: [329.63, 392.0, 493.88, 0, 440.0, 392.0, 369.99, 293.66],
    },
    floor_3: {
      // Глубины IV — мистический фа-диез минор, медленный пульс
      bpm: 86,
      padWave: "sine",
      leadWave: "triangle",
      cutoff: 780,
      chords: [
        [185.0, 220.0, 277.18],
        [146.83, 220.0, 277.18],
        [164.81, 246.94, 329.63],
        [138.59, 207.65, 246.94],
      ],
      arp: [369.99, 0, 440.0, 554.37, 493.88, 440.0, 329.63, 0],
    },
    floor_4: {
      // Ледяной Чертог V — хрустальный ля-минор с высокими колокольчиками
      bpm: 84,
      padWave: "sine",
      leadWave: "sine",
      cutoff: 1250,
      chords: [
        [220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63],
        [196.0, 246.94, 293.66],
        [164.81, 246.94, 329.63],
      ],
      arp: [659.25, 523.25, 440.0, 587.33, 659.25, 0, 523.25, 493.88],
    },
    floor_5: {
      // Багровое Горнило VI — ритмичный фригийский жар кузницы
      bpm: 102,
      padWave: "triangle",
      leadWave: "triangle",
      cutoff: 900,
      chords: [
        [110.0, 164.81, 220.0],
        [116.54, 174.61, 233.08],
        [130.81, 196.0, 261.63],
        [116.54, 164.81, 233.08],
      ],
      arp: [220.0, 233.08, 329.63, 233.08, 220.0, 349.23, 329.63, 233.08],
    },
    floor_6: {
      // Собор Теней VII — торжественный органный соль-минор
      bpm: 80,
      padWave: "triangle",
      leadWave: "sine",
      cutoff: 880,
      chords: [
        [196.0, 233.08, 293.66],
        [155.56, 196.0, 233.08],
        [174.61, 220.0, 261.63],
        [146.83, 185.0, 220.0],
      ],
      arp: [392.0, 466.16, 587.33, 466.16, 392.0, 349.23, 369.99, 293.66],
    },
    floor_7: {
      // Бездна VIII — глубокий гипнотический пульс пустоты
      bpm: 94,
      padWave: "sine",
      leadWave: "triangle",
      cutoff: 720,
      chords: [
        [123.47, 185.0, 246.94],
        [130.81, 196.0, 246.94],
        [110.0, 164.81, 220.0],
        [116.54, 174.61, 220.0],
      ],
      arp: [246.94, 0, 293.66, 369.99, 329.63, 293.66, 261.63, 246.94],
    },
    final: {
      // Финальная арена — напряжённый эпичный ритм без резких частот
      bpm: 112,
      padWave: "triangle",
      leadWave: "triangle",
      cutoff: 1020,
      chords: [
        [146.83, 220.0, 293.66],
        [116.54, 174.61, 233.08],
        [130.81, 196.0, 261.63],
        [110.0, 164.81, 220.0],
      ],
      arp: [293.66, 440.0, 349.23, 440.0, 523.25, 440.0, 392.0, 329.63],
    },
  };

  class MusicManager {
    constructor() {
      this.currentId = "menu";
      this.step = 0;
      this.timer = null;
      this.bus = null;
      this.filter = null;
      this.duck = 1.0;
    }

    _ensureBus(ac) {
      if (this.bus && this.filter) return true;
      try {
        const flt = ac.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.value = 880;
        flt.Q.value = 0.6;
        const g = ac.createGain();
        g.gain.value = 0.0001;
        flt.connect(g);
        g.connect(ac.destination);
        this.filter = flt;
        this.bus = g;
        this.syncVolume();
        return true;
      } catch (e) {
        return false;
      }
    }

    getTargetGain() {
      if (muted || appAudioSuspended || document.hidden || !gameSettings.musicEnabled) {
        return 0;
      }
      const vol = clamp((gameSettings.musicVolume ?? 55) / 100, 0, 1);
      return vol * 0.14 * this.duck;
    }

    syncVolume() {
      if (!this.bus || !audioCtx) return;
      try {
        const now = audioCtx.currentTime;
        const target = this.getTargetGain();
        this.bus.gain.cancelScheduledValues(now);
        this.bus.gain.setTargetAtTime(Math.max(0.0001, target), now, 0.16);
      } catch (e) {}
    }

    setDuck(val) {
      this.duck = clamp(val, 0.25, 1.0);
      this.syncVolume();
    }

    play(themeId) {
      const nextId = MUSIC_THEMES[themeId] ? themeId : "menu";
      const changed = this.currentId !== nextId;
      this.currentId = nextId;
      if (changed) this.step = 0;
      if (!this.timer) {
        this._scheduleLoop();
      }
      this.syncVolume();
    }

    unlock() {
      const ac = ensureAudio(true);
      if (!ac) return;
      this._ensureBus(ac);
      if (!this.timer) this._scheduleLoop();
      this.syncVolume();
    }

    _scheduleLoop() {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      const theme = MUSIC_THEMES[this.currentId] || MUSIC_THEMES.menu;
      const stepMs = Math.round((60000 / theme.bpm) / 2); // 8th-note grid
      this._tickStep(theme, stepMs / 1000);
      this.timer = setTimeout(() => this._scheduleLoop(), stepMs);
    }

    _tickStep(theme, stepSec) {
      if (!audioGestureUnlocked || !audioCtx || audioCtx.state !== "running") return;
      if (this.getTargetGain() <= 0.0005) return;
      const ac = audioCtx;
      if (!this._ensureBus(ac)) return;

      const now = ac.currentTime + 0.02;
      try {
        this.filter.frequency.setTargetAtTime(theme.cutoff || 880, now, 0.3);
      } catch (e) {}

      const chordIdx = Math.floor(this.step / 8) % theme.chords.length;
      const posInBar = this.step % 8;
      const chord = theme.chords[chordIdx];

      // Тёплый аккордовый пэд на начале каждого такта
      if (posInBar === 0) {
        const padDur = stepSec * 8.2;
        for (let i = 0; i < chord.length; i++) {
          this._playTone(ac, chord[i], now, padDur, theme.padWave, i === 0 ? 0.28 : 0.14, 0.35);
        }
        // Глубокий мягкий суб-бас на октаву ниже
        this._playTone(ac, chord[0] * 0.5, now, padDur * 0.9, "sine", 0.24, 0.22);
      }

      // Деликатная мелодическая линия / арпеджио
      const arpFreq = theme.arp[posInBar % theme.arp.length];
      if (arpFreq > 0) {
        const noteDur = stepSec * (posInBar % 2 === 0 ? 1.85 : 1.35);
        this._playTone(ac, arpFreq, now, noteDur, theme.leadWave, 0.16, 0.025);
      }

      // Лёгкий приглушённый пульс на сильных долях (только в бою / на этажах, не в меню)
      if (this.currentId !== "menu" && (posInBar === 0 || posInBar === 4)) {
        this._playTone(ac, chord[0] * 0.5, now, stepSec * 0.75, "sine", posInBar === 0 ? 0.16 : 0.09, 0.012);
      }

      this.step = (this.step + 1) % (theme.chords.length * 8);
    }

    _playTone(ac, freq, start, dur, type, peak, atk) {
      try {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(36, freq), start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(peak, start + Math.min(atk, dur * 0.45));
        g.gain.exponentialRampToValueAtTime(0.0006, start + dur);
        osc.connect(g);
        g.connect(this.bus);
        osc.start(start);
        osc.stop(start + dur + 0.04);
      } catch (e) {}
    }
  }

  const music = new MusicManager();

  // Авторазблокировка аудио/музыки на первом действии пользователя (без предупреждений браузера)
  const _unlockMusicOnce = () => {
    audioGestureUnlocked = true;
    music.unlock();
    if (audioCtx && audioCtx.state === "running") {
      window.removeEventListener("pointerdown", _unlockMusicOnce);
      window.removeEventListener("keydown", _unlockMusicOnce);
    }
  };
  window.addEventListener("pointerdown", _unlockMusicOnce, { passive: true });
  window.addEventListener("keydown", _unlockMusicOnce, { passive: true });

  const ICON_SOUND_ON =
    '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z" fill="#f3e7d6"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_SOUND_OFF =
    '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z" fill="#9e8f8a"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="#ff595e" stroke-width="2.2" stroke-linecap="round"/></svg>';

  function syncAudioSettingsUI() {
    ["btn-mute", "btn-menu-mute"].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
      btn.removeAttribute("title");
      btn.dataset.tip = muted ? "Звук и музыка: ВЫКЛ (M)" : "Звук и музыка: ВКЛ (M)";
      btn.classList.toggle("is-muted", muted);
    });
    const sfxChk = document.getElementById("opt-sfx-enabled");
    if (sfxChk) sfxChk.checked = !muted;
    const sfxVol = document.getElementById("opt-sfx-volume");
    const sfxVolVal = document.getElementById("opt-sfx-volume-val");
    if (sfxVol && Number(sfxVol.value) !== gameSettings.sfxVolume) {
      sfxVol.value = String(gameSettings.sfxVolume);
    }
    if (sfxVolVal) sfxVolVal.textContent = `${gameSettings.sfxVolume}%`;

    const musChk = document.getElementById("opt-music-enabled");
    if (musChk) musChk.checked = !!gameSettings.musicEnabled;
    const musVol = document.getElementById("opt-music-volume");
    const musVolVal = document.getElementById("opt-music-volume-val");
    if (musVol && Number(musVol.value) !== gameSettings.musicVolume) {
      musVol.value = String(gameSettings.musicVolume);
    }
    if (musVolVal) musVolVal.textContent = `${gameSettings.musicVolume}%`;
    if (typeof music !== "undefined" && music) music.syncVolume();
  }

  function syncGameSettingsUI() {
    document.querySelectorAll("#fps-btn-group .fps-opt-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.fps) === gameSettings.maxFps);
    });
    const showFpsChk = document.getElementById("opt-show-fps");
    if (showFpsChk) showFpsChk.checked = !!gameSettings.showFps;
    const fpsEl = document.getElementById("fps-counter");
    if (fpsEl) fpsEl.classList.toggle("hidden", !gameSettings.showFps);
    if (typeof syncFpsPosition === "function") syncFpsPosition();
    syncAudioSettingsUI();
  }

  function toggleMute() {
    audioGestureUnlocked = true;
    muted = !muted;
    if (muted && audioCtx && audioCtx.state === "running") {
      audioCtx.suspend().catch(() => {});
    } else if (!muted && !appAudioSuspended && audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    syncAudioSettingsUI();
    if (!muted) music.unlock();
  }

  // ====================================================================
  // 3. БАЗЫ ДАННЫХ: СПОСОБНОСТИ, КАРМАННЫЕ ПРЕДМЕТЫ, ГЕРОИ, ЭТАЖИ, ПРЕДМЕТЫ
  // ====================================================================
  const ABILITIES_DB = {
    // --- 1. СОЛЬВЕР (АЛХИМИК) ---
    acid_flask: {
      id: "acid_flask",
      name: "Кислота",
      fullName: "Кислотная колба",
      mana: 30,
      cd: 7.0,
      color: "#80ed99",
      svg: '<path d="M9 3h6v4l4 8a4 4 0 0 1-3.6 6H8.6A4 4 0 0 1 5 15l4-8V3z" fill="#38b000" stroke="#ccff33" stroke-width="1.6"/><circle cx="11" cy="14" r="1.6" fill="#ccff33"/><circle cx="14.5" cy="16.5" r="1.2" fill="#ccff33"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Бросает колбу в ближайшего врага: взрыв по области, сильный яд и разъедание брони."
          : lvl === 2
            ? "Урон и радиус +45%, дольше отравление всех задетых врагов."
            : "Урон +90% и разлёт 4 кислотных брызг вокруг места взрыва!",
    },
    mercury_dash: {
      id: "mercury_dash",
      name: "Ртуть",
      fullName: "Ртутный сдвиг",
      mana: 26,
      cd: 6.5,
      color: "#a8dadc",
      svg: '<path d="M4 12h12m-4-5l6 5-6 5" fill="none" stroke="#a8dadc" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="12" r="2.2" fill="#80ed99"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Мгновенный рывок вперёд сквозь снаряды; оставляет ядовитую вспышку позади."
          : lvl === 2
            ? "Дальше рывок, шире ядовитый взрыв и ускорение шага на 3с."
            : "Стирает снаряды на старте и финише, травит врагов и даёт +0.5с неуязвимости!",
    },
    philosopher_transmute: {
      id: "philosopher_transmute",
      name: "Алембик",
      fullName: "Трансмутация",
      mana: 36,
      cd: 10.5,
      color: "#ffd166",
      svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="#ffd166" stroke-width="2"/><polygon points="12,5 18,16 6,16" fill="rgba(255,209,102,0.35)" stroke="#fff3b0" stroke-width="1.5"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Превращает вражеские снаряды вокруг в монеты (+1$) и ману, раня ближайших врагов."
          : lvl === 2
            ? "Огромный радиус, +50% урона и двойная выгода маны за снаряды."
            : "Если поглощено 4+ снаряда — восстанавливает +0.5 сердца (или души)!",
    },

    // --- 2. БАСТИОН (СТРАЖ КОЛОКОЛА) ---
    bell_aegis: {
      id: "bell_aegis",
      name: "Набат",
      fullName: "Покров Набата",
      mana: 34,
      cd: 12.0,
      color: "#e9c46a",
      svg: '<path d="M12 3a6 6 0 0 1 6 6v5l2 2H4l2-2V9a6 6 0 0 1 6-6z" fill="#e9c46a" stroke="#fff3b0" stroke-width="1.5"/><circle cx="12" cy="19" r="2" fill="#f4a261"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Бронзовый барьер на 3.8с: сносит вражеские снаряды и защищает от шипов."
          : lvl === 2
            ? "Барьер на 5.0с и +20% скорости движения под куполом."
            : "Барьер на 6.2с, +30% скорости и отбрасывающая ударная волна!",
    },
    iron_toll: {
      id: "iron_toll",
      name: "Звон",
      fullName: "Погребальный звон",
      mana: 32,
      cd: 8.0,
      color: "#f4a261",
      svg: '<circle cx="12" cy="12" r="4" fill="#f4a261"/><circle cx="12" cy="12" r="8" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="4 3"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Тяжёлая звуковая волна вокруг героя: урон, отброс и замедление врагов."
          : lvl === 2
            ? "Больше радиус (260), урон +50% и снос всех снарядов в зоне."
            : "Сокрушительный звон (320): пробивает броню и сбивает снаряды по всей арене!",
    },
    bastion_oath: {
      id: "bastion_oath",
      name: "Бастион",
      fullName: "Удар Твердыни",
      mana: 28,
      cd: 6.0,
      color: "#adb5bd",
      svg: '<polygon points="12,3 20,8 17,20 7,20 4,8" fill="#8d99ae" stroke="#e9c46a" stroke-width="1.8"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Запускает 3 тяжёлых резонансных валуна веером с сильным отбрасыванием."
          : lvl === 2
            ? "5 пробивающих валунов с повышенным уроном и разрушением брони."
            : "7 тяжёлых валунов и мгновенный заряд Контратаки!",
    },

    // --- 3. ХРОНАР (ЧАСОВЩИК) ---
    time_snare: {
      id: "time_snare",
      name: "Стазис",
      fullName: "Хроностазис",
      mana: 38,
      cd: 11.5,
      color: "#72efdd",
      svg: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="#72efdd" stroke-width="2"/><path d="M12 7v5l3.5 2.5" fill="none" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Останавливает время для всех врагов на 2.2с и замедляет их после выхода."
          : lvl === 2
            ? "Заморозка на 3.1с и уничтожение всех вражеских снарядов в комнате."
            : "Заморозка на 4.0с, снос снарядов и временной урон по всем врагам!",
    },
    pendulum_ray: {
      id: "pendulum_ray",
      name: "Маятник",
      fullName: "Луч Маятника",
      mana: 34,
      cd: 7.5,
      color: "#ffd166",
      svg: '<path d="M12 3v12" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17" r="4" fill="#4cc9f0" stroke="#ffd166" stroke-width="1.6"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Золотой часовой луч через всю комнату в сторону прицела."
          : lvl === 2
            ? "Более широкий луч с пробитием брони и +45% урона."
            : "Тройной веер золотых лучей, разрезающий всю комнату!",
    },
    clock_rewind: {
      id: "clock_rewind",
      name: "Откат",
      fullName: "Перемотка времени",
      mana: 28,
      cd: 9.0,
      color: "#90e0ef",
      svg: '<path d="M7 8a7 7 0 1 1-1.5 7.5" fill="none" stroke="#90e0ef" stroke-width="2.2" stroke-linecap="round"/><path d="M4 5v5h5" fill="none" stroke="#ffd166" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Возвращает героя на позицию 2с назад, восполняя выносливость и взрывая точку старта."
          : lvl === 2
            ? "Сильнее временной взрыв, снос снарядов и сброс КД переката."
            : "Сбрасывает КД переката, сносит снаряды и даёт 0.7с неуязвимости +25 маны!",
    },

    // --- 4. ПИРИЯ (СТЕКЛОДУВ ПЕПЛА) ---
    molten_lance: {
      id: "molten_lance",
      name: "Стекло",
      fullName: "Копьё Расплава",
      mana: 28,
      cd: 5.8,
      color: "#ff7b00",
      svg: '<path d="M4 20L20 4m-7 0h7v7" fill="none" stroke="#ff7b00" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15" cy="9" r="2.2" fill="#ffe066"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Пробивающее копьё жидкого стекла: поджигает врагов и взрывается у стены."
          : lvl === 2
            ? "Запускает 3 раскалённых копья веером с поджогом."
            : "5 огненных копий с гарантированным критом и взрывами!",
    },
    cinder_ring: {
      id: "cinder_ring",
      name: "Горн",
      fullName: "Кольцо Горна",
      mana: 34,
      cd: 8.5,
      color: "#ff595e",
      svg: '<circle cx="12" cy="12" r="5" fill="#ff595e"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3" stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Разбрасывает 8 раскалённых осколков стекла вокруг и поджигает ближайших врагов."
          : lvl === 2
            ? "12 рикошетящих осколков и уничтожение вражеских снарядов рядом."
            : "16 огненных осколков с двойным рикошетом и взрывной волной!",
    },
    kiln_overdrive: {
      id: "kiln_overdrive",
      name: "Закалка",
      fullName: "Перекал Горнила",
      mana: 42,
      cd: 13.0,
      color: "#ffb703",
      svg: '<path d="M12 2c3.5 4.2 6.5 7 6.5 11.5a6.5 6.5 0 1 1-13 0c0-3 1.5-5.5 3-7.5 0 2 1 3 2.5 3.5-.5-2.5 0-5 1-7.5z" fill="#ff7b00" stroke="#ffe066" stroke-width="1.4"/>',
      desc: (lvl) =>
        lvl === 1
          ? "На 4.5с даёт двойной урон и вспышку жара вокруг героя."
          : lvl === 2
            ? "Двойной урон на 6.0с, ускорение шага и поджог врагов рядом."
            : "Двойной урон и ускорение на 7.5с + мощный взрыв пепла вокруг!",
    },

    // --- 5. ВЕРЕСК (ТКАЧ ТЕРНИЙ) ---
    briar_volley: {
      id: "briar_volley",
      name: "Тернии",
      fullName: "Залп Терний",
      mana: 26,
      cd: 5.5,
      color: "#70e000",
      svg: '<path d="M4 18L19 5M8 10l4 1M13 6l4 1M10 15l4 1" stroke="#70e000" stroke-width="2.2" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Выпускает веер из 5 колючих шипов, отравляющих врагов."
          : lvl === 2
            ? "7 пробивающих шипов с повышенным уроном и долгим ядом."
            : "9 самонаводящихся пробивающих шипов с разъеданием брони!",
    },
    spore_bloom: {
      id: "spore_bloom",
      name: "Споры",
      fullName: "Цветение Спор",
      mana: 34,
      cd: 8.5,
      color: "#b5e48c",
      svg: '<circle cx="12" cy="12" r="4" fill="#70e000"/><circle cx="7" cy="7" r="2.2" fill="#d9ed92"/><circle cx="17" cy="8" r="2" fill="#d9ed92"/><circle cx="8" cy="17" r="2" fill="#d9ed92"/><circle cx="17" cy="16" r="2.2" fill="#d9ed92"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Взрывает споровый бутон под ближайшим врагом: яд и замедление по области."
          : lvl === 2
            ? "Взрывает 2 бутона под разными врагами с +40% урона."
            : "Взрывает 3 бутона, разрушает броню и замедляет всю группу!",
    },
    root_carapace: {
      id: "root_carapace",
      name: "Кора",
      fullName: "Панцирь Корней",
      mana: 38,
      cd: 12.5,
      color: "#52b788",
      svg: '<path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7l7-4z" fill="#2d6a4f" stroke="#95d5b2" stroke-width="1.8"/><path d="M12 7v9M9 11l3-2 3 2" stroke="#d8f3dc" stroke-width="1.6" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Окружает героя щитом Святой мантии на 1 удар и ускоряет регенерацию на 5с."
          : lvl === 2
            ? "Щит мантии, регенерация 7с и кольцевой выброс 6 шипов."
            : "Щит мантии, регенерация 9с, снос снарядов и 10 ядовитых шипов!",
    },

    // --- 6. МИРАЖ (ЗЕРКАЛЬЩИК) ---
    prism_blink: {
      id: "prism_blink",
      name: "Блик",
      fullName: "Зеркальный блик",
      mana: 26,
      cd: 6.0,
      color: "#34d399",
      svg: '<polygon points="12,3 20,12 12,21 4,12" fill="rgba(52,211,153,0.28)" stroke="#34d399" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="#fff"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Телепорт вперёд с зарядом Контратаки (суперкрит) и взрывом на старте."
          : lvl === 2
            ? "Дальше телепорт, 4 хрустальных осколка и 0.45с неуязвимости."
            : "6 самонаводящихся осколков, 0.7с неуязвимости и заряд Контратаки!",
    },
    shard_fan: {
      id: "shard_fan",
      name: "Осколки",
      fullName: "Веер Зеркал",
      mana: 30,
      cd: 6.5,
      color: "#6ee7b7",
      svg: '<path d="M12 19L5 5l5 7 2-8 2 8 5-7-7 14z" fill="#6ee7b7" stroke="#065f46" stroke-width="1.2"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Выпускает 6 рикошетящих зеркальных клинков с высоким шансом крита."
          : lvl === 2
            ? "9 клинков с двойным рикошетом и повышенным уроном."
            : "12 пробивающих зеркальных клинков с гарантированным критом!",
    },
    refraction: {
      id: "refraction",
      name: "Сдвиг",
      fullName: "Преломление света",
      mana: 34,
      cd: 11.0,
      color: "#a7f3d0",
      svg: '<circle cx="9" cy="12" r="5.5" fill="none" stroke="#6ee7b7" stroke-width="2"/><circle cx="15" cy="12" r="5.5" fill="none" stroke="#f5c451" stroke-width="2"/>',
      desc: (lvl) =>
        lvl === 1
          ? "На 4.5с даёт +40% уклонения, ускорение и сносит снаряды рядом."
          : lvl === 2
            ? "Действует 6.0с, заряжает Контратаку и отбрасывает врагов."
            : "Действует 7.5с, сносит снаряды, заряжает Контратаку и восполняет 50% выносл.!",
    },

    // --- 7. ГРОМОБОЙ (МЕХАНИК ИСКР) ---
    arc_pylon: {
      id: "arc_pylon",
      name: "Разряд",
      fullName: "Дуговой разряд",
      mana: 34,
      cd: 7.5,
      color: "#38bdf8",
      svg: '<path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.3"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Бьёт цепной молнией по 3 ближайшим врагам с высоким уроном."
          : lvl === 2
            ? "Поражает до 5 врагов, урон +45% и короткое замедление."
            : "Поражает до 7 врагов, урон +90%, пробивает броню и оглушает!",
    },
    magnetic_pulse: {
      id: "magnetic_pulse",
      name: "Магнит",
      fullName: "Магнитный импульс",
      mana: 32,
      cd: 8.5,
      color: "#60a5fa",
      svg: '<path d="M6 5v7a6 6 0 0 0 12 0V5" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/><path d="M4 5h4M16 5h4" stroke="#f5c451" stroke-width="2.4" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Стягивает врагов к центру разряда и бьёт током по области."
          : lvl === 2
            ? "Сильнее стяжка, шире радиус и снос вражеских снарядов."
            : "Мощная стяжка всей комнаты, двойной разряд и пробитие брони!",
    },
    overcharge_coil: {
      id: "overcharge_coil",
      name: "Катушка",
      fullName: "Шаровые молнии",
      mana: 36,
      cd: 9.0,
      color: "#7dd3fc",
      svg: '<circle cx="12" cy="12" r="5" fill="#0284c7" stroke="#bae6fd" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Выпускает 4 пробивающие шаровые молнии вокруг героя."
          : lvl === 2
            ? "6 самонаводящихся шаровых молний с замедлением."
            : "8 самонаводящихся шаровых молний и +40% выносливости!",
    },

    // --- 8. АСТРА (ЗВЕЗДОЧЁТ) ---
    gravity_well: {
      id: "gravity_well",
      name: "Воронка",
      fullName: "Гравитационная воронка",
      mana: 36,
      cd: 9.0,
      color: "#c77dff",
      svg: '<circle cx="12" cy="12" r="3.5" fill="#1b0d26" stroke="#e0aaff" stroke-width="2"/><circle cx="12" cy="12" r="8" fill="none" stroke="#c77dff" stroke-width="1.8" stroke-dasharray="5 3"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Открывает воронку у ближайшего врага, стягивая и раня всех вокруг."
          : lvl === 2
            ? "Радиус +45%, урон +50% и уничтожение снарядов в воронке."
            : "Схлопывание с критом, разрушением брони и огромной стяжкой!",
    },
    comet_rain: {
      id: "comet_rain",
      name: "Кометы",
      fullName: "Звездопад",
      mana: 38,
      cd: 9.5,
      color: "#f5c451",
      svg: '<polygon points="15,4 17,9 22,9.5 18,13 19.5,18 15,15 10.5,18 12,13 8,9.5 13,9" fill="#f5c451"/><path d="M9 15l-5 5M6 12l-3 3" stroke="#e0aaff" stroke-width="1.8" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Обрушивает 3 падающие кометы на врагов в комнате."
          : lvl === 2
            ? "5 комет с расширенным радиусом взрыва и поджогом."
            : "7 звёздных комет с критическим уроном и ударными волнами!",
    },
    eclipse_nova: {
      id: "eclipse_nova",
      name: "Затмение",
      fullName: "Нова Затмения",
      mana: 34,
      cd: 8.5,
      color: "#e0aaff",
      svg: '<circle cx="12" cy="12" r="7" fill="#3c096c" stroke="#f5c451" stroke-width="2"/><circle cx="14.5" cy="10.5" r="5" fill="#14171f"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Стирает снаряды вокруг и выпускает кольцо из 10 самонаводящихся звёзд."
          : lvl === 2
            ? "14 самонаводящихся звёзд и ускорение на 3.5с."
            : "18 пробивающих звёзд, снос снарядов и +25 маны!",
    },
  };

  const USABLE_ITEMS_DB = [
    {
      id: "reset_seal",
      name: "Обнуление",
      fullName: "Печать Обнуления",
      price: 9,
      color: "#52b788",
      desc: "Сбрасывает перезарядку всех способностей и восполняет +60% маны",
      svg: '<circle cx="12" cy="12" r="8" fill="#2d6a4f" stroke="#80ed99" stroke-width="2"/><path d="M9 12a3 3 0 1 1 1 2.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    },
    {
      id: "ash_grimoire",
      name: "Гримуар",
      fullName: "Гримуар Пепла",
      price: 11,
      color: "#ffd166",
      desc: "Даёт +45% прогресса душ до следующего уровня",
      svg: '<rect x="5" y="4" width="14" height="16" rx="2" fill="#d97706" stroke="#ffe066" stroke-width="1.6"/><path d="M9 9h6M9 13h6" stroke="#fff" stroke-width="1.6"/>',
    },
    {
      id: "amber_balm",
      name: "Бальзам",
      fullName: "Янтарный Бальзам",
      price: 7,
      color: "#80ed99",
      desc: "Восстанавливает +2 красных сердца (или +1 душу) и +1 заряд фляги",
      svg: '<path d="M9 4h6v3l3 4v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7l3-4V4z" fill="#38b000" stroke="#ccff33" stroke-width="1.5"/>',
    },
    {
      id: "gold_stamp",
      name: "Штамп",
      fullName: "Золотой Штамп",
      price: 7,
      color: "#f4b400",
      desc: "Обращает ближайшего врага в золото (+5$ и +30 душ) или даёт +4$",
      svg: '<path d="M7 13V7a1.5 1.5 0 0 1 3 0v3m0-4a1.5 1.5 0 0 1 3 0v4m0-3a1.5 1.5 0 0 1 3 0v6a5 5 0 0 1-5 5H9a4 4 0 0 1-4-4v-2a1.5 1.5 0 0 1 2-1z" fill="#ffd166" stroke="#7a4b00" stroke-width="1.4"/>',
    },
    {
      id: "rift_scroll",
      name: "Разлом",
      fullName: "Свиток Разлома",
      price: 8,
      color: "#c77dff",
      desc: "Наносит 45 урона всем врагам в комнате и стирает вражеские снаряды",
      svg: '<rect x="6" y="4" width="12" height="16" rx="2" fill="#7b2cbf" stroke="#e0aaff" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="#ffd166"/>',
    },
    {
      id: "prism_ward",
      name: "Барьер",
      fullName: "Призменный Барьер",
      price: 7,
      color: "#4cc9f0",
      desc: "Даёт 6 секунд полной неуязвимости и ускорения шага",
      svg: '<path d="M12 3l7 3.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6.5L12 3z" fill="#4cc9f0" stroke="#caf0f8" stroke-width="1.5"/>',
    },
    {
      id: "stasis_flask",
      name: "Стазис",
      fullName: "Колба Стазиса",
      price: 9,
      color: "#90e0ef",
      desc: "Замораживает всех врагов на 4 сек и очищает комнату от снарядов",
      svg: '<path d="M7 3h10v3l-4 6 4 6v3H7v-3l4-6-4-6V3z" fill="#90e0ef" stroke="#023e8a" stroke-width="1.5"/>',
    },
    {
      id: "crimson_chalice",
      name: "Сосуд",
      fullName: "Багровый Сосуд",
      price: 8,
      color: "#e63946",
      desc: "Даёт +1 сердце души и двойной урон на 10 секунд",
      svg: '<path d="M6 4h12v4a6 6 0 0 1-12 0V4zM12 14v5M8 20h8" fill="#e63946" stroke="#ffd166" stroke-width="1.6" stroke-linecap="round"/>',
    },
  ];

  const CHARACTERS = [
    {
      id: "alchemist",
      name: "Сольвер",
      roleClass: "Универсал",
      tag: "Алхимия",
      desc: "Сбалансированный боец с запасом бомб и бонусом к золоту.",
      tags: [
        ["+18% монет", "p"],
        ["+3 бомбы", "p"],
        ["−Нет душ", "n"],
      ],
      hp: 6,
      maxHp: 6,
      soulHearts: 0,
      damage: 3.6,
      fireRate: 3.4,
      speed: 236,
      stamina: 105,
      mana: 105,
      estus: 3,
      bombs: 3,
      coins: 4,
      flying: false,
      startItem: null,
      startAbility: "acid_flask",
      kit: ["acid_flask", "mercury_dash", "philosopher_transmute"],
      coinBonus: 0.18,
    },
    {
      id: "warden",
      name: "Бастион",
      roleClass: "Танк",
      tag: "Страж Колокола",
      desc: "Живучий воин с тяжёлыми ударами и защитным барьером.",
      tags: [
        ["+4 сердца", "p"],
        ["+Высокий урон", "p"],
        ["−Медленный", "n"],
      ],
      hp: 8,
      maxHp: 8,
      soulHearts: 0,
      damage: 4.25,
      fireRate: 2.9,
      speed: 218,
      stamina: 130,
      mana: 95,
      estus: 3,
      bombs: 1,
      coins: 2,
      flying: false,
      startItem: null,
      startAbility: "bell_aegis",
      kit: ["bell_aegis", "iron_toll", "bastion_oath"],
      coinBonus: 0,
    },
    {
      id: "chronomancer",
      name: "Хронар",
      roleClass: "Контроль",
      tag: "Часовщик",
      desc: "Повелитель времени с частыми навыками и заморозкой врагов.",
      tags: [
        ["+145 маны", "p"],
        ["+−18% КД", "p"],
        ["−Мало выносл.", "n"],
      ],
      hp: 5,
      maxHp: 6,
      soulHearts: 2,
      damage: 3.55,
      fireRate: 3.3,
      speed: 232,
      stamina: 95,
      mana: 145,
      estus: 3,
      bombs: 1,
      coins: 4,
      flying: false,
      startItem: null,
      startAbility: "time_snare",
      kit: ["time_snare", "pendulum_ray", "clock_rewind"],
      cdMult: 0.82,
      coinBonus: 0,
    },
    {
      id: "pyro_glass",
      name: "Пирия",
      roleClass: "Пиромант",
      tag: "Стеклодув",
      desc: "Парит над ямами и выжигает врагов лучом расплавленного стекла.",
      tags: [
        ["+Полёт", "p"],
        ["+Термолуч", "p"],
        ["−Нет красных ♥", "n"],
        ["−Медл. огонь", "n"],
      ],
      hp: 0,
      maxHp: 0,
      soulHearts: 8,
      damage: 3.9,
      fireRate: 2.6,
      speed: 244,
      stamina: 110,
      mana: 110,
      estus: 2,
      bombs: 2,
      coins: 2,
      flying: true,
      spectral: true,
      brimstone: "short",
      startItem: null,
      startAbility: "molten_lance",
      kit: ["molten_lance", "cinder_ring", "kiln_overdrive"],
      coinBonus: 0,
    },
    {
      id: "thornweaver",
      name: "Вереск",
      roleClass: "Отравитель",
      tag: "Ткач Терний",
      desc: "Изматывает комнаты ядом, спорами и защитным панцирем.",
      tags: [
        ["+Яд со старта", "p"],
        ["+Хороший запас HP", "p"],
        ["−Ниже урон", "n"],
      ],
      hp: 6,
      maxHp: 6,
      soulHearts: 2,
      damage: 3.25,
      fireRate: 3.25,
      speed: 240,
      stamina: 110,
      mana: 115,
      estus: 3,
      bombs: 2,
      coins: 3,
      poison: true,
      flying: false,
      startItem: null,
      startAbility: "briar_volley",
      kit: ["briar_volley", "spore_bloom", "root_carapace"],
      coinBonus: 0,
    },
    {
      id: "mirage",
      name: "Мираж",
      roleClass: "Ассасин",
      tag: "Зеркальщик",
      desc: "Сверхбыстрый боец, играющий от критов и телепортов.",
      unlockHint: "Убейте любого босса без урона или 150 врагов за все забеги.",
      tags: [
        ["+25% крит", "p"],
        ["+Макс. скорость", "p"],
        ["−Всего 2 сердца", "n"],
        ["−Низкий урон", "n"],
      ],
      hp: 4,
      maxHp: 4,
      soulHearts: 2,
      damage: 3.0,
      fireRate: 3.65,
      speed: 262,
      stamina: 125,
      mana: 100,
      estus: 2,
      bombs: 2,
      coins: 3,
      critChance: 0.25,
      flying: false,
      startItem: null,
      startAbility: "prism_blink",
      kit: ["prism_blink", "shard_fan", "refraction"],
      coinBonus: 0.1,
    },
    {
      id: "volt_smith",
      name: "Громобой",
      roleClass: "Маг / АоЕ",
      tag: "Механик Искр",
      desc: "Зачищает толпы цепными молниями и магнитной стяжкой.",
      unlockHint: "Дойдите до 5-го этажа или откройте любую концовку.",
      tags: [
        ["+Цепная молния", "p"],
        ["+140 маны", "p"],
        ["−Нет красных ♥", "n"],
        ["−Медленный шаг", "n"],
      ],
      hp: 0,
      maxHp: 0,
      soulHearts: 7,
      damage: 3.55,
      fireRate: 3.25,
      speed: 215,
      stamina: 100,
      mana: 140,
      estus: 2,
      bombs: 2,
      coins: 3,
      flying: false,
      startItem: "spark_coil",
      startAbility: "arc_pylon",
      kit: ["arc_pylon", "magnetic_pulse", "overcharge_coil"],
      cdMult: 0.88,
      coinBonus: 0,
    },
    {
      id: "stargazer",
      name: "Астра",
      roleClass: "Стрелок / Маг",
      tag: "Звездочёт",
      desc: "Дальний боец с самонаводящимися звёздными зарядами и кометами.",
      unlockHint: "Зачистите Склеп Элиты или активируйте любую синергию предметов.",
      tags: [
        ["+Самонаведение", "p"],
        ["+135 маны", "p"],
        ["−1 бомба", "n"],
      ],
      hp: 4,
      maxHp: 4,
      soulHearts: 4,
      damage: 3.55,
      fireRate: 3.15,
      speed: 230,
      stamina: 105,
      mana: 135,
      estus: 2,
      bombs: 1,
      coins: 3,
      homing: true,
      flying: false,
      startItem: null,
      startAbility: "gravity_well",
      kit: ["gravity_well", "comet_rain", "eclipse_nova"],
      coinBonus: 0,
    },
  ];

  const FLOOR_THEMES = [
    {
      name: "Подвал I",
      wall: "#4a352a",
      wallDark: "#2d1f18",
      floorA: "#7a5c47",
      floorB: "#715440",
      rock: "#59483e",
      pit: "#191214",
      bossName: "Матка Ржавчины",
    },
    {
      name: "Пещеры II",
      wall: "#37424c",
      wallDark: "#21282f",
      floorA: "#5b6872",
      floorB: "#525f69",
      rock: "#3e4a52",
      pit: "#11161c",
      bossName: "Обсидиановый Бурильщик",
    },
    {
      name: "Катакомбы III",
      wall: "#39443a",
      wallDark: "#1f2620",
      floorA: "#5a6657",
      floorB: "#505c4d",
      rock: "#414c3f",
      pit: "#101611",
      bossName: "Плакальщик Склепа",
    },
    {
      name: "Глубины IV",
      wall: "#3e2c3b",
      wallDark: "#251923",
      floorA: "#5f4659",
      floorB: "#553e50",
      rock: "#402f3d",
      pit: "#120c14",
      bossName: "Часовщик Бездны",
    },
    {
      name: "Ледяной Чертог V",
      wall: "#253d54",
      wallDark: "#132231",
      floorA: "#42637d",
      floorB: "#39576f",
      rock: "#2d4a61",
      pit: "#0a131c",
      bossName: "Хрустальная Вдова",
    },
    {
      name: "Багровое Горнило VI",
      wall: "#52251d",
      wallDark: "#2e120d",
      floorA: "#733a2c",
      floorB: "#673225",
      rock: "#4d231b",
      pit: "#170907",
      bossName: "Кузнец Шлака",
    },
    {
      name: "Собор Теней VII",
      wall: "#2f2347",
      wallDark: "#191229",
      floorA: "#4a3869",
      floorB: "#41305e",
      rock: "#34274f",
      pit: "#0d0917",
      bossName: "Инквизитор Затмения",
    },
    {
      name: "Бездна VIII",
      wall: "#2a1d28",
      wallDark: "#160d16",
      floorA: "#3d2838",
      floorB: "#352231",
      rock: "#2b1b29",
      pit: "#08050a",
      bossName: "Левиафан Пустоты",
    },
  ];

  const FLOOR_MODIFIERS = [
    {
      id: "blood_moon",
      name: "Кровавая луна",
      short: "ЛУНА",
      color: "#ff4d6d",
      desc: "Враги быстрее (+14%) и чаще атакуют, но +1$ за зачистку комнат",
    },
    {
      id: "abyss_fog",
      name: "Туман бездны",
      short: "ТУМАН",
      color: "#94a3b8",
      desc: "Непосещённые комнаты скрыты на карте, но враги дают +18% душ",
    },
    {
      id: "gold_rush",
      name: "Золотая лихорадка",
      short: "ЗОЛОТО",
      color: "#ffd166",
      desc: "Чаще выпадают монеты, а цены в магазине снижены на 15%",
    },
    {
      id: "champion_call",
      name: "Зов чемпионов",
      short: "ЧЕМПИОНЫ",
      color: "#fb923c",
      desc: "Вдвое больше чемпионов на этаже, выше шанс сундуков",
    },
    {
      id: "dark_pact",
      name: "Кровавый пакт",
      short: "ПАКТ",
      color: "#f43f5e",
      desc: "Высокий темп: +20% урона героям, но враги стреляют на 22% чаще",
    },
    {
      id: "labyrinth",
      name: "Лабиринт",
      short: "ЛАБИРИНТ",
      color: "#c77dff",
      desc: "+3 комнаты на этаже и повышенный шанс секретной комнаты",
    },
  ];

  const FLOOR_MODIFIERS_BY_ID = new Map(
    FLOOR_MODIFIERS.map((m) => [m.id, m]),
  );

  // Печати Тьмы: суровые модификаторы хардкора (ощутимо меняют каждый бой)
  const PACTS_DB = [
    {
      id: "fury",
      name: "Печать Ярости",
      heat: 1,
      desc: "Враги +45% HP, +22% скорости, их снаряды на 22% быстрее; +1 враг в каждой комнате",
    },
    {
      id: "blood",
      name: "Печать Крови",
      heat: 1,
      desc: "Утроенный шанс чемпионов (минимум 1 в комнате), враги бьют на 38% чаще и сжигают по 15 маны и выносл. при ударе",
    },
    {
      id: "greed",
      name: "Печать Алчности",
      heat: 1,
      desc: "Цены в магазине +65%, реролл +4$, вдвое меньше монет с врагов, при ударе теряете 2$",
    },
    {
      id: "titan",
      name: "Печать Титана",
      heat: 2,
      desc: "Боссы +65% HP, +15% скорости, на 25% чаще атакуют, Фаза II с 70% HP и двойной урон боссов (1 целое сердце)",
    },
    {
      id: "fragile",
      name: "Печать Хрупкости",
      heat: 2,
      desc: "−1 макс. сердце (или душа) со старта, Нектар не восполняется между этажами, неуязвимость после удара 0.6с",
    },
  ];

  const FEATS_DB = [
    {
      id: "floor_3",
      title: "Первое погружение",
      desc: "Доберитесь до 3-го этажа (Катакомбы III)",
      unlocks: null,
    },
    {
      id: "floor_5",
      title: "Хрустальная Вдова",
      desc: "Доберитесь до 5-го этажа — открывает героя «Громобой»",
      unlocks: "Герой: Громобой",
    },
    {
      id: "floor_8",
      title: "Покоритель Бездны",
      desc: "Доберитесь до 8-го этажа (Бездна VIII)",
      unlocks: null,
    },
    {
      id: "flawless_boss",
      title: "Неприкасаемый",
      desc: "Победите любого босса без урона — открывает героя «Мираж»",
      unlocks: "Герой: Мираж",
    },
    {
      id: "slayer_150",
      title: "Жнец подземелья",
      desc: "Убейте 150 врагов за все забеги — открывает героя «Мираж»",
      unlocks: "Герой: Мираж",
    },
    {
      id: "synergy_1",
      title: "Слияние стихий",
      desc: "Активируйте любую синергию — открывает героя «Астра»",
      unlocks: "Герой: Астра",
    },
    {
      id: "secrets_5",
      title: "Следопыт",
      desc: "Откройте 5 секретных комнат за все забеги",
      unlocks: null,
    },
    {
      id: "crypt_1",
      title: "Гроза Склепа",
      desc: "Одолейте обе волны в Склепе Элиты — открывает героя «Астра»",
      unlocks: "Герой: Астра",
    },
    {
      id: "victory_1",
      title: "Свет в конце",
      desc: "Победите финального босса — открывает героя «Громобой»",
      unlocks: "Герой: Громобой",
    },
    {
      id: "heat_3_win",
      title: "Носитель Печатей",
      desc: "Победите финального босса с уровнем Печатей 3+",
      unlocks: null,
    },
  ];

  function loadTrialsProfile() {
    const def = {
      pacts: [],
      feats: [],
      discoveredItems: [],
      discoveredSynergies: [],
      bestFloor: 1,
      bestHeatWin: 0,
      totalKills: 0,
      totalSecrets: 0,
      cryptsCleared: 0,
      flawlessBosses: 0,
      runs: 0,
      wins: 0,
    };
    try {
      const raw = JSON.parse(
        localStorage.getItem("tears_dungeon_trials_v1") || "{}",
      );
      return {
        ...def,
        ...raw,
        pacts: Array.isArray(raw.pacts) ? raw.pacts : [],
        feats: Array.isArray(raw.feats) ? raw.feats : [],
        discoveredItems: Array.isArray(raw.discoveredItems)
          ? raw.discoveredItems
          : [],
        discoveredSynergies: Array.isArray(raw.discoveredSynergies)
          ? raw.discoveredSynergies
          : [],
      };
    } catch (e) {
      return def;
    }
  }

  const trialsProfile = loadTrialsProfile();

  function saveTrialsProfile() {
    try {
      localStorage.setItem(
        "tears_dungeon_trials_v1",
        JSON.stringify(trialsProfile),
      );
    } catch (e) {}
  }

  function getActivePactSet() {
    return new Set(trialsProfile.pacts || []);
  }

  function getHeatLevel(pactsIterable = trialsProfile.pacts) {
    const set =
      pactsIterable instanceof Set
        ? pactsIterable
        : new Set(pactsIterable || []);
    let sum = 0;
    for (const p of PACTS_DB) {
      if (set.has(p.id)) sum += p.heat;
    }
    return sum;
  }

  function isCharUnlocked(charId) {
    if (charId === "mirage") {
      return (
        trialsProfile.feats.includes("flawless_boss") ||
        trialsProfile.feats.includes("slayer_150") ||
        trialsProfile.flawlessBosses > 0 ||
        trialsProfile.totalKills >= 150
      );
    }
    if (charId === "volt_smith") {
      return (
        trialsProfile.feats.includes("floor_5") ||
        trialsProfile.feats.includes("victory_1") ||
        trialsProfile.bestFloor >= 5 ||
        trialsProfile.wins > 0 ||
        getUnlockedEndings().length > 0
      );
    }
    if (charId === "stargazer") {
      return (
        trialsProfile.feats.includes("crypt_1") ||
        trialsProfile.feats.includes("synergy_1") ||
        trialsProfile.cryptsCleared > 0 ||
        (trialsProfile.discoveredSynergies &&
          trialsProfile.discoveredSynergies.length > 0)
      );
    }
    return true;
  }

  function unlockFeat(id, runUnlocksArr = null) {
    if (trialsProfile.feats.includes(id)) return false;
    trialsProfile.feats.push(id);
    saveTrialsProfile();
    const def = FEATS_DB.find((f) => f.id === id);
    if (def && runUnlocksArr) {
      runUnlocksArr.push(
        def.unlocks ? `${def.title} (${def.unlocks})` : def.title,
      );
    }
    return true;
  }

  function recordDiscovery(itemId = null, synIds = []) {
    let changed = false;
    if (itemId && !trialsProfile.discoveredItems.includes(itemId)) {
      trialsProfile.discoveredItems.push(itemId);
      changed = true;
    }
    for (const sid of synIds || []) {
      if (sid && !trialsProfile.discoveredSynergies.includes(sid)) {
        trialsProfile.discoveredSynergies.push(sid);
        changed = true;
      }
    }
    if (changed) saveTrialsProfile();
  }

  const ENDINGS = {
    mother: {
      id: "mother",
      short: "I. Матриарх Кокона",
      badge: "КОНЦОВКА I",
      bossName: "Матриарх Кокона",
      portalColor: "#ff4d6d",
      portalLabel: "Матриарх Кокона",
      title: "Разорванный Кокон",
      desc: "Матриарх Кокона повержена. Нити Улья рассыпались, и подземелье перестало порождать чудовищ.",
      arena: {
        wall: "#52222c",
        wallDark: "#2c1016",
        floorA: "#7d3b49",
        floorB: "#723341",
      },
    },
    gwyn: {
      id: "gwyn",
      short: "II. Солярис Пепла",
      badge: "КОНЦОВКА II",
      bossName: "Солярис, Король Пепла",
      portalColor: "#ff9f1c",
      portalLabel: "Солярис Пепла",
      title: "Рассвет над Пеплом",
      desc: "Солярис сложил клинок зари. Холодный пепел вспыхнул чистым светом нового утра.",
      arena: {
        wall: "#45281c",
        wallDark: "#24120c",
        floorA: "#52443e",
        floorB: "#493c36",
      },
    },
    ancient: {
      id: "ancient",
      short: "III. Архитектор Монолита",
      badge: "КОНЦОВКА III",
      bossName: "Архитектор Монолита",
      portalColor: "#4cc9f0",
      portalLabel: "Архитектор Монолита",
      title: "Крушение Монолита",
      desc: "Ядро Архитектора раскололось. Вечная обсерватория обрушилась, освободив пленённые этажи.",
      arena: {
        wall: "#1d3247",
        wallDark: "#0e1b29",
        floorA: "#2c465e",
        floorB: "#263d52",
      },
    },
    delirium: {
      id: "delirium",
      short: "IV. Архив Безумия",
      badge: "КОНЦОВКА IV",
      bossName: "Архив Безумия",
      portalColor: "#c77dff",
      portalLabel: "Архив Безумия",
      title: "Тишина за Гранью",
      desc: "Архив Безумия стёрт из реальности. Искажения пространства схлопнулись навсегда.",
      arena: {
        wall: "#3a224a",
        wallDark: "#1b0d26",
        floorA: "#4d325e",
        floorB: "#442b54",
      },
    },
  };

  // 54 оригинальных пассивных артефакта (36 боевых/универсальных + 18 рисковых с + и −)
  const ITEMS_DB = [
    // === ОСНОВНЫЕ И СТИХИЙНЫЕ АРТЕФАКТЫ (36) ===
    {
      id: "clock_spring",
      name: "Заводная Пружина",
      desc: "+1.0 к скорострельности",
      icon: "spring",
      color: "#ffd166",
      apply: (p) => {
        p.fireRate += 1.0;
      },
    },
    {
      id: "ash_seal",
      name: "Печать Пепла",
      desc: "+1.6 к урону",
      icon: "star",
      color: "#e63946",
      apply: (p) => {
        p.damage += 1.6;
      },
    },
    {
      id: "triple_lens",
      name: "Тройная Линза",
      desc: "Тройной веер выстрелов (или 3 луча Горнила), −15% скорострельности",
      icon: "eye",
      color: "#90e0ef",
      apply: (p) => {
        p.multiShot = Math.min(5, Math.max(3, (p.multiShot || 1) + 2));
        p.fireRate = Math.max(1.5, p.fireRate * 0.85);
      },
    },
    {
      id: "amber_glue",
      name: "Янтарный Клей",
      desc: "Вязкий рикошет до 3 раз: каждый отскок +22% урона и замедление смолой (−10% скор. снарядов)",
      icon: "amber",
      color: "#f4a261",
      apply: (p) => {
        p.bouncing = true;
        p.glueRicochet = true;
        p.tearSpeed = Math.max(260, p.tearSpeed * 0.9);
      },
    },
    {
      id: "compass_star",
      name: "Магнитный Компас",
      desc: "Сильная автонаводка снарядов и искривление луча к целям",
      icon: "spoon",
      color: "#c77dff",
      apply: (p) => {
        p.homing = true;
      },
    },
    {
      id: "crystal_needle",
      name: "Хрустальная Игла",
      desc: "Снаряды пробивают врагов насквозь, +0.4 к урону",
      icon: "arrow",
      color: "#ff758f",
      apply: (p) => {
        p.piercing = true;
        p.damage += 0.4;
      },
    },
    {
      id: "kiln_heart",
      name: "Сердце Горнила",
      desc: "Заряжаемый термолуч сквозь стены: поджигает врагов и создаёт плазменную вспышку (+1.6 урона, −12% заряд)",
      icon: "kilncore",
      color: "#ff6b00",
      apply: (p) => {
        p.brimstone = "full";
        p.spectral = true;
        p.pyro = true;
        p.beamBurst = true;
        p.chargeMult = (p.chargeMult || 1) * 1.12;
        p.damage += 1.6;
      },
    },
    {
      id: "wind_wings",
      name: "Крылья Ветра",
      desc: "Полёт над ямами и шипами, +25 к скорости",
      icon: "wings",
      color: "#e0fbfc",
      apply: (p) => {
        p.flying = true;
        p.speed += 25;
      },
    },
    {
      id: "oak_core",
      name: "Сердцевина Дуба",
      desc: "+1 сердце и +0.8 к урону",
      icon: "heart",
      color: "#e63946",
      apply: (p) => {
        p.maxHp = Math.min(MAX_RED_HP, (p.maxHp || 0) + 2);
        p.hp = Math.min(p.maxHp, (p.hp || 0) + 2);
        p.damage += 0.8;
      },
    },
    {
      id: "sun_diadem",
      name: "Солнечная Диадема",
      desc: "Урон ×1.35 и ещё +0.8 к урону",
      icon: "crown",
      color: "#ffb703",
      apply: (p) => {
        p.damage = p.damage * 1.35 + 0.8;
      },
    },
    {
      id: "ember_hearth",
      name: "Угольный Очаг",
      desc: "Атаки поджигают врагов, +0.7 урона и +1 бомба",
      icon: "flame",
      color: "#ff7b00",
      apply: (p) => {
        p.pyro = true;
        p.damage += 0.7;
        addBombs(p, 1);
      },
    },
    {
      id: "breath_ring",
      name: "Кольцо Выдоха",
      desc: "+65% регенерации выносливости и +25 к её запасу",
      icon: "ring",
      color: "#52b788",
      apply: (p) => {
        p.staminaRegen *= 1.65;
        p.maxStamina += 25;
      },
    },
    {
      id: "flame_vessel",
      name: "Сосуд Пламени",
      desc: "+1 заряд фляги (до 4) и полное восстановление здоровья",
      icon: "flask",
      color: "#ff9f1c",
      apply: (p) => {
        p.maxEstus = Math.min(MAX_ESTUS, (p.maxEstus || 2) + 1);
        p.estus = p.maxEstus;
        if (p.maxHp > 0) p.hp = p.maxHp;
        else addSoulHearts(p, 2);
      },
    },
    {
      id: "iron_shell",
      name: "Железный Панцирь",
      desc: "+1 сердце души и +18 к скорости",
      icon: "shield",
      color: "#adb5bd",
      apply: (p) => {
        addSoulHearts(p, 2);
        p.speed += 18;
      },
    },
    {
      id: "obsidian_fang",
      name: "Обсидиановый Клык",
      desc: "+22% шанс критического удара (×2.5) и +1.0 к урону",
      icon: "crossbow",
      color: "#e63946",
      apply: (p) => {
        p.critChance = Math.min(0.8, p.critChance + 0.22);
        p.damage += 1.0;
      },
    },
    {
      id: "spark_coil",
      name: "Катушка Искр",
      desc: "Попадания вызывают цепную молнию по соседним врагам",
      icon: "bolt",
      color: "#4cc9f0",
      apply: (p) => {
        p.lightning = true;
      },
    },
    {
      id: "rust_monolith",
      name: "Ржавый Монолит",
      desc: "Раскалывает броню врагов (+30% входящего урона) и +1.2 к урону",
      icon: "scythe",
      color: "#ff4d6d",
      apply: (p) => {
        p.desolator = true;
        p.damage += 1.2;
      },
    },
    {
      id: "glacier_eye",
      name: "Око Ледника",
      desc: "Ледяные атаки замедляют врагов и дают +30 маны",
      icon: "ice",
      color: "#72efdd",
      apply: (p) => {
        p.skadi = true;
        p.maxMana += 30;
        p.mana = p.maxMana;
      },
    },
    {
      id: "phoenix_seal",
      name: "Печать Феникса",
      desc: "Один раз за забег воскрешает героя после смертельного удара",
      icon: "aegis",
      color: "#ffd166",
      apply: (p) => {
        p.aegis = true;
      },
    },
    {
      id: "moth_cloak",
      name: "Плащ Мотылька",
      desc: "+25% уклонения, +35 скорости и +0.8 к скорострельности",
      icon: "butterfly",
      color: "#80ed99",
      apply: (p) => {
        p.evasion = Math.min(0.65, p.evasion + 0.25);
        p.speed += 35;
        p.fireRate += 0.8;
      },
    },
    {
      id: "chrono_core",
      name: "Хроно-Ядро",
      desc: "−30% к перезарядке способностей и +40 маны",
      icon: "orb",
      color: "#c77dff",
      apply: (p) => {
        p.cdMult *= 0.7;
        p.maxMana += 40;
        p.mana = p.maxMana;
      },
    },
    {
      id: "living_heart",
      name: "Живое Сердце",
      desc: "+1 сердце и восстановление +0.5 сердца в каждой новой комнате",
      icon: "tarrasque",
      color: "#ff006e",
      apply: (p) => {
        p.maxHp = Math.min(MAX_RED_HP, (p.maxHp || 0) + 2);
        p.hp = Math.min(p.maxHp, (p.hp || 0) + 2);
        p.tarrasque = true;
      },
    },
    {
      id: "split_seed",
      name: "Семя Раскола",
      desc: "Снаряды раскалываются на 2 боковых осколка при попадании",
      icon: "parasite",
      color: "#e07a5f",
      apply: (p) => {
        p.splitShot = true;
      },
    },
    {
      id: "nightshade_thorn",
      name: "Шип Паслёна",
      desc: "Все атаки отравляют врагов сильным периодическим ядом",
      icon: "venom",
      color: "#70e000",
      apply: (p) => {
        p.poison = true;
      },
    },
    {
      id: "ether_cloak",
      name: "Эфирный Плащ",
      desc: "Поглощает первый полученный удар в каждой комнате",
      icon: "mantle",
      color: "#90e0ef",
      apply: (p) => {
        p.holyMantle = true;
        p.mantleActive = true;
      },
    },
    {
      id: "orbit_blade",
      name: "Орбитальный Клинок",
      desc: "Вращающийся клинок рубит врагов и сбивает вражеские снаряды",
      icon: "orbit",
      color: "#e5e5e5",
      apply: (p) => {
        p.orbitals = (p.orbitals || 0) + 1;
      },
    },
    {
      id: "phantom_mask",
      name: "Маска Фантома",
      desc: "Снаряды летят сквозь камни, +1 сердце души и +0.5 скорострельности",
      icon: "mask",
      color: "#caf0f8",
      apply: (p) => {
        p.spectral = true;
        addSoulHearts(p, 2);
        p.fireRate += 0.5;
      },
    },
    {
      id: "sand_glass",
      name: "Песочные Часы",
      desc: "Снаряды врагов на 25% медленнее, −15% КД способностей",
      icon: "hourglass",
      color: "#e9c46a",
      apply: (p) => {
        p.slowShots = true;
        p.cdMult *= 0.85;
      },
    },
    {
      id: "abyss_magnet",
      name: "Магнит Бездны",
      desc: "Притягивает монеты, сердца и бомбы, +15 к скорости",
      icon: "magnet",
      color: "#ff6b6b",
      apply: (p) => {
        p.magnet = true;
        p.speed += 15;
      },
    },
    {
      id: "prism_lens",
      name: "Призма",
      desc: "Снаряды растут в полёте и набирают до +50% урона, +45 скор. снарядов",
      icon: "prism",
      color: "#48cae4",
      apply: (p) => {
        p.growingTears = true;
        p.tearSpeed += 45;
      },
    },
    {
      id: "frost_core",
      name: "Ледяное Ядро",
      desc: "+1 душа; получение урона замораживает врагов и сносит снаряды",
      icon: "frostcore",
      color: "#4cc9f0",
      apply: (p) => {
        addSoulHearts(p, 2);
        p.frostNovaOnHit = true;
      },
    },
    {
      id: "soul_lantern",
      name: "Фонарь Душ",
      desc: "+20% душ с врагов и +60% к регенерации маны",
      icon: "lantern",
      color: "#c77dff",
      apply: (p) => {
        p.soulMult = (p.soulMult || 1) + 0.2;
        p.manaRegen *= 1.6;
      },
    },
    {
      id: "dynamo_boots",
      name: "Динамо-Сапоги",
      desc: "+18 к скорости; бег накапливает заряд гарантированного электро-крита",
      icon: "boots",
      color: "#38bdf8",
      apply: (p) => {
        p.dynamoBoots = (p.dynamoBoots || 0) + 1;
        p.speed += 18;
      },
    },
    {
      id: "mirror_charm",
      name: "Зеркальный Оберег",
      desc: "+1 сердце души и +15% уклонения от атак",
      icon: "ring",
      color: "#a7f3d0",
      apply: (p) => {
        addSoulHearts(p, 2);
        p.evasion = Math.min(0.65, p.evasion + 0.15);
      },
    },
    {
      id: "coin_bellows",
      name: "Монетный Мех",
      desc: "+5 монет сразу и +10% шанс выпадения золота с врагов",
      icon: "bellows",
      color: "#f5c451",
      apply: (p) => {
        p.coinBonus = (p.coinBonus || 0) + 0.1;
        addCoins(p, 5);
      },
    },
    {
      id: "sapphire_filter",
      name: "Сапфировый Фильтр",
      desc: "+45 к запасу маны и +45% скорости её восстановления",
      icon: "filter",
      color: "#60a5fa",
      apply: (p) => {
        p.maxMana += 45;
        p.mana = Math.min(p.maxMana, p.mana + 45);
        p.manaRegen *= 1.45;
      },
    },

    // === 18 РИСКОВЫХ (ДВУЛИКИХ) АРТЕФАКТОВ: ВЫБОР «БРАТЬ ИЛИ ОБОЙТИ» ===
    {
      id: "crystal_crown",
      name: "Хрустальная Корона",
      risky: true,
      desc: "+4.5 урона и +20% крит, НО получаемый урон удваивается (×2)",
      icon: "crown",
      color: "#e0fbfc",
      apply: (p) => {
        p.damage += 4.5;
        p.critChance = Math.min(0.85, p.critChance + 0.2);
        p.doubleDmgTaken = true;
      },
    },
    {
      id: "changer_scales",
      name: "Весы Менялы",
      risky: true,
      desc: "+0.16 урона за каждую монету (до +5.6), НО при ударе теряете 3$",
      icon: "scales",
      color: "#f4b400",
      apply: (p) => {
        p.coinDamage = true;
      },
    },
    {
      id: "flint_fan",
      name: "Кремнёвый Веер",
      risky: true,
      desc: "Залп из 5 снарядов веером и +1.2 урона, НО дальность выстрела −48%",
      icon: "fan",
      color: "#fb923c",
      apply: (p) => {
        p.multiShot = Math.max(5, p.multiShot || 1);
        p.damage += 1.2;
        p.shortRange = true;
      },
    },
    {
      id: "rigged_die",
      name: "Шулерская Кость",
      risky: true,
      desc: "+35% крит и +0.6 к множителю крита, НО 18% выстрелов — пустышки (×0.5 урона)",
      icon: "dice",
      color: "#f43f5e",
      apply: (p) => {
        p.critChance = Math.min(0.85, p.critChance + 0.35);
        p.critBonusMult = (p.critBonusMult || 0) + 0.6;
        p.dudChance = 0.18;
      },
    },
    {
      id: "bastion_anchor",
      name: "Якорь Бастиона",
      risky: true,
      desc: "Стоя на месте: +55% урона и +35% скоростр., НО скорость шага −28",
      icon: "anchor",
      color: "#94a3b8",
      apply: (p) => {
        p.anchorStance = true;
        p.speed = Math.max(155, p.speed - 28);
      },
    },
    {
      id: "shrink_draught",
      name: "Зелье Уменьшения",
      risky: true,
      desc: "Хитбокс 11px, +38 скорости и +20% уклонения, НО базовый урон −22%",
      icon: "potion",
      color: "#34d399",
      apply: (p) => {
        p.r = 11;
        p.speed += 38;
        p.evasion = Math.min(0.7, p.evasion + 0.2);
        p.shrinkDmgPenalty = true;
      },
    },
    {
      id: "mercury_vial",
      name: "Склянка Ртути",
      risky: true,
      desc: "Скорострельность ×2.4, НО урон ×0.48 (идеально для синергий эффектов)",
      icon: "milk",
      color: "#cbd5e1",
      apply: (p) => {
        p.soyMilk = true;
        p.fireRate *= 2.4;
        p.damage = Math.max(1.1, p.damage * 0.48);
      },
    },
    {
      id: "golem_maul",
      name: "Кувалда Голема",
      risky: true,
      desc: "+3.4 урона, гигантские снаряды и отброс, НО −30% скоростр. и −22 скорости",
      icon: "maul",
      color: "#ff595e",
      apply: (p) => {
        p.damage += 3.4;
        p.tearSize += 4.5;
        p.heavyKnockback = true;
        p.fireRate = Math.max(1.3, p.fireRate * 0.7);
        p.speed = Math.max(160, p.speed - 22);
      },
    },
    {
      id: "alch_mortar",
      name: "Алхимическая Мортира",
      risky: true,
      desc: "Взрывные снаряды по области и +2.5 урона, НО −20% скорострельности",
      icon: "ipecac",
      color: "#80b918",
      apply: (p) => {
        p.explosive = true;
        p.damage += 2.5;
        p.fireRate = Math.max(1.2, p.fireRate * 0.8);
      },
    },
    {
      id: "mana_reactor",
      name: "Реактор Маны",
      risky: true,
      desc: "При мане выше 70%: +45% урона, НО навыки расходуют на 25% больше маны",
      icon: "reactor",
      color: "#38bdf8",
      apply: (p) => {
        p.manaOvercharge = true;
        p.manaCostMult = (p.manaCostMult || 1) * 1.25;
      },
    },
    {
      id: "abyss_leech",
      name: "Пиявка Бездны",
      risky: true,
      desc: "Лечение за каждые 6 убийств и +1.8 урона, НО −1 макс. сердце (или −1 фляга)",
      icon: "leech",
      color: "#d00000",
      apply: (p) => {
        p.vampire = true;
        p.leechEnhanced = true;
        p.damage += 1.8;
        if (p.maxHp >= 4) {
          p.maxHp -= 2;
          p.hp = Math.min(p.hp, p.maxHp);
        } else {
          p.maxEstus = Math.max(1, (p.maxEstus || 2) - 1);
          p.estus = Math.min(p.estus, p.maxEstus);
        }
      },
    },
    {
      id: "boomerang_sickle",
      name: "Серп Бумеранга",
      risky: true,
      desc: "Снаряды пробивают врагов и возвращаются обратно (двойной удар!), НО −20% скоростр.",
      icon: "sickle",
      color: "#f5c451",
      apply: (p) => {
        p.boomerang = true;
        p.piercing = true;
        p.fireRate = Math.max(1.4, p.fireRate * 0.8);
      },
    },
    {
      id: "ash_guillotine",
      name: "Гильотина Пепла",
      risky: true,
      desc: "Мгновенная казнь врагов ниже 22% HP (боссов ниже 12%), НО скорость −18",
      icon: "guillotine",
      color: "#ff2a5f",
      apply: (p) => {
        p.executeThresh = 0.22;
        p.speed = Math.max(165, p.speed - 18);
      },
    },
    {
      id: "rage_flywheel",
      name: "Маховик Ярости",
      risky: true,
      desc: "Непрерывный огонь разгоняет скорострельность до +65%, НО −20 макс. маны",
      icon: "flywheel",
      color: "#ff9f1c",
      apply: (p) => {
        p.flywheel = true;
        p.maxMana = Math.max(50, p.maxMana - 20);
        p.mana = Math.min(p.mana, p.maxMana);
      },
    },
    {
      id: "thorn_crown",
      name: "Терновый Венец",
      risky: true,
      desc: "+1.5 сердца души и выброс 8 ядовитых шипов при ударе, НО скорость −16",
      icon: "thorns",
      color: "#80ed99",
      apply: (p) => {
        addSoulHearts(p, 3);
        p.thornBurstOnHit = true;
        p.speed = Math.max(165, p.speed - 16);
      },
    },
    {
      id: "oath_blade",
      name: "Клинок Клятвы",
      risky: true,
      desc: "+5.2 к урону, НО −15% скорострельности и −1 макс. сердце (или душа)",
      icon: "sword",
      color: "#ffe066",
      apply: (p) => {
        p.damage += 5.2;
        p.fireRate = Math.max(1.4, p.fireRate * 0.85);
        if (p.maxHp >= 4) {
          p.maxHp -= 2;
          p.hp = Math.min(p.hp, p.maxHp);
        } else if (p.soulHearts >= 4) {
          p.soulHearts -= 2;
        }
      },
    },
    {
      id: "crimson_vessel",
      name: "Багровый Сосуд",
      risky: true,
      desc: "+1.4 урона и ещё +3.0 урона при низком здоровье, НО −1 заряд фляги",
      icon: "chalice",
      color: "#e63946",
      apply: (p) => {
        p.bloodOath = true;
        p.damage += 1.4;
        p.maxEstus = Math.max(1, (p.maxEstus || 2) - 1);
        p.estus = Math.min(p.estus, p.maxEstus);
      },
    },
    {
      id: "quad_lens",
      name: "Четырёхгранная Линза",
      risky: true,
      desc: "Четверной выстрел (или 4 луча Горнила), НО −22% скорострельности",
      icon: "spider",
      color: "#a8dadc",
      apply: (p) => {
        p.multiShot = Math.min(5, Math.max(4, (p.multiShot || 1) + 3));
        p.fireRate = Math.max(1.3, p.fireRate * 0.78);
      },
    },
  ];

  const ITEM_RARITIES = {
    common: { id: "common", label: "Обычный", color: "#cbd5e1", price: 12 },
    rare: { id: "rare", label: "Редкий", color: "#38bdf8", price: 16 },
    epic: { id: "epic", label: "Эпический", color: "#c084fc", price: 21 },
    legendary: { id: "legendary", label: "Легендарный", color: "#fbbf24", price: 28 },
  };

  const ITEM_RARITY_MAP = {
    // Обычные (18)
    clock_spring: "common",
    ash_seal: "common",
    crystal_needle: "common",
    oak_core: "common",
    ember_hearth: "common",
    breath_ring: "common",
    flame_vessel: "common",
    iron_shell: "common",
    sand_glass: "common",
    abyss_magnet: "common",
    soul_lantern: "common",
    mirror_charm: "common",
    coin_bellows: "common",
    sapphire_filter: "common",
    nightshade_thorn: "common",
    prism_lens: "common",
    dynamo_boots: "common",
    rage_flywheel: "common",
    // Редкие (24)
    amber_glue: "rare",
    compass_star: "rare",
    wind_wings: "rare",
    obsidian_fang: "rare",
    spark_coil: "rare",
    rust_monolith: "rare",
    glacier_eye: "rare",
    moth_cloak: "rare",
    split_seed: "rare",
    orbit_blade: "rare",
    phantom_mask: "rare",
    frost_core: "rare",
    changer_scales: "rare",
    rigged_die: "rare",
    bastion_anchor: "rare",
    shrink_draught: "rare",
    mercury_vial: "rare",
    alch_mortar: "rare",
    mana_reactor: "rare",
    abyss_leech: "rare",
    boomerang_sickle: "rare",
    ash_guillotine: "rare",
    thorn_crown: "rare",
    crimson_vessel: "rare",
    // Эпические (8)
    triple_lens: "epic",
    quad_lens: "epic",
    crystal_crown: "epic",
    living_heart: "epic",
    oath_blade: "epic",
    ether_cloak: "epic",
    golem_maul: "epic",
    flint_fan: "epic",
    // Легендарные (4)
    kiln_heart: "legendary",
    sun_diadem: "legendary",
    phoenix_seal: "legendary",
    chrono_core: "legendary",
  };

  // Предметы, которые могут стакаться (повторное выпадение усиливает характеристики)
  const STACKABLE_ITEMS = {
    clock_spring: 4,
    ash_seal: 4,
    oak_core: 3,
    breath_ring: 3,
    iron_shell: 3,
    sapphire_filter: 3,
    mirror_charm: 3,
    coin_bellows: 3,
    flame_vessel: 2,
    ember_hearth: 3,
    orbit_blade: 3,
    dynamo_boots: 2,
    rust_monolith: 2,
    obsidian_fang: 2,
  };

  for (const it of ITEMS_DB) {
    it.rarity = ITEM_RARITY_MAP[it.id] || "common";
    it.maxStacks = STACKABLE_ITEMS[it.id] || 1;
  }

  const ITEMS_BY_ID = new Map(ITEMS_DB.map((it) => [it.id, it]));

  const SYNERGIES_DB = [
    {
      id: "amber_prism",
      name: "Янтарная Призма",
      requires: ["kiln_heart", "amber_glue"],
      color: "#f4a261",
      desc: "Термолуч отражается от стен до 2 раз, а точки отскока разбрызгивают янтарь",
    },
    {
      id: "thermal_shock",
      name: "Термошок",
      anyPairs: [
        ["ember_hearth", "glacier_eye"],
        ["kiln_heart", "glacier_eye"],
      ],
      color: "#72efdd",
      desc: "Огонь + лёд вызывают паровой взрыв по области (+65% урона)",
    },
    {
      id: "storm_beam",
      name: "Грозовой Шторм",
      anyPairs: [
        ["spark_coil", "glacier_eye"],
        ["kiln_heart", "spark_coil"],
      ],
      color: "#4cc9f0",
      desc: "Цепная молния бьёт до 3 целей и срабатывает вдвое чаще",
    },
    {
      id: "cluster_salvo",
      name: "Кассетный Залп",
      anyPairs: [
        ["alch_mortar", "split_seed"],
        ["alch_mortar", "triple_lens"],
        ["alch_mortar", "quad_lens"],
        ["alch_mortar", "flint_fan"],
      ],
      color: "#9ef01a",
      desc: "+35% к радиусу взрывов и разлёт осколков при детонации",
    },
    {
      id: "barrage_calib",
      name: "Калибровка Шквала",
      anyPairs: [
        ["mercury_vial", "spark_coil"],
        ["mercury_vial", "alch_mortar"],
        ["mercury_vial", "nightshade_thorn"],
      ],
      color: "#ffd166",
      desc: "Компенсирует штраф Склянки Ртути (+40% к урону)",
    },
    {
      id: "plague_swarm",
      name: "Чумной Рой",
      requires: ["nightshade_thorn", "split_seed"],
      color: "#70e000",
      desc: "Отравленные враги взрываются ядовитым облаком при гибели",
    },
    {
      id: "crimson_reaper",
      name: "Алый Жнец",
      requires: ["obsidian_fang", "rust_monolith"],
      color: "#ff2a5f",
      desc: "Критический множитель усилен до ×3.2",
    },
    {
      id: "unbreakable_bastion",
      name: "Несокрушимый Бастион",
      anyPairs: [
        ["ether_cloak", "iron_shell"],
        ["ether_cloak", "frost_core"],
        ["ether_cloak", "crystal_crown"],
      ],
      color: "#90e0ef",
      desc: "Щит выпускает ледяную волну и снимает хрупкость ×2 с Хрустальной Короны!",
    },
    {
      id: "ash_titan",
      name: "Титан Пепла",
      anyPairs: [
        ["golem_maul", "kiln_heart"],
        ["golem_maul", "sun_diadem"],
      ],
      color: "#ff595e",
      desc: "+40% к размеру атак и +25% к урону",
    },
    {
      id: "blade_ring",
      name: "Кольцо Клинков",
      anyPairs: [
        ["orbit_blade", "wind_wings"],
        ["orbit_blade", "moth_cloak"],
      ],
      color: "#80ed99",
      desc: "Удваивает число орбитальных клинков и ускоряет вращение",
    },
    {
      id: "golden_fever",
      name: "Золотая Лихорадка",
      anyPairs: [
        ["changer_scales", "abyss_magnet"],
        ["changer_scales", "coin_bellows"],
      ],
      color: "#f5c451",
      desc: "Монеты больше не теряются при ударе, а шанс золота +25%",
    },
    {
      id: "prism_volley",
      name: "Залп Призмы",
      anyPairs: [
        ["flint_fan", "prism_lens"],
        ["flint_fan", "amber_glue"],
      ],
      color: "#48cae4",
      desc: "Снимает штраф дальности Кремнёвого Веера и даёт +25% урона",
    },
    {
      id: "fate_dice",
      name: "Кость Судьбы",
      requires: ["rigged_die", "ash_guillotine"],
      color: "#f43f5e",
      desc: "Убирает пустышки Кости и поднимает порог казни до 30% (16% босс)",
    },
    {
      id: "thunder_fortress",
      name: "Крепость Грома",
      anyPairs: [
        ["bastion_anchor", "rage_flywheel"],
        ["bastion_anchor", "mana_reactor"],
      ],
      color: "#38bdf8",
      desc: "Стоя на месте получаете +30% уклонения и −15% КД способностей",
    },
    {
      id: "running_storm",
      name: "Бегущая Буря",
      requires: ["shrink_draught", "dynamo_boots"],
      color: "#34d399",
      desc: "Снимает штраф урона Уменьшения и удваивает заряд Динамо-Сапог",
    },
    {
      id: "blood_whirl",
      name: "Кровавый Вихрь",
      requires: ["abyss_leech", "boomerang_sickle"],
      color: "#e63946",
      desc: "Ускоряет возврат Бумеранга и удваивает лечение Пиявки",
    },
  ];

  const ITEM_STAT_TAGS = {
    clock_spring: [["+1.0 скоростр.", "p"]],
    ash_seal: [["+1.6 урон", "p"]],
    triple_lens: [["×3 выстрел", "p"], ["−15% скоростр.", "n"]],
    amber_glue: [["3 рикошета +22%", "p"], ["Замедление", "p"], ["−10% скор. снарядов", "n"]],
    compass_star: [["Автонаводка", "p"]],
    crystal_needle: [["Пробивание", "p"], ["+0.4 урон", "p"]],
    kiln_heart: [["Термолуч", "p"], ["Вспышка + Поджог", "p"], ["+1.6 урон", "p"], ["−12% заряд", "n"]],
    wind_wings: [["Полёт", "p"], ["+25 скор.", "p"]],
    oak_core: [["+1 ♥", "p"], ["+0.8 урон", "p"]],
    sun_diadem: [["×1.35 урон", "p"], ["+0.8 урон", "p"]],
    ember_hearth: [["Поджог", "p"], ["+0.7 урон", "p"], ["+1 бомба", "p"]],
    breath_ring: [["+65% рег. вын.", "p"], ["+25 вын.", "p"]],
    flame_vessel: [["+1 фляга", "p"], ["Полное лечение", "p"]],
    iron_shell: [["+1 душа", "p"], ["+18 скор.", "p"]],
    obsidian_fang: [["+22% крит", "p"], ["+1.0 урон", "p"]],
    spark_coil: [["Цепная молния", "p"]],
    rust_monolith: [["+30% по цели", "p"], ["+1.2 урон", "p"]],
    glacier_eye: [["Замедление", "p"], ["+30 маны", "p"]],
    phoenix_seal: [["Воскрешение", "p"]],
    moth_cloak: [["+25% укл.", "p"], ["+35 скор.", "p"], ["+0.8 скоростр.", "p"]],
    chrono_core: [["−30% КД", "p"], ["+40 маны", "p"]],
    living_heart: [["+1 ♥", "p"], ["Реген HP", "p"]],
    split_seed: [["Раскол ×2", "p"]],
    nightshade_thorn: [["Яд", "p"]],
    ether_cloak: [["Щит на комнату", "p"]],
    orbit_blade: [["+1 клинок", "p"]],
    phantom_mask: [["Сквозь камни", "p"], ["+1 душа", "p"], ["+0.5 скоростр.", "p"]],
    sand_glass: [["−25% скор. врагов", "p"], ["−15% КД", "p"]],
    abyss_magnet: [["Магнит", "p"], ["+15 скор.", "p"]],
    prism_lens: [["до +50% урона", "p"], ["+45 скор. снарядов", "p"]],
    frost_core: [["+1 душа", "p"], ["Лёд при ударе", "p"]],
    soul_lantern: [["+20% душ", "p"], ["+60% рег. маны", "p"]],
    dynamo_boots: [["Электро-крит от бега", "p"], ["+18 скор.", "p"]],
    mirror_charm: [["+1 душа", "p"], ["+15% укл.", "p"]],
    coin_bellows: [["+5$", "p"], ["+10% дроп золота", "p"]],
    sapphire_filter: [["+45 маны", "p"], ["+45% рег. маны", "p"]],

    crystal_crown: [["+4.5 урон", "p"], ["+20% крит", "p"], ["Урон по вам ×2", "n"]],
    changer_scales: [["+0.16 урон/$", "p"], ["−3$ при ударе", "n"]],
    flint_fan: [["×5 веер", "p"], ["+1.2 урон", "p"], ["−48% дальность", "n"]],
    rigged_die: [["+35% крит", "p"], ["+0.6 множ.", "p"], ["18% пустышек", "n"]],
    bastion_anchor: [["Стоя: +55% урон", "p"], ["Стоя: +35% скоростр.", "p"], ["−28 скор.", "n"]],
    shrink_draught: [["Хитбокс 11px", "p"], ["+38 скор.", "p"], ["+20% укл.", "p"], ["−22% урон", "n"]],
    mercury_vial: [["×2.4 скоростр.", "p"], ["×0.48 урон", "n"]],
    golem_maul: [["+3.4 урон", "p"], ["Отброс + разм.", "p"], ["−30% скоростр.", "n"], ["−22 скор.", "n"]],
    alch_mortar: [["Взрывы", "p"], ["+2.5 урон", "p"], ["−20% скоростр.", "n"]],
    mana_reactor: [["Мана>70%: +45% урон", "p"], ["+25% цена навыков", "n"]],
    abyss_leech: [["Вампиризм (6)", "p"], ["+1.8 урон", "p"], ["−1 макс. ♥", "n"]],
    boomerang_sickle: [["Бумеранг ×2", "p"], ["Пробивание", "p"], ["−20% скоростр.", "n"]],
    ash_guillotine: [["Казнь ≤22% HP", "p"], ["−18 скор.", "n"]],
    rage_flywheel: [["Разгон до +65%", "p"], ["−20 макс. маны", "n"]],
    thorn_crown: [["+1.5 души", "p"], ["8 шипов при ударе", "p"], ["−16 скор.", "n"]],
    oath_blade: [["+5.2 урон", "p"], ["−15% скоростр.", "n"], ["−1 макс. ♥", "n"]],
    crimson_vessel: [["+1.4 урон", "p"], ["+3.0 низк. HP", "p"], ["−1 фляга", "n"]],
    quad_lens: [["×4 выстрел", "p"], ["−22% скоростр.", "n"]],
  };

  const SYNERGY_STAT_TAGS = {
    amber_prism: "2× рикошет луча",
    thermal_shock: "+65% пар. взрыв",
    storm_beam: "Молния ×3",
    cluster_salvo: "+35% взрыв + осколки",
    barrage_calib: "+40% урон",
    plague_swarm: "Яд. облако",
    crimson_reaper: "Крит ×3.2",
    unbreakable_bastion: "Лёд + без хрупкости",
    ash_titan: "+40% разм. · +25% урон",
    blade_ring: "Клинки ×2",
    golden_fever: "Без потерь $ · +25%",
    prism_volley: "Полн. дальность +25%",
    fate_dice: "Без пустышек · Казнь 30%",
    thunder_fortress: "Стоя: +30% укл. · −15% КД",
    running_storm: "Без штрафа · Заряд ×2",
    blood_whirl: "Бумеранг+ · Хилка ×2",
  };

  function getSynergyPairLabel(syn, ownedSet) {
    if (!syn || !ownedSet) return "";
    const pair = syn.requires
      ? syn.requires
      : (syn.anyPairs || []).find((pr) => pr.every((id) => ownedSet.has(id)));
    if (!pair) return "";
    return pair
      .map((id) => ITEMS_BY_ID.get(id)?.name || id)
      .join(" + ");
  }

  function getActiveSynergies(ownedSet) {
    if (!ownedSet || ownedSet.size < 2) return [];
    const active = [];
    for (const syn of SYNERGIES_DB) {
      const matched = syn.requires
        ? syn.requires.every((id) => ownedSet.has(id))
        : (syn.anyPairs || []).some((pair) =>
            pair.every((id) => ownedSet.has(id)),
          );
      if (matched) active.push(syn);
    }
    return active;
  }

  function getPotentialSynergies(ownedSet, candidateId) {
    if (!ownedSet || !candidateId || ownedSet.has(candidateId)) return [];
    const before = new Set(getActiveSynergies(ownedSet).map((s) => s.id));
    const next = new Set(ownedSet);
    next.add(candidateId);
    return getActiveSynergies(next).filter((s) => !before.has(s.id));
  }

  function getShotAngles(multiShot) {
    const n = Math.max(1, multiShot || 1);
    if (n === 1) return [0];
    if (n === 2) return [-0.1, 0.1];
    if (n === 3) return [-0.2, 0, 0.2];
    if (n === 4) return [-0.27, -0.09, 0.09, 0.27];
    return [-0.32, -0.16, 0, 0.16, 0.32];
  }

  function getUnlockedEndings() {
    try {
      const raw = localStorage.getItem("tears_dungeon_endings");
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function unlockEnding(id) {
    const list = getUnlockedEndings();
    if (!list.includes(id)) {
      list.push(id);
      try {
        localStorage.setItem(
          "tears_dungeon_endings",
          JSON.stringify(list),
        );
      } catch (e) {}
    }
    renderMenuEndings();
    return list;
  }

  // ====================================================================
  // 4. ВВОД, КАСТОМНОЕ УПРАВЛЕНИЕ И УДЕРЖАНИЕ R
  // ====================================================================
  const DEFAULT_BINDS = {
    moveUp: "KeyW",
    moveDown: "KeyS",
    moveLeft: "KeyA",
    moveRight: "KeyD",
    shootUp: "ArrowUp",
    shootDown: "ArrowDown",
    shootLeft: "ArrowLeft",
    shootRight: "ArrowRight",
    roll: "Space",
    estus: "KeyQ",
    bomb: "KeyE",
    usable: "KeyF",
    reroll: "KeyG",
    ab0: "Digit1",
    ab1: "Digit2",
    ab2: "Digit3",
    map: "Tab",
    restart: "KeyR",
    ptt: "KeyV",
  };

  const BIND_LABELS = {
    moveUp: "Движение вверх",
    moveDown: "Движение вниз",
    moveLeft: "Движение влево",
    moveRight: "Движение вправо",
    shootUp: "Стрельба вверх",
    shootDown: "Стрельба вниз",
    shootLeft: "Стрельба влево",
    shootRight: "Стрельба вправо",
    roll: "Перекат",
    estus: "Нектар Пепла",
    bomb: "Поставить бомбу",
    usable: "Карманный предмет",
    reroll: "Реролл в магазине",
    ab0: "Способность 1",
    ab1: "Способность 2",
    ab2: "Способность 3",
    map: "Карта этажа",
    restart: "Рестарт (удерж.)",
    ptt: "Голос (Push-to-Talk)",
  };

  function loadKeybinds() {
    try {
      const saved = JSON.parse(
        localStorage.getItem("tears_dungeon_binds") || "{}",
      );
      return { ...DEFAULT_BINDS, ...saved };
    } catch (e) {
      return { ...DEFAULT_BINDS };
    }
  }

  let keybinds = loadKeybinds();
  let listeningAction = null;
  let controlsReturnState = STATE.MENU;

  function saveKeybinds() {
    try {
      localStorage.setItem(
        "tears_dungeon_binds",
        JSON.stringify(keybinds),
      );
    } catch (e) {}
  }

  function formatKeyCode(code) {
    if (!code) return "—";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    const map = {
      Space: "SPC",
      ArrowUp: "↑",
      ArrowDown: "↓",
      ArrowLeft: "←",
      ArrowRight: "→",
      Tab: "TAB",
      ShiftLeft: "L-SHIFT",
      ShiftRight: "R-SHIFT",
      ControlLeft: "L-CTRL",
      ControlRight: "R-CTRL",
      AltLeft: "L-ALT",
      Enter: "ENTER",
    };
    return map[code] || code.toUpperCase();
  }

  function isActionDown(action) {
    return !!keys[keybinds[action]];
  }

  function updateAbilityKeyLabels() {
    const pairs = [
      ["#btn-ab-slot-0 .ability-key", keybinds.ab0],
      ["#btn-ab-slot-1 .ability-key", keybinds.ab1],
      ["#btn-ab-slot-2 .ability-key", keybinds.ab2],
      ["#btn-ab-usable .ability-key", keybinds.usable],
      ["#btn-ab-estus .ability-key", keybinds.estus],
      ["#btn-ab-roll .ability-key", keybinds.roll],
      ["#btn-ab-bomb .ability-key", keybinds.bomb],
    ];
    pairs.forEach(([sel, code]) => {
      const el = document.querySelector(sel);
      if (el) el.textContent = formatKeyCode(code);
    });
  }

  function renderControlsModal() {
    const grid = document.getElementById("controls-grid");
    if (!grid) return;
    grid.innerHTML = "";
    Object.entries(BIND_LABELS).forEach(([action, label]) => {
      const row = document.createElement("div");
      row.className = "bind-row";

      const lbl = document.createElement("span");
      lbl.textContent = label;

      const btn = document.createElement("button");
      btn.className =
        "bind-btn" + (listeningAction === action ? " listening" : "");
      btn.textContent =
        listeningAction === action
          ? "Нажми..."
          : formatKeyCode(keybinds[action]);
      btn.addEventListener("click", () => {
        listeningAction = listeningAction === action ? null : action;
        renderControlsModal();
      });

      row.append(lbl, btn);
      grid.appendChild(row);
    });
    if (typeof voice !== "undefined" && voice) {
      voice.syncSettingsUI();
    }
  }

  let activeSettingsTab = "general";

  function switchSettingsTab(tab) {
    const mobileOnly = typeof isMobileLayout === "function" && isMobileLayout();
    activeSettingsTab = !mobileOnly && tab === "controls" ? "controls" : "general";
    listeningAction = null;
    const isCtrl = activeSettingsTab === "controls";
    document
      .getElementById("tab-btn-general")
      ?.classList.toggle("active", !isCtrl);
    document
      .getElementById("tab-btn-controls")
      ?.classList.toggle("active", isCtrl);
    document
      .getElementById("tab-btn-general")
      ?.setAttribute("aria-selected", String(!isCtrl));
    document
      .getElementById("tab-btn-controls")
      ?.setAttribute("aria-selected", String(isCtrl));
    document
      .getElementById("tab-panel-general")
      ?.classList.toggle("hidden", isCtrl);
    document
      .getElementById("tab-panel-controls")
      ?.classList.toggle("hidden", !isCtrl);
    if (isCtrl) renderControlsModal();
    else {
      syncGameSettingsUI();
      if (typeof voice !== "undefined" && voice) voice.syncSettingsUI();
    }
  }

  function mountSettingsBody(targetMountId, showCloseBtn) {
    const body = document.getElementById("settings-body");
    const mount = document.getElementById(targetMountId);
    if (body && mount && body.parentElement !== mount) {
      mount.appendChild(body);
    }
    document
      .getElementById("btn-controls-close")
      ?.classList.toggle("hidden", !showCloseBtn);
  }

  function openControlsModal(returnState, initialTab = "general") {
    controlsReturnState = returnState;
    listeningAction = null;
    syncGameSettingsUI();
    renderControlsModal();
    switchSettingsTab(initialTab);
    if (returnState === STATE.MENU) {
      mountSettingsBody("menu-settings-mount", false);
      switchMenuTab("settings");
      return;
    }
    mountSettingsBody("pause-settings-mount", true);
    document.getElementById("pause-screen")?.classList.add("hidden");
    document.getElementById("controls-screen")?.classList.remove("hidden");
  }

  function closeControlsModal() {
    listeningAction = null;
    document.getElementById("controls-screen")?.classList.add("hidden");
    mountSettingsBody("menu-settings-mount", false);
    if (controlsReturnState === STATE.PAUSED) {
      if (net.role === "client" && !clientLocalPauseOpen) {
        document
          .getElementById("client-pause-screen")
          ?.classList.remove("hidden");
      } else {
        document.getElementById("pause-screen")?.classList.remove("hidden");
      }
    } else {
      switchMenuTab("play");
    }
  }

  const keys = {};
  let rHoldTimer = 0;
  let rHoldLocked = false;
  const R_HOLD_DURATION = 1.15;

  window.addEventListener("keydown", (e) => {
    // Режим переназначения клавиши
    if (listeningAction) {
      e.preventDefault();
      if (e.code !== "Escape") {
        keybinds[listeningAction] = e.code;
        saveKeybinds();
        updateAbilityKeyLabels();
        if (typeof voice !== "undefined" && voice) voice._updateUI();
      }
      listeningAction = null;
      renderControlsModal();
      return;
    }

    // Не блокировать ввод текста в поле ID комнаты
    if (
      e.target &&
      (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
    ) {
      return;
    }

    if (
      Object.values(keybinds).includes(e.code) ||
      [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Space",
        "Tab",
      ].includes(e.code)
    ) {
      e.preventDefault();
    }
    keys[e.code] = true;
    const shootActions = ["shootUp", "shootDown", "shootLeft", "shootRight"];
    for (const act of shootActions) {
      if (e.code === keybinds[act]) {
        const idx = shootKeyStack.indexOf(act);
        if (idx !== -1) shootKeyStack.splice(idx, 1);
        shootKeyStack.push(act);
      }
    }

    if (e.code === "KeyM") toggleMute();
    if (e.code === keybinds.ptt && !e.repeat && typeof voice !== "undefined") {
      voice.setPttHeld(true);
    }

    if (e.code === "Escape") {
      if (typeof hideUiTooltip === "function") hideUiTooltip();
      if (touchItemsOpen) {
        closeItemsModal();
        return;
      }
      if (touchMapOpen) {
        toggleTouchMap();
        return;
      }
      if (
        !document
          .getElementById("controls-screen")
          ?.classList.contains("hidden")
      ) {
        closeControlsModal();
        return;
      }
      if (gameState === STATE.MENU && activeMenuTab !== "play") {
        switchMenuTab("play");
        return;
      }
      if (gameState === STATE.PLAYING) {
        if (window.game && window.game.netRole === "client") {
          toggleClientLocalPause();
        } else {
          setGamePaused(true, "Хост");
        }
      } else if (gameState === STATE.PAUSED) {
        if (!window.game || window.game.netRole !== "client") {
          setGamePaused(false);
        }
      }
    }

    if (gameState === STATE.PLAYING && window.game) {
      if (window.game.netRole === "client") {
        if (e.code === keybinds.roll) net.queueRoll();
        if (e.code === keybinds.estus) window.game.tryEstus();
        if (e.code === keybinds.bomb) window.game.placeBomb();
        if (e.code === keybinds.usable) window.game.usePocketItem();
        if (e.code === keybinds.reroll) window.game.tryShopReroll();
        if (e.code === keybinds.ab0) window.game.handleAbilityKey(0);
        if (e.code === keybinds.ab1) window.game.handleAbilityKey(1);
        if (e.code === keybinds.ab2) window.game.handleAbilityKey(2);
      } else {
        if (e.code === keybinds.roll) window.game.tryRoll();
        if (e.code === keybinds.estus) window.game.tryEstus();
        if (e.code === keybinds.bomb) window.game.placeBomb();
        if (e.code === keybinds.usable) window.game.usePocketItem();
        if (e.code === keybinds.reroll) window.game.tryShopReroll();
        if (e.code === keybinds.ab0) window.game.handleAbilityKey(0);
        if (e.code === keybinds.ab1) window.game.handleAbilityKey(1);
        if (e.code === keybinds.ab2) window.game.handleAbilityKey(2);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
    const shootActions = ["shootUp", "shootDown", "shootLeft", "shootRight"];
    for (const act of shootActions) {
      if (e.code === keybinds[act]) {
        const idx = shootKeyStack.indexOf(act);
        if (idx !== -1) shootKeyStack.splice(idx, 1);
      }
    }
    if (e.code === keybinds.restart) rHoldLocked = false;
    if (e.code === keybinds.ptt && typeof voice !== "undefined") {
      voice.setPttHeld(false);
    }
  });

  let autoPausedByVisibility = false;

  function clearAllActiveInputs() {
    for (const k of Object.keys(keys)) keys[k] = false;
    shootKeyStack.length = 0;
    touchInput.mx = 0;
    touchInput.my = 0;
    touchInput.sx = 0;
    touchInput.sy = 0;
    touchInput.roll = false;
    if (typeof voice !== "undefined") voice.setPttHeld(false);
  }

  function handleAppSuspend() {
    clearAllActiveInputs();
    appAudioSuspended = true;
    if (audioCtx && audioCtx.state === "running") {
      audioCtx.suspend().catch(() => {});
    }
    if (typeof voice !== "undefined" && voice.setAppMuted) {
      voice.setAppMuted(true);
    }
    if (typeof music !== "undefined" && music) music.syncVolume();
    if (
      gameState === STATE.PLAYING &&
      window.game &&
      window.game.netRole !== "client"
    ) {
      autoPausedByVisibility = true;
      setGamePaused(
        true,
        window.game.netRole === "host"
          ? "Хост (свернул вкладку)"
          : "Вкладка свёрнута",
      );
    }
  }

  function handleAppResume() {
    if (document.hidden) return;
    appAudioSuspended = false;
    if (!muted && audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    if (typeof voice !== "undefined" && voice.setAppMuted) {
      voice.setAppMuted(false);
    }
    if (typeof music !== "undefined" && music) music.syncVolume();
    if (autoPausedByVisibility) {
      autoPausedByVisibility = false;
      const settingsHidden = document
        .getElementById("controls-screen")
        ?.classList.contains("hidden");
      if (
        gameState === STATE.PAUSED &&
        settingsHidden &&
        (!window.game || window.game.netRole !== "client")
      ) {
        setGamePaused(false);
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) handleAppSuspend();
    else handleAppResume();
  });
  window.addEventListener("blur", () => {
    handleAppSuspend();
  });
  window.addEventListener("focus", () => {
    handleAppResume();
  });

  // Виртуальные джойстики (мультитач + мышь для теста) и 4-сторонняя атака
  const touchInput = { mx: 0, my: 0, sx: 0, sy: 0, roll: false };
  let touchMapOpen = false;
  let touchItemsOpen = false;
  let itemsExpandRect = null;
  let itemsModalRect = null;
  let itemsCloseRect = null;
  let itemsScrollY = 0;
  let itemsMaxScrollY = 0;
  const itemsDrag = { active: false, startY: 0, lastY: 0, moved: false };
  const shootKeyStack = [];

  function snapTo4Way(x, y) {
    if (x === 0 && y === 0) return { x: 0, y: 0 };
    if (Math.abs(x) >= Math.abs(y)) {
      return { x: x > 0 ? 1 : -1, y: 0 };
    }
    return { x: 0, y: y > 0 ? 1 : -1 };
  }

  function getMoveInput() {
    let mx =
      (isActionDown("moveRight") ? 1 : 0) -
      (isActionDown("moveLeft") ? 1 : 0);
    let my =
      (isActionDown("moveDown") ? 1 : 0) -
      (isActionDown("moveUp") ? 1 : 0);
    if (mx === 0 && my === 0) {
      mx = touchInput.mx;
      my = touchInput.my;
    }
    return { mx, my };
  }

  function getShootInput() {
    // Строго 4 стороны на клавиатуре (приоритет последней нажатой стрелке)
    for (let i = shootKeyStack.length - 1; i >= 0; i--) {
      const act = shootKeyStack[i];
      if (!isActionDown(act)) continue;
      if (act === "shootRight") return { sx: 1, sy: 0 };
      if (act === "shootLeft") return { sx: -1, sy: 0 };
      if (act === "shootDown") return { sx: 0, sy: 1 };
      if (act === "shootUp") return { sx: 0, sy: -1 };
    }
    if (isActionDown("shootRight")) return { sx: 1, sy: 0 };
    if (isActionDown("shootLeft")) return { sx: -1, sy: 0 };
    if (isActionDown("shootDown")) return { sx: 0, sy: 1 };
    if (isActionDown("shootUp")) return { sx: 0, sy: -1 };

    // Строго 4 стороны на правом джойстике
    const snapped = snapTo4Way(touchInput.sx, touchInput.sy);
    return { sx: snapped.x, sy: snapped.y };
  }

  function bindJoystick(zoneId, knobId, axisX, axisY, snap4 = false) {
    const zone = document.getElementById(zoneId);
    const knob = document.getElementById(knobId);
    if (!zone || !knob) return;

    let activeTouchId = null;
    let mouseDown = false;
    const deadzone = 0.16;

    const updateStick = (clientX, clientY) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.34;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clampedDist;
      const ky = Math.sin(angle) * clampedDist;

      knob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

      const norm = clampedDist / maxR;
      if (norm < deadzone) {
        touchInput[axisX] = 0;
        touchInput[axisY] = 0;
      } else if (snap4) {
        const s4 = snapTo4Way(dx, dy);
        touchInput[axisX] = s4.x;
        touchInput[axisY] = s4.y;
      } else {
        touchInput[axisX] = Math.cos(angle) * norm;
        touchInput[axisY] = Math.sin(angle) * norm;
      }
    };

    const resetStick = () => {
      activeTouchId = null;
      mouseDown = false;
      zone.classList.remove("active");
      knob.style.transform = "translate(0px, 0px)";
      touchInput[axisX] = 0;
      touchInput[axisY] = 0;
    };

    zone.addEventListener(
      "touchstart",
      (ev) => {
        if (ev.target && ev.target.closest("button")) return;
        ev.preventDefault();
        if (activeTouchId !== null) return;
        const t = ev.changedTouches[0];
        if (!t) return;
        activeTouchId = t.identifier;
        zone.classList.add("active");
        updateStick(t.clientX, t.clientY);
      },
      { passive: false },
    );

    zone.addEventListener(
      "touchmove",
      (ev) => {
        ev.preventDefault();
        if (activeTouchId === null) return;
        for (const t of ev.changedTouches) {
          if (t.identifier === activeTouchId) {
            updateStick(t.clientX, t.clientY);
            break;
          }
        }
      },
      { passive: false },
    );

    const onTouchEnd = (ev) => {
      if (activeTouchId === null) return;
      for (const t of ev.changedTouches) {
        if (t.identifier === activeTouchId) {
          resetStick();
          break;
        }
      }
    };
    zone.addEventListener("touchend", onTouchEnd, { passive: false });
    zone.addEventListener("touchcancel", onTouchEnd, { passive: false });

    zone.addEventListener("mousedown", (ev) => {
      if (ev.target && ev.target.closest("button")) return;
      ev.preventDefault();
      mouseDown = true;
      zone.classList.add("active");
      updateStick(ev.clientX, ev.clientY);
    });
    window.addEventListener("mousemove", (ev) => {
      if (!mouseDown) return;
      updateStick(ev.clientX, ev.clientY);
    });
    window.addEventListener("mouseup", () => {
      if (mouseDown) resetStick();
    });
  }

  bindJoystick("joy-move", "joy-move-knob", "mx", "my", false);
  bindJoystick("joy-shoot", "joy-shoot-knob", "sx", "sy", true);

  // ====================================================================
  // 5. ПОИСК ПУТИ (BFS FLOW FIELD + LINE OF SIGHT ИЗ 5-Й ВЕРСИИ)
  // ====================================================================
  function hasLineOfSight(room, x1, y1, x2, y2) {
    const steps = Math.max(
      4,
      Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 22),
    );
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      for (const o of room.obstacles) {
        if (
          (o.kind === "rock" || o.kind === "pit" || o.kind === "barrel") &&
          circleRectCollide(px, py, 14, o.x, o.y, o.w, o.h)
        ) {
          return false;
        }
      }
    }
    return true;
  }

  function computeFlowField(room, targetX, targetY) {
    const blocked = Array.from({ length: GRID_ROWS }, () =>
      Array(GRID_COLS).fill(false),
    );
    for (const o of room.obstacles) {
      if (o.kind === "rock" || o.kind === "pit" || o.kind === "barrel") {
        const t = worldToTile(o.x + o.w / 2, o.y + o.h / 2);
        blocked[t.r][t.c] = true;
      }
    }
    const dist = Array.from({ length: GRID_ROWS }, () =>
      Array(GRID_COLS).fill(999),
    );
    const start = worldToTile(targetX, targetY);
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
    if (hasLineOfSight(room, ent.x, ent.y, targetX, targetY)) {
      const dx = targetX - ent.x;
      const dy = targetY - ent.y;
      const d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: dy / d };
    }
    const cur = worldToTile(ent.x, ent.y);
    let bestC = cur.c;
    let bestR = cur.r;
    let bestD = flow.dist[cur.r][cur.c];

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
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS)
        continue;
      if (flow.blocked[nr][nc]) continue;
      if (
        dc !== 0 &&
        dr !== 0 &&
        (flow.blocked[cur.r][nc] || flow.blocked[nr][cur.c])
      )
        continue;
      const nd = flow.dist[nr][nc] + (dc !== 0 && dr !== 0 ? 0.15 : 0);
      if (nd < bestD) {
        bestD = nd;
        bestC = nc;
        bestR = nr;
      }
    }
    const wp = tileToWorld(bestC, bestR);
    const dx = wp.x - ent.x;
    const dy = wp.y - ent.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  // ====================================================================
  // 6. СОЗДАНИЕ ВРАГОВ, БОССОВ, 14 ПЛАНИРОВОК И ГЕНЕРАТОР ЭТАЖА
  // ====================================================================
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
    const soulMult = Math.pow(1.16, floorIndex) * (modId === "abyss_fog" ? 1.18 : 1);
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
    }

    if (allowChampion && !base.isBoss) {
      const champMult =
        (pacts && pacts.has("blood") ? 2.8 : 1) *
        (modId === "champion_call" ? 1.85 : 1);
      const champChance = Math.min(0.82, (0.14 + floorIndex * 0.045) * champMult);
      if (Math.random() < champChance) {
        const types = ["crimson", "swift", "armored"];
        const ch = types[randInt(0, types.length - 1)];
        base.champion = ch;
        if (ch === "crimson") {
          base.hp = base.maxHp = Math.round(base.maxHp * 1.55);
          base.r = Math.round(base.r * 1.15);
          base.souls = Math.round(base.souls * 1.6);
          base.name = `${base.name} [Алый]`;
        } else if (ch === "swift") {
          base.hp = base.maxHp = Math.round(base.maxHp * 1.2);
          base.speed *= 1.32;
          base.cdRate = 1.35;
          base.souls = Math.round(base.souls * 1.5);
          base.name = `${base.name} [Быстрый]`;
        } else if (ch === "armored") {
          base.hp = base.maxHp = Math.round(base.maxHp * 1.8);
          base.souls = Math.round(base.souls * 1.7);
          base.name = `${base.name} [Броня]`;
        }
      }
    }
    return base;
  }

  function createBoss(floorIndex, itemCount = 0, coopMult = 1, pacts = null) {
    const theme = FLOOR_THEMES[floorIndex % FLOOR_THEMES.length];
    const tier = floorIndex % FLOOR_THEMES.length;
    const titanMult = pacts && pacts.has("titan") ? 1.65 : 1;
    const titanSpd = pacts && pacts.has("titan") ? 1.15 : 1;
    const hpMult =
      Math.pow(1.42, floorIndex) * (1 + itemCount * 0.08) * coopMult * titanMult;
    const spdMult =
      (1 + Math.min(0.48, floorIndex * 0.055)) *
      (pacts && pacts.has("fury") ? 1.18 : 1) *
      titanSpd;
    const soulMult = Math.pow(1.16, floorIndex);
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
      souls: Math.round(28 * soulMult),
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
      souls: 110,
      isBoss: true,
      isFinalBoss: true,
      floorTier: 4,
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
        : source === "boss" || source === "crypt" || source === "altar" || source === "secret"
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
    room.pedestals = [];
    room.pickups = [];
    const pacts = gameInstance ? gameInstance.activePacts : null;
    const modId = gameInstance ? gameInstance.floorModId : null;
    const priceMult =
      (pacts && pacts.has("greed") ? 1.65 : 1) *
      (modId === "gold_rush" ? 0.85 : 1);
    const pVal = (base) => Math.max(2, Math.round(base * priceMult));

    const u1 = pickRandomUsable();
    const u2 = pickRandomUsable(u1.id);
    if (!room.shopPedestalSold) {
      const it = pickRandomItem(gameInstance, "shop");
      const rarDef = ITEM_RARITIES[it.rarity] || ITEM_RARITIES.common;
      room.pedestals.push({
        x: CANVAS_W / 2 - 175,
        y: CANVAS_H / 2 + 12,
        item: it,
        price: pVal(rarDef.price),
        taken: false,
      });
    }
    room.pickups.push({
      kind: "shop_usable",
      usable: u1,
      x: CANVAS_W / 2 - 65,
      y: CANVAS_H / 2 + 14,
      price: pVal(u1.price),
    });
    room.pickups.push({
      kind: "shop_usable",
      usable: u2,
      x: CANVAS_W / 2 + 30,
      y: CANVAS_H / 2 + 14,
      price: pVal(u2.price),
    });
    room.pickups.push({
      kind: "shop_heart",
      x: CANVAS_W / 2 + 120,
      y: CANVAS_H / 2 + 14,
      price: pVal(5),
    });
    room.pickups.push({
      kind: "shop_bomb",
      x: CANVAS_W / 2 + 195,
      y: CANVAS_H / 2 + 14,
      price: pVal(6),
    });
    if (!room.rerollMachine) {
      room.rerollMachine = {
        x: CANVAS_W / 2,
        y: WALL_Y + 68,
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
        actor.critChance = Math.min(0.75, actor.critChance + 0.08);
        actor.speed = Math.max(175, actor.speed - 10);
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
      desc: "+7 монет, +1 бомба и +20 душ для отряда",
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
              room.obstacles.push({
                kind: "barrel",
                hp: 2,
                x: bwp.x - TILE_W * 0.36,
                y: bwp.y - TILE_H * 0.36,
                w: TILE_W * 0.72,
                h: TILE_H * 0.72,
              });
              break;
            }
          }
        }
      }

      const playerCount = gameInstance
        ? gameInstance.getAllPlayers().length
        : 1;
      const coopMult = 1 + (playerCount - 1) * 0.45;
      const pool =
        floorIndex === 0
          ? ["fly", "gaper", "spitter", "hopper", "bomber"]
          : [
              "fly",
              "gaper",
              "spitter",
              "hopper",
              "clotty",
              "hollow",
              "cultist",
              "turret",
              "bomber",
            ];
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
      for (let i = 0; i < count; i++) {
        let ex,
          ey,
          tries = 0;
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
            room.obstacles.some((o) =>
              circleRectCollide(ex, ey, 24, o.x, o.y, o.w, o.h),
            ))
        );
        room.enemies.push(
          createEnemy(
            pool[randInt(0, pool.length - 1)],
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
            x: CANVAS_W / 2 - 118,
            y: CANVAS_H / 2 + 12,
            item: it1,
            price: 0,
            bloodCost: 1,
            exclusiveGroup: "blood_altar",
            taken: false,
          },
          {
            x: CANVAS_W / 2 + 118,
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
      const cPool = ["hollow", "cultist", "spitter", "clotty", "bomber", "turret"];
      const spots = [
        [CANVAS_W / 2 - 140, CANVAS_H / 2 - 75],
        [CANVAS_W / 2 + 140, CANVAS_H / 2 - 75],
        [CANVAS_W / 2 - 140, CANVAS_H / 2 + 75],
        [CANVAS_W / 2 + 140, CANVAS_H / 2 + 75],
      ];
      for (let i = 0; i < 4; i++) {
        const [ex, ey] = spots[i];
        const en = createEnemy(
          cPool[randInt(0, cPool.length - 1)],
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
      const itemsCount = gameInstance ? gameInstance.ownedItems.size : 0;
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

    let bossNode = coords[coords.length - 1];
    let bestDist = -1;
    for (const c of coords) {
      if (c.x === 0 && c.y === 0) continue;
      const d = Math.abs(c.x) + Math.abs(c.y);
      if (d > bestDist) {
        bestDist = d;
        bossNode = c;
      }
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
  // ====================================================================
  // 7. ОТРИСОВКА ГЕРОЕВ И ИКОНОК ПРЕДМЕТОВ (ИЗ 5-Й ВЕРСИИ + BRIMSTONE)
  // ====================================================================
  function drawHeroSprite(c, charId, r = 16, flying = false) {
    if (flying && charId !== "pyro_glass") {
      c.fillStyle = "#e2e8f0";
      c.strokeStyle = "#111";
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(-r * 1.05, 2, r * 0.65, r * 0.32, -0.42, 0, Math.PI * 2);
      c.ellipse(r * 1.05, 2, r * 0.65, r * 0.32, 0.42, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    if (charId === "warden") {
      // Бастион — бронзовый шлем-колокол с янтарной прорезью
      c.fillStyle = "#b08968";
      c.strokeStyle = "#3d2a1d";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 1, r, Math.PI, 0);
      c.lineTo(r * 1.08, r * 0.85);
      c.lineTo(-r * 1.08, r * 0.85);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = "#1b1410";
      c.fillRect(-r * 0.65, -2, r * 1.3, 4.5);
      c.fillStyle = "#ffd166";
      c.fillRect(-6, -1, 3.2, 2.5);
      c.fillRect(2.8, -1, 3.2, 2.5);
      c.fillStyle = "#e9c46a";
      c.beginPath();
      c.arc(0, -r + 1, 3.2, 0, Math.PI * 2);
      c.fill();
    } else if (charId === "chronomancer") {
      // Хронар — синий капюшон часовщика и латунный монокль
      c.fillStyle = "#1e2948";
      c.strokeStyle = "#f5c451";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#0b1120";
      c.beginPath();
      c.arc(0, 1.5, r * 0.68, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#f5c451";
      c.lineWidth = 1.8;
      c.beginPath();
      c.arc(5, -1, 4.5, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = "#72efdd";
      c.beginPath();
      c.arc(-5, -1, 2.5, 0, Math.PI * 2);
      c.arc(5, -1, 2.5, 0, Math.PI * 2);
      c.fill();
    } else if (charId === "pyro_glass") {
      // Пирия — обсидиановый капюшон, витражная маска горнила и парящие клинки-осколки пламени
      for (const s of [-1, 1]) {
        c.fillStyle = "#ff7b00";
        c.strokeStyle = "#2a1216";
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(s * r * 0.72, 2);
        c.lineTo(s * r * 1.42, -r * 0.52);
        c.lineTo(s * r * 1.15, 5);
        c.closePath();
        c.fill();
        c.stroke();
      }
      c.fillStyle = "#2b151c";
      c.strokeStyle = "#ff8c24";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, -r * 1.06);
      c.quadraticCurveTo(r * 1.02, -r * 0.35, r * 0.84, r * 0.78);
      c.quadraticCurveTo(0, r * 1.05, -r * 0.84, r * 0.78);
      c.quadraticCurveTo(-r * 1.02, -r * 0.35, 0, -r * 1.06);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = "#140b10";
      c.beginPath();
      c.moveTo(0, -r * 0.56);
      c.lineTo(r * 0.58, -r * 0.05);
      c.lineTo(0, r * 0.62);
      c.lineTo(-r * 0.58, -r * 0.05);
      c.closePath();
      c.fill();
      c.fillStyle = "#ffe066";
      c.beginPath();
      c.ellipse(-4.8, -0.5, 3.1, 1.8, 0.28, 0, Math.PI * 2);
      c.ellipse(4.8, -0.5, 3.1, 1.8, -0.28, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ff6b00";
      c.beginPath();
      c.moveTo(0, -r * 0.52);
      c.lineTo(2.4, -r * 0.12);
      c.lineTo(0, r * 0.16);
      c.lineTo(-2.4, -r * 0.12);
      c.closePath();
      c.fill();
    } else if (charId === "thornweaver") {
      // Вереск — лесная маска с ветвистыми рогами и споровыми глазами
      c.strokeStyle = "#5c3b23";
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(-8, -r * 0.55);
      c.lineTo(-13, -r - 4);
      c.moveTo(-10, -r * 0.9);
      c.lineTo(-6, -r - 2);
      c.moveTo(8, -r * 0.55);
      c.lineTo(13, -r - 4);
      c.moveTo(10, -r * 0.9);
      c.lineTo(6, -r - 2);
      c.stroke();
      c.fillStyle = "#2d4f38";
      c.strokeStyle = "#70e000";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 1, r * 0.92, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#b5e48c";
      c.beginPath();
      c.arc(-5, -1, 3, 0, Math.PI * 2);
      c.arc(5, -1, 3, 0, Math.PI * 2);
      c.fill();
    } else if (charId === "mirage") {
      // Мираж — гранёная зеркальная маска с изумрудным визором
      c.fillStyle = "#162129";
      c.strokeStyle = "#34d399";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(r * 0.92, -r * 0.25);
      c.lineTo(r * 0.72, r * 0.85);
      c.lineTo(0, r);
      c.lineTo(-r * 0.72, r * 0.85);
      c.lineTo(-r * 0.92, -r * 0.25);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = "#6ee7b7";
      c.fillRect(-7.5, -3.5, 5, 2.5);
      c.fillRect(2.5, -3.5, 5, 2.5);
      c.strokeStyle = "rgba(167,243,208,0.6)";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(0, -r + 2);
      c.lineTo(0, r - 2);
      c.stroke();
    } else if (charId === "volt_smith") {
      // Громобой — медный шлем механика с двумя катушками Теслы и циановым визором
      c.fillStyle = "#4b3832";
      c.strokeStyle = "#38bdf8";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 1, r * 0.95, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#f5c451";
      c.fillRect(-r - 2, -6, 4, 10);
      c.fillRect(r - 2, -6, 4, 10);
      c.fillStyle = "#0ea5e9";
      c.fillRect(-9, -3.5, 18, 5);
      c.fillStyle = "#e0f2fe";
      c.fillRect(-7, -2, 14, 2);
    } else if (charId === "stargazer") {
      // Астра — звёздный капюшон и золотой полумесяц во лбу
      c.fillStyle = "#2b1947";
      c.strokeStyle = "#c77dff";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#100820";
      c.beginPath();
      c.arc(0, 2, r * 0.66, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#f5c451";
      c.beginPath();
      c.arc(0, -8.5, 4, 0.2, Math.PI - 0.2);
      c.fill();
      c.fillStyle = "#e0aaff";
      c.beginPath();
      c.arc(-4.8, 0.5, 2.5, 0, Math.PI * 2);
      c.arc(4.8, 0.5, 2.5, 0, Math.PI * 2);
      c.fill();
    } else {
      // Сольвер (alchemist) — капюшон алхимика и изумрудные защитные очки
      c.fillStyle = "#2c362e";
      c.strokeStyle = "#80ed99";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#161c18";
      c.fillRect(-r * 0.8, -5, r * 1.6, 7.5);
      c.fillStyle = "#80ed99";
      c.strokeStyle = "#f5c451";
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(-5.5, -1.2, 4.2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(5.5, -1.2, 4.2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }

  function drawItemIcon(context, icon, color, x, y, size) {
    context.save();
    context.translate(x, y);
    const s = size / 24;
    context.scale(s, s);
    context.lineWidth = 2;
    context.strokeStyle = "#1b1116";

    if (icon === "onion") {
      context.fillStyle = "#f4d35e";
      context.beginPath();
      context.ellipse(0, 3, 10, 9, 0, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#52b788";
      context.beginPath();
      context.moveTo(-3, -6);
      context.lineTo(0, -13);
      context.lineTo(3, -6);
      context.closePath();
      context.fill();
    } else if (icon === "star") {
      // Алхимическая 8-гранная печать с ромбом в центре
      context.fillStyle = color;
      context.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 11 : 6.2;
        const px = Math.cos(a) * r,
          py = Math.sin(a) * r;
        i === 0 ? context.moveTo(px, py) : context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#ffe066";
      context.beginPath();
      context.moveTo(0, -4.5);
      context.lineTo(4.5, 0);
      context.lineTo(0, 4.5);
      context.lineTo(-4.5, 0);
      context.closePath();
      context.fill();
    } else if (icon === "eye" || icon === "megaeye") {
      context.fillStyle = "#fff";
      context.beginPath();
      context.ellipse(0, 0, 12, 8, 0, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, icon === "megaeye" ? 6 : 4.5, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#111";
      context.beginPath();
      context.arc(0, 0, 2.2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "bounce") {
      context.fillStyle = "#f8f9fa";
      context.fillRect(-7, -4, 14, 15);
      context.strokeRect(-7, -4, 14, 15);
      context.fillStyle = color;
      context.fillRect(-7, 2, 14, 6);
      context.fillStyle = "#e63946";
      context.fillRect(-4, -10, 8, 6);
      context.strokeRect(-4, -10, 8, 6);
    } else if (icon === "spoon") {
      context.strokeStyle = color;
      context.lineWidth = 3.2;
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(-6, 11);
      context.quadraticCurveTo(5, 2, -2, -5);
      context.stroke();
      context.fillStyle = "#e0aaff";
      context.strokeStyle = "#1b1116";
      context.lineWidth = 1.8;
      context.beginPath();
      context.ellipse(-3, -8, 6, 4.2, -0.35, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    } else if (icon === "arrow") {
      context.strokeStyle = "#ffd166";
      context.lineWidth = 2.8;
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(-10, 10);
      context.lineTo(7, -7);
      context.stroke();
      context.strokeStyle = "#fff";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-10, 10);
      context.lineTo(-11, 5);
      context.moveTo(-10, 10);
      context.lineTo(-5, 11);
      context.stroke();
      context.fillStyle = color;
      context.strokeStyle = "#1b1116";
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(11, -11);
      context.lineTo(3, -9);
      context.lineTo(6, -6);
      context.lineTo(9, -3);
      context.closePath();
      context.fill();
      context.stroke();
    } else if (icon === "brimstone") {
      // Алхимический знак термолуча
      context.strokeStyle = "#ff2a5f";
      context.lineWidth = 2.8;
      context.lineCap = "round";
      context.beginPath();
      context.arc(-5, 5, 4.5, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.arc(5, 5, 4.5, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(0, 5);
      context.lineTo(0, -11);
      context.moveTo(-6, -3);
      context.lineTo(6, -3);
      context.moveTo(-5, -8);
      context.lineTo(5, -8);
      context.stroke();
    } else if (icon === "fang") {
      context.fillStyle = "#f8f9fa";
      context.strokeStyle = "#1b1116";
      context.lineWidth = 1.8;
      context.beginPath();
      context.moveTo(-8, -10);
      context.lineTo(-2, -10);
      context.lineTo(-5, 9);
      context.closePath();
      context.moveTo(2, -10);
      context.lineTo(8, -10);
      context.lineTo(5, 9);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = color;
      context.beginPath();
      context.arc(-5, 9, 2.4, 0, Math.PI * 2);
      context.arc(5, 9, 2.4, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "crossbow") {
      context.strokeStyle = "#ffb703";
      context.lineWidth = 3;
      context.beginPath();
      context.arc(0, 2, 10, Math.PI * 1.1, Math.PI * 1.9);
      context.stroke();
      context.strokeStyle = color;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(0, 11);
      context.lineTo(0, -10);
      context.stroke();
      context.fillStyle = "#fff";
      context.beginPath();
      context.moveTo(0, -13);
      context.lineTo(-4, -7);
      context.lineTo(4, -7);
      context.closePath();
      context.fill();
    } else if (icon === "bolt") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(2, -12);
      context.lineTo(-7, 1);
      context.lineTo(0, 1);
      context.lineTo(-3, 12);
      context.lineTo(8, -2);
      context.lineTo(1, -2);
      context.closePath();
      context.fill();
      context.stroke();
    } else if (icon === "scythe") {
      context.strokeStyle = "#343a40";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-8, 11);
      context.lineTo(5, -9);
      context.stroke();
      context.fillStyle = color;
      context.strokeStyle = "#1b1116";
      context.lineWidth = 1.8;
      context.beginPath();
      context.moveTo(5, -9);
      context.quadraticCurveTo(-8, -14, -10, -2);
      context.quadraticCurveTo(-2, -6, 4, -5);
      context.closePath();
      context.fill();
      context.stroke();
    } else if (icon === "sword") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-8, 8);
      context.lineTo(9, -11);
      context.lineTo(12, -8);
      context.lineTo(-5, 11);
      context.closePath();
      context.fill();
      context.stroke();
      context.strokeStyle = "#ffd166";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-9, 3);
      context.lineTo(-2, 10);
      context.stroke();
    } else if (icon === "ice") {
      context.fillStyle = color;
      context.strokeStyle = "#1b1116";
      context.lineWidth = 1.8;
      context.beginPath();
      context.arc(0, 0, 10, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#03045e";
      context.beginPath();
      context.ellipse(0, 0, 3, 6.5, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(-3, -3, 2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "orb") {
      context.fillStyle = color;
      context.strokeStyle = "#f3d5ff";
      context.lineWidth = 2;
      context.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const px = Math.cos(a) * 10.5,
          py = Math.sin(a) * 10.5;
        i === 0 ? context.moveTo(px, py) : context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(0, 0, 3.2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "ring") {
      context.strokeStyle = color;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(0, 1, 8, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = "#d8f3dc";
      context.beginPath();
      context.arc(0, -7, 3.5, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "flask") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-4, -10);
      context.lineTo(4, -10);
      context.lineTo(4, -5);
      context.lineTo(9, 4);
      context.lineTo(6, 10);
      context.lineTo(-6, 10);
      context.lineTo(-9, 4);
      context.lineTo(-4, -5);
      context.closePath();
      context.fill();
      context.stroke();
    } else if (icon === "aegis") {
      context.fillStyle = color;
      context.strokeStyle = "#7a4b00";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(0, -12);
      context.lineTo(10, -7);
      context.lineTo(8, 5);
      context.lineTo(0, 12);
      context.lineTo(-8, 5);
      context.lineTo(-10, -7);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#fff8d6";
      context.beginPath();
      context.arc(0, -1, 4, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "shield") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, -11);
      context.lineTo(10, -6);
      context.lineTo(8, 5);
      context.lineTo(0, 12);
      context.lineTo(-8, 5);
      context.lineTo(-10, -6);
      context.closePath();
      context.fill();
      context.stroke();
      context.strokeStyle = "#495057";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(0, -9);
      context.lineTo(0, 9);
      context.stroke();
    } else if (icon === "butterfly") {
      context.fillStyle = color;
      context.strokeStyle = "#1b4332";
      context.lineWidth = 1.6;
      context.beginPath();
      context.ellipse(-6, -3, 6.5, 4.5, -0.4, 0, Math.PI * 2);
      context.ellipse(6, -3, 6.5, 4.5, 0.4, 0, Math.PI * 2);
      context.ellipse(-5, 5, 5, 3.5, 0.4, 0, Math.PI * 2);
      context.ellipse(5, 5, 5, 3.5, -0.4, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    } else if (icon === "wings") {
      context.fillStyle = color;
      context.beginPath();
      context.ellipse(-6, -2, 6, 9, -0.4, 0, Math.PI * 2);
      context.ellipse(6, -2, 6, 9, 0.4, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    } else if (icon === "flame") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, -12);
      context.quadraticCurveTo(10, -1, 6, 9);
      context.quadraticCurveTo(0, 13, -6, 9);
      context.quadraticCurveTo(-10, -1, 0, -12);
      context.fill();
      context.stroke();
    } else if (icon === "crown") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-10, 7);
      context.lineTo(-10, -6);
      context.lineTo(-4, 0);
      context.lineTo(0, -9);
      context.lineTo(4, 0);
      context.lineTo(10, -6);
      context.lineTo(10, 7);
      context.closePath();
      context.fill();
      context.stroke();
    } else if (icon === "tarrasque") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, 10);
      context.bezierCurveTo(-12, 2, -12, -10, 0, -4);
      context.bezierCurveTo(12, -10, 12, 2, 0, 10);
      context.fill();
      context.stroke();
      context.strokeStyle = "#ffd166";
      context.lineWidth = 2.2;
      context.beginPath();
      context.moveTo(-5, -1);
      context.lineTo(5, -1);
      context.moveTo(0, -6);
      context.lineTo(0, 5);
      context.stroke();
    } else if (icon === "heart") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, 10);
      context.bezierCurveTo(-12, 2, -12, -10, 0, -4);
      context.bezierCurveTo(12, -10, 12, 2, 0, 10);
      context.fill();
      context.stroke();
    } else if (icon === "spider") {
      context.strokeStyle = "#1b1116";
      context.lineWidth = 2;
      for (const s of [-1, 1]) {
        for (const ly of [-4, 0, 4]) {
          context.beginPath();
          context.moveTo(s * 5, ly);
          context.lineTo(s * 12, ly - 3);
          context.stroke();
        }
      }
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 2, 7.5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#e63946";
      for (const ex of [-4, -1.4, 1.4, 4]) {
        context.beginPath();
        context.arc(ex, -1, 1.4, 0, Math.PI * 2);
        context.fill();
      }
    } else if (icon === "milk") {
      context.fillStyle = "#f8f9fa";
      context.fillRect(-6, -4, 12, 15);
      context.strokeRect(-6, -4, 12, 15);
      context.fillStyle = "#adb5bd";
      context.beginPath();
      context.moveTo(-6, -4);
      context.lineTo(-3, -10);
      context.lineTo(3, -10);
      context.lineTo(6, -4);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#74c7ff";
      context.fillRect(-5, 2, 10, 5);
    } else if (icon === "parasite") {
      context.fillStyle = color;
      context.beginPath();
      context.arc(-3, 2, 6, 0, Math.PI * 2);
      context.arc(5, -2, 4.5, 0, Math.PI * 2);
      context.arc(3, 6, 4, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(-3, 1, 2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "ipecac") {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 3, 8.5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#d9ed92";
      context.beginPath();
      context.arc(-3, 0, 2.5, 0, Math.PI * 2);
      context.arc(3, 5, 1.8, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#5c3b23";
      context.fillRect(-3.5, -10, 7, 5);
      context.strokeRect(-3.5, -10, 7, 5);
    } else if (icon === "venom") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, -12);
      context.quadraticCurveTo(10, 0, 6, 8);
      context.quadraticCurveTo(0, 12, -6, 8);
      context.quadraticCurveTo(-10, 0, 0, -12);
      context.fill();
      context.stroke();
      context.fillStyle = "#d9ed92";
      context.beginPath();
      context.arc(-2, 3, 2.3, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "mantle") {
      context.strokeStyle = color;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(0, 0, 10, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = "#fff";
      context.fillRect(-2, -6, 4, 12);
      context.fillRect(-6, -2, 12, 4);
    } else if (icon === "orbit") {
      context.strokeStyle = "#ffd166";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 0, 9.5, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = color;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        context.beginPath();
        context.arc(Math.cos(a) * 9.5, Math.sin(a) * 9.5, 3, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      }
    } else if (icon === "mask") {
      context.fillStyle = color;
      context.beginPath();
      context.ellipse(0, 0, 9, 11, 0, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#140c12";
      context.beginPath();
      context.ellipse(-3.5, -2, 2.2, 3, 0, 0, Math.PI * 2);
      context.ellipse(3.5, -2, 2.2, 3, 0, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "chalice") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-8, -9);
      context.lineTo(8, -9);
      context.quadraticCurveTo(8, 2, 0, 3);
      context.quadraticCurveTo(-8, 2, -8, -9);
      context.fill();
      context.stroke();
      context.strokeStyle = "#ffd166";
      context.lineWidth = 2.6;
      context.beginPath();
      context.moveTo(0, 3);
      context.lineTo(0, 10);
      context.moveTo(-5, 10);
      context.lineTo(5, 10);
      context.stroke();
    } else if (icon === "hourglass") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-7, -10);
      context.lineTo(7, -10);
      context.lineTo(1, 0);
      context.lineTo(7, 10);
      context.lineTo(-7, 10);
      context.lineTo(-1, 0);
      context.closePath();
      context.fill();
      context.stroke();
    } else if (icon === "magnet") {
      context.strokeStyle = color;
      context.lineWidth = 4.5;
      context.beginPath();
      context.arc(0, -1, 7.5, Math.PI, 0);
      context.lineTo(7.5, 8);
      context.moveTo(-7.5, -1);
      context.lineTo(-7.5, 8);
      context.stroke();
      context.fillStyle = "#e5e5e5";
      context.fillRect(-10, 6, 5, 4);
      context.fillRect(5, 6, 5, 4);
    } else if (icon === "prism") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, -11);
      context.lineTo(10, 8);
      context.lineTo(-10, 8);
      context.closePath();
      context.fill();
      context.stroke();
      context.strokeStyle = "#fff";
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(0, -6);
      context.lineTo(4, 5);
      context.stroke();
    } else if (icon === "frostcore") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, -11);
      context.lineTo(9, 0);
      context.lineTo(0, 11);
      context.lineTo(-9, 0);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(0, 0, 3, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "lantern") {
      context.fillStyle = "#2b2d42";
      context.fillRect(-6, -9, 12, 3);
      context.fillRect(-6, 7, 12, 3);
      context.fillStyle = color;
      context.fillRect(-5, -6, 10, 13);
      context.strokeRect(-5, -6, 10, 13);
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(0, 0.5, 2.8, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "kilncore") {
      context.fillStyle = "#24191e";
      context.beginPath();
      context.arc(0, 0, 10.5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#ff6b00";
      context.beginPath();
      context.moveTo(0, -8.5);
      context.lineTo(7, 0);
      context.lineTo(0, 8.5);
      context.lineTo(-7, 0);
      context.closePath();
      context.fill();
      context.fillStyle = "#ffe066";
      context.beginPath();
      context.arc(0, 0, 3.2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "amber") {
      context.fillStyle = "#f4a261";
      context.beginPath();
      context.moveTo(0, -11);
      context.lineTo(8.5, -2);
      context.lineTo(6.5, 9.5);
      context.lineTo(-6.5, 9.5);
      context.lineTo(-8.5, -2);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#fff3b0";
      context.beginPath();
      context.arc(-2.5, -2, 2.8, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "spring") {
      context.strokeStyle = color;
      context.lineWidth = 2.8;
      context.beginPath();
      context.arc(0, 0, 9.5, 0, Math.PI * 1.65);
      context.stroke();
      context.beginPath();
      context.arc(0, 0, 5.2, 0.4, Math.PI * 1.9);
      context.stroke();
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(0, 0, 2.2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "scales") {
      context.strokeStyle = color;
      context.lineWidth = 2.4;
      context.beginPath();
      context.moveTo(0, -10);
      context.lineTo(0, 9);
      context.moveTo(-10, -5);
      context.lineTo(10, -5);
      context.moveTo(-6, 9);
      context.lineTo(6, 9);
      context.stroke();
      context.fillStyle = color;
      context.beginPath();
      context.arc(-8, 1, 4, 0, Math.PI);
      context.arc(8, 1, 4, 0, Math.PI);
      context.fill();
    } else if (icon === "fan") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, 9);
      context.arc(0, 9, 15, -Math.PI * 0.82, -Math.PI * 0.18);
      context.closePath();
      context.fill();
      context.stroke();
      context.strokeStyle = "#fff3b0";
      context.lineWidth = 1.4;
      for (const ang of [-2.2, -1.88, -1.57, -1.26, -0.94]) {
        context.beginPath();
        context.moveTo(0, 9);
        context.lineTo(Math.cos(ang) * 14, 9 + Math.sin(ang) * 14);
        context.stroke();
      }
    } else if (icon === "dice") {
      context.fillStyle = "#fff3e6";
      context.fillRect(-9, -9, 18, 18);
      context.strokeRect(-9, -9, 18, 18);
      context.fillStyle = color;
      for (const [dx, dy] of [[-4, -4], [4, -4], [0, 0], [-4, 4], [4, 4]]) {
        context.beginPath();
        context.arc(dx, dy, 1.9, 0, Math.PI * 2);
        context.fill();
      }
    } else if (icon === "anchor") {
      context.strokeStyle = color;
      context.lineWidth = 2.8;
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(0, -8);
      context.lineTo(0, 9);
      context.moveTo(-6, -3);
      context.lineTo(6, -3);
      context.stroke();
      context.beginPath();
      context.arc(0, 2, 8, 0.25, Math.PI - 0.25);
      context.stroke();
      context.beginPath();
      context.arc(0, -9.5, 2.2, 0, Math.PI * 2);
      context.stroke();
    } else if (icon === "potion") {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 4, 7.5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#cbd5e1";
      context.fillRect(-3.5, -10, 7, 6);
      context.strokeRect(-3.5, -10, 7, 6);
    } else if (icon === "maul") {
      context.strokeStyle = "#8d6e63";
      context.lineWidth = 3.2;
      context.beginPath();
      context.moveTo(-7, 10);
      context.lineTo(4, -3);
      context.stroke();
      context.fillStyle = color;
      context.fillRect(-3, -11, 13, 8);
      context.strokeRect(-3, -11, 13, 8);
    } else if (icon === "reactor") {
      context.fillStyle = "#1e293b";
      context.beginPath();
      context.arc(0, 0, 10, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, 5.5, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#fff";
      context.beginPath();
      context.arc(0, 0, 2.2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "leech") {
      context.strokeStyle = color;
      context.lineWidth = 5;
      context.lineCap = "round";
      context.beginPath();
      context.arc(0, 0, 7.5, 0.4, Math.PI * 1.7);
      context.stroke();
      context.fillStyle = "#ffccd5";
      context.beginPath();
      context.arc(6.5, -3, 2, 0, Math.PI * 2);
      context.fill();
    } else if (icon === "sickle") {
      context.strokeStyle = "#8d6e63";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-7, 10);
      context.lineTo(-2, 3);
      context.stroke();
      context.strokeStyle = color;
      context.lineWidth = 3.2;
      context.beginPath();
      context.arc(1, -2, 8.5, -Math.PI * 0.85, Math.PI * 0.35);
      context.stroke();
    } else if (icon === "guillotine") {
      context.strokeStyle = "#94a3b8";
      context.lineWidth = 2.4;
      context.strokeRect(-8, -10, 16, 20);
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-6.5, -8);
      context.lineTo(6.5, -8);
      context.lineTo(6.5, 2);
      context.lineTo(-6.5, -3);
      context.closePath();
      context.fill();
    } else if (icon === "flywheel") {
      context.strokeStyle = color;
      context.lineWidth = 3.2;
      context.beginPath();
      context.arc(0, 0, 8.5, 0, Math.PI * 2);
      context.stroke();
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-8, 0);
      context.lineTo(8, 0);
      context.moveTo(0, -8);
      context.lineTo(0, 8);
      context.stroke();
    } else if (icon === "thorns") {
      context.strokeStyle = "#2d6a4f";
      context.lineWidth = 3.2;
      context.beginPath();
      context.arc(0, 1, 8, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = color;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        context.beginPath();
        context.arc(Math.cos(a) * 9.5, 1 + Math.sin(a) * 9.5, 2.2, 0, Math.PI * 2);
        context.fill();
      }
    } else if (icon === "boots") {
      context.fillStyle = "#1e3a5f";
      context.beginPath();
      context.moveTo(-6, -9);
      context.lineTo(2, -9);
      context.lineTo(2, 2);
      context.lineTo(9, 4);
      context.lineTo(9, 9);
      context.lineTo(-6, 9);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = color;
      context.fillRect(-4, -5, 5, 3);
    } else if (icon === "bellows") {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 3, 8.5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#7a4b00";
      context.fillRect(-4, -9, 8, 4);
      context.fillStyle = "#fff3b0";
      context.font = "800 10px Rubik, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("$", 0, 3.5);
    } else if (icon === "filter") {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-9, -9);
      context.lineTo(9, -9);
      context.lineTo(2.5, 2);
      context.lineTo(2.5, 10);
      context.lineTo(-2.5, 10);
      context.lineTo(-2.5, 2);
      context.closePath();
      context.fill();
      context.stroke();
    } else {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, 9.5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "rgba(255,255,255,0.45)";
      context.beginPath();
      context.arc(-3, -3, 3, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  // ====================================================================
  // СЕТЕВОЙ МЕНЕДЖЕР (ЧИСТЫЙ WEBRTC ИЗ ВЕРСИИ С ВОЙС-ЧАТОМ + MULTI-RELAY VPN/NO-VPN)
  // ====================================================================
  const ICE_SERVERS = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.sipnet.ru:3478" },
    { urls: "stun:stun.relay.metered.ca:80" },
    {
      urls: "turn:openrelay.metered.ca:80",
      username: "openrelayproject",
      credential: "openrelayproject",
    },
    {
      urls: "turn:openrelay.metered.ca:443",
      username: "openrelayproject",
      credential: "openrelayproject",
    },
    {
      urls: "turn:openrelay.metered.ca:443?transport=tcp",
      username: "openrelayproject",
      credential: "openrelayproject",
    },
    {
      urls: "turns:openrelay.metered.ca:443?transport=tcp",
      username: "openrelayproject",
      credential: "openrelayproject",
    },
  ];

  const ICE_CONFIG = {
    iceCandidatePoolSize: 6,
    iceTransportPolicy: "all",
    iceServers: ICE_SERVERS,
  };

  function refreshIceConfig(forceRelay = false) {
    return {
      iceCandidatePoolSize: 6,
      iceTransportPolicy: forceRelay ? "relay" : "all",
      iceServers: ICE_SERVERS,
    };
  }

  // Сигнальные ретрансляторы (автовыбор минимального пинга + 443-портовый резерв без VPN)
  const SIGNAL_RELAYS = [
    {
      code: "E",
      name: "EMQX",
      kind: "mqtt",
      url: "wss://broker.emqx.io:8084/mqtt",
    },
    {
      code: "H",
      name: "HiveMQ",
      kind: "mqtt",
      url: "wss://broker.hivemq.com:8884/mqtt",
    },
    {
      code: "M",
      name: "Mosquitto",
      kind: "mqtt",
      url: "wss://test.mosquitto.org:8081",
    },
    {
      code: "T",
      name: "Tyckr",
      kind: "mqtt",
      url: "wss://mqtt.tyckr.io:8081",
    },
    {
      code: "S",
      name: "Shiftr 443",
      kind: "mqtt",
      url: "wss://public.cloud.shiftr.io",
      username: "public",
      password: "public",
    },
    {
      code: "N",
      name: "ntfy 443",
      kind: "ntfy",
      baseHttp: "https://ntfy.sh",
      baseWs: "wss://ntfy.sh",
      signalingOnly: true,
    },
  ];

  const MAX_PLAYERS = 4;
  const PLAYER_RING_COLORS = ["#ffd166", "#80ed99", "#4cc9f0", "#ff758f"];

  class MiniMqttClient {
    constructor(url, clientId, opts = {}) {
      this.url = url;
      this.clientId = clientId;
      this.username = opts.username || "";
      this.password = opts.password || "";
      this.signalingOnly = false;
      this.ws = null;
      this.connected = false;
      this.closed = false;
      this.pingTimer = null;
      this.pktId = 1;
      this.buf = new Uint8Array(0);
      this.enc = new TextEncoder();
      this.dec = new TextDecoder();
      this._topicCache = new Map();
      this.connectMs = 0;
      this.onMessage = null;
      this.onClose = null;
    }

    get bufferedAmount() {
      return this.ws ? this.ws.bufferedAmount : 0;
    }

    _encLen(n) {
      const out = [];
      do {
        let b = n % 128;
        n = Math.floor(n / 128);
        if (n > 0) b |= 0x80;
        out.push(b);
      } while (n > 0);
      return out;
    }

    _encStr(s) {
      const bytes = this.enc.encode(s);
      const out = new Uint8Array(2 + bytes.length);
      out[0] = (bytes.length >> 8) & 0xff;
      out[1] = bytes.length & 0xff;
      out.set(bytes, 2);
      return out;
    }

    _getTopicBytes(topic) {
      let cached = this._topicCache.get(topic);
      if (!cached) {
        cached = this._encStr(topic);
        this._topicCache.set(topic, cached);
      }
      return cached;
    }

    _concat(parts) {
      let total = 0;
      for (const p of parts) total += p.length;
      const out = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        out.set(p, off);
        off += p.length;
      }
      return out;
    }

    connect(timeoutMs = 5500) {
      const t0 = performance.now();
      return new Promise((resolve, reject) => {
        let settled = false;
        const done = (ok, err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (ok) {
            this.connectMs = Math.max(1, Math.round(performance.now() - t0));
            resolve();
          } else {
            this.close();
            reject(err || new Error("MQTT timeout"));
          }
        };
        const timer = setTimeout(
          () => done(false, new Error("Таймаут подключения к серверу")),
          timeoutMs,
        );

        try {
          this.ws = new WebSocket(this.url, "mqtt");
          this.ws.binaryType = "arraybuffer";
        } catch (err) {
          done(false, err);
          return;
        }

        this.ws.onopen = () => {
          let flags = 0x02;
          const payloadParts = [this._encStr(this.clientId)];
          if (this.username) {
            flags |= 0x80;
            payloadParts.push(this._encStr(this.username));
          }
          if (this.password) {
            flags |= 0x40;
            payloadParts.push(this._encStr(this.password));
          }
          const vh = new Uint8Array([
            0x00, 0x04, 0x4d, 0x51, 0x54, 0x54,
            0x04,
            flags,
            0x00, 0x3c,
          ]);
          const payload = this._concat(payloadParts);
          const rem = this._encLen(vh.length + payload.length);
          this.ws.send(
            this._concat([new Uint8Array([0x10, ...rem]), vh, payload]),
          );
        };

        this.ws.onmessage = (ev) => {
          const chunk = new Uint8Array(ev.data);
          this.buf = this._concat([this.buf, chunk]);
          this._drain(
            this.connected
              ? null
              : (ok) => {
                  if (ok) {
                    this.connected = true;
                    this.pingTimer = setInterval(() => {
                      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                        this.ws.send(new Uint8Array([0xc0, 0x00]));
                      }
                    }, 25000);
                    done(true);
                  } else {
                    done(false, new Error("Брокер отклонил подключение"));
                  }
                },
          );
        };

        this.ws.onerror = () => done(false, new Error("WebSocket error"));
        this.ws.onclose = () => {
          const wasConnected = this.connected;
          this.connected = false;
          if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
          }
          if (!settled) done(false, new Error("WebSocket closed"));
          else if (wasConnected && !this.closed && this.onClose) {
            this.onClose();
          }
        };
      });
    }

    _drain(onConnack) {
      while (this.buf.length >= 2) {
        let mult = 1,
          remLen = 0,
          pos = 1,
          b = 0;
        let complete = true;
        do {
          if (pos >= this.buf.length) {
            complete = false;
            break;
          }
          b = this.buf[pos++];
          remLen += (b & 0x7f) * mult;
          mult *= 128;
        } while ((b & 0x80) !== 0);

        if (!complete || this.buf.length < pos + remLen) break;

        const firstByte = this.buf[0];
        const pktType = firstByte >> 4;
        const flags = firstByte & 0x0f;
        const body = this.buf.subarray(pos, pos + remLen);
        this.buf = this.buf.subarray(pos + remLen);

        if (pktType === 2 && onConnack) {
          onConnack(body.length >= 2 && body[1] === 0);
        } else if (pktType === 3 && body.length >= 2) {
          const tLen = (body[0] << 8) | body[1];
          const qos = (flags >> 1) & 0x03;
          let off = 2 + tLen;
          if (qos > 0) off += 2;
          if (off <= body.length) {
            const topic = this.dec.decode(body.subarray(2, 2 + tLen));
            const text = this.dec.decode(body.subarray(off));
            if (this.onMessage) this.onMessage(topic, text);
          }
        }
      }
    }

    subscribe(topic) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const pid = this.pktId++;
      if (this.pktId > 65000) this.pktId = 1;
      const tBytes = this._getTopicBytes(topic);
      const vh = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
      const qos = new Uint8Array([0x00]);
      const rem = this._encLen(vh.length + tBytes.length + qos.length);
      this.ws.send(
        this._concat([new Uint8Array([0x82, ...rem]), vh, tBytes, qos]),
      );
    }

    publishRaw(topic, strPayload) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const tBytes = this._getTopicBytes(topic);
      const payload = this.enc.encode(strPayload);
      const rem = this._encLen(tBytes.length + payload.length);
      const out = new Uint8Array(1 + rem.length + tBytes.length + payload.length);
      out[0] = 0x30;
      out.set(rem, 1);
      out.set(tBytes, 1 + rem.length);
      out.set(payload, 1 + rem.length + tBytes.length);
      this.ws.send(out);
    }

    publish(topic, obj) {
      this.publishRaw(topic, typeof obj === "string" ? obj : JSON.stringify(obj));
    }

    close() {
      this.closed = true;
      this.connected = false;
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.ws) {
        try {
          if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(new Uint8Array([0xe0, 0x00]));
          }
          this.ws.close();
        } catch (e) {}
        this.ws = null;
      }
    }
  }

  // Резервный HTTPS/WSS-ретранслятор на порту 443 (без сигнатуры MQTT — для обхода мобильного DPI)
  class NtfyRelayClient {
    constructor(baseHttp, baseWs, clientId) {
      this.baseHttp = baseHttp;
      this.baseWs = baseWs;
      this.clientId = clientId;
      this.signalingOnly = true;
      this.connected = false;
      this.closed = false;
      this.connectMs = 0;
      this.sockets = new Map();
      this.probeWs = null;
      this.onMessage = null;
      this.onClose = null;
    }

    get bufferedAmount() {
      return 0;
    }

    _safeTopic(topic) {
      return (
        "tg_" +
        topic
          .replace("tears_gazyava/", "")
          .replace(/[^A-Za-z0-9_-]/g, "_")
          .slice(0, 58)
      );
    }

    connect(timeoutMs = 5500) {
      const t0 = performance.now();
      return new Promise((resolve, reject) => {
        let settled = false;
        const done = (ok, err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (ok) {
            this.connectMs = Math.max(1, Math.round(performance.now() - t0));
            this.connected = true;
            resolve();
          } else {
            this.close();
            reject(err || new Error("ntfy timeout"));
          }
        };
        const timer = setTimeout(
          () => done(false, new Error("ntfy timeout")),
          timeoutMs,
        );
        try {
          this.probeWs = new WebSocket(
            `${this.baseWs}/tg_p_${this.clientId}/ws`,
          );
          this.probeWs.onopen = () => {
            try {
              this.probeWs.close();
            } catch (e) {}
            this.probeWs = null;
            done(true);
          };
          this.probeWs.onerror = () => done(false, new Error("ntfy WS error"));
          this.probeWs.onclose = () => {
            if (!settled) done(false, new Error("ntfy WS closed"));
          };
        } catch (err) {
          done(false, err);
        }
      });
    }

    subscribe(topic) {
      if (this.closed || this.sockets.has(topic)) return;
      const safe = this._safeTopic(topic);
      try {
        const ws = new WebSocket(`${this.baseWs}/${safe}/ws`);
        this.sockets.set(topic, ws);
        ws.onmessage = (ev) => {
          try {
            const d = JSON.parse(ev.data);
            if (d && d.event === "message" && typeof d.message === "string") {
              if (this.onMessage) this.onMessage(topic, d.message);
            }
          } catch (e) {}
        };
        ws.onclose = () => {
          this.sockets.delete(topic);
          if (!this.closed) {
            setTimeout(() => {
              if (!this.closed && !this.sockets.has(topic)) {
                this.subscribe(topic);
              }
            }, 2500);
          }
        };
      } catch (e) {}
    }

    publishRaw(topic, strPayload) {
      if (this.closed || !this.connected) return;
      if (strPayload.length > 4096) return;
      const safe = this._safeTopic(topic);
      fetch(`${this.baseHttp}/${safe}?cache=no`, {
        method: "POST",
        body: strPayload,
      }).catch(() => {});
    }

    publish(topic, obj) {
      this.publishRaw(topic, typeof obj === "string" ? obj : JSON.stringify(obj));
    }

    close() {
      this.closed = true;
      this.connected = false;
      try {
        if (this.probeWs) this.probeWs.close();
      } catch (e) {}
      this.probeWs = null;
      for (const ws of this.sockets.values()) {
        try {
          ws.close();
        } catch (e) {}
      }
      this.sockets.clear();
    }
  }

  // Мульти-шина: подключается ко всем доступным ретрансляторам и выбирает канал с минимальным пингом
  class MultiRelayBus {
    constructor(clientId) {
      this.clientId = clientId;
      this.entries = [];
      this.topics = new Set();
      this.seen = new Map();
      this.closed = false;
      this.onMessage = null;
      this.onClose = null;
      this.onRelayAdded = null;
    }

    get connected() {
      return this.entries.some((e) => e.cli.connected);
    }

    get bufferedAmount() {
      const fast = this.getFastClient();
      return fast ? fast.bufferedAmount : 0;
    }

    get connectMs() {
      const full = this.entries.find((e) => e.cli.connected && !e.relay.signalingOnly);
      if (full) return full.cli.connectMs;
      return this.entries.length > 0 ? this.entries[0].cli.connectMs : 0;
    }

    get activeNames() {
      return this.entries
        .filter((e) => e.cli.connected)
        .map((e) => e.relay.name);
    }

    hasFullRelay() {
      return this.entries.some((e) => e.cli.connected && !e.relay.signalingOnly);
    }

    getFastClient(preferredCode = "") {
      if (preferredCode) {
        const pref = this.entries.find(
          (e) =>
            e.relay.code === preferredCode &&
            e.cli.connected &&
            !e.relay.signalingOnly,
        );
        if (pref) return pref.cli;
      }
      const full = this.entries.find(
        (e) => e.cli.connected && !e.relay.signalingOnly,
      );
      return full ? full.cli : null;
    }

    _sortEntries() {
      this.entries.sort((a, b) => {
        if (!!a.relay.signalingOnly !== !!b.relay.signalingOnly) {
          return a.relay.signalingOnly ? 1 : -1;
        }
        return (a.cli.connectMs || 9999) - (b.cli.connectMs || 9999);
      });
    }

    _attachEntry(relay, cli) {
      if (this.closed) {
        cli.close();
        return;
      }
      const entry = { relay, cli };
      this.entries.push(entry);
      this._sortEntries();
      cli.onMessage = (topic, raw) => {
        // Дедупликация только для сигнальных/голосовых сообщений (6 сек), игровые кадры идут без задержек
        const isSig =
          raw.indexOf('"_sig"') !== -1 || topic.endsWith("/voice");
        if (isSig && raw.indexOf('"r_probe"') === -1 && raw.indexOf('"r_ack"') === -1) {
          const now = performance.now();
          const key = `${topic}|${raw}`;
          const prev = this.seen.get(key);
          if (prev && now - prev < 6000) return;
          this.seen.set(key, now);
          if (this.seen.size > 160) {
            for (const [k, ts] of this.seen.entries()) {
              if (now - ts > 6500) this.seen.delete(k);
            }
          }
        }
        if (this.onMessage) this.onMessage(topic, raw, relay.code);
      };
      cli.onClose = () => {
        if (!this.closed && !this.connected && this.onClose) {
          this.onClose();
        }
      };
      for (const t of this.topics) cli.subscribe(t);
      if (this.onRelayAdded) this.onRelayAdded(entry);
    }

    connectAll(timeoutMs = 7000) {
      return new Promise((resolve, reject) => {
        let resolved = false;
        let failed = 0;
        let deferredNtfy = null;

        const finish = () => {
          if (resolved || this.closed) return;
          resolved = true;
          if (deferredNtfy) {
            clearTimeout(deferredNtfy);
            deferredNtfy = null;
          }
          resolve(this);
        };

        for (const relay of SIGNAL_RELAYS) {
          const cli =
            relay.kind === "ntfy"
              ? new NtfyRelayClient(
                  relay.baseHttp,
                  relay.baseWs,
                  `${this.clientId}_${relay.code}`,
                )
              : new MiniMqttClient(relay.url, `${this.clientId}_${relay.code}`, {
                  username: relay.username,
                  password: relay.password,
                });

          cli
            .connect(timeoutMs)
            .then(() => {
              if (this.closed) {
                cli.close();
                return;
              }
              this._attachEntry(relay, cli);
              if (!resolved) {
                if (!relay.signalingOnly) finish();
                else if (!deferredNtfy) {
                  deferredNtfy = setTimeout(finish, 500);
                }
              }
            })
            .catch(() => {
              failed++;
              if (failed === SIGNAL_RELAYS.length && !resolved) {
                if (this.entries.length > 0) finish();
                else reject(new Error("Все ретрансляторы недоступны"));
              }
            });
        }
      });
    }

    subscribe(topic) {
      this.topics.add(topic);
      for (const e of this.entries) {
        if (e.cli.connected) e.cli.subscribe(topic);
      }
    }

    publishOnCode(code, topic, obj) {
      if (this.closed) return false;
      const e = this.entries.find(
        (x) => x.relay.code === code && x.cli.connected,
      );
      if (!e) return false;
      const str = typeof obj === "string" ? obj : JSON.stringify(obj);
      e.cli.publishRaw(topic, str);
      return true;
    }

    // Сигнальные сообщения: по MQTT-брокерам (или по конкретному коду), ntfy 443 — только при необходимости
    publish(topic, obj, preferredCode = "", includeNtfy = true) {
      if (this.closed) return;
      const str = typeof obj === "string" ? obj : JSON.stringify(obj);
      if (preferredCode && this.publishOnCode(preferredCode, topic, str)) {
        return;
      }
      let sentFull = false;
      for (const e of this.entries) {
        if (!e.cli.connected) continue;
        if (e.relay.signalingOnly) continue;
        e.cli.publishRaw(topic, str);
        sentFull = true;
      }
      if (includeNtfy || !sentFull) {
        for (const e of this.entries) {
          if (e.cli.connected && e.relay.signalingOnly) {
            e.cli.publishRaw(topic, str);
          }
        }
      }
    }

    // Игровые сообщения: всегда шлём только по одному самому быстрому общему каналу (без дублей и bufferbloat)
    publishRaw(topic, strPayload, preferredCode = "", broadcastControl = false) {
      if (this.closed) return;
      const fastCli = this.getFastClient(preferredCode);
      if (fastCli) {
        fastCli.publishRaw(topic, strPayload);
        return;
      }
      if (broadcastControl) {
        for (const e of this.entries) {
          if (e.cli.connected) e.cli.publishRaw(topic, strPayload);
        }
      }
    }

    close() {
      this.closed = true;
      for (const e of this.entries) {
        try {
          e.cli.close();
        } catch (err) {}
      }
      this.entries = [];
      this.topics.clear();
      this.seen.clear();
    }
  }

  const ICON_MIC_ON =
    '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#80ed99"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8" fill="none" stroke="#e9fff2" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_MIC_OFF =
    '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#9e8f8a"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8" fill="none" stroke="#9e8f8a" stroke-width="2" stroke-linecap="round"/><path d="M4 4l16 16" stroke="#ff595e" stroke-width="2.2" stroke-linecap="round"/></svg>';

  class VoiceManager {
    constructor() {
      this.mqtt = null;
      this.roomId = "";
      this.clientId = "";
      this.topic = "";
      this.localStream = null;
      this.micEnabled = false;
      this.pttHeld = false;
      this._requestingMic = false;
      this.peers = new Map();
      this.helloTimer = null;
      this.meterCtx = null;
      this.meterAnalyser = null;
      this.meterTimer = null;

      this.appMuted = false;
      const saved = this._loadSettings();
      this.volume = saved.volume;
      this.pttMode = saved.pttMode;
    }

    setAppMuted(isMuted) {
      this.appMuted = !!isMuted;
      this._applyLocalTrackState();
      this._applyRemoteVolume();
      if (!this.appMuted) this.resumePlayback();
    }

    _loadSettings() {
      try {
        const raw = JSON.parse(
          localStorage.getItem("tears_dungeon_voice") || "{}",
        );
        const vol = Number.isFinite(Number(raw.volume))
          ? clamp(Math.round(Number(raw.volume)), 0, 100)
          : 100;
        return {
          volume: vol,
          pttMode: !!raw.pttMode,
        };
      } catch (e) {
        return { volume: 100, pttMode: false };
      }
    }

    _saveSettings() {
      try {
        localStorage.setItem(
          "tears_dungeon_voice",
          JSON.stringify({
            volume: this.volume,
            pttMode: this.pttMode,
          }),
        );
      } catch (e) {}
    }

    isTransmitting() {
      if (!this.localStream || this.appMuted) return false;
      return this.pttMode ? this.pttHeld : this.micEnabled;
    }

    _applyLocalTrackState() {
      if (!this.localStream) return;
      const active = this.isTransmitting();
      this.localStream.getAudioTracks().forEach((tr) => {
        tr.enabled = active;
      });
    }

    _applyRemoteVolume() {
      const vol = this.appMuted ? 0 : clamp(this.volume / 100, 0, 1);
      for (const entry of this.peers.values()) {
        if (entry.audioEl) {
          entry.audioEl.muted = this.appMuted;
          entry.audioEl.volume = vol;
        }
      }
      const rack = document.getElementById("voice-audio-rack");
      if (rack) {
        rack.querySelectorAll("audio").forEach((a) => {
          a.muted = this.appMuted;
          a.volume = vol;
        });
      }
    }

    setVolume(pct) {
      const val = clamp(Math.round(Number(pct) || 0), 0, 100);
      this.volume = val;
      this._saveSettings();
      this._applyRemoteVolume();
      this.syncSettingsUI();
    }

    setPttMode(enabled) {
      const next = !!enabled;
      if (this.pttMode === next) {
        this.syncSettingsUI();
        return;
      }
      this.pttMode = next;
      this.pttHeld = false;
      this.micEnabled = false;
      this._saveSettings();
      this._applyLocalTrackState();
      this._updateUI();
    }

    resetSettings() {
      this.volume = 100;
      this.pttMode = false;
      this.pttHeld = false;
      this.micEnabled = false;
      this._saveSettings();
      this._applyRemoteVolume();
      this._applyLocalTrackState();
      this._updateUI();
    }

    syncSettingsUI() {
      const pttKey = formatKeyCode(keybinds.ptt);
      const optVol = document.getElementById("opt-voice-volume");
      const optVolVal = document.getElementById("opt-voice-volume-val");
      const optPtt = document.getElementById("opt-voice-ptt");
      const optPttLbl = document.getElementById("opt-voice-ptt-label");
      const mpVol = document.getElementById("mp-voice-volume");
      const mpVolVal = document.getElementById("mp-voice-volume-val");
      const mpPtt = document.getElementById("mp-voice-ptt");
      const mpPttLbl = document.getElementById("mp-voice-ptt-label");

      if (optVol && Number(optVol.value) !== this.volume) {
        optVol.value = String(this.volume);
      }
      if (optVolVal) optVolVal.textContent = `${this.volume}%`;
      if (optPtt) optPtt.checked = this.pttMode;
      if (optPttLbl) {
        optPttLbl.textContent = `Режим Push-to-Talk (удерживать [${pttKey}])`;
      }

      if (mpVol && Number(mpVol.value) !== this.volume) {
        mpVol.value = String(this.volume);
      }
      if (mpVolVal) mpVolVal.textContent = `${this.volume}%`;
      if (mpPtt) mpPtt.checked = this.pttMode;
      if (mpPttLbl) mpPttLbl.textContent = `PTT [${pttKey}]`;
    }

    joinRoom(mqtt, roomId, clientId) {
      this.leave();
      if (!mqtt || !roomId || !clientId) return;
      this.mqtt = mqtt;
      this.roomId = roomId;
      this.clientId = clientId;
      this.topic = `tears_gazyava/${roomId}/voice`;
      this.mqtt.subscribe(this.topic);
      this._updateUI();
      this._send({ type: "v_hello" });
      this.helloTimer = setTimeout(() => {
        if (this.mqtt && this.mqtt.connected && this.topic) {
          this._send({ type: "v_hello" });
        }
      }, 900);
    }

    leave() {
      if (this.helloTimer) {
        clearTimeout(this.helloTimer);
        this.helloTimer = null;
      }
      if (this.meterTimer) {
        clearInterval(this.meterTimer);
        this.meterTimer = null;
      }
      if (this.meterCtx) {
        try {
          this.meterCtx.close();
        } catch (e) {}
        this.meterCtx = null;
        this.meterAnalyser = null;
      }
      if (this.mqtt && this.mqtt.connected && this.topic && this.clientId) {
        try {
          this._send({ type: "v_leave" });
        } catch (e) {}
      }
      for (const peerId of Array.from(this.peers.keys())) {
        this.removePeer(peerId);
      }
      this.peers.clear();
      if (this.localStream) {
        try {
          this.localStream.getTracks().forEach((tr) => tr.stop());
        } catch (e) {}
        this.localStream = null;
      }
      this.micEnabled = false;
      this.pttHeld = false;
      this._requestingMic = false;
      this.mqtt = null;
      this.roomId = "";
      this.clientId = "";
      this.topic = "";
      const rack = document.getElementById("voice-audio-rack");
      if (rack) rack.innerHTML = "";
      this._updateUI();
    }

    _send(payload) {
      if (!this.mqtt || !this.mqtt.connected || !this.topic) return;
      this.mqtt.publish(this.topic, { ...payload, from: this.clientId });
    }

    resumePlayback() {
      const rack = document.getElementById("voice-audio-rack");
      if (!rack) return;
      const vol = clamp(this.volume / 100, 0, 1);
      rack.querySelectorAll("audio").forEach((a) => {
        a.volume = vol;
        a.play?.().catch(() => {});
      });
    }

    _updateUI() {
      const inRoom = !!this.topic;
      const transmitting = this.isTransmitting();
      const pttStandby = this.pttMode && !!this.localStream && !this.pttHeld;
      const pttKey = formatKeyCode(keybinds.ptt);

      const hudBtn = document.getElementById("btn-voice");
      const lobbyBtn = document.getElementById("btn-mp-voice");
      if (hudBtn) {
        hudBtn.classList.toggle("hidden", !inRoom);
        hudBtn.classList.toggle("voice-on", transmitting);
        hudBtn.classList.toggle("voice-ptt-standby", pttStandby);
        if (!transmitting) hudBtn.classList.remove("voice-speaking");
        hudBtn.innerHTML = transmitting ? ICON_MIC_ON : ICON_MIC_OFF;
        hudBtn.removeAttribute("title");
        if (this.pttMode) {
          hudBtn.dataset.tip = transmitting
            ? `Push-to-Talk [${pttKey}]: передача`
            : this.localStream
              ? `Push-to-Talk: удерживай [${pttKey}] (или эту кнопку), чтобы говорить`
              : `Push-to-Talk [${pttKey}]: нажми чтобы разрешить микрофон`;
        } else {
          hudBtn.dataset.tip = transmitting
            ? "Голосовой чат: ВКЛ (нажми чтобы выключить микрофон)"
            : "Голосовой чат: ВЫКЛ (нажми чтобы включить микрофон)";
        }
      }
      if (lobbyBtn) {
        lobbyBtn.classList.toggle("voice-on", transmitting);
        if (this.pttMode) {
          lobbyBtn.textContent = transmitting
            ? `Передача [${pttKey}]`
            : this.localStream
              ? `PTT [${pttKey}]: удерживайте`
              : `Микрофон (PTT [${pttKey}])`;
        } else {
          lobbyBtn.textContent = transmitting
            ? "Микрофон: вкл."
            : "Микрофон: выкл.";
        }
      }
      this.syncSettingsUI();
    }

    _startSpeakingMeter() {
      if (!this.localStream || this.meterTimer) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.meterCtx = new AC();
        const src = this.meterCtx.createMediaStreamSource(this.localStream);
        this.meterAnalyser = this.meterCtx.createAnalyser();
        this.meterAnalyser.fftSize = 256;
        src.connect(this.meterAnalyser);
        const data = new Uint8Array(this.meterAnalyser.frequencyBinCount);
        this.meterTimer = setInterval(() => {
          const btn = document.getElementById("btn-voice");
          if (!btn || !this.isTransmitting() || !this.meterAnalyser) {
            btn?.classList.remove("voice-speaking");
            return;
          }
          this.meterAnalyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const v = Math.abs(data[i] - 128);
            if (v > peak) peak = v;
          }
          btn.classList.toggle("voice-speaking", peak > 10);
        }, 120);
      } catch (e) {}
    }

    async ensureLocalStream(enableImmediately = true) {
      if (this.localStream) return true;
      if (this._requestingMic || !this.topic) return false;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        net.setStatus(
          "Микрофон недоступен в этом браузере (нужен HTTPS).",
          true,
        );
        if (window.game && gameState === STATE.PLAYING) {
          window.game.addFloatText(
            window.game.getLocalPlayer().x,
            window.game.getLocalPlayer().y - 34,
            "МИКРОФОН НЕДОСТУПЕН",
            "#ff595e",
            "voice",
          );
        }
        return false;
      }

      this._requestingMic = true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        if (!this.topic) {
          stream.getTracks().forEach((tr) => tr.stop());
          return false;
        }
        this.localStream = stream;
        this.micEnabled = !this.pttMode && !!enableImmediately;
        this._applyLocalTrackState();
        this._startSpeakingMeter();
        this._updateUI();

        const track = this.localStream.getAudioTracks()[0];
        for (const [peerId, entry] of this.peers.entries()) {
          if (track && entry.pc) {
            try {
              const sender = entry.pc
                .getSenders()
                .find((s) => s.track && s.track.kind === "audio");
              if (sender) {
                await sender.replaceTrack(track);
              } else {
                const trans = entry.pc
                  .getTransceivers()
                  .find(
                    (tr) =>
                      tr.receiver &&
                      tr.receiver.track &&
                      tr.receiver.track.kind === "audio",
                  );
                if (trans) {
                  trans.direction = "sendrecv";
                  await trans.sender.replaceTrack(track);
                } else {
                  entry.pc.addTrack(track, this.localStream);
                }
              }
              await this._makeOffer(peerId, entry);
            } catch (e) {}
          }
        }
        this._send({ type: "v_hello" });
        return true;
      } catch (err) {
        this.micEnabled = false;
        this.pttHeld = false;
        this._updateUI();
        net.setStatus("Нет доступа к микрофону (разреши в браузере).", true);
        if (window.game && gameState === STATE.PLAYING) {
          window.game.addFloatText(
            window.game.getLocalPlayer().x,
            window.game.getLocalPlayer().y - 34,
            "НЕТ ДОСТУПА К МИКРОФОНУ",
            "#ff595e",
            "voice",
          );
        }
        return false;
      } finally {
        this._requestingMic = false;
      }
    }

    setPttHeld(held) {
      if (!this.pttMode || !this.topic) {
        if (!held && this.pttHeld) {
          this.pttHeld = false;
          this._applyLocalTrackState();
          this._updateUI();
        }
        return;
      }
      if (held) {
        if (this.pttHeld) return;
        this.resumePlayback();
        this.pttHeld = true;
        if (!this.localStream) {
          this.ensureLocalStream(false);
        } else {
          this._applyLocalTrackState();
        }
        this._updateUI();
      } else {
        if (!this.pttHeld) return;
        this.pttHeld = false;
        this._applyLocalTrackState();
        this._updateUI();
      }
    }

    async toggleMic() {
      this.resumePlayback();
      if (!this.topic) return;

      if (this.pttMode) {
        const pttKey = formatKeyCode(keybinds.ptt);
        if (!this.localStream) {
          const ok = await this.ensureLocalStream(false);
          if (ok && window.game && gameState === STATE.PLAYING) {
            window.game.addFloatText(
              window.game.getLocalPlayer().x,
              window.game.getLocalPlayer().y - 34,
              `PTT ГОТОВ: УДЕРЖИВАЙ [${pttKey}]`,
              "#ffd166",
              "voice",
            );
          }
        } else if (window.game && gameState === STATE.PLAYING) {
          window.game.addFloatText(
            window.game.getLocalPlayer().x,
            window.game.getLocalPlayer().y - 34,
            `РЕЖИМ PTT: УДЕРЖИВАЙ [${pttKey}]`,
            "#ffd166",
            "voice",
          );
        }
        return;
      }

      if (!this.localStream) {
        const ok = await this.ensureLocalStream(true);
        if (ok && window.game && gameState === STATE.PLAYING) {
          window.game.addFloatText(
            window.game.getLocalPlayer().x,
            window.game.getLocalPlayer().y - 34,
            "МИКРОФОН ВКЛ",
            "#80ed99",
            "voice",
          );
        }
        return;
      }

      this.micEnabled = !this.micEnabled;
      this._applyLocalTrackState();
      this._updateUI();
      if (window.game && gameState === STATE.PLAYING) {
        window.game.addFloatText(
          window.game.getLocalPlayer().x,
          window.game.getLocalPlayer().y - 34,
          this.micEnabled ? "МИКРОФОН ВКЛ" : "МИКРОФОН ВЫКЛ",
          this.micEnabled ? "#80ed99" : "#ff595e",
          "voice",
        );
      }
    }

    _ensurePeer(peerId) {
      if (this.peers.has(peerId)) return this.peers.get(peerId);
      if (typeof RTCPeerConnection === "undefined") return null;

      const pc = new RTCPeerConnection(refreshIceConfig());
      const entry = {
        pc,
        remoteDescSet: false,
        iceQueue: [],
        audioEl: null,
      };
      this.peers.set(peerId, entry);

      if (this.localStream) {
        const track = this.localStream.getAudioTracks()[0];
        if (track) pc.addTrack(track, this.localStream);
      } else {
        try {
          pc.addTransceiver("audio", { direction: "recvonly" });
        } catch (e) {}
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          this._send({
            type: "v_ice",
            to: peerId,
            candidate: ev.candidate,
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream =
          (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
        let audio = entry.audioEl;
        if (!audio) {
          audio = document.createElement("audio");
          audio.autoplay = true;
          audio.playsInline = true;
          audio.volume = clamp(this.volume / 100, 0, 1);
          const rack = document.getElementById("voice-audio-rack");
          if (rack) rack.appendChild(audio);
          entry.audioEl = audio;
        }
        audio.volume = clamp(this.volume / 100, 0, 1);
        audio.srcObject = stream;
        audio.play?.().catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          this.removePeer(peerId);
        }
      };

      return entry;
    }

    async _makeOffer(peerId, entry) {
      if (!entry || !entry.pc) return;
      try {
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        this._send({
          type: "v_offer",
          to: peerId,
          sdp: entry.pc.localDescription,
        });
      } catch (e) {}
    }

    removePeer(peerId) {
      const entry = this.peers.get(peerId);
      if (!entry) return;
      try {
        if (entry.pc) entry.pc.close();
      } catch (e) {}
      if (entry.audioEl) {
        try {
          entry.audioEl.srcObject = null;
          entry.audioEl.remove();
        } catch (e) {}
      }
      this.peers.delete(peerId);
    }

    async onSignal(raw) {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch (e) {
        return;
      }
      if (!msg || !msg.from || msg.from === this.clientId) return;
      if (msg.to && msg.to !== this.clientId) return;

      const peerId = msg.from;

      if (msg.type === "v_leave") {
        this.removePeer(peerId);
        return;
      }

      if (msg.type === "v_hello") {
        const entry = this._ensurePeer(peerId);
        if (!entry) return;
        if (this.clientId < peerId) {
          await this._makeOffer(peerId, entry);
        } else {
          this._send({ type: "v_ack", to: peerId });
        }
        return;
      }

      if (msg.type === "v_ack") {
        const entry = this._ensurePeer(peerId);
        if (entry && entry.pc.signalingState === "stable") {
          await this._makeOffer(peerId, entry);
        }
        return;
      }

      if (msg.type === "v_offer" && msg.sdp) {
        const entry = this._ensurePeer(peerId);
        if (!entry || !entry.pc) return;
        try {
          const polite = this.clientId > peerId;
          if (entry.pc.signalingState !== "stable") {
            if (!polite) return;
            await entry.pc.setLocalDescription({ type: "rollback" });
          }
          await entry.pc.setRemoteDescription(
            new RTCSessionDescription(msg.sdp),
          );
          entry.remoteDescSet = true;
          while (entry.iceQueue.length > 0) {
            const c = entry.iceQueue.shift();
            entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          if (this.localStream) {
            const track = this.localStream.getAudioTracks()[0];
            if (track) {
              const hasAudioSender = entry.pc
                .getSenders()
                .some((s) => s.track && s.track.kind === "audio");
              if (!hasAudioSender) {
                const trans = entry.pc
                  .getTransceivers()
                  .find(
                    (tr) =>
                      tr.receiver &&
                      tr.receiver.track &&
                      tr.receiver.track.kind === "audio",
                  );
                if (trans) {
                  trans.direction = "sendrecv";
                  await trans.sender.replaceTrack(track);
                } else {
                  entry.pc.addTrack(track, this.localStream);
                }
              }
            }
          }
          const ans = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(ans);
          this._send({
            type: "v_answer",
            to: peerId,
            sdp: entry.pc.localDescription,
          });
        } catch (e) {}
        return;
      }

      if (msg.type === "v_answer" && msg.sdp) {
        const entry = this.peers.get(peerId);
        if (!entry || !entry.pc) return;
        try {
          if (entry.pc.signalingState === "have-local-offer") {
            await entry.pc.setRemoteDescription(
              new RTCSessionDescription(msg.sdp),
            );
            entry.remoteDescSet = true;
            while (entry.iceQueue.length > 0) {
              const c = entry.iceQueue.shift();
              entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
          }
        } catch (e) {}
        return;
      }

      if (msg.type === "v_ice" && msg.candidate) {
        const entry = this.peers.get(peerId);
        if (!entry || !entry.pc) return;
        if (entry.remoteDescSet) {
          entry.pc
            .addIceCandidate(new RTCIceCandidate(msg.candidate))
            .catch(() => {});
        } else {
          entry.iceQueue.push(msg.candidate);
        }
      }
    }
  }

  const voice = new VoiceManager();

  class NetManager {
    constructor() {
      this.mqtt = null;
      this.broker = null;
      this.clientId = "";
      this.topicHost = "";
      this.topicSelf = "";
      this.conn = null;
      this.conns = new Map();
      this.pc = null;
      this.clientDc = null;
      this.clientDcOpen = false;
      this.clientDcFast = null;
      this.clientDcFastOpen = false;
      this.clientIceMode = "";
      this.clientRelayCode = "";
      this.clientRelayRtt = Infinity;
      this.clientRelayRtts = new Map();
      this.clientHasMqttHost = false;
      this.clientOfferId = 0;
      this.relayReprobeTimeout = null;
      this.relayProbeTimer = 0;
      this.clientWebRtcFallbackTimer = null;
      this.clientJoined = false;
      this.clientRemoteDescSet = false;
      this.clientIceQueue = [];
      this.joinRetryTimer = null;
      this.sessionGen = 0;
      this.role = "none";
      this.mySlot = 0;
      this.roomId = "";
      this.sendTimer = 0;
      this.inputSeq = 0;
      this.pendingRoll = false;
      this.lastInputSent = null;
      this.lastInputSendTs = 0;
      this.lastSyncReqTs = 0;
      this.pingMs = 0;
      this.pingSamples = [];
      this.pingTimer = 0;
      this.connectTimeout = null;
      this.lobbyPlayers = [];
      this.lobbyHostReady = false;
      this.rematchPlayers = [];
      this.rematch = { hostReady: false, hostCharId: "alchemist" };
      this.victoryMode = "ngplus";
      this.victoryPlayers = [];
      this.pauseStartTs = 0;
      this.pausedBy = "";

      window.addEventListener("beforeunload", () => {
        if (this.role === "client" && this.mqtt && this.mqtt.connected && this.topicHost) {
          this.mqtt.publish(this.topicHost, { _sig: "leave", from: this.clientId });
        } else if (this.role === "host" && this.mqtt && this.mqtt.connected) {
          for (const entry of this.conns.values()) {
            if (entry.clientTopic) {
              this.mqtt.publish(entry.clientTopic, { _sig: "host_closed" });
            }
          }
        }
      });
    }

    setStatus(text, isErr = false) {
      const el = document.getElementById("mp-status");
      if (!el) return;
      el.textContent = text;
      el.style.color = isErr ? "#ff6b6b" : "#80ed99";
    }

    log(tag, ...args) {
      const ts = new Date().toISOString().slice(11, 23);
      console.log(
        `%c[NET ${ts}] ${tag}`,
        "color:#4cc9f0;font-weight:bold",
        ...args,
      );
    }

    queueRoll() {
      this.pendingRoll = true;
    }

    requestFullSync() {
      if (this.role !== "client") return;
      const now = performance.now();
      if (now - this.lastSyncReqTs < 250) return;
      this.lastSyncReqTs = now;
      this._clientSend({ type: "need_sync" }, false, false);
    }

    sendPause(paused, by = "Хост") {
      if (this.role !== "host") return;
      this.broadcast({ type: "pause_sync", paused: !!paused, by });
    }

    requestPause() {
      // Ставить игру на паузу в онлайне может только хост
    }

    sendLevelUpStatus(waiting) {
      if (this.role !== "host") return;
      this.broadcast({
        type: "levelup_status",
        waiting: waiting || [],
      });
    }

    _inspectIceType(pc, cb) {
      if (!pc || typeof pc.getStats !== "function") return;
      pc.getStats()
        .then((stats) => {
          let activePair = null;
          stats.forEach((r) => {
            if (r.type === "transport" && r.selectedCandidatePairId) {
              activePair = stats.get(r.selectedCandidatePairId);
            }
          });
          if (!activePair) {
            stats.forEach((r) => {
              if (r.type === "candidate-pair" && r.state === "succeeded" && (r.nominated || !activePair)) {
                activePair = r;
              }
            });
          }
          if (!activePair) return;
          const loc = stats.get(activePair.localCandidateId);
          const rem = stats.get(activePair.remoteCandidateId);
          const isTurn =
            (loc && loc.candidateType === "relay") ||
            (rem && rem.candidateType === "relay");
          cb(isTurn ? "TURN" : "P2P");
        })
        .catch(() => {});
    }

    getTransportTag() {
      if (this.role === "client") {
        if (this.clientDcFastOpen || this.clientDcOpen) {
          return this.clientIceMode || "P2P";
        }
        return "Relay";
      }
      if (this.role === "host" && this.conns.size > 0) {
        let hasTurn = false;
        for (const e of this.conns.values()) {
          if (!e.dcFastOpen && !e.dcOpen) return "Relay";
          if (e.iceMode === "TURN") hasTurn = true;
        }
        return hasTurn ? "TURN" : "P2P";
      }
      return "";
    }

    isConnected() {
      if (this.role === "host") return this.conns.size > 0;
      if (this.role === "client") return !!(this.conn && this.conn.open);
      return false;
    }

    getInput(slot) {
      return (
        this.conns.get(slot)?.input || {
          mx: 0,
          my: 0,
          sx: 0,
          sy: 0,
          roll: false,
        }
      );
    }

    _hostSendRaw(entry, jsonStr, mqttStr, fast = false, checkBuffer = false) {
      if (!entry || entry.closed) return;
      if (fast && entry.dcFastOpen && entry.dcFast && entry.dcFast.readyState === "open") {
        if (checkBuffer && entry.dcFast.bufferedAmount > 16384) return;
        try {
          entry.dcFast.send(jsonStr);
          return;
        } catch (e) {
          entry.dcFastOpen = false;
        }
      }
      if (entry.dcOpen && entry.dc && entry.dc.readyState === "open") {
        if (checkBuffer && entry.dc.bufferedAmount > 16384) return;
        try {
          entry.dc.send(jsonStr);
          return;
        } catch (e) {
          entry.dcOpen = false;
        }
      }
      if (this.mqtt && this.mqtt.connected && entry.clientTopic) {
        if (checkBuffer && this.mqtt.bufferedAmount > 8192) return;
        this.mqtt.publishRaw(
          entry.clientTopic,
          mqttStr || `{"_app":${jsonStr}}`,
          entry.relayCode || "",
          !fast,
        );
      }
    }

    _hostSendToEntry(entry, payload, checkBuffer = false, fast = false) {
      if (!entry || entry.closed) return;
      const jsonStr = JSON.stringify(payload);
      this._hostSendRaw(entry, jsonStr, null, fast, checkBuffer);
    }

    _clientSend(payload, checkBuffer = false, fast = false) {
      const jsonStr = JSON.stringify(payload);
      if (fast && this.clientDcFastOpen && this.clientDcFast && this.clientDcFast.readyState === "open") {
        if (checkBuffer && this.clientDcFast.bufferedAmount > 16384) return;
        try {
          this.clientDcFast.send(jsonStr);
          return;
        } catch (e) {
          this.clientDcFastOpen = false;
        }
      }
      if (this.clientDcOpen && this.clientDc && this.clientDc.readyState === "open") {
        if (checkBuffer && this.clientDc.bufferedAmount > 16384) return;
        try {
          this.clientDc.send(jsonStr);
          return;
        } catch (e) {
          this.clientDcOpen = false;
        }
      }
      if (this.mqtt && this.mqtt.connected && this.topicHost) {
        if (checkBuffer && this.mqtt.bufferedAmount > 8192) return;
        this.mqtt.publishRaw(
          this.topicHost,
          `{"from":"${this.clientId}","_app":${jsonStr}}`,
          this.clientRelayCode || "",
          !fast,
        );
      }
    }

    broadcast(payload, checkBuffer = false, fast = false) {
      if (this.role !== "host") return;
      const jsonStr = JSON.stringify(payload);
      const mqttStr = `{"_app":${jsonStr}}`;
      for (const entry of this.conns.values()) {
        this._hostSendRaw(entry, jsonStr, mqttStr, fast, checkBuffer);
      }
    }

    sendToSlot(slot, payload, fast = false) {
      const entry = this.conns.get(slot);
      if (entry) this._hostSendToEntry(entry, payload, false, fast);
    }

    _closeHostEntry(slot) {
      const entry = this.conns.get(slot);
      if (!entry) return;
      entry.closed = true;
      entry.dcOpen = false;
      entry.dcFastOpen = false;
      try {
        if (entry.dcFast) entry.dcFast.close();
      } catch (e) {}
      try {
        if (entry.dc) entry.dc.close();
      } catch (e) {}
      try {
        if (entry.pc) entry.pc.close();
      } catch (e) {}
    }

    disconnect() {
      this.sessionGen++;
      voice.leave();
      if (this.connectTimeout) {
        clearTimeout(this.connectTimeout);
        this.connectTimeout = null;
      }
      if (this.joinRetryTimer) {
        clearInterval(this.joinRetryTimer);
        this.joinRetryTimer = null;
      }
      if (this.clientWebRtcFallbackTimer) {
        clearTimeout(this.clientWebRtcFallbackTimer);
        this.clientWebRtcFallbackTimer = null;
      }
      if (this.relayReprobeTimeout) {
        clearTimeout(this.relayReprobeTimeout);
        this.relayReprobeTimeout = null;
      }

      if (this.role === "client" && this.mqtt && this.mqtt.connected && this.topicHost) {
        try {
          this.mqtt.publish(this.topicHost, { _sig: "leave", from: this.clientId });
        } catch (e) {}
      } else if (this.role === "host" && this.mqtt && this.mqtt.connected) {
        for (const entry of this.conns.values()) {
          if (entry.clientTopic) {
            try {
              this.mqtt.publish(entry.clientTopic, { _sig: "host_closed" });
            } catch (e) {}
          }
        }
      }

      for (const slot of Array.from(this.conns.keys())) {
        this._closeHostEntry(slot);
      }
      this.conns.clear();

      try {
        if (this.clientDcFast) this.clientDcFast.close();
      } catch (e) {}
      try {
        if (this.clientDc) this.clientDc.close();
      } catch (e) {}
      try {
        if (this.pc) this.pc.close();
      } catch (e) {}
      if (this.mqtt) {
        try {
          this.mqtt.close();
        } catch (e) {}
      }

      this.mqtt = null;
      this.broker = null;
      this.conn = null;
      this.pc = null;
      this.clientDc = null;
      this.clientDcOpen = false;
      this.clientDcFast = null;
      this.clientDcFastOpen = false;
      this.clientIceMode = "";
      this.clientRelayCode = "";
      this.clientRelayRtt = Infinity;
      this.clientRelayRtts.clear();
      this.clientHasMqttHost = false;
      this.clientOfferId = 0;
      this.relayProbeTimer = 0;
      this.clientJoined = false;
      this.clientRemoteDescSet = false;
      this.clientIceQueue = [];
      this.topicHost = "";
      this.topicSelf = "";
      this.role = "none";
      this.mySlot = 0;
      this.roomId = "";
      this.inputSeq = 0;
      this.pendingRoll = false;
      this.lastInputSent = null;
      this.pingMs = 0;
      this.pingSamples = [];
      this.lobbyPlayers = [];
      this.lobbyHostReady = false;
      this.rematchPlayers = [];
      this.victoryPlayers = [];
      this.victoryMode = "ngplus";
      this.pauseStartTs = 0;
      this.pausedBy = "";

      document.getElementById("mp-host-box")?.classList.remove("hidden");
      document.getElementById("btn-mp-host")?.classList.remove("hidden");
      document.getElementById("mp-code-row")?.classList.add("hidden");
      document.getElementById("btn-mp-copy")?.classList.add("hidden");
      document.getElementById("mp-lobby-wrap")?.classList.add("hidden");
      document.getElementById("mp-join-box")?.classList.remove("hidden");
      document.getElementById("client-pause-screen")?.classList.add("hidden");
      document.getElementById("btn-pause")?.classList.remove("hidden");
      const hostTitle = document.getElementById("mp-host-title");
      if (hostTitle) hostTitle.textContent = "Новая комната";
      const subEl = document.getElementById("mp-subtitle");
      if (subEl) {
        subEl.textContent = "До 4 игроков";
      }
      const closeBtn = document.getElementById("btn-mp-close");
      if (closeBtn) {
        closeBtn.textContent = "Покинуть комнату";
        closeBtn.classList.add("hidden");
      }
      const codeEl = document.getElementById("mp-room-code");
      if (codeEl) codeEl.textContent = "";
      const stEl = document.getElementById("mp-status");
      if (stEl) stEl.textContent = "";
    }

    async hostRoom() {
      this.disconnect();
      const myGen = this.sessionGen;
      this.role = "host";
      this.mySlot = 0;
      this.clientId = "h" + Math.random().toString(36).slice(2, 11);
      this.setStatus("Подключение к сети...");

      refreshIceConfig();
      const bus = new MultiRelayBus(this.clientId);
      try {
        await bus.connectAll(7500);
      } catch (err) {
        if (this.sessionGen === myGen) {
          this.role = "none";
          this.setStatus(
            "Не удалось подключиться ни к одному серверу. Проверь интернет.",
            true,
          );
        }
        return;
      }

      if (this.sessionGen !== myGen) {
        bus.close();
        return;
      }

      this.mqtt = bus;
      this.broker = { name: bus.activeNames.join(" + ") };
      this.roomId = `ASH-${randInt(1000, 9999)}`;
      this.topicHost = `tears_gazyava/${this.roomId}/to_host`;

      bus.onMessage = (topic, raw, relayCode) => {
        if (topic === voice.topic) {
          voice.onSignal(raw);
          return;
        }
        this._onHostMqtt(raw, relayCode);
      };
      bus.onClose = () => {
        if (this.sessionGen !== myGen) return;
        this.log("HOST", "Все сигнальные серверы отключились");
        if (gameState === STATE.MENU) {
          this.setStatus("Потеряна связь с сервером лобби. Пересоздай комнату.", true);
        }
      };
      bus.onRelayAdded = () => {
        if (this.sessionGen !== myGen) return;
        this.broker = { name: bus.activeNames.join(" + ") };
        if (gameState === STATE.MENU && this.conns.size === 0) {
          this.setStatus(`Комната открыта (${this.broker.name})`);
        }
      };

      bus.subscribe(this.topicHost);
      voice.joinRoom(bus, this.roomId, this.clientId);
      this.log(
        "HOST",
        "Комната открыта:",
        this.roomId,
        "каналы:",
        this.broker.name,
        `(${bus.connectMs}ms)`,
      );

      document.getElementById("mp-room-code").textContent = this.roomId;
      document.getElementById("btn-mp-host")?.classList.add("hidden");
      document.getElementById("mp-code-row")?.classList.remove("hidden");
      document.getElementById("btn-mp-copy")?.classList.remove("hidden");
      document.getElementById("mp-lobby-wrap")?.classList.remove("hidden");
      document.getElementById("mp-join-box")?.classList.add("hidden");
      const hostTitle = document.getElementById("mp-host-title");
      if (hostTitle) hostTitle.textContent = "Код комнаты";
      const subEl = document.getElementById("mp-subtitle");
      if (subEl) subEl.textContent = "Отправьте код друзьям для подключения";
      const closeBtn = document.getElementById("btn-mp-close");
      if (closeBtn) {
        closeBtn.textContent = "Закрыть комнату";
        closeBtn.classList.remove("hidden");
      }
      this.lobbyHostReady = false;
      this.syncLobby();
      this.setStatus(
        `Комната открыта (${this.broker.name}, ${bus.connectMs} мс)`,
      );
    }

    _attachHostPc(slot, entry, offerId = 0) {
      if (typeof RTCPeerConnection === "undefined") {
        entry.pc = null;
        return;
      }
      if (entry.pc) {
        try {
          entry.pc.close();
        } catch (e) {}
      }
      entry.dc = null;
      entry.dcOpen = false;
      entry.dcFast = null;
      entry.dcFastOpen = false;
      entry.remoteDescSet = false;
      // Сохраняем ранние ICE-кандидаты, успевшие прийти по более быстрому каналу раньше offer
      entry.iceQueue = (entry.iceQueue || []).filter(
        (item) => !item.oid || !offerId || item.oid === offerId,
      );

      // Хост всегда остаётся в режиме "all" (P2P + TURN), даже если клиент делает retry через TURN
      const pc = new RTCPeerConnection(refreshIceConfig(false));
      entry.pc = pc;
      const myOid = offerId;

      pc.onicecandidate = (ev) => {
        if (entry.pc !== pc || entry.closed) return;
        if (ev.candidate && this.mqtt && this.mqtt.connected) {
          const needNtfy = !this.mqtt.hasFullRelay() || !entry.hasMqttPeer;
          this.mqtt.publish(
            entry.clientTopic,
            { _sig: "ice", oid: myOid, candidate: ev.candidate },
            "",
            needNtfy,
          );
        }
      };
      pc.ondatachannel = (ev) => {
        if (entry.pc !== pc) return;
        const dc = ev.channel;
        const isFast = dc.label === "fast";
        if (isFast) entry.dcFast = dc;
        else entry.dc = dc;

        dc.onopen = () => {
          if (entry.pc !== pc) return;
          if (isFast) entry.dcFastOpen = true;
          else entry.dcOpen = true;
          this._inspectIceType(pc, (mode) => {
            if (entry.pc === pc) entry.iceMode = mode;
          });
          this.log(
            `HOST-P${slot + 1}`,
            `WebRTC ${dc.label} канал открыт!`,
          );
        };
        dc.onclose = () => {
          if (entry.pc !== pc) return;
          if (isFast) entry.dcFastOpen = false;
          else entry.dcOpen = false;
        };
        dc.onmessage = (mev) => {
          entry.lastSeen = performance.now();
          try {
            this.onHostData(slot, JSON.parse(mev.data));
          } catch (e) {}
        };
      };
    }

    _findSlotByPeer(peerId) {
      for (const [slot, entry] of this.conns.entries()) {
        if (entry.peerId === peerId) return slot;
      }
      return -1;
    }

    async _onHostMqtt(raw, relayCode = "") {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch (e) {
        return;
      }
      if (!msg || !msg.from) return;

      const fromId = msg.from;
      const clientTopic = `tears_gazyava/${this.roomId}/to_client/${fromId}`;
      let slot = this._findSlotByPeer(fromId);

      if (msg._sig === "join") {
        if (slot !== -1) {
          const existing = this.conns.get(slot);
          existing.lastSeen = performance.now();
          if (
            !existing.relayLocked &&
            relayCode &&
            (relayCode !== "N" || !existing.relayCode)
          ) {
            existing.relayCode = relayCode;
          }
          existing.lastStaticSig = "";
          this.mqtt?.publish(clientTopic, { _sig: "joined", slot });
          this.sendToSlot(slot, { type: "welcome", slot });
          this.syncLobby();
          return;
        }
        if (gameState !== STATE.MENU) {
          this.mqtt?.publish(clientTopic, {
            _app: { type: "rejected", reason: "Забег уже идёт!" },
          });
          return;
        }
        let freeSlot = -1;
        for (let s = 1; s < MAX_PLAYERS; s++) {
          if (!this.conns.has(s)) {
            freeSlot = s;
            break;
          }
        }
        if (freeSlot === -1) {
          this.mqtt?.publish(clientTopic, {
            _app: { type: "rejected", reason: "Комната заполнена (4/4)!" },
          });
          return;
        }

        slot = freeSlot;
        const self = this;
        const entry = {
          peerId: fromId,
          clientTopic,
          relayCode: relayCode || "",
          relayLocked: false,
          hasMqttPeer: !!(relayCode && relayCode !== "N"),
          lastOfferId: 0,
          pc: null,
          dc: null,
          dcOpen: false,
          dcFast: null,
          dcFastOpen: false,
          iceMode: "",
          closed: false,
          remoteDescSet: false,
          iceQueue: [],
          lastStaticSig: "",
          lastInputSeq: 0,
          charId: msg.charId || "warden",
          input: { mx: 0, my: 0, sx: 0, sy: 0, roll: false },
          pingMs: 0,
          ready: false,
          lastSeen: performance.now(),
          conn: null,
        };
        entry.conn = {
          peer: fromId,
          get open() {
            return !entry.closed;
          },
          get dataChannel() {
            return entry.dcFastOpen
              ? entry.dcFast
              : entry.dcOpen
                ? entry.dc
                : null;
          },
          send: (payload) => self._hostSendToEntry(entry, payload, false, false),
          close: () => self._closeHostEntry(slot),
        };
        this.conns.set(slot, entry);

        this.mqtt?.publish(clientTopic, { _sig: "joined", slot });
        this.sendToSlot(slot, { type: "welcome", slot });
        this.syncLobby();
        this.setStatus(
          `В лобби: ${this.conns.size + 1}/4 (${this.broker?.name || ""})`,
        );
        return;
      }

      if (slot === -1) return;
      const entry = this.conns.get(slot);
      entry.lastSeen = performance.now();
      if (relayCode && relayCode !== "N") {
        entry.hasMqttPeer = true;
        if (!entry.relayLocked && !entry.relayCode) {
          entry.relayCode = relayCode;
        }
      }

      if (msg._sig === "r_probe") {
        const echoCode = relayCode || msg.rc || "";
        if (echoCode) {
          this.mqtt?.publishOnCode(echoCode, clientTopic, {
            _sig: "r_ack",
            ts: msg.ts,
            rc: echoCode,
          });
        }
        return;
      }

      if (msg._sig === "r_select" && msg.rc) {
        entry.relayCode = msg.rc;
        entry.relayLocked = true;
        this.log(`HOST-P${slot + 1}`, `Выбран быстрейший ретранслятор: ${msg.rc}`);
        return;
      }

      if (msg._sig === "offer" && msg.sdp) {
        const oid = msg.oid || 1;
        // Игнорируем дубликат уже обработанного offer с другого ретранслятора — не ломаем P2P
        if (entry.lastOfferId && oid <= entry.lastOfferId) {
          return;
        }
        entry.lastOfferId = oid;
        try {
          this._attachHostPc(slot, entry, oid);
          const pc = entry.pc;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          if (entry.pc !== pc) return;
          entry.remoteDescSet = true;
          while (entry.iceQueue.length > 0) {
            const item = entry.iceQueue.shift();
            if (item && item.candidate) {
              pc.addIceCandidate(new RTCIceCandidate(item.candidate)).catch(() => {});
            }
          }
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          if (entry.pc !== pc) return;
          // Шлём answer по всем открытым каналам (включая 443-резерв), чтобы он точно дошёл при любом NAT/VPN
          this.mqtt?.publish(
            clientTopic,
            {
              _sig: "answer",
              oid,
              sdp: pc.localDescription,
            },
            "",
            true,
          );
        } catch (err) {
          this.log(`HOST-P${slot + 1}`, "WebRTC offer err (работает Relay):", err);
        }
      } else if (msg._sig === "ice" && msg.candidate) {
        const candOid = msg.oid || 0;
        if (candOid && entry.lastOfferId && candOid < entry.lastOfferId) return;
        if (entry.pc && entry.remoteDescSet && (!candOid || candOid === entry.lastOfferId)) {
          entry.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else {
          // Кладём в очередь даже если entry.pc ещё не создан (ICE пришёл раньше offer)
          entry.iceQueue.push({ oid: candOid, candidate: msg.candidate });
          if (entry.iceQueue.length > 64) entry.iceQueue.shift();
        }
      } else if (msg._sig === "leave") {
        this.onHostClientClose(slot);
      } else if (msg._app) {
        this.onHostData(slot, msg._app);
      }
    }

    onHostClientClose(slot) {
      if (!this.conns.has(slot)) return;
      const leavingPeerId = this.conns.get(slot)?.peerId;
      if (leavingPeerId) voice.removePeer(leavingPeerId);
      this._closeHostEntry(slot);
      this.conns.delete(slot);
      if (gameState === STATE.MENU) {
        this.syncLobby();
        this.setStatus(`Игрок ${slot + 1} вышел из лобби.`);
        return;
      }
      if (window.game && this.role === "host") {
        window.game.showBanner(
          `ИГРОК ${slot + 1} ОТКЛЮЧИЛСЯ`,
          "Отряд продолжает забег",
          "#ff595e",
        );
        const rp = window.game.getPlayerBySlot(slot);
        if (rp) {
          rp.alive = false;
          rp.isGhost = true;
          rp.waitingLevelUp = false;
          rp.pendingLevelUps = 0;
        }

        // Если живых игроков не осталось (например, хост был призраком, а последний гость вышел) — конец игры в любом активном состоянии!
        if (
          (gameState === STATE.PLAYING ||
            gameState === STATE.PAUSED ||
            gameState === STATE.LEVELUP) &&
          window.game.getLivingPlayers().length === 0
        ) {
          hideAllOverlays();
          window.game.showDeath(
            this.playerIsGhostSolo()
              ? "Напарник вышел — некому воскресить призрака"
              : "Все герои пали в подземелье",
          );
          return;
        }
        if (gameState === STATE.DEAD) {
          if (this.conns.size === 0) this.prepareDeathLobby(null);
          else {
            this.sendRematchSync();
            this.renderRematchUI();
            this.checkRematchStart();
          }
        } else if (gameState === STATE.VICTORY) {
          if (this.conns.size === 0) this.prepareVictoryLobby(null);
          else {
            this.sendVictorySync();
            this.renderVictoryUI();
            this.checkVictoryStart();
          }
        }
      }
    }

    playerIsGhostSolo() {
      return !!(window.game && window.game.player && window.game.player.isGhost);
    }

    async joinRoom(targetId) {
      let cleanId = (targetId || "").trim().toUpperCase();
      if (/^\d{4}$/.test(cleanId)) cleanId = `ASH-${cleanId}`;
      if (!cleanId) {
        this.setStatus("Введите код комнаты", true);
        return;
      }
      this.disconnect();
      const myGen = this.sessionGen;
      this.role = "client";
      this.roomId = cleanId;
      this.clientId = "c" + Math.random().toString(36).slice(2, 11);

      refreshIceConfig();
      this.setStatus(`Подключение к ${cleanId}...`);
      const bus = new MultiRelayBus(this.clientId);
      try {
        await bus.connectAll(8000);
      } catch (err) {
        if (this.sessionGen === myGen) {
          this.role = "none";
          this.setStatus(
            "Не удалось подключиться к сети. Проверь мобильный интернет или Wi-Fi.",
            true,
          );
        }
        return;
      }

      if (this.sessionGen !== myGen) {
        bus.close();
        return;
      }

      this.mqtt = bus;
      this.broker = { name: bus.activeNames.join(" + ") };
      this.topicHost = `tears_gazyava/${cleanId}/to_host`;
      this.topicSelf = `tears_gazyava/${cleanId}/to_client/${this.clientId}`;

      const self = this;
      this.conn = {
        get open() {
          return !!(
            self.clientJoined &&
            (self.clientDcFastOpen ||
              self.clientDcOpen ||
              (self.mqtt && self.mqtt.connected))
          );
        },
        get dataChannel() {
          return self.clientDcFastOpen
            ? self.clientDcFast
            : self.clientDcOpen
              ? self.clientDc
              : null;
        },
        send: (payload) => self._clientSend(payload, false, false),
        close: () => {},
      };

      const sendJoin = () => {
        if (this.sessionGen !== myGen || this.clientJoined) return;
        this.mqtt?.publish(this.topicHost, {
          _sig: "join",
          from: this.clientId,
          charId: selectedCharId,
        });
      };

      bus.onMessage = (topic, raw, relayCode) => {
        if (topic === voice.topic) {
          voice.onSignal(raw);
          return;
        }
        this._onClientMqtt(raw, relayCode);
      };
      bus.onClose = () => {
        if (this.sessionGen !== myGen) return;
        if (!this.clientDcOpen && !this.clientDcFastOpen) {
          this._onHostLost();
        }
      };
      bus.onRelayAdded = (added) => {
        if (this.sessionGen !== myGen) return;
        this.broker = { name: bus.activeNames.join(" + ") };
        if (!this.clientJoined) {
          sendJoin();
        } else if (added && !added.relay.signalingOnly) {
          this._probeRelayCode(added.relay.code);
        }
      };

      bus.subscribe(this.topicSelf);
      voice.joinRoom(bus, cleanId, this.clientId);

      setTimeout(sendJoin, 120);
      this.joinRetryTimer = setInterval(sendJoin, 1500);

      this.connectTimeout = setTimeout(() => {
        if (this.sessionGen !== myGen) return;
        if (!this.clientJoined) {
          if (this.joinRetryTimer) {
            clearInterval(this.joinRetryTimer);
            this.joinRetryTimer = null;
          }
          this.setStatus(
            `Комната ${cleanId} не найдена или уже закрыта.`,
            true,
          );
        }
      }, 15000);
    }

    _onHostLost() {
      if (gameState === STATE.PLAYING && window.game) {
        window.game.showBanner(
          "СВЯЗЬ С ХОСТОМ ПОТЕРЯНА",
          "Вернись в меню",
          "#ff595e",
        );
      }
      if (gameState === STATE.PAUSED) {
        document.getElementById("client-pause-screen")?.classList.add("hidden");
      }
      if (gameState === STATE.DEAD) this.prepareDeathLobby(null);
      if (gameState === STATE.VICTORY) this.prepareVictoryLobby(null);
      if (gameState === STATE.MENU) {
        document.getElementById("mp-lobby-wrap")?.classList.add("hidden");
        document.getElementById("mp-host-box")?.classList.remove("hidden");
        document.getElementById("mp-join-box")?.classList.remove("hidden");
        const closeBtn = document.getElementById("btn-mp-close");
        if (closeBtn) closeBtn.classList.add("hidden");
        this.setStatus("Соединение с комнатой разорвано.", true);
      }
    }

    _probeRelayCode(code) {
      if (
        this.role !== "client" ||
        !this.mqtt ||
        !this.topicHost ||
        !code ||
        code === "N"
      )
        return;
      this.mqtt.publishOnCode(code, this.topicHost, {
        _sig: "r_probe",
        from: this.clientId,
        ts: performance.now(),
        rc: code,
      });
    }

    _probeAllRelays() {
      if (!this.mqtt || !this.mqtt.entries) return;
      for (const e of this.mqtt.entries) {
        if (e.cli.connected && !e.relay.signalingOnly) {
          this._probeRelayCode(e.relay.code);
        }
      }
    }

    async _startClientWebRTC(forceRelay = false) {
      if (typeof RTCPeerConnection === "undefined") return;
      if (this.pc && !forceRelay) return;
      const myGen = this.sessionGen;
      if (this.clientWebRtcFallbackTimer) {
        clearTimeout(this.clientWebRtcFallbackTimer);
        this.clientWebRtcFallbackTimer = null;
      }
      if (this.pc) {
        try {
          this.pc.close();
        } catch (e) {}
        this.pc = null;
        this.clientDc = null;
        this.clientDcOpen = false;
        this.clientDcFast = null;
        this.clientDcFastOpen = false;
        this.clientRemoteDescSet = false;
        this.clientIceQueue = [];
      }

      const myOid = ++this.clientOfferId;

      const retryViaTurn = () => {
        if (
          forceRelay ||
          this.sessionGen !== myGen ||
          this.clientOfferId !== myOid ||
          this.clientDcOpen ||
          this.clientDcFastOpen
        )
          return;
        this.log("CLIENT", "P2P заблокирован NAT — переключаюсь на TURN:443...");
        this._startClientWebRTC(true);
      };

      try {
        const pc = new RTCPeerConnection(refreshIceConfig(forceRelay));
        this.pc = pc;

        pc.oniceconnectionstatechange = () => {
          if (this.pc !== pc) return;
          if (!forceRelay && pc.iceConnectionState === "failed") {
            retryViaTurn();
          }
        };

        // Надёжный канал для событий (лобби, способности, смена комнат)
        this.clientDc = pc.createDataChannel("ctrl", { ordered: true });
        this.clientDc.onopen = () => {
          if (this.pc !== pc) return;
          this.clientDcOpen = true;
          if (this.clientWebRtcFallbackTimer) {
            clearTimeout(this.clientWebRtcFallbackTimer);
            this.clientWebRtcFallbackTimer = null;
          }
          this._inspectIceType(pc, (mode) => {
            if (this.pc === pc) this.clientIceMode = mode;
          });
          this.pingSamples = [];
          this.pingTimer = 0.05;
          this.log("CLIENT", "WebRTC ctrl канал открыт!");
        };
        this.clientDc.onclose = () => {
          if (this.pc === pc) this.clientDcOpen = false;
        };
        this.clientDc.onmessage = (ev) => {
          try {
            this.onClientData(JSON.parse(ev.data));
          } catch (e) {}
        };

        // Быстрый UDP-подобный канал без задержек повторной доставки (state / input / ping)
        this.clientDcFast = pc.createDataChannel("fast", {
          ordered: false,
          maxRetransmits: 0,
        });
        this.clientDcFast.onopen = () => {
          if (this.pc !== pc) return;
          this.clientDcFastOpen = true;
          if (this.clientWebRtcFallbackTimer) {
            clearTimeout(this.clientWebRtcFallbackTimer);
            this.clientWebRtcFallbackTimer = null;
          }
          this._inspectIceType(pc, (mode) => {
            if (this.pc === pc) this.clientIceMode = mode;
          });
          this.pingSamples = [];
          this.pingTimer = 0.05;
          this.log("CLIENT", "WebRTC fast (UDP) канал открыт!");
        };
        this.clientDcFast.onclose = () => {
          if (this.pc === pc) this.clientDcFastOpen = false;
        };
        this.clientDcFast.onmessage = (ev) => {
          try {
            this.onClientData(JSON.parse(ev.data));
          } catch (e) {}
        };

        pc.onicecandidate = (ev) => {
          if (this.pc !== pc) return;
          if (ev.candidate && this.mqtt && this.mqtt.connected) {
            const needNtfy = !this.mqtt.hasFullRelay() || !this.clientHasMqttHost;
            this.mqtt.publish(
              this.topicHost,
              {
                _sig: "ice",
                from: this.clientId,
                oid: myOid,
                candidate: ev.candidate,
              },
              "",
              needNtfy,
            );
          }
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (this.pc !== pc) return;
        // Шлём offer по всем открытым каналам (включая 443-резерв) для быстрого старта P2P с VPN и без него
        this.mqtt?.publish(
          this.topicHost,
          {
            _sig: "offer",
            from: this.clientId,
            oid: myOid,
            sdp: pc.localDescription,
            reneg: forceRelay,
            forceRelay,
          },
          "",
          true,
        );

        if (!forceRelay) {
          this.clientWebRtcFallbackTimer = setTimeout(retryViaTurn, 6500);
        }
      } catch (err) {
        this.log("CLIENT", "WebRTC init err (работает Relay):", err);
      }
    }

    async _onClientMqtt(raw, relayCode = "") {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch (e) {
        return;
      }
      if (!msg) return;
      if (relayCode && relayCode !== "N") {
        this.clientHasMqttHost = true;
        if (this.clientRelayRtt === Infinity && !this.clientRelayCode) {
          this.clientRelayCode = relayCode;
        }
      }

      if (msg._sig === "r_ack" && msg.ts) {
        const rtt = Math.max(1, Math.round(performance.now() - msg.ts));
        const code = msg.rc || relayCode;
        if (code && code !== "N") {
          const prevRtt = this.clientRelayRtts.get(code);
          const smoothRtt = prevRtt ? Math.round(prevRtt * 0.4 + rtt * 0.6) : rtt;
          this.clientRelayRtts.set(code, smoothRtt);

          // Выбираем канал с минимальным пингом среди всех ответивших
          let bestCode = this.clientRelayCode;
          let bestRtt = this.clientRelayRtts.get(bestCode) ?? Infinity;
          for (const [rc, val] of this.clientRelayRtts.entries()) {
            if (val < bestRtt) {
              bestRtt = val;
              bestCode = rc;
            }
          }
          const curRtt = this.clientRelayRtts.get(this.clientRelayCode) ?? Infinity;
          if (
            bestCode &&
            (bestCode !== this.clientRelayCode
              ? bestRtt + 12 < curRtt || this.clientRelayRtt === Infinity
              : this.clientRelayRtt === Infinity)
          ) {
            this.clientRelayRtt = bestRtt;
            this.clientRelayCode = bestCode;
            this.mqtt?.publishOnCode(bestCode, this.topicHost, {
              _sig: "r_select",
              from: this.clientId,
              rc: bestCode,
            });
            this.log("CLIENT", `Быстрейший ретранслятор: ${bestCode} (${bestRtt} мс)`);
          }
        }
        return;
      }

      if (msg._sig === "joined") {
        if (!this.clientJoined) {
          this.clientJoined = true;
          if (this.connectTimeout) {
            clearTimeout(this.connectTimeout);
            this.connectTimeout = null;
          }
          if (this.joinRetryTimer) {
            clearInterval(this.joinRetryTimer);
            this.joinRetryTimer = null;
          }
          this._probeAllRelays();
          const myGen = this.sessionGen;
          this.relayReprobeTimeout = setTimeout(() => {
            if (this.sessionGen === myGen && this.clientJoined) {
              this._probeAllRelays();
            }
          }, 1600);
          this.relayProbeTimer = 5.0;
          this._startClientWebRTC(false);
        }
        return;
      }

      if (msg._sig === "answer" && this.pc && msg.sdp) {
        if (msg.oid && msg.oid !== this.clientOfferId) return;
        if (this.clientRemoteDescSet) return;
        try {
          await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          this.clientRemoteDescSet = true;
          while (this.clientIceQueue.length > 0) {
            const item = this.clientIceQueue.shift();
            if (item && item.candidate && (!item.oid || item.oid === this.clientOfferId)) {
              this.pc.addIceCandidate(new RTCIceCandidate(item.candidate)).catch(() => {});
            }
          }
        } catch (err) {
          this.log("CLIENT", "WebRTC answer err:", err);
        }
        return;
      }

      if (msg._sig === "ice" && msg.candidate) {
        const candOid = msg.oid || 0;
        if (candOid && candOid !== this.clientOfferId) return;
        if (this.pc && this.clientRemoteDescSet) {
          this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else {
          this.clientIceQueue.push({ oid: candOid, candidate: msg.candidate });
          if (this.clientIceQueue.length > 64) this.clientIceQueue.shift();
        }
        return;
      }

      if (msg._sig === "host_closed") {
        this.clientJoined = false;
        this._onHostLost();
        return;
      }

      if (msg._app) {
        this.onClientData(msg._app);
      }
    }

    getLobbyRoster() {
      const list = [
        {
          slot: 0,
          charId: selectedCharId,
          isHost: true,
          ready: !!this.lobbyHostReady,
        },
      ];
      const slots = Array.from(this.conns.keys()).sort((a, b) => a - b);
      for (const s of slots) {
        const entry = this.conns.get(s);
        list.push({
          slot: s,
          charId: entry.charId,
          isHost: false,
          ready: !!entry.ready,
        });
      }
      return list;
    }

    syncLobby() {
      if (this.role !== "host") return;
      this.lobbyPlayers = this.getLobbyRoster();
      this.broadcast({ type: "lobby_sync", players: this.lobbyPlayers });
      this.renderLobbyUI();
    }

    toggleLobbyReady() {
      if (this.role === "host") {
        this.lobbyHostReady = !this.lobbyHostReady;
        this.syncLobby();
        this.checkLobbyStart();
      } else if (this.role === "client" && this.conn && this.conn.open) {
        const me = (this.lobbyPlayers || []).find(
          (x) => x.slot === this.mySlot,
        );
        const nextReady = !(me && me.ready);
        if (me) me.ready = nextReady;
        this._clientSend(
          {
            type: "lobby_update",
            ready: nextReady,
            charId: me ? me.charId : selectedCharId,
          },
          false,
          false,
        );
        this.renderLobbyUI();
      }
    }

    setLobbyHero(charId) {
      if (!CHARACTERS.some((c) => c.id === charId)) return;
      selectedCharId = charId;
      document
        .querySelectorAll(".char-card")
        .forEach((c) => c.classList.toggle("selected", c.dataset.id === charId));
      if (this.role === "host") {
        this.lobbyHostReady = false;
        this.syncLobby();
      } else if (this.role === "client" && this.conn && this.conn.open) {
        const me = (this.lobbyPlayers || []).find(
          (x) => x.slot === this.mySlot,
        );
        if (me) {
          me.charId = charId;
          me.ready = false;
        }
        this._clientSend(
          {
            type: "lobby_update",
            charId,
            ready: false,
          },
          false,
          false,
        );
        this.renderLobbyUI();
      }
    }

    renderLobbyUI() {
      const wrap = document.getElementById("mp-lobby-wrap");
      const listEl = document.getElementById("mp-lobby-list");
      const countEl = document.getElementById("mp-lobby-count");
      const roomTagEl = document.getElementById("mp-lobby-room-tag");
      const readyBtn = document.getElementById("btn-mp-lobby-ready");
      const charsWrap = document.getElementById("mp-lobby-chars");
      if (!wrap || !listEl) return;

      wrap.classList.remove("hidden");
      if (this.role === "client") {
        document.getElementById("mp-host-box")?.classList.add("hidden");
        document.getElementById("mp-join-box")?.classList.add("hidden");
        const subEl = document.getElementById("mp-subtitle");
        if (subEl) {
          subEl.textContent = "Выберите персонажа и подтвердите готовность";
        }
        const closeBtn = document.getElementById("btn-mp-close");
        if (closeBtn) {
          closeBtn.textContent = "Покинуть лобби";
          closeBtn.classList.remove("hidden");
        }
      }

      if (charsWrap && !charsWrap.children.length) {
        buildLobbyHeroPicker();
      }

      const players = this.lobbyPlayers || [];
      if (countEl) countEl.textContent = players.length;
      if (roomTagEl) {
        roomTagEl.textContent = this.roomId || "";
        roomTagEl.classList.toggle(
          "hidden",
          !this.roomId || this.role === "host",
        );
      }

      listEl.innerHTML = "";
      for (let s = 0; s < MAX_PLAYERS; s++) {
        const pl = players.find((x) => x.slot === s);
        const div = document.createElement("div");
        div.className =
          "mp-lobby-slot" +
          (pl ? (pl.ready ? " is-ready" : "") : " empty");
        const dotCol = PLAYER_RING_COLORS[s] || "#fff";
        if (pl) {
          const heroName =
            CHARACTERS.find((c) => c.id === pl.charId)?.name || pl.charId;
          const roleTag = pl.slot === 0 ? "Хост" : `Игрок ${s + 1}`;
          const youTag = pl.slot === this.mySlot ? " (вы)" : "";
          const badge = pl.ready ? "Готов" : "Ожидание";
          div.innerHTML = `<div class="mp-slot-left"><span class="mp-dot" style="background:${dotCol}"></span><div class="mp-slot-meta"><div class="mp-slot-name">${roleTag}${youTag}</div><div class="mp-slot-hero">${heroName}</div></div></div><span class="mp-slot-badge">${badge}</span>`;
        } else {
          div.innerHTML = `<div class="mp-slot-left"><span class="mp-dot" style="background:#555"></span><div class="mp-slot-meta"><div class="mp-slot-name">Слот ${s + 1}</div><div class="mp-slot-hero">Свободно</div></div></div>`;
        }
        listEl.appendChild(div);
      }

      const me = players.find((x) => x.slot === this.mySlot);
      const myReady = !!(me && me.ready);
      const myCharId = me ? me.charId : selectedCharId;
      if (charsWrap) {
        charsWrap.querySelectorAll(".mp-lobby-char-btn").forEach((btn) => {
          btn.classList.toggle("selected", btn.dataset.id === myCharId);
        });
      }

      if (readyBtn) {
        readyBtn.classList.toggle("active", myReady);
        const readyCount = players.filter((x) => x.ready).length;
        if (players.length < 2) {
          readyBtn.textContent = myReady
            ? "Отменить готовность (ждём игроков)"
            : "Готов";
        } else {
          readyBtn.textContent = myReady
            ? `Отменить готовность (${readyCount}/${players.length})`
            : `Готов (${readyCount}/${players.length})`;
        }
      }
    }

    checkLobbyStart() {
      if (this.role !== "host" || gameState !== STATE.MENU) return;
      if (this.conns.size === 0 || !this.lobbyHostReady) return;
      for (const entry of this.conns.values()) {
        if (!entry.ready) return;
      }
      this.hostStartGame();
    }

    hostStartGame() {
      if (this.role !== "host" || this.conns.size === 0) return;
      const roster = this.getLobbyRoster();
      this.lobbyHostReady = false;
      for (const entry of this.conns.values()) {
        entry.lastStaticSig = "";
        entry.lastInputSeq = 0;
        entry.ready = false;
      }
      this.broadcast({ type: "start", roster });
      startOnlineGame("host", roster, 0);
    }

    onHostData(slot, msg) {
      if (!msg || typeof msg !== "object") return;
      const entry = this.conns.get(slot);
      if (!entry) return;
      entry.lastSeen = performance.now();

      if (msg.type === "hello") {
        entry.charId = msg.charId || "warden";
        entry.ready = false;
        this.sendToSlot(slot, { type: "welcome", slot });
        this.syncLobby();
        this.setStatus(`В лобби: ${this.conns.size + 1}/4`);
      } else if (msg.type === "lobby_update") {
        if (msg.charId && CHARACTERS.some((c) => c.id === msg.charId)) {
          entry.charId = msg.charId;
        }
        if (msg.ready !== undefined) entry.ready = !!msg.ready;
        this.syncLobby();
        this.checkLobbyStart();
      } else if (msg.type === "need_sync") {
        entry.lastStaticSig = "";
      } else if (msg.type === "pause_req") {
        // Игнорируем запросы паузы от гостей — паузой управляет только хост
      } else if (msg.type === "input") {
        if (msg.seq && entry.lastInputSeq && msg.seq <= entry.lastInputSeq) {
          if (msg.roll) entry.input.roll = true;
          return;
        }
        if (msg.seq) entry.lastInputSeq = msg.seq;
        entry.input = {
          mx: clamp(msg.mx || 0, -1, 1),
          my: clamp(msg.my || 0, -1, 1),
          sx: clamp(msg.sx || 0, -1, 1),
          sy: clamp(msg.sy || 0, -1, 1),
          roll: !!(msg.roll || entry.input.roll),
        };
      } else if (
        msg.type === "action" &&
        window.game &&
        gameState === STATE.PLAYING
      ) {
        const rp = window.game.getPlayerBySlot(slot);
        if (!rp) return;
        if (msg.action === "estus") window.game.tryEstusFor(rp);
        else if (msg.action === "bomb") window.game.placeBombFor(rp);
        else if (msg.action === "usable") window.game.usePocketItemFor(rp);
        else if (msg.action === "reroll") window.game.tryShopReroll();
        else if (msg.action === "upgrade")
          window.game.upgradeAbilityFor(rp, msg.slotIdx);
        else if (msg.action === "cast")
          window.game.castAbilityFor(rp, msg.slotIdx);

      } else if (msg.type === "rematch_sync_req") {
        if (gameState === STATE.DEAD) this.sendRematchSync();
      } else if (msg.type === "victory_sync_req") {
        if (gameState === STATE.VICTORY) this.sendVictorySync();
      } else if (msg.type === "rematch_update") {
        if (msg.charId && CHARACTERS.some((c) => c.id === msg.charId)) {
          entry.charId = msg.charId;
        }
        entry.ready = !!msg.ready;
        this.sendRematchSync();
        this.renderRematchUI();
        this.checkRematchStart();
      } else if (msg.type === "victory_update") {
        if (msg.mode === "new" || msg.mode === "ngplus") {
          if (this.victoryMode !== msg.mode) {
            this.victoryMode = msg.mode;
            this.rematch.hostReady = false;
            for (const e of this.conns.values()) e.ready = false;
          }
        }
        if (msg.charId && CHARACTERS.some((c) => c.id === msg.charId)) {
          entry.charId = msg.charId;
        }
        if (msg.ready !== undefined) entry.ready = !!msg.ready;
        this.sendVictorySync();
        this.renderVictoryUI();
        this.checkVictoryStart();
      } else if (msg.type === "ping") {
        entry.pingMs = msg.pingMs || 0;
        let maxP = 0;
        for (const e of this.conns.values()) {
          if (e.pingMs > maxP) maxP = e.pingMs;
        }
        this.pingMs = maxP;
        this.sendToSlot(slot, { type: "pong", ts: msg.ts }, true);
      }
    }

    onClientData(msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "rejected") {
        this.setStatus(msg.reason || "Вход отклонён хостом", true);
        this.disconnect();
      } else if (msg.type === "welcome") {
        this.clientJoined = true;
        this.mySlot = msg.slot || 1;
        document.getElementById("mp-host-box")?.classList.add("hidden");
        document.getElementById("mp-join-box")?.classList.add("hidden");
        this.setStatus(`Подключено: Игрок ${this.mySlot + 1}`);
      } else if (msg.type === "lobby_sync") {
        this.clientJoined = true;
        this.lobbyPlayers = msg.players || [];
        this.renderLobbyUI();
      } else if (msg.type === "start") {
        this.clientJoined = true;
        this.inputSeq = 0;
        this.lastInputSent = null;
        startOnlineGame("client", msg.roster || [], this.mySlot);
      } else if (msg.type === "ng_plus" && window.game) {
        this.clientJoined = true;
        hideAllOverlays();
        if (msg.state) window.game.applyNetState(msg.state);
        gameState = STATE.PLAYING;
      } else if (msg.type === "pause_sync") {
        this.clientJoined = true;
        if (msg.paused) {
          gameState = STATE.PAUSED;
          this.pauseStartTs = performance.now();
          this.pausedBy = msg.by || "Хост";
          const byEl = document.getElementById("client-pause-by");
          if (byEl) byEl.textContent = `${this.pausedBy} поставил игру на паузу`;
          const tEl = document.getElementById("client-pause-timer");
          if (tEl) tEl.textContent = "00:00";
          document
            .getElementById("client-pause-screen")
            ?.classList.remove("hidden");
        } else {
          document
            .getElementById("client-pause-screen")
            ?.classList.add("hidden");
          if (gameState === STATE.PAUSED) {
            gameState = STATE.PLAYING;
          }
        }

      } else if (msg.type === "state" && window.game) {
        this.clientJoined = true;
        window.game.applyNetState(msg.state);
      } else if (msg.type === "banner" && window.game) {
        window.game.showBanner(msg.title, msg.sub, msg.color);
      } else if (msg.type === "death" && window.game) {
        this.clientJoined = true;
        if (
          Array.isArray(msg.players) &&
          msg.players.length > 0 &&
          (gameState !== STATE.DEAD || !this.rematchPlayers.length)
        ) {
          this.rematchPlayers = msg.players;
        }
        if (msg.state) {
          // Не даём applyNetState перехватить showDeath до hideAllOverlays()
          window.game.applyNetState({ ...msg.state, gameState: STATE.PLAYING });
        }
        const deathHidden = document
          .getElementById("death-screen")
          ?.classList.contains("hidden");
        if (gameState !== STATE.DEAD || deathHidden) {
          hideAllOverlays();
          window.game.showDeath(msg.cause || "Все герои пали в подземелье");
        } else {
          if (msg.cause) {
            const causeEl = document.getElementById("death-cause");
            if (causeEl) causeEl.textContent = `${msg.cause}`;
          }
          this.prepareDeathLobby(window.game, false);
        }
      } else if (msg.type === "victory" && window.game) {
        this.clientJoined = true;
        if (
          Array.isArray(msg.players) &&
          msg.players.length > 0 &&
          (gameState !== STATE.VICTORY || !this.victoryPlayers.length)
        ) {
          this.victoryPlayers = msg.players;
        }
        if (msg.state) {
          window.game.applyNetState({ ...msg.state, gameState: STATE.PLAYING });
        }
        const end = ENDINGS[msg.endingId] || ENDINGS.mother;
        unlockEnding(end.id);
        const vicHidden = document
          .getElementById("victory-screen")
          ?.classList.contains("hidden");
        if (gameState !== STATE.VICTORY || vicHidden) {
          hideAllOverlays();
          window.game.showVictory(end);
        } else {
          this.prepareVictoryLobby(window.game, false);
        }

      } else if (msg.type === "rematch_sync") {
        this.clientJoined = true;
        this.rematchPlayers = msg.players || [];
        if (gameState === STATE.DEAD && window.game) {
          this.prepareDeathLobby(window.game, false);
        } else {
          this.renderRematchUI();
        }
      } else if (msg.type === "victory_sync") {
        this.clientJoined = true;
        this.victoryMode = msg.mode === "new" ? "new" : "ngplus";
        this.victoryPlayers = msg.players || [];
        if (gameState === STATE.VICTORY && window.game) {
          this.prepareVictoryLobby(window.game, false);
        } else {
          this.renderVictoryUI();
        }
      } else if (msg.type === "pong") {
        const sample = Math.max(1, Math.round(performance.now() - msg.ts));
        this.pingSamples.push(sample);
        if (this.pingSamples.length > 3) this.pingSamples.shift();
        const sorted = this.pingSamples.slice().sort((a, b) => a - b);
        this.pingMs = sorted[Math.floor(sorted.length / 2)];
      }
    }

    sendBanner(title, sub, color) {
      this.broadcast({ type: "banner", title, sub, color });
    }

    sendDeath(cause, game) {
      this.broadcast({
        type: "death",
        cause,
        players: this.getRematchPlayers(),
        state: game.serializeNetState(true),
      });
    }

    sendVictory(endingId, game) {
      this.broadcast({
        type: "victory",
        endingId,
        players: this.getVictoryPlayers(),
        state: game.serializeNetState(true),
      });
    }

    sendLevelUpToSlot(slot, level, choices, abilities) {
      this.sendToSlot(slot, {
        type: "levelup",
        level,
        choices,
        abilities,
      });
    }

    sendLevelUpPick(pick) {
      if (this.role === "client" && this.conn && this.conn.open) {
        this._clientSend({ type: "levelup_pick", pick }, false, false);
      }
    }

    sendAction(action, slotIdx = 0) {
      if (this.role === "client" && this.conn && this.conn.open) {
        this._clientSend({ type: "action", action, slotIdx }, false, false);
      }
    }

    initRematch(roster) {
      const hostEntry = (roster || []).find((r) => r.slot === 0);
      this.rematch = {
        hostReady: false,
        hostCharId: hostEntry ? hostEntry.charId : selectedCharId,
      };
      for (const entry of this.conns.values()) entry.ready = false;
      this.rematchPlayers = (roster || []).map((r) => ({
        slot: r.slot,
        charId: r.charId,
        ready: false,
      }));
      this.victoryPlayers = this.rematchPlayers.map((p) => ({ ...p }));
      this.victoryMode = "ngplus";
      document.getElementById("mp-death-chars")?.classList.add("hidden");
      document.getElementById("mp-victory-chars")?.classList.add("hidden");
    }

    getRematchPlayers() {
      if (this.role === "host") {
        const arr = [
          {
            slot: 0,
            charId: this.rematch.hostCharId,
            ready: this.rematch.hostReady,
          },
        ];
        const slots = Array.from(this.conns.keys()).sort((a, b) => a - b);
        for (const s of slots) {
          const e = this.conns.get(s);
          arr.push({ slot: s, charId: e.charId, ready: !!e.ready });
        }
        return arr;
      }
      return this.rematchPlayers || [];
    }

    sendRematchSync() {
      if (this.role !== "host") return;
      this.rematchPlayers = this.getRematchPlayers();
      this.broadcast({
        type: "rematch_sync",
        players: this.rematchPlayers,
      });
    }

    _buildFallbackRosterFromGame(game) {
      if (!game) return [];
      const arr = [
        {
          slot: 0,
          charId: game.charConfig ? game.charConfig.id : selectedCharId,
          ready: false,
        },
      ];
      for (const rp of game.remotePlayers || []) {
        if (!rp) continue;
        arr.push({
          slot: rp.slot,
          charId: rp.charId || "warden",
          ready: false,
        });
      }
      return arr;
    }

    _canUseOnlineLobby(game = window.game) {
      if (!game || game.netRole === "none") return false;
      if (this.role === "client") return !!(this.conn && this.clientJoined);
      return this.isConnected();
    }

    prepareDeathLobby(game, resetReady = true) {
      const panel = document.getElementById("mp-death-panel");
      const soloRestart = document.getElementById("btn-restart");
      const menuBtn = document.getElementById("btn-death-menu");
      const wasVisible = !!(panel && !panel.classList.contains("hidden"));
      if (resetReady || !wasVisible) {
        document.getElementById("mp-death-chars")?.classList.add("hidden");
      }

      const isOnlineActive = this._canUseOnlineLobby(game);

      if (!isOnlineActive) {
        panel?.classList.add("hidden");
        soloRestart?.classList.remove("hidden");
        if (menuBtn) menuBtn.textContent = "Выбрать другого героя";
        return;
      }

      if (this.role === "host") {
        if (resetReady) {
          this.rematch.hostReady = false;
          this.rematch.hostCharId = game.charConfig.id;
          for (const entry of this.conns.values()) entry.ready = false;
        }
        this.sendRematchSync();
      } else if (this.role === "client") {
        if (!this.rematchPlayers || this.rematchPlayers.length === 0) {
          this.rematchPlayers = this._buildFallbackRosterFromGame(game);
          this._clientSend({ type: "rematch_sync_req" }, false, false);
        } else if (resetReady) {
          this._clientSend({ type: "rematch_sync_req" }, false, false);
        }
      }

      panel?.classList.remove("hidden");
      soloRestart?.classList.add("hidden");
      if (menuBtn) menuBtn.textContent = "Выйти в меню";
      this.renderRematchUI();
    }

    toggleRematchReady() {
      if (!this._canUseOnlineLobby(window.game)) return;
      if (this.role === "host") {
        this.rematch.hostReady = !this.rematch.hostReady;
        this.sendRematchSync();
        this.renderRematchUI();
        this.checkRematchStart();
      } else if (this.role === "client") {
        if (!this.rematchPlayers || this.rematchPlayers.length === 0) {
          this.rematchPlayers = this._buildFallbackRosterFromGame(window.game);
        }
        let me = this.rematchPlayers.find(
          (x) => x.slot === this.mySlot,
        );
        if (!me) {
          me = { slot: this.mySlot, charId: selectedCharId, ready: false };
          this.rematchPlayers.push(me);
        }
        const nextReady = !me.ready;
        me.ready = nextReady;
        this._clientSend(
          {
            type: "rematch_update",
            ready: nextReady,
            charId: me.charId || selectedCharId,
          },
          false,
          false,
        );
        this.renderRematchUI();
      }
    }

    setRematchHero(charId) {
      if (!this._canUseOnlineLobby(window.game)) return;
      selectedCharId = charId;
      if (this.role === "host") {
        this.rematch.hostCharId = charId;
        this.rematch.hostReady = false;
        this.sendRematchSync();
        this.renderRematchUI();
      } else if (this.role === "client") {
        if (!this.rematchPlayers || this.rematchPlayers.length === 0) {
          this.rematchPlayers = this._buildFallbackRosterFromGame(window.game);
        }
        let me = this.rematchPlayers.find(
          (x) => x.slot === this.mySlot,
        );
        if (!me) {
          me = { slot: this.mySlot, charId, ready: false };
          this.rematchPlayers.push(me);
        } else {
          me.charId = charId;
          me.ready = false;
        }
        this._clientSend(
          {
            type: "rematch_update",
            ready: false,
            charId,
          },
          false,
          false,
        );
        this.renderRematchUI();
      }
    }

    checkRematchStart() {
      if (this.role !== "host" || this.conns.size === 0) return;
      if (!this.rematch.hostReady) return;
      for (const entry of this.conns.values()) {
        if (!entry.ready) return;
      }
      const roster = this.getRematchPlayers().map((p) => ({
        slot: p.slot,
        charId: p.charId,
      }));
      this.rematch.hostReady = false;
      for (const entry of this.conns.values()) {
        entry.ready = false;
        entry.lastStaticSig = "";
        entry.lastInputSeq = 0;
      }
      this.broadcast({ type: "start", roster });
      startOnlineGame("host", roster, 0);
    }

    renderRematchUI() {
      const listEl = document.getElementById("mp-ready-list");
      const readyBtn = document.getElementById("btn-mp-ready");
      if (!listEl) return;

      const players = this.getRematchPlayers();
      const getName = (id) =>
        CHARACTERS.find((c) => c.id === id)?.name || id;

      listEl.innerHTML = "";
      for (const pl of players) {
        const card = document.createElement("div");
        card.className = "mp-ready-card" + (pl.ready ? " is-ready" : "");
        const label = pl.slot === 0 ? "Хост" : `Игрок ${pl.slot + 1}`;
        const you = pl.slot === this.mySlot ? " (Ты)" : "";
        card.innerHTML = `<div>${label}${you}: ${getName(pl.charId)}</div><span class="mp-ready-badge">${pl.ready ? "Готов" : "Не готов"}</span>`;
        listEl.appendChild(card);
      }

      const me = players.find((x) => x.slot === this.mySlot);
      const myReady = !!(me && me.ready);
      if (readyBtn) {
        readyBtn.classList.toggle("active", myReady);
        readyBtn.textContent = myReady
          ? "Отменить готовность"
          : "Готов к новому забегу";
      }

      const myCharId = me ? me.charId : selectedCharId;
      document
        .querySelectorAll("#mp-death-chars .mp-mini-char")
        .forEach((btn) =>
          btn.classList.toggle("selected", btn.dataset.id === myCharId),
        );
    }

    // --- ОНЛАЙН-ЛОББИ ПОСЛЕ ПОБЕДЫ (ВЫБОР: НОВЫЙ ЗАБЕГ / НОВАЯ ИГРА+ И ГОТОВНОСТЬ) ---
    getVictoryPlayers() {
      if (this.role === "host") return this.getRematchPlayers();
      return this.victoryPlayers || [];
    }

    sendVictorySync() {
      if (this.role !== "host") return;
      this.victoryPlayers = this.getRematchPlayers();
      this.broadcast({
        type: "victory_sync",
        mode: this.victoryMode,
        players: this.victoryPlayers,
      });
    }

    prepareVictoryLobby(game, resetReady = true) {
      const panel = document.getElementById("mp-victory-panel");
      const soloRestart = document.getElementById("btn-victory-restart");
      const soloNgPlus = document.getElementById("btn-ng-plus");
      const menuBtn = document.getElementById("btn-victory-menu");
      const wasVisible = !!(panel && !panel.classList.contains("hidden"));
      if (resetReady || !wasVisible) {
        document.getElementById("mp-victory-chars")?.classList.add("hidden");
      }

      const isOnlineActive = this._canUseOnlineLobby(game);

      if (!isOnlineActive) {
        panel?.classList.add("hidden");
        soloRestart?.classList.remove("hidden");
        soloNgPlus?.classList.remove("hidden");
        if (menuBtn) menuBtn.textContent = "В главное меню";
        return;
      }

      if (this.role === "host") {
        if (resetReady) {
          this.victoryMode = "ngplus";
          this.rematch.hostReady = false;
          this.rematch.hostCharId = game.charConfig.id;
          for (const entry of this.conns.values()) entry.ready = false;
        }
        this.sendVictorySync();
      } else if (this.role === "client") {
        if (!this.victoryPlayers || this.victoryPlayers.length === 0) {
          this.victoryPlayers = this._buildFallbackRosterFromGame(game);
          this._clientSend({ type: "victory_sync_req" }, false, false);
        } else if (resetReady) {
          this._clientSend({ type: "victory_sync_req" }, false, false);
        }
      }

      panel?.classList.remove("hidden");
      soloRestart?.classList.add("hidden");
      soloNgPlus?.classList.add("hidden");
      if (menuBtn) menuBtn.textContent = "Выйти в меню";
      this.renderVictoryUI();
    }

    setVictoryMode(mode) {
      if (!this._canUseOnlineLobby(window.game) || (mode !== "new" && mode !== "ngplus")) return;
      if (this.role === "host") {
        if (this.victoryMode !== mode) {
          this.victoryMode = mode;
          this.rematch.hostReady = false;
          for (const e of this.conns.values()) e.ready = false;
          this.sendVictorySync();
        }
        this.renderVictoryUI();
      } else if (this.role === "client") {
        this.victoryMode = mode;
        for (const pl of this.victoryPlayers) pl.ready = false;
        this._clientSend(
          {
            type: "victory_update",
            mode,
            ready: false,
          },
          false,
          false,
        );
        this.renderVictoryUI();
      }
    }

    toggleVictoryReady() {
      if (!this._canUseOnlineLobby(window.game)) return;
      if (this.role === "host") {
        this.rematch.hostReady = !this.rematch.hostReady;
        this.sendVictorySync();
        this.renderVictoryUI();
        this.checkVictoryStart();
      } else if (this.role === "client") {
        if (!this.victoryPlayers || this.victoryPlayers.length === 0) {
          this.victoryPlayers = this._buildFallbackRosterFromGame(window.game);
        }
        let me = this.victoryPlayers.find((x) => x.slot === this.mySlot);
        if (!me) {
          me = { slot: this.mySlot, charId: selectedCharId, ready: false };
          this.victoryPlayers.push(me);
        }
        const nextReady = !me.ready;
        me.ready = nextReady;
        this._clientSend(
          {
            type: "victory_update",
            ready: nextReady,
            charId: me.charId || selectedCharId,
          },
          false,
          false,
        );
        this.renderVictoryUI();
      }
    }

    setVictoryHero(charId) {
      if (!this._canUseOnlineLobby(window.game)) return;
      selectedCharId = charId;
      if (this.role === "host") {
        this.rematch.hostCharId = charId;
        this.rematch.hostReady = false;
        this.sendVictorySync();
        this.renderVictoryUI();
      } else if (this.role === "client") {
        if (!this.victoryPlayers || this.victoryPlayers.length === 0) {
          this.victoryPlayers = this._buildFallbackRosterFromGame(window.game);
        }
        let me = this.victoryPlayers.find((x) => x.slot === this.mySlot);
        if (!me) {
          me = { slot: this.mySlot, charId, ready: false };
          this.victoryPlayers.push(me);
        } else {
          me.charId = charId;
          me.ready = false;
        }
        this._clientSend(
          {
            type: "victory_update",
            ready: false,
            charId,
          },
          false,
          false,
        );
        this.renderVictoryUI();
      }
    }

    checkVictoryStart() {
      if (this.role !== "host" || this.conns.size === 0 || !window.game) return;
      if (!this.rematch.hostReady) return;
      for (const entry of this.conns.values()) {
        if (!entry.ready) return;
      }

      if (this.victoryMode === "new") {
        const roster = this.getRematchPlayers().map((p) => ({
          slot: p.slot,
          charId: p.charId,
        }));
        this.rematch.hostReady = false;
        for (const entry of this.conns.values()) {
          entry.ready = false;
          entry.lastStaticSig = "";
          entry.lastInputSeq = 0;
        }
        this.broadcast({ type: "start", roster });
        startOnlineGame("host", roster, 0);
      } else {
        this.rematch.hostReady = false;
        for (const entry of this.conns.values()) {
          entry.ready = false;
          entry.lastStaticSig = "";
        }
        hideAllOverlays();
        window.game.loadFloor(window.game.floorIndex + 1);
        gameState = STATE.PLAYING;
        this.broadcast({
          type: "ng_plus",
          floorIndex: window.game.floorIndex,
          state: window.game.serializeNetState(true),
        });
      }
    }

    renderVictoryUI() {
      const listEl = document.getElementById("mp-victory-ready-list");
      const readyBtn = document.getElementById("btn-mp-victory-ready");
      const changeBtn = document.getElementById("btn-mp-victory-change-hero");
      const btnNew = document.getElementById("btn-mp-mode-new");
      const btnNg = document.getElementById("btn-mp-mode-ngplus");
      if (!listEl) return;

      btnNew?.classList.toggle("active", this.victoryMode === "new");
      btnNg?.classList.toggle("active", this.victoryMode === "ngplus");
      changeBtn?.classList.toggle("hidden", this.victoryMode !== "new");
      if (this.victoryMode !== "new") {
        document.getElementById("mp-victory-chars")?.classList.add("hidden");
      }

      const players = this.getVictoryPlayers();
      const getName = (id) =>
        CHARACTERS.find((c) => c.id === id)?.name || id;

      listEl.innerHTML = "";
      for (const pl of players) {
        const card = document.createElement("div");
        card.className = "mp-ready-card" + (pl.ready ? " is-ready" : "");
        const label = pl.slot === 0 ? "Хост" : `Игрок ${pl.slot + 1}`;
        const you = pl.slot === this.mySlot ? " (Ты)" : "";
        card.innerHTML = `<div>${label}${you}: ${getName(pl.charId)}</div><span class="mp-ready-badge">${pl.ready ? "Готов" : "Не готов"}</span>`;
        listEl.appendChild(card);
      }

      const me = players.find((x) => x.slot === this.mySlot);
      const myReady = !!(me && me.ready);
      if (readyBtn) {
        readyBtn.classList.toggle("active", myReady);
        readyBtn.textContent = myReady
          ? "Отменить готовность"
          : this.victoryMode === "new"
            ? "Готов (Новый забег)"
            : "Готов (Новая игра+)";
      }

      const myCharId = me ? me.charId : selectedCharId;
      document
        .querySelectorAll("#mp-victory-chars .mp-mini-char")
        .forEach((btn) =>
          btn.classList.toggle("selected", btn.dataset.id === myCharId),
        );
    }

    // Пульс соединения в любых состояниях (даже в паузе и при выборе способностей)
    tickHeartbeat(dt) {
      if (this.role === "client" && this.conn && this.conn.open) {
        this.pingTimer -= dt;
        if (this.pingTimer <= 0) {
          this.pingTimer = 1.0;
          this._clientSend(
            {
              type: "ping",
              ts: performance.now(),
              pingMs: this.pingMs,
            },
            false,
            true,
          );
        }
        // Повторный замер всех ретрансляторов каждые 6с, пока игра идёт через Relay
        if (!this.clientDcFastOpen && !this.clientDcOpen) {
          this.relayProbeTimer -= dt;
          if (this.relayProbeTimer <= 0) {
            this.relayProbeTimer = 6.0;
            this._probeAllRelays();
          }
        }
      } else if (
        this.role === "host" &&
        this.conns.size > 0 &&
        gameState !== STATE.MENU
      ) {
        const now = performance.now();
        for (const [slot, entry] of Array.from(this.conns.entries())) {
          if (now - entry.lastSeen > 8000) {
            this.onHostClientClose(slot);
          }
        }
      }
    }

    tickClientInput(dt) {
      if (this.role !== "client" || !this.conn || !this.conn.open) return;

      const q = (v) => Math.round((v || 0) * 20) / 20;
      const mv = getMoveInput();
      const sh = getShootInput();
      const mx = q(mv.mx);
      const my = q(mv.my);
      const sx = q(sh.sx);
      const sy = q(sh.sy);
      const rollNow = this.pendingRoll || isActionDown("roll") || touchInput.roll;

      const prev = this.lastInputSent;
      const changed =
        !prev ||
        prev.mx !== mx ||
        prev.my !== my ||
        prev.sx !== sx ||
        prev.sy !== sy ||
        rollNow;

      const now = performance.now();
      const elapsed = now - this.lastInputSendTs;
      const isP2P = this.clientDcFastOpen || this.clientDcOpen;
      const keepaliveMs =
        mx !== 0 || my !== 0 || sx !== 0 || sy !== 0
          ? isP2P
            ? 16
            : 33
          : 90;
      const minGapMs = rollNow || isP2P ? 0 : 12;

      if (!changed && elapsed < keepaliveMs) return;
      if (changed && elapsed < minGapMs) return;

      this.pendingRoll = false;
      touchInput.roll = false;
      this.lastInputSendTs = now;
      this.lastInputSent = { mx, my, sx, sy };

      this._clientSend(
        {
          type: "input",
          seq: ++this.inputSeq,
          mx,
          my,
          sx,
          sy,
          roll: rollNow,
        },
        !rollNow,
        true,
      );
    }

    tickHostState(game, dt) {
      if (this.role !== "host" || this.conns.size === 0) return;
      this.sendTimer -= dt;
      if (this.sendTimer > 0) return;

      let allFast = true;
      const curSig = game.getNetStaticSig();
      const needFull = [];
      const deltaList = [];

      for (const entry of this.conns.values()) {
        if (!entry.dcFastOpen && !entry.dcOpen) allFast = false;
        if (entry.lastStaticSig !== curSig) needFull.push(entry);
        else deltaList.push(entry);
      }
      this.sendTimer = allFast ? 0.016 : 0.033;

      // Полный снимок комнаты/карты отправляется только при смене комнаты, взрыве камня или подборе предмета
      if (needFull.length > 0) {
        const fullStr = JSON.stringify({
          type: "state",
          state: game.serializeNetState(true),
        });
        const fullMqtt = `{"_app":${fullStr}}`;
        for (const entry of needFull) {
          this._hostSendRaw(entry, fullStr, fullMqtt, false, false);
          entry.lastStaticSig = curSig;
        }
      }

      // Лёгкий дельта-снимок (в 4-6 раз меньше) летит по быстрому каналу без очередей
      if (deltaList.length > 0) {
        const deltaStr = JSON.stringify({
          type: "state",
          state: game.serializeNetState(false),
        });
        const deltaMqtt = `{"_app":${deltaStr}}`;
        for (const entry of deltaList) {
          this._hostSendRaw(entry, deltaStr, deltaMqtt, true, true);
        }
      }
    }
  }

  const net = new NetManager();

  // ====================================================================
  // 3D-РЕНДЕРЕР НА THREE.JS С ДЕТАЛИЗИРОВАННЫМИ 3D-МОДЕЛЯМИ И ТЕКСТУРАМИ
  // ====================================================================
  class Renderer3D {
    constructor() {
      this.container = document.getElementById("canvas-3d");
      this.scale = 1 / 30;
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color("#120c10");
      this.scene.fog = new THREE.FogExp2("#120c10", 0.016);

      this.camera = new THREE.PerspectiveCamera(
        42,
        CANVAS_W / CANVAS_H,
        0.1,
        120,
      );
      this.camera.position.set(0, 21.5, 18.8);
      this.camera.lookAt(0, 0, 1.1);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
      this.renderer.setSize(CANVAS_W, CANVAS_H, false);
      this.renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, 1.5),
      );
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.domElement.style.width = "100%";
      this.renderer.domElement.style.height = "100%";
      this.renderer.domElement.style.display = "block";
      this.container.innerHTML = "";
      this.container.appendChild(this.renderer.domElement);

      // Глубокое атмосферное освещение подземелья (без выбеленного пластикового пересвета)
      this.ambient = new THREE.AmbientLight("#d8c4b8", 0.38);
      this.scene.add(this.ambient);

      this.hemiLight = new THREE.HemisphereLight("#f2cba0", "#171022", 0.32);
      this.scene.add(this.hemiLight);

      this.dirLight = new THREE.DirectionalLight("#ffe6c4", 0.78);
      this.dirLight.position.set(9, 25, 11);
      this.dirLight.castShadow = true;
      const shadowSz = window.innerWidth <= 920 ? 512 : 1024;
      this.dirLight.shadow.mapSize.set(shadowSz, shadowSz);
      this.dirLight.shadow.bias = -0.0006;
      this.dirLight.shadow.camera.left = -22;
      this.dirLight.shadow.camera.right = 22;
      this.dirLight.shadow.camera.top = 18;
      this.dirLight.shadow.camera.bottom = -18;
      this.scene.add(this.dirLight);

      this.playerLight = new THREE.PointLight("#ffbe73", 1.05, 15.5, 1.35);
      this.scene.add(this.playerLight);

      this.roomGroup = new THREE.Group();
      this.dynamicGroup = new THREE.Group();
      this.scene.add(this.roomGroup, this.dynamicGroup);

      this.geo = {
        box: new THREE.BoxGeometry(1, 1, 1),
        sphere: new THREE.SphereGeometry(1, 20, 16),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
        cylBarrel: new THREE.CylinderGeometry(1, 1, 1, 24),
        cylSmooth: new THREE.CylinderGeometry(1, 1, 1, 36),
        cone: new THREE.ConeGeometry(0.5, 1, 20),
        ring: new THREE.RingGeometry(0.8, 1, 32),
        ringSmooth: new THREE.RingGeometry(0.84, 1, 48),
        torus: new THREE.TorusGeometry(0.9, 0.1, 12, 32),
        torusThin: new THREE.TorusGeometry(0.93, 0.07, 10, 32),
        octa: new THREE.OctahedronGeometry(1, 0),
        plane: new THREE.PlaneGeometry(1, 1),
      };
      this.menuParallax = { tx: 0, ty: 0, x: 0, y: 0 };
      this.menuHeroSwitch = { id: "", pop: 1 };
      this.matCache = new Map();
      this.floorMatCache = new Map();
      this.wallMatCache = new Map();
      this.propMatCache = new Map();
      this.boxGeoCache = new Map();
      this.itemTexCache = new Map();
      this.labelCache = new Map();
      this.torchFlames = [];
      this._meshPool = [];
      this._meshPoolIdx = 0;
      this._usedMeshes = 0;
      this._groupPool = [];
      this._groupPoolIdx = 0;
      this._usedGroups = 0;
      this._spritePool = [];
      this._spritePoolIdx = 0;
      this._usedSprites = 0;
      this._usePool = false;
      this._tmpVec3 = new THREE.Vector3();
      this._postBiomeColor = new THREE.Color("#ffd29d");
      this._initTactileTextures();
      this.diceMat = this.createDiceMaterial();
      this.crackMat = this.createCrackMaterial();
      this.lastRoomSig = "";
      this.initWallCutout();
      this.initAbyssFog();
      this.initPostShader();
      this.resize();
      window.addEventListener("resize", () => this.resize());
      window.addEventListener(
        "pointermove",
        (ev) => {
          if (gameState !== STATE.MENU || ev.pointerType !== "mouse") return;
          const w = window.innerWidth || 1;
          const h = window.innerHeight || 1;
          this.menuParallax.tx = clamp((ev.clientX / w) * 2 - 1, -1, 1);
          this.menuParallax.ty = clamp((ev.clientY / h) * 2 - 1, -1, 1);
        },
        { passive: true },
      );
      window.addEventListener("mouseleave", () => {
        this.menuParallax.tx = 0;
        this.menuParallax.ty = 0;
      });
      window.addEventListener("blur", () => {
        this.menuParallax.tx = 0;
        this.menuParallax.ty = 0;
      });
    }

    _prepTex(canvasEl, wrap = true, repeatX = 1, repeatY = 1) {
      const tex = new THREE.CanvasTexture(canvasEl);
      if (wrap) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
      }
      if (repeatX !== 1 || repeatY !== 1) {
        tex.repeat.set(repeatX, repeatY);
      }
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
      return tex;
    }

    // Мягкие 256px микро-текстуры с плавными переходами (без пикселизации и резкого шума)
    _initTactileTextures() {
      const makeGrain = (isMetal) => {
        const S = 256;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = S;
        bc.height = S;
        const bg = bc.getContext("2d");

        g.fillStyle = isMetal ? "#e6e6e8" : "#e7e5e2";
        g.fillRect(0, 0, S, S);
        bg.fillStyle = "#808080";
        bg.fillRect(0, 0, S, S);

        // Мягкие бесшовные перепады тона (рисуем с переносом через края, чтобы не было швов)
        const drawSoftBlob = (ctx2, x, y, r, colInner) => {
          for (const ox of [-S, 0, S]) {
            if (x + ox + r < 0 || x + ox - r > S) continue;
            for (const oy of [-S, 0, S]) {
              if (y + oy + r < 0 || y + oy - r > S) continue;
              const grd = ctx2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
              grd.addColorStop(0, colInner);
              grd.addColorStop(1, "rgba(0,0,0,0)");
              ctx2.fillStyle = grd;
              ctx2.beginPath();
              ctx2.arc(x + ox, y + oy, r, 0, Math.PI * 2);
              ctx2.fill();
            }
          }
        };

        for (let i = 0; i < 72; i++) {
          const x = this._hash2D(i, 3, isMetal ? 301 : 101) * S;
          const y = this._hash2D(i, 7, isMetal ? 307 : 107) * S;
          const r = 14 + this._hash2D(i, 11, isMetal ? 311 : 113) * 32;
          const dark = this._hash2D(i, 13, 19) > 0.5;
          drawSoftBlob(g, x, y, r, dark ? "rgba(0,0,0,0.045)" : "rgba(255,255,255,0.04)");
          drawSoftBlob(bg, x, y, r * 0.9, dark ? "rgba(40,40,40,0.14)" : "rgba(215,215,215,0.12)");
        }

        const count = isMetal ? 180 : 280;
        for (let i = 0; i < count; i++) {
          const x = this._hash2D(i, 21, isMetal ? 401 : 211) * S;
          const y = this._hash2D(i, 23, isMetal ? 409 : 223) * S;
          const r = isMetal
            ? 2.2 + this._hash2D(i, 29, 419) * 5.2
            : 1.8 + this._hash2D(i, 47, 227) * 4.2;
          const light = this._hash2D(i, 31, isMetal ? 421 : 229) > 0.48;
          drawSoftBlob(
            g,
            x,
            y,
            r,
            light ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.06)",
          );
          drawSoftBlob(
            bg,
            x,
            y,
            r,
            light ? "rgba(210,210,210,0.16)" : "rgba(55,55,55,0.18)",
          );
        }

        const mapTex = this._prepTex(c, true, 1.5, 1.5);
        const bumpTex = this._prepTex(bc, true, 1.5, 1.5);
        return { mapTex, bumpTex };
      };

      const matte = makeGrain(false);
      const metal = makeGrain(true);
      this.grainTex = matte.mapTex;
      this.grainBumpTex = matte.bumpTex;
      this.metalGrainTex = metal.mapTex;
      this.metalBumpTex = metal.bumpTex;

      // Бесшовные изотропные микро-текстуры для героев (ткань/кожа и сатинированный металл без полос и растяжений)
      const makeHeroTex = (kind) => {
        const S = 256;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = S;
        bc.height = S;
        const bg = bc.getContext("2d");

        g.fillStyle = kind === "metal" ? "#eeeeee" : "#edeae5";
        g.fillRect(0, 0, S, S);
        bg.fillStyle = "#808080";
        bg.fillRect(0, 0, S, S);

        const drawTiledBlob = (ctx2, x, y, r, colInner) => {
          for (const ox of [-S, 0, S]) {
            if (x + ox + r < 0 || x + ox - r > S) continue;
            for (const oy of [-S, 0, S]) {
              if (y + oy + r < 0 || y + oy - r > S) continue;
              const grd = ctx2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
              grd.addColorStop(0, colInner);
              grd.addColorStop(1, "rgba(0,0,0,0)");
              ctx2.fillStyle = grd;
              ctx2.beginPath();
              ctx2.arc(x + ox, y + oy, r, 0, Math.PI * 2);
              ctx2.fill();
            }
          }
        };

        if (kind === "cloth") {
          for (let i = 0; i < 84; i++) {
            const x = this._hash2D(i, 7, 811) * S;
            const y = this._hash2D(i, 13, 821) * S;
            const r = 14 + this._hash2D(i, 19, 827) * 32;
            const dark = this._hash2D(i, 23, 829) > 0.5;
            drawTiledBlob(g, x, y, r, dark ? "rgba(0,0,0,0.048)" : "rgba(255,250,242,0.04)");
          }
          for (let i = 0; i < 240; i++) {
            const x = this._hash2D(i, 29, 853) * S;
            const y = this._hash2D(i, 31, 857) * S;
            const r = 2.0 + this._hash2D(i, 37, 859) * 4.8;
            const light = this._hash2D(i, 41, 863) > 0.5;
            drawTiledBlob(g, x, y, r, light ? "rgba(255,252,245,0.05)" : "rgba(0,0,0,0.055)");
          }
        } else {
          for (let i = 0; i < 76; i++) {
            const x = this._hash2D(i, 5, 907) * S;
            const y = this._hash2D(i, 11, 911) * S;
            const r = 12 + this._hash2D(i, 17, 919) * 28;
            const light = this._hash2D(i, 29, 929) > 0.48;
            drawTiledBlob(g, x, y, r, light ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.065)");
          }
          for (let i = 0; i < 160; i++) {
            const x = this._hash2D(i, 31, 937) * S;
            const y = this._hash2D(i, 37, 941) * S;
            const r = 2.2 + this._hash2D(i, 43, 953) * 5.2;
            const light = i % 2 === 0;
            drawTiledBlob(g, x, y, r, light ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.055)");
          }
        }

        return {
          mapTex: this._prepTex(c, true, 1, 1),
          bumpTex: this._prepTex(bc, true, 1, 1),
        };
      };

      const hCloth = makeHeroTex("cloth");
      const hMetal = makeHeroTex("metal");
      this.heroClothTex = hCloth.mapTex;
      this.heroClothBumpTex = hCloth.bumpTex;
      this.heroMetalTex = hMetal.mapTex;
      this.heroMetalBumpTex = hMetal.bumpTex;
    }

    initWallCutout() {
      this._wallCutCache = new WeakMap();
      this._tmpVec3Edge = new THREE.Vector3();
      const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
      this.wallCutUniforms = {
        uCutRes: { value: new THREE.Vector2(1, 1) },
        uCutZ0: { value: innerH / 2 - 0.06 },
        uCut0: { value: new THREE.Vector4(0.5, 0.5, 0.16, 0.0) },
        uCut1: { value: new THREE.Vector4(0.5, 0.5, 0.16, 0.0) },
        uCut2: { value: new THREE.Vector4(0.5, 0.5, 0.16, 0.0) },
        uCut3: { value: new THREE.Vector4(0.5, 0.5, 0.16, 0.0) },
      };
    }

    getWallCutoutMat(baseMat, keepDepthWrite = true) {
      if (!baseMat) return baseMat;
      let pair = this._wallCutCache.get(baseMat);
      if (!pair) {
        pair = {};
        this._wallCutCache.set(baseMat, pair);
      }
      const key = keepDepthWrite ? "dw1" : "dw0";
      if (pair[key]) return pair[key];

      const mat = baseMat.clone();
      mat.transparent = true;
      mat.depthWrite = keepDepthWrite;
      const uniforms = this.wallCutUniforms;
      const showDots = keepDepthWrite;
      mat.customProgramCacheKey = () => `south_wall_cutout_v3_${baseMat.type}_${key}`;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uCutRes = uniforms.uCutRes;
        shader.uniforms.uCutZ0 = uniforms.uCutZ0;
        shader.uniforms.uCut0 = uniforms.uCut0;
        shader.uniforms.uCut1 = uniforms.uCut1;
        shader.uniforms.uCut2 = uniforms.uCut2;
        shader.uniforms.uCut3 = uniforms.uCut3;

        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
            varying vec3 vCutWorldPos;
            varying vec3 vCutWorldNorm;`,
          )
          .replace(
            "#include <project_vertex>",
            `#include <project_vertex>
            vCutWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vCutWorldNorm = normalize(mat3(modelMatrix) * normal);`,
          );

        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <common>",
          `#include <common>
          varying vec3 vCutWorldPos;
          varying vec3 vCutWorldNorm;
          uniform vec2 uCutRes;
          uniform float uCutZ0;
          uniform vec4 uCut0;
          uniform vec4 uCut1;
          uniform vec4 uCut2;
          uniform vec4 uCut3;
          float calcWallCutFactor(vec2 fragUv, float asp, vec4 c) {
            if (c.w <= 0.001 || c.z <= 0.001) return 0.0;
            vec2 d = (fragUv - c.xy) * vec2(asp, 1.0);
            float dist = length(d);
            float inside = 1.0 - smoothstep(c.z * 0.50, c.z, dist);
            return inside * c.w;
          }`,
        );

        const anchor = shader.fragmentShader.includes("#include <dithering_fragment>")
          ? "#include <dithering_fragment>"
          : "#include <premultiplied_alpha_fragment>";
        const dotsBlock = showDots
          ? `
            if (cut > 0.001) {
              vec3 wn = abs(normalize(vCutWorldNorm));
              vec2 dUV;
              if (wn.y > 0.5) {
                dUV = vec2(vCutWorldPos.x / 0.34, (vCutWorldPos.z - uCutZ0) / 0.34);
              } else if (wn.z > 0.5) {
                dUV = vec2(vCutWorldPos.x / 0.34, vCutWorldPos.y / 0.42);
              } else {
                dUV = vec2((vCutWorldPos.z - uCutZ0) / 0.34, vCutWorldPos.y / 0.42);
              }
              // Шахматное смещение рядов, чтобы точки мягко передавали 3D-объём без ощущения сетки
              dUV.x += mod(floor(dUV.y), 2.0) * 0.5;
              float distDot = length(fract(dUV) - 0.5);
              float dotMask = 1.0 - smoothstep(0.11, 0.20, distDot);

              float cellA = mix(1.0, 0.04, cut);
              float dotA = mix(1.0, 0.72, cut);
              float cutA = mix(cellA, dotA, dotMask);

              vec3 dotTint = gl_FragColor.rgb * 1.22 + vec3(0.12, 0.09, 0.07);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, dotTint, dotMask * cut * 0.58);
              gl_FragColor.a *= cutA;
            }`
          : `
            if (cut > 0.001) {
              gl_FragColor.a *= mix(1.0, 0.12, cut);
              if (gl_FragColor.a < 0.015) discard;
            }`;

        shader.fragmentShader = shader.fragmentShader.replace(
          anchor,
          `${anchor}
          {
            vec2 cutUv = gl_FragCoord.xy / max(uCutRes, vec2(1.0));
            float cutAsp = uCutRes.x / max(uCutRes.y, 1.0);
            float cut = 0.0;
            cut = max(cut, calcWallCutFactor(cutUv, cutAsp, uCut0));
            cut = max(cut, calcWallCutFactor(cutUv, cutAsp, uCut1));
            cut = max(cut, calcWallCutFactor(cutUv, cutAsp, uCut2));
            cut = max(cut, calcWallCutFactor(cutUv, cutAsp, uCut3));
            ${dotsBlock}
          }`,
        );
      };
      mat.needsUpdate = true;
      pair[key] = mat;
      return mat;
    }

    updateWallCutout(game) {
      if (!this.wallCutUniforms) return;
      const u = this.wallCutUniforms;
      const slots = [u.uCut0.value, u.uCut1.value, u.uCut2.value, u.uCut3.value];
      for (const s of slots) s.set(0.5, 0.5, 0.16, 0.0);
      if (!game) return;

      const rw = this.rt ? this.rt.width : this.renderer.domElement.width;
      const rh = this.rt ? this.rt.height : this.renderer.domElement.height;
      u.uCutRes.value.set(Math.max(1, rw), Math.max(1, rh));
      const aspect = rw / Math.max(1, rh);

      this.camera.updateMatrixWorld();
      const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
      const worldRadius = 3.6;

      const list = [];
      const me = game.getLocalPlayer ? game.getLocalPlayer() : game.player;
      if (me) list.push(me);
      if (game.getAllPlayers) {
        for (const pl of game.getAllPlayers()) {
          if (pl && !list.includes(pl) && (pl.alive !== false || pl === game.player)) {
            list.push(pl);
          }
        }
      }

      for (let i = 0; i < Math.min(4, list.length); i++) {
        const pl = list[i];
        const p3 = this.to3D(pl.x, pl.y, 0);
        const distToSouth = innerH / 2 - p3.z;
        let s = clamp((5.8 - distToSouth) / 3.0, 0, 1);
        s = s * s * (3 - 2 * s);
        if (s <= 0.001) continue;

        const c = this._tmpVec3.set(p3.x, 0.72, p3.z).project(this.camera);
        const e = this._tmpVec3Edge
          .set(p3.x + worldRadius, 0.72, p3.z)
          .project(this.camera);
        const ux = c.x * 0.5 + 0.5;
        const uy = c.y * 0.5 + 0.5;
        const ur = Math.max(0.08, Math.abs(e.x * 0.5 + 0.5 - ux) * aspect);
        slots[i].set(ux, uy, ur, s);
      }
    }

    initAbyssFog() {
      const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
      const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
      const wallT = 1.4;
      const halfW = innerW / 2 + wallT;
      const halfH = innerH / 2 + wallT;

      this.abyssFogGroup = new THREE.Group();
      this.abyssFogMats = [];

      const vertShader = `
        varying vec2 vWorldXZ;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `;

      const fragShader = `
        precision highp float;
        uniform float uTime;
        uniform vec2 uRoomHalf;
        uniform vec3 uFogColor;
        uniform vec3 uFogDeep;
        uniform vec2 uDrift;
        uniform float uInnerPad;
        uniform float uRamp;
        uniform float uLayerAlpha;
        uniform float uDensity;
        uniform float uSeed;
        varying vec2 vWorldXZ;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.53);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.52;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += amp * vnoise(p);
            p = rot * p * 2.02 + vec2(13.7, 9.2);
            amp *= 0.5;
          }
          return v;
        }

        float sdBox(vec2 p, vec2 b) {
          vec2 d = abs(p) - b;
          return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
        }

        void main() {
          float dist = sdBox(vWorldXZ, uRoomHalf);
          if (dist < uInnerPad - 0.05) discard;

          // Плавное появление сразу за внешними стенами и растворение вдали
          float innerMask = smoothstep(uInnerPad, uInnerPad + uRamp, dist);
          float outerMask = smoothstep(32.0, 4.5, dist);

          // Мягкий вырез перед порогом южной двери, чтобы не перекрывать проём
          float southDoorCut = 1.0;
          if (vWorldXZ.y > uRoomHalf.y - 0.1) {
            float dx = abs(vWorldXZ.x);
            float dz = vWorldXZ.y - uRoomHalf.y;
            float doorZone = (1.0 - smoothstep(1.35, 2.35, dx)) * (1.0 - smoothstep(0.1, 1.45, dz));
            southDoorCut = 1.0 - doorZone * 0.72;
          }

          vec2 uv = vWorldXZ * 0.14 + vec2(uSeed * 3.7, uSeed * 2.1);
          vec2 warp = vec2(
            fbm(uv + uDrift * uTime * 0.65),
            fbm(uv * 1.15 - uDrift.yx * uTime * 0.55 + vec2(4.3, 1.9))
          );
          float clouds = fbm(uv * 1.15 + warp * 1.15 + uDrift * uTime);
          float wisps = smoothstep(0.24, 0.82, clouds);

          // Тёплый отблеск света комнаты у самых стен + глубокая дымка дальше
          float wallGlow = exp(-max(0.0, dist - uInnerPad) * 0.24);
          vec3 col = mix(uFogDeep, uFogColor, clamp(wisps * 0.85 + wallGlow * 0.35, 0.0, 1.0));

          float alpha = innerMask * outerMask * southDoorCut * (0.28 + 0.72 * wisps) * uLayerAlpha * uDensity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
        }
      `;

      const fogGeo = new THREE.PlaneGeometry(120, 100);
      const layers = [
        { y: 0.08, pad: 0.02, ramp: 2.3, alpha: 0.72, drift: [0.048, -0.024], seed: 1.0, order: 1 },
        { y: 1.15, pad: 1.05, ramp: 3.9, alpha: 0.44, drift: [-0.036, 0.028], seed: 5.4, order: 2 },
      ];

      for (const l of layers) {
        const mat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: {
            uTime: { value: 0 },
            uRoomHalf: { value: new THREE.Vector2(halfW, halfH) },
            uFogColor: { value: new THREE.Color("#7d5c50") },
            uFogDeep: { value: new THREE.Color("#3b2724") },
            uDrift: { value: new THREE.Vector2(l.drift[0], l.drift[1]) },
            uInnerPad: { value: l.pad },
            uRamp: { value: l.ramp },
            uLayerAlpha: { value: l.alpha },
            uDensity: { value: 1.0 },
            uSeed: { value: l.seed },
          },
          vertexShader: vertShader,
          fragmentShader: fragShader,
        });
        const mesh = new THREE.Mesh(fogGeo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(0, l.y, 0);
        mesh.renderOrder = l.order;
        mesh.frustumCulled = false;
        this.abyssFogGroup.add(mesh);
        this.abyssFogMats.push(mat);
      }

      this.scene.add(this.abyssFogGroup);
    }

    updateAbyssFog(timeSec, fogColorHex, fogDeepHex, density = 1.0) {
      if (!this.abyssFogMats || !this.abyssFogMats.length) return;
      for (let i = 0; i < this.abyssFogMats.length; i++) {
        const u = this.abyssFogMats[i].uniforms;
        u.uTime.value = timeSec;
        u.uFogColor.value.set(fogColorHex);
        u.uFogDeep.value.set(fogDeepHex);
        u.uDensity.value = density;
      }
    }

    initPostShader() {
      try {
        const w = Math.max(1, Math.floor(window.innerWidth * Math.min(window.devicePixelRatio || 1, 1.5)));
        const h = Math.max(1, Math.floor(window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.5)));
        this.rt = new THREE.WebGLRenderTarget(w, h, {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat,
        });
        this.postScene = new THREE.Scene();
        this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.postMat = new THREE.ShaderMaterial({
          depthTest: false,
          depthWrite: false,
          uniforms: {
            tDiffuse: { value: this.rt.texture },
            uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
            uTime: { value: 0 },
            uPlayerUv: { value: new THREE.Vector2(0.5, 0.5) },
            uBiomeTint: { value: new THREE.Color("#ffd099") },
            uShadowTint: { value: new THREE.Color("#160e20") },
            uLowHp: { value: 0 },
            uHitPulse: { value: 0 },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = vec4(position.xy, 0.0, 1.0);
            }
          `,
          fragmentShader: `
            precision highp float;
            uniform sampler2D tDiffuse;
            uniform vec2 uTexel;
            uniform float uTime;
            uniform vec2 uPlayerUv;
            uniform vec3 uBiomeTint;
            uniform vec3 uShadowTint;
            uniform float uLowHp;
            uniform float uHitPulse;
            varying vec2 vUv;

            float lumaOf(vec3 c) {
              return dot(c, vec3(0.299, 0.587, 0.114));
            }

            vec3 extractBright(vec3 c) {
              float l = lumaOf(c);
              return c * smoothstep(0.68, 1.08, l);
            }

            float hash21(vec2 p) {
              p = fract(p * vec2(123.34, 456.21));
              p += dot(p, p + 45.32);
              return fract(p.x * p.y);
            }

            void main() {
              vec2 toCenter = vUv - 0.5;
              vec2 abOff = toCenter * uHitPulse * 0.01;
              vec3 base;
              base.r = texture2D(tDiffuse, clamp(vUv + abOff, 0.001, 0.999)).r;
              base.g = texture2D(tDiffuse, vUv).g;
              base.b = texture2D(tDiffuse, clamp(vUv - abOff, 0.001, 0.999)).b;

              // 1. Деликатная чернильная обводка контуров (убирает «пластмассовый» 3D-вид, стиль тёмного фэнтези)
              vec2 px = uTexel * 1.25;
              float lC = lumaOf(base);
              float lN = lumaOf(texture2D(tDiffuse, clamp(vUv + vec2(0.0, px.y), 0.001, 0.999)).rgb);
              float lS = lumaOf(texture2D(tDiffuse, clamp(vUv - vec2(0.0, px.y), 0.001, 0.999)).rgb);
              float lE = lumaOf(texture2D(tDiffuse, clamp(vUv + vec2(px.x, 0.0), 0.001, 0.999)).rgb);
              float lW = lumaOf(texture2D(tDiffuse, clamp(vUv - vec2(px.x, 0.0), 0.001, 0.999)).rgb);
              float edge = abs(lN - lS) + abs(lE - lW) + abs(4.0 * lC - (lN + lS + lE + lW)) * 0.35;
              float ink = smoothstep(0.11, 0.36, edge) * 0.22;

              // 2. Избирательный мягкий bloom только для огня, слёз, лучей и магии
              vec3 glow = vec3(0.0);
              vec2 t2 = uTexel * 2.5;
              vec2 t5 = uTexel * 5.6;
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( t2.x,  0.0), 0.001, 0.999)).rgb);
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-t2.x,  0.0), 0.001, 0.999)).rgb);
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( 0.0,  t2.y), 0.001, 0.999)).rgb);
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( 0.0, -t2.y), 0.001, 0.999)).rgb);
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( t5.x,  t5.y), 0.001, 0.999)).rgb) * 0.72;
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-t5.x,  t5.y), 0.001, 0.999)).rgb) * 0.72;
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( t5.x, -t5.y), 0.001, 0.999)).rgb) * 0.72;
              glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-t5.x, -t5.y), 0.001, 0.999)).rgb) * 0.72;
              glow *= 0.145;

              // 3. Живое мерцание факела героя + тёплый ореол + холодные глубокие тени (split-toning)
              float flicker = 0.95 + 0.05 * sin(uTime * 6.4) * cos(uTime * 10.9);
              float pDist = length((vUv - uPlayerUv) * vec2(1.48, 1.0));
              float torch = smoothstep(0.58, 0.0, pDist) * flicker;

              vec3 col = base * (1.0 - ink);
              col = mix(col, col * (vec3(0.86) + uBiomeTint * 0.28), torch * 0.42);
              col += base * uBiomeTint * (torch * 0.11);
              col += glow;

              // Глубокое тонирование теней оттенком подземелья (вместо серого мыла)
              float lum = lumaOf(col);
              float shadowMask = smoothstep(0.42, 0.04, lum);
              col = mix(col, col * 0.82 + uShadowTint * 0.34, shadowMask * 0.52);

              // Сбалансированный готический ACES-контраст (без выбеливания пола!)
              col = max(vec3(0.0), col);
              col = (col * (2.05 * col + 0.03)) / (col * (2.02 * col + 0.48) + 0.07);
              float lPost = lumaOf(col);
              col = mix(vec3(lPost), col, 1.14);

              // 4. Тончайшее органическое зерно камня
              float grain = (hash21(floor(vUv / uTexel) * 0.5 + fract(uTime * 0.25)) - 0.5) * 0.02;
              col += grain;

              // 5. Глубокая готическая виньетка подземелья + алый пульс при 1 HP
              float vig = smoothstep(0.94, 0.28, length(toCenter * vec2(1.16, 1.08)));
              col *= mix(0.58, 1.03, vig);
              if (uLowHp > 0.01) {
                float edge = smoothstep(0.30, 0.84, length(toCenter));
                float pulse = 0.52 + 0.48 * sin(uTime * 5.0);
                col += vec3(0.38, 0.025, 0.055) * edge * uLowHp * pulse;
              }

              gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
            }
          `,
        });
        this.postQuad = new THREE.Mesh(
          new THREE.PlaneGeometry(2, 2),
          this.postMat,
        );
        this.postScene.add(this.postQuad);
      } catch (e) {
        this.rt = null;
        this.postMat = null;
      }
    }

    resize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const maxDpr = w <= 920 ? 1.25 : 1.5;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      this.dpr = dpr;
      const aspect = w / Math.max(1, h);

      this.camZoom = aspect < 1.38 ? clamp(1.44 / aspect, 1, 2.55) : 1;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);

      // Чёткий 2D-холст и рендер-таргет шейдера в оптимизированном разрешении экрана
      const cw = Math.max(1, Math.floor(w * dpr));
      const ch = Math.max(1, Math.floor(h * dpr));
      if (this.rt) {
        this.rt.setSize(cw, ch);
        if (this.postMat && this.postMat.uniforms && this.postMat.uniforms.uTexel) {
          this.postMat.uniforms.uTexel.value.set(1 / cw, 1 / ch);
        }
      }
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    to3D(x, y, h = 0) {
      return {
        x: (x - CANVAS_W / 2) * this.scale,
        y: h * this.scale,
        z: (y - CANVAS_H / 2) * this.scale,
      };
    }

    projectTo2D(x, y, h = 0) {
      const v = this._tmpVec3;
      v.set(
        (x - CANVAS_W / 2) * this.scale,
        h * this.scale,
        (y - CANVAS_H / 2) * this.scale,
      ).project(this.camera);
      return {
        x: (v.x * 0.5 + 0.5) * window.innerWidth,
        y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      };
    }

    _hash2D(x, y, seed = 1) {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    }

    _shadeHex(hex, delta) {
      const h = (hex || "#666666").replace("#", "");
      const num = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16) || 0x666666;
      const r = clamp(((num >> 16) & 255) + delta, 0, 255);
      const g = clamp(((num >> 8) & 255) + delta, 0, 255);
      const b = clamp((num & 255) + delta, 0, 255);
      return `rgb(${r},${g},${b})`;
    }

    getFloorMat(colA, colB, roomType = "normal", tier = 0) {
      const key = `${colA}_${colB}_${roomType}_${tier}`;
      let mat = this.floorMatCache.get(key);
      if (!mat) {
        const tileSz = window.innerWidth <= 920 ? 96 : 128;
        const W = GRID_COLS * tileSz;
        const H = GRID_ROWS * tileSz;
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = W;
        bc.height = H;
        const bg = bc.getContext("2d");

        // Тёмный каменный раствор между плитами
        g.fillStyle = this._shadeHex(colB, -42);
        g.fillRect(0, 0, W, H);
        bg.fillStyle = "#1a1a1a";
        bg.fillRect(0, 0, W, H);

        for (let r = 0; r < GRID_ROWS; r++) {
          for (let col = 0; col < GRID_COLS; col++) {
            const tx = col * tileSz;
            const ty = r * tileSz;
            const rnd = this._hash2D(col, r, tier * 17 + 3);
            const baseCol = (r + col) % 2 === 1 ? colB : colA;
            // Приглушаем базовый тон, чтобы камень был глубоким и не выглядел белым пластиком
            const toneShift = Math.round((rnd - 0.5) * 18) - 10;

            // Делим часть плит на неровную кладку (1 крупная плита или 2 состыкованных камня)
            const splitH = rnd > 0.72;
            const splitV = !splitH && rnd < 0.24;
            const subRects = splitH
              ? [
                  [tx + 3, ty + 3, tileSz - 6, tileSz * 0.5 - 4],
                  [tx + 3, ty + tileSz * 0.5 + 1, tileSz - 6, tileSz * 0.5 - 4],
                ]
              : splitV
                ? [
                    [tx + 3, ty + 3, tileSz * 0.5 - 4, tileSz - 6],
                    [tx + tileSz * 0.5 + 1, ty + 3, tileSz * 0.5 - 4, tileSz - 6],
                  ]
                : [[tx + 3, ty + 3, tileSz - 6, tileSz - 6]];

            subRects.forEach(([rx, ry, rw, rh], si) => {
              const sShift = toneShift + (si ? -5 : 3);
              g.fillStyle = this._shadeHex(baseCol, sShift);
              g.fillRect(rx, ry, rw, rh);

              // Смягчённые потёртые края камня (без стерильных белых полос)
              g.fillStyle = "rgba(255,244,228,0.06)";
              g.fillRect(rx, ry, rw, 2);
              g.fillRect(rx, ry, 2, rh);
              g.fillStyle = "rgba(0,0,0,0.26)";
              g.fillRect(rx, ry + rh - 2.5, rw, 2.5);
              g.fillRect(rx + rw - 2.5, ry, 2.5, rh);

              // Рельеф плиты в bump-карте
              const bVal = clamp(150 + sShift * 2, 90, 210);
              bg.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
              bg.fillRect(rx, ry, rw, rh);
            });

            // Органические пятна сырости, сажи и выветривания камня
            for (let m = 0; m < 4; m++) {
              const mx0 = tx + 6 + this._hash2D(col * 11 + m, r * 13, 71) * (tileSz - 12);
              const my0 = ty + 6 + this._hash2D(col * 13, r * 11 + m, 79) * (tileSz - 12);
              const mr = 6 + this._hash2D(col + m, r + m, 83) * 14;
              const isDark = this._hash2D(m, col * 5 + r, 89) > 0.35;
              g.fillStyle = isDark ? "rgba(0,0,0,0.085)" : "rgba(255,240,220,0.045)";
              g.beginPath();
              g.arc(mx0, my0, mr, 0, Math.PI * 2);
              g.fill();
              bg.fillStyle = isDark ? "rgba(40,40,40,0.18)" : "rgba(210,210,210,0.15)";
              bg.beginPath();
              bg.arc(mx0, my0, mr * 0.7, 0, Math.PI * 2);
              bg.fill();
            }

            // Мягкая минеральная зернистость камня (без пиксельной крошки)
            const spScale = tileSz / 64;
            for (let s = 0; s < 24; s++) {
              const sx = tx + 5 * spScale + this._hash2D(col * 19 + s, r * 7, 11) * (tileSz - 10 * spScale);
              const sy = ty + 5 * spScale + this._hash2D(col * 7, r * 23 + s, 19) * (tileSz - 10 * spScale);
              const sr = (1.2 + this._hash2D(col + s, r + s, 29) * 2.6) * spScale;
              const bright = this._hash2D(s, col * 3 + r, 37) > 0.62;
              g.fillStyle = bright ? "rgba(255,245,230,0.045)" : "rgba(0,0,0,0.095)";
              g.beginPath();
              g.arc(sx, sy, sr, 0, Math.PI * 2);
              g.fill();
              bg.fillStyle = bright ? "rgba(220,220,220,0.18)" : "rgba(35,35,35,0.24)";
              bg.beginPath();
              bg.arc(sx, sy, sr, 0, Math.PI * 2);
              bg.fill();
            }

            // Процедурные трещины и сколы углов
            if (rnd > 0.56) {
              const cx0 = tx + 8 + this._hash2D(col, r, 41) * (tileSz - 16);
              const cy0 = ty + 8 + this._hash2D(col, r, 43) * (tileSz - 16);
              const cx1 = cx0 + (this._hash2D(col, r, 47) - 0.5) * 30;
              const cy1 = cy0 + (this._hash2D(col, r, 53) - 0.5) * 30;
              const cx2 = cx1 + (this._hash2D(col, r, 59) - 0.5) * 20;
              const cy2 = cy1 + (this._hash2D(col, r, 61) - 0.5) * 20;
              g.strokeStyle =
                tier === 5
                  ? "rgba(255,115,30,0.36)"
                  : tier === 4
                    ? "rgba(180,240,255,0.3)"
                    : "rgba(10,6,10,0.38)";
              g.lineWidth = 1.6;
              g.beginPath();
              g.moveTo(cx0, cy0);
              g.lineTo(cx1, cy1);
              g.lineTo(cx2, cy2);
              g.stroke();
              bg.strokeStyle = "#101010";
              bg.lineWidth = 2.4;
              bg.beginPath();
              bg.moveTo(cx0, cy0);
              bg.lineTo(cx1, cy1);
              bg.lineTo(cx2, cy2);
              bg.stroke();
            }

            // Биомные детали (мох в швах, иней, пепел, соборная резьба)
            if ((tier === 0 || tier === 2) && rnd < 0.3) {
              g.fillStyle = "rgba(74, 126, 62, 0.24)";
              g.beginPath();
              g.arc(tx + 5, ty + 5, 5 + rnd * 15, 0, Math.PI * 2);
              g.fill();
            } else if (tier === 1 && rnd < 0.3) {
              g.fillStyle = "rgba(18, 22, 28, 0.2)";
              g.beginPath();
              g.arc(tx + tileSz * 0.5, ty + tileSz * 0.5, 10 + rnd * 14, 0, Math.PI * 2);
              g.fill();
            } else if (tier === 4 && rnd < 0.38) {
              g.strokeStyle = "rgba(200, 245, 255, 0.2)";
              g.lineWidth = 1.2;
              g.beginPath();
              g.moveTo(tx + 8, ty + 8);
              g.lineTo(tx + 24, ty + 22);
              g.moveTo(tx + 18, ty + 10);
              g.lineTo(tx + 12, ty + 24);
              g.stroke();
            } else if (tier === 6) {
              g.strokeStyle = "rgba(245, 196, 81, 0.11)";
              g.lineWidth = 1;
              g.strokeRect(tx + 6, ty + 6, tileSz - 12, tileSz - 12);
            }
          }
        }

        // Уникальная резьба пола по типу комнаты (масштабируем под разрешение плитки)
        const rSc = tileSz / 64;
        g.save();
        g.scale(rSc, rSc);
        const mx = (W / rSc) / 2;
        const my = (H / rSc) / 2;
        if (roomType === "boss" || roomType === "final") {
          g.save();
          g.strokeStyle = roomType === "final" ? "rgba(199, 125, 255, 0.3)" : "rgba(220, 52, 66, 0.28)";
          g.lineWidth = 4;
          g.beginPath();
          g.arc(mx, my, 130, 0, Math.PI * 2);
          g.stroke();
          g.lineWidth = 2;
          g.setLineDash([12, 8]);
          g.beginPath();
          g.arc(mx, my, 102, 0, Math.PI * 2);
          g.stroke();
          g.setLineDash([]);
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            g.beginPath();
            g.moveTo(mx + Math.cos(a) * 102, my + Math.sin(a) * 102);
            g.lineTo(mx + Math.cos(a) * 130, my + Math.sin(a) * 130);
            g.stroke();
          }
          g.restore();
        } else if (roomType === "shop") {
          g.save();
          g.fillStyle = "rgba(116, 22, 38, 0.48)";
          g.fillRect(mx - 250, my - 76, 500, 162);
          g.strokeStyle = "rgba(245, 196, 81, 0.56)";
          g.lineWidth = 3;
          g.strokeRect(mx - 244, my - 70, 488, 150);
          g.strokeStyle = "rgba(245, 196, 81, 0.24)";
          g.lineWidth = 1.5;
          g.strokeRect(mx - 234, my - 60, 468, 130);
          g.restore();
        } else if (roomType === "treasure") {
          g.save();
          g.strokeStyle = "rgba(255, 209, 102, 0.34)";
          g.lineWidth = 3;
          g.beginPath();
          g.arc(mx, my, 82, 0, Math.PI * 2);
          g.stroke();
          for (let k = 0; k < 12; k++) {
            const a = (k * Math.PI) / 6;
            g.beginPath();
            g.moveTo(mx + Math.cos(a) * 48, my + Math.sin(a) * 48);
            g.lineTo(mx + Math.cos(a) * 82, my + Math.sin(a) * 82);
            g.stroke();
          }
          g.restore();
        } else if (roomType === "altar") {
          // Алтарь: готическая роза компаса (двойной круг + два перекрещённых ромба / октограмма)
          g.save();
          g.strokeStyle = "rgba(255, 138, 76, 0.34)";
          g.lineWidth = 3;
          g.beginPath();
          g.arc(mx, my, 98, 0, Math.PI * 2);
          g.stroke();
          g.lineWidth = 1.8;
          g.beginPath();
          g.arc(mx, my, 62, 0, Math.PI * 2);
          g.stroke();
          // Два квадрата под углом 45° (8-гранный медальон)
          for (const rot of [0, Math.PI / 4]) {
            g.beginPath();
            for (let k = 0; k < 4; k++) {
              const a = rot + (k * Math.PI) / 2;
              const px = mx + Math.cos(a) * 86;
              const py = my + Math.sin(a) * 86;
              k === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
            }
            g.closePath();
            g.stroke();
          }
          // 4 кардинальных указателя
          g.lineWidth = 2.2;
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            g.beginPath();
            g.moveTo(mx + Math.cos(a) * 62, my + Math.sin(a) * 62);
            g.lineTo(mx + Math.cos(a) * 112, my + Math.sin(a) * 112);
            g.stroke();
          }
          g.restore();
        } else if (roomType === "crypt") {
          // Склеп Элиты: резной каменный восьмиугольный щит с диагональными клинками
          g.save();
          g.strokeStyle = "rgba(196, 69, 178, 0.34)";
          g.lineWidth = 3;
          for (const rad of [100, 74]) {
            g.beginPath();
            for (let k = 0; k < 8; k++) {
              const a = Math.PI / 8 + (k * Math.PI) / 4;
              const px = mx + Math.cos(a) * rad;
              const py = my + Math.sin(a) * rad;
              k === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
            }
            g.closePath();
            g.stroke();
            g.lineWidth = 1.8;
          }
          for (let k = 0; k < 4; k++) {
            const a = Math.PI / 4 + (k * Math.PI) / 2;
            g.beginPath();
            g.moveTo(mx + Math.cos(a) * 26, my + Math.sin(a) * 26);
            g.lineTo(mx + Math.cos(a) * 92, my + Math.sin(a) * 92);
            g.stroke();
          }
          g.restore();
        } else if (roomType === "secret") {
          // Секретная комната: концентрический узор лабиринта с ромбом-ключом в центре
          g.save();
          g.strokeStyle = "rgba(199, 125, 255, 0.36)";
          g.lineWidth = 2.8;
          for (let ring = 0; ring < 3; ring++) {
            const r = 42 + ring * 26;
            const gapStart = ring * 1.1;
            g.beginPath();
            g.arc(mx, my, r, gapStart, gapStart + Math.PI * 1.55);
            g.stroke();
          }
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(mx, my - 26);
          g.lineTo(mx + 26, my);
          g.lineTo(mx, my + 26);
          g.lineTo(mx - 26, my);
          g.closePath();
          g.stroke();
          g.restore();
        }

        g.restore();

        // Глубокое впечённое затенение (Ambient Occlusion) вдоль всех 4 стен и углов
        const aoTop = g.createLinearGradient(0, 0, 0, 72);
        aoTop.addColorStop(0, "rgba(0,0,0,0.56)");
        aoTop.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = aoTop;
        g.fillRect(0, 0, W, 72);

        const aoBot = g.createLinearGradient(0, H, 0, H - 72);
        aoBot.addColorStop(0, "rgba(0,0,0,0.54)");
        aoBot.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = aoBot;
        g.fillRect(0, H - 72, W, 72);

        const aoL = g.createLinearGradient(0, 0, 72, 0);
        aoL.addColorStop(0, "rgba(0,0,0,0.54)");
        aoL.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = aoL;
        g.fillRect(0, 0, 72, H);

        const aoR = g.createLinearGradient(W, 0, W - 72, 0);
        aoR.addColorStop(0, "rgba(0,0,0,0.54)");
        aoR.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = aoR;
        g.fillRect(W - 72, 0, 72, H);

        const tex = this._prepTex(c, false);
        const bump = this._prepTex(bc, false);

        mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: bump,
          bumpScale: 0.14,
          roughness: tier === 4 ? 0.56 : 0.94,
          metalness: tier === 4 ? 0.12 : 0.02,
        });
        this.floorMatCache.set(key, mat);
      }
      return mat;
    }

    // Кэшированный BoxGeometry с мировыми 1:1 UV на всех 6 гранях (гарантированно 0 растяжений текстур!)
    getTiledBoxGeo(sx, sy, sz, tileU = 1.6, tileV = 1.6) {
      const k = `${Math.round(sx * 100)}_${Math.round(sy * 100)}_${Math.round(sz * 100)}_${Math.round(tileU * 100)}_${Math.round(tileV * 100)}`;
      let geo = this.boxGeoCache.get(k);
      if (!geo) {
        geo = new THREE.BoxGeometry(sx, sy, sz);
        const uv = geo.attributes.uv;
        const faceDims = [
          [sz, sy], // +X
          [sz, sy], // -X
          [sx, sz], // +Y
          [sx, sz], // -Y
          [sx, sy], // +Z
          [sx, sy], // -Z
        ];
        for (let f = 0; f < 6; f++) {
          const [fw, fh] = faceDims[f];
          const su = fw / Math.max(0.05, tileU);
          const sv = fh / Math.max(0.05, tileV);
          for (let v = 0; v < 4; v++) {
            const idx = f * 4 + v;
            uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
          }
        }
        uv.needsUpdate = true;
        this.boxGeoCache.set(k, geo);
      }
      return geo;
    }

    addTiledBox(parent, mat, sx, sy, sz, px, py, pz, tileU = 1.6, tileV = 1.6, cast = false, receive = false) {
      const geo = this.getTiledBoxGeo(sx, sy, sz, tileU, tileV);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = cast;
      m.receiveShadow = receive;
      parent.add(m);
      return m;
    }

    getWallMat(wallCol, wallDark) {
      const key = `w_${wallCol}_${wallDark}`;
      let mat = this.wallMatCache.get(key);
      if (!mat) {
        const W = 512;
        const H = 256;
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = W;
        bc.height = H;
        const bg = bc.getContext("2d");

        g.fillStyle = wallDark || this._shadeHex(wallCol, -36);
        g.fillRect(0, 0, W, H);
        bg.fillStyle = "#141414";
        bg.fillRect(0, 0, W, H);

        const rows = 4;
        const cols = 4;
        const bh = H / rows;
        const bw = W / cols;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (bw * 0.5);
          for (let col = -1; col <= cols; col++) {
            const x = col * bw + offset;
            const y = r * bh;
            const rnd = this._hash2D(((col % cols) + cols) % cols + 10, r + 5, 73);
            const delta = Math.round((rnd - 0.5) * 22) - 6;
            g.fillStyle = this._shadeHex(wallCol, delta);
            g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
            g.fillStyle = "rgba(255,244,228,0.07)";
            g.fillRect(x + 2, y + 2, bw - 4, 2);
            g.fillStyle = "rgba(0,0,0,0.28)";
            g.fillRect(x + 2, y + bh - 4, bw - 4, 2);

            for (let s = 0; s < 10; s++) {
              const sx = x + 4 + this._hash2D(col * 7 + s, r * 11, 131) * (bw - 8);
              const sy = y + 4 + this._hash2D(col * 11, r * 7 + s, 137) * (bh - 8);
              g.fillStyle = s % 2 ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.06)";
              g.fillRect(sx, sy, 2, 2);
            }

            const bv = clamp(160 + delta * 2, 95, 215);
            bg.fillStyle = `rgb(${bv},${bv},${bv})`;
            bg.fillRect(x + 2, y + 2, bw - 4, bh - 4);
          }
        }

        const tex = this._prepTex(c, true);
        const bump = this._prepTex(bc, true);

        mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: bump,
          bumpScale: 0.16,
          roughness: 0.94,
          metalness: 0.03,
        });
        this.wallMatCache.set(key, mat);
      }
      return mat;
    }

    // Бесшовная квадратная кладка каменных плит для карнизов и угловых пилястр (без растяжений!)
    getCapMat(wallDark, wallCol) {
      const key = `cap_${wallDark}_${wallCol}`;
      let mat = this.wallMatCache.get(key);
      if (!mat) {
        const S = 256;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = S;
        bc.height = S;
        const bg = bc.getContext("2d");

        const base = wallDark || this._shadeHex(wallCol, -28);
        g.fillStyle = this._shadeHex(base, -26);
        g.fillRect(0, 0, S, S);
        bg.fillStyle = "#1c1c1c";
        bg.fillRect(0, 0, S, S);

        const half = S / 2;
        for (let r = 0; r < 2; r++) {
          for (let col = 0; col < 2; col++) {
            const x = col * half;
            const y = r * half;
            const rnd = this._hash2D(col + 3, r + 7, 173);
            const d = Math.round((rnd - 0.5) * 16);
            g.fillStyle = this._shadeHex(base, d);
            g.fillRect(x + 2, y + 2, half - 4, half - 4);
            g.fillStyle = "rgba(255,244,225,0.07)";
            g.fillRect(x + 2, y + 2, half - 4, 2);
            g.fillRect(x + 2, y + 2, 2, half - 4);
            g.fillStyle = "rgba(0,0,0,0.3)";
            g.fillRect(x + 2, y + half - 4, half - 4, 2);
            g.fillRect(x + half - 4, y + 2, 2, half - 4);

            for (let k = 0; k < 18; k++) {
              const px = x + 4 + this._hash2D(col * 19 + k, r * 11, 179) * (half - 8);
              const py = y + 4 + this._hash2D(col * 11, r * 17 + k, 181) * (half - 8);
              g.fillStyle = k % 3 ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.06)";
              g.fillRect(px, py, 2.2, 2.2);
            }
            const bv = clamp(150 + d * 2, 95, 205);
            bg.fillStyle = `rgb(${bv},${bv},${bv})`;
            bg.fillRect(x + 2, y + 2, half - 4, half - 4);
          }
        }

        const tex = this._prepTex(c, true);
        const bump = this._prepTex(bc, true);

        mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: bump,
          bumpScale: 0.15,
          roughness: 0.92,
          metalness: 0.04,
        });
        this.wallMatCache.set(key, mat);
      }
      return mat;
    }

    // Изотропная резная каменная/дубовая фактура дверной рамы (без полос и растяжений!)
    getDoorFrameMat(frameCol) {
      const key = `dframe_${frameCol}`;
      let mat = this.propMatCache.get(key);
      if (!mat) {
        const S = 256;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d");
        const bc = document.createElement("canvas");
        bc.width = S;
        bc.height = S;
        const bg = bc.getContext("2d");

        g.fillStyle = this._shadeHex(frameCol, -12);
        g.fillRect(0, 0, S, S);
        bg.fillStyle = "#888888";
        bg.fillRect(0, 0, S, S);

        // Изотропные сколы, потёртости и каменное/древесное зерно
        for (let i = 0; i < 60; i++) {
          const x = this._hash2D(i, 3, 251) * S;
          const y = this._hash2D(i, 7, 257) * S;
          const r = 4 + this._hash2D(i, 11, 263) * 12;
          const d = Math.round((this._hash2D(i, 13, 269) - 0.5) * 26) - 6;
          g.fillStyle = this._shadeHex(frameCol, d);
          g.globalAlpha = 0.45;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
          bg.fillStyle = `rgb(${128 + d * 2},${128 + d * 2},${128 + d * 2})`;
          bg.globalAlpha = 0.4;
          bg.beginPath();
          bg.arc(x, y, r * 0.85, 0, Math.PI * 2);
          bg.fill();
        }
        g.globalAlpha = 1;
        bg.globalAlpha = 1;

        for (let i = 0; i < 240; i++) {
          const x = this._hash2D(i, 17, 271) * S;
          const y = this._hash2D(i, 19, 277) * S;
          const sz = 1 + this._hash2D(i, 23, 281) * 2.2;
          const dark = this._hash2D(i, 29, 283) > 0.48;
          g.fillStyle = dark ? "rgba(0,0,0,0.14)" : "rgba(255,244,225,0.08)";
          g.fillRect(x, y, sz, sz);
          bg.fillStyle = dark ? "rgba(35,35,35,0.35)" : "rgba(220,220,220,0.28)";
          bg.fillRect(x, y, sz, sz);
        }

        const tex = this._prepTex(c, true);
        const bump = this._prepTex(bc, true);

        mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: bump,
          bumpScale: 0.12,
          roughness: 0.86,
          metalness: 0.1,
        });
        this.propMatCache.set(key, mat);
      }
      return mat;
    }

    getRockMat(rockCol) {
      const key = `rock_v2_${rockCol}`;
      let mat = this.propMatCache.get(key);
      if (!mat) {
        const S = 256;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d");
        const bc = document.createElement("canvas");
        bc.width = S;
        bc.height = S;
        const bg = bc.getContext("2d");

        g.fillStyle = this._shadeHex(rockCol, -6);
        g.fillRect(0, 0, S, S);
        bg.fillStyle = "#909090";
        bg.fillRect(0, 0, S, S);

        // Тёсаные каменные блоки со сколами и фасками
        for (let row = 0; row < 4; row++) {
          const y0 = row * 64;
          const off = (row % 2) * 38;
          for (let col = -1; col < 3; col++) {
            const x0 = col * 128 + off;
            const shift = Math.round((this._hash2D(col + 5, row + 2, 191) - 0.5) * 16) - 4;
            g.fillStyle = this._shadeHex(rockCol, shift);
            g.fillRect(x0 + 2, y0 + 2, 124, 60);
            g.fillStyle = "rgba(255,244,228,0.08)";
            g.fillRect(x0 + 2, y0 + 2, 124, 3);
            g.fillRect(x0 + 2, y0 + 2, 3, 60);
            g.fillStyle = "rgba(0,0,0,0.28)";
            g.fillRect(x0 + 2, y0 + 59, 124, 3);
            g.fillRect(x0 + 123, y0 + 2, 3, 60);

            const bv = clamp(152 + shift * 2, 105, 200);
            bg.fillStyle = `rgb(${bv},${bv},${bv})`;
            bg.fillRect(x0 + 2, y0 + 2, 124, 60);
            bg.fillStyle = "#262626";
            bg.fillRect(x0, y0, 128, 2.5);
            bg.fillRect(x0, y0, 2.5, 64);
          }
        }

        // Мелкое минеральное зерно гранита
        for (let i = 0; i < 240; i++) {
          const px = this._hash2D(i, 1, 291) * S;
          const py = this._hash2D(i, 2, 291) * S;
          const r = 1.2 + this._hash2D(i, 3, 291) * 3.2;
          const light = this._hash2D(i, 5, 291) > 0.55;
          g.fillStyle = light ? "rgba(255,246,232,0.065)" : "rgba(0,0,0,0.095)";
          g.beginPath();
          g.arc(px, py, r, 0, Math.PI * 2);
          g.fill();
          bg.fillStyle = light ? "rgba(210,210,210,0.22)" : "rgba(50,50,50,0.26)";
          bg.beginPath();
          bg.arc(px, py, r, 0, Math.PI * 2);
          bg.fill();
        }

        // Тонкие естественные микротрещины
        const cracks = [
          [[24, 18], [46, 36], [58, 56], [76, 62]],
          [[182, 92], [164, 118], [174, 146], [156, 168]],
          [[68, 196], [98, 210], [116, 232]],
        ];
        g.lineCap = "round";
        g.lineJoin = "round";
        bg.lineCap = "round";
        bg.lineJoin = "round";
        for (const pts of cracks) {
          g.strokeStyle = "rgba(12, 8, 10, 0.36)";
          g.lineWidth = 1.4;
          g.beginPath();
          pts.forEach(([x, y], idx) => (idx === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
          g.stroke();

          g.strokeStyle = "rgba(255, 244, 228, 0.08)";
          g.lineWidth = 1;
          g.beginPath();
          pts.forEach(([x, y], idx) => (idx === 0 ? g.moveTo(x + 1.2, y + 1.2) : g.lineTo(x + 1.2, y + 1.2)));
          g.stroke();

          bg.strokeStyle = "#202020";
          bg.lineWidth = 2.0;
          bg.beginPath();
          pts.forEach(([x, y], idx) => (idx === 0 ? bg.moveTo(x, y) : bg.lineTo(x, y)));
          bg.stroke();
        }

        g.strokeStyle = "rgba(0,0,0,0.22)";
        g.lineWidth = 6;
        g.strokeRect(3, 3, S - 6, S - 6);

        const tex = this._prepTex(c, true);
        const bump = this._prepTex(bc, true);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: bump,
          bumpScale: 0.14,
          roughness: 0.92,
          metalness: 0.05,
        });
        this.propMatCache.set(key, mat);
      }
      return mat;
    }

    // Детализированные 512px материалы для круглого подиума в меню (без растяжений и пикселей)
    getDaisMaterials() {
      const key = "menu_dais_mats_v1";
      let cached = this.propMatCache.get(key);
      if (cached) return cached;

      const makeRadialTop = (baseHex, accentGold, ringCount) => {
        const S = 512;
        const cx = S / 2;
        const cy = S / 2;
        const R = S * 0.49;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = S;
        bc.height = S;
        const bg = bc.getContext("2d");

        g.fillStyle = this._shadeHex(baseHex, -12);
        g.fillRect(0, 0, S, S);
        bg.fillStyle = "#888888";
        bg.fillRect(0, 0, S, S);

        // Радиальная резная каменная кладка из 16 секторов
        const segs = 16;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const shift = Math.round((this._hash2D(i, ringCount, 521) - 0.5) * 14);
          g.fillStyle = this._shadeHex(baseHex, shift);
          g.beginPath();
          g.moveTo(cx, cy);
          g.arc(cx, cy, R, a0, a1);
          g.closePath();
          g.fill();

          const bv = clamp(148 + shift * 2, 100, 195);
          bg.fillStyle = `rgb(${bv},${bv},${bv})`;
          bg.beginPath();
          bg.moveTo(cx, cy);
          bg.arc(cx, cy, R, a0, a1);
          bg.closePath();
          bg.fill();
        }

        // Мягкое выветривание камня
        for (let i = 0; i < 90; i++) {
          const x = this._hash2D(i, 11, 541) * S;
          const y = this._hash2D(i, 17, 547) * S;
          const rad = 14 + this._hash2D(i, 23, 557) * 38;
          const dark = this._hash2D(i, 29, 563) > 0.45;
          const grd = g.createRadialGradient(x, y, 0, x, y, rad);
          grd.addColorStop(0, dark ? "rgba(0,0,0,0.08)" : "rgba(255,244,225,0.05)");
          grd.addColorStop(1, "rgba(0,0,0,0)");
          g.fillStyle = grd;
          g.beginPath();
          g.arc(x, y, rad, 0, Math.PI * 2);
          g.fill();
        }

        // Тонкие швы между каменными сегментами
        g.strokeStyle = "rgba(10, 8, 12, 0.55)";
        g.lineWidth = 3;
        bg.strokeStyle = "#181818";
        bg.lineWidth = 4;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const rStart = accentGold ? R * 0.34 : R * 0.62;
          g.beginPath();
          g.moveTo(cx + Math.cos(a) * rStart, cy + Math.sin(a) * rStart);
          g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
          g.stroke();

          bg.beginPath();
          bg.moveTo(cx + Math.cos(a) * rStart, cy + Math.sin(a) * rStart);
          bg.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
          bg.stroke();
        }

        // Концентрические резные кольца и фаска по краю
        g.strokeStyle = "rgba(255, 240, 215, 0.14)";
        g.lineWidth = 5;
        g.beginPath();
        g.arc(cx, cy, R - 4, 0, Math.PI * 2);
        g.stroke();

        g.strokeStyle = "rgba(0, 0, 0, 0.45)";
        g.lineWidth = 4;
        g.beginPath();
        g.arc(cx, cy, R * (accentGold ? 0.84 : 0.72), 0, Math.PI * 2);
        g.stroke();

        if (accentGold) {
          // Центральный каменный медальон + золотая инкрустация без алиасинга
          g.fillStyle = this._shadeHex(baseHex, -8);
          g.beginPath();
          g.arc(cx, cy, R * 0.34, 0, Math.PI * 2);
          g.fill();

          g.strokeStyle = "rgba(217, 168, 78, 0.65)";
          g.lineWidth = 5;
          g.beginPath();
          g.arc(cx, cy, R * 0.89, 0, Math.PI * 2);
          g.stroke();

          g.strokeStyle = "rgba(217, 168, 78, 0.35)";
          g.lineWidth = 2.5;
          g.beginPath();
          g.arc(cx, cy, R * 0.34, 0, Math.PI * 2);
          g.stroke();
        }

        return new THREE.MeshStandardMaterial({
          map: this._prepTex(c, false),
          bumpMap: this._prepTex(bc, false),
          bumpScale: 0.1,
          roughness: 0.88,
          metalness: 0.06,
        });
      };

      const makeRimSide = (baseHex) => {
        const W = 512;
        const H = 128;
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");

        const bc = document.createElement("canvas");
        bc.width = W;
        bc.height = H;
        const bg = bc.getContext("2d");

        g.fillStyle = this._shadeHex(baseHex, -22);
        g.fillRect(0, 0, W, H);
        bg.fillStyle = "#222222";
        bg.fillRect(0, 0, W, H);

        const blocks = 8;
        const bw = W / blocks;
        for (let i = 0; i < blocks; i++) {
          const shift = Math.round((this._hash2D(i, 4, 601) - 0.5) * 16);
          g.fillStyle = this._shadeHex(baseHex, shift);
          g.fillRect(i * bw + 3, 6, bw - 6, H - 12);
          g.fillStyle = "rgba(255,244,225,0.1)";
          g.fillRect(i * bw + 3, 6, bw - 6, 6);
          g.fillStyle = "rgba(0,0,0,0.34)";
          g.fillRect(i * bw + 3, H - 12, bw - 6, 6);

          const bv = clamp(150 + shift * 2, 100, 200);
          bg.fillStyle = `rgb(${bv},${bv},${bv})`;
          bg.fillRect(i * bw + 3, 6, bw - 6, H - 12);
        }

        return new THREE.MeshStandardMaterial({
          map: this._prepTex(c, true, 2, 1),
          bumpMap: this._prepTex(bc, true, 2, 1),
          bumpScale: 0.12,
          roughness: 0.9,
          metalness: 0.05,
        });
      };

      const outerSide = makeRimSide("#3b3033");
      const outerTop = makeRadialTop("#43373b", false, 1);
      const innerSide = makeRimSide("#4d3f43");
      const innerTop = makeRadialTop("#54464a", true, 2);
      const bottomMat = this.getMat("#1b1518", { hero: true, rough: 0.95 });

      cached = {
        outer: [outerSide, outerTop, bottomMat],
        inner: [innerSide, innerTop, bottomMat],
      };
      this.propMatCache.set(key, cached);
      return cached;
    }

    // Детализированная бочка с порохом/динамитом: отдельные 256px текстуры стенок и верхней крышки
    getBarrelMat(damaged = false) {
      const key = damaged ? "barrel_dmg_v2" : "barrel_ok_v2";
      let mats = this.propMatCache.get(key);
      if (!mats) {
        const S = 256;
        const base = damaged ? "#b82420" : "#7c241b";

        // 1. Боковая поверхность бочки (доски + древесные волокна + клёпаный пояс + знак огня)
        const cSide = document.createElement("canvas");
        cSide.width = S;
        cSide.height = S;
        const gs = cSide.getContext("2d");

        const bcSide = document.createElement("canvas");
        bcSide.width = S;
        bcSide.height = S;
        const bgs = bcSide.getContext("2d");

        gs.fillStyle = this._shadeHex(base, -26);
        gs.fillRect(0, 0, S, S);
        bgs.fillStyle = "#181818";
        bgs.fillRect(0, 0, S, S);

        const planks = 10;
        const pw = S / planks;
        for (let i = 0; i < planks; i++) {
          const shift = Math.round((this._hash2D(i, 3, 701) - 0.5) * 18);
          const x0 = i * pw;
          const pGrad = gs.createLinearGradient(x0, 0, x0 + pw, 0);
          pGrad.addColorStop(0, this._shadeHex(base, shift - 16));
          pGrad.addColorStop(0.25, this._shadeHex(base, shift + 8));
          pGrad.addColorStop(0.75, this._shadeHex(base, shift + 2));
          pGrad.addColorStop(1, this._shadeHex(base, shift - 18));
          gs.fillStyle = pGrad;
          gs.fillRect(x0 + 1.5, 0, pw - 3, S);

          // Мягкие волокна дерева
          gs.strokeStyle = "rgba(0,0,0,0.12)";
          gs.lineWidth = 1.2;
          for (let f = 0; f < 3; f++) {
            const fx = x0 + 4 + ((f + 0.5) / 3) * (pw - 8);
            gs.beginPath();
            gs.moveTo(fx, 0);
            gs.lineTo(fx + (this._hash2D(i, f, 709) - 0.5) * 3, S);
            gs.stroke();
          }

          // Шов между досками
          gs.fillStyle = damaged ? "rgba(255,140,35,0.6)" : "rgba(12,6,8,0.68)";
          gs.fillRect(x0, 0, 2.2, S);

          bgs.fillStyle = `rgb(${150 + shift * 2},${150 + shift * 2},${150 + shift * 2})`;
          bgs.fillRect(x0 + 2, 0, pw - 4, S);
        }

        // Тонкая жёлто-янтарная полоса опасности по центру бочки
        gs.fillStyle = damaged ? "rgba(255, 224, 102, 0.55)" : "rgba(235, 168, 62, 0.34)";
        gs.fillRect(0, S * 0.455, S, S * 0.09);
        gs.fillStyle = "rgba(18, 10, 12, 0.38)";
        gs.fillRect(0, S * 0.445, S, 3);
        gs.fillRect(0, S * 0.545, S, 3);

        // Затемнение у верхнего и нижнего ободов
        const rimTop = gs.createLinearGradient(0, 0, 0, 32);
        rimTop.addColorStop(0, "rgba(0,0,0,0.42)");
        rimTop.addColorStop(1, "rgba(0,0,0,0)");
        gs.fillStyle = rimTop;
        gs.fillRect(0, 0, S, 32);

        const rimBot = gs.createLinearGradient(0, S, 0, S - 32);
        rimBot.addColorStop(0, "rgba(0,0,0,0.48)");
        rimBot.addColorStop(1, "rgba(0,0,0,0)");
        gs.fillStyle = rimBot;
        gs.fillRect(0, S - 32, S, 32);

        // 2. Верхняя крышка бочки (круглая утопленная крышка, доски, железный обод с заклёпками, отверстие фитиля)
        const cTop = document.createElement("canvas");
        cTop.width = S;
        cTop.height = S;
        const gt = cTop.getContext("2d");

        const bcTop = document.createElement("canvas");
        bcTop.width = S;
        bcTop.height = S;
        const bgt = bcTop.getContext("2d");

        const cx = S / 2;
        const cy = S / 2;
        const R = S * 0.495;

        // Внешний кованый обод крышки
        gt.fillStyle = "#2b2e3b";
        gt.fillRect(0, 0, S, S);
        bgt.fillStyle = "#c8c8c8";
        bgt.fillRect(0, 0, S, S);

        // Внутренняя утопленная деревянная крышка
        const innerR = R * 0.84;
        gt.save();
        gt.beginPath();
        gt.arc(cx, cy, innerR, 0, Math.PI * 2);
        gt.clip();

        const topPlanks = 6;
        const tph = (innerR * 2) / topPlanks;
        for (let i = 0; i < topPlanks; i++) {
          const y0 = cy - innerR + i * tph;
          const shift = Math.round((this._hash2D(i, 7, 733) - 0.5) * 18) - 8;
          gt.fillStyle = this._shadeHex(base, shift);
          gt.fillRect(cx - innerR, y0, innerR * 2, tph - 1.5);
          gt.fillStyle = "rgba(10, 6, 8, 0.55)";
          gt.fillRect(cx - innerR, y0 + tph - 2, innerR * 2, 2.2);

          // Лёгкая текстура волокон вдоль доски крышки
          gt.strokeStyle = "rgba(0,0,0,0.12)";
          gt.lineWidth = 1.2;
          for (let f = 0; f < 3; f++) {
            const fy = y0 + 5 + f * (tph / 3.4);
            gt.beginPath();
            gt.moveTo(cx - innerR, fy);
            gt.lineTo(cx + innerR, fy + (this._hash2D(i, f, 739) - 0.5) * 3);
            gt.stroke();
          }

          bgt.fillStyle = `rgb(${128 + shift * 2},${128 + shift * 2},${128 + shift * 2})`;
          bgt.fillRect(cx - innerR, y0, innerR * 2, tph - 2);
          bgt.fillStyle = "#181818";
          bgt.fillRect(cx - innerR, y0 + tph - 2.2, innerR * 2, 2.5);
        }

        // Тень от выступающего борта бочки внутри крышки
        const innerAo = gt.createRadialGradient(cx, cy, innerR * 0.58, cx, cy, innerR);
        innerAo.addColorStop(0, "rgba(0,0,0,0)");
        innerAo.addColorStop(0.82, "rgba(0,0,0,0.22)");
        innerAo.addColorStop(1, "rgba(0,0,0,0.62)");
        gt.fillStyle = innerAo;
        gt.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);
        gt.restore();

        // Металлический обод, фаска и 12 заклёпок
        gt.strokeStyle = "#484e61";
        gt.lineWidth = 5;
        gt.beginPath();
        gt.arc(cx, cy, R * 0.92, 0, Math.PI * 2);
        gt.stroke();

        gt.strokeStyle = "#12131a";
        gt.lineWidth = 3;
        gt.beginPath();
        gt.arc(cx, cy, innerR, 0, Math.PI * 2);
        gt.stroke();

        bgt.strokeStyle = "#e8e8e8";
        bgt.lineWidth = 16;
        bgt.beginPath();
        bgt.arc(cx, cy, R * 0.92, 0, Math.PI * 2);
        bgt.stroke();

        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const rx = cx + Math.cos(a) * R * 0.91;
          const ry = cy + Math.sin(a) * R * 0.91;
          gt.fillStyle = "#8a92a6";
          gt.beginPath();
          gt.arc(rx, ry, 3.2, 0, Math.PI * 2);
          gt.fill();
          bgt.fillStyle = "#ffffff";
          bgt.beginPath();
          bgt.arc(rx, ry, 3.8, 0, Math.PI * 2);
          bgt.fill();
        }

        // Центральная железная пробка / гнездо фитиля с мягким жарким отблеском
        gt.fillStyle = "#222530";
        gt.beginPath();
        gt.arc(cx, cy, 24, 0, Math.PI * 2);
        gt.fill();
        gt.strokeStyle = "#7a8296";
        gt.lineWidth = 3;
        gt.stroke();

        gt.fillStyle = damaged ? "#ff9f1c" : "#4a2018";
        gt.beginPath();
        gt.arc(cx, cy, 12, 0, Math.PI * 2);
        gt.fill();

        const sideMat = new THREE.MeshStandardMaterial({
          map: this._prepTex(cSide, true),
          bumpMap: this._prepTex(bcSide, true),
          bumpScale: 0.14,
          emissive: damaged ? "#ff7b00" : "#3a0914",
          emissiveIntensity: damaged ? 0.85 : 0.15,
          roughness: 0.84,
          metalness: 0.08,
        });
        const topMat = new THREE.MeshStandardMaterial({
          map: this._prepTex(cTop, false),
          bumpMap: this._prepTex(bcTop, false),
          bumpScale: 0.14,
          emissive: damaged ? "#ff7b00" : "#2a0810",
          emissiveIntensity: damaged ? 0.65 : 0.1,
          roughness: 0.8,
          metalness: 0.16,
        });
        const botMat = this.getMat("#261212", { hero: true, rough: 0.95 });

        mats = [sideMat, topMat, botMat];
        this.propMatCache.set(key, mats);
      }
      return mats;
    }

    getMat(color, opts = {}) {
      // Квантуем opacity до шага 0.1, чтобы кэш материалов никогда не разрастался в утечку GPU-памяти
      const op =
        opts.opacity === undefined
          ? 1
          : Math.round(clamp(opts.opacity, 0.1, 1) * 10) / 10;
      const side = opts.side || THREE.FrontSide;
      if (opts.unlit) {
        const key = `u_${color}_${op}_${side}`;
        let mat = this.matCache.get(key);
        if (!mat) {
          mat = new THREE.MeshBasicMaterial({
            color,
            transparent: op < 1,
            opacity: op,
            side,
          });
          this.matCache.set(key, mat);
        }
        return mat;
      }
      const metal = opts.metal ?? 0.06;
      const em = opts.emissive || "";
      const emInt = em ? Math.round((opts.emissiveInt ?? 0.7) * 10) / 10 : 0;
      // Разумные фактурные PBR-материалы для героев: ткань/кожа, сатинированный металл и гладкие светящиеся/стеклянные детали
      if (opts.hero) {
        const isSmooth = !!opts.smooth || op < 0.95 || emInt >= 0.9;
        const isMetallic = metal >= 0.35;
        const rough = Math.round(
          clamp(
            opts.rough ?? (isMetallic ? 0.44 : isSmooth ? 0.35 : 0.88),
            0.22,
            0.96,
          ) * 10,
        ) / 10;
        const mVal = Math.round(clamp(metal, 0, 0.82) * 100) / 100;
        const texKind = isSmooth ? "s" : isMetallic ? "m" : "c";
        const key = `h_${texKind}_${color}_${em}_${emInt}_${op}_${rough}_${mVal}_${side}`;
        let mat = this.matCache.get(key);
        if (!mat) {
          const mapTex =
            texKind === "m"
              ? this.heroMetalTex || null
              : texKind === "c"
                ? this.heroClothTex || null
                : null;
          mat = new THREE.MeshStandardMaterial({
            color,
            map: mapTex,
            emissive: em || "#000000",
            emissiveIntensity: emInt,
            roughness: rough,
            metalness: mVal,
            transparent: op < 1,
            opacity: op,
            side,
          });
          if (mapTex) {
            mat.customProgramCacheKey = () => `hero_triplanar_v1_${texKind}`;
            mat.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader
                .replace(
                  "#include <common>",
                  `#include <common>
                  varying vec3 vTriPos;
                  varying vec3 vTriNorm;`,
                )
                .replace(
                  "#include <begin_vertex>",
                  `#include <begin_vertex>
                  vec3 triScale = vec3(
                    length(modelMatrix[0].xyz),
                    length(modelMatrix[1].xyz),
                    length(modelMatrix[2].xyz)
                  );
                  vTriPos = transformed * triScale;
                  vTriNorm = normalize(objectNormal / max(triScale, vec3(0.001)));`,
                );
              shader.fragmentShader = shader.fragmentShader
                .replace(
                  "#include <common>",
                  `#include <common>
                  varying vec3 vTriPos;
                  varying vec3 vTriNorm;`,
                )
                .replace(
                  "#include <map_fragment>",
                  `#ifdef USE_MAP
                    vec3 triW = pow(abs(normalize(vTriNorm)), vec3(4.0));
                    triW /= max(triW.x + triW.y + triW.z, 0.0001);
                    float triFreq = 1.35;
                    vec4 tx = texture2D(map, vTriPos.zy * triFreq);
                    vec4 ty = texture2D(map, vTriPos.xz * triFreq);
                    vec4 tz = texture2D(map, vTriPos.xy * triFreq);
                    vec4 texelColor = tx * triW.x + ty * triW.y + tz * triW.z;
                    texelColor = mapTexelToLinear(texelColor);
                    diffuseColor *= texelColor;
                  #endif`,
                );
            };
          }
          this.matCache.set(key, mat);
        }
        return mat;
      }
      const useGrain = !opts.flat && op >= 0.95 && emInt < 1.15;
      if (metal <= 0.18) {
        const rough = Math.round(clamp(opts.rough ?? 0.88, 0.62, 0.98) * 10) / 10;
        const key = `m_${color}_${em}_${emInt}_${op}_${rough}_${side}_${useGrain ? 1 : 0}`;
        let mat = this.matCache.get(key);
        if (!mat) {
          mat = useGrain
            ? new THREE.MeshStandardMaterial({
                color,
                map: this.grainTex || null,
                bumpMap: this.grainBumpTex || null,
                bumpScale: 0.035,
                emissive: em || "#000000",
                emissiveIntensity: emInt,
                roughness: rough,
                metalness: 0.04,
                transparent: op < 1,
                opacity: op,
                side,
              })
            : new THREE.MeshLambertMaterial({
                color,
                emissive: em || "#000000",
                emissiveIntensity: emInt,
                transparent: op < 1,
                opacity: op,
                side,
              });
          this.matCache.set(key, mat);
        }
        return mat;
      }
      const rough = Math.round(clamp(opts.rough ?? 0.48, 0.24, 0.82) * 10) / 10;
      const key = `s_${color}_${em}_${emInt}_${op}_${rough}_${metal}_${side}_${useGrain ? 1 : 0}`;
      let mat = this.matCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          map: useGrain ? this.metalGrainTex || null : null,
          bumpMap: useGrain ? this.metalBumpTex || null : null,
          bumpScale: 0.045,
          emissive: em || "#000000",
          emissiveIntensity: emInt,
          roughness: rough,
          metalness: Math.min(0.82, metal),
          transparent: op < 1,
          opacity: op,
          side,
        });
        this.matCache.set(key, mat);
      }
      return mat;
    }

    // Процедурная текстура грани игрального кубика (5 точек)
    createDiceMaterial() {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const g = c.getContext("2d");
      g.fillStyle = "#f3e4c6";
      g.fillRect(0, 0, 128, 128);
      g.strokeStyle = "#5c3b23";
      g.lineWidth = 10;
      g.strokeRect(5, 5, 118, 118);
      g.fillStyle = "#2c1d14";
      [
        [34, 34],
        [94, 34],
        [64, 64],
        [34, 94],
        [94, 94],
      ].forEach(([px, py]) => {
        g.beginPath();
        g.arc(px, py, 11, 0, Math.PI * 2);
        g.fill();
      });
      const tex = new THREE.CanvasTexture(c);
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.65,
      });
    }

    // Реалистичный 256px разлом в каменной кладке для секретных стен (органично вписывается в антураж)
    createCrackMaterial() {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");
      g.clearRect(0, 0, S, S);

      const shadow = g.createRadialGradient(128, 128, 8, 128, 128, 96);
      shadow.addColorStop(0, "rgba(10, 7, 9, 0.62)");
      shadow.addColorStop(0.55, "rgba(14, 10, 12, 0.24)");
      shadow.addColorStop(1, "rgba(10, 7, 9, 0)");
      g.fillStyle = shadow;
      g.beginPath();
      g.arc(128, 128, 96, 0, Math.PI * 2);
      g.fill();

      // Тёмный выбитый пролом в кладке
      g.fillStyle = "rgba(9, 6, 8, 0.92)";
      g.beginPath();
      g.moveTo(124, 52);
      g.lineTo(138, 76);
      g.lineTo(132, 106);
      g.lineTo(150, 132);
      g.lineTo(136, 168);
      g.lineTo(124, 206);
      g.lineTo(116, 174);
      g.lineTo(124, 142);
      g.lineTo(108, 112);
      g.lineTo(119, 82);
      g.closePath();
      g.fill();

      const branches = [
        { w: 6.5, pts: [[126, 36], [122, 68], [134, 96], [118, 128], [140, 158], [126, 218]] },
        { w: 4.5, pts: [[122, 74], [92, 74], [84, 58], [58, 58]] },
        { w: 4.5, pts: [[134, 104], [166, 104], [178, 88], [206, 88]] },
        { w: 4.0, pts: [[118, 134], [86, 134], [74, 154], [48, 156]] },
        { w: 3.8, pts: [[138, 156], [170, 156], [184, 174], [208, 178]] },
        { w: 2.6, pts: [[126, 184], [102, 198], [84, 198]] },
      ];

      g.lineCap = "round";
      g.lineJoin = "miter";
      for (const br of branches) {
        g.strokeStyle = "rgba(235, 214, 188, 0.28)";
        g.lineWidth = br.w + 2.5;
        g.beginPath();
        br.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x + 2.5, y + 2.5) : g.lineTo(x + 2.5, y + 2.5)));
        g.stroke();
      }
      for (const br of branches) {
        g.strokeStyle = "rgba(12, 8, 9, 0.94)";
        g.lineWidth = br.w;
        g.beginPath();
        br.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
        g.stroke();
      }

      for (let i = 0; i < 28; i++) {
        const a = this._hash2D(i, 3, 613) * Math.PI * 2;
        const d = 16 + this._hash2D(i, 7, 617) * 68;
        const rx = 128 + Math.cos(a) * d;
        const ry = 128 + Math.sin(a) * d;
        const rs = 2 + this._hash2D(i, 11, 619) * 3.8;
        g.fillStyle = i % 3 === 0 ? "rgba(220, 196, 168, 0.34)" : "rgba(18, 12, 13, 0.55)";
        g.fillRect(rx, ry, rs, rs * 0.8);
      }

      const glint = g.createRadialGradient(128, 126, 1, 128, 126, 26);
      glint.addColorStop(0, "rgba(245, 198, 108, 0.36)");
      glint.addColorStop(1, "rgba(245, 198, 108, 0)");
      g.fillStyle = glint;
      g.beginPath();
      g.arc(128, 126, 26, 0, Math.PI * 2);
      g.fill();

      const tex = this._prepTex(c, false);
      return new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }

    // Спрайт любой иконки предмета из 2D drawItemIcon
    getItemSpriteMat(icon, color) {
      const key = `${icon}_${color}`;
      if (!this.itemTexCache.has(key)) {
        const c = document.createElement("canvas");
        c.width = 128;
        c.height = 128;
        const g = c.getContext("2d");
        const grad = g.createRadialGradient(64, 64, 8, 64, 64, 54);
        grad.addColorStop(0, color + "66");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.beginPath();
        g.arc(64, 64, 54, 0, Math.PI * 2);
        g.fill();
        drawItemIcon(g, icon, color, 64, 64, 78);
        const tex = new THREE.CanvasTexture(c);
        this.itemTexCache.set(
          key,
          new THREE.SpriteMaterial({ map: tex, transparent: true }),
        );
      }
      return this.itemTexCache.get(key);
    }

    _wrapLabelLines(text, maxChars = 16) {
      const raw = String(text || "").trim();
      if (!raw) return [""];
      const result = [];
      for (const part of raw.split("\n")) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const parenIdx = trimmed.indexOf(" (");
        if (trimmed.length > maxChars && parenIdx > 2) {
          result.push(
            ...this._wrapLabelLines(trimmed.slice(0, parenIdx).trim(), maxChars),
            ...this._wrapLabelLines(trimmed.slice(parenIdx + 1).trim(), maxChars + 3),
          );
          continue;
        }
        const words = trimmed.split(/\s+/);
        let cur = "";
        for (const w of words) {
          const next = cur ? `${cur} ${w}` : w;
          if (cur && next.length > maxChars) {
            result.push(cur);
            cur = w;
          } else {
            cur = next;
          }
        }
        if (cur) result.push(cur);
      }
      return result.length ? result : [raw];
    }

    // Кэшированный 3D-текст с динамической шириной и переносом строк (без обрезки!)
    getLabelSprite(text, color = "#ffd166", scaleW = 2.6, maxChars = 16) {
      const key = `${text}_${color}_${maxChars}`;
      let entry = this.labelCache.get(key);
      if (!entry) {
        const lines = this._wrapLabelLines(text, maxChars);
        const fontSize = lines.length > 1 ? 42 : 48;
        const lineH = Math.round(fontSize * 1.24);
        const strokeW = 10;
        const padX = 28;
        const padY = 18;

        const c = document.createElement("canvas");
        const g = c.getContext("2d");
        const fontStr = `800 ${fontSize}px Rubik, sans-serif`;
        g.font = fontStr;

        let maxPx = 64;
        for (const ln of lines) {
          maxPx = Math.max(maxPx, g.measureText(ln).width);
        }

        c.width = Math.ceil(maxPx + padX * 2);
        c.height = Math.ceil(lines.length * lineH + padY * 2);

        g.font = fontStr;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineWidth = strokeW;
        g.lineJoin = "round";
        g.strokeStyle = "#120a0d";
        g.fillStyle = color;

        lines.forEach((ln, idx) => {
          const y = padY + lineH * (idx + 0.5);
          g.strokeText(ln, c.width / 2, y);
          g.fillText(ln, c.width / 2, y);
        });

        const tex = new THREE.CanvasTexture(c);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        entry = {
          mat: new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
          }),
          aspect: c.width / Math.max(1, c.height),
          linesCount: lines.length,
        };
        this.labelCache.set(key, entry);
      }
      const sp = this._usePool
        ? this.allocSprite(entry.mat)
        : new THREE.Sprite(entry.mat);
      const lineWorldH = clamp(scaleW * 0.21, 0.44, 0.62);
      const worldH = lineWorldH * entry.linesCount;
      const worldW = worldH * entry.aspect;
      sp.scale.set(worldW, worldH, 1);
      return sp;
    }

    allocGroup() {
      if (!this._usePool) return new THREE.Group();
      let g = this._groupPool[this._groupPoolIdx];
      if (!g) {
        g = new THREE.Group();
        this._groupPool[this._groupPoolIdx] = g;
      }
      this._groupPoolIdx++;
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
      g.scale.set(1, 1, 1);
      g.visible = true;
      g.children.length = 0;
      g.parent = null;
      return g;
    }

    allocSprite(mat) {
      let sp = this._spritePool[this._spritePoolIdx];
      if (!sp) {
        sp = new THREE.Sprite(mat);
        this._spritePool[this._spritePoolIdx] = sp;
      } else {
        sp.material = mat;
      }
      this._spritePoolIdx++;
      sp.position.set(0, 0, 0);
      sp.visible = true;
      sp.parent = null;
      return sp;
    }

    resetDynamicPool() {
      for (let i = 0; i < this._usedGroups; i++) {
        const g = this._groupPool[i];
        g.children.length = 0;
        g.parent = null;
      }
      for (let i = 0; i < this._usedMeshes; i++) {
        this._meshPool[i].parent = null;
      }
      for (let i = 0; i < this._usedSprites; i++) {
        this._spritePool[i].parent = null;
      }
      const dKids = this.dynamicGroup.children;
      for (let i = 0; i < dKids.length; i++) dKids[i].parent = null;
      dKids.length = 0;
      this._groupPoolIdx = 0;
      this._meshPoolIdx = 0;
      this._spritePoolIdx = 0;
    }

    clearGroup(group) {
      const kids = group.children;
      for (let i = 0; i < kids.length; i++) kids[i].parent = null;
      kids.length = 0;
    }

    addPart(
      parent,
      geo,
      mat,
      sx,
      sy,
      sz,
      px = 0,
      py = 0,
      pz = 0,
      cast = true,
    ) {
      let m;
      if (this._usePool) {
        m = this._meshPool[this._meshPoolIdx];
        if (!m) {
          m = new THREE.Mesh(geo, mat);
          this._meshPool[this._meshPoolIdx] = m;
        } else {
          m.geometry = geo;
          m.material = mat;
        }
        this._meshPoolIdx++;
        m.rotation.set(0, 0, 0);
        m.visible = true;
        m.receiveShadow = false;
        m.parent = null;
      } else {
        m = new THREE.Mesh(geo, mat);
      }
      m.scale.set(sx, sy, sz);
      m.position.set(px, py, pz);
      m.castShadow = cast;
      m.parent = parent;
      parent.children.push(m);
      return m;
    }

    // --- 3D-МОДЕЛЬ ГЕРОЯ (8 УНИКАЛЬНЫХ ОБРАЗОВ + IDLE / КУВЫРОК / ВЫПИВАНИЕ / ВЫСТРЕЛ / СМЕРТЬ / ПОБЕДА) ---
    buildHero3D(charId, p, t) {
      const g = this.allocGroup();
      const hMat = (col, o = {}) => this.getMat(col, { ...o, hero: true });
      const speedLen = Math.hypot(p.vx || 0, p.vy || 0);
      const isMoving = speedLen > 18 && !(p.drinkTimer > 0);
      const isMenu = !!p.isMenuIdle;
      const isDead = p.animState === "dead";
      const isWin = p.animState === "victory";
      const isDrinking = (p.drinkTimer || 0) > 0 && !isDead;
      const drinkProg = isDrinking ? 1 - clamp(p.drinkTimer / 0.68, 0, 1) : 0;
      const shootFrac = !isDead && !isDrinking ? clamp((p.shootAnim || 0) / 0.16, 0, 1) : 0;
      const shootHand = p.shootHand || 1;
      const breath = Math.sin(t * (charId === "warden" ? 1.55 : charId === "mirage" ? 2.75 : 2.1));
      const walkCycle = isMoving ? Math.sin(t * 10.5) : 0;
      const walk = walkCycle * 0.16;
      const stepHop = isMoving && !p.flying && !p.isGhost && !isDead ? Math.abs(Math.sin(t * 10.5)) * 0.085 : 0;
      const bobY = p.isGhost
        ? 0.85 + Math.sin(t * 3.2) * 0.16
        : p.flying
          ? 0.78 + Math.sin(t * 2.15) * 0.12
          : isMenu && charId === "stargazer"
            ? 0.18 + Math.sin(t * 1.9) * 0.08
            : isMenu && charId === "chronomancer"
              ? 0.09 + Math.sin(t * 1.65) * 0.055
              : isMenu && charId === "mirage"
                ? Math.abs(Math.sin(t * 2.4)) * 0.045
                : 0;
      // Во время переката модель всегда повёрнута строго вдоль направления переката/взгляда
      const useRollDir = (p.rollTimer || 0) > 0 && Math.hypot(p.rollDx || 0, p.rollDy || 0) > 0.1;
      const faceXVal = useRollDir ? p.rollDx : (p.faceX ?? 0);
      const faceYVal = useRollDir ? p.rollDy : (p.faceY === undefined ? 1 : p.faceY);
      const faceAngle = Math.atan2(faceXVal, faceYVal);

      g.position.set(0, 0.55 + bobY + stepHop, 0);
      g.rotation.order = "YXZ";
      g.rotation.y = faceAngle;

      // Лёгкое дыхание (squash & stretch)
      const bAmt = isDead ? 0 : breath * (isMenu ? 0.028 : 0.018);
      g.scale.set(1 - bAmt * 0.45, 1 + bAmt, 1 - bAmt * 0.45);

      if (isDead) {
        const fall = clamp((p.deathFall || 0) / 0.62, 0, 1);
        const ease = 1 - Math.pow(1 - fall, 3);
        g.rotation.z = ease * 1.48;
        g.rotation.x = ease * 0.22;
        g.position.y = Math.max(0.24, g.position.y * (1 - ease * 0.62));
      } else if (isWin) {
        g.position.y += Math.abs(Math.sin(t * 3.8)) * 0.26;
        g.rotation.z = Math.sin(t * 1.9) * 0.09;
        g.rotation.x = -0.06;
      } else if ((p.rollTimer || 0) > 0) {
        // Проработанный кувырок вперёд: группировка -> дуга 360° по направлению -> мягкое приземление
        const rp = 1 - clamp(p.rollTimer / 0.32, 0, 1);
        if (rp < 0.14) {
          const k = rp / 0.14;
          g.rotation.x = k * 0.48;
          g.position.y -= k * 0.12;
          g.scale.set(1 + k * 0.12, 1 - k * 0.22, 1 + k * 0.1);
        } else if (rp < 0.84) {
          const k = (rp - 0.14) / 0.7;
          const easeFlip = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          g.rotation.x = 0.48 + easeFlip * (Math.PI * 2 - 0.48);
          g.position.y += Math.sin(k * Math.PI) * 0.42;
          g.scale.set(0.94, 0.82, 1.12);
        } else {
          const k = (rp - 0.84) / 0.16;
          const landSq = Math.sin(k * Math.PI);
          g.rotation.x = (1 - k) * 0.22;
          g.position.y -= landSq * 0.08;
          g.scale.set(1 + landSq * 0.12, 1 - landSq * 0.16, 1 + landSq * 0.12);
        }
      } else if (isDrinking) {
        // Анимация выпивания Нектара: остановка, запрокидывание головы, подъём фляги
        const tip = Math.sin(drinkProg * Math.PI);
        g.rotation.x = -tip * 0.34;
        g.rotation.z = Math.sin(drinkProg * Math.PI * 2) * 0.04;
        g.scale.set(1 + tip * 0.03, 1 + tip * 0.05, 1 + tip * 0.03);
      } else {
        const menuLean = isMenu
          ? charId === "pyro_glass"
            ? 0.05 + Math.sin(t * 1.6) * 0.035
            : charId === "mirage"
              ? 0.09 + Math.sin(t * 2.4) * 0.03
              : 0
          : 0;
        const menuSway = isMenu
          ? charId === "thornweaver"
            ? Math.sin(t * 1.35) * 0.055
            : charId === "stargazer"
              ? Math.sin(t * 1.2) * 0.045
              : 0
          : 0;
        g.rotation.x = (isMoving ? 0.11 : menuLean) - shootFrac * 0.19;
        g.rotation.y += shootFrac * 0.14 * shootHand;
        g.rotation.z = isMoving ? walkCycle * 0.05 : menuSway;
        if (shootFrac > 0.02) {
          g.scale.set(1 + shootFrac * 0.06, 1 - shootFrac * 0.05, 1 + shootFrac * 0.08);
        }
      }

      if (charId === "warden") {
        // Бастион — бронзовый страж колокола с щитом-твердыней, табардом и боевым кадилом
        const bronze = hMat("#a87e58", { metal: 0.68, rough: 0.38 });
        const darkBronze = hMat("#6b4c35", { metal: 0.55, rough: 0.48 });
        const iron = hMat("#2b2e3b", { metal: 0.58, rough: 0.46 });
        const tabard = hMat("#5c2026", { rough: 0.92 });
        const glow = hMat("#ffd166", { emissive: "#f4a261", emissiveInt: 1.35 });
        const guardBob = isDead ? 0 : Math.sin(t * 1.55) * 0.04;
        const bellSwing = isDead ? 0 : Math.sin(t * 2.1) * 0.06;
        // Кираса, пояс, табард и сапоги
        this.addPart(g, this.geo.cyl, iron, 0.42, 0.56, 0.36, 0, -0.15, 0);
        this.addPart(g, this.geo.box, tabard, 0.28, 0.54, 0.08, 0, -0.22, 0.35);
        this.addPart(g, this.geo.box, tabard, 0.34, 0.52, 0.08, 0, -0.22, -0.35);
        this.addPart(g, this.geo.cyl, darkBronze, 0.46, 0.12, 0.42, 0, -0.31, 0);
        this.addPart(g, this.geo.box, glow, 0.14, 0.11, 0.08, 0, -0.31, 0.41, false);
        // Шлем-колокол с клёпаным ободом и прорезью забрала
        this.addPart(g, this.geo.cyl, bronze, 0.48, 0.12, 0.48, 0, 0.23, 0);
        this.addPart(g, this.geo.cone, bronze, 0.94, 0.66, 0.94, 0, 0.52, 0);
        this.addPart(g, this.geo.cyl, darkBronze, 0.2, 0.14, 0.2, 0, 0.84, 0);
        const topGem = 0.13 + (isDead ? 0 : Math.sin(t * 3.1) * 0.015);
        this.addPart(g, this.geo.sphere, glow, topGem, topGem, topGem, 0, 0.93, 0, false);
        this.addPart(g, this.geo.box, iron, 0.58, 0.12, 0.14, 0, 0.42, 0.38, false);
        this.addPart(g, this.geo.box, glow, 0.13, 0.05, 0.06, -0.14, 0.42, 0.45, false);
        this.addPart(g, this.geo.box, glow, 0.13, 0.05, 0.06, 0.14, 0.42, 0.45, false);
        for (const s of [-1, 1]) {
          // Многослойные наплечники, руки и латные сапоги
          this.addPart(g, this.geo.sphere, bronze, 0.25, 0.2, 0.25, s * 0.48, 0.08 + guardBob * 0.35, 0);
          this.addPart(g, this.geo.cyl, darkBronze, 0.22, 0.09, 0.22, s * 0.48, -0.02 + guardBob * 0.35, 0);
          this.addPart(g, this.geo.cyl, iron, 0.12, 0.34, 0.12, s * 0.48, -0.19, -walk * s);
          this.addPart(g, this.geo.cyl, iron, 0.14, 0.28, 0.14, s * 0.18, -0.45, walk * s);
          this.addPart(g, this.geo.box, darkBronze, 0.19, 0.1, 0.26, s * 0.18, -0.56, 0.05 + walk * s);
        }
        // Башенный щит на левой руке (живое защитное покачивание)
        const shY = -0.12 + guardBob;
        const shield = this.addPart(g, this.geo.box, darkBronze, 0.12, 0.68, 0.48, -0.58, shY, 0.16);
        shield.rotation.y = 0.28 + guardBob * 1.4;
        const shV = this.addPart(g, this.geo.box, bronze, 0.14, 0.54, 0.1, -0.6, shY, 0.16, false);
        shV.rotation.y = shield.rotation.y;
        const shH = this.addPart(g, this.geo.box, bronze, 0.14, 0.1, 0.38, -0.6, shY, 0.16, false);
        shH.rotation.y = shield.rotation.y;
        // Боевой посох-колокол справа (ритмичное качание и звонкий язык)
        const stY = isWin ? 0.2 : 0.02 - guardBob * 0.6;
        const staff = this.addPart(g, this.geo.cyl, iron, 0.055, 1.05, 0.055, 0.56, stY, 0.22);
        staff.rotation.x = bellSwing;
        const bell = this.addPart(g, this.geo.cone, bronze, 0.36, 0.34, 0.36, 0.56, stY + 0.54, 0.22 + bellSwing * 0.4);
        bell.rotation.x = bellSwing;
        this.addPart(g, this.geo.sphere, glow, 0.12, 0.12, 0.12, 0.56 + Math.sin(t * 3.4) * 0.025, stY + 0.37, 0.22 + bellSwing * 0.35, false);
      } else if (charId === "chronomancer") {
        // Хронар — часовщик в камзоле с латунным поясом, шестернёй-нимбом и маятником
        const coat = hMat("#1b2642", { rough: 0.9 });
        const trim = hMat("#30426b", { rough: 0.85 });
        const brass = hMat("#e6b84c", { metal: 0.72, rough: 0.32 });
        const cyan = hMat("#72efdd", { emissive: "#72efdd", emissiveInt: 1.45 });
        this.addPart(g, this.geo.cone, coat, 0.94, 0.92, 0.94, 0, -0.12, 0);
        // Золотой пояс точно по талии камзола, а борода/шарф ложится поверх без пересечений
        this.addPart(g, this.geo.cyl, brass, 0.33, 0.085, 0.33, 0, -0.16, 0);
        this.addPart(g, this.geo.cyl, brass, 0.46, 0.06, 0.46, 0, -0.52, 0, false);
        const scarf = this.addPart(g, this.geo.box, trim, 0.25, 0.62, 0.08, 0, -0.12, 0.38);
        scarf.rotation.x = -0.18;
        // Капюшон и воротник
        this.addPart(g, this.geo.cyl, trim, 0.38, 0.14, 0.38, 0, 0.15, 0);
        this.addPart(g, this.geo.sphere, hMat("#0c111f"), 0.42, 0.42, 0.42, 0, 0.4, 0);
        const hood = this.addPart(g, this.geo.cone, coat, 0.86, 0.62, 0.86, 0, 0.58, -0.1);
        hood.rotation.x = -0.32;
        this.addPart(g, this.geo.sphere, cyan, 0.075, 0.075, 0.06, -0.15, 0.42, 0.4, false);
        this.addPart(g, this.geo.sphere, cyan, 0.085, 0.085, 0.06, 0.15, 0.42, 0.4, false);
        const mono = this.addPart(g, this.geo.torus, brass, 0.17, 0.17, 0.17, 0.15, 0.42, 0.44, false);
        mono.rotation.z = t * 1.4;
        // Вращающийся объёмный циферблат с тикающей секундной стрелкой за спиной
        const tickStep = Math.floor(t * 2.2) + Math.pow(t * 2.2 - Math.floor(t * 2.2), 6);
        const halo = this.addPart(g, this.geo.torus, brass, 0.58, 0.58, 0.58, 0, 0.62, -0.38, false);
        halo.rotation.z = isDead ? 0 : t * 0.9;
        const hHand = this.addPart(g, this.geo.box, cyan, 0.05, 0.46, 0.04, 0, 0.62, -0.36, false);
        hHand.rotation.z = isDead ? 0 : -tickStep * 0.5236;
        const mHand = this.addPart(g, this.geo.box, brass, 0.05, 0.3, 0.04, 0, 0.62, -0.35, false);
        mHand.rotation.z = isDead ? 0 : -t * 0.55;
        // Посох с парящим маятником
        const pSwing = isDead ? 0 : Math.sin(t * 2.4) * 0.065;
        const cStaff = this.addPart(g, this.geo.cyl, brass, 0.045, 0.96, 0.045, 0.5, isWin ? 0.16 : 0.02, 0.18);
        cStaff.rotation.z = pSwing;
        const pend = this.addPart(g, this.geo.octa, cyan, 0.16, 0.25, 0.16, 0.5 - pSwing * 0.5, (isWin ? 0.72 : 0.56) + Math.sin(t * 3.4) * 0.075, 0.18, false);
        pend.rotation.y = t * 2.8;
        pend.rotation.x = Math.sin(t * 2.4) * 0.25;
      } else if (charId === "pyro_glass") {
        // Пирия (переработанная) — стеклодув пепла в обсидиановом капюшоне с витражными огненными перьями-клинками
        const obs = hMat("#221920", { metal: 0.48, rough: 0.38 });
        const mantle = hMat("#4a1b22", { rough: 0.9 });
        const trimGold = hMat("#c98a38", { metal: 0.72, rough: 0.32 });
        const magma = hMat("#ff6b00", { emissive: "#ff4d1a", emissiveInt: 1.45, smooth: true });
        const amber = hMat("#ffe066", { emissive: "#ff9f1c", emissiveInt: 1.35, smooth: true });
        const coal = hMat("#120c10", { smooth: true, rough: 0.5 });

        this.addPart(g, this.geo.cone, mantle, 0.88, 0.86, 0.86, 0, -0.18, 0);
        this.addPart(g, this.geo.cyl, obs, 0.34, 0.48, 0.32, 0, -0.12, 0);
        this.addPart(g, this.geo.cyl, trimGold, 0.44, 0.08, 0.44, 0, 0.12, 0);
        this.addPart(g, this.geo.cyl, trimGold, 0.39, 0.07, 0.39, 0, -0.25, 0);
        const coreS = isDead ? 0.13 : 0.13 + Math.sin(t * 4.2) * 0.018;
        this.addPart(g, this.geo.octa, amber, coreS, coreS * 1.35, coreS * 0.7, 0, -0.02, 0.34, false);

        this.addPart(g, this.geo.sphere, coal, 0.4, 0.42, 0.38, 0, 0.4, 0.02);
        const cowl = this.addPart(g, this.geo.cone, mantle, 0.94, 0.74, 0.94, 0, 0.54, -0.1);
        cowl.rotation.x = -0.34;
        this.addPart(g, this.geo.octa, obs, 0.33, 0.42, 0.24, 0, 0.4, 0.28);
        this.addPart(g, this.geo.box, trimGold, 0.055, 0.42, 0.07, 0, 0.44, 0.47, false);
        for (const s of [-1, 1]) {
          const eye = this.addPart(g, this.geo.octa, amber, 0.095, 0.055, 0.06, s * 0.15, 0.41, 0.44, false);
          eye.rotation.z = -s * 0.25;
          const sh = this.addPart(g, this.geo.cone, obs, 0.28, 0.34, 0.28, s * 0.44, 0.08, 0);
          sh.rotation.z = -s * 0.95;
          const armZ = isMenu ? Math.sin(t * 2.2 + s) * 0.06 : -walk * s;
          this.addPart(g, this.geo.cyl, mantle, 0.095, 0.3, 0.095, s * 0.41, -0.15, armZ);
        }

        // Парящие витражные перья-осколки за спиной (вместо плоских жёлтых крыльев)
        const plumeWave = isDead ? 0 : Math.sin(t * (isWin ? 6.0 : 3.2));
        for (const s of [-1, 1]) {
          const tiers = [
            { ox: 0.48, oy: 0.46, oz: -0.32, len: 0.72, w: 0.14, rz: 0.56, ry: 0.38 },
            { ox: 0.62, oy: 0.22, oz: -0.36, len: 0.62, w: 0.12, rz: 0.92, ry: 0.32 },
            { ox: 0.5, oy: -0.02, oz: -0.34, len: 0.48, w: 0.1, rz: 1.24, ry: 0.26 },
          ];
          tiers.forEach((ft, fi) => {
            const lag = isDead ? 0 : Math.sin(t * 3.2 - fi * 0.55) * 0.12;
            const px = s * (ft.ox + lag * 0.16);
            const py = ft.oy + lag * 0.18;
            const quill = this.addPart(g, this.geo.octa, obs, ft.w, ft.len * 0.54, 0.055, px, py, ft.oz);
            quill.rotation.z = -s * (ft.rz + plumeWave * 0.12);
            quill.rotation.y = s * ft.ry;
            const edge = this.addPart(g, this.geo.octa, fi === 0 ? amber : magma, ft.w * 0.55, ft.len * 0.48, 0.065, px + s * 0.03, py + 0.03, ft.oz + 0.02, false);
            edge.rotation.z = quill.rotation.z;
            edge.rotation.y = quill.rotation.y;
          });
        }

        const halo = this.addPart(g, this.geo.torus, trimGold, 0.44, 0.44, 0.44, 0, 0.62, -0.36, false);
        halo.rotation.z = t * 1.4;
        const levR = 0.46 + plumeWave * 0.04;
        const levRing = this.addPart(g, this.geo.torusThin, magma, levR, levR, levR, 0, -0.62, 0, false);
        levRing.rotation.x = Math.PI / 2;
        levRing.rotation.z = -t * 1.8;
      } else if (charId === "thornweaver") {
        // Вереск — лесной друид с накидкой из мха, ветвистыми рогами и посохом спор
        const moss = hMat("#2b4a34", { rough: 0.94 });
        const leaf = hMat("#3d6b47", { rough: 0.92 });
        const bark = hMat("#543620", { rough: 0.94 });
        const spore = hMat("#70e000", { emissive: "#70e000", emissiveInt: 1.4 });
        this.addPart(g, this.geo.cone, moss, 0.9, 0.88, 0.9, 0, -0.14, 0);
        this.addPart(g, this.geo.cyl, leaf, 0.46, 0.18, 0.46, 0, 0.08, 0);
        this.addPart(g, this.geo.cyl, bark, 0.38, 0.08, 0.38, 0, -0.2, 0);
        this.addPart(g, this.geo.sphere, bark, 0.44, 0.44, 0.44, 0, 0.39, 0);
        this.addPart(g, this.geo.box, moss, 0.48, 0.18, 0.36, 0, 0.56, -0.04);
        for (const s of [-1, 1]) {
          const ant = this.addPart(g, this.geo.cyl, bark, 0.05, 0.62, 0.05, s * 0.32, 0.8, 0);
          ant.rotation.z = -s * 0.54;
          const twig = this.addPart(g, this.geo.cyl, bark, 0.035, 0.32, 0.035, s * 0.48, 0.96, 0.06);
          twig.rotation.z = s * 0.32;
          const spR = isDead ? 0.07 : 0.07 + Math.sin(t * 3.4 + s * 1.5) * 0.018;
          this.addPart(g, this.geo.sphere, spore, spR, spR, spR, s * 0.54, 1.08 + Math.sin(t * 2.6 + s) * 0.025, 0.08, false);
          this.addPart(g, this.geo.sphere, spore, 0.085, 0.085, 0.06, s * 0.16, 0.4, 0.42, false);
          this.addPart(g, this.geo.cyl, bark, 0.09, 0.28, 0.09, s * 0.4, -0.14, -walk * s);
        }
        // Посох с парящим и вращающимся споровым бутоном
        const staffY = isWin ? 0.16 : Math.sin(t * 1.8) * 0.035;
        this.addPart(g, this.geo.cyl, bark, 0.05, 0.95, 0.05, -0.5, staffY, 0.16);
        const bud = this.addPart(g, this.geo.octa, spore, 0.16, 0.2, 0.16, -0.5, staffY + 0.55 + Math.sin(t * 3.2) * 0.07, 0.16, false);
        bud.rotation.y = t * 2.4;
        bud.rotation.z = Math.sin(t * 2.1) * 0.22;
      } else if (charId === "mirage") {
        // Мираж — зеркальный ассасин с шарфом, парными клинками и призмой
        const cloth = hMat("#17232c", { rough: 0.88 });
        const scarf = hMat("#1f4d43", { rough: 0.9 });
        const emerald = hMat("#34d399", { emissive: "#34d399", emissiveInt: 1.45 });
        const glass = hMat("#a7f3d0", { metal: 0.78, rough: 0.22 });
        this.addPart(g, this.geo.cyl, cloth, 0.31, 0.5, 0.28, 0, -0.17, 0);
        this.addPart(g, this.geo.cyl, scarf, 0.36, 0.14, 0.34, 0, 0.1, 0);
        // Развевающийся шарф за спиной
        const tail = this.addPart(g, this.geo.box, scarf, 0.24, 0.58, 0.07, 0, -0.14, -0.34 - Math.abs(walk) * 0.3);
        tail.rotation.x = 0.28 + Math.sin(t * 4.8) * 0.14;
        tail.rotation.z = Math.sin(t * 2.7) * 0.1;
        this.addPart(g, this.geo.octa, cloth, 0.47, 0.48, 0.45, 0, 0.39, 0);
        this.addPart(g, this.geo.box, glass, 0.05, 0.42, 0.08, 0, 0.42, 0.42, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.box, emerald, 0.13, 0.05, 0.06, s * 0.16, 0.4, 0.42, false);
          this.addPart(g, this.geo.sphere, scarf, 0.17, 0.14, 0.17, s * 0.38, 0.04, 0);
          this.addPart(g, this.geo.cyl, cloth, 0.09, 0.28, 0.09, s * 0.38, -0.16, -walk * s);
          this.addPart(g, this.geo.cyl, cloth, 0.11, 0.26, 0.11, s * 0.15, -0.44, walk * s);
          this.addPart(g, this.geo.box, scarf, 0.15, 0.09, 0.22, s * 0.15, -0.55, 0.04 + walk * s);
          // Парные зеркальные клинки (встречное боевое покачивание)
          const dagWave = isDead ? 0 : Math.sin(t * 3.1 + s * 1.4) * 0.18;
          const dag = this.addPart(g, this.geo.box, glass, 0.055, 0.52, 0.09, s * 0.46, -0.1 + dagWave * 0.2, 0.24);
          dag.rotation.x = (isWin ? 0.35 : 0.95) + dagWave;
          dag.rotation.z = s * (0.18 + Math.sin(t * 2.4) * 0.08);
        }
        const prism = this.addPart(g, this.geo.octa, glass, 0.18, 0.32, 0.18, 0, 0.54 + Math.sin(t * 3.5) * 0.09, -0.48, false);
        prism.rotation.y = t * 3.1;
        prism.rotation.x = Math.sin(t * 2.0) * 0.32;
      } else if (charId === "volt_smith") {
        // Громобой — механик искр в медном шлеме, фартуке, с катушками Теслы и ключом
        const copper = hMat("#8a5528", { metal: 0.68, rough: 0.38 });
        const leather = hMat("#472e1e", { rough: 0.92 });
        const suit = hMat("#1d2838", { rough: 0.88 });
        const volt = hMat("#38bdf8", { emissive: "#38bdf8", emissiveInt: 1.55 });
        this.addPart(g, this.geo.cyl, suit, 0.37, 0.52, 0.34, 0, -0.15, 0);
        this.addPart(g, this.geo.box, leather, 0.44, 0.5, 0.1, 0, -0.2, 0.32);
        this.addPart(g, this.geo.cyl, copper, 0.42, 0.09, 0.38, 0, -0.24, 0);
        // Клёпаный медный шлем и визор
        this.addPart(g, this.geo.sphere, copper, 0.46, 0.46, 0.46, 0, 0.39, 0);
        this.addPart(g, this.geo.box, leather, 0.54, 0.08, 0.2, 0, 0.5, 0.38);
        this.addPart(g, this.geo.box, volt, 0.46, 0.13, 0.12, 0, 0.39, 0.42, false);
        // Аккумулятор за спиной (мерцающий зарядный стержень)
        this.addPart(g, this.geo.box, copper, 0.44, 0.46, 0.24, 0, -0.06, -0.36);
        const coreH = 0.3 + (isDead ? 0 : Math.sin(t * 5.2) * 0.05);
        this.addPart(g, this.geo.cyl, volt, 0.095, coreH, 0.095, 0, -0.06, -0.47, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.cyl, copper, 0.1, 0.44, 0.1, s * 0.48, 0.26, -0.1);
          this.addPart(g, this.geo.cyl, suit, 0.14, 0.06, 0.14, s * 0.48, 0.34, -0.1);
          const orbR = isDead ? 0.12 : 0.125 + Math.abs(Math.sin(t * 7.5 + s * 1.3)) * 0.032;
          this.addPart(g, this.geo.sphere, volt, orbR, orbR, orbR, s * 0.48, 0.54 + Math.sin(t * 8 + s) * 0.045, -0.1, false);
          this.addPart(g, this.geo.cyl, suit, 0.11, 0.28, 0.11, s * 0.16, -0.44, walk * s);
          this.addPart(g, this.geo.box, leather, 0.17, 0.1, 0.24, s * 0.16, -0.55, 0.04 + walk * s);
        }
      } else if (charId === "stargazer") {
        // Астра — звездочёт бездны в звёздной мантии с полумесяцем и астролябией
        const robe = hMat("#26163f", { rough: 0.92 });
        const trim = hMat("#472673", { rough: 0.86 });
        const gold = hMat("#e8b848", { metal: 0.72, rough: 0.3 });
        const star = hMat("#e0aaff", { emissive: "#c77dff", emissiveInt: 1.5 });
        this.addPart(g, this.geo.cone, robe, 0.94, 0.92, 0.94, 0, -0.12, 0);
        this.addPart(g, this.geo.box, gold, 0.16, 0.76, 0.08, 0, -0.15, 0.35);
        this.addPart(g, this.geo.cyl, trim, 0.42, 0.15, 0.42, 0, 0.12, 0);
        this.addPart(g, this.geo.sphere, hMat("#100820"), 0.44, 0.44, 0.44, 0, 0.39, 0);
        const cowl = this.addPart(g, this.geo.cone, robe, 0.9, 0.64, 0.9, 0, 0.56, -0.1);
        cowl.rotation.x = -0.28;
        this.addPart(g, this.geo.cyl, gold, 0.38, 0.07, 0.38, 0, 0.74, 0.04);
        const cres = this.addPart(g, this.geo.torus, gold, 0.22, 0.22, 0.22, 0, 0.84 + Math.sin(t * 2.6) * 0.025, 0.26, false);
        cres.rotation.z = 0.2 + Math.sin(t * 1.8) * 0.16;
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.sphere, star, 0.085, 0.085, 0.06, s * 0.15, 0.4, 0.42, false);
        }
        // Объёмная прецессирующая золотая астролябия и наклонная орбита звезды
        const astro = this.addPart(g, this.geo.torus, gold, 0.66, 0.66, 0.66, 0, 0.42, 0, false);
        astro.rotation.x = Math.PI / 2 + 0.35 + Math.sin(t * 1.4) * 0.14;
        astro.rotation.y = t * 1.25;
        const orbA = t * 2.3;
        const orbitS = this.addPart(
          g,
          this.geo.octa,
          gold,
          0.17,
          0.17,
          0.17,
          Math.cos(orbA) * 0.66,
          0.42 + Math.sin(orbA) * 0.22,
          Math.sin(orbA) * 0.66,
          false,
        );
        orbitS.rotation.y = t * 3.4;
        orbitS.rotation.x = t * 1.8;
      } else {
        // Сольвер (alchemist) — плащ, ремень с зельями, латунные очки и алембик за спиной
        const coat = hMat("#2a352c", { rough: 0.92 });
        const leather = hMat("#4f3422", { rough: 0.92 });
        const brass = hMat("#e4b448", { metal: 0.68, rough: 0.34 });
        const lens = hMat("#80ed99", { emissive: "#38b000", emissiveInt: 1.3 });
        const vialBob = isDead ? 0 : Math.sin(t * 3.1) * 0.025;
        // Пальто, накидка на плечи и кожаный пояс с покачивающимися флаконами
        this.addPart(g, this.geo.cone, coat, 0.84, 0.78, 0.8, 0, -0.18, 0);
        this.addPart(g, this.geo.cyl, leather, 0.38, 0.1, 0.36, 0, -0.22, 0);
        this.addPart(g, this.geo.box, brass, 0.14, 0.11, 0.08, 0, -0.22, 0.37);
        this.addPart(g, this.geo.sphere, lens, 0.08, 0.11, 0.08, -0.28, -0.24 + vialBob, 0.24, false);
        this.addPart(g, this.geo.sphere, hMat("#ffb703", { emissive: "#ff9f1c", emissiveInt: 0.9 }), 0.08, 0.11, 0.08, 0.28, -0.24 - vialBob, 0.24, false);
        // Капюшон, ремешок и латунные очки
        this.addPart(g, this.geo.cyl, leather, 0.4, 0.13, 0.38, 0, 0.1, 0);
        this.addPart(g, this.geo.sphere, coat, 0.47, 0.46, 0.46, 0, 0.39, 0);
        const hood = this.addPart(g, this.geo.cone, coat, 0.82, 0.48, 0.82, 0, 0.58, -0.12);
        hood.rotation.x = -0.34;
        this.addPart(g, this.geo.box, hMat("#141a15"), 0.54, 0.17, 0.12, 0, 0.4, 0.41, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.cyl, brass, 0.15, 0.09, 0.15, s * 0.16, 0.4, 0.45, false);
          this.addPart(g, this.geo.sphere, lens, 0.11, 0.11, 0.06, s * 0.16, 0.4, 0.49, false);
          const armZ = isMenu ? Math.sin(t * 2.1 + s) * 0.05 : -walk * s;
          this.addPart(g, this.geo.cyl, coat, 0.1, 0.28, 0.1, s * 0.4, -0.14, armZ);
          this.addPart(g, this.geo.cyl, leather, 0.12, 0.25, 0.12, s * 0.16, -0.45, walk * s);
          this.addPart(g, this.geo.box, leather, 0.16, 0.09, 0.23, s * 0.16, -0.55, 0.04 + walk * s);
        }
        // Пульсирующий алембик за спиной
        const alPulse = isDead ? 1 : 1 + Math.sin(t * 3.6) * 0.06;
        this.addPart(g, this.geo.sphere, lens, 0.2 * alPulse, 0.23 * alPulse, 0.2 * alPulse, 0, -0.04, -0.4, false);
        this.addPart(g, this.geo.cyl, brass, 0.08, 0.18, 0.08, 0, 0.19, -0.4, false);
        this.addPart(g, this.geo.cyl, leather, 0.1, 0.06, 0.1, 0, 0.29, -0.4, false);
      }

      if (p.flying && charId !== "pyro_glass") {
        const wMat = hMat("#e8f4fa", {
          rough: 0.55,
          emissive: "#a8dadc",
          emissiveInt: 0.22,
        });
        const flap = Math.sin(t * (isWin ? 7.2 : 4.4));
        for (const s of [-1, 1]) {
          for (let fi = 0; fi < 3; fi++) {
            const lag = Math.sin(t * (isWin ? 7.2 : 4.4) - fi * 0.45);
            const fMesh = this.addPart(
              g,
              this.geo.octa,
              wMat,
              0.15 - fi * 0.02,
              0.56 - fi * 0.1,
              0.05,
              s * (0.52 + fi * 0.12),
              0.28 - fi * 0.16 + lag * 0.1,
              -0.28,
            );
            fMesh.rotation.z = -s * (0.72 + fi * 0.26 - flap * 0.22);
            fMesh.rotation.y = s * 0.28;
          }
        }
      }

      // 3D-анимация выпивания Нектара Пепла (поднятая янтарная фляга + аура исцеления)
      if (isDrinking) {
        const lift = Math.sin(drinkProg * Math.PI);
        const flaskBody = hMat("#ffb703", {
          emissive: "#ff9f1c",
          emissiveInt: 1.45,
          smooth: true,
        });
        const flaskNeck = hMat("#d97706", { metal: 0.55, rough: 0.35 });
        const fy = 0.06 + lift * 0.36;
        const fz = 0.42 + lift * 0.14;
        const bottle = this.addPart(g, this.geo.sphere, flaskBody, 0.16, 0.19, 0.16, 0.12 * (1 - lift), fy, fz, false);
        bottle.rotation.x = -lift * 1.15;
        const neck = this.addPart(g, this.geo.cyl, flaskNeck, 0.06, 0.14, 0.06, 0.12 * (1 - lift), fy + 0.14 * (1 - lift * 0.45), fz - lift * 0.12, false);
        neck.rotation.x = -lift * 1.15;
        const healRing = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#ffd166", {
            unlit: true,
            opacity: clamp(lift * 0.85, 0.1, 0.9),
            side: THREE.DoubleSide,
          }),
          0.42 + drinkProg * 0.52,
          0.42 + drinkProg * 0.52,
          1,
          0,
          -0.44 + drinkProg * 0.95,
          0,
          false,
        );
        healRing.rotation.x = Math.PI / 2;
      }

      // 3D-анимация выстрела героя (короткая вспышка заряда)
      if (shootFrac > 0.08 && !isMenu) {
        const flashCol = p.pyro
          ? "#ff9f1c"
          : p.poison
            ? "#80ed99"
            : p.skadi
              ? "#72efdd"
              : p.homing
                ? "#e0aaff"
                : charId === "warden"
                  ? "#ffd166"
                  : charId === "volt_smith"
                    ? "#38bdf8"
                    : charId === "mirage"
                      ? "#6ee7b7"
                      : charId === "alchemist"
                        ? "#80ed99"
                        : "#90e0ef";
        const flScale = shootFrac * 0.28;
        const muzzle = this.addPart(
          g,
          this.geo.octa,
          this.getMat(flashCol, { unlit: true, opacity: clamp(shootFrac * 1.1, 0.2, 1) }),
          flScale,
          flScale,
          flScale * 1.5,
          shootHand * 0.14,
          0.2,
          0.56 + (1 - shootFrac) * 0.16,
          false,
        );
        muzzle.rotation.z = t * 14;
      }

      if (p.aegis) {
        const halo = this.addPart(
          g,
          this.geo.torusThin,
          hMat("#ffd166", {
            emissive: "#ffd166",
            smooth: true,
          }),
          0.45,
          0.45,
          0.45,
          0,
          1.12,
          0,
          false,
        );
        halo.rotation.x = Math.PI / 2;
      }

      if (p.bkbTimer > 0) {
        this.addPart(
          g,
          this.geo.sphere,
          hMat("#e9c46a", { emissive: "#ffd166", opacity: 0.28 }),
          1.18,
          1.18,
          1.18,
          0,
          0.15,
          0,
          false,
        );
      }

      if (p.refractTimer > 0 && !p.isGhost) {
        const refRing = this.addPart(
          g,
          this.geo.torusThin,
          hMat("#6ee7b7", {
            emissive: "#34d399",
            opacity: 0.72,
            smooth: true,
          }),
          1.05,
          1.05,
          1.05,
          0,
          0.25 + Math.sin(t * 6) * 0.12,
          0,
          false,
        );
        refRing.rotation.x = Math.PI / 2;
      }

      if (p.mantleActive && !p.isGhost) {
        const mRing = this.addPart(
          g,
          this.geo.ring,
          hMat("#90e0ef", {
            emissive: "#4cc9f0",
            opacity: 0.65,
            side: THREE.DoubleSide,
          }),
          0.95,
          0.95,
          1,
          0,
          -0.32,
          0,
          false,
        );
        mRing.rotation.x = -Math.PI / 2;
      }

      if (p.counterTimer > 0 && !p.isGhost) {
        const cRing = this.addPart(
          g,
          this.geo.ring,
          hMat("#72efdd", {
            emissive: "#ffd166",
            emissiveInt: 1.2,
            opacity: 0.85,
            side: THREE.DoubleSide,
          }),
          1.12,
          1.12,
          1,
          0,
          -0.26,
          0,
          false,
        );
        cRing.rotation.x = -Math.PI / 2;
      }

      if (p.brimCharging && p.brimCharge > 0) {
        const bCol = p.homing
          ? "#9d4edd"
          : p.skadi
            ? "#4cc9f0"
            : p.pyro || charId === "pyro_glass"
              ? "#ff7b00"
              : "#c90024";
        const sz = 0.06 + p.brimCharge * 0.1;
        this.addPart(
          g,
          this.geo.sphere,
          hMat(bCol, {
            emissive: bCol,
            emissiveInt: 1.2,
            opacity: 0.88,
          }),
          sz,
          sz,
          sz,
          0,
          0.28,
          0.55,
          false,
        );
      }

      if (p.isGhost) {
        const ghostMat = hMat("#bde0fe", {
          emissive: "#4cc9f0",
          emissiveInt: 0.75,
          opacity: 0.48,
          rough: 0.25,
        });
        g.traverse((obj) => {
          if (obj.isMesh) {
            obj.material = ghostMat;
            obj.castShadow = false;
          }
        });
      }
      return g;
    }

    // --- 3D-МОДЕЛИ ВРАГОВ, БОССОВ ЭТАЖЕЙ И ФИНАЛЬНЫХ БОССОВ ---
    buildEnemy3D(e, p, t) {
      const g = this.allocGroup();
      const rad = e.r * this.scale;
      const flash = e.hitFlash > 0;
      const iced = !flash && e.slowTimer > 0;
      const poisoned = !flash && !iced && e.poisonTimer > 0;
      const col = (base) =>
        flash ? "#ffffff" : iced ? "#72efdd" : poisoned ? "#80ed99" : base;
      const faceA = Math.atan2(p.x - e.x, p.y - e.y);
      g.rotation.y = faceA;

      const eyeDark = this.getMat("#110a0d", { rough: 0.3 });
      const whiteMat = this.getMat("#f8f9fa", { rough: 0.4 });
      const eyeGlow = (c) =>
        this.getMat(c, { emissive: c, emissiveInt: 1.35 });

      if (e.isBoss && (e.burrowed || 0) > 0) {
        const dirt = this.getMat("#4a3728", { rough: 0.95 });
        const glow = this.getMat("#ff7b00", { emissive: "#ff595e", emissiveInt: 1.2 });
        const tremble = Math.sin(t * 28) * 0.08;
        this.addPart(g, this.geo.cone, dirt, rad * 1.15, 0.52, rad * 1.15, tremble, 0.26, 0);
        const r = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#ff9f1c", { emissive: "#ff7b00", opacity: 0.75, side: THREE.DoubleSide }),
          rad * 1.25,
          rad * 1.25,
          1,
          0,
          0.1,
          0,
          false,
        );
        r.rotation.x = -Math.PI / 2;
        this.addPart(g, this.geo.octa, glow, 0.24, 0.24, 0.24, 0, 0.56 + Math.abs(tremble), 0, false);
        return g;
      }

      if (e.isFinalBoss) {
        if (e.bossStyle === "mother") {
          // ФИНАЛ I: МАТРИАРХ КОКОНА — гигантская королева-шелкопряд в подвешенном коконе
          const cocoon = this.getMat(col("#6b1d33"), { rough: 0.65, emissive: e.phase2 ? "#ff2a5f" : null, emissiveInt: 0.35 });
          const silk = this.getMat("#f3d5e0", { rough: 0.45, opacity: 0.85 });
          const chitin = this.getMat(col("#2d0a16"), { metal: 0.4, rough: 0.35 });
          const hov = Math.sin(t * 2.4) * 0.14;
          this.addPart(g, this.geo.sphere, cocoon, rad * 0.92, rad * 1.22, rad * 0.88, 0, rad * 1.15 + hov, 0);
          for (let k = 0; k < 4; k++) {
            const bR = rad * (0.98 - k * 0.06);
            const band = this.addPart(g, this.geo.torusThin, silk, bR, bR, bR, 0, rad * (0.75 + k * 0.26) + hov, 0, false);
            band.rotation.x = Math.PI / 2 + (k % 2 ? 0.2 : -0.2);
          }
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI * 2) / 6 + Math.sin(t * 2 + k) * 0.15;
            const claw = this.addPart(g, this.geo.cone, chitin, 0.26, rad * 1.25, 0.16, Math.cos(a) * rad * 0.95, rad * 0.9 + hov, Math.sin(a) * rad * 0.95);
            claw.rotation.z = Math.cos(a) * 0.9;
            claw.rotation.x = Math.sin(a) * 0.9;
          }
          for (const [ex, ey, er] of [[-0.4, 0.3, 0.2], [0.4, 0.3, 0.2], [0, 0.56, 0.24], [-0.22, 0.02, 0.13], [0.22, 0.02, 0.13]]) {
            this.addPart(g, this.geo.sphere, eyeGlow("#ff4d6d"), er, er, 0.14, ex, rad * 1.15 + ey + hov, rad * 0.86, false);
          }
        } else if (e.bossStyle === "gwyn") {
          // ФИНАЛ II: СОЛЯРИС, КОРОЛЬ ПЕПЛА — венценосный монарх с солнечным двуручником
          const cloak = this.getMat(col("#2b1512"), { rough: 0.88 });
          const armor = this.getMat(col("#4d2c1e"), { metal: 0.65, rough: 0.35 });
          const solar = this.getMat("#ffb703", { emissive: "#ff7b00", emissiveInt: 1.15, metal: 0.6, rough: 0.2 });
          this.addPart(g, this.geo.cone, cloak, rad * 1.35, rad * 1.85, rad * 1.35, 0, rad * 0.92, 0);
          this.addPart(g, this.geo.box, armor, rad * 0.92, rad * 0.9, rad * 0.62, 0, rad * 1.25, 0);
          this.addPart(g, this.geo.sphere, this.getMat(col("#3a221c"), { metal: 0.5 }), rad * 0.44, rad * 0.48, rad * 0.44, 0, rad * 1.98, 0);
          const halo = this.addPart(g, this.geo.torus, solar, rad * 1.05, rad * 1.05, rad * 1.05, 0, rad * 2.02, -0.35, false);
          halo.rotation.z = t * 1.3;
          for (let k = 0; k < 8; k++) {
            const a = t * 1.3 + (k * Math.PI * 2) / 8;
            const ray = this.addPart(g, this.geo.cone, solar, 0.14, 0.48, 0.14, Math.cos(a) * rad * 1.12, rad * 2.02 + Math.sin(a) * rad * 1.12, -0.35, false);
            ray.rotation.z = a - Math.PI / 2;
          }
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, eyeGlow("#ffd166"), 0.12, 0.09, 0.09, s * 0.18, rad * 2.0, rad * 0.4, false);
          }
          const blade = this.addPart(g, this.geo.box, eyeGlow("#ff7b00"), 0.2, rad * 2.65, 0.28, rad * 0.85, rad * 1.38, 0.38);
          blade.rotation.x = e.dashTimer > 0 ? 1.4 : 0.45 + Math.sin(t * 2.5) * 0.12;
          this.addPart(g, this.geo.box, solar, 0.72, 0.14, 0.16, rad * 0.85, rad * 0.75, 0.22);
        } else if (e.bossStyle === "ancient") {
          // ФИНАЛ III: АРХИТЕКТОР МОНОЛИТА — небесная обсерватория с тройным гироскопом
          const stone = this.getMat(col("#16324f"), { metal: 0.55, rough: 0.28, emissive: "#4cc9f0", emissiveInt: 0.45 });
          const gold = this.getMat("#ffd166", { metal: 0.78, rough: 0.22 });
          const core = this.addPart(g, this.geo.octa, eyeGlow("#4cc9f0"), rad * 0.78, rad * 1.35, rad * 0.78, 0, rad * 1.45 + Math.sin(t * 2.2) * 0.18, 0);
          core.rotation.y = t * 1.1;
          const g1 = this.addPart(g, this.geo.torus, gold, rad * 1.25, rad * 1.25, rad * 1.25, 0, rad * 1.45, 0, false);
          g1.rotation.x = t * 0.9;
          g1.rotation.y = t * 0.7;
          const g2 = this.addPart(g, this.geo.torusThin, this.getMat("#72efdd", { emissive: "#72efdd", opacity: 0.78 }), rad * 1.5, rad * 1.5, rad * 1.5, 0, rad * 1.45, 0, false);
          g2.rotation.x = -t * 0.8 + 0.8;
          g2.rotation.z = t * 0.6;
          for (let k = 0; k < 4; k++) {
            const a = t * 0.9 + (k * Math.PI) / 2;
            this.addPart(g, this.geo.box, stone, 0.34, 1.35, 0.34, Math.cos(a) * (rad + 0.65), rad * 0.95 + Math.sin(t * 2.6 + k) * 0.16, Math.sin(a) * (rad + 0.65));
          }
          this.addPart(g, this.geo.cyl, this.getMat("#0e1b29", { metal: 0.5 }), rad * 1.15, 0.38, rad * 1.15, 0, 0.19, 0);
        } else {
          // ФИНАЛ IV: АРХИВ БЕЗУМИЯ — искажённый куб-архив с парящими страницами и 3 глазами-разломами
          const body = this.getMat(col("#2d1344"), { emissive: "#9d4edd", emissiveInt: 0.6, rough: 0.35 });
          const page = this.getMat("#f3e8ff", { emissive: "#c77dff", emissiveInt: 0.45, opacity: 0.88 });
          const jx = Math.sin(t * 17) * 0.06;
          const cube = this.addPart(g, this.geo.box, body, rad * 1.15, rad * 1.15, rad * 1.15, jx, rad * 1.25 + Math.sin(t * 2.8) * 0.18, 0);
          cube.rotation.y = t * 0.9;
          cube.rotation.x = Math.sin(t * 1.4) * 0.35;
          for (let k = 0; k < 6; k++) {
            const a = t * 1.7 + (k * Math.PI * 2) / 6;
            const pMesh = this.addPart(g, this.geo.box, page, 0.46, 0.62, 0.06, Math.cos(a) * (rad + 0.55), rad * 1.2 + Math.sin(t * 3.2 + k) * 0.34, Math.sin(a) * (rad + 0.55), false);
            pMesh.rotation.y = -a + Math.PI / 2;
            pMesh.rotation.z = Math.sin(t * 2 + k) * 0.28;
          }
          const eyeCols = ["#ff4d6d", "#ffd166", "#4cc9f0"];
          for (let k = 0; k < 3; k++) {
            const a = t * 2.4 + (k * Math.PI * 2) / 3;
            this.addPart(g, this.geo.sphere, eyeGlow(eyeCols[k]), 0.22, 0.22, 0.22, Math.cos(a) * 0.55, rad * 1.28 + Math.sin(a) * 0.42, rad * 0.72, false);
          }
        }
      } else if (e.isBoss) {
        const tier = e.floorTier || 0;
        if (tier === 0) {
          // ЭТАЖ I: МАТКА РЖАВЧИНЫ — хитиново-ржавый паук-улей с кислотным брюшком и 6 лапами
          const rust = this.getMat(col("#8c3b20"), { rough: 0.78, metal: 0.3, emissive: e.phase2 ? "#b5e48c" : null, emissiveInt: 0.25 });
          const acid = this.getMat("#80ed99", { emissive: "#70e000", emissiveInt: 0.85, rough: 0.3 });
          const legM = this.getMat("#3d2218", { metal: 0.35, rough: 0.7 });
          const pulse = 1 + Math.sin(t * 4) * 0.07;
          this.addPart(g, this.geo.sphere, rust, rad * 0.86, rad * 0.68, rad * 0.92, 0, rad * 0.66, 0.14);
          this.addPart(g, this.geo.sphere, acid, rad * 0.72 * pulse, rad * 0.62, rad * 0.78 * pulse, 0, rad * 0.78, -rad * 0.62);
          for (const s of [-1, 1]) {
            for (let l = -1; l <= 1; l++) {
              const leg = this.addPart(g, this.geo.box, legM, rad * 0.95, 0.14, 0.14, s * rad * 1.02, rad * 0.42 + Math.sin(t * 8 + l * 1.6) * 0.1, l * 0.44);
              leg.rotation.z = -s * 0.52;
            }
            const pincer = this.addPart(g, this.geo.cone, legM, 0.24, 0.68, 0.24, s * 0.44, rad * 0.56, rad * 0.92);
            pincer.rotation.x = Math.PI / 2;
            pincer.rotation.z = s * 0.35;
            this.addPart(g, this.geo.sphere, eyeGlow("#ccff33"), 0.16, 0.16, 0.12, s * 0.26, rad * 0.86, rad * 0.9, false);
          }
          this.addPart(g, this.geo.sphere, eyeGlow("#ccff33"), 0.12, 0.12, 0.1, 0, rad * 0.98, rad * 0.92, false);
        } else if (tier === 1) {
          // ЭТАЖ II: ОБСИДИАНОВЫЙ БУРИЛЬЩИК — бронированный крот-машина с вращающимся буром
          const obs = this.getMat(col("#232730"), { metal: 0.55, rough: 0.42 });
          const lava = this.getMat("#ff7b00", { emissive: "#ff595e", emissiveInt: 1.15 });
          const steel = this.getMat("#adb5bd", { metal: 0.8, rough: 0.25 });
          this.addPart(g, this.geo.cyl, obs, rad * 0.86, rad * 1.1, rad * 0.95, 0, rad * 0.72, 0);
          for (let k = 0; k < 3; k++) {
            this.addPart(g, this.geo.box, lava, rad * 1.18, 0.1, rad * 0.22, 0, rad * (0.45 + k * 0.3), -0.15 + k * 0.12, false);
          }
          const drill = this.addPart(g, this.geo.cone, steel, rad * 1.15, rad * 1.3, rad * 1.15, 0, rad * 0.76, rad * 0.95);
          drill.rotation.x = Math.PI / 2;
          drill.rotation.y = t * 10;
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.box, obs, 0.38, 0.56, 0.78, s * rad * 0.88, rad * 0.45, 0.1);
            this.addPart(g, this.geo.sphere, eyeGlow("#ff9f1c"), 0.16, 0.12, 0.1, s * 0.34, rad * 1.12, rad * 0.55, false);
          }
        } else if (tier === 2) {
          // ЭТАЖ III: ПЛАКАЛЬЩИК СКЛЕПА — призрачный звонарь с колоколом и косой
          const shroud = this.getMat(col("#25362c"), { rough: 0.9, opacity: 0.92 });
          const ghost = this.getMat("#72efdd", { emissive: "#34d399", emissiveInt: 1.2 });
          const bronze = this.getMat("#b08968", { metal: 0.65, rough: 0.38 });
          const hov = 0.28 + Math.sin(t * 2.6) * 0.16;
          this.addPart(g, this.geo.cone, shroud, rad * 1.2, rad * 1.75, rad * 1.2, 0, rad * 0.95 + hov, 0);
          this.addPart(g, this.geo.sphere, this.getMat("#0e1712"), rad * 0.46, rad * 0.46, rad * 0.46, 0, rad * 1.85 + hov, 0);
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, ghost, 0.13, 0.16, 0.1, s * 0.18, rad * 1.86 + hov, rad * 0.4, false);
          }
          const bell = this.addPart(g, this.geo.cone, bronze, 0.62, 0.65, 0.62, -rad * 0.95, rad * 1.0 + hov, 0.3);
          bell.rotation.z = Math.sin(t * 4) * 0.25;
          this.addPart(g, this.geo.cyl, this.getMat("#3d2a22"), 0.08, rad * 2.1, 0.08, rad * 0.9, rad * 1.15 + hov, 0.22);
          const scy = this.addPart(g, this.geo.box, ghost, 0.85, 0.18, 0.08, rad * 0.62, rad * 2.08 + hov, 0.28, false);
          scy.rotation.z = 0.28;
        } else if (tier === 3) {
          // ЭТАЖ IV: ЧАСОВЩИК БЕЗДНЫ — конструкт с гигантским вращающимся циферблатом и стрелками
          const body = this.getMat(col("#231c3d"), { metal: 0.45, rough: 0.4 });
          const brass = this.getMat("#f5c451", { metal: 0.78, rough: 0.24 });
          const cyan = this.getMat("#72efdd", { emissive: "#72efdd", emissiveInt: 1.3 });
          this.addPart(g, this.geo.cyl, body, rad * 0.62, rad * 1.35, rad * 0.56, 0, rad * 0.85, 0);
          this.addPart(g, this.geo.sphere, brass, rad * 0.42, rad * 0.42, rad * 0.42, 0, rad * 1.82, 0);
          const dial = this.addPart(g, this.geo.torus, brass, rad * 1.38, rad * 1.38, rad * 1.38, 0, rad * 1.35, -0.45, false);
          dial.rotation.z = t * 0.7;
          const hand1 = this.addPart(g, this.geo.box, cyan, 0.12, rad * 1.25, 0.08, 0, rad * 1.35, -0.42, false);
          hand1.rotation.z = t * 1.8;
          const hand2 = this.addPart(g, this.geo.box, brass, 0.14, rad * 0.85, 0.08, 0, rad * 1.35, -0.4, false);
          hand2.rotation.z = -t * 0.45;
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.box, brass, 0.14, rad * 1.45, 0.1, s * rad * 0.82, rad * 0.95, 0.26);
            this.addPart(g, this.geo.sphere, cyan, 0.13, 0.13, 0.1, s * 0.16, rad * 1.84, rad * 0.38, false);
          }
        } else if (tier === 4) {
          // ЭТАЖ V: ХРУСТАЛЬНАЯ ВДОВА — ледяная арахнида с короной сосулек
          const ice = this.getMat(col("#48cae4"), { emissive: "#00b4d8", emissiveInt: 0.55, metal: 0.6, rough: 0.15 });
          const crystal = this.getMat("#caf0f8", { emissive: "#72efdd", emissiveInt: 0.8, rough: 0.12 });
          this.addPart(g, this.geo.octa, ice, rad * 0.88, rad * 0.72, rad * 0.95, 0, rad * 0.78, 0);
          this.addPart(g, this.geo.octa, crystal, rad * 0.58, rad * 0.88, rad * 0.58, 0, rad * 1.28, -rad * 0.45);
          for (const s of [-1, 1]) {
            for (let l = -1; l <= 1; l++) {
              const leg = this.addPart(g, this.geo.cone, crystal, 0.2, rad * 1.22, 0.2, s * rad * 1.05, rad * 0.48 + Math.sin(t * 7 + l) * 0.1, l * 0.44);
              leg.rotation.z = -s * 0.95;
            }
            this.addPart(g, this.geo.sphere, eyeGlow("#ffffff"), 0.15, 0.15, 0.12, s * 0.24, rad * 0.92, rad * 0.82, false);
          }
          for (let k = 0; k < 5; k++) {
            const a = (k * Math.PI * 2) / 5;
            this.addPart(g, this.geo.cone, crystal, 0.18, 0.58, 0.18, Math.cos(a) * 0.36, rad * 1.56, Math.sin(a) * 0.36);
          }
        } else if (tier === 5) {
          // ЭТАЖ VI: КУЗНЕЦ ШЛАКА — великан с пылающей печью в груди и молотом-наковальней
          const iron = this.getMat(col("#382320"), { metal: 0.65, rough: 0.45 });
          const magma = this.getMat("#ff6b00", { emissive: "#ff4d00", emissiveInt: 1.4 });
          const walk = Math.hypot(e.vx, e.vy) > 15 ? Math.sin(t * 6) * 0.18 : 0;
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.box, iron, 0.44, 0.68, 0.48, s * rad * 0.45, 0.34, s * walk);
          }
          this.addPart(g, this.geo.box, iron, rad * 1.42, rad * 1.35, rad * 1.1, 0, rad * 1.08, 0);
          this.addPart(g, this.geo.sphere, magma, rad * 0.54, rad * 0.54, 0.38, 0, rad * 1.05, rad * 0.48, false);
          this.addPart(g, this.geo.box, iron, rad * 0.85, 0.12, 0.12, 0, rad * 1.18, rad * 0.62, false);
          this.addPart(g, this.geo.box, iron, rad * 0.85, 0.12, 0.12, 0, rad * 0.92, rad * 0.62, false);
          this.addPart(g, this.geo.cyl, iron, rad * 0.46, 0.52, rad * 0.46, 0, rad * 1.92, 0);
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, eyeGlow("#ffd166"), 0.16, 0.1, 0.1, s * 0.22, rad * 1.94, rad * 0.42, false);
          }
          const hammer = this.allocGroup();
          hammer.position.set(rad * 0.95, rad * 1.25, 0.18);
          hammer.rotation.x = e.slamWindup > 0 ? -1.3 : 0.2 + Math.sin(t * 2.5) * 0.14;
          this.addPart(hammer, this.geo.cyl, this.getMat("#5c3b23"), 0.14, rad * 1.9, 0.14, 0, 0.2, 0.18);
          this.addPart(hammer, this.geo.box, magma, 0.86, 0.58, 0.58, 0, rad * 1.08, 0.18);
          g.add(hammer);
        } else if (tier === 6) {
          // ЭТАЖ VII: ИНКВИЗИТОР ЗАТМЕНИЯ — парящий судья с чёрным солнцем и 4 клинками
          const robe = this.getMat(col("#24123b"), { rough: 0.78 });
          const gold = this.getMat("#f5c451", { emissive: "#ff9f1c", emissiveInt: 0.75, metal: 0.7 });
          const voidM = this.getMat("#0b0612", { rough: 0.3 });
          const hov = 0.35 + Math.sin(t * 2.4) * 0.15;
          this.addPart(g, this.geo.cone, robe, rad * 1.15, rad * 1.8, rad * 1.15, 0, rad * 0.9 + hov, 0);
          this.addPart(g, this.geo.sphere, voidM, rad * 0.48, rad * 0.48, rad * 0.48, 0, rad * 1.95 + hov, 0);
          const eclipse = this.addPart(g, this.geo.torus, gold, rad * 0.85, rad * 0.85, rad * 0.85, 0, rad * 1.95 + hov, -0.25, false);
          eclipse.rotation.z = t * 1.4;
          for (const s of [-1, 1]) {
            const wing = this.addPart(g, this.geo.box, this.getMat("#4c2c85", { emissive: "#9d4edd", emissiveInt: 0.45 }), rad * 1.45, 0.14, 0.52, s * rad * 1.15, rad * 1.35 + hov, -0.3);
            wing.rotation.z = s * (0.35 + Math.sin(t * 3.4) * 0.18);
          }
          for (let k = 0; k < 4; k++) {
            const a = t * 1.9 + (k * Math.PI) / 2;
            const bld = this.addPart(g, this.geo.box, gold, 0.14, 0.92, 0.08, Math.cos(a) * (rad + 0.55), rad * 1.3 + hov + Math.sin(t * 3 + k) * 0.14, Math.sin(a) * (rad + 0.55), false);
            bld.rotation.y = -a;
          }
        } else {
          // ЭТАЖ VIII: ЛЕВИАФАН ПУСТОТЫ — многоглазая сущность бездны с кольцами разлома
          const abyss = this.getMat(col("#1a0b24"), { emissive: "#7209b7", emissiveInt: 0.65, rough: 0.35 });
          const rift = this.getMat("#c77dff", { emissive: "#f72585", emissiveInt: 1.25 });
          const hov = 0.25 + Math.sin(t * 2.8) * 0.16;
          this.addPart(g, this.geo.sphere, abyss, rad * 1.05, rad * 0.92, rad * 1.15, 0, rad * 1.05 + hov, 0);
          const r1 = this.addPart(g, this.geo.torus, rift, rad * 1.48, rad * 1.48, rad * 1.48, 0, rad * 1.05 + hov, 0, false);
          r1.rotation.x = Math.PI / 2 + Math.sin(t * 1.5) * 0.35;
          r1.rotation.y = t * 1.4;
          for (let k = 0; k < 5; k++) {
            const a = (k - 2) * 0.38;
            this.addPart(g, this.geo.sphere, eyeGlow(k % 2 ? "#ff2a5f" : "#4cc9f0"), 0.17, 0.17, 0.12, Math.sin(a) * rad * 0.92, rad * 1.18 + Math.cos(a) * 0.18 + hov, Math.cos(a) * rad * 1.02, false);
          }
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + t * 1.1;
            const tend = this.addPart(g, this.geo.cone, abyss, 0.26, rad * 1.3, 0.26, Math.cos(a) * rad * 0.85, rad * 0.45 + hov, Math.sin(a) * rad * 0.85);
            tend.rotation.z = Math.cos(a) * 0.6;
          }
        }
      } else if (e.kind === "fly") {
        // Муха: сегментированное брюшко, 4 крыла, усики и фасеточные глаза
        const flap = Math.sin(t * 26) * 0.5;
        const bodyMat = this.getMat(col("#1e2030"), { rough: 0.72 });
        const thoraxMat = this.getMat(col("#32354d"), { rough: 0.78 });
        const wingMat = this.getMat("#dceeff", { opacity: 0.62, rough: 0.25 });
        this.addPart(g, this.geo.sphere, bodyMat, rad * 0.84, rad * 0.76, rad * 0.9, 0, 1.4, 0.05);
        this.addPart(g, this.geo.sphere, thoraxMat, rad * 0.66, rad * 0.56, rad * 0.72, 0, 1.3, -rad * 0.72);
        this.addPart(g, this.geo.cyl, this.getMat("#4b4f6e"), rad * 0.52, 0.08, rad * 0.52, 0, 1.3, -rad * 0.55, false);
        for (const s of [-1, 1]) {
          const w1 = this.addPart(g, this.geo.box, wingMat, 0.72, 0.035, 0.3, s * 0.58, 1.54, 0.04, false);
          w1.rotation.z = s * (0.28 + flap);
          const w2 = this.addPart(g, this.geo.box, wingMat, 0.52, 0.03, 0.22, s * 0.48, 1.48, -0.24, false);
          w2.rotation.z = s * (0.18 - flap * 0.7);
          this.addPart(g, this.geo.sphere, eyeGlow("#ff2a5f"), 0.16, 0.16, 0.13, s * 0.17, 1.46, rad * 0.78, false);
          const ant = this.addPart(g, this.geo.cyl, bodyMat, 0.025, 0.26, 0.025, s * 0.12, 1.66, rad * 0.68, false);
          ant.rotation.x = 0.55;
          ant.rotation.z = -s * 0.35;
        }
      } else if (e.kind === "hopper") {
        // Паук-прыгун: хитиновый панцирь с узором, сочленённые лапы, хелицеры и 6 глаз
        const bodyMat = this.getMat(col("#c9522a"), { rough: 0.82 });
        const stripeMat = this.getMat(col("#4a1b0d"), { rough: 0.88 });
        const legMat = this.getMat("#361508", { rough: 0.9 });
        const wig = Math.sin(t * 12) * 0.14;
        this.addPart(g, this.geo.sphere, bodyMat, rad * 0.96, rad * 0.72, rad * 0.98, 0, rad * 0.68, -0.14);
        this.addPart(g, this.geo.box, stripeMat, rad * 0.46, 0.1, rad * 1.05, 0, rad * 1.15, -0.16, false);
        this.addPart(g, this.geo.sphere, this.getMat(col("#a63c1a")), rad * 0.64, rad * 0.52, rad * 0.64, 0, rad * 0.58, rad * 0.64);
        for (const s of [-1, 1]) {
          // Жвалы
          const fang = this.addPart(g, this.geo.cone, legMat, 0.13, 0.34, 0.13, s * 0.16, rad * 0.42, rad * 1.16);
          fang.rotation.x = Math.PI * 0.78;
          for (let l = -1; l <= 1; l++) {
            const up = this.addPart(g, this.geo.box, legMat, 0.44, 0.07, 0.07, s * (rad * 0.88), rad * 0.68 + wig * l, l * 0.25);
            up.rotation.z = s * 0.35;
            const lo = this.addPart(g, this.geo.box, legMat, 0.42, 0.06, 0.06, s * (rad * 1.24), rad * 0.42 + wig * l, l * 0.25);
            lo.rotation.z = -s * 0.95;
          }
        }
        [
          [-0.17, 0.04, 0.085],
          [0.17, 0.04, 0.085],
          [-0.07, 0.15, 0.06],
          [0.07, 0.15, 0.06],
        ].forEach(([ex, ey, er]) => {
          this.addPart(g, this.geo.sphere, eyeGlow("#ffbe0b"), er, er, er, ex, rad * 0.62 + ey, rad * 1.16, false);
        });
      } else if (e.kind === "spitter") {
        // Плевака: надувается перед плевком с ядовитым шаром в пасти и резко бросается вперёд при выстреле
        const bodyG = this.allocGroup();
        const wind = e.shootTimer < 0.42 ? clamp((0.42 - e.shootTimer) / 0.42, 0, 1) : 0;
        const recoil = clamp((e.shootAnim || 0) / 0.24, 0, 1);
        bodyG.scale.set(
          1 + wind * 0.22 - recoil * 0.14,
          1 - wind * 0.12 + recoil * 0.1,
          1 + wind * 0.18 + recoil * 0.22,
        );
        bodyG.position.z = recoil * 0.18 - wind * 0.08;
        const bodyMat = this.getMat(col("#4d754c"), { rough: 0.86 });
        const bellyMat = this.getMat(col("#7a9e68"), { rough: 0.9 });
        const pustuleMat = this.getMat("#c7e872", { emissive: "#9ef01a", emissiveInt: 0.55 + wind * 0.9 });
        this.addPart(bodyG, this.geo.sphere, bodyMat, rad * 1.02, rad * 0.74, rad * 1.05, 0, rad * 0.72, 0);
        this.addPart(bodyG, this.geo.sphere, bellyMat, rad * 0.72, rad * 0.42, rad * 0.74, 0, rad * 0.42, 0.14);
        for (const [px, py, pz, pr] of [[-0.36, 1.12, -0.14, 0.16], [0.34, 1.08, -0.2, 0.14], [0, 1.26, -0.32, 0.18]]) {
          const ps = pr * (1 + wind * 0.28);
          this.addPart(bodyG, this.geo.sphere, pustuleMat, ps, ps * 0.85, ps, px, rad * py, pz, false);
        }
        for (const s of [-1, 1]) {
          this.addPart(bodyG, this.geo.box, bodyMat, 0.24, 0.14, 0.38, s * rad * 0.72, 0.12, 0.22);
          this.addPart(bodyG, this.geo.sphere, eyeGlow("#ffbe0b"), 0.16, 0.16, 0.13, s * 0.25, rad * 1.12, rad * 0.66, false);
          this.addPart(bodyG, this.geo.sphere, eyeDark, 0.07, 0.07, 0.06, s * 0.25, rad * 1.12, rad * 0.78, false);
          this.addPart(bodyG, this.geo.cone, whiteMat, 0.07, 0.14, 0.07, s * 0.14, rad * 0.56, rad * 0.94, false);
        }
        this.addPart(bodyG, this.geo.box, eyeDark, 0.46, 0.18 + (wind + recoil) * 0.16, 0.14, 0, rad * 0.54, rad * 0.92, false);
        if (wind > 0.12 || recoil > 0.1) {
          const orbR = 0.14 + wind * 0.14 + recoil * 0.12;
          this.addPart(bodyG, this.geo.sphere, eyeGlow("#9ef01a"), orbR, orbR, orbR, 0, rad * 0.54, rad * 1.08, false);
        }
        g.add(bodyG);
      } else if (e.kind === "clotty") {
        // Сгусток: набухает и дрожит перед 4-сторонним залпом, затем резко выстреливает
        const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
        const recoil = clamp((e.shootAnim || 0) / 0.24, 0, 1);
        const pulse = 1 + Math.sin(t * 4) * 0.07 + wind * 0.2 + recoil * 0.24;
        const pulseY = 0.84 - wind * 0.14 - recoil * 0.18;
        const blob = this.getMat(col("#9e192a"), { rough: 0.76, emissive: wind > 0.1 ? "#ff2a5f" : null, emissiveInt: wind * 0.55 });
        const darkBlob = this.getMat(col("#660e1a"), { rough: 0.84 });
        const bone = this.getMat("#dfd3c3", { rough: 0.88 });
        this.addPart(g, this.geo.sphere, blob, rad * pulse, rad * pulseY, rad * pulse, Math.sin(t * 32) * wind * 0.04, rad * 0.8, 0);
        if (recoil > 0.12) {
          const burst = this.addPart(g, this.geo.ring, eyeGlow("#ff4d6d"), rad * (1.2 + (1 - recoil) * 0.9), rad * (1.2 + (1 - recoil) * 0.9), 1, 0, rad * 0.8, 0, false);
          burst.rotation.x = -Math.PI / 2;
        }
        this.addPart(g, this.geo.sphere, darkBlob, rad * 0.58, rad * 0.52, rad * 0.58, -0.34, rad * 0.62, 0.22);
        this.addPart(g, this.geo.sphere, blob, rad * 0.52, rad * 0.48, rad * 0.52, 0.34, rad * 0.68, -0.18);
        this.addPart(g, this.geo.sphere, darkBlob, rad * 0.44, rad * 0.42, rad * 0.44, 0, rad * 1.24, -0.1);
        const rib1 = this.addPart(g, this.geo.cone, bone, 0.13, 0.46, 0.13, -0.3, rad * 1.28, -0.05);
        rib1.rotation.z = 0.52;
        const rib2 = this.addPart(g, this.geo.cone, bone, 0.11, 0.38, 0.11, 0.32, rad * 1.18, 0.08);
        rib2.rotation.z = -0.45;
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.sphere, this.getMat("#ffccd5"), 0.13, 0.13, 0.09, s * 0.2, rad * 0.98, rad * 0.88, false);
          this.addPart(g, this.geo.sphere, eyeDark, 0.06, 0.06, 0.05, s * 0.2, rad * 0.98, rad * 0.96, false);
        }
      } else if (e.kind === "hollow") {
        // Полый рыцарь: потёртая кираса, наплечники, треснувший шлем с гребнем, щит и двуручник
        const armor = this.getMat(col("#444b54"), { metal: 0.58, rough: 0.52 });
        const darkArm = this.getMat(col("#282c34"), { metal: 0.5, rough: 0.6 });
        const steel = this.getMat("#c4ccd4", { metal: 0.76, rough: 0.28 });
        const plume = this.getMat("#7a1c24", { rough: 0.92 });
        const walk = Math.hypot(e.vx, e.vy) > 12 ? Math.sin(t * 7) * 0.12 : 0;
        this.addPart(g, this.geo.cyl, armor, 0.42, 0.82, 0.36, 0, 0.46, 0);
        this.addPart(g, this.geo.cyl, darkArm, 0.45, 0.11, 0.39, 0, 0.28, 0);
        this.addPart(g, this.geo.sphere, this.getMat(col("#9aa3ad"), { metal: 0.52, rough: 0.42 }), 0.39, 0.4, 0.39, 0, 1.06, 0);
        const cr = this.addPart(g, this.geo.box, plume, 0.08, 0.28, 0.42, 0, 1.38, -0.06);
        cr.rotation.x = -0.22;
        this.addPart(g, this.geo.box, eyeDark, 0.46, 0.09, 0.1, 0, 1.08, 0.35, false);
        this.addPart(g, this.geo.box, eyeGlow("#ff7b00"), 0.09, 0.05, 0.05, -0.11, 1.08, 0.41, false);
        this.addPart(g, this.geo.box, eyeGlow("#ff7b00"), 0.09, 0.05, 0.05, 0.11, 1.08, 0.41, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.sphere, armor, 0.22, 0.18, 0.22, s * 0.46, 0.78, 0);
          this.addPart(g, this.geo.cyl, darkArm, 0.13, 0.3, 0.13, s * 0.16, 0.15, walk * s);
        }
        // Щит с металлической окантовкой и меч с гардой
        this.addPart(g, this.geo.box, darkArm, 0.11, 0.6, 0.46, -0.5, 0.54, 0.14);
        this.addPart(g, this.geo.box, steel, 0.13, 0.1, 0.48, -0.51, 0.54, 0.14, false);
        const sword = this.addPart(g, this.geo.box, steel, 0.09, 1.12, 0.14, 0.52, 0.76, 0.24);
        sword.rotation.x = e.dashTimer > 0 ? 1.3 : 0.42;
        const guard = this.addPart(g, this.geo.box, armor, 0.34, 0.08, 0.09, 0.52, 0.38, 0.12);
        guard.rotation.x = e.dashTimer > 0 ? 1.3 : 0.42;
      } else if (e.kind === "cultist") {
        // Культист: поднимает посох и заряжает кристалл перед залпом, затем резко направляет посох вперёд
        const wind = e.shootTimer < 0.46 ? clamp((0.46 - e.shootTimer) / 0.46, 0, 1) : 0;
        const recoil = clamp((e.shootAnim || 0) / 0.26, 0, 1);
        const robe = this.getMat(col("#420d28"), { rough: 0.92 });
        const bone = this.getMat("#dfd0be", { rough: 0.85 });
        const trim = this.getMat("#ff4d6d", { emissive: "#ff2a5f", emissiveInt: 0.85 + wind * 0.85 + recoil * 0.7 });
        this.addPart(g, this.geo.cone, robe, 0.94, 0.96, 0.94, 0, 0.48, 0);
        this.addPart(g, this.geo.cyl, trim, 0.54, 0.07, 0.54, 0, 0.1, 0, false);
        this.addPart(g, this.geo.box, trim, 0.16, 0.72, 0.06, 0, 0.48, 0.36, false);
        this.addPart(g, this.geo.sphere, this.getMat("#120914"), 0.36, 0.36, 0.36, 0, 1.0, 0.02);
        this.addPart(g, this.geo.box, bone, 0.34, 0.36, 0.1, 0, 0.98, 0.32);
        this.addPart(g, this.geo.cone, robe, 0.68, 0.52, 0.68, 0, 1.3, -0.06);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.sphere, eyeGlow("#ff4d6d"), 0.075 + wind * 0.025, 0.075 + wind * 0.025, 0.06, s * 0.11, 1.01, 0.37, false);
        }
        const stLift = wind * 0.34;
        const stPitch = recoil * 0.75 - wind * 0.2;
        const stZ = 0.16 + recoil * 0.26;
        const staff = this.addPart(g, this.geo.cyl, this.getMat("#3d2a22"), 0.05, 1.22, 0.05, 0.48, 0.62 + stLift, stZ);
        staff.rotation.x = stPitch;
        const tipY = 1.24 + stLift - recoil * 0.16;
        const tipZ = stZ + recoil * 0.36;
        const haloR = 0.24 + wind * 0.18 + recoil * 0.22;
        const halo = this.addPart(g, this.geo.torus, trim, haloR, haloR, haloR, 0.48, tipY, tipZ, false);
        halo.rotation.y = t * (2.2 + wind * 6);
        const crysS = 1 + wind * 0.45 + recoil * 0.35;
        this.addPart(g, this.geo.octa, trim, 0.15 * crysS, 0.22 * crysS, 0.15 * crysS, 0.48, tipY + Math.sin(t * 4) * 0.05, tipZ, false);
      } else if (e.kind === "turret") {
        // Обелиск: кристалл взмывает и раскручивается перед залпом, затем с импульсом выстреливает кольцом
        const wind = e.shootTimer < 0.44 ? clamp((0.44 - e.shootTimer) / 0.44, 0, 1) : 0;
        const recoil = clamp((e.shootAnim || 0) / 0.26, 0, 1);
        const stone = this.getMat(col("#363140"), { rough: 0.88, metal: 0.18 });
        const trimS = this.getMat(col("#524a61"), { rough: 0.8, metal: 0.28 });
        const orb = this.getMat("#c77dff", { emissive: "#9d4edd", emissiveInt: 1.3 + wind * 0.9 + recoil * 0.8 });
        this.addPart(g, this.geo.cyl, stone, rad * 0.94, 0.26, rad * 0.94, 0, 0.13, 0);
        this.addPart(g, this.geo.box, stone, rad * 0.88, 1.25, rad * 0.88, 0, 0.88, 0);
        this.addPart(g, this.geo.box, trimS, rad * 1.0, 0.14, rad * 1.0, 0, 1.48, 0);
        this.addPart(g, this.geo.box, orb, rad * (0.94 + wind * 0.08), 0.08 + wind * 0.06, rad * (0.94 + wind * 0.08), 0, 0.9, 0, false);
        const cy = 1.98 + Math.sin(t * 3) * 0.1 + wind * 0.32 - recoil * 0.24;
        const ringR = 0.54 + wind * 0.24 + recoil * 0.38;
        const ring = this.addPart(g, this.geo.torus, orb, ringR, ringR, ringR, 0, cy, 0, false);
        ring.rotation.x = Math.PI / 2 + Math.sin(t * (1.8 + wind * 4)) * 0.3;
        ring.rotation.y = t * (1.6 + wind * 5);
        const cs = 1 + wind * 0.25 + recoil * 0.3;
        const crystal = this.addPart(g, this.geo.octa, orb, 0.3 * cs, 0.48 * cs, 0.3 * cs, 0, cy, 0, false);
        crystal.rotation.y = t * (2.2 + wind * 8);
      } else if (e.kind === "bomber") {
        // Подрывник: окованная железом бомба-существо с трещиной пламени и лапками
        const pulse = 1 + Math.sin(t * 9) * 0.08;
        const body = this.getMat(col("#291d24"), { emissive: "#ff595e", emissiveInt: 0.35, rough: 0.72 });
        const iron = this.getMat("#4f5666", { metal: 0.65, rough: 0.4 });
        this.addPart(g, this.geo.sphere, body, rad * pulse, rad * pulse, rad * pulse, 0, rad * 0.94, 0);
        this.addPart(g, this.geo.cyl, iron, rad * 1.03 * pulse, 0.1, rad * 1.03 * pulse, 0, rad * 0.94, 0, false);
        this.addPart(g, this.geo.cyl, iron, 0.2, 0.24, 0.2, 0, rad * 1.88, 0);
        const fuse = this.addPart(g, this.geo.cyl, this.getMat("#c9b086"), 0.045, 0.26, 0.045, 0.08, rad * 2.04, 0, false);
        fuse.rotation.z = -0.45;
        this.addPart(g, this.geo.sphere, eyeGlow("#ffd166"), 0.13, 0.13, 0.13, 0.16, rad * 2.16, 0, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.box, iron, 0.18, 0.14, 0.26, s * 0.22, 0.08, 0.05);
          this.addPart(g, this.geo.sphere, eyeGlow("#ff7b00"), 0.13, 0.13, 0.09, s * 0.22, rad * 1.06, rad * 0.88, false);
        }
      } else {
        // Бродяга: обтрёпанный плащ, сгорбленная поза, впалые глаза и пепельные трещины
        const skin = this.getMat(col("#c78184"), { rough: 0.92 });
        const rag = this.getMat(col("#4d383b"), { rough: 0.95 });
        const scarM = this.getMat("#4a1822", { rough: 0.9 });
        const bob = Math.sin(t * 7) * 0.08;
        this.addPart(g, this.geo.cyl, rag, 0.34, 0.48, 0.28, 0, 0.32, 0);
        this.addPart(g, this.geo.sphere, skin, 0.47, 0.45, 0.45, 0, 0.88 + bob * 0.3, 0);
        this.addPart(g, this.geo.box, skin, 0.42, 0.07, 0.12, 0, 1.0, 0.39, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.box, skin, 0.11, 0.11, 0.48, s * 0.38, 0.46 + s * bob, 0.28);
          this.addPart(g, this.geo.sphere, eyeDark, 0.11, 0.11, 0.06, s * 0.17, 0.92, 0.41, false);
          this.addPart(g, this.geo.box, scarM, 0.04, 0.14, 0.04, s * 0.17, 0.79, 0.42, false);
        }
        this.addPart(g, this.geo.sphere, eyeDark, 0.15, 0.13, 0.06, 0, 0.72, 0.43, false);
      }

      if (e.isBoss && e.phase2) {
        const aura = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#ff2a5f", {
            emissive: "#ff2a5f",
            opacity: 0.6,
            side: THREE.DoubleSide,
          }),
          rad + 0.4,
          rad + 0.4,
          1,
          0,
          0.08,
          0,
          false,
        );
        aura.rotation.x = -Math.PI / 2;
      }
      if (e.champion) {
        const cCol =
          e.champion === "crimson"
            ? "#ff2a5f"
            : e.champion === "swift"
              ? "#ffd166"
              : "#adb5bd";
        const cRing = this.addPart(
          g,
          this.geo.ring,
          this.getMat(cCol, {
            emissive: cCol,
            opacity: 0.72,
            side: THREE.DoubleSide,
          }),
          rad + 0.28,
          rad + 0.28,
          1,
          0,
          0.07,
          0,
          false,
        );
        cRing.rotation.x = -Math.PI / 2;
      }
      if (e.slamWindup > 0) {
        const slamR = rad + 1.5 * (1 - e.slamWindup / 0.55);
        const ring = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#ff4d6d", {
            emissive: "#ff4d6d",
            opacity: 0.7,
            side: THREE.DoubleSide,
          }),
          slamR,
          slamR,
          1,
          0,
          0.12,
          0,
          false,
        );
        ring.rotation.x = -Math.PI / 2;
      }
      return g;
    }

    // --- 3D-МОДЕЛЬ ПИКАПА ---
    buildPickup3D(pk, t) {
      const g = this.allocGroup();
      const bob = Math.sin(t * 2.2 + pk.x) * 0.1;

      if (pk.kind === "coin") {
        const coin = this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#ffd12e", {
            emissive: "#d99100",
            emissiveInt: 0.35,
            metal: 0.75,
            rough: 0.25,
          }),
          0.34,
          0.1,
          0.34,
          0,
          0.42 + bob,
          0,
        );
        coin.rotation.z = Math.PI / 2;
        coin.rotation.y = t * 2.4;
      } else if (pk.kind.includes("heart") || pk.kind.includes("soul")) {
        const isSoul = pk.kind.includes("soul");
        const hMat = this.getMat(isSoul ? "#4cc9f0" : "#e63946", {
          emissive: isSoul ? "#0077b6" : "#9d0208",
          emissiveInt: 0.45,
          rough: 0.35,
        });
        const hg = this.allocGroup();
        hg.position.y = 0.45 + bob;
        hg.rotation.y = t * 1.4;
        this.addPart(
          hg,
          this.geo.sphere,
          hMat,
          0.2,
          0.2,
          0.18,
          -0.14,
          0.1,
          0,
        );
        this.addPart(
          hg,
          this.geo.sphere,
          hMat,
          0.2,
          0.2,
          0.18,
          0.14,
          0.1,
          0,
        );
        const tip = this.addPart(
          hg,
          this.geo.cone,
          hMat,
          0.56,
          0.45,
          0.34,
          0,
          -0.12,
          0,
        );
        tip.rotation.x = Math.PI;
        g.add(hg);
      } else if (pk.kind.includes("bomb")) {
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat("#2b2d42", { metal: 0.45, rough: 0.4 }),
          0.34,
          0.34,
          0.34,
          0,
          0.38 + bob,
          0,
        );
        this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#6c757d", { metal: 0.6 }),
          0.12,
          0.14,
          0.12,
          0,
          0.72 + bob,
          0,
        );
        const fuse = this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#ffd166"),
          0.04,
          0.22,
          0.04,
          0.08,
          0.85 + bob,
          0,
          false,
        );
        fuse.rotation.z = -0.5;
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat("#ff595e", {
            emissive: "#ff595e",
            emissiveInt: 1.5,
          }),
          0.09,
          0.09,
          0.09,
          0.16,
          0.94 + bob,
          0,
          false,
        );
      } else if (pk.kind === "shop_usable" && pk.usable) {
        const u = pk.usable;
        this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#23172b", { rough: 0.6 }),
          0.46,
          0.25,
          0.46,
          0,
          0.13,
          0,
        );
        const gem = this.addPart(
          g,
          this.geo.octa,
          this.getMat(u.color, { emissive: u.color, emissiveInt: 0.85 }),
          0.34,
          0.44,
          0.34,
          0,
          0.72 + bob,
          0,
        );
        gem.rotation.y = t * 1.8;
        const lbl = this.getLabelSprite(u.name, "#f3d5ff", 2.2);
        lbl.position.set(0, 1.48, 0);
        g.add(lbl);
      } else if (pk.kind === "chest_wood" || pk.kind === "chest_gold") {
        const isGold = pk.kind === "chest_gold";
        const bodyMat = this.getMat(isGold ? "#e09f1f" : "#6f4518", {
          emissive: isGold ? "#b37400" : null,
          emissiveInt: isGold ? 0.35 : 0,
          metal: isGold ? 0.65 : 0.15,
          rough: isGold ? 0.3 : 0.82,
        });
        const trimMat = this.getMat(isGold ? "#fff3b0" : "#adb5bd", {
          metal: 0.78,
          rough: 0.25,
        });
        this.addPart(g, this.geo.box, bodyMat, 1.08, 0.56, 0.76, 0, 0.28, 0);
        this.addPart(g, this.geo.box, bodyMat, 1.12, 0.2, 0.8, 0, 0.62, 0);
        this.addPart(g, this.geo.box, trimMat, 1.14, 0.1, 0.82, 0, 0.52, 0, false);
        this.addPart(
          g,
          this.geo.box,
          this.getMat("#ffd166", { emissive: "#ffd166", emissiveInt: isGold ? 1.1 : 0.4 }),
          0.18,
          0.22,
          0.12,
          0,
          0.46,
          0.4,
          false,
        );
        const cLbl = this.getLabelSprite(
          isGold ? "ЗОЛОТОЙ СУНДУК" : "СУНДУК",
          isGold ? "#ffd166" : "#e9d8a6",
          2.2,
        );
        cLbl.position.set(0, 1.32, 0);
        g.add(cLbl);
      } else if (pk.kind.startsWith("rune_")) {
        const col =
          pk.kind === "rune_dd"
            ? "#4cc9f0"
            : pk.kind === "rune_haste"
              ? "#ff4d6d"
              : "#52b788";
        const cr = this.addPart(
          g,
          this.geo.octa,
          this.getMat(col, { emissive: col, emissiveInt: 1.0 }),
          0.34,
          0.5,
          0.34,
          0,
          0.65 + bob,
          0,
        );
        cr.rotation.y = t * 2.2;
      }

      if (pk.price) {
        const pr = this.getLabelSprite(`${pk.price}$`, "#ffd166", 1.7);
        pr.position.set(0, 1.12, 0.2);
        g.add(pr);
      }
      return g;
    }

    // --- 3D-МОДЕЛИ ПАССИВНЫХ ПРЕДМЕТОВ НА ПЬЕДЕСТАЛАХ ---
    buildItem3D(icon, color, t) {
      const g = this.allocGroup();
      const mainMat = this.getMat(color, {
        emissive: color,
        emissiveInt: 0.32,
        rough: 0.35,
        metal: 0.25,
      });
      const goldMat = this.getMat("#ffd166", {
        metal: 0.72,
        rough: 0.28,
        emissive: "#b37400",
        emissiveInt: 0.2,
      });
      const metalMat = this.getMat("#ced4da", {
        metal: 0.8,
        rough: 0.22,
      });
      const darkMat = this.getMat("#1b1116", { rough: 0.55 });
      const woodMat = this.getMat("#6f4518", { rough: 0.85 });
      const whiteMat = this.getMat("#f8f9fa", { rough: 0.3 });

      g.position.y = 1.28 + Math.sin(t * 2.2) * 0.14;
      g.rotation.y = t * 1.25;

      if (icon === "onion") {
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.44,
          0.36,
          0.44,
          0,
          -0.05,
          0,
        );
        const leafMat = this.getMat("#52b788", { rough: 0.6 });
        this.addPart(
          g,
          this.geo.cone,
          leafMat,
          0.16,
          0.42,
          0.16,
          0,
          0.42,
          0,
        );
        const l1 = this.addPart(
          g,
          this.geo.cone,
          leafMat,
          0.12,
          0.34,
          0.12,
          -0.12,
          0.36,
          0,
        );
        l1.rotation.z = 0.35;
        const l2 = this.addPart(
          g,
          this.geo.cone,
          leafMat,
          0.12,
          0.34,
          0.12,
          0.12,
          0.36,
          0,
        );
        l2.rotation.z = -0.35;
      } else if (icon === "star") {
        this.addPart(
          g,
          this.geo.torus,
          this.getMat(color, {
            emissive: color,
            emissiveInt: 0.6,
            metal: 0.35,
            rough: 0.32,
          }),
          0.56,
          0.56,
          0.56,
          0,
          0.05,
          0,
          false,
        );
        // Два скрещённых квадрата-ромба + центральный рубин-октаэдр
        const sq1 = this.addPart(g, this.geo.box, mainMat, 0.52, 0.52, 0.08, 0, 0.05, 0);
        sq1.rotation.z = 0;
        const sq2 = this.addPart(g, this.geo.box, mainMat, 0.52, 0.52, 0.08, 0, 0.05, 0);
        sq2.rotation.z = Math.PI / 4;
        this.addPart(g, this.geo.octa, goldMat, 0.22, 0.22, 0.22, 0, 0.05, 0, false);
      } else if (icon === "brimstone") {
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.11,
          0.74,
          0.11,
          0,
          0.08,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.48,
          0.1,
          0.11,
          0,
          0.24,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.4,
          0.1,
          0.11,
          0,
          0.04,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.18,
          0.18,
          0.16,
          -0.2,
          -0.26,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.18,
          0.18,
          0.16,
          0.2,
          -0.26,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          darkMat,
          0.09,
          0.09,
          0.18,
          -0.2,
          -0.26,
          0,
          false,
        );
        this.addPart(
          g,
          this.geo.sphere,
          darkMat,
          0.09,
          0.09,
          0.18,
          0.2,
          -0.26,
          0,
          false,
        );
      } else if (icon === "eye" || icon === "megaeye" || icon === "ice") {
        const s = icon === "megaeye" ? 0.46 : 0.36;
        this.addPart(
          g,
          this.geo.sphere,
          icon === "ice" ? mainMat : whiteMat,
          s,
          s,
          s,
          0,
          0.04,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          icon === "ice" ? this.getMat("#03045e") : mainMat,
          s * 0.56,
          s * 0.56,
          0.12,
          0,
          0.04,
          s * 0.86,
          false,
        );
        this.addPart(
          g,
          this.geo.sphere,
          darkMat,
          s * 0.28,
          s * 0.36,
          0.1,
          0,
          0.04,
          s * 0.96,
          false,
        );
        this.addPart(
          g,
          this.geo.sphere,
          whiteMat,
          s * 0.12,
          s * 0.12,
          0.08,
          -s * 0.16,
          0.04 + s * 0.18,
          s * 0.98,
          false,
        );
        if (icon === "ice") {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + Math.PI / 4;
            const sp = this.addPart(
              g,
              this.geo.cone,
              this.getMat("#caf0f8", {
                emissive: "#72efdd",
                emissiveInt: 0.6,
              }),
              0.14,
              0.34,
              0.14,
              Math.cos(a) * 0.48,
              0.04 + Math.sin(a) * 0.48,
              0,
            );
            sp.rotation.z = a - Math.PI / 2;
          }
        }
      } else if (icon === "crossbow") {
        this.addPart(g, this.geo.box, woodMat, 0.12, 0.12, 0.78, 0, 0, 0);
        const bowL = this.addPart(
          g,
          this.geo.box,
          goldMat,
          0.46,
          0.09,
          0.09,
          -0.22,
          0.02,
          0.2,
        );
        bowL.rotation.y = 0.42;
        const bowR = this.addPart(
          g,
          this.geo.box,
          goldMat,
          0.46,
          0.09,
          0.09,
          0.22,
          0.02,
          0.2,
        );
        bowR.rotation.y = -0.42;
        this.addPart(
          g,
          this.geo.box,
          whiteMat,
          0.78,
          0.025,
          0.025,
          0,
          0.02,
          0.06,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.06,
          0.06,
          0.74,
          0,
          0.09,
          0.08,
        );
        const tip = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.18,
          0.26,
          0.18,
          0,
          0.09,
          0.5,
        );
        tip.rotation.x = Math.PI / 2;
      } else if (icon === "spoon") {
        const h1 = this.addPart(
          g,
          this.geo.cyl,
          mainMat,
          0.045,
          0.44,
          0.045,
          0,
          -0.18,
          0,
        );
        h1.rotation.z = 0.25;
        const h2 = this.addPart(
          g,
          this.geo.cyl,
          mainMat,
          0.045,
          0.34,
          0.045,
          -0.06,
          0.12,
          0.06,
        );
        h2.rotation.z = -0.55;
        h2.rotation.x = 0.35;
        const bowl = this.addPart(
          g,
          this.geo.sphere,
          this.getMat("#e0aaff", { metal: 0.65, rough: 0.25 }),
          0.22,
          0.26,
          0.1,
          0.06,
          0.34,
          0.12,
        );
        bowl.rotation.z = -0.35;
      } else if (icon === "fang") {
        for (const s of [-1, 1]) {
          const f = this.addPart(
            g,
            this.geo.cone,
            whiteMat,
            0.22,
            0.68,
            0.22,
            s * 0.2,
            0.08,
            0,
          );
          f.rotation.x = Math.PI;
          this.addPart(
            g,
            this.geo.sphere,
            mainMat,
            0.09,
            0.11,
            0.09,
            s * 0.2,
            -0.28,
            0,
            false,
          );
        }
      } else if (icon === "orb") {
        this.addPart(
          g,
          this.geo.octa,
          mainMat,
          0.36,
          0.46,
          0.36,
          0,
          0.05,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          whiteMat,
          0.14,
          0.14,
          0.14,
          0,
          0.05,
          0,
          false,
        );
        const r1 = this.addPart(
          g,
          this.geo.torusThin,
          this.getMat("#f3d5ff", {
            emissive: color,
            metal: 0.35,
            rough: 0.3,
          }),
          0.56,
          0.56,
          0.56,
          0,
          0.05,
          0,
          false,
        );
        r1.rotation.x = Math.PI / 3;
        const r2 = this.addPart(
          g,
          this.geo.torusThin,
          this.getMat("#f3d5ff", {
            emissive: color,
            metal: 0.35,
            rough: 0.3,
          }),
          0.56,
          0.56,
          0.56,
          0,
          0.05,
          0,
          false,
        );
        r2.rotation.x = -Math.PI / 3;
      } else if (icon === "sword") {
        const blade = this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.1,
          0.92,
          0.05,
          0.08,
          0.12,
          0,
        );
        blade.rotation.z = -0.45;
        const guard = this.addPart(
          g,
          this.geo.box,
          goldMat,
          0.44,
          0.09,
          0.12,
          -0.15,
          -0.14,
          0,
        );
        guard.rotation.z = -0.45;
        this.addPart(
          g,
          this.geo.sphere,
          goldMat,
          0.1,
          0.1,
          0.1,
          -0.32,
          -0.32,
          0,
        );
      } else if (icon === "arrow") {
        const shaft = this.addPart(
          g,
          this.geo.cyl,
          goldMat,
          0.04,
          0.88,
          0.04,
          0,
          0.04,
          0,
        );
        shaft.rotation.z = -0.65;
        const head = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.24,
          0.28,
          0.12,
          0.3,
          0.32,
          0,
        );
        head.rotation.z = -0.65;
        const feather = this.addPart(
          g,
          this.geo.box,
          whiteMat,
          0.24,
          0.16,
          0.04,
          -0.3,
          -0.22,
          0,
        );
        feather.rotation.z = -0.65;
      } else if (icon === "scythe") {
        const handle = this.addPart(
          g,
          this.geo.cyl,
          darkMat,
          0.05,
          0.96,
          0.05,
          -0.08,
          0.02,
          0,
        );
        handle.rotation.z = -0.25;
        const b1 = this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.5,
          0.14,
          0.06,
          0.18,
          0.42,
          0,
        );
        b1.rotation.z = -0.25;
        const b2 = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.18,
          0.34,
          0.06,
          0.42,
          0.26,
          0,
        );
        b2.rotation.z = -2.4;
      } else if (icon === "shield" || icon === "aegis") {
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.58,
          0.66,
          0.14,
          0,
          0.06,
          0,
        );
        const tip = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.64,
          0.32,
          0.14,
          0,
          -0.4,
          0,
        );
        tip.rotation.x = Math.PI;
        this.addPart(
          g,
          this.geo.sphere,
          icon === "aegis" ? whiteMat : metalMat,
          0.18,
          0.18,
          0.12,
          0,
          0.08,
          0.08,
          false,
        );
      } else if (icon === "heart" || icon === "tarrasque") {
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.24,
          0.24,
          0.22,
          -0.16,
          0.14,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.24,
          0.24,
          0.22,
          0.16,
          0.14,
          0,
        );
        const tip = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.66,
          0.52,
          0.4,
          0,
          -0.12,
          0,
        );
        tip.rotation.x = Math.PI;
        if (icon === "tarrasque") {
          this.addPart(
            g,
            this.geo.box,
            goldMat,
            0.32,
            0.08,
            0.28,
            0,
            0.08,
            0.08,
            false,
          );
          this.addPart(
            g,
            this.geo.box,
            goldMat,
            0.08,
            0.32,
            0.28,
            0,
            0.08,
            0.08,
            false,
          );
        }
      } else if (icon === "wings" || icon === "butterfly") {
        for (const s of [-1, 1]) {
          const wTop = this.addPart(
            g,
            this.geo.box,
            mainMat,
            0.44,
            0.36,
            0.06,
            s * 0.26,
            0.14,
            0,
          );
          wTop.rotation.y = s * 0.35;
          wTop.rotation.z = s * 0.2;
          const wBot = this.addPart(
            g,
            this.geo.box,
            mainMat,
            0.32,
            0.26,
            0.06,
            s * 0.2,
            -0.14,
            0,
          );
          wBot.rotation.y = s * 0.35;
        }
        if (icon === "butterfly") {
          this.addPart(
            g,
            this.geo.cyl,
            darkMat,
            0.05,
            0.52,
            0.05,
            0,
            0.02,
            0,
          );
        }
      } else if (icon === "crown") {
        this.addPart(
          g,
          this.geo.cyl,
          mainMat,
          0.4,
          0.24,
          0.4,
          0,
          -0.05,
          0,
        );
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5;
          this.addPart(
            g,
            this.geo.cone,
            mainMat,
            0.18,
            0.32,
            0.18,
            Math.cos(a) * 0.34,
            0.22,
            Math.sin(a) * 0.34,
          );
        }
      } else if (icon === "flask" || icon === "bounce") {
        this.addPart(
          g,
          this.geo.cyl,
          icon === "bounce" ? whiteMat : mainMat,
          0.32,
          0.46,
          0.32,
          0,
          -0.06,
          0,
        );
        if (icon === "bounce") {
          this.addPart(
            g,
            this.geo.cyl,
            mainMat,
            0.33,
            0.2,
            0.33,
            0,
            -0.06,
            0,
            false,
          );
          this.addPart(
            g,
            this.geo.cyl,
            this.getMat("#e63946"),
            0.18,
            0.22,
            0.18,
            0,
            0.26,
            0,
          );
        } else {
          this.addPart(
            g,
            this.geo.cyl,
            goldMat,
            0.16,
            0.24,
            0.16,
            0,
            0.26,
            0,
          );
        }
      } else if (icon === "ring") {
        this.addPart(
          g,
          this.geo.torus,
          this.getMat(color, {
            emissive: color,
            emissiveInt: 0.45,
            metal: 0.55,
            rough: 0.28,
          }),
          0.46,
          0.46,
          0.46,
          0,
          0,
          0,
        );
        this.addPart(
          g,
          this.geo.octa,
          this.getMat("#d8f3dc", {
            emissive: "#52b788",
            emissiveInt: 0.7,
          }),
          0.16,
          0.16,
          0.16,
          0,
          0.44,
          0,
        );
      } else if (icon === "flame") {
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.3,
          0.28,
          0.3,
          0,
          -0.14,
          0,
        );
        this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.56,
          0.82,
          0.56,
          0,
          0.18,
          0,
        );
        this.addPart(
          g,
          this.geo.cone,
          goldMat,
          0.3,
          0.52,
          0.3,
          0,
          0.08,
          0.12,
          false,
        );
      } else if (icon === "bolt") {
        const b1 = this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.16,
          0.48,
          0.1,
          0.08,
          0.22,
          0,
        );
        b1.rotation.z = -0.45;
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.38,
          0.14,
          0.1,
          0,
          0.02,
          0,
        );
        const b3 = this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.16,
          0.48,
          0.1,
          -0.08,
          -0.18,
          0,
        );
        b3.rotation.z = -0.45;
      } else if (icon === "spider") {
        this.addPart(g, this.geo.sphere, mainMat, 0.34, 0.26, 0.34, 0, 0, 0);
        for (const s of [-1, 1]) {
          for (const lz of [-0.2, 0, 0.2]) {
            const leg = this.addPart(
              g,
              this.geo.box,
              darkMat,
              0.42,
              0.05,
              0.05,
              s * 0.42,
              0.04,
              lz,
            );
            leg.rotation.z = -s * 0.5;
          }
        }
      } else if (icon === "milk") {
        this.addPart(g, this.geo.box, whiteMat, 0.4, 0.55, 0.4, 0, -0.05, 0);
        this.addPart(
          g,
          this.geo.cone,
          metalMat,
          0.54,
          0.26,
          0.54,
          0,
          0.34,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          this.getMat("#74c7ff"),
          0.42,
          0.18,
          0.42,
          0,
          -0.05,
          0,
          false,
        );
      } else if (icon === "parasite" || icon === "ipecac" || icon === "venom") {
        this.addPart(g, this.geo.sphere, mainMat, 0.36, 0.36, 0.36, 0, 0, 0);
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.22,
          0.22,
          0.22,
          0.24,
          0.18,
          0.1,
        );
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.18,
          0.18,
          0.18,
          -0.22,
          -0.16,
          0.12,
        );
      } else if (icon === "mantle" || icon === "orbit") {
        this.addPart(
          g,
          this.geo.torus,
          this.getMat(color, {
            emissive: color,
            emissiveInt: 0.5,
            metal: 0.45,
            rough: 0.3,
          }),
          0.5,
          0.5,
          0.5,
          0,
          0.04,
          0,
          false,
        );
        this.addPart(g, this.geo.box, whiteMat, 0.12, 0.48, 0.08, 0, 0.04, 0);
        this.addPart(g, this.geo.box, whiteMat, 0.48, 0.12, 0.08, 0, 0.04, 0);
      } else if (icon === "mask") {
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.36,
          0.46,
          0.16,
          0,
          0.04,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          darkMat,
          0.09,
          0.12,
          0.06,
          -0.14,
          0.1,
          0.14,
          false,
        );
        this.addPart(
          g,
          this.geo.sphere,
          darkMat,
          0.09,
          0.12,
          0.06,
          0.14,
          0.1,
          0.14,
          false,
        );
      } else if (icon === "chalice") {
        this.addPart(g, this.geo.cyl, goldMat, 0.24, 0.08, 0.24, 0, -0.34, 0);
        this.addPart(g, this.geo.cyl, goldMat, 0.08, 0.34, 0.08, 0, -0.14, 0);
        const cup = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.62,
          0.44,
          0.62,
          0,
          0.22,
          0,
        );
        cup.rotation.x = Math.PI;
      } else if (icon === "hourglass") {
        this.addPart(g, this.geo.cyl, goldMat, 0.34, 0.07, 0.34, 0, 0.36, 0);
        this.addPart(g, this.geo.cyl, goldMat, 0.34, 0.07, 0.34, 0, -0.36, 0);
        const topC = this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.52,
          0.34,
          0.52,
          0,
          0.16,
          0,
        );
        topC.rotation.x = Math.PI;
        this.addPart(g, this.geo.cone, mainMat, 0.52, 0.34, 0.52, 0, -0.16, 0);
      } else if (icon === "magnet") {
        this.addPart(g, this.geo.box, mainMat, 0.14, 0.52, 0.14, -0.24, 0, 0);
        this.addPart(g, this.geo.box, mainMat, 0.14, 0.52, 0.14, 0.24, 0, 0);
        this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.62,
          0.16,
          0.14,
          0,
          0.26,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          metalMat,
          0.16,
          0.14,
          0.16,
          -0.24,
          -0.28,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          metalMat,
          0.16,
          0.14,
          0.16,
          0.24,
          -0.28,
          0,
        );
      } else if (icon === "prism" || icon === "frostcore") {
        this.addPart(g, this.geo.octa, mainMat, 0.38, 0.54, 0.38, 0, 0.04, 0);
      } else if (icon === "lantern") {
        this.addPart(g, this.geo.box, darkMat, 0.36, 0.08, 0.36, 0, 0.32, 0);
        this.addPart(g, this.geo.box, darkMat, 0.36, 0.08, 0.36, 0, -0.32, 0);
        this.addPart(g, this.geo.box, mainMat, 0.28, 0.52, 0.28, 0, 0, 0);
      } else if (icon === "kilncore") {
        this.addPart(g, this.geo.octa, mainMat, 0.36, 0.52, 0.36, 0, 0.04, 0);
        const r1 = this.addPart(
          g,
          this.geo.torusThin,
          goldMat,
          0.56,
          0.56,
          0.56,
          0,
          0.04,
          0,
          false,
        );
        r1.rotation.x = Math.PI / 3;
      } else if (icon === "amber") {
        this.addPart(g, this.geo.octa, mainMat, 0.42, 0.48, 0.36, 0, 0.02, 0);
        this.addPart(g, this.geo.sphere, goldMat, 0.16, 0.16, 0.16, 0, 0.04, 0, false);
      } else if (icon === "spring" || icon === "flywheel" || icon === "thorns") {
        this.addPart(
          g,
          this.geo.torus,
          this.getMat(color, {
            emissive: color,
            emissiveInt: 0.45,
            metal: 0.5,
            rough: 0.3,
          }),
          0.48,
          0.48,
          0.48,
          0,
          0.04,
          0,
          false,
        );
        this.addPart(g, this.geo.cyl, goldMat, 0.14, 0.24, 0.14, 0, 0.04, 0);
      } else if (icon === "scales") {
        this.addPart(g, this.geo.cyl, goldMat, 0.06, 0.72, 0.06, 0, 0, 0);
        this.addPart(g, this.geo.box, goldMat, 0.72, 0.07, 0.07, 0, 0.26, 0);
        this.addPart(g, this.geo.cyl, mainMat, 0.2, 0.08, 0.2, -0.32, 0.04, 0);
        this.addPart(g, this.geo.cyl, mainMat, 0.2, 0.08, 0.2, 0.32, 0.04, 0);
      } else if (icon === "dice") {
        this.addPart(g, this.geo.box, this.diceMat, 0.54, 0.54, 0.54, 0, 0.04, 0);
      } else if (icon === "anchor" || icon === "maul") {
        this.addPart(g, this.geo.cyl, woodMat, 0.07, 0.82, 0.07, 0, 0, 0);
        this.addPart(g, this.geo.box, mainMat, 0.56, 0.24, 0.24, 0, 0.32, 0);
      } else if (icon === "fan" || icon === "sickle" || icon === "guillotine") {
        this.addPart(g, this.geo.box, mainMat, 0.64, 0.44, 0.08, 0, 0.08, 0);
        this.addPart(g, this.geo.cyl, woodMat, 0.06, 0.42, 0.06, 0, -0.26, 0);
      } else if (icon === "boots") {
        this.addPart(g, this.geo.box, mainMat, 0.26, 0.46, 0.32, -0.14, 0.04, 0);
        this.addPart(g, this.geo.box, mainMat, 0.26, 0.22, 0.48, 0.14, -0.08, 0.08);
      } else {
        this.addPart(g, this.geo.sphere, mainMat, 0.36, 0.36, 0.36, 0, 0.04, 0);
      }
      return g;
    }

    syncStaticRoom(game, room, theme) {
      const inCombat = room.enemies.length > 0;
      const doorsSig = Object.values(room.doors)
        .map((d) => (d ? (d.opened ? "1" : "0") : "x"))
        .join("");
      const barrelSig = room.obstacles.filter((o) => o.kind === "barrel").map((o) => o.hp).join("");
      const sig = `${game.floorIndex}_${game.currentRoomKey}_${room.obstacles.length}_${barrelSig}_${doorsSig}_${inCombat}`;
      if (sig === this.lastRoomSig) return;
      this.lastRoomSig = sig;

      this.clearGroup(this.roomGroup);
      this.torchFlames = [];

      const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
      const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
      const floorTier = game.floorIndex % FLOOR_THEMES.length;

      const floorColA =
        room.type === "secret"
          ? "#3b2e47"
          : room.type === "altar"
            ? "#45292d"
            : room.type === "crypt"
              ? "#341e2e"
              : theme.floorA;
      const floorColB =
        room.type === "secret"
          ? "#33273d"
          : room.type === "altar"
            ? "#3b2226"
            : room.type === "crypt"
              ? "#2b1826"
              : theme.floorB;
      const floor = new THREE.Mesh(
        this.geo.box,
        this.getFloorMat(floorColA, floorColB, room.type, floorTier),
      );
      floor.scale.set(innerW, 0.4, innerH);
      floor.position.set(0, -0.2, 0);
      floor.receiveShadow = true;
      this.roomGroup.add(floor);

      const wallMat = this.getWallMat(theme.wall, theme.wallDark);
      const capMat = this.getCapMat(theme.wallDark, theme.wall);
      const southWallMat = this.getWallCutoutMat(wallMat, true);
      const southCapMat = this.getWallCutoutMat(capMat, true);
      const wallH = 2.6;
      const wallT = 1.4;
      const capH = 0.16;
      // Все 4 стены цельные и ровные; южная стена поддерживает прозрачный круг обзора
      const fullNS = innerW + wallT * 2;
      const walls = [
        [0, wallH / 2, -innerH / 2 - wallT / 2, fullNS, wallH, wallT, fullNS + 0.12, wallT + 0.12, false],
        [0, wallH / 2, innerH / 2 + wallT / 2, fullNS, wallH, wallT, fullNS + 0.12, wallT + 0.12, true],
        [-innerW / 2 - wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14, false],
        [innerW / 2 + wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14, false],
      ];
      for (const [wx, wy, wz, sx, sy, sz, csx, csz, isSouth] of walls) {
        // Стены и карнизы с мировыми 1:1 UV — никаких растяжений на боковых и торцевых стенах
        const wm = this.addTiledBox(
          this.roomGroup,
          isSouth ? southWallMat : wallMat,
          sx,
          sy,
          sz,
          wx,
          wy,
          wz,
          3.8,
          1.9,
          true,
          true,
        );
        const cm = this.addTiledBox(
          this.roomGroup,
          isSouth ? southCapMat : capMat,
          csx,
          capH,
          csz,
          wx,
          wallH + capH / 2,
          wz,
          2.6,
          2.6,
          false,
          true,
        );
        if (isSouth) {
          wm.renderOrder = 23;
          cm.renderOrder = 22;
        }
      }

      // Угловые каменные пилястры с навершием (южные тоже просвечивают в круге обзора)
      for (const cx of [-innerW / 2, innerW / 2]) {
        for (const cz of [-innerH / 2, innerH / 2]) {
          const isSouthCorner = cz > 0;
          const pMat = isSouthCorner ? southCapMat : capMat;
          const p1 = this.addTiledBox(this.roomGroup, pMat, 0.74, wallH + 0.28, 0.74, cx, (wallH + 0.28) / 2, cz, 1.8, 1.8, false, true);
          const p2 = this.addTiledBox(this.roomGroup, pMat, 0.88, 0.14, 0.88, cx, wallH + 0.34, cz, 1.8, 1.8, false, true);
          if (isSouthCorner) {
            p1.renderOrder = 22;
            p2.renderOrder = 22;
          }
        }
      }

      // Настенные факелы с коваными кронштейнами и мягким пламенем
      const torchCol =
        floorTier === 4
          ? "#72efdd"
          : floorTier === 6 || floorTier === 7
            ? "#c77dff"
            : room.type === "crypt"
              ? "#ff4d6d"
              : "#ff9f1c";
      const torchEm =
        floorTier === 4
          ? "#4cc9f0"
          : floorTier === 6 || floorTier === 7
            ? "#9d4edd"
            : "#ff6b00";
      const ironMat = this.getMat("#2d303e", { metal: 0.72, rough: 0.42 });
      const flameMat = this.getMat(torchCol, {
        emissive: torchEm,
        emissiveInt: 1.55,
        rough: 0.2,
      });
      const torchSpots = [
        [-innerW * 0.28, -innerH / 2 + 0.16],
        [innerW * 0.28, -innerH / 2 + 0.16],
        [-innerW / 2 + 0.16, -innerH * 0.24],
        [innerW / 2 - 0.16, -innerH * 0.24],
      ];
      for (const [tx, tz] of torchSpots) {
        this.addPart(this.roomGroup, this.geo.box, ironMat, 0.16, 0.24, 0.12, tx, 1.48, tz, false);
        this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.08, 0.56, 0.08, tx, 1.56, tz, false);
        this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.18, 0.12, 0.18, tx, 1.82, tz, false);
        const fl = this.addPart(this.roomGroup, this.geo.cone, flameMat, 0.3, 0.44, 0.3, tx, 2.06, tz, false);
        this.torchFlames.push(fl);
      }

      const doorPos = {
        N: [0, -innerH / 2, 2.2, 2.1, 0.5, 0],
        S: [0, innerH / 2 + wallT, 2.2, 2.1, 0.5, 0],
        W: [-innerW / 2, 0, 0.5, 2.1, 2.2, Math.PI / 2],
        E: [innerW / 2, 0, 0.5, 2.1, 2.2, -Math.PI / 2],
      };
      const barMat = this.getMat("#8a95a8", {
        metal: 0.76,
        rough: 0.34,
        emissive: "#232738",
        emissiveInt: 0.22,
      });
      const southBarMat = this.getWallCutoutMat(barMat, true);
      const openBaseMat = this.getMat("#060408", { unlit: true });
      const southOpenMat = this.getWallCutoutMat(openBaseMat, true);
      const southCrackMat = this.getWallCutoutMat(this.crackMat, false);
      for (const dir of ["N", "S", "E", "W"]) {
        const d = room.doors[dir];
        if (!d) continue;
        const [dx, dz, sx, sy, sz, rotY] = doorPos[dir];
        const isNS = dir === "N" || dir === "S";
        const isSouth = dir === "S";

        if (d.secret && !d.opened) {
          const crack = new THREE.Mesh(
            this.geo.plane,
            isSouth ? southCrackMat : this.crackMat,
          );
          crack.scale.set(1.65, 1.65, 1);
          const inset = 0.04;
          crack.position.set(
            dx + (dir === "W" ? inset : dir === "E" ? -inset : 0),
            1.18,
            dz + (isNS ? inset : 0),
          );
          crack.rotation.y = rotY;
          if (isSouth) crack.renderOrder = 24;
          this.roomGroup.add(crack);
          continue;
        }

        let frameCol = "#7f5539";
        if (d.targetType === "treasure") frameCol = "#c79638";
        else if (d.targetType === "boss") frameCol = "#962026";
        else if (d.targetType === "shop") frameCol = "#368863";
        else if (d.targetType === "altar") frameCol = "#b8502b";
        else if (d.targetType === "crypt") frameCol = "#762869";
        else if (d.secret) frameCol = "#6d4885";

        const baseFrameMat = this.getDoorFrameMat(frameCol);
        const frameMat = isSouth ? this.getWallCutoutMat(baseFrameMat, true) : baseFrameMat;

        const ox = dir === "W" ? -0.1 : dir === "E" ? 0.1 : 0;
        const oz = isNS ? -0.1 : 0;
        const px = dx + ox;
        const pz = dz + oz;

        const postSpan = (isNS ? sx : sz) * 0.5 + 0.08;
        for (const sideS of [-1, 1]) {
          const postMesh = this.addTiledBox(
            this.roomGroup,
            frameMat,
            isNS ? 0.34 : 0.52,
            sy + 0.18,
            isNS ? 0.52 : 0.34,
            px + (isNS ? sideS * postSpan : 0),
            (sy + 0.18) / 2,
            pz + (isNS ? 0 : sideS * postSpan),
            1.4,
            1.4,
            false,
            true,
          );
          if (isSouth) postMesh.renderOrder = 21;
        }
        const lintelMesh = this.addTiledBox(
          this.roomGroup,
          frameMat,
          isNS ? sx + 0.58 : 0.58,
          0.3,
          isNS ? 0.58 : sz + 0.58,
          px,
          sy + 0.12,
          pz,
          1.4,
          1.4,
          false,
          true,
        );
        if (isSouth) lintelMesh.renderOrder = 21;

        const openW = isNS ? sx * 0.86 : 0.44;
        const openD = isNS ? 0.44 : sz * 0.86;
        const openShiftX = dir === "W" ? 0.06 : dir === "E" ? -0.06 : 0;
        const openShiftZ = isNS ? 0.06 : 0;
        const openMesh = this.addPart(
          this.roomGroup,
          this.geo.box,
          isSouth ? southOpenMat : openBaseMat,
          openW,
          sy * 0.92,
          openD,
          px + openShiftX,
          sy * 0.46,
          pz + openShiftZ,
          false,
        );
        if (isSouth) openMesh.renderOrder = 21;

        if (d.targetType !== "normal" && d.targetType !== "start") {
          const baseGemMat = this.getMat(frameCol, { emissive: frameCol, emissiveInt: 1.3 });
          const gemMesh = this.addPart(
            this.roomGroup,
            this.geo.octa,
            isSouth ? this.getWallCutoutMat(baseGemMat, true) : baseGemMat,
            0.22,
            0.22,
            0.22,
            px + (dir === "W" ? 0.32 : dir === "E" ? -0.32 : 0),
            sy + 0.12,
            pz + (isNS ? 0.32 : 0),
            false,
          );
          if (isSouth) gemMesh.renderOrder = 20;
        }

        if (inCombat) {
          const insetX = dir === "W" ? 0.34 : dir === "E" ? -0.34 : 0;
          const insetZ = isNS ? 0.34 : 0;
          const span = (isNS ? sx : sz) * 0.72;
          const activeBarMat = isSouth ? southBarMat : barMat;
          for (let i = 0; i < 4; i++) {
            const off = (i / 3 - 0.5) * span;
            const barV = this.addPart(
              this.roomGroup,
              this.geo.cyl,
              activeBarMat,
              0.075,
              sy * 0.88,
              0.075,
              px + insetX + (isNS ? off : 0),
              sy * 0.44,
              pz + insetZ + (isNS ? 0 : off),
              false,
            );
            if (isSouth) barV.renderOrder = 20;
          }
          for (const hy of [sy * 0.28, sy * 0.62]) {
            const barH = this.addPart(
              this.roomGroup,
              this.geo.box,
              activeBarMat,
              isNS ? span + 0.24 : 0.14,
              0.12,
              isNS ? 0.14 : span + 0.24,
              px + insetX,
              hy,
              pz + insetZ,
              false,
            );
            if (isSouth) barH.renderOrder = 20;
          }
        }
      }

      const rockMat = this.getRockMat(theme.rock);
      const rockTopMat = this.getMat(this._shadeHex(theme.rock, 14), { rough: 0.9 });
      const pitRimMat = this.getMat(theme.wallDark || "#1d1418", { rough: 0.95 });
      const pitMat = this.getMat("#050307", { rough: 1 });
      const spikeMat = this.getMat("#dce3ea", {
        metal: 0.78,
        rough: 0.22,
      });

      for (const o of room.obstacles) {
        const p3 = this.to3D(o.x + o.w / 2, o.y + o.h / 2, 0);
        const ow = o.w * this.scale;
        const oh = o.h * this.scale;
        if (o.kind === "rock") {
          const rockDarkMat = this.getRockMat(this._shadeHex(theme.rock, -18));
          // Ступенчатый цоколь основания
          this.addTiledBox(
            this.roomGroup,
            rockDarkMat,
            ow * 0.98,
            0.18,
            oh * 0.98,
            p3.x,
            0.09,
            p3.z,
            1.6,
            1.6,
            true,
            true,
          );
          // Основной тёсаный монолит
          this.addTiledBox(
            this.roomGroup,
            rockMat,
            ow * 0.9,
            0.66,
            oh * 0.9,
            p3.x,
            0.5,
            p3.z,
            1.5,
            1.5,
            true,
            true,
          );
          // Верхняя скошенная каменная плита с той же проработанной текстурой
          this.addTiledBox(
            this.roomGroup,
            rockMat,
            ow * 0.74,
            0.16,
            oh * 0.74,
            p3.x,
            0.9,
            p3.z,
            1.5,
            1.5,
            true,
            true,
          );
          // Каменные сколы и обломки у основания (детерминированные по позиции)
          const rSeed = Math.abs(Math.round(o.x * 7 + o.y * 13));
          const ch1 = this.addPart(
            this.roomGroup,
            this.geo.octa,
            rockDarkMat,
            0.22,
            0.14,
            0.2,
            p3.x + ow * 0.45,
            0.08,
            p3.z + oh * 0.38,
            false,
          );
          ch1.rotation.y = (rSeed % 7) * 0.5;
          const ch2 = this.addPart(
            this.roomGroup,
            this.geo.octa,
            rockMat,
            0.18,
            0.12,
            0.17,
            p3.x - ow * 0.44,
            0.07,
            p3.z + oh * 0.34,
            false,
          );
          ch2.rotation.y = ((rSeed + 3) % 7) * 0.6;
          const ch3 = this.addPart(
            this.roomGroup,
            this.geo.octa,
            rockDarkMat,
            0.15,
            0.1,
            0.15,
            p3.x + ow * 0.22,
            0.99,
            p3.z - oh * 0.16,
            false,
          );
          ch3.rotation.y = (rSeed % 5) * 0.7;
        } else if (o.kind === "barrel") {
          this.addPart(
            this.roomGroup,
            this.geo.cylBarrel,
            this.getBarrelMat(o.hp <= 1),
            ow * 0.44,
            1.02,
            oh * 0.44,
            p3.x,
            0.51,
            p3.z,
            true,
          );
          const bandMat = this.getMat("#2b2d42", { metal: 0.72, rough: 0.35 });
          this.addPart(
            this.roomGroup,
            this.geo.cyl,
            bandMat,
            ow * 0.47,
            0.1,
            oh * 0.47,
            p3.x,
            0.25,
            p3.z,
            false,
          );
          this.addPart(
            this.roomGroup,
            this.geo.cyl,
            bandMat,
            ow * 0.47,
            0.1,
            oh * 0.47,
            p3.x,
            0.78,
            p3.z,
            false,
          );
          this.addPart(
            this.roomGroup,
            this.geo.octa,
            this.getMat("#ff9f1c", { emissive: "#ff7b00", emissiveInt: 1.35 }),
            0.2,
            0.22,
            0.2,
            p3.x,
            1.14,
            p3.z,
            false,
          );
        } else if (o.kind === "pit") {
          this.addPart(
            this.roomGroup,
            this.geo.box,
            pitRimMat,
            ow * 1.0,
            0.08,
            oh * 1.0,
            p3.x,
            0.01,
            p3.z,
            false,
          );
          this.addPart(
            this.roomGroup,
            this.geo.box,
            pitMat,
            ow * 0.86,
            0.11,
            oh * 0.86,
            p3.x,
            0.025,
            p3.z,
            false,
          );
        } else if (o.kind === "spikes") {
          this.addPart(
            this.roomGroup,
            this.geo.box,
            this.getMat("#332c2f"),
            ow * 0.88,
            0.14,
            oh * 0.88,
            p3.x,
            0.07,
            p3.z,
            false,
          );
          for (const sx of [-0.36, 0.36]) {
            for (const sz of [-0.36, 0.36]) {
              this.addPart(
                this.roomGroup,
                this.geo.cone,
                spikeMat,
                0.45,
                0.75,
                0.45,
                p3.x + sx,
                0.45,
                p3.z + sz,
                false,
              );
            }
          }
        }
      }
    }

    render(game) {
      const room = game.currentRoom;
      if (!room) return;
      const baseTheme =
        FLOOR_THEMES[game.floorIndex % FLOOR_THEMES.length];
      const theme = game.inFinalArena
        ? { ...baseTheme, ...ENDINGS[game.finalEndingId].arena }
        : baseTheme;

      this._usePool = false;
      this.syncStaticRoom(game, room, theme);
      this.resetDynamicPool();
      this._usePool = true;

      const t = performance.now() * 0.005;
      const p = game.player;
      const p3 = this.to3D(p.x, p.y, 0);
      const camTarget = game.getLocalPlayer ? game.getLocalPlayer() : p;
      const cam3 = this.to3D(camTarget.x, camTarget.y, 0);

      // Плавное слежение камеры + тряска
      const shakeX =
        game.shakeTimer > 0
          ? randRange(-game.shakeMag, game.shakeMag) * 0.04
          : 0;
      const shakeZ =
        game.shakeTimer > 0
          ? randRange(-game.shakeMag, game.shakeMag) * 0.04
          : 0;
      const zScale = this.camZoom || 1;
      const kick = game.camKick || 0;
      const endKind = game.endAnimKind;
      const endT = game.endAnimElapsed || 0;

      if (endKind === "death") {
        const k = 1 - Math.pow(1 - clamp(endT / 1.8, 0, 1), 3);
        const desX = cam3.x * (0.22 / zScale) + (cam3.x * 0.72 - cam3.x * (0.22 / zScale)) * k + Math.sin(endT * 0.55) * 0.9 * k;
        const desY = (21.5 - k * 8.2) * zScale;
        const desZ = (18.8 - k * 7.2) * zScale + cam3.z * (0.18 / zScale + k * 0.45);
        this.camera.position.x += (desX - this.camera.position.x) * 0.1;
        this.camera.position.y += (desY - this.camera.position.y) * 0.1;
        this.camera.position.z += (desZ - this.camera.position.z) * 0.1;
        this.camera.lookAt(
          cam3.x * (0.12 + k * 0.78) + shakeX,
          0.18 * k,
          cam3.z * (0.12 + k * 0.78) + 1.1 * (1 - k * 0.5) + shakeZ,
        );
      } else if (endKind === "victory") {
        const k = 1 - Math.pow(1 - clamp(endT / 1.6, 0, 1), 3);
        const orbit = endT * 0.68;
        const radius = (11.5 - k * 2.2) * Math.min(1.4, zScale);
        const desX = cam3.x + Math.sin(orbit) * radius * k + (cam3.x * (0.22 / zScale) - cam3.x) * (1 - k);
        const desY = (21.5 - k * 10.0) * zScale;
        const desZ = cam3.z + Math.cos(orbit) * radius * k + (18.8 * zScale - cam3.z) * (1 - k);
        this.camera.position.x += (desX - this.camera.position.x) * 0.08;
        this.camera.position.y += (desY - this.camera.position.y) * 0.08;
        this.camera.position.z += (desZ - this.camera.position.z) * 0.08;
        this.camera.lookAt(
          cam3.x * (0.12 + k * 0.88),
          0.55 * k,
          cam3.z * (0.12 + k * 0.88),
        );
      } else {
        const targetCamY = (21.5 - kick * 1.15) * zScale;
        const targetCamZ = (18.8 - kick * 0.75) * zScale + cam3.z * (0.18 / zScale);
        this.camera.position.x +=
          (cam3.x * (0.22 / zScale) - this.camera.position.x) * 0.14;
        this.camera.position.y += (targetCamY - this.camera.position.y) * 0.18;
        this.camera.position.z += (targetCamZ - this.camera.position.z) * 0.14;
        this.camera.lookAt(
          cam3.x * 0.12 + shakeX,
          0,
          cam3.z * 0.12 + 1.1 + shakeZ,
        );
      }

      this.playerLight.position.set(cam3.x, 3.2, cam3.z + 1.2);
      if (endKind === "death") {
        const dim = clamp(endT / 1.5, 0, 1);
        this.playerLight.color.set("#d62839");
        this.playerLight.intensity = 1.05 - dim * 0.42;
      } else if (endKind === "victory") {
        this.playerLight.color.set(game.endAnimColor || "#ffd166");
        this.playerLight.intensity = 1.55 + Math.sin(endT * 4.5) * 0.25;
      } else if ((game.lightFlashTimer || 0) > 0) {
        const lf = clamp(game.lightFlashTimer / 0.22, 0, 1);
        this.playerLight.color.set(game.lightFlashColor || "#ffd166");
        this.playerLight.intensity = 1.05 + lf * 1.45;
      } else {
        this.playerLight.color.set("#ffbe73");
        this.playerLight.intensity = 1.05;
      }

      // 1. Герой 1 (Хост — рендерим и в анимации падения при смерти)
      if (p.hp > 0 || p.soulHearts > 0 || p.isGhost || p.animState === "dead") {
        const hero = this.buildHero3D(game.charConfig.id, p, t);
        hero.position.x = p3.x;
        hero.position.z = p3.z;
        if (
          p.animState !== "dead" &&
          p.invuln > 0 &&
          p.rollTimer <= 0 &&
          Math.floor(p.invuln * 18) % 2 === 0
        )
          hero.visible = false;
        this.dynamicGroup.add(hero);
      }

      // 1.5. Сетевые напарники (поддержка и player2, и remotePlayers)
      const ringColors = ["#ffd166", "#80ed99", "#4cc9f0", "#ff758f"];
      const mates =
        game.remotePlayers && game.remotePlayers.length
          ? game.remotePlayers
          : game.player2
            ? [game.player2]
            : [];

      for (const rp of mates) {
        if (!rp || !rp.alive) continue;
        const rp3 = this.to3D(rp.x, rp.y, 0);
        const heroN = this.buildHero3D(rp.charId, rp, t);
        heroN.position.x = rp3.x;
        heroN.position.z = rp3.z;
        if (
          rp.invuln > 0 &&
          rp.rollTimer <= 0 &&
          Math.floor(rp.invuln * 18) % 2 === 0
        )
          heroN.visible = false;
        const ringCol =
          ringColors[(rp.slot ?? 1) % ringColors.length] || "#80ed99";
        const ringN = this.addPart(
          this.dynamicGroup,
          this.geo.ring,
          this.getMat(ringCol, {
            emissive: ringCol,
            opacity: 0.78,
            side: THREE.DoubleSide,
          }),
          0.72,
          0.72,
          1,
          rp3.x,
          0.08,
          rp3.z,
          false,
        );
        ringN.rotation.x = -Math.PI / 2;
        this.dynamicGroup.add(heroN);
      }

      // 1.7. Орбитальные клинки и индикатор паузы безопасности на входе в комнату
      for (const pl of game.getLivingPlayers()) {
        const pl3 = this.to3D(pl.x, pl.y, 0);
        if (game.roomGraceTimer > 0) {
          const gRing = this.addPart(
            this.dynamicGroup,
            this.geo.ring,
            this.getMat("#ffd166", {
              emissive: "#ffd166",
              opacity: clamp((game.roomGraceTimer / 0.5) * 0.65, 0.15, 0.65),
              side: THREE.DoubleSide,
            }),
            1.15,
            1.15,
            1,
            pl3.x,
            0.1,
            pl3.z,
            false,
          );
          gRing.rotation.x = -Math.PI / 2;
        }
        if ((game.combo || 0) >= 6) {
          const isStorm = game.combo >= 10;
          const fCol = isStorm ? "#ff9f1c" : "#ff4d6d";
          const fRing = this.addPart(
            this.dynamicGroup,
            this.geo.ring,
            this.getMat(fCol, {
              emissive: fCol,
              emissiveInt: isStorm ? 1.15 : 0.7,
              opacity: isStorm ? 0.72 : 0.48,
              side: THREE.DoubleSide,
            }),
            isStorm ? 1.08 : 0.92,
            isStorm ? 1.08 : 0.92,
            1,
            pl3.x,
            0.09,
            pl3.z,
            false,
          );
          fRing.rotation.x = -Math.PI / 2;
        }
        const baseOrbs = pl.orbitals || 0;
        if (baseOrbs > 0) {
          const hasBladeRing =
            pl.synergies && pl.synergies.has("blade_ring");
          const totalOrbs = hasBladeRing ? baseOrbs * 2 : baseOrbs;
          const orbR = 46 * this.scale;
          const baseAng = pl.orbitAngle || t * (hasBladeRing ? 1.5 : 1.0);
          const bladeMat = this.getMat(hasBladeRing ? "#80ed99" : "#e5e5e5", {
            emissive: hasBladeRing ? "#52b788" : "#adb5bd",
            emissiveInt: 0.55,
            metal: 0.8,
            rough: 0.2,
          });
          for (let k = 0; k < totalOrbs; k++) {
            const a = baseAng + (k * Math.PI * 2) / totalOrbs;
            const bx = pl3.x + Math.cos(a) * orbR;
            const bz = pl3.z + Math.sin(a) * orbR;
            const blade = this.addPart(
              this.dynamicGroup,
              this.geo.octa,
              bladeMat,
              0.24,
              0.12,
              0.42,
              bx,
              0.78,
              bz,
              false,
            );
            blade.rotation.y = -a;
          }
        }
      }

      // 2. Враги и боссы (с пружинистой отдачей при попадании)
      for (const e of room.enemies) {
        const jumpVisual = (e.jumpHeight || 0) * 1.45;
        const ep = this.to3D(e.x, e.y, jumpVisual);
        const targetP = game.getTargetPlayer(e.x, e.y);
        const em = this.buildEnemy3D(e, targetP, t);
        em.position.set(ep.x, ep.y, ep.z);
        if (e.hitFlash > 0) {
          const sq = clamp(e.hitFlash / 0.1, 0, 1);
          em.scale.set(1 + sq * 0.16, 1 - sq * 0.14, 1 + sq * 0.16);
        }
        this.dynamicGroup.add(em);
      }

      // 2.5. Анимация растворения поверженных врагов и боссов
      for (const de of game.dyingEnemies || []) {
        const frac = clamp(de.life / Math.max(0.05, de.maxLife), 0, 1);
        const prog = 1 - frac;
        const ep = this.to3D(de.x, de.y, (de.jumpHeight || 0) * 1.45);
        const dm = this.buildEnemy3D(de, camTarget, t);
        dm.position.set(ep.x, ep.y + prog * (de.isBoss ? 0.55 : 0.25), ep.z);
        dm.rotation.y += prog * (de.isBoss ? 4.8 : 6.2) * (de.spinDir || 1);
        const scXZ = Math.max(0.04, frac * (1 + prog * 0.28));
        const scY = Math.max(0.04, Math.pow(frac, 1.35));
        dm.scale.set(scXZ, scY, scXZ);
        this.dynamicGroup.add(dm);
      }

      // 3. Автомат реролла в магазине
      if (room.type === "shop" && room.rerollMachine) {
        const rm = this.to3D(
          room.rerollMachine.x,
          room.rerollMachine.y,
          0,
        );
        const mg = this.allocGroup();
        mg.position.set(rm.x, 0, rm.z);
        this.addPart(
          mg,
          this.geo.box,
          this.getMat("#3d2a22"),
          1.35,
          1.0,
          1.15,
          0,
          0.5,
          0,
        );
        this.addPart(
          mg,
          this.geo.box,
          this.getMat("#ffd166", { metal: 0.6, rough: 0.35 }),
          1.44,
          0.12,
          1.24,
          0,
          1.02,
          0,
          false,
        );
        const die = this.addPart(
          mg,
          this.geo.box,
          this.diceMat,
          0.72,
          0.72,
          0.72,
          0,
          1.48 + Math.sin(t * 2) * 0.08,
          0,
        );
        die.rotation.y = t * 1.1;
        die.rotation.x = 0.25;
        const lbl = this.getLabelSprite(
          `[G] Реролл ${room.rerollMachine.cost}$`,
          "#ffd166",
          2.8,
        );
        lbl.position.set(0, 2.3, 0);
        mg.add(lbl);
        this.dynamicGroup.add(mg);
      }

      // 4. Резные 3-ярусные каменные пьедесталы с 3D-моделями предметов
      for (const ped of room.pedestals) {
        const pp = this.to3D(ped.x, ped.y, 0);
        const pedBase = this.getMat("#474d56", { rough: 0.92 });
        const pedShaft = this.getMat("#616973", { rough: 0.88 });
        const pedTop = this.getMat(ped.bloodCost > 0 ? "#6b1f2b" : "#78808a", { rough: 0.82 });
        this.addPart(this.dynamicGroup, this.geo.box, pedBase, 1.38, 0.14, 1.38, pp.x, 0.07, pp.z, false);
        this.addPart(this.dynamicGroup, this.geo.cyl, pedShaft, 0.56, 0.42, 0.56, pp.x, 0.34, pp.z);
        this.addPart(this.dynamicGroup, this.geo.box, pedTop, 1.24, 0.12, 1.24, pp.x, 0.6, pp.z, false);
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat(ped.bloodCost > 0 ? "#ff4d6d" : "#d4a84f", { metal: 0.55, rough: 0.4 }),
          1.28,
          0.05,
          1.28,
          pp.x,
          0.53,
          pp.z,
          false,
        );

        if (!ped.taken) {
          const rDef = ITEM_RARITIES[ped.item.rarity] || ITEM_RARITIES.common;
          if (ped.item.rarity && ped.item.rarity !== "common") {
            const rarRing = this.addPart(
              this.dynamicGroup,
              this.geo.ring,
              this.getMat(rDef.color, {
                emissive: rDef.color,
                emissiveInt: ped.item.rarity === "legendary" ? 1.4 : 0.9,
                opacity: 0.78,
                side: THREE.DoubleSide,
              }),
              0.96,
              0.96,
              1,
              pp.x,
              0.08,
              pp.z,
              false,
            );
            rarRing.rotation.x = -Math.PI / 2;
          }
          const item3d = this.buildItem3D(
            ped.item.icon,
            ped.item.color,
            t,
          );
          item3d.position.x = pp.x;
          item3d.position.z = pp.z;
          this.dynamicGroup.add(item3d);

          if (ped.bloodCost > 0) {
            const localP = game.getLocalPlayer ? game.getLocalPlayer() : p;
            const useSouls = (localP.maxHp || 0) < 4;
            const pr = this.getLabelSprite(
              useSouls ? "♦2 ДУШИ" : "♥1 СЕРДЦЕ",
              useSouls ? "#4cc9f0" : "#ff4d6d",
              2.2,
            );
            pr.position.set(pp.x, 2.2, pp.z);
            this.dynamicGroup.add(pr);
          } else if (ped.price > 0) {
            const pr = this.getLabelSprite(
              `${ped.price}$`,
              "#ffd166",
              1.8,
            );
            pr.position.set(pp.x, 2.15, pp.z);
            this.dynamicGroup.add(pr);
          }
        }
      }

      // 5. Пикапы
      for (const pk of room.pickups) {
        const pp = this.to3D(pk.x, pk.y, 0);
        const pm = this.buildPickup3D(pk, t);
        pm.position.set(pp.x, 0, pp.z);
        this.dynamicGroup.add(pm);
      }

      // 5.5. Алтари Пепла (Испытание / Кузница / Кровь)
      if (room.altar) {
        const alt = room.altar;
        if (alt.kind === "blood") {
          const ap = this.to3D(CANVAS_W / 2, WALL_Y + 78, 0);
          this.addPart(
            this.dynamicGroup,
            this.geo.box,
            this.getMat("#3d141c", { rough: 0.7 }),
            2.1,
            0.65,
            1.05,
            ap.x,
            0.33,
            ap.z,
          );
          const orb = this.addPart(
            this.dynamicGroup,
            this.geo.octa,
            this.getMat("#ff2a5f", { emissive: "#ff2a5f", emissiveInt: 1.25 }),
            0.34,
            0.52,
            0.34,
            ap.x,
            1.28 + Math.sin(t * 2.5) * 0.12,
            ap.z,
            false,
          );
          orb.rotation.y = t * 1.4;
          const aLbl = this.getLabelSprite("АЛТАРЬ КРОВИ", "#ff4d6d", 2.8, 16);
          aLbl.position.set(ap.x, 2.38, ap.z);
          this.dynamicGroup.add(aLbl);
        } else if (alt.kind === "challenge") {
          const ap = this.to3D(alt.x, alt.y, 0);
          const isReady = alt.state === "ready";
          const isDone = alt.state === "done";
          const gemCol = isReady ? "#e85d1a" : "#e0244a";
          const gemEm = isReady ? "#a33208" : "#9c1230";
          this.addPart(
            this.dynamicGroup,
            this.geo.cyl,
            this.getMat("#2d1f26", { rough: 0.7 }),
            1.0,
            0.36,
            1.0,
            ap.x,
            0.18,
            ap.z,
          );
          this.addPart(
            this.dynamicGroup,
            this.geo.box,
            this.getMat("#3d2a34", { rough: 0.6 }),
            0.72,
            isDone ? 0.55 : 1.55,
            0.72,
            ap.x,
            isDone ? 0.45 : 0.95,
            ap.z,
          );
          if (!isDone) {
            const gem = this.addPart(
              this.dynamicGroup,
              this.geo.octa,
              this.getMat(gemCol, {
                metal: 0.38,
                rough: 0.28,
                emissive: gemEm,
                emissiveInt: 0.32,
                flat: true,
              }),
              0.38,
              0.58,
              0.38,
              ap.x,
              2.2 + Math.sin(t * 3) * 0.12,
              ap.z,
              false,
            );
            gem.rotation.y = t * 2.1;
          }
          if (isReady) {
            const ringR = 56 * this.scale;
            const ring = this.addPart(
              this.dynamicGroup,
              this.geo.ringSmooth,
              this.getMat("#d9771c", {
                emissive: "#a33208",
                emissiveInt: 0.4,
                opacity: 0.58,
                side: THREE.DoubleSide,
                flat: true,
              }),
              ringR,
              ringR,
              1,
              ap.x,
              0.08,
              ap.z,
              false,
            );
            ring.rotation.x = -Math.PI / 2;
            if ((alt.holdTimer || 0) > 0.02) {
              const progR = Math.max(0.15, ringR * clamp(alt.holdTimer / 0.85, 0, 1));
              const pRing = this.addPart(
                this.dynamicGroup,
                this.geo.ringSmooth,
                this.getMat("#d99212", {
                  emissive: "#996106",
                  emissiveInt: 0.45,
                  opacity: 0.84,
                  side: THREE.DoubleSide,
                  flat: true,
                }),
                progR,
                progR,
                1,
                ap.x,
                0.12,
                ap.z,
                false,
              );
              pRing.rotation.x = -Math.PI / 2;
            }
            const cLbl = this.getLabelSprite("АЛТАРЬ ИСПЫТАНИЯ", "#ffd166", 2.8, 17);
            cLbl.position.set(ap.x, 3.2, ap.z);
            this.dynamicGroup.add(cLbl);
          }
        } else if (alt.kind === "forge") {
          const ap = this.to3D(CANVAS_W / 2, WALL_Y + 86, 0);
          this.addPart(
            this.dynamicGroup,
            this.geo.box,
            this.getMat("#3a3d45", { metal: 0.65, rough: 0.4 }),
            1.45,
            0.62,
            0.85,
            ap.x,
            0.31,
            ap.z,
          );
          this.addPart(
            this.dynamicGroup,
            this.geo.box,
            this.getMat("#4e535e", { metal: 0.72, rough: 0.3 }),
            1.75,
            0.22,
            0.95,
            ap.x,
            0.72,
            ap.z,
          );
          this.addPart(
            this.dynamicGroup,
            this.geo.cone,
            this.getMat("#ff7b00", { emissive: "#ff9f1c", emissiveInt: 1.4 }),
            0.42,
            0.65,
            0.42,
            ap.x,
            1.15 + Math.sin(t * 5) * 0.08,
            ap.z,
            false,
          );
          const fLbl = this.getLabelSprite(
            alt.state === "done" ? "КУЗНИЦА ПОГАСЛА" : "КУЗНИЦА ПЕПЛА",
            alt.state === "done" ? "#adb5bd" : "#ffd166",
            2.8,
            16,
          );
          fLbl.position.set(ap.x, 2.25, ap.z);
          this.dynamicGroup.add(fLbl);

          const forgeCrystalPalette = {
            fury: { col: "#e0244a", em: "#a81434" },
            wind: { col: "#22b862", em: "#127d40" },
            vessel: { col: "#1d94d8", em: "#106096" },
            greed: { col: "#d99212", em: "#996106" },
          };
          const forgeBaseMat = this.getMat("#2b2630", { metal: 0.42, rough: 0.68 });
          const forgeCoreMat = this.getMat("#19151e", { metal: 0.52, rough: 0.56 });

          for (const opt of alt.options || []) {
            const def = FORGE_BLESSINGS.find((b) => b.id === opt.id);
            if (!def) continue;
            const op = this.to3D(opt.x, opt.y, 0);
            const active = alt.state === "ready" && !opt.taken;
            const pal = forgeCrystalPalette[opt.id] || {
              col: def.color,
              em: def.color,
            };
            // Тёмный каменный постамент без пересвета, чтобы кристалл и его грани чётко читались
            this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              forgeBaseMat,
              0.94,
              0.16,
              0.94,
              op.x,
              0.08,
              op.z,
              false,
            );
            this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              forgeCoreMat,
              0.64,
              0.08,
              0.64,
              op.x,
              0.19,
              op.z,
              false,
            );
            if (active) {
              const rim = this.addPart(
                this.dynamicGroup,
                this.geo.ringSmooth,
                this.getMat(pal.col, {
                  emissive: pal.em,
                  emissiveInt: 0.4,
                  opacity: 0.78,
                  side: THREE.DoubleSide,
                  flat: true,
                }),
                0.96,
                0.96,
                1,
                op.x,
                0.175,
                op.z,
                false,
              );
              rim.rotation.x = -Math.PI / 2;

              const crystal = this.addPart(
                this.dynamicGroup,
                this.geo.octa,
                this.getMat(pal.col, {
                  metal: 0.38,
                  rough: 0.28,
                  emissive: pal.em,
                  emissiveInt: 0.3,
                  flat: true,
                }),
                0.38,
                0.58,
                0.38,
                op.x,
                1.08 + Math.sin(t * 2.5 + opt.x) * 0.12,
                op.z,
                false,
              );
              crystal.rotation.y = t * 1.6;
              const oLbl = this.getLabelSprite(def.short, def.color, 2.3);
              oLbl.position.set(op.x, 2.02, op.z);
              this.dynamicGroup.add(oLbl);
            }
          }
        }
      }

      // 6. Резной люк вниз с железной окантовкой и лестницей + рунические порталы
      if (room.trapdoor) {
        const tp = this.to3D(room.trapdoor.x, room.trapdoor.y, 0);
        const woodM = this.getMat("#5c4433", { rough: 0.9 });
        const ironM = this.getMat("#383c4a", { metal: 0.68, rough: 0.42 });
        this.addPart(this.dynamicGroup, this.geo.box, woodM, 1.88, 0.14, 1.88, tp.x, 0.07, tp.z, false);
        this.addPart(this.dynamicGroup, this.geo.box, ironM, 1.94, 0.06, 1.94, tp.x, 0.13, tp.z, false);
        this.addPart(this.dynamicGroup, this.geo.box, this.getMat("#050307", { unlit: true }), 1.38, 0.16, 1.38, tp.x, 0.09, tp.z, false);
        // Ступени лестницы, уходящей в подземелье
        for (const lx of [-0.36, 0.36]) {
          this.addPart(this.dynamicGroup, this.geo.box, woodM, 0.08, 0.06, 1.24, tp.x + lx, 0.18, tp.z, false);
        }
        for (let r = -0.38; r <= 0.38; r += 0.25) {
          this.addPart(this.dynamicGroup, this.geo.box, woodM, 0.76, 0.05, 0.08, tp.x, 0.18, tp.z + r, false);
        }
        const lbl = this.getLabelSprite("ЛЮК ВНИЗ", "#ffd166", 2.4);
        lbl.position.set(tp.x, 1.22, tp.z);
        this.dynamicGroup.add(lbl);
      }

      for (const pt of room.endingPortals) {
        const end = ENDINGS[pt.endingId];
        const pp = this.to3D(pt.x, pt.y, 0);
        const pCol = end.portalColor;
        this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#2d2636", { rough: 0.88 }), 1.28, 0.18, 1.28, pp.x, 0.09, pp.z, false);
        this.addPart(
          this.dynamicGroup,
          this.geo.cyl,
          this.getMat(pCol, { emissive: pCol, emissiveInt: 1.05, opacity: 0.72 }),
          0.95,
          2.25,
          0.95,
          pp.x,
          1.15,
          pp.z,
          false,
        );
        const r1 = this.addPart(
          this.dynamicGroup,
          this.geo.torusThin,
          this.getMat(pCol, { emissive: pCol, emissiveInt: 1.4, opacity: 0.85 }),
          1.28,
          1.28,
          1.28,
          pp.x,
          0.35 + ((t * 0.4) % 1.6),
          pp.z,
          false,
        );
        r1.rotation.x = Math.PI / 2;
        const lbl = this.getLabelSprite(end.portalLabel, "#fff8e8", 2.8, 16);
        lbl.position.set(pp.x, 2.75, pp.z);
        this.dynamicGroup.add(lbl);
      }

      // 7. Энергетические снаряды героев (светящееся ядро + ореол + шлейф), снаряды врагов, бомбы, лучи
      const heroBoltColors = {
        alchemist: "#80ed99",
        warden: "#ffd166",
        chronomancer: "#72efdd",
        pyro_glass: "#ff8c24",
        thornweaver: "#9ef01a",
        mirage: "#5eead4",
        volt_smith: "#38bdf8",
        stargazer: "#c77dff",
      };
      for (const tr of game.tears) {
        const tp = this.to3D(tr.x, tr.y, 0);
        const rad = tr.r * this.scale;
        const trOwner = game.getPlayerBySlot(tr.ownerSlot) || p;
        const ownerCharId =
          trOwner.slot === 0 ? game.charConfig.id : trOwner.charId || "warden";
        const ownerBoltCol = trOwner.explosive
          ? "#80b918"
          : trOwner.poison
            ? "#70e000"
            : trOwner.pyro
              ? "#ff7b00"
              : trOwner.skadi
                ? "#72efdd"
                : trOwner.homing
                  ? "#c77dff"
                  : heroBoltColors[ownerCharId] || "#7dd3fc";
        const c = tr.isGhostTear
          ? "#bde0fe"
          : tr.color
            ? tr.color
            : tr.isSoulSpear
              ? "#90e0ef"
              : ownerBoltCol;
        const ang = Math.atan2(tr.vx || 0, tr.vy || 1);
        const ghostOp = tr.isGhostTear ? 0.55 : 1;

        const outer = this.addPart(
          this.dynamicGroup,
          tr.isSoulSpear ? this.geo.octa : this.geo.sphere,
          this.getMat(c, {
            unlit: true,
            opacity: tr.isGhostTear ? 0.35 : 0.42,
          }),
          rad * 1.42,
          rad * 1.25,
          rad * (tr.isSoulSpear ? 2.4 : 1.9),
          tp.x,
          0.82,
          tp.z,
          false,
        );
        outer.rotation.y = ang;

        const body = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat(c, {
            unlit: true,
            opacity: ghostOp,
          }),
          rad * 0.92,
          rad * 0.92,
          rad * (tr.isSoulSpear ? 1.85 : 1.42),
          tp.x,
          0.82,
          tp.z,
          false,
        );
        body.rotation.y = ang;
        body.rotation.z = t * 9;

        if (!tr.isGhostTear) {
          this.addPart(
            this.dynamicGroup,
            this.geo.sphere,
            this.getMat("#ffffff", { unlit: true }),
            rad * 0.46,
            rad * 0.46,
            rad * 0.62,
            tp.x,
            0.82,
            tp.z,
            false,
          );
          const vLen = Math.hypot(tr.vx || 0, tr.vy || 0) || 1;
          const tailX = tp.x - ((tr.vx || 0) / vLen) * rad * 1.55;
          const tailZ = tp.z - ((tr.vy || 0) / vLen) * rad * 1.55;
          this.addPart(
            this.dynamicGroup,
            this.geo.sphere,
            this.getMat(c, { unlit: true, opacity: 0.5 }),
            rad * 0.52,
            rad * 0.52,
            rad * 0.52,
            tailX,
            0.82,
            tailZ,
            false,
          );
        }
      }

      for (const s of game.enemyShots) {
        const sp = this.to3D(s.x, s.y, 0);
        const rad = s.r * this.scale;
        const geo =
          s.shape === "octa"
            ? this.geo.octa
            : s.shape === "box"
              ? this.geo.box
              : this.geo.sphere;
        const m = this.addPart(
          this.dynamicGroup,
          geo,
          this.getMat(s.color, { unlit: true }),
          rad * (s.shape === "box" ? 1.45 : 1),
          rad * (s.shape === "box" ? 0.85 : 1),
          rad * (s.shape === "octa" ? 1.45 : s.shape === "box" ? 1.45 : 1),
          sp.x,
          0.82,
          sp.z,
          false,
        );
        if (s.shape === "box" || s.shape === "octa") {
          m.rotation.y = t * 6 + (s.x + s.y) * 0.05;
        }
      }

      for (const b of game.bombs) {
        const bp = this.to3D(b.x, b.y, 0);
        const pulse = Math.sin(b.fuse * 24) > 0;
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          this.getMat(pulse ? "#ff4d6d" : "#2b2d42", {
            emissive: pulse ? "#ff4d6d" : null,
          }),
          0.42,
          0.42,
          0.42,
          bp.x,
          0.42,
          bp.z,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          this.getMat("#ffd166", {
            emissive: "#ff595e",
            emissiveInt: 1.5,
          }),
          0.12,
          0.12,
          0.12,
          bp.x + 0.12,
          0.9,
          bp.z,
          false,
        );
      }

      for (const b of game.beams) {
        const pts = b.points;
        if (!pts || pts.length < 2) continue;

        const fade = clamp(b.life / (b.maxLife * 0.35), 0, 1);
        const pulse = 1 + Math.sin(t * 28) * 0.14;
        const baseR = b.width * 0.36 * this.scale * fade * pulse;

        const bOwner = game.getPlayerBySlot(b.ownerSlot) || p;
        let outerCol = "#660011",
          midCol = "#c90024",
          coreCol = "#ffe5e9";
        if (bOwner.homing) {
          outerCol = "#3c096c";
          midCol = "#9d4edd";
          coreCol = "#f3d5ff";
        } else if (bOwner.skadi) {
          outerCol = "#023e8a";
          midCol = "#00b4d8";
          coreCol = "#e0fbfc";
        } else if (bOwner.pyro) {
          outerCol = "#9d0208";
          midCol = "#ff6b00";
          coreCol = "#fff3b0";
        }

        const outerMat = this.getMat(midCol, {
          unlit: true,
          opacity: 0.3,
        });
        const midMat = this.getMat(midCol, {
          unlit: true,
          opacity: 0.85,
        });
        const coreMat = this.getMat(coreCol, {
          unlit: true,
        });

        for (let k = 0; k < pts.length - 1; k++) {
          const a = this.to3D(pts[k].x, pts[k].y, 0);
          const c2 = this.to3D(pts[k + 1].x, pts[k + 1].y, 0);
          const len = Math.hypot(c2.x - a.x, c2.z - a.z);
          if (len < 0.01) continue;

          const mx = (a.x + c2.x) / 2;
          const mz = (a.z + c2.z) / 2;
          const rotY = -Math.atan2(c2.z - a.z, c2.x - a.x);

          const layers = [
            [outerMat, baseR * 1.48],
            [midMat, baseR],
            [coreMat, baseR * 0.42],
          ];
          for (const [mat, rad] of layers) {
            const seg = this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              mat,
              rad,
              len,
              rad,
              mx,
              0.82,
              mz,
              false,
            );
            seg.rotation.z = Math.PI / 2;
            seg.rotation.y = rotY;
          }
        }

        const start3 = this.to3D(pts[0].x, pts[0].y, 0);
        const end3 = this.to3D(
          pts[pts.length - 1].x,
          pts[pts.length - 1].y,
          0,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          midMat,
          baseR * 1.3,
          baseR * 1.3,
          baseR * 1.3,
          start3.x,
          0.82,
          start3.z,
          false,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          coreMat,
          baseR * 0.65,
          baseR * 0.65,
          baseR * 0.65,
          start3.x,
          0.82,
          start3.z,
          false,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          outerMat,
          baseR * 1.75,
          baseR * 1.75,
          baseR * 1.75,
          end3.x,
          0.82,
          end3.z,
          false,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          coreMat,
          baseR * 0.75,
          baseR * 0.75,
          baseR * 0.75,
          end3.x,
          0.82,
          end3.z,
          false,
        );
        const endRing = this.addPart(
          this.dynamicGroup,
          this.geo.ring,
          midMat,
          baseR * 2.1,
          baseR * 2.1,
          1,
          end3.x,
          0.2,
          end3.z,
          false,
        );
        endRing.rotation.x = -Math.PI / 2;
      }

      for (const sw of game.shockwaves) {
        const sp = this.to3D(sw.x, sw.y, 0);
        const rad = Math.max(0.1, sw.r * this.scale);
        const ring = this.addPart(
          this.dynamicGroup,
          this.geo.ring,
          this.getMat(sw.color, {
            unlit: true,
            opacity: clamp(sw.life / sw.maxLife, 0, 1),
            side: THREE.DoubleSide,
          }),
          rad,
          rad,
          1,
          sp.x,
          0.15,
          sp.z,
          false,
        );
        ring.rotation.x = -Math.PI / 2;
      }

      // 7.2. Телеграфируемые зоны, лазеры и гравитационные воронки боссов
      for (const hz of game.hazards || []) {
        if (hz.kind === "zone") {
          const hp = this.to3D(hz.x, hz.y, 0);
          const rad = Math.max(0.2, (hz.r || 48) * this.scale);
          const isWarn = (hz.timer || 0) > 0;
          if (isWarn) {
            const prog = clamp(1 - hz.timer / Math.max(0.05, hz.maxTimer || 0.8), 0.1, 1);
            const outer = this.addPart(
              this.dynamicGroup,
              this.geo.ring,
              this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.85, side: THREE.DoubleSide }),
              rad,
              rad,
              1,
              hp.x,
              0.12,
              hp.z,
              false,
            );
            outer.rotation.x = -Math.PI / 2;
            this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.25 }),
              rad * prog,
              0.04,
              rad * prog,
              hp.x,
              0.06,
              hp.z,
              false,
            );
          } else {
            const op = hz.puddle
              ? clamp((hz.active || 0.2) / Math.max(0.4, hz.maxActive || 2.5), 0.25, 0.72)
              : clamp((hz.active || 0.1) / Math.max(0.15, hz.maxActive || 0.35), 0.2, 0.9);
            this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: op }),
              rad,
              hz.puddle ? 0.08 : 0.45,
              rad,
              hp.x,
              hz.puddle ? 0.05 : 0.24,
              hp.z,
              false,
            );
          }
        } else if (hz.kind === "beam") {
          const isWarn = (hz.timer || 0) > 0;
          const lenPx = hz.len || 640;
          const x2 = hz.x + Math.cos(hz.angle) * lenPx;
          const y2 = hz.y + Math.sin(hz.angle) * lenPx;
          const a3 = this.to3D(hz.x, hz.y, 0);
          const b3 = this.to3D(x2, y2, 0);
          const len3 = Math.hypot(b3.x - a3.x, b3.z - a3.z);
          if (len3 > 0.05) {
            const mx = (a3.x + b3.x) / 2;
            const mz = (a3.z + b3.z) / 2;
            const rotY = -Math.atan2(b3.z - a3.z, b3.x - a3.x);
            if (isWarn) {
              const line = this.addPart(
                this.dynamicGroup,
                this.geo.cyl,
                this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.48 }),
                0.08,
                len3,
                0.08,
                mx,
                0.28,
                mz,
                false,
              );
              line.rotation.z = Math.PI / 2;
              line.rotation.y = rotY;
            } else {
              const rad = Math.max(0.16, (hz.w || 22) * 0.42 * this.scale);
              const outer = this.addPart(
                this.dynamicGroup,
                this.geo.cyl,
                this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.78 }),
                rad,
                len3,
                rad,
                mx,
                0.82,
                mz,
                false,
              );
              outer.rotation.z = Math.PI / 2;
              outer.rotation.y = rotY;
              const core = this.addPart(
                this.dynamicGroup,
                this.geo.cyl,
                this.getMat("#ffffff", { unlit: true, opacity: 0.95 }),
                rad * 0.42,
                len3,
                rad * 0.42,
                mx,
                0.82,
                mz,
                false,
              );
              core.rotation.z = Math.PI / 2;
              core.rotation.y = rotY;
            }
          }
        } else if (hz.kind === "pull") {
          const pp = this.to3D(hz.x, hz.y, 0);
          const maxR = Math.max(0.5, (hz.r || 190) * this.scale);
          const frac = (t * 1.4) % 1;
          const rNow = (hz.force || 0) >= 0 ? maxR * (1 - frac * 0.78) : maxR * (0.22 + frac * 0.78);
          const ring = this.addPart(
            this.dynamicGroup,
            this.geo.ring,
            this.getMat(hz.color || "#c77dff", { unlit: true, opacity: 0.65, side: THREE.DoubleSide }),
            rNow,
            rNow,
            1,
            pp.x,
            0.14,
            pp.z,
            false,
          );
          ring.rotation.x = -Math.PI / 2;
          const core = this.addPart(
            this.dynamicGroup,
            this.geo.octa,
            this.getMat(hz.color || "#c77dff", { unlit: true, opacity: 0.85 }),
            0.32,
            0.32,
            0.32,
            pp.x,
            0.55,
            pp.z,
            false,
          );
          core.rotation.y = t * 5;
        }
      }

      // 7.5. 3D-молнии (Maelstrom и Finger of Death)
      for (const arc of game.lightningArcs || []) {
        const pA = this.to3D(arc.x1, arc.y1, 0);
        const pB = this.to3D(arc.x2, arc.y2, 0);
        const dx = pB.x - pA.x;
        const dz = pB.z - pA.z;
        const totalLen = Math.hypot(dx, dz);
        if (totalLen < 0.05) continue;

        const fade = clamp(arc.life / 0.28, 0, 1);
        const baseR =
          Math.max(0.045, (arc.width || 3) * 0.022) * (0.5 + 0.5 * fade);
        const outerOp =
          Math.round(clamp(fade * 0.55, 0.1, 0.6) * 10) / 10;
        const coreOp = Math.round(clamp(fade * 0.95, 0.2, 1) * 10) / 10;

        const outerMat = this.getMat(arc.color || "#4cc9f0", {
          unlit: true,
          opacity: outerOp,
        });
        const coreMat = this.getMat("#ffffff", {
          unlit: true,
          opacity: coreOp,
        });

        const segs = clamp(Math.round(totalLen / 0.85), 4, 14);
        const px = -dz / totalLen;
        const pz = dx / totalLen;
        const jitter = Math.min(0.45, 0.14 + (arc.width || 3) * 0.03);

        const pts = [];
        for (let k = 0; k <= segs; k++) {
          const frac = k / segs;
          const off =
            k === 0 || k === segs ? 0 : randRange(-jitter, jitter);
          pts.push({
            x: pA.x + dx * frac + px * off,
            z: pA.z + dz * frac + pz * off,
          });
        }

        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k];
          const b = pts[k + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 0.01) continue;

          const mx = (a.x + b.x) / 2;
          const mz = (a.z + b.z) / 2;
          const rotY = -Math.atan2(b.z - a.z, b.x - a.x);

          for (const [mat, rad] of [
            [outerMat, baseR * 2.1],
            [coreMat, baseR * 0.72],
          ]) {
            const seg = this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              mat,
              rad,
              len,
              rad,
              mx,
              0.92,
              mz,
              false,
            );
            seg.rotation.z = Math.PI / 2;
            seg.rotation.y = rotY;
          }
        }

        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          outerMat,
          baseR * 3.1,
          baseR * 3.1,
          baseR * 3.1,
          pB.x,
          0.92,
          pB.z,
          false,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          coreMat,
          baseR * 1.4,
          baseR * 1.4,
          baseR * 1.4,
          pB.x,
          0.92,
          pB.z,
          false,
        );
      }

      // 8. 3D-частицы с высотой, дугой полёта и отскоком от пола
      for (const pt of game.particles) {
        const pp = this.to3D(pt.x, pt.y, 0);
        const lifeFrac = clamp(pt.life / Math.max(0.05, pt.maxLife), 0, 1);
        const rad = pt.r * this.scale * (0.45 + 0.65 * lifeFrac);
        const py = 0.16 + Math.max(0, pt.z !== undefined ? pt.z * this.scale : 0.4);
        const mesh = this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat(pt.color, {
            unlit: true,
            opacity: clamp(lifeFrac * 1.15, 0.1, 1),
          }),
          rad,
          rad,
          rad,
          pp.x,
          py,
          pp.z,
          false,
        );
        mesh.rotation.y = lifeFrac * 5.2;
        mesh.rotation.x = lifeFrac * 3.4;
      }

      // Лёгкое живое мерцание пламени настенных факелов
      for (let ti = 0; ti < this.torchFlames.length; ti++) {
        const fl = this.torchFlames[ti];
        const flick = 0.88 + Math.sin(t * 3.4 + ti * 1.7) * 0.16;
        fl.scale.set(0.32 * (0.94 + flick * 0.08), 0.44 * flick, 0.32 * (0.94 + flick * 0.08));
      }

      this._usedGroups = Math.max(this._usedGroups, this._groupPoolIdx);
      this._usedMeshes = Math.max(this._usedMeshes, this._meshPoolIdx);
      this._usedSprites = Math.max(this._usedSprites, this._spritePoolIdx);
      this._usePool = false;
      this.updateWallCutout(game);

      if (this.rt && this.postMat && this.postScene && this.postCamera) {
        const u = this.postMat.uniforms;
        u.uTime.value = performance.now() * 0.001;

        // Проецируем героя в экранные UV-координаты WebGL для динамического света факела
        const pv = this._tmpVec3.set(cam3.x, 0.8, cam3.z).project(this.camera);
        u.uPlayerUv.value.set(
          clamp(pv.x * 0.5 + 0.5, 0.05, 0.95),
          clamp(pv.y * 0.5 + 0.5, 0.05, 0.95),
        );

        const biomePalette = [
          { tint: "#ffca8a", shadow: "#1b1014", fog: "#7d5c50", fogDeep: "#362321" }, // Подвал
          { tint: "#a8cde8", shadow: "#0f1520", fog: "#54738f", fogDeep: "#213140" }, // Пещеры
          { tint: "#a7ddb6", shadow: "#0e1a14", fog: "#51785d", fogDeep: "#203328" }, // Катакомбы
          { tint: "#d0a8f5", shadow: "#1a1024", fog: "#74528c", fogDeep: "#2d1d3b" }, // Глубины
          { tint: "#9cecf8", shadow: "#0a1726", fog: "#5892ad", fogDeep: "#1e3a4d" }, // Ледяной Чертог
          { tint: "#ff9b5e", shadow: "#220c0c", fog: "#8c4a35", fogDeep: "#3d1a13" }, // Багровое Горнило
          { tint: "#c29eff", shadow: "#160d26", fog: "#664d94", fogDeep: "#281c42" }, // Собор Теней
          { tint: "#d99cff", shadow: "#14081c", fog: "#783f7d", fogDeep: "#2b1430" }, // Бездна
        ];
        const bCfg = biomePalette[game.floorIndex % biomePalette.length];
        const tintHex = game.inFinalArena
          ? (ENDINGS[game.finalEndingId]?.portalColor || bCfg.tint)
          : bCfg.tint;
        const fogCol = game.inFinalArena ? tintHex : bCfg.fog;
        const fogDens = game.floorModId === "abyss_fog" ? 1.28 : 1.0;
        this.updateAbyssFog(u.uTime.value, fogCol, bCfg.fogDeep, fogDens);
        u.uBiomeTint.value.set(tintHex);
        u.uShadowTint.value.set(bCfg.shadow);

        const me = game.getLocalPlayer ? game.getLocalPlayer() : p;
        const totHp = me.isGhost ? 99 : (me.hp || 0) + (me.soulHearts || 0);
        // Красная индикация включается только на 1 HP (1 сердце или полсердца: totHp <= 2)
        u.uLowHp.value =
          game.endAnimKind === "death"
            ? 0.85
            : game.endAnimKind === "victory"
              ? 0.0
              : totHp <= 1
                ? 1.0
                : totHp <= 2
                  ? 0.6
                  : 0.0;
        u.uHitPulse.value =
          game.shakeTimer > 0 ? clamp(game.shakeMag / 14, 0, 1) : 0.0;

        this.renderer.setRenderTarget(this.rt);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.postScene, this.postCamera);
      } else {
        this.updateAbyssFog(
          performance.now() * 0.001,
          "#7d5c50",
          "#362321",
          game.floorModId === "abyss_fog" ? 1.28 : 1.0,
        );
        this.renderer.render(this.scene, this.camera);
      }
    }

    // Живая 3D-комната подземелья на фоне главного меню с выбранным героем
    syncMenuRoom() {
      const sig = "menu_diorama_v2";
      if (this.lastRoomSig === sig) return;
      this.lastRoomSig = sig;

      this.clearGroup(this.roomGroup);
      this.torchFlames = [];

      const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
      const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
      const floorMat = this.getFloorMat("#463a3e", "#3c3136", "treasure", 0);
      const wallMat = this.getWallMat("#3c2f33", "#1d1619");
      const capMat = this.getCapMat("#1d1619", "#3c2f33");
      const rockMat = this.getRockMat("#4a3f42");

      // Пол каменного зала
      const floor = new THREE.Mesh(this.geo.box, floorMat);
      floor.scale.set(innerW, 0.4, innerH);
      floor.position.set(0, -0.2, 0);
      floor.receiveShadow = true;
      this.roomGroup.add(floor);

      // Стены с карнизами
      const wallH = 3.0;
      const wallT = 1.4;
      const capH = 0.16;
      const walls = [
        [0, wallH / 2, -innerH / 2 - wallT / 2, innerW + wallT * 2, wallH, wallT, innerW + wallT * 2 + 0.12, wallT + 0.12],
        [0, wallH / 2, innerH / 2 + wallT / 2, innerW + wallT * 2, wallH, wallT, innerW + wallT * 2 + 0.12, wallT + 0.12],
        [-innerW / 2 - wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14],
        [innerW / 2 + wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14],
      ];
      for (const [wx, wy, wz, sx, sy, sz, csx, csz] of walls) {
        this.addTiledBox(this.roomGroup, wallMat, sx, sy, sz, wx, wy, wz, 3.8, 1.9, true, true);
        this.addTiledBox(this.roomGroup, capMat, csx, capH, csz, wx, wallH + capH / 2, wz, 2.6, 2.6, false, true);
      }

      // Арка закрытого входа в подземелье на задней стене
      const gateFrameMat = this.getDoorFrameMat("#5a4236");
      const gateVoidMat = this.getMat("#09070b", { rough: 1.0, flat: true });
      const gateBarMat = this.getMat("#7b8596", { metal: 0.72, rough: 0.36 });
      const gz = -innerH / 2 + 0.08;
      this.addTiledBox(this.roomGroup, gateFrameMat, 2.9, 2.55, 0.55, 0, 1.28, gz, 1.4, 1.4, true, true);
      this.addPart(this.roomGroup, this.geo.box, gateVoidMat, 2.1, 2.15, 0.35, 0, 1.08, gz + 0.14, false);
      for (let bx = -0.82; bx <= 0.84; bx += 0.41) {
        this.addPart(this.roomGroup, this.geo.cyl, gateBarMat, 0.055, 2.12, 0.055, bx, 1.08, gz + 0.32, false);
      }
      this.addPart(this.roomGroup, this.geo.box, gateBarMat, 2.1, 0.09, 0.08, 0, 1.48, gz + 0.32, false);

      // Центральный каменный подиум под героем (36 граней + радиальная 512px текстура без растяжений)
      const daisMats = this.getDaisMaterials();
      const daisOuter = new THREE.Mesh(this.geo.cylSmooth, daisMats.outer);
      daisOuter.scale.set(2.38, 0.18, 2.38);
      daisOuter.position.set(0, 0.09, -0.3);
      daisOuter.receiveShadow = true;
      this.roomGroup.add(daisOuter);

      const daisInner = new THREE.Mesh(this.geo.cylSmooth, daisMats.inner);
      daisInner.scale.set(1.76, 0.28, 1.76);
      daisInner.position.set(0, 0.14, -0.3);
      daisInner.receiveShadow = true;
      this.roomGroup.add(daisInner);

      const rimMat = this.getMat("#d9a84e", {
        hero: true,
        emissive: "#9a6318",
        emissiveInt: 0.35,
        metal: 0.68,
        rough: 0.34,
      });
      const rim = new THREE.Mesh(this.geo.ringSmooth, rimMat);
      rim.scale.set(1.73, 1.73, 1);
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(0, 0.286, -0.3);
      this.roomGroup.add(rim);

      // Четыре колонны с горящими факелами по бокам зала
      const ironMat = this.getMat("#2c2f3c", { metal: 0.72, rough: 0.42 });
      const flameMat = this.getMat("#ff9f1c", {
        emissive: "#ff6b00",
        emissiveInt: 1.55,
        rough: 0.2,
      });
      const pillars = [
        [-5.6, -4.2],
        [5.6, -4.2],
        [-7.8, 1.6],
        [7.8, 1.6],
      ];
      for (const [px, pz] of pillars) {
        this.addTiledBox(this.roomGroup, rockMat, 1.15, 2.4, 1.15, px, 1.2, pz, 1.5, 1.5, true, true);
        this.addTiledBox(this.roomGroup, capMat, 1.32, 0.22, 1.32, px, 2.45, pz, 1.5, 1.5, false, true);
        this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.36, 0.26, 0.36, px, 2.66, pz, false);
        const fl = this.addPart(this.roomGroup, this.geo.cone, flameMat, 0.44, 0.68, 0.44, px, 3.04, pz, false);
        this.torchFlames.push(fl);
      }

      // Настенные факелы рядом с воротами
      for (const tx of [-2.4, 2.4]) {
        const tz = -innerH / 2 + 0.18;
        this.addPart(this.roomGroup, this.geo.box, ironMat, 0.16, 0.24, 0.12, tx, 1.62, tz, false);
        this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.08, 0.56, 0.08, tx, 1.7, tz, false);
        this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.18, 0.12, 0.18, tx, 1.96, tz, false);
        const fl = this.addPart(this.roomGroup, this.geo.cone, flameMat, 0.32, 0.48, 0.32, tx, 2.22, tz, false);
        this.torchFlames.push(fl);
      }

      // Детали из игры по краям зала (пороховые бочки с проработанной крышкой, обручами и фитилём)
      const barrelMat = this.getBarrelMat(false);
      const fuseMat = this.getMat("#cbb28a", { hero: true, rough: 0.92 });
      const sparkMat = this.getMat("#ffae33", {
        hero: true,
        emissive: "#ff6b00",
        emissiveInt: 1.5,
        rough: 0.25,
      });
      const sideProps = [
        [-6.6, -2.5],
        [6.8, -2.1],
      ];
      for (const [bx, bz] of sideProps) {
        this.addPart(this.roomGroup, this.geo.cylBarrel, barrelMat, 0.48, 0.96, 0.48, bx, 0.48, bz, true);
        this.addPart(this.roomGroup, this.geo.cylBarrel, ironMat, 0.505, 0.085, 0.505, bx, 0.22, bz, false);
        this.addPart(this.roomGroup, this.geo.cylBarrel, ironMat, 0.505, 0.085, 0.505, bx, 0.74, bz, false);
        // Пробка и фитиль сверху крышки
        this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.1, 0.07, 0.1, bx, 0.985, bz, false);
        const fuse = this.addPart(this.roomGroup, this.geo.cyl, fuseMat, 0.028, 0.18, 0.028, bx + 0.02, 1.07, bz, false);
        fuse.rotation.z = -0.35;
        this.addPart(this.roomGroup, this.geo.octa, sparkMat, 0.075, 0.09, 0.075, bx + 0.06, 1.15, bz, false);
      }
      this.addTiledBox(this.roomGroup, rockMat, 1.35, 0.95, 1.25, -8.8, 0.48, -3.4, 1.2, 1.2, true, true);
      this.addTiledBox(this.roomGroup, rockMat, 1.25, 0.85, 1.35, 8.7, 0.43, -3.6, 1.2, 1.2, true, true);
    }

    renderMenuBackdrop(charId, tab = "play") {
      this._usePool = false;
      this.syncMenuRoom();
      this.resetDynamicPool();
      this._usePool = true;

      const now = performance.now();
      const t = now * 0.004;
      const mp = this.menuParallax;
      mp.x += (mp.tx - mp.x) * 0.08;
      mp.y += (mp.ty - mp.y) * 0.08;

      const ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
      const sw = this.menuHeroSwitch;
      if (sw.id !== ch.id) {
        sw.id = ch.id;
        sw.pop = 0;
      }
      sw.pop = Math.min(1, sw.pop + 0.085);
      // Лёгкий пружинистый выход при переключении героя на подиуме
      const popEase = sw.pop >= 1 ? 1 : 1 - Math.pow(1 - sw.pop, 3) * Math.cos(sw.pop * Math.PI * 1.4);
      const yaw = Math.sin(t * 0.2) * 0.24 + mp.x * 0.32 + (1 - popEase) * 0.9;
      const dummyPlayer = {
        vx: 0,
        vy: 0,
        faceX: Math.sin(yaw),
        faceY: Math.cos(yaw),
        flying: !!ch.flying,
        isGhost: false,
        rollTimer: 0,
        isMenuIdle: true,
      };

      const hero = this.buildHero3D(ch.id, dummyPlayer, t);
      hero.position.x = 0;
      hero.position.z = -0.3;
      hero.position.y += 0.28 + (1 - popEase) * 0.22;
      const baseSc = 1.26 * (0.86 + popEase * 0.14);
      hero.scale.multiplyScalar(baseSc);
      this.dynamicGroup.add(hero);

      // Несколько мягких парящих искр от факелов в воздухе
      const emberMat = this.getMat("#ffbe73", {
        emissive: "#ff9f1c",
        emissiveInt: 1.5,
        unlit: true,
      });
      for (let i = 0; i < 8; i++) {
        const phase = t * 0.35 + i * 1.37;
        const ex = Math.sin(phase * 0.9 + i) * 6.5;
        const ez = -3.8 + ((i * 1.4) % 5.6);
        const ey = 0.5 + ((phase * 0.7 + i * 0.6) % 3.6);
        this.addPart(this.dynamicGroup, this.geo.sphere, emberMat, 0.045, 0.045, 0.045, ex, ey, ez, false);
      }

      // Мерцание пламени факелов
      for (let i = 0; i < this.torchFlames.length; i++) {
        const fl = this.torchFlames[i];
        const f = 0.88 + Math.sin(now * 0.011 + i * 2.1) * 0.16;
        fl.scale.set(0.36 * (0.95 + (f - 0.88) * 0.35), 0.56 * f, 0.36 * (0.95 + (f - 0.88) * 0.35));
      }

      const zScale = this.camZoom || 1;
      const isPlay = tab === "play";
      const parScale = isPlay ? 1.0 : 0.65;
      const camX = Math.sin(t * 0.1) * 0.48 + mp.x * 1.15 * parScale;
      const targetY = (isPlay ? 5.6 : 7.8) * Math.min(1.25, zScale) - mp.y * 0.44 * parScale;
      const targetZ = (isPlay ? 9.6 : 12.2) * Math.min(1.25, zScale) - mp.y * 0.32 * parScale;
      this.camera.position.set(camX, targetY, targetZ);
      // На вкладке «Игра» смещаем точку взгляда чуть ниже, чтобы герой оказался в верхней половине экрана над карточками
      this.camera.lookAt(
        mp.x * 0.26 * parScale,
        (isPlay ? 0.15 : 0.75) - mp.y * 0.14 * parScale,
        isPlay ? 1.55 : -0.2,
      );

      this.playerLight.position.set(0.4, 3.3, 1.5);
      this.playerLight.color.set("#ffbe73");
      this.playerLight.intensity = 1.25 + Math.sin(now * 0.008) * 0.1;

      this._usedGroups = Math.max(this._usedGroups, this._groupPoolIdx);
      this._usedMeshes = Math.max(this._usedMeshes, this._meshPoolIdx);
      this._usedSprites = Math.max(this._usedSprites, this._spritePoolIdx);

      this.updateWallCutout(null);
      this.updateAbyssFog(now * 0.001, "#6b4f4a", "#261a1e", 0.72);
      if (this.rt && this.postMat) {
        const u = this.postMat.uniforms;
        u.uTime.value = now * 0.001;
        const pv = this._tmpVec3.set(0, 1.1, -0.3).project(this.camera);
        u.uPlayerUv.value.set(
          clamp(pv.x * 0.5 + 0.5, 0.1, 0.9),
          clamp(pv.y * 0.5 + 0.5, 0.1, 0.9),
        );
        u.uBiomeTint.value.set("#f2be7a");
        u.uShadowTint.value.set("#111018");
        u.uLowHp.value = 0.0;
        u.uHitPulse.value = 0.0;

        this.renderer.setRenderTarget(this.rt);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.postScene, this.postCamera);
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  }

  // ====================================================================
  // 8. ОСНОВНОЙ КЛАСС ИГРЫ (ЛОГИКА 5-Й ВЕРСИИ + BRIMSTONE + СПОСОБНОСТИ)
  // ====================================================================
  class Game {
    constructor(charId, opts = {}) {
      this.netRole = opts.netRole || "none";
      this.mySlot = opts.mySlot || 0;
      this.remotePlayers = [];
      this.charConfig =
        CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
      this.ownedItems = new Set();
      this.itemStacks = {};
      this.floorIndex = 0;
      this.floorModId = null;
      this.activePacts =
        opts.activePacts instanceof Set
          ? new Set(opts.activePacts)
          : new Set(opts.activePacts || getActivePactSet());
      this.runUnlocks = [];
      this.runRecorded = false;
      this.inFinalArena = false;
      this.finalEndingId = null;
      this.kills = 0;
      this.secretsFound = 0;
      this.shakeTimer = 0;
      this.shakeMag = 0;
      this.hitstopTimer = 0;
      this.camKick = 0;
      this.lightFlashTimer = 0;
      this.lightFlashColor = "#ffd166";
      this.bannerTimer = 0;
      this.tears = [];
      this.beams = [];
      this.enemyShots = [];
      this.bombs = [];
      this.particles = [];
      this.dyingEnemies = [];
      this.endAnimTimer = 0;
      this.endAnimElapsed = 0;
      this.endAnimKind = null;
      this.endAnimColor = "#ffd166";
      this.endAnimSparkCd = 0;
      this.lightningArcs = [];
      this.shockwaves = [];
      this.hazards = [];
      this.floatingTexts = [];
      this.pendingLevelUps = 0;
      this.levelUpWaiting = [];
      this.roomTransition = 0;
      this.roomGraceTimer = 0;
      this.timeFreezeTimer = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.roomDamageTaken = false;
      this.renderer3d =
        window.renderer3d || (window.renderer3d = new Renderer3D());
      this.initPlayer();

      document
        .getElementById("btn-pause")
        ?.classList.remove("hidden");
      if (this.netRole !== "none") {
        const roster = opts.roster || [];
        for (const r of roster) {
          if (r.slot > 0) {
            this.remotePlayers.push(
              this.createRemotePlayer(r.slot, r.charId),
            );
          }
        }
      }
      this.loadFloor(0);
    }

    initPlayer() {
      const c = this.charConfig;
      const kit = c.kit || ["acid_flask", "mercury_dash", "philosopher_transmute"];
      const startSlots = kit.slice(0, 3).map((id) => ({
        id,
        level: id === c.startAbility ? 1 : 0,
        cd: 0,
      }));
      this.player = {
        slot: 0,
        alive: true,
        ownedItems: this.ownedItems,
        itemStacks: this.itemStacks,
        x: CANVAS_W / 2,
        y: CANVAS_H / 2,
        vx: 0,
        vy: 0,
        r: 16,
        hp: c.hp,
        maxHp: c.maxHp,
        soulHearts: c.soulHearts,
        damage: c.damage,
        fireRate: c.fireRate,
        speed: c.speed,
        tearSpeed: 430,
        tearSize: 7,
        multiShot: 1,
        bouncing: false,
        glueRicochet: false,
        beamBurst: false,
        chargeMult: 1,
        doubleDmgTaken: false,
        coinDamage: false,
        shortRange: false,
        critBonusMult: 0,
        dudChance: 0,
        anchorStance: false,
        shrinkDmgPenalty: false,
        heavyKnockback: false,
        manaOvercharge: false,
        manaCostMult: 1,
        leechEnhanced: false,
        boomerang: false,
        executeThresh: 0,
        flywheel: false,
        flywheelSpin: 0,
        thornBurstOnHit: false,
        dynamoBoots: false,
        dynamoCharge: 0,
        homing: !!c.homing,
        piercing: false,
        isGhost: false,
        flying: c.flying,
        spectral: !!c.spectral,
        brimstone: c.brimstone || null,
        brimCharge: 0,
        brimCharging: false,
        brimDirX: 0,
        brimDirY: 1,
        critChance: c.critChance ?? 0.05,
        lightning: false,
        desolator: false,
        skadi: false,
        aegis: false,
        evasion: 0,
        vampire: false,
        pyro: false,
        tarrasque: false,
        soyMilk: false,
        splitShot: false,
        explosive: false,
        poison: !!c.poison,
        holyMantle: false,
        mantleActive: false,
        orbitals: 0,
        orbitAngle: 0,
        bloodOath: false,
        slowShots: false,
        magnet: false,
        growingTears: false,
        frostNovaOnHit: false,
        soulMult: 1,
        synergies: new Set(),
        coinBonus: c.coinBonus || 0,
        stamina: c.stamina,
        maxStamina: c.stamina,
        staminaRegen: 26,
        mana: c.mana,
        maxMana: c.mana,
        manaRegen: 9,
        estus: c.estus,
        maxEstus: c.estus,
        coins: c.coins,
        bombs: c.bombs,
        souls: 0,
        level: 1,
        nextLevelSouls: 150,
        cdMult: c.cdMult || 1,
        abilities: startSlots,
        skillPoints: 0,
        usableItem: null,
        shootCd: 0,
        invuln: 0,
        rollTimer: 0,
        rollCd: 0,
        rollDx: 0,
        rollDy: 0,
        counterTimer: 0,
        dodgeProcCd: 0,
        bkbTimer: 0,
        bkbSpeedBonus: 1,
        refractTimer: 0,
        posHistory: [],
        posHistTimer: 0,
        ddTimer: 0,
        hasteTimer: 0,
        regenTimer: 0,
        faceX: 0,
        faceY: 1,
        vampCounter: 0,
      };
      if (c.startItem) {
        const it = ITEMS_DB.find((i) => i.id === c.startItem);
        if (it) {
          it.apply(this.player);
          clampPlayerResources(this.player);
          this.ownedItems.add(it.id);
          this.itemStacks[it.id] = (this.itemStacks[it.id] || 0) + 1;
        }
      }
      if (this.activePacts && this.activePacts.has("fragile")) {
        if (this.player.maxHp >= 4) {
          this.player.maxHp -= 2;
          this.player.hp = Math.min(this.player.hp, this.player.maxHp);
        } else if (this.player.soulHearts >= 4) {
          this.player.soulHearts -= 2;
        }
      }
    }

    createRemotePlayer(slot, charId) {
      const c =
        CHARACTERS.find((ch) => ch.id === charId) || CHARACTERS[1];
      const kit = c.kit || ["bell_aegis", "iron_toll", "bastion_oath"];
      const startSlots = kit.slice(0, 3).map((id) => ({
        id,
        level: id === c.startAbility ? 1 : 0,
        cd: 0,
      }));
      const offsets = [
        [0, 0],
        [50, 0],
        [-50, 0],
        [0, 42],
      ];
      const [ox, oy] = offsets[slot % offsets.length];
      const rpObj = {
        slot,
        charId: c.id,
        name: c.name,
        ownedItems: new Set(),
        itemStacks: {},
        pendingLevelUps: 0,
        waitingLevelUp: false,
        x: CANVAS_W / 2 + ox,
        y: CANVAS_H / 2 + oy,
        vx: 0,
        vy: 0,
        r: 16,
        hp: c.hp,
        maxHp: c.maxHp,
        soulHearts: c.soulHearts,
        damage: c.damage,
        fireRate: c.fireRate,
        speed: c.speed,
        tearSpeed: 430,
        tearSize: 7,
        multiShot: 1,
        bouncing: false,
        glueRicochet: false,
        beamBurst: false,
        chargeMult: 1,
        doubleDmgTaken: false,
        coinDamage: false,
        shortRange: false,
        critBonusMult: 0,
        dudChance: 0,
        anchorStance: false,
        shrinkDmgPenalty: false,
        heavyKnockback: false,
        manaOvercharge: false,
        manaCostMult: 1,
        leechEnhanced: false,
        boomerang: false,
        executeThresh: 0,
        flywheel: false,
        flywheelSpin: 0,
        thornBurstOnHit: false,
        dynamoBoots: false,
        dynamoCharge: 0,
        homing: !!c.homing,
        piercing: false,
        critChance: c.critChance ?? 0.05,
        lightning: false,
        desolator: false,
        skadi: false,
        pyro: false,
        tarrasque: false,
        soyMilk: false,
        splitShot: false,
        explosive: false,
        poison: !!c.poison,
        holyMantle: false,
        mantleActive: false,
        orbitals: 0,
        orbitAngle: 0,
        bloodOath: false,
        slowShots: false,
        magnet: false,
        growingTears: false,
        frostNovaOnHit: false,
        soulMult: 1,
        synergies: new Set(),
        evasion: 0,
        stamina: c.stamina,
        maxStamina: c.stamina,
        staminaRegen: 26,
        mana: c.mana,
        maxMana: c.mana,
        manaRegen: 9,
        estus: c.estus,
        maxEstus: c.estus,
        bombs: 0,
        cdMult: c.cdMult || 1,
        abilities: startSlots,
        skillPoints: 0,
        usableItem: null,
        isGhost: false,
        flying: !!c.flying,
        spectral: !!c.spectral,
        brimstone: c.brimstone || null,
        brimCharge: 0,
        brimCharging: false,
        brimDirX: 0,
        brimDirY: 1,
        shootCd: 0,
        invuln: 0,
        rollTimer: 0,
        rollCd: 0,
        rollDx: 0,
        rollDy: 0,
        counterTimer: 0,
        dodgeProcCd: 0,
        bkbTimer: 0,
        bkbSpeedBonus: 1,
        refractTimer: 0,
        posHistory: [],
        posHistTimer: 0,
        ddTimer: 0,
        hasteTimer: 0,
        regenTimer: 0,
        aegis: false,
        faceX: 0,
        faceY: 1,
        vampCounter: 0,
        alive: true,
      };
      if (c.startItem) {
        const it = ITEMS_DB.find((i) => i.id === c.startItem);
        if (it) {
          it.apply(rpObj);
          clampPlayerResources(rpObj);
          rpObj.ownedItems.add(it.id);
          rpObj.itemStacks[it.id] = (rpObj.itemStacks[it.id] || 0) + 1;
        }
      }
      if (this.activePacts && this.activePacts.has("fragile")) {
        if (rpObj.maxHp >= 4) {
          rpObj.maxHp -= 2;
          rpObj.hp = Math.min(rpObj.hp, rpObj.maxHp);
        } else if (rpObj.soulHearts >= 4) {
          rpObj.soulHearts -= 2;
        }
      }
      return rpObj;
    }

    getAllPlayers() {
      const list = [this.player];
      for (const rp of this.remotePlayers) {
        if (rp && rp.alive) list.push(rp);
      }
      return list;
    }

    getLivingPlayers() {
      return this.getAllPlayers().filter((pl) => !pl.isGhost);
    }

    getPlayerBySlot(slot) {
      if (!slot || slot === 0) return this.player;
      return this.remotePlayers.find((rp) => rp.slot === slot) || null;
    }

    getLocalPlayer() {
      if (this.netRole === "client") {
        return this.getPlayerBySlot(this.mySlot) || this.player;
      }
      return this.player;
    }

    getTargetPlayer(x, y) {
      const living = this.getLivingPlayers();
      if (living.length === 0) return this.player;
      let best = living[0],
        bestD = Math.hypot(best.x - x, best.y - y);
      for (let i = 1; i < living.length; i++) {
        const d = Math.hypot(living[i].x - x, living[i].y - y);
        if (d < bestD) {
          bestD = d;
          best = living[i];
        }
      }
      return best;
    }

    reviveGhosts() {
      for (const pl of this.getAllPlayers()) {
        if (!pl.isGhost) continue;
        pl.isGhost = false;
        if (pl.maxHp > 0) pl.hp = 2;
        else pl.soulHearts = 2;
        pl.invuln = 1.8;
        const lbl = pl.slot === 0 ? "ХОСТ" : `ИГРОК ${pl.slot + 1}`;
        this.spawnParticles(pl.x, pl.y, "#80ed99", 24, 170);
        this.addFloatText(pl.x, pl.y - 26, `${lbl} ВОСКРЕС!`, "#80ed99");
      }
    }

    updateRemotePlayers(dt, room) {
      for (const rp of this.remotePlayers) {
        if (!rp || !rp.alive) continue;
        const inp = net.getInput(rp.slot);

        if (rp.shootCd > 0) rp.shootCd -= dt;
        if (rp.shootAnim > 0) rp.shootAnim = Math.max(0, rp.shootAnim - dt);
        if (rp.invuln > 0) rp.invuln -= dt;
        if (rp.rollCd > 0) rp.rollCd -= dt;
        if (rp.counterTimer > 0) rp.counterTimer = Math.max(0, rp.counterTimer - dt);
        if (rp.dodgeProcCd > 0) rp.dodgeProcCd = Math.max(0, rp.dodgeProcCd - dt);
        if (rp.bkbTimer > 0) rp.bkbTimer -= dt;
        if (rp.refractTimer > 0) rp.refractTimer = Math.max(0, rp.refractTimer - dt);
        if (rp.dynamoBoots && Math.hypot(rp.vx, rp.vy) > 35) {
          const dStacks = typeof rp.dynamoBoots === "number" ? rp.dynamoBoots : 1;
          const dRate =
            (rp.synergies && rp.synergies.has("running_storm") ? 0.9 : 0.45) *
            (1 + (dStacks - 1) * 0.5);
          rp.dynamoCharge = Math.min(1, (rp.dynamoCharge || 0) + dt * dRate);
        }
        if (rp.flywheel) {
          if (inp.sx !== 0 || inp.sy !== 0) {
            rp.flywheelSpin = Math.min(1, (rp.flywheelSpin || 0) + dt * 0.48);
          } else {
            rp.flywheelSpin = Math.max(0, (rp.flywheelSpin || 0) - dt * 0.75);
          }
        }
        rp.posHistTimer = (rp.posHistTimer || 0) + dt;
        if (rp.posHistTimer >= 0.25) {
          rp.posHistTimer = 0;
          if (!rp.posHistory) rp.posHistory = [];
          rp.posHistory.push({ x: rp.x, y: rp.y });
          if (rp.posHistory.length > 10) rp.posHistory.shift();
        }
        for (const ab of rp.abilities || []) {
          if (ab && ab.cd > 0) ab.cd = Math.max(0, ab.cd - dt);
        }
        if (rp.ddTimer > 0) rp.ddTimer -= dt;
        if (rp.hasteTimer > 0) rp.hasteTimer -= dt;
        if (rp.regenTimer > 0) {
          rp.regenTimer -= dt;
          rp.mana = Math.min(rp.maxMana, rp.mana + 20 * dt);
          rp.stamina = Math.min(rp.maxStamina, rp.stamina + 30 * dt);
        }
        rp.stamina = Math.min(
          rp.maxStamina,
          rp.stamina + rp.staminaRegen * dt,
        );
        rp.mana = Math.min(rp.maxMana, rp.mana + rp.manaRegen * dt);

        const rpDrinking = this.tickDrinkFor(rp, dt);
        const wantRoll = inp.roll;
        if (inp.roll) inp.roll = false;
        if (
          !rp.isGhost &&
          !rpDrinking &&
          wantRoll &&
          rp.rollTimer <= 0 &&
          rp.rollCd <= 0 &&
          rp.stamina >= 28
        ) {
          let dx = inp.mx,
            dy = inp.my;
          if (dx === 0 && dy === 0) {
            dx = rp.faceX ?? 0;
            dy = rp.faceY ?? 1;
          }
          const len = Math.hypot(dx, dy) || 1;
          rp.rollDx = dx / len;
          rp.rollDy = dy / len;
          rp.faceX = rp.rollDx;
          rp.faceY = rp.rollDy;
          rp.rollTimer = 0.32;
          rp.rollCd = 0.48;
          rp.invuln = Math.max(rp.invuln, 0.38);
          rp.stamina -= 28;
          sfx.roll();
          this.spawnParticles(rp.x, rp.y, "#d8c3a5", 8, 90);
        }

        if (rpDrinking) {
          rp.vx = 0;
          rp.vy = 0;
        } else if (rp.rollTimer > 0) {
          rp.rollTimer = Math.max(0, rp.rollTimer - dt);
          rp.vx = rp.rollDx * rp.speed * 2.15;
          rp.vy = rp.rollDy * rp.speed * 2.15;
          rp.faceX = rp.rollDx;
          rp.faceY = rp.rollDy;
        } else {
          const mlen = Math.hypot(inp.mx, inp.my);
          const cTierR = this.getComboTier();
          const comboSpdR = cTierR === 3 ? 1.18 : cTierR === 2 ? 1.12 : cTierR === 1 ? 1.06 : 1;
          const haste =
            (rp.hasteTimer > 0 ? 1.45 : 1) *
            (rp.bkbTimer > 0 ? rp.bkbSpeedBonus || 1 : 1) *
            comboSpdR;
          if (mlen > 0) {
            rp.vx +=
              ((inp.mx / mlen) * rp.speed * haste - rp.vx) *
              Math.min(1, dt * 13);
            rp.vy +=
              ((inp.my / mlen) * rp.speed * haste - rp.vy) *
              Math.min(1, dt * 13);
            rp.faceX = inp.mx / mlen;
            rp.faceY = inp.my / mlen;
          } else {
            rp.vx *= Math.pow(0.002, dt);
            rp.vy *= Math.pow(0.002, dt);
          }
        }

        this.moveEntityWithObstacles(
          rp,
          dt,
          rp.flying || rp.isGhost,
          room,
        );

        if (
          this.roomGraceTimer <= 0 &&
          !rp.isGhost &&
          !rp.flying &&
          rp.bkbTimer <= 0 &&
          rp.rollTimer <= 0
        ) {
          for (const o of room.obstacles) {
            if (
              o.kind === "spikes" &&
              circleRectCollide(
                rp.x,
                rp.y,
                rp.r * 0.7,
                o.x,
                o.y,
                o.w,
                o.h,
              )
            ) {
              this.hurtRemotePlayer(rp, 1);
            }
          }
        }

        if (rpDrinking || rp.rollTimer > 0) {
          // Во время выпивания или кувырка союзник не стреляет
        } else if (rp.isGhost) {
          if ((inp.sx !== 0 || inp.sy !== 0) && rp.shootCd <= 0) {
            const slen = Math.hypot(inp.sx, inp.sy);
            const dx = inp.sx / slen,
              dy = inp.sy / slen;
            rp.faceX = dx;
            rp.faceY = dy;
            rp.shootCd = 0.42;
            this.tears.push({
              ownerSlot: rp.slot,
              x: rp.x + dx * 14,
              y: rp.y + dy * 14,
              vx: dx * 390 + rp.vx * 0.25,
              vy: dy * 390 + rp.vy * 0.25,
              r: 6,
              life: 0.85,
              bounces: 0,
              hitSet: new Set(),
              isGhostTear: true,
            });
            sfx.tear();
          }
        } else if (rp.brimstone) {
          const chargeTime = Math.max(0.28, (0.52 * (rp.chargeMult || 1)) / (rp.fireRate / 2.6));
          if (inp.sx !== 0 || inp.sy !== 0) {
            const slen = Math.hypot(inp.sx, inp.sy);
            rp.brimDirX = inp.sx / slen;
            rp.brimDirY = inp.sy / slen;
            rp.faceX = rp.brimDirX;
            rp.faceY = rp.brimDirY;
            rp.brimCharging = true;
            rp.brimCharge = Math.min(1, rp.brimCharge + dt / chargeTime);
          } else if (rp.brimCharging) {
            if (rp.brimCharge >= 0.88) {
              const baseAngle = Math.atan2(rp.brimDirY, rp.brimDirX);
              const angles = getShotAngles(rp.multiShot);
              const sizeMult =
                rp.synergies && rp.synergies.has("ash_titan") ? 1.4 : 1;
              for (const off of angles) {
                this.beams.push({
                  ownerSlot: rp.slot,
                  angle: baseAngle + off,
                  maxLen: rp.brimstone === "full" ? 1100 : 220,
                  width: (rp.brimstone === "full" ? 28 : 22) * sizeMult,
                  life: rp.brimstone === "full" ? 0.56 : 0.44,
                  maxLife: rp.brimstone === "full" ? 0.56 : 0.44,
                  tickTimer: 0,
                  points: null,
                });
              }
              sfx.brimstone();
            }
            rp.brimCharging = false;
            rp.brimCharge = 0;
          }
        } else if ((inp.sx !== 0 || inp.sy !== 0) && rp.shootCd <= 0) {
          const slen = Math.hypot(inp.sx, inp.sy);
          const dx = inp.sx / slen,
            dy = inp.sy / slen;
          rp.faceX = dx;
          rp.faceY = dy;
          const cTierRf = this.getComboTier();
          const comboFrR = cTierRf === 3 ? 1.26 : cTierRf === 2 ? 1.18 : cTierRf === 1 ? 1.1 : 1;
          const anchorFrR = rp.anchorStance && Math.hypot(rp.vx, rp.vy) < 18 ? 1.35 : 1;
          const flyFrR = rp.flywheel ? 1 + (rp.flywheelSpin || 0) * 0.65 : 1;
          rp.shootCd = 1 / (rp.fireRate * comboFrR * anchorFrR * flyFrR);
          const baseA = Math.atan2(dy, dx);
          const angles = getShotAngles(rp.multiShot);
          const sizeMult =
            rp.synergies && rp.synergies.has("ash_titan") ? 1.4 : 1;
          const shortR = rp.shortRange && !(rp.synergies && rp.synergies.has("prism_volley"));
          const tLife = rp.boomerang ? 1.25 : shortR ? 0.48 : 0.95;
          const dynamoReady = rp.dynamoBoots && (rp.dynamoCharge || 0) >= 0.98;
          if (dynamoReady) rp.dynamoCharge = 0;
          for (const off of angles) {
            const a = baseA + off;
            this.tears.push({
              ownerSlot: rp.slot,
              x: rp.x + Math.cos(a) * 14,
              y: rp.y + Math.sin(a) * 14,
              vx: Math.cos(a) * rp.tearSpeed + rp.vx * 0.25,
              vy: Math.sin(a) * rp.tearSpeed + rp.vy * 0.25,
              r: rp.tearSize * sizeMult,
              baseR: rp.tearSize * sizeMult,
              life: tLife,
              maxLife: tLife,
              bounces: rp.glueRicochet ? 3 : rp.bouncing ? 2 : 0,
              glueBounce: !!rp.glueRicochet,
              boomerang: !!rp.boomerang,
              boomReturned: false,
              forceCrit: dynamoReady,
              color: dynamoReady ? "#38bdf8" : rp.glueRicochet ? "#f4a261" : null,
              hitSet: new Set(),
            });
          }
          sfx.tear();
        }
      }
    }

    hurtRemotePlayer(rp, dmg) {
      if (!rp || !rp.alive || rp.isGhost || rp.invuln > 0) return;
      if (rp.mantleActive) {
        rp.mantleActive = false;
        rp.invuln = 0.95;
        sfx.bkb();
        this.spawnParticles(rp.x, rp.y, "#90e0ef", 18, 150);
        this.addFloatText(rp.x, rp.y - 24, "МАНТИЯ!", "#90e0ef");
        if (rp.synergies && rp.synergies.has("unbreakable_bastion")) {
          this.triggerFrostNova(rp, this.currentRoom);
        }
        return;
      }
      const rpTfEva =
        rp.synergies &&
        rp.synergies.has("thunder_fortress") &&
        Math.hypot(rp.vx || 0, rp.vy || 0) < 18
          ? 0.3
          : 0;
      const rpEva = Math.min(0.85, (rp.evasion || 0) + (rp.refractTimer > 0 ? 0.4 : 0) + rpTfEva);
      if (rpEva > 0 && Math.random() < rpEva) {
        this.addFloatText(rp.x, rp.y - 24, "УКЛОНЕНИЕ!", "#80ed99");
        rp.invuln = 0.4;
        return;
      }
      rp.invuln = this.activePacts && this.activePacts.has("fragile") ? 0.6 : 1.0;
      this.roomDamageTaken = true;
      this.combo = 0;
      this.comboTimer = 0;
      sfx.hurt();
      this.spawnParticles(rp.x, rp.y, "#e63946", 12, 130);
      if (this.activePacts && this.activePacts.has("blood")) {
        rp.mana = Math.max(0, (rp.mana || 0) - 15);
        rp.stamina = Math.max(0, (rp.stamina || 0) - 15);
      }
      if (this.activePacts && this.activePacts.has("greed") && (this.player.coins || 0) > 0) {
        this.player.coins = Math.max(0, this.player.coins - 2);
      }
      if (
        rp.doubleDmgTaken &&
        !(rp.synergies && rp.synergies.has("unbreakable_bastion"))
      ) {
        dmg *= 2;
      }
      if (rp.coinDamage && !(rp.synergies && rp.synergies.has("golden_fever"))) {
        this.player.coins = Math.max(0, (this.player.coins || 0) - 3);
      }
      if (rp.frostNovaOnHit) {
        this.triggerFrostNova(rp, this.currentRoom);
      }
      if (rp.thornBurstOnHit) {
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI * 2 * k) / 8;
          this.tears.push({
            ownerSlot: rp.slot,
            x: rp.x + Math.cos(a) * 14,
            y: rp.y + Math.sin(a) * 14,
            vx: Math.cos(a) * 440,
            vy: Math.sin(a) * 440,
            r: 8,
            life: 0.9,
            bounces: 0,
            hitSet: new Set(),
            poison: true,
            color: "#80ed99",
            bonusDmg: 12 + rp.damage * 1.8,
            useBonusDmg: true,
          });
        }
      }
      if (rp.soulHearts > 0) {
        const take = Math.min(rp.soulHearts, dmg);
        rp.soulHearts -= take;
        dmg -= take;
      }
      if (dmg > 0) rp.hp = Math.max(0, rp.hp - dmg);
      if (rp.hp <= 0 && rp.soulHearts <= 0) {
        if (rp.aegis) {
          rp.aegis = false;
          rp.hp = rp.maxHp > 0 ? rp.maxHp : 0;
          rp.soulHearts = rp.maxHp > 0 ? 2 : 6;
          rp.invuln = 2.5;
          sfx.item();
          this.showBanner(
            "ПЕЧАТЬ ФЕНИКСА",
            `Игрок ${rp.slot + 1} восстал из пепла!`,
            "#ffd166",
          );
          this.spawnParticles(rp.x, rp.y, "#ffd166", 32, 200);
          return;
        }
        rp.isGhost = true;
        rp.brimCharging = false;
        rp.brimCharge = 0;
        this.spawnParticles(rp.x, rp.y, "#90e0ef", 26, 170);
        if (this.getLivingPlayers().length === 0) {
          this.showDeath("Все герои пали в подземелье");
        } else {
          this.showBanner(
            `ИГРОК ${rp.slot + 1} СТАЛ ПРИЗРАКОМ`,
            "Воскрешение после победы над боссом этажа",
            "#90e0ef",
          );
        }
      }
    }

    getNetStaticSig() {
      const room = this.currentRoom;
      if (!room) return "";
      const doorsSig = ["N", "S", "E", "W"]
        .map((d) => {
          const dr = room.doors[d];
          return dr ? (dr.opened ? "1" : "0") + dr.targetType[0] : "x";
        })
        .join("");
      let visCount = 0;
      for (const rm of this.rooms.values()) {
        if (rm.visited) visCount++;
      }
      const pedSig = room.pedestals
        .map((ped) => `${ped.item.id}:${ped.taken ? 1 : 0}:${ped.price}`)
        .join(",");
      const rerollSig = room.rerollMachine
        ? `${room.rerollMachine.cost}_${room.rerollMachine.uses}`
        : "0";
      const rpItems = this.remotePlayers
        .map(
          (rp) =>
            `${getTotalItemStacks(rp.itemStacks, rp.ownedItems)}:${rp.usableItem ? rp.usableItem.id : ""}`,
        )
        .join(",");
      const pUsable = this.player.usableItem ? this.player.usableItem.id : "";
      const altSig = room.altar ? `${room.altar.kind}:${room.altar.state}` : "0";
      const spSig = `${this.player.skillPoints || 0}:${this.remotePlayers.map((rp) => rp.skillPoints || 0).join(",")}`;
      return `${this.floorIndex}|${this.currentRoomKey}|${room.obstacles.length}|${doorsSig}|${visCount}|${this.secretsFound}|${pedSig}|${rerollSig}|${altSig}|${room.trapdoor ? 1 : 0}|${room.endingPortals.length}|${getTotalItemStacks(this.itemStacks, this.ownedItems)}|${pUsable}|${rpItems}|${spSig}`;
    }

    serializeNetState(includeStatic = true) {
      const ri = (v) => Math.round(v || 0);
      const r1 = (v) => Math.round((v || 0) * 10) / 10;
      const room = this.currentRoom;
      const p = this.player;
      this._netSeq = (this._netSeq || 0) + 1;

      const roomOut = {
        pickups: room.pickups.map((pk) => ({
          kind: pk.kind,
          x: ri(pk.x),
          y: ri(pk.y),
          price: pk.price || 0,
          usableId: pk.usable ? pk.usable.id : null,
        })),
        enemies: room.enemies.map((e) => {
          if (!e._netId) {
            this._nextNetId = (this._nextNetId || 0) + 1;
            e._netId = this._nextNetId;
          }
          const eo = {
            _netId: e._netId,
            kind: e.kind,
            x: r1(e.x),
            y: r1(e.y),
            vx: ri(e.vx),
            vy: ri(e.vy),
            r: e.r,
            hp: r1(e.hp),
            maxHp: e.maxHp,
          };
          if (e.flying) eo.flying = true;
          if (e.jumpHeight > 0.5) eo.jumpHeight = ri(e.jumpHeight);
          if (e.hitFlash > 0) eo.hitFlash = r1(e.hitFlash);
          if (e.slowTimer > 0) eo.slowTimer = r1(e.slowTimer);
          if (e.shootTimer < 0.5) eo.shootTimer = r1(e.shootTimer);
          if ((e.shootAnim || 0) > 0) eo.shootAnim = r1(e.shootAnim);
          if (e.dashTimer > 0) eo.dashTimer = r1(e.dashTimer);
          if (e.slamWindup > 0) eo.slamWindup = r1(e.slamWindup);
          if (e.burrowed > 0) eo.burrowed = r1(e.burrowed);
          if (e.armorBroken) eo.armorBroken = true;
          if (e.poisonTimer > 0) eo.poisonTimer = r1(e.poisonTimer);
          if (e.champion) eo.champion = e.champion;
          if (e.phase2) eo.phase2 = true;
          if (e.isBoss) {
            eo.isBoss = true;
            eo.name = e.name;
            eo.floorTier = e.floorTier;
            if (e.isFinalBoss) {
              eo.isFinalBoss = true;
              eo.bossStyle = e.bossStyle;
            }
          }
          return eo;
        }),
      };

      const out = {
        seq: this._netSeq,
        sv: this.getNetStaticSig(),
        floorIndex: this.floorIndex,
        floorModId: this.floorModId,
        activePacts: Array.from(this.activePacts || []),
        inFinalArena: this.inFinalArena,
        finalEndingId: this.finalEndingId,
        currentRoomKey: this.currentRoomKey,
        kills: this.kills,
        secretsFound: this.secretsFound,
        combo: this.combo || 0,
        comboTimer: r1(this.comboTimer),
        roomGraceTimer: Math.round((this.roomGraceTimer || 0) * 100) / 100,
        gameState,
        player: {
          x: r1(p.x),
          y: r1(p.y),
          vx: ri(p.vx),
          vy: ri(p.vy),
          hp: p.hp,
          maxHp: p.maxHp,
          soulHearts: p.soulHearts,
          stamina: ri(p.stamina),
          maxStamina: p.maxStamina,
          mana: ri(p.mana),
          maxMana: p.maxMana,
          estus: p.estus,
          maxEstus: p.maxEstus,
          coins: p.coins,
          bombs: p.bombs,
          souls: p.souls,
          level: p.level,
          nextLevelSouls: p.nextLevelSouls,
          damage: r1(p.damage),
          fireRate: r1(p.fireRate),
          speed: p.speed,
          critChance: p.critChance,
          isGhost: !!p.isGhost,
          flying: p.flying,
          aegis: p.aegis,
          bkbTimer: r1(p.bkbTimer),
          refractTimer: r1(p.refractTimer || 0),
          counterTimer: r1(p.counterTimer),
          invuln: r1(p.invuln),
          rollTimer: r1(p.rollTimer),
          rollDx: r1(p.rollDx || 0),
          rollDy: r1(p.rollDy || 0),
          drinkTimer: r1(p.drinkTimer || 0),
          shootAnim: r1(p.shootAnim || 0),
          faceX: r1(p.faceX),
          faceY: r1(p.faceY),
          brimCharging: p.brimCharging,
          brimCharge: r1(p.brimCharge),
          homing: p.homing,
          skadi: p.skadi,
          pyro: p.pyro,
          poison: !!p.poison,
          explosive: !!p.explosive,
          bloodOath: !!p.bloodOath,
          mantleActive: !!p.mantleActive,
          orbitals: p.orbitals || 0,
          orbitAngle: r1(p.orbitAngle),
          ddTimer: r1(p.ddTimer),
          hasteTimer: r1(p.hasteTimer),
          regenTimer: r1(p.regenTimer),
          skillPoints: p.skillPoints || 0,
          manaCostMult: p.manaCostMult || 1,
          usableItemId: p.usableItem ? p.usableItem.id : null,
        },
        remotePlayers: this.remotePlayers.map((rp) => {
          const ro = {
            slot: rp.slot,
            charId: rp.charId,
            x: r1(rp.x),
            y: r1(rp.y),
            vx: ri(rp.vx),
            vy: ri(rp.vy),
            hp: rp.hp,
            maxHp: rp.maxHp,
            soulHearts: rp.soulHearts,
            stamina: ri(rp.stamina),
            maxStamina: rp.maxStamina,
            mana: ri(rp.mana),
            maxMana: rp.maxMana,
            estus: rp.estus,
            maxEstus: rp.maxEstus,
            rollCd: r1(rp.rollCd),
            damage: r1(rp.damage),
            fireRate: r1(rp.fireRate),
            speed: rp.speed,
            critChance: rp.critChance,
            evasion: rp.evasion || 0,
            isGhost: !!rp.isGhost,
            flying: rp.flying,
            aegis: !!rp.aegis,
            bkbTimer: r1(rp.bkbTimer),
            refractTimer: r1(rp.refractTimer || 0),
            counterTimer: r1(rp.counterTimer),
            ddTimer: r1(rp.ddTimer),
            hasteTimer: r1(rp.hasteTimer),
            regenTimer: r1(rp.regenTimer),
            abilities: (rp.abilities || [null, null, null]).map((ab) =>
              ab ? { id: ab.id, level: ab.level, cd: r1(ab.cd) } : null,
            ),
            invuln: r1(rp.invuln),
            rollTimer: r1(rp.rollTimer),
            rollDx: r1(rp.rollDx || 0),
            rollDy: r1(rp.rollDy || 0),
            drinkTimer: r1(rp.drinkTimer || 0),
            shootAnim: r1(rp.shootAnim || 0),
            faceX: r1(rp.faceX),
            faceY: r1(rp.faceY),
            brimstone: rp.brimstone || null,
            brimCharging: rp.brimCharging,
            brimCharge: r1(rp.brimCharge),
            homing: !!rp.homing,
            skadi: !!rp.skadi,
            pyro: !!rp.pyro,
            poison: !!rp.poison,
            explosive: !!rp.explosive,
            bloodOath: !!rp.bloodOath,
            mantleActive: !!rp.mantleActive,
            orbitals: rp.orbitals || 0,
            orbitAngle: r1(rp.orbitAngle),
            skillPoints: rp.skillPoints || 0,
            manaCostMult: rp.manaCostMult || 1,
            usableItemId: rp.usableItem ? rp.usableItem.id : null,
            alive: rp.alive,
          };
          if (includeStatic) {
            ro.ownedItems = Array.from(rp.ownedItems || []);
            ro.itemStacks = { ...(rp.itemStacks || {}) };
          }
          return ro;
        }),
        room: roomOut,
      };

      if (this.tears.length > 0) {
        out.tears = this.tears.map((tr) => ({
          ownerSlot: tr.ownerSlot || 0,
          x: ri(tr.x),
          y: ri(tr.y),
          vx: ri(tr.vx),
          vy: ri(tr.vy),
          r: tr.r,
          isGhostTear: !!tr.isGhostTear,
          isSoulSpear: !!tr.isSoulSpear,
          color: tr.color || null,
        }));
      }
      if (this.enemyShots.length > 0) {
        out.enemyShots = this.enemyShots.map((s) => ({
          x: ri(s.x),
          y: ri(s.y),
          vx: ri(s.vx),
          vy: ri(s.vy),
          r: s.r,
          color: s.color,
          shape: s.shape || null,
        }));
      }
      if (this.bombs.length > 0) {
        out.bombs = this.bombs.map((b) => ({
          x: ri(b.x),
          y: ri(b.y),
          fuse: r1(b.fuse),
        }));
      }
      if (this.beams.length > 0) {
        out.beams = this.beams.map((b) => ({
          ownerSlot: b.ownerSlot || 0,
          points: b.points,
          width: b.width,
          life: r1(b.life),
          maxLife: b.maxLife,
        }));
      }
      if (this.shockwaves.length > 0) {
        out.shockwaves = this.shockwaves.map((sw) => ({
          x: ri(sw.x),
          y: ri(sw.y),
          r: ri(sw.r),
          maxR: ri(sw.maxR),
          color: sw.color,
          life: r1(sw.life),
          maxLife: sw.maxLife,
        }));
      }
      if (this.hazards.length > 0) {
        out.hazards = this.hazards.map((hz) => ({
          kind: hz.kind,
          x: ri(hz.x),
          y: ri(hz.y),
          r: ri(hz.r),
          angle: Math.round((hz.angle || 0) * 100) / 100,
          len: ri(hz.len),
          w: ri(hz.w),
          timer: r1(hz.timer),
          maxTimer: hz.maxTimer || 0.8,
          active: r1(hz.active),
          maxActive: hz.maxActive || 0.4,
          force: ri(hz.force),
          puddle: !!hz.puddle,
          color: hz.color,
        }));
      }
      if (this.lightningArcs.length > 0) {
        out.lightningArcs = this.lightningArcs.map((arc) => ({
          x1: ri(arc.x1),
          y1: ri(arc.y1),
          x2: ri(arc.x2),
          y2: ri(arc.y2),
          color: arc.color,
          width: arc.width,
          life: r1(arc.life),
        }));
      }

      if (includeStatic) {
        out.full = true;
        out.ownedItems = Array.from(this.ownedItems);
        out.itemStacks = { ...(this.itemStacks || {}) };
        roomOut.gx = room.gx;
        roomOut.gy = room.gy;
        roomOut.type = room.type;
        roomOut.doors = room.doors;
        roomOut.obstacles = room.obstacles;
        roomOut.trapdoor = room.trapdoor;
        roomOut.endingPortals = room.endingPortals;
        roomOut.rerollMachine = room.rerollMachine;
        roomOut.altar = room.altar;
        roomOut.pedestals = room.pedestals.map((ped) => ({
          x: ped.x,
          y: ped.y,
          taken: ped.taken,
          price: ped.price,
          bloodCost: ped.bloodCost || 0,
          itemId: ped.item.id,
        }));
        const roomsMeta = [];
        for (const [k, rm] of this.rooms.entries()) {
          roomsMeta.push({
            k,
            gx: rm.gx,
            gy: rm.gy,
            type: rm.type,
            visited: rm.visited,
            secretFound: rm.secretFound,
            doors: rm.doors,
          });
        }
        out.roomsMeta = roomsMeta;
      }

      return out;
    }

    applyNetState(s) {
      // Отбрасываем устаревшие неупорядоченные UDP-пакеты
      if (
        s.seq &&
        this._lastNetSeq &&
        s.seq <= this._lastNetSeq &&
        !s.full &&
        this._lastNetSeq - s.seq < 1000
      ) {
        return;
      }
      if (s.seq) this._lastNetSeq = s.seq;

      const roomChanged =
        !this._hasNetSync ||
        this.currentRoomKey !== s.currentRoomKey ||
        this.floorIndex !== s.floorIndex;
      this._hasNetSync = true;
      if (roomChanged) {
        this.floatingTexts = [];
        this.particles = [];
        this.dyingEnemies = [];
        this.roomTransition = 0.2;
      }

      const oldP1 = { x: this.player.x, y: this.player.y };
      const prevRemotes = new Map();
      for (const rp of this.remotePlayers) {
        prevRemotes.set(rp.slot, {
          x: rp.x,
          y: rp.y,
          faceX: rp.faceX,
          faceY: rp.faceY,
          ownedItems: rp.ownedItems,
        });
      }

      const prevEnemies = new Map();
      const curRm = this.rooms?.get(this.currentRoomKey);
      if (!roomChanged && curRm) {
        for (const e of curRm.enemies) {
          if (e._netId) prevEnemies.set(e._netId, e);
        }
      }

      this.floorIndex = s.floorIndex;
      this.floorModId = s.floorModId || null;
      if (Array.isArray(s.activePacts)) {
        this.activePacts = new Set(s.activePacts);
      }
      this.inFinalArena = s.inFinalArena;
      this.finalEndingId = s.finalEndingId;
      this.currentRoomKey = s.currentRoomKey;
      if (s.ownedItems !== undefined) {
        this.ownedItems = new Set(s.ownedItems || []);
        this.player.ownedItems = this.ownedItems;
        if (s.itemStacks) {
          this.itemStacks = { ...s.itemStacks };
          this.player.itemStacks = this.itemStacks;
        }
        this.player.synergies = new Set(
          getActiveSynergies(this.ownedItems).map((syn) => syn.id),
        );
      }
      if (s.kills !== undefined) this.kills = s.kills;
      if (s.secretsFound !== undefined)
        this.secretsFound = s.secretsFound;
      this.combo = s.combo || 0;
      this.comboTimer = s.comboTimer || 0;
      this.roomGraceTimer = s.roomGraceTimer || 0;

      Object.assign(this.player, s.player);
      if (s.player && s.player.usableItemId !== undefined) {
        this.player.usableItem = s.player.usableItemId
          ? USABLE_ITEMS_DB.find((u) => u.id === s.player.usableItemId) || null
          : null;
      }
      this.player._tx = s.player.x;
      this.player._ty = s.player.y;
      this.player._snapAge = 0;
      if (
        !roomChanged &&
        Math.hypot(s.player.x - oldP1.x, s.player.y - oldP1.y) < 180
      ) {
        this.player.x = oldP1.x;
        this.player.y = oldP1.y;
      }

      const nextRemotes = [];
      for (const srp of s.remotePlayers || []) {
        let rp = this.remotePlayers.find((x) => x.slot === srp.slot);
        if (!rp) rp = this.createRemotePlayer(srp.slot, srp.charId);
        const prev = prevRemotes.get(srp.slot);
        Object.assign(rp, srp);
        if (srp.usableItemId !== undefined) {
          rp.usableItem = srp.usableItemId
            ? USABLE_ITEMS_DB.find((u) => u.id === srp.usableItemId) || null
            : null;
        }
        if (srp.ownedItems !== undefined) {
          rp.ownedItems = new Set(srp.ownedItems || []);
        } else if (prev && prev.ownedItems) {
          rp.ownedItems = prev.ownedItems;
        }
        if (srp.itemStacks !== undefined) {
          rp.itemStacks = { ...srp.itemStacks };
        } else if (prev && prev.itemStacks) {
          rp.itemStacks = prev.itemStacks;
        }
        rp.synergies = new Set(
          getActiveSynergies(rp.ownedItems || new Set()).map((syn) => syn.id),
        );
        rp._tx = srp.x;
        rp._ty = srp.y;
        rp._snapAge = 0;
        const isMe = this.netRole === "client" && srp.slot === this.mySlot;
        const snapLimit = isMe ? 110 : 180;
        if (
          !roomChanged &&
          prev &&
          Math.hypot(srp.x - prev.x, srp.y - prev.y) < snapLimit
        ) {
          rp.x = prev.x;
          rp.y = prev.y;
          if (isMe) {
            const mv = getMoveInput();
            const sh = getShootInput();
            if (mv.mx !== 0 || mv.my !== 0 || sh.sx !== 0 || sh.sy !== 0) {
              rp.faceX = prev.faceX;
              rp.faceY = prev.faceY;
            }
          }
        }
        nextRemotes.push(rp);
      }
      this.remotePlayers = nextRemotes;

      const rm = s.room;
      const syncedEnemies = (rm.enemies || []).map((ne) => {
        const e = {
          jumpHeight: 0,
          hitFlash: 0,
          slowTimer: 0,
          shootTimer: 1,
          dashTimer: 0,
          slamWindup: 0,
          ...ne,
          _tx: ne.x,
          _ty: ne.y,
          _tJump: ne.jumpHeight || 0,
          _snapAge: 0,
        };
        const prev = ne._netId ? prevEnemies.get(ne._netId) : null;
        if (prev && Math.hypot(ne.x - prev.x, ne.y - prev.y) < 160) {
          e.x = prev.x;
          e.y = prev.y;
          e.jumpHeight = prev.jumpHeight || 0;
        }
        return e;
      });
      const syncedPickups = (rm.pickups || []).map((pk) => ({
        ...pk,
        usable: pk.usableId
          ? USABLE_ITEMS_DB.find((u) => u.id === pk.usableId)
          : null,
      }));

      if (s.full || s.roomsMeta) {
        this._appliedStaticSig = s.sv || "";
        this.rooms.clear();
        for (const m of s.roomsMeta || []) {
          this.rooms.set(m.k, {
            gx: m.gx,
            gy: m.gy,
            type: m.type,
            visited: m.visited,
            secretFound: m.secretFound,
            doors: m.doors,
            obstacles: [],
            enemies: [],
            pickups: [],
            pedestals: [],
            decals: [],
            trapdoor: null,
            endingPortals: [],
            rerollMachine: null,
          });
        }
        this.rooms.set(s.currentRoomKey, {
          gx: rm.gx,
          gy: rm.gy,
          type: rm.type,
          visited: true,
          secretFound: true,
          doors: rm.doors,
          obstacles: rm.obstacles || [],
          enemies: syncedEnemies,
          trapdoor: rm.trapdoor || null,
          endingPortals: rm.endingPortals || [],
          rerollMachine: rm.rerollMachine || null,
          altar: rm.altar || null,
          decals: [],
          pedestals: (rm.pedestals || []).map((ped) => ({
            ...ped,
            item: ITEMS_DB.find((i) => i.id === ped.itemId) || ITEMS_DB[0],
          })),
          pickups: syncedPickups,
        });
      } else {
        const existingRoom = this.rooms.get(s.currentRoomKey);
        if (existingRoom) {
          existingRoom.enemies = syncedEnemies;
          existingRoom.pickups = syncedPickups;
        }
        if (s.sv && s.sv !== this._appliedStaticSig) {
          net.requestFullSync();
        }
      }

      this.tears = s.tears || [];
      this.enemyShots = s.enemyShots || [];
      this.bombs = s.bombs || [];
      this.beams = s.beams || [];
      this.shockwaves = s.shockwaves || [];
      this.lightningArcs = s.lightningArcs || [];
      this.hazards = s.hazards || [];
      if (s.gameState === STATE.DEAD && gameState !== STATE.DEAD) {
        hideAllOverlays();
        this.showDeath("Все герои пали в подземелье");
      }
    }

    interpolateClient(dt) {
      const kOther = 1 - Math.exp(-26 * dt);
      const lerpEnt = (ent) => {
        if (!ent || ent._tx === undefined) return;
        // Плавная экстраполяция по скорости между 60Hz-кадрами хоста — 0 рывков на 60/120/144 Гц
        if ((ent._snapAge || 0) < 0.085 && (ent.vx || ent.vy)) {
          const pad = ent.r || 16;
          ent._tx = clamp(
            ent._tx + (ent.vx || 0) * dt,
            WALL_X + pad,
            CANVAS_W - WALL_X - pad,
          );
          ent._ty = clamp(
            ent._ty + (ent.vy || 0) * dt,
            WALL_Y + pad,
            CANVAS_H - WALL_Y - pad,
          );
          ent._snapAge = (ent._snapAge || 0) + dt;
        }
        ent.x += (ent._tx - ent.x) * kOther;
        ent.y += (ent._ty - ent.y) * kOther;
        if (ent._tJump !== undefined) {
          ent.jumpHeight =
            (ent.jumpHeight || 0) +
            (ent._tJump - (ent.jumpHeight || 0)) * kOther;
        }
      };

      lerpEnt(this.player);

      const room = this.currentRoom;
      for (const rp of this.remotePlayers) {
        if (this.netRole === "client" && rp.slot === this.mySlot && room) {
          // Клиентское предсказание движения своего героя — 0 мс задержки отклика на управление
          const { mx, my } = getMoveInput();
          const { sx, sy } = getShootInput();
          const mlen = Math.hypot(mx, my);

          if (rp.rollTimer <= 0 && (rp.drinkTimer || 0) <= 0) {
            const haste =
              (rp.hasteTimer > 0 ? 1.45 : 1) *
              (rp.bkbTimer > 0 ? rp.bkbSpeedBonus || 1 : 1);
            if (mlen > 0) {
              rp.vx +=
                ((mx / mlen) * rp.speed * haste - rp.vx) *
                Math.min(1, dt * 13);
              rp.vy +=
                ((my / mlen) * rp.speed * haste - rp.vy) *
                Math.min(1, dt * 13);
              if (sx === 0 && sy === 0) {
                rp.faceX = mx / mlen;
                rp.faceY = my / mlen;
              }
            } else {
              rp.vx *= Math.pow(0.002, dt);
              rp.vy *= Math.pow(0.002, dt);
            }
            if (sx !== 0 || sy !== 0) {
              const slen = Math.hypot(sx, sy);
              rp.faceX = sx / slen;
              rp.faceY = sy / slen;
            }
            this.moveEntityWithObstacles(
              rp,
              dt,
              rp.flying || rp.isGhost,
              room,
            );
          }

          if (rp._tx !== undefined) {
            const err = Math.hypot(rp._tx - rp.x, rp._ty - rp.y);
            if (err > 100 || rp.rollTimer > 0) {
              const kSnap = rp.rollTimer > 0 ? kOther : 1;
              rp.x += (rp._tx - rp.x) * kSnap;
              rp.y += (rp._ty - rp.y) * kSnap;
            } else if (err > 2) {
              const kPull = 1 - Math.exp(-(mlen > 0 ? 7 : 16) * dt);
              rp.x += (rp._tx - rp.x) * kPull;
              rp.y += (rp._ty - rp.y) * kPull;
            }
          }
        } else {
          lerpEnt(rp);
        }
      }

      if (room) {
        for (const e of room.enemies) lerpEnt(e);
      }

      for (const tr of this.tears) {
        tr.x = clamp(tr.x + (tr.vx || 0) * dt, WALL_X, CANVAS_W - WALL_X);
        tr.y = clamp(tr.y + (tr.vy || 0) * dt, WALL_Y, CANVAS_H - WALL_Y);
      }
      for (const s of this.enemyShots) {
        s.x = clamp(s.x + (s.vx || 0) * dt, WALL_X, CANVAS_W - WALL_X);
        s.y = clamp(s.y + (s.vy || 0) * dt, WALL_Y, CANVAS_H - WALL_Y);
      }
      for (const b of this.bombs) b.fuse = Math.max(0, b.fuse - dt);
      for (const sw of this.shockwaves) {
        sw.life = Math.max(0, sw.life - dt);
        if (sw.maxR && sw.maxLife) {
          sw.r = sw.maxR * (1 - clamp(sw.life / sw.maxLife, 0, 1));
        }
      }
      for (const b of this.beams) b.life = Math.max(0, b.life - dt);
      for (const arc of this.lightningArcs)
        arc.life = Math.max(0, arc.life - dt);
    }

    loadFloor(index) {
      this.floorIndex = index;
      this.inFinalArena = false;
      this.finalEndingId = null;
      if (index >= 1 && Math.random() < 0.78) {
        const mod = FLOOR_MODIFIERS[randInt(0, FLOOR_MODIFIERS.length - 1)];
        this.floorModId = mod.id;
      } else {
        this.floorModId = null;
      }

      const floorNum = index + 1;
      if (floorNum > (trialsProfile.bestFloor || 1)) {
        trialsProfile.bestFloor = floorNum;
        saveTrialsProfile();
      }
      if (floorNum >= 3) unlockFeat("floor_3", this.runUnlocks);
      if (floorNum >= 5) unlockFeat("floor_5", this.runUnlocks);
      if (floorNum >= 8) unlockFeat("floor_8", this.runUnlocks);

      const floor = generateFloor(index, this);
      this.rooms = floor.rooms;
      this.currentRoomKey = floor.startKey;

      const fragile = this.activePacts && this.activePacts.has("fragile");
      const offsets = [
        [0, 0],
        [50, 0],
        [-50, 0],
        [0, 42],
      ];
      this.player.x = CANVAS_W / 2;
      this.player.y = CANVAS_H / 2;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.posHistory = [];
      if (index === 0 || !fragile) {
        this.player.estus = this.player.maxEstus;
      }
      this.player.mantleActive = !!this.player.holyMantle;
      this.reviveGhosts();

      for (const rp of this.remotePlayers) {
        if (!rp.alive) continue;
        const [ox, oy] = offsets[rp.slot % offsets.length];
        rp.isGhost = false;
        rp.hp = rp.maxHp > 0 ? Math.max(2, rp.maxHp) : 0;
        rp.soulHearts = Math.max(rp.soulHearts, rp.maxHp === 0 ? 4 : 0);
        if (index === 0 || !fragile) {
          rp.estus = rp.maxEstus;
        }
        rp.mantleActive = !!rp.holyMantle;
        rp.x = CANVAS_W / 2 + ox;
        rp.y = CANVAS_H / 2 + oy;
        rp.vx = 0;
        rp.vy = 0;
      }

      this.tears = [];
      this.beams = [];
      this.enemyShots = [];
      this.bombs = [];
      this.shockwaves = [];
      this.dyingEnemies = [];
      this.endAnimTimer = 0;
      this.endAnimElapsed = 0;
      this.endAnimKind = null;
      if (this.player) {
        this.player.animState = null;
        this.player.deathFall = 0;
        this.player.drinkTimer = 0;
        this.player.drinkHealed = false;
      }
      for (const rp of this.remotePlayers || []) {
        if (rp) {
          rp.animState = null;
          rp.deathFall = 0;
          rp.drinkTimer = 0;
          rp.drinkHealed = false;
        }
      }
      this.roomTransition = 0.24;
      this.hazards = [];
      this.roomGraceTimer = 0;
      this.timeFreezeTimer = 0;
      this.roomDamageTaken = false;
      const theme = FLOOR_THEMES[index % FLOOR_THEMES.length];
      const suffix =
        index >= FLOOR_THEMES.length
          ? ` (NG+${Math.floor(index / FLOOR_THEMES.length)})`
          : "";
      const mod = this.floorModId
        ? FLOOR_MODIFIERS_BY_ID.get(this.floorModId)
        : null;
      const subText = mod
        ? `${mod.name}: ${mod.desc}`
        : `Этаж ${floorNum} из ${FLOOR_THEMES.length} • Сила врагов: ×${Math.pow(1.36, index).toFixed(1)}`;
      if (typeof music !== "undefined" && music && gameState !== STATE.MENU) {
        music.play(`floor_${index % FLOOR_THEMES.length}`);
      }
      this.showBanner(
        (theme.name + suffix).toUpperCase(),
        subText,
        mod ? mod.color : "#ffd166",
      );
      this.updateHUD();
    }

    enterFinalArena(endingId) {
      this.inFinalArena = true;
      this.finalEndingId = endingId;
      if (typeof music !== "undefined" && music) music.play("final");
      const end = ENDINGS[endingId];
      let totalItems = this.ownedItems.size;
      for (const rp of this.remotePlayers)
        totalItems += rp.ownedItems ? rp.ownedItems.size : 0;

      const arenaRoom = {
        gx: 99,
        gy: 99,
        type: "final",
        visited: true,
        cleared: false,
        secretFound: true,
        doors: { N: null, S: null, E: null, W: null },
        obstacles: [],
        enemies: [
          createFinalBoss(
            endingId,
            this.floorIndex,
            totalItems,
            1 + (this.getAllPlayers().length - 1) * 0.45,
            this.activePacts,
          ),
        ],
        pickups: [],
        pedestals: [],
        decals: [],
        trapdoor: null,
        endingPortals: [],
        rerollMachine: null,
      };
      this.rooms.set("final", arenaRoom);
      this.currentRoomKey = "final";

      const offsets = [
        [0, 0],
        [50, 0],
        [-50, 0],
        [0, -36],
      ];
      this.player.x = CANVAS_W / 2;
      this.player.y = CANVAS_H - 115;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.rollTimer = 0;
      this.player.mantleActive = !!this.player.holyMantle;
      for (const rp of this.remotePlayers) {
        if (!rp.alive) continue;
        const [ox, oy] = offsets[rp.slot % offsets.length];
        rp.x = CANVAS_W / 2 + ox;
        rp.y = CANVAS_H - 115 + oy;
        rp.vx = 0;
        rp.vy = 0;
        rp.rollTimer = 0;
        rp.mantleActive = !!rp.holyMantle;
      }

      this.tears = [];
      this.beams = [];
      this.enemyShots = [];
      this.bombs = [];
      this.shockwaves = [];
      this.dyingEnemies = [];
      this.endAnimTimer = 0;
      this.endAnimElapsed = 0;
      this.endAnimKind = null;
      if (this.player) {
        this.player.animState = null;
        this.player.deathFall = 0;
        this.player.drinkTimer = 0;
        this.player.drinkHealed = false;
      }
      for (const rp of this.remotePlayers || []) {
        if (rp) {
          rp.animState = null;
          rp.deathFall = 0;
          rp.drinkTimer = 0;
          rp.drinkHealed = false;
        }
      }
      this.roomTransition = 0.24;
      this.hazards = [];
      this.roomGraceTimer = 0.5;
      this.timeFreezeTimer = 0;
      this.roomDamageTaken = false;
      this.showBanner(
        end.bossName.toUpperCase(),
        "Финальный босс",
        "#ff4d6d",
      );
      this.updateHUD();
    }

    get currentRoom() {
      return this.rooms.get(this.currentRoomKey);
    }

    getFloorTitle() {
      if (this.inFinalArena) return ENDINGS[this.finalEndingId].bossName;
      const theme = FLOOR_THEMES[this.floorIndex % FLOOR_THEMES.length];
      return (
        theme.name +
        (this.floorIndex >= FLOOR_THEMES.length
          ? ` NG+${Math.floor(this.floorIndex / FLOOR_THEMES.length)}`
          : "")
      );
    }

    showBanner(title, sub = "", color = "#ffd166") {
      const el = document.getElementById("banner");
      const t = document.getElementById("banner-title");
      t.textContent = title;
      t.style.color = color;
      document.getElementById("banner-sub").textContent = sub;
      el.classList.add("show");
      this.bannerTimer = 2.6;
      net.sendBanner(title, sub, color);
    }

    shake(mag, dur) {
      this.shakeMag = Math.max(this.shakeMag, mag);
      this.shakeTimer = Math.max(this.shakeTimer, dur);
      this.camKick = Math.max(this.camKick || 0, clamp(mag / 11, 0, 1.1));
    }

    flashLight(color = "#ffd166", dur = 0.18) {
      this.lightFlashColor = color;
      this.lightFlashTimer = Math.max(this.lightFlashTimer || 0, dur);
    }

    triggerHitstop(sec = 0.028) {
      if (this.netRole !== "none") return;
      this.hitstopTimer = Math.max(this.hitstopTimer || 0, sec);
    }

    spawnParticles(x, y, color, count = 8, speed = 120) {
      const MAX_PARTICLES = 140;
      const roomLeft = MAX_PARTICLES - this.particles.length;
      if (roomLeft < count) {
        const drop = Math.min(this.particles.length, count - roomLeft);
        if (drop > 0) this.particles.splice(0, drop);
      }
      const n = Math.min(count, 28);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (0.35 + Math.random() * 0.85) * speed;
        const life = randRange(0.24, 0.58);
        this.particles.push({
          x,
          y,
          z: randRange(6, 20),
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          vz: randRange(65, 175),
          r: randRange(2.6, 5.8),
          color,
          life,
          maxLife: life,
        });
      }
    }

    addFloatText(x, y, text, color = "#ffd166", tag = null) {
      if (tag) {
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
          if (this.floatingTexts[i].tag === tag) {
            this.floatingTexts.splice(i, 1);
          }
        }
      }
      this.floatingTexts.push({ x, y, text, color, life: 0.95, tag });
      if (this.floatingTexts.length > 16) {
        this.floatingTexts.shift();
      }
    }

    // --- ПРОКАЧКА ДУШ И НАВЫКОВ КАК В DOTA 2 (ЧЕРЕЗ + И КЛАВИШИ 1/2/3 БЕЗ МЕНЮ) ---
    hasUpgradableAbility(actor) {
      if (!actor || !actor.abilities) return false;
      return actor.abilities.some((ab) => ab && ab.level < 3);
    }

    grantLevelPointTo(actor) {
      if (!actor || actor.alive === false) return;
      if (this.hasUpgradableAbility(actor)) {
        actor.skillPoints = (actor.skillPoints || 0) + 1;
      } else {
        // Если все 3 способности уже максимального 3 ур. — автоусиление «Сила Пепла»
        actor.damage += 0.75;
        addSoulHearts(actor, 1);
        actor.mana = actor.maxMana;
        this.addFloatText(actor.x, actor.y - 44, "+СИЛА ПЕПЛА!", "#ffd166");
      }
    }

    gainSouls(amount) {
      const p = this.player;
      p.souls += amount;
      let leveled = false;
      while (p.souls >= p.nextLevelSouls) {
        leveled = true;
        p.souls -= p.nextLevelSouls;
        p.level++;
        p.nextLevelSouls = Math.round(p.nextLevelSouls * 1.85 + 75);
        p.damage += 0.45;
        p.maxStamina += 8;
        p.stamina = p.maxStamina;
        p.maxMana += 10;
        p.mana = p.maxMana;
        sfx.levelUp();
        this.addFloatText(
          p.x,
          p.y - 28,
          `УРОВЕНЬ ${p.level}! (+1 НАВЫК)`,
          "#ffd166",
        );
        this.spawnParticles(p.x, p.y, "#ffd166", 18, 160);
        this.grantLevelPointTo(p);

        for (const rp of this.remotePlayers) {
          if (!rp || !rp.alive) continue;
          rp.damage += 0.45;
          rp.maxStamina += 8;
          rp.stamina = rp.maxStamina;
          rp.maxMana += 10;
          rp.mana = rp.maxMana;
          this.spawnParticles(rp.x, rp.y, "#ffd166", 18, 160);
          this.grantLevelPointTo(rp);
        }
      }
      if (leveled) {
        this.updateHUD();
      }
    }

    handleAbilityKey(slotIdx) {
      const me = this.getLocalPlayer();
      if (!me || me.isGhost) return;
      const slot = (me.abilities || [])[slotIdx];
      if ((me.skillPoints || 0) > 0 && slot && slot.level < 3) {
        this.upgradeAbilitySlot(slotIdx);
        return;
      }
      this.castAbilitySlot(slotIdx);
    }

    handleAbilityButtonClick(slotIdx) {
      const me = this.getLocalPlayer();
      if (!me || me.isGhost) return;
      const slot = (me.abilities || [])[slotIdx];
      if (slot && slot.level === 0 && (me.skillPoints || 0) > 0) {
        this.upgradeAbilitySlot(slotIdx);
        return;
      }
      this.castAbilitySlot(slotIdx);
    }

    upgradeAbilitySlot(slotIdx) {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || (me.skillPoints || 0) <= 0) return;
        const slot = (me.abilities || [])[slotIdx];
        if (!slot || slot.level >= 3) return;
        net.sendAction("upgrade", slotIdx);
        sfx.item();
        return;
      }
      this.upgradeAbilityFor(this.player, slotIdx);
    }

    upgradeAbilityFor(actor, slotIdx) {
      if (!actor || actor.alive === false || actor.isGhost) return;
      if ((actor.skillPoints || 0) <= 0) return;
      const slot = (actor.abilities || [])[slotIdx];
      if (!slot || slot.level >= 3) return;
      const def = ABILITIES_DB[slot.id];
      if (!def) return;

      actor.skillPoints--;
      slot.level = Math.min(3, slot.level + 1);
      slot.cd = 0;
      sfx.item();
      this.spawnParticles(actor.x, actor.y, def.color || "#ffd166", 16, 140);
      this.addFloatText(
        actor.x,
        actor.y - 30,
        `${def.name} → Ур.${slot.level}!`,
        def.color || "#ffd166",
      );
      this.updateHUD();
    }

    tryRoll() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (me && (me.drinkTimer || 0) > 0) return;
        net.queueRoll();
        return;
      }
      if (this.player.isGhost) return;
      const p = this.player;
      if (p.rollTimer > 0 || p.rollCd > 0 || (p.drinkTimer || 0) > 0 || p.stamina < 28) return;
      let { mx: dx, my: dy } = getMoveInput();
      if (dx === 0 && dy === 0) {
        dx = p.faceX ?? 0;
        dy = p.faceY ?? 1;
      }
      const len = Math.hypot(dx, dy) || 1;
      p.rollDx = dx / len;
      p.rollDy = dy / len;
      p.faceX = p.rollDx;
      p.faceY = p.rollDy;
      p.rollTimer = 0.32;
      p.rollCd = 0.48;
      p.invuln = Math.max(p.invuln, 0.38);
      p.stamina -= 28;
      sfx.roll();
      this.spawnParticles(p.x, p.y, "#e8d5b7", 12, 115);
      this.shockwaves.push({
        x: p.x,
        y: p.y,
        r: 8,
        maxR: 46,
        color: "#e8d5b7",
        life: 0.2,
        maxLife: 0.2,
      });
    }

    tryEstus() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || me.estus <= 0 || (me.drinkTimer || 0) > 0 || (me.rollTimer || 0) > 0) return;
        if (me.maxHp > 0 && me.hp >= me.maxHp) return;
        if (me.maxHp === 0 && (me.soulHearts || 0) >= getMaxSoulHearts(me)) return;
        net.sendAction("estus");
        sfx.estus();
        return;
      }
      this.tryEstusFor(this.player);
    }

    tryEstusFor(actor) {
      if (!actor || !actor.alive || actor.isGhost || actor.estus <= 0)
        return;
      if ((actor.drinkTimer || 0) > 0 || (actor.rollTimer || 0) > 0) return;
      if (actor.maxHp > 0 && actor.hp >= actor.maxHp) return;
      if (actor.maxHp === 0 && (actor.soulHearts || 0) >= getMaxSoulHearts(actor)) return;
      // Анимация выпивания Нектара Пепла (0.68с — герой останавливается и пьёт)
      actor.drinkTimer = 0.68;
      actor.drinkHealed = false;
      actor.vx = 0;
      actor.vy = 0;
      actor.brimCharging = false;
      actor.brimCharge = 0;
      sfx.estus();
      this.spawnParticles(actor.x, actor.y, "#ffd166", 10, 85);
    }

    tickDrinkFor(actor, dt) {
      if (!actor || (actor.drinkTimer || 0) <= 0) return false;
      actor.drinkTimer = Math.max(0, actor.drinkTimer - dt);
      actor.vx *= Math.pow(0.0005, dt);
      actor.vy *= Math.pow(0.0005, dt);
      if (Math.random() < dt * 16) {
        this.spawnParticles(actor.x + randRange(-8, 8), actor.y + randRange(-8, 8), "#ffd166", 1, 55);
      }
      if (!actor.drinkHealed && actor.drinkTimer <= 0.22) {
        actor.drinkHealed = true;
        if (actor.estus > 0) {
          actor.estus--;
          if (actor.maxHp > 0) actor.hp = Math.min(actor.maxHp, actor.hp + 4);
          else addSoulHearts(actor, 2);
          this.spawnParticles(actor.x, actor.y, "#ffb703", 20, 140);
          this.shockwaves.push({
            x: actor.x,
            y: actor.y,
            r: 8,
            maxR: 58,
            color: "#ffd166",
            life: 0.3,
            maxLife: 0.3,
          });
          this.addFloatText(actor.x, actor.y - 26, "+НЕКТАР", "#ffd166");
        }
      }
      return true;
    }

    placeBomb() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || (me.drinkTimer || 0) > 0 || this.player.bombs <= 0) return;
        net.sendAction("bomb");
        sfx.bombPlace();
        return;
      }
      this.placeBombFor(this.player);
    }

    placeBombFor(actor) {
      if (!actor || !actor.alive || actor.isGhost || (actor.drinkTimer || 0) > 0) return;
      if (this.player.bombs <= 0) return;
      this.player.bombs--;
      this.bombs.push({ x: actor.x, y: actor.y, fuse: 1.55 });
      sfx.bombPlace();
    }

    castAbilitySlot(slotIdx) {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || (me.drinkTimer || 0) > 0) return;
        const slot = (me.abilities || [])[slotIdx];
        if (!slot || slot.level <= 0 || slot.cd > 0) return;
        const def = ABILITIES_DB[slot.id];
        const reqMana = def ? Math.round(def.mana * (me.manaCostMult || 1)) : 0;
        if (!def || me.mana < reqMana) return;
        net.sendAction("cast", slotIdx);
        return;
      }
      this.castAbilityFor(this.player, slotIdx);
    }

    castAbilityFor(actor, slotIdx) {
      if (!actor || actor.isGhost || actor.alive === false || (actor.drinkTimer || 0) > 0) return;
      const slot = (actor.abilities || [])[slotIdx];
      if (!slot || slot.level <= 0 || slot.cd > 0) return;
      const def = ABILITIES_DB[slot.id];
      const reqMana = def ? Math.round(def.mana * (actor.manaCostMult || 1)) : 0;
      if (!def || actor.mana < reqMana) return;

      const ddMult = actor.ddTimer > 0 ? 2 : 1;
      const lvl = slot.level;
      const room = this.currentRoom;

      // Точное направление способности (исправлен баг faceY || 1 при горизонтальном взгляде!)
      const isMoveDash = slot.id === "mercury_dash" || slot.id === "prism_blink";
      let dirX = Number.isFinite(actor.faceX) ? actor.faceX : 0;
      let dirY = Number.isFinite(actor.faceY) ? actor.faceY : 1;
      if (actor.slot === 0) {
        const mv = getMoveInput();
        const sh = getShootInput();
        if (isMoveDash && (mv.mx !== 0 || mv.my !== 0)) {
          dirX = mv.mx;
          dirY = mv.my;
        } else if (!isMoveDash && (sh.sx !== 0 || sh.sy !== 0)) {
          dirX = sh.sx;
          dirY = sh.sy;
        } else if (isMoveDash && (sh.sx !== 0 || sh.sy !== 0)) {
          dirX = sh.sx;
          dirY = sh.sy;
        }
      } else {
        const inp = net.getInput(actor.slot);
        if (isMoveDash && (inp.mx !== 0 || inp.my !== 0)) {
          dirX = inp.mx;
          dirY = inp.my;
        } else if (!isMoveDash && (inp.sx !== 0 || inp.sy !== 0)) {
          dirX = inp.sx;
          dirY = inp.sy;
        }
      }
      const dLen = Math.hypot(dirX, dirY);
      if (dLen > 0.01) {
        dirX /= dLen;
        dirY /= dLen;
        actor.faceX = dirX;
        actor.faceY = dirY;
      } else {
        dirX = 0;
        dirY = 1;
      }
      const baseA = Math.atan2(dirY, dirX);
      let casted = false;

      const findNearestEnemy = (maxJump = 30) => {
        let best = null,
          bestD = Infinity;
        for (const e of room.enemies) {
          if (!e || e.jumpHeight > maxJump) continue;
          const d = Math.hypot(e.x - actor.x, e.y - actor.y);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        return best;
      };

      const clearShotsInRadius = (cx, cy, rad, col) => {
        let cleared = 0;
        for (let i = this.enemyShots.length - 1; i >= 0; i--) {
          const s = this.enemyShots[i];
          if (Math.hypot(s.x - cx, s.y - cy) < rad) {
            this.spawnParticles(s.x, s.y, col, 3, 70);
            this.enemyShots.splice(i, 1);
            cleared++;
          }
        }
        return cleared;
      };

      // ================= 1. СОЛЬВЕР (АЛХИМИК) =================
      if (slot.id === "acid_flask") {
        const tgt = findNearestEnemy(40);
        const tx = tgt
          ? tgt.x
          : clamp(actor.x + Math.cos(baseA) * 180, WALL_X + 32, CANVAS_W - WALL_X - 32);
        const ty = tgt
          ? tgt.y
          : clamp(actor.y + Math.sin(baseA) * 180, WALL_Y + 32, CANVAS_H - WALL_Y - 32);
        const rad = 110 + (lvl - 1) * 35;
        const dmg = (18 + actor.damage * 3.1) * (1 + (lvl - 1) * 0.45) * ddMult;
        this.shockwaves.push({
          x: tx,
          y: ty,
          r: 12,
          maxR: rad,
          color: "#80ed99",
          life: 0.4,
          maxLife: 0.4,
        });
        this.spawnParticles(tx, ty, "#70e000", 24, 180);
        this.shake(7, 0.2);
        sfx.bombExplode();
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
            e.poisonTimer = 4.2 + lvl * 1.2;
            e.armorBroken = true;
            this.damageEnemy(e, dmg, "#80ed99", false);
          }
        }
        if (lvl >= 3) {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + Math.PI / 4;
            this.tears.push({
              ownerSlot: actor.slot || 0,
              x: tx,
              y: ty,
              vx: Math.cos(a) * 360,
              vy: Math.sin(a) * 360,
              r: 8,
              life: 0.75,
              bounces: 1,
              hitSet: new Set(),
              isSoulSpear: true,
              poison: true,
              armorBreak: true,
              color: "#70e000",
              bonusDmg: dmg * 0.45,
            });
          }
        }
        casted = true;
      } else if (slot.id === "mercury_dash") {
        const sx = actor.x,
          sy = actor.y;
        const dist = 155 + (lvl - 1) * 42;
        const nx = clamp(actor.x + Math.cos(baseA) * dist, WALL_X + actor.r + 4, CANVAS_W - WALL_X - actor.r - 4);
        const ny = clamp(actor.y + Math.sin(baseA) * dist, WALL_Y + actor.r + 4, CANVAS_H - WALL_Y - actor.r - 4);
        this.spawnParticles(sx, sy, "#a8dadc", 16, 130);
        const cloudR = 95 + (lvl - 1) * 28;
        this.shockwaves.push({
          x: sx,
          y: sy,
          r: 10,
          maxR: cloudR,
          color: "#80ed99",
          life: 0.36,
          maxLife: 0.36,
        });
        const dmg = (14 + actor.damage * 2.2) * (1 + (lvl - 1) * 0.4) * ddMult;
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - sx, e.y - sy) < cloudR + e.r) {
            e.poisonTimer = 4.0 + lvl;
            this.damageEnemy(e, dmg, "#80ed99", false);
          }
        }
        actor.x = nx;
        actor.y = ny;
        pushOutOfObstacles(actor, room);
        actor.invuln = Math.max(actor.invuln, lvl >= 3 ? 0.55 : 0.32);
        if (lvl >= 2) actor.hasteTimer = Math.max(actor.hasteTimer, 3.0);
        if (lvl >= 3) {
          clearShotsInRadius(sx, sy, cloudR, "#a8dadc");
          clearShotsInRadius(actor.x, actor.y, 110, "#a8dadc");
        }
        this.spawnParticles(actor.x, actor.y, "#a8dadc", 16, 140);
        sfx.roll();
        casted = true;
      } else if (slot.id === "philosopher_transmute") {
        const rad = 220 + (lvl - 1) * 75;
        const cleared = clearShotsInRadius(actor.x, actor.y, rad, "#ffd166");
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 16,
          maxR: rad,
          color: "#ffd166",
          life: 0.4,
          maxLife: 0.4,
        });
        const dmg = (12 + actor.damage * 1.9) * (1 + (lvl - 1) * 0.5) * ddMult;
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < rad + e.r) {
            this.damageEnemy(e, dmg, "#ffd166", false);
          }
        }
        if (cleared > 0) {
          const gainedCoins = addCoins(this.player, Math.min(3, cleared));
          actor.mana = Math.min(actor.maxMana, actor.mana + cleared * (lvl >= 2 ? 5 : 3));
          this.addFloatText(
            actor.x,
            actor.y - 28,
            gainedCoins > 0 ? `+${gainedCoins}$ ТРАНСМУТАЦИЯ!` : "ТРАНСМУТАЦИЯ!",
            "#ffd166",
          );
          if (lvl >= 3 && cleared >= 4) {
            if (actor.maxHp > 0 && actor.hp < actor.maxHp) actor.hp++;
            else addSoulHearts(actor, 1);
          }
        }
        sfx.coin();
        casted = true;

      // ================= 2. БАСТИОН (СТРАЖ КОЛОКОЛА) =================
      } else if (slot.id === "bell_aegis") {
        actor.bkbTimer = 3.8 + (lvl - 1) * 1.2;
        actor.bkbSpeedBonus = lvl === 1 ? 1.0 : lvl === 2 ? 1.2 : 1.3;
        sfx.bkb();
        this.spawnParticles(actor.x, actor.y, "#e9c46a", 24, 170);
        this.addFloatText(actor.x, actor.y - 26, `НАБАТ Ур.${lvl}!`, "#e9c46a");
        if (lvl >= 3) {
          this.shockwaves.push({
            x: actor.x,
            y: actor.y,
            r: 16,
            maxR: 165,
            color: "#e9c46a",
            life: 0.32,
            maxLife: 0.32,
          });
          for (const e of room.enemies) {
            const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
            if (d < 165 && !e.immobile) {
              e.vx += ((e.x - actor.x) / d) * 310;
              e.vy += ((e.y - actor.y) / d) * 310;
            }
          }
        }
        casted = true;
      } else if (slot.id === "iron_toll") {
        const rad = 195 + (lvl - 1) * 65;
        const dmg = (17 + actor.damage * 2.4) * (1 + (lvl - 1) * 0.45) * ddMult;
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 14,
          maxR: rad,
          color: "#f4a261",
          life: 0.42,
          maxLife: 0.42,
        });
        if (lvl >= 2) clearShotsInRadius(actor.x, actor.y, rad, "#f4a261");
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (!e) continue;
          const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
          if (d < rad + e.r) {
            e.slowTimer = 3.0 + lvl * 0.7;
            if (lvl >= 3) e.armorBroken = true;
            if (!e.immobile) {
              const kb = e.isBoss ? 120 : 340;
              e.vx += ((e.x - actor.x) / d) * kb;
              e.vy += ((e.y - actor.y) / d) * kb;
            }
            this.damageEnemy(e, dmg, "#f4a261", false);
          }
        }
        this.shake(8, 0.22);
        sfx.bombExplode();
        casted = true;
      } else if (slot.id === "bastion_oath") {
        const count = lvl === 1 ? 3 : lvl === 2 ? 5 : 7;
        const dmg = (15 + actor.damage * 2.3) * (1 + (lvl - 1) * 0.25) * ddMult;
        for (let k = 0; k < count; k++) {
          const off = (k - (count - 1) / 2) * 0.17;
          const a = baseA + off;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 16,
            y: actor.y + Math.sin(a) * 16,
            vx: Math.cos(a) * 470,
            vy: Math.sin(a) * 470,
            r: 12,
            life: 1.05,
            bounces: 0,
            hitSet: new Set(),
            isSoulSpear: true,
            piercing: lvl >= 2,
            armorBreak: lvl >= 2,
            knockback: 260,
            color: "#e9c46a",
            bonusDmg: dmg,
          });
        }
        if (lvl >= 3) actor.counterTimer = Math.max(actor.counterTimer, 3.5);
        this.shake(5, 0.14);
        sfx.hit();
        casted = true;

      // ================= 3. ХРОНАР (ЧАСОВЩИК) =================
      } else if (slot.id === "time_snare") {
        const dur = 2.2 + (lvl - 1) * 0.9;
        this.timeFreezeTimer = Math.max(this.timeFreezeTimer, dur);
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 18,
          maxR: 380,
          color: "#72efdd",
          life: 0.45,
          maxLife: 0.45,
        });
        if (lvl >= 2) clearShotsInRadius(actor.x, actor.y, 900, "#72efdd");
        const dmg = lvl >= 3 ? (16 + actor.damage * 2.5) * ddMult : 0;
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (!e) continue;
          e.slowTimer = Math.max(e.slowTimer || 0, dur + 2.0);
          if (dmg > 0) this.damageEnemy(e, dmg, "#72efdd", false);
        }
        this.addFloatText(actor.x, actor.y - 28, `СТАЗИС ${dur.toFixed(1)}с`, "#72efdd");
        sfx.bkb();
        casted = true;
      } else if (slot.id === "pendulum_ray") {
        const angles = lvl >= 3 ? [-0.24, 0, 0.24] : [0];
        for (const off of angles) {
          this.beams.push({
            ownerSlot: actor.slot || 0,
            angle: baseA + off,
            maxLen: 1100,
            width: lvl >= 2 ? 32 : 24,
            life: 0.5 + lvl * 0.08,
            maxLife: 0.5 + lvl * 0.08,
            tickTimer: 0,
            points: null,
          });
        }
        if (lvl >= 2) {
          for (const e of room.enemies) e.armorBroken = true;
        }
        sfx.brimstone();
        this.shake(7, 0.2);
        casted = true;
      } else if (slot.id === "clock_rewind") {
        const sx = actor.x,
          sy = actor.y;
        const hist = actor.posHistory || [];
        let tx, ty;
        if (hist.length > 0) {
          const old = hist[0];
          tx = clamp(old.x, WALL_X + actor.r + 4, CANVAS_W - WALL_X - actor.r - 4);
          ty = clamp(old.y, WALL_Y + actor.r + 4, CANVAS_H - WALL_Y - actor.r - 4);
        } else {
          tx = clamp(actor.x - Math.cos(baseA) * 140, WALL_X + actor.r + 4, CANVAS_W - WALL_X - actor.r - 4);
          ty = clamp(actor.y - Math.sin(baseA) * 140, WALL_Y + actor.r + 4, CANVAS_H - WALL_Y - actor.r - 4);
        }
        const rad = 115 + (lvl - 1) * 35;
        const dmg = (16 + actor.damage * 2.4) * (1 + (lvl - 1) * 0.4) * ddMult;
        this.shockwaves.push({
          x: sx,
          y: sy,
          r: 12,
          maxR: rad,
          color: "#90e0ef",
          life: 0.36,
          maxLife: 0.36,
        });
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - sx, e.y - sy) < rad + e.r) {
            e.slowTimer = 3.0;
            this.damageEnemy(e, dmg, "#90e0ef", false);
          }
        }
        actor.x = tx;
        actor.y = ty;
        pushOutOfObstacles(actor, room);
        actor.stamina = actor.maxStamina;
        if (lvl >= 2) {
          actor.rollCd = 0;
          clearShotsInRadius(actor.x, actor.y, 130, "#90e0ef");
        }
        if (lvl >= 3) {
          actor.invuln = Math.max(actor.invuln, 0.7);
          actor.mana = Math.min(actor.maxMana, actor.mana + 25);
        }
        this.spawnParticles(actor.x, actor.y, "#ffd166", 18, 150);
        this.addFloatText(actor.x, actor.y - 26, "ОТКАТ ВРЕМЕНИ!", "#90e0ef");
        sfx.roll();
        casted = true;

      // ================= 4. ПИРИЯ (СТЕКЛОДУВ ПЕПЛА) =================
      } else if (slot.id === "molten_lance") {
        const angles =
          lvl === 1 ? [0] : lvl === 2 ? [-0.2, 0, 0.2] : [-0.32, -0.16, 0, 0.16, 0.32];
        const dmg = (15 + actor.damage * 2.4) * (1 + (lvl - 1) * 0.3) * ddMult;
        for (const off of angles) {
          const a = baseA + off;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 16,
            y: actor.y + Math.sin(a) * 16,
            vx: Math.cos(a) * 610,
            vy: Math.sin(a) * 610,
            r: 10,
            life: 1.35,
            bounces: 0,
            hitSet: new Set(),
            isSoulSpear: true,
            burn: true,
            forceCrit: lvl >= 3,
            explodeOnEnd: { r: 85, dmg: dmg * 0.7, color: "#ff7b00" },
            color: "#ff7b00",
            bonusDmg: dmg,
          });
        }
        sfx.hit();
        casted = true;
      } else if (slot.id === "cinder_ring") {
        const count = lvl === 1 ? 8 : lvl === 2 ? 12 : 16;
        const dmg = (13 + actor.damage * 2.0) * (1 + (lvl - 1) * 0.3) * ddMult;
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 12,
          maxR: 130 + lvl * 25,
          color: "#ff595e",
          life: 0.34,
          maxLife: 0.34,
        });
        if (lvl >= 2) clearShotsInRadius(actor.x, actor.y, 175, "#ff7b00");
        for (let k = 0; k < count; k++) {
          const a = (Math.PI * 2 * k) / count;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 14,
            y: actor.y + Math.sin(a) * 14,
            vx: Math.cos(a) * 460,
            vy: Math.sin(a) * 460,
            r: 8,
            life: 1.0,
            bounces: lvl >= 3 ? 2 : lvl >= 2 ? 1 : 0,
            hitSet: new Set(),
            burn: true,
            color: "#ff9f1c",
            bonusDmg: dmg,
            useBonusDmg: true,
          });
        }
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < 130 + lvl * 25 + e.r) {
            e.burnTimer = 4.0 + lvl;
          }
        }
        sfx.bombExplode();
        casted = true;
      } else if (slot.id === "kiln_overdrive") {
        const dur = 4.5 + (lvl - 1) * 1.5;
        actor.ddTimer = Math.max(actor.ddTimer, dur);
        if (lvl >= 2) actor.hasteTimer = Math.max(actor.hasteTimer, dur);
        const rad = 140 + lvl * 35;
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 14,
          maxR: rad,
          color: "#ffb703",
          life: 0.36,
          maxLife: 0.36,
        });
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < rad + e.r) {
            e.burnTimer = 4.5;
            if (lvl >= 3) this.damageEnemy(e, (20 + actor.damage * 2.5) * ddMult, "#ffb703", true);
          }
        }
        this.addFloatText(actor.x, actor.y - 28, `ПЕРЕКАЛ ${dur.toFixed(0)}с!`, "#ffb703");
        sfx.bkb();
        casted = true;

      // ================= 5. ВЕРЕСК (ТКАЧ ТЕРНИЙ) =================
      } else if (slot.id === "briar_volley") {
        const count = lvl === 1 ? 5 : lvl === 2 ? 7 : 9;
        const dmg = (10 + actor.damage * 1.9) * (1 + (lvl - 1) * 0.25) * ddMult;
        for (let k = 0; k < count; k++) {
          const off = (k - (count - 1) / 2) * 0.14;
          const a = baseA + off;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 14,
            y: actor.y + Math.sin(a) * 14,
            vx: Math.cos(a) * 510,
            vy: Math.sin(a) * 510,
            r: 8,
            life: 1.05,
            bounces: 0,
            hitSet: new Set(),
            isSoulSpear: lvl >= 2,
            spearHoming: lvl >= 3,
            poison: true,
            armorBreak: lvl >= 3,
            color: "#70e000",
            bonusDmg: dmg,
            useBonusDmg: true,
          });
        }
        sfx.tear();
        casted = true;
      } else if (slot.id === "spore_bloom") {
        if (room.enemies.length === 0) return;
        const sorted = room.enemies
          .slice()
          .sort(
            (a, b) =>
              Math.hypot(a.x - actor.x, a.y - actor.y) -
              Math.hypot(b.x - actor.x, b.y - actor.y),
          );
        const targets = sorted.slice(0, lvl);
        const rad = 105 + (lvl - 1) * 28;
        const dmg = (18 + actor.damage * 2.8) * (1 + (lvl - 1) * 0.4) * ddMult;
        for (const tgt of targets) {
          const tx = tgt.x,
            ty = tgt.y;
          this.shockwaves.push({
            x: tx,
            y: ty,
            r: 10,
            maxR: rad,
            color: "#b5e48c",
            life: 0.4,
            maxLife: 0.4,
          });
          this.spawnParticles(tx, ty, "#70e000", 18, 150);
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const e = room.enemies[i];
            if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
              e.poisonTimer = 5.0 + lvl;
              e.slowTimer = 3.2;
              if (lvl >= 3) e.armorBroken = true;
              this.damageEnemy(e, dmg, "#b5e48c", false);
            }
          }
        }
        sfx.bombExplode();
        casted = true;
      } else if (slot.id === "root_carapace") {
        actor.mantleActive = true;
        actor.regenTimer = Math.max(actor.regenTimer, 5 + (lvl - 1) * 2);
        this.spawnParticles(actor.x, actor.y, "#52b788", 22, 160);
        this.addFloatText(actor.x, actor.y - 26, "ПАНЦИРЬ КОРНЕЙ!", "#80ed99");
        if (lvl >= 3) clearShotsInRadius(actor.x, actor.y, 210, "#52b788");
        if (lvl >= 2) {
          const spikes = lvl >= 3 ? 10 : 6;
          for (let k = 0; k < spikes; k++) {
            const a = (Math.PI * 2 * k) / spikes;
            this.tears.push({
              ownerSlot: actor.slot || 0,
              x: actor.x + Math.cos(a) * 16,
              y: actor.y + Math.sin(a) * 16,
              vx: Math.cos(a) * 440,
              vy: Math.sin(a) * 440,
              r: 8,
              life: 0.9,
              bounces: 0,
              hitSet: new Set(),
              poison: true,
              color: "#52b788",
              bonusDmg: (14 + actor.damage * 2.0) * ddMult,
              useBonusDmg: true,
            });
          }
        }
        sfx.bkb();
        casted = true;

      // ================= 6. МИРАЖ (ЗЕРКАЛЬЩИК) =================
      } else if (slot.id === "prism_blink") {
        const sx = actor.x,
          sy = actor.y;
        const dist = 175 + (lvl - 1) * 45;
        const nx = clamp(actor.x + Math.cos(baseA) * dist, WALL_X + actor.r + 4, CANVAS_W - WALL_X - actor.r - 4);
        const ny = clamp(actor.y + Math.sin(baseA) * dist, WALL_Y + actor.r + 4, CANVAS_H - WALL_Y - actor.r - 4);
        this.shockwaves.push({
          x: sx,
          y: sy,
          r: 10,
          maxR: 95 + lvl * 22,
          color: "#34d399",
          life: 0.3,
          maxLife: 0.3,
        });
        const dmg = (15 + actor.damage * 2.5) * (1 + (lvl - 1) * 0.35) * ddMult;
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - sx, e.y - sy) < 95 + lvl * 22 + e.r) {
            this.damageEnemy(e, dmg, "#34d399", true);
          }
        }
        if (lvl >= 2) {
          const sc = lvl >= 3 ? 6 : 4;
          for (let k = 0; k < sc; k++) {
            const a = (Math.PI * 2 * k) / sc;
            this.tears.push({
              ownerSlot: actor.slot || 0,
              x: sx,
              y: sy,
              vx: Math.cos(a) * 500,
              vy: Math.sin(a) * 500,
              r: 7.5,
              life: 0.9,
              bounces: 1,
              hitSet: new Set(),
              spearHoming: lvl >= 3,
              color: "#6ee7b7",
              bonusDmg: dmg * 0.65,
              useBonusDmg: true,
            });
          }
        }
        actor.x = nx;
        actor.y = ny;
        pushOutOfObstacles(actor, room);
        actor.counterTimer = Math.max(actor.counterTimer, 3.5);
        actor.invuln = Math.max(actor.invuln, lvl >= 3 ? 0.7 : lvl >= 2 ? 0.45 : 0.25);
        this.spawnParticles(actor.x, actor.y, "#6ee7b7", 18, 160);
        sfx.roll();
        casted = true;
      } else if (slot.id === "shard_fan") {
        const count = lvl === 1 ? 6 : lvl === 2 ? 9 : 12;
        const dmg = (11 + actor.damage * 2.0) * (1 + (lvl - 1) * 0.25) * ddMult;
        for (let k = 0; k < count; k++) {
          const off = (k - (count - 1) / 2) * 0.12;
          const a = baseA + off;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 14,
            y: actor.y + Math.sin(a) * 14,
            vx: Math.cos(a) * 580,
            vy: Math.sin(a) * 580,
            r: 7.5,
            life: 1.05,
            bounces: lvl >= 2 ? 2 : 1,
            hitSet: new Set(),
            isSoulSpear: lvl >= 3,
            forceCrit: lvl >= 3,
            color: "#a7f3d0",
            bonusDmg: dmg,
            useBonusDmg: true,
          });
        }
        sfx.crit();
        casted = true;
      } else if (slot.id === "refraction") {
        const dur = 4.5 + (lvl - 1) * 1.5;
        actor.refractTimer = Math.max(actor.refractTimer || 0, dur);
        actor.hasteTimer = Math.max(actor.hasteTimer, dur);
        clearShotsInRadius(actor.x, actor.y, 175 + lvl * 35, "#6ee7b7");
        if (lvl >= 2) {
          actor.counterTimer = Math.max(actor.counterTimer, 4.0);
          for (const e of room.enemies) {
            const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
            if (d < 165 && !e.immobile) {
              e.vx += ((e.x - actor.x) / d) * 260;
              e.vy += ((e.y - actor.y) / d) * 260;
            }
          }
        }
        if (lvl >= 3) {
          actor.stamina = Math.min(actor.maxStamina, actor.stamina + actor.maxStamina * 0.5);
        }
        this.addFloatText(actor.x, actor.y - 26, `ПРЕЛОМЛЕНИЕ ${dur.toFixed(0)}с!`, "#6ee7b7");
        sfx.bkb();
        casted = true;

      // ================= 7. ГРОМОБОЙ (МЕХАНИК ИСКР) =================
      } else if (slot.id === "arc_pylon") {
        if (room.enemies.length === 0) return;
        const maxTargets = lvl === 1 ? 3 : lvl === 2 ? 5 : 7;
        const dmg = (20 + actor.damage * 3.2) * (1 + (lvl - 1) * 0.45) * ddMult;
        let prevX = actor.x,
          prevY = actor.y;
        const hit = new Set();
        for (let step = 0; step < maxTargets; step++) {
          let best = null,
            bestD = Infinity;
          for (const e of room.enemies) {
            if (!e || hit.has(e) || e.jumpHeight > 30) continue;
            const d = Math.hypot(e.x - prevX, e.y - prevY);
            if (d < bestD) {
              bestD = d;
              best = e;
            }
          }
          if (!best) break;
          hit.add(best);
          const bx = best.x,
            by = best.y;
          this.lightningArcs.push({
            x1: prevX,
            y1: prevY,
            x2: bx,
            y2: by,
            color: "#38bdf8",
            width: 4 + lvl,
            life: 0.34,
          });
          if (lvl >= 2) best.slowTimer = Math.max(best.slowTimer || 0, 2.0);
          if (lvl >= 3) best.armorBroken = true;
          this.damageEnemy(best, dmg * (1 - step * 0.08), "#38bdf8", step === 0);
          prevX = bx;
          prevY = by;
        }
        this.shake(7, 0.2);
        sfx.finger();
        casted = true;
      } else if (slot.id === "magnetic_pulse") {
        const tgt = findNearestEnemy(40);
        const cx = tgt ? tgt.x : actor.x + Math.cos(baseA) * 160;
        const cy = tgt ? tgt.y : actor.y + Math.sin(baseA) * 160;
        const rad = 220 + (lvl - 1) * 80;
        const dmg = (17 + actor.damage * 2.5) * (1 + (lvl - 1) * 0.45) * ddMult;
        this.shockwaves.push({
          x: cx,
          y: cy,
          r: 14,
          maxR: rad,
          color: "#60a5fa",
          life: 0.4,
          maxLife: 0.4,
        });
        if (lvl >= 2) clearShotsInRadius(cx, cy, rad, "#60a5fa");
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (!e) continue;
          const dx = cx - e.x,
            dy = cy - e.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < rad + e.r) {
            if (!e.immobile && d > 24) {
              const pull = e.isBoss ? 140 : 380;
              e.vx += (dx / d) * pull;
              e.vy += (dy / d) * pull;
            }
            if (lvl >= 3) e.armorBroken = true;
            this.damageEnemy(e, dmg, "#60a5fa", lvl >= 3);
          }
        }
        sfx.bkb();
        casted = true;
      } else if (slot.id === "overcharge_coil") {
        const count = lvl === 1 ? 4 : lvl === 2 ? 6 : 8;
        const dmg = (14 + actor.damage * 2.2) * (1 + (lvl - 1) * 0.28) * ddMult;
        for (let k = 0; k < count; k++) {
          const a = baseA + (Math.PI * 2 * k) / count;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 18,
            y: actor.y + Math.sin(a) * 18,
            vx: Math.cos(a) * 310,
            vy: Math.sin(a) * 310,
            r: 11,
            life: 1.7,
            bounces: 1,
            hitSet: new Set(),
            isSoulSpear: true,
            spearHoming: lvl >= 2,
            slow: lvl >= 2,
            color: "#7dd3fc",
            bonusDmg: dmg,
          });
        }
        if (lvl >= 3) {
          actor.stamina = Math.min(actor.maxStamina, actor.stamina + actor.maxStamina * 0.4);
        }
        sfx.finger();
        casted = true;

      // ================= 8. АСТРА (ЗВЕЗДОЧЁТ) =================
      } else if (slot.id === "gravity_well") {
        const tgt = findNearestEnemy(40);
        if (!tgt) return;
        const cx = tgt.x,
          cy = tgt.y;
        const rad = 165 + (lvl - 1) * 55;
        const dmg = (20 + actor.damage * 3.0) * (1 + (lvl - 1) * 0.45) * ddMult;
        this.shockwaves.push({
          x: cx,
          y: cy,
          r: 14,
          maxR: rad,
          color: "#c77dff",
          life: 0.42,
          maxLife: 0.42,
        });
        if (lvl >= 2) clearShotsInRadius(cx, cy, rad, "#c77dff");
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (!e) continue;
          const dx = cx - e.x,
            dy = cy - e.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < rad + e.r) {
            if (!e.immobile && d > 18) {
              const pull = e.isBoss ? 120 : 340;
              e.vx += (dx / d) * pull;
              e.vy += (dy / d) * pull;
            }
            if (lvl >= 3) e.armorBroken = true;
            this.damageEnemy(e, dmg, "#c77dff", lvl >= 3);
          }
        }
        this.shake(8, 0.22);
        sfx.bombExplode();
        casted = true;
      } else if (slot.id === "comet_rain") {
        if (room.enemies.length === 0) return;
        const hits = lvl === 1 ? 3 : lvl === 2 ? 5 : 7;
        const rad = 82 + (lvl - 1) * 20;
        const dmg = (15 + actor.damage * 2.4) * (1 + (lvl - 1) * 0.25) * ddMult;
        for (let k = 0; k < hits; k++) {
          if (room.enemies.length === 0) break;
          const tgt = room.enemies[randInt(0, room.enemies.length - 1)];
          const tx = tgt.x + randRange(-18, 18);
          const ty = tgt.y + randRange(-18, 18);
          this.shockwaves.push({
            x: tx,
            y: ty,
            r: 8,
            maxR: rad,
            color: "#f5c451",
            life: 0.34,
            maxLife: 0.34,
          });
          this.spawnParticles(tx, ty, "#f5c451", 12, 140);
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const e = room.enemies[i];
            if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
              if (lvl >= 2) e.burnTimer = 3.5;
              this.damageEnemy(e, dmg, "#f5c451", lvl >= 3);
            }
          }
        }
        this.shake(9, 0.25);
        sfx.bombExplode();
        casted = true;
      } else if (slot.id === "eclipse_nova") {
        const count = lvl === 1 ? 10 : lvl === 2 ? 14 : 18;
        const dmg = (12 + actor.damage * 2.0) * (1 + (lvl - 1) * 0.28) * ddMult;
        clearShotsInRadius(actor.x, actor.y, 260 + lvl * 45, "#e0aaff");
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 14,
          maxR: 210,
          color: "#e0aaff",
          life: 0.38,
          maxLife: 0.38,
        });
        for (let k = 0; k < count; k++) {
          const a = (Math.PI * 2 * k) / count;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 16,
            y: actor.y + Math.sin(a) * 16,
            vx: Math.cos(a) * 440,
            vy: Math.sin(a) * 440,
            r: 8.5,
            life: 1.25,
            bounces: 0,
            hitSet: new Set(),
            isSoulSpear: lvl >= 3,
            spearHoming: true,
            color: "#e0aaff",
            bonusDmg: dmg,
            useBonusDmg: true,
          });
        }
        if (lvl >= 2) actor.hasteTimer = Math.max(actor.hasteTimer, 3.5);
        if (lvl >= 3) actor.mana = Math.min(actor.maxMana, actor.mana + 25);
        sfx.bkb();
        casted = true;
      }

      if (casted) {
        actor.shootAnim = Math.max(actor.shootAnim || 0, 0.16);
        actor.shootHand = -(actor.shootHand || 1);
        actor.mana = Math.max(0, actor.mana - reqMana);
        const lvlCdFactor = 1 - (lvl - 1) * 0.14;
        const tfCd =
          actor.synergies &&
          actor.synergies.has("thunder_fortress") &&
          Math.hypot(actor.vx || 0, actor.vy || 0) < 18
            ? 0.85
            : 1;
        slot.cd = def.cd * lvlCdFactor * (actor.cdMult || 1) * tfCd;
      }
    }

    usePocketItem() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || (me.drinkTimer || 0) > 0 || !me.usableItem) return;
        net.sendAction("usable");
        sfx.item();
        return;
      }
      this.usePocketItemFor(this.player);
    }

    usePocketItemFor(actor) {
      if (!actor || actor.alive === false || actor.isGhost || (actor.drinkTimer || 0) > 0) return;
      if (!actor.usableItem) return;
      const u = actor.usableItem;
      const room = this.currentRoom;
      actor.usableItem = null;

      if (u.id === "reset_seal") {
        for (const ab of actor.abilities || []) if (ab) ab.cd = 0;
        actor.mana = Math.min(actor.maxMana, actor.mana + actor.maxMana * 0.6);
        sfx.item();
        this.spawnParticles(actor.x, actor.y, "#80ed99", 24, 170);
        this.addFloatText(actor.x, actor.y - 26, "ОБНУЛЕНИЕ КД!", "#80ed99");
      } else if (u.id === "ash_grimoire") {
        const bonusSouls = Math.max(25, Math.round(this.player.nextLevelSouls * 0.45));
        this.gainSouls(bonusSouls);
        sfx.item();
        this.spawnParticles(actor.x, actor.y, "#ffd166", 22, 160);
        this.addFloatText(actor.x, actor.y - 26, `+${bonusSouls} ДУШ!`, "#ffd166");
      } else if (u.id === "amber_balm") {
        if (actor.maxHp > 0) actor.hp = Math.min(actor.maxHp, actor.hp + 4);
        else addSoulHearts(actor, 2);
        actor.estus = Math.min(actor.maxEstus, actor.estus + 1);
        sfx.estus();
        this.spawnParticles(actor.x, actor.y, "#80ed99", 20, 150);
        this.addFloatText(actor.x, actor.y - 26, "+ЗДОРОВЬЕ И ФЛЯГА", "#80ed99");
      } else if (u.id === "gold_stamp") {
        const nonBoss = room.enemies.filter((e) => !e.isBoss);
        if (nonBoss.length > 0) {
          const target = nonBoss[0];
          this.spawnParticles(target.x, target.y, "#ffd166", 24, 170);
          this.damageEnemy(target, 9999, "#ffd166", true);
          const cg = addCoins(this.player, 5);
          this.gainSouls(30);
          sfx.coin();
          this.addFloatText(
            actor.x,
            actor.y - 26,
            `ЗОЛОТОЙ ШТАМП! +${cg}$ +30 ДУШ`,
            "#ffd166",
          );
        } else {
          const cg = addCoins(this.player, 4);
          sfx.coin();
          this.addFloatText(actor.x, actor.y - 26, `ЗОЛОТОЙ ШТАМП! +${cg}$`, "#ffd166");
        }
      } else if (u.id === "rift_scroll") {
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 20,
          maxR: 540,
          color: "#c77dff",
          life: 0.45,
          maxLife: 0.45,
        });
        this.enemyShots = [];
        this.shake(10, 0.25);
        sfx.finger();
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          if (room.enemies[i])
            this.damageEnemy(room.enemies[i], 45, "#c77dff", true);
        }
        this.addFloatText(actor.x, actor.y - 26, "ВОЛНА РАЗЛОМА!", "#c77dff");
      } else if (u.id === "prism_ward") {
        actor.invuln = Math.max(actor.invuln, 6.0);
        actor.hasteTimer = Math.max(actor.hasteTimer, 6.0);
        sfx.bkb();
        this.spawnParticles(actor.x, actor.y, "#4cc9f0", 22, 160);
        this.addFloatText(actor.x, actor.y - 26, "ПРИЗМЕННЫЙ БАРЬЕР 6с!", "#4cc9f0");
      } else if (u.id === "stasis_flask") {
        this.enemyShots = [];
        this.timeFreezeTimer = Math.max(this.timeFreezeTimer, 4.0);
        for (const e of room.enemies) e.slowTimer = Math.max(e.slowTimer, 6.0);
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 20,
          maxR: 520,
          color: "#90e0ef",
          life: 0.45,
          maxLife: 0.45,
        });
        sfx.bkb();
        this.addFloatText(actor.x, actor.y - 26, "КОЛБА СТАЗИСА: 4с!", "#90e0ef");
      } else if (u.id === "crimson_chalice") {
        addSoulHearts(actor, 2);
        actor.ddTimer = Math.max(actor.ddTimer, 10.0);
        sfx.item();
        this.spawnParticles(actor.x, actor.y, "#e63946", 20, 150);
        this.addFloatText(actor.x, actor.y - 26, "+1 ДУША И УРОН x2", "#ff4d6d");
      }
      this.updateHUD();
    }

    tryShopReroll(free = false) {
      if (this.netRole === "client") {
        const room = this.currentRoom;
        if (
          (room && room.type === "shop" && room.rerollMachine) ||
          (room && room.altar && room.altar.kind === "challenge" && room.altar.state === "ready")
        ) {
          net.sendAction("reroll");
        }
        return;
      }
      const room = this.currentRoom;
      if (room && room.altar && room.altar.kind === "challenge" && room.altar.state === "ready") {
        this.activateChallengeAltar(room);
        return;
      }
      if (!room || room.type !== "shop" || !room.rerollMachine) return;
      const rm = room.rerollMachine;
      const p = this.player;
      if (!free) {
        if (p.coins < rm.cost) {
          this.addFloatText(
            rm.x,
            rm.y - 16,
            `Нужно ${rm.cost}$`,
            "#ff595e",
          );
          return;
        }
        p.coins -= rm.cost;
      }
      rm.uses++;
      rm.cost += 2;
      populateShopRoom(room, this);
      sfx.item();
      this.spawnParticles(rm.x, rm.y, "#ffd166", 18, 140);
      this.addFloatText(rm.x, rm.y - 20, "ТОВАРЫ ОБНОВЛЕНЫ!", "#ffd166");
      this.updateHUD();
    }

    // --- ОБНОВЛЕНИЕ ---
    update(dt) {
      if (this.netRole === "client") {
        if (this.roomTransition > 0) {
          this.roomTransition = Math.max(0, this.roomTransition - dt);
        }
        if (this.shakeTimer > 0) {
          this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        }
        if (this.camKick > 0) {
          this.camKick = Math.max(0, this.camKick - dt * 5.2);
        }
        if (this.lightFlashTimer > 0) {
          this.lightFlashTimer = Math.max(0, this.lightFlashTimer - dt);
        }
        if (this.bannerTimer > 0) {
          this.bannerTimer -= dt;
          if (this.bannerTimer <= 0)
            document.getElementById("banner").classList.remove("show");
        }
        for (let i = this.particles.length - 1; i >= 0; i--) {
          const pt = this.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= Math.pow(0.14, dt);
          pt.vy *= Math.pow(0.14, dt);
          if (pt.z !== undefined) {
            pt.vz = (pt.vz || 0) - 460 * dt;
            pt.z += pt.vz * dt;
            if (pt.z < 0) {
              pt.z = 0;
              pt.vz = Math.abs(pt.vz) * 0.36;
            }
          }
          pt.life -= dt;
          if (pt.life <= 0) this.particles.splice(i, 1);
        }
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
          const ft = this.floatingTexts[i];
          ft.y -= 34 * dt;
          ft.life -= dt;
          if (ft.life <= 0) this.floatingTexts.splice(i, 1);
        }
        this.interpolateClient(dt);
        net.tickClientInput(dt);
        this.updateHUD();
        return;
      }
      if (this.getLivingPlayers().length === 0) {
        this.showDeath(
          this.player.isGhost
            ? "Напарник вышел — некому воскресить призрака"
            : "Все герои пали в подземелье",
        );
        return;
      }
      const p = this.player;
      const room = this.currentRoom;

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0)
          document.getElementById("banner").classList.remove("show");
      }
      if (this.shakeTimer > 0) this.shakeTimer -= dt;
      if (this.camKick > 0) this.camKick = Math.max(0, this.camKick - dt * 5.2);
      if (this.lightFlashTimer > 0) this.lightFlashTimer = Math.max(0, this.lightFlashTimer - dt);
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        return;
      }
      if (this.roomTransition > 0) this.roomTransition -= dt;
      if (this.roomGraceTimer > 0)
        this.roomGraceTimer = Math.max(0, this.roomGraceTimer - dt);
      if (this.timeFreezeTimer > 0)
        this.timeFreezeTimer = Math.max(0, this.timeFreezeTimer - dt);

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.combo = 0;
          this.comboTimer = 0;
        }
      }
      if (p.shootCd > 0) p.shootCd -= dt;
      if (p.shootAnim > 0) p.shootAnim = Math.max(0, p.shootAnim - dt);
      if (p.invuln > 0) p.invuln -= dt;
      if (p.rollCd > 0) p.rollCd -= dt;
      if (p.counterTimer > 0) p.counterTimer = Math.max(0, p.counterTimer - dt);
      if (p.dodgeProcCd > 0) p.dodgeProcCd = Math.max(0, p.dodgeProcCd - dt);
      if (p.bkbTimer > 0) p.bkbTimer -= dt;
      if (p.refractTimer > 0) p.refractTimer = Math.max(0, p.refractTimer - dt);
      if (p.dynamoBoots && Math.hypot(p.vx, p.vy) > 35) {
        const dStacks = typeof p.dynamoBoots === "number" ? p.dynamoBoots : 1;
        const dRate =
          (p.synergies && p.synergies.has("running_storm") ? 0.9 : 0.45) *
          (1 + (dStacks - 1) * 0.5);
        p.dynamoCharge = Math.min(1, (p.dynamoCharge || 0) + dt * dRate);
      }
      p.posHistTimer = (p.posHistTimer || 0) + dt;
      if (p.posHistTimer >= 0.25) {
        p.posHistTimer = 0;
        if (!p.posHistory) p.posHistory = [];
        p.posHistory.push({ x: p.x, y: p.y });
        if (p.posHistory.length > 10) p.posHistory.shift();
      }
      for (const ab of p.abilities) {
        if (ab && ab.cd > 0) ab.cd = Math.max(0, ab.cd - dt);
      }
      if (p.ddTimer > 0) p.ddTimer -= dt;
      if (p.hasteTimer > 0) p.hasteTimer -= dt;
      if (p.regenTimer > 0) {
        p.regenTimer -= dt;
        p.mana = Math.min(p.maxMana, p.mana + 20 * dt);
        p.stamina = Math.min(p.maxStamina, p.stamina + 30 * dt);
      }

      p.stamina = Math.min(p.maxStamina, p.stamina + p.staminaRegen * dt);
      p.mana = Math.min(p.maxMana, p.mana + p.manaRegen * dt);

      const pDrinking = this.tickDrinkFor(p, dt);
      if (pDrinking) {
        p.vx = 0;
        p.vy = 0;
      } else if (p.rollTimer > 0) {
        p.rollTimer = Math.max(0, p.rollTimer - dt);
        p.vx = p.rollDx * p.speed * 2.15;
        p.vy = p.rollDy * p.speed * 2.15;
        p.faceX = p.rollDx;
        p.faceY = p.rollDy;
        if (Math.random() < dt * 22) {
          this.spawnParticles(p.x, p.y, "#d8c3a5", 1, 55);
        }
      } else {
        const { mx, my } = getMoveInput();
        const mlen = Math.hypot(mx, my);
        const cTierP = this.getComboTier();
        const comboSpdP = cTierP === 3 ? 1.18 : cTierP === 2 ? 1.12 : cTierP === 1 ? 1.06 : 1;
        const haste =
          (p.hasteTimer > 0 ? 1.45 : 1) *
          (p.bkbTimer > 0 ? p.bkbSpeedBonus || 1 : 1) *
          comboSpdP;
        if (mlen > 0) {
          const tx = (mx / mlen) * p.speed * haste;
          const ty = (my / mlen) * p.speed * haste;
          p.vx += (tx - p.vx) * Math.min(1, dt * 13);
          p.vy += (ty - p.vy) * Math.min(1, dt * 13);
          p.faceX = mx / mlen;
          p.faceY = my / mlen;
        } else {
          p.vx *= Math.pow(0.002, dt);
          p.vy *= Math.pow(0.002, dt);
        }
      }

      this.moveEntityWithObstacles(p, dt, p.flying || p.isGhost, room);

      if (
        this.roomGraceTimer <= 0 &&
        !p.isGhost &&
        !p.flying &&
        p.bkbTimer <= 0 &&
        p.rollTimer <= 0
      ) {
        for (const o of room.obstacles) {
          if (
            o.kind === "spikes" &&
            circleRectCollide(p.x, p.y, p.r * 0.7, o.x, o.y, o.w, o.h)
          ) {
            this.hurtPlayer(1, "Напоролся на шипы");
          }
        }
      }

      // Стрельба зарядами или зарядка Термолуча (во время выпивания Нектара и кувырка стрельба на паузе)
      const rawSh = pDrinking || p.rollTimer > 0 ? { sx: 0, sy: 0 } : getShootInput();
      const { sx, sy } = rawSh;
      if (sx !== 0 || sy !== 0) {
        const slen = Math.hypot(sx, sy);
        p.faceX = sx / slen;
        p.faceY = sy / slen;
      }
      if (p.isGhost) {
        if ((sx !== 0 || sy !== 0) && p.shootCd <= 0) {
          const slen = Math.hypot(sx, sy);
          const dx = sx / slen,
            dy = sy / slen;
          p.faceX = dx;
          p.faceY = dy;
          p.shootCd = 0.42;
          this.tears.push({
            x: p.x + dx * 14,
            y: p.y + dy * 14,
            vx: dx * 390 + p.vx * 0.25,
            vy: dy * 390 + p.vy * 0.25,
            r: 6,
            life: 0.85,
            bounces: 0,
            hitSet: new Set(),
            isGhostTear: true,
          });
          sfx.tear();
        }
      } else if (p.brimstone) {
        const chargeTime =
          Math.max(
            0.28,
            ((p.brimstone === "short" ? 0.52 : 0.68) * (p.chargeMult || 1)) / (p.fireRate / 2.6),
          ) * (p.hasteTimer > 0 ? 0.8 : 1);
        if (sx !== 0 || sy !== 0) {
          const slen = Math.hypot(sx, sy);
          p.brimDirX = sx / slen;
          p.brimDirY = sy / slen;
          p.faceX = p.brimDirX;
          p.faceY = p.brimDirY;
          p.brimCharging = true;
          p.brimCharge = Math.min(1, p.brimCharge + dt / chargeTime);
        } else if (p.brimCharging) {
          if (p.brimCharge >= 0.88) {
            this.fireBrimstone(p.brimDirX, p.brimDirY);
          }
          p.brimCharging = false;
          p.brimCharge = 0;
        }
      } else {
        if (p.flywheel) {
          if (sx !== 0 || sy !== 0) {
            p.flywheelSpin = Math.min(1, (p.flywheelSpin || 0) + dt * 0.48);
          } else {
            p.flywheelSpin = Math.max(0, (p.flywheelSpin || 0) - dt * 0.75);
          }
        }
        if ((sx !== 0 || sy !== 0) && p.shootCd <= 0) {
          const slen = Math.hypot(sx, sy);
          const dx = sx / slen,
            dy = sy / slen;
          p.faceX = dx;
          p.faceY = dy;
          const cTierPf = this.getComboTier();
          const comboFrP = cTierPf === 3 ? 1.26 : cTierPf === 2 ? 1.18 : cTierPf === 1 ? 1.1 : 1;
          const anchorFrP = p.anchorStance && Math.hypot(p.vx, p.vy) < 18 ? 1.35 : 1;
          const flyFrP = p.flywheel ? 1 + (p.flywheelSpin || 0) * 0.65 : 1;
          p.shootCd =
            (1 / (p.fireRate * comboFrP * anchorFrP * flyFrP)) *
            (p.hasteTimer > 0 ? 0.8 : 1);
          p.shootAnim = 0.16;
          p.shootHand = -(p.shootHand || 1);
          const baseA = Math.atan2(dy, dx);
          const angles = getShotAngles(p.multiShot);
          const sizeMult =
            p.synergies && p.synergies.has("ash_titan") ? 1.4 : 1;
          const shortR = p.shortRange && !(p.synergies && p.synergies.has("prism_volley"));
          const tLife = p.boomerang ? 1.25 : shortR ? 0.48 : 0.95;
          const dynamoReady = p.dynamoBoots && (p.dynamoCharge || 0) >= 0.98;
          if (dynamoReady) p.dynamoCharge = 0;
          for (const off of angles) {
            const a = baseA + off;
            this.tears.push({
              x: p.x + Math.cos(a) * 14,
              y: p.y + Math.sin(a) * 14,
              vx: Math.cos(a) * p.tearSpeed + p.vx * 0.28,
              vy: Math.sin(a) * p.tearSpeed + p.vy * 0.28,
              r: p.tearSize * sizeMult,
              baseR: p.tearSize * sizeMult,
              life: tLife,
              maxLife: tLife,
              bounces: p.glueRicochet ? 3 : p.bouncing ? 2 : 0,
              glueBounce: !!p.glueRicochet,
              boomerang: !!p.boomerang,
              boomReturned: false,
              forceCrit: dynamoReady,
              color: dynamoReady ? "#38bdf8" : p.glueRicochet ? "#f4a261" : null,
              hitSet: new Set(),
            });
          }
          this.spawnParticles(
            p.x + Math.cos(baseA) * 16,
            p.y + Math.sin(baseA) * 16,
            dynamoReady ? "#38bdf8" : p.pyro ? "#ff9f1c" : p.poison ? "#80ed99" : "#a8e0ff",
            3,
            75,
          );
          sfx.tear();
        }
      }

      this.updateOrbitals(dt, room);
      this.updateTears(dt, room);
      this.updateBeams(dt, room);
      this.updateEnemyShots(dt, room);
      this.updateHazards(dt, room);
      this.updateBombs(dt, room);
      this.updateEnemies(dt, room);
      this.updatePickupsAndPortals(dt, room);
      this.checkDoors(room);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.14, dt);
        pt.vy *= Math.pow(0.14, dt);
        if (pt.z !== undefined) {
          pt.vz = (pt.vz || 0) - 460 * dt;
          pt.z += pt.vz * dt;
          if (pt.z < 0) {
            pt.z = 0;
            pt.vz = Math.abs(pt.vz) * 0.36;
          }
        }
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
        this.lightningArcs[i].life -= dt;
        if (this.lightningArcs[i].life <= 0)
          this.lightningArcs.splice(i, 1);
      }
      for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
        const de = this.dyingEnemies[i];
        de.life -= dt;
        de.hitFlash = Math.max(0, (de.life / Math.max(0.05, de.maxLife)) * 0.1);
        if (de.life <= 0) this.dyingEnemies.splice(i, 1);
      }
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.life -= dt;
        sw.r = sw.maxR * (1 - clamp(sw.life / sw.maxLife, 0, 1));
        if (sw.life <= 0) this.shockwaves.splice(i, 1);
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 34 * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }

      if (this.netRole === "host") {
        this.updateRemotePlayers(dt, room);
        net.tickHostState(this, dt);
      }
      this.updateHUD();
    }

    moveEntityWithObstacles(ent, dt, canFly, room) {
      const tryMove = (nx, ny) => {
        const cx = clamp(nx, WALL_X + ent.r, CANVAS_W - WALL_X - ent.r);
        const cy = clamp(ny, WALL_Y + ent.r, CANVAS_H - WALL_Y - ent.r);
        if (!canFly) {
          for (const o of room.obstacles) {
            if (
              (o.kind === "rock" || o.kind === "pit" || o.kind === "barrel") &&
              circleRectCollide(cx, cy, ent.r, o.x, o.y, o.w, o.h)
            ) {
              return false;
            }
          }
        }
        ent.x = cx;
        ent.y = cy;
        return true;
      };
      if (!tryMove(ent.x + ent.vx * dt, ent.y)) ent.vx = 0;
      if (!tryMove(ent.x, ent.y + ent.vy * dt)) ent.vy = 0;
    }

    // --- ХЕЛПЕРЫ УРОНА, СИНЕРГИЙ, ОРБИТАЛЕЙ И ЭФФЕКТОВ ПРЕДМЕТОВ ---
    getComboTier() {
      const c = this.combo || 0;
      if (c >= 10) return 3;
      if (c >= 6) return 2;
      if (c >= 3) return 1;
      return 0;
    }

    getEffectiveDamage(actor) {
      if (!actor) return 3.6;
      let dmg = actor.damage;
      if (actor.bloodOath && (actor.hp || 0) + (actor.soulHearts || 0) <= 4) {
        dmg += 3.0;
      }
      if (actor.coinDamage) {
        const coins = this.player ? this.player.coins || 0 : 0;
        dmg += Math.min(5.6, coins * 0.16);
      }
      if (
        actor.shrinkDmgPenalty &&
        !(actor.synergies && actor.synergies.has("running_storm"))
      ) {
        dmg *= 0.78;
      }
      if (actor.anchorStance && Math.hypot(actor.vx || 0, actor.vy || 0) < 18) {
        dmg *= 1.55;
      }
      if (
        actor.manaOvercharge &&
        (actor.maxMana || 100) > 0 &&
        (actor.mana || 0) / (actor.maxMana || 100) >= 0.7
      ) {
        dmg *= 1.45;
      }
      if (actor.synergies) {
        if (actor.synergies.has("barrage_calib")) dmg *= 1.4;
        if (actor.synergies.has("ash_titan")) dmg *= 1.25;
        if (actor.synergies.has("prism_volley")) dmg *= 1.25;
      }
      if (this.floorModId === "dark_pact") dmg *= 1.2;
      const tier = this.getComboTier();
      if (tier === 1) dmg *= 1.08;
      else if (tier === 2) dmg *= 1.18;
      else if (tier === 3) dmg *= 1.32;
      return dmg;
    }

    explodeBarrel(bx, by, room) {
      const R = 115;
      const dmg = 38 + this.floorIndex * 14;
      sfx.bombExplode();
      this.shake(10, 0.25);
      this.shockwaves.push({
        x: bx,
        y: by,
        r: 14,
        maxR: R,
        color: "#ff7b00",
        life: 0.34,
        maxLife: 0.34,
      });
      this.spawnParticles(bx, by, "#ff7b00", 26, 220);
      this.spawnParticles(bx, by, "#ffd166", 14, 150);
      room.decals.push({
        x: bx,
        y: by,
        r: 32,
        color: "#1b0c0c",
        alpha: 0.5,
      });

      // Ломаем соседние камни и цепно детонируем другие бочки
      const chain = [];
      for (let i = room.obstacles.length - 1; i >= 0; i--) {
        const o = room.obstacles[i];
        if (!o || !circleRectCollide(bx, by, R, o.x, o.y, o.w, o.h)) continue;
        if (o.kind === "rock") {
          room.obstacles.splice(i, 1);
        } else if (o.kind === "barrel") {
          room.obstacles.splice(i, 1);
          chain.push({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
        }
      }

      // Может вскрыть секретную стену, если стоит рядом
      const doorPositions = {
        N: { x: CANVAS_W / 2, y: WALL_Y },
        S: { x: CANVAS_W / 2, y: CANVAS_H - WALL_Y },
        W: { x: WALL_X, y: CANVAS_H / 2 },
        E: { x: CANVAS_W - WALL_X, y: CANVAS_H / 2 },
      };
      for (const dir of ["N", "S", "E", "W"]) {
        const d = room.doors[dir];
        if (d && d.secret && !d.opened) {
          const dp = doorPositions[dir];
          if (Math.hypot(bx - dp.x, by - dp.y) < R + 35) {
            d.opened = true;
            const target = this.rooms.get(d.targetKey);
            if (target) {
              target.secretFound = true;
              const opp = { N: "S", S: "N", E: "W", W: "E" }[dir];
              if (target.doors[opp]) target.doors[opp].opened = true;
            }
            this.secretsFound++; trialsProfile.totalSecrets = (trialsProfile.totalSecrets || 0) + 1; if (trialsProfile.totalSecrets >= 5) unlockFeat("secrets_5", this.runUnlocks); saveTrialsProfile();
            sfx.secret();
            this.showBanner("СЕКРЕТНАЯ КОМНАТА", "Бочка пробила тайный проход!", "#c77dff");
          }
        }
      }

      const barrelEnemies = room.enemies.slice();
      for (let i = barrelEnemies.length - 1; i >= 0; i--) {
        const e = barrelEnemies[i];
        if (e && e.hp > 0 && Math.hypot(e.x - bx, e.y - by) < R + e.r) {
          e.burnTimer = Math.max(e.burnTimer || 0, 3.5);
          this.damageEnemy(e, dmg, "#ff7b00", true);
        }
      }

      for (const cPos of chain) {
        this.explodeBarrel(cPos.x, cPos.y, room);
      }
    }

    activateChallengeAltar(room) {
      if (!room || !room.altar || room.altar.kind !== "challenge" || room.altar.state !== "ready") {
        return;
      }
      room.altar.state = "active";
      room.altar.holdTimer = 0;
      room.cleared = false;
      this.roomDamageTaken = false;
      sfx.doorClose();
      this.shake(9, 0.28);
      this.shockwaves.push({
        x: room.altar.x,
        y: room.altar.y,
        r: 18,
        maxR: 260,
        color: "#ff6b35",
        life: 0.42,
        maxLife: 0.42,
      });
      this.showBanner(
        "ИСПЫТАНИЕ ПЕПЛА!",
        "Одолей волну чемпионов ради редкой награды",
        "#ff6b35",
      );

      const coopMult = 1 + (this.getAllPlayers().length - 1) * 0.45;
      const pool = ["gaper", "spitter", "hopper", "hollow", "cultist", "bomber"];
      const corners = [
        [WALL_X + 95, WALL_Y + 85],
        [CANVAS_W - WALL_X - 95, WALL_Y + 85],
        [WALL_X + 95, CANVAS_H - WALL_Y - 85],
        [CANVAS_W - WALL_X - 95, CANVAS_H - WALL_Y - 85],
      ];
      const waveCount = this.floorIndex >= 1 ? 4 : 3;
      const champTypes = ["crimson", "swift", "armored"];
      for (let k = 0; k < waveCount; k++) {
        const [ex, ey] = corners[k % corners.length];
        const e = createEnemy(
          pool[randInt(0, pool.length - 1)],
          ex,
          ey,
          this.floorIndex,
          coopMult,
          false,
        );
        const ch = champTypes[k % champTypes.length];
        e.champion = ch;
        if (ch === "crimson") {
          e.hp = e.maxHp = Math.round(e.maxHp * 1.45);
          e.r = Math.round(e.r * 1.12);
          e.name = `${e.name} [Алый]`;
        } else if (ch === "swift") {
          e.hp = e.maxHp = Math.round(e.maxHp * 1.15);
          e.speed *= 1.28;
          e.name = `${e.name} [Быстрый]`;
        } else {
          e.hp = e.maxHp = Math.round(e.maxHp * 1.65);
          e.name = `${e.name} [Броня]`;
        }
        e.souls = Math.round(e.souls * 1.6);
        room.enemies.push(e);
        this.spawnParticles(ex, ey, "#ff6b35", 14, 130);
      }
      this.roomGraceTimer = 0.5;
    }

    triggerChainLightning(sourceEnemy, owner, baseDmg, room, isBeam = false) {
      if (!owner || !owner.lightning || !sourceEnemy || !room) return;
      const hasStorm =
        owner.synergies && owner.synergies.has("storm_beam");
      const chance = isBeam
        ? hasStorm
          ? 0.5
          : 0.25
        : hasStorm
          ? 0.65
          : 0.32;
      if (Math.random() >= chance) return;

      const maxJumps = hasStorm ? 3 : 1;
      const visited = new Set([sourceEnemy]);
      let cur = sourceEnemy;
      for (let step = 0; step < maxJumps; step++) {
        let nextTarget = null,
          bestD = 205;
        for (const other of room.enemies) {
          if (!other || visited.has(other) || other.hp <= 0) continue;
          const d = Math.hypot(other.x - cur.x, other.y - cur.y);
          if (d < bestD) {
            bestD = d;
            nextTarget = other;
          }
        }
        if (!nextTarget) break;
        visited.add(nextTarget);
        const jumpDmg = baseDmg * (isBeam ? 0.65 : 0.9);
        this.damageEnemy(nextTarget, jumpDmg, "#4cc9f0", false);
        this.lightningArcs.push({
          x1: cur.x,
          y1: cur.y,
          x2: nextTarget.x,
          y2: nextTarget.y,
          color: hasStorm ? "#72efdd" : "#4cc9f0",
          width: hasStorm ? 3.2 : 2.5,
          life: 0.22,
        });
        cur = nextTarget;
      }
    }

    triggerThermalShock(e, owner, baseDmg, room) {
      if (
        !e ||
        !owner ||
        !owner.synergies ||
        !owner.synergies.has("thermal_shock")
      )
        return;
      if ((e._shockCd || 0) > 0) return;
      if (e.burnTimer <= 0 && e.slowTimer <= 0) return;
      e._shockCd = 0.35;
      const rad = 110;
      const blastDmg = baseDmg * 0.65;
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: 12,
        maxR: rad,
        color: "#72efdd",
        life: 0.28,
        maxLife: 0.28,
      });
      this.spawnParticles(e.x, e.y, "#caf0f8", 12, 130);
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const other = room.enemies[i];
        if (other && Math.hypot(other.x - e.x, other.y - e.y) < rad + other.r) {
          this.damageEnemy(other, blastDmg, "#72efdd", false);
        }
      }
    }

    triggerExplosiveImpact(x, y, owner, baseDmg, room, allowCluster = true) {
      const hasCluster =
        owner.synergies && owner.synergies.has("cluster_salvo");
      const rad = hasCluster ? 110 : 80;
      this.shockwaves.push({
        x,
        y,
        r: 10,
        maxR: rad,
        color: "#9ef01a",
        life: 0.28,
        maxLife: 0.28,
      });
      this.spawnParticles(x, y, "#80b918", 14, 150);
      sfx.hit();
      for (let j = room.enemies.length - 1; j >= 0; j--) {
        const other = room.enemies[j];
        if (
          other &&
          other.jumpHeight <= 22 &&
          Math.hypot(other.x - x, other.y - y) < rad + other.r
        ) {
          this.damageEnemy(other, baseDmg * 0.72, "#9ef01a", false);
        }
      }
      if (allowCluster && hasCluster) {
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * Math.PI * 2;
          this.tears.push({
            ownerSlot: owner.slot || 0,
            x,
            y,
            vx: Math.cos(a) * 320,
            vy: Math.sin(a) * 320,
            r: 5,
            baseR: 5,
            life: 0.38,
            maxLife: 0.38,
            bounces: 0,
            hitSet: new Set(),
            isSplit: true,
            dmgMult: 0.5,
          });
        }
      }
    }

    triggerSplitTears(t, shooter, hitEnemy = null) {
      if (!shooter || !shooter.splitShot || t.isSplit || t.isSoulSpear || t.isGhostTear)
        return;
      const baseA = Math.atan2(t.vy, t.vx);
      const spd = Math.max(260, Math.hypot(t.vx, t.vy) * 0.85);
      for (const off of [-Math.PI / 2, Math.PI / 2]) {
        const a = baseA + off;
        const hs = new Set();
        if (hitEnemy) hs.add(hitEnemy);
        this.tears.push({
          ownerSlot: t.ownerSlot || 0,
          x: t.x + Math.cos(a) * 8,
          y: t.y + Math.sin(a) * 8,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: Math.max(4, t.r * 0.65),
          baseR: Math.max(4, t.r * 0.65),
          life: 0.48,
          maxLife: 0.48,
          bounces: 0,
          hitSet: hs,
          isSplit: true,
          dmgMult: 0.55,
        });
      }
    }

    triggerFrostNova(actor, room) {
      if (!actor || !room) return;
      const rad = 180;
      this.shockwaves.push({
        x: actor.x,
        y: actor.y,
        r: 14,
        maxR: rad,
        color: "#72efdd",
        life: 0.38,
        maxLife: 0.38,
      });
      this.spawnParticles(actor.x, actor.y, "#72efdd", 18, 160);
      for (let i = this.enemyShots.length - 1; i >= 0; i--) {
        const s = this.enemyShots[i];
        if (!s) continue;
        if (Math.hypot(s.x - actor.x, s.y - actor.y) < rad) {
          this.spawnParticles(s.x, s.y, "#72efdd", 3, 60);
          this.enemyShots.splice(i, 1);
        }
      }
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < rad + e.r) {
          e.slowTimer = Math.max(e.slowTimer, 3.6);
          this.damageEnemy(e, 10 + this.getEffectiveDamage(actor) * 1.4, "#72efdd", false);
        }
      }
    }

    updateOrbitals(dt, room) {
      for (const pl of this.getLivingPlayers()) {
        const baseOrbs = pl.orbitals || 0;
        if (baseOrbs <= 0) continue;
        const hasBladeRing = pl.synergies && pl.synergies.has("blade_ring");
        const count = hasBladeRing ? baseOrbs * 2 : baseOrbs;
        const rotSpd = hasBladeRing ? 5.6 : 3.7;
        pl.orbitAngle = ((pl.orbitAngle || 0) + dt * rotSpd) % (Math.PI * 2);

        const orbR = 46;
        const bladeDmg = this.getEffectiveDamage(pl) * (hasBladeRing ? 1.35 : 1.0);
        for (let k = 0; k < count; k++) {
          const a = pl.orbitAngle + (k * Math.PI * 2) / count;
          const bx = pl.x + Math.cos(a) * orbR;
          const by = pl.y + Math.sin(a) * orbR;

          // Сбиваем вражеские снаряды
          for (let i = this.enemyShots.length - 1; i >= 0; i--) {
            const s = this.enemyShots[i];
            if (!s) continue;
            if (Math.hypot(s.x - bx, s.y - by) < s.r + 14) {
              this.spawnParticles(s.x, s.y, "#e5e5e5", 4, 70);
              this.enemyShots.splice(i, 1);
            }
          }

          // Рубим врагов
          for (let j = room.enemies.length - 1; j >= 0; j--) {
            const e = room.enemies[j];
            if (!e || e.jumpHeight > 22) continue;
            if (
              (e._orbCd || 0) <= 0 &&
              Math.hypot(e.x - bx, e.y - by) < e.r + 14
            ) {
              e._orbCd = 0.28;
              this.damageEnemy(e, bladeDmg, "#e5e5e5", false);
            }
          }
        }
      }
    }

    // --- BRIMSTONE (С ПОДДЕРЖКОЙ ИСКРИВЛЯЮЩЕЙСЯ АВТОНАВОДКИ И РИКОШЕТА) ---
    fireBrimstone(dx, dy) {
      const p = this.player;
      const angles = getShotAngles(p.multiShot);
      const baseAngle = Math.atan2(dy, dx);
      const isFull = p.brimstone === "full";
      const sizeMult =
        p.synergies && p.synergies.has("ash_titan") ? 1.4 : 1;
      const maxLen = isFull ? 1100 : 220;
      const width = (isFull ? 28 : 22) * sizeMult;
      const duration = isFull ? 0.56 : 0.44;
      for (const off of angles) {
        this.beams.push({
          angle: baseAngle + off,
          maxLen,
          width,
          life: duration,
          maxLife: duration,
          tickTimer: 0,
          points: null,
        });
      }
      p.shootAnim = 0.22;
      sfx.brimstone();
      this.shake(isFull ? 7 : 4, 0.2);
    }

    getBeamEnd(originX, originY, angle, maxLen) {
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      let dist = maxLen;
      let hitWall = null;
      if (dx > 0.0001) {
        const d = (CANVAS_W - WALL_X - originX) / dx;
        if (d < dist) {
          dist = d;
          hitWall = "X";
        }
      } else if (dx < -0.0001) {
        const d = (WALL_X - originX) / dx;
        if (d < dist) {
          dist = d;
          hitWall = "X";
        }
      }
      if (dy > 0.0001) {
        const d = (CANVAS_H - WALL_Y - originY) / dy;
        if (d < dist) {
          dist = d;
          hitWall = "Y";
        }
      } else if (dy < -0.0001) {
        const d = (WALL_Y - originY) / dy;
        if (d < dist) {
          dist = d;
          hitWall = "Y";
        }
      }
      dist = Math.max(12, dist);
      return {
        x: originX + dx * dist,
        y: originY + dy * dist,
        dist,
        hitWall,
      };
    }

    computeBrimstonePath(
      ox,
      oy,
      angle,
      maxLen,
      homing,
      room,
      ricochet = false,
    ) {
      if (!homing || !room || room.enemies.length === 0) {
        const end = this.getBeamEnd(ox, oy, angle, maxLen);
        const pts = [
          { x: ox, y: oy },
          { x: end.x, y: end.y },
        ];
        if (ricochet && end.hitWall && maxLen - end.dist > 45) {
          let curX = end.x,
            curY = end.y,
            curA = angle,
            rem = (maxLen - end.dist) * 0.78,
            hitW = end.hitWall;
          for (let bnc = 0; bnc < 2 && hitW && rem > 45; bnc++) {
            curA = hitW === "X" ? Math.PI - curA : -curA;
            const nxt = this.getBeamEnd(
              curX + Math.cos(curA) * 4,
              curY + Math.sin(curA) * 4,
              curA,
              rem,
            );
            pts.push({ x: nxt.x, y: nxt.y });
            curX = nxt.x;
            curY = nxt.y;
            hitW = nxt.hitWall;
            rem = (rem - nxt.dist) * 0.72;
          }
        }
        return pts;
      }
      const pts = [{ x: ox, y: oy }];
      let cx = ox,
        cy = oy,
        dirA = angle;
      const step = 22;
      let traveled = 0;
      let bounced = false;

      while (traveled < maxLen) {
        let target = null,
          bestD = 260;
        for (const e of room.enemies) {
          if (e.jumpHeight > 22) continue;
          const d = Math.hypot(e.x - cx, e.y - cy);
          if (d < bestD) {
            bestD = d;
            target = e;
          }
        }
        if (target) {
          const desA = Math.atan2(target.y - cy, target.x - cx);
          let diff = desA - dirA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          dirA += clamp(diff, -0.34, 0.34);
        }
        const nx = cx + Math.cos(dirA) * step;
        const ny = cy + Math.sin(dirA) * step;
        const hitX = nx <= WALL_X || nx >= CANVAS_W - WALL_X;
        const hitY = ny <= WALL_Y || ny >= CANVAS_H - WALL_Y;
        if (hitX || hitY) {
          cx = clamp(nx, WALL_X, CANVAS_W - WALL_X);
          cy = clamp(ny, WALL_Y, CANVAS_H - WALL_Y);
          pts.push({ x: cx, y: cy });
          if (ricochet && !bounced && maxLen - traveled > 60) {
            bounced = true;
            dirA = hitX ? Math.PI - dirA : -dirA;
            traveled += step;
            continue;
          }
          break;
        }
        cx = nx;
        cy = ny;
        traveled += step;
        pts.push({ x: cx, y: cy });
      }
      return pts;
    }

    updateBeams(dt, room) {
      const p = this.player;
      const bSnap = this.beams.slice();
      for (let i = bSnap.length - 1; i >= 0; i--) {
        const b = bSnap[i];
        if (!b || !this.beams.includes(b)) continue;
        b.life -= dt;
        b.tickTimer -= dt;

        const owner = this.getPlayerBySlot(b.ownerSlot) || p;
        const ox = owner.x + Math.cos(b.angle) * 14;
        const oy = owner.y + Math.sin(b.angle) * 14;
        const canRicochet =
          owner.synergies && owner.synergies.has("amber_prism");
        const pts = this.computeBrimstonePath(
          ox,
          oy,
          b.angle,
          b.maxLen,
          owner.homing,
          room,
          canRicochet,
        );
        b.points = pts;
        const end = pts[pts.length - 1];

        if (Math.random() < dt * 28) {
          const col = owner.homing
            ? "#c77dff"
            : owner.skadi
              ? "#72efdd"
              : owner.pyro
                ? "#ff7b00"
                : "#ff2a5f";
          this.spawnParticles(end.x, end.y, col, 2, 110);
        }

        if (b.tickTimer <= 0) {
          b.tickTimer = 0.075;
          const hitRadius = b.width * 0.55;
          const ddMult = owner.ddTimer > 0 ? 2 : 1;
          const effDmg = this.getEffectiveDamage(owner);
          const critMult =
            (owner.synergies && owner.synergies.has("crimson_reaper")
              ? 3.2
              : 2.5) + (owner.critBonusMult || 0);
          const comboTierB = this.getComboTier();
          const comboCritB = comboTierB === 3 ? 0.14 : comboTierB === 2 ? 0.06 : 0;
          // Термолуч также подрывает бочки Пепла (безопасный обход через снимок)
          const obsSnap = room.obstacles.slice();
          for (let oi = obsSnap.length - 1; oi >= 0; oi--) {
            const o = obsSnap[oi];
            if (!o || o.kind !== "barrel") continue;
            if (room.obstacles.indexOf(o) === -1) continue;
            const bcx = o.x + o.w / 2, bcy = o.y + o.h / 2;
            let hitB = false;
            for (let s = 0; s < pts.length - 1; s++) {
              const ax = pts[s].x, ay = pts[s].y;
              const segX = pts[s + 1].x - ax, segY = pts[s + 1].y - ay;
              const segLenSq = segX * segX + segY * segY || 1;
              const t = clamp(((bcx - ax) * segX + (bcy - ay) * segY) / segLenSq, 0, 1);
              if (Math.hypot(bcx - (ax + segX * t), bcy - (ay + segY * t)) < 24 + hitRadius) {
                hitB = true;
                break;
              }
            }
            if (hitB) {
              const idxNow = room.obstacles.indexOf(o);
              if (idxNow !== -1) room.obstacles.splice(idxNow, 1);
              this.explodeBarrel(bcx, bcy, room);
            }
          }
          for (let j = room.enemies.length - 1; j >= 0; j--) {
            const e = room.enemies[j];
            if (!e || e.jumpHeight > 22) continue;
            let hit = false;
            for (let s = 0; s < pts.length - 1; s++) {
              const ax = pts[s].x,
                ay = pts[s].y;
              const segX = pts[s + 1].x - ax,
                segY = pts[s + 1].y - ay;
              const segLenSq = segX * segX + segY * segY || 1;
              const t = clamp(
                ((e.x - ax) * segX + (e.y - ay) * segY) / segLenSq,
                0,
                1,
              );
              if (
                Math.hypot(e.x - (ax + segX * t), e.y - (ay + segY * t)) <
                e.r + hitRadius
              ) {
                hit = true;
                break;
              }
            }
            if (hit) {
              let dmg = effDmg * 0.42 * ddMult;
              let isCrit = false;
              if (owner.counterTimer > 0) {
                dmg *= critMult * 1.25;
                isCrit = true;
              } else if (Math.random() < owner.critChance + comboCritB) {
                dmg *= critMult;
                isCrit = true;
              }
              if (owner.desolator) e.armorBroken = true;
              if (e.armorBroken) dmg *= 1.3;
              if (owner.skadi) e.slowTimer = 2.6;
              if (owner.pyro) e.burnTimer = 3.0;
              if (owner.poison) e.poisonTimer = 4.0;
              this.damageEnemy(
                e,
                dmg,
                isCrit ? "#ffbe0b" : "#ff2a5f",
                isCrit,
              );
              this.triggerThermalShock(e, owner, effDmg * 0.9, room);
              this.triggerChainLightning(e, owner, effDmg, room, true);
            }
          }
          if (owner.beamBurst) {
            const bRad = canRicochet ? 85 : 68;
            if (Math.random() < 0.55) {
              this.shockwaves.push({
                x: end.x,
                y: end.y,
                r: 8,
                maxR: bRad,
                color: canRicochet ? "#f4a261" : "#ff9f1c",
                life: 0.24,
                maxLife: 0.24,
              });
            }
            for (let j = room.enemies.length - 1; j >= 0; j--) {
              const en = room.enemies[j];
              if (en && Math.hypot(en.x - end.x, en.y - end.y) < bRad + en.r) {
                en.burnTimer = Math.max(en.burnTimer || 0, 3.0);
                if (canRicochet) en.slowTimer = Math.max(en.slowTimer || 0, 2.5);
                this.damageEnemy(en, effDmg * 0.28 * ddMult, "#ff9f1c", false, owner);
              }
            }
          }
          if (owner.explosive && Math.random() < 0.28) {
            this.triggerExplosiveImpact(
              end.x,
              end.y,
              owner,
              effDmg * 0.6,
              room,
              false,
            );
          }
        }
        if (b.life <= 0) {
          const bIdx = this.beams.indexOf(b);
          if (bIdx !== -1) this.beams.splice(bIdx, 1);
        }
      }
    }

    updateTears(dt, room) {
      const p = this.player;
      const tSnap = this.tears.slice();
      for (let i = tSnap.length - 1; i >= 0; i--) {
        const t = tSnap[i];
        if (!t || !this.tears.includes(t)) continue;
        t.life -= dt;
        const shooter = this.getPlayerBySlot(t.ownerSlot) || p;

        if (shooter.growingTears && !t.isSoulSpear && !t.isGhostTear) {
          const maxL = t.maxLife || 0.95;
          const prog = clamp(1 - t.life / maxL, 0, 1);
          t.r = (t.baseR || t.r) * (1 + prog * 0.55);
          t.growMult = 1 + prog * 0.5;
        }

        if (
          (shooter.homing || t.spearHoming) &&
          room.enemies.length > 0
        ) {
          let target = null,
            bestD = 380;
          for (const e of room.enemies) {
            if (t.hitSet.has(e) || e.jumpHeight > 22) continue;
            const d = Math.hypot(e.x - t.x, e.y - t.y);
            if (d < bestD) {
              bestD = d;
              target = e;
            }
          }
          if (target) {
            const curSpeed = Math.hypot(t.vx, t.vy) || shooter.tearSpeed;
            const curA = Math.atan2(t.vy, t.vx);
            const desA = Math.atan2(target.y - t.y, target.x - t.x);
            let diff = desA - curA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const maxTurn = (t.spearHoming ? 10 : 12.5) * dt;
            const newA = curA + clamp(diff, -maxTurn, maxTurn);
            t.vx = Math.cos(newA) * curSpeed;
            t.vy = Math.sin(newA) * curSpeed;
          }
        }

        if (t.boomerang && !t.isSoulSpear && !t.isGhostTear) {
          const halfL = (t.maxLife || 1.25) * 0.52;
          if (t.life > halfL) {
            const drag = Math.pow(0.18, dt);
            t.vx *= drag;
            t.vy *= drag;
          } else {
            if (!t.boomReturned) {
              t.boomReturned = true;
              t.hitSet.clear();
            }
            const retSpd =
              shooter.synergies && shooter.synergies.has("blood_whirl")
                ? 590
                : 450;
            const rdx = shooter.x - t.x;
            const rdy = shooter.y - t.y;
            const rd = Math.hypot(rdx, rdy) || 1;
            t.vx += ((rdx / rd) * retSpd - t.vx) * Math.min(1, dt * 8);
            t.vy += ((rdy / rd) * retSpd - t.vy) * Math.min(1, dt * 8);
            if (rd < shooter.r + 12) t.life = 0;
          }
        }

        t.x += t.vx * dt;
        t.y += t.vy * dt;

        let dead = t.life <= 0;
        let hitEnemyObj = null;
        const onGlueBounce = () => {
          if (t.glueBounce) {
            t.dmgMult = (t.dmgMult || 1) * 1.22;
            t.r = Math.min(18, t.r * 1.08);
            this.spawnParticles(t.x, t.y, "#f4a261", 6, 95);
          }
        };
        if (t.x - t.r < WALL_X || t.x + t.r > CANVAS_W - WALL_X) {
          if (t.bounces > 0 && !t.isSoulSpear) {
            t.vx *= -1;
            t.bounces--;
            t.x = clamp(t.x, WALL_X + t.r, CANVAS_W - WALL_X - t.r);
            onGlueBounce();
          } else dead = true;
        }
        if (t.y - t.r < WALL_Y || t.y + t.r > CANVAS_H - WALL_Y) {
          if (t.bounces > 0 && !t.isSoulSpear) {
            t.vy *= -1;
            t.bounces--;
            t.y = clamp(t.y, WALL_Y + t.r, CANVAS_H - WALL_Y - t.r);
            onGlueBounce();
          } else dead = true;
        }
        if (!dead && !t.isGhostTear) {
          for (let oi = room.obstacles.length - 1; oi >= 0; oi--) {
            const o = room.obstacles[oi];
            if (
              o &&
              o.kind === "barrel" &&
              circleRectCollide(t.x, t.y, t.r, o.x, o.y, o.w, o.h)
            ) {
              o.hp = (o.hp ?? 2) - 1;
              this.spawnParticles(t.x, t.y, "#ff9f1c", 8, 120);
              sfx.hit();
              if (o.hp <= 0) {
                const bcx = o.x + o.w / 2, bcy = o.y + o.h / 2;
                room.obstacles.splice(oi, 1);
                this.explodeBarrel(bcx, bcy, room);
              }
              if (!t.isSoulSpear) dead = true;
              break;
            }
          }
        }
        if (
          !dead &&
          !shooter.spectral &&
          !t.isSoulSpear &&
          !t.isGhostTear
        ) {
          for (const o of room.obstacles) {
            if (
              o.kind === "rock" &&
              circleRectCollide(t.x, t.y, t.r, o.x, o.y, o.w, o.h)
            ) {
              if (t.bounces > 0) {
                t.vx *= -1;
                t.vy *= -1;
                t.bounces--;
                onGlueBounce();
              } else dead = true;
              break;
            }
          }
        }

        if (!dead) {
          const ddMult = shooter.ddTimer > 0 ? 2 : 1;
          const effDmg = this.getEffectiveDamage(shooter);
          const critMult =
            (shooter.synergies && shooter.synergies.has("crimson_reaper")
              ? 3.2
              : 2.5) + (shooter.critBonusMult || 0);
          const hasFate = shooter.synergies && shooter.synergies.has("fate_dice");
          for (let j = room.enemies.length - 1; j >= 0; j--) {
            const e = room.enemies[j];
            if (!e || t.hitSet.has(e) || e.jumpHeight > 22) continue;
            if (Math.hypot(e.x - t.x, e.y - t.y) < e.r + t.r) {
              t.hitSet.add(e);
              hitEnemyObj = e;
              let dmg =
                (t.isSoulSpear || t.useBonusDmg ? t.bonusDmg : effDmg) *
                (t.isGhostTear ? 0.5 : 1) *
                (t.dmgMult || 1) *
                (t.growMult || 1) *
                ddMult;
              let isCrit = false;
              const cTierT = this.getComboTier();
              const comboCritT = cTierT === 3 ? 0.14 : cTierT === 2 ? 0.06 : 0;
              if (shooter.counterTimer > 0 && !t.isGhostTear) {
                shooter.counterTimer = 0;
                dmg *= critMult * 1.35;
                isCrit = true;
                this.spawnParticles(e.x, e.y, "#72efdd", 14, 160);
                this.addFloatText(e.x, e.y - e.r - 22, "КОНТРАТАКА!", "#72efdd");
              } else if (t.forceCrit || Math.random() < shooter.critChance + comboCritT) {
                dmg *= critMult;
                isCrit = true;
              } else if (!hasFate && shooter.dudChance > 0 && Math.random() < shooter.dudChance) {
                dmg *= 0.5;
              }
              if (shooter.desolator || t.armorBreak) e.armorBroken = true;
              if (e.armorBroken) dmg *= 1.3;
              if (shooter.skadi || t.slow || t.glueBounce) e.slowTimer = Math.max(e.slowTimer || 0, 2.6);
              if (shooter.pyro || t.burn) e.burnTimer = Math.max(e.burnTimer || 0, 3.2);
              if (shooter.poison || t.poison) e.poisonTimer = Math.max(e.poisonTimer || 0, 4.0);
              this.damageEnemy(
                e,
                dmg,
                t.color || (t.isSoulSpear ? "#90e0ef" : isCrit ? "#ffbe0b" : "#fff"),
                isCrit,
                shooter,
              );

              if (!e.immobile) {
                const klen = Math.hypot(t.vx, t.vy) || 1;
                const kbBase = t.knockback || (shooter.heavyKnockback ? 175 : 65);
                const kb = e.isBoss ? Math.min(85, kbBase * 0.28) : kbBase;
                e.vx += (t.vx / klen) * kb;
                e.vy += (t.vy / klen) * kb;
              }

              this.triggerThermalShock(e, shooter, effDmg, room);
              this.triggerChainLightning(e, shooter, effDmg, room, false);

              if (!shooter.piercing && !t.isSoulSpear && !t.piercing) {
                dead = true;
                break;
              }
            }
          }
        }

        if (dead) {
          if (t.explodeOnEnd) {
            const ex = t.explodeOnEnd;
            this.shockwaves.push({
              x: t.x,
              y: t.y,
              r: 10,
              maxR: ex.r,
              color: ex.color || "#ff7b00",
              life: 0.32,
              maxLife: 0.32,
            });
            this.spawnParticles(t.x, t.y, ex.color || "#ff7b00", 16, 150);
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const en = room.enemies[ei];
              if (en && Math.hypot(en.x - t.x, en.y - t.y) < ex.r + en.r) {
                en.burnTimer = Math.max(en.burnTimer || 0, 3.5);
                this.damageEnemy(en, ex.dmg, ex.color || "#ff7b00", false);
              }
            }
          }
          if (shooter.explosive && !t.isSplit && !t.isGhostTear) {
            this.triggerExplosiveImpact(
              t.x,
              t.y,
              shooter,
              this.getEffectiveDamage(shooter),
              room,
              true,
            );
          }
          if (hitEnemyObj || t.life > 0) {
            this.triggerSplitTears(t, shooter, hitEnemyObj);
          }
          this.spawnParticles(
            t.x,
            t.y,
            t.isSoulSpear
              ? "#90e0ef"
              : shooter.explosive
                ? "#80b918"
                : shooter.poison
                  ? "#70e000"
                  : shooter.homing
                    ? "#c77dff"
                    : shooter.skadi
                      ? "#72efdd"
                      : "#8ecae6",
            4,
            70,
          );
          const curIdx = this.tears.indexOf(t);
          if (curIdx !== -1) this.tears.splice(curIdx, 1);
        }
      }
    }

    damageEnemy(e, dmg, color = "#fff", isCrit = false, attacker = null) {
      if (!e || e.hp <= 0 || (e.burrowed || 0) > 0) return;
      if (e.champion === "armored" && !e.armorBroken && !isCrit) {
        dmg *= 0.75;
      }
      e.hp -= dmg;
      e.hitFlash = 0.1;
      const execOwner = attacker || this.player;
      if (e.hp > 0 && execOwner && execOwner.executeThresh > 0) {
        const hasFate =
          execOwner.synergies && execOwner.synergies.has("fate_dice");
        const lim = e.isBoss
          ? hasFate
            ? 0.16
            : 0.12
          : hasFate
            ? 0.3
            : execOwner.executeThresh;
        if (e.hp / (e.maxHp || 1) <= lim) {
          e.hp = 0;
          this.spawnParticles(e.x, e.y, "#ff2a5f", 16, 170);
          this.addFloatText(e.x, e.y - e.r - 12, "КАЗНЬ!", "#ff2a5f");
        }
      }
      if (isCrit) {
        sfx.crit();
        this.triggerHitstop(0.022);
        this.shake(3.4, 0.1);
        this.flashLight("#ffd166", 0.12);
        this.spawnParticles(e.x, e.y, "#ffd166", 7, 155);
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 6,
          maxR: Math.max(36, e.r * 1.9),
          color: "#ffd166",
          life: 0.18,
          maxLife: 0.18,
        });
        this.addFloatText(
          e.x,
          e.y - e.r - 6,
          `${Math.round(dmg)}!`,
          "#ffbe0b",
        );
      } else {
        sfx.hit();
      }
      if (e.hp <= 0) {
        const room = this.currentRoom;
        const idx = room.enemies.indexOf(e);
        if (idx !== -1) room.enemies.splice(idx, 1);
        this.onEnemyKilled(e, room);
      }
    }

    onEnemyKilled(e, room) {
      this.kills++;
      this.combo = (this.combo || 0) + 1;
      this.comboTimer = 4.6;
      if (this.combo === 3 || this.combo === 6 || this.combo === 10) {
        const lbl =
          this.combo === 10
            ? "ПОТОК x10: ПЕПЕЛЬНЫЙ ШТОРМ!"
            : this.combo === 6
              ? "ПОТОК x6: ПЛАМЯ!"
              : "ПОТОК x3: ИСКРА";
        const col =
          this.combo === 10 ? "#ffd166" : this.combo === 6 ? "#ff7b00" : "#80ed99";
        this.addFloatText(this.player.x, this.player.y - 36, lbl, col, "combo");
        this.spawnParticles(this.player.x, this.player.y, col, 14, 140);
      }
      let sMult = 1;
      for (const pl of this.getLivingPlayers()) {
        if ((pl.soulMult || 1) > sMult) sMult = pl.soulMult;
      }
      this.gainSouls(Math.round(e.souls * sMult));

      // Синергия «Чумной рой»: ядовитый взрыв при смерти отравленного врага
      if (
        e.poisonTimer > 0 &&
        this.getLivingPlayers().some(
          (pl) => pl.synergies && pl.synergies.has("plague_swarm"),
        )
      ) {
        const rad = 115;
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 12,
          maxR: rad,
          color: "#70e000",
          life: 0.34,
          maxLife: 0.34,
        });
        this.spawnParticles(e.x, e.y, "#70e000", 16, 150);
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const other = room.enemies[i];
          if (other && Math.hypot(other.x - e.x, other.y - e.y) < rad + other.r) {
            other.poisonTimer = 4.5;
            this.damageEnemy(other, 14, "#70e000", false);
          }
        }
      }

      // Смертельный залп Подрывника и Алого чемпиона
      if (e.kind === "bomber" || e.champion === "crimson") {
        const ringCount = e.champion === "crimson" ? 8 : 6;
        const shotSpd = 215 * (1 + Math.min(0.4, this.floorIndex * 0.08));
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 10,
          maxR: 90,
          color: "#ff4d6d",
          life: 0.28,
          maxLife: 0.28,
        });
        for (let k = 0; k < ringCount; k++) {
          const a = (Math.PI * 2 * k) / ringCount;
          this.enemyShots.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * shotSpd,
            vy: Math.sin(a) * shotSpd,
            r: 7,
            color: "#ff4d6d",
            life: 2.2,
          });
        }
      }
      if (this.dyingEnemies.length < 24) {
        this.dyingEnemies.push({
          kind: e.kind,
          bossStyle: e.bossStyle,
          isBoss: !!e.isBoss,
          isFinalBoss: !!e.isFinalBoss,
          floorTier: e.floorTier || 0,
          champion: e.champion || null,
          phase2: !!e.phase2,
          x: e.x,
          y: e.y,
          r: e.r,
          jumpHeight: e.jumpHeight || 0,
          hitFlash: 0.1,
          slowTimer: 0,
          poisonTimer: 0,
          burrowed: 0,
          life: e.isBoss ? 0.68 : 0.34,
          maxLife: e.isBoss ? 0.68 : 0.34,
          spinDir: Math.random() < 0.5 ? -1 : 1,
        });
      }
      this.spawnParticles(
        e.x,
        e.y,
        e.isBoss ? "#ffd166" : "#c1121f",
        e.isBoss ? 36 : 16,
        e.isBoss ? 240 : 155,
      );
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: 8,
        maxR: e.isBoss ? 150 : Math.max(44, e.r * 2.4),
        color: e.isBoss ? "#ffd166" : "#ff4d6d",
        life: e.isBoss ? 0.42 : 0.22,
        maxLife: e.isBoss ? 0.42 : 0.22,
      });
      if (e.isBoss) {
        this.triggerHitstop(0.055);
        this.shake(12, 0.35);
        this.flashLight("#ffd166", 0.32);
      } else {
        this.shake(2.6, 0.08);
      }
      room.decals.push({
        x: e.x,
        y: e.y,
        r: e.isBoss ? 36 : 15,
        color: "#5c060e",
        alpha: 0.42,
      });

      for (const pl of this.getLivingPlayers()) {
        if (!pl.vampire) continue;
        pl.vampCounter = (pl.vampCounter || 0) + 1;
        const needKills = pl.leechEnhanced ? 8 : 10;
        if (pl.vampCounter >= needKills) {
          pl.vampCounter = 0;
          const healAmt =
            pl.synergies && pl.synergies.has("blood_whirl") ? 2 : 1;
          if (pl.maxHp > 0) {
            if (pl.hp < pl.maxHp) {
              pl.hp = Math.min(pl.maxHp, pl.hp + healAmt);
              this.addFloatText(pl.x, pl.y - 24, "+ПИЯВКА", "#ff4d6d");
            } else if ((pl.soulHearts || 0) < 4 && Math.random() < 0.25) {
              if (addSoulHearts(pl, 1) > 0) {
                this.addFloatText(pl.x, pl.y - 24, "+0.5 ДУШИ", "#4cc9f0");
              }
            }
          } else {
            if (addSoulHearts(pl, healAmt) > 0) {
              this.addFloatText(pl.x, pl.y - 24, "+ПИЯВКА", "#4cc9f0");
            }
          }
        }
      }

      trialsProfile.totalKills = (trialsProfile.totalKills || 0) + 1;
      if (trialsProfile.totalKills >= 150) {
        unlockFeat("slayer_150", this.runUnlocks);
      }
      const hasGoldFever = this.getLivingPlayers().some(
        (pl) => pl.synergies && pl.synergies.has("golden_fever"),
      );
      const greedCoinMult =
        this.activePacts && this.activePacts.has("greed") ? 0.5 : 1;
      const coinChance =
        (0.11 +
          (e.champion ? 0.1 : 0) +
          this.player.coinBonus +
          (hasGoldFever ? 0.14 : 0) +
          (this.floorModId === "gold_rush" ? 0.12 : 0)) *
        greedCoinMult;
      if (!e.isBoss && this.player.coins < MAX_COINS && Math.random() < coinChance) {
        addSafePickup(room, { kind: "coin", x: e.x, y: e.y });
      }

      if (e.isFinalBoss) {
        const end = ENDINGS[e.endingId];
        unlockEnding(e.endingId);
        sfx.item();
        this.showVictory(end);
        return;
      }

      if (room.enemies.length === 0 && room.type === "crypt" && room.cryptWavesLeft > 0) {
        room.cryptWavesLeft--;
        sfx.doorClose();
        this.shake(8, 0.25);
        this.showBanner(
          "СКЛЕП ЭЛИТЫ — ВОЛНА 2/2",
          "Последний натиск чемпионов!",
          "#e879f9",
        );
        const coopMult = 1 + (this.getAllPlayers().length - 1) * 0.45;
        const eOpts = {
          pacts: this.activePacts,
          modId: this.floorModId,
        };
        const pool2 = ["hollow", "cultist", "spitter", "hopper", "bomber"];
        const corners = [
          [WALL_X + 95, WALL_Y + 85],
          [CANVAS_W - WALL_X - 95, WALL_Y + 85],
          [WALL_X + 95, CANVAS_H - WALL_Y - 85],
          [CANVAS_W - WALL_X - 95, CANVAS_H - WALL_Y - 85],
        ];
        for (let k = 0; k < 4; k++) {
          const [ex, ey] = corners[k];
          const en = createEnemy(
            pool2[randInt(0, pool2.length - 1)],
            ex,
            ey,
            this.floorIndex,
            coopMult,
            false,
            eOpts,
          );
          if (k < 2) {
            const ch = k === 0 ? "swift" : "armored";
            en.champion = ch;
            if (ch === "swift") {
              en.speed *= 1.28;
              en.name = `${en.name} [Быстрый]`;
            } else {
              en.hp = en.maxHp = Math.round(en.maxHp * 1.65);
              en.name = `${en.name} [Броня]`;
            }
          }
          room.enemies.push(en);
          this.spawnParticles(ex, ey, "#b5179e", 14, 130);
        }
        this.roomGraceTimer = 0.5;
        return;
      }

      if (room.enemies.length === 0 && !room.cleared) {
        room.cleared = true;
        sfx.doorOpen();
        if (room.type === "boss") {
          this.shake(10, 0.3);
          sfx.item();
          this.showBanner(
            "ВЕЛИКИЙ ВРАГ ПОВЕРЖЕН",
            this.floorIndex >= FLOOR_THEMES.length - 1
              ? "Открылись порталы к финальным боссам!"
              : "Путь на следующий этаж открыт",
            "#ffd166",
          );
          // Очищаем оставшиеся зоны и лазеры поверженного босса
          this.hazards = [];
          if (Math.random() < 0.25) {
            const reward = pickRandomItem(this, "boss");
            room.pedestals.push({
              x: CANVAS_W / 2 - 90,
              y: CANVAS_H / 2 + 10,
              item: reward,
              price: 0,
              taken: false,
            });
          } else {
            addSafePickup(room, {
              kind: "chest_wood",
              x: CANVAS_W / 2 - 90,
              y: CANVAS_H / 2 + 10,
            });
            addSafePickup(room, {
              kind: Math.random() < 0.55 ? "soul_heart" : "heart",
              x: CANVAS_W / 2 - 35,
              y: CANVAS_H / 2 + 42,
            });
          }
          room.trapdoor = {
            x: CANVAS_W / 2 + 110,
            y: CANVAS_H / 2 + 10,
            readyTimer: 1.2,
          };
          this.reviveGhosts();
          if (this.activePacts && this.activePacts.has("fragile")) {
            for (const pl of this.getAllPlayers()) {
              if (pl && pl.alive) {
                pl.estus = Math.min(pl.maxEstus, (pl.estus || 0) + 1);
              }
            }
          }
          if (!this.roomDamageTaken) {
            trialsProfile.flawlessBosses =
              (trialsProfile.flawlessBosses || 0) + 1;
            unlockFeat("flawless_boss", this.runUnlocks);
            addCoins(this.player, 2);
            this.gainSouls(25);
            addSafePickup(room, { kind: "soul_heart", x: CANVAS_W / 2, y: CANVAS_H / 2 - 58 });
            this.addFloatText(CANVAS_W / 2, CANVAS_H / 2 - 80, "БЕЗУПРЕЧНЫЙ БОСС! +2$ +ДУША", "#72efdd");
          }

          if (this.floorIndex >= FLOOR_THEMES.length - 1) {
            const secretUnlocked =
              this.secretsFound > 0 ||
              this.ownedItems.size >= 5 ||
              this.player.aegis;
            const portals = ["mother", "gwyn", "ancient"];
            if (secretUnlocked) portals.push("delirium");
            const spacing = 148;
            const startX =
              CANVAS_W / 2 - ((portals.length - 1) * spacing) / 2;
            portals.forEach((pid, idx) => {
              room.endingPortals.push({
                endingId: pid,
                x: startX + idx * spacing,
                y: WALL_Y + 95,
                readyTimer: 1.0,
              });
            });
          }
        } else if (room.type === "crypt") {
          this.shake(10, 0.3);
          sfx.item();
          trialsProfile.cryptsCleared = (trialsProfile.cryptsCleared || 0) + 1;
          unlockFeat("crypt_1", this.runUnlocks);
          const reward = pickRandomItem(this, "crypt");
          room.pedestals.push({
            x: CANVAS_W / 2 - 60,
            y: CANVAS_H / 2 + 10,
            item: reward,
            price: 0,
            taken: false,
          });
          addSafePickup(room, {
            kind: "chest_wood",
            x: CANVAS_W / 2 + 75,
            y: CANVAS_H / 2 + 12,
          });
          this.showBanner(
            "СКЛЕП ЭЛИТЫ ЗАЧИЩЕН!",
            "Трофей: ценный артефакт и сундук",
            "#e879f9",
          );
        } else if (room.altar && room.altar.kind === "challenge" && room.altar.state === "active") {
          room.altar.state = "done";
          this.shake(9, 0.28);
          sfx.item();
          const reward = pickRandomItem(this, "altar");
          room.pedestals.push({
            x: CANVAS_W / 2,
            y: CANVAS_H / 2 + 24,
            item: reward,
            price: 0,
            taken: false,
          });
          const runes = ["rune_dd", "rune_haste", "rune_regen"];
          addSafePickup(room, {
            kind: runes[randInt(0, 2)],
            x: CANVAS_W / 2 - 95,
            y: CANVAS_H / 2 + 28,
          });
          addSafePickup(room, {
            kind: "chest_wood",
            x: CANVAS_W / 2 + 95,
            y: CANVAS_H / 2 + 28,
          });
          this.showBanner(
            "ИСПЫТАНИЕ ПРОЙДЕНО!",
            "Алтарь одарил тебя артефактом, руной и сундуком",
            "#ffd166",
          );
        } else {
          const flawless = !this.roomDamageTaken;
          const cx = CANVAS_W / 2,
            cy = CANVAS_H / 2;
          if (this.floorModId === "blood_moon" && Math.random() < 0.5) {
            addCoins(this.player, 1);
          }
          if (flawless) {
            const gotCoin = Math.random() < 0.5 ? addCoins(this.player, 1) : 0;
            this.gainSouls(10);
            this.addFloatText(
              this.player.x,
              this.player.y - 34,
              gotCoin > 0 ? "БЕЗУПРЕЧНО! +1$ +10 ДУШ" : "БЕЗУПРЕЧНО! +10 ДУШ",
              "#72efdd",
            );
          }
          // Сбалансированная таблица добычи (~38% обычных комнат и ~26% безупречных — без награды)
          const champBonus = this.floorModId === "champion_call" ? 0.03 : 0;
          const roll = Math.random();
          const tGold = (flawless ? 0.06 : 0.035) + champBonus;
          const tWood = tGold + (flawless ? 0.14 : 0.11) + champBonus;
          const tCoin = tWood + 0.14;
          const tHeart = tCoin + 0.13;
          const tBomb = tHeart + 0.07;
          const tSoul = tBomb + (flawless ? 0.06 : 0.045);
          const tRune = tSoul + 0.045;
          if (roll < tGold) {
            addSafePickup(room, { kind: "chest_gold", x: cx, y: cy });
          } else if (roll < tWood) {
            addSafePickup(room, { kind: "chest_wood", x: cx, y: cy });
          } else if (roll < tCoin) {
            addSafePickup(room, { kind: "coin", x: cx, y: cy });
          } else if (roll < tHeart) {
            addSafePickup(room, { kind: "heart", x: cx, y: cy });
          } else if (roll < tBomb) {
            addSafePickup(room, { kind: "bomb", x: cx, y: cy });
          } else if (roll < tSoul) {
            addSafePickup(room, { kind: "soul_heart", x: cx, y: cy });
          } else if (roll < tRune) {
            const runes = ["rune_dd", "rune_haste", "rune_regen"];
            addSafePickup(room, {
              kind: runes[randInt(0, 2)],
              x: cx,
              y: cy,
            });
          }
        }
      }
    }

    updateEnemyShots(dt, room) {
      const living = this.getLivingPlayers();
      const slowFactor = living.some((pl) => pl.slowShots) ? 0.75 : 1.0;
      const furySpd =
        this.activePacts && this.activePacts.has("fury") ? 1.22 : 1.0;
      const titanDmg =
        this.activePacts && this.activePacts.has("titan") ? 2 : 1;
      const floorSpd = 1 + Math.min(0.42, this.floorIndex * 0.08);
      const effDt = dt * slowFactor * floorSpd * furySpd;
      const snap = this.enemyShots.slice();
      for (let i = snap.length - 1; i >= 0; i--) {
        const s = snap[i];
        if (!s || !this.enemyShots.includes(s)) continue;
        s.age = (s.age || 0) + dt;
        s.life -= dt;

        // Зависание и перенацеливание в ближайшего игрока
        if (s.retargetAt && !s._retargeted) {
          if (s.age >= s.retargetAt) {
            s._retargeted = true;
            const ht = this.getTargetPlayer(s.x, s.y);
            const dx = ht.x - s.x,
              dy = ht.y - s.y;
            const d = Math.hypot(dx, dy) || 1;
            const sp = s.retargetSpeed || 335;
            s.vx = (dx / d) * sp;
            s.vy = (dy / d) * sp;
            this.spawnParticles(s.x, s.y, s.color || "#ffd166", 6, 90);
          } else {
            s.vx *= Math.pow(0.08, dt);
            s.vy *= Math.pow(0.08, dt);
          }
        }

        // Бумеранг (разворот в полёте)
        if (s.boomAt && !s._boomed && s.age >= s.boomAt) {
          s._boomed = true;
          s.vx = -s.vx * 1.1;
          s.vy = -s.vy * 1.1;
        }

        // Дуговой полёт
        if (s.curve) {
          const ca = s.curve * effDt;
          const cos = Math.cos(ca),
            sin = Math.sin(ca);
          const nvx = s.vx * cos - s.vy * sin;
          const nvy = s.vx * sin + s.vy * cos;
          s.vx = nvx;
          s.vy = nvy;
        }

        // Ускорение / замедление
        if (s.accel) {
          const mul = Math.max(0.25, 1 + s.accel * effDt);
          s.vx *= mul;
          s.vy *= mul;
          const spdNow = Math.hypot(s.vx, s.vy);
          if (spdNow > 460) {
            s.vx = (s.vx / spdNow) * 460;
            s.vy = (s.vy / spdNow) * 460;
          }
        }

        if (s.homing) {
          const ht = this.getTargetPlayer(s.x, s.y);
          const dx = ht.x - s.x,
            dy = ht.y - s.y;
          const d = Math.hypot(dx, dy) || 1;
          s.vx += (dx / d) * 250 * effDt;
          s.vy += (dy / d) * 250 * effDt;
        }

        // Раскол в полёте на осколки
        if (s.splitAt && !s._splitDone && s.age >= s.splitAt) {
          s._splitDone = true;
          const cnt = s.splitCount || 4;
          const sp = s.splitSpeed || 245;
          const off = s.splitOffset || 0;
          for (let k = 0; k < cnt; k++) {
            const a = off + (Math.PI * 2 * k) / cnt;
            this.enemyShots.push({
              x: s.x,
              y: s.y,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              r: Math.max(6, (s.r || 8) - 1.5),
              color: s.splitColor || s.color,
              shape: s.splitShape || s.shape || null,
              life: 2.2,
              fromBoss: !!s.fromBoss,
            });
          }
          this.spawnParticles(s.x, s.y, s.color || "#fff", 8, 100);
          s.life = 0;
        }

        s.x += s.vx * effDt;
        s.y += s.vy * effDt;

        // Рикошет от стен комнаты
        if (s.bounces > 0) {
          let bounced = false;
          if (s.x < WALL_X + s.r) {
            s.x = WALL_X + s.r;
            s.vx = Math.abs(s.vx);
            bounced = true;
          } else if (s.x > CANVAS_W - WALL_X - s.r) {
            s.x = CANVAS_W - WALL_X - s.r;
            s.vx = -Math.abs(s.vx);
            bounced = true;
          }
          if (s.y < WALL_Y + s.r) {
            s.y = WALL_Y + s.r;
            s.vy = Math.abs(s.vy);
            bounced = true;
          } else if (s.y > CANVAS_H - WALL_Y - s.r) {
            s.y = CANVAS_H - WALL_Y - s.r;
            s.vy = -Math.abs(s.vy);
            bounced = true;
          }
          if (bounced) {
            s.bounces--;
            this.spawnParticles(s.x, s.y, s.color || "#ffd166", 4, 70);
          }
        }

        let dead =
          s.life <= 0 ||
          s.x < WALL_X ||
          s.x > CANVAS_W - WALL_X ||
          s.y < WALL_Y ||
          s.y > CANVAS_H - WALL_Y;

        if (!dead) {
          for (const pl of living) {
            if (Math.hypot(s.x - pl.x, s.y - pl.y) < s.r + pl.r) {
              if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) {
                this.spawnParticles(s.x, s.y, "#ffd166", 6, 80);
                dead = true;
              } else if (pl.rollTimer > 0) {
                // Идеальный перекат сквозь вражеский снаряд!
                if ((pl.dodgeProcCd || 0) <= 0) {
                  pl.dodgeProcCd = 0.35;
                  pl.rollCd = 0;
                  pl.stamina = Math.min(pl.maxStamina, pl.stamina + 24);
                  pl.mana = Math.min(pl.maxMana, pl.mana + 22);
                  pl.counterTimer = 3.0;
                  sfx.secret();
                  this.shockwaves.push({
                    x: pl.x,
                    y: pl.y,
                    r: 10,
                    maxR: 68,
                    color: "#72efdd",
                    life: 0.24,
                    maxLife: 0.24,
                  });
                  this.spawnParticles(s.x, s.y, "#72efdd", 14, 150);
                  this.addFloatText(
                    pl.x,
                    pl.y - 28,
                    "ИДЕАЛЬНЫЙ ПЕРЕКАТ!",
                    "#72efdd",
                    "dodge",
                  );
                  dead = true;
                }
              } else {
                const hitDmg = s.fromBoss ? titanDmg : 1;
                if (pl.slot === 0)
                  this.hurtPlayer(hitDmg, "Сражён вражеским снарядом");
                else this.hurtRemotePlayer(pl, hitDmg);
                dead = true;
              }
              if (dead) break;
            }
          }
        }

        if (dead) {
          const curIdx = this.enemyShots.indexOf(s);
          if (curIdx !== -1) this.enemyShots.splice(curIdx, 1);
        }
      }
    }

    updateHazards(dt, room) {
      if (!this.hazards || this.hazards.length === 0) return;
      const living = this.getLivingPlayers();
      const titanDmg =
        this.activePacts && this.activePacts.has("titan") ? 2 : 1;

      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const hz = this.hazards[i];
        if (!hz) continue;

        if (hz.kind === "pull") {
          hz.active = (hz.active || 0) - dt;
          if (hz.followOwner && hz.owner && hz.owner.hp > 0) {
            hz.x = hz.owner.x;
            hz.y = hz.owner.y;
          }
          for (const pl of living) {
            if (pl.rollTimer > 0 || pl.bkbTimer > 0) continue;
            const dx = hz.x - pl.x,
              dy = hz.y - pl.y;
            const d = Math.hypot(dx, dy);
            if (d > 14 && d < (hz.r || 220)) {
              const strength = (hz.force || 150) * (1 - d / ((hz.r || 220) * 1.15));
              pl.x = clamp(pl.x + (dx / d) * strength * dt, WALL_X + pl.r, CANVAS_W - WALL_X - pl.r);
              pl.y = clamp(pl.y + (dy / d) * strength * dt, WALL_Y + pl.r, CANVAS_H - WALL_Y - pl.r);
              if (!pl.flying) pushOutOfObstacles(pl, room);
            }
          }
          if (hz.active <= 0) {
            this.hazards.splice(i, 1);
          }
          continue;
        }

        if (hz.kind === "zone") {
          if (hz.timer > 0) {
            hz.timer -= dt;
            if (hz.timer <= 0) {
              hz.timer = 0;
              sfx.bombExplode();
              this.spawnParticles(hz.x, hz.y, hz.color || "#ff4d6d", 14, 150);
              this.shockwaves.push({
                x: hz.x,
                y: hz.y,
                r: 10,
                maxR: (hz.r || 50) * 1.15,
                color: hz.color || "#ff4d6d",
                life: 0.28,
                maxLife: 0.28,
              });
              if (hz.burstCount > 0) {
                const off = hz.burstOffset || 0;
                for (let k = 0; k < hz.burstCount; k++) {
                  const a = off + (Math.PI * 2 * k) / hz.burstCount;
                  this.enemyShots.push({
                    x: hz.x,
                    y: hz.y,
                    vx: Math.cos(a) * (hz.burstSpeed || 240),
                    vy: Math.sin(a) * (hz.burstSpeed || 240),
                    r: 7.5,
                    color: hz.color || "#ff7b00",
                    life: 2.3,
                    fromBoss: true,
                  });
                }
              }
            }
          } else {
            hz.active -= dt;
            for (const pl of living) {
              if (pl.bkbTimer > 0 || pl.rollTimer > 0 || this.roomGraceTimer > 0) continue;
              if (hz.puddle && pl.flying) continue;
              if (Math.hypot(pl.x - hz.x, pl.y - hz.y) < (hz.r || 48) + pl.r * 0.45) {
                const dmg = hz.fromBoss ? titanDmg : 1;
                if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Попал в опасную зону босса");
                else this.hurtRemotePlayer(pl, dmg);
              }
            }
            if (hz.active <= 0) {
              this.hazards.splice(i, 1);
            }
          }
          continue;
        }

        if (hz.kind === "beam") {
          if (hz.followOwner) {
            if (!hz.owner || hz.owner.hp <= 0 || !room.enemies.includes(hz.owner)) {
              this.hazards.splice(i, 1);
              continue;
            }
            hz.x = hz.owner.x;
            hz.y = hz.owner.y;
          }
          if (hz.timer > 0) {
            hz.timer -= dt;
            if (hz.timer <= 0) {
              hz.timer = 0;
              sfx.brimstone();
              this.shake(6, 0.18);
            }
          } else {
            hz.active -= dt;
            if (hz.rotSpeed) hz.angle += hz.rotSpeed * dt;
            const len = hz.len || 680;
            const x2 = hz.x + Math.cos(hz.angle) * len;
            const y2 = hz.y + Math.sin(hz.angle) * len;
            const halfW = (hz.w || 22) * 0.5;
            for (const pl of living) {
              if (pl.bkbTimer > 0 || pl.rollTimer > 0 || this.roomGraceTimer > 0) continue;
              const abx = x2 - hz.x,
                aby = y2 - hz.y;
              const lenSq = abx * abx + aby * aby || 1;
              const proj = clamp(((pl.x - hz.x) * abx + (pl.y - hz.y) * aby) / lenSq, 0, 1);
              const cx = hz.x + abx * proj;
              const cy = hz.y + aby * proj;
              if (Math.hypot(pl.x - cx, pl.y - cy) < halfW + pl.r * 0.72) {
                const dmg = hz.fromBoss ? titanDmg : 1;
                if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Испепелён лучом босса");
                else this.hurtRemotePlayer(pl, dmg);
              }
            }
            if (hz.active <= 0) {
              this.hazards.splice(i, 1);
            }
          }
        }
      }
    }

    updateBombs(dt, room) {
      const snap = this.bombs.slice();
      for (let i = snap.length - 1; i >= 0; i--) {
        const b = snap[i];
        if (!b || !this.bombs.includes(b)) continue;
        b.fuse -= dt;
        if (b.fuse <= 0) {
          const curIdx = this.bombs.indexOf(b);
          if (curIdx !== -1) this.bombs.splice(curIdx, 1);
          this.explodeBomb(b.x, b.y, room);
        }
      }
    }

    explodeBomb(bx, by, room) {
      const R = 105;
      sfx.bombExplode();
      this.shake(11, 0.28);
      this.flashLight("#ff7b00", 0.24);
      this.shockwaves.push({
        x: bx,
        y: by,
        r: 14,
        maxR: R * 1.15,
        color: "#ff9f1c",
        life: 0.32,
        maxLife: 0.32,
      });
      this.spawnParticles(bx, by, "#ff7b00", 28, 220);
      this.spawnParticles(bx, by, "#ffd166", 16, 150);
      room.decals.push({
        x: bx,
        y: by,
        r: 32,
        color: "#140c0e",
        alpha: 0.48,
      });

      const chainBarrels = [];
      for (let i = room.obstacles.length - 1; i >= 0; i--) {
        const o = room.obstacles[i];
        if (!o || !circleRectCollide(bx, by, R, o.x, o.y, o.w, o.h)) continue;
        if (o.kind === "rock") {
          room.obstacles.splice(i, 1);
        } else if (o.kind === "barrel") {
          room.obstacles.splice(i, 1);
          chainBarrels.push({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
        }
      }
      for (const cb of chainBarrels) this.explodeBarrel(cb.x, cb.y, room);

      if (
        room.type === "shop" &&
        room.rerollMachine &&
        Math.hypot(bx - room.rerollMachine.x, by - room.rerollMachine.y) <
          R + 24
      ) {
        this.tryShopReroll(true);
      }

      const doorPositions = {
        N: { x: CANVAS_W / 2, y: WALL_Y },
        S: { x: CANVAS_W / 2, y: CANVAS_H - WALL_Y },
        W: { x: WALL_X, y: CANVAS_H / 2 },
        E: { x: CANVAS_W - WALL_X, y: CANVAS_H / 2 },
      };
      for (const dir of ["N", "S", "E", "W"]) {
        const d = room.doors[dir];
        if (d && d.secret && !d.opened) {
          const dp = doorPositions[dir];
          if (Math.hypot(bx - dp.x, by - dp.y) < R + 35) {
            d.opened = true;
            const target = this.rooms.get(d.targetKey);
            if (target) {
              target.secretFound = true;
              const opp = { N: "S", S: "N", E: "W", W: "E" }[dir];
              if (target.doors[opp]) target.doors[opp].opened = true;
            }
            this.secretsFound++; trialsProfile.totalSecrets = (trialsProfile.totalSecrets || 0) + 1; if (trialsProfile.totalSecrets >= 5) unlockFeat("secrets_5", this.runUnlocks); saveTrialsProfile();
            sfx.secret();
            this.showBanner(
              "СЕКРЕТНАЯ КОМНАТА",
              "Открыт тайный проход",
              "#c77dff",
            );
          }
        }
      }

      const bombEnemies = room.enemies.slice();
      for (let i = bombEnemies.length - 1; i >= 0; i--) {
        const e = bombEnemies[i];
        if (e && e.hp > 0 && Math.hypot(e.x - bx, e.y - by) < R + e.r) {
          this.damageEnemy(e, 45, "#ff7b00", true);
        }
      }

      for (const pl of this.getLivingPlayers()) {
        if (
          Math.hypot(pl.x - bx, pl.y - by) < R * 0.72 &&
          pl.rollTimer <= 0 &&
          pl.bkbTimer <= 0
        ) {
          if (pl.slot === 0)
            this.hurtPlayer(1, "Подорвался на собственной бомбе");
          else this.hurtRemotePlayer(pl, 1);
        }
      }
    }

    updateEnemies(dt, room) {
      if (this.timeFreezeTimer > 0) {
        for (const e of room.enemies) {
          if (!e) continue;
          e.vx = 0;
          e.vy = 0;
          if (e.hitFlash > 0) e.hitFlash -= dt;
        if (e.shootAnim > 0) e.shootAnim = Math.max(0, e.shootAnim - dt);
          if (e._orbCd > 0) e._orbCd -= dt;
          if (e._shockCd > 0) e._shockCd -= dt;
        }
        return;
      }

      const living = this.getLivingPlayers();
      const flowBySlot = new Map();
      if (!this._flowCache) this._flowCache = new Map();
      if (room.enemies.length > 0) {
        for (const pl of living) {
          const tile = worldToTile(pl.x, pl.y);
          const fKey = `${this.currentRoomKey}_${room.obstacles.length}_${tile.c}_${tile.r}`;
          let cached = this._flowCache.get(pl.slot);
          if (!cached || cached.key !== fKey) {
            cached = { key: fKey, field: computeFlowField(room, pl.x, pl.y) };
            this._flowCache.set(pl.slot, cached);
          }
          flowBySlot.set(pl.slot, cached.field);
        }
      }
      const nowSec = performance.now() * 0.001;

      const enemySnap = room.enemies.slice();
      for (let i = enemySnap.length - 1; i >= 0; i--) {
        const e = enemySnap[i];
        if (!e || e.hp <= 0 || !room.enemies.includes(e)) continue;
        if (e.hitFlash > 0) e.hitFlash -= dt;
        if (e.shootAnim > 0) e.shootAnim = Math.max(0, e.shootAnim - dt);
        if (e.slowTimer > 0) e.slowTimer -= dt;
        if (e._orbCd > 0) e._orbCd -= dt;
        if (e._shockCd > 0) e._shockCd -= dt;
        if (e.burnTimer > 0) {
          e.burnTimer -= dt;
          e.hp -= 2.5 * dt;
          if (Math.random() < dt * 8)
            this.spawnParticles(e.x, e.y, "#ff7b00", 1, 40);
          if (e.hp <= 0) {
            const idx = room.enemies.indexOf(e);
            if (idx !== -1) room.enemies.splice(idx, 1);
            this.onEnemyKilled(e, room);
            continue;
          }
        }
        if (e.poisonTimer > 0) {
          e.poisonTimer -= dt;
          e.hp -= 2.8 * dt;
          if (Math.random() < dt * 7)
            this.spawnParticles(e.x, e.y, "#70e000", 1, 35);
          if (e.hp <= 0) {
            const idx = room.enemies.indexOf(e);
            if (idx !== -1) room.enemies.splice(idx, 1);
            this.onEnemyKilled(e, room);
            continue;
          }
        }

        const target = this.getTargetPlayer(e.x, e.y);
        const flow = flowBySlot.get(target.slot) || null;
        const slowMult = e.slowTimer > 0 ? 0.55 : 1;
        const dx = target.x - e.x,
          dy = target.y - e.y,
          dist = Math.hypot(dx, dy) || 1;
        const smart =
          !e.flying && flow
            ? getSmartDirection(room, flow, e, target.x, target.y)
            : { x: dx / dist, y: dy / dist };

        if (e.isFinalBoss) {
          this.updateFinalBossAI(
            e,
            dt,
            dx,
            dy,
            dist,
            slowMult,
            room,
            smart,
            target,
          );
        } else if (e.isBoss) {
          this.updateBossAI(
            e,
            dt,
            dx,
            dy,
            dist,
            slowMult,
            room,
            smart,
            target,
          );
        } else if (e.kind === "fly") {
          const perpX = -dy / dist,
            perpY = dx / dist;
          const weave = Math.sin(nowSec * 5.2 + e.animOffset) * 0.65;
          e.vx = (dx / dist + perpX * weave) * e.speed * slowMult;
          e.vy = (dy / dist + perpY * weave) * e.speed * slowMult;
        } else if (e.kind === "gaper") {
          const boost = dist < 165 ? 1.25 : 1.0;
          e.vx +=
            (smart.x * e.speed * boost * slowMult - e.vx) *
            Math.min(1, dt * 8);
          e.vy +=
            (smart.y * e.speed * boost * slowMult - e.vy) *
            Math.min(1, dt * 8);
        } else if (e.kind === "hollow") {
          if (e.dashWindup > 0) {
            e.dashWindup -= dt;
            e.vx *= 0.85;
            e.vy *= 0.85;
            if (e.dashWindup <= 0) {
              e.dashTimer = 0.34;
              e.dashX = dx / dist;
              e.dashY = dy / dist;
              sfx.roll();
            }
          } else if (e.dashTimer > 0) {
            e.dashTimer -= dt;
            e.vx = e.dashX * e.speed * 2.55 * slowMult;
            e.vy = e.dashY * e.speed * 2.55 * slowMult;
            if (Math.random() < dt * 20)
              this.spawnParticles(e.x, e.y, "#ff9f1c", 1, 50);
          } else {
            e.vx +=
              (smart.x * e.speed * slowMult - e.vx) * Math.min(1, dt * 7);
            e.vy +=
              (smart.y * e.speed * slowMult - e.vy) * Math.min(1, dt * 7);
            e.shootTimer -= dt * slowMult;
            if (
              e.shootTimer <= 0 &&
              dist < 240 &&
              hasLineOfSight(room, e.x, e.y, target.x, target.y)
            ) {
              e.dashWindup = 0.38;
              e.shootTimer = 2.5;
            }
          }
        } else if (e.kind === "spitter") {
          const perpX = -smart.y * e.strafeDir,
            perpY = smart.x * e.strafeDir;
          let moveX = smart.x,
            moveY = smart.y;
          if (dist < 150) {
            moveX = -dx / dist + perpX * 0.7;
            moveY = -dy / dist + perpY * 0.7;
          } else if (dist < 270) {
            moveX = perpX * 0.9 + smart.x * 0.25;
            moveY = perpY * 0.9 + smart.y * 0.25;
          }
          const mLen = Math.hypot(moveX, moveY) || 1;
          e.vx +=
            ((moveX / mLen) * e.speed * slowMult - e.vx) *
            Math.min(1, dt * 6);
          e.vy +=
            ((moveY / mLen) * e.speed * slowMult - e.vy) *
            Math.min(1, dt * 6);

          e.shootTimer -= dt * slowMult;
          if (e.shootTimer <= 0) {
            e.shootTimer = 1.65;
            e.shootAnim = 0.24;
            e.strafeDir *= -1;
            const leadX = target.x + target.vx * 0.22 - e.x;
            const leadY = target.y + target.vy * 0.22 - e.y;
            const lLen = Math.hypot(leadX, leadY) || 1;
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: (leadX / lLen) * 265,
              vy: (leadY / lLen) * 265,
              r: 7,
              color: "#90be6d",
              life: 2.5,
            });
          }
        } else if (e.kind === "clotty") {
          e.vx +=
            (smart.x * e.speed * slowMult - e.vx) * Math.min(1, dt * 5);
          e.vy +=
            (smart.y * e.speed * slowMult - e.vy) * Math.min(1, dt * 5);
          e.shootTimer -= dt * slowMult;
          if (e.shootTimer <= 0) {
            e.shootTimer = 1.95;
            e.shootAnim = 0.24;
            e.shotToggle = (e.shotToggle + 1) % 2;
            const dirs =
              e.shotToggle === 0
                ? [
                    [1, 0],
                    [-1, 0],
                    [0, 1],
                    [0, -1],
                  ]
                : [
                    [0.71, 0.71],
                    [-0.71, 0.71],
                    [0.71, -0.71],
                    [-0.71, -0.71],
                  ];
            dirs.forEach(([sx, sy]) => {
              this.enemyShots.push({
                x: e.x,
                y: e.y,
                vx: sx * 230,
                vy: sy * 230,
                r: 7,
                color: "#ff4d6d",
                life: 2.2,
              });
            });
          }
        } else if (e.kind === "hopper") {
          if (e.jumpHeight > 0 || e.jumpVel !== 0) {
            e.jumpHeight += e.jumpVel * dt;
            e.jumpVel -= 780 * dt;
            if (e.jumpHeight <= 0) {
              e.jumpHeight = 0;
              e.jumpVel = 0;
              e.vx *= 0.2;
              e.vy *= 0.2;
              pushOutOfObstacles(e, room);
              this.spawnParticles(e.x, e.y, "#d8c3a5", 5, 65);
            }
          } else {
            e.vx *= Math.pow(0.05, dt);
            e.vy *= Math.pow(0.05, dt);
            e.hopTimer -= dt * slowMult * (e.cdRate || 1);
            if (e.hopTimer <= 0) {
              e.hopTimer = 1.05;
              e.jumpVel = 245;
              e.vx = (dx / dist) * e.speed * slowMult;
              e.vy = (dy / dist) * e.speed * slowMult;
            }
          }
        } else if (e.kind === "cultist") {
          const perpX = -smart.y * e.strafeDir,
            perpY = smart.x * e.strafeDir;
          let moveX = smart.x,
            moveY = smart.y;
          if (dist < 175) {
            moveX = -dx / dist + perpX * 0.6;
            moveY = -dy / dist + perpY * 0.6;
          } else if (dist < 300) {
            moveX = perpX * 0.85;
            moveY = perpY * 0.85;
          }
          const mLen = Math.hypot(moveX, moveY) || 1;
          e.vx +=
            ((moveX / mLen) * e.speed * slowMult - e.vx) *
            Math.min(1, dt * 6);
          e.vy +=
            ((moveY / mLen) * e.speed * slowMult - e.vy) *
            Math.min(1, dt * 6);
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          if (e.shootTimer <= 0) {
            e.shootTimer = 1.75;
            e.shootAnim = 0.26;
            e.strafeDir *= -1;
            const baseA = Math.atan2(
              target.y + target.vy * 0.2 - e.y,
              target.x + target.vx * 0.2 - e.x,
            );
            for (const off of [-0.22, 0, 0.22]) {
              this.enemyShots.push({
                x: e.x,
                y: e.y,
                vx: Math.cos(baseA + off) * 265,
                vy: Math.sin(baseA + off) * 265,
                r: 7,
                color: "#ff4d6d",
                life: 2.5,
              });
            }
          }
        } else if (e.kind === "turret") {
          e.vx = 0;
          e.vy = 0;
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          if (e.shootTimer <= 0) {
            e.shootTimer = 1.45;
            e.shootAnim = 0.26;
            e.shotToggle = (e.shotToggle + 1) % 8;
            const arms = this.floorIndex >= 2 ? 6 : 4;
            const baseOff = e.shotToggle * 0.39;
            for (let k = 0; k < arms; k++) {
              const a = baseOff + (Math.PI * 2 * k) / arms;
              this.enemyShots.push({
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * 235,
                vy: Math.sin(a) * 235,
                r: 7.5,
                color: "#c77dff",
                life: 2.6,
              });
            }
          }
        } else if (e.kind === "bomber") {
          const boost = dist < 170 ? 1.35 : 1.05;
          e.vx +=
            (smart.x * e.speed * boost * slowMult - e.vx) *
            Math.min(1, dt * 8);
          e.vy +=
            (smart.y * e.speed * boost * slowMult - e.vy) *
            Math.min(1, dt * 8);
          if (Math.random() < dt * 10)
            this.spawnParticles(e.x, e.y, "#ff7b00", 1, 45);
        }

        if (e.bossStyle !== "ancient" && !e.immobile) {
          this.moveEntityWithObstacles(
            e,
            dt,
            e.flying || (e.jumpHeight && e.jumpHeight > 5),
            room,
          );
          if (!e.flying && (!e.jumpHeight || e.jumpHeight <= 0)) {
            pushOutOfObstacles(e, room);
          }
        }
      }

      const enemies = room.enemies;
      for (let i = 0; i < enemies.length; i++) {
        const a = enemies[i];
        if (!a || a.jumpHeight > 12) continue;

        for (let j = i + 1; j < enemies.length; j++) {
          const b = enemies[j];
          if (!b || b.jumpHeight > 12) continue;
          if (a.flying !== b.flying) continue;

          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r;

          if (dist < minDist) {
            if (dist < 0.001) {
              dx = 1;
              dy = 0;
              dist = 1;
            }
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;

            let wA = 0.5,
              wB = 0.5;
            if (a.bossStyle === "ancient" || a.immobile) {
              wA = 0;
              wB = 1;
            } else if (b.bossStyle === "ancient" || b.immobile) {
              wA = 1;
              wB = 0;
            } else if (a.isBoss && !b.isBoss) {
              wA = 0.15;
              wB = 0.85;
            } else if (b.isBoss && !a.isBoss) {
              wA = 0.85;
              wB = 0.15;
            }

            if (wA > 0) {
              a.x = clamp(
                a.x - nx * overlap * wA,
                WALL_X + a.r,
                CANVAS_W - WALL_X - a.r,
              );
              a.y = clamp(
                a.y - ny * overlap * wA,
                WALL_Y + a.r,
                CANVAS_H - WALL_Y - a.r,
              );
              if (!a.flying) pushOutOfObstacles(a, room);
            }
            if (wB > 0) {
              b.x = clamp(
                b.x + nx * overlap * wB,
                WALL_X + b.r,
                CANVAS_W - WALL_X - b.r,
              );
              b.y = clamp(
                b.y + ny * overlap * wB,
                WALL_Y + b.r,
                CANVAS_H - WALL_Y - b.r,
              );
              if (!b.flying) pushOutOfObstacles(b, room);
            }
          }
        }

        for (const pl of living) {
          if (pl.rollTimer > 0 || a.bossStyle === "ancient" || (a.burrowed || 0) > 0) continue;
          const dx = a.x - pl.x;
          const dy = a.y - pl.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minDist = a.r + pl.r;
          if (dist < minDist) {
            if (this.roomGraceTimer <= 0) {
              const contactDmg =
                a.isBoss && this.activePacts && this.activePacts.has("titan") ? 2 : 1;
              if (pl.slot === 0)
                this.hurtPlayer(contactDmg, `Повержен врагом: ${a.name || a.kind}`);
              else this.hurtRemotePlayer(pl, contactDmg);
            }
            const overlap = minDist - dist;
            a.x = clamp(
              a.x + (dx / dist) * overlap,
              WALL_X + a.r,
              CANVAS_W - WALL_X - a.r,
            );
            a.y = clamp(
              a.y + (dy / dist) * overlap,
              WALL_Y + a.r,
              CANVAS_H - WALL_Y - a.r,
            );
            if (!a.flying) pushOutOfObstacles(a, room);
          }
        }
      }
    }

    pickBossAttack(b, total = 5) {
      if (!Array.isArray(b.attackBag) || b.attackBag.length === 0) {
        const bag = Array.from({ length: total }, (_, idx) => idx);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        if (bag.length > 1 && bag[bag.length - 1] === b.lastAttack) {
          [bag[bag.length - 1], bag[0]] = [bag[0], bag[bag.length - 1]];
        }
        b.attackBag = bag;
      }
      const next = b.attackBag.pop();
      b.lastAttack = next;
      b.attackIndex = next;
      return next;
    }

    spawnBossShot(opts) {
      this.enemyShots.push({
        x: opts.x,
        y: opts.y,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        r: opts.r || 8,
        color: opts.color || "#ff4d6d",
        shape: opts.shape || null,
        life: opts.life || 2.8,
        homing: !!opts.homing,
        bounces: opts.bounces || 0,
        curve: opts.curve || 0,
        accel: opts.accel || 0,
        boomAt: opts.boomAt || 0,
        retargetAt: opts.retargetAt || 0,
        retargetSpeed: opts.retargetSpeed || 335,
        splitAt: opts.splitAt || 0,
        splitCount: opts.splitCount || 0,
        splitSpeed: opts.splitSpeed || 240,
        splitOffset: opts.splitOffset || 0,
        splitColor: opts.splitColor || null,
        splitShape: opts.splitShape || null,
        fromBoss: true,
      });
    }

    spawnBossZone(opts) {
      const x = clamp(opts.x, WALL_X + 36, CANVAS_W - WALL_X - 36);
      const y = clamp(opts.y, WALL_Y + 36, CANVAS_H - WALL_Y - 36);
      const t = opts.timer ?? 0.78;
      const a = opts.active ?? (opts.puddle ? 3.2 : 0.28);
      this.hazards.push({
        kind: "zone",
        x,
        y,
        r: opts.r || 50,
        timer: t,
        maxTimer: t,
        active: a,
        maxActive: a,
        puddle: !!opts.puddle,
        color: opts.color || "#ff4d6d",
        burstCount: opts.burstCount || 0,
        burstSpeed: opts.burstSpeed || 240,
        burstOffset: opts.burstOffset || 0,
        cause: opts.cause || "Попал в атаку босса",
        fromBoss: true,
      });
    }

    spawnBossBeam(opts) {
      const t = opts.timer ?? 0.7;
      const a = opts.active ?? 0.95;
      this.hazards.push({
        kind: "beam",
        x: opts.x,
        y: opts.y,
        angle: opts.angle || 0,
        rotSpeed: opts.rotSpeed || 0,
        len: opts.len || 740,
        w: opts.w || 22,
        timer: t,
        maxTimer: t,
        active: a,
        maxActive: a,
        color: opts.color || "#ff4d6d",
        followOwner: !!opts.followOwner,
        owner: opts.owner || null,
        cause: opts.cause || "Испепелён лучом босса",
        fromBoss: true,
      });
    }

    spawnBossPull(opts) {
      this.hazards.push({
        kind: "pull",
        x: opts.x,
        y: opts.y,
        r: opts.r || 240,
        force: opts.force ?? 170,
        active: opts.active || 1.6,
        maxActive: opts.active || 1.6,
        color: opts.color || "#c77dff",
        followOwner: !!opts.followOwner,
        owner: opts.owner || null,
      });
    }

    triggerBossPhase2(b, ringColor = "#ff4d6d") {
      const p2Thresh =
        this.activePacts && this.activePacts.has("titan") ? 0.7 : 0.5;
      if (b.phase2 || b.hp > b.maxHp * p2Thresh) return;
      b.phase2 = true;
      b.speed *= 1.18;
      this.shake(13, 0.36);
      sfx.bkb();
      this.shockwaves.push({
        x: b.x,
        y: b.y,
        r: 16,
        maxR: 240,
        color: ringColor,
        life: 0.42,
        maxLife: 0.42,
      });
      this.spawnParticles(b.x, b.y, ringColor, 30, 210);
      this.addFloatText(b.x, b.y - b.r - 12, "ФАЗА II: ЯРОСТЬ!", ringColor);
      for (let k = 0; k < 12; k++) {
        const a = (Math.PI * 2 * k) / 12;
        this.spawnBossShot({
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * 230,
          vy: Math.sin(a) * 230,
          r: 8,
          color: ringColor,
          life: 2.5,
        });
      }
    }

    tickBossActiveAction(b, dt, p, room, slowMult) {
      if (!b.actType) return false;
      b.actTimer -= dt;
      const d = b.actData || {};

      if (b.actType === "burrow") {
        // Обсидиановый Бурильщик: подкоп под землю и выныривание под игроком
        if (b.actStep === 0) {
          b.burrowed = Math.max(0.05, b.actTimer);
          const dx = p.x - b.x,
            dy = p.y - b.y;
          const dist = Math.hypot(dx, dy) || 1;
          const spd = (b.phase2 ? 275 : 230) * slowMult;
          b.vx = (dx / dist) * spd;
          b.vy = (dy / dist) * spd;
          if (Math.random() < dt * 16) {
            this.spawnParticles(b.x, b.y, "#a68a64", 2, 70);
          }
          if (b.actTimer <= 0) {
            b.actStep = 1;
            b.actTimer = 0.55;
            b.burrowed = 0.55;
            b.vx = 0;
            b.vy = 0;
            this.spawnBossZone({
              x: b.x,
              y: b.y,
              r: 68,
              timer: 0.52,
              active: 0.25,
              color: "#ff7b00",
              cause: "Протаранен буром из-под земли",
            });
          }
        } else {
          b.burrowed = Math.max(0.05, b.actTimer);
          b.vx = 0;
          b.vy = 0;
          if (b.actTimer <= 0) {
            b.burrowed = 0;
            b.actType = null;
            pushOutOfObstacles(b, room);
            this.shake(12, 0.28);
            sfx.bombExplode();
            const cnt = b.phase2 ? 12 : 8;
            for (let k = 0; k < cnt; k++) {
              const a = (Math.PI * 2 * k) / cnt;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 265,
                vy: Math.sin(a) * 265,
                r: 8.5,
                color: "#f4a261",
                shape: "box",
                life: 2.5,
              });
            }
          }
        }
        return true;
      }

      if (b.actType === "drill_drift") {
        // Бурильщик: таранный дрифт с отскоком от стен и боковыми осколками
        b.vx = d.dx * d.spd * slowMult;
        b.vy = d.dy * d.spd * slowMult;
        d.emit = (d.emit || 0) - dt;
        if (d.emit <= 0) {
          d.emit = 0.14;
          const perp = Math.atan2(d.dy, d.dx) + Math.PI / 2;
          for (const s of [-1, 1]) {
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: Math.cos(perp) * 185 * s,
              vy: Math.sin(perp) * 185 * s,
              r: 7.5,
              color: "#ff9f1c",
              shape: "box",
              life: 2.0,
            });
          }
        }
        if (b.x <= WALL_X + b.r + 4 || b.x >= CANVAS_W - WALL_X - b.r - 4) {
          d.dx = -d.dx;
          this.shake(8, 0.18);
          sfx.hit();
        }
        if (b.y <= WALL_Y + b.r + 4 || b.y >= CANVAS_H - WALL_Y - b.r - 4) {
          d.dy = -d.dy;
          this.shake(8, 0.18);
          sfx.hit();
        }
        if (b.actTimer <= 0) {
          b.actType = null;
          b.vx *= 0.3;
          b.vy *= 0.3;
        }
        return true;
      }

      if (b.actType === "step_zones") {
        // Серия последовательных зон (камнепад, кислотные лужи, коконы)
        b.vx *= 0.86;
        b.vy *= 0.86;
        if (b.actTimer <= 0) {
          const item = d.list && d.list[b.actStep];
          if (item) {
            this.spawnBossZone(item);
            sfx.hit();
          }
          b.actStep++;
          if (!d.list || b.actStep >= d.list.length) {
            b.actType = null;
          } else {
            b.actTimer = d.interval || 0.22;
          }
        }
        return true;
      }

      if (b.actType === "pillar_chase") {
        // Цепочка зон под ногами игрока
        b.vx *= 0.9;
        b.vy *= 0.9;
        if (b.actTimer <= 0) {
          this.spawnBossZone({
            x: p.x + p.vx * 0.22,
            y: p.y + p.vy * 0.22,
            r: d.r || 50,
            timer: d.warn || 0.62,
            active: d.active || 0.26,
            puddle: !!d.puddle,
            color: d.color || "#f5c451",
            burstCount: d.burstCount || 0,
            burstSpeed: d.burstSpeed || 225,
            cause: d.cause || "Накрыт ударом сверху",
          });
          b.actStep++;
          if (b.actStep >= (d.count || 5)) {
            b.actType = null;
          } else {
            b.actTimer = d.interval || 0.32;
          }
        }
        return true;
      }

      if (b.actType === "double_blink") {
        // Серия блинков на фланги с залпом после каждого
        b.vx = 0;
        b.vy = 0;
        if (b.actTimer <= 0) {
          this.spawnParticles(b.x, b.y, d.color || "#72efdd", 18, 150);
          const ang = Math.atan2(p.y - b.y, p.x - b.x) + (b.actStep % 2 === 0 ? 1.5 : -1.5);
          b.x = clamp(p.x + Math.cos(ang) * 205, WALL_X + b.r + 16, CANVAS_W - WALL_X - b.r - 16);
          b.y = clamp(p.y + Math.sin(ang) * 165, WALL_Y + b.r + 16, CANVAS_H - WALL_Y - b.r - 16);
          pushOutOfObstacles(b, room);
          this.shockwaves.push({
            x: b.x,
            y: b.y,
            r: 12,
            maxR: 135,
            color: d.color || "#72efdd",
            life: 0.28,
            maxLife: 0.28,
          });
          sfx.roll();
          const base = Math.atan2(p.y - b.y, p.x - b.x);
          const spread = d.spread || [-0.34, -0.17, 0, 0.17, 0.34];
          for (const off of spread) {
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: Math.cos(base + off) * (d.speed || 295),
              vy: Math.sin(base + off) * (d.speed || 295),
              r: 8,
              color: d.color || "#72efdd",
              shape: d.shape || "octa",
              bounces: d.bounces || 0,
              boomAt: d.boomAt || 0,
              life: 2.5,
            });
          }
          b.actStep++;
          if (b.actStep >= (d.count || 2)) {
            b.actType = null;
          } else {
            b.actTimer = d.interval || 0.55;
          }
        }
        return true;
      }

      if (b.actType === "zigzag") {
        // Серия резких зигзаг-рывков с веером/следом
        if (b.actStep % 2 === 0) {
          b.vx *= 0.8;
          b.vy *= 0.8;
          if (b.actTimer <= 0) {
            const toP = Math.atan2(p.y - b.y, p.x - b.x);
            const sideOff = (b.actStep / 2) % 2 === 0 ? (d.off || 0.22) : -(d.off || 0.22);
            d.dx = Math.cos(toP + sideOff);
            d.dy = Math.sin(toP + sideOff);
            b.actStep++;
            b.actTimer = d.dashDur || 0.34;
            sfx.roll();
          }
        } else {
          b.vx = d.dx * (d.spd || 460) * slowMult;
          b.vy = d.dy * (d.spd || 460) * slowMult;
          if (d.trail && Math.random() < dt * 22) {
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: randRange(-35, 35),
              vy: randRange(-35, 35),
              r: 7,
              color: d.color || "#72efdd",
              shape: d.shape || "octa",
              life: 1.8,
            });
          }
          if (b.actTimer <= 0) {
            if (d.endSlash) {
              const base = Math.atan2(p.y - b.y, p.x - b.x);
              for (let k = -2; k <= 2; k++) {
                this.spawnBossShot({
                  x: b.x,
                  y: b.y,
                  vx: Math.cos(base + k * 0.2) * 305,
                  vy: Math.sin(base + k * 0.2) * 305,
                  r: 8,
                  color: d.color || "#ff9f1c",
                  life: 2.3,
                });
              }
            }
            b.actStep++;
            if (b.actStep >= (d.dashes || 3) * 2) {
              b.actType = null;
            } else {
              b.actTimer = d.pause || 0.22;
            }
          }
        }
        return true;
      }

      if (b.actType === "pulse_rings") {
        // Концентрические пульсы с разным смещением
        b.vx *= 0.85;
        b.vy *= 0.85;
        if (b.actTimer <= 0) {
          const cnt = d.count || 12;
          const off = b.actStep * (Math.PI / cnt);
          const spd = (d.speed || 240) + b.actStep * (d.speedStep || 20);
          for (let k = 0; k < cnt; k++) {
            const a = off + (Math.PI * 2 * k) / cnt;
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              r: 7.5,
              color: d.color || "#ff4d6d",
              shape: d.shape || null,
              curve: d.curve ? (b.actStep % 2 === 0 ? d.curve : -d.curve) : 0,
              life: 2.7,
            });
          }
          sfx.hit();
          b.actStep++;
          if (b.actStep >= (d.waves || 3)) {
            b.actType = null;
          } else {
            b.actTimer = d.interval || 0.36;
          }
        }
        return true;
      }

      if (b.actType === "void_rifts") {
        // Портальные разломы по углам, стреляющие залпами к игроку
        b.vx *= 0.88;
        b.vy *= 0.88;
        if (b.actTimer <= 0) {
          const pts = d.points || [];
          for (const pt of pts) {
            const a = Math.atan2(p.y - pt.y, p.x - pt.x);
            this.spawnParticles(pt.x, pt.y, d.color || "#c77dff", 10, 110);
            for (const off of [-0.18, 0, 0.18]) {
              this.spawnBossShot({
                x: pt.x,
                y: pt.y,
                vx: Math.cos(a + off) * 285,
                vy: Math.sin(a + off) * 285,
                r: 7.5,
                color: d.color || "#c77dff",
                shape: "octa",
                life: 2.7,
              });
            }
          }
          sfx.finger();
          b.actStep++;
          if (b.actStep >= (d.waves || 2)) {
            b.actType = null;
          } else {
            b.actTimer = 0.65;
          }
        }
        return true;
      }

      if (b.actType === "dual_spiral") {
        // Двойная противоположная или реверсивная спираль
        b.vx *= 0.85;
        b.vy *= 0.85;
        d.tick = (d.tick || 0) - dt;
        d.angA = (d.angA || 0) + dt * (d.speedA || 4.8);
        d.angB = (d.angB || 0) - dt * (d.speedB || 4.8);
        if (d.reverseAt && !d._rev && b.actTimer <= d.reverseAt) {
          d._rev = true;
          d.speedA = -(d.speedA || 4.8);
          d.speedB = -(d.speedB || 4.8);
          this.shockwaves.push({
            x: b.x,
            y: b.y,
            r: 12,
            maxR: 150,
            color: "#ffd166",
            life: 0.28,
            maxLife: 0.28,
          });
        }
        if (d.tick <= 0) {
          d.tick = d.interval || 0.12;
          const arms = d.arms || 2;
          for (let k = 0; k < arms; k++) {
            const a1 = d.angA + (k * Math.PI * 2) / arms;
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: Math.cos(a1) * (d.shotSpd || 240),
              vy: Math.sin(a1) * (d.shotSpd || 240),
              r: 7,
              color: d.colA || "#72efdd",
              shape: d.shape || "octa",
              life: 2.8,
            });
            if (d.dual) {
              const a2 = d.angB + (k * Math.PI * 2) / arms;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a2) * (d.shotSpd || 240),
                vy: Math.sin(a2) * (d.shotSpd || 240),
                r: 7,
                color: d.colB || "#4cc9f0",
                shape: d.shape || "octa",
                life: 2.8,
              });
            }
          }
        }
        if (b.actTimer <= 0) {
          b.actType = null;
        }
        return true;
      }

      if (b.actType === "hold_beam") {
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.actTimer <= 0) b.actType = null;
        return true;
      }

      b.actType = null;
      return false;
    }

    updateBossAI(b, dt, dx, dy, dist, slowMult, room, smart, target) {
      const p = target || this.player;
      const tier = b.floorTier || 0;
      const tierColors = [
        "#80ed99",
        "#ff7b00",
        "#34d399",
        "#f5c451",
        "#72efdd",
        "#ff595e",
        "#c77dff",
        "#f72585",
      ];
      this.triggerBossPhase2(b, tierColors[tier] || "#ff4d6d");

      const titanRate =
        this.activePacts && this.activePacts.has("titan") ? 0.75 : 1.0;
      const rage = (b.phase2 ? 0.76 : 1.0) * titanRate;

      // Обработка активной очереди выстрелов (burst)
      if (b.burstLeft > 0) {
        b.burstTimer -= dt;
        if (b.burstTimer <= 0) {
          b.burstLeft--;
          b.burstTimer = b.burstInterval || 0.14;
          const base = Math.atan2(
            p.y + p.vy * 0.16 - b.y,
            p.x + p.vx * 0.16 - b.x,
          );
          const spread = b.burstSpread || [-0.2, 0, 0.2];
          for (const off of spread) {
            const spd = b.burstSpeed || 295;
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: Math.cos(base + off) * spd,
              vy: Math.sin(base + off) * spd,
              r: b.burstR || 8,
              color: b.burstColor || "#ff7b00",
              shape: b.burstShape || null,
              life: 2.5,
            });
          }
          sfx.hit();
        }
      }

      // Прыжок босса (Матка Ржавчины / Кузнец Шлака)
      if (b.jumpHeight > 0 || b.jumpVel !== 0) {
        b.jumpHeight += b.jumpVel * dt;
        b.jumpVel -= 780 * dt;
        if (b.jumpHeight <= 0) {
          b.jumpHeight = 0;
          b.jumpVel = 0;
          pushOutOfObstacles(b, room);
          this.shake(10, 0.24);
          sfx.bombExplode();
          const landCol = b.jumpLandColor || tierColors[tier] || "#ff7b00";
          this.shockwaves.push({
            x: b.x,
            y: b.y,
            r: 12,
            maxR: 145,
            color: landCol,
            life: 0.3,
            maxLife: 0.3,
          });
          if (b.jumpSpawnPuddle) {
            this.spawnBossZone({
              x: b.x,
              y: b.y,
              r: 64,
              timer: 0.05,
              active: 3.4,
              puddle: true,
              color: "#ff595e",
              cause: "Сгорел в луже расплавленного шлака",
            });
          }
          const cnt = b.phase2 ? 14 : 10;
          const off = (b.jumpsLeft || 0) * (Math.PI / cnt);
          for (let k = 0; k < cnt; k++) {
            const a = off + (Math.PI * 2 * k) / cnt;
            this.spawnBossShot({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * 245,
              vy: Math.sin(a) * 245,
              r: 8,
              color: landCol,
              life: 2.6,
            });
          }
          if (b.jumpsLeft > 0) {
            b.jumpsLeft--;
            b.jumpVel = 360;
          } else {
            b.jumpSpawnPuddle = false;
          }
        }
      }

      // Стандартный рывок босса (если активен)
      if (b.dashWindup > 0) {
        b.dashWindup -= dt;
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.dashWindup <= 0) {
          b.dashTimer = 0.42;
          const lx = p.x + p.vx * 0.16 - b.x,
            ly = p.y + p.vy * 0.16 - b.y;
          const ll = Math.hypot(lx, ly) || 1;
          b.dashX = lx / ll;
          b.dashY = ly / ll;
          sfx.roll();
        }
      } else if (b.dashTimer > 0) {
        b.dashTimer -= dt;
        b.vx = b.dashX * (b.speed * 3.25) * slowMult;
        b.vy = b.dashY * (b.speed * 3.25) * slowMult;
        if (b.dashDropZones && Math.random() < dt * 7) {
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 44,
            timer: 0.65,
            active: 0.25,
            color: tierColors[tier] || "#80ed99",
            cause: "Подорвался на мине босса",
          });
        }
        if (b.dashTimer <= 0) {
          if (b.dashesLeft > 0) {
            b.dashesLeft--;
            b.dashWindup = 0.22;
          } else {
            b.dashDropZones = false;
          }
        }
      } else if (this.tickBossActiveAction(b, dt, p, room, slowMult)) {
        // Активное спецдействие босса управляет движением само
      } else {
        const dirX = b.jumpHeight > 0 ? dx / dist : smart.x;
        const dirY = b.jumpHeight > 0 ? dy / dist : smart.y;
        const spd = b.speed * slowMult * (b.jumpHeight > 0 ? 1.85 : 0.88);
        b.vx += (dirX * spd - b.vx) * Math.min(1, dt * 6);
        b.vy += (dirY * spd - b.vy) * Math.min(1, dt * 6);
      }

      // Запуск следующей НЕПОВТОРЯЮЩЕЙСЯ атаки из 5 уникальных
      b.phaseTimer -= dt * slowMult;
      const busy =
        b.actType ||
        b.jumpHeight > 0 ||
        b.dashTimer > 0 ||
        b.dashWindup > 0 ||
        b.burstLeft > 0;
      if (b.phaseTimer <= 0 && !busy) {
        const atk = this.pickBossAttack(b, 5);
        const baseA = Math.atan2(dy, dx);
        b.phaseTimer = Math.max(0.85, (1.72 - Math.min(6, tier) * 0.08) * rage);

        if (tier === 0) {
          // === ЭТАЖ I: МАТКА РЖАВЧИНЫ (5 уникальных атак) ===
          if (atk === 0) {
            const list = [];
            const cnt = b.phase2 ? 4 : 3;
            for (let k = 0; k < cnt; k++) {
              const a = (Math.PI * 2 * k) / cnt + Math.random() * 0.6;
              list.push({
                x: p.x + Math.cos(a) * (k === 0 ? 0 : 92),
                y: p.y + Math.sin(a) * (k === 0 ? 0 : 92),
                r: 48,
                timer: 0.72,
                active: 3.4,
                puddle: true,
                color: "#80ed99",
                cause: "Разъеден кислотой Матки Ржавчины",
              });
            }
            b.actType = "step_zones";
            b.actStep = 0;
            b.actTimer = 0.05;
            b.actData = { list, interval: 0.16 };
          } else if (atk === 1) {
            if (room.enemies.length < 3) {
              room.enemies.push(createEnemy("fly", b.x - 44, b.y, this.floorIndex, 1, false));
              if (b.phase2) room.enemies.push(createEnemy("fly", b.x + 44, b.y, this.floorIndex, 1, false));
            }
            const n = b.phase2 ? 5 : 3;
            for (let k = 0; k < n; k++) {
              const off = (k / Math.max(1, n - 1) - 0.5) * 0.85;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + off) * 235,
                vy: Math.sin(baseA + off) * 235,
                r: 9.5,
                color: "#70e000",
                splitAt: 0.75,
                splitCount: 4,
                splitSpeed: 215,
                splitColor: "#b5e48c",
                life: 2.0,
              });
            }
          } else if (atk === 2) {
            const n = b.phase2 ? 7 : 5;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 1.15;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + off) * 270,
                vy: Math.sin(baseA + off) * 270,
                r: 8,
                color: "#ccff33",
                bounces: 2,
                life: 3.6,
              });
            }
          } else if (atk === 3) {
            b.jumpVel = 365;
            b.jumpsLeft = b.phase2 ? 2 : 1;
            b.jumpLandColor = "#80ed99";
          } else {
            b.dashWindup = 0.34;
            b.dashesLeft = b.phase2 ? 1 : 0;
            b.dashDropZones = true;
          }
        } else if (tier === 1) {
          // === ЭТАЖ II: ОБСИДИАНОВЫЙ БУРИЛЬЩИК (5 уникальных атак) ===
          if (atk === 0) {
            b.actType = "burrow";
            b.actStep = 0;
            b.actTimer = b.phase2 ? 1.05 : 1.25;
            b.burrowed = b.actTimer;
            this.spawnParticles(b.x, b.y, "#8d6e63", 20, 150);
            sfx.bombExplode();
          } else if (atk === 1) {
            const list = [];
            const cnt = b.phase2 ? 7 : 5;
            for (let k = 0; k < cnt; k++) {
              const frac = (k + 0.5) / cnt;
              list.push({
                x: WALL_X + 75 + frac * (CANVAS_W - WALL_X * 2 - 150),
                y:
                  WALL_Y +
                  65 +
                  ((k % 2 === 0 ? frac : 1 - frac) * (CANVAS_H - WALL_Y * 2 - 130)),
                r: 52,
                timer: 0.72,
                active: 0.28,
                color: "#f4a261",
                burstCount: 4,
                burstSpeed: 215,
                cause: "Раздавлен камнепадом Бурильщика",
              });
            }
            b.actType = "step_zones";
            b.actStep = 0;
            b.actTimer = 0.05;
            b.actData = { list, interval: 0.14 };
          } else if (atk === 2) {
            b.actType = "drill_drift";
            b.actTimer = b.phase2 ? 1.5 : 1.15;
            b.actData = {
              dx: Math.cos(baseA),
              dy: Math.sin(baseA),
              spd: b.phase2 ? 395 : 345,
              emit: 0.08,
            };
            sfx.roll();
          } else if (atk === 3) {
            const n = b.phase2 ? 7 : 5;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 0.9;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + off) * 330,
                vy: Math.sin(baseA + off) * 330,
                r: 10.5,
                color: "#d4a373",
                shape: "box",
                accel: -0.75,
                splitAt: 0.85,
                splitCount: 4,
                splitSpeed: 225,
                splitColor: "#ff9f1c",
                life: 2.2,
              });
            }
          } else {
            const dirs = b.phase2
              ? [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, (5 * Math.PI) / 4, (3 * Math.PI) / 2, (7 * Math.PI) / 4]
              : [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
            for (const a of dirs) {
              this.spawnBossBeam({
                x: b.x,
                y: b.y,
                angle: a,
                len: 680,
                w: 22,
                timer: 0.72,
                active: 0.45,
                color: "#ff7b00",
                cause: "Сожжён сейсмическим разломом",
              });
            }
            b.actType = "hold_beam";
            b.actTimer = 0.85;
          }
        } else if (tier === 2) {
          // === ЭТАЖ III: ПЛАКАЛЬЩИК СКЛЕПА (5 уникальных атак) ===
          if (atk === 0) {
            const n = b.phase2 ? 6 : 4;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 1.2;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + off) * 310,
                vy: Math.sin(baseA + off) * 310,
                r: 9,
                color: "#72efdd",
                shape: "box",
                boomAt: 0.72,
                life: 2.4,
              });
            }
          } else if (atk === 1) {
            const pairs = b.phase2 ? 5 : 3;
            for (let k = 0; k < pairs; k++) {
              const spd = 225 + k * 28;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA - 0.65) * spd,
                vy: Math.sin(baseA - 0.65) * spd,
                r: 8,
                color: "#34d399",
                shape: "octa",
                curve: 0.85,
                life: 2.6,
              });
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + 0.65) * spd,
                vy: Math.sin(baseA + 0.65) * spd,
                r: 8,
                color: "#34d399",
                shape: "octa",
                curve: -0.85,
                life: 2.6,
              });
            }
          } else if (atk === 2) {
            this.spawnBossPull({
              x: b.x,
              y: b.y,
              r: 280,
              force: -230,
              active: 1.1,
              color: "#a7f3d0",
              followOwner: true,
              owner: b,
            });
            b.actType = "pulse_rings";
            b.actStep = 0;
            b.actTimer = 0.05;
            b.actData = {
              waves: b.phase2 ? 3 : 2,
              count: 10,
              speed: 225,
              interval: 0.42,
              color: "#a7f3d0",
              shape: "octa",
            };
            sfx.bkb();
          } else if (atk === 3) {
            this.spawnParticles(b.x, b.y, "#34d399", 20, 150);
            b.x = CANVAS_W - b.x;
            b.y = CANVAS_H - b.y;
            b.x = clamp(b.x, WALL_X + b.r + 20, CANVAS_W - WALL_X - b.r - 20);
            b.y = clamp(b.y, WALL_Y + b.r + 20, CANVAS_H - WALL_Y - b.r - 20);
            if (room.enemies.length < 3) {
              room.enemies.push(createEnemy("cultist", b.x, b.y + 38, this.floorIndex, 1, false));
            }
            for (let k = -1; k <= 1; k += 2) {
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + k * 0.8) * 180,
                vy: Math.sin(baseA + k * 0.8) * 180,
                r: 9,
                color: "#72efdd",
                homing: true,
                life: 3.1,
              });
            }
          } else {
            const horizontal = Math.random() < 0.5;
            const gap = randInt(2, 6);
            const total = 9;
            for (let k = 0; k < total; k++) {
              if (k === gap || k === gap + 1) continue;
              if (horizontal) {
                const sy = WALL_Y + 45 + (k / (total - 1)) * (CANVAS_H - WALL_Y * 2 - 90);
                const fromLeft = b.x < CANVAS_W / 2;
                this.spawnBossShot({
                  x: fromLeft ? WALL_X + 18 : CANVAS_W - WALL_X - 18,
                  y: sy,
                  vx: fromLeft ? 230 : -230,
                  vy: 0,
                  r: 9,
                  color: "#d8f3dc",
                  shape: "octa",
                  life: 3.8,
                });
              } else {
                const sx = WALL_X + 55 + (k / (total - 1)) * (CANVAS_W - WALL_X * 2 - 110);
                const fromTop = b.y < CANVAS_H / 2;
                this.spawnBossShot({
                  x: sx,
                  y: fromTop ? WALL_Y + 18 : CANVAS_H - WALL_Y - 18,
                  vx: 0,
                  vy: fromTop ? 225 : -225,
                  r: 9,
                  color: "#d8f3dc",
                  shape: "octa",
                  life: 3.8,
                });
              }
            }
          }
        } else if (tier === 3) {
          // === ЭТАЖ IV: ЧАСОВЩИК БЕЗДНЫ (5 уникальных атак) ===
          if (atk === 0) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + 0.55,
              rotSpeed: dir * (b.phase2 ? 1.15 : 0.85),
              len: 680,
              w: 20,
              timer: 0.72,
              active: 1.55,
              color: "#72efdd",
              followOwner: true,
              owner: b,
              cause: "Разрезан минутной стрелой Часовщика",
            });
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA - 0.55 + Math.PI,
              rotSpeed: -dir * 0.55,
              len: 680,
              w: 22,
              timer: 0.72,
              active: 1.55,
              color: "#f5c451",
              followOwner: true,
              owner: b,
              cause: "Разрезан часовой стрелой Часовщика",
            });
            b.actType = "hold_beam";
            b.actTimer = 1.9;
          } else if (atk === 1) {
            const n = b.phase2 ? 8 : 6;
            for (let k = 0; k < n; k++) {
              const a = baseA + (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 140,
                vy: Math.sin(a) * 140,
                r: 9,
                color: "#f5c451",
                shape: "box",
                accel: 1.05,
                bounces: 2,
                life: 3.4,
              });
            }
          } else if (atk === 2) {
            const cnt = b.phase2 ? 6 : 5;
            const list = [];
            for (let k = 0; k < cnt; k++) {
              const a = (Math.PI * 2 * k) / cnt;
              list.push({
                x: p.x + Math.cos(a) * 95,
                y: p.y + Math.sin(a) * 95,
                r: 44,
                timer: 0.82,
                active: 0.25,
                color: "#ffd166",
                cause: "Попал в часовую мину",
              });
            }
            b.actType = "step_zones";
            b.actStep = 0;
            b.actTimer = 0.04;
            b.actData = { list, interval: 0.1 };
          } else if (atk === 3) {
            b.burstLeft = b.phase2 ? 5 : 4;
            b.burstTimer = 0.02;
            b.burstInterval = 0.15;
            b.burstSpread = [-0.42, -0.21, 0, 0.21, 0.42];
            b.burstSpeed = 295;
            b.burstColor = "#72efdd";
            b.burstShape = "octa";
          } else {
            b.actType = "double_blink";
            b.actStep = 0;
            b.actTimer = 0.08;
            b.actData = {
              count: b.phase2 ? 3 : 2,
              interval: 0.52,
              color: "#f5c451",
              shape: "box",
              boomAt: 0.65,
              speed: 300,
            };
          }
        } else if (tier === 4) {
          // === ЭТАЖ V: ХРУСТАЛЬНАЯ ВДОВА (5 уникальных атак) ===
          if (atk === 0) {
            const n = b.phase2 ? 6 : 4;
            for (let k = 0; k < n; k++) {
              const a = baseA + (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 235,
                vy: Math.sin(a) * 235,
                r: 10,
                color: "#caf0f8",
                shape: "octa",
                splitAt: 0.68,
                splitCount: 6,
                splitSpeed: 215,
                splitColor: "#48cae4",
                splitShape: "octa",
                life: 2.0,
              });
            }
          } else if (atk === 1) {
            b.actType = "dual_spiral";
            b.actTimer = b.phase2 ? 1.65 : 1.25;
            b.actData = {
              dual: true,
              arms: 2,
              angA: baseA,
              angB: baseA,
              speedA: 4.5,
              speedB: 4.5,
              interval: 0.13,
              shotSpd: 245,
              colA: "#72efdd",
              colB: "#4cc9f0",
              shape: "octa",
            };
          } else if (atk === 2) {
            for (const off of [-0.34, 0, 0.34]) {
              this.spawnBossBeam({
                x: b.x,
                y: b.y,
                angle: baseA + off,
                len: 700,
                w: 18,
                timer: 0.68,
                active: 0.48,
                color: "#72efdd",
                cause: "Пронзён призменным лучом Вдовы",
              });
            }
            b.actType = "hold_beam";
            b.actTimer = 0.9;
          } else if (atk === 3) {
            const cnt = b.phase2 ? 6 : 4;
            for (let k = 0; k < cnt; k++) {
              const a = (Math.PI * 2 * k) / cnt;
              const sx = clamp(p.x + Math.cos(a) * 165, WALL_X + 24, CANVAS_W - WALL_X - 24);
              const sy = clamp(p.y + Math.sin(a) * 145, WALL_Y + 24, CANVAS_H - WALL_Y - 24);
              this.spawnBossShot({
                x: sx,
                y: sy,
                vx: 0,
                vy: 0,
                r: 8.5,
                color: "#90e0ef",
                shape: "octa",
                retargetAt: 0.65,
                retargetSpeed: 310,
                life: 2.8,
              });
            }
          } else {
            b.actType = "zigzag";
            b.actStep = 0;
            b.actTimer = 0.18;
            b.actData = {
              dashes: b.phase2 ? 4 : 3,
              spd: 465,
              dashDur: 0.32,
              pause: 0.18,
              off: 0.25,
              trail: true,
              color: "#72efdd",
              shape: "octa",
            };
          }
        } else if (tier === 5) {
          // === ЭТАЖ VI: КУЗНЕЦ ШЛАКА (5 уникальных атак) ===
          if (atk === 0) {
            const list = [];
            const rings = b.phase2 ? [95, 175, 255] : [100, 185];
            rings.forEach((rad, ri) => {
              const n = 5 + ri * 2;
              for (let k = 0; k < n; k++) {
                const a = ri * 0.4 + (Math.PI * 2 * k) / n;
                list.push({
                  x: b.x + Math.cos(a) * rad,
                  y: b.y + Math.sin(a) * rad,
                  r: 44,
                  timer: 0.65 + ri * 0.25,
                  active: 0.26,
                  color: ri % 2 === 0 ? "#ff595e" : "#ff9f1c",
                  cause: "Смят ударом наковальни",
                });
              }
            });
            for (const item of list) this.spawnBossZone(item);
            this.shake(10, 0.24);
            b.actType = "hold_beam";
            b.actTimer = 0.75;
          } else if (atk === 1) {
            const n = b.phase2 ? 5 : 4;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 1.0;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + off) * 260,
                vy: Math.sin(baseA + off) * 260,
                r: 11,
                color: "#ff595e",
                splitAt: 0.62,
                splitCount: 6,
                splitSpeed: 235,
                splitColor: "#ffd166",
                life: 1.9,
              });
            }
          } else if (atk === 2) {
            b.burstLeft = b.phase2 ? 7 : 5;
            b.burstTimer = 0.02;
            b.burstInterval = 0.1;
            b.burstSpread = [-0.26, -0.13, 0, 0.13, 0.26];
            b.burstSpeed = 320;
            b.burstColor = "#ff7b00";
          } else if (atk === 3) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA - dir * 0.75,
              rotSpeed: dir * (b.phase2 ? 1.25 : 0.95),
              len: 720,
              w: 32,
              timer: 0.72,
              active: 1.35,
              color: "#ff6b00",
              followOwner: true,
              owner: b,
              cause: "Расплавлен литейным лучом Кузнеца",
            });
            b.actType = "hold_beam";
            b.actTimer = 1.65;
          } else {
            b.jumpVel = 390;
            b.jumpsLeft = b.phase2 ? 2 : 1;
            b.jumpLandColor = "#ff7b00";
            b.jumpSpawnPuddle = true;
          }
        } else if (tier === 6) {
          // === ЭТАЖ VII: ИНКВИЗИТОР ЗАТМЕНИЯ (5 уникальных атак) ===
          if (atk === 0) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            for (let k = 0; k < 4; k++) {
              this.spawnBossBeam({
                x: b.x,
                y: b.y,
                angle: baseA + (Math.PI / 2) * k + Math.PI / 4,
                rotSpeed: dir * (b.phase2 ? 0.85 : 0.62),
                len: 720,
                w: 18,
                timer: 0.76,
                active: 1.65,
                color: "#f5c451",
                followOwner: true,
                owner: b,
                cause: "Осуждён крестом Затмения",
              });
            }
            b.actType = "hold_beam";
            b.actTimer = 1.95;
          } else if (atk === 1) {
            this.spawnBossPull({
              x: b.x,
              y: b.y,
              r: 310,
              force: 185,
              active: 1.55,
              color: "#c77dff",
              followOwner: true,
              owner: b,
            });
            b.actType = "pulse_rings";
            b.actStep = 0;
            b.actTimer = 0.25;
            b.actData = {
              waves: b.phase2 ? 3 : 2,
              count: 10,
              speed: 245,
              interval: 0.45,
              color: "#c77dff",
              curve: 0.45,
            };
          } else if (atk === 2) {
            const n = b.phase2 ? 10 : 7;
            for (let k = 0; k < n; k++) {
              const a = (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x + Math.cos(a) * 58,
                y: b.y + Math.sin(a) * 58,
                vx: Math.cos(a) * 95,
                vy: Math.sin(a) * 95,
                r: 8.5,
                color: "#f5c451",
                shape: "box",
                retargetAt: 0.45 + k * 0.14,
                retargetSpeed: 365,
                life: 3.4,
              });
            }
          } else if (atk === 3) {
            b.actType = "pillar_chase";
            b.actStep = 0;
            b.actTimer = 0.05;
            b.actData = {
              count: b.phase2 ? 7 : 5,
              interval: 0.26,
              r: 48,
              warn: 0.58,
              color: "#f5c451",
              burstCount: 4,
              burstSpeed: 215,
              cause: "Испепелён столбом Затмения",
            };
          } else {
            b.actType = "double_blink";
            b.actStep = 0;
            b.actTimer = 0.06;
            b.actData = {
              count: b.phase2 ? 3 : 2,
              interval: 0.5,
              color: "#c77dff",
              shape: "box",
              boomAt: 0.68,
              speed: 315,
            };
          }
        } else {
          // === ЭТАЖ VIII: ЛЕВИАФАН ПУСТОТЫ (5 уникальных атак) ===
          if (atk === 0) {
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA - 0.8,
              rotSpeed: 0.95,
              len: 750,
              w: 22,
              timer: 0.68,
              active: 1.35,
              color: "#f72585",
              followOwner: true,
              owner: b,
              cause: "Поглощён лучом Левиафана",
            });
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + 0.8,
              rotSpeed: -0.95,
              len: 750,
              w: 22,
              timer: 0.68,
              active: 1.35,
              color: "#4cc9f0",
              followOwner: true,
              owner: b,
              cause: "Поглощён лучом Левиафана",
            });
            b.actType = "hold_beam";
            b.actTimer = 1.65;
          } else if (atk === 1) {
            b.actType = "dual_spiral";
            b.actTimer = b.phase2 ? 1.85 : 1.45;
            b.actData = {
              dual: false,
              arms: b.phase2 ? 4 : 3,
              angA: baseA,
              speedA: 5.2,
              reverseAt: 0.72,
              interval: 0.11,
              shotSpd: 265,
              colA: "#c77dff",
              shape: "octa",
            };
          } else if (atk === 2) {
            this.spawnBossPull({
              x: b.x,
              y: b.y,
              r: 330,
              force: 205,
              active: 1.25,
              color: "#f72585",
              followOwner: true,
              owner: b,
            });
            this.spawnBossZone({
              x: b.x,
              y: b.y,
              r: 105,
              timer: 0.95,
              active: 0.3,
              color: "#f72585",
              cause: "Раздавлен коллапсом Пустоты",
            });
            const n = b.phase2 ? 10 : 8;
            for (let k = 0; k < n; k++) {
              const a = (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 245,
                vy: Math.sin(a) * 245,
                r: 8,
                color: "#4cc9f0",
                bounces: 2,
                life: 3.4,
              });
            }
          } else if (atk === 3) {
            b.actType = "void_rifts";
            b.actStep = 0;
            b.actTimer = 0.2;
            b.actData = {
              waves: b.phase2 ? 3 : 2,
              color: "#c77dff",
              points: [
                { x: WALL_X + 65, y: WALL_Y + 55 },
                { x: CANVAS_W - WALL_X - 65, y: WALL_Y + 55 },
                { x: WALL_X + 65, y: CANVAS_H - WALL_Y - 55 },
                { x: CANVAS_W - WALL_X - 65, y: CANVAS_H - WALL_Y - 55 },
              ],
            };
          } else {
            b.actType = "zigzag";
            b.actStep = 0;
            b.actTimer = 0.16;
            b.actData = {
              dashes: b.phase2 ? 4 : 3,
              spd: 495,
              dashDur: 0.32,
              pause: 0.16,
              off: 0.32,
              endSlash: true,
              color: "#f72585",
            };
          }
        }
      }
    }

    updateFinalBossAI(
      b,
      dt,
      dx,
      dy,
      dist,
      slowMult,
      room,
      smart,
      target,
    ) {
      const p = target || this.player;
      const styleColors = {
        mother: "#ff4d6d",
        gwyn: "#ff9f1c",
        ancient: "#4cc9f0",
        delirium: "#c77dff",
      };
      this.triggerBossPhase2(b, styleColors[b.bossStyle] || "#ffd166");

      const titanRate =
        this.activePacts && this.activePacts.has("titan") ? 0.75 : 1.0;
      const rage = (b.phase2 ? 0.75 : 1.0) * titanRate;

      if (b.bossStyle === "ancient") {
        b.x = CANVAS_W / 2;
        b.y = CANVAS_H / 2 - 20;
        b.vx = 0;
        b.vy = 0;
      }

      const activeHandled = this.tickBossActiveAction(b, dt, p, room, slowMult);
      if (!activeHandled && b.bossStyle !== "ancient") {
        const moveSpd = b.speed * slowMult * (b.bossStyle === "mother" ? 0.8 : 0.92);
        b.vx += (smart.x * moveSpd - b.vx) * Math.min(1, dt * 6.5);
        b.vy += (smart.y * moveSpd - b.vy) * Math.min(1, dt * 6.5);
      }

      b.phaseTimer -= dt * slowMult;
      if (b.phaseTimer <= 0 && !b.actType) {
        const atk = this.pickBossAttack(b, 5);
        const baseA = Math.atan2(dy, dx);
        b.phaseTimer = Math.max(0.82, 1.38 * rage);

        if (b.bossStyle === "mother") {
          // === ФИНАЛ I: МАТРИАРХ КОКОНА (5 уникальных атак) ===
          if (atk === 0) {
            const cols = b.phase2 ? 6 : 5;
            const rows = b.phase2 ? 4 : 3;
            for (let c = 0; c < cols; c++) {
              const x = WALL_X + 75 + (c / (cols - 1)) * (CANVAS_W - WALL_X * 2 - 150);
              this.spawnBossShot({
                x,
                y: WALL_Y + 14,
                vx: 0,
                vy: 235,
                r: 8,
                color: "#f3d5e0",
                life: 3.4,
              });
            }
            for (let r = 0; r < rows; r++) {
              const y = WALL_Y + 65 + (r / (rows - 1)) * (CANVAS_H - WALL_Y * 2 - 130);
              this.spawnBossShot({
                x: WALL_X + 14,
                y,
                vx: 245,
                vy: 0,
                r: 8,
                color: "#ff758f",
                life: 3.6,
              });
            }
          } else if (atk === 1) {
            const cnt = b.phase2 ? 6 : 4;
            const list = [];
            for (let k = 0; k < cnt; k++) {
              list.push({
                x: k === 0 ? p.x : randRange(WALL_X + 90, CANVAS_W - WALL_X - 90),
                y: k === 0 ? p.y : randRange(WALL_Y + 80, CANVAS_H - WALL_Y - 80),
                r: 48,
                timer: 0.78,
                active: 0.25,
                color: "#ff4d6d",
                burstCount: 4,
                burstSpeed: 245,
                burstOffset: k * 0.39,
                cause: "Раздавлен падением кокона",
              });
            }
            b.actType = "step_zones";
            b.actStep = 0;
            b.actTimer = 0.04;
            b.actData = { list, interval: 0.14 };
          } else if (atk === 2) {
            b.actType = "pulse_rings";
            b.actStep = 0;
            b.actTimer = 0.04;
            b.actData = {
              waves: 3,
              count: b.phase2 ? 14 : 10,
              speed: 230,
              speedStep: 25,
              interval: 0.34,
              color: "#ff4d6d",
              curve: 0.38,
            };
          } else if (atk === 3) {
            if (room.enemies.length < 4) {
              room.enemies.push(createEnemy("fly", b.x - 52, b.y, this.floorIndex, 1, false));
              room.enemies.push(createEnemy("fly", b.x + 52, b.y, this.floorIndex, 1, false));
            }
            for (let k = 0; k < 5; k++) {
              const spd = 235 + k * 24;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA - 0.58) * spd,
                vy: Math.sin(baseA - 0.58) * spd,
                r: 8.5,
                color: "#c9184a",
                curve: 0.78,
                life: 2.6,
              });
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + 0.58) * spd,
                vy: Math.sin(baseA + 0.58) * spd,
                r: 8.5,
                color: "#c9184a",
                curve: -0.78,
                life: 2.6,
              });
            }
          } else {
            const n = b.phase2 ? 8 : 6;
            for (let k = 0; k < n; k++) {
              const a = (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x + Math.cos(a) * 62,
                y: b.y + Math.sin(a) * 62,
                vx: Math.cos(a) * 90,
                vy: Math.sin(a) * 90,
                r: 8.5,
                color: "#ff758f",
                shape: "octa",
                retargetAt: 0.45 + k * 0.13,
                retargetSpeed: 355,
                life: 3.3,
              });
            }
          }
        } else if (b.bossStyle === "gwyn") {
          // === ФИНАЛ II: СОЛЯРИС, КОРОЛЬ ПЕПЛА (5 уникальных атак) ===
          if (atk === 0) {
            b.actType = "zigzag";
            b.actStep = 0;
            b.actTimer = 0.18;
            b.actData = {
              dashes: b.phase2 ? 4 : 3,
              spd: 500,
              dashDur: 0.32,
              pause: 0.18,
              off: 0.18,
              trail: true,
              endSlash: true,
              color: "#ff9f1c",
            };
          } else if (atk === 1) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA - dir * 1.05,
              rotSpeed: dir * (b.phase2 ? 1.45 : 1.15),
              len: 740,
              w: 28,
              timer: 0.68,
              active: 1.45,
              color: "#ffb703",
              followOwner: true,
              owner: b,
              cause: "Испепелён клинком Соляриса",
            });
            b.actType = "hold_beam";
            b.actTimer = 1.75;
          } else if (atk === 2) {
            const n = b.phase2 ? 10 : 8;
            for (let k = 0; k < n; k++) {
              const a = baseA + (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 245,
                vy: Math.sin(a) * 245,
                r: 10,
                color: "#ff7b00",
                splitAt: 0.65,
                splitCount: 4,
                splitSpeed: 235,
                splitColor: "#ffd166",
                life: 1.9,
              });
            }
          } else if (atk === 3) {
            b.actType = "pillar_chase";
            b.actStep = 0;
            b.actTimer = 0.04;
            b.actData = {
              count: b.phase2 ? 7 : 5,
              interval: 0.24,
              r: 52,
              warn: 0.58,
              puddle: true,
              active: 2.2,
              color: "#ff595e",
              cause: "Сожжён небесным пламенем Соляриса",
            };
          } else {
            const n = b.phase2 ? 8 : 6;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 1.45;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(baseA + off) * 320,
                vy: Math.sin(baseA + off) * 320,
                r: 9,
                color: "#ffd166",
                shape: "box",
                boomAt: 0.72,
                life: 2.5,
              });
            }
          }
        } else if (b.bossStyle === "ancient") {
          // === ФИНАЛ III: АРХИТЕКТОР МОНОЛИТА (5 уникальных атак) ===
          if (atk === 0) {
            const beams = b.phase2 ? 4 : 3;
            const dir = Math.random() < 0.5 ? 1 : -1;
            for (let k = 0; k < beams; k++) {
              this.spawnBossBeam({
                x: b.x,
                y: b.y,
                angle: baseA + 0.5 + (Math.PI * 2 * k) / beams,
                rotSpeed: dir * (b.phase2 ? 0.88 : 0.68),
                len: 740,
                w: 20,
                timer: 0.78,
                active: 1.8,
                color: "#4cc9f0",
                cause: "Разрезан гироскопом Монолита",
              });
            }
            b.actType = "hold_beam";
            b.actTimer = 2.1;
          } else if (atk === 1) {
            const parity = Math.random() < 0.5 ? 0 : 1;
            for (let gx = 0; gx < 5; gx++) {
              for (let gy = 0; gy < 3; gy++) {
                if ((gx + gy) % 2 !== parity) continue;
                this.spawnBossZone({
                  x: WALL_X + 85 + (gx / 4) * (CANVAS_W - WALL_X * 2 - 170),
                  y: WALL_Y + 75 + (gy / 2) * (CANVAS_H - WALL_Y * 2 - 150),
                  r: 56,
                  timer: 0.88,
                  active: 0.3,
                  color: "#72efdd",
                  cause: "Стёрт матрицей Архитектора",
                });
              }
            }
            b.actType = "hold_beam";
            b.actTimer = 0.95;
          } else if (atk === 2) {
            const n = b.phase2 ? 14 : 10;
            for (let k = 0; k < n; k++) {
              const a = baseA + (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 260,
                vy: Math.sin(a) * 260,
                r: 8,
                color: "#90e0ef",
                shape: "octa",
                bounces: 2,
                life: 3.6,
              });
            }
          } else if (atk === 3) {
            this.spawnBossPull({
              x: b.x,
              y: b.y,
              r: 360,
              force: -220,
              active: 1.3,
              color: "#4cc9f0",
            });
            if (room.enemies.length < 3) {
              room.enemies.push(
                createEnemy(
                  "turret",
                  CANVAS_W / 2 + (Math.random() < 0.5 ? -210 : 210),
                  CANVAS_H / 2,
                  this.floorIndex,
                  1,
                  false,
                ),
              );
            }
            for (let k = 0; k < 4; k++) {
              const a = (Math.PI / 2) * k + 0.4;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 190,
                vy: Math.sin(a) * 190,
                r: 9,
                color: "#72efdd",
                shape: "octa",
                homing: true,
                life: 3.1,
              });
            }
          } else {
            const n = b.phase2 ? 10 : 8;
            for (let k = 0; k < n; k++) {
              const a = (Math.PI * 2 * k) / n;
              this.spawnBossShot({
                x: b.x + Math.cos(a) * 76,
                y: b.y + Math.sin(a) * 76,
                vx: Math.cos(a) * 115,
                vy: Math.sin(a) * 115,
                r: 8.5,
                color: "#ffd166",
                shape: "octa",
                retargetAt: 0.55 + k * 0.11,
                retargetSpeed: 350,
                life: 3.4,
              });
            }
          }
        } else {
          // === ФИНАЛ IV: АРХИВ БЕЗУМИЯ (5 уникальных атак) ===
          if (atk === 0) {
            b.actType = "double_blink";
            b.actStep = 0;
            b.actTimer = 0.06;
            b.actData = {
              count: b.phase2 ? 4 : 3,
              interval: 0.46,
              color: "#c77dff",
              shape: "octa",
              bounces: 1,
              speed: 310,
            };
          } else if (atk === 1) {
            b.actType = "dual_spiral";
            b.actTimer = b.phase2 ? 2.0 : 1.6;
            b.actData = {
              dual: true,
              arms: 2,
              angA: baseA,
              angB: baseA + 0.4,
              speedA: 5.5,
              speedB: 4.2,
              reverseAt: 0.85,
              interval: 0.11,
              shotSpd: 265,
              colA: "#ff4d6d",
              colB: "#4cc9f0",
              shape: "octa",
            };
          } else if (atk === 2) {
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA - 0.85,
              rotSpeed: 1.05,
              len: 760,
              w: 22,
              timer: 0.66,
              active: 1.35,
              color: "#ff4d6d",
              followOwner: true,
              owner: b,
              cause: "Разрезан сбоем Архива",
            });
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + 0.85,
              rotSpeed: -1.05,
              len: 760,
              w: 22,
              timer: 0.66,
              active: 1.35,
              color: "#ffd166",
              followOwner: true,
              owner: b,
              cause: "Разрезан сбоем Архива",
            });
            b.actType = "hold_beam";
            b.actTimer = 1.65;
          } else if (atk === 3) {
            const n = b.phase2 ? 12 : 8;
            for (let k = 0; k < n; k++) {
              const a = baseA + (Math.PI * 2 * k) / n;
              const isBoom = k % 2 === 0;
              this.spawnBossShot({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * (isBoom ? 315 : 260),
                vy: Math.sin(a) * (isBoom ? 315 : 260),
                r: 8.5,
                color: isBoom ? "#ffd166" : "#c77dff",
                shape: "box",
                boomAt: isBoom ? 0.68 : 0,
                bounces: isBoom ? 0 : 2,
                life: 3.1,
              });
            }
          } else {
            this.spawnBossPull({
              x: CANVAS_W / 2,
              y: CANVAS_H / 2,
              r: 360,
              force: 185,
              active: 1.6,
              color: "#c77dff",
            });
            b.actType = "pillar_chase";
            b.actStep = 0;
            b.actTimer = 0.08;
            b.actData = {
              count: b.phase2 ? 7 : 5,
              interval: 0.24,
              r: 50,
              warn: 0.62,
              color: "#c77dff",
              burstCount: 4,
              burstSpeed: 230,
              cause: "Стёрт сингулярностью Архива",
            };
          }
        }
      }
    }

    updatePickupsAndPortals(dt, room) {
      const p = this.player;
      const living = this.getLivingPlayers();
      if (living.length === 0) return;

      for (const ped of room.pedestals) {
        if (ped.taken) continue;
        const actor = living.find(
          (a) => Math.hypot(a.x - ped.x, a.y - ped.y) < 34,
        );
        if (!actor) continue;

        if (ped.bloodCost > 0) {
          if (actor.maxHp >= 4) {
            actor.maxHp -= 2;
            actor.hp = Math.min(actor.hp, actor.maxHp);
            sfx.hurt();
            this.spawnParticles(actor.x, actor.y, "#e63946", 18, 150);
          } else if ((actor.soulHearts || 0) >= 6) {
            actor.soulHearts -= 4;
            sfx.hurt();
            this.spawnParticles(actor.x, actor.y, "#4cc9f0", 18, 150);
          } else {
            const nowMs = performance.now();
            if (!ped._warnTs || nowMs - ped._warnTs > 1100) {
              ped._warnTs = nowMs;
              this.addFloatText(ped.x, ped.y - 26, "МАЛО ЗДОРОВЬЯ ДЛЯ СДЕЛКИ!", "#ff4d6d");
            }
            continue;
          }
        } else if (ped.price > 0) {
          if (p.coins < ped.price) continue;
          p.coins -= ped.price;
        }
        ped.taken = true;
        if (room.type === "shop") room.shopPedestalSold = true;
        if (ped.exclusiveGroup) {
          for (const otherPed of room.pedestals) {
            if (otherPed !== ped && otherPed.exclusiveGroup === ped.exclusiveGroup) {
              otherPed.taken = true;
              this.spawnParticles(otherPed.x, otherPed.y, "#590d22", 16, 110);
            }
          }
          if (room.altar) room.altar.state = "done";
        }
        const ownedSet =
          actor.slot === 0
            ? this.ownedItems
            : (actor.ownedItems || (actor.ownedItems = new Set()));
        const stacksMap =
          actor.slot === 0
            ? this.itemStacks
            : (actor.itemStacks || (actor.itemStacks = {}));
        const prevSynIds = new Set(
          getActiveSynergies(ownedSet).map((syn) => syn.id),
        );
        ped.item.apply(actor);
        if (ped.item.id === "ember_hearth" && actor.slot !== 0) {
          addBombs(p, 1);
          actor.bombs = Math.max(0, (actor.bombs || 0) - 1);
        }
        if (ped.item.id === "coin_bellows" && actor.slot !== 0) {
          addCoins(p, 5);
          actor.coins = Math.max(0, (actor.coins || 0) - 5);
        }
        clampPlayerResources(actor, p);
        ownedSet.add(ped.item.id);
        const newStack = (stacksMap[ped.item.id] || 0) + 1;
        stacksMap[ped.item.id] = newStack;
        const nowSyns = getActiveSynergies(ownedSet);
        actor.synergies = new Set(nowSyns.map((syn) => syn.id));
        const unlockedSyns = nowSyns.filter((syn) => !prevSynIds.has(syn.id));
        recordDiscovery(
          ped.item.id,
          nowSyns.map((syn) => syn.id),
        );
        if (unlockedSyns.length > 0) {
          unlockFeat("synergy_1", this.runUnlocks);
        }

        sfx.item();
        const whoPed =
          this.netRole !== "none"
            ? actor.slot === 0
              ? "[Хост] "
              : `[Игрок ${actor.slot + 1}] `
            : "";
        const rarInfo = ITEM_RARITIES[ped.item.rarity] || ITEM_RARITIES.common;
        const stackSuffix = newStack > 1 ? ` ×${newStack}` : "";
        if (unlockedSyns.length > 0) {
          const syn = unlockedSyns[0];
          this.showBanner(
            `СИНЕРГИЯ: ${syn.name.toUpperCase()}`,
            `${whoPed}${ped.item.name}${stackSuffix} • ${syn.desc}`,
            syn.color,
          );
          this.spawnParticles(ped.x, ped.y, syn.color, 34, 210);
        } else {
          this.showBanner(
            `${ped.item.name.toUpperCase()}${stackSuffix}`,
            `${whoPed}[${rarInfo.label}] ${ped.item.desc}`,
            ped.item.rarity === "legendary" || ped.item.rarity === "epic"
              ? rarInfo.color
              : ped.item.color,
          );
          this.spawnParticles(ped.x, ped.y, rarInfo.color, 24, 170);
        }
      }

      for (let i = room.pickups.length - 1; i >= 0; i--) {
        const pk = room.pickups[i];
        if (!pk.price) {
          for (const pl of living) {
            if (!pl.magnet) continue;
            const dx = pl.x - pk.x,
              dy = pl.y - pk.y,
              d = Math.hypot(dx, dy);
            if (d > 4 && d < 200) {
              const pull = 280 * dt;
              pk.x += (dx / d) * pull;
              pk.y += (dy / d) * pull;
              break;
            }
          }
        }
        const actor = living.find(
          (a) => Math.hypot(a.x - pk.x, a.y - pk.y) < 28,
        );
        if (!actor) continue;
        if (pk.price && p.coins < pk.price) continue;

        const whoPk =
          this.netRole !== "none"
            ? actor.slot === 0
              ? "[Хост] "
              : `[Игрок ${actor.slot + 1}] `
            : "";

        let taken = true;
        if (pk.kind === "coin") {
          if (p.coins < MAX_COINS) {
            addCoins(p, 1);
            sfx.coin();
            this.addFloatText(pk.x, pk.y - 12, "+1 Монета", "#ffd166");
          } else taken = false;
        } else if (pk.kind === "bomb" || pk.kind === "shop_bomb") {
          if (p.bombs < MAX_BOMBS) {
            addBombs(p, 1);
            sfx.coin();
            this.addFloatText(pk.x, pk.y - 12, "+1 Бомба", "#cbd5e1");
          } else taken = false;
        } else if (pk.kind === "heart" || pk.kind === "shop_heart") {
          if (actor.maxHp > 0 && actor.hp < actor.maxHp) {
            actor.hp = Math.min(actor.maxHp, actor.hp + 2);
            sfx.heart();
            this.addFloatText(pk.x, pk.y - 12, "+1 Сердце", "#ff595e");
          } else taken = false;
        } else if (pk.kind === "soul_heart" || pk.kind === "shop_soul") {
          if ((actor.soulHearts || 0) < getMaxSoulHearts(actor)) {
            addSoulHearts(actor, 2);
            sfx.soulHeart();
            this.addFloatText(pk.x, pk.y - 12, "+1 Душа", "#4cc9f0");
          } else taken = false;
        } else if (pk.kind === "shop_usable" && pk.usable) {
          actor.usableItem = pk.usable;
          sfx.item();
          this.showBanner(
            pk.usable.fullName.toUpperCase(),
            `${whoPk}${pk.usable.desc} (Нажми F)`,
            pk.usable.color,
          );
        } else if (pk.kind === "rune_dd") {
          actor.ddTimer = 14;
          sfx.item();
          this.showBanner(
            "РУНА ДВОЙНОГО УРОНА",
            `${whoPk}Урон x2 на 14 секунд!`,
            "#4cc9f0",
          );
        } else if (pk.kind === "rune_haste") {
          actor.hasteTimer = 12;
          sfx.item();
          this.showBanner(
            "РУНА УСКОРЕНИЯ",
            `${whoPk}Максимальная скорость на 12 сек!`,
            "#ff4d6d",
          );
        } else if (pk.kind === "rune_regen") {
          actor.regenTimer = 10;
          sfx.item();
          this.showBanner(
            "РУНА РЕГЕНЕРАЦИИ",
            `${whoPk}Быстрое восстановление Маны и Выносл.!`,
            "#52b788",
          );
        } else if (pk.kind === "chest_wood" || pk.kind === "chest_gold") {
          const isGold = pk.kind === "chest_gold";
          sfx.chest();
          this.spawnParticles(pk.x, pk.y, isGold ? "#ffd166" : "#d4a373", 24, 180);
          const gotCoins = addCoins(p, isGold ? randInt(2, 3) : randInt(1, 2));
          if (isGold) {
            const gotSoul = Math.random() < 0.55 ? addSoulHearts(actor, 2) : 0;
            if (Math.random() < 0.52) {
              const gotBomb = addBombs(p, 1);
              this.addFloatText(
                pk.x,
                pk.y - 18,
                `ЗОЛОТОЙ СУНДУК! +${gotCoins}$${gotSoul > 0 ? " +ДУША" : ""}${gotBomb > 0 ? " +БОМБА" : ""}`,
                "#ffd166",
              );
            } else {
              const runes = ["rune_dd", "rune_haste", "rune_regen"];
              addSafePickup(room, {
                kind: runes[randInt(0, 2)],
                x: pk.x + 28,
                y: pk.y,
              });
              this.addFloatText(
                pk.x,
                pk.y - 18,
                `ЗОЛОТОЙ СУНДУК! +${gotCoins}$${gotSoul > 0 ? " +ДУША" : ""} +РУНА`,
                "#ffd166",
              );
            }
          } else {
            const wr = Math.random();
            if (wr < 0.4) {
              const gotBomb = addBombs(p, 1);
              this.addFloatText(
                pk.x,
                pk.y - 16,
                `СУНДУК! +${gotCoins}$${gotBomb > 0 ? " +1 БОМБА" : ""}`,
                "#e9d8a6",
              );
            } else if (wr < 0.8) {
              addSafePickup(room, { kind: "heart", x: pk.x + 24, y: pk.y });
              this.addFloatText(pk.x, pk.y - 16, `СУНДУК! +${gotCoins}$ +СЕРДЦЕ`, "#e9d8a6");
            } else {
              this.addFloatText(pk.x, pk.y - 16, `СУНДУК! +${gotCoins}$`, "#e9d8a6");
            }
          }
        }

        if (taken) {
          if (pk.price) p.coins -= pk.price;
          const pkIdx = room.pickups.indexOf(pk);
          if (pkIdx !== -1) room.pickups.splice(pkIdx, 1);
        }
      }

      // Интерактивные алтари (Испытание Пепла / Кузница Пепла)
      if (room.altar && room.altar.state === "ready") {
        if (room.altar.kind === "challenge") {
          const inCircle = living.some(
            (a) => Math.hypot(a.x - room.altar.x, a.y - room.altar.y) < 56,
          );
          if (inCircle) {
            room.altar.holdTimer = (room.altar.holdTimer || 0) + dt;
            if (room.altar.holdTimer >= 0.85) {
              this.activateChallengeAltar(room);
            }
          } else {
            room.altar.holdTimer = Math.max(0, (room.altar.holdTimer || 0) - dt * 1.5);
          }
        } else if (room.altar.kind === "forge" && this.roomTransition <= 0) {
          for (const opt of room.altar.options || []) {
            if (opt.taken) continue;
            const actor = living.find(
              (a) => Math.hypot(a.x - opt.x, a.y - opt.y) < 28,
            );
            if (!actor) continue;
            const def = FORGE_BLESSINGS.find((b) => b.id === opt.id);
            if (!def) continue;
            opt.taken = true;
            room.altar.state = "done";
            if (def.id === "greed") {
              def.apply(actor, this);
            } else {
              for (const pl of this.getAllPlayers()) {
                if (pl && pl.alive) def.apply(pl, this);
              }
            }
            sfx.item();
            this.spawnParticles(opt.x, opt.y, def.color, 28, 190);
            this.showBanner(
              `КУЗНИЦА: ${def.name.toUpperCase()}`,
              def.desc,
              def.color,
            );
            break;
          }
        }
      }

      if (room.trapdoor) {
        if (room.trapdoor.readyTimer > 0) room.trapdoor.readyTimer -= dt;
        else if (
          living.some(
            (a) =>
              Math.hypot(a.x - room.trapdoor.x, a.y - room.trapdoor.y) <
              28,
          )
        ) {
          this.loadFloor(this.floorIndex + 1);
          return;
        }
      }

      for (const pt of room.endingPortals) {
        if (pt.readyTimer > 0) {
          pt.readyTimer -= dt;
          continue;
        }
        if (living.some((a) => Math.hypot(a.x - pt.x, a.y - pt.y) < 32)) {
          this.enterFinalArena(pt.endingId);
          return;
        }
      }
    }

    checkDoors(room) {
      if (room.enemies.length > 0 || this.roomTransition > 0) return;
      const p = this.player;
      const actors = this.getLivingPlayers();
      const offsets = [
        [0, 0],
        [26, 0],
        [-26, 0],
        [0, 22],
      ];

      const check = (dir, pred, nx, ny) => {
        const d = room.doors[dir];
        if (!d || !d.opened) return false;
        if (!actors.some(pred)) return false;
        this.currentRoomKey = d.targetKey;
        const nextRoom = this.currentRoom;
        const wasVisited = nextRoom.visited;
        nextRoom.visited = true;
        this.roomDamageTaken = false;
        if (nextRoom.enemies.length > 0) sfx.doorClose();
        if (!wasVisited && nextRoom.type === "altar" && nextRoom.altar) {
          const titleMap = {
            blood: "АЛТАРЬ КРОВИ",
            challenge: "АЛТАРЬ ИСПЫТАНИЯ",
            forge: "КУЗНИЦА ПЕПЛА",
          };
          const subMap = {
            blood: "Пожертвуй здоровьем ради редкого артефакта",
            challenge: "Встань в круг обелиска (или G), чтобы начать волну чемпионов",
            forge: "Выбери одно из двух благословений для всего отряда",
          };
          this.showBanner(
            titleMap[nextRoom.altar.kind] || "АЛТАРЬ ПЕПЛА",
            subMap[nextRoom.altar.kind] || "",
            "#ff9f1c",
          );
        }

        for (const pl of this.getAllPlayers()) {
          const [ox, oy] = offsets[pl.slot % offsets.length];
          pl.x = clamp(nx + ox, WALL_X + 20, CANVAS_W - WALL_X - 20);
          pl.y = clamp(ny + oy, WALL_Y + 20, CANVAS_H - WALL_Y - 20);
          pl.vx = 0;
          pl.vy = 0;
          pl.rollTimer = 0;
          pl.posHistory = [];
          pl.mantleActive = !!pl.holyMantle;
          if (
            !pl.isGhost &&
            pl.tarrasque &&
            pl.maxHp > 0 &&
            pl.hp < pl.maxHp
          ) {
            pl.hp++;
          }
        }

        this.tears = [];
        this.beams = [];
        this.enemyShots = [];
        this.bombs = [];
        this.hazards = [];
        this.dyingEnemies = [];
        this.roomTransition = 0.22;
        this.roomGraceTimer = nextRoom.enemies.length > 0 ? 0.5 : 0;
        this.timeFreezeTimer = 0;
        return true;
      };

      if (
        check(
          "N",
          (a) =>
            a.y <= WALL_Y + a.r + 3 && Math.abs(a.x - CANVAS_W / 2) < 34,
          CANVAS_W / 2,
          CANVAS_H - WALL_Y - p.r - 24,
        )
      )
        return;
      if (
        check(
          "S",
          (a) =>
            a.y >= CANVAS_H - WALL_Y - a.r - 3 &&
            Math.abs(a.x - CANVAS_W / 2) < 34,
          CANVAS_W / 2,
          WALL_Y + p.r + 24,
        )
      )
        return;
      if (
        check(
          "W",
          (a) =>
            a.x <= WALL_X + a.r + 3 && Math.abs(a.y - CANVAS_H / 2) < 34,
          CANVAS_W - WALL_X - p.r - 24,
          CANVAS_H / 2,
        )
      )
        return;
      check(
        "E",
        (a) =>
          a.x >= CANVAS_W - WALL_X - a.r - 3 &&
          Math.abs(a.y - CANVAS_H / 2) < 34,
        WALL_X + p.r + 24,
        CANVAS_H / 2,
      );
    }

    hurtPlayer(dmg, cause) {
      const p = this.player;
      if (p.isGhost || p.invuln > 0) return;
      if (p.mantleActive) {
        p.mantleActive = false;
        p.invuln = 0.95;
        sfx.bkb();
        this.spawnParticles(p.x, p.y, "#90e0ef", 18, 150);
        this.addFloatText(p.x, p.y - 24, "МАНТИЯ!", "#90e0ef");
        if (p.synergies && p.synergies.has("unbreakable_bastion")) {
          this.triggerFrostNova(p, this.currentRoom);
        }
        return;
      }
      const pTfEva =
        p.synergies &&
        p.synergies.has("thunder_fortress") &&
        Math.hypot(p.vx || 0, p.vy || 0) < 18
          ? 0.3
          : 0;
      const pEva = Math.min(0.85, (p.evasion || 0) + (p.refractTimer > 0 ? 0.4 : 0) + pTfEva);
      if (pEva > 0 && Math.random() < pEva) {
        this.addFloatText(p.x, p.y - 24, "УКЛОНЕНИЕ!", "#80ed99");
        p.invuln = 0.4;
        return;
      }
      p.invuln = this.activePacts && this.activePacts.has("fragile") ? 0.6 : 1.0;
      this.roomDamageTaken = true;
      this.combo = 0;
      this.comboTimer = 0;
      this.shake(8, 0.22);
      sfx.hurt();
      this.spawnParticles(p.x, p.y, "#e63946", 14, 140);
      if (this.activePacts && this.activePacts.has("blood")) {
        p.mana = Math.max(0, (p.mana || 0) - 15);
        p.stamina = Math.max(0, (p.stamina || 0) - 15);
        this.addFloatText(p.x, p.y - 40, "-15 МАНА/ВЫН.", "#ff4d6d");
      }
      if (this.activePacts && this.activePacts.has("greed") && (p.coins || 0) > 0) {
        const lostG = Math.min(2, p.coins);
        p.coins -= lostG;
        this.addFloatText(p.x, p.y - 52, `-${lostG}$ АЛЧНОСТЬ`, "#ffd166");
      }
      if (
        p.doubleDmgTaken &&
        !(p.synergies && p.synergies.has("unbreakable_bastion"))
      ) {
        dmg *= 2;
      }
      if (p.coinDamage && !(p.synergies && p.synergies.has("golden_fever"))) {
        const lost = Math.min(3, p.coins || 0);
        if (lost > 0) {
          p.coins -= lost;
          this.addFloatText(p.x, p.y - 32, `-${lost}$ ВЕСЫ`, "#f4b400");
        }
      }
      if (p.frostNovaOnHit) {
        this.triggerFrostNova(p, this.currentRoom);
      }
      if (p.thornBurstOnHit) {
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI * 2 * k) / 8;
          this.tears.push({
            ownerSlot: 0,
            x: p.x + Math.cos(a) * 14,
            y: p.y + Math.sin(a) * 14,
            vx: Math.cos(a) * 440,
            vy: Math.sin(a) * 440,
            r: 8,
            life: 0.9,
            bounces: 0,
            hitSet: new Set(),
            poison: true,
            color: "#80ed99",
            bonusDmg: 12 + p.damage * 1.8,
            useBonusDmg: true,
          });
        }
      }

      if (p.soulHearts > 0) {
        const take = Math.min(p.soulHearts, dmg);
        p.soulHearts -= take;
        dmg -= take;
      }
      if (dmg > 0) p.hp = Math.max(0, p.hp - dmg);

      if (p.hp <= 0 && p.soulHearts <= 0) {
        if (p.aegis) {
          p.aegis = false;
          p.hp = p.maxHp > 0 ? p.maxHp : 0;
          p.soulHearts = p.maxHp > 0 ? 2 : 6;
          p.invuln = 2.5;
          sfx.item();
          this.showBanner(
            "ПЕЧАТЬ ФЕНИКСА",
            "Ты восстал из пепла!",
            "#ffd166",
          );
          this.spawnParticles(p.x, p.y, "#ffd166", 32, 200);
          return;
        }
        const othersAlive = this.getLivingPlayers().some(
          (pl) => pl.slot !== 0,
        );
        if (this.netRole !== "none" && othersAlive) {
          p.isGhost = true;
          p.brimCharging = false;
          p.brimCharge = 0;
          this.spawnParticles(p.x, p.y, "#90e0ef", 26, 170);
          this.showBanner(
            "ХОСТ СТАЛ ПРИЗРАКОМ",
            "Воскрешение после победы над боссом этажа",
            "#90e0ef",
          );
          return;
        }
        this.showDeath(cause);
      }
    }

    updateEndAnimation(dt) {
      if (this.endAnimTimer <= 0) return;
      this.endAnimTimer = Math.max(0, this.endAnimTimer - dt);
      this.endAnimElapsed += dt;
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.camKick > 0) this.camKick = Math.max(0, this.camKick - dt * 4.2);
      if (this.lightFlashTimer > 0) this.lightFlashTimer = Math.max(0, this.lightFlashTimer - dt);

      const me = this.getLocalPlayer ? this.getLocalPlayer() : this.player;
      for (const pl of this.getAllPlayers()) {
        if (!pl) continue;
        if (pl.animState === "dead") {
          pl.deathFall = Math.min(1, (pl.deathFall || 0) + dt);
        }
      }

      this.endAnimSparkCd -= dt;
      if (this.endAnimSparkCd <= 0 && me) {
        if (this.endAnimKind === "death") {
          this.endAnimSparkCd = 0.14;
          const col = Math.random() < 0.55 ? "#ff4d6d" : "#90e0ef";
          this.spawnParticles(me.x + randRange(-14, 14), me.y + randRange(-14, 14), col, 2, 75);
        } else if (this.endAnimKind === "victory") {
          this.endAnimSparkCd = 0.1;
          const col = Math.random() < 0.5 ? "#ffd166" : (this.endAnimColor || "#80ed99");
          this.spawnParticles(me.x + randRange(-55, 55), me.y + randRange(-45, 45), col, 3, 130);
        }
      }

      for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
        const de = this.dyingEnemies[i];
        de.life -= dt;
        de.hitFlash = Math.max(0, (de.life / Math.max(0.05, de.maxLife)) * 0.1);
        if (de.life <= 0) this.dyingEnemies.splice(i, 1);
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        if (pt.z !== undefined) {
          pt.vz = (pt.vz || 0) - 220 * dt;
          pt.z += pt.vz * dt;
          if (pt.z < 0) {
            pt.z = 0;
            pt.vz = Math.abs(pt.vz) * 0.35;
          }
        }
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.life -= dt;
        sw.r = sw.maxR * (1 - clamp(sw.life / sw.maxLife, 0, 1));
        if (sw.life <= 0) this.shockwaves.splice(i, 1);
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 28 * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    showDeath(cause) {
      gameState = STATE.DEAD;
      if (this._hud) {
        this._hud.prev.bossShown = false;
        this._hud.prev.bossName = "";
        this._hud.prev.bossPct = -1;
        this._hud.bossWrap?.classList.remove("show");
        if (this._hud.bossFill) this._hud.bossFill.style.width = "0%";
      } else {
        document.getElementById("boss-bar-wrap")?.classList.remove("show");
      }
      this.endAnimKind = "death";
      this.endAnimTimer = 2.6;
      this.endAnimElapsed = 0;
      this.endAnimColor = "#ff4d6d";
      this.endAnimSparkCd = 0.05;
      music.setDuck(0.45);
      sfx.death();
      this.shake(10, 0.36);
      this.flashLight("#ff2a5f", 0.45);
      for (const pl of this.getAllPlayers()) {
        if (!pl) continue;
        pl.animState = "dead";
        pl.deathFall = 0;
        pl.vx = 0;
        pl.vy = 0;
        pl.invuln = 0;
      }
      const fallen = this.getLocalPlayer();
      if (fallen) {
        this.spawnParticles(fallen.x, fallen.y, "#ff4d6d", 26, 175);
        this.spawnParticles(fallen.x, fallen.y, "#90e0ef", 12, 130);
        this.shockwaves.push({
          x: fallen.x,
          y: fallen.y,
          r: 10,
          maxR: 135,
          color: "#ff2a5f",
          life: 0.52,
          maxLife: 0.52,
        });
      }
      const me = this.getLocalPlayer();
      const myCharName =
        this.netRole === "client"
          ? CHARACTERS.find((c) => c.id === me.charId)?.name ||
            `Игрок ${this.mySlot + 1}`
          : this.charConfig.name;
      const myItemsCount =
        this.netRole === "client"
          ? getTotalItemStacks(me.itemStacks, me.ownedItems)
          : getTotalItemStacks(this.itemStacks, this.ownedItems);

      document.getElementById("death-cause").textContent =
        `${cause || "Персонаж погиб"}`;
      document.getElementById("death-char").textContent = myCharName;
      document.getElementById("death-floor").textContent =
        this.getFloorTitle();
      document.getElementById("death-level").textContent =
        this.player.level;
      document.getElementById("death-items").textContent = myItemsCount;
      document.getElementById("death-kills").textContent = this.kills;
      document.getElementById("death-secrets").textContent =
        this.secretsFound;
      if (!this.runRecorded) {
        this.runRecorded = true;
        trialsProfile.runs = (trialsProfile.runs || 0) + 1;
        saveTrialsProfile();
      }
      const dRew = document.getElementById("death-meta-reward");
      if (dRew) {
        if (this.runUnlocks && this.runUnlocks.length > 0) {
          dRew.textContent = `Новые подвиги: ${this.runUnlocks.join(" • ")}`;
          dRew.classList.remove("hidden");
        } else {
          dRew.classList.add("hidden");
        }
      }
      document.getElementById("death-screen").classList.remove("hidden");
      net.prepareDeathLobby(this, true);
      if (this.netRole === "host") {
        net.sendDeath(cause, this);
      }
    }

    showVictory(end) {
      gameState = STATE.VICTORY;
      if (this._hud) {
        this._hud.prev.bossShown = false;
        this._hud.prev.bossName = "";
        this._hud.prev.bossPct = -1;
        this._hud.bossWrap?.classList.remove("show");
        if (this._hud.bossFill) this._hud.bossFill.style.width = "0%";
      } else {
        document.getElementById("boss-bar-wrap")?.classList.remove("show");
      }
      this.endAnimKind = "victory";
      this.endAnimTimer = 3.4;
      this.endAnimElapsed = 0;
      this.endAnimColor = (end && end.portalColor) || "#ffd166";
      this.endAnimSparkCd = 0.05;
      music.setDuck(0.65);
      sfx.victory();
      this.flashLight(this.endAnimColor, 0.55);
      for (const pl of this.getAllPlayers()) {
        if (!pl || pl.isGhost) continue;
        pl.animState = "victory";
        pl.vx = 0;
        pl.vy = 0;
        this.spawnParticles(pl.x, pl.y, "#ffd166", 24, 195);
        this.spawnParticles(pl.x, pl.y, this.endAnimColor, 18, 165);
        this.shockwaves.push({
          x: pl.x,
          y: pl.y,
          r: 12,
          maxR: 175,
          color: this.endAnimColor,
          life: 0.62,
          maxLife: 0.62,
        });
      }
      const me = this.getLocalPlayer();
      const myCharName =
        this.netRole === "client"
          ? CHARACTERS.find((c) => c.id === me.charId)?.name ||
            `Игрок ${this.mySlot + 1}`
          : this.charConfig.name;
      const myItemsCount =
        this.netRole === "client"
          ? getTotalItemStacks(me.itemStacks, me.ownedItems)
          : getTotalItemStacks(this.itemStacks, this.ownedItems);
      const unlocked = getUnlockedEndings();

      document.getElementById("victory-badge").textContent = end.badge;
      document.getElementById("victory-title").textContent = end.title;
      document.getElementById("victory-lore").textContent = end.desc;
      document.getElementById("victory-char").textContent = myCharName;
      document.getElementById("victory-level").textContent =
        this.player.level;
      document.getElementById("victory-items").textContent = myItemsCount;
      document.getElementById("victory-unlocked").textContent =
        `${unlocked.length} / 4`;
      if (!this.runRecorded) {
        this.runRecorded = true;
        trialsProfile.runs = (trialsProfile.runs || 0) + 1;
        trialsProfile.wins = (trialsProfile.wins || 0) + 1;
        const heat = getHeatLevel(this.activePacts);
        if (heat > (trialsProfile.bestHeatWin || 0)) {
          trialsProfile.bestHeatWin = heat;
        }
        unlockFeat("victory_1", this.runUnlocks);
        if (heat >= 3) unlockFeat("heat_3_win", this.runUnlocks);
        saveTrialsProfile();
      }
      const vRew = document.getElementById("victory-meta-reward");
      if (vRew) {
        const parts = [];
        const heat = getHeatLevel(this.activePacts);
        if (heat > 0) parts.push(`Победа с Печатями ${heat}`);
        if (this.runUnlocks && this.runUnlocks.length > 0) {
          parts.push(`Открыто: ${this.runUnlocks.join(" • ")}`);
        }
        if (parts.length > 0) {
          vRew.textContent = parts.join(" • ");
          vRew.classList.remove("hidden");
        } else {
          vRew.classList.add("hidden");
        }
      }
      document
        .getElementById("victory-screen")
        .classList.remove("hidden");
      net.prepareVictoryLobby(this, true);
      if (this.netRole === "host") {
        net.sendVictory(end.id, this);
      }
    }

    // ================================================================
    // 9. ОТРИСОВКА МИРА (СПРАЙТЫ 5-Й ВЕРСИИ + ИСПРАВЛЕННЫЙ КУБИК + BRIMSTONE)
    // ================================================================
    render() {
      if (this.renderer3d) this.renderer3d.render(this);

      const dpr = this.renderer3d?.dpr || Math.min(window.devicePixelRatio || 1, 1.5);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Прозрачный 2D-слой поверх 3D для HUD, всплывающего текста и карты
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      this.renderEnemyHealthBars();
      this.renderBrimChargeBar();

      const mobileView = isMobileLayout();
      const ftMaxW = Math.min(mobileView ? 210 : 320, window.innerWidth - 28);
      const ftLineH = mobileView ? 15 : 22;
      for (const ft of this.floatingTexts) {
        const pos = this.renderer3d
          ? this.renderer3d.projectTo2D(ft.x, ft.y, 32)
          : { x: ft.x, y: ft.y };

        ctx.save();
        ctx.globalAlpha = clamp(ft.life * 1.4, 0, 1);
        ctx.font = mobileView
          ? "800 13px Rubik, sans-serif"
          : "800 19px Rubik, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#120a0d";
        ctx.lineWidth = mobileView ? 3 : 4.2;

        const txt = String(ft.text || "");
        const lines = [];
        if (ctx.measureText(txt).width <= ftMaxW) {
          lines.push(txt);
        } else {
          let curL = "";
          for (const w of txt.split(/\s+/)) {
            const nxt = curL ? `${curL} ${w}` : w;
            if (curL && ctx.measureText(nxt).width > ftMaxW) {
              lines.push(curL);
              curL = w;
            } else {
              curL = nxt;
            }
          }
          if (curL) lines.push(curL);
        }

        let maxLW = 0;
        for (const ln of lines) maxLW = Math.max(maxLW, ctx.measureText(ln).width);
        const drawX = clamp(pos.x, maxLW / 2 + 12, Math.max(maxLW / 2 + 12, window.innerWidth - maxLW / 2 - 12));
        const startY = pos.y - ((lines.length - 1) * ftLineH) / 2;
        ctx.fillStyle = ft.color;
        lines.forEach((ln, idx) => {
          const ly = startY + idx * ftLineH;
          ctx.strokeText(ln, drawX, ly);
          ctx.fillText(ln, drawX, ly);
        });
        ctx.restore();
      }

      this.renderIsaacHUD();
      this.renderItemPreview();
      if (isActionDown("map") || touchMapOpen) this.renderFullMap();
      this.renderMinimap();

      if (this.roomTransition > 0) {
        const a = clamp((this.roomTransition / 0.22) * 0.56, 0, 0.56);
        ctx.save();
        ctx.fillStyle = `rgba(8, 6, 12, ${a.toFixed(3)})`;
        ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
        ctx.restore();
      }
    }

    renderMinimap() {
      const cur = this.currentRoom;
      if (!cur) return;
      let visCount = 0;
      let lootCount = 0;
      for (const rm of this.rooms.values()) {
        if (rm.visited) {
          visCount++;
          if (
            rm.pedestals.some((pd) => !pd.taken) ||
            rm.pickups.some((pk) => pk.kind === "chest_wood" || pk.kind === "chest_gold")
          ) {
            lootCount++;
          }
        }
      }
      const mSig = `${this.floorIndex}|${this.currentRoomKey}|${this.secretsFound}|${this.inFinalArena ? 1 : 0}|${visCount}|${lootCount}`;
      if (mSig === this._lastMinimapSig) return;
      this._lastMinimapSig = mSig;

      // HiDPI буфер 204x136 для чёткой прорисовки миникарты
      if (miniCanvas.width !== 204 || miniCanvas.height !== 136) {
        miniCanvas.width = 204;
        miniCanvas.height = 136;
      }
      const W = 102;
      const H = 68;
      miniCtx.setTransform(2, 0, 0, 2, 0, 0);
      miniCtx.clearRect(0, 0, W, H);

      // Тонкая тактическая сетка фона
      miniCtx.fillStyle = "rgba(10, 12, 18, 0.55)";
      miniCtx.fillRect(0, 0, W, H);
      miniCtx.strokeStyle = "rgba(255, 255, 255, 0.04)";
      miniCtx.lineWidth = 0.5;
      for (let gx = 12; gx < W; gx += 16) {
        miniCtx.beginPath();
        miniCtx.moveTo(gx, 0);
        miniCtx.lineTo(gx, H);
        miniCtx.stroke();
      }
      for (let gy = 10; gy < H; gy += 12) {
        miniCtx.beginPath();
        miniCtx.moveTo(0, gy);
        miniCtx.lineTo(W, gy);
        miniCtx.stroke();
      }

      const cx = W / 2;
      const cy = H / 2;
      const rw = 14;
      const rh = 10;
      const stepX = rw + 3.5;
      const stepY = rh + 3.5;

      const visible = [];
      for (const [k, room] of this.rooms.entries()) {
        if (room.type === "secret" && !room.secretFound) continue;
        const seen =
          room.visited ||
          Object.values(room.doors).some(
            (d) => d && d.opened && this.rooms.get(d.targetKey)?.visited,
          );
        if (!seen && !this.inFinalArena) continue;
        visible.push([k, room]);
      }

      // Коридоры между соединёнными комнатами
      miniCtx.strokeStyle = "rgba(244, 234, 220, 0.34)";
      miniCtx.lineWidth = 2.2;
      for (const [, room] of visible) {
        const x1 = cx + (room.gx - cur.gx) * stepX;
        const y1 = cy + (room.gy - cur.gy) * stepY;
        for (const d of Object.values(room.doors)) {
          if (!d || !d.opened) continue;
          const nb = this.rooms.get(d.targetKey);
          if (!nb) continue;
          if (nb.type === "secret" && !nb.secretFound) continue;
          const x2 = cx + (nb.gx - cur.gx) * stepX;
          const y2 = cy + (nb.gy - cur.gy) * stepY;
          miniCtx.beginPath();
          miniCtx.moveTo(x1, y1);
          miniCtx.lineTo(x2, y2);
          miniCtx.stroke();
        }
      }

      // Комнаты с фаской, иконками и индикатором несобранного лута
      for (const [k, room] of visible) {
        const rx = cx + (room.gx - cur.gx) * stepX - rw / 2;
        const ry = cy + (room.gy - cur.gy) * stepY - rh / 2;
        const fogHidden = this.floorModId === "abyss_fog" && !room.visited;
        const isCur = k === this.currentRoomKey;

        let fill = "rgba(120, 108, 118, 0.36)";
        if (isCur) fill = "#f8fafc";
        else if (fogHidden) fill = "rgba(110, 100, 112, 0.36)";
        else if (room.type === "boss" || room.type === "final") fill = "#e63946";
        else if (room.type === "treasure") fill = "#f5c451";
        else if (room.type === "shop") fill = "#34d399";
        else if (room.type === "altar") fill = "#fb923c";
        else if (room.type === "crypt") fill = "#c026d3";
        else if (room.type === "secret") fill = "#c084fc";
        else if (room.visited) fill = "#7c7280";

        drawRoundRect(miniCtx, rx, ry, rw, rh, 2.2);
        miniCtx.fillStyle = fill;
        miniCtx.fill();

        // Внутренний блик и чёткая рамка
        if (room.visited || isCur) {
          miniCtx.fillStyle = "rgba(255,255,255,0.16)";
          miniCtx.fillRect(rx + 1, ry + 1, rw - 2, 1.5);
        }
        miniCtx.strokeStyle = isCur ? "#f5c451" : "rgba(10, 8, 14, 0.85)";
        miniCtx.lineWidth = isCur ? 1.4 : 0.9;
        drawRoundRect(miniCtx, rx, ry, rw, rh, 2.2);
        miniCtx.stroke();

        // Иконки особых комнат
        if (!fogHidden) {
          let mk = "";
          if (room.type === "boss" || room.type === "final") mk = "B";
          else if (room.type === "treasure") mk = "★";
          else if (room.type === "shop") mk = "$";
          else if (room.type === "altar") mk = "✦";
          else if (room.type === "crypt") mk = "☠";
          else if (room.type === "secret") mk = "?";
          if (mk) {
            miniCtx.fillStyle = isCur ? "#14171f" : "#120c18";
            miniCtx.font = "800 7px Rubik, sans-serif";
            miniCtx.textAlign = "center";
            miniCtx.textBaseline = "middle";
            miniCtx.fillText(mk, rx + rw / 2, ry + rh / 2 + 0.5);
          }
        }

        // Золотая точка в углу, если в посещённой комнате осталась награда
        const hasLoot =
          room.visited &&
          !isCur &&
          (room.pedestals.some((pd) => !pd.taken) ||
            room.pickups.some((pk) => pk.kind === "chest_wood" || pk.kind === "chest_gold"));
        if (hasLoot) {
          miniCtx.fillStyle = "#ffe066";
          miniCtx.beginPath();
          miniCtx.arc(rx + rw - 1.8, ry + 1.8, 1.6, 0, Math.PI * 2);
          miniCtx.fill();
        }
      }
    }

    // Статы слева (как Found HUD в Isaac) и собранные предметы справа (Extra HUD)
    renderIsaacHUD() {
      const p = this.getLocalPlayer();
      ctx.save();

      // --- ЛЕВАЯ ПАНЕЛЬ СТАТОВ ---
      const stats = [
        { lbl: "SPD", val: (p.speed / 235).toFixed(2), col: "#80ed99" },
        { lbl: "TRS", val: p.fireRate.toFixed(2), col: "#74c7ff" },
        {
          lbl: "DMG",
          val: (this.getEffectiveDamage(p) * (p.ddTimer > 0 ? 2 : 1)).toFixed(2),
          col: p.ddTimer > 0 ? "#66e3ff" : "#ff595e",
        },
        {
          lbl: "CRT",
          val: `${Math.round(p.critChance * 100)}%`,
          col: "#ffd166",
        },
      ];
      if (p.evasion > 0) {
        stats.push({
          lbl: "EVA",
          val: `${Math.round(p.evasion * 100)}%`,
          col: "#95d5b2",
        });
      }

      const mobile = isMobileLayout();
      if (mobile) {
        // Компактные статы в 2 столбца — никогда не наползают на кнопку Бомбы
        const colsS = 2;
        const rowsS = Math.ceil(stats.length / colsS);
        const colW = 62;
        const rowH = 14;
        const hudBotL = cachedHudRects.hudBottom || 42;
        const sx = 8,
          sy = Math.max(48, hudBotL + 6);
        const boxW = colsS * colW + 10;
        const boxH = rowsS * rowH + 8;

        ctx.fillStyle = "rgba(14, 16, 21, 0.66)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
        ctx.lineWidth = 1;
        drawRoundRect(ctx, sx, sy, boxW, boxH, 7);
        ctx.fill();
        ctx.stroke();

        ctx.font = "700 9px Rubik, sans-serif";
        ctx.textBaseline = "middle";
        stats.forEach((st, idx) => {
          const cIdx = idx % colsS;
          const rIdx = Math.floor(idx / colsS);
          const cx = sx + 5 + cIdx * colW;
          const cy = sy + 4 + rIdx * rowH + rowH / 2;
          ctx.textAlign = "left";
          ctx.fillStyle = st.col;
          ctx.fillText(st.lbl, cx, cy);
          ctx.textAlign = "right";
          ctx.fillStyle = "#f8efe2";
          ctx.fillText(st.val, cx + colW - 6, cy);
        });
      } else {
        const sx = 14,
          sy = 215,
          rowH = 26,
          boxW = 98,
          padX = 10,
          padY = 8;
        ctx.fillStyle = "rgba(14, 16, 21, 0.66)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
        ctx.lineWidth = 1;
        drawRoundRect(ctx, sx, sy - padY, boxW, stats.length * rowH + padY * 1.4, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = "700 13px Rubik, sans-serif";
        ctx.textBaseline = "middle";
        stats.forEach((st, idx) => {
          const y = sy + idx * rowH + 10;
          ctx.textAlign = "left";
          ctx.fillStyle = st.col;
          ctx.fillText(st.lbl, sx + padX, y);
          ctx.textAlign = "right";
          ctx.fillStyle = "#f8efe2";
          ctx.fillText(st.val, sx + boxW - padX, y);
        });
      }

      // --- ПРАВАЯ ПАНЕЛЬ СОБРАННЫХ ПРЕДМЕТОВ ---
      itemsExpandRect = null;
      const myItems =
        this.netRole === "client"
          ? p.ownedItems || new Set()
          : this.ownedItems;
      const ownedList = [];
      for (const id of myItems) {
        const found = ITEMS_BY_ID.get(id);
        if (found) ownedList.push(found);
      }

      if (ownedList.length > 0) {
        const cols = mobile ? 4 : 2;
        const maxRows = mobile ? 2 : 8;
        const maxSlots = cols * maxRows;
        const hasMore = mobile && ownedList.length > maxSlots;
        const cell = mobile ? 22 : 32;
        const iconSz = mobile ? 16 : 24;
        const visible = hasMore
          ? ownedList.slice(0, maxSlots - 1)
          : ownedList.slice(-maxSlots);
        const totalCells = hasMore ? maxSlots : visible.length;
        const usedCols = Math.min(cols, totalCells);
        const rows = Math.ceil(totalCells / cols);
        const startX = window.innerWidth - usedCols * cell - (mobile ? 10 : 18);
        let startY = mobile ? 48 : 112;
        if (cachedHudRects.hudBottom > 0 && cachedHudRects.hudRight > startX - 16) {
          startY = Math.max(startY, cachedHudRects.hudBottom + 10);
        }
        if (gameSettings.showFps && cachedHudRects.fpsBottom > 0) {
          startY = Math.max(startY, cachedHudRects.fpsBottom + 10);
        }
        const bPad = mobile ? 4 : 6;

        ctx.fillStyle = "rgba(14, 16, 21, 0.66)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
        ctx.lineWidth = 1;
        drawRoundRect(
          ctx,
          startX - bPad,
          startY - bPad,
          usedCols * cell + bPad * 2,
          rows * cell + bPad * 2,
          mobile ? 7 : 10,
        );
        ctx.fill();
        ctx.stroke();

        const myStacksPanel =
          this.netRole === "client"
            ? p.itemStacks || {}
            : this.itemStacks || {};
        visible.forEach((it, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const ix = startX + col * cell + cell / 2;
          const iy = startY + row * cell + cell / 2;
          drawItemIcon(ctx, it.icon, it.color, ix, iy, iconSz);
          const stCnt = myStacksPanel[it.id] || 1;
          if (stCnt > 1) {
            ctx.font = mobile ? "800 8px Rubik, sans-serif" : "800 10px Rubik, sans-serif";
            ctx.textAlign = "right";
            ctx.textBaseline = "bottom";
            ctx.fillStyle = "#0d0f14";
            ctx.fillText(`×${stCnt}`, ix + cell / 2 - 1, iy + cell / 2);
            ctx.fillStyle = "#fde047";
            ctx.fillText(`×${stCnt}`, ix + cell / 2 - 2, iy + cell / 2 - 1);
          }
        });

        // Клик по любому месту панели предметов (или ▼) открывает полноэкранный список со скроллом
        itemsExpandRect = {
          x: startX - bPad - 4,
          y: startY - bPad - 4,
          w: usedCols * cell + bPad * 2 + 8,
          h: rows * cell + bPad * 2 + 8,
        };
        if (hasMore) {
          const btnIdx = maxSlots - 1;
          const bCol = btnIdx % cols;
          const bRow = Math.floor(btnIdx / cols);
          const bx = startX + bCol * cell + 1;
          const by = startY + bRow * cell + 1;
          const bs = cell - 2;
          ctx.fillStyle = "rgba(255, 209, 102, 0.22)";
          ctx.strokeStyle = "#ffd166";
          ctx.lineWidth = 1.2;
          ctx.fillRect(bx, by, bs, bs);
          ctx.strokeRect(bx, by, bs, bs);
          ctx.fillStyle = "#ffd166";
          ctx.font = "800 11px Rubik, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("▼", bx + bs / 2, by + bs / 2 + 0.5);
        }
      }
      ctx.restore();
    }

    // Описание предмета и статов слева сверху перед подбором (как мод EID в Isaac)
    renderItemPreview() {
      const room = this.currentRoom;
      const p = this.getLocalPlayer();
      if (!room) return;

      let preview = null;
      let bestDist = 135;

      // Проверяем пьедесталы с пассивными предметами
      const myOwnedPrev =
        this.netRole === "client"
          ? p.ownedItems || new Set()
          : this.ownedItems;
      for (const ped of room.pedestals) {
        if (ped.taken) continue;
        const d = Math.hypot(p.x - ped.x, p.y - ped.y);
        if (d < bestDist) {
          bestDist = d;
          const potSyns = getPotentialSynergies(myOwnedPrev, ped.item.id);
          const synLine =
            potSyns.length > 0
              ? ` | Синергия: ${potSyns.map((s) => s.name).join(", ")}`
              : "";
          const rarObj = ITEM_RARITIES[ped.item.rarity] || ITEM_RARITIES.common;
          const myStacksPrev =
            this.netRole === "client"
              ? p.itemStacks || {}
              : this.itemStacks || {};
          const curSt = myStacksPrev[ped.item.id] || 0;
          const stackNote =
            curSt > 0 && (ped.item.maxStacks || 1) > 1
              ? ` • СТАК ×${curSt + 1}`
              : "";
          const baseTag =
            ped.bloodCost > 0
              ? (p.maxHp || 0) >= 4
                ? "СДЕЛКА КРОВИ (♥1)"
                : "СДЕЛКА КРОВИ (♦2)"
              : ped.item.risky && potSyns.length > 0
                ? "РИСКОВЫЙ • СИНЕРГИЯ!"
                : ped.item.risky
                  ? "РИСКОВЫЙ (+ / −)"
                  : potSyns.length > 0
                    ? "СИНЕРГИЯ!"
                    : "АРТЕФАКТ";
          preview = {
            name: ped.item.name + (curSt > 0 ? ` (×${curSt + 1})` : ""),
            desc: ped.item.desc + synLine,
            color:
              ped.item.rarity === "legendary" || ped.item.rarity === "epic"
                ? rarObj.color
                : ped.item.color,
            icon: ped.item.icon,
            price: ped.price || 0,
            risky: !!ped.item.risky,
            tags: ITEM_STAT_TAGS[ped.item.id] || null,
            tag: `${rarObj.label.toUpperCase()} • ${baseTag}${stackNote}`,
          };
        }
      }

      // Проверяем карманные юзабельные предметы в магазине
      for (const pk of room.pickups) {
        if (pk.kind !== "shop_usable" || !pk.usable) continue;
        const d = Math.hypot(p.x - pk.x, p.y - pk.y);
        if (d < bestDist) {
          bestDist = d;
          preview = {
            name: pk.usable.fullName,
            desc: pk.usable.desc,
            color: pk.usable.color,
            icon: null,
            price: pk.price || 0,
            tag: "КАРМАННЫЙ ПРЕДМЕТ [F]",
          };
        }
      }

      // Проверяем плиты Кузницы Пепла и Алтарь Испытания
      if (!preview && room.altar && room.altar.state === "ready") {
        if (room.altar.kind === "forge") {
          for (const opt of room.altar.options || []) {
            if (opt.taken) continue;
            const d = Math.hypot(p.x - opt.x, p.y - opt.y);
            if (d < bestDist) {
              const def = FORGE_BLESSINGS.find((b) => b.id === opt.id);
              if (def) {
                bestDist = d;
                preview = {
                  name: def.name,
                  desc: def.desc,
                  color: def.color,
                  icon: null,
                  price: 0,
                  tag: "КУЗНИЦА ПЕПЛА",
                };
              }
            }
          }
        } else if (room.altar.kind === "challenge") {
          const d = Math.hypot(p.x - room.altar.x, p.y - room.altar.y);
          if (d < 145) {
            preview = {
              name: "Алтарь Испытания",
              desc: "Встань в круг (или нажми G): победи волну чемпионов и получи артефакт, руну и сундук!",
              color: "#ff9f1c",
              icon: null,
              price: 0,
              tag: "ИСПЫТАНИЕ ПЕПЛА",
            };
          }
        }
      }

      if (!preview) return;

      // Перенос заголовка, подзаголовка, тегов и описания на строки (без обрезки)
      const mobPrev = isMobileLayout();
      const descFont = mobPrev ? "600 10px Rubik, sans-serif" : "600 12px Rubik, sans-serif";
      const titleFont = mobPrev ? "800 11px Rubik, sans-serif" : "800 13px Rubik, sans-serif";
      const tagFont = mobPrev ? "700 8px Rubik, sans-serif" : "700 9.5px Rubik, sans-serif";
      const chipFont = mobPrev ? "700 8.5px Rubik, sans-serif" : "700 10px Rubik, sans-serif";
      const lineH = mobPrev ? 13 : 16;
      const titleLineH = mobPrev ? 13 : 16;
      const subLineH = mobPrev ? 11 : 13;
      const boxW = mobPrev ? Math.min(240, window.innerWidth - 20) : 308;
      const pad = mobPrev ? 10 : 14;
      const maxW = boxW - pad * 2;
      const textOffX = mobPrev ? 33 : 42;
      const headMaxW = boxW - textOffX - pad;

      const wrapText = (str, font, maxWidth) => {
        ctx.font = font;
        const out = [];
        let curL = "";
        for (const w of String(str || "").split(/\s+/)) {
          const test = curL ? `${curL} ${w}` : w;
          if (curL && ctx.measureText(test).width > maxWidth) {
            out.push(curL);
            curL = w;
          } else {
            curL = test;
          }
        }
        if (curL) out.push(curL);
        return out.length ? out : [""];
      };

      ctx.save();
      const subTag =
        preview.price > 0
          ? `${preview.tag} • ${preview.price}$`
          : preview.tag;
      const titleLines = wrapText(preview.name, titleFont, headMaxW);
      const subLines = wrapText(subTag, tagFont, headMaxW);
      const lines = wrapText(preview.desc, descFont, maxW);

      // Предрасчёт многострочных тегов (+ / −)
      const chipH = mobPrev ? 13 : 16;
      const chipGap = 4;
      const chipLayout = [];
      let chipRows = 0;
      if (Array.isArray(preview.tags) && preview.tags.length > 0) {
        ctx.font = chipFont;
        let rx = 0;
        let rowIdx = 0;
        for (const [label, kind] of preview.tags) {
          const tw = Math.min(
            maxW,
            Math.ceil(ctx.measureText(label).width) + (mobPrev ? 8 : 10),
          );
          if (rx > 0 && rx + tw > maxW) {
            rowIdx++;
            rx = 0;
          }
          chipLayout.push({ label, kind, x: rx, row: rowIdx, w: tw });
          rx += tw + chipGap;
        }
        chipRows = rowIdx + 1;
      }

      const headerTop = mobPrev ? 7 : 10;
      const headerContentH =
        headerTop + titleLines.length * titleLineH + 2 + subLines.length * subLineH + 6;
      const headerH = Math.max(mobPrev ? 34 : 46, headerContentH);
      const tagBlockH = chipRows > 0 ? chipRows * (chipH + 4) + 2 : 0;
      const boxH = headerH + tagBlockH + lines.length * lineH + (mobPrev ? 8 : 10);
      const boxX = mobPrev ? Math.round((window.innerWidth - boxW) / 2) : 14;
      const boxY = mobPrev ? 48 : 82;

      ctx.fillStyle = "rgba(18, 20, 26, 0.92)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1;
      drawRoundRect(ctx, boxX, boxY, boxW, boxH, mobPrev ? 8 : 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = preview.color || "#f5c451";
      drawRoundRect(ctx, boxX + 1, boxY + 5, 3, boxH - 10, 2);
      ctx.fill();

      // Иконка предмета
      const iconX = boxX + (mobPrev ? 18 : 22);
      const iconY = boxY + Math.min(headerH / 2, mobPrev ? 18 : 26);
      if (preview.icon) {
        drawItemIcon(
          ctx,
          preview.icon,
          preview.color,
          iconX,
          iconY,
          mobPrev ? 19 : 26,
        );
      } else {
        ctx.fillStyle = preview.color;
        ctx.beginPath();
        ctx.arc(iconX, iconY, mobPrev ? 7 : 10, 0, Math.PI * 2);
        ctx.fill();
      }

      // Заголовок и подзаголовок с переносом
      const textX = boxX + textOffX;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = titleFont;
      ctx.fillStyle = preview.color || "#ffd166";
      titleLines.forEach((ln, idx) => {
        ctx.fillText(ln, textX, boxY + headerTop + idx * titleLineH);
      });

      ctx.font = tagFont;
      ctx.fillStyle = "#bcaaa4";
      const subStartY = boxY + headerTop + titleLines.length * titleLineH + 2;
      subLines.forEach((ln, idx) => {
        ctx.fillText(ln, textX, subStartY + idx * subLineH);
      });

      // Зелёные (+) и красные (−) теги характеристик с переносом на новые строки
      if (chipLayout.length > 0) {
        ctx.font = chipFont;
        const baseTy = boxY + headerH;
        for (const ch of chipLayout) {
          const tx = boxX + pad + ch.x;
          const ty = baseTy + ch.row * (chipH + 4);
          const isNeg = ch.kind === "n";
          ctx.fillStyle = isNeg ? "rgba(248, 113, 113, 0.2)" : "rgba(52, 211, 153, 0.18)";
          ctx.strokeStyle = isNeg ? "rgba(248, 113, 113, 0.5)" : "rgba(52, 211, 153, 0.45)";
          ctx.lineWidth = 1;
          drawRoundRect(ctx, tx, ty, ch.w, chipH, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isNeg ? "#fca5a5" : "#6ee7b7";
          ctx.fillText(ch.label, tx + (mobPrev ? 4 : 5), ty + (mobPrev ? 2 : 3));
        }
      }

      // Описание / статы
      ctx.font = descFont;
      ctx.fillStyle = "#f8efe2";
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, boxX + pad, boxY + headerH + tagBlockH + idx * lineH);
      });
      ctx.restore();
    }

    // Адаптивный список всех собранных предметов (по кнопке ▼ на телефоне)
    renderFullItemsModal() {
      const p = this.getLocalPlayer();
      const myItems =
        this.netRole === "client"
          ? p.ownedItems || new Set()
          : this.ownedItems;
      const ownedList = [];
      for (const id of myItems) {
        const found = ITEMS_BY_ID.get(id);
        if (found) ownedList.push(found);
      }

      const W = window.innerWidth;
      const H = window.innerHeight;
      const mob = isMobileLayout();

      // Окно помещается строго между левыми и правыми кнопками управления и ниже верхнего HUD
      const panelW = mob ? Math.min(W * 0.6, 460) : Math.min(W * 0.72, 680);
      const panelH = mob ? Math.min(H - 58, 276) : Math.min(H * 0.74, 420);
      const px = Math.round((W - panelW) / 2);
      const py = mob
        ? Math.max(48, Math.round((H - panelH) / 2 + 12))
        : Math.round((H - panelH) / 2);

      ctx.save();
      ctx.fillStyle = "rgba(8, 6, 10, 0.72)";
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "rgba(14, 10, 16, 0.96)";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = mob ? 1.8 : 2.5;
      ctx.fillRect(px, py, panelW, panelH);
      ctx.strokeRect(px, py, panelW, panelH);

      const headerH = mob ? 26 : 36;
      const footerH = mob ? 18 : 24;

      ctx.font = mob ? "800 11.5px Georgia" : "800 15px Georgia";
      ctx.fillStyle = "#ffd166";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `СОБРАННЫЕ ПРЕДМЕТЫ (${ownedList.length})`,
        W / 2,
        py + headerH / 2 + 1,
      );

      const padX = mob ? 8 : 14;
      const cols = mob ? 2 : 3;
      const cellW = (panelW - padX * 2) / cols;
      const cellH = mob ? 38 : 46;
      const startX = px + padX;
      const startY = py + headerH + 2;
      const listH = panelH - headerH - footerH - 4;

      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 4, startY, panelW - 8, listH);
      ctx.clip();

      const totalRows = Math.ceil(ownedList.length / cols);
      const contentH = totalRows * cellH;
      itemsMaxScrollY = Math.max(0, contentH - listH);
      itemsScrollY = clamp(itemsScrollY, 0, itemsMaxScrollY);
      itemsModalRect = { x: px, y: py, w: panelW, h: panelH };

      const iconSz = mob ? 16 : 22;
      const textOff = mob ? 24 : 32;
      const scrollPad = itemsMaxScrollY > 0 ? 10 : 0;
      const maxTextW = cellW - textOff - 6 - (scrollPad / cols);

      ownedList.forEach((it, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const ix = startX + col * cellW;
        const iy = startY + row * cellH - itemsScrollY;
        if (iy + cellH < startY || iy > startY + listH) return;

        drawItemIcon(
          ctx,
          it.icon,
          it.color,
          ix + (mob ? 11 : 15),
          iy + cellH / 2 - 2,
          iconSz,
        );

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.font = mob
          ? "700 9.5px Rubik, sans-serif"
          : "700 11px Rubik, sans-serif";
        ctx.fillStyle = it.color || "#ffd166";
        ctx.fillText(it.name, ix + textOff, iy + 3);

        // Аккуратный перенос описания до 2 строк без обрезки на полслове
        ctx.font = mob
          ? "400 8px Rubik, sans-serif"
          : "400 9.5px Rubik, sans-serif";
        ctx.fillStyle = "#d8c3a5";
        const words = it.desc.split(" ");
        let l1 = "";
        let l2 = "";
        for (const w of words) {
          if (!l2) {
            const t1 = l1 ? `${l1} ${w}` : w;
            if (ctx.measureText(t1).width <= maxTextW || !l1) {
              l1 = t1;
            } else {
              l2 = w;
            }
          } else {
            const t2 = `${l2} ${w}`;
            if (ctx.measureText(t2).width <= maxTextW - 8) {
              l2 = t2;
            } else if (!l2.endsWith("…")) {
              l2 += "…";
            }
          }
        }
        ctx.fillText(l1, ix + textOff, iy + (mob ? 14 : 17));
        if (l2) ctx.fillText(l2, ix + textOff, iy + (mob ? 23 : 28));
      });
      ctx.restore();

      // Полоса прокрутки справа, если предметы не помещаются по высоте
      if (itemsMaxScrollY > 0) {
        const sbW = 4;
        const sbX = px + panelW - sbW - 4;
        const sbY = startY + 2;
        const sbH = listH - 4;
        ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
        ctx.fillRect(sbX, sbY, sbW, sbH);
        const thumbH = Math.max(22, (listH / (listH + itemsMaxScrollY)) * sbH);
        const thumbY = sbY + (itemsScrollY / itemsMaxScrollY) * (sbH - thumbH);
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(sbX, thumbY, sbW, thumbH);
      }

      // Кнопка закрытия ✕ в правом верхнем углу окна
      const cSz = mob ? 20 : 24;
      const cX = px + panelW - cSz - 4;
      const cY = py + 3;
      itemsCloseRect = { x: cX - 4, y: cY - 4, w: cSz + 8, h: cSz + 8 };
      ctx.fillStyle = "rgba(255, 89, 94, 0.22)";
      ctx.strokeStyle = "#ff595e";
      ctx.lineWidth = 1.2;
      ctx.fillRect(cX, cY, cSz, cSz);
      ctx.strokeRect(cX, cY, cSz, cSz);
      ctx.fillStyle = "#ffccd5";
      ctx.font = mob ? "800 11px Rubik, sans-serif" : "800 13px Rubik, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("✕", cX + cSz / 2, cY + cSz / 2 + 0.5);

      ctx.font = mob
        ? "600 9px Rubik, sans-serif"
        : "600 11px Rubik, sans-serif";
      ctx.fillStyle = "#d8c3a5";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(
        itemsMaxScrollY > 0
          ? "Листай список вверх/вниз • Тап снаружи или ✕ чтобы закрыть"
          : "Нажми снаружи или ✕, чтобы закрыть",
        W / 2,
        py + panelH - (mob ? 6 : 9),
      );
      ctx.restore();
    }

    // Большая детализированная карта этажа при удержании Tab или по кнопке карты
    renderFullMap() {
      const cur = this.currentRoom;
      if (!cur) return;

      const W = window.innerWidth;
      const H = window.innerHeight;
      const mobMap = isMobileLayout();

      ctx.save();
      const panelW = mobMap ? Math.min(W * 0.66, 480) : Math.min(W * 0.74, 760);
      const panelH = mobMap ? Math.min(H * 0.7, 255) : Math.min(H * 0.7, 500);
      const px = (W - panelW) / 2;
      const py = mobMap ? Math.max(46, (H - panelH) / 2) : (H - panelH) / 2;

      // Фон и рамка панели с чертёжной сеткой
      ctx.fillStyle = "rgba(15, 18, 25, 0.95)";
      ctx.strokeStyle = "rgba(245, 196, 81, 0.28)";
      ctx.lineWidth = 1.4;
      drawRoundRect(ctx, px, py, panelW, panelH, mobMap ? 10 : 14);
      ctx.fill();
      ctx.stroke();

      // Заголовок + подзаголовок (модификатор этажа / Печати Тьмы)
      const curMod = this.floorModId ? FLOOR_MODIFIERS_BY_ID.get(this.floorModId) : null;
      const heatLvl = getHeatLevel(this.activePacts);
      const metaParts = [];
      if (curMod) metaParts.push(curMod.name);
      if (heatLvl > 0) metaParts.push(`Печати Тьмы: ${heatLvl}`);
      const hasMeta = metaParts.length > 0;

      ctx.font = mobMap ? "800 12px Rubik, sans-serif" : "800 16px Rubik, sans-serif";
      ctx.fillStyle = "#f8fafc";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `КАРТА: ${this.getFloorTitle().toUpperCase()}`,
        W / 2,
        py + (mobMap ? 16 : 24),
      );
      if (hasMeta) {
        ctx.font = mobMap ? "600 9px Rubik, sans-serif" : "600 11.5px Rubik, sans-serif";
        ctx.fillStyle = "#f5c451";
        ctx.fillText(metaParts.join("  •  "), W / 2, py + (mobMap ? 28 : 42));
      }

      // Перенос легенды внизу, чтобы текст никогда не выходил за края карты
      const legendStr = mobMap
        ? "★ Клад • $ Магазин • ✦ Алтарь • ☠ Склеп • ? Тайник • BOSS Босс"
        : "★ Сокровище  •  $ Магазин  •  ✦ Алтарь  •  ☠ Склеп  •  ? Секретка  •  BOSS Босс  •  ● Награда";
      const legFont = mobMap ? "600 9px Rubik, sans-serif" : "600 12px Rubik, sans-serif";
      ctx.font = legFont;
      const legLines = [];
      const legMaxW = panelW - 28;
      if (ctx.measureText(legendStr).width <= legMaxW) {
        legLines.push(legendStr);
      } else {
        const items = legendStr.split("•").map((s) => s.trim());
        let ln = "";
        for (const it of items) {
          const nxt = ln ? `${ln}  •  ${it}` : it;
          if (ln && ctx.measureText(nxt).width > legMaxW) {
            legLines.push(ln);
            ln = it;
          } else {
            ln = nxt;
          }
        }
        if (ln) legLines.push(ln);
      }
      const legLineH = mobMap ? 12 : 16;
      const footerH = legLines.length * legLineH + (mobMap ? 10 : 14);
      const headerH = hasMeta ? (mobMap ? 36 : 54) : (mobMap ? 26 : 42);

      // Собираем видимые комнаты и вычисляем авто-масштаб
      const visibleRooms = [];
      let minGx = Infinity,
        maxGx = -Infinity;
      let minGy = Infinity,
        maxGy = -Infinity;

      for (const [k, room] of this.rooms.entries()) {
        if (room.type === "secret" && !room.secretFound) continue;
        const seen =
          room.visited ||
          Object.values(room.doors).some(
            (d) => d && d.opened && this.rooms.get(d.targetKey)?.visited,
          );
        if (!seen && !this.inFinalArena) continue;

        visibleRooms.push([k, room]);
        if (room.gx < minGx) minGx = room.gx;
        if (room.gx > maxGx) maxGx = room.gx;
        if (room.gy < minGy) minGy = room.gy;
        if (room.gy > maxGy) maxGy = room.gy;
      }

      const mapAreaX = px + 10;
      const mapAreaY = py + headerH;
      const mapAreaW = panelW - 20;
      const mapAreaH = Math.max(60, panelH - headerH - footerH);

      const midGx = (minGx + maxGx) / 2;
      const midGy = (minGy + maxGy) / 2;
      const spanX = Math.max(1, maxGx - minGx + 1);
      const spanY = Math.max(1, maxGy - minGy + 1);
      const baseRw = mobMap ? 34 : 58;
      const baseRh = mobMap ? 23 : 40;
      const baseGap = mobMap ? 8 : 14;
      const fitScale = Math.min(
        1,
        (mapAreaW - 20) / (spanX * (baseRw + baseGap)),
        (mapAreaH - 18) / (spanY * (baseRh + baseGap)),
      );
      const rw = baseRw * fitScale;
      const rh = baseRh * fitScale;
      const gap = baseGap * fitScale;
      const cx = mapAreaX + mapAreaW / 2;
      const cy = mapAreaY + mapAreaH / 2;

      // Внутренняя область карты с чертёжной сеткой
      ctx.save();
      drawRoundRect(ctx, mapAreaX, mapAreaY, mapAreaW, mapAreaH, 8);
      ctx.fillStyle = "rgba(9, 11, 16, 0.72)";
      ctx.fill();
      ctx.clip();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
      ctx.lineWidth = 1;
      const gStep = mobMap ? 18 : 26;
      for (let gx = mapAreaX + gStep; gx < mapAreaX + mapAreaW; gx += gStep) {
        ctx.beginPath();
        ctx.moveTo(gx, mapAreaY);
        ctx.lineTo(gx, mapAreaY + mapAreaH);
        ctx.stroke();
      }
      for (let gy = mapAreaY + gStep; gy < mapAreaY + mapAreaH; gy += gStep) {
        ctx.beginPath();
        ctx.moveTo(mapAreaX, gy);
        ctx.lineTo(mapAreaX + mapAreaW, gy);
        ctx.stroke();
      }

      // Коридоры между комнатами
      for (const [, room] of visibleRooms) {
        const rx = cx + (room.gx - midGx) * (rw + gap);
        const ry = cy + (room.gy - midGy) * (rh + gap);
        for (const d of Object.values(room.doors)) {
          if (!d || !d.opened) continue;
          const nb = this.rooms.get(d.targetKey);
          if (!nb) continue;
          if (nb.type === "secret" && !nb.secretFound) continue;
          const nx = cx + (nb.gx - midGx) * (rw + gap);
          const ny = cy + (nb.gy - midGy) * (rh + gap);
          ctx.save();
          ctx.strokeStyle = d.secret
            ? "rgba(199, 125, 255, 0.65)"
            : "rgba(244, 234, 220, 0.36)";
          ctx.lineWidth = Math.max(3, 5 * fitScale);
          if (d.secret) ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(nx, ny);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Карточки комнат
      for (const [k, room] of visibleRooms) {
        const rx = cx + (room.gx - midGx) * (rw + gap) - rw / 2;
        const ry = cy + (room.gy - midGy) * (rh + gap) - rh / 2;
        const isCur = k === this.currentRoomKey;
        const fogHidden = this.floorModId === "abyss_fog" && !room.visited;

        let fill = "rgba(110, 100, 114, 0.42)";
        if (isCur) fill = "#f8fafc";
        else if (fogHidden) fill = "rgba(110, 100, 114, 0.42)";
        else if (room.type === "boss" || room.type === "final") fill = "#e63946";
        else if (room.type === "treasure") fill = "#f5c451";
        else if (room.type === "shop") fill = "#34d399";
        else if (room.type === "altar") fill = "#fb923c";
        else if (room.type === "crypt") fill = "#c026d3";
        else if (room.type === "secret") fill = "#c084fc";
        else if (room.visited) fill = "#6f697a";

        drawRoundRect(ctx, rx, ry, rw, rh, Math.max(3, 5 * fitScale));
        ctx.fillStyle = fill;
        ctx.fill();

        if (room.visited || isCur) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
          ctx.fillRect(rx + 2, ry + 2, rw - 4, Math.max(2, rh * 0.16));
        }

        ctx.strokeStyle = isCur ? "#f5c451" : "rgba(12, 10, 18, 0.9)";
        ctx.lineWidth = isCur ? 2.6 : 1.4;
        drawRoundRect(ctx, rx, ry, rw, rh, Math.max(3, 5 * fitScale));
        ctx.stroke();

        let mark = "";
        if (fogHidden) mark = "?";
        else if (room.type === "boss" || room.type === "final") mark = "BOSS";
        else if (room.type === "treasure") mark = "★";
        else if (room.type === "shop") mark = "$";
        else if (room.type === "altar") mark = "✦";
        else if (room.type === "crypt") mark = "☠";
        else if (room.type === "secret") mark = "?";
        else if (room.type === "start") mark = "S";

        if (mark) {
          const mFontSz = Math.max(
            9,
            Math.round((mark === "BOSS" ? 11 : 14) * fitScale * (mobMap ? 0.85 : 1)),
          );
          ctx.font = `800 ${mFontSz}px Rubik, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isCur ? "#14171f" : "#120c18";
          ctx.fillText(mark, rx + rw / 2, ry + rh / 2 + 1);
        }

        // Маркер несобранной награды в комнате
        const hasLoot =
          room.visited &&
          (room.pedestals.some((pd) => !pd.taken) ||
            room.pickups.some((pk) => pk.kind === "chest_wood" || pk.kind === "chest_gold"));
        if (hasLoot) {
          ctx.fillStyle = "#ffe066";
          ctx.strokeStyle = "#120c18";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(rx + rw - 5, ry + 5, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();

      // Легенда внизу карты (автоперенос на 1-2 строки)
      ctx.font = legFont;
      ctx.fillStyle = "#cbd5e1";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const legStartY = py + panelH - footerH + legLineH * 0.65 + (mobMap ? 2 : 4);
      legLines.forEach((ln, idx) => {
        ctx.fillText(ln, W / 2, legStartY + idx * legLineH);
      });
      ctx.restore();
    }

    // Круговой Charge Bar как в The Binding of Isaac
    renderBrimChargeBar() {
      const p = this.getLocalPlayer();
      if (!p.brimstone || !p.brimCharging || p.brimCharge <= 0.01) return;

      const pos = this.renderer3d
        ? this.renderer3d.projectTo2D(p.x, p.y, 26)
        : { x: p.x, y: p.y };
      const cx = pos.x + 30;
      const cy = pos.y - 18;
      const r = 13;
      const ready = p.brimCharge >= 0.88;
      const pulse = ready
        ? 1 + Math.sin(performance.now() * 0.025) * 0.14
        : 1;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);

      // Тёмная подложка кольца
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(12, 8, 12, 0.82)";
      ctx.fill();

      // Фон дорожки
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 4.5;
      ctx.stroke();

      // Заполнение по часовой стрелке от 12 часов
      const fillCol = ready
        ? Math.floor(performance.now() / 80) % 2 === 0
          ? "#80ed99"
          : "#ffffff"
        : p.homing
          ? "#c77dff"
          : "#ff4d6d";

      ctx.beginPath();
      ctx.arc(
        0,
        0,
        r,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * clamp(p.brimCharge, 0, 1),
      );
      ctx.strokeStyle = fillCol;
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.stroke();

      // Тонкая чёрная обводка по краю (фирменный стиль Isaac)
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = "#120a0d";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    }

    // Полоски здоровья над ранеными существами (проецируются из 3D в 2D)
    renderEnemyHealthBars() {
      const room = this.currentRoom;
      if (!room || !room.enemies.length) return;

      ctx.save();
      for (const e of room.enemies) {
        if (e.isBoss || e.hp >= e.maxHp) continue;

        const jumpVisual = (e.jumpHeight || 0) * 1.45;
        const headH = jumpVisual + (e.flying ? 56 : e.r * 2.1 + 12);
        const pos = this.renderer3d
          ? this.renderer3d.projectTo2D(e.x, e.y, headH)
          : { x: e.x, y: e.y - e.r - 12 };

        const w = 34;
        const h = 5;
        const x = pos.x - w / 2;
        const y = pos.y - h / 2;
        const ratio = clamp(e.hp / e.maxHp, 0, 1);

        ctx.fillStyle = "rgba(12, 14, 18, 0.72)";
        drawRoundRect(ctx, x - 1, y - 1, w + 2, h + 2, 3);
        ctx.fill();

        if (ratio > 0) {
          ctx.fillStyle = e.armorBroken ? "#f59e0b" : "#f43f5e";
          drawRoundRect(ctx, x, y, Math.max(3, w * ratio), h, 2.5);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _ensureHudDom() {
      if (this._hud) return this._hud;
      const slots = [];
      for (let i = 0; i < 3; i++) {
        const pipsEl = document.getElementById(`pips-slot-${i}`);
        const cdEl = document.getElementById(`cd-slot-${i}`);
        if (cdEl) {
          cdEl.textContent = "";
          cdEl.classList.remove("active");
        }
        slots.push({
          btn: document.getElementById(`btn-ab-slot-${i}`),
          upBtn: document.getElementById(`btn-ab-up-${i}`),
          costEl: document.getElementById(`cost-slot-${i}`),
          iconEl: document.getElementById(`icon-slot-${i}`),
          nameEl: document.getElementById(`name-slot-${i}`),
          lvlEl: document.getElementById(`lvl-slot-${i}`),
          dots: pipsEl ? Array.from(pipsEl.querySelectorAll("span")) : [],
          cdEl,
          prevKey: null,
          prevCd: null,
        });
      }
      const rollCdEl = document.getElementById("cd-roll");
      if (rollCdEl) {
        rollCdEl.textContent = "";
        rollCdEl.classList.remove("active");
      }
      const bossWrap = document.getElementById("boss-bar-wrap");
      const bossName = document.getElementById("boss-name");
      const bossFill = document.getElementById("boss-hp-fill");
      if (bossWrap) bossWrap.classList.remove("show");
      if (bossName) bossName.textContent = "";
      if (bossFill) bossFill.style.width = "0%";

      this._hud = {
        heartsEl: document.getElementById("hud-hearts"),
        staminaBar: document.getElementById("bar-stamina"),
        manaBar: document.getElementById("bar-mana"),
        estusEl: document.getElementById("hud-estus"),
        soulsEl: document.getElementById("hud-souls"),
        coinsEl: document.getElementById("hud-coins"),
        bombsEl: document.getElementById("hud-bombs"),
        levelEl: document.getElementById("hud-level"),
        pactsBadge: document.getElementById("hud-pacts-badge"),
        pactsVal: document.getElementById("hud-pacts-val"),
        floorEl: document.getElementById("hud-floor-name"),
        buffsEl: document.getElementById("hud-buffs"),
        spPill: document.getElementById("skill-points-pill"),
        usableBtn: document.getElementById("btn-ab-usable"),
        usableIcon: document.getElementById("icon-usable"),
        usableName: document.getElementById("name-usable"),
        rollCdEl,
        bossWrap,
        bossName,
        bossFill,
        slots,
        prev: {
          bossShown: false,
          bossName: "",
          bossPct: -1,
          rollCdStr: null,
          usableId: null,
        },
      };
      return this._hud;
    }

    updateHUD() {
      const h = this._ensureHudDom();
      const prev = h.prev;
      const p = this.player;
      const me = this.getLocalPlayer();

      const heartsKey = `${me.isGhost ? 1 : 0}|${me.hp}|${me.maxHp}|${me.soulHearts}|${me.aegis ? 1 : 0}`;
      if (prev.heartsKey !== heartsKey) {
        prev.heartsKey = heartsKey;
        const heartSvg = (fill, stroke) =>
          `<svg class="svg-icon" viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a5 5 0 0 1 8-4 5 5 0 0 1 8 4c0 5.8-8 11-8 11z" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/></svg>`;
        const halfSvg = (fill, emptyFill, stroke) =>
          `<svg class="svg-icon" viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a5 5 0 0 1 8-4 5 5 0 0 1 8 4c0 5.8-8 11-8 11z" fill="${emptyFill}" stroke="${stroke}" stroke-width="1.8"/><path d="M12 21s-8-5.2-8-11a5 5 0 0 1 8-4z" fill="${fill}"/><path d="M12 21s-8-5.2-8-11a5 5 0 0 1 8-4 5 5 0 0 1 8 4c0 5.8-8 11-8 11z" fill="none" stroke="${stroke}" stroke-width="1.8"/></svg>`;
        const halfHeartSvg = halfSvg("#e63946", "#2a1d20", "#590d22");
        const halfSoulSvg = halfSvg("#4cc9f0", "#102136", "#023e8a");
        let html = "";
        if (me.isGhost) {
          html = `<span class="ghost-hud-badge">ПРИЗРАК</span>`;
        } else {
          const containers = Math.ceil((me.maxHp || 0) / 2);
          for (let i = 0; i < containers; i++) {
            const val = me.hp - i * 2;
            if (val >= 2) html += heartSvg("#e63946", "#590d22");
            else if (val === 1) html += halfHeartSvg;
            else html += heartSvg("#2a1d20", "#593c42");
          }
          const soulContainers = Math.ceil((me.soulHearts || 0) / 2);
          for (let i = 0; i < soulContainers; i++) {
            const sval = (me.soulHearts || 0) - i * 2;
            if (sval >= 2) html += heartSvg("#4cc9f0", "#023e8a");
            else if (sval === 1) html += halfSoulSvg;
          }
          if (me.aegis) {
            html += `<svg class="svg-icon" title="Печать Феникса" viewBox="0 0 24 24"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" fill="#ffd166" stroke="#7a4b00" stroke-width="1.8"/></svg>`;
          }
        }
        h.heartsEl.innerHTML = html;
      }

      const stamPct = Math.round(
        clamp(((me.stamina ?? me.maxStamina) / (me.maxStamina || 100)) * 100, 0, 100),
      );
      if (prev.stamPct !== stamPct) {
        prev.stamPct = stamPct;
        h.staminaBar.style.width = `${stamPct}%`;
      }
      const manaPct = Math.round(
        clamp(((me.mana ?? me.maxMana) / (me.maxMana || 100)) * 100, 0, 100),
      );
      if (prev.manaPct !== manaPct) {
        prev.manaPct = manaPct;
        h.manaBar.style.width = `${manaPct}%`;
      }

      const estusTxt = `${me.estus ?? 0}/${me.maxEstus ?? 0}`;
      if (prev.estusTxt !== estusTxt) {
        prev.estusTxt = estusTxt;
        h.estusEl.textContent = estusTxt;
      }
      const soulsTxt = `${p.souls}/${p.nextLevelSouls}`;
      if (prev.soulsTxt !== soulsTxt) {
        prev.soulsTxt = soulsTxt;
        h.soulsEl.textContent = soulsTxt;
      }
      if (prev.coins !== p.coins) {
        prev.coins = p.coins;
        h.coinsEl.textContent = p.coins;
      }
      if (prev.bombs !== p.bombs) {
        prev.bombs = p.bombs;
        h.bombsEl.textContent = p.bombs;
      }
      if (prev.level !== p.level) {
        prev.level = p.level;
        h.levelEl.textContent = p.level;
      }

      const trTag = net.getTransportTag();
      const pingTag =
        this.netRole !== "none" && net.pingMs > 0
          ? ` • ${net.pingMs} мс${trTag ? " " + trTag : ""}`
          : this.netRole !== "none" && trTag
            ? ` • ${trTag}`
            : "";
      const floorTxt = this.getFloorTitle() + pingTag;
      if (prev.floorTxt !== floorTxt) {
        prev.floorTxt = floorTxt;
        h.floorEl.textContent = floorTxt;
      }

      const buffs = [];
      const curMod = this.floorModId
        ? FLOOR_MODIFIERS_BY_ID.get(this.floorModId)
        : null;
      if (curMod) buffs.push(curMod.short);
      const runHeat = getHeatLevel(this.activePacts);
      const pactsKey = `${runHeat}|${Array.from(this.activePacts || []).sort().join(",")}`;
      if (h.pactsBadge && prev.pactsKey !== pactsKey) {
        prev.pactsKey = pactsKey;
        h.pactsBadge.classList.toggle("hidden", runHeat <= 0);
        h.pactsBadge.classList.toggle("heat-high", runHeat >= 4);
        if (h.pactsVal) h.pactsVal.textContent = String(runHeat);
      }
      if ((this.combo || 0) >= 3) {
        const cTag = this.combo >= 10 ? "ШТОРМ" : this.combo >= 6 ? "ПЛАМЯ" : "ПОТОК";
        buffs.push(`${cTag} x${this.combo}`);
      }
      if (me.counterTimer > 0) buffs.push(`КОНТР ${me.counterTimer.toFixed(1)}с`);
      if (me.bkbTimer > 0) buffs.push(`НАБАТ ${me.bkbTimer.toFixed(0)}с`);
      if (me.refractTimer > 0) buffs.push(`ПРЕЛ. ${me.refractTimer.toFixed(0)}с`);
      if (me.ddTimer > 0) buffs.push(`DD ${me.ddTimer.toFixed(0)}с`);
      if (me.hasteTimer > 0) buffs.push(`HASTE ${me.hasteTimer.toFixed(0)}с`);
      if (me.regenTimer > 0) buffs.push(`REGEN ${me.regenTimer.toFixed(0)}с`);
      const buffsTxt = buffs.join(" • ");
      if (prev.buffsTxt !== buffsTxt) {
        prev.buffsTxt = buffsTxt;
        h.buffsEl.textContent = buffsTxt;
      }

      const slots = me.abilities || [null, null, null];
      const sp = me.isGhost ? 0 : me.skillPoints || 0;
      let anyUpgradable = false;
      for (let i = 0; i < 3; i++) {
        const slot = slots[i];
        const ui = h.slots[i];
        const canUp = !!(slot && sp > 0 && slot.level < 3);
        if (canUp) anyUpgradable = true;
        const manaMult = me.manaCostMult || 1;
        const metaKey = slot ? `${slot.id}|${slot.level}|${canUp ? 1 : 0}|${Math.round(manaMult * 100)}` : "empty";
        if (ui.prevKey !== metaKey) {
          ui.prevKey = metaKey;
          if (!slot) {
            ui.btn.classList.add("empty");
            ui.btn.classList.remove("unlearned", "can-upgrade");
            ui.upBtn?.classList.add("hidden");
            ui.costEl.textContent = "";
            ui.iconEl.innerHTML = "";
            ui.nameEl.textContent = "Пусто";
            ui.lvlEl.textContent = "";
            ui.dots.forEach((s) => s.classList.remove("filled"));
          } else {
            const def = ABILITIES_DB[slot.id];
            ui.btn.classList.remove("empty");
            ui.btn.classList.toggle("unlearned", slot.level <= 0);
            ui.btn.classList.toggle("can-upgrade", canUp);
            if (ui.upBtn) {
              ui.upBtn.classList.toggle("hidden", !canUp);
              ui.upBtn.removeAttribute("title");
              ui.upBtn.dataset.tipTitle = `Улучшить: ${def.fullName}`;
              ui.upBtn.dataset.tip = def.desc(slot.level + 1);
            }
            ui.btn.removeAttribute("title");
            ui.btn.dataset.tipTitle = `${def.fullName} (Ур. ${slot.level}/3)`;
            ui.btn.dataset.tip = def.desc(Math.max(1, slot.level));
            ui.costEl.textContent = Math.round(def.mana * manaMult);
            ui.iconEl.innerHTML = def.svg;
            ui.nameEl.textContent = def.name;
            ui.lvlEl.textContent = slot.level > 0 ? `Ур.${slot.level}` : "";
            ui.dots.forEach((dot, idx) =>
              dot.classList.toggle("filled", idx < slot.level),
            );
          }
        }
        const cdStr = slot && slot.level > 0 && slot.cd > 0.05 ? slot.cd.toFixed(1) : "";
        if (ui.prevCd !== cdStr) {
          ui.prevCd = cdStr;
          ui.cdEl.textContent = cdStr;
          ui.cdEl.classList.toggle("active", cdStr.length > 0);
        }
      }

      if (h.spPill) {
        const showSp = sp > 0 && anyUpgradable && gameState === STATE.PLAYING;
        const spKey = showSp
          ? `${sp}|${isMobileLayout() ? "m" : `${keybinds.ab0}${keybinds.ab1}${keybinds.ab2}`}`
          : "0";
        if (prev.spKey !== spKey) {
          prev.spKey = spKey;
          if (showSp) {
            if (isMobileLayout()) {
              h.spPill.textContent = `+${sp} НАВЫК • НАЖМИ [+]`;
            } else {
              const k0 = formatKeyCode(keybinds.ab0);
              const k1 = formatKeyCode(keybinds.ab1);
              const k2 = formatKeyCode(keybinds.ab2);
              h.spPill.textContent = `+${sp} НАВЫК • НАЖМИ [+] ИЛИ ${k0}/${k1}/${k2}`;
            }
            h.spPill.classList.remove("hidden");
          } else {
            h.spPill.classList.add("hidden");
          }
        }
      }

      const usableId = me.usableItem ? me.usableItem.id : "";
      if (prev.usableId !== usableId) {
        prev.usableId = usableId;
        if (me.usableItem) {
          h.usableBtn.classList.remove("empty");
          h.usableIcon.innerHTML = me.usableItem.svg;
          h.usableName.textContent = me.usableItem.name;
        } else {
          h.usableBtn.classList.add("empty");
          h.usableIcon.innerHTML = "";
          h.usableName.textContent = "Карман";
        }
      }

      const rollCdStr = me.rollCd > 0.05 ? me.rollCd.toFixed(1) : "";
      if (prev.rollCdStr !== rollCdStr) {
        prev.rollCdStr = rollCdStr;
        h.rollCdEl.textContent = rollCdStr;
        h.rollCdEl.classList.toggle("active", rollCdStr.length > 0);
      }

      const boss = this.currentRoom
        ? this.currentRoom.enemies.find((e) => e.isBoss && e.hp > 0)
        : null;
      if (boss) {
        if (prev.bossShown !== true) {
          prev.bossShown = true;
          h.bossWrap.classList.add("show");
        }
        const bName = boss.name + (boss.phase2 ? " [ЯРОСТЬ]" : "");
        if (prev.bossName !== bName) {
          prev.bossName = bName;
          h.bossName.textContent = bName;
        }
        const bPct = Math.round(clamp((boss.hp / boss.maxHp) * 1000, 0, 1000)) / 10;
        if (prev.bossPct !== bPct) {
          prev.bossPct = bPct;
          h.bossFill.style.width = `${bPct}%`;
        }
      } else if (prev.bossShown !== false) {
        prev.bossShown = false;
        prev.bossName = "";
        prev.bossPct = -1;
        h.bossWrap.classList.remove("show");
        h.bossFill.style.width = "0%";
      }
    }
  }

  // ====================================================================
  // 10. ГЛАВНОЕ МЕНЮ, СЛАЙДЕРЫ ГЕРОЕВ, ПАУЗА-ИНВЕНТАРЬ, ДОСТИЖЕНИЯ И ЦИКЛ
  // ====================================================================

  // Компактные SVG-иконки для карточек героев и инвентаря в паузе
  const STAT_SVG = {
    heart: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.7-9.5-9.2C1 8.4 3.4 4.5 7.2 4.5c2.1 0 3.7 1.1 4.8 2.7 1.1-1.6 2.7-2.7 4.8-2.7 3.8 0 6.2 3.9 4.7 7.3C19.5 16.3 12 21 12 21z" fill="#ef4444" stroke="#fca5a5" stroke-width="1.2"/></svg>',
    soul: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.7-9.5-9.2C1 8.4 3.4 4.5 7.2 4.5c2.1 0 3.7 1.1 4.8 2.7 1.1-1.6 2.7-2.7 4.8-2.7 3.8 0 6.2 3.9 4.7 7.3C19.5 16.3 12 21 12 21z" fill="#38bdf8" stroke="#bae6fd" stroke-width="1.2"/></svg>',
    dmg: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M19 4l-7 7-3-3-5 5 3 3-3 3 2 2 3-3 3 3 5-5-3-3 7-7V4h-2z" fill="#f97316" stroke="#fed7aa" stroke-width="1"/></svg>',
    rate: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" fill="#facc15" stroke="#fef08a" stroke-width="1"/></svg>',
    speed: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M3 14h10l3-4h5l-4 7H3v-3zm4-5h7l2-3H9L7 9z" fill="#34d399"/></svg>',
    mana: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M12 3s6 6.8 6 11a6 6 0 1 1-12 0c0-4.2 6-11 6-11z" fill="#60a5fa" stroke="#bfdbfe" stroke-width="1.2"/></svg>',
    estus: '<svg class="st-ic" viewBox="0 0 24 24"><path d="M9 3h6v3l3 4v8a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-8l3-4V3z" fill="#f59e0b" stroke="#fde68a" stroke-width="1.2"/></svg>',
    bomb: '<svg class="st-ic" viewBox="0 0 24 24"><circle cx="11" cy="14" r="6.8" fill="#64748b" stroke="#cbd5e1" stroke-width="1.2"/><path d="M15 8l3-4" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="4" r="2" fill="#ef4444"/></svg>',
    coin: '<svg class="st-ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="#f5c451" stroke="#fef08a" stroke-width="1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="800" fill="#7c4d00">$</text></svg>',
    crit: '<svg class="st-ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5" fill="none" stroke="#fbbf24" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="#f43f5e"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="#fbbf24" stroke-width="1.8" stroke-linecap="round"/></svg>',
  };

  function fmtHalf(v) {
    const n = (v || 0) / 2;
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }

  function buildHeroDetailHtml(ch) {
    if (!ch) return "";
    const unlocked = isCharUnlocked(ch.id);
    const statItems = [];
    if (ch.maxHp > 0) {
      statItems.push(
        `<span class="hero-stat-inline">${STAT_SVG.heart}<b>${fmtHalf(ch.hp)}/${fmtHalf(ch.maxHp)}</b></span>`,
      );
    }
    if (ch.soulHearts > 0) {
      statItems.push(
        `<span class="hero-stat-inline">${STAT_SVG.soul}<b>${fmtHalf(ch.soulHearts)}</b></span>`,
      );
    }
    statItems.push(
      `<span class="hero-stat-inline">${STAT_SVG.dmg}<b>${ch.damage.toFixed(1)}</b></span>`,
      `<span class="hero-stat-inline">${STAT_SVG.rate}<b>${ch.fireRate.toFixed(1)}</b></span>`,
      `<span class="hero-stat-inline">${STAT_SVG.speed}<b>${ch.speed}</b></span>`,
    );

    const tagsHtml = (ch.tags || [])
      .map(
        ([txt, kind]) =>
          `<span class="hero-trait ${kind === "n" ? "neg" : "pos"}">${escapeTipText(txt)}</span>`,
      )
      .join("");

    const kitNames = (ch.kit || [])
      .map((id) => ABILITIES_DB[id]?.name || id)
      .join(" · ");

    return `
      <div class="hero-tip-head">
        <span class="ui-tip-title">${escapeTipText(ch.name)}</span>
        <span class="hero-tip-sub-inline">${escapeTipText(ch.tag)}${!unlocked ? " · Закрыт" : ""}</span>
      </div>
      ${!unlocked && ch.unlockHint ? `<div class="hero-tip-lock">${escapeTipText(ch.unlockHint)}</div>` : ""}
      <div class="hero-tip-stats-plain">${statItems.join("")}</div>
      <div class="hero-traits-row">${tagsHtml}</div>
      <div class="hero-tip-kit">${escapeTipText(kitNames)}</div>
    `;
  }

  let activeMenuTab = "play";

  function syncMenuHeroCaption(charId = selectedCharId) {
    const ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    if (!ch) return;
    const nameEl = document.getElementById("menu-caption-name");
    const roleEl = document.getElementById("menu-caption-role");
    const descEl = document.getElementById("menu-caption-desc");
    if (nameEl) nameEl.textContent = ch.name;
    if (roleEl) roleEl.textContent = ch.roleClass || ch.tag;
    if (descEl) descEl.textContent = ch.desc || "";

    const statsCard = document.getElementById("menu-hero-stats-card");
    if (statsCard) {
      const unlocked = isCharUnlocked(ch.id);
      const rows = [];
      if (ch.maxHp > 0) {
        rows.push([STAT_SVG.heart, "Здоровье", `${fmtHalf(ch.hp)}/${fmtHalf(ch.maxHp)}`]);
      }
      if (ch.soulHearts > 0) {
        rows.push([STAT_SVG.soul, "Души", `${fmtHalf(ch.soulHearts)}`]);
      }
      rows.push(
        [STAT_SVG.dmg, "Урон", ch.damage.toFixed(1)],
        [STAT_SVG.rate, "Скоростр.", ch.fireRate.toFixed(1)],
        [STAT_SVG.speed, "Скорость", String(ch.speed)],
        [STAT_SVG.mana, "Мана", String(ch.mana)],
        [STAT_SVG.estus, "Нектар", String(ch.estus)],
        [STAT_SVG.bomb, "Бомбы", String(ch.bombs)],
      );
      const statsHtml = rows
        .map(
          ([ic, lbl, val]) =>
            `<div class="mh-stat-cell">${ic}<span class="mh-stat-lbl">${lbl}</span><b class="mh-stat-val">${val}</b></div>`,
        )
        .join("");

      const traitsHtml = (ch.tags || [])
        .map(
          ([txt, kind]) =>
            `<span class="hero-trait ${kind === "n" ? "neg" : "pos"}">${escapeTipText(txt)}</span>`,
        )
        .join("");

      const skillsHtml = (ch.kit || [])
        .map((id, idx) => {
          const ab = ABILITIES_DB[id];
          if (!ab) return "";
          return `<div class="mh-skill-pill"><svg class="st-ic" viewBox="0 0 24 24">${ab.svg}</svg><span>${idx + 1}. ${escapeTipText(ab.name)}</span></div>`;
        })
        .join("");

      statsCard.innerHTML = `
        <div class="mh-card-head">
          <span class="mh-card-title">Характеристики</span>
          <span class="mh-card-tag">${escapeTipText(ch.tag)}${!unlocked ? " · Закрыт" : ""}</span>
        </div>
        ${!unlocked && ch.unlockHint ? `<div class="mh-card-lock">${escapeTipText(ch.unlockHint)}</div>` : ""}
        <div class="mh-stats-grid">${statsHtml}</div>
        <div class="mh-traits-row">${traitsHtml}</div>
        <div class="mh-skills-row">${skillsHtml}</div>
      `;
    }
  }

  function syncMenuBodyClass() {
    const inMenu = gameState === STATE.MENU;
    document.body.classList.toggle("in-menu", inMenu);
    if (inMenu) {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function switchMenuTab(tab) {
    const valid = ["play", "mp", "trials", "achievements", "settings"];
    const next = valid.includes(tab) ? tab : "play";
    if (activeMenuTab === "mp" && next !== "mp" && net.role !== "none") {
      net.disconnect();
    }
    activeMenuTab = next;
    const startEl = document.getElementById("start-screen");
    if (startEl) startEl.dataset.activeTab = next;
    hideUiTooltip();

    valid.forEach((t) => {
      document
        .getElementById(`menu-view-${t}`)
        ?.classList.toggle("hidden", t !== next);
      document
        .getElementById(`nav-tab-${t}`)
        ?.classList.toggle("active", t === next);
    });

    if (next === "play") {
      buildCharacterSelector();
      requestAnimationFrame(refreshAllHeroSliders);
    } else if (next === "mp") {
      requestAnimationFrame(refreshAllHeroSliders);
    } else if (next === "trials") {
      renderTrialsModal();
    } else if (next === "achievements") {
      renderAchievementsModal();
    } else if (next === "settings") {
      mountSettingsBody("menu-settings-mount", false);
      syncGameSettingsUI();
      renderControlsModal();
      switchSettingsTab(activeSettingsTab);
    }
  }

  // Универсальный контроллер слайдера героев (на ПК: стрелки + свайп/колесо; на телефонах: только свайп)
  const heroSliderRegistry = new Map();

  function attachHeroSlider(viewportId, prevId, nextId, dotsId) {
    const vp = document.getElementById(viewportId);
    if (!vp) return null;
    const prevBtn = prevId ? document.getElementById(prevId) : null;
    const nextBtn = nextId ? document.getElementById(nextId) : null;
    const dotsEl = dotsId ? document.getElementById(dotsId) : null;

    if (heroSliderRegistry.has(viewportId)) {
      const existing = heroSliderRegistry.get(viewportId);
      existing.refresh();
      return existing;
    }

    let pageCount = 1;

    const getStepPx = () =>
      viewportId === "char-slider-viewport" && window.innerWidth > 920
        ? Math.max(240, vp.clientWidth + 14)
        : Math.max(180, vp.clientWidth * 0.86);

    const refresh = () => {
      if (viewportId === "char-slider-viewport" && window.innerWidth > 920 && vp.clientWidth > 200) {
        const innerW = Math.max(120, vp.clientWidth - 8);
        const cardW = Math.floor((innerW - 14 * 3) / 4);
        vp.style.setProperty("--hero-card-w", `${cardW}px`);
      } else {
        vp.style.removeProperty("--hero-card-w");
      }
      const maxScroll = Math.max(0, vp.scrollWidth - vp.clientWidth);
      const canPrev = vp.scrollLeft > 4;
      const canNext = vp.scrollLeft < maxScroll - 4;
      if (prevBtn) {
        prevBtn.disabled = !canPrev;
        prevBtn.classList.toggle("at-edge", !canPrev);
      }
      if (nextBtn) {
        nextBtn.disabled = !canNext;
        nextBtn.classList.toggle("at-edge", !canNext);
      }
      if (dotsEl) {
        const vw = Math.max(1, vp.clientWidth);
        pageCount = maxScroll <= 8 ? 1 : Math.max(2, Math.ceil(vp.scrollWidth / vw));
        const activeIdx =
          maxScroll <= 8
            ? 0
            : Math.min(
                pageCount - 1,
                Math.round((vp.scrollLeft / maxScroll) * (pageCount - 1)),
              );
        if (dotsEl.children.length !== pageCount) {
          dotsEl.innerHTML = "";
          for (let i = 0; i < pageCount; i++) {
            const dot = document.createElement("button");
            dot.type = "button";
            dot.className = "hero-slider-dot";
            dot.setAttribute("aria-label", `Страница ${i + 1}`);
            dot.addEventListener("click", () => {
              const ms = Math.max(0, vp.scrollWidth - vp.clientWidth);
              const target = pageCount <= 1 ? 0 : (i / (pageCount - 1)) * ms;
              vp.scrollTo({ left: target, behavior: "smooth" });
            });
            dotsEl.appendChild(dot);
          }
        }
        dotsEl.classList.toggle("hidden", pageCount <= 1);
        Array.from(dotsEl.children).forEach((d, idx) =>
          d.classList.toggle("active", idx === activeIdx),
        );
      }
    };

    const scrollByDir = (dir) => {
      vp.scrollBy({ left: dir * getStepPx(), behavior: "smooth" });
    };

    prevBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      scrollByDir(-1);
    });
    nextBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      scrollByDir(1);
    });

    vp.addEventListener("scroll", refresh, { passive: true });
    vp.addEventListener(
      "wheel",
      (ev) => {
        if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
          const maxScroll = vp.scrollWidth - vp.clientWidth;
          if (maxScroll > 4) {
            ev.preventDefault();
            vp.scrollLeft += ev.deltaY;
          }
        }
      },
      { passive: false },
    );

    // Плавный свайп мышью на ПК (тач-свайп работает нативно через overflow-x: auto)
    let dragActive = false;
    let dragStartX = 0;
    let dragScrollLeft = 0;
    let dragMoved = false;

    vp.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "touch" || ev.button !== 0) return;
      dragActive = true;
      dragMoved = false;
      dragStartX = ev.clientX;
      dragScrollLeft = vp.scrollLeft;
      vp.classList.add("is-dragging");
    });

    window.addEventListener("pointermove", (ev) => {
      if (!dragActive) return;
      const dx = ev.clientX - dragStartX;
      if (Math.abs(dx) > 6) dragMoved = true;
      if (dragMoved) {
        vp.scrollLeft = dragScrollLeft - dx;
      }
    });

    window.addEventListener("pointerup", () => {
      if (!dragActive) return;
      dragActive = false;
      vp.classList.remove("is-dragging");
      if (dragMoved) {
        vp.dataset.justDragged = String(performance.now());
      }
    });

    const ctrl = { refresh };
    heroSliderRegistry.set(viewportId, ctrl);
    requestAnimationFrame(refresh);
    return ctrl;
  }

  function refreshAllHeroSliders() {
    for (const ctrl of heroSliderRegistry.values()) {
      ctrl.refresh();
    }
  }

  function renderMenuEndings() {
    renderAchievementsModal();
  }

  function buildCharacterSelector() {
    const grid = document.getElementById("char-grid");
    if (!grid) return;
    if (!isCharUnlocked(selectedCharId) || !CHARACTERS.some((c) => c.id === selectedCharId)) {
      selectedCharId = "alchemist";
    }
    const cntEl = document.getElementById("menu-hero-count");
    if (cntEl) {
      const unlockedCnt = CHARACTERS.filter((c) => isCharUnlocked(c.id)).length;
      cntEl.textContent = `Открыто ${unlockedCnt} из ${CHARACTERS.length}`;
    }

    grid.innerHTML = "";
    CHARACTERS.forEach((ch) => {
      const unlocked = isCharUnlocked(ch.id);
      const card = document.createElement("div");
      card.className =
        "char-card" +
        (unlocked && ch.id === selectedCharId ? " selected" : "") +
        (!unlocked ? " locked" : "");
      card.dataset.id = ch.id;
      card.dataset.tipMode = "hero";
      card.dataset.heroId = ch.id;

      if (!unlocked) {
        const lock = document.createElement("span");
        lock.className = "char-lock-badge";
        lock.textContent = "🔒";
        card.appendChild(lock);
      }

      const pCanvas = document.createElement("canvas");
      pCanvas.width = 62;
      pCanvas.height = 62;
      pCanvas.className = "char-portrait";
      const pCtx = pCanvas.getContext("2d");
      pCtx.save();
      pCtx.translate(31, 33);
      drawHeroSprite(pCtx, ch.id, 18, !!ch.flying);
      pCtx.restore();

      const nameEl = document.createElement("div");
      nameEl.className = "char-name";
      nameEl.textContent = ch.name;

      const roleEl = document.createElement("div");
      roleEl.className = "char-tag";
      roleEl.textContent = unlocked ? ch.roleClass || ch.tag : "Закрыт";

      card.append(pCanvas, nameEl, roleEl);
      card.addEventListener("click", () => {
        const vp = document.getElementById("char-slider-viewport");
        if (vp && performance.now() - Number(vp.dataset.justDragged || 0) < 180) {
          return;
        }
        if (!unlocked) {
          sfx.hurt();
          showUiTooltip(card, true);
          return;
        }
        const wasSelected = selectedCharId === ch.id;
        selectedCharId = ch.id;
        document
          .querySelectorAll(".char-card")
          .forEach((c) =>
            c.classList.toggle(
              "selected",
              c.dataset.id === selectedCharId,
            ),
          );
        syncMenuHeroCaption(selectedCharId);
        sfx.coin();
        if (isMobileLayout() && wasSelected) {
          showUiTooltip(card, true);
        }
      });
      grid.appendChild(card);
    });
    syncMenuHeroCaption(selectedCharId);
    attachHeroSlider(
      "char-slider-viewport",
      "btn-hero-prev",
      "btn-hero-next",
      "hero-slider-dots",
    );
  }

  function buildDeathHeroPicker() {
    const wrap = document.getElementById("mp-death-chars-track");
    if (!wrap) return;
    wrap.innerHTML = "";
    CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).forEach((ch) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mp-mini-char";
      btn.dataset.id = ch.id;
      btn.dataset.tipMode = "hero";
      btn.dataset.heroId = ch.id;

      const c = document.createElement("canvas");
      c.width = 34;
      c.height = 34;
      const cCtx = c.getContext("2d");
      cCtx.save();
      cCtx.translate(17, 18);
      drawHeroSprite(cCtx, ch.id, 11, !!ch.flying);
      cCtx.restore();

      const info = document.createElement("div");
      info.innerHTML = `<div style="font-weight:800;font-size:0.82rem;">${ch.name}</div><div style="font-size:0.68rem;color:#c8b6a6;">${ch.roleClass || ch.tag}</div>`;

      btn.append(c, info);
      btn.addEventListener("click", () => {
        const vp = document.getElementById("mp-death-viewport");
        if (vp && performance.now() - Number(vp.dataset.justDragged || 0) < 180) return;
        sfx.coin();
        net.setRematchHero(ch.id);
        document.getElementById("mp-death-chars")?.classList.add("hidden");
      });
      wrap.appendChild(btn);
    });
    attachHeroSlider(
      "mp-death-viewport",
      "btn-mp-death-prev",
      "btn-mp-death-next",
      "mp-death-dots",
    );
  }

  document
    .getElementById("btn-mp-ready")
    .addEventListener("click", () => {
      sfx.coin();
      net.toggleRematchReady();
    });

  document
    .getElementById("btn-mp-change-hero")
    .addEventListener("click", () => {
      const wrap = document.getElementById("mp-death-chars");
      const track = document.getElementById("mp-death-chars-track");
      if (!wrap) return;
      if (track && !track.children.length) buildDeathHeroPicker();
      wrap.classList.toggle("hidden");
      net.renderRematchUI();
      requestAnimationFrame(() => heroSliderRegistry.get("mp-death-viewport")?.refresh());
    });

  let itemsModalPage = 0;

  function renderItemsModalPage() {
    if (!window.game) return;
    const listEl = document.getElementById("items-modal-list");
    const titleEl = document.getElementById("items-modal-title");
    const prevBtn = document.getElementById("btn-items-prev");
    const nextBtn = document.getElementById("btn-items-next");
    const pageInfo = document.getElementById("items-page-info");
    if (!listEl) return;

    const p = window.game.getLocalPlayer();
    const myItems =
      window.game.netRole === "client"
        ? p.ownedItems || new Set()
        : window.game.ownedItems;
    const myStacks =
      window.game.netRole === "client"
        ? p.itemStacks || {}
        : window.game.itemStacks || {};
    const ownedList = Array.from(myItems)
      .map((id) => ITEMS_DB.find((it) => it.id === id))
      .filter(Boolean);
    const totalOwnedStacks = getTotalItemStacks(myStacks, myItems);
    const activeSyns = getActiveSynergies(myItems);
    const synBar = document.getElementById("items-synergies-bar");
    if (synBar) {
      synBar.classList.remove("hidden");
      synBar.innerHTML = `<span class="synergy-bar-lbl">Синергии (${activeSyns.length})</span>`;
      if (activeSyns.length > 0) {
        activeSyns.forEach((syn) => {
          const chip = document.createElement("span");
          chip.className = "synergy-chip";
          chip.dataset.tipTitle = syn.name;
          const comboLbl = getSynergyPairLabel(syn, myItems);
          if (comboLbl) chip.dataset.tipSub = comboLbl;
          chip.dataset.tip = syn.desc;
          chip.dataset.tipTap = "1";
          const shortEff = SYNERGY_STAT_TAGS[syn.id] || "";
          chip.innerHTML =
            `<span class="synergy-chip-dot" style="background:${syn.color}"></span>` +
            `<span class="synergy-chip-name">${syn.name}</span>` +
            (shortEff ? `<span class="synergy-chip-stat">${shortEff}</span>` : "");
          synBar.appendChild(chip);
        });
      } else {
        const emptySyn = document.createElement("span");
        emptySyn.className = "synergy-empty";
        emptySyn.textContent = "Пока не собраны";
        emptySyn.dataset.tipTitle = "Синергии";
        emptySyn.dataset.tip =
          "Некоторые комбинации предметов усиливают друг друга. Собранные синергии появятся здесь.";
        emptySyn.dataset.tipTap = "1";
        synBar.appendChild(emptySyn);
      }
    }

    if (titleEl) {
      titleEl.textContent =
        totalOwnedStacks > ownedList.length
          ? `Предметы (${totalOwnedStacks}, уник. ${ownedList.length})`
          : `Предметы (${ownedList.length})`;
    }

    const mobile = isMobileLayout();
    const cols = window.innerWidth <= 660 ? 2 : 3;
    const cs = window.getComputedStyle(listEl);
    const padY =
      (parseFloat(cs.paddingTop) || 10) + (parseFloat(cs.paddingBottom) || 10);
    const gap = parseFloat(cs.rowGap || cs.gap) || (mobile ? 8 : 10);
    const availH = Math.max(
      140,
      (listEl.clientHeight || window.innerHeight - 96) - padY,
    );
    const cardH = mobile ? 54 : 64;
    const rows = Math.max(2, Math.floor((availH + gap) / (cardH + gap)));
    const perPage = cols * rows;
    const totalPages = Math.max(1, Math.ceil(ownedList.length / perPage));
    itemsModalPage = clamp(itemsModalPage, 0, totalPages - 1);

    const multiPage = totalPages > 1;
    prevBtn?.classList.toggle("hidden", !multiPage);
    nextBtn?.classList.toggle("hidden", !multiPage);
    pageInfo?.classList.toggle("hidden", !multiPage);
    if (prevBtn) prevBtn.disabled = itemsModalPage <= 0;
    if (nextBtn) nextBtn.disabled = itemsModalPage >= totalPages - 1;
    if (pageInfo) pageInfo.textContent = `${itemsModalPage + 1} / ${totalPages}`;

    listEl.innerHTML = "";
    if (ownedList.length === 0) {
      listEl.innerHTML =
        '<div class="items-modal-empty">Пока нет собранных предметов</div>';
      return;
    }

    const slice = ownedList.slice(
      itemsModalPage * perPage,
      (itemsModalPage + 1) * perPage,
    );
    slice.forEach((it) => {
      const rarObj = ITEM_RARITIES[it.rarity] || ITEM_RARITIES.common;
      const stCount = myStacks[it.id] || 1;
      const card = document.createElement("div");
      card.className = `item-modal-card rarity-${rarObj.id}`;
      card.dataset.tipTitle = stCount > 1 ? `${it.name} (×${stCount})` : it.name;
      card.dataset.tipSub =
        rarObj.label +
        ((it.maxStacks || 1) > 1 ? ` • Стакается до ×${it.maxStacks}` : "");
      card.dataset.tip = it.desc;
      card.dataset.tipTap = "1";

      const ic = document.createElement("canvas");
      ic.width = 36;
      ic.height = 36;
      const icCtx = ic.getContext("2d");
      drawItemIcon(icCtx, it.icon, it.color, 18, 18, 28);

      const info = document.createElement("div");
      info.className = "item-modal-info";

      const head = document.createElement("div");
      head.className = "item-modal-head";
      const nm = document.createElement("div");
      nm.className = "item-modal-name";
      nm.style.color = it.color || "#ffd166";
      nm.textContent = it.name;

      const badgesRight = document.createElement("div");
      badgesRight.className = "item-badges-right";
      if (stCount > 1) {
        const sb = document.createElement("span");
        sb.className = "item-stack-badge";
        sb.textContent = `×${stCount}`;
        badgesRight.appendChild(sb);
      }
      const rb = document.createElement("span");
      rb.className = `rarity-badge ${rarObj.id}`;
      rb.textContent = rarObj.label;
      badgesRight.appendChild(rb);
      head.append(nm, badgesRight);

      const tagsWrap = document.createElement("div");
      tagsWrap.className = "item-stat-tags";
      const tags = ITEM_STAT_TAGS[it.id] || [[it.desc, "p"]];
      tags.forEach(([txt, kind]) => {
        const sp = document.createElement("span");
        sp.className = "stat-tag " + (kind === "n" ? "neg" : "pos");
        sp.textContent = txt;
        tagsWrap.appendChild(sp);
      });
      info.append(head, tagsWrap);

      card.append(ic, info);
      listEl.appendChild(card);
    });
  }

  function openItemsModal() {
    if (!window.game) return;
    const modal = document.getElementById("items-modal");
    if (!modal) return;
    hideUiTooltip();
    itemsModalPage = 0;
    touchItemsOpen = true;
    modal.classList.remove("hidden");
    renderItemsModalPage();
  }

  function closeItemsModal() {
    hideUiTooltip();
    touchItemsOpen = false;
    document.getElementById("items-modal")?.classList.add("hidden");
  }

  // --- ПРОРАБОТАННЫЙ ИНВЕНТАРЬ В ОКНЕ ПАУЗЫ ---
  let pauseInvPage = 0;
  let clientLocalPauseOpen = false;

  function renderPauseInventory() {
    if (!window.game) return;
    const p = window.game.getLocalPlayer();
    const charId =
      window.game.netRole === "client"
        ? p.charId || selectedCharId
        : window.game.charConfig.id;
    const ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    const theme = FLOOR_THEMES[window.game.floorIndex % FLOOR_THEMES.length];

    // 1. Карточка героя в левой колонке паузы
    const heroBox = document.getElementById("pause-inv-hero");
    if (heroBox) {
      heroBox.innerHTML = "";
      const c = document.createElement("canvas");
      c.width = 46;
      c.height = 46;
      const g = c.getContext("2d");
      g.save();
      g.translate(23, 25);
      drawHeroSprite(g, ch.id, 14, !!p.flying);
      g.restore();

      const meta = document.createElement("div");
      meta.className = "pause-hero-meta";
      meta.innerHTML =
        `<div class="pause-hero-name">${escapeTipText(ch.name)} <span class="pause-hero-cls">${escapeTipText(ch.roleClass || "")}</span></div>` +
        `<div class="pause-hero-sub">${escapeTipText(theme.name)} • Ур. ${window.game.player.level || 1}</div>`;
      heroBox.append(c, meta);
    }

    // 2. Живые характеристики героя с иконками
    const statsBox = document.getElementById("pause-inv-stats");
    if (statsBox) {
      const effDmg = window.game.getEffectiveDamage
        ? window.game.getEffectiveDamage(p)
        : p.damage || ch.damage;
      const critPct = Math.round((p.critChance || 0) * 100);
      const chips = [];
      if ((p.maxHp || 0) > 0) {
        chips.push(`<span class="hero-stat-chip" data-tip="Красное здоровье">${STAT_SVG.heart}<b>${fmtHalf(p.hp)}/${fmtHalf(p.maxHp)}</b></span>`);
      }
      if ((p.soulHearts || 0) > 0) {
        chips.push(`<span class="hero-stat-chip" data-tip="Сердца души">${STAT_SVG.soul}<b>${fmtHalf(p.soulHearts)}</b></span>`);
      }
      chips.push(
        `<span class="hero-stat-chip" data-tip="Эффективный урон">${STAT_SVG.dmg}<b>${effDmg.toFixed(1)}</b></span>`,
        `<span class="hero-stat-chip" data-tip="Скорострельность">${STAT_SVG.rate}<b>${(p.fireRate || 0).toFixed(1)}</b></span>`,
        `<span class="hero-stat-chip" data-tip="Скорость движения">${STAT_SVG.speed}<b>${Math.round(p.speed || 0)}</b></span>`,
        `<span class="hero-stat-chip" data-tip="Шанс крита">${STAT_SVG.crit}<b>${critPct}%</b></span>`,
        `<span class="hero-stat-chip" data-tip="Нектар Пепла">${STAT_SVG.estus}<b>${p.estus || 0}/${p.maxEstus || 0}</b></span>`,
        `<span class="hero-stat-chip" data-tip="Бомбы отряда">${STAT_SVG.bomb}<b>${window.game.player.bombs || 0}</b></span>`,
        `<span class="hero-stat-chip" data-tip="Монеты отряда">${STAT_SVG.coin}<b>${window.game.player.coins || 0}</b></span>`,
      );
      statsBox.innerHTML = chips.join("");
    }

    // 3. Навыки и карманный предмет
    const skillsBox = document.getElementById("pause-inv-skills");
    if (skillsBox) {
      const parts = [];
      (p.abilities || []).forEach((slot, idx) => {
        if (!slot || !slot.id) return;
        const def = ABILITIES_DB[slot.id];
        if (!def) return;
        const lvl = slot.level || 0;
        const tipDesc = def.desc(Math.max(1, lvl));
        parts.push(
          `<div class="pause-skill-chip ${lvl === 0 ? "locked" : ""}" data-tip-title="${escapeTipText(def.fullName)} (Ур. ${lvl}/3)" data-tip="${escapeTipText(tipDesc)}" data-tip-tap="1">` +
            `<svg class="st-ic" viewBox="0 0 24 24">${def.svg}</svg>` +
            `<span>${escapeTipText(def.name)}</span>` +
            `<b class="pause-skill-lvl">${lvl > 0 ? "Ур." + lvl : "—"}</b>` +
          `</div>`,
        );
      });
      if (p.usableItem) {
        const u = p.usableItem;
        parts.push(
          `<div class="pause-skill-chip pocket" data-tip-title="${escapeTipText(u.fullName)}" data-tip="${escapeTipText(u.desc)}" data-tip-tap="1">` +
            `<svg class="st-ic" viewBox="0 0 24 24">${u.svg}</svg>` +
            `<span>${escapeTipText(u.name)}</span>` +
            `<b class="pause-skill-lvl">F</b>` +
          `</div>`,
        );
      }
      skillsBox.innerHTML = parts.join("");
    }

    // 4. Активные синергии
    const myItems =
      window.game.netRole === "client"
        ? p.ownedItems || new Set()
        : window.game.ownedItems;
    const myStacks =
      window.game.netRole === "client"
        ? p.itemStacks || {}
        : window.game.itemStacks || {};
    const activeSyns = getActiveSynergies(myItems);
    const synBox = document.getElementById("pause-inv-synergies");
    if (synBox) {
      synBox.innerHTML = `<span class="synergy-bar-lbl">Синергии (${activeSyns.length})</span>`;
      if (activeSyns.length > 0) {
        activeSyns.forEach((syn) => {
          const chip = document.createElement("span");
          chip.className = "synergy-chip";
          chip.dataset.tipTitle = syn.name;
          const comboLbl = getSynergyPairLabel(syn, myItems);
          if (comboLbl) chip.dataset.tipSub = comboLbl;
          chip.dataset.tip = syn.desc;
          chip.dataset.tipTap = "1";
          chip.innerHTML =
            `<span class="synergy-chip-dot" style="background:${syn.color}"></span>` +
            `<span class="synergy-chip-name">${syn.name}</span>`;
          synBox.appendChild(chip);
        });
      } else {
        const emp = document.createElement("span");
        emp.className = "synergy-empty";
        emp.textContent = "Пока не активированы";
        synBox.appendChild(emp);
      }
    }

    // 5. Сетка артефактов с пагинацией (без скролла)
    const ownedList = Array.from(myItems)
      .map((id) => ITEMS_DB.find((it) => it.id === id))
      .filter(Boolean);
    const totalOwnedStacks = getTotalItemStacks(myStacks, myItems);
    const titleEl = document.getElementById("pause-inv-items-title");
    if (titleEl) {
      titleEl.textContent =
        totalOwnedStacks > ownedList.length
          ? `Артефакты (${totalOwnedStacks}, уник. ${ownedList.length})`
          : `Артефакты (${ownedList.length})`;
    }

    const gridEl = document.getElementById("pause-inv-grid");
    const prevBtn = document.getElementById("btn-pause-inv-prev");
    const nextBtn = document.getElementById("btn-pause-inv-next");
    const pageInfo = document.getElementById("pause-inv-page");
    if (!gridEl) return;

    const veryShort = window.innerHeight <= 450;
    const compact = window.innerWidth <= 920 || window.innerHeight <= 580;
    const perPage = veryShort ? 4 : compact ? 6 : 8;
    const totalPages = Math.max(1, Math.ceil(ownedList.length / perPage));
    pauseInvPage = clamp(pauseInvPage, 0, totalPages - 1);

    const multi = totalPages > 1;
    prevBtn?.classList.toggle("hidden", !multi);
    nextBtn?.classList.toggle("hidden", !multi);
    pageInfo?.classList.toggle("hidden", !multi);
    if (prevBtn) prevBtn.disabled = pauseInvPage <= 0;
    if (nextBtn) nextBtn.disabled = pauseInvPage >= totalPages - 1;
    if (pageInfo) pageInfo.textContent = `${pauseInvPage + 1} / ${totalPages}`;

    gridEl.innerHTML = "";
    if (ownedList.length === 0) {
      gridEl.innerHTML =
        '<div class="items-modal-empty pause-inv-empty">Артефакты появятся здесь по ходу забега</div>';
      return;
    }

    const slice = ownedList.slice(
      pauseInvPage * perPage,
      (pauseInvPage + 1) * perPage,
    );
    slice.forEach((it) => {
      const rarObj = ITEM_RARITIES[it.rarity] || ITEM_RARITIES.common;
      const stCount = myStacks[it.id] || 1;
      const card = document.createElement("div");
      card.className = `item-modal-card pause-item-card rarity-${rarObj.id}`;
      card.dataset.tipTitle = stCount > 1 ? `${it.name} (×${stCount})` : it.name;
      card.dataset.tipSub =
        rarObj.label +
        ((it.maxStacks || 1) > 1 ? ` • Стакается до ×${it.maxStacks}` : "");
      card.dataset.tip = it.desc;
      card.dataset.tipTap = "1";

      const ic = document.createElement("canvas");
      ic.width = 32;
      ic.height = 32;
      drawItemIcon(ic.getContext("2d"), it.icon, it.color, 16, 16, 24);

      const info = document.createElement("div");
      info.className = "item-modal-info";

      const head = document.createElement("div");
      head.className = "item-modal-head";
      const nm = document.createElement("div");
      nm.className = "item-modal-name";
      nm.style.color = it.color || "#ffd166";
      nm.textContent = it.name;

      const badgesRight = document.createElement("div");
      badgesRight.className = "item-badges-right";
      if (stCount > 1) {
        const sb = document.createElement("span");
        sb.className = "item-stack-badge";
        sb.textContent = `×${stCount}`;
        badgesRight.appendChild(sb);
      }
      const rb = document.createElement("span");
      rb.className = `rarity-badge ${rarObj.id}`;
      rb.textContent = rarObj.label;
      badgesRight.appendChild(rb);
      head.append(nm, badgesRight);

      const tagsWrap = document.createElement("div");
      tagsWrap.className = "item-stat-tags";
      const tags = ITEM_STAT_TAGS[it.id] || [[it.desc, "p"]];
      tags.slice(0, 2).forEach(([txt, kind]) => {
        const sp = document.createElement("span");
        sp.className = "stat-tag " + (kind === "n" ? "neg" : "pos");
        sp.textContent = txt;
        tagsWrap.appendChild(sp);
      });
      info.append(head, tagsWrap);

      card.append(ic, info);
      gridEl.appendChild(card);
    });
  }

  function toggleClientLocalPause(forceState = null) {
    if (!window.game || window.game.netRole !== "client") return;
    const next = forceState !== null ? !!forceState : !clientLocalPauseOpen;
    clientLocalPauseOpen = next;
    const ps = document.getElementById("pause-screen");
    if (!ps) return;
    if (next) {
      pauseInvPage = 0;
      const sub = document.getElementById("pause-subtitle");
      if (sub) sub.textContent = "Меню гостя — игра у хоста продолжается";
      document.getElementById("btn-pause-restart")?.classList.add("hidden");
      renderPauseInventory();
      ps.classList.remove("hidden");
      music.setDuck(0.5);
    } else {
      ps.classList.add("hidden");
      music.setDuck(1.0);
    }
  }

  function setGamePaused(paused, by = "Хост") {
    if (window.game && window.game.netRole === "client") {
      toggleClientLocalPause(paused);
      return;
    }
    if (paused) {
      if (gameState !== STATE.PLAYING) return;
      gameState = STATE.PAUSED;
      pauseInvPage = 0;
      net.pauseStartTs = performance.now();
      net.pausedBy = by;
      const sub = document.getElementById("pause-subtitle");
      if (sub) {
        sub.textContent =
          window.game && window.game.netRole === "host"
            ? `${by} поставил игру на паузу — союзники ждут`
            : "Подземелье замерло в ожидании...";
      }
      document.getElementById("btn-pause-restart")?.classList.remove("hidden");
      renderPauseInventory();
      document.getElementById("pause-screen").classList.remove("hidden");
      music.setDuck(0.45);
      if (window.game && window.game.netRole === "host") {
        net.sendPause(true, by);
      }
    } else {
      clientLocalPauseOpen = false;
      document.getElementById("pause-screen").classList.add("hidden");
      document.getElementById("client-pause-screen")?.classList.add("hidden");
      music.setDuck(1.0);
      if (gameState === STATE.PAUSED) {
        gameState = STATE.PLAYING;
      }
      if (window.game && window.game.netRole === "host") {
        net.sendPause(false);
      }
    }
  }

  function hideAllOverlays() {
    hideUiTooltip();
    closeItemsModal();
    clientLocalPauseOpen = false;
    touchMapOpen = false;
    document.getElementById("minimap")?.classList.remove("active-map");
    document.getElementById("start-screen").classList.add("hidden");
    document.getElementById("pause-screen").classList.add("hidden");
    document.getElementById("client-pause-screen")?.classList.add("hidden");
    document.getElementById("controls-screen")?.classList.add("hidden");
    document.getElementById("death-screen").classList.add("hidden");
    document.getElementById("victory-screen").classList.add("hidden");
    document.getElementById("skill-points-pill")?.classList.add("hidden");
    document.getElementById("boss-bar-wrap")?.classList.remove("show");
  }

  function openMainMenu() {
    net.disconnect();
    gameState = STATE.MENU;
    syncMenuBodyClass();
    hideAllOverlays();
    document.getElementById("start-screen").classList.remove("hidden");
    syncTrialsMenuBadge();
    syncAchievementsMenuBadge();
    switchMenuTab("play");
    music.setDuck(1.0);
    music.play("menu");
  }

  function startNewRun() {
    if (document.activeElement) document.activeElement.blur();
    ensureAudio(true);
    hideAllOverlays();
    music.setDuck(1.0);
    window.game = new Game(selectedCharId);
    gameState = STATE.PLAYING;
    syncMenuBodyClass();
    music.play("floor_0");
  }

  function startOnlineGame(role, roster, mySlot = 0) {
    if (document.activeElement) document.activeElement.blur();
    ensureAudio(true);
    hideAllOverlays();
    document.body.classList.remove("in-menu");
    music.setDuck(1.0);
    const hostEntry = (roster || []).find((r) => r.slot === 0);
    const myEntry = (roster || []).find((r) => r.slot === mySlot);
    const hostCharId = hostEntry ? hostEntry.charId : selectedCharId;
    if (myEntry) selectedCharId = myEntry.charId;
    net.initRematch(roster);
    window.game = new Game(hostCharId, {
      netRole: role,
      roster,
      mySlot,
    });
    gameState = STATE.PLAYING;
    music.play("floor_0");
  }

  document.querySelectorAll(".menu-nav-btn[data-menu-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sfx.coin();
      switchMenuTab(btn.dataset.menuTab);
    });
  });

  function buildLobbyHeroPicker() {
    const wrap = document.getElementById("mp-lobby-chars");
    if (!wrap) return;
    wrap.innerHTML = "";
    CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).forEach((ch) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mp-lobby-char-btn";
      btn.dataset.id = ch.id;
      btn.dataset.tipMode = "hero";
      btn.dataset.heroId = ch.id;

      const c = document.createElement("canvas");
      c.width = 34;
      c.height = 34;
      const cCtx = c.getContext("2d");
      cCtx.save();
      cCtx.translate(17, 18);
      drawHeroSprite(cCtx, ch.id, 11, !!ch.flying);
      cCtx.restore();

      const lbl = document.createElement("span");
      lbl.className = "mp-lobby-char-name";
      lbl.textContent = ch.name;

      const cls = document.createElement("span");
      cls.className = "mp-lobby-char-role";
      cls.textContent = ch.roleClass || ch.tag;

      btn.append(c, lbl, cls);
      btn.addEventListener("click", () => {
        const vp = document.getElementById("mp-lobby-viewport");
        if (vp && performance.now() - Number(vp.dataset.justDragged || 0) < 180) return;
        sfx.coin();
        net.setLobbyHero(ch.id);
      });
      wrap.appendChild(btn);
    });
    attachHeroSlider(
      "mp-lobby-viewport",
      "btn-mp-lobby-prev",
      "btn-mp-lobby-next",
      "mp-lobby-dots",
    );
  }

  document
    .getElementById("btn-mp-lobby-ready")
    ?.addEventListener("click", () => {
      sfx.coin();
      net.toggleLobbyReady();
    });

  document
    .getElementById("btn-mp-close")
    ?.addEventListener("click", () => {
      net.disconnect();
    });

  document.getElementById("btn-mp-host").addEventListener("click", () => {
    ensureAudio();
    net.hostRoom();
  });

  document.getElementById("btn-mp-copy").addEventListener("click", () => {
    if (!net.roomId) return;
    navigator.clipboard?.writeText(net.roomId).catch(() => {});
    net.setStatus(`Код ${net.roomId} скопирован`);
  });

  document.getElementById("btn-mp-join").addEventListener("click", () => {
    ensureAudio();
    const val = document.getElementById("mp-room-input").value;
    net.joinRoom(val);
  });

  document
    .getElementById("btn-start")
    .addEventListener("click", startNewRun);
  document
    .getElementById("btn-restart")
    .addEventListener("click", startNewRun);

  function buildVictoryHeroPicker() {
    const wrap = document.getElementById("mp-victory-chars-track");
    if (!wrap) return;
    wrap.innerHTML = "";
    CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).forEach((ch) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mp-mini-char";
      btn.dataset.id = ch.id;
      btn.dataset.tipMode = "hero";
      btn.dataset.heroId = ch.id;

      const c = document.createElement("canvas");
      c.width = 34;
      c.height = 34;
      const cCtx = c.getContext("2d");
      cCtx.save();
      cCtx.translate(17, 18);
      drawHeroSprite(cCtx, ch.id, 11, !!ch.flying);
      cCtx.restore();

      const info = document.createElement("div");
      info.innerHTML = `<div style="font-weight:800;font-size:0.82rem;">${ch.name}</div><div style="font-size:0.68rem;color:#c8b6a6;">${ch.roleClass || ch.tag}</div>`;

      btn.append(c, info);
      btn.addEventListener("click", () => {
        const vp = document.getElementById("mp-victory-viewport");
        if (vp && performance.now() - Number(vp.dataset.justDragged || 0) < 180) return;
        sfx.coin();
        net.setVictoryHero(ch.id);
        document.getElementById("mp-victory-chars")?.classList.add("hidden");
      });
      wrap.appendChild(btn);
    });
    attachHeroSlider(
      "mp-victory-viewport",
      "btn-mp-victory-prev",
      "btn-mp-victory-next",
      "mp-victory-dots",
    );
  }

  document.getElementById("btn-mp-mode-new")?.addEventListener("click", () => {
    sfx.coin();
    net.setVictoryMode("new");
  });
  document
    .getElementById("btn-mp-mode-ngplus")
    ?.addEventListener("click", () => {
      sfx.coin();
      net.setVictoryMode("ngplus");
    });
  document
    .getElementById("btn-mp-victory-ready")
    ?.addEventListener("click", () => {
      sfx.coin();
      net.toggleVictoryReady();
    });
  document
    .getElementById("btn-mp-victory-change-hero")
    ?.addEventListener("click", () => {
      const wrap = document.getElementById("mp-victory-chars");
      const track = document.getElementById("mp-victory-chars-track");
      if (!wrap) return;
      if (track && !track.children.length) buildVictoryHeroPicker();
      wrap.classList.toggle("hidden");
      net.renderVictoryUI();
      requestAnimationFrame(() => heroSliderRegistry.get("mp-victory-viewport")?.refresh());
    });

  const btnVoiceEl = document.getElementById("btn-voice");
  if (btnVoiceEl) {
    let voiceTouchPtt = false;
    let lastTouchPttTs = 0;
    let lastVoiceClickTs = 0;
    btnVoiceEl.addEventListener(
      "touchstart",
      (ev) => {
        if (voice.pttMode && voice.localStream) {
          ev.preventDefault();
          ev.stopPropagation();
          voiceTouchPtt = true;
          lastTouchPttTs = performance.now();
          ensureAudio();
          voice.setPttHeld(true);
        }
      },
      { passive: false },
    );
    const endTouchPtt = () => {
      if (voiceTouchPtt) {
        voiceTouchPtt = false;
        lastTouchPttTs = performance.now();
        voice.setPttHeld(false);
      }
    };
    btnVoiceEl.addEventListener("touchend", endTouchPtt, { passive: true });
    btnVoiceEl.addEventListener("touchcancel", endTouchPtt, { passive: true });
    btnVoiceEl.addEventListener("click", () => {
      const now = performance.now();
      if (voiceTouchPtt || now - lastTouchPttTs < 500) return;
      if (now - lastVoiceClickTs < 240) return;
      lastVoiceClickTs = now;
      ensureAudio();
      voice.toggleMic();
    });
  }
  document.getElementById("btn-mp-voice")?.addEventListener("click", () => {
    ensureAudio();
    voice.toggleMic();
  });

  // Настройки войс-чата (громкость собеседников и режим Push-to-Talk)
  ["opt-voice-volume", "mp-voice-volume"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", (ev) => {
      voice.setVolume(ev.target.value);
    });
  });
  ["opt-voice-ptt", "mp-voice-ptt"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", (ev) => {
      voice.setPttMode(ev.target.checked);
    });
  });

  document.getElementById("btn-items-prev")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    hideUiTooltip();
    itemsModalPage = Math.max(0, itemsModalPage - 1);
    renderItemsModalPage();
  });
  document.getElementById("btn-items-next")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    hideUiTooltip();
    itemsModalPage++;
    renderItemsModalPage();
  });
  document.getElementById("btn-items-close")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeItemsModal();
  });

  // Пагинация инвентаря в окне паузы
  document.getElementById("btn-pause-inv-prev")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    hideUiTooltip();
    pauseInvPage = Math.max(0, pauseInvPage - 1);
    renderPauseInventory();
  });
  document.getElementById("btn-pause-inv-next")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    hideUiTooltip();
    pauseInvPage++;
    renderPauseInventory();
  });

  // Вкладки настроек («Настройки» / «Управление») и параметры FPS / звука / музыки
  document.getElementById("tab-btn-general")?.addEventListener("click", () => {
    switchSettingsTab("general");
  });
  document.getElementById("tab-btn-controls")?.addEventListener("click", () => {
    switchSettingsTab("controls");
  });
  document.querySelectorAll("#fps-btn-group .fps-opt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      gameSettings.maxFps = Number(btn.dataset.fps) || 0;
      saveGameSettings();
      syncGameSettingsUI();
      sfx.coin();
    });
  });
  document.getElementById("opt-show-fps")?.addEventListener("change", (ev) => {
    gameSettings.showFps = !!ev.target.checked;
    saveGameSettings();
    syncGameSettingsUI();
  });
  document.getElementById("opt-sfx-volume")?.addEventListener("input", (ev) => {
    gameSettings.sfxVolume = clamp(Math.round(Number(ev.target.value) || 0), 0, 100);
    saveGameSettings();
    syncAudioSettingsUI();
  });
  document.getElementById("opt-sfx-enabled")?.addEventListener("change", (ev) => {
    const shouldMute = !ev.target.checked;
    if (muted !== shouldMute) toggleMute();
  });
  document.getElementById("opt-music-volume")?.addEventListener("input", (ev) => {
    gameSettings.musicVolume = clamp(Math.round(Number(ev.target.value) || 0), 0, 100);
    saveGameSettings();
    syncAudioSettingsUI();
    music.unlock();
  });
  document.getElementById("opt-music-enabled")?.addEventListener("change", (ev) => {
    gameSettings.musicEnabled = !!ev.target.checked;
    saveGameSettings();
    syncAudioSettingsUI();
    if (gameSettings.musicEnabled) music.unlock();
  });
  document.getElementById("items-modal")?.addEventListener("click", (ev) => {
    if (ev.target && ev.target.id === "items-modal") {
      closeItemsModal();
    }
  });

  document
    .getElementById("btn-pause-restart")
    .addEventListener("click", () => {
      if (net.role === "host" && net.isConnected()) {
        net.hostStartGame();
      } else {
        startNewRun();
      }
    });
  document
    .getElementById("btn-victory-restart")
    .addEventListener("click", startNewRun);
  document.getElementById("btn-ng-plus").addEventListener("click", () => {
    if (!window.game) return;
    hideAllOverlays();
    window.game.loadFloor(window.game.floorIndex + 1);
    gameState = STATE.PLAYING;
  });
  document.getElementById("btn-resume").addEventListener("click", () => {
    setGamePaused(false);
  });
  document.getElementById("btn-pause").addEventListener("click", () => {
    if (gameState === STATE.PLAYING) {
      if (window.game && window.game.netRole === "client") {
        toggleClientLocalPause();
      } else {
        setGamePaused(true, "Хост");
      }
    }
  });
  document
    .getElementById("btn-client-pause-items")
    ?.addEventListener("click", () => {
      openItemsModal();
    });
  document
    .getElementById("btn-client-pause-controls")
    ?.addEventListener("click", () => {
      document.getElementById("client-pause-screen")?.classList.add("hidden");
      openControlsModal(STATE.PAUSED);
    });
  document
    .getElementById("btn-client-pause-menu")
    ?.addEventListener("click", openMainMenu);
  document
    .getElementById("btn-pause-menu")
    .addEventListener("click", openMainMenu);
  document
    .getElementById("btn-death-menu")
    .addEventListener("click", openMainMenu);
  document
    .getElementById("btn-victory-menu")
    .addEventListener("click", openMainMenu);
  document
    .getElementById("btn-mute")
    .addEventListener("click", toggleMute);
  document
    .getElementById("btn-menu-mute")
    ?.addEventListener("click", toggleMute);

  function toggleTouchMap(ev) {
    if (ev) {
      ev.stopPropagation();
      ev.preventDefault();
    }
    if (gameState !== STATE.PLAYING) return;
    touchMapOpen = !touchMapOpen;
    miniCanvas?.classList.toggle("active-map", touchMapOpen);
  }

  // Открытие карты этажа по клику/тапу прямо по мини-карте (а также удержанием Tab)
  if (miniCanvas) {
    miniCanvas.addEventListener("click", (ev) => {
      hideUiTooltip();
      toggleTouchMap(ev);
    });
    miniCanvas.addEventListener("keydown", (ev) => {
      if (ev.code === "Enter" || ev.code === "Space") {
        toggleTouchMap(ev);
      }
    });
  }

  // Кнопки настройки управления (из паузы)
  document
    .getElementById("btn-pause-controls")
    .addEventListener("click", () => openControlsModal(STATE.PAUSED));
  document
    .getElementById("btn-controls-close")
    .addEventListener("click", closeControlsModal);
  document
    .getElementById("btn-controls-reset")
    .addEventListener("click", () => {
      keybinds = { ...DEFAULT_BINDS };
      saveKeybinds();
      gameSettings = { ...DEFAULT_GAME_SETTINGS };
      saveGameSettings();
      if (muted) toggleMute();
      voice.resetSettings();
      updateAbilityKeyLabels();
      syncGameSettingsUI();
      renderControlsModal();
      sfx.coin();
    });

  function bindActionButton(id, fn) {
    const el = document.getElementById(id);
    if (!el) return;
    let lastTouch = 0;
    el.addEventListener(
      "touchstart",
      (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        lastTouch = performance.now();
        if (gameState === STATE.PLAYING && window.game) fn();
      },
      { passive: false },
    );
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (performance.now() - lastTouch < 400) return;
      if (gameState === STATE.PLAYING && window.game) fn();
    });
  }

  bindActionButton("btn-ab-slot-0", () => window.game.handleAbilityButtonClick(0));
  bindActionButton("btn-ab-slot-1", () => window.game.handleAbilityButtonClick(1));
  bindActionButton("btn-ab-slot-2", () => window.game.handleAbilityButtonClick(2));
  bindActionButton("btn-ab-up-0", () => window.game.upgradeAbilitySlot(0));
  bindActionButton("btn-ab-up-1", () => window.game.upgradeAbilitySlot(1));
  bindActionButton("btn-ab-up-2", () => window.game.upgradeAbilitySlot(2));
  bindActionButton("btn-ab-usable", () => window.game.usePocketItem());
  bindActionButton("btn-ab-estus", () => window.game.tryEstus());
  bindActionButton("btn-ab-roll", () => window.game.tryRoll());
  bindActionButton("btn-ab-bomb", () => window.game.placeBomb());

  // Клик / тап по холсту: закрытие карты, открытие окна предметов или реролл в магазине
  canvas.addEventListener("click", (ev) => {
    voice.resumePlayback();
    if (touchItemsOpen) {
      closeItemsModal();
      return;
    }
    if (touchMapOpen) {
      toggleTouchMap(ev);
      return;
    }
    if (itemsExpandRect) {
      const cx = ev.clientX;
      const cy = ev.clientY;
      if (
        cx >= itemsExpandRect.x &&
        cx <= itemsExpandRect.x + itemsExpandRect.w &&
        cy >= itemsExpandRect.y &&
        cy <= itemsExpandRect.y + itemsExpandRect.h
      ) {
        openItemsModal();
        return;
      }
    }
    if (gameState !== STATE.PLAYING || !window.game) return;
    const room = window.game.currentRoom;
    if (!room || room.type !== "shop" || !room.rerollMachine) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (ev.clientX - rect.left) * (CANVAS_W / rect.width);
    const my = (ev.clientY - rect.top) * (CANVAS_H / rect.height);
    if (
      Math.hypot(mx - room.rerollMachine.x, my - room.rerollMachine.y) <
      34
    ) {
      window.game.tryShopReroll();
    }
  });

  let lastTime = 0;
  let fpsFrameCount = 0;
  let fpsLastReport = 0;
  let lastRenderedState = "";
  let lastMenuRenderTs = 0;
  let lastFadeActive = false;
  let lastPauseSec = -1;
  const cachedHudRects = { hudBottom: 42, hudRight: 0, fpsBottom: 0 };
  function gameLoop(timestamp) {
    if (gameSettings.maxFps > 0 && lastTime > 0) {
      const minMs = 1000 / gameSettings.maxFps;
      if (timestamp - lastTime < minMs - 0.5) {
        requestAnimationFrame(gameLoop);
        return;
      }
    }

    const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0.016);
    lastTime = timestamp;

    if (gameSettings.showFps) {
      fpsFrameCount++;
      if (!fpsLastReport) fpsLastReport = timestamp;
      const span = timestamp - fpsLastReport;
      if (span >= 450) {
        const curFps = Math.round((fpsFrameCount * 1000) / span);
        const fpsEl = document.getElementById("fps-counter");
        if (fpsEl) fpsEl.textContent = `${curFps} FPS`;
        fpsFrameCount = 0;
        fpsLastReport = timestamp;
      }
    }

    // Плавное затухание и перезапуск при удержании клавиши рестарта
    const canHoldRestart =
      net.role === "none" &&
      (gameState === STATE.PLAYING ||
        gameState === STATE.PAUSED ||
        gameState === STATE.DEAD ||
        gameState === STATE.VICTORY);
    if (canHoldRestart && isActionDown("restart") && !rHoldLocked) {
      rHoldTimer = Math.min(R_HOLD_DURATION, rHoldTimer + dt);
      if (rHoldTimer >= R_HOLD_DURATION) {
        rHoldTimer = 0;
        rHoldLocked = true;
        startNewRun();
      }
    } else if (rHoldTimer > 0) {
      rHoldTimer = Math.max(0, rHoldTimer - dt * 2.8);
    }

    const fadeActive = rHoldTimer > 0.001;
    if (fadeActive || lastFadeActive) {
      lastFadeActive = fadeActive;
      const fadeEl = document.getElementById("restart-fade");
      const fillEl = document.getElementById("restart-fade-fill");
      if (fadeEl && fillEl) {
        const progress = clamp(rHoldTimer / R_HOLD_DURATION, 0, 1);
        fadeEl.style.opacity =
          progress > 0.02 ? String(progress * 0.96) : "0";
        fillEl.style.width = `${progress * 100}%`;
      }
    }

    if (net.role !== "none") {
      net.tickHeartbeat(dt);
    }

    if (gameState === STATE.PAUSED && net.role === "client" && net.pauseStartTs > 0) {
      const sec = Math.max(0, Math.floor((performance.now() - net.pauseStartTs) / 1000));
      if (sec !== lastPauseSec) {
        lastPauseSec = sec;
        const mm = String(Math.floor(sec / 60)).padStart(2, "0");
        const ss = String(sec % 60).padStart(2, "0");
        const tEl = document.getElementById("client-pause-timer");
        if (tEl) tEl.textContent = `${mm}:${ss}`;
      }
    } else {
      lastPauseSec = -1;
    }

    if (window.game && !document.hidden) {
      const portraitHold = isPortraitMobile();
      if (portraitHold) {
        clearAllActiveInputs();
      }
      if (gameState === STATE.PLAYING && (!portraitHold || net.role !== "none")) {
        window.game.update(dt);
        window.game.render();
        lastRenderedState = STATE.PLAYING;
      } else if (gameState === STATE.MENU && window.renderer3d && !portraitHold) {
        // Живая 3D-сцена подземелья с выбранным героем на фоне меню (30 FPS на телефонах)
        const minMenuGap = isMobileLayout() ? 33 : 16;
        if (timestamp - lastMenuRenderTs >= minMenuGap) {
          lastMenuRenderTs = timestamp;
          window.renderer3d.renderMenuBackdrop(selectedCharId, activeMenuTab);
        }
        lastRenderedState = STATE.MENU;
      } else if (
        (gameState === STATE.DEAD || gameState === STATE.VICTORY) &&
        (window.game.endAnimTimer || 0) > 0 &&
        !portraitHold
      ) {
        // Плавно доигрываем 3D-анимацию смерти/победы, после чего замираем без нагрузки на GPU
        window.game.updateEndAnimation(dt);
        window.game.render();
        lastRenderedState = gameState;
      } else if (gameState !== STATE.MENU && lastRenderedState !== gameState) {
        // В паузе/после окончания финальной анимации рендерим кадр один раз и не грузим GPU впустую
        window.game.render();
        lastRenderedState = gameState;
      }
    }
    requestAnimationFrame(gameLoop);
  }

  function isMobileLayout() {
    return (
      window.innerWidth <= 920 ||
      (window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
    );
  }

  function isPortraitMobile() {
    return isMobileLayout() && window.innerHeight > window.innerWidth;
  }

  function syncMobileLayout() {
    const mobile = isMobileLayout();
    const hudTop = document.getElementById("hud-top");
    const hudRight = hudTop?.querySelector(".hud-right");
    const hudBottom = document.getElementById("hud-bottom");
    const abilityBar = hudBottom?.querySelector(".ability-bar");
    const controlsMini = document.querySelector(".controls-mini");
    const joyMove = document.getElementById("joy-move");
    const joyShoot = document.getElementById("joy-shoot");
    const btnSlot0 = document.getElementById("ab-wrap-0");
    const btnSlot1 = document.getElementById("ab-wrap-1");
    const btnSlot2 = document.getElementById("ab-wrap-2");
    const btnUsable = document.getElementById("btn-ab-usable");
    const btnEstus = document.getElementById("btn-ab-estus");
    const btnRoll = document.getElementById("btn-ab-roll");
    const btnBomb = document.getElementById("btn-ab-bomb");

    if (
      !hudTop ||
      !hudBottom ||
      !abilityBar ||
      !controlsMini ||
      !joyMove ||
      !joyShoot
    )
      return;

    let joyActionsLeft = joyMove.querySelector(".joy-actions-left");
    if (!joyActionsLeft) {
      joyActionsLeft = document.createElement("div");
      joyActionsLeft.className = "joy-actions joy-actions-left";
      joyMove.appendChild(joyActionsLeft);
    }

    let joyActionsRight = joyShoot.querySelector(".joy-actions-right");
    if (!joyActionsRight) {
      joyActionsRight = document.createElement("div");
      joyActionsRight.className = "joy-actions joy-actions-right";
      joyShoot.appendChild(joyActionsRight);
    }

    if (mobile) {
      if (controlsMini.parentElement !== hudTop && hudRight) {
        hudTop.insertBefore(controlsMini, hudRight);
      }
      [btnBomb, btnUsable, btnEstus].forEach((btn) => {
        if (btn && btn.parentElement !== joyActionsLeft) {
          joyActionsLeft.appendChild(btn);
        }
      });
      [btnSlot0, btnSlot1, btnSlot2, btnRoll].forEach((btn) => {
        if (btn && btn.parentElement !== joyActionsRight) {
          joyActionsRight.appendChild(btn);
        }
      });
    } else {
      if (controlsMini.parentElement !== hudBottom) {
        hudBottom.appendChild(controlsMini);
      }
      [
        btnSlot0,
        btnSlot1,
        btnSlot2,
        btnUsable,
        btnEstus,
        btnRoll,
        btnBomb,
      ].forEach((btn) => {
        if (btn && btn.parentElement !== abilityBar) {
          abilityBar.appendChild(btn);
        }
      });
    }
  }

  function syncFpsPosition() {
    const fpsEl = document.getElementById("fps-counter");
    const mobile = isMobileLayout();
    const rightPad = mobile ? 8 : 16;
    const hudTop = document.getElementById("hud-top");
    let hudBottom = mobile ? 42 : 76;
    let hudRight = 0;
    let hudTopY = 10;
    if (hudTop) {
      const hr = hudTop.getBoundingClientRect();
      if (hr.width > 0 && hr.bottom > 0) {
        hudBottom = Math.round(hr.bottom);
        hudRight = Math.round(hr.right);
        hudTopY = Math.round(hr.top);
      }
    }
    cachedHudRects.hudBottom = hudBottom;
    cachedHudRects.hudRight = hudRight;

    if (!fpsEl) return;
    fpsEl.style.right = `${rightPad}px`;
    if (hudRight > 0) {
      if (hudRight > window.innerWidth - 115) {
        fpsEl.style.top = `${hudBottom + 6}px`;
      } else {
        fpsEl.style.top = `${hudTopY + 4}px`;
      }
    } else {
      fpsEl.style.top = mobile ? "50px" : "102px";
    }
    if (gameSettings.showFps && !fpsEl.classList.contains("hidden")) {
      const fr = fpsEl.getBoundingClientRect();
      cachedHudRects.fpsBottom = fr.bottom > 0 ? Math.round(fr.bottom) : 0;
    } else {
      cachedHudRects.fpsBottom = 0;
    }
  }

  // ====================================================================
  // ЕДИНАЯ СИСТЕМА ПОДСКАЗОК (HOVER НА ПК / НАЖАТИЕ НА ТЕЛЕФОНАХ)
  // ====================================================================
  let uiTipTarget = null;
  let uiTipPinned = false;

  function buildControlsTooltipHtml() {
    if (isMobileLayout()) {
      return `
        <div class="ui-tip-title">Управление на телефоне</div>
        <div class="ui-tip-grid">
          <span class="ui-tip-kbd">Левый стик</span><span class="ui-tip-desc">Движение</span>
          <span class="ui-tip-kbd">Правый стик</span><span class="ui-tip-desc">Стрельба (4 стороны)</span>
          <span class="ui-tip-kbd">Мини-карта</span><span class="ui-tip-desc">Открыть карту этажа</span>
          <span class="ui-tip-kbd">Пауза</span><span class="ui-tip-desc">Инвентарь, настройки, выход</span>
        </div>
        <div class="ui-tip-note">Свайпайте слайдер героев влево и вправо, чтобы выбрать персонажа.</div>
      `;
    }
    const mv = `${formatKeyCode(keybinds.moveUp)}${formatKeyCode(keybinds.moveLeft)}${formatKeyCode(keybinds.moveDown)}${formatKeyCode(keybinds.moveRight)}`;
    const sh = `${formatKeyCode(keybinds.shootUp)}${formatKeyCode(keybinds.shootLeft)}${formatKeyCode(keybinds.shootDown)}${formatKeyCode(keybinds.shootRight)}`;
    const abs = `${formatKeyCode(keybinds.ab0)} / ${formatKeyCode(keybinds.ab1)} / ${formatKeyCode(keybinds.ab2)}`;
    return `
      <div class="ui-tip-title">Управление</div>
      <div class="ui-tip-grid">
        <span class="ui-tip-kbd">${mv}</span><span class="ui-tip-desc">Движение</span>
        <span class="ui-tip-kbd">${sh}</span><span class="ui-tip-desc">Стрельба (4 стороны)</span>
        <span class="ui-tip-kbd">${formatKeyCode(keybinds.roll)}</span><span class="ui-tip-desc">Перекат (неуязвимость)</span>
        <span class="ui-tip-kbd">${formatKeyCode(keybinds.estus)} / ${formatKeyCode(keybinds.bomb)} / ${formatKeyCode(keybinds.usable)}</span><span class="ui-tip-desc">Нектар / Бомба / Карман</span>
        <span class="ui-tip-kbd">${abs}</span><span class="ui-tip-desc">Навыки и прокачка</span>
        <span class="ui-tip-kbd">${formatKeyCode(keybinds.map)} / Клик мини-карты</span><span class="ui-tip-desc">Карта этажа</span>
        <span class="ui-tip-kbd">Esc</span><span class="ui-tip-desc">Пауза, инвентарь и меню</span>
      </div>
      <div class="ui-tip-note">На новом уровне нажмите <b>+</b> или <b>${abs}</b> для прокачки навыка.</div>
    `;
  }

  function escapeTipText(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getTooltipTrigger(node) {
    if (!node || !node.closest) return null;
    const el = node.closest("[data-tip], [data-tip-mode], [title]");
    if (!el) return null;
    if (el.hasAttribute("title") && !el.dataset.tip && !el.dataset.tipMode) {
      const t = el.getAttribute("title");
      if (t) {
        el.dataset.tip = t;
        el.removeAttribute("title");
      }
    }
    if (!el.dataset.tip && !el.dataset.tipMode) return null;
    return el;
  }

  function positionUiTooltip(targetEl) {
    const tip = document.getElementById("ui-tooltip");
    if (!tip || !targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;

    let left = rect.left + rect.width / 2 - tw / 2;
    left = clamp(left, pad, Math.max(pad, vw - tw - pad));

    let top = rect.top - th - 8;
    if (top < pad) {
      top = rect.bottom + 8;
    }
    if (top + th > vh - pad) {
      top = Math.max(pad, vh - th - pad);
    }

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function showUiTooltip(targetEl, pinned = false) {
    const tip = document.getElementById("ui-tooltip");
    if (!tip || !targetEl) return;

    if (uiTipTarget && uiTipTarget !== targetEl) {
      uiTipTarget.classList.remove("tip-active");
    }

    tip.classList.remove("ui-tooltip-wide");
    if (targetEl.dataset.tipMode === "controls") {
      tip.innerHTML = buildControlsTooltipHtml();
    } else if (targetEl.dataset.tipMode === "hero") {
      const ch = CHARACTERS.find((c) => c.id === targetEl.dataset.heroId);
      if (!ch) return;
      tip.classList.add("ui-tooltip-wide");
      tip.innerHTML = buildHeroDetailHtml(ch);
    } else if (targetEl.dataset.tipMode === "pacts") {
      const activeSet =
        window.game && window.game.activePacts
          ? window.game.activePacts
          : getActivePactSet();
      const heat = getHeatLevel(activeSet);
      const list = PACTS_DB.filter((p) => activeSet.has(p.id));
      if (list.length === 0) return;
      const rows = list
        .map(
          (p) =>
            `<div class="ui-tip-pact-row"><div class="ui-tip-pact-name">${escapeTipText(p.name)} (+${p.heat})</div><div class="ui-tip-pact-desc">${escapeTipText(p.desc)}</div></div>`,
        )
        .join("");
      tip.innerHTML = `<div class="ui-tip-title">Печати Тьмы • Уровень ${heat}</div><div class="ui-tip-pacts-list">${rows}</div>`;
    } else {
      const ttl = targetEl.dataset.tipTitle || "";
      const sub = targetEl.dataset.tipSub || "";
      const body = targetEl.dataset.tip || "";
      if (!ttl && !body) return;
      tip.innerHTML =
        (ttl ? `<div class="ui-tip-title">${escapeTipText(ttl)}</div>` : "") +
        (sub ? `<div class="ui-tip-sub">${escapeTipText(sub)}</div>` : "") +
        (body ? `<div class="ui-tip-body">${escapeTipText(body)}</div>` : "");
    }

    uiTipTarget = targetEl;
    uiTipPinned = !!pinned;
    if (pinned) targetEl.classList.add("tip-active");

    tip.classList.remove("hidden");
    positionUiTooltip(targetEl);
    tip.classList.add("visible");
  }

  function hideUiTooltip() {
    const tip = document.getElementById("ui-tooltip");
    if (uiTipTarget) {
      uiTipTarget.classList.remove("tip-active");
    }
    uiTipTarget = null;
    uiTipPinned = false;
    if (tip) {
      tip.classList.remove("visible", "ui-tooltip-wide");
      tip.classList.add("hidden");
    }
  }

  function initTooltips() {
    document.querySelectorAll("[title]").forEach((el) => {
      const t = el.getAttribute("title");
      if (t) {
        if (!el.dataset.tip) el.dataset.tip = t;
        el.removeAttribute("title");
      }
    });

    document.addEventListener("pointerover", (ev) => {
      if (ev.pointerType === "touch") return;
      const el = getTooltipTrigger(ev.target);
      if (!el) return;
      if (uiTipPinned && uiTipTarget && uiTipTarget !== el) return;
      showUiTooltip(el, false);
    });

    document.addEventListener("pointerout", (ev) => {
      if (ev.pointerType === "touch") return;
      if (!uiTipTarget || uiTipPinned) return;
      if (
        ev.relatedTarget &&
        uiTipTarget.contains &&
        uiTipTarget.contains(ev.relatedTarget)
      ) {
        return;
      }
      if (ev.target && uiTipTarget.contains && uiTipTarget.contains(ev.target)) {
        hideUiTooltip();
      }
    });

    document.addEventListener("click", (ev) => {
      const tapEl = ev.target && ev.target.closest ? ev.target.closest("[data-tip-tap='1']") : null;
      if (tapEl) {
        ev.stopPropagation();
        if (uiTipPinned && uiTipTarget === tapEl) {
          hideUiTooltip();
        } else {
          showUiTooltip(tapEl, true);
        }
        return;
      }

      if (isMobileLayout() && ev.target && ev.target.closest && ev.target.closest(".char-card")) {
        return;
      }

      if (uiTipTarget) {
        hideUiTooltip();
      }
    });
  }

  // ====================================================================
  // ЗАЛ ИСПЫТАНИЙ (ПЕЧАТИ ТЬМЫ) И ОТДЕЛЬНЫЙ ЭКРАН ДОСТИЖЕНИЙ + КОНЦОВОК
  // ====================================================================
  function syncTrialsMenuBadge() {
    const heat = getHeatLevel();
    const pill = document.getElementById("menu-heat-pill");
    if (pill) {
      pill.textContent = String(heat);
      pill.classList.toggle("hidden", heat <= 0);
    }
    const valEl = document.getElementById("trials-heat-val");
    const badgeEl = document.getElementById("trials-heat-badge");
    if (valEl) valEl.textContent = String(heat);
    if (badgeEl) badgeEl.classList.toggle("active", heat > 0);
  }

  function syncAchievementsMenuBadge() {
    const doneCount = trialsProfile.feats ? trialsProfile.feats.length : 0;
    const totalCount = FEATS_DB.length;
    const pill = document.getElementById("menu-ach-pill");
    if (pill) pill.textContent = `${doneCount}/${totalCount}`;
    const val = document.getElementById("ach-progress-val");
    if (val) val.textContent = `${doneCount} / ${totalCount}`;
    const endsCount = document.getElementById("ach-endings-count");
    if (endsCount) endsCount.textContent = `${getUnlockedEndings().length}/4`;
  }

  function renderTrialsModal() {
    syncTrialsMenuBadge();
    const pactsGrid = document.getElementById("trials-pacts-grid");
    if (pactsGrid) {
      pactsGrid.innerHTML = "";
      const active = getActivePactSet();
      PACTS_DB.forEach((pact) => {
        const isOn = active.has(pact.id);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pact-card" + (isOn ? " active" : "");
        btn.innerHTML =
          `<div class="pact-info"><div class="pact-name">${pact.name}</div><div class="pact-desc">${pact.desc}</div></div>` +
          `<span class="pact-cost">+${pact.heat}</span>`;
        btn.addEventListener("click", () => {
          const idx = trialsProfile.pacts.indexOf(pact.id);
          if (idx === -1) trialsProfile.pacts.push(pact.id);
          else trialsProfile.pacts.splice(idx, 1);
          saveTrialsProfile();
          sfx.coin();
          renderTrialsModal();
        });
        pactsGrid.appendChild(btn);
      });
    }
    const clearBtn = document.getElementById("btn-trials-clear-pacts");
    if (clearBtn) {
      clearBtn.disabled = getHeatLevel() === 0;
    }
  }

  function openTrialsModal() {
    switchMenuTab("trials");
  }

  function closeTrialsModal() {
    switchMenuTab("play");
  }

  let activeAchTab = "feats";

  function renderAchievementsModal() {
    syncAchievementsMenuBadge();
    const unlockedEnds = getUnlockedEndings();

    const recEl = document.getElementById("trials-records-strip");
    if (recEl) {
      const validSynSet = new Set(SYNERGIES_DB.map((s) => s.id));
      const itemsFound = trialsProfile.discoveredItems.filter((id) =>
        ITEMS_BY_ID.has(id),
      ).length;
      const synsFound = trialsProfile.discoveredSynergies.filter((id) =>
        validSynSet.has(id),
      ).length;
      const recs = [
        [`${trialsProfile.bestFloor || 1} / ${FLOOR_THEMES.length}`, "Лучший этаж"],
        [`${itemsFound} / ${ITEMS_DB.length}`, "Предметы"],
        [`${synsFound} / ${SYNERGIES_DB.length}`, "Синергии"],
        [`${unlockedEnds.length} / 4`, "Концовки"],
        [`${trialsProfile.bestHeatWin || 0}`, "Макс. Печать"],
      ];
      recEl.innerHTML = recs
        .map(
          ([v, l]) =>
            `<div class="record-cell"><div class="record-val">${v}</div><div class="record-lbl">${l}</div></div>`,
        )
        .join("");
    }

    const featsGrid = document.getElementById("trials-feats-grid");
    if (featsGrid) {
      featsGrid.innerHTML = "";
      FEATS_DB.forEach((feat) => {
        const done = trialsProfile.feats.includes(feat.id);
        const card = document.createElement("div");
        card.className = "feat-card" + (done ? " done" : "");
        card.dataset.tipTitle = done
          ? `${feat.title} — выполнено`
          : feat.title;
        if (feat.unlocks) card.dataset.tipSub = feat.unlocks;
        card.dataset.tip = feat.desc;
        card.dataset.tipTap = "1";
        card.innerHTML =
          `<span class="feat-dot"></span>` +
          `<div class="feat-text"><div class="feat-title">${feat.title}</div><div class="feat-sub">${feat.unlocks || feat.desc}</div></div>`;
        featsGrid.appendChild(card);
      });
    }

    const endsGrid = document.getElementById("ach-endings-grid");
    if (endsGrid) {
      endsGrid.innerHTML = "";
      Object.entries(ENDINGS).forEach(([key, info]) => {
        const ok = unlockedEnds.includes(key);
        const card = document.createElement("div");
        card.className = "ending-ach-card" + (ok ? " unlocked" : "");
        card.style.setProperty("--end-col", info.portalColor || "#f5c451");
        card.innerHTML =
          `<div class="ending-ach-head">` +
            `<span class="ending-ach-badge">${escapeTipText(info.badge)}</span>` +
            `<span class="ending-ach-status">${ok ? "Открыта" : "Закрыта"}</span>` +
          `</div>` +
          `<div class="ending-ach-title">${escapeTipText(ok ? info.title : info.bossName)}</div>` +
          `<div class="ending-ach-boss">Босс: ${escapeTipText(info.bossName)}</div>` +
          `<div class="ending-ach-desc">${escapeTipText(
            ok
              ? info.desc
              : `Пройдите 8-й этаж и войдите в портал к боссу «${info.bossName}».`,
          )}</div>`;
        endsGrid.appendChild(card);
      });
    }
  }

  function switchAchievementsTab(tab) {
    activeAchTab = tab === "endings" ? "endings" : "feats";
    const isEnd = activeAchTab === "endings";
    hideUiTooltip();
    document
      .getElementById("ach-tab-feats")
      ?.classList.toggle("active", !isEnd);
    document
      .getElementById("ach-tab-endings")
      ?.classList.toggle("active", isEnd);
    document
      .getElementById("ach-tab-feats")
      ?.setAttribute("aria-selected", String(!isEnd));
    document
      .getElementById("ach-tab-endings")
      ?.setAttribute("aria-selected", String(isEnd));
    document
      .getElementById("ach-panel-feats")
      ?.classList.toggle("hidden", isEnd);
    document
      .getElementById("ach-panel-endings")
      ?.classList.toggle("hidden", !isEnd);
    renderAchievementsModal();
  }

  function openAchievementsModal(tab = "feats") {
    switchMenuTab("achievements");
    switchAchievementsTab(tab);
  }

  function closeAchievementsModal() {
    switchMenuTab("play");
  }

  document
    .getElementById("btn-trials-clear-pacts")
    ?.addEventListener("click", () => {
      trialsProfile.pacts = [];
      saveTrialsProfile();
      sfx.coin();
      renderTrialsModal();
    });
  document
    .getElementById("ach-tab-feats")
    ?.addEventListener("click", () => switchAchievementsTab("feats"));
  document
    .getElementById("ach-tab-endings")
    ?.addEventListener("click", () => switchAchievementsTab("endings"));

  function handleViewportChange() {
    hideUiTooltip();
    syncMobileLayout();
    syncFpsPosition();
    refreshAllHeroSliders();
    if (isMobileLayout() && activeSettingsTab === "controls") {
      switchSettingsTab("general");
    }
    if (touchItemsOpen) {
      renderItemsModalPage();
    }
    if (gameState === STATE.PAUSED || clientLocalPauseOpen) {
      renderPauseInventory();
    }
    if (window.renderer3d) {
      window.renderer3d.resize();
    }
  }

  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("orientationchange", () => {
    setTimeout(handleViewportChange, 120);
  });

  window.onload = function () {
    buildCharacterSelector();
    updateAbilityKeyLabels();
    syncGameSettingsUI();
    voice.syncSettingsUI();
    syncTrialsMenuBadge();
    syncAchievementsMenuBadge();
    renderAchievementsModal();
    initTooltips();
    syncMobileLayout();
    syncFpsPosition();
    music.play("menu");
    window.game = new Game(selectedCharId);
    const startEl = document.getElementById("start-screen");
    if (startEl) startEl.dataset.activeTab = "play";
    syncMenuBodyClass();
    syncMenuHeroCaption(selectedCharId);
    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  };
})();

document
  .getElementById("btn-fullscreen")
  .addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });


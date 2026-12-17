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
  let selectedCharId = "isaac";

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

  // ====================================================================
  // 2. ПРОЦЕДУРНЫЙ ЗВУК (WEB AUDIO API)
  // ====================================================================
  // Блокируем контекстное меню браузера (ПКМ и длинный тап) и перетаскивание
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());

  // Настройки производительности и звука (FPS, счётчик FPS, громкость эффектов)
  const DEFAULT_GAME_SETTINGS = {
    maxFps: 0,
    showFps: false,
    sfxVolume: 100,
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
        : 100;
      return {
        maxFps,
        showFps: !!raw.showFps,
        sfxVolume: sfxVol,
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

  function ensureAudio() {
    if (muted || appAudioSuspended || document.hidden) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(freq, endFreq, dur, type = "sine", gainVal = 0.12) {
    const volMult = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
    if (volMult <= 0.001) return;
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq)
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          now + dur,
        );
      g.gain.setValueAtTime(gainVal * volMult, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch (e) {}
  }

  const sfx = {
    tear: () => tone(520, 290, 0.08, "triangle", 0.09),
    brimstone: () => {
      tone(170, 62, 0.42, "sawtooth", 0.16);
      tone(340, 110, 0.36, "square", 0.09);
    },
    hit: () => tone(210, 95, 0.07, "square", 0.08),
    crit: () => tone(740, 320, 0.14, "sawtooth", 0.11),
    hurt: () => tone(180, 65, 0.22, "sawtooth", 0.16),
    coin: () => tone(880, 1320, 0.09, "sine", 0.11),
    item: () => {
      tone(440, 440, 0.12, "triangle", 0.12);
      setTimeout(() => tone(660, 660, 0.14, "triangle", 0.12), 90);
      setTimeout(() => tone(880, 1100, 0.22, "triangle", 0.13), 180);
    },
    roll: () => tone(190, 90, 0.14, "sine", 0.1),
    estus: () => tone(360, 720, 0.25, "sine", 0.12),
    bkb: () => tone(280, 560, 0.3, "triangle", 0.14),
    finger: () => tone(640, 80, 0.32, "sawtooth", 0.17),
    bombExplode: () => tone(110, 32, 0.35, "sawtooth", 0.2),
    secret: () => {
      tone(392, 392, 0.1, "triangle", 0.12);
      setTimeout(() => tone(523, 523, 0.1, "triangle", 0.12), 100);
      setTimeout(() => tone(659, 784, 0.28, "triangle", 0.14), 200);
    },
    levelUp: () => {
      tone(523, 784, 0.16, "sine", 0.13);
      setTimeout(() => tone(784, 1046, 0.24, "sine", 0.13), 120);
    },
    doorClose: () => {
      tone(135, 48, 0.16, "sawtooth", 0.15);
      setTimeout(() => tone(80, 35, 0.14, "square", 0.12), 45);
    },
    doorOpen: () => {
      tone(160, 290, 0.15, "triangle", 0.12);
      setTimeout(() => tone(290, 420, 0.18, "triangle", 0.11), 90);
    },
  };

  const ICON_SOUND_ON =
    '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z" fill="#f3e7d6"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_SOUND_OFF =
    '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z" fill="#9e8f8a"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="#ff595e" stroke-width="2.2" stroke-linecap="round"/></svg>';

  function syncAudioSettingsUI() {
    const btn = document.getElementById("btn-mute");
    if (btn) {
      btn.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
      btn.removeAttribute("title");
      btn.dataset.tip = muted ? "Звук: ВЫКЛ (M)" : "Звук: ВКЛ (M)";
      btn.classList.toggle("is-muted", muted);
    }
    const sfxChk = document.getElementById("opt-sfx-enabled");
    if (sfxChk) sfxChk.checked = !muted;
    const sfxVol = document.getElementById("opt-sfx-volume");
    const sfxVolVal = document.getElementById("opt-sfx-volume-val");
    if (sfxVol && Number(sfxVol.value) !== gameSettings.sfxVolume) {
      sfxVol.value = String(gameSettings.sfxVolume);
    }
    if (sfxVolVal) sfxVolVal.textContent = `${gameSettings.sfxVolume}%`;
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
    muted = !muted;
    if (muted && audioCtx && audioCtx.state === "running") {
      audioCtx.suspend().catch(() => {});
    } else if (!muted && !appAudioSuspended && audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    syncAudioSettingsUI();
  }

  // ====================================================================
  // 3. БАЗЫ ДАННЫХ: СПОСОБНОСТИ, КАРМАННЫЕ ПРЕДМЕТЫ, ГЕРОИ, ЭТАЖИ, ПРЕДМЕТЫ
  // ====================================================================
  const ABILITIES_DB = {
    bkb: {
      id: "bkb",
      name: "BKB",
      fullName: "Black King Bar",
      mana: 35,
      cd: 12.5,
      color: "#ffd166",
      svg: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" fill="#ffd166" stroke="#fff3b0" stroke-width="1.4"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Золотой щит на 4.2с: уничтожает вражеские снаряды и защищает от шипов."
          : lvl === 2
            ? "Щит на 5.5с, меньше КД и +20% к скорости движения."
            : "Щит на 7с, быстрый КД, +30% скорости и отталкивающая волна!",
    },
    finger: {
      id: "finger",
      name: "Finger",
      fullName: "Finger of Death",
      mana: 48,
      cd: 9.0,
      color: "#ff2a5f",
      svg: '<path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" fill="#ff2a5f" stroke="#ffb3c6" stroke-width="1.3"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Алый разряд молнии по ближайшему врагу (огромный урон)."
          : lvl === 2
            ? "Урон +45% и разряд бьёт по области вокруг цели!"
            : "Сокрушительный урон +90%, большой радиус взрыва и сниженный КД!",
    },
    shiva: {
      id: "shiva",
      name: "Shiva",
      fullName: "Shiva's Guard",
      mana: 32,
      cd: 8.5,
      color: "#72efdd",
      svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="#72efdd" stroke-width="2.2"/><path d="M12 3v18M3 12h18M6 6l12 12M18 6L6 18" stroke="#caf0f8" stroke-width="1.4"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Ледяная волна вокруг героя: наносит урон, замедляет врагов и сносит снаряды."
          : lvl === 2
            ? "Больше радиус (265), урон +50% и долгое замораживание."
            : "Огромная волна (335), двойной урон и пробивание брони!",
    },
    meteor: {
      id: "meteor",
      name: "Meteor",
      fullName: "Chaos Meteor",
      mana: 42,
      cd: 9.5,
      color: "#ff7b00",
      svg: '<circle cx="13" cy="13" r="6.5" fill="#ff7b00" stroke="#ffe066" stroke-width="1.6"/><path d="M4 4l5 5M8 2l3 4M2 8l4 3" stroke="#ffb703" stroke-width="1.8" stroke-linecap="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Обрушивает пылающий метеор на ближайшего врага с уроном по области и поджогом."
          : lvl === 2
            ? "Урон и радиус +45%, сильное горение врагов."
            : "Огромный метеоритный удар с критом и мощным поджогом!",
    },
    soulspear: {
      id: "soulspear",
      name: "Spear",
      fullName: "Crystal Soul Spear",
      mana: 28,
      cd: 5.5,
      color: "#90e0ef",
      svg: '<path d="M4 20L20 4M13 4h7v7" fill="none" stroke="#90e0ef" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
      desc: (lvl) =>
        lvl === 1
          ? "Выпускает пробивающее кристальное копьё души сквозь всех врагов и камни."
          : lvl === 2
            ? "Запускает 3 копья веером с повышенным уроном!"
            : "Запускает 5 самонаводящихся копий души сквозь всю комнату!",
    },
  };

  const USABLE_ITEMS_DB = [
    {
      id: "refresher",
      name: "Refresher",
      fullName: "Refresher Shard",
      price: 7,
      color: "#52b788",
      desc: "Сбрасывает перезарядку всех способностей и +60% маны",
      svg: '<circle cx="12" cy="12" r="8" fill="#2d6a4f" stroke="#80ed99" stroke-width="2"/><path d="M9 12a3 3 0 1 1 1 2.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    },
    {
      id: "tome",
      name: "Том душ",
      fullName: "Tome of Knowledge",
      price: 8,
      color: "#ffd166",
      desc: "Мгновенно повышает Уровень душ (новый выбор способности!)",
      svg: '<rect x="5" y="4" width="14" height="16" rx="2" fill="#d97706" stroke="#ffe066" stroke-width="1.6"/><path d="M9 9h6M9 13h6" stroke="#fff" stroke-width="1.6"/>',
    },
    {
      id: "salve",
      name: "Эликсир",
      fullName: "Healing Salve",
      price: 5,
      color: "#80ed99",
      desc: "Восстанавливает +2 сердца (или души) и +1 заряд Эстуса",
      svg: '<path d="M9 4h6v3l3 4v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7l3-4V4z" fill="#38b000" stroke="#ccff33" stroke-width="1.5"/>',
    },
    {
      id: "midas",
      name: "Мидас",
      fullName: "Hand of Midas",
      price: 6,
      color: "#f4b400",
      desc: "Обращает ближайшего врага в золото (+8$ и +35 душ) или даёт +6$",
      svg: '<path d="M7 13V7a1.5 1.5 0 0 1 3 0v3m0-4a1.5 1.5 0 0 1 3 0v4m0-3a1.5 1.5 0 0 1 3 0v6a5 5 0 0 1-5 5H9a4 4 0 0 1-4-4v-2a1.5 1.5 0 0 1 2-1z" fill="#ffd166" stroke="#7a4b00" stroke-width="1.4"/>',
    },
    {
      id: "chaos",
      name: "Свиток",
      fullName: "Свиток Хаоса",
      price: 6,
      color: "#c77dff",
      desc: "Наносит 45 урона всем врагам в комнате и уничтожает снаряды",
      svg: '<rect x="6" y="4" width="12" height="16" rx="2" fill="#7b2cbf" stroke="#e0aaff" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="#ffd166"/>',
    },
    {
      id: "aegis_pot",
      name: "Зелье щита",
      fullName: "Зелье Неуязвимости",
      price: 5,
      color: "#4cc9f0",
      desc: "Даёт 6 секунд полной неуязвимости и ускорения",
      svg: '<path d="M12 3l7 3.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6.5L12 3z" fill="#4cc9f0" stroke="#caf0f8" stroke-width="1.5"/>',
    },
    {
      id: "time_freeze",
      name: "Хронос",
      fullName: "Остановка времени",
      price: 7,
      color: "#90e0ef",
      desc: "Замораживает всех врагов на 4 сек и очищает комнату от снарядов",
      svg: '<path d="M7 3h10v3l-4 6 4 6v3H7v-3l4-6-4-6V3z" fill="#90e0ef" stroke="#023e8a" stroke-width="1.5"/>',
    },
    {
      id: "blood_chalice",
      name: "Сосуд",
      fullName: "Кровавый сосуд",
      price: 6,
      color: "#e63946",
      desc: "Даёт +1 сердце души и двойной урон на 10 секунд",
      svg: '<path d="M6 4h12v4a6 6 0 0 1-12 0V4zM12 14v5M8 20h8" fill="#e63946" stroke="#ffd166" stroke-width="1.6" stroke-linecap="round"/>',
    },
  ];

  const CHARACTERS = [
    {
      id: "isaac",
      name: "Айзек",
      tag: "Слёзы",
      desc: "3 сердца, 3 бомбы, быстрая стрельба. Навыки: Shiva, Spear, Meteor.",
      hp: 6,
      maxHp: 6,
      soulHearts: 0,
      damage: 3.6,
      fireRate: 3.4,
      speed: 235,
      stamina: 100,
      mana: 100,
      estus: 3,
      bombs: 3,
      coins: 4,
      flying: false,
      startItem: null,
      startAbility: null,
      kit: ["shiva", "soulspear", "meteor"],
      coinBonus: 0.2,
    },
    {
      id: "knight",
      name: "Рыцарь Пепла",
      tag: "Щит и броня",
      desc: "4 сердца, 130 выносливости, 4 Эстуса. Старт: BKB. Навыки: BKB, Shiva, Meteor.",
      hp: 8,
      maxHp: 8,
      soulHearts: 0,
      damage: 3.9,
      fireRate: 2.9,
      speed: 222,
      stamina: 130,
      mana: 95,
      estus: 4,
      bombs: 1,
      coins: 2,
      flying: false,
      startItem: null,
      startAbility: "bkb",
      kit: ["bkb", "shiva", "meteor"],
      coinBonus: 0,
    },
    {
      id: "mage",
      name: "Маг Древних",
      tag: "Магия",
      desc: "2.5 сердца, 1 душа, 145 маны, −22% к КД. Старт: Finger. Навыки: Finger, Spear, Shiva.",
      hp: 5,
      maxHp: 6,
      soulHearts: 2,
      damage: 3.3,
      fireRate: 3.2,
      speed: 232,
      stamina: 95,
      mana: 145,
      estus: 3,
      bombs: 1,
      coins: 4,
      flying: false,
      startItem: null,
      startAbility: "finger",
      kit: ["finger", "soulspear", "shiva"],
      cdMult: 0.78,
      coinBonus: 0,
    },
    {
      id: "azazel",
      name: "Азазель",
      tag: "Полёт и луч",
      desc: "4 души, полёт, короткий луч Brimstone. Навыки: Meteor, Finger, BKB.",
      hp: 0,
      maxHp: 0,
      soulHearts: 8,
      damage: 5.2,
      fireRate: 2.6,
      speed: 245,
      stamina: 110,
      mana: 110,
      estus: 2,
      bombs: 2,
      coins: 2,
      flying: true,
      spectral: true,
      brimstone: "short",
      startItem: null,
      startAbility: null,
      kit: ["meteor", "finger", "bkb"],
      coinBonus: 0,
    },
    {
      id: "shadow",
      name: "Тень",
      tag: "Крит и скорость",
      desc: "2 сердца, 1 душа, +25% крит, высокая скорость, ниже базовый урон. Навыки: Spear, Finger, BKB.",
      unlockHint: "Убейте любого босса без урона или 150 врагов за все забеги.",
      hp: 4,
      maxHp: 4,
      soulHearts: 2,
      damage: 3.1,
      fireRate: 3.65,
      speed: 262,
      stamina: 120,
      mana: 100,
      estus: 2,
      bombs: 2,
      coins: 3,
      critChance: 0.25,
      flying: false,
      startItem: null,
      startAbility: null,
      kit: ["soulspear", "finger", "bkb"],
      coinBonus: 0.1,
    },
    {
      id: "lich",
      name: "Лич",
      tag: "Души и молния",
      desc: "3.5 души, 145 маны, старт с Maelstrom и Shiva, медленнее шаг. Навыки: Shiva, Spear, Finger.",
      unlockHint: "Дойдите до 5-го этажа или откройте любую концовку.",
      hp: 0,
      maxHp: 0,
      soulHearts: 7,
      damage: 3.0,
      fireRate: 2.95,
      speed: 208,
      stamina: 95,
      mana: 145,
      estus: 2,
      bombs: 1,
      coins: 2,
      flying: false,
      startItem: "maelstrom",
      startAbility: "shiva",
      kit: ["shiva", "soulspear", "finger"],
      cdMult: 0.88,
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
      bossName: "Великий Сгусток",
    },
    {
      name: "Пещеры II",
      wall: "#37424c",
      wallDark: "#21282f",
      floorA: "#5b6872",
      floorB: "#525f69",
      rock: "#3e4a52",
      pit: "#11161c",
      bossName: "Демон Прибежища",
    },
    {
      name: "Катакомбы III",
      wall: "#39443a",
      wallDark: "#1f2620",
      floorA: "#5a6657",
      floorB: "#505c4d",
      rock: "#414c3f",
      pit: "#101611",
      bossName: "Костяной Страж",
    },
    {
      name: "Глубины IV",
      wall: "#3e2c3b",
      wallDark: "#251923",
      floorA: "#5f4659",
      floorB: "#553e50",
      rock: "#402f3d",
      pit: "#120c14",
      bossName: "Рошан, Повелитель Пепла",
    },
    {
      name: "Ледяной Чертог V",
      wall: "#253d54",
      wallDark: "#132231",
      floorA: "#42637d",
      floorB: "#39576f",
      rock: "#2d4a61",
      pit: "#0a131c",
      bossName: "Владыка Инея",
    },
    {
      name: "Багровое Горнило VI",
      wall: "#52251d",
      wallDark: "#2e120d",
      floorA: "#733a2c",
      floorB: "#673225",
      rock: "#4d231b",
      pit: "#170907",
      bossName: "Инфернальный Титан",
    },
    {
      name: "Собор Теней VII",
      wall: "#2f2347",
      wallDark: "#191229",
      floorA: "#4a3869",
      floorB: "#41305e",
      rock: "#34274f",
      pit: "#0d0917",
      bossName: "Архонт Затмения",
    },
    {
      name: "Бездна VIII",
      wall: "#2a1d28",
      wallDark: "#160d16",
      floorA: "#3d2838",
      floorB: "#352231",
      rock: "#2b1b29",
      pit: "#08050a",
      bossName: "Тёмный Рошан",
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
      desc: "Непосещённые комнаты скрыты на карте, но враги дают +25% душ",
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
      desc: "+3 комнаты на этаже и дополнительная сокровищница",
    },
  ];

  const FLOOR_MODIFIERS_BY_ID = new Map(
    FLOOR_MODIFIERS.map((m) => [m.id, m]),
  );

  // Печати Тьмы: чистая сложность (0 казуальных баффов!)
  const PACTS_DB = [
    {
      id: "fury",
      name: "Печать Ярости",
      heat: 1,
      desc: "Враги получают +22% HP и +12% скорости",
    },
    {
      id: "blood",
      name: "Печать Крови",
      heat: 1,
      desc: "Двойной шанс чемпионов и −18% КД стрельбы врагов",
    },
    {
      id: "greed",
      name: "Печать Алчности",
      heat: 1,
      desc: "Цены в магазине +35%, реролл дороже на 2$",
    },
    {
      id: "titan",
      name: "Печать Титана",
      heat: 2,
      desc: "Боссы +35% HP и переходят во 2-ю фазу уже на 65% HP",
    },
    {
      id: "fragile",
      name: "Печать Хрупкости",
      heat: 2,
      desc: "Эстус не восполняется между этажами (+1 заряд только за босса)",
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
      title: "Владыка Инея",
      desc: "Доберитесь до 5-го этажа — открывает героя «Лич»",
      unlocks: "Герой: Лич",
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
      desc: "Победите любого босса без урона — открывает героя «Тень»",
      unlocks: "Герой: Тень",
    },
    {
      id: "slayer_150",
      title: "Жнец подземелья",
      desc: "Убейте 150 врагов за все забеги — открывает героя «Тень»",
      unlocks: "Герой: Тень",
    },
    {
      id: "synergy_1",
      title: "Алхимик",
      desc: "Активируйте любую синергию предметов в забеге",
      unlocks: null,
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
      desc: "Одолейте обе волны в Склепе Элиты",
      unlocks: null,
    },
    {
      id: "victory_1",
      title: "Свет в конце",
      desc: "Победите финального босса — открывает героя «Лич»",
      unlocks: "Герой: Лич",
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
    if (charId === "shadow") {
      return (
        trialsProfile.feats.includes("flawless_boss") ||
        trialsProfile.feats.includes("slayer_150") ||
        trialsProfile.flawlessBosses > 0 ||
        trialsProfile.totalKills >= 150
      );
    }
    if (charId === "lich") {
      return (
        trialsProfile.feats.includes("floor_5") ||
        trialsProfile.feats.includes("victory_1") ||
        trialsProfile.bestFloor >= 5 ||
        trialsProfile.wins > 0 ||
        getUnlockedEndings().length > 0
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
      short: "I. Мать Бездны",
      badge: "КОНЦОВКА I",
      bossName: "Мать Бездны",
      portalColor: "#ff4d6d",
      portalLabel: "Мать Бездны",
      title: "Пробуждение",
      desc: "Мать Бездны повержена. Золотой сундук открыт, и кошмар подвала отступил.",
      arena: {
        wall: "#52222c",
        wallDark: "#2c1016",
        floorA: "#7d3b49",
        floorB: "#723341",
      },
    },
    gwyn: {
      id: "gwyn",
      short: "II. Повелитель Пепла",
      badge: "КОНЦОВКА II",
      bossName: "Гвин, Повелитель Пепла",
      portalColor: "#ff9f1c",
      portalLabel: "Повелитель Пепла",
      title: "Первое Пламя",
      desc: "Гвин пал в поединке. Угли Горнила вновь разгорелись, продлив Эру Огня.",
      arena: {
        wall: "#45281c",
        wallDark: "#24120c",
        floorA: "#52443e",
        floorB: "#493c36",
      },
    },
    ancient: {
      id: "ancient",
      short: "III. Трон Древних",
      badge: "КОНЦОВКА III",
      bossName: "Трон Древних",
      portalColor: "#4cc9f0",
      portalLabel: "Трон Древних",
      title: "Крушение Трона",
      desc: "Кристалл Древних раскололся на осколки. Последняя твердыня подземелья пала.",
      arena: {
        wall: "#1d3247",
        wallDark: "#0e1b29",
        floorA: "#2c465e",
        floorB: "#263d52",
      },
    },
    delirium: {
      id: "delirium",
      short: "IV. Делириум",
      badge: "КОНЦОВКА IV",
      bossName: "Делириум",
      portalColor: "#c77dff",
      portalLabel: "Делириум",
      title: "Конец безумия",
      desc: "Делириум повержен в глубине подземелья. Границы между мирами замкнулись.",
      arena: {
        wall: "#3a224a",
        wallDark: "#1b0d26",
        floorA: "#4d325e",
        floorB: "#442b54",
      },
    },
  };

  // 25 пассивных предметов (включая Brimstone, все со своими спрайтами)
  const ITEMS_DB = [
    {
      id: "sad_onion",
      name: "Грустная луковица",
      desc: "+1.0 к скорострельности",
      icon: "onion",
      color: "#ffd166",
      apply: (p) => {
        p.fireRate += 1.0;
      },
    },
    {
      id: "pentagram",
      name: "Пентаграмма",
      desc: "+1.5 к урону",
      icon: "star",
      color: "#e63946",
      apply: (p) => {
        p.damage += 1.5;
      },
    },
    {
      id: "triple_shot",
      name: "Третий глаз",
      desc: "Тройной выстрел слезами (или 3 луча Brimstone!)",
      icon: "eye",
      color: "#90e0ef",
      apply: (p) => {
        p.multiShot = Math.min(3, p.multiShot + 2);
        p.fireRate = Math.max(1.6, p.fireRate * 0.85);
      },
    },
    {
      id: "rubber_cement",
      name: "Резиновый клей",
      desc: "Слёзы рикошетят от стен и камней",
      icon: "bounce",
      color: "#f4a261",
      apply: (p) => {
        p.bouncing = true;
      },
    },
    {
      id: "homing",
      name: "Ложка Гнутая",
      desc: "Сильная автонаводка для слёз и искривление Brimstone!",
      icon: "spoon",
      color: "#c77dff",
      apply: (p) => {
        p.homing = true;
      },
    },
    {
      id: "pierce",
      name: "Стрела Купидона",
      desc: "Слёзы пробивают врагов",
      icon: "arrow",
      color: "#ff758f",
      apply: (p) => {
        p.piercing = true;
      },
    },
    {
      id: "brimstone",
      name: "Brimstone (Сера)",
      desc: "Заряжаемый спектральный кровавый лазер через всю комнату!",
      icon: "brimstone",
      color: "#ff2a5f",
      apply: (p) => {
        p.brimstone = "full";
        p.spectral = true;
        p.damage += 1.2;
      },
    },
    {
      id: "wings",
      name: "Крылья Ангела",
      desc: "Полёт +25 к скорости",
      icon: "wings",
      color: "#e0fbfc",
      apply: (p) => {
        p.flying = true;
        p.speed += 25;
      },
    },
    {
      id: "meat",
      name: "Сырое мясо",
      desc: "+1 сердце и +0.7 урона",
      icon: "heart",
      color: "#e63946",
      apply: (p) => {
        p.maxHp += 2;
        p.hp = Math.min(p.maxHp, p.hp + 2);
        p.damage += 0.7;
      },
    },
    {
      id: "polyphemus",
      name: "Глаз Полифема",
      desc: "Огромные слёзы (+3.5 урона)",
      icon: "megaeye",
      color: "#ff595e",
      apply: (p) => {
        p.damage += 3.5;
        p.tearSize += 4;
        p.fireRate = Math.max(1.4, p.fireRate * 0.72);
      },
    },
    {
      id: "cricket",
      name: "Голова Крикета",
      desc: "Урон x1.35 +0.8",
      icon: "crown",
      color: "#ffb703",
      apply: (p) => {
        p.damage = p.damage * 1.35 + 0.8;
      },
    },
    {
      id: "vampire",
      name: "Клык Вампира",
      desc: "Лечение за каждые 8 убийств",
      icon: "fang",
      color: "#d00000",
      apply: (p) => {
        p.vampire = true;
      },
    },
    {
      id: "pyro",
      name: "Пламя Пиромантии",
      desc: "Атаки поджигают врагов и дают +2 бомбы",
      icon: "flame",
      color: "#ff7b00",
      apply: (p) => {
        p.pyro = true;
        p.damage += 0.6;
        p.bombs += 2;
      },
    },
    {
      id: "cloranthy",
      name: "Кольцо с зелёноцветом",
      desc: "Быстрая регенерация выносливости",
      icon: "ring",
      color: "#52b788",
      apply: (p) => {
        p.staminaRegen *= 1.65;
        p.maxStamina += 25;
      },
    },
    {
      id: "estus_shard",
      name: "Осколок Эстуса",
      desc: "+2 заряда Эстуса и лечение",
      icon: "flask",
      color: "#ff9f1c",
      apply: (p) => {
        p.maxEstus += 2;
        p.estus = p.maxEstus;
        if (p.maxHp > 0) p.hp = p.maxHp;
        else p.soulHearts += 2;
      },
    },
    {
      id: "havel",
      name: "Кольцо Хавела",
      desc: "+2 сердца души и +20 скорости",
      icon: "shield",
      color: "#adb5bd",
      apply: (p) => {
        p.soulHearts += 4;
        p.speed += 20;
      },
    },
    {
      id: "daedalus",
      name: "Daedalus",
      desc: "28% шанс критического урона x2.5",
      icon: "crossbow",
      color: "#e63946",
      apply: (p) => {
        p.critChance = Math.min(0.75, p.critChance + 0.28);
        p.damage += 1.0;
      },
    },
    {
      id: "maelstrom",
      name: "Maelstrom",
      desc: "Цепная молния при попадании",
      icon: "bolt",
      color: "#4cc9f0",
      apply: (p) => {
        p.lightning = true;
      },
    },
    {
      id: "desolator",
      name: "Desolator",
      desc: "Снижает броню врагов (+30% урона)",
      icon: "scythe",
      color: "#ff4d6d",
      apply: (p) => {
        p.desolator = true;
        p.damage += 1.2;
      },
    },
    {
      id: "skadi",
      name: "Eye of Skadi",
      desc: "Ледяные атаки замедляют врагов, +30 маны",
      icon: "ice",
      color: "#72efdd",
      apply: (p) => {
        p.skadi = true;
        p.maxMana += 30;
        p.mana = p.maxMana;
      },
    },
    {
      id: "aegis",
      name: "Aegis of the Immortal",
      desc: "Воскрешает после смертельного удара",
      icon: "aegis",
      color: "#ffd166",
      apply: (p) => {
        p.aegis = true;
      },
    },
    {
      id: "rapier",
      name: "Divine Rapier",
      desc: "+5.5 к урону (легендарный клинок)",
      icon: "sword",
      color: "#ffe066",
      apply: (p) => {
        p.damage += 5.5;
      },
    },
    {
      id: "butterfly",
      name: "Butterfly",
      desc: "25% уклонение +35 скорости +0.8 скоростр.",
      icon: "butterfly",
      color: "#80ed99",
      apply: (p) => {
        p.evasion = Math.min(0.6, p.evasion + 0.25);
        p.speed += 35;
        p.fireRate += 0.8;
      },
    },
    {
      id: "octarine",
      name: "Octarine Core",
      desc: "-30% перезарядка способностей +40 маны",
      icon: "orb",
      color: "#c77dff",
      apply: (p) => {
        p.cdMult *= 0.7;
        p.maxMana += 40;
        p.mana = p.maxMana;
      },
    },
    {
      id: "tarrasque",
      name: "Heart of Tarrasque",
      desc: "+2 сердца и регенерация в новых комнатах",
      icon: "tarrasque",
      color: "#ff006e",
      apply: (p) => {
        p.maxHp += 4;
        p.hp = p.maxHp;
        p.tarrasque = true;
      },
    },
    {
      id: "mutant_spider",
      name: "Паук-мутант",
      desc: "Четверной выстрел слезами (или 4 луча Brimstone), -20% скорострельности",
      icon: "spider",
      color: "#a8dadc",
      apply: (p) => {
        p.multiShot = Math.min(5, Math.max(4, (p.multiShot || 1) + 3));
        p.fireRate = Math.max(1.3, p.fireRate * 0.8);
      },
    },
    {
      id: "soy_milk",
      name: "Соевое молоко",
      desc: "Скорострельность x2.4, урон x0.45",
      icon: "milk",
      color: "#f8f9fa",
      apply: (p) => {
        p.soyMilk = true;
        p.fireRate *= 2.4;
        p.damage = Math.max(1.1, p.damage * 0.45);
      },
    },
    {
      id: "parasite",
      name: "Паразит",
      desc: "Слёзы раскалываются на 2 осколка при попадании",
      icon: "parasite",
      color: "#e07a5f",
      apply: (p) => {
        p.splitShot = true;
      },
    },
    {
      id: "explosive_tears",
      name: "Ипекак",
      desc: "Взрывные слёзы по области, +2.5 к урону, -20% скоростр.",
      icon: "ipecac",
      color: "#80b918",
      apply: (p) => {
        p.explosive = true;
        p.damage += 2.5;
        p.fireRate = Math.max(1.2, p.fireRate * 0.8);
      },
    },
    {
      id: "poison_touch",
      name: "Скорпион",
      desc: "Атаки отравляют врагов периодическим уроном",
      icon: "venom",
      color: "#70e000",
      apply: (p) => {
        p.poison = true;
      },
    },
    {
      id: "holy_mantle",
      name: "Святая мантия",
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
      name: "Орбитальный клинок",
      desc: "Вращающийся клинок рубит врагов и сбивает снаряды",
      icon: "orbit",
      color: "#e5e5e5",
      apply: (p) => {
        p.orbitals = (p.orbitals || 0) + 1;
      },
    },
    {
      id: "spectral_mask",
      name: "Маска призрака",
      desc: "Слёзы летят сквозь камни, +1 душа и +0.5 скорострельности",
      icon: "mask",
      color: "#caf0f8",
      apply: (p) => {
        p.spectral = true;
        p.soulHearts += 2;
        p.fireRate += 0.5;
      },
    },
    {
      id: "blood_oath",
      name: "Кровавый пакт",
      desc: "+1.2 к урону и ещё +2.8 к урону при низком здоровье",
      icon: "chalice",
      color: "#e63946",
      apply: (p) => {
        p.bloodOath = true;
        p.damage += 1.2;
      },
    },
    {
      id: "chrono_hour",
      name: "Песочные часы",
      desc: "Снаряды врагов на 25% медленнее, -15% КД способностей",
      icon: "hourglass",
      color: "#e9c46a",
      apply: (p) => {
        p.slowShots = true;
        p.cdMult *= 0.85;
      },
    },
    {
      id: "magnet_stone",
      name: "Магнит бездны",
      desc: "Притягивает монеты, сердца и бомбы, +15 к скорости",
      icon: "magnet",
      color: "#ff6b6b",
      apply: (p) => {
        p.magnet = true;
        p.speed += 15;
      },
    },
    {
      id: "mirror_lens",
      name: "Призма",
      desc: "Слёзы растут в полёте и набирают до +50% урона",
      icon: "prism",
      color: "#48cae4",
      apply: (p) => {
        p.growingTears = true;
        p.tearSpeed += 45;
      },
    },
    {
      id: "frost_heart",
      name: "Ледяное ядро",
      desc: "+2 души; получение урона замораживает врагов и сносит снаряды",
      icon: "frostcore",
      color: "#4cc9f0",
      apply: (p) => {
        p.soulHearts += 4;
        p.frostNovaOnHit = true;
      },
    },
    {
      id: "soul_lantern",
      name: "Фонарь душ",
      desc: "+35% душ с врагов и +60% регенерации маны",
      icon: "lantern",
      color: "#c77dff",
      apply: (p) => {
        p.soulMult = (p.soulMult || 1) + 0.35;
        p.manaRegen *= 1.6;
      },
    },
  ];

  const ITEMS_BY_ID = new Map(ITEMS_DB.map((it) => [it.id, it]));

  const SYNERGIES_DB = [
    {
      id: "thermal_shock",
      name: "Термошок",
      requires: ["pyro", "skadi"],
      color: "#72efdd",
      desc: "Огонь + лёд вызывают паровой взрыв по области (+65% урона)",
    },
    {
      id: "storm_beam",
      name: "Грозовой шторм",
      anyPairs: [
        ["maelstrom", "skadi"],
        ["brimstone", "maelstrom"],
      ],
      color: "#4cc9f0",
      desc: "Цепная молния бьёт до 3 целей и срабатывает вдвое чаще",
    },
    {
      id: "ricochet_laser",
      name: "Отражающий лазер",
      requires: ["brimstone", "rubber_cement"],
      color: "#f4a261",
      desc: "Луч Brimstone отражается от стен комнаты",
    },
    {
      id: "cluster_bomb",
      name: "Кластерный залп",
      anyPairs: [
        ["explosive_tears", "parasite"],
        ["explosive_tears", "triple_shot"],
        ["explosive_tears", "mutant_spider"],
      ],
      color: "#9ef01a",
      desc: "+30% к радиусу взрывов и разлёт осколков",
    },
    {
      id: "bullet_hose",
      name: "Шквал эффектов",
      anyPairs: [
        ["soy_milk", "maelstrom"],
        ["soy_milk", "explosive_tears"],
        ["soy_milk", "poison_touch"],
      ],
      color: "#ffd166",
      desc: "Компенсирует штраф Соевого молока (+35% к урону)",
    },
    {
      id: "plague_swarm",
      name: "Чумной рой",
      requires: ["poison_touch", "parasite"],
      color: "#70e000",
      desc: "Отравленные враги взрываются ядовитым облаком при гибели",
    },
    {
      id: "crimson_reaper",
      name: "Алый жнец",
      requires: ["daedalus", "desolator"],
      color: "#ff2a5f",
      desc: "Критический множитель усилен до x3.2",
    },
    {
      id: "bastion",
      name: "Бастион",
      anyPairs: [
        ["holy_mantle", "havel"],
        ["holy_mantle", "frost_heart"],
      ],
      color: "#90e0ef",
      desc: "Срабатывание мантии сносит снаряды и замораживает врагов",
    },
    {
      id: "leviathan",
      name: "Левиафан",
      anyPairs: [
        ["polyphemus", "brimstone"],
        ["polyphemus", "cricket"],
      ],
      color: "#ff595e",
      desc: "+40% к размеру атак и +25% к урону",
    },
    {
      id: "blade_ring",
      name: "Кольцо клинков",
      anyPairs: [
        ["orbit_blade", "wings"],
        ["orbit_blade", "butterfly"],
      ],
      color: "#80ed99",
      desc: "Удваивает число орбитальных клинков и ускоряет вращение",
    },
  ];

  const ITEM_STAT_TAGS = {
    sad_onion: [["+1.0 скоростр.", "p"]],
    pentagram: [["+1.5 урон", "p"]],
    triple_shot: [["×3 выстрел", "p"], ["−15% скоростр.", "n"]],
    rubber_cement: [["Рикошет", "p"]],
    homing: [["Автонаводка", "p"]],
    pierce: [["Пробивание", "p"]],
    brimstone: [["Лазер", "p"], ["+1.2 урон", "p"]],
    wings: [["Полёт", "p"], ["+25 скор.", "p"]],
    meat: [["+1 ♥", "p"], ["+0.7 урон", "p"]],
    polyphemus: [["+3.5 урон", "p"], ["+размер", "p"], ["−28% скоростр.", "n"]],
    cricket: [["×1.35 урон", "p"], ["+0.8 урон", "p"]],
    vampire: [["Вампиризм", "p"]],
    pyro: [["Поджог", "p"], ["+0.6 урон", "p"], ["+2 бомбы", "p"]],
    cloranthy: [["+65% рег. вын.", "p"], ["+25 вын.", "p"]],
    estus_shard: [["+2 Эстуса", "p"], ["Лечение", "p"]],
    havel: [["+2 души", "p"], ["+20 скор.", "p"]],
    daedalus: [["+28% крит", "p"], ["+1.0 урон", "p"]],
    maelstrom: [["Цепная молния", "p"]],
    desolator: [["+30% по цели", "p"], ["+1.2 урон", "p"]],
    skadi: [["Замедление", "p"], ["+30 маны", "p"]],
    aegis: [["Воскрешение", "p"]],
    rapier: [["+5.5 урон", "p"]],
    butterfly: [["+25% укл.", "p"], ["+35 скор.", "p"], ["+0.8 скоростр.", "p"]],
    octarine: [["−30% КД", "p"], ["+40 маны", "p"]],
    tarrasque: [["+2 ♥", "p"], ["Реген HP", "p"]],
    mutant_spider: [["×4 выстрел", "p"], ["−20% скоростр.", "n"]],
    soy_milk: [["×2.4 скоростр.", "p"], ["×0.45 урон", "n"]],
    parasite: [["Раскол ×2", "p"]],
    explosive_tears: [["Взрывы", "p"], ["+2.5 урон", "p"], ["−20% скоростр.", "n"]],
    poison_touch: [["Яд", "p"]],
    holy_mantle: [["Щит на комнату", "p"]],
    orbit_blade: [["+1 клинок", "p"]],
    spectral_mask: [["Сквозь камни", "p"], ["+1 душа", "p"], ["+0.5 скоростр.", "p"]],
    blood_oath: [["+1.2 урон", "p"], ["+2.8 при низк. HP", "p"]],
    chrono_hour: [["−25% скор. врагов", "p"], ["−15% КД", "p"]],
    magnet_stone: [["Магнит", "p"], ["+15 скор.", "p"]],
    mirror_lens: [["до +50% урона", "p"], ["+45 скор. слёз", "p"]],
    frost_heart: [["+2 души", "p"], ["Лёд при ударе", "p"]],
    soul_lantern: [["+35% душ", "p"], ["+60% рег. маны", "p"]],
  };

  const SYNERGY_STAT_TAGS = {
    thermal_shock: "+65% пар. взрыв",
    storm_beam: "Молния ×3",
    ricochet_laser: "Рикошет лазера",
    cluster_bomb: "+30% взрыв",
    bullet_hose: "+35% урон",
    plague_swarm: "Яд. облако",
    crimson_reaper: "Крит ×3.2",
    bastion: "Лёд от щита",
    leviathan: "+40% разм. · +25% урон",
    blade_ring: "Клинки ×2",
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
    estus: "Фляга с Эстусом",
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

  function openControlsModal(returnState, initialTab = "general") {
    controlsReturnState = returnState;
    listeningAction = null;
    syncGameSettingsUI();
    renderControlsModal();
    switchSettingsTab(initialTab);
    document.getElementById("start-screen").classList.add("hidden");
    document.getElementById("pause-screen").classList.add("hidden");
    document.getElementById("controls-screen").classList.remove("hidden");
  }

  function closeControlsModal() {
    listeningAction = null;
    document.getElementById("controls-screen").classList.add("hidden");
    if (controlsReturnState === STATE.PAUSED) {
      if (net.role === "client") {
        document
          .getElementById("client-pause-screen")
          ?.classList.remove("hidden");
      } else {
        document.getElementById("pause-screen").classList.remove("hidden");
      }
    } else {
      document.getElementById("start-screen").classList.remove("hidden");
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
      if (
        !document
          .getElementById("trials-screen")
          ?.classList.contains("hidden")
      ) {
        closeTrialsModal();
        return;
      }
      if (
        !document
          .getElementById("controls-screen")
          .classList.contains("hidden")
      ) {
        closeControlsModal();
        return;
      }
      if (gameState === STATE.PLAYING) {
        if (!window.game || window.game.netRole !== "client") {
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
    const pactHp = pacts && pacts.has("fury") ? 1.22 : 1;
    const pactSpd = pacts && pacts.has("fury") ? 1.12 : 1;
    const modSpd = modId === "blood_moon" ? 1.14 : 1;
    const hpMult = Math.pow(1.36, floorIndex) * coopMult * pactHp;
    const spdMult = (1 + Math.min(0.52, floorIndex * 0.06)) * pactSpd * modSpd;
    const soulMult = Math.pow(1.24, floorIndex) * (modId === "abyss_fog" ? 1.25 : 1);
    const cdBoost =
      (pacts && pacts.has("blood") ? 1.22 : 1) *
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
      souls: Math.round(8 * soulMult),
      isBoss: false,
      isFinalBoss: false,
    };

    if (kind === "fly") {
      base.name = "Муха";
      base.r = 13;
      base.hp = base.maxHp = Math.round(9 * hpMult);
      base.speed = 130 * spdMult;
      base.flying = true;
      base.souls = Math.round(6 * soulMult);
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
      base.souls = Math.round(10 * soulMult);
    } else if (kind === "hopper") {
      base.name = "Паук-прыгун";
      base.r = 14;
      base.hp = base.maxHp = Math.round(14 * hpMult);
      base.speed = 240 * spdMult;
      base.souls = Math.round(9 * soulMult);
    } else if (kind === "clotty") {
      base.name = "Сгусток";
      base.r = 19;
      base.hp = base.maxHp = Math.round(21 * hpMult);
      base.speed = 76 * spdMult;
      base.souls = Math.round(11 * soulMult);
    } else if (kind === "hollow") {
      base.name = "Полый рыцарь";
      base.r = 19;
      base.hp = base.maxHp = Math.round(26 * hpMult);
      base.speed = 108 * spdMult;
      base.souls = Math.round(14 * soulMult);
    } else if (kind === "cultist") {
      base.name = "Культист";
      base.r = 18;
      base.hp = base.maxHp = Math.round(20 * hpMult);
      base.speed = 86 * spdMult;
      base.shootTimer = randRange(0.9, 1.5);
      base.souls = Math.round(14 * soulMult);
    } else if (kind === "turret") {
      base.name = "Обелиск";
      base.r = 21;
      base.hp = base.maxHp = Math.round(28 * hpMult);
      base.speed = 0;
      base.immobile = true;
      base.shootTimer = randRange(0.8, 1.35);
      base.souls = Math.round(13 * soulMult);
    } else if (kind === "bomber") {
      base.name = "Подрывник";
      base.r = 16;
      base.hp = base.maxHp = Math.round(15 * hpMult);
      base.speed = 126 * spdMult;
      base.souls = Math.round(12 * soulMult);
    }

    if (allowChampion && !base.isBoss) {
      const champMult =
        (pacts && pacts.has("blood") ? 1.85 : 1) *
        (modId === "champion_call" ? 1.85 : 1);
      const champChance = Math.min(0.68, (0.14 + floorIndex * 0.045) * champMult);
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
    const titanMult = pacts && pacts.has("titan") ? 1.35 : 1;
    const hpMult =
      Math.pow(1.42, floorIndex) * (1 + itemCount * 0.1) * coopMult * titanMult;
    const spdMult =
      (1 + Math.min(0.52, floorIndex * 0.06)) *
      (pacts && pacts.has("fury") ? 1.1 : 1);
    const soulMult = Math.pow(1.24, floorIndex);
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
      hp: Math.round(205 * hpMult),
      maxHp: Math.round(205 * hpMult),
      speed: 120 * spdMult,
      flying: false,
      immobile: false,
      champion: null,
      cdRate: 1,
      phaseTimer: 1.05,
      attackIndex: 0,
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
      animOffset: 0,
      hitFlash: 0,
      slowTimer: 0,
      burnTimer: 0,
      poisonTimer: 0,
      _shockCd: 0,
      armorBroken: false,
      souls: Math.round(48 * soulMult),
      isBoss: true,
      isFinalBoss: false,
      floorTier: floorIndex % FLOOR_THEMES.length,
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
    const titanMult = pacts && pacts.has("titan") ? 1.35 : 1;
    const ngScale =
      Math.pow(1.42, Math.max(0, floorIndex - (FLOOR_THEMES.length - 1))) *
      (1 + itemCount * 0.1) *
      coopMult *
      titanMult;
    const baseHp = endingId === "delirium" ? 1320 : 1080;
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
      speed: endingId === "ancient" ? 0 : 146,
      flying: endingId === "delirium" || endingId === "mother",
      immobile: endingId === "ancient",
      champion: null,
      cdRate: 1,
      phaseTimer: 0.95,
      attackIndex: 0,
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
      animOffset: 0,
      hitFlash: 0,
      slowTimer: 0,
      burnTimer: 0,
      poisonTimer: 0,
      _shockCd: 0,
      armorBroken: false,
      souls: 180,
      isBoss: true,
      isFinalBoss: true,
      floorTier: 4,
    };
  }

  function pickRandomItem(gameInstance) {
    const owned = new Set(gameInstance ? gameInstance.ownedItems : []);
    if (gameInstance && gameInstance.remotePlayers) {
      for (const rp of gameInstance.remotePlayers) {
        if (rp && rp.ownedItems) {
          for (const id of rp.ownedItems) owned.add(id);
        }
      }
    }
    const pool = ITEMS_DB.filter((it) => !owned.has(it.id));
    const list = pool.length > 0 ? pool : ITEMS_DB;
    return list[Math.floor(Math.random() * list.length)];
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
      (pacts && pacts.has("greed") ? 1.35 : 1) *
      (modId === "gold_rush" ? 0.85 : 1);
    const pVal = (base) => Math.max(2, Math.round(base * priceMult));

    const it = pickRandomItem(gameInstance);
    const u1 = pickRandomUsable();
    const u2 = pickRandomUsable(u1.id);
    room.pedestals.push({
      x: CANVAS_W / 2 - 175,
      y: CANVAS_H / 2 + 12,
      item: it,
      price: pVal(11),
      taken: false,
    });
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
      price: pVal(4),
    });
    room.pickups.push({
      kind: "shop_bomb",
      x: CANVAS_W / 2 + 195,
      y: CANVAS_H / 2 + 14,
      price: pVal(4),
    });
    if (!room.rerollMachine) {
      room.rerollMachine = {
        x: CANVAS_W / 2,
        y: WALL_Y + 68,
        cost: 3 + (pacts && pacts.has("greed") ? 2 : 0),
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
      desc: "+2 сердца души, +35 маны и +1 заряд Эстуса",
      apply: (actor) => {
        actor.soulHearts += 4;
        actor.maxMana += 35;
        actor.mana = actor.maxMana;
        actor.maxEstus += 1;
        actor.estus = actor.maxEstus;
      },
    },
    {
      id: "greed",
      name: "Печать Алчности",
      short: "ЗОЛОТО",
      color: "#ffd166",
      desc: "+12 монет, +2 бомбы и +40 душ для отряда",
      apply: (actor, game) => {
        if (game && game.player) {
          game.player.coins += 12;
          game.player.bombs += 2;
          game.gainSouls(40);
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
      const count =
        randInt(4, 6) +
        Math.min(3, floorIndex) +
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
    } else if (type === "treasure") {
      const it = pickRandomItem(gameInstance);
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
      const it = pickRandomItem(gameInstance);
      room.pedestals.push({
        x: CANVAS_W / 2,
        y: CANVAS_H / 2 - 20,
        item: it,
        price: 0,
        taken: false,
      });
      room.pickups.push({
        kind: "soul_heart",
        x: CANVAS_W / 2 - 90,
        y: CANVAS_H / 2 + 50,
      });
      for (let k = 0; k < 4; k++) {
        room.pickups.push({
          kind: "coin",
          x: CANVAS_W / 2 + 55 + k * 24,
          y: CANVAS_H / 2 + 50,
        });
      }
    } else if (type === "altar") {
      const variants = ["blood", "challenge", "forge"];
      const kind = variants[randInt(0, variants.length - 1)];
      if (kind === "blood") {
        const it1 = pickRandomItem(gameInstance);
        let it2 = pickRandomItem(gameInstance);
        for (let tries = 0; tries < 8 && it2.id === it1.id; tries++) {
          it2 = pickRandomItem(gameInstance);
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
    if (normalList.length > 0) {
      const tr = normalList.pop();
      map.get(key(tr.x, tr.y)).type = "treasure";
    }
    if (normalList.length > 0) {
      const sh = normalList.shift();
      map.get(key(sh.x, sh.y)).type = "shop";
    }
    if (normalList.length > 1) {
      const alt = normalList.pop();
      map.get(key(alt.x, alt.y)).type = "altar";
    }
    if (floorIndex >= 1 && normalList.length > 2) {
      const cr = normalList.pop();
      map.get(key(cr.x, cr.y)).type = "crypt";
    }
    if ((floorIndex >= 3 || modId === "labyrinth") && normalList.length > 2) {
      const tr2 = normalList.shift();
      map.get(key(tr2.x, tr2.y)).type = "treasure";
    }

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
    if (flying) {
      c.fillStyle = charId === "azazel" ? "#2b1420" : "#f8f9fa";
      c.strokeStyle = "#111";
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(-r * 1.05, 2, r * 0.65, r * 0.34, -0.45, 0, Math.PI * 2);
      c.ellipse(r * 1.05, 2, r * 0.65, r * 0.34, 0.45, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    if (charId === "knight") {
      c.fillStyle = "#8d99ae";
      c.strokeStyle = "#2b2d42";
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#14151a";
      c.fillRect(-r * 0.65, -3, r * 1.3, 5);
      c.fillRect(-2, -3, 4, r * 0.72);
      c.fillStyle = "#ff9f1c";
      c.fillRect(-6, -1.5, 3, 2);
      c.fillRect(3, -1.5, 3, 2);
    } else if (charId === "mage") {
      c.fillStyle = "#2c2559";
      c.strokeStyle = "#4cc9f0";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#110d26";
      c.beginPath();
      c.arc(0, 2, r * 0.66, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#72efdd";
      c.beginPath();
      c.arc(-5, 0, 3, 0, Math.PI * 2);
      c.arc(5, 0, 3, 0, Math.PI * 2);
      c.fill();
    } else if (charId === "shadow") {
      c.fillStyle = "#1a222b";
      c.strokeStyle = "#34d399";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#0b0f14";
      c.fillRect(-r * 0.72, -5, r * 1.44, 7);
      c.fillStyle = "#34d399";
      c.fillRect(-7, -3, 4.5, 2.5);
      c.fillRect(2.5, -3, 4.5, 2.5);
      c.fillStyle = "#065f46";
      c.fillRect(-r * 0.75, 4, r * 1.5, 5);
    } else if (charId === "lich") {
      c.fillStyle = "#dbeafe";
      c.strokeStyle = "#38bdf8";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#0c1424";
      c.beginPath();
      c.arc(-5.5, -2, 3.6, 0, Math.PI * 2);
      c.arc(5.5, -2, 3.6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#38bdf8";
      c.beginPath();
      c.arc(-5.5, -2, 1.8, 0, Math.PI * 2);
      c.arc(5.5, -2, 1.8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#f5c451";
      c.beginPath();
      c.moveTo(-8, -r + 2);
      c.lineTo(-5, -r - 6);
      c.lineTo(0, -r - 1);
      c.lineTo(5, -r - 6);
      c.lineTo(8, -r + 2);
      c.closePath();
      c.fill();
    } else if (charId === "azazel") {
      c.fillStyle = "#382a34";
      c.strokeStyle = "#140c12";
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#22151d";
      c.beginPath();
      c.moveTo(-10, -10);
      c.lineTo(-15, -21);
      c.lineTo(-4, -13);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(10, -10);
      c.lineTo(15, -21);
      c.lineTo(4, -13);
      c.closePath();
      c.fill();
      c.fillStyle = "#ff2a5f";
      c.beginPath();
      c.arc(-5.5, -1, 3.2, 0, Math.PI * 2);
      c.arc(5.5, -1, 3.2, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillStyle = "#f4c7b8";
      c.strokeStyle = "#2b1b17";
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#1a1414";
      c.beginPath();
      c.arc(-6, -2, 3.2, 0, Math.PI * 2);
      c.arc(6, -2, 3.2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#74c7ff";
      c.fillRect(-7.5, 2, 3, 7);
      c.fillRect(4.5, 2, 3, 7);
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
      context.fillStyle = color;
      context.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
        const px = Math.cos(a) * 11,
          py = Math.sin(a) * 11;
        i === 0 ? context.moveTo(px, py) : context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.stroke();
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
      // Алхимический символ серы (Brimstone)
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
      this.rematch = { hostReady: false, hostCharId: "isaac" };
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
      if (closeBtn) closeBtn.textContent = "Назад в меню";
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
      this.roomId = `TEARS-${randInt(1000, 9999)}`;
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
      if (closeBtn) closeBtn.textContent = "Закрыть комнату";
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
          charId: msg.charId || "knight",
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
      if (/^\d{4}$/.test(cleanId)) cleanId = `TEARS-${cleanId}`;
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
        if (closeBtn) closeBtn.textContent = "Назад в меню";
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
        if (closeBtn) closeBtn.textContent = "Покинуть лобби";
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
        entry.charId = msg.charId || "knight";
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
          charId: rp.charId || "knight",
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
      this.camera.position.set(0, 22, 16.5);
      this.camera.lookAt(0, 0, 0.8);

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

      // Сбалансированное освещение (без пересвета на голове героя)
      this.ambient = new THREE.AmbientLight("#ffe8d6", 0.68);
      this.scene.add(this.ambient);

      this.dirLight = new THREE.DirectionalLight("#fff2df", 0.72);
      this.dirLight.position.set(8, 26, 12);
      this.dirLight.castShadow = true;
      this.dirLight.shadow.mapSize.set(512, 512);
      this.dirLight.shadow.camera.left = -22;
      this.dirLight.shadow.camera.right = 22;
      this.dirLight.shadow.camera.top = 18;
      this.dirLight.shadow.camera.bottom = -18;
      this.scene.add(this.dirLight);

      this.playerLight = new THREE.PointLight("#ffcf87", 0.65, 13);
      this.scene.add(this.playerLight);

      this.roomGroup = new THREE.Group();
      this.dynamicGroup = new THREE.Group();
      this.scene.add(this.roomGroup, this.dynamicGroup);

      this.geo = {
        box: new THREE.BoxGeometry(1, 1, 1),
        sphere: new THREE.SphereGeometry(1, 10, 8),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
        cone: new THREE.ConeGeometry(0.5, 1, 8),
        ring: new THREE.RingGeometry(0.82, 1, 18),
        octa: new THREE.OctahedronGeometry(1, 0),
        plane: new THREE.PlaneGeometry(1, 1),
      };
      this.matCache = new Map();
      this.floorMatCache = new Map();
      this.itemTexCache = new Map();
      this.labelCache = new Map();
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
      this.diceMat = this.createDiceMaterial();
      this.crackMat = this.createCrackMaterial();
      this.lastRoomSig = "";
      this.resize();
      window.addEventListener("resize", () => this.resize());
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

      // Чёткий 2D-холст в оптимизированном разрешении экрана
      const cw = Math.floor(w * dpr);
      const ch = Math.floor(h * dpr);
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

    getFloorMat(colA, colB) {
      const key = `${colA}_${colB}`;
      let mat = this.floorMatCache.get(key);
      if (!mat) {
        const c = document.createElement("canvas");
        c.width = GRID_COLS * 32;
        c.height = GRID_ROWS * 32;
        const g = c.getContext("2d");
        g.fillStyle = colA;
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = colB;
        for (let r = 0; r < GRID_ROWS; r++) {
          for (let col = 0; col < GRID_COLS; col++) {
            if ((r + col) % 2 === 1) {
              g.fillRect(col * 32, r * 32, 32, 32);
            }
          }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.LinearFilter;
        mat = new THREE.MeshLambertMaterial({ map: tex });
        this.floorMatCache.set(key, mat);
      }
      return mat;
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
      const metal = opts.metal ?? 0.08;
      const em = opts.emissive || "";
      const emInt = em ? Math.round((opts.emissiveInt ?? 0.7) * 10) / 10 : 0;
      if (metal <= 0.15) {
        // MeshLambertMaterial в ~2.5 раза быстрее PBR StandardMaterial на GPU при сохранении теней и света
        const key = `l_${color}_${em}_${emInt}_${op}_${side}`;
        let mat = this.matCache.get(key);
        if (!mat) {
          mat = new THREE.MeshLambertMaterial({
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
      const rough = Math.round((opts.rough ?? 0.78) * 10) / 10;
      const key = `s_${color}_${em}_${emInt}_${op}_${rough}_${metal}_${side}`;
      let mat = this.matCache.get(key);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color,
          emissive: em || "#000000",
          emissiveIntensity: emInt,
          roughness: rough,
          metalness: metal,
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

    // Процедурная текстура трещины на секретной стене
    createCrackMaterial() {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const g = c.getContext("2d");
      g.clearRect(0, 0, 128, 128);
      g.strokeStyle = "rgba(18, 8, 16, 0.88)";
      g.lineWidth = 6;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(64, 18);
      g.lineTo(54, 48);
      g.lineTo(72, 68);
      g.lineTo(58, 108);
      g.moveTo(54, 48);
      g.lineTo(26, 36);
      g.moveTo(72, 68);
      g.lineTo(102, 56);
      g.moveTo(64, 84);
      g.lineTo(90, 98);
      g.moveTo(60, 74);
      g.lineTo(32, 88);
      g.stroke();
      g.strokeStyle = "rgba(199, 125, 255, 0.32)";
      g.lineWidth = 2;
      g.stroke();
      const tex = new THREE.CanvasTexture(c);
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

    // Кэшированный 3D-текст (цены в магазине, подпись реролла, порталы)
    getLabelSprite(text, color = "#ffd166", scaleW = 2.6) {
      const key = `${text}_${color}`;
      if (!this.labelCache.has(key)) {
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 128;
        const g = c.getContext("2d");
        g.font = "800 58px Rubik, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineWidth = 12;
        g.lineJoin = "round";
        g.strokeStyle = "#120a0d";
        g.strokeText(text, 256, 64);
        g.fillStyle = color;
        g.fillText(text, 256, 64);
        const tex = new THREE.CanvasTexture(c);
        this.labelCache.set(
          key,
          new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
          }),
        );
      }
      const mat = this.labelCache.get(key);
      const sp = this._usePool ? this.allocSprite(mat) : new THREE.Sprite(mat);
      const w = scaleW * 1.5;
      sp.scale.set(w, w * 0.25, 1);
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

    // --- 3D-МОДЕЛЬ ГЕРОЯ ---
    buildHero3D(charId, p, t) {
      const g = this.allocGroup();
      const bobY = p.isGhost
        ? 0.85 + Math.sin(t * 3.2) * 0.16
        : p.flying
          ? 0.95 + Math.sin(t * 2.2) * 0.14
          : 0;
      const walk =
        Math.hypot(p.vx, p.vy) > 18 ? Math.sin(t * 10) * 0.16 : 0;
      const faceAngle = Math.atan2(p.faceX, p.faceY);

      g.position.set(0, 0.55 + bobY, 0);
      g.rotation.y = faceAngle;
      if (p.rollTimer > 0) g.rotation.x = (0.28 - p.rollTimer) * 22;

      const whiteMat = this.getMat("#ffffff", {
        emissive: "#ffffff",
        emissiveInt: 0.4,
      });

      if (charId === "knight") {
        const armor = this.getMat("#8d99ae", {
          metal: 0.65,
          rough: 0.35,
        });
        const darkMetal = this.getMat("#2b2d42", {
          metal: 0.5,
          rough: 0.6,
        });
        const cloak = this.getMat("#6a040f", { rough: 0.9 });
        const ember = this.getMat("#ff9f1c", {
          emissive: "#ff7b00",
          emissiveInt: 1.4,
        });

        this.addPart(
          g,
          this.geo.cyl,
          armor,
          0.38,
          0.56,
          0.34,
          0,
          -0.16,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          darkMetal,
          0.42,
          0.1,
          0.38,
          0,
          -0.34,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          ember,
          0.12,
          0.1,
          0.06,
          0,
          -0.34,
          0.2,
          false,
        );
        const cape = this.addPart(
          g,
          this.geo.box,
          cloak,
          0.52,
          0.62,
          0.08,
          0,
          -0.18,
          -0.34,
        );
        cape.rotation.x = 0.15 + Math.abs(walk) * 0.6;
        for (const s of [-1, 1]) {
          this.addPart(
            g,
            this.geo.sphere,
            armor,
            0.22,
            0.2,
            0.22,
            s * 0.42,
            0.04,
            0,
          );
          this.addPart(
            g,
            this.geo.cyl,
            darkMetal,
            0.11,
            0.34,
            0.11,
            s * 0.44,
            -0.18,
            -walk,
          );
          this.addPart(
            g,
            this.geo.cyl,
            darkMetal,
            0.13,
            0.3,
            0.13,
            s * 0.16,
            -0.45,
            walk,
          );
        }
        this.addPart(g, this.geo.cyl, armor, 0.44, 0.52, 0.44, 0, 0.4, 0);
        this.addPart(
          g,
          this.geo.sphere,
          armor,
          0.44,
          0.26,
          0.44,
          0,
          0.64,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          cloak,
          0.08,
          0.22,
          0.52,
          0,
          0.78,
          -0.04,
        );
        this.addPart(
          g,
          this.geo.box,
          darkMetal,
          0.54,
          0.1,
          0.12,
          0,
          0.42,
          0.42,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          darkMetal,
          0.1,
          0.34,
          0.12,
          0,
          0.3,
          0.42,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          ember,
          0.1,
          0.05,
          0.06,
          -0.14,
          0.42,
          0.47,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          ember,
          0.1,
          0.05,
          0.06,
          0.14,
          0.42,
          0.47,
          false,
        );
      } else if (charId === "mage") {
        const robe = this.getMat("#241b54", { rough: 0.75 });
        const trim = this.getMat("#4cc9f0", {
          emissive: "#4cc9f0",
          emissiveInt: 0.65,
        });
        const gold = this.getMat("#ffd166", { metal: 0.6, rough: 0.35 });
        const dark = this.getMat("#0b071a");
        const eye = this.getMat("#72efdd", {
          emissive: "#72efdd",
          emissiveInt: 1.5,
        });

        this.addPart(
          g,
          this.geo.cone,
          robe,
          0.94,
          0.88,
          0.94,
          0,
          -0.12,
          0,
        );
        this.addPart(
          g,
          this.geo.cyl,
          trim,
          0.48,
          0.07,
          0.48,
          0,
          -0.52,
          0,
          false,
        );
        this.addPart(
          g,
          this.geo.cyl,
          gold,
          0.34,
          0.07,
          0.34,
          0,
          0.05,
          0,
          false,
        );
        this.addPart(
          g,
          this.geo.sphere,
          dark,
          0.4,
          0.38,
          0.38,
          0,
          0.38,
          0.05,
        );
        this.addPart(
          g,
          this.geo.sphere,
          eye,
          0.08,
          0.08,
          0.06,
          -0.14,
          0.4,
          0.41,
          false,
        );
        this.addPart(
          g,
          this.geo.sphere,
          eye,
          0.08,
          0.08,
          0.06,
          0.14,
          0.4,
          0.41,
          false,
        );
        this.addPart(g, this.geo.cyl, robe, 0.74, 0.06, 0.74, 0, 0.62, 0);
        this.addPart(
          g,
          this.geo.cyl,
          gold,
          0.44,
          0.08,
          0.44,
          0,
          0.68,
          0,
          false,
        );
        const hatTop = this.addPart(
          g,
          this.geo.cone,
          robe,
          0.62,
          0.72,
          0.62,
          0,
          1.0,
          -0.06,
        );
        hatTop.rotation.x = -0.18;
        this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#5c3b23"),
          0.06,
          1.2,
          0.06,
          0.48,
          0.08,
          0.16,
        );
        const gem = this.addPart(
          g,
          this.geo.octa,
          trim,
          0.16,
          0.22,
          0.16,
          0.48,
          0.76 + Math.sin(t * 3) * 0.04,
          0.16,
          false,
        );
        gem.rotation.y = t * 2;
      } else if (charId === "shadow") {
        const cloth = this.getMat("#182028", { rough: 0.78 });
        const scarf = this.getMat("#047857", { rough: 0.65 });
        const eye = this.getMat("#34d399", {
          emissive: "#34d399",
          emissiveInt: 1.5,
        });
        const blade = this.getMat("#e2e8f0", { metal: 0.85, rough: 0.2 });

        this.addPart(g, this.geo.cyl, cloth, 0.3, 0.48, 0.27, 0, -0.18, 0);
        this.addPart(g, this.geo.cyl, scarf, 0.36, 0.14, 0.34, 0, 0.08, 0);
        const tailScarf = this.addPart(
          g,
          this.geo.box,
          scarf,
          0.16,
          0.42,
          0.06,
          0.12,
          -0.06,
          -0.34,
        );
        tailScarf.rotation.x = 0.45 + Math.abs(walk) * 0.8;
        this.addPart(g, this.geo.sphere, cloth, 0.48, 0.46, 0.46, 0, 0.38, 0);
        this.addPart(g, this.geo.box, this.getMat("#090d12"), 0.52, 0.14, 0.12, 0, 0.41, 0.4, false);
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.box, eye, 0.11, 0.055, 0.06, s * 0.16, 0.41, 0.45, false);
          this.addPart(g, this.geo.cyl, cloth, 0.09, 0.28, 0.09, s * 0.36, -0.16, -walk);
          this.addPart(g, this.geo.cyl, cloth, 0.11, 0.26, 0.11, s * 0.14, -0.44, walk);
        }
        const dagger = this.addPart(g, this.geo.box, blade, 0.06, 0.46, 0.1, 0.42, -0.1, 0.24);
        dagger.rotation.x = 0.9;
      } else if (charId === "lich") {
        const robe = this.getMat("#17253d", { rough: 0.82 });
        const bone = this.getMat("#e2e8f0", { rough: 0.45 });
        const crown = this.getMat("#f5c451", { metal: 0.72, rough: 0.28 });
        const eye = this.getMat("#38bdf8", {
          emissive: "#38bdf8",
          emissiveInt: 1.6,
        });

        this.addPart(g, this.geo.cone, robe, 0.9, 0.9, 0.9, 0, -0.12, 0);
        this.addPart(g, this.geo.cyl, eye, 0.46, 0.06, 0.46, 0, -0.52, 0, false);
        this.addPart(g, this.geo.sphere, bone, 0.44, 0.46, 0.42, 0, 0.4, 0);
        this.addPart(g, this.geo.cyl, crown, 0.4, 0.14, 0.4, 0, 0.78, 0);
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5;
          this.addPart(
            g,
            this.geo.cone,
            crown,
            0.12,
            0.24,
            0.12,
            Math.cos(a) * 0.32,
            0.94,
            Math.sin(a) * 0.32,
          );
        }
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.sphere, this.getMat("#090d16"), 0.11, 0.12, 0.08, s * 0.16, 0.42, 0.37, false);
          this.addPart(g, this.geo.sphere, eye, 0.06, 0.06, 0.05, s * 0.16, 0.42, 0.43, false);
        }
        const orb = this.addPart(
          g,
          this.geo.octa,
          eye,
          0.16,
          0.22,
          0.16,
          -0.48,
          0.32 + Math.sin(t * 3.2) * 0.08,
          0.18,
          false,
        );
        orb.rotation.y = t * 2.4;
      } else if (charId === "azazel") {
        const skin = this.getMat("#2d222a", { rough: 0.82 });
        const horn = this.getMat("#140b11", { rough: 0.4, metal: 0.2 });
        const eye = this.getMat("#ff2a5f", {
          emissive: "#ff2a5f",
          emissiveInt: 1.5,
        });

        this.addPart(
          g,
          this.geo.cyl,
          skin,
          0.31,
          0.48,
          0.28,
          0,
          -0.18,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          skin,
          0.52,
          0.48,
          0.48,
          0,
          0.38,
          0,
        );
        const tail = this.addPart(
          g,
          this.geo.cyl,
          horn,
          0.05,
          0.55,
          0.05,
          0,
          -0.24,
          -0.36,
        );
        tail.rotation.x = -0.8;
        this.addPart(
          g,
          this.geo.cone,
          eye,
          0.16,
          0.2,
          0.16,
          0,
          -0.06,
          -0.58,
          false,
        );
        for (const s of [-1, 1]) {
          const h1 = this.addPart(
            g,
            this.geo.cone,
            horn,
            0.22,
            0.46,
            0.22,
            s * 0.36,
            0.76,
            0.02,
          );
          h1.rotation.z = -s * 0.55;
          this.addPart(
            g,
            this.geo.sphere,
            eye,
            0.1,
            0.1,
            0.06,
            s * 0.19,
            0.41,
            0.45,
            false,
          );
          this.addPart(
            g,
            this.geo.sphere,
            whiteMat,
            0.035,
            0.035,
            0.03,
            s * 0.16,
            0.44,
            0.49,
            false,
          );
          this.addPart(
            g,
            this.geo.cyl,
            skin,
            0.09,
            0.28,
            0.09,
            s * 0.36,
            -0.16,
            -walk,
          );
          this.addPart(
            g,
            this.geo.cyl,
            skin,
            0.11,
            0.26,
            0.11,
            s * 0.14,
            -0.44,
            walk,
          );
        }
        this.addPart(
          g,
          this.geo.box,
          this.getMat("#140b11"),
          0.16,
          0.05,
          0.05,
          0,
          0.21,
          0.47,
          false,
        );
      } else {
        const skin = this.getMat("#f2c2ac", { rough: 0.84, metal: 0.02 });
        const eyeMat = this.getMat("#140e10", { rough: 0.2 });
        const tearMat = this.getMat("#74c7ff", {
          emissive: "#4cc9f0",
          emissiveInt: 0.65,
        });
        const blush = this.getMat("#e58a8a", {
          rough: 0.9,
          opacity: 0.55,
        });

        this.addPart(
          g,
          this.geo.cyl,
          skin,
          0.31,
          0.44,
          0.28,
          0,
          -0.18,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          skin,
          0.55,
          0.51,
          0.51,
          0,
          0.37,
          0,
        );
        for (const s of [-1, 1]) {
          this.addPart(
            g,
            this.geo.sphere,
            eyeMat,
            0.105,
            0.115,
            0.06,
            s * 0.2,
            0.42,
            0.47,
            false,
          );
          this.addPart(
            g,
            this.geo.sphere,
            whiteMat,
            0.038,
            0.038,
            0.03,
            s * 0.17,
            0.45,
            0.51,
            false,
          );
          this.addPart(
            g,
            this.geo.box,
            tearMat,
            0.085,
            0.24,
            0.05,
            s * 0.2,
            0.22,
            0.48,
            false,
          );
          this.addPart(
            g,
            this.geo.sphere,
            blush,
            0.07,
            0.045,
            0.03,
            s * 0.31,
            0.29,
            0.42,
            false,
          );
          this.addPart(
            g,
            this.geo.cyl,
            skin,
            0.09,
            0.3,
            0.09,
            s * 0.38,
            -0.15,
            -walk,
          );
          this.addPart(
            g,
            this.geo.cyl,
            skin,
            0.11,
            0.26,
            0.11,
            s * 0.14,
            -0.44,
            walk,
          );
        }
        this.addPart(
          g,
          this.geo.sphere,
          eyeMat,
          0.09,
          0.065,
          0.05,
          0,
          0.21,
          0.49,
          false,
        );
      }

      if (p.flying) {
        const wMat = this.getMat(
          charId === "azazel" ? "#1e0d16" : "#f8f9fa",
          { rough: 0.55 },
        );
        for (const s of [-1, 1]) {
          const wing = this.addPart(
            g,
            this.geo.box,
            wMat,
            0.86,
            0.07,
            0.44,
            s * 0.7,
            0.12,
            -0.2,
          );
          wing.rotation.z = s * (0.25 + Math.sin(t * 4.8) * 0.24);
          const tip = this.addPart(
            g,
            this.geo.cone,
            wMat,
            0.32,
            0.42,
            0.08,
            s * 1.12,
            0.24 + Math.sin(t * 4.8) * 0.14,
            -0.2,
          );
          tip.rotation.z = -s * 1.1;
        }
      }

      if (p.aegis) {
        const halo = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#ffd166", {
            emissive: "#ffd166",
            side: THREE.DoubleSide,
          }),
          0.45,
          0.45,
          1,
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
          this.getMat("#ffd166", { emissive: "#ffd166", opacity: 0.28 }),
          1.18,
          1.18,
          1.18,
          0,
          0.15,
          0,
          false,
        );
      }

      if (p.mantleActive && !p.isGhost) {
        const mRing = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#90e0ef", {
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
          this.getMat("#72efdd", {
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
            : p.pyro
              ? "#ff7b00"
              : "#c90024";
        const sz = 0.06 + p.brimCharge * 0.1;
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat(bCol, {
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
        const ghostMat = this.getMat("#bde0fe", {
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

      if (e.isFinalBoss) {
        if (e.bossStyle === "ancient") {
          const main = this.getMat(col("#1b4965"), {
            emissive: "#4cc9f0",
            emissiveInt: 0.6,
            metal: 0.5,
            rough: 0.2,
          });
          const core = this.addPart(
            g,
            this.geo.octa,
            main,
            rad * 0.95,
            rad * 1.55,
            rad * 0.95,
            0,
            rad * 1.4 + Math.sin(t * 2) * 0.22,
            0,
          );
          core.rotation.y = t * 0.8;
          const r1 = this.addPart(
            g,
            this.geo.ring,
            this.getMat("#72efdd", {
              emissive: "#72efdd",
              opacity: 0.75,
              side: THREE.DoubleSide,
            }),
            rad * 1.35,
            rad * 1.35,
            1,
            0,
            rad * 1.35,
            0,
            false,
          );
          r1.rotation.x = Math.PI / 2 + Math.sin(t) * 0.25;
          r1.rotation.y = t;
          for (let k = 0; k < 4; k++) {
            const a = t * 1.4 + (k * Math.PI) / 2;
            const shard = this.addPart(
              g,
              this.geo.octa,
              eyeGlow("#72efdd"),
              0.28,
              0.48,
              0.28,
              Math.cos(a) * (rad + 0.65),
              rad * 1.3 + Math.sin(t * 3 + k) * 0.18,
              Math.sin(a) * (rad + 0.65),
              false,
            );
            shard.rotation.y = -a;
          }
          this.addPart(
            g,
            this.geo.cyl,
            this.getMat("#0e1b29", { metal: 0.4 }),
            rad * 1.1,
            0.35,
            rad * 1.1,
            0,
            0.18,
            0,
          );
        } else if (e.bossStyle === "gwyn") {
          const robe = this.getMat(col("#2f1b16"), { rough: 0.9 });
          const gold = this.getMat("#ffd166", {
            metal: 0.75,
            rough: 0.25,
            emissive: "#ff9f1c",
            emissiveInt: 0.45,
          });
          this.addPart(
            g,
            this.geo.cone,
            robe,
            rad * 1.35,
            rad * 1.85,
            rad * 1.35,
            0,
            rad * 0.92,
            0,
          );
          this.addPart(
            g,
            this.geo.box,
            this.getMat("#590d22"),
            rad * 1.05,
            rad * 1.5,
            0.16,
            0,
            rad * 0.9,
            -rad * 0.45,
          );
          this.addPart(
            g,
            this.geo.sphere,
            this.getMat(col("#d8cfc4")),
            rad * 0.52,
            rad * 0.52,
            rad * 0.52,
            0,
            rad * 1.9,
            0,
          );
          const beard = this.addPart(
            g,
            this.geo.cone,
            this.getMat("#e5e5e5"),
            rad * 0.55,
            rad * 0.75,
            rad * 0.35,
            0,
            rad * 1.48,
            rad * 0.36,
          );
          beard.rotation.x = Math.PI;
          this.addPart(
            g,
            this.geo.cyl,
            gold,
            rad * 0.54,
            0.22,
            rad * 0.54,
            0,
            rad * 2.34,
            0,
          );
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI * 2) / 6;
            this.addPart(
              g,
              this.geo.cone,
              gold,
              0.16,
              0.38,
              0.16,
              Math.cos(a) * rad * 0.48,
              rad * 2.58,
              Math.sin(a) * rad * 0.48,
            );
          }
          const sw = this.addPart(
            g,
            this.geo.box,
            eyeGlow("#ff7b00"),
            0.22,
            rad * 2.4,
            0.28,
            rad * 0.88,
            rad * 1.35,
            0.4,
          );
          sw.rotation.x = e.dashTimer > 0 ? 1.35 : 0.55;
          this.addPart(
            g,
            this.geo.box,
            gold,
            0.65,
            0.14,
            0.16,
            rad * 0.88,
            rad * 0.8,
            0.25,
          );
          for (const s of [-1, 1]) {
            this.addPart(
              g,
              this.geo.sphere,
              eyeGlow("#ff9f1c"),
              0.13,
              0.13,
              0.1,
              s * 0.24,
              rad * 1.92,
              rad * 0.48,
              false,
            );
          }
        } else if (e.bossStyle === "delirium") {
          const body = this.getMat(col("#efe3ff"), {
            emissive: "#c77dff",
            emissiveInt: 0.48,
            rough: 0.5,
          });
          this.addPart(
            g,
            this.geo.sphere,
            body,
            rad,
            rad * 1.08,
            rad,
            0,
            rad + 0.32,
            0,
          );
          for (let k = 0; k < 6; k++) {
            const a = t * 1.6 + (k * Math.PI * 2) / 6;
            this.addPart(
              g,
              this.geo.sphere,
              body,
              rad * 0.44,
              rad * 0.44,
              rad * 0.44,
              Math.cos(a) * rad * 0.72,
              rad + 0.2 + Math.sin(t * 3 + k) * 0.32,
              Math.sin(a) * rad * 0.72,
            );
          }
          const glitchCol = ["#ff4d6d", "#ffd166", "#4cc9f0"][
            Math.floor(t * 2) % 3
          ];
          const ring = this.addPart(
            g,
            this.geo.ring,
            this.getMat(glitchCol, {
              emissive: glitchCol,
              opacity: 0.65,
              side: THREE.DoubleSide,
            }),
            rad * 1.45,
            rad * 1.45,
            1,
            0,
            rad * 0.4,
            0,
            false,
          );
          ring.rotation.x = -Math.PI / 2;
          this.addPart(
            g,
            this.geo.sphere,
            eyeGlow("#ff2a5f"),
            0.22,
            0.26,
            0.16,
            -0.44,
            rad + 0.45,
            rad * 0.88,
            false,
          );
          this.addPart(
            g,
            this.geo.sphere,
            eyeGlow("#ff2a5f"),
            0.22,
            0.26,
            0.16,
            0.44,
            rad + 0.45,
            rad * 0.88,
            false,
          );
          this.addPart(
            g,
            this.geo.sphere,
            eyeDark,
            0.16,
            0.16,
            0.12,
            0,
            rad + 0.85,
            rad * 0.78,
            false,
          );
        } else {
          const body = this.getMat(col("#8f243d"), { rough: 0.72 });
          const tentacle = this.getMat(col("#590d22"), { rough: 0.8 });
          this.addPart(
            g,
            this.geo.sphere,
            body,
            rad * 1.08,
            rad * 0.94,
            rad * 0.96,
            0,
            rad + 0.25,
            0,
          );
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI * 2) / 6;
            const tn = this.addPart(
              g,
              this.geo.cyl,
              tentacle,
              0.16,
              rad * 0.9,
              0.16,
              Math.cos(a) * rad * 0.6,
              rad * 0.35,
              Math.sin(a) * rad * 0.6,
            );
            tn.rotation.z = Math.sin(t * 3 + k) * 0.35;
          }
          for (const s of [-1, 1]) {
            this.addPart(
              g,
              this.geo.sphere,
              eyeDark,
              0.28,
              0.28,
              0.16,
              s * 0.46,
              rad + 0.48,
              rad * 0.84,
              false,
            );
            this.addPart(
              g,
              this.geo.box,
              eyeGlow("#ff2a5f"),
              0.18,
              0.62,
              0.12,
              s * 0.46,
              rad - 0.04,
              rad * 0.88,
              false,
            );
          }
          this.addPart(
            g,
            this.geo.box,
            eyeDark,
            rad * 0.85,
            0.34,
            0.2,
            0,
            rad * 0.75,
            rad * 0.88,
            false,
          );
          for (let tx = -2; tx <= 2; tx++) {
            this.addPart(
              g,
              this.geo.cone,
              whiteMat,
              0.14,
              0.2,
              0.14,
              tx * 0.22,
              rad * 0.86,
              rad * 0.95,
              false,
            );
          }
        }
      } else if (e.isBoss) {
        if (e.floorTier === 0) {
          const bodyG = this.allocGroup();
          const squash = 1 + Math.sin(t * 2.8) * 0.08;
          bodyG.scale.set(squash, 2 - squash, squash);

          const meat = this.getMat(col("#a4243b"), {
            emissive: e.phase2 ? "#ff2a5f" : null,
            emissiveInt: 0.3,
            rough: 0.65,
          });
          this.addPart(
            bodyG,
            this.geo.sphere,
            meat,
            rad,
            rad * 0.96,
            rad,
            0,
            rad * 0.9,
            0,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            meat,
            rad * 0.52,
            rad * 0.48,
            rad * 0.52,
            -rad * 0.58,
            rad * 0.55,
            0.2,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            meat,
            rad * 0.48,
            rad * 0.52,
            rad * 0.48,
            rad * 0.56,
            rad * 0.68,
            -0.2,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            eyeDark,
            0.22,
            0.22,
            0.14,
            -rad * 0.34,
            rad * 1.24,
            rad * 0.86,
            false,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            eyeDark,
            0.3,
            0.3,
            0.16,
            rad * 0.32,
            rad * 1.14,
            rad * 0.88,
            false,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            eyeGlow("#ffd166"),
            0.09,
            0.09,
            0.08,
            -rad * 0.32,
            rad * 1.26,
            rad * 0.98,
            false,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            eyeGlow("#ffd166"),
            0.11,
            0.11,
            0.08,
            rad * 0.34,
            rad * 1.16,
            rad * 1.0,
            false,
          );
          this.addPart(
            bodyG,
            this.geo.box,
            eyeDark,
            rad * 0.92,
            0.38,
            0.22,
            0,
            rad * 0.62,
            rad * 0.92,
            false,
          );
          for (const tx of [-0.32, 0, 0.32]) {
            this.addPart(
              bodyG,
              this.geo.box,
              whiteMat,
              0.16,
              0.18,
              0.12,
              tx,
              rad * 0.74,
              rad * 1.0,
              false,
            );
          }
          g.add(bodyG);
        } else if (e.floorTier === 1) {
          const breath = Math.sin(t * 2.4) * 0.045;
          const walk =
            Math.hypot(e.vx, e.vy) > 15 ? Math.sin(t * 6.5) * 0.18 : 0;
          const bodyMat = this.getMat(col("#5e2329"), {
            emissive: e.phase2 ? "#ff4d6d" : null,
            emissiveInt: 0.3,
            rough: 0.78,
          });
          const hornMat = this.getMat("#d4a373", { rough: 0.45 });
          const wingMat = this.getMat("#2d1c22", { rough: 0.85 });

          for (const s of [-1, 1]) {
            this.addPart(
              g,
              this.geo.cyl,
              bodyMat,
              0.26,
              0.65,
              0.26,
              s * rad * 0.4,
              0.32,
              s * walk,
            );
          }

          const bodyG = this.allocGroup();
          bodyG.scale.set(1 - breath * 0.5, 1 + breath, 1 - breath * 0.5);
          this.addPart(
            bodyG,
            this.geo.sphere,
            bodyMat,
            rad * 0.95,
            rad * 1.02,
            rad * 0.9,
            0,
            rad * 1.02,
            0,
          );

          for (const s of [-1, 1]) {
            const wing = this.addPart(
              bodyG,
              this.geo.box,
              wingMat,
              rad * 1.25,
              0.14,
              rad * 0.65,
              s * rad * 1.15,
              rad * 1.22,
              -rad * 0.35,
            );
            wing.rotation.z = s * (0.32 + Math.sin(t * 3.4) * 0.2);
            const h = this.addPart(
              bodyG,
              this.geo.cone,
              hornMat,
              0.36,
              0.95,
              0.36,
              s * rad * 0.58,
              rad * 2.0,
              0.08,
            );
            h.rotation.z = -s * 0.45;
            this.addPart(
              bodyG,
              this.geo.sphere,
              eyeGlow("#ff9f1c"),
              0.18,
              0.18,
              0.14,
              s * rad * 0.32,
              rad * 1.38,
              rad * 0.82,
              false,
            );
          }

          const leftArm = this.addPart(
            bodyG,
            this.geo.cyl,
            bodyMat,
            0.2,
            0.85,
            0.2,
            -rad * 0.92,
            rad * 0.95,
            -walk * 0.8,
          );
          leftArm.rotation.z = 0.22;

          const hammerArm = this.allocGroup();
          hammerArm.position.set(rad * 0.92, rad * 1.15, 0.15);
          hammerArm.rotation.x =
            e.slamWindup > 0
              ? -1.1
              : -0.15 + Math.sin(t * 2.4) * 0.15 + walk * 0.5;
          this.addPart(
            hammerArm,
            this.geo.cyl,
            bodyMat,
            0.2,
            0.85,
            0.2,
            0,
            -0.25,
            0,
          );
          this.addPart(
            hammerArm,
            this.geo.cyl,
            this.getMat("#5c4b43"),
            0.15,
            rad * 1.8,
            0.15,
            0,
            0.2,
            0.25,
          );
          this.addPart(
            hammerArm,
            this.geo.box,
            this.getMat("#3d3430", { rough: 0.9 }),
            0.72,
            0.52,
            0.52,
            0,
            rad * 1.05,
            0.25,
          );
          bodyG.add(hammerArm);
          g.add(bodyG);
        } else {
          const tier = e.floorTier || 0;
          const isDark = tier >= 6;
          const palettes = {
            2: ["#d8d3c4", "#405945", "#34d399", "#e5e5e5"], // Костяной Страж
            3: ["#4a2026", "#61332d", "#ff7b00", "#ffd166"], // Рошан Пепла
            4: ["#1d4e6e", "#387ea8", "#72efdd", "#caf0f8"], // Владыка Инея
            5: ["#5e1612", "#8f2518", "#ff9f1c", "#ffd166"], // Инфернальный Титан
            6: ["#2d1b4e", "#4c2c85", "#f5c451", "#c77dff"], // Архонт Затмения
            7: ["#240d30", "#3c1e4d", "#c77dff", "#9d4edd"], // Тёмный Рошан
          };
          const [mainCol, plateCol, glowCol, hornCol] =
            palettes[tier] || palettes[3];
          const breath = Math.sin(t * 2.2) * 0.04;
          const walk =
            Math.hypot(e.vx, e.vy) > 15 ? Math.sin(t * 6) * 0.2 : 0;
          const bodyMat = this.getMat(col(mainCol), {
            emissive: e.phase2 ? glowCol : null,
            emissiveInt: 0.35,
            rough: 0.6,
          });
          const plateMat = this.getMat(col(plateCol), {
            metal: 0.45,
            rough: 0.45,
          });
          const hornMat = this.getMat(hornCol, {
            metal: 0.5,
            rough: 0.35,
          });

          for (const s of [-1, 1]) {
            this.addPart(
              g,
              this.geo.box,
              plateMat,
              0.42,
              0.62,
              0.46,
              s * rad * 0.46,
              0.31,
              s * walk,
            );
          }

          const bodyG = this.allocGroup();
          bodyG.scale.set(1 + breath * 0.6, 1 + breath, 1 + breath * 0.6);
          this.addPart(
            bodyG,
            this.geo.box,
            bodyMat,
            rad * 1.45,
            rad * 1.45,
            rad * 1.1,
            0,
            rad * 1.05,
            0,
          );

          for (const s of [-1, 1]) {
            const h = this.addPart(
              bodyG,
              this.geo.cone,
              hornMat,
              0.38,
              1.05,
              0.38,
              s * rad * 0.55,
              rad * 2.1,
              0,
            );
            h.rotation.z = -s * 0.52;
            this.addPart(
              bodyG,
              this.geo.sphere,
              eyeGlow(glowCol),
              0.19,
              0.19,
              0.14,
              s * rad * 0.3,
              rad * 1.5,
              rad * 0.56,
              false,
            );

            const arm = this.allocGroup();
            arm.position.set(s * rad * 0.96, rad * 1.32, 0);
            arm.rotation.x =
              e.slamWindup > 0
                ? -1.35
                : -s * walk * 1.1 + Math.sin(t * 2.2) * 0.08;
            this.addPart(
              arm,
              this.geo.sphere,
              plateMat,
              rad * 0.48,
              rad * 0.52,
              rad * 0.48,
              0,
              0,
              0,
            );
            this.addPart(
              arm,
              this.geo.box,
              bodyMat,
              0.36,
              0.85,
              0.36,
              s * 0.08,
              -0.52,
              0.12,
            );
            this.addPart(
              arm,
              this.geo.box,
              plateMat,
              0.44,
              0.42,
              0.44,
              s * 0.08,
              -0.96,
              0.18,
            );
            bodyG.add(arm);
          }

          const core = this.addPart(
            bodyG,
            this.geo.octa,
            eyeGlow(glowCol),
            0.42,
            0.55,
            0.25,
            0,
            rad * 0.98,
            rad * 0.58,
            false,
          );
          core.rotation.y = t * 1.5;

          if (isDark) {
            for (let k = 0; k < 3; k++) {
              const a = t * 1.8 + (k * Math.PI * 2) / 3;
              this.addPart(
                g,
                this.geo.octa,
                eyeGlow("#c77dff"),
                0.22,
                0.35,
                0.22,
                Math.cos(a) * (rad + 0.55),
                rad * 1.55 + Math.sin(t * 3 + k) * 0.15,
                Math.sin(a) * (rad + 0.55),
                false,
              );
            }
          }
          g.add(bodyG);
        }
      } else if (e.kind === "fly") {
        const flap = Math.sin(t * 26) * 0.5;
        const bodyMat = this.getMat(col("#1e2030"), { rough: 0.55 });
        const wingMat = this.getMat("#dceeff", {
          opacity: 0.72,
          rough: 0.2,
        });
        this.addPart(
          g,
          this.geo.sphere,
          bodyMat,
          rad * 0.85,
          rad * 0.78,
          rad * 0.92,
          0,
          1.4,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat(col("#32354d")),
          rad * 0.62,
          rad * 0.55,
          rad * 0.65,
          0,
          1.32,
          -rad * 0.68,
        );
        for (const s of [-1, 1]) {
          const w = this.addPart(
            g,
            this.geo.box,
            wingMat,
            0.64,
            0.04,
            0.3,
            s * 0.54,
            1.52,
            -0.05,
            false,
          );
          w.rotation.z = s * (0.28 + flap);
          this.addPart(
            g,
            this.geo.sphere,
            eyeGlow("#ff2a5f"),
            0.16,
            0.16,
            0.13,
            s * 0.17,
            1.46,
            rad * 0.76,
            false,
          );
        }
      } else if (e.kind === "hopper") {
        const bodyMat = this.getMat(col("#d65a31"), { rough: 0.75 });
        const legMat = this.getMat("#3d1908", { rough: 0.85 });
        const wig = Math.sin(t * 12) * 0.14;
        this.addPart(
          g,
          this.geo.sphere,
          bodyMat,
          rad * 0.94,
          rad * 0.74,
          rad * 0.96,
          0,
          rad * 0.66,
          -0.08,
        );
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat(col("#b8431e")),
          rad * 0.62,
          rad * 0.52,
          rad * 0.62,
          0,
          rad * 0.58,
          rad * 0.62,
        );
        for (const s of [-1, 1]) {
          for (let l = -1; l <= 1; l++) {
            const leg = this.addPart(
              g,
              this.geo.box,
              legMat,
              0.5,
              0.075,
              0.075,
              s * (rad * 0.98),
              rad * 0.54 + wig * l,
              l * 0.24,
            );
            leg.rotation.z = -s * 0.62;
          }
        }
        [
          [-0.16, 0.04, 0.085],
          [0.16, 0.04, 0.085],
          [-0.07, 0.15, 0.06],
          [0.07, 0.15, 0.06],
        ].forEach(([ex, ey, er]) => {
          this.addPart(
            g,
            this.geo.sphere,
            eyeDark,
            er,
            er,
            er,
            ex,
            rad * 0.62 + ey,
            rad * 1.14,
            false,
          );
        });
      } else if (e.kind === "spitter") {
        const bodyG = this.allocGroup();
        const puff = e.shootTimer < 0.35 ? 1.18 : 1.0;
        bodyG.scale.set(puff, puff, puff);

        const bodyMat = this.getMat(col("#588157"), { rough: 0.72 });
        const pustuleMat = this.getMat("#d9ed92", {
          emissive: "#b5e48c",
          emissiveInt: 0.45,
        });

        this.addPart(
          bodyG,
          this.geo.sphere,
          bodyMat,
          rad,
          rad * 0.76,
          rad,
          0,
          rad * 0.72,
          0,
        );
        this.addPart(
          bodyG,
          this.geo.sphere,
          pustuleMat,
          0.14,
          0.12,
          0.14,
          -0.34,
          rad * 1.12,
          -0.14,
          false,
        );
        this.addPart(
          bodyG,
          this.geo.sphere,
          pustuleMat,
          0.12,
          0.1,
          0.12,
          0.32,
          rad * 1.08,
          -0.2,
          false,
        );

        for (const s of [-1, 1]) {
          this.addPart(
            bodyG,
            this.geo.sphere,
            eyeGlow("#ffbe0b"),
            0.16,
            0.16,
            0.13,
            s * 0.24,
            rad * 1.1,
            rad * 0.66,
            false,
          );
          this.addPart(
            bodyG,
            this.geo.sphere,
            eyeDark,
            0.07,
            0.07,
            0.06,
            s * 0.24,
            rad * 1.1,
            rad * 0.77,
            false,
          );
        }
        this.addPart(
          bodyG,
          this.geo.box,
          eyeDark,
          0.42,
          0.18,
          0.14,
          0,
          rad * 0.56,
          rad * 0.9,
          false,
        );
        g.add(bodyG);
      } else if (e.kind === "clotty") {
        const pulse = 1 + Math.sin(t * 4) * 0.07;
        const blob = this.getMat(col("#b5172c"), { rough: 0.55 });
        this.addPart(
          g,
          this.geo.sphere,
          blob,
          rad * pulse,
          rad * 0.85,
          rad * pulse,
          0,
          rad * 0.8,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          blob,
          rad * 0.55,
          rad * 0.55,
          rad * 0.55,
          -0.32,
          rad * 0.62,
          0.22,
        );
        this.addPart(
          g,
          this.geo.sphere,
          blob,
          rad * 0.5,
          rad * 0.5,
          rad * 0.5,
          0.34,
          rad * 0.68,
          -0.18,
        );
        this.addPart(
          g,
          this.geo.sphere,
          blob,
          rad * 0.42,
          rad * 0.42,
          rad * 0.42,
          0,
          rad * 1.25,
          -0.1,
        );
        for (const s of [-1, 1]) {
          this.addPart(
            g,
            this.geo.sphere,
            this.getMat("#ffccd5"),
            0.13,
            0.13,
            0.09,
            s * 0.2,
            rad * 1.0,
            rad * 0.86,
            false,
          );
          this.addPart(
            g,
            this.geo.sphere,
            eyeDark,
            0.06,
            0.06,
            0.05,
            s * 0.2,
            rad * 1.0,
            rad * 0.94,
            false,
          );
        }
      } else if (e.kind === "hollow") {
        const armor = this.getMat(col("#495057"), {
          metal: 0.55,
          rough: 0.5,
        });
        const steel = this.getMat("#ced4da", {
          metal: 0.82,
          rough: 0.22,
        });
        this.addPart(
          g,
          this.geo.cyl,
          armor,
          0.42,
          0.84,
          0.36,
          0,
          0.44,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat(col("#adb5bd"), { metal: 0.45 }),
          0.38,
          0.38,
          0.38,
          0,
          1.04,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          eyeDark,
          0.46,
          0.09,
          0.1,
          0,
          1.06,
          0.35,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          eyeGlow("#ff7b00"),
          0.09,
          0.05,
          0.05,
          -0.11,
          1.06,
          0.41,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          eyeGlow("#ff7b00"),
          0.09,
          0.05,
          0.05,
          0.11,
          1.06,
          0.41,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          armor,
          0.1,
          0.55,
          0.42,
          -0.48,
          0.52,
          0.12,
        );
        const sword = this.addPart(
          g,
          this.geo.box,
          steel,
          0.1,
          1.05,
          0.14,
          0.5,
          0.74,
          0.24,
        );
        sword.rotation.x = e.dashTimer > 0 ? 1.3 : 0.42;
      } else if (e.kind === "cultist") {
        const robe = this.getMat(col("#4a0e2e"), { rough: 0.85 });
        const trim = this.getMat("#ff4d6d", {
          emissive: "#ff2a5f",
          emissiveInt: 0.75,
        });
        this.addPart(g, this.geo.cone, robe, 0.92, 0.92, 0.92, 0, 0.46, 0);
        this.addPart(
          g,
          this.geo.sphere,
          this.getMat("#120914"),
          0.36,
          0.36,
          0.36,
          0,
          0.98,
          0.04,
        );
        this.addPart(
          g,
          this.geo.cone,
          robe,
          0.64,
          0.48,
          0.64,
          0,
          1.26,
          -0.06,
        );
        for (const s of [-1, 1]) {
          this.addPart(
            g,
            this.geo.sphere,
            eyeGlow("#ff4d6d"),
            0.08,
            0.08,
            0.06,
            s * 0.13,
            1.0,
            0.35,
            false,
          );
        }
        this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#3d2a22"),
          0.05,
          1.15,
          0.05,
          0.46,
          0.6,
          0.15,
        );
        this.addPart(
          g,
          this.geo.octa,
          trim,
          0.16,
          0.22,
          0.16,
          0.46,
          1.22 + Math.sin(t * 4) * 0.05,
          0.15,
          false,
        );
      } else if (e.kind === "turret") {
        const stone = this.getMat(col("#3a3542"), {
          rough: 0.65,
          metal: 0.35,
        });
        const orb = this.getMat("#c77dff", {
          emissive: "#9d4edd",
          emissiveInt: 1.25,
        });
        this.addPart(
          g,
          this.geo.cyl,
          stone,
          rad * 0.85,
          0.32,
          rad * 0.85,
          0,
          0.16,
          0,
        );
        this.addPart(
          g,
          this.geo.box,
          stone,
          rad * 0.9,
          1.35,
          rad * 0.9,
          0,
          0.95,
          0,
        );
        const crystal = this.addPart(
          g,
          this.geo.octa,
          orb,
          0.32,
          0.46,
          0.32,
          0,
          1.92 + Math.sin(t * 3) * 0.1,
          0,
          false,
        );
        crystal.rotation.y = t * 2.2;
      } else if (e.kind === "bomber") {
        const pulse = 1 + Math.sin(t * 9) * 0.08;
        const body = this.getMat(col("#2d1f26"), {
          emissive: "#ff595e",
          emissiveInt: 0.35,
          rough: 0.55,
        });
        this.addPart(
          g,
          this.geo.sphere,
          body,
          rad * pulse,
          rad * pulse,
          rad * pulse,
          0,
          rad * 0.92,
          0,
        );
        this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#6c757d"),
          0.16,
          0.22,
          0.16,
          0,
          rad * 1.85,
          0,
        );
        this.addPart(
          g,
          this.geo.sphere,
          eyeGlow("#ffd166"),
          0.14,
          0.14,
          0.14,
          0,
          rad * 2.08,
          0,
          false,
        );
        for (const s of [-1, 1]) {
          this.addPart(
            g,
            this.geo.sphere,
            eyeGlow("#ff7b00"),
            0.13,
            0.13,
            0.09,
            s * 0.22,
            rad * 1.05,
            rad * 0.86,
            false,
          );
        }
      } else {
        const skin = this.getMat(col("#d68c8f"), { rough: 0.85 });
        const bob = Math.sin(t * 7) * 0.08;
        this.addPart(g, this.geo.cyl, skin, 0.3, 0.46, 0.26, 0, 0.32, 0);
        this.addPart(
          g,
          this.geo.sphere,
          skin,
          0.48,
          0.45,
          0.45,
          0,
          0.88 + bob * 0.3,
          0,
        );
        for (const s of [-1, 1]) {
          this.addPart(
            g,
            this.geo.box,
            skin,
            0.11,
            0.11,
            0.46,
            s * 0.36,
            0.46 + s * bob,
            0.26,
          );
          this.addPart(
            g,
            this.geo.sphere,
            eyeDark,
            0.11,
            0.11,
            0.06,
            s * 0.17,
            0.92,
            0.41,
            false,
          );
        }
        this.addPart(
          g,
          this.geo.sphere,
          eyeDark,
          0.15,
          0.13,
          0.06,
          0,
          0.72,
          0.43,
          false,
        );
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
        const ring = this.addPart(
          g,
          this.geo.ring,
          this.getMat(color, {
            emissive: color,
            emissiveInt: 0.6,
            side: THREE.DoubleSide,
          }),
          0.56,
          0.56,
          1,
          0,
          0.05,
          0,
          false,
        );
        ring.scale.set(0.56, 0.56, 1);
        for (let i = 0; i < 5; i++) {
          const a1 = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
          const a2 = -Math.PI / 2 + (((i + 1) % 5) * 4 * Math.PI) / 5;
          const x1 = Math.cos(a1) * 0.48,
            y1 = Math.sin(a1) * 0.48;
          const x2 = Math.cos(a2) * 0.48,
            y2 = Math.sin(a2) * 0.48;
          const len = Math.hypot(x2 - x1, y2 - y1);
          const bar = this.addPart(
            g,
            this.geo.box,
            mainMat,
            len,
            0.075,
            0.075,
            (x1 + x2) / 2,
            0.05 + (y1 + y2) / 2,
            0,
          );
          bar.rotation.z = Math.atan2(y2 - y1, x2 - x1);
        }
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
          this.geo.ring,
          this.getMat("#f3d5ff", {
            emissive: color,
            side: THREE.DoubleSide,
          }),
          0.56,
          0.56,
          1,
          0,
          0.05,
          0,
          false,
        );
        r1.rotation.x = Math.PI / 3;
        const r2 = this.addPart(
          g,
          this.geo.ring,
          this.getMat("#f3d5ff", {
            emissive: color,
            side: THREE.DoubleSide,
          }),
          0.56,
          0.56,
          1,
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
        const r = this.addPart(
          g,
          this.geo.ring,
          this.getMat(color, { emissive: color, side: THREE.DoubleSide }),
          0.44,
          0.44,
          1,
          0,
          0,
          0,
        );
        r.scale.set(0.46, 0.46, 1);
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
        const ring = this.addPart(
          g,
          this.geo.ring,
          this.getMat(color, { emissive: color, side: THREE.DoubleSide }),
          0.5,
          0.5,
          1,
          0,
          0.04,
          0,
          false,
        );
        ring.scale.set(0.5, 0.5, 1);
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

      const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
      const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;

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
        this.getFloorMat(floorColA, floorColB),
      );
      floor.scale.set(innerW, 0.4, innerH);
      floor.position.set(0, -0.2, 0);
      floor.receiveShadow = true;
      this.roomGroup.add(floor);

      const wallMat = this.getMat(theme.wall, { rough: 0.88 });
      const wallH = 2.6;
      const wallT = 1.4;
      const walls = [
        [
          0,
          wallH / 2,
          -innerH / 2 - wallT / 2,
          innerW + wallT * 2,
          wallH,
          wallT,
        ],
        [
          0,
          wallH / 2,
          innerH / 2 + wallT / 2,
          innerW + wallT * 2,
          wallH,
          wallT,
        ],
        [-innerW / 2 - wallT / 2, wallH / 2, 0, wallT, wallH, innerH],
        [innerW / 2 + wallT / 2, wallH / 2, 0, wallT, wallH, innerH],
      ];
      for (const [wx, wy, wz, sx, sy, sz] of walls) {
        const m = new THREE.Mesh(this.geo.box, wallMat);
        m.scale.set(sx, sy, sz);
        m.position.set(wx, wy, wz);
        m.castShadow = true;
        m.receiveShadow = true;
        this.roomGroup.add(m);
      }

      const doorPos = {
        N: [0, -innerH / 2, 2.2, 2.1, 0.5, 0],
        S: [0, innerH / 2, 2.2, 2.1, 0.5, Math.PI],
        W: [-innerW / 2, 0, 0.5, 2.1, 2.2, Math.PI / 2],
        E: [innerW / 2, 0, 0.5, 2.1, 2.2, -Math.PI / 2],
      };
      for (const dir of ["N", "S", "E", "W"]) {
        const d = room.doors[dir];
        if (!d) continue;
        const [dx, dz, sx, sy, sz, rotY] = doorPos[dir];

        if (d.secret && !d.opened) {
          const crack = new THREE.Mesh(this.geo.plane, this.crackMat);
          crack.scale.set(1.65, 1.65, 1);
          const inset = 0.04;
          crack.position.set(
            dx + (dir === "W" ? inset : dir === "E" ? -inset : 0),
            1.15,
            dz + (dir === "N" ? inset : dir === "S" ? -inset : 0),
          );
          crack.rotation.y = rotY;
          this.roomGroup.add(crack);
          continue;
        }

        let frameCol = "#7f5539";
        if (d.targetType === "treasure") frameCol = "#e9c46a";
        else if (d.targetType === "boss") frameCol = "#b81d1d";
        else if (d.targetType === "shop") frameCol = "#52b788";
        else if (d.targetType === "altar") frameCol = "#ff6b35";
        else if (d.targetType === "crypt") frameCol = "#b5179e";
        else if (d.secret) frameCol = "#c77dff";

        const isNS = dir === "N" || dir === "S";
        const ox = dir === "W" ? -0.1 : dir === "E" ? 0.1 : 0;
        const oz = dir === "N" ? -0.1 : dir === "S" ? 0.1 : 0;
        const px = dx + ox;
        const pz = dz + oz;

        const frameW = isNS ? sx + 0.34 : 0.48;
        const frameD = isNS ? 0.48 : sz + 0.34;
        this.addPart(
          this.roomGroup,
          this.geo.box,
          this.getMat(frameCol, { rough: 0.55 }),
          frameW,
          sy + 0.25,
          frameD,
          px,
          (sy + 0.25) / 2,
          pz,
          false,
        );

        const openW = isNS ? sx * 0.84 : 0.56;
        const openD = isNS ? 0.56 : sz * 0.84;
        this.addPart(
          this.roomGroup,
          this.geo.box,
          this.getMat("#070508", { rough: 1 }),
          openW,
          sy * 0.88,
          openD,
          px,
          sy * 0.44,
          pz,
          false,
        );

        if (inCombat) {
          const barMat = this.getMat("#8d99ae", {
            metal: 0.78,
            rough: 0.28,
            emissive: "#2b2d42",
            emissiveInt: 0.25,
          });
          const insetX = dir === "W" ? 0.34 : dir === "E" ? -0.34 : 0;
          const insetZ = dir === "N" ? 0.34 : dir === "S" ? -0.34 : 0;
          const span = (isNS ? sx : sz) * 0.72;
          for (let i = 0; i < 4; i++) {
            const off = (i / 3 - 0.5) * span;
            this.addPart(
              this.roomGroup,
              this.geo.cyl,
              barMat,
              0.075,
              sy * 0.88,
              0.075,
              px + insetX + (isNS ? off : 0),
              sy * 0.44,
              pz + insetZ + (isNS ? 0 : off),
              false,
            );
          }
          for (const hy of [sy * 0.28, sy * 0.62]) {
            this.addPart(
              this.roomGroup,
              this.geo.box,
              barMat,
              isNS ? span + 0.24 : 0.14,
              0.12,
              isNS ? 0.14 : span + 0.24,
              px + insetX,
              hy,
              pz + insetZ,
              false,
            );
          }
        }

        if (dir === "S") {
          this.addPart(
            this.roomGroup,
            this.geo.box,
            this.getMat(frameCol, { rough: 0.55 }),
            sx + 0.34,
            0.22,
            0.92,
            px,
            wallH + 0.06,
            dz + 0.46,
            false,
          );
          this.addPart(
            this.roomGroup,
            this.geo.box,
            this.getMat(inCombat ? "#8d99ae" : "#070508", {
              metal: inCombat ? 0.75 : 0,
              rough: inCombat ? 0.3 : 1,
            }),
            sx * 0.84,
            0.24,
            0.76,
            px,
            wallH + 0.07,
            dz + 0.36,
            false,
          );
        }
      }

      const rockMat = this.getMat(theme.rock, { rough: 0.92 });
      const rockTopMat = this.getMat(theme.floorA, { rough: 0.95 });
      const pitMat = this.getMat("#060408", { rough: 1 });
      const spikeMat = this.getMat("#ced4da", {
        metal: 0.72,
        rough: 0.28,
      });

      for (const o of room.obstacles) {
        const p3 = this.to3D(o.x + o.w / 2, o.y + o.h / 2, 0);
        const ow = o.w * this.scale;
        const oh = o.h * this.scale;
        if (o.kind === "rock") {
          const rock = this.addPart(
            this.roomGroup,
            this.geo.box,
            rockMat,
            ow,
            0.76,
            oh,
            p3.x,
            0.38,
            p3.z,
            true,
          );
          rock.receiveShadow = true;
          this.addPart(
            this.roomGroup,
            this.geo.box,
            rockTopMat,
            ow * 0.78,
            0.1,
            oh * 0.78,
            p3.x,
            0.79,
            p3.z,
            false,
          );
        } else if (o.kind === "barrel") {
          const bCol = o.hp <= 1 ? "#d62828" : "#8c2620";
          this.addPart(
            this.roomGroup,
            this.geo.cyl,
            this.getMat(bCol, {
              emissive: o.hp <= 1 ? "#ff7b00" : "#590d22",
              emissiveInt: o.hp <= 1 ? 0.9 : 0.25,
              rough: 0.65,
            }),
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
            pitMat,
            ow * 0.96,
            0.1,
            oh * 0.96,
            p3.x,
            0.02,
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
      const targetCamY = 22 * zScale;
      const targetCamZ = 16.5 * zScale + cam3.z * (0.18 / zScale);
      this.camera.position.x +=
        (cam3.x * (0.22 / zScale) - this.camera.position.x) * 0.12;
      this.camera.position.y += (targetCamY - this.camera.position.y) * 0.14;
      this.camera.position.z += (targetCamZ - this.camera.position.z) * 0.12;
      this.camera.lookAt(
        cam3.x * 0.12 + shakeX,
        0,
        cam3.z * 0.12 + 0.6 + shakeZ,
      );
      this.playerLight.position.set(cam3.x, 3.2, cam3.z + 1.2);

      // 1. Герой 1 (Хост)
      if (p.hp > 0 || p.soulHearts > 0 || p.isGhost) {
        const hero = this.buildHero3D(game.charConfig.id, p, t);
        hero.position.x = p3.x;
        hero.position.z = p3.z;
        if (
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

      // 2. Враги и боссы
      for (const e of room.enemies) {
        const jumpVisual = (e.jumpHeight || 0) * 1.45;
        const ep = this.to3D(e.x, e.y, jumpVisual);
        const targetP = game.getTargetPlayer(e.x, e.y);
        const em = this.buildEnemy3D(e, targetP, t);
        em.position.set(ep.x, ep.y, ep.z);
        this.dynamicGroup.add(em);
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

      // 4. Пьедесталы с 3D-моделями предметов
      for (const ped of room.pedestals) {
        const pp = this.to3D(ped.x, ped.y, 0);
        this.addPart(
          this.dynamicGroup,
          this.geo.cyl,
          this.getMat("#6c757d", { rough: 0.85 }),
          0.68,
          0.55,
          0.68,
          pp.x,
          0.28,
          pp.z,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.cyl,
          this.getMat("#495057", { rough: 0.9 }),
          0.78,
          0.12,
          0.78,
          pp.x,
          0.06,
          pp.z,
          false,
        );

        if (!ped.taken) {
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
          const aLbl = this.getLabelSprite("АЛТАРЬ КРОВИ (ВЫБЕРИ 1)", "#ff4d6d", 3.4);
          aLbl.position.set(ap.x, 2.2, ap.z);
          this.dynamicGroup.add(aLbl);
        } else if (alt.kind === "challenge") {
          const ap = this.to3D(alt.x, alt.y, 0);
          const isReady = alt.state === "ready";
          const isDone = alt.state === "done";
          const stCol = isDone ? "#495057" : isReady ? "#ff6b35" : "#ff2a5f";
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
              this.getMat(stCol, { emissive: stCol, emissiveInt: 1.3 }),
              0.36,
              0.56,
              0.36,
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
              this.geo.ring,
              this.getMat("#ff9f1c", {
                emissive: "#ff6b35",
                opacity: 0.55,
                side: THREE.DoubleSide,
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
                this.geo.ring,
                this.getMat("#ffd166", {
                  emissive: "#ffd166",
                  opacity: 0.95,
                  side: THREE.DoubleSide,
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
            const cLbl = this.getLabelSprite("АЛТАРЬ ИСПЫТАНИЯ (ВСТАНЬ В КРУГ)", "#ffd166", 3.8);
            cLbl.position.set(ap.x, 3.05, ap.z);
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
            alt.state === "done" ? "КУЗНИЦА ПОГАСЛА" : "КУЗНИЦА ПЕПЛА (ВЫБЕРИ ДАР)",
            alt.state === "done" ? "#adb5bd" : "#ffd166",
            3.5,
          );
          fLbl.position.set(ap.x, 2.05, ap.z);
          this.dynamicGroup.add(fLbl);

          for (const opt of alt.options || []) {
            const def = FORGE_BLESSINGS.find((b) => b.id === opt.id);
            if (!def) continue;
            const op = this.to3D(opt.x, opt.y, 0);
            const active = alt.state === "ready" && !opt.taken;
            this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              this.getMat(active ? def.color : "#38343a", {
                emissive: active ? def.color : null,
                emissiveInt: active ? 0.7 : 0,
                rough: 0.55,
              }),
              1.05,
              0.16,
              1.05,
              op.x,
              0.08,
              op.z,
              false,
            );
            if (active) {
              const crystal = this.addPart(
                this.dynamicGroup,
                this.geo.octa,
                this.getMat(def.color, { emissive: def.color, emissiveInt: 1.2 }),
                0.34,
                0.52,
                0.34,
                op.x,
                1.05 + Math.sin(t * 2.5 + opt.x) * 0.14,
                op.z,
                false,
              );
              crystal.rotation.y = t * 1.6;
              const oLbl = this.getLabelSprite(def.short, def.color, 2.3);
              oLbl.position.set(op.x, 1.95, op.z);
              this.dynamicGroup.add(oLbl);
            }
          }
        }
      }

      // 6. Люк вниз и порталы к финальным боссам
      if (room.trapdoor) {
        const tp = this.to3D(room.trapdoor.x, room.trapdoor.y, 0);
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat("#6c584c"),
          1.75,
          0.14,
          1.75,
          tp.x,
          0.07,
          tp.z,
          false,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat("#080608"),
          1.35,
          0.16,
          1.35,
          tp.x,
          0.08,
          tp.z,
          false,
        );
        const lbl = this.getLabelSprite("ЛЮК ВНИЗ", "#ffd166", 2.4);
        lbl.position.set(tp.x, 1.15, tp.z);
        this.dynamicGroup.add(lbl);
      }

      for (const pt of room.endingPortals) {
        const end = ENDINGS[pt.endingId];
        const pp = this.to3D(pt.x, pt.y, 0);
        this.addPart(
          this.dynamicGroup,
          this.geo.cyl,
          this.getMat(end.portalColor, {
            emissive: end.portalColor,
            emissiveInt: 0.95,
            opacity: 0.72,
          }),
          1.0,
          2.2,
          1.0,
          pp.x,
          1.1,
          pp.z,
          false,
        );
        const lbl = this.getLabelSprite(end.portalLabel, "#fff8e8", 3.0);
        lbl.position.set(pp.x, 2.55, pp.z);
        this.dynamicGroup.add(lbl);
      }

      // 7. Слёзы, снаряды врагов, бомбы, Brimstone и ударные волны
      for (const tr of game.tears) {
        const tp = this.to3D(tr.x, tr.y, 0);
        const rad = tr.r * this.scale;
        const trOwner = game.getPlayerBySlot(tr.ownerSlot) || p;
        const ownerTearCol = trOwner.explosive
          ? "#80b918"
          : trOwner.poison
            ? "#70e000"
            : trOwner.pyro
              ? "#ff7b00"
              : trOwner.skadi
                ? "#72efdd"
                : trOwner.homing
                  ? "#c77dff"
                  : "#74c7ff";
        const c = tr.isGhostTear
          ? "#bde0fe"
          : tr.isSoulSpear
            ? "#90e0ef"
            : ownerTearCol;
        this.addPart(
          this.dynamicGroup,
          tr.isSoulSpear ? this.geo.octa : this.geo.sphere,
          this.getMat(c, {
            unlit: true,
            opacity: tr.isGhostTear ? 0.55 : 1,
          }),
          rad,
          rad,
          rad * (tr.isSoulSpear ? 1.8 : 1),
          tp.x,
          0.82,
          tp.z,
          false,
        );
      }

      for (const s of game.enemyShots) {
        const sp = this.to3D(s.x, s.y, 0);
        const rad = s.r * this.scale;
        this.addPart(
          this.dynamicGroup,
          this.geo.sphere,
          this.getMat(s.color, { unlit: true }),
          rad,
          rad,
          rad,
          sp.x,
          0.82,
          sp.z,
          false,
        );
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

      // 8. 3D-частицы (кровь, искры, взрывы)
      for (const pt of game.particles) {
        const pp = this.to3D(pt.x, pt.y, 0);
        const rad = pt.r * this.scale * 0.85;
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat(pt.color, {
            unlit: true,
            opacity: clamp(pt.life / pt.maxLife, 0, 1),
          }),
          rad,
          rad,
          rad,
          pp.x,
          0.55,
          pp.z,
          false,
        );
      }

      this._usedGroups = Math.max(this._usedGroups, this._groupPoolIdx);
      this._usedMeshes = Math.max(this._usedMeshes, this._meshPoolIdx);
      this._usedSprites = Math.max(this._usedSprites, this._spritePoolIdx);
      this._usePool = false;

      this.renderer.render(this.scene, this.camera);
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
      this.bannerTimer = 0;
      this.tears = [];
      this.beams = [];
      this.enemyShots = [];
      this.bombs = [];
      this.particles = [];
      this.lightningArcs = [];
      this.shockwaves = [];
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
        ?.classList.toggle("hidden", this.netRole === "client");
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
      const kit = c.kit || ["shiva", "soulspear", "meteor"];
      const startSlots = kit.slice(0, 3).map((id) => ({
        id,
        level: id === c.startAbility ? 1 : 0,
        cd: 0,
      }));
      this.player = {
        slot: 0,
        alive: true,
        ownedItems: this.ownedItems,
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
        homing: false,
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
        poison: false,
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
        nextLevelSouls: 65,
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
          this.ownedItems.add(it.id);
        }
      }
    }

    createRemotePlayer(slot, charId) {
      const c =
        CHARACTERS.find((ch) => ch.id === charId) || CHARACTERS[1];
      const kit = c.kit || ["bkb", "shiva", "meteor"];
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
        homing: false,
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
        poison: false,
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
          rpObj.ownedItems.add(it.id);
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
        if (rp.invuln > 0) rp.invuln -= dt;
        if (rp.rollCd > 0) rp.rollCd -= dt;
        if (rp.counterTimer > 0) rp.counterTimer = Math.max(0, rp.counterTimer - dt);
        if (rp.dodgeProcCd > 0) rp.dodgeProcCd = Math.max(0, rp.dodgeProcCd - dt);
        if (rp.bkbTimer > 0) rp.bkbTimer -= dt;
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

        const wantRoll = inp.roll;
        if (inp.roll) inp.roll = false;
        if (
          !rp.isGhost &&
          wantRoll &&
          rp.rollTimer <= 0 &&
          rp.rollCd <= 0 &&
          rp.stamina >= 28
        ) {
          let dx = inp.mx,
            dy = inp.my;
          if (dx === 0 && dy === 0) {
            dx = rp.faceX;
            dy = rp.faceY;
          }
          const len = Math.hypot(dx, dy) || 1;
          rp.rollDx = dx / len;
          rp.rollDy = dy / len;
          rp.rollTimer = 0.28;
          rp.rollCd = 0.45;
          rp.invuln = Math.max(rp.invuln, 0.34);
          rp.stamina -= 28;
          sfx.roll();
          this.spawnParticles(rp.x, rp.y, "#d8c3a5", 8, 90);
        }

        if (rp.rollTimer > 0) {
          rp.rollTimer -= dt;
          rp.vx = rp.rollDx * rp.speed * 2.15;
          rp.vy = rp.rollDy * rp.speed * 2.15;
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

        if (rp.isGhost) {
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
          const chargeTime = Math.max(0.3, 0.52 / (rp.fireRate / 2.6));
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
                rp.synergies && rp.synergies.has("leviathan") ? 1.4 : 1;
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
          rp.shootCd = 1 / (rp.fireRate * comboFrR);
          const baseA = Math.atan2(dy, dx);
          const angles = getShotAngles(rp.multiShot);
          const sizeMult =
            rp.synergies && rp.synergies.has("leviathan") ? 1.4 : 1;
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
              life: 0.95,
              maxLife: 0.95,
              bounces: rp.bouncing ? 2 : 0,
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
        if (rp.synergies && rp.synergies.has("bastion")) {
          this.triggerFrostNova(rp, this.currentRoom);
        }
        return;
      }
      if (rp.evasion > 0 && Math.random() < rp.evasion) {
        this.addFloatText(rp.x, rp.y - 24, "УКЛОНЕНИЕ!", "#80ed99");
        rp.invuln = 0.4;
        return;
      }
      rp.invuln = 1.0;
      this.roomDamageTaken = true;
      this.combo = 0;
      this.comboTimer = 0;
      sfx.hurt();
      this.spawnParticles(rp.x, rp.y, "#e63946", 12, 130);
      if (rp.frostNovaOnHit) {
        this.triggerFrostNova(rp, this.currentRoom);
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
            "AEGIS OF THE IMMORTAL",
            `Игрок ${rp.slot + 1} восстал из мёртвых!`,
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
            `${rp.ownedItems ? rp.ownedItems.size : 0}:${rp.usableItem ? rp.usableItem.id : ""}`,
        )
        .join(",");
      const pUsable = this.player.usableItem ? this.player.usableItem.id : "";
      const altSig = room.altar ? `${room.altar.kind}:${room.altar.state}` : "0";
      const spSig = `${this.player.skillPoints || 0}:${this.remotePlayers.map((rp) => rp.skillPoints || 0).join(",")}`;
      return `${this.floorIndex}|${this.currentRoomKey}|${room.obstacles.length}|${doorsSig}|${visCount}|${this.secretsFound}|${pedSig}|${rerollSig}|${altSig}|${room.trapdoor ? 1 : 0}|${room.endingPortals.length}|${this.ownedItems.size}|${pUsable}|${rpItems}|${spSig}`;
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
          if (e.shootTimer < 0.45) eo.shootTimer = r1(e.shootTimer);
          if (e.dashTimer > 0) eo.dashTimer = r1(e.dashTimer);
          if (e.slamWindup > 0) eo.slamWindup = r1(e.slamWindup);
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
          counterTimer: r1(p.counterTimer),
          invuln: r1(p.invuln),
          rollTimer: r1(p.rollTimer),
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
            counterTimer: r1(rp.counterTimer),
            ddTimer: r1(rp.ddTimer),
            hasteTimer: r1(rp.hasteTimer),
            regenTimer: r1(rp.regenTimer),
            abilities: (rp.abilities || [null, null, null]).map((ab) =>
              ab ? { id: ab.id, level: ab.level, cd: r1(ab.cd) } : null,
            ),
            invuln: r1(rp.invuln),
            rollTimer: r1(rp.rollTimer),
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
            usableItemId: rp.usableItem ? rp.usableItem.id : null,
            alive: rp.alive,
          };
          if (includeStatic) {
            ro.ownedItems = Array.from(rp.ownedItems || []);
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

          if (rp.rollTimer <= 0) {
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
    }

    spawnParticles(x, y, color, count = 8, speed = 120) {
      const MAX_PARTICLES = 100;
      const roomLeft = MAX_PARTICLES - this.particles.length;
      if (roomLeft < count) {
        const drop = Math.min(this.particles.length, count - roomLeft);
        if (drop > 0) this.particles.splice(0, drop);
      }
      const n = Math.min(count, 24);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = Math.random() * speed;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: randRange(2.2, 5.2),
          color,
          life: randRange(0.22, 0.55),
          maxLife: 0.55,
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
        actor.damage += 1.0;
        actor.soulHearts += 2;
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
        p.nextLevelSouls = Math.round(p.nextLevelSouls * 1.6 + 20);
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
        net.queueRoll();
        return;
      }
      if (this.player.isGhost) return;
      const p = this.player;
      if (p.rollTimer > 0 || p.rollCd > 0 || p.stamina < 28) return;
      let { mx: dx, my: dy } = getMoveInput();
      if (dx === 0 && dy === 0) {
        dx = p.faceX;
        dy = p.faceY;
      }
      const len = Math.hypot(dx, dy) || 1;
      p.rollDx = dx / len;
      p.rollDy = dy / len;
      p.rollTimer = 0.28;
      p.rollCd = 0.45;
      p.invuln = Math.max(p.invuln, 0.34);
      p.stamina -= 28;
      sfx.roll();
      this.spawnParticles(p.x, p.y, "#d8c3a5", 8, 90);
    }

    tryEstus() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || me.estus <= 0) return;
        if (me.maxHp > 0 && me.hp >= me.maxHp) return;
        net.sendAction("estus");
        sfx.estus();
        return;
      }
      this.tryEstusFor(this.player);
    }

    tryEstusFor(actor) {
      if (!actor || !actor.alive || actor.isGhost || actor.estus <= 0)
        return;
      if (actor.maxHp > 0 && actor.hp >= actor.maxHp) return;
      actor.estus--;
      if (actor.maxHp > 0) actor.hp = Math.min(actor.maxHp, actor.hp + 4);
      else actor.soulHearts += 2;
      sfx.estus();
      this.spawnParticles(actor.x, actor.y, "#ffb703", 18, 130);
      this.addFloatText(actor.x, actor.y - 24, "+ЭСТУС", "#ffd166");
    }

    placeBomb() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || this.player.bombs <= 0) return;
        net.sendAction("bomb");
        sfx.hit();
        return;
      }
      this.placeBombFor(this.player);
    }

    placeBombFor(actor) {
      if (!actor || !actor.alive || actor.isGhost) return;
      if (this.player.bombs <= 0) return;
      this.player.bombs--;
      this.bombs.push({ x: actor.x, y: actor.y, fuse: 1.55 });
      sfx.hit();
    }

    castAbilitySlot(slotIdx) {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost) return;
        const slot = (me.abilities || [])[slotIdx];
        if (!slot || slot.level <= 0 || slot.cd > 0) return;
        const def = ABILITIES_DB[slot.id];
        if (!def || me.mana < def.mana) return;
        net.sendAction("cast", slotIdx);
        return;
      }
      this.castAbilityFor(this.player, slotIdx);
    }

    castAbilityFor(actor, slotIdx) {
      if (!actor || actor.isGhost || actor.alive === false) return;
      const slot = (actor.abilities || [])[slotIdx];
      if (!slot || slot.level <= 0 || slot.cd > 0) return;
      const def = ABILITIES_DB[slot.id];
      if (!def || actor.mana < def.mana) return;

      const ddMult = actor.ddTimer > 0 ? 2 : 1;
      const lvl = slot.level;
      const room = this.currentRoom;
      let casted = false;

      if (slot.id === "bkb") {
        actor.bkbTimer = 4.2 + (lvl - 1) * 1.4;
        actor.bkbSpeedBonus = lvl === 1 ? 1.0 : lvl === 2 ? 1.2 : 1.32;
        sfx.bkb();
        this.spawnParticles(actor.x, actor.y, "#ffd166", 24, 170);
        this.addFloatText(
          actor.x,
          actor.y - 26,
          `BKB Ур.${lvl}!`,
          "#ffd166",
        );
        if (lvl >= 3) {
          this.shockwaves.push({
            x: actor.x,
            y: actor.y,
            r: 16,
            maxR: 150,
            color: "#ffd166",
            life: 0.3,
            maxLife: 0.3,
          });
          for (const e of room.enemies) {
            const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
            if (d < 150) {
              e.vx += ((e.x - actor.x) / d) * 280;
              e.vy += ((e.y - actor.y) / d) * 280;
            }
          }
        }
        casted = true;
      } else if (slot.id === "finger") {
        if (room.enemies.length === 0) return;
        let nearest = null,
          bestD = Infinity;
        for (const e of room.enemies) {
          if (e.jumpHeight > 25) continue;
          const d = Math.hypot(e.x - actor.x, e.y - actor.y);
          if (d < bestD) {
            bestD = d;
            nearest = e;
          }
        }
        if (!nearest) return;
        const mult = lvl === 1 ? 1.0 : lvl === 2 ? 1.45 : 1.9;
        const dmg = (26 + actor.damage * 4.5) * mult * ddMult;
        const tx = nearest.x,
          ty = nearest.y;
        this.damageEnemy(nearest, dmg, "#ff2a5f", true);
        this.lightningArcs.push({
          x1: actor.x,
          y1: actor.y,
          x2: tx,
          y2: ty,
          color: "#ff2a5f",
          width: 5 + lvl,
          life: 0.35,
        });
        if (lvl >= 2) {
          const aoeR = lvl === 2 ? 95 : 145;
          this.shockwaves.push({
            x: tx,
            y: ty,
            r: 10,
            maxR: aoeR,
            color: "#ff2a5f",
            life: 0.3,
            maxLife: 0.3,
          });
          for (let i = room.enemies.length - 1; i >= 0; i--) {
            const other = room.enemies[i];
            if (
              other &&
              other !== nearest &&
              Math.hypot(other.x - tx, other.y - ty) < aoeR + other.r
            ) {
              this.damageEnemy(other, dmg * 0.65, "#ff2a5f", false);
            }
          }
        }
        this.shake(8 + lvl * 2, 0.24);
        sfx.finger();
        casted = true;
      } else if (slot.id === "shiva") {
        const rad = 195 + (lvl - 1) * 70;
        const dmg =
          (16 + actor.damage * 2.2) * (1 + (lvl - 1) * 0.5) * ddMult;
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 15,
          maxR: rad,
          color: "#72efdd",
          life: 0.42,
          maxLife: 0.42,
        });
        sfx.bkb();
        this.shake(6, 0.18);
        for (let i = this.enemyShots.length - 1; i >= 0; i--) {
          const s = this.enemyShots[i];
          if (Math.hypot(s.x - actor.x, s.y - actor.y) < rad) {
            this.spawnParticles(s.x, s.y, "#72efdd", 4, 70);
            this.enemyShots.splice(i, 1);
          }
        }
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < rad + e.r) {
            e.slowTimer = 3.2 + lvl * 0.8;
            if (lvl >= 3) e.armorBroken = true;
            this.damageEnemy(e, dmg, "#72efdd", false);
          }
        }
        casted = true;
      } else if (slot.id === "meteor") {
        if (room.enemies.length === 0) return;
        let nearest = room.enemies[0],
          bestD = Infinity;
        for (const e of room.enemies) {
          const d = Math.hypot(e.x - actor.x, e.y - actor.y);
          if (d < bestD) {
            bestD = d;
            nearest = e;
          }
        }
        const tx = nearest.x,
          ty = nearest.y;
        const rad = 105 + (lvl - 1) * 35;
        const dmg =
          (24 + actor.damage * 3.8) * (1 + (lvl - 1) * 0.45) * ddMult;
        this.shockwaves.push({
          x: tx,
          y: ty,
          r: 12,
          maxR: rad,
          color: "#ff7b00",
          life: 0.38,
          maxLife: 0.38,
        });
        this.spawnParticles(tx, ty, "#ff7b00", 26, 200);
        this.spawnParticles(tx, ty, "#ffe066", 14, 140);
        this.shake(10, 0.25);
        sfx.bombExplode();
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
            e.burnTimer = 3.5 + lvl;
            this.damageEnemy(e, dmg, "#ff7b00", lvl >= 3);
          }
        }
        casted = true;
      } else if (slot.id === "soulspear") {
        const baseA = Math.atan2(actor.faceY, actor.faceX);
        const angles =
          lvl === 1
            ? [0]
            : lvl === 2
              ? [-0.22, 0, 0.22]
              : [-0.36, -0.18, 0, 0.18, 0.36];
        for (const off of angles) {
          const a = baseA + off;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 16,
            y: actor.y + Math.sin(a) * 16,
            vx: Math.cos(a) * 620,
            vy: Math.sin(a) * 620,
            r: 10,
            life: 1.4,
            bounces: 0,
            hitSet: new Set(),
            isSoulSpear: true,
            spearHoming: lvl >= 3,
            bonusDmg: (12 + actor.damage * 2.1) * (1 + (lvl - 1) * 0.25),
          });
        }
        casted = true;
      }

      if (casted) {
        actor.mana -= def.mana;
        const lvlCdFactor = 1 - (lvl - 1) * 0.14;
        slot.cd = def.cd * lvlCdFactor * (actor.cdMult || 1);
      }
    }

    usePocketItem() {
      if (this.netRole === "client") {
        const me = this.getLocalPlayer();
        if (!me || me.isGhost || !me.usableItem) return;
        net.sendAction("usable");
        sfx.item();
        return;
      }
      this.usePocketItemFor(this.player);
    }

    usePocketItemFor(actor) {
      if (!actor || actor.alive === false || actor.isGhost) return;
      if (!actor.usableItem) return;
      const u = actor.usableItem;
      const room = this.currentRoom;
      actor.usableItem = null;

      if (u.id === "refresher") {
        for (const ab of actor.abilities || []) if (ab) ab.cd = 0;
        actor.mana = Math.min(actor.maxMana, actor.mana + actor.maxMana * 0.6);
        sfx.item();
        this.spawnParticles(actor.x, actor.y, "#80ed99", 24, 170);
        this.addFloatText(actor.x, actor.y - 26, "REFRESHER!", "#80ed99");
      } else if (u.id === "tome") {
        this.gainSouls(this.player.nextLevelSouls);
      } else if (u.id === "salve") {
        if (actor.maxHp > 0) actor.hp = Math.min(actor.maxHp, actor.hp + 4);
        else actor.soulHearts += 4;
        actor.estus = Math.min(actor.maxEstus, actor.estus + 1);
        sfx.estus();
        this.spawnParticles(actor.x, actor.y, "#80ed99", 20, 150);
        this.addFloatText(actor.x, actor.y - 26, "+ЗДОРОВЬЕ И ЭСТУС", "#80ed99");
      } else if (u.id === "midas") {
        const nonBoss = room.enemies.filter((e) => !e.isBoss);
        if (nonBoss.length > 0) {
          const target = nonBoss[0];
          this.spawnParticles(target.x, target.y, "#ffd166", 24, 170);
          this.damageEnemy(target, 9999, "#ffd166", true);
          this.player.coins += 8;
          this.gainSouls(35);
          sfx.coin();
          this.addFloatText(
            actor.x,
            actor.y - 26,
            "MIDAS! +8$ +35 ДУШ",
            "#ffd166",
          );
        } else {
          this.player.coins += 6;
          sfx.coin();
          this.addFloatText(actor.x, actor.y - 26, "MIDAS! +6$", "#ffd166");
        }
      } else if (u.id === "chaos") {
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
        this.addFloatText(actor.x, actor.y - 26, "ВОЛНА ХАОСА!", "#c77dff");
      } else if (u.id === "aegis_pot") {
        actor.invuln = Math.max(actor.invuln, 6.0);
        actor.hasteTimer = Math.max(actor.hasteTimer, 6.0);
        sfx.bkb();
        this.spawnParticles(actor.x, actor.y, "#4cc9f0", 22, 160);
        this.addFloatText(actor.x, actor.y - 26, "НЕУЯЗВИМОСТЬ 6с!", "#4cc9f0");
      } else if (u.id === "time_freeze") {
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
        this.addFloatText(actor.x, actor.y - 26, "ХРОНОС: 4с!", "#90e0ef");
      } else if (u.id === "blood_chalice") {
        actor.soulHearts += 2;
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
      populateShopRoom(room, this);
      sfx.item();
      this.spawnParticles(rm.x, rm.y, "#ffd166", 18, 140);
      this.addFloatText(rm.x, rm.y - 20, "ТОВАРЫ ОБНОВЛЕНЫ!", "#ffd166");
      this.updateHUD();
    }

    // --- ОБНОВЛЕНИЕ ---
    update(dt) {
      if (this.netRole === "client") {
        if (this.bannerTimer > 0) {
          this.bannerTimer -= dt;
          if (this.bannerTimer <= 0)
            document.getElementById("banner").classList.remove("show");
        }
        for (let i = this.particles.length - 1; i >= 0; i--) {
          const pt = this.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= Math.pow(0.1, dt);
          pt.vy *= Math.pow(0.1, dt);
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
      if (p.invuln > 0) p.invuln -= dt;
      if (p.rollCd > 0) p.rollCd -= dt;
      if (p.counterTimer > 0) p.counterTimer = Math.max(0, p.counterTimer - dt);
      if (p.dodgeProcCd > 0) p.dodgeProcCd = Math.max(0, p.dodgeProcCd - dt);
      if (p.bkbTimer > 0) p.bkbTimer -= dt;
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

      if (p.rollTimer > 0) {
        p.rollTimer -= dt;
        p.vx = p.rollDx * p.speed * 2.15;
        p.vy = p.rollDy * p.speed * 2.15;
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

      // Стрельба слезами или зарядка Brimstone
      const { sx, sy } = getShootInput();
      if (sx !== 0 || sy !== 0) {
        const slen = Math.hypot(sx, sy);
        p.faceX = sx / slen;
        p.faceY = sy / slen;
      }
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
            (p.brimstone === "short" ? 0.52 : 0.68) / (p.fireRate / 2.6),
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
      } else if ((sx !== 0 || sy !== 0) && p.shootCd <= 0) {
        const slen = Math.hypot(sx, sy);
        const dx = sx / slen,
          dy = sy / slen;
        p.faceX = dx;
        p.faceY = dy;
        const cTierPf = this.getComboTier();
        const comboFrP = cTierPf === 3 ? 1.26 : cTierPf === 2 ? 1.18 : cTierPf === 1 ? 1.1 : 1;
        p.shootCd = (1 / (p.fireRate * comboFrP)) * (p.hasteTimer > 0 ? 0.8 : 1);
        const baseA = Math.atan2(dy, dx);
        const angles = getShotAngles(p.multiShot);
        const sizeMult =
          p.synergies && p.synergies.has("leviathan") ? 1.4 : 1;
        for (const off of angles) {
          const a = baseA + off;
          this.tears.push({
            x: p.x + Math.cos(a) * 14,
            y: p.y + Math.sin(a) * 14,
            vx: Math.cos(a) * p.tearSpeed + p.vx * 0.28,
            vy: Math.sin(a) * p.tearSpeed + p.vy * 0.28,
            r: p.tearSize * sizeMult,
            baseR: p.tearSize * sizeMult,
            life: 0.95,
            maxLife: 0.95,
            bounces: p.bouncing ? 2 : 0,
            hitSet: new Set(),
          });
        }
        sfx.tear();
      }

      this.updateOrbitals(dt, room);
      this.updateTears(dt, room);
      this.updateBeams(dt, room);
      this.updateEnemyShots(dt, room);
      this.updateBombs(dt, room);
      this.updateEnemies(dt, room);
      this.updatePickupsAndPortals(dt, room);
      this.checkDoors(room);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.1, dt);
        pt.vy *= Math.pow(0.1, dt);
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
        this.lightningArcs[i].life -= dt;
        if (this.lightningArcs[i].life <= 0)
          this.lightningArcs.splice(i, 1);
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
        dmg += 2.8;
      }
      if (actor.synergies) {
        if (actor.synergies.has("bullet_hose")) dmg *= 1.35;
        if (actor.synergies.has("leviathan")) dmg *= 1.25;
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
        owner.synergies && owner.synergies.has("cluster_bomb");
      const rad = hasCluster ? 105 : 80;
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
        p.synergies && p.synergies.has("leviathan") ? 1.4 : 1;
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
          const reflAngle =
            end.hitWall === "X" ? Math.PI - angle : -angle;
          const end2 = this.getBeamEnd(
            end.x + Math.cos(reflAngle) * 4,
            end.y + Math.sin(reflAngle) * 4,
            reflAngle,
            (maxLen - end.dist) * 0.72,
          );
          pts.push({ x: end2.x, y: end2.y });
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
          owner.synergies && owner.synergies.has("ricochet_laser");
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
            owner.synergies && owner.synergies.has("crimson_reaper")
              ? 3.2
              : 2.5;
          const comboTierB = this.getComboTier();
          const comboCritB = comboTierB === 3 ? 0.14 : comboTierB === 2 ? 0.06 : 0;
          // Луч Brimstone также подрывает бочки Пепла (безопасный обход через снимок)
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

        t.x += t.vx * dt;
        t.y += t.vy * dt;

        let dead = t.life <= 0;
        let hitEnemyObj = null;
        if (t.x - t.r < WALL_X || t.x + t.r > CANVAS_W - WALL_X) {
          if (t.bounces > 0 && !t.isSoulSpear) {
            t.vx *= -1;
            t.bounces--;
            t.x = clamp(t.x, WALL_X + t.r, CANVAS_W - WALL_X - t.r);
          } else dead = true;
        }
        if (t.y - t.r < WALL_Y || t.y + t.r > CANVAS_H - WALL_Y) {
          if (t.bounces > 0 && !t.isSoulSpear) {
            t.vy *= -1;
            t.bounces--;
            t.y = clamp(t.y, WALL_Y + t.r, CANVAS_H - WALL_Y - t.r);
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
              } else dead = true;
              break;
            }
          }
        }

        if (!dead) {
          const ddMult = shooter.ddTimer > 0 ? 2 : 1;
          const effDmg = this.getEffectiveDamage(shooter);
          const critMult =
            shooter.synergies && shooter.synergies.has("crimson_reaper")
              ? 3.2
              : 2.5;
          for (let j = room.enemies.length - 1; j >= 0; j--) {
            const e = room.enemies[j];
            if (!e || t.hitSet.has(e) || e.jumpHeight > 22) continue;
            if (Math.hypot(e.x - t.x, e.y - t.y) < e.r + t.r) {
              t.hitSet.add(e);
              hitEnemyObj = e;
              let dmg =
                (t.isSoulSpear ? t.bonusDmg : effDmg) *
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
              } else if (Math.random() < shooter.critChance + comboCritT) {
                dmg *= critMult;
                isCrit = true;
              }
              if (shooter.desolator) e.armorBroken = true;
              if (e.armorBroken) dmg *= 1.3;
              if (shooter.skadi) e.slowTimer = 2.6;
              if (shooter.pyro) e.burnTimer = 3.0;
              if (shooter.poison) e.poisonTimer = 4.0;
              this.damageEnemy(
                e,
                dmg,
                t.isSoulSpear ? "#90e0ef" : isCrit ? "#ffbe0b" : "#fff",
                isCrit,
              );

              if (!e.immobile) {
                const klen = Math.hypot(t.vx, t.vy) || 1;
                const kb = e.isBoss ? 18 : 65;
                e.vx += (t.vx / klen) * kb;
                e.vy += (t.vy / klen) * kb;
              }

              this.triggerThermalShock(e, shooter, effDmg, room);
              this.triggerChainLightning(e, shooter, effDmg, room, false);

              if (!shooter.piercing && !t.isSoulSpear) {
                dead = true;
                break;
              }
            }
          }
        }

        if (dead) {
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

    damageEnemy(e, dmg, color = "#fff", isCrit = false) {
      if (!e || e.hp <= 0) return;
      if (e.champion === "armored" && !e.armorBroken && !isCrit) {
        dmg *= 0.75;
      }
      e.hp -= dmg;
      e.hitFlash = 0.1;
      if (isCrit) {
        sfx.crit();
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
      this.spawnParticles(
        e.x,
        e.y,
        e.isBoss ? "#ffd166" : "#c1121f",
        e.isBoss ? 36 : 14,
        e.isBoss ? 220 : 120,
      );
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
        if (pl.vampCounter >= 8) {
          pl.vampCounter = 0;
          if (pl.maxHp > 0 && pl.hp < pl.maxHp) pl.hp++;
          else pl.soulHearts++;
          this.addFloatText(pl.x, pl.y - 24, "+ВАМПИРИЗМ", "#ff4d6d");
        }
      }

      trialsProfile.totalKills = (trialsProfile.totalKills || 0) + 1;
      if (trialsProfile.totalKills >= 150) {
        unlockFeat("slayer_150", this.runUnlocks);
      }
      const coinChance =
        0.28 +
        this.player.coinBonus +
        (this.floorModId === "gold_rush" ? 0.22 : 0);
      if (!e.isBoss && Math.random() < coinChance) {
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
          const reward = pickRandomItem(this);
          room.pedestals.push({
            x: CANVAS_W / 2 - 90,
            y: CANVAS_H / 2 + 10,
            item: reward,
            price: 0,
            taken: false,
          });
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
            this.player.coins += 3;
            this.gainSouls(30);
            addSafePickup(room, { kind: "soul_heart", x: CANVAS_W / 2, y: CANVAS_H / 2 - 58 });
            this.addFloatText(CANVAS_W / 2, CANVAS_H / 2 - 80, "БЕЗУПРЕЧНЫЙ БОСС! +3$ +ДУША", "#72efdd");
          }

          if (this.floorIndex >= FLOOR_THEMES.length - 1) {
            const secretUnlocked =
              this.secretsFound > 0 ||
              this.ownedItems.size >= 6 ||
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
          const reward = pickRandomItem(this);
          room.pedestals.push({
            x: CANVAS_W / 2 - 60,
            y: CANVAS_H / 2 + 10,
            item: reward,
            price: 0,
            taken: false,
          });
          addSafePickup(room, {
            kind: "chest_gold",
            x: CANVAS_W / 2 + 75,
            y: CANVAS_H / 2 + 12,
          });
          this.showBanner(
            "СКЛЕП ЭЛИТЫ ЗАЧИЩЕН!",
            "Трофей: редкий артефакт и золотой сундук",
            "#e879f9",
          );
        } else if (room.altar && room.altar.kind === "challenge" && room.altar.state === "active") {
          room.altar.state = "done";
          this.shake(9, 0.28);
          sfx.item();
          const reward = pickRandomItem(this);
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
            kind: "chest_gold",
            x: CANVAS_W / 2 + 95,
            y: CANVAS_H / 2 + 28,
          });
          this.showBanner(
            "ИСПЫТАНИЕ ПРОЙДЕНО!",
            "Алтарь одарил тебя артефактом и золотым сундуком",
            "#ffd166",
          );
        } else {
          const flawless = !this.roomDamageTaken;
          const cx = CANVAS_W / 2,
            cy = CANVAS_H / 2;
          if (this.floorModId === "blood_moon") {
            this.player.coins += 1;
          }
          if (flawless) {
            this.player.coins += 2;
            this.gainSouls(15);
            this.addFloatText(this.player.x, this.player.y - 34, "БЕЗУПРЕЧНО! +2$ +15 ДУШ", "#72efdd");
          }
          const chestBoost = this.floorModId === "champion_call" ? 0.12 : 0;
          const roll = Math.random();
          if (roll < (flawless ? 0.2 : 0.1) + chestBoost * 0.5) {
            addSafePickup(room, { kind: "chest_gold", x: cx, y: cy });
          } else if (roll < (flawless ? 0.44 : 0.32)) {
            addSafePickup(room, { kind: "chest_wood", x: cx, y: cy });
          } else if (roll < 0.56) {
            addSafePickup(room, { kind: "coin", x: cx, y: cy });
          } else if (roll < 0.72) {
            addSafePickup(room, { kind: "heart", x: cx, y: cy });
          } else if (roll < 0.82) {
            addSafePickup(room, { kind: "bomb", x: cx, y: cy });
          } else if (roll < 0.9) {
            addSafePickup(room, { kind: "soul_heart", x: cx, y: cy });
          } else {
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
      const floorSpd = 1 + Math.min(0.42, this.floorIndex * 0.08);
      const effDt = dt * slowFactor * floorSpd;
      const snap = this.enemyShots.slice();
      for (let i = snap.length - 1; i >= 0; i--) {
        const s = snap[i];
        if (!s || !this.enemyShots.includes(s)) continue;
        s.life -= dt;
        if (s.homing) {
          const ht = this.getTargetPlayer(s.x, s.y);
          const dx = ht.x - s.x,
            dy = ht.y - s.y;
          const d = Math.hypot(dx, dy) || 1;
          s.vx += (dx / d) * 260 * effDt;
          s.vy += (dy / d) * 260 * effDt;
        }
        s.x += s.vx * effDt;
        s.y += s.vy * effDt;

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
                if (pl.slot === 0)
                  this.hurtPlayer(1, "Сражён вражеским снарядом");
                else this.hurtRemotePlayer(pl, 1);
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
          if (pl.rollTimer > 0 || a.bossStyle === "ancient") continue;
          const dx = a.x - pl.x;
          const dy = a.y - pl.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minDist = a.r + pl.r;
          if (dist < minDist) {
            if (this.roomGraceTimer <= 0) {
              if (pl.slot === 0)
                this.hurtPlayer(1, `Повержен врагом: ${a.name || a.kind}`);
              else this.hurtRemotePlayer(pl, 1);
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

    updateBossAI(b, dt, dx, dy, dist, slowMult, room, smart, target) {
      const p = target || this.player;

      // Переход в Фазу II (Ярость) при <50% HP
      const p2Thresh =
        this.activePacts && this.activePacts.has("titan") ? 0.65 : 0.5;
      if (!b.phase2 && b.hp <= b.maxHp * p2Thresh) {
        b.phase2 = true;
        b.speed *= 1.22;
        this.shake(12, 0.35);
        sfx.bkb();
        this.shockwaves.push({
          x: b.x,
          y: b.y,
          r: 16,
          maxR: 220,
          color: "#ff4d6d",
          life: 0.4,
          maxLife: 0.4,
        });
        this.spawnParticles(b.x, b.y, "#ff4d6d", 28, 200);
        this.addFloatText(
          b.x,
          b.y - b.r - 12,
          "ФАЗА II: ЯРОСТЬ!",
          "#ff4d6d",
        );
        for (let k = 0; k < 14; k++) {
          const a = (Math.PI * 2 * k) / 14;
          this.enemyShots.push({
            x: b.x,
            y: b.y,
            vx: Math.cos(a) * 235,
            vy: Math.sin(a) * 235,
            r: 8,
            color: "#ff4d6d",
            life: 2.6,
          });
        }
      }
      const rage = b.phase2 ? 0.72 : 1.0;

      // Очередь выстрелов (используется для кровавого ливня / огненного дыхания)
      if (b.burstLeft > 0) {
        b.burstTimer -= dt;
        if (b.burstTimer <= 0) {
          b.burstLeft--;
          b.burstTimer = b.burstInterval || 0.16;
          const base = Math.atan2(
            p.y + p.vy * 0.18 - b.y,
            p.x + p.vx * 0.18 - b.x,
          );
          const spread = b.burstSpread || [-0.22, 0, 0.22];
          spread.forEach((off) => {
            const spd = b.burstSpeed || 290;
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(base + off) * spd,
              vy: Math.sin(base + off) * spd,
              r: b.burstR || 8,
              color: b.burstColor || "#ff4d6d",
              life: 2.5,
            });
          });
          sfx.hit();
        }
      }

      // Спиральный обстрел
      if (b.spiralTimer > 0) {
        b.spiralTimer -= dt;
        b.spiralAngle += dt * (b.phase2 ? 7.8 : 5.6);
        if (Math.random() < dt * (b.phase2 ? 22 : 16)) {
          const arms =
            b.floorTier >= 3 ? (b.phase2 ? 4 : 3) : b.phase2 ? 3 : 2;
          for (let arm = 0; arm < arms; arm++) {
            const a = b.spiralAngle + (arm * Math.PI * 2) / arms;
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * 245,
              vy: Math.sin(a) * 245,
              r: 7,
              color: b.floorTier >= 3 ? "#c77dff" : "#ff9f1c",
              life: 2.8,
            });
          }
        }
      }

      // Телеграфируемый удар по земле (Slam)
      if (b.slamWindup > 0) {
        b.slamWindup -= dt;
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.slamWindup <= 0) {
          this.shake(12, 0.28);
          sfx.bombExplode();
          this.shockwaves.push({
            x: b.x,
            y: b.y,
            r: 16,
            maxR: 190,
            color: "#ff7b00",
            life: 0.35,
            maxLife: 0.35,
          });
          const count = b.phase2 ? 18 : 14;
          for (let k = 0; k < count; k++) {
            const a = (Math.PI * 2 * k) / count;
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * 265,
              vy: Math.sin(a) * 265,
              r: 8.5,
              color: "#ff7b00",
              life: 2.8,
            });
            if (b.phase2) {
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a + 0.17) * 180,
                vy: Math.sin(a + 0.17) * 180,
                r: 7,
                color: "#ffd166",
                life: 3.0,
              });
            }
          }
        }
      }

      // Прыжок и серия прыжков
      if (b.jumpHeight > 0 || b.jumpVel !== 0) {
        b.jumpHeight += b.jumpVel * dt;
        b.jumpVel -= 780 * dt;
        if (b.jumpHeight <= 0) {
          b.jumpHeight = 0;
          b.jumpVel = 0;
          pushOutOfObstacles(b, room);
          this.shake(10, 0.24);
          sfx.bombExplode();
          this.shockwaves.push({
            x: b.x,
            y: b.y,
            r: 12,
            maxR: 135,
            color: b.floorTier >= 2 ? "#ff9f1c" : "#ff4d6d",
            life: 0.3,
            maxLife: 0.3,
          });
          const count = 12 + b.floorTier * 2 + (b.phase2 ? 4 : 0);
          const offset = (b.jumpsLeft || 0) * 0.25;
          for (let k = 0; k < count; k++) {
            const a = offset + (Math.PI * 2 * k) / count;
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * 255,
              vy: Math.sin(a) * 255,
              r: 8,
              color: b.floorTier >= 2 ? "#ff9f1c" : "#ff4d6d",
              life: 2.8,
            });
          }
          if (b.jumpsLeft > 0) {
            b.jumpsLeft--;
            b.jumpVel = 345;
          }
        }
      }

      // Рывок и серия рывков
      if (b.dashWindup > 0) {
        b.dashWindup -= dt;
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.dashWindup <= 0) {
          b.dashTimer = 0.42;
          const leadX = p.x + p.vx * 0.18 - b.x;
          const leadY = p.y + p.vy * 0.18 - b.y;
          const lLen = Math.hypot(leadX, leadY) || 1;
          b.dashX = leadX / lLen;
          b.dashY = leadY / lLen;
          sfx.roll();
        }
      } else if (b.dashTimer > 0) {
        b.dashTimer -= dt;
        b.vx = b.dashX * (b.speed * 3.35) * slowMult;
        b.vy = b.dashY * (b.speed * 3.35) * slowMult;
        if (Math.random() < dt * 26) {
          this.spawnParticles(
            b.x,
            b.y,
            b.floorTier >= 2 ? "#ff7b00" : "#ff4d6d",
            2,
            85,
          );
          if (b.floorTier >= 1 && Math.random() < 0.45) {
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: randRange(-35, 35),
              vy: randRange(-35, 35),
              r: 7,
              color: b.floorTier >= 3 ? "#c77dff" : "#ff7b00",
              life: 1.6,
            });
          }
        }
        if (b.dashTimer <= 0 && b.dashesLeft > 0) {
          b.dashesLeft--;
          b.dashWindup = 0.24;
        }
      } else if (b.slamWindup <= 0) {
        const dirX = b.jumpHeight > 0 ? dx / dist : smart.x;
        const dirY = b.jumpHeight > 0 ? dy / dist : smart.y;
        const spd = b.speed * slowMult * (b.jumpHeight > 0 ? 1.95 : 0.92);
        b.vx += (dirX * spd - b.vx) * Math.min(1, dt * 6.5);
        b.vy += (dirY * spd - b.vy) * Math.min(1, dt * 6.5);
      }

      // Выбор следующей уникальной атаки в зависимости от босса этажа
      b.phaseTimer -= dt * slowMult;
      if (
        b.phaseTimer <= 0 &&
        b.jumpHeight <= 0 &&
        b.dashTimer <= 0 &&
        b.dashWindup <= 0 &&
        b.slamWindup <= 0
      ) {
        b.attackIndex = (b.attackIndex + 1) % 4;
        b.phaseTimer = Math.max(0.78, (1.68 - Math.min(6, b.floorTier) * 0.1) * rage);

        if (b.floorTier === 2) {
          // ЭТАЖ III: КОСТЯНОЙ СТРАЖ (веер костей, прыжок, призыв бродяг, рывок)
          if (b.attackIndex === 0) {
            b.burstLeft = b.phase2 ? 4 : 3;
            b.burstTimer = 0.02;
            b.burstInterval = 0.14;
            b.burstSpread = [-0.3, -0.1, 0.1, 0.3];
            b.burstSpeed = 300;
            b.burstColor = "#34d399";
          } else if (b.attackIndex === 1) {
            b.jumpVel = 375;
            b.jumpsLeft = b.phase2 ? 2 : 1;
          } else if (b.attackIndex === 2) {
            const cnt = b.phase2 ? 12 : 8;
            for (let k = 0; k < cnt; k++) {
              const a = (Math.PI * 2 * k) / cnt;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 235,
                vy: Math.sin(a) * 235,
                r: 8,
                color: "#d8f3dc",
                life: 2.7,
              });
            }
            if (room.enemies.length < 3) {
              room.enemies.push(
                createEnemy("gaper", b.x + (Math.random() < 0.5 ? -50 : 50), b.y, this.floorIndex),
              );
            }
          } else {
            b.dashWindup = 0.3;
            b.dashesLeft = b.phase2 ? 2 : 1;
          }
        } else if (b.floorTier === 4) {
          // ЭТАЖ V: ВЛАДЫКА ИНЕЯ (ледяные спирали, веер кристаллов, удар, самонаведение)
          if (b.attackIndex === 0) {
            b.spiralTimer = b.phase2 ? 1.55 : 1.15;
            b.spiralAngle = Math.atan2(dy, dx);
          } else if (b.attackIndex === 1) {
            const base = Math.atan2(dy, dx);
            const n = b.phase2 ? 9 : 7;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 1.1;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(base + off) * 310,
                vy: Math.sin(base + off) * 310,
                r: 8,
                color: "#72efdd",
                life: 2.7,
              });
            }
          } else if (b.attackIndex === 2) {
            b.slamWindup = 0.48;
          } else {
            for (let k = -1; k <= 1; k += 2) {
              const a = Math.atan2(dy, dx) + k * 0.75;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 195,
                vy: Math.sin(a) * 195,
                r: 9,
                color: "#4cc9f0",
                life: 3.1,
                homing: true,
              });
            }
            b.dashWindup = 0.3;
            b.dashesLeft = 1;
          }
        } else if (b.floorTier === 5) {
          // ЭТАЖ VI: ИНФЕРНАЛЬНЫЙ ТИТАН (огненные удары, конус пламени, двойные рывки)
          if (b.attackIndex === 0) {
            b.slamWindup = 0.48;
          } else if (b.attackIndex === 1) {
            b.burstLeft = b.phase2 ? 6 : 4;
            b.burstTimer = 0.02;
            b.burstInterval = 0.12;
            b.burstSpread = [-0.36, -0.18, 0, 0.18, 0.36];
            b.burstSpeed = 320;
            b.burstColor = "#ff7b00";
          } else if (b.attackIndex === 2) {
            b.dashWindup = 0.28;
            b.dashesLeft = b.phase2 ? 3 : 2;
          } else {
            b.jumpVel = 390;
            b.jumpsLeft = b.phase2 ? 2 : 1;
          }
        } else if (b.floorTier === 0) {
          // ЭТАЖ I: ВЕЛИКИЙ СГУСТОК
          if (b.attackIndex === 0) {
            b.jumpVel = 360;
            b.jumpsLeft = b.phase2 ? 2 : 1;
            if (room.enemies.length < 3)
              room.enemies.push(
                createEnemy(
                  "fly",
                  b.x + (Math.random() < 0.5 ? -45 : 45),
                  b.y,
                  this.floorIndex,
                ),
              );
          } else if (b.attackIndex === 1) {
            // Кровавый ливень (3 очереди подряд)
            b.burstLeft = b.phase2 ? 4 : 3;
            b.burstTimer = 0.02;
            b.burstInterval = 0.16;
            b.burstSpread = [-0.26, 0, 0.26];
            b.burstSpeed = 285;
            b.burstColor = "#ff4d6d";
          } else if (b.attackIndex === 2) {
            // Двойной залп (+ медленный, × быстрый)
            for (let k = 0; k < 8; k++) {
              const a = (Math.PI * 2 * k) / 8;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 185,
                vy: Math.sin(a) * 185,
                r: 9.5,
                color: "#c9184a",
                life: 2.9,
              });
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a + 0.39) * 285,
                vy: Math.sin(a + 0.39) * 285,
                r: 6.5,
                color: "#ff758f",
                life: 2.4,
              });
            }
          } else {
            b.spiralTimer = b.phase2 ? 1.35 : 0.95;
            b.spiralAngle = Math.atan2(dy, dx);
          }
        } else if (b.floorTier === 1) {
          // ЭТАЖ II: ДЕМОН ПРИБЕЖИЩА
          if (b.attackIndex === 0) {
            b.dashWindup = 0.34;
            b.dashesLeft = b.phase2 ? 2 : 1;
          } else if (b.attackIndex === 1) {
            b.slamWindup = 0.52;
          } else if (b.attackIndex === 2) {
            // Веер каменных обломков разной скорости
            const base = Math.atan2(
              p.y + p.vy * 0.2 - b.y,
              p.x + p.vx * 0.2 - b.x,
            );
            const n = b.phase2 ? 9 : 7;
            for (let k = 0; k < n; k++) {
              const off = (k / (n - 1) - 0.5) * 0.95;
              const spd = 210 + (k % 3) * 55;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(base + off) * spd,
                vy: Math.sin(base + off) * spd,
                r: 8.5,
                color: "#f4a261",
                life: 2.6,
              });
            }
          } else {
            b.jumpVel = 390;
            b.jumpsLeft = b.phase2 ? 1 : 0;
          }
        } else if (b.floorTier === 3) {
          // ЭТАЖ IV: РОШАН, ПОВЕЛИТЕЛЬ ПЕПЛА
          if (b.attackIndex === 0) {
            b.slamWindup = 0.52;
          } else if (b.attackIndex === 1) {
            // Огненное дыхание (4 тика конуса)
            b.burstLeft = b.phase2 ? 5 : 4;
            b.burstTimer = 0.02;
            b.burstInterval = 0.13;
            b.burstSpread = [-0.32, -0.16, 0, 0.16, 0.32];
            b.burstSpeed = 305;
            b.burstColor = "#ff7b00";
          } else if (b.attackIndex === 2) {
            b.dashWindup = 0.32;
            b.dashesLeft = b.phase2 ? 2 : 1;
          } else {
            // Пепельный вихрь + самонаводящиеся угли
            b.spiralTimer = b.phase2 ? 1.5 : 1.1;
            b.spiralAngle = Math.atan2(dy, dx);
            for (let k = -1; k <= 1; k += 2) {
              const a = Math.atan2(dy, dx) + k * 0.85;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 195,
                vy: Math.sin(a) * 195,
                r: 8.5,
                color: "#ffd166",
                life: 3.0,
                homing: true,
              });
            }
          }
        } else {
          // ЭТАЖ IV: ТЁМНЫЙ РОШАН
          if (b.attackIndex === 0) {
            // Теневой блинк на фланг игрока + ударная волна + веер
            this.spawnParticles(b.x, b.y, "#c77dff", 22, 160);
            const angle =
              Math.atan2(dy, dx) + (Math.random() < 0.5 ? 1.45 : -1.45);
            b.x = clamp(
              p.x + Math.cos(angle) * 210,
              WALL_X + b.r + 12,
              CANVAS_W - WALL_X - b.r - 12,
            );
            b.y = clamp(
              p.y + Math.sin(angle) * 180,
              WALL_Y + b.r + 12,
              CANVAS_H - WALL_Y - b.r - 12,
            );
            pushOutOfObstacles(b, room);
            this.shockwaves.push({
              x: b.x,
              y: b.y,
              r: 12,
              maxR: 150,
              color: "#c77dff",
              life: 0.32,
              maxLife: 0.32,
            });
            const base = Math.atan2(p.y - b.y, p.x - b.x);
            [-0.45, -0.22, 0, 0.22, 0.45].forEach((off) => {
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(base + off) * 305,
                vy: Math.sin(base + off) * 305,
                r: 8,
                color: "#c77dff",
                life: 2.6,
              });
            });
          } else if (b.attackIndex === 1) {
            b.spiralTimer = b.phase2 ? 1.65 : 1.2;
            b.spiralAngle = Math.atan2(dy, dx);
          } else if (b.attackIndex === 2) {
            // Кольцо тьмы + 3 самонаводящиеся сферы
            for (let k = 0; k < 12; k++) {
              const a = (Math.PI * 2 * k) / 12;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 240,
                vy: Math.sin(a) * 240,
                r: 7.5,
                color: "#9d4edd",
                life: 2.7,
              });
            }
            for (let k = -1; k <= 1; k++) {
              const a = Math.atan2(dy, dx) + k * 0.7;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 185,
                vy: Math.sin(a) * 185,
                r: 9,
                color: "#ff2a5f",
                life: 3.1,
                homing: true,
              });
            }
          } else {
            b.dashWindup = 0.28;
            b.dashesLeft = b.phase2 ? 2 : 1;
            if (b.phase2) b.slamWindup = 0.45;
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
      if (!b.phase2 && b.hp <= b.maxHp * 0.5) {
        b.phase2 = true;
        b.speed *= 1.2;
        this.shake(14, 0.4);
        sfx.bkb();
        this.shockwaves.push({
          x: b.x,
          y: b.y,
          r: 18,
          maxR: 260,
          color: "#ffd166",
          life: 0.45,
          maxLife: 0.45,
        });
        this.spawnParticles(b.x, b.y, "#ffd166", 36, 230);
        this.addFloatText(
          b.x,
          b.y - b.r - 12,
          "ФАЗА II — ЯРОСТЬ!",
          "#ffd166",
        );
      }
      const rage = b.phase2 ? 0.72 : 1.0;
      b.phaseTimer -= dt * slowMult;

      if (b.bossStyle === "mother") {
        // МАТЬ БЕЗДНЫ: плотный bullet-hell, шахматные кольца, кресты и призыв мух
        b.vx +=
          (smart.x * b.speed * slowMult * 0.82 - b.vx) *
          Math.min(1, dt * 6);
        b.vy +=
          (smart.y * b.speed * slowMult * 0.82 - b.vy) *
          Math.min(1, dt * 6);
        if (b.phaseTimer <= 0) {
          b.attackIndex = (b.attackIndex + 1) % 4;
          b.phaseTimer = 1.18 * rage;
          if (b.attackIndex === 0) {
            const count = b.phase2 ? 20 : 14;
            const off = performance.now() * 0.003;
            for (let k = 0; k < count; k++) {
              const a = off + (Math.PI * 2 * k) / count;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 265,
                vy: Math.sin(a) * 265,
                r: 8,
                color: "#ff4d6d",
                life: 3.1,
              });
            }
          } else if (b.attackIndex === 1) {
            const base = Math.atan2(dy, dx);
            for (let k = -3; k <= 3; k++) {
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(base + k * 0.14) * 315,
                vy: Math.sin(base + k * 0.14) * 315,
                r: 9,
                color: "#c9184a",
                life: 2.6,
              });
            }
          } else if (b.attackIndex === 2) {
            // Двойной крестообразный залп (8 направлений разной скорости)
            for (let k = 0; k < 8; k++) {
              const a = (Math.PI * 2 * k) / 8;
              for (const spd of [190, 295]) {
                this.enemyShots.push({
                  x: b.x,
                  y: b.y,
                  vx: Math.cos(a) * spd,
                  vy: Math.sin(a) * spd,
                  r: 8,
                  color: "#ff758f",
                  life: 2.8,
                });
              }
            }
          } else if (room.enemies.length < 4) {
            room.enemies.push(
              createEnemy("fly", b.x - 45, b.y, this.floorIndex),
            );
            room.enemies.push(
              createEnemy("fly", b.x + 45, b.y, this.floorIndex),
            );
          }
        }
      } else if (b.bossStyle === "gwyn") {
        // ГВИН: стремительные огненные рывки, разрезы пламенем и взрыв Горнила
        if (b.dashWindup > 0) {
          b.dashWindup -= dt;
          b.vx *= 0.8;
          b.vy *= 0.8;
          if (b.dashWindup <= 0) {
            b.dashTimer = 0.44;
            b.dashX = dx / dist;
            b.dashY = dy / dist;
            sfx.roll();
          }
        } else if (b.dashTimer > 0) {
          b.dashTimer -= dt;
          b.vx = b.dashX * 470 * slowMult;
          b.vy = b.dashY * 470 * slowMult;
          if (Math.random() < dt * 32) {
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: randRange(-45, 45),
              vy: randRange(-45, 45),
              r: 7.5,
              color: "#ff7b00",
              life: 1.6,
            });
          }
          if (b.dashTimer <= 0 && b.dashesLeft > 0) {
            b.dashesLeft--;
            b.dashWindup = 0.22;
          }
        } else {
          b.vx +=
            (smart.x * b.speed * slowMult * 0.95 - b.vx) *
            Math.min(1, dt * 7);
          b.vy +=
            (smart.y * b.speed * slowMult * 0.95 - b.vy) *
            Math.min(1, dt * 7);
        }
        if (b.phaseTimer <= 0 && b.dashTimer <= 0 && b.dashWindup <= 0) {
          b.attackIndex = (b.attackIndex + 1) % 3;
          b.phaseTimer = 1.25 * rage;
          if (b.attackIndex === 0) {
            b.dashWindup = 0.28;
            b.dashesLeft = b.phase2 ? 2 : 1;
          } else if (b.attackIndex === 1) {
            // Огненный разрез (дуга пламени)
            const base = Math.atan2(dy, dx);
            const n = b.phase2 ? 4 : 3;
            for (let k = -n; k <= n; k++) {
              const spd = 330 - Math.abs(k) * 20;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(base + k * 0.16) * spd,
                vy: Math.sin(base + k * 0.16) * spd,
                r: 8.5,
                color: "#ff9f1c",
                life: 2.5,
              });
            }
          } else {
            // Взрыв Горнила
            this.shake(10, 0.24);
            sfx.bombExplode();
            this.shockwaves.push({
              x: b.x,
              y: b.y,
              r: 16,
              maxR: 210,
              color: "#ffb703",
              life: 0.38,
              maxLife: 0.38,
            });
            for (let k = 0; k < 16; k++) {
              const a = (Math.PI * 2 * k) / 16;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 265,
                vy: Math.sin(a) * 265,
                r: 8,
                color: "#ffb703",
                life: 2.7,
              });
            }
          }
        }
      } else if (b.bossStyle === "ancient") {
        // ТРОН ДРЕВНИХ: вращающиеся кристальные залпы, импульс, самонаводка и защитники
        b.x = CANVAS_W / 2;
        b.y = CANVAS_H / 2 - 20;
        if (b.phaseTimer <= 0) {
          b.attackIndex = (b.attackIndex + 1) % 4;
          b.phaseTimer = 0.92 * rage;
          const off = performance.now() * 0.004;
          const count = b.phase2 ? 16 : 12;
          if (b.attackIndex === 0 || b.attackIndex === 2) {
            for (let k = 0; k < count; k++) {
              const a = off + (Math.PI * 2 * k) / count;
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 255,
                vy: Math.sin(a) * 255,
                r: 8,
                color: "#4cc9f0",
                life: 3.1,
                homing: b.attackIndex === 2 && k % 3 === 0,
              });
            }
          } else if (b.attackIndex === 1) {
            this.shockwaves.push({
              x: b.x,
              y: b.y,
              r: 20,
              maxR: 260,
              color: "#72efdd",
              life: 0.42,
              maxLife: 0.42,
            });
            if (room.enemies.length < 3) {
              room.enemies.push(
                createEnemy(
                  "hollow",
                  CANVAS_W / 2 + (Math.random() < 0.5 ? -190 : 190),
                  CANVAS_H / 2,
                  this.floorIndex,
                ),
              );
            }
          } else {
            // Прицельный кристальный веер
            const base = Math.atan2(dy, dx);
            for (let k = -2; k <= 2; k++) {
              this.enemyShots.push({
                x: b.x,
                y: b.y,
                vx: Math.cos(base + k * 0.18) * 320,
                vy: Math.sin(base + k * 0.18) * 320,
                r: 9,
                color: "#90e0ef",
                life: 2.6,
              });
            }
          }
        }
      } else {
        // ДЕЛИРИУМ ТРЁХ МИРОВ: телепорты + рывки + смесь всех стихий
        b.vx +=
          ((dx / dist) * b.speed * slowMult - b.vx) * Math.min(1, dt * 6);
        b.vy +=
          ((dy / dist) * b.speed * slowMult - b.vy) * Math.min(1, dt * 6);
        if (b.phaseTimer <= 0) {
          b.attackIndex = (b.attackIndex + 1) % 3;
          b.phaseTimer = 1.05 * rage;
          if (b.attackIndex === 0) {
            this.spawnParticles(b.x, b.y, "#c77dff", 22, 160);
            b.x = randRange(WALL_X + 95, CANVAS_W - WALL_X - 95);
            b.y = randRange(WALL_Y + 85, CANVAS_H - WALL_Y - 85);
            this.shockwaves.push({
              x: b.x,
              y: b.y,
              r: 12,
              maxR: 160,
              color: "#c77dff",
              life: 0.32,
              maxLife: 0.32,
            });
          } else if (b.attackIndex === 1) {
            // Внезапный хаотичный рывок
            b.vx = (dx / dist) * 520;
            b.vy = (dy / dist) * 520;
            sfx.roll();
          }
          const cols = ["#ff4d6d", "#ffd166", "#4cc9f0"];
          const count = b.phase2 ? 16 : 12;
          for (let k = 0; k < count; k++) {
            const a =
              (Math.PI * 2 * k) / count + performance.now() * 0.002;
            this.enemyShots.push({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * 275,
              vy: Math.sin(a) * 275,
              r: 8,
              color: cols[k % 3],
              life: 3.0,
              homing: k % 4 === 0,
            });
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
        const prevSynIds = new Set(
          getActiveSynergies(ownedSet).map((syn) => syn.id),
        );
        ped.item.apply(actor);
        if (ped.item.id === "pyro" && actor.slot !== 0) {
          p.bombs += 2;
          actor.bombs = Math.max(0, (actor.bombs || 0) - 2);
        }
        ownedSet.add(ped.item.id);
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
        if (unlockedSyns.length > 0) {
          const syn = unlockedSyns[0];
          this.showBanner(
            `СИНЕРГИЯ: ${syn.name.toUpperCase()}`,
            `${whoPed}${ped.item.name} • ${syn.desc}`,
            syn.color,
          );
          this.spawnParticles(ped.x, ped.y, syn.color, 34, 210);
        } else {
          this.showBanner(
            ped.item.name.toUpperCase(),
            whoPed + ped.item.desc,
            ped.item.color,
          );
          this.spawnParticles(ped.x, ped.y, ped.item.color, 24, 170);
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
          p.coins++;
          sfx.coin();
          this.addFloatText(pk.x, pk.y - 12, "+1 Монета", "#ffd166");
        } else if (pk.kind === "bomb" || pk.kind === "shop_bomb") {
          p.bombs++;
          sfx.coin();
          this.addFloatText(pk.x, pk.y - 12, "+1 Бомба", "#cbd5e1");
        } else if (pk.kind === "heart" || pk.kind === "shop_heart") {
          if (actor.maxHp > 0 && actor.hp < actor.maxHp) {
            actor.hp = Math.min(actor.maxHp, actor.hp + 2);
            sfx.estus();
            this.addFloatText(pk.x, pk.y - 12, "+1 Сердце", "#ff595e");
          } else taken = false;
        } else if (pk.kind === "soul_heart" || pk.kind === "shop_soul") {
          actor.soulHearts += 2;
          sfx.estus();
          this.addFloatText(pk.x, pk.y - 12, "+1 Душа", "#4cc9f0");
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
          sfx.item();
          this.spawnParticles(pk.x, pk.y, isGold ? "#ffd166" : "#d4a373", 24, 180);
          const coins = isGold ? randInt(3, 4) : randInt(2, 3);
          p.coins += coins;
          if (isGold) {
            actor.soulHearts += 2;
            if (Math.random() < 0.38) {
              const bonusItem = pickRandomItem(this);
              room.pedestals.push({
                x: pk.x,
                y: pk.y,
                item: bonusItem,
                price: 0,
                taken: false,
              });
              this.showBanner(
                "ЗОЛОТОЙ СУНДУК!",
                `${whoPk}+${coins}$, +1 Душа и артефакт: ${bonusItem.name}!`,
                "#ffd166",
              );
            } else {
              p.bombs++;
              const runes = ["rune_dd", "rune_haste", "rune_regen"];
              addSafePickup(room, {
                kind: runes[randInt(0, 2)],
                x: pk.x + 28,
                y: pk.y,
              });
              this.addFloatText(pk.x, pk.y - 18, `ЗОЛОТОЙ СУНДУК! +${coins}$ +ДУША +БОМБА`, "#ffd166");
            }
          } else {
            if (Math.random() < 0.5) {
              p.bombs++;
              this.addFloatText(pk.x, pk.y - 16, `СУНДУК! +${coins}$ +1 БОМБА`, "#e9d8a6");
            } else {
              addSafePickup(room, { kind: "heart", x: pk.x + 24, y: pk.y });
              this.addFloatText(pk.x, pk.y - 16, `СУНДУК! +${coins}$ +СЕРДЦЕ`, "#e9d8a6");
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
        this.roomTransition = 0.2;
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
        if (p.synergies && p.synergies.has("bastion")) {
          this.triggerFrostNova(p, this.currentRoom);
        }
        return;
      }
      if (p.evasion > 0 && Math.random() < p.evasion) {
        this.addFloatText(p.x, p.y - 24, "УКЛОНЕНИЕ!", "#80ed99");
        p.invuln = 0.4;
        return;
      }
      p.invuln = 1.0;
      this.roomDamageTaken = true;
      this.combo = 0;
      this.comboTimer = 0;
      this.shake(8, 0.22);
      sfx.hurt();
      this.spawnParticles(p.x, p.y, "#e63946", 14, 140);
      if (p.frostNovaOnHit) {
        this.triggerFrostNova(p, this.currentRoom);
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
            "AEGIS OF THE IMMORTAL",
            "Ты восстал из мёртвых!",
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

    showDeath(cause) {
      gameState = STATE.DEAD;
      const me = this.getLocalPlayer();
      const myCharName =
        this.netRole === "client"
          ? CHARACTERS.find((c) => c.id === me.charId)?.name ||
            `Игрок ${this.mySlot + 1}`
          : this.charConfig.name;
      const myItemsCount =
        this.netRole === "client"
          ? me.ownedItems
            ? me.ownedItems.size
            : 0
          : this.ownedItems.size;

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
      const me = this.getLocalPlayer();
      const myCharName =
        this.netRole === "client"
          ? CHARACTERS.find((c) => c.id === me.charId)?.name ||
            `Игрок ${this.mySlot + 1}`
          : this.charConfig.name;
      const myItemsCount =
        this.netRole === "client"
          ? me.ownedItems
            ? me.ownedItems.size
            : 0
          : this.ownedItems.size;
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
      for (const ft of this.floatingTexts) {
        const pos = this.renderer3d
          ? this.renderer3d.projectTo2D(ft.x, ft.y, 32)
          : { x: ft.x, y: ft.y };

        ctx.save();
        ctx.globalAlpha = clamp(ft.life * 1.4, 0, 1);
        ctx.font = mobileView
          ? "800 13px Rubik, sans-serif"
          : "800 20px Rubik, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#120a0d";
        ctx.lineWidth = mobileView ? 3 : 4.5;
        ctx.strokeText(ft.text, pos.x, pos.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, pos.x, pos.y);
        ctx.restore();
      }

      this.renderIsaacHUD();
      this.renderItemPreview();
      if (isActionDown("map") || touchMapOpen) this.renderFullMap();
      this.renderMinimap();
    }

    renderMinimap() {
      const cur = this.currentRoom;
      if (!cur) return;
      let visCount = 0;
      for (const rm of this.rooms.values()) {
        if (rm.visited) visCount++;
      }
      const mSig = `${this.floorIndex}|${this.currentRoomKey}|${this.secretsFound}|${this.inFinalArena ? 1 : 0}|${visCount}`;
      if (mSig === this._lastMinimapSig) return;
      this._lastMinimapSig = mSig;
      miniCtx.clearRect(0, 0, miniCanvas.width, miniCanvas.height);
      const cx = miniCanvas.width / 2,
        cy = miniCanvas.height / 2;
      const rw = 13,
        rh = 9;

      for (const [k, room] of this.rooms.entries()) {
        if (room.type === "secret" && !room.secretFound) continue;
        const seen =
          room.visited ||
          Object.values(room.doors).some(
            (d) => d && d.opened && this.rooms.get(d.targetKey)?.visited,
          );
        if (!seen && !this.inFinalArena) continue;

        const rx = cx + (room.gx - cur.gx) * (rw + 2) - rw / 2;
        const ry = cy + (room.gy - cur.gy) * (rh + 2) - rh / 2;
        const fogHidden = this.floorModId === "abyss_fog" && !room.visited;
        if (k === this.currentRoomKey) miniCtx.fillStyle = "#ffffff";
        else if (fogHidden) miniCtx.fillStyle = "rgba(120, 100, 95, 0.38)";
        else if (room.type === "boss" || room.type === "final")
          miniCtx.fillStyle = "#e63946";
        else if (room.type === "treasure") miniCtx.fillStyle = "#ffd166";
        else if (room.type === "shop") miniCtx.fillStyle = "#52b788";
        else if (room.type === "altar") miniCtx.fillStyle = "#ff6b35";
        else if (room.type === "crypt") miniCtx.fillStyle = "#b5179e";
        else if (room.type === "secret") miniCtx.fillStyle = "#c77dff";
        else if (room.visited) miniCtx.fillStyle = "#8d7b74";
        else miniCtx.fillStyle = "rgba(120, 100, 95, 0.35)";
        miniCtx.fillRect(rx, ry, rw, rh);

        if (!fogHidden && (room.type === "secret" || room.type === "altar" || room.type === "crypt")) {
          miniCtx.fillStyle = "#140c1a";
          miniCtx.font = "800 8px Rubik";
          miniCtx.textAlign = "center";
          const mk = room.type === "altar" ? "✦" : room.type === "crypt" ? "☠" : "?";
          miniCtx.fillText(mk, rx + rw / 2, ry + rh - 1);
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

        visible.forEach((it, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const ix = startX + col * cell + cell / 2;
          const iy = startY + row * cell + cell / 2;
          drawItemIcon(ctx, it.icon, it.color, ix, iy, iconSz);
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
          preview = {
            name: ped.item.name,
            desc: ped.item.desc + synLine,
            color: ped.item.color,
            icon: ped.item.icon,
            price: ped.price || 0,
            tag:
              ped.bloodCost > 0
                ? (p.maxHp || 0) >= 4
                  ? "СДЕЛКА КРОВИ • ЦЕНА: ♥1 КОНТЕЙНЕР"
                  : "СДЕЛКА КРОВИ • ЦЕНА: ♦2 ДУШИ"
                : potSyns.length > 0
                  ? "ПАССИВНЫЙ • СИНЕРГИЯ"
                  : "ПАССИВНЫЙ ПРЕДМЕТ",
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
                  tag: "КУЗНИЦА ПЕПЛА • ВЫБЕРИ ОДИН ДАР",
                };
              }
            }
          }
        } else if (room.altar.kind === "challenge") {
          const d = Math.hypot(p.x - room.altar.x, p.y - room.altar.y);
          if (d < 145) {
            preview = {
              name: "Алтарь Испытания",
              desc: "Встань в круг (или нажми G): победи волну чемпионов и получи артефакт, руну и золотой сундук!",
              color: "#ff9f1c",
              icon: null,
              price: 0,
              tag: "ИСПЫТАНИЕ ПЕПЛА",
            };
          }
        }
      }

      if (!preview) return;

      // Перенос длинного описания на строки
      const mobPrev = isMobileLayout();
      const descFont = mobPrev ? "600 10px Rubik, sans-serif" : "600 12px Rubik, sans-serif";
      const titleFont = mobPrev ? "800 11px Rubik, sans-serif" : "800 13px Rubik, sans-serif";
      const tagFont = mobPrev ? "700 8px Rubik, sans-serif" : "700 9.5px Rubik, sans-serif";
      const lineH = mobPrev ? 13 : 16;
      const boxW = mobPrev ? 210 : 292;
      const pad = mobPrev ? 10 : 14;
      const maxW = boxW - pad * 2;

      ctx.save();
      ctx.font = descFont;
      const words = preview.desc.split(" ");
      const lines = [];
      let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = w;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);

      const headerH = mobPrev ? 34 : 46;
      const boxH = headerH + lines.length * lineH + (mobPrev ? 8 : 10);
      const boxX = mobPrev ? Math.round((window.innerWidth - boxW) / 2) : 14;
      const boxY = mobPrev ? 48 : 82;

      ctx.fillStyle = "rgba(18, 20, 26, 0.9)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      drawRoundRect(ctx, boxX, boxY, boxW, boxH, mobPrev ? 8 : 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = preview.color || "#f5c451";
      drawRoundRect(ctx, boxX + 1, boxY + 5, 3, boxH - 10, 2);
      ctx.fill();

      // Иконка предмета
      const iconX = boxX + (mobPrev ? 18 : 22);
      const iconY = boxY + (mobPrev ? 18 : 26);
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

      // Заголовок и цена
      const textX = boxX + (mobPrev ? 33 : 42);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = titleFont;
      ctx.fillStyle = preview.color || "#ffd166";
      ctx.fillText(preview.name, textX, boxY + (mobPrev ? 7 : 10));

      ctx.font = tagFont;
      ctx.fillStyle = "#bcaaa4";
      const subTag =
        preview.price > 0
          ? `${preview.tag} • ${preview.price}$`
          : preview.tag;
      ctx.fillText(subTag, textX, boxY + (mobPrev ? 20 : 27));

      // Описание / статы
      ctx.font = descFont;
      ctx.fillStyle = "#f8efe2";
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, boxX + pad, boxY + headerH + idx * lineH);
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

    // Большая карта этажа при удержании Tab или по кнопке карты
    renderFullMap() {
      const cur = this.currentRoom;
      if (!cur) return;

      const W = window.innerWidth;
      const H = window.innerHeight;
      const mobMap = isMobileLayout();

      ctx.save();
      const panelW = mobMap ? Math.min(W * 0.62, 460) : Math.min(W * 0.72, 740);
      const panelH = mobMap ? Math.min(H * 0.66, 240) : Math.min(H * 0.68, 480);
      const px = (W - panelW) / 2;
      const py = mobMap ? Math.max(48, (H - panelH) / 2) : (H - panelH) / 2;

      // Фон и рамка панели
      ctx.fillStyle = "rgba(18, 20, 26, 0.94)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      drawRoundRect(ctx, px, py, panelW, panelH, mobMap ? 10 : 14);
      ctx.fill();
      ctx.stroke();

      // Заголовок
      ctx.font = mobMap ? "700 12px Rubik, sans-serif" : "700 16px Rubik, sans-serif";
      ctx.fillStyle = "#f3f4f6";
      ctx.textAlign = "center";
      ctx.fillText(
        `КАРТА: ${this.getFloorTitle().toUpperCase()}`,
        W / 2,
        py + (mobMap ? 20 : 32),
      );

      // Собираем все видимые комнаты и находим их центр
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

      const midGx = (minGx + maxGx) / 2;
      const midGy = (minGy + maxGy) / 2;
      const cx = W / 2;
      const cy = py + panelH / 2 + 4;
      const rw = mobMap ? 32 : 56,
        rh = mobMap ? 22 : 38,
        gap = mobMap ? 7 : 12;

      // Обрезка по внутренней области, чтобы комнаты не налезали на текст
      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 8, py + (mobMap ? 28 : 44), panelW - 16, panelH - (mobMap ? 50 : 78));
      ctx.clip();

      // Связи между открытыми комнатами
      ctx.strokeStyle = "rgba(244, 234, 220, 0.35)";
      ctx.lineWidth = 5;
      for (const [, room] of visibleRooms) {
        const rx = cx + (room.gx - midGx) * (rw + gap);
        const ry = cy + (room.gy - midGy) * (rh + gap);
        for (const d of Object.values(room.doors)) {
          if (!d || !d.opened) continue;
          const nb = this.rooms.get(d.targetKey);
          if (!nb) continue;
          const nx = cx + (nb.gx - midGx) * (rw + gap);
          const ny = cy + (nb.gy - midGy) * (rh + gap);
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
      }

      // Сами комнаты
      for (const [k, room] of visibleRooms) {
        const rx = cx + (room.gx - midGx) * (rw + gap) - rw / 2;
        const ry = cy + (room.gy - midGy) * (rh + gap) - rh / 2;

        const fogHidden = this.floorModId === "abyss_fog" && !room.visited;
        if (k === this.currentRoomKey) ctx.fillStyle = "#ffffff";
        else if (fogHidden) ctx.fillStyle = "rgba(120, 100, 95, 0.45)";
        else if (room.type === "boss" || room.type === "final")
          ctx.fillStyle = "#e63946";
        else if (room.type === "treasure") ctx.fillStyle = "#ffd166";
        else if (room.type === "shop") ctx.fillStyle = "#52b788";
        else if (room.type === "altar") ctx.fillStyle = "#ff6b35";
        else if (room.type === "crypt") ctx.fillStyle = "#b5179e";
        else if (room.type === "secret") ctx.fillStyle = "#c77dff";
        else if (room.visited) ctx.fillStyle = "#8d7b74";
        else ctx.fillStyle = "rgba(120, 100, 95, 0.45)";

        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle =
          k === this.currentRoomKey ? "#ffd166" : "#1b1416";
        ctx.lineWidth = k === this.currentRoomKey ? 3 : 1.5;
        ctx.strokeRect(rx, ry, rw, rh);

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
          ctx.font = "800 13px Rubik";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle =
            k === this.currentRoomKey ? "#140f12" : "#140c1a";
          ctx.fillText(mark, rx + rw / 2, ry + rh / 2 + 1);
        }
      }
      ctx.restore();

      // Легенда внизу карты
      ctx.font = mobMap ? "600 9px Rubik, sans-serif" : "600 13px Rubik, sans-serif";
      ctx.fillStyle = "#d8c3a5";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(
        mobMap
          ? "★ Клад • $ Магазин • ✦ Алтарь • ☠ Склеп • ? Тайник • BOSS"
          : "★ Сокровище  •  $ Магазин  •  ✦ Алтарь  •  ☠ Склеп  •  ? Секретка  •  BOSS Босс",
        W / 2,
        py + panelH - (mobMap ? 8 : 14),
      );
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
        slots.push({
          btn: document.getElementById(`btn-ab-slot-${i}`),
          upBtn: document.getElementById(`btn-ab-up-${i}`),
          costEl: document.getElementById(`cost-slot-${i}`),
          iconEl: document.getElementById(`icon-slot-${i}`),
          nameEl: document.getElementById(`name-slot-${i}`),
          lvlEl: document.getElementById(`lvl-slot-${i}`),
          dots: pipsEl ? Array.from(pipsEl.querySelectorAll("span")) : [],
          cdEl: document.getElementById(`cd-slot-${i}`),
          prevKey: "",
          prevCd: "",
        });
      }
      this._hud = {
        heartsEl: document.getElementById("hud-hearts"),
        staminaBar: document.getElementById("bar-stamina"),
        manaBar: document.getElementById("bar-mana"),
        estusEl: document.getElementById("hud-estus"),
        soulsEl: document.getElementById("hud-souls"),
        coinsEl: document.getElementById("hud-coins"),
        bombsEl: document.getElementById("hud-bombs"),
        levelEl: document.getElementById("hud-level"),
        floorEl: document.getElementById("hud-floor-name"),
        buffsEl: document.getElementById("hud-buffs"),
        spPill: document.getElementById("skill-points-pill"),
        usableBtn: document.getElementById("btn-ab-usable"),
        usableIcon: document.getElementById("icon-usable"),
        usableName: document.getElementById("name-usable"),
        rollCdEl: document.getElementById("cd-roll"),
        bossWrap: document.getElementById("boss-bar-wrap"),
        bossName: document.getElementById("boss-name"),
        bossFill: document.getElementById("boss-hp-fill"),
        slots,
        prev: {},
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
        const halfHeartSvg = `<svg class="svg-icon" viewBox="0 0 24 24"><defs><clipPath id="hc"><rect x="0" y="0" width="12" height="24"/></clipPath></defs><path d="M12 21s-8-5.2-8-11a5 5 0 0 1 8-4 5 5 0 0 1 8 4c0 5.8-8 11-8 11z" fill="#2a1d20" stroke="#590d22" stroke-width="1.8"/><path d="M12 21s-8-5.2-8-11a5 5 0 0 1 8-4 5 5 0 0 1 8 4c0 5.8-8 11-8 11z" fill="#e63946" clip-path="url(#hc)"/></svg>`;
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
          for (let i = 0; i < Math.ceil((me.soulHearts || 0) / 2); i++) {
            html += heartSvg("#4cc9f0", "#023e8a");
          }
          if (me.aegis) {
            html += `<svg class="svg-icon" title="Aegis of the Immortal" viewBox="0 0 24 24"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" fill="#ffd166" stroke="#7a4b00" stroke-width="1.8"/></svg>`;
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
      if (runHeat > 0) buffs.push(`ПЕЧАТИ ${runHeat}`);
      if ((this.combo || 0) >= 3) {
        const cTag = this.combo >= 10 ? "ШТОРМ" : this.combo >= 6 ? "ПЛАМЯ" : "ПОТОК";
        buffs.push(`${cTag} x${this.combo}`);
      }
      if (me.counterTimer > 0) buffs.push(`КОНТР ${me.counterTimer.toFixed(1)}с`);
      if (me.bkbTimer > 0) buffs.push(`BKB ${me.bkbTimer.toFixed(0)}с`);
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
        const metaKey = slot ? `${slot.id}|${slot.level}|${canUp ? 1 : 0}` : "empty";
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
            ui.costEl.textContent = def.mana;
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

      const boss = this.currentRoom ? this.currentRoom.enemies.find((e) => e.isBoss) : null;
      if (boss) {
        if (!prev.bossShown) {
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
      } else if (prev.bossShown) {
        prev.bossShown = false;
        h.bossWrap.classList.remove("show");
      }
    }
  }

  // ====================================================================
  // 10. ГЛАВНОЕ МЕНЮ, ВЫБОР ПЕРСОНАЖА И ЗАПУСК ЦИКЛА
  // ====================================================================
  function renderMenuEndings() {
    const unlocked = getUnlockedEndings();
    const wrap = document.getElementById("menu-endings-chips");
    if (!wrap) return;
    wrap.innerHTML = "";
    Object.entries(ENDINGS).forEach(([key, info]) => {
      const chip = document.createElement("span");
      const ok = unlocked.includes(key);
      chip.className = "end-chip" + (ok ? " unlocked" : "");
      chip.textContent = info.short;
      chip.dataset.tipTitle = ok
        ? `${info.short} — открыта`
        : `${info.short} — закрыта`;
      chip.dataset.tip = ok
        ? `${info.title}. ${info.desc}`
        : `Пройдите 4-й этаж и войдите в портал к боссу «${info.bossName}».`;
      chip.dataset.tipTap = "1";
      wrap.appendChild(chip);
    });
  }

  function buildCharacterSelector() {
    const grid = document.getElementById("char-grid");
    if (!grid) return;
    if (!isCharUnlocked(selectedCharId)) selectedCharId = "isaac";
    grid.innerHTML = "";
    CHARACTERS.forEach((ch) => {
      const unlocked = isCharUnlocked(ch.id);
      const card = document.createElement("div");
      card.className =
        "char-card" +
        (unlocked && ch.id === selectedCharId ? " selected" : "") +
        (!unlocked ? " locked" : "");
      card.dataset.id = ch.id;
      const hpParts = [];
      if (ch.maxHp > 0) hpParts.push(`HP ${ch.hp / 2}/${ch.maxHp / 2}`);
      if (ch.soulHearts > 0) hpParts.push(`Души ${ch.soulHearts / 2}`);
      if (unlocked) {
        card.dataset.tipTitle = `${ch.name} • ${ch.tag}`;
        card.dataset.tip = `${ch.desc} (${hpParts.join(", ")}, урон ${ch.damage}, скор. ${ch.fireRate})`;
      } else {
        card.dataset.tipTitle = `${ch.name} — закрыт`;
        card.dataset.tipSub = ch.unlockHint || "Откройте подвиг в Зале Испытаний";
        card.dataset.tip = ch.desc;
        const lock = document.createElement("span");
        lock.className = "char-lock-badge";
        lock.textContent = "🔒";
        card.appendChild(lock);
      }

      const pCanvas = document.createElement("canvas");
      pCanvas.width = 56;
      pCanvas.height = 56;
      pCanvas.className = "char-portrait";
      const pCtx = pCanvas.getContext("2d");
      pCtx.save();
      pCtx.translate(28, 30);
      drawHeroSprite(pCtx, ch.id, 16, !!ch.flying);
      pCtx.restore();

      const nameEl = document.createElement("div");
      nameEl.className = "char-name";
      nameEl.textContent = ch.name;

      const tagEl = document.createElement("div");
      tagEl.className = "char-tag";
      tagEl.textContent = unlocked ? ch.tag : "Закрыт";

      card.append(pCanvas, nameEl, tagEl);
      card.addEventListener("click", () => {
        if (!unlocked) {
          sfx.hurt();
          showUiTooltip(card, true);
          return;
        }
        selectedCharId = ch.id;
        document
          .querySelectorAll(".char-card")
          .forEach((c) =>
            c.classList.toggle(
              "selected",
              c.dataset.id === selectedCharId,
            ),
          );
        sfx.coin();
        if (isMobileLayout()) {
          showUiTooltip(card, true);
        }
      });
      grid.appendChild(card);
    });
  }

  function buildDeathHeroPicker() {
    const wrap = document.getElementById("mp-death-chars");
    if (!wrap) return;
    wrap.innerHTML = "";
    CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).forEach((ch) => {
      const btn = document.createElement("button");
      btn.className = "mp-mini-char";
      btn.dataset.id = ch.id;

      const c = document.createElement("canvas");
      c.width = 34;
      c.height = 34;
      const cCtx = c.getContext("2d");
      cCtx.save();
      cCtx.translate(17, 18);
      drawHeroSprite(cCtx, ch.id, 11, !!ch.flying);
      cCtx.restore();

      const info = document.createElement("div");
      info.innerHTML = `<div style="font-weight:800;font-size:0.84rem;">${ch.name}</div><div style="font-size:0.7rem;color:#c8b6a6;">${ch.tag}</div>`;

      btn.append(c, info);
      btn.addEventListener("click", () => {
        sfx.coin();
        net.setRematchHero(ch.id);
        wrap.classList.add("hidden");
      });
      wrap.appendChild(btn);
    });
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
      if (!wrap) return;
      if (!wrap.children.length) buildDeathHeroPicker();
      wrap.classList.toggle("hidden");
      net.renderRematchUI();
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
    const ownedList = Array.from(myItems)
      .map((id) => ITEMS_DB.find((it) => it.id === id))
      .filter(Boolean);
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
      titleEl.textContent = `Предметы (${ownedList.length})`;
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
      const card = document.createElement("div");
      card.className = "item-modal-card";
      card.dataset.tipTitle = it.name;
      card.dataset.tip = it.desc;
      card.dataset.tipTap = "1";

      const ic = document.createElement("canvas");
      ic.width = 36;
      ic.height = 36;
      const icCtx = ic.getContext("2d");
      drawItemIcon(icCtx, it.icon, it.color, 18, 18, 28);

      const info = document.createElement("div");
      info.className = "item-modal-info";
      const nm = document.createElement("div");
      nm.className = "item-modal-name";
      nm.style.color = it.color || "#ffd166";
      nm.textContent = it.name;

      const tagsWrap = document.createElement("div");
      tagsWrap.className = "item-stat-tags";
      const tags = ITEM_STAT_TAGS[it.id] || [[it.desc, "p"]];
      tags.forEach(([txt, kind]) => {
        const sp = document.createElement("span");
        sp.className = "stat-tag " + (kind === "n" ? "neg" : "pos");
        sp.textContent = txt;
        tagsWrap.appendChild(sp);
      });
      info.append(nm, tagsWrap);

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

  function setGamePaused(paused, by = "Хост") {
    if (paused) {
      if (gameState !== STATE.PLAYING) return;
      gameState = STATE.PAUSED;
      net.pauseStartTs = performance.now();
      net.pausedBy = by;
      const sub = document.getElementById("pause-subtitle");
      if (sub) {
        sub.textContent =
          window.game && window.game.netRole === "host"
            ? `${by} поставил игру на паузу — союзники ждут`
            : "Подземелье замерло в ожидании...";
      }
      document.getElementById("pause-screen").classList.remove("hidden");
      if (window.game && window.game.netRole === "host") {
        net.sendPause(true, by);
      }
    } else {
      document.getElementById("pause-screen").classList.add("hidden");
      document.getElementById("client-pause-screen")?.classList.add("hidden");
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
    document.getElementById("start-screen").classList.add("hidden");
    document.getElementById("pause-screen").classList.add("hidden");
    document.getElementById("client-pause-screen")?.classList.add("hidden");
    document.getElementById("death-screen").classList.add("hidden");
    document.getElementById("victory-screen").classList.add("hidden");
    document.getElementById("mp-screen").classList.add("hidden");
    document.getElementById("trials-screen")?.classList.add("hidden");
    document.getElementById("skill-points-pill")?.classList.add("hidden");
  }

  function openMainMenu() {
    net.disconnect();
    gameState = STATE.MENU;
    buildCharacterSelector();
    renderMenuEndings();
    syncTrialsMenuBadge();
    hideAllOverlays();
    document.getElementById("start-screen").classList.remove("hidden");
  }

  function startNewRun() {
    if (document.activeElement) document.activeElement.blur();
    ensureAudio();
    hideAllOverlays();
    window.game = new Game(selectedCharId);
    gameState = STATE.PLAYING;
  }

  function startOnlineGame(role, roster, mySlot = 0) {
    if (document.activeElement) document.activeElement.blur();
    ensureAudio();
    hideAllOverlays();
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
  }

  document.getElementById("btn-open-mp").addEventListener("click", () => {
    hideUiTooltip();
    document.getElementById("start-screen").classList.add("hidden");
    document.getElementById("mp-screen").classList.remove("hidden");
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
      btn.dataset.tipTitle = `${ch.name} • ${ch.tag}`;
      btn.dataset.tip = ch.desc;

      const c = document.createElement("canvas");
      c.width = 32;
      c.height = 32;
      const cCtx = c.getContext("2d");
      cCtx.save();
      cCtx.translate(16, 17);
      drawHeroSprite(cCtx, ch.id, 10, !!ch.flying);
      cCtx.restore();

      const lbl = document.createElement("span");
      lbl.className = "mp-lobby-char-name";
      lbl.textContent = ch.name;

      btn.append(c, lbl);
      btn.addEventListener("click", () => {
        sfx.coin();
        net.setLobbyHero(ch.id);
      });
      wrap.appendChild(btn);
    });
  }

  document
    .getElementById("btn-mp-lobby-ready")
    ?.addEventListener("click", () => {
      sfx.coin();
      net.toggleLobbyReady();
    });

  document
    .getElementById("btn-mp-close")
    .addEventListener("click", () => {
      net.disconnect();
      document.getElementById("mp-screen").classList.add("hidden");
      document.getElementById("start-screen").classList.remove("hidden");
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
    const wrap = document.getElementById("mp-victory-chars");
    if (!wrap) return;
    wrap.innerHTML = "";
    CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).forEach((ch) => {
      const btn = document.createElement("button");
      btn.className = "mp-mini-char";
      btn.dataset.id = ch.id;

      const c = document.createElement("canvas");
      c.width = 34;
      c.height = 34;
      const cCtx = c.getContext("2d");
      cCtx.save();
      cCtx.translate(17, 18);
      drawHeroSprite(cCtx, ch.id, 11, !!ch.flying);
      cCtx.restore();

      const info = document.createElement("div");
      info.innerHTML = `<div style="font-weight:800;font-size:0.84rem;">${ch.name}</div><div style="font-size:0.7rem;color:#c8b6a6;">${ch.tag}</div>`;

      btn.append(c, info);
      btn.addEventListener("click", () => {
        sfx.coin();
        net.setVictoryHero(ch.id);
        wrap.classList.add("hidden");
      });
      wrap.appendChild(btn);
    });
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
      if (!wrap) return;
      if (!wrap.children.length) buildVictoryHeroPicker();
      wrap.classList.toggle("hidden");
      net.renderVictoryUI();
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

  // Вкладки настроек («Настройки» / «Управление») и параметры FPS / звука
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
      if (window.game && window.game.netRole === "client") return;
      setGamePaused(true, "Хост");
    }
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
    .getElementById("btn-menu-open")
    .addEventListener("click", openMainMenu);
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

  function toggleTouchMap(ev) {
    if (ev) {
      ev.stopPropagation();
      ev.preventDefault();
    }
    if (gameState !== STATE.PLAYING) return;
    touchMapOpen = !touchMapOpen;
    const mapBtn = document.getElementById("btn-map");
    if (mapBtn) mapBtn.classList.toggle("active-map", touchMapOpen);
  }

  document.getElementById("btn-map")?.addEventListener("click", toggleTouchMap);

  // Кнопки настройки управления
  document
    .getElementById("btn-open-controls")
    .addEventListener("click", () => openControlsModal(STATE.MENU));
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
      } else if (gameState !== STATE.MENU && lastRenderedState !== gameState) {
        // В паузе/смерти/победе рендерим кадр один раз и не грузим GPU впустую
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
          <span class="ui-tip-kbd">Кнопки у стиков</span><span class="ui-tip-desc">Навыки, перекат, бомба, эстус</span>
          <span class="ui-tip-kbd">Кнопка +</span><span class="ui-tip-desc">Прокачка навыка на уровне</span>
        </div>
        <div class="ui-tip-note">Нажмите на концовку, героя или ресурс в HUD, чтобы посмотреть подсказку.</div>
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
        <span class="ui-tip-kbd">${formatKeyCode(keybinds.estus)} / ${formatKeyCode(keybinds.bomb)} / ${formatKeyCode(keybinds.usable)}</span><span class="ui-tip-desc">Эстус / Бомба / Карман</span>
        <span class="ui-tip-kbd">${abs}</span><span class="ui-tip-desc">Навыки и прокачка</span>
        <span class="ui-tip-kbd">${formatKeyCode(keybinds.reroll)} / ${formatKeyCode(keybinds.map)}</span><span class="ui-tip-desc">Реролл в магазине / Карта</span>
        <span class="ui-tip-kbd">${formatKeyCode(keybinds.restart)} (удерж.)</span><span class="ui-tip-desc">Быстрый рестарт забега</span>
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

    if (targetEl.dataset.tipMode === "controls") {
      tip.innerHTML = buildControlsTooltipHtml();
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
      tip.classList.remove("visible");
      tip.classList.add("hidden");
    }
  }

  function initTooltips() {
    // Преобразуем оставшиеся статические HTML-атрибуты title в data-tip (чтобы не было двойной нативной подсказки)
    document.querySelectorAll("[title]").forEach((el) => {
      const t = el.getAttribute("title");
      if (t) {
        if (!el.dataset.tip) el.dataset.tip = t;
        el.removeAttribute("title");
      }
    });

    // На ПК: мгновенная подсказка при наведении мышью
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

    // На телефонах (и при клике по элементам с data-tip-tap): открытие/закрытие по нажатию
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

      // На телефоне клик по .char-card обрабатывается отдельно (выбирает героя и показывает его карточку-подсказку)
      if (isMobileLayout() && ev.target && ev.target.closest && ev.target.closest(".char-card")) {
        return;
      }

      if (uiTipTarget) {
        hideUiTooltip();
      }
    });
  }

  // ====================================================================
  // ЗАЛ ИСПЫТАНИЙ: ПЕЧАТИ ТЬМЫ И ПОДВИГИ (БЕЗ КАЗУАЛЬНЫХ БАФФОВ)
  // ====================================================================
  let activeTrialsTab = "pacts";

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

    const recEl = document.getElementById("trials-records-strip");
    if (recEl) {
      const itemsFound = trialsProfile.discoveredItems.length;
      const synsFound = trialsProfile.discoveredSynergies.length;
      const endsFound = getUnlockedEndings().length;
      const recs = [
        [`${trialsProfile.bestFloor || 1} / ${FLOOR_THEMES.length}`, "Лучший этаж"],
        [`${itemsFound} / ${ITEMS_DB.length}`, "Предметы"],
        [`${synsFound} / ${SYNERGIES_DB.length}`, "Синергии"],
        [`${endsFound} / 4`, "Концовки"],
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

    const clearBtn = document.getElementById("btn-trials-clear-pacts");
    if (clearBtn) {
      clearBtn.classList.toggle("hidden", activeTrialsTab !== "pacts");
      clearBtn.disabled = getHeatLevel() === 0;
    }
  }

  function switchTrialsTab(tab) {
    activeTrialsTab = tab === "feats" ? "feats" : "pacts";
    const isFeats = activeTrialsTab === "feats";
    hideUiTooltip();
    document
      .getElementById("trials-tab-pacts")
      ?.classList.toggle("active", !isFeats);
    document
      .getElementById("trials-tab-feats")
      ?.classList.toggle("active", isFeats);
    document
      .getElementById("trials-panel-pacts")
      ?.classList.toggle("hidden", isFeats);
    document
      .getElementById("trials-panel-feats")
      ?.classList.toggle("hidden", !isFeats);
    renderTrialsModal();
  }

  function openTrialsModal() {
    hideUiTooltip();
    document.getElementById("start-screen")?.classList.add("hidden");
    document.getElementById("trials-screen")?.classList.remove("hidden");
    switchTrialsTab("pacts");
  }

  function closeTrialsModal() {
    hideUiTooltip();
    document.getElementById("trials-screen")?.classList.add("hidden");
    buildCharacterSelector();
    syncTrialsMenuBadge();
    document.getElementById("start-screen")?.classList.remove("hidden");
  }

  document
    .getElementById("btn-open-trials")
    ?.addEventListener("click", () => {
      sfx.coin();
      openTrialsModal();
    });
  document
    .getElementById("trials-tab-pacts")
    ?.addEventListener("click", () => switchTrialsTab("pacts"));
  document
    .getElementById("trials-tab-feats")
    ?.addEventListener("click", () => switchTrialsTab("feats"));
  document
    .getElementById("btn-trials-clear-pacts")
    ?.addEventListener("click", () => {
      trialsProfile.pacts = [];
      saveTrialsProfile();
      sfx.coin();
      renderTrialsModal();
    });
  document
    .getElementById("btn-trials-close")
    ?.addEventListener("click", closeTrialsModal);

  function handleViewportChange() {
    hideUiTooltip();
    syncMobileLayout();
    syncFpsPosition();
    if (isMobileLayout() && activeSettingsTab === "controls") {
      switchSettingsTab("general");
    }
    if (touchItemsOpen) {
      renderItemsModalPage();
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
    renderMenuEndings();
    syncTrialsMenuBadge();
    initTooltips();
    syncMobileLayout();
    syncFpsPosition();
    window.game = new Game(selectedCharId);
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


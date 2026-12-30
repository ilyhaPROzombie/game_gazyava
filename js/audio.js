"use strict";

// ====================================================================
// 2. ПРОЦЕДУРНЫЙ ЗВУК (WEB AUDIO API)
// ====================================================================
// Контекстное меню и перетаскивание блокируются централизованно в yandex-sdk.js

// Настройки производительности, графики, камеры, звука и музыки
const GFX_PRESETS = {
  low: {
    gfxShadows: false,
    gfxShadowRes: 512,
    gfxPostFx: false,
    gfxFog: false,
    gfxScale: 70,
    gfxParticles: 35,
  },
  medium: {
    gfxShadows: true,
    gfxShadowRes: 512,
    gfxPostFx: true,
    gfxFog: false,
    gfxScale: 85,
    gfxParticles: 70,
  },
  high: {
    gfxShadows: true,
    gfxShadowRes: 1024,
    gfxPostFx: true,
    gfxFog: true,
    gfxScale: 100,
    gfxParticles: 100,
  },
};

const DEFAULT_GAME_SETTINGS = {
  maxFps: 0,
  showFps: false,
  sfxVolume: 75,
  sfxEnabled: true,
  musicVolume: 55,
  musicEnabled: true,
  screenShake: true,
  gfxPreset: "high",
  ...GFX_PRESETS.high,
};

function detectGfxPreset(s) {
  for (const [name, cfg] of Object.entries(GFX_PRESETS)) {
    if (
      !!s.gfxShadows === cfg.gfxShadows &&
      (!cfg.gfxShadows || s.gfxShadowRes === cfg.gfxShadowRes) &&
      !!s.gfxPostFx === cfg.gfxPostFx &&
      !!s.gfxFog === cfg.gfxFog &&
      s.gfxScale === cfg.gfxScale &&
      s.gfxParticles === cfg.gfxParticles
    ) {
      return name;
    }
  }
  return "custom";
}

function loadGameSettings() {
  try {
    const raw = JSON.parse(
      localStorage.getItem("tears_dungeon_settings") || "{}",
    );
    const fpsVal = Number(raw.maxFps);
    const maxFps = [0, 30, 60, 120].includes(fpsVal) ? fpsVal : 0;
    const hasSfxVol =
      raw.sfxVolume !== undefined &&
      raw.sfxVolume !== null &&
      raw.sfxVolume !== "" &&
      Number.isFinite(Number(raw.sfxVolume));
    const sfxVol = hasSfxVol
      ? clamp(Math.round(Number(raw.sfxVolume)), 0, 100)
      : 75;
    const hasMusVol =
      raw.musicVolume !== undefined &&
      raw.musicVolume !== null &&
      raw.musicVolume !== "" &&
      Number.isFinite(Number(raw.musicVolume));
    const musVol = hasMusVol
      ? clamp(Math.round(Number(raw.musicVolume)), 0, 100)
      : 55;
    const scaleVal = Number(raw.gfxScale);
    const gfxScale = [70, 85, 100].includes(scaleVal) ? scaleVal : 100;
    const partVal = Number(raw.gfxParticles);
    const gfxParticles = [35, 70, 100].includes(partVal) ? partVal : 100;
    const shResVal = Number(raw.gfxShadowRes);
    const gfxShadowRes = shResVal === 512 ? 512 : 1024;
    const loaded = {
      maxFps,
      showFps: !!raw.showFps,
      sfxVolume: sfxVol,
      sfxEnabled: raw.sfxEnabled !== undefined ? !!raw.sfxEnabled : true,
      musicVolume: musVol,
      musicEnabled: raw.musicEnabled !== undefined ? !!raw.musicEnabled : true,
      screenShake: raw.screenShake !== undefined ? !!raw.screenShake : true,
      gfxShadows: raw.gfxShadows !== undefined ? !!raw.gfxShadows : true,
      gfxShadowRes,
      gfxPostFx: raw.gfxPostFx !== undefined ? !!raw.gfxPostFx : true,
      gfxFog: raw.gfxFog !== undefined ? !!raw.gfxFog : true,
      gfxScale,
      gfxParticles,
    };
    loaded.gfxPreset = detectGfxPreset(loaded);
    return loaded;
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
  window.YaBridge?.scheduleCloudSave();
}

let audioCtx = null;
let muted = false;
let appAudioSuspended = false;
let audioGestureUnlocked = false;

function ensureAudio(fromGesture = false) {
  if (fromGesture) audioGestureUnlocked = true;
  if (muted || appAudioSuspended || document.hidden || window.YaBridge?.isAudioBlocked()) return null;
  if (!audioGestureUnlocked && (!audioCtx || audioCtx.state !== "running")) {
    return null;
  }
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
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

// Тёплый бронзовый колокол (гармоничные парциалы без резкого металлического визга)
function _addBellTone(out, sr, startSec, freq, durSec, amp) {
  const startIdx = Math.floor(startSec * sr);
  const len = Math.floor(durSec * sr);
  const partials = [
    [0.5, 0.36, 1.15],
    [1.0, 1.0, 1.0],
    [1.2, 0.42, 0.68],
    [1.5, 0.34, 0.56],
    [2.0, 0.22, 0.36],
    [2.5, 0.09, 0.22],
  ];
  const decBase = Math.max(0.08, durSec * 0.42);
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx >= out.length) break;
    const t = i / sr;
    const atk = Math.min(1, t / 0.0045);
    const tail = Math.min(1, (len - i) / (sr * 0.04));
    let s = 0;
    for (let p = 0; p < partials.length; p++) {
      const [mult, weight, dMul] = partials[p];
      const f = freq * mult;
      if (f > sr * 0.36) continue;
      s += Math.sin(2 * Math.PI * f * t) * weight * Math.exp(-t / (decBase * dMul));
    }
    out[idx] += s * amp * atk * tail;
  }
}

// Деликатная россыпь осколков стекла / хрусталя / льда (мягкий верх, не режет уши)
function _addGlassShards(out, sr, startSec, count, spreadSec, baseFreq, amp, rnd = Math.random) {
  for (let k = 0; k < count; k++) {
    const st = startSec + rnd() * spreadSec;
    const f = clamp(baseFreq * (0.72 + rnd() * 0.78), 650, 3000);
    const dur = 0.036 + rnd() * 0.064;
    const a = amp * (0.55 + rnd() * 0.45);
    _addWarmNote(out, sr, st, f, dur, a, "celesta", rnd);
  }
}

// Плавный гармонический свип (перемотка, телепорты, воронка, ртуть, магнит, лучи)
function _addSweepTone(out, sr, startSec, durSec, fStart, fEnd, amp, atkSec = 0.015, decPow = 1.4) {
  const startIdx = Math.floor(startSec * sr);
  const len = Math.floor(durSec * sr);
  let ph1 = 0, ph2 = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx >= out.length) break;
    const u = i / Math.max(1, len);
    const t = i / sr;
    const f = fStart * Math.pow(Math.max(0.05, fEnd / Math.max(25, fStart)), u);
    ph1 += (2 * Math.PI * f) / sr;
    ph2 += (2 * Math.PI * f * 2) / sr;
    const atk = Math.min(1, t / Math.max(0.003, atkSec));
    const rel = Math.pow(Math.max(0, 1 - u), decPow);
    const s = Math.sin(ph1) + Math.sin(ph2) * 0.15 * (1 - u);
    out[idx] += s * amp * atk * rel;
  }
}

// Мягкие лопающиеся пузырьки (кислота, споры, кровавый зов)
function _addFizzBubbles(out, sr, startSec, durSec, count, fMin, fMax, amp, rnd = Math.random) {
  for (let k = 0; k < count; k++) {
    const st = startSec + rnd() * Math.max(0.04, durSec - 0.05);
    const f0 = fMin + rnd() * (fMax - fMin);
    _addSweepTone(out, sr, st, 0.028 + rnd() * 0.024, f0, f0 * 1.42, amp, 0.004, 1.7);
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
    // 1. Выстрел базовый: сверхкороткий мягкий воздушный «чпок» (не утомляет даже при высокой скорострельности)
    tear: _bakeBuf(ac, 0.055, (d, sr) => {
      _addBodyThump(d, sr, 0, 0.042, 370, 175, 0.22);
      _addSoftNoise(d, sr, 0, 0.036, 420, 1350, 0.24, 0.003, rnd);
    }),

    // 1a-1. Сольвер: бросок стеклянной алхимической колбы (мягкий взмах + деликатный стеклянный «бульк-дзынь»)
    tearAlchemist: _bakeBuf(ac, 0.09, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.058, 420, 1850, 0.28, 0.004, rnd);
      _addSweepTone(d, sr, 0.004, 0.048, 310, 560, 0.18, 0.004, 1.8);
      _addWarmNote(d, sr, 0.012, 1380, 0.068, 0.15, "glass", rnd);
    }),

    // 1a-2. Хронар: запуск часовой шестерёнки (чёткий латунный «тик-щёлк» пружины)
    tearChrono: _bakeBuf(ac, 0.075, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.032, 420, 180, 0.22);
      _addSoftNoise(d, sr, 0.0, 0.032, 1400, 4400, 0.24, 0.001, rnd);
      _addWarmNote(d, sr, 0.002, 1174.66, 0.058, 0.16, "celesta", rnd);
      _addWarmNote(d, sr, 0.014, 1760.0, 0.045, 0.11, "glass", rnd);
    }),

    // 1a-3. Вереск: хлёсткий выброс ядовитого шипа-дротика (сухой шёпот листвы + упругий щелчок лозы)
    tearThorn: _bakeBuf(ac, 0.078, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.064, 900, 3800, 0.3, 0.002, rnd);
      _addBodyThump(d, sr, 0.0, 0.038, 280, 115, 0.24);
      _addSweepTone(d, sr, 0.003, 0.045, 620, 290, 0.15, 0.002, 1.9);
    }),

    // 1a-4. Астра: звёздное копьё-кристалл (невесомая искра челесты + шёлковый свист)
    tearAstra: _bakeBuf(ac, 0.088, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.048, 1200, 4200, 0.18, 0.003, rnd);
      _addWarmNote(d, sr, 0.002, 1318.51, 0.072, 0.19, "celesta", rnd);
      _addWarmNote(d, sr, 0.01, 1975.53, 0.064, 0.13, "glass", rnd);
    }),

    // 1a-5. Нуль: сингулярность Бездны (бархатный гравитационный «вумп» + тёмный шёпот)
    tearVoid: _bakeBuf(ac, 0.1, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.085, 250, 88, 0.3, 0.005, 1.5);
      _addBodyThump(d, sr, 0.0, 0.075, 145, 54, 0.28);
      _addSoftNoise(d, sr, 0.006, 0.07, 320, 1450, 0.2, 0.006, rnd);
    }),

    // 1b. Ближний бой — тяжёлый взмах молота / колокола / электро-ключа
    meleeHeavy: _bakeBuf(ac, 0.145, (d, sr) => {
      _addBodyThump(d, sr, 0.012, 0.11, 165, 52, 0.42);
      _addSoftNoise(d, sr, 0, 0.095, 190, 880, 0.36, 0.008, rnd);
      _addWarmNote(d, sr, 0.015, 220, 0.11, 0.16, "marimba", rnd);
    }),

    // 1c. Ближний бой — быстрый свист косы / парных кинжалов
    meleeSlash: _bakeBuf(ac, 0.105, (d, sr) => {
      _addSoftNoise(d, sr, 0, 0.085, 650, 3200, 0.34, 0.004, rnd);
      _addBodyThump(d, sr, 0.006, 0.05, 290, 110, 0.22);
    }),

    // 1d. Ближний бой — резкий укол ледяного копья
    meleeThrust: _bakeBuf(ac, 0.115, (d, sr) => {
      _addSoftNoise(d, sr, 0, 0.075, 820, 3800, 0.3, 0.003, rnd);
      _addWarmNote(d, sr, 0.008, 1046.5, 0.085, 0.18, "glass", rnd);
    }),

    // 1e. Удар меча/клинка/копья о каменную стену: звонкий металлический лязг + отскок о камень
    wallClangBlade: _bakeBuf(ac, 0.16, (d, sr) => {
      _addBodyThump(d, sr, 0, 0.048, 260, 95, 0.32);
      _addSoftNoise(d, sr, 0, 0.055, 1600, 6200, 0.38, 0.001, rnd);
      _addWarmNote(d, sr, 0.001, 1480, 0.125, 0.28, "glass", rnd);
      _addWarmNote(d, sr, 0.002, 2245, 0.095, 0.22, "glass", rnd);
      _addWarmNote(d, sr, 0.003, 3190, 0.06, 0.14, "glass", rnd);
    }),

    // 1f. Удар молота/колокола/ключа о каменную стену: тяжёлый каменный стук + бронзовый отзвук
    wallClangHeavy: _bakeBuf(ac, 0.18, (d, sr) => {
      _addBodyThump(d, sr, 0, 0.085, 190, 58, 0.44);
      _addSoftNoise(d, sr, 0, 0.07, 700, 3400, 0.34, 0.002, rnd);
      _addWarmNote(d, sr, 0.002, 620, 0.13, 0.22, "glass", rnd);
      _addWarmNote(d, sr, 0.004, 1185, 0.09, 0.16, "glass", rnd);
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

    // 4. Урон по герою: чёткий удар в корпус + хлёсткий хруст доспеха + резкий нисходящий импульс боли (хорошо читается в бою)
    hurt: _bakeBuf(ac, 0.26, (d, sr) => {
      _addBodyThump(d, sr, 0, 0.17, 185, 52, 0.62);
      _addSoftNoise(d, sr, 0, 0.095, 520, 2800, 0.56, 0.0015, rnd);
      _addSweepTone(d, sr, 0.0, 0.15, 440, 165, 0.38, 0.003, 1.5);
      _addSweepTone(d, sr, 0.002, 0.068, 960, 420, 0.24, 0.002, 1.9);
      _addWarmNote(d, sr, 0.012, 196, 0.14, 0.18, "marimba", rnd);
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

    // 16. Луч Горнила / Пирии: ровный бархатный гул пламени (приятный, не жужжит)
    brimstone: _bakeBuf(ac, 0.5, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.45, 140, 1050, 0.44, 0.028, rnd);
      _addBodyThump(d, sr, 0.0, 0.42, 92, 58, 0.28);
    }),

    // 16b. Электролуч Громобоя: чистый искровой дуговой разряд с мягким гулом катушки
    brimstoneVolt: _bakeBuf(ac, 0.42, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.12, 190, 74, 0.26);
      _addSoftNoise(d, sr, 0.0, 0.34, 950, 3900, 0.34, 0.008, rnd);
      _addSweepTone(d, sr, 0.0, 0.26, 680, 290, 0.2, 0.004, 1.5);
      _addGlassShards(d, sr, 0.01, 5, 0.22, 1650, 0.12, rnd);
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

    // --- ГАРМОНИЧНЫЕ ЗВУКИ СУЩЕСТВ (В ЕДИНОЙ МЯГКОЙ ПАЛИТРЕ ИГРЫ) ---
    m_buzz: _bakeBuf(ac, 0.16, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.14, 340, 1250, 0.24, 0.014, rnd);
      _addWarmNote(d, sr, 0.01, 293.66, 0.12, 0.16, "marimba", rnd);
    }),
    m_shuffle: _bakeBuf(ac, 0.16, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.13, 128, 52, 0.34);
      _addSoftNoise(d, sr, 0.01, 0.12, 110, 520, 0.22, 0.012, rnd);
    }),
    m_spit: _bakeBuf(ac, 0.14, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.09, 310, 135, 0.26);
      _addSoftNoise(d, sr, 0.015, 0.1, 520, 1600, 0.24, 0.004, rnd);
    }),
    m_hop: _bakeBuf(ac, 0.13, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.08, 165, 320, 0.24);
      _addWarmNote(d, sr, 0.008, 392.0, 0.08, 0.15, "marimba", rnd);
    }),
    m_fuse: _bakeBuf(ac, 0.2, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.14, 145, 58, 0.3);
      _addSoftNoise(d, sr, 0.01, 0.17, 720, 2100, 0.22, 0.008, rnd);
    }),
    m_bow: _bakeBuf(ac, 0.17, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 440.0, 0.11, 0.22, "marimba", rnd);
      _addSoftNoise(d, sr, 0.02, 0.12, 680, 1950, 0.24, 0.004, rnd);
    }),
    m_wraith: _bakeBuf(ac, 0.28, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 523.25, 0.24, 0.2, "glass", rnd);
      _addWarmNote(d, sr, 0.04, 622.25, 0.22, 0.16, "glass", rnd);
      _addSoftNoise(d, sr, 0.0, 0.2, 260, 920, 0.14, 0.03, rnd);
    }),
    m_tick: _bakeBuf(ac, 0.11, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 880.0, 0.055, 0.22, "celesta", rnd);
      _addWarmNote(d, sr, 0.045, 659.25, 0.055, 0.18, "marimba", rnd);
    }),
    m_frost: _bakeBuf(ac, 0.24, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 987.77, 0.18, 0.2, "celesta", rnd);
      _addWarmNote(d, sr, 0.03, 1318.51, 0.19, 0.16, "glass", rnd);
    }),
    m_ember: _bakeBuf(ac, 0.22, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.15, 135, 52, 0.3);
      _addSoftNoise(d, sr, 0.0, 0.19, 220, 1250, 0.28, 0.012, rnd);
    }),
    m_bell: _bakeBuf(ac, 0.34, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 392.0, 0.3, 0.24, "glass", rnd);
      _addWarmNote(d, sr, 0.012, 587.33, 0.24, 0.16, "celesta", rnd);
    }),
    m_void: _bakeBuf(ac, 0.28, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.2, 118, 44, 0.32);
      _addWarmNote(d, sr, 0.015, 246.94, 0.24, 0.2, "glass", rnd);
      _addWarmNote(d, sr, 0.05, 369.99, 0.2, 0.14, "celesta", rnd);
    }),
    m_die_soft: _bakeBuf(ac, 0.18, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.14, 195, 62, 0.3);
      _addSoftNoise(d, sr, 0.01, 0.14, 180, 960, 0.22, 0.005, rnd);
    }),
    m_die_stone: _bakeBuf(ac, 0.22, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.16, 138, 46, 0.34);
      _addWarmNote(d, sr, 0.01, 329.63, 0.15, 0.16, "marimba", rnd);
      _addSoftNoise(d, sr, 0.01, 0.16, 240, 1150, 0.2, 0.004, rnd);
    }),
  };
}

function _playSample(
  name,
  gainVal = 0.65,
  rateJitter = 0.05,
  delaySend = 0,
  minGapMs = 0,
  basePitch = 1.0,
  throttleKey = null,
) {
  if (gameSettings.sfxEnabled === false) return;
  const vol = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
  if (vol <= 0.001) return;
  const tKey = throttleKey || name;
  if (minGapMs > 0) {
    const nowMs = performance.now();
    const last = audioLastPlay.get(tKey) || 0;
    if (nowMs - last < minGapMs) return;
    audioLastPlay.set(tKey, nowMs);
  }
  const ac = ensureAudio();
  if (!ac) return;
  try {
    _initAudioEngine(ac);
    const buf = audioBank && audioBank[name];
    if (!buf) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value =
      basePitch *
      (rateJitter > 0 ? 1 + (Math.random() * 2 - 1) * rateJitter : 1);
    const gDry = ac.createGain();
    gDry.gain.value = gainVal * vol;
    src.connect(gDry);
    gDry.connect(audioDryBus);
    let gDel = null;
    if (delaySend > 0 && audioDelayBus) {
      gDel = ac.createGain();
      gDel.gain.value = gainVal * vol * delaySend;
      src.connect(gDel);
      gDel.connect(audioDelayBus);
    }
    src.onended = () => {
      try {
        src.disconnect();
        gDry.disconnect();
        if (gDel) gDel.disconnect();
      } catch (_) {}
    };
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
  tear: (charId = null) => {
    if (charId === "alchemist") _playSample("tearAlchemist", 0.25, 0.09, 0.03, 52);
    else if (charId === "chronomancer") _playSample("tearChrono", 0.23, 0.08, 0.04, 52);
    else if (charId === "thornweaver") _playSample("tearThorn", 0.24, 0.1, 0.01, 50);
    else if (charId === "stargazer") _playSample("tearAstra", 0.22, 0.07, 0.06, 54);
    else if (charId === "void_harbinger") _playSample("tearVoid", 0.26, 0.08, 0.04, 56);
    else _playSample("tear", 0.24, 0.09, 0.0, 48);
  },
  melee: (style = "hammer") => {
    if (style === "scythe" || style === "dagger") {
      _playSample("meleeSlash", 0.3, 0.08, 0.02, 55, style === "dagger" ? 1.18 : 0.94);
    } else if (style === "lance") {
      _playSample("meleeThrust", 0.3, 0.07, 0.04, 55, 1.02);
    } else {
      _playSample("meleeHeavy", 0.34, 0.07, 0.04, 65, style === "bell" ? 1.12 : style === "wrench" ? 1.05 : 0.88);
    }
  },
  wallClang: (style = "hammer") => {
    if (style === "scythe" || style === "dagger" || style === "lance") {
      const pitch = style === "dagger" ? 1.18 : style === "lance" ? 1.08 : 0.96;
      _playSample("wallClangBlade", 0.34, 0.09, 0.03, 95, pitch);
    } else {
      const pitch = style === "bell" ? 1.14 : style === "wrench" ? 1.04 : 0.86;
      _playSample("wallClangHeavy", 0.36, 0.08, 0.04, 105, pitch);
    }
  },
  brimstone: (style = null) => {
    if (style === "volt") _playSample("brimstoneVolt", 0.32, 0.06, 0.08, 90);
    else _playSample("brimstone", 0.34, 0.04, 0.1, 95);
  },
  hit: () => _playSample("hit", 0.28, 0.11, 0.0, 38),
  crit: () => _playSample("crit", 0.32, 0.05, 0.08, 42),
  hurt: () => _playSample("hurt", 0.56, 0.05, 0.06, 85),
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
  ability(abId, volMul = 1.0, isPreview = false) {
    _playAbilitySample(abId, volMul, isPreview);
  },
  boss(bossRef, ev = "attack") {
    _playBossSample(bossRef, ev);
  },
  mobAbility(kind, pitch = 1.0) {
    _playMobAbilitySample(kind, pitch);
  },
  enemy(kind, ev = "attack") {
    const prof = ENEMY_SOUND_PROFILE[kind] || ENEMY_SOUND_PROFILE.gaper;
    if (ev === "death") {
      _playSample(
        prof.die,
        0.2,
        0.07,
        0.06,
        75,
        prof.pitch * 0.94,
        `ed_${kind}`,
      );
    } else if (ev === "move") {
      _playSample(
        prof.move || prof.atk,
        0.14,
        0.09,
        0.04,
        150,
        prof.pitch * 1.05,
        `em_${kind}`,
      );
    } else {
      _playSample(
        prof.atk,
        0.19,
        0.07,
        0.08,
        110,
        prof.pitch,
        `ea_${kind}`,
      );
    }
  },
};

// Ленивый кеш тематических звуков для всех 36 способностей героев (мягкая палитра игры, не громкие)
const abilityAudioCache = new Map();
let activePreviewVoice = null;

const ABILITY_SFX_META = {
  acid_flask: { gain: 0.27, delay: 0.09, jitter: 0.04 },
  mercury_dash: { gain: 0.25, delay: 0.1, jitter: 0.05 },
  philosopher_transmute: { gain: 0.26, delay: 0.18, jitter: 0.02 },
  bell_aegis: { gain: 0.28, delay: 0.2, jitter: 0.015 },
  iron_toll: { gain: 0.3, delay: 0.22, jitter: 0.015 },
  bastion_oath: { gain: 0.28, delay: 0.08, jitter: 0.04 },
  time_snare: { gain: 0.26, delay: 0.18, jitter: 0.015 },
  pendulum_ray: { gain: 0.26, delay: 0.16, jitter: 0.02 },
  clock_rewind: { gain: 0.26, delay: 0.12, jitter: 0.02 },
  molten_lance: { gain: 0.26, delay: 0.1, jitter: 0.04 },
  cinder_ring: { gain: 0.28, delay: 0.1, jitter: 0.04 },
  kiln_overdrive: { gain: 0.28, delay: 0.14, jitter: 0.02 },
  briar_volley: { gain: 0.25, delay: 0.06, jitter: 0.05 },
  spore_bloom: { gain: 0.27, delay: 0.1, jitter: 0.04 },
  root_carapace: { gain: 0.26, delay: 0.14, jitter: 0.03 },
  prism_blink: { gain: 0.25, delay: 0.14, jitter: 0.03 },
  shard_fan: { gain: 0.25, delay: 0.1, jitter: 0.04 },
  refraction: { gain: 0.25, delay: 0.18, jitter: 0.02 },
  arc_pylon: { gain: 0.27, delay: 0.1, jitter: 0.04 },
  magnetic_pulse: { gain: 0.27, delay: 0.12, jitter: 0.03 },
  overcharge_coil: { gain: 0.26, delay: 0.12, jitter: 0.03 },
  gravity_well: { gain: 0.28, delay: 0.16, jitter: 0.02 },
  comet_rain: { gain: 0.27, delay: 0.16, jitter: 0.03 },
  eclipse_nova: { gain: 0.27, delay: 0.2, jitter: 0.02 },
  glacier_lance: { gain: 0.26, delay: 0.12, jitter: 0.04 },
  blizzard_ward: { gain: 0.26, delay: 0.16, jitter: 0.03 },
  permafrost_fall: { gain: 0.28, delay: 0.12, jitter: 0.03 },
  crimson_scythe: { gain: 0.26, delay: 0.08, jitter: 0.05 },
  sanguine_call: { gain: 0.27, delay: 0.14, jitter: 0.02 },
  bat_swarm: { gain: 0.24, delay: 0.08, jitter: 0.04 },
  seismic_slam: { gain: 0.29, delay: 0.1, jitter: 0.03 },
  rune_bastion: { gain: 0.27, delay: 0.16, jitter: 0.02 },
  titan_shell: { gain: 0.28, delay: 0.16, jitter: 0.02 },
  void_rift: { gain: 0.27, delay: 0.18, jitter: 0.02 },
  null_step: { gain: 0.25, delay: 0.14, jitter: 0.03 },
  oblivion_ray: { gain: 0.28, delay: 0.16, jitter: 0.02 },
};

function _getAbilityBuffer(ac, abId) {
  if (abilityAudioCache.has(abId)) return abilityAudioCache.get(abId);
  let seed = 4109;
  for (let i = 0; i < abId.length; i++) {
    seed = (Math.imul(seed, 31) + abId.charCodeAt(i)) >>> 0;
  }
  const rnd = _seedRand(seed);
  let buf = null;

  switch (abId) {
    // --- 1. СОЛЬВЕР (АЛХИМИК) ---
    case "acid_flask":
      // Бросок -> разбитие стеклянной склянки -> шипение и пузырьки кислоты
      buf = _bakeBuf(ac, 0.62, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.08, 320, 1250, 0.22, 0.012, rnd);
        _addBodyThump(d, sr, 0.065, 0.045, 290, 120, 0.28);
        _addGlassShards(d, sr, 0.062, 8, 0.095, 1650, 0.16, rnd);
        _addSoftNoise(d, sr, 0.075, 0.48, 650, 2150, 0.34, 0.016, rnd);
        _addFizzBubbles(d, sr, 0.1, 0.44, 7, 290, 620, 0.11, rnd);
      });
      break;
    case "mercury_dash":
      // Жидкий ртутный рывок вверх + перелив капель
      buf = _bakeBuf(ac, 0.36, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.2, 260, 1300, 0.26, 0.018, rnd);
        _addSweepTone(d, sr, 0.01, 0.24, 240, 640, 0.26, 0.016, 1.5);
        _addWarmNote(d, sr, 0.06, 587.33, 0.14, 0.14, "glass", rnd);
        _addWarmNote(d, sr, 0.12, 783.99, 0.16, 0.14, "celesta", rnd);
        _addWarmNote(d, sr, 0.18, 880.0, 0.15, 0.12, "celesta", rnd);
      });
      break;
    case "philosopher_transmute":
      // Резонанс колбы-алембика и перелив золотых монет
      buf = _bakeBuf(ac, 0.64, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 293.66, 0.44, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.02, 440.0, 0.42, 0.18, "glass", rnd);
        _addWarmNote(d, sr, 0.08, 587.33, 0.18, 0.22, "marimba", rnd);
        _addWarmNote(d, sr, 0.15, 739.99, 0.2, 0.22, "celesta", rnd);
        _addWarmNote(d, sr, 0.22, 880.0, 0.24, 0.24, "celesta", rnd);
        _addWarmNote(d, sr, 0.3, 1174.66, 0.3, 0.2, "celesta", rnd);
      });
      break;

    // --- 2. БАСТИОН (СТРАЖ КОЛОКОЛА) ---
    case "bell_aegis":
      // Тёплый соборный бронзовый колокол Набата + резонансный купол
      buf = _bakeBuf(ac, 0.92, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.09, 130, 62, 0.26);
        _addBellTone(d, sr, 0.004, 220.0, 0.86, 0.44);
        _addWarmNote(d, sr, 0.02, 329.63, 0.72, 0.16, "glass", rnd);
        _addWarmNote(d, sr, 0.06, 440.0, 0.58, 0.12, "glass", rnd);
      });
      break;
    case "iron_toll":
      // Глубокий погребальный удар колокола + тяжёлая звуковая волна
      buf = _bakeBuf(ac, 1.05, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.26, 98, 42, 0.42);
        _addBellTone(d, sr, 0.006, 146.83, 0.98, 0.48);
        _addBellTone(d, sr, 0.02, 220.0, 0.64, 0.16);
        _addSoftNoise(d, sr, 0.01, 0.42, 70, 520, 0.26, 0.015, rnd);
      });
      break;
    case "bastion_oath":
      // Удар щитом твердыни и запуск каменных валунов
      buf = _bakeBuf(ac, 0.48, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.14, 135, 48, 0.42);
        _addSoftNoise(d, sr, 0.0, 0.26, 65, 580, 0.34, 0.006, rnd);
        _addBodyThump(d, sr, 0.09, 0.11, 120, 52, 0.28);
        _addWarmNote(d, sr, 0.04, 196.0, 0.16, 0.2, "marimba", rnd);
        _addWarmNote(d, sr, 0.14, 164.81, 0.18, 0.18, "marimba", rnd);
        _addWarmNote(d, sr, 0.23, 146.83, 0.2, 0.16, "marimba", rnd);
      });
      break;

    // --- 3. ХРОНАР (ЧАСОВЩИК) ---
    case "time_snare":
      // Замедляющееся тик-так часов и хрустальная остановка времени
      buf = _bakeBuf(ac, 0.82, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 1046.5, 0.045, 0.24, "celesta", rnd);
        _addWarmNote(d, sr, 0.1, 783.99, 0.055, 0.24, "marimba", rnd);
        _addWarmNote(d, sr, 0.25, 587.33, 0.08, 0.22, "marimba", rnd);
        _addSweepTone(d, sr, 0.12, 0.62, 523.25, 196.0, 0.24, 0.04, 1.3);
        _addWarmNote(d, sr, 0.22, 293.66, 0.56, 0.22, "glass", rnd);
        _addWarmNote(d, sr, 0.25, 440.0, 0.52, 0.16, "glass", rnd);
      });
      break;
    case "pendulum_ray":
      // Бой золотого маятника + сфокусированный луч
      buf = _bakeBuf(ac, 0.58, (d, sr) => {
        _addBellTone(d, sr, 0.0, 440.0, 0.34, 0.28);
        _addSweepTone(d, sr, 0.04, 0.44, 587.33, 293.66, 0.26, 0.02, 1.4);
        _addSoftNoise(d, sr, 0.03, 0.38, 280, 1450, 0.24, 0.02, rnd);
      });
      break;
    case "clock_rewind":
      // Ускоренное обратное тиканье + плавный реверс-свип назад во времени
      buf = _bakeBuf(ac, 0.52, (d, sr) => {
        const times = [0.0, 0.075, 0.135, 0.185, 0.225, 0.26];
        const freqs = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
        for (let k = 0; k < times.length; k++) {
          _addWarmNote(d, sr, times[k], freqs[k], 0.045, 0.2, "celesta", rnd);
        }
        _addSweepTone(d, sr, 0.02, 0.34, 190, 680, 0.26, 0.08, 1.2);
        _addSoftNoise(d, sr, 0.18, 0.24, 340, 1550, 0.22, 0.03, rnd);
      });
      break;

    // --- 4. ПИРИЯ (СТЕКЛОДУВ ПЕПЛА) ---
    case "molten_lance":
      // Вспышка факела + поющее копьё расплавленного стекла
      buf = _bakeBuf(ac, 0.44, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.3, 180, 1250, 0.34, 0.012, rnd);
        _addSweepTone(d, sr, 0.01, 0.28, 720, 340, 0.24, 0.01, 1.5);
        _addWarmNote(d, sr, 0.015, 587.33, 0.26, 0.18, "glass", rnd);
      });
      break;
    case "cinder_ring":
      // Вспышка горна + кольцевой разлёт горячих стеклянных осколков
      buf = _bakeBuf(ac, 0.54, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.18, 130, 52, 0.36);
        _addSoftNoise(d, sr, 0.0, 0.38, 220, 1350, 0.34, 0.01, rnd);
        _addGlassShards(d, sr, 0.035, 7, 0.16, 1350, 0.16, rnd);
      });
      break;
    case "kiln_overdrive":
      // Гул раскалённого горнила + шипение закалки стекла и тёплый аккорд жара
      buf = _bakeBuf(ac, 0.72, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.36, 92, 58, 0.32);
        _addSoftNoise(d, sr, 0.0, 0.52, 160, 1050, 0.3, 0.035, rnd);
        _addSoftNoise(d, sr, 0.14, 0.44, 780, 2150, 0.24, 0.025, rnd);
        _addWarmNote(d, sr, 0.05, 293.66, 0.58, 0.22, "glass", rnd);
        _addWarmNote(d, sr, 0.09, 440.0, 0.54, 0.18, "glass", rnd);
      });
      break;

    // --- 5. ВЕРЕСК (ТКАЧ ТЕРНИЙ) ---
    case "briar_volley":
      // Веер из 5 колючих деревянных щелчков шипов + шелест
      buf = _bakeBuf(ac, 0.34, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.24, 380, 1650, 0.24, 0.01, rnd);
        const notes = [349.23, 392.0, 440.0, 523.25, 440.0];
        for (let k = 0; k < notes.length; k++) {
          _addWarmNote(d, sr, k * 0.032, notes[k], 0.075, 0.22, "marimba", rnd);
        }
      });
      break;
    case "spore_bloom":
      // Мягкий хлопок бутона + пушистое облако спор + пузырьки яда
      buf = _bakeBuf(ac, 0.56, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.11, 200, 92, 0.34);
        _addSoftNoise(d, sr, 0.03, 0.44, 240, 1180, 0.34, 0.02, rnd);
        _addFizzBubbles(d, sr, 0.06, 0.42, 6, 300, 580, 0.12, rnd);
        _addWarmNote(d, sr, 0.02, 261.63, 0.26, 0.14, "marimba", rnd);
      });
      break;
    case "root_carapace":
      // Смыкание живых корней (деревянные ноты маримбы) + природный щит
      buf = _bakeBuf(ac, 0.62, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.16, 112, 48, 0.3);
        const roots = [174.61, 220.0, 261.63, 349.23];
        roots.forEach((f, idx) => {
          _addWarmNote(d, sr, idx * 0.055, f, 0.24, 0.24, "marimba", rnd);
        });
        _addWarmNote(d, sr, 0.16, 293.66, 0.42, 0.18, "glass", rnd);
      });
      break;

    // --- 6. МИРАЖ (ЗЕРКАЛЬЩИК) ---
    case "prism_blink":
      // Быстрая хрустальная вспышка-телепорт (исчезновение -> появление)
      buf = _bakeBuf(ac, 0.4, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 880.0, 0.16, 0.22, "celesta", rnd);
        _addWarmNote(d, sr, 0.015, 1318.51, 0.14, 0.16, "celesta", rnd);
        _addSoftNoise(d, sr, 0.02, 0.14, 520, 1950, 0.2, 0.01, rnd);
        _addWarmNote(d, sr, 0.11, 1174.66, 0.24, 0.22, "celesta", rnd);
        _addWarmNote(d, sr, 0.13, 1567.98, 0.2, 0.14, "glass", rnd);
      });
      break;
    case "shard_fan":
      // Острый, но бархатный веер звенящих зеркальных клинков
      buf = _bakeBuf(ac, 0.42, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.18, 620, 2100, 0.22, 0.008, rnd);
        _addGlassShards(d, sr, 0.01, 7, 0.16, 1550, 0.2, rnd);
      });
      break;
    case "refraction":
      // Двойной мерцающий стеклянный аккорд преломления света
      buf = _bakeBuf(ac, 0.68, (d, sr) => {
        _addSweepTone(d, sr, 0.0, 0.36, 440, 784, 0.18, 0.03, 1.4);
        _addWarmNote(d, sr, 0.02, 523.25, 0.56, 0.2, "glass", rnd);
        _addWarmNote(d, sr, 0.06, 659.25, 0.54, 0.2, "glass", rnd);
        _addWarmNote(d, sr, 0.11, 880.0, 0.5, 0.18, "celesta", rnd);
        _addWarmNote(d, sr, 0.16, 1046.5, 0.44, 0.14, "celesta", rnd);
      });
      break;

    // --- 7. ГРОМОБОЙ (МЕХАНИК ИСКР) ---
    case "arc_pylon":
      // 3 искровых дуги + приглушённый далёкий раскат грома
      buf = _bakeBuf(ac, 0.52, (d, sr) => {
        _addBodyThump(d, sr, 0.02, 0.34, 105, 42, 0.32);
        for (let k = 0; k < 3; k++) {
          const st = k * 0.068;
          _addSoftNoise(d, sr, st, 0.085, 880, 2450, 0.28, 0.003, rnd);
          _addWarmNote(d, sr, st + 0.005, 987.77 + k * 140, 0.09, 0.16, "celesta", rnd);
        }
      });
      break;
    case "magnetic_pulse":
      // Нарастающий электромагнитный гул стяжки + металлический щелчок
      buf = _bakeBuf(ac, 0.58, (d, sr) => {
        _addSweepTone(d, sr, 0.0, 0.36, 86, 260, 0.34, 0.03, 1.15);
        _addSweepTone(d, sr, 0.02, 0.34, 172, 520, 0.16, 0.04, 1.25);
        _addBodyThump(d, sr, 0.28, 0.14, 165, 58, 0.34);
        _addWarmNote(d, sr, 0.28, 392.0, 0.22, 0.2, "marimba", rnd);
      });
      break;
    case "overcharge_coil":
      // Раскрутка катушки Теслы + разлёт шаровых молний
      buf = _bakeBuf(ac, 0.54, (d, sr) => {
        _addSweepTone(d, sr, 0.0, 0.24, 220, 587.33, 0.22, 0.02, 1.3);
        const orbs = [587.33, 659.25, 783.99, 880.0];
        orbs.forEach((f, idx) => {
          const st = 0.08 + idx * 0.065;
          _addWarmNote(d, sr, st, f, 0.18, 0.18, "celesta", rnd);
          _addSoftNoise(d, sr, st, 0.07, 920, 2350, 0.16, 0.004, rnd);
        });
      });
      break;

    // --- 8. АСТРА (ЗВЕЗДОЧЁТ) ---
    case "gravity_well":
      // Глубокий космический вдох-втягивание и мягкое схлопывание воронки
      buf = _bakeBuf(ac, 0.78, (d, sr) => {
        _addSweepTone(d, sr, 0.0, 0.48, 165, 60, 0.34, 0.07, 1.15);
        _addSoftNoise(d, sr, 0.0, 0.46, 90, 680, 0.28, 0.09, rnd);
        _addBodyThump(d, sr, 0.36, 0.24, 115, 38, 0.38);
        _addWarmNote(d, sr, 0.34, 146.83, 0.4, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.37, 293.66, 0.36, 0.16, "glass", rnd);
      });
      break;
    case "comet_rain":
      // 3 падающих кометы: свист падения + мягкий удар + звёздный перезвон
      buf = _bakeBuf(ac, 0.72, (d, sr) => {
        const drops = [
          [0.0, 880, 240, 1046.5],
          [0.14, 784, 210, 880.0],
          [0.27, 987, 260, 1174.66],
        ];
        for (const [st, f1, f2, starF] of drops) {
          _addSweepTone(d, sr, st, 0.17, f1, f2, 0.18, 0.015, 1.4);
          _addBodyThump(d, sr, st + 0.14, 0.15, 110, 44, 0.28);
          _addWarmNote(d, sr, st + 0.15, starF, 0.24, 0.16, "celesta", rnd);
        }
      });
      break;
    case "eclipse_nova":
      // Торжественный аккорд затмения и кольцевой разлёт звёзд
      buf = _bakeBuf(ac, 0.76, (d, sr) => {
        _addWarmNote(d, sr, 0.0, 146.83, 0.66, 0.26, "glass", rnd);
        _addWarmNote(d, sr, 0.02, 220.0, 0.62, 0.2, "glass", rnd);
        const stars = [587.33, 698.46, 880.0, 1046.5, 1318.51];
        stars.forEach((f, idx) => {
          _addWarmNote(d, sr, 0.08 + idx * 0.055, f, 0.34, 0.17, "celesta", rnd);
        });
      });
      break;

    // --- 9. ВЬЮГА (ЛЕДЯНОЙ РЫЦАРЬ) ---
    case "glacier_lance":
      // Волна-домино вырастающих ледяных шипов-сталагмитов по линии
      buf = _bakeBuf(ac, 0.62, (d, sr) => {
        const freqs = [659.25, 783.99, 987.77, 1174.66, 1318.51];
        for (let k = 0; k < freqs.length; k++) {
          const st = k * 0.075;
          _addBodyThump(d, sr, st, 0.07, 170 + k * 14, 72, 0.2);
          _addWarmNote(d, sr, st + 0.005, freqs[k], 0.14, 0.17, "celesta", rnd);
          _addGlassShards(d, sr, st + 0.01, 2, 0.035, 1650 + k * 90, 0.11, rnd);
        }
      });
      break;
    case "blizzard_ward":
      // Вихрь снежного бурана + кристальный перелив кружащихся осколков
      buf = _bakeBuf(ac, 0.78, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.7, 280, 1580, 0.34, 0.07, rnd);
        _addSweepTone(d, sr, 0.02, 0.64, 392.0, 659.25, 0.14, 0.08, 1.3);
        _addWarmNote(d, sr, 0.06, 783.99, 0.44, 0.16, "celesta", rnd);
        _addWarmNote(d, sr, 0.16, 987.77, 0.46, 0.16, "glass", rnd);
        _addWarmNote(d, sr, 0.26, 1174.66, 0.42, 0.14, "celesta", rnd);
      });
      break;
    case "permafrost_fall":
      // Замыкание ледяных колонн-тюрьмы вокруг цели + хрустальный звон заморозки
      buf = _bakeBuf(ac, 0.68, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.15, 135, 52, 0.34);
        _addGlassShards(d, sr, 0.02, 7, 0.14, 1520, 0.18, rnd);
        _addWarmNote(d, sr, 0.06, 440.0, 0.54, 0.22, "glass", rnd);
        _addWarmNote(d, sr, 0.1, 659.25, 0.5, 0.18, "glass", rnd);
        _addWarmNote(d, sr, 0.16, 880.0, 0.42, 0.16, "celesta", rnd);
      });
      break;

    // --- 10. САНГВИН (ЖНЕЦ КРОВИ) ---
    case "crimson_scythe":
      // Широкий круговой взмах огромной косы со свистом лезвия
      buf = _bakeBuf(ac, 0.46, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.12, 165, 62, 0.28);
        _addSoftNoise(d, sr, 0.0, 0.32, 240, 1650, 0.38, 0.018, rnd);
        _addSweepTone(d, sr, 0.01, 0.28, 560, 175, 0.22, 0.012, 1.5);
        _addWarmNote(d, sr, 0.03, 523.25, 0.16, 0.12, "glass", rnd);
      });
      break;
    case "sanguine_call":
      // Протягивание кровавых уз-цепей + двойной пульс сердца
      buf = _bakeBuf(ac, 0.72, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.16, 94, 40, 0.4);
        _addBodyThump(d, sr, 0.15, 0.18, 86, 36, 0.36);
        _addSweepTone(d, sr, 0.04, 0.52, 185.0, 392.0, 0.2, 0.05, 1.3);
        _addWarmNote(d, sr, 0.08, 329.63, 0.44, 0.14, "glass", rnd);
        _addFizzBubbles(d, sr, 0.14, 0.46, 5, 220, 440, 0.09, rnd);
      });
      break;
    case "bat_swarm":
      // Трепетание крыльев стаи нетопырей + тихие писки эхолокации
      buf = _bakeBuf(ac, 0.52, (d, sr) => {
        for (let k = 0; k < 7; k++) {
          _addSoftNoise(d, sr, k * 0.052, 0.075, 190, 920, 0.26, 0.012, rnd);
        }
        _addSweepTone(d, sr, 0.05, 0.055, 1850, 1320, 0.065, 0.005, 1.4);
        _addSweepTone(d, sr, 0.17, 0.05, 2050, 1480, 0.06, 0.005, 1.4);
        _addSweepTone(d, sr, 0.29, 0.055, 1750, 1260, 0.055, 0.005, 1.4);
      });
      break;

    // --- 11. МОНОЛИТ (РУННЫЙ ГОЛЕМ) ---
    case "seismic_slam":
      // Удар о пол + бегущий раскат тектонических трещин
      buf = _bakeBuf(ac, 0.72, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.34, 96, 28, 0.48);
        _addSoftNoise(d, sr, 0.0, 0.54, 50, 480, 0.42, 0.006, rnd);
        _addWarmNote(d, sr, 0.09, 196.0, 0.14, 0.18, "marimba", rnd);
        _addWarmNote(d, sr, 0.18, 164.81, 0.16, 0.16, "marimba", rnd);
        _addWarmNote(d, sr, 0.27, 146.83, 0.2, 0.16, "marimba", rnd);
        _addWarmNote(d, sr, 0.36, 130.81, 0.22, 0.15, "marimba", rnd);
      });
      break;
    case "rune_bastion":
      // Призыв каменного рунного обелиска из-под земли + золотой рунический звон
      buf = _bakeBuf(ac, 0.68, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.24, 112, 42, 0.4);
        _addSoftNoise(d, sr, 0.0, 0.26, 65, 420, 0.28, 0.012, rnd);
        _addBellTone(d, sr, 0.05, 293.66, 0.56, 0.3);
        _addWarmNote(d, sr, 0.12, 440.0, 0.36, 0.18, "celesta", rnd);
        _addWarmNote(d, sr, 0.2, 587.33, 0.34, 0.15, "celesta", rnd);
      });
      break;
    case "titan_shell":
      // Тяжёлый бронированный таран-рывок каменного голема
      buf = _bakeBuf(ac, 0.58, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.22, 115, 36, 0.44);
        _addSoftNoise(d, sr, 0.0, 0.46, 85, 620, 0.38, 0.015, rnd);
        _addSweepTone(d, sr, 0.02, 0.38, 110, 68, 0.26, 0.02, 1.3);
        _addBodyThump(d, sr, 0.24, 0.22, 92, 30, 0.4);
      });
      break;

    // --- 12. НУЛЬ (ВЕСТНИК БЕЗДНЫ) ---
    case "void_rift":
      // Острый пространственный разрез реальности + пустотный гул трещины
      buf = _bakeBuf(ac, 0.66, (d, sr) => {
        _addSoftNoise(d, sr, 0.0, 0.22, 520, 2100, 0.3, 0.006, rnd);
        _addSweepTone(d, sr, 0.0, 0.2, 820, 195, 0.24, 0.008, 1.5);
        _addWarmNote(d, sr, 0.08, 185.0, 0.54, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.12, 277.18, 0.48, 0.18, "glass", rnd);
        _addWarmNote(d, sr, 0.18, 554.37, 0.34, 0.12, "celesta", rnd);
      });
      break;
    case "null_step":
      // Фазовый скачок + хрустальный звон отражения вражеских снарядов
      buf = _bakeBuf(ac, 0.52, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.1, 240, 74, 0.28);
        _addSweepTone(d, sr, 0.02, 0.26, 260, 780, 0.22, 0.015, 1.3);
        _addWarmNote(d, sr, 0.1, 554.37, 0.3, 0.2, "celesta", rnd);
        _addWarmNote(d, sr, 0.16, 739.99, 0.3, 0.18, "glass", rnd);
        _addWarmNote(d, sr, 0.22, 987.77, 0.26, 0.14, "celesta", rnd);
      });
      break;
    case "oblivion_ray":
      // Вращающийся крест пустоты: пульсирующий вихрь лезвий Небытия
      buf = _bakeBuf(ac, 0.72, (d, sr) => {
        _addBodyThump(d, sr, 0.0, 0.34, 96, 48, 0.3);
        for (let k = 0; k < 4; k++) {
          _addSoftNoise(d, sr, k * 0.13, 0.14, 240, 1280, 0.26, 0.018, rnd);
          _addSweepTone(d, sr, k * 0.13, 0.14, 340 - k * 25, 175, 0.16, 0.015, 1.3);
        }
        _addWarmNote(d, sr, 0.04, 246.94, 0.58, 0.2, "glass", rnd);
      });
      break;

    default:
      return null;
  }

  if (buf) abilityAudioCache.set(abId, buf);
  return buf;
}

function _playAbilitySample(abId, volMul = 1.0, isPreview = false) {
  if (gameSettings.sfxEnabled === false) return;
  const meta = ABILITY_SFX_META[abId];
  if (!meta) return;
  const vol = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
  if (vol <= 0.001) return;

  const minGapMs = isPreview ? 45 : 60;
  const tKey = isPreview ? `ab_prev_${abId}` : `ab_${abId}`;
  const nowMs = performance.now();
  const last = audioLastPlay.get(tKey) || 0;
  if (nowMs - last < minGapMs) return;
  audioLastPlay.set(tKey, nowMs);

  const ac = ensureAudio();
  if (!ac) return;
  try {
    _initAudioEngine(ac);
    const buf = _getAbilityBuffer(ac, abId);
    if (!buf) return;

    // При быстром переборе способностей в меню мягко заглушаем предыдущий звук превью
    if (isPreview && activePreviewVoice) {
      try {
        const prev = activePreviewVoice;
        const tNow = ac.currentTime;
        prev.gain.gain.cancelScheduledValues(tNow);
        prev.gain.gain.setTargetAtTime(0.0001, tNow, 0.015);
        prev.src.stop(tNow + 0.06);
      } catch (e) {}
      activePreviewVoice = null;
    }

    const src = ac.createBufferSource();
    src.buffer = buf;
    const jit = isPreview ? meta.jitter * 0.45 : meta.jitter;
    src.playbackRate.value = jit > 0 ? 1 + (Math.random() * 2 - 1) * jit : 1;

    const finalGain = meta.gain * vol * clamp(volMul, 0.15, 1.15);
    const gBus = ac.createGain();
    gBus.gain.value = finalGain;
    src.connect(gBus);
    gBus.connect(audioDryBus);
    let gDel = null;
    if (meta.delay > 0 && audioDelayBus) {
      gDel = ac.createGain();
      gDel.gain.value = meta.delay;
      gBus.connect(gDel);
      gDel.connect(audioDelayBus);
    }

    const voiceObj = isPreview ? { src, gain: gBus } : null;
    if (voiceObj) activePreviewVoice = voiceObj;
    src.onended = () => {
      if (voiceObj && activePreviewVoice === voiceObj) activePreviewVoice = null;
      try {
        src.disconnect();
        gBus.disconnect();
        if (gDel) gDel.disconnect();
      } catch (_) {}
    };
    src.start(ac.currentTime);
  } catch (e) {}
}


// Ленивый кеш звуков для всех 12 боссов (голос/сигнатура, фаза II, смерть, способности) и спецспособностей мобов
const bossAudioCache = new Map();

function _getBossKey(b) {
  if (!b) return "tier_0";
  if (typeof b === "string") return b;
  if (b.isFinalBoss && b.bossStyle) return b.bossStyle;
  return `tier_${(b.floorTier || 0) % 8}`;
}

const BOSS_PITCH_MAP = {
  tier_0: { pitch: 0.96, family: "hive" },     // Матка Ржавчины
  tier_1: { pitch: 0.78, family: "earth" },    // Обсидиановый Бурильщик
  tier_2: { pitch: 0.92, family: "bell" },     // Плакальщик Склепа
  tier_3: { pitch: 1.04, family: "clock" },    // Часовщик Бездны
  tier_4: { pitch: 1.18, family: "ice" },      // Хрустальная Вдова
  tier_5: { pitch: 0.72, family: "forge" },    // Кузнец Шлака
  tier_6: { pitch: 0.96, family: "eclipse" },  // Инквизитор Затмения
  tier_7: { pitch: 0.76, family: "void" },     // Левиафан Пустоты
  mother: { pitch: 0.9, family: "hive" },      // Матриарх Кокона
  gwyn: { pitch: 0.86, family: "solar" },      // Солярис, Король Пепла
  ancient: { pitch: 1.06, family: "monolith" },// Архитектор Монолита
  delirium: { pitch: 1.0, family: "void" },    // Архив Безумия
};

function _getBossBuffer(ac, cacheKey, family, ev) {
  if (bossAudioCache.has(cacheKey)) return bossAudioCache.get(cacheKey);
  let seed = 7331;
  for (let i = 0; i < cacheKey.length; i++) {
    seed = (Math.imul(seed, 31) + cacheKey.charCodeAt(i)) >>> 0;
  }
  const rnd = _seedRand(seed);
  let buf = null;

  if (ev === "phase2") {
    // Уникальный мощный рёв/аккорд перехода во II фазу для каждой семьи боссов
    buf = _bakeBuf(ac, 0.95, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.42, 95, 32, 0.46);
      _addSoftNoise(d, sr, 0.02, 0.56, 120, 980, 0.28, 0.04, rnd);
      if (family === "bell" || family === "eclipse") {
        _addBellTone(d, sr, 0.02, 164.81, 0.88, 0.42);
        _addBellTone(d, sr, 0.14, 246.94, 0.76, 0.24);
      } else if (family === "clock") {
        _addBellTone(d, sr, 0.0, 293.66, 0.72, 0.34);
        _addWarmNote(d, sr, 0.08, 440.0, 0.56, 0.22, "celesta", rnd);
        _addSweepTone(d, sr, 0.04, 0.62, 520, 175, 0.22, 0.03, 1.3);
      } else if (family === "ice") {
        _addGlassShards(d, sr, 0.02, 9, 0.24, 1520, 0.2, rnd);
        _addWarmNote(d, sr, 0.04, 587.33, 0.76, 0.26, "glass", rnd);
        _addWarmNote(d, sr, 0.12, 880.0, 0.7, 0.2, "celesta", rnd);
      } else if (family === "solar" || family === "forge") {
        _addBellTone(d, sr, 0.02, 196.0, 0.85, 0.36);
        _addWarmNote(d, sr, 0.08, 293.66, 0.72, 0.24, "glass", rnd);
        _addSweepTone(d, sr, 0.0, 0.52, 130, 310, 0.24, 0.05, 1.25);
      } else if (family === "monolith") {
        _addWarmNote(d, sr, 0.0, 220.0, 0.82, 0.28, "glass", rnd);
        _addWarmNote(d, sr, 0.06, 329.63, 0.78, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.14, 493.88, 0.72, 0.2, "celesta", rnd);
      } else if (family === "hive") {
        _addSweepTone(d, sr, 0.0, 0.48, 240, 520, 0.24, 0.03, 1.3);
        _addFizzBubbles(d, sr, 0.08, 0.65, 8, 240, 620, 0.13, rnd);
        _addWarmNote(d, sr, 0.06, 185.0, 0.64, 0.22, "marimba", rnd);
      } else {
        // earth / void
        _addSweepTone(d, sr, 0.0, 0.66, 145, 58, 0.34, 0.05, 1.2);
        _addWarmNote(d, sr, 0.08, 174.61, 0.78, 0.26, "glass", rnd);
        _addWarmNote(d, sr, 0.16, 261.63, 0.68, 0.18, "glass", rnd);
      }
    });
  } else if (ev === "death") {
    // Глубокий торжественно-драматичный звук повержения босса
    buf = _bakeBuf(ac, 1.25, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.52, 92, 26, 0.52);
      _addSoftNoise(d, sr, 0.0, 0.64, 55, 620, 0.36, 0.015, rnd);
      _addBellTone(d, sr, 0.04, 146.83, 1.05, 0.36);
      if (family === "ice") {
        _addGlassShards(d, sr, 0.06, 10, 0.36, 1380, 0.19, rnd);
      } else {
        _addWarmNote(d, sr, 0.12, 220.0, 0.85, 0.24, "glass", rnd);
        _addWarmNote(d, sr, 0.24, 293.66, 0.82, 0.2, "celesta", rnd);
      }
    });
  } else if (ev === "attack") {
    // Характерная подпись начала атаки каждого босса (короткая, не перекрывает эффекты)
    buf = _bakeBuf(ac, 0.36, (d, sr) => {
      if (family === "hive") {
        _addSweepTone(d, sr, 0.0, 0.24, 290, 155, 0.22, 0.012, 1.5);
        _addFizzBubbles(d, sr, 0.02, 0.26, 4, 280, 560, 0.11, rnd);
      } else if (family === "earth") {
        _addBodyThump(d, sr, 0.0, 0.24, 118, 42, 0.38);
        _addSoftNoise(d, sr, 0.0, 0.24, 60, 440, 0.28, 0.01, rnd);
      } else if (family === "bell") {
        _addBellTone(d, sr, 0.0, 220.0, 0.34, 0.28);
      } else if (family === "clock") {
        _addWarmNote(d, sr, 0.0, 880.0, 0.07, 0.22, "celesta", rnd);
        _addWarmNote(d, sr, 0.09, 659.25, 0.18, 0.22, "glass", rnd);
      } else if (family === "ice") {
        _addGlassShards(d, sr, 0.0, 5, 0.12, 1680, 0.17, rnd);
        _addWarmNote(d, sr, 0.02, 987.77, 0.22, 0.16, "celesta", rnd);
      } else if (family === "forge" || family === "solar") {
        _addBodyThump(d, sr, 0.0, 0.18, 128, 46, 0.34);
        _addSoftNoise(d, sr, 0.01, 0.26, 180, 1180, 0.28, 0.014, rnd);
        _addBellTone(d, sr, 0.02, 261.63, 0.28, 0.2);
      } else if (family === "eclipse") {
        _addBellTone(d, sr, 0.0, 293.66, 0.32, 0.24);
        _addSweepTone(d, sr, 0.02, 0.24, 440, 220, 0.16, 0.015, 1.4);
      } else if (family === "monolith") {
        _addWarmNote(d, sr, 0.0, 392.0, 0.28, 0.22, "glass", rnd);
        _addWarmNote(d, sr, 0.04, 587.33, 0.26, 0.18, "celesta", rnd);
      } else {
        // void
        _addSweepTone(d, sr, 0.0, 0.28, 195, 86, 0.26, 0.02, 1.3);
        _addWarmNote(d, sr, 0.02, 277.18, 0.26, 0.18, "glass", rnd);
      }
    });
  } else if (ev === "burrow_in") {
    buf = _bakeBuf(ac, 0.56, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.34, 112, 34, 0.44);
      _addSoftNoise(d, sr, 0.0, 0.48, 55, 520, 0.4, 0.015, rnd);
      _addSweepTone(d, sr, 0.04, 0.42, 160, 56, 0.24, 0.02, 1.4);
    });
  } else if (ev === "burrow_out") {
    buf = _bakeBuf(ac, 0.62, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.38, 128, 28, 0.54);
      _addSoftNoise(d, sr, 0.0, 0.52, 65, 760, 0.44, 0.008, rnd);
      _addWarmNote(d, sr, 0.04, 164.81, 0.24, 0.18, "marimba", rnd);
    });
  } else if (ev === "drill_drift") {
    buf = _bakeBuf(ac, 0.52, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.44, 92, 175, 0.3, 0.02, 1.2);
      _addSoftNoise(d, sr, 0.0, 0.46, 120, 920, 0.34, 0.02, rnd);
    });
  } else if (ev === "drill_bounce") {
    buf = _bakeBuf(ac, 0.26, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.2, 125, 42, 0.44);
      _addSoftNoise(d, sr, 0.0, 0.18, 80, 580, 0.32, 0.004, rnd);
    });
  } else if (ev === "jump_takeoff") {
    buf = _bakeBuf(ac, 0.3, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.14, 110, 260, 0.3);
      _addSoftNoise(d, sr, 0.02, 0.22, 220, 1200, 0.26, 0.02, rnd);
    });
  } else if (ev === "jump_land") {
    buf = _bakeBuf(ac, 0.54, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.4, 96, 26, 0.52);
      _addSoftNoise(d, sr, 0.0, 0.44, 48, 540, 0.42, 0.006, rnd);
    });
  } else if (ev === "dash_windup") {
    buf = _bakeBuf(ac, 0.34, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.3, 145, 340, 0.24, 0.04, 1.15);
      _addSoftNoise(d, sr, 0.02, 0.26, 260, 1100, 0.18, 0.04, rnd);
    });
  } else if (ev === "dash_go") {
    buf = _bakeBuf(ac, 0.36, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.14, 165, 58, 0.34);
      _addSoftNoise(d, sr, 0.0, 0.28, 220, 1450, 0.34, 0.01, rnd);
      _addSweepTone(d, sr, 0.01, 0.24, 380, 145, 0.2, 0.01, 1.5);
    });
  } else if (ev === "blink") {
    buf = _bakeBuf(ac, 0.36, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.2, 260, 740, 0.22, 0.012, 1.4);
      _addWarmNote(d, sr, 0.06, 659.25, 0.22, 0.2, "celesta", rnd);
      _addWarmNote(d, sr, 0.1, 987.77, 0.2, 0.16, "glass", rnd);
    });
  } else if (ev === "zigzag") {
    buf = _bakeBuf(ac, 0.28, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.22, 340, 1750, 0.32, 0.01, rnd);
      _addSweepTone(d, sr, 0.0, 0.2, 540, 210, 0.2, 0.008, 1.5);
    });
  } else if (ev === "pulse_ring") {
    buf = _bakeBuf(ac, 0.36, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.16, 155, 62, 0.3);
      _addWarmNote(d, sr, 0.01, 329.63, 0.28, 0.22, "glass", rnd);
      _addWarmNote(d, sr, 0.04, 493.88, 0.26, 0.16, "celesta", rnd);
    });
  } else if (ev === "void_rift") {
    buf = _bakeBuf(ac, 0.48, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.26, 560, 140, 0.24, 0.01, 1.4);
      _addSoftNoise(d, sr, 0.02, 0.34, 240, 1450, 0.26, 0.015, rnd);
      _addWarmNote(d, sr, 0.06, 220.0, 0.36, 0.2, "glass", rnd);
    });
  } else if (ev === "spiral_start" || ev === "spiral_rev") {
    buf = _bakeBuf(ac, 0.52, (d, sr) => {
      const up = ev === "spiral_rev";
      _addSweepTone(d, sr, 0.0, 0.42, up ? 220 : 520, up ? 580 : 210, 0.24, 0.03, 1.3);
      _addWarmNote(d, sr, 0.04, up ? 587.33 : 440.0, 0.38, 0.18, "celesta", rnd);
      _addWarmNote(d, sr, 0.14, up ? 880.0 : 329.63, 0.34, 0.16, "glass", rnd);
    });
  } else if (ev === "beam_warn") {
    buf = _bakeBuf(ac, 0.56, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.5, 180, 620, 0.2, 0.06, 1.1);
      _addWarmNote(d, sr, 0.08, 440.0, 0.42, 0.14, "glass", rnd);
    });
  } else if (ev === "beam_fire") {
    buf = _bakeBuf(ac, 0.58, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.4, 96, 52, 0.36);
      _addSoftNoise(d, sr, 0.0, 0.52, 160, 1380, 0.4, 0.02, rnd);
      _addSweepTone(d, sr, 0.0, 0.48, 320, 145, 0.22, 0.015, 1.35);
    });
  } else if (ev === "zone_warn") {
    buf = _bakeBuf(ac, 0.2, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 523.25, 0.16, 0.16, "celesta", rnd);
    });
  } else if (ev === "zone_pop") {
    buf = _bakeBuf(ac, 0.42, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.3, 108, 32, 0.44);
      _addSoftNoise(d, sr, 0.0, 0.34, 65, 680, 0.34, 0.008, rnd);
    });
  } else if (ev === "pull") {
    buf = _bakeBuf(ac, 0.72, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.62, 175, 62, 0.3, 0.08, 1.15);
      _addSoftNoise(d, sr, 0.0, 0.62, 85, 640, 0.24, 0.08, rnd);
    });
  } else if (ev === "summon") {
    buf = _bakeBuf(ac, 0.54, (d, sr) => {
      _addWarmNote(d, sr, 0.0, 329.63, 0.24, 0.2, "glass", rnd);
      _addWarmNote(d, sr, 0.08, 415.3, 0.28, 0.2, "glass", rnd);
      _addWarmNote(d, sr, 0.16, 523.25, 0.34, 0.18, "celesta", rnd);
    });
  } else if (ev === "burst") {
    buf = _bakeBuf(ac, 0.22, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.1, 210, 78, 0.26);
      _addSoftNoise(d, sr, 0.0, 0.14, 340, 1450, 0.24, 0.006, rnd);
    });
  } else if (ev === "champ_crimson_windup") {
    buf = _bakeBuf(ac, 0.4, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.35, 120, 260, 0.24, 0.04, 1.15);
      _addBodyThump(d, sr, 0.04, 0.18, 98, 44, 0.28);
    });
  } else if (ev === "champ_crimson_rally") {
    buf = _bakeBuf(ac, 0.44, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.22, 118, 42, 0.38);
      _addWarmNote(d, sr, 0.02, 220.0, 0.32, 0.22, "marimba", rnd);
      _addWarmNote(d, sr, 0.08, 329.63, 0.3, 0.18, "glass", rnd);
    });
  } else if (ev === "champ_swift_dash") {
    buf = _bakeBuf(ac, 0.22, (d, sr) => {
      _addSoftNoise(d, sr, 0.0, 0.18, 420, 1850, 0.26, 0.008, rnd);
      _addSweepTone(d, sr, 0.0, 0.16, 520, 880, 0.16, 0.008, 1.4);
    });
  } else if (ev === "champ_armored_shield") {
    buf = _bakeBuf(ac, 0.42, (d, sr) => {
      _addBellTone(d, sr, 0.0, 392.0, 0.38, 0.26);
      _addWarmNote(d, sr, 0.04, 587.33, 0.3, 0.16, "glass", rnd);
    });
  } else if (ev === "champ_armored_pulse") {
    buf = _bakeBuf(ac, 0.38, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.16, 165, 58, 0.32);
      _addBellTone(d, sr, 0.01, 293.66, 0.34, 0.28);
    });
  } else if (ev === "enemy_dash_windup") {
    buf = _bakeBuf(ac, 0.26, (d, sr) => {
      _addSweepTone(d, sr, 0.0, 0.22, 160, 310, 0.18, 0.03, 1.2);
    });
  } else if (ev === "enemy_death_burst") {
    buf = _bakeBuf(ac, 0.34, (d, sr) => {
      _addBodyThump(d, sr, 0.0, 0.22, 145, 42, 0.38);
      _addSoftNoise(d, sr, 0.0, 0.26, 180, 1280, 0.3, 0.006, rnd);
    });
  }

  if (buf) bossAudioCache.set(cacheKey, buf);
  return buf;
}

function _playBossSample(bossRef, ev = "attack") {
  if (gameSettings.sfxEnabled === false) return;
  const vol = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
  if (vol <= 0.001) return;
  const bKey = _getBossKey(bossRef);
  const prof = BOSS_PITCH_MAP[bKey] || BOSS_PITCH_MAP.tier_0;
  const cacheKey = ev === "phase2" || ev === "death" || ev === "attack" ? `${prof.family}_${ev}` : `ba_${ev}`;

  const minGap = ev === "zone_warn" ? 90 : ev === "burst" ? 85 : ev === "zone_pop" ? 75 : 70;
  const tKey = `boss_${ev}`;
  const nowMs = performance.now();
  const last = audioLastPlay.get(tKey) || 0;
  if (nowMs - last < minGap) return;
  audioLastPlay.set(tKey, nowMs);

  const ac = ensureAudio();
  if (!ac) return;
  try {
    _initAudioEngine(ac);
    const buf = _getBossBuffer(ac, cacheKey, prof.family, ev);
    if (!buf) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const jitter = ev === "phase2" || ev === "death" ? 0.02 : 0.05;
    src.playbackRate.value = prof.pitch * (1 + (Math.random() * 2 - 1) * jitter);
    const gainMap = {
      phase2: 0.38,
      death: 0.42,
      attack: 0.24,
      beam_fire: 0.32,
      beam_warn: 0.22,
      zone_warn: 0.16,
      zone_pop: 0.28,
      burrow_out: 0.36,
      jump_land: 0.36,
      pull: 0.26,
    };
    const baseGain = gainMap[ev] ?? 0.26;
    const gBus = ac.createGain();
    gBus.gain.value = baseGain * vol;
    src.connect(gBus);
    gBus.connect(audioDryBus);
    let gDel = null;
    if (audioDelayBus && (ev === "phase2" || ev === "death" || ev === "blink" || ev === "summon" || ev === "void_rift")) {
      gDel = ac.createGain();
      gDel.gain.value = 0.22;
      gBus.connect(gDel);
      gDel.connect(audioDelayBus);
    }
    src.onended = () => {
      try {
        src.disconnect();
        gBus.disconnect();
        if (gDel) gDel.disconnect();
      } catch (_) {}
    };
    src.start(ac.currentTime);
  } catch (e) {}
}

function _playMobAbilitySample(kind, pitch = 1.0) {
  if (gameSettings.sfxEnabled === false) return;
  const vol = clamp((gameSettings.sfxVolume ?? 100) / 100, 0, 1);
  if (vol <= 0.001) return;
  const nowMs = performance.now();
  const tKey = `ma_${kind}`;
  const last = audioLastPlay.get(tKey) || 0;
  if (nowMs - last < 80) return;
  audioLastPlay.set(tKey, nowMs);

  const ac = ensureAudio();
  if (!ac) return;
  try {
    _initAudioEngine(ac);
    const buf = _getBossBuffer(ac, `ma_${kind}`, "mob", kind);
    if (!buf) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch * (1 + (Math.random() * 2 - 1) * 0.06);
    const gBus = ac.createGain();
    gBus.gain.value = (kind === "enemy_dash_windup" ? 0.17 : 0.24) * vol;
    src.connect(gBus);
    gBus.connect(audioDryBus);
    src.onended = () => {
      try {
        src.disconnect();
        gBus.disconnect();
      } catch (_) {}
    };
    src.start(ac.currentTime);
  } catch (e) {}
}

// Уникальный гармоничный звуковой профиль для каждого из 32 видов существ
const ENEMY_SOUND_PROFILE = {
  // Этаж 1 — Подвал
  fly: { atk: "m_buzz", move: "m_buzz", die: "m_die_soft", pitch: 1.24 },
  gaper: { atk: "m_shuffle", move: "m_shuffle", die: "m_die_soft", pitch: 0.96 },
  hopper: { atk: "m_hop", move: "m_hop", die: "m_die_soft", pitch: 1.15 },
  spitter: { atk: "m_spit", move: "m_spit", die: "m_die_soft", pitch: 1.04 },
  // Этаж 2 — Пещеры
  clotty: { atk: "m_spit", move: "m_shuffle", die: "m_die_soft", pitch: 0.84 },
  cave_bat: { atk: "m_buzz", move: "m_buzz", die: "m_die_soft", pitch: 1.42 },
  stone_beetle: { atk: "m_hop", move: "m_shuffle", die: "m_die_stone", pitch: 0.78 },
  spore_shroom: { atk: "m_spit", move: "m_hop", die: "m_die_soft", pitch: 0.92 },
  // Этаж 3 — Катакомбы
  hollow: { atk: "m_shuffle", move: "m_shuffle", die: "m_die_stone", pitch: 0.88 },
  bomber: { atk: "m_fuse", move: "m_fuse", die: "m_fuse", pitch: 1.02 },
  bone_archer: { atk: "m_bow", move: "m_shuffle", die: "m_die_stone", pitch: 1.08 },
  crypt_wraith: { atk: "m_wraith", move: "m_wraith", die: "m_wraith", pitch: 1.0 },
  // Этаж 4 — Глубины
  cultist: { atk: "m_void", move: "m_wraith", die: "m_die_soft", pitch: 1.12 },
  turret: { atk: "m_void", move: "m_void", die: "m_die_stone", pitch: 1.04 },
  chrono_tick: { atk: "m_tick", move: "m_tick", die: "m_die_stone", pitch: 1.06 },
  deep_leech: { atk: "m_spit", move: "m_shuffle", die: "m_die_soft", pitch: 0.74 },
  // Этаж 5 — Ледяной Чертог
  frost_wisp: { atk: "m_frost", move: "m_frost", die: "m_frost", pitch: 1.16 },
  ice_golem: { atk: "m_shuffle", move: "m_shuffle", die: "m_die_stone", pitch: 0.68 },
  glacier_turret: { atk: "m_frost", move: "m_frost", die: "m_die_stone", pitch: 0.92 },
  snow_stalker: { atk: "m_hop", move: "m_hop", die: "m_die_soft", pitch: 1.28 },
  // Этаж 6 — Багровое Горнило
  cinder_imp: { atk: "m_ember", move: "m_hop", die: "m_die_soft", pitch: 1.32 },
  slag_brute: { atk: "m_ember", move: "m_shuffle", die: "m_die_stone", pitch: 0.72 },
  magma_slime: { atk: "m_fuse", move: "m_spit", die: "m_ember", pitch: 0.86 },
  forge_brazier: { atk: "m_ember", move: "m_ember", die: "m_die_stone", pitch: 0.96 },
  // Этаж 7 — Собор Теней
  shadow_acolyte: { atk: "m_wraith", move: "m_wraith", die: "m_wraith", pitch: 0.88 },
  bell_gargoyle: { atk: "m_bell", move: "m_buzz", die: "m_die_stone", pitch: 0.94 },
  censer_monk: { atk: "m_bell", move: "m_shuffle", die: "m_die_soft", pitch: 1.16 },
  stained_idol: { atk: "m_bell", move: "m_bell", die: "m_die_stone", pitch: 1.28 },
  // Этаж 8 — Бездна
  void_eye: { atk: "m_void", move: "m_wraith", die: "m_void", pitch: 1.26 },
  rift_hound: { atk: "m_void", move: "m_hop", die: "m_die_soft", pitch: 0.94 },
  abyss_weaver: { atk: "m_wraith", move: "m_void", die: "m_void", pitch: 0.82 },
  void_obelisk: { atk: "m_void", move: "m_void", die: "m_die_stone", pitch: 0.78 },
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
    if (
      muted ||
      appAudioSuspended ||
      document.hidden ||
      window.YaBridge?.isAudioBlocked() ||
      !gameSettings.musicEnabled
    ) {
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
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch (_) {}
      };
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
    window.removeEventListener("touchstart", _unlockMusicOnce);
    window.removeEventListener("keydown", _unlockMusicOnce);
  }
};
window.addEventListener("pointerdown", _unlockMusicOnce, { passive: true });
window.addEventListener("touchstart", _unlockMusicOnce, { passive: true });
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
    btn.dataset.tipMobile = muted ? "Звук и музыка: ВЫКЛ" : "Звук и музыка: ВКЛ";
    btn.classList.toggle("is-muted", muted);
  });
  const sfxChk = document.getElementById("opt-sfx-enabled");
  if (sfxChk) sfxChk.checked = gameSettings.sfxEnabled !== false;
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

  const shakeChk = document.getElementById("opt-screen-shake");
  if (shakeChk) shakeChk.checked = !!gameSettings.screenShake;
  if (!gameSettings.screenShake && window.game) {
    window.game.shakeTimer = 0;
    window.game.shakeMag = 0;
    window.game.camKick = 0;
  }

  gameSettings.gfxPreset = detectGfxPreset(gameSettings);
  document.querySelectorAll("#gfx-preset-group .fps-opt-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.preset === gameSettings.gfxPreset);
  });
  const customTag = document.getElementById("gfx-custom-badge");
  if (customTag) customTag.classList.toggle("hidden", gameSettings.gfxPreset !== "custom");

  const shChk = document.getElementById("opt-gfx-shadows");
  if (shChk) shChk.checked = !!gameSettings.gfxShadows;
  const postChk = document.getElementById("opt-gfx-postfx");
  if (postChk) postChk.checked = !!gameSettings.gfxPostFx;
  const fogChk = document.getElementById("opt-gfx-fog");
  if (fogChk) fogChk.checked = !!gameSettings.gfxFog;

  document.querySelectorAll("#gfx-scale-group .fps-opt-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.scale) === gameSettings.gfxScale);
  });
  document.querySelectorAll("#gfx-particles-group .fps-opt-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.particles) === gameSettings.gfxParticles);
  });

  if (window.renderer3d && typeof window.renderer3d.applyGraphicsSettings === "function") {
    window.renderer3d.applyGraphicsSettings();
  }
  if (typeof syncFpsPosition === "function") syncFpsPosition();
  syncAudioSettingsUI();
}

function toggleMute() {
  audioGestureUnlocked = true;
  muted = !muted;
  if (muted && audioCtx && audioCtx.state === "running") {
    audioCtx.suspend().catch(() => {});
  } else if (!muted && !appAudioSuspended && audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
    audioCtx.resume().catch(() => {});
  }
  syncAudioSettingsUI();
  if (!muted) music.unlock();
}

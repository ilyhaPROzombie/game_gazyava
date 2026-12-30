"use strict";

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
};

function loadKeybinds() {
  try {
    const saved = JSON.parse(
      localStorage.getItem("tears_dungeon_binds") || "{}",
    );
    const merged = { ...DEFAULT_BINDS };
    for (const k of Object.keys(DEFAULT_BINDS)) {
      if (typeof saved[k] === "string" && saved[k]) {
        merged[k] = saved[k];
      }
    }
    return merged;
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
  window.YaBridge?.scheduleCloudSave();
}

function formatKeyCode(code) {
  if (!code) return "—";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return "NUM" + code.slice(6);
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
    AltRight: "R-ALT",
    Enter: "ENTER",
    NumpadEnter: "NUM↵",
    NumpadAdd: "NUM+",
    NumpadSubtract: "NUM-",
    NumpadMultiply: "NUM*",
    NumpadDivide: "NUM/",
    NumpadDecimal: "NUM.",
    Backspace: "BKSP",
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
  };
  return map[code] || code.toUpperCase();
}

function isActionDown(action) {
  if (action === "restart" && touchInput.restartHold) return true;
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
  const rows = Object.entries(BIND_LABELS).map(([action, label]) => {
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
    return row;
  });
  if (typeof renderPagedSlider === "function") {
    const vsC = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 1000, h: window.innerHeight || 700 };
    const vwC = vsC.w || window.innerWidth || 1000;
    const vhC = vsC.h || window.innerHeight || 700;
    const cCols = vwC <= 780 ? 2 : vwC <= 1080 ? 3 : 4;
    const cRows = vhC <= 500 ? 2 : vhC <= 660 ? 3 : 4;
    renderPagedSlider(grid, rows, {
      key: "settings_controls",
      cols: cCols,
      rows: cRows,
      gap: "6px 8px",
      compact: true,
    });
  } else {
    grid.innerHTML = "";
    rows.forEach((r) => grid.appendChild(r));
  }
}

const SETTINGS_TABS = ["general", "effects", "audio", "controls"];
let activeSettingsTab = "general";

function switchSettingsTab(tab) {
  const mobileOnly = typeof isMobileLayout === "function" && isMobileLayout();
  let next = SETTINGS_TABS.includes(tab) ? tab : "general";
  if (mobileOnly && next === "controls") next = "general";
  if (next !== "general" && !document.getElementById(`tab-panel-${next}`)) {
    next = "general";
  }
  activeSettingsTab = next;
  listeningAction = null;

  document.getElementById("tab-btn-controls")?.classList.toggle("hidden", mobileOnly);

  SETTINGS_TABS.forEach((id) => {
    const isAct = id === activeSettingsTab;
    const btn = document.getElementById(`tab-btn-${id}`);
    const pnl = document.getElementById(`tab-panel-${id}`);
    if (btn) {
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
    }
    if (pnl) {
      pnl.classList.toggle("hidden", !isAct);
    }
  });

  if (activeSettingsTab === "controls") {
    renderControlsModal();
  } else {
    syncGameSettingsUI();
  }
  if (typeof fitSettingsModal === "function") {
    requestAnimationFrame(() => fitSettingsModal(false));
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
  if (typeof fitSettingsModal === "function") {
    requestAnimationFrame(() => fitSettingsModal(false));
  }
}

function closeControlsModal() {
  listeningAction = null;
  if (typeof fitSettingsModal === "function") fitSettingsModal(true);
  document.getElementById("controls-screen")?.classList.add("hidden");
  mountSettingsBody("menu-settings-mount", false);
  if (controlsReturnState === STATE.PAUSED) {
    if (net.role === "client") {
      if (clientLocalPauseOpen) {
        document.getElementById("pause-screen")?.classList.remove("hidden");
      } else if (gameState === STATE.PAUSED) {
        document
          .getElementById("client-pause-screen")
          ?.classList.remove("hidden");
      }
    } else if (gameState === STATE.PAUSED) {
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
  // Режим переназначения клавиши (системные модификаторы Ctrl/Alt/Meta запрещены)
  if (listeningAction) {
    e.preventDefault();
    if (
      [
        "ControlLeft",
        "ControlRight",
        "AltLeft",
        "AltRight",
        "MetaLeft",
        "MetaRight",
        "OSLeft",
        "OSRight",
        "CapsLock",
        "ContextMenu",
        "PrintScreen",
        "ScrollLock",
        "Pause",
        "NumLock",
      ].includes(e.code)
    ) {
      if (typeof sfx !== "undefined" && sfx && sfx.hurt) sfx.hurt();
      return;
    }
    if (e.code !== "Escape") {
      const prevCode = keybinds[listeningAction];
      for (const act of Object.keys(keybinds)) {
        if (act !== listeningAction && keybinds[act] === e.code) {
          keybinds[act] = prevCode;
        }
      }
      keybinds[listeningAction] = e.code;
      saveKeybinds();
      updateAbilityKeyLabels();
    }
    listeningAction = null;
    renderControlsModal();
    return;
  }

  // Не блокировать ввод текста в текстовые поля, но НЕ игнорировать клавиши из-за фокуса на чекбоксах/ползунках!
  if (e.target) {
    const tag = e.target.tagName;
    const inpType = (e.target.type || "").toLowerCase();
    if (
      tag === "TEXTAREA" ||
      (tag === "INPUT" &&
        ["text", "search", "password", "email", "url", "number"].includes(
          inpType,
        ))
    ) {
      return;
    }
  }

  // Не перехватываем системные сочетания клавиш ОС и браузера (Ctrl/Cmd/Alt + клавиша)
  if (e.ctrlKey || e.metaKey || e.altKey) return;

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
  if (e.repeat) return;

  const shootActions = ["shootUp", "shootDown", "shootLeft", "shootRight"];
  for (const act of shootActions) {
    if (e.code === keybinds[act]) {
      const idx = shootKeyStack.indexOf(act);
      if (idx !== -1) shootKeyStack.splice(idx, 1);
      shootKeyStack.push(act);
    }
  }

  if (e.code === "KeyM" && !Object.values(keybinds).includes("KeyM")) {
    toggleMute();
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
    const ctrlEl = document.getElementById("controls-screen");
    if (ctrlEl && !ctrlEl.classList.contains("hidden")) {
      closeControlsModal();
      return;
    }
    const tutDoneEl = document.getElementById("tutorial-complete-screen");
    if (tutDoneEl && !tutDoneEl.classList.contains("hidden")) {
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
    return;
  }

  const clientLocalPaused =
    window.game &&
    window.game.netRole === "client" &&
    typeof clientLocalPauseOpen !== "undefined" &&
    clientLocalPauseOpen;
  if (
    gameState === STATE.PLAYING &&
    window.game &&
    !touchItemsOpen &&
    !clientLocalPaused
  ) {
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
});

let autoPausedByVisibility = false;
const _inputResetHooks = [];

function registerInputResetHook(fn) {
  if (typeof fn === "function") _inputResetHooks.push(fn);
}

function clearAllActiveInputs() {
  for (const k of Object.keys(keys)) keys[k] = false;
  shootKeyStack.length = 0;
  touchInput.mx = 0;
  touchInput.my = 0;
  touchInput.sx = 0;
  touchInput.sy = 0;
  touchInput.roll = false;
  touchInput.restartHold = false;
  rHoldTimer = 0;
  rHoldLocked = false;
  if (listeningAction) {
    listeningAction = null;
    renderControlsModal();
  }
  document.getElementById("btn-coop-restart")?.classList.remove("is-holding");
  for (let i = 0; i < _inputResetHooks.length; i++) {
    try {
      _inputResetHooks[i]();
    } catch (_) {}
  }
}

function handleAppSuspend() {
  clearAllActiveInputs();
  if (typeof net !== "undefined" && net && net.role === "client" && net.conn && net.conn.open) {
    net.lastInputSent = { mx: 0, my: 0, sx: 0, sy: 0, restartHold: false };
    net.pendingRoll = false;
    net._clientSend(
      {
        type: "input",
        epoch: net.runEpoch || 0,
        seq: ++net.inputSeq,
        mx: 0,
        my: 0,
        sx: 0,
        sy: 0,
        roll: false,
        restartHold: false,
      },
      false,
      false,
    );
  }
  appAudioSuspended = true;
  window.YaBridge?.gameplayStop();
  if (audioCtx && audioCtx.state === "running") {
    audioCtx.suspend().catch(() => {});
  }
  if (typeof music !== "undefined" && music) music.syncVolume();
  if (
    (gameState === STATE.PLAYING || gameState === STATE.PAUSED) &&
    window.game &&
    window.game.netRole !== "client"
  ) {
    saveRunSnapshot(window.game, "suspend");
  }
  const adBusy = !!window.YaBridge?.isAdBusy?.();
  if (
    !adBusy &&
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
  if (document.hidden || window.YaBridge?.isAudioBlocked()) return;
  if (typeof net !== "undefined" && net) {
    if (net.role === "host") {
      const now = performance.now();
      net._hostResumeGraceUntil = now + 5000;
      for (const entry of net.conns.values()) entry.lastSeen = now;
    } else if (net.role === "client" && net.conn && net.conn.open) {
      net.requestFullSync();
    }
  }
  appAudioSuspended = false;
  if (!muted && audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
    audioCtx.resume().catch(() => {});
  }
  if (typeof music !== "undefined" && music) music.syncVolume();
  if (autoPausedByVisibility) {
    autoPausedByVisibility = false;
    const ctrlEl = document.getElementById("controls-screen");
    const settingsHidden = !ctrlEl || ctrlEl.classList.contains("hidden");
    const tutEl = document.getElementById("tutorial-complete-screen");
    const tutDoneHidden = !tutEl || tutEl.classList.contains("hidden");
    if (
      gameState === STATE.PAUSED &&
      settingsHidden &&
      tutDoneHidden &&
      (!window.game || window.game.netRole !== "client")
    ) {
      setGamePaused(false);
    }
  }
  if (gameState === STATE.PLAYING) {
    window.YaBridge?.gameplayStart();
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
window.addEventListener("pagehide", () => {
  handleAppSuspend();
});

// Виртуальные джойстики (мультитач + мышь для теста) и 4-сторонняя атака
const touchInput = { mx: 0, my: 0, sx: 0, sy: 0, roll: false, restartHold: false };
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
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      resetStick();
      return;
    }
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(1, rect.width * 0.34);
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
  registerInputResetHook(resetStick);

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

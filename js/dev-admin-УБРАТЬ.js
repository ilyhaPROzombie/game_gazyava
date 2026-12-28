"use strict";

// ====================================================================
// ЛОКАЛЬНАЯ АДМИН-ПАНЕЛЬ ДЛЯ ТЕСТОВ (ТОЛЬКО LOCALHOST / LIVE SERVER)
// Отдельный файл — не включайте его в финальный ZIP для Яндекс Игр.
// Даже при случайном подключении на проде полностью отключается.
// ====================================================================
(function initDevAdminPanel() {
  const host = (window.location && window.location.hostname) || "";
  const proto = (window.location && window.location.protocol) || "";
  const isLocalHost =
    proto === "file:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "";

  if (!isLocalHost) return;
  if (window.__DEV_ADMIN_MOUNTED__) {
    window.__DEV_ADMIN_TOGGLE__?.(true);
    return;
  }
  window.__DEV_ADMIN_MOUNTED__ = true;

  const ENEMY_CATALOG = [
    ["gaper", "Бродяга"],
    ["fly", "Муха"],
    ["hopper", "Паук-прыгун"],
    ["spitter", "Плевака"],
    ["clotty", "Сгусток"],
    ["hollow", "Полый рыцарь"],
    ["cultist", "Культист"],
    ["turret", "Обелиск"],
    ["bomber", "Подрывник"],
    ["cave_bat", "Пещерная мышь"],
    ["stone_beetle", "Каменный жук"],
    ["spore_shroom", "Споровик"],
    ["bone_archer", "Костяной лучник"],
    ["crypt_wraith", "Призрак склепа"],
    ["chrono_tick", "Часовой клещ"],
    ["deep_leech", "Глубинная пиявка"],
    ["frost_wisp", "Ледяной огонёк"],
    ["ice_golem", "Ледяной голем"],
    ["glacier_turret", "Ледяной шпиль"],
    ["snow_stalker", "Снежный хищник"],
    ["cinder_imp", "Угольный бес"],
    ["slag_brute", "Шлаковый громила"],
    ["magma_slime", "Магмовый слизень"],
    ["forge_brazier", "Жаровня горна"],
    ["shadow_acolyte", "Адепт теней"],
    ["bell_gargoyle", "Соборная горгулья"],
    ["censer_monk", "Монах с кадилом"],
    ["stained_idol", "Витражный идол"],
    ["void_eye", "Око пустоты"],
    ["rift_hound", "Гончая разлома"],
    ["abyss_weaver", "Ткач бездны"],
    ["void_obelisk", "Монолит бездны"],
  ];

  const state = {
    open: false,
    tab: "items",
    itemQuery: "",
    itemRarity: "all",
    enemyQuery: "",
    champMode: "none",
    spawnCount: 1,
    galleryPage: 0,
    godMode: false,
    infMana: false,
    noCd: false,
  };

  function getGame() {
    return window.game || null;
  }

  function getActor() {
    const g = getGame();
    if (!g) return null;
    return g.getLocalPlayer ? g.getLocalPlayer() : g.player;
  }

  function toast(msg, color = "#80ed99") {
    const el = document.getElementById("dev-adm-toast");
    if (!el) return;
    el.textContent = msg;
    el.style.color = color;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2000);
  }

  // Фоновый тик читов (God Mode / бесконечная мана / без КД)
  setInterval(() => {
    const g = getGame();
    const p = getActor();
    if (!g || !p) return;
    if (state.godMode) {
      p.invuln = Math.max(p.invuln || 0, 0.5);
      p.isGhost = false;
      if (p.maxHp > 0 && p.hp < p.maxHp) p.hp = p.maxHp;
      if (p.maxHp === 0 && (p.soulHearts || 0) < 6) p.soulHearts = 6;
    }
    if (state.infMana) {
      p.mana = p.maxMana;
      p.stamina = p.maxStamina;
    }
    if (state.noCd) {
      for (const ab of p.abilities || []) {
        if (ab) ab.cd = 0;
      }
      p.rollCd = 0;
    }
  }, 120);

  // Мгновенный перехват каста для infMana/noCd — чтобы одновременное нажатие 1+2+3 никогда не упиралось в 120мс тик
  if (typeof Game !== "undefined" && Game.prototype && typeof Game.prototype.castAbilityFor === "function") {
    const _origCastFor = Game.prototype.castAbilityFor;
    Game.prototype.castAbilityFor = function (actor, slotIdx) {
      if (actor && state.infMana) {
        actor.mana = Math.max(actor.mana || 0, actor.maxMana || 200);
        actor.stamina = Math.max(actor.stamina || 0, actor.maxStamina || 100);
      }
      if (actor && state.noCd && actor.abilities && actor.abilities[slotIdx]) {
        actor.abilities[slotIdx].cd = 0;
      }
      const res = _origCastFor.call(this, actor, slotIdx);
      if (actor && state.infMana) {
        actor.mana = actor.maxMana;
      }
      if (actor && state.noCd && actor.abilities && actor.abilities[slotIdx]) {
        actor.abilities[slotIdx].cd = 0;
      }
      return res;
    };
  }

  // Выдать пассивный предмет напрямую в инвентарь игрока
  function giveItemDirect(itemId) {
    const g = getGame();
    const p = getActor();
    if (!g || !p) return toast("Сначала запусти забег!", "#ff6b6b");
    const item =
      typeof ITEMS_BY_ID !== "undefined"
        ? ITEMS_BY_ID.get(itemId)
        : typeof ITEMS_DB !== "undefined"
          ? ITEMS_DB.find((i) => i.id === itemId)
          : null;
    if (!item) return;

    const ownedSet =
      p.slot === 0 ? g.ownedItems : p.ownedItems || (p.ownedItems = new Set());
    const stacksMap =
      p.slot === 0 ? g.itemStacks : p.itemStacks || (p.itemStacks = {});
    item.apply(p);
    if (typeof clampPlayerResources === "function")
      clampPlayerResources(p, g.player);
    ownedSet.add(item.id);
    stacksMap[item.id] = (stacksMap[item.id] || 0) + 1;
    if (typeof getActiveSynergies === "function") {
      p.synergies = new Set(getActiveSynergies(ownedSet).map((s) => s.id));
    }
    g.spawnParticles?.(p.x, p.y, item.color || "#ffd166", 16, 150);
    g.addFloatText?.(p.x, p.y - 28, `+ ${item.name}`, item.color || "#ffd166");
    g.updateHUD?.();
    toast(`Выдан: ${item.name}`);
  }

  // Поставить пьедестал с предметом перед игроком (для проверки 3D-модели и подбора)
  function spawnItemPedestal(itemId, customX = null, customY = null) {
    const g = getGame();
    const p = getActor();
    if (!g || !p || !g.currentRoom)
      return toast("Сначала запусти забег!", "#ff6b6b");
    const item =
      typeof ITEMS_BY_ID !== "undefined"
        ? ITEMS_BY_ID.get(itemId)
        : ITEMS_DB.find((i) => i.id === itemId);
    if (!item) return;
    const room = g.currentRoom;
    const px =
      customX !== null
        ? customX
        : clamp(p.x + (p.faceX || 0) * 85, WALL_X + 48, CANVAS_W - WALL_X - 48);
    const py =
      customY !== null
        ? customY
        : clamp(p.y + (p.faceY || 1) * 85, WALL_Y + 48, CANVAS_H - WALL_Y - 48);
    room.pedestals.push({
      x: px,
      y: py,
      item,
      price: 0,
      bloodCost: 0,
      taken: false,
    });
    g.spawnParticles?.(px, py, item.color || "#ffd166", 12, 120);
    toast(`Пьедестал: ${item.name}`);
  }

  // Выставить витрину из 9 предметов на пьедесталах (удобно смотреть все новые 3D-модели)
  function spawnModelGallery(pageOffset = 0) {
    const g = getGame();
    if (!g || !g.currentRoom || typeof ITEMS_DB === "undefined") {
      return toast("Сначала запусти забег!", "#ff6b6b");
    }
    const perPage = 9;
    const totalPages = Math.ceil(ITEMS_DB.length / perPage);
    state.galleryPage =
      (((state.galleryPage + pageOffset) % totalPages) + totalPages) %
      totalPages;
    const slice = ITEMS_DB.slice(
      state.galleryPage * perPage,
      (state.galleryPage + 1) * perPage,
    );

    const room = g.currentRoom;
    room.pedestals = [];
    const cols = 3;
    const rows = Math.ceil(slice.length / cols);
    const startX = CANVAS_W / 2 - 210;
    const startY = CANVAS_H / 2 - 120;
    slice.forEach((it, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      room.pedestals.push({
        x: startX + col * 210,
        y: startY + row * 125,
        item: it,
        price: 0,
        bloodCost: 0,
        taken: false,
      });
    });
    toast(
      `Витрина 3D: стр. ${state.galleryPage + 1}/${totalPages} (${slice.length} предм.)`,
      "#ffd166",
    );
  }

  // Выставить все 8 карманных предметов магазина в ряд
  function spawnUsablesGallery() {
    const g = getGame();
    if (!g || !g.currentRoom || typeof USABLE_ITEMS_DB === "undefined") {
      return toast("Сначала запусти забег!", "#ff6b6b");
    }
    const room = g.currentRoom;
    const startX = CANVAS_W / 2 - 280;
    USABLE_ITEMS_DB.forEach((u, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      room.pickups.push({
        kind: "shop_usable",
        x: startX + col * 185,
        y: CANVAS_H / 2 - 70 + row * 145,
        price: 0,
        usable: u,
      });
    });
    toast("Выставлены все 8 карманных предметов!", "#c77dff");
  }

  function giveUsableDirect(usableId) {
    const g = getGame();
    const p = getActor();
    if (!g || !p) return toast("Сначала запусти забег!", "#ff6b6b");
    const u = USABLE_ITEMS_DB.find((x) => x.id === usableId);
    if (!u) return;
    p.usableItem = u;
    g.updateHUD?.();
    toast(`Карманный предмет: ${u.fullName}`, u.color);
  }

  function spawnEnemyNow(kind, count = 1, champ = "none") {
    const g = getGame();
    const p = getActor();
    if (!g || !p || !g.currentRoom)
      return toast("Сначала запусти забег!", "#ff6b6b");
    if (typeof createEnemy !== "function")
      return toast("createEnemy недоступна", "#ff6b6b");
    const room = g.currentRoom;
    const coopMult = 1 + (g.getAllPlayers().length - 1) * 0.45;
    const eOpts = { pacts: g.activePacts, modId: g.floorModId };
    for (let i = 0; i < count; i++) {
      const pos = g.pickFreeRoomPoint
        ? g.pickFreeRoomPoint(
            room,
            22,
            false,
            (x, y) => Math.hypot(x - p.x, y - p.y) > 130,
          )
        : { x: CANVAS_W / 2, y: CANVAS_H / 2 };
      const en = createEnemy(
        kind,
        pos.x,
        pos.y,
        g.floorIndex,
        coopMult,
        false,
        eOpts,
      );
      if (champ !== "none") {
        en.champion = champ;
        if (champ === "crimson") {
          en.hp = en.maxHp = Math.round(en.maxHp * 1.45);
          en.r = Math.round(en.r * 1.14);
          en.name = `${en.name} [Алый]`;
        } else if (champ === "swift") {
          en.speed *= 1.3;
          en.cdRate = (en.cdRate || 1) * 1.3;
          en.name = `${en.name} [Быстрый]`;
        } else if (champ === "armored") {
          en.hp = en.maxHp = Math.round(en.maxHp * 1.65);
          en.name = `${en.name} [Броня]`;
        }
      }
      room.enemies.push(en);
      g.spawnParticles?.(en.x, en.y, "#ff4d6d", 10, 120);
    }
    room.cleared = false;
    toast(
      `Заспавнено: ${kind} ×${count}${champ !== "none" ? ` [${champ}]` : ""}`,
      "#ff9f1c",
    );
  }

  function spawnFloorBossNow(tierIdx) {
    const g = getGame();
    if (!g || !g.currentRoom || typeof createBoss !== "function") {
      return toast("Сначала запусти забег!", "#ff6b6b");
    }
    const room = g.currentRoom;
    const coopMult = 1 + (g.getAllPlayers().length - 1) * 0.45;
    const boss = createBoss(
      tierIdx,
      g.ownedItems.size,
      coopMult,
      g.activePacts,
    );
    boss.x = CANVAS_W / 2;
    boss.y = WALL_Y + 125;
    room.enemies.push(boss);
    room.cleared = false;
    g.spawnParticles?.(boss.x, boss.y, "#ff4d6d", 24, 180);
    toast(`Босс этажа ${tierIdx + 1}: ${boss.name}`, "#ff4d6d");
  }

  function spawnFinalBossNow(endingId, inArena = false) {
    const g = getGame();
    if (!g || !g.currentRoom) return toast("Сначала запусти забег!", "#ff6b6b");
    if (inArena) {
      g.enterFinalArena(endingId);
      toast(`Переход к финальному боссу: ${endingId}`, "#c77dff");
      return;
    }
    if (typeof createFinalBoss !== "function") return;
    const room = g.currentRoom;
    const coopMult = 1 + (g.getAllPlayers().length - 1) * 0.45;
    const boss = createFinalBoss(
      endingId,
      g.floorIndex,
      g.ownedItems.size,
      coopMult,
      g.activePacts,
    );
    boss.x = CANVAS_W / 2;
    boss.y = WALL_Y + 130;
    room.enemies.push(boss);
    room.cleared = false;
    g.spawnParticles?.(boss.x, boss.y, "#c77dff", 26, 200);
    toast(`Финальный босс: ${boss.name}`, "#c77dff");
  }

  function teleportToRoomType(type) {
    const g = getGame();
    if (!g || !g.rooms) return toast("Сначала запусти забег!", "#ff6b6b");
    for (const [k, rm] of g.rooms.entries()) {
      if (rm.type === type) {
        g.currentRoomKey = k;
        rm.visited = true;
        if (type === "secret") rm.secretFound = true;
        g.player.x = CANVAS_W / 2;
        g.player.y = CANVAS_H / 2 + 80;
        g.tears = [];
        g.enemyShots = [];
        g.hazards = [];
        g.beams = [];
        g.updateHUD?.();
        toast(`Телепорт в комнату: ${type}`, "#4cc9f0");
        return;
      }
    }
    toast(`На этом этаже нет комнаты "${type}"`, "#ff6b6b");
  }

  // --- СТИЛИ И DOM ---
  const style = document.createElement("style");
  style.id = "dev-admin-style";
  style.textContent = `
    #dev-adm-fab {
      position: fixed;
      left: 10px;
      bottom: 10px;
      z-index: 99998;
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid rgba(255, 209, 102, 0.55);
      background: rgba(18, 13, 22, 0.88);
      color: #ffd166;
      font: 700 11px/1.2 system-ui, -apple-system, sans-serif;
      cursor: pointer;
      letter-spacing: 0.05em;
      box-shadow: 0 3px 12px rgba(0, 0, 0, 0.45);
      user-select: none;
    }
    #dev-adm-fab:hover {
      background: rgba(38, 28, 46, 0.96);
      border-color: #ffd166;
    }
    #dev-adm-panel {
      position: fixed;
      top: 16px;
      right: 16px;
      width: 410px;
      max-width: calc(100vw - 24px);
      max-height: calc(100vh - 32px);
      z-index: 99999;
      display: none;
      flex-direction: column;
      background: rgba(16, 13, 20, 0.96);
      border: 1px solid rgba(255, 209, 102, 0.45);
      border-radius: 12px;
      color: #f1e9de;
      font: 500 12px/1.35 system-ui, -apple-system, sans-serif;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65);
      overflow: hidden;
      backdrop-filter: blur(8px);
    }
    #dev-adm-panel.open { display: flex; }
    .dev-adm-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 12px;
      background: rgba(255, 209, 102, 0.1);
      border-bottom: 1px solid rgba(255, 255, 255, 0.09);
      cursor: move;
      user-select: none;
    }
    .dev-adm-title {
      font-weight: 800;
      font-size: 12.5px;
      color: #ffd166;
      letter-spacing: 0.04em;
    }
    .dev-adm-close {
      background: transparent;
      border: 1px solid rgba(255, 255, 255, 0.18);
      color: #e5ddd2;
      border-radius: 6px;
      width: 24px;
      height: 24px;
      cursor: pointer;
      font-weight: 700;
    }
    .dev-adm-tabs {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px;
      padding: 7px 9px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(255, 255, 255, 0.02);
    }
    .dev-adm-tab {
      padding: 5px 6px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.04);
      color: #cfc6ba;
      font-weight: 700;
      font-size: 11px;
      cursor: pointer;
    }
    .dev-adm-tab.active {
      background: rgba(255, 209, 102, 0.22);
      border-color: #ffd166;
      color: #fff3c4;
    }
    .dev-adm-body {
      padding: 9px 10px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-height: 260px;
      max-height: calc(100vh - 150px);
    }
    .dev-adm-row {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
    }
    .dev-adm-input {
      flex: 1 1 140px;
      min-width: 0;
      padding: 5px 8px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(0, 0, 0, 0.42);
      color: #fff;
      font-size: 12px;
      outline: none;
    }
    .dev-adm-input:focus { border-color: #ffd166; }
    .dev-adm-btn {
      padding: 5px 8px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.07);
      color: #f3ece2;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .dev-adm-btn:hover { background: rgba(255, 209, 102, 0.2); border-color: #ffd166; }
    .dev-adm-btn.on { background: rgba(82, 183, 136, 0.3); border-color: #80ed99; color: #d8f3dc; }
    .dev-adm-btn.warn { background: rgba(230, 57, 70, 0.24); border-color: #ff4d6d; color: #ffd6e0; }
    .dev-adm-sec {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #a89f93;
      margin-top: 2px;
    }
    .dev-adm-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 290px;
      overflow-y: auto;
      padding-right: 2px;
    }
    .dev-adm-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 5px 7px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.035);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    .dev-adm-item-info {
      min-width: 0;
      flex: 1 1 auto;
    }
    .dev-adm-item-name {
      font-weight: 700;
      font-size: 11.5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dev-adm-item-sub {
      font-size: 10px;
      color: #9e968c;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dev-adm-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
    }
    .dev-adm-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
    }
    #dev-adm-toast {
      padding: 5px 10px;
      font-size: 11px;
      font-weight: 700;
      min-height: 24px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(0, 0, 0, 0.35);
      color: #80ed99;
      opacity: 0.88;
    }
  `;
  document.head.appendChild(style);

  const fab = document.createElement("button");
  fab.id = "dev-adm-fab";
  fab.type = "button";
  fab.textContent = "DEV [F9]";
  fab.title = "Локальная админ-панель (F9)";
  document.body.appendChild(fab);

  const panel = document.createElement("div");
  panel.id = "dev-adm-panel";
  panel.innerHTML = `
    <div class="dev-adm-head" id="dev-adm-drag">
      <span class="dev-adm-title">DEV ADMIN · LOCAL ONLY</span>
      <button type="button" class="dev-adm-close" id="dev-adm-close">✕</button>
    </div>
    <div class="dev-adm-tabs">
      <button type="button" class="dev-adm-tab active" data-tab="items">Предметы</button>
      <button type="button" class="dev-adm-tab" data-tab="spawn">Спавн</button>
      <button type="button" class="dev-adm-tab" data-tab="player">Игрок</button>
      <button type="button" class="dev-adm-tab" data-tab="world">Мир</button>
    </div>
    <div class="dev-adm-body" id="dev-adm-body"></div>
    <div id="dev-adm-toast">Локальный режим · F9 открыть/скрыть</div>
  `;
  document.body.appendChild(panel);

  // Перетаскивание панели за заголовок
  (function enableDrag() {
    const handle = panel.querySelector("#dev-adm-drag");
    let dragging = false,
      sx = 0,
      sy = 0,
      ox = 0,
      oy = 0;
    handle.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      const r = panel.getBoundingClientRect();
      sx = e.clientX;
      sy = e.clientY;
      ox = r.left;
      oy = r.top;
      panel.style.right = "auto";
      panel.style.left = `${ox}px`;
      panel.style.top = `${oy}px`;
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      panel.style.left = `${Math.max(4, Math.min(window.innerWidth - 80, ox + e.clientX - sx))}px`;
      panel.style.top = `${Math.max(4, Math.min(window.innerHeight - 60, oy + e.clientY - sy))}px`;
    });
    window.addEventListener("mouseup", () => {
      dragging = false;
    });
  })();

  function renderBody() {
    const body = panel.querySelector("#dev-adm-body");
    if (!body) return;
    panel.querySelectorAll(".dev-adm-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === state.tab);
    });

    if (state.tab === "items") {
      const rarityColors = {
        common: "#cbd5e1",
        rare: "#38bdf8",
        epic: "#c084fc",
        legendary: "#fbbf24",
      };
      const items = (typeof ITEMS_DB !== "undefined" ? ITEMS_DB : []).filter(
        (it) => {
          if (state.itemRarity === "risky" && !it.risky) return false;
          if (
            state.itemRarity !== "all" &&
            state.itemRarity !== "risky" &&
            it.rarity !== state.itemRarity
          )
            return false;
          if (state.itemQuery) {
            const q = state.itemQuery.toLowerCase();
            return (
              it.name.toLowerCase().includes(q) ||
              it.id.toLowerCase().includes(q) ||
              it.desc.toLowerCase().includes(q)
            );
          }
          return true;
        },
      );

      body.innerHTML = `
        <div class="dev-adm-row">
          <input type="text" class="dev-adm-input" id="dev-item-search" placeholder="Поиск предмета..." value="${state.itemQuery.replace(/"/g, "&quot;")}" />
        </div>
        <div class="dev-adm-row" id="dev-rar-row">
          ${[
            ["all", "Все"],
            ["common", "Обыч"],
            ["rare", "Редк"],
            ["epic", "Эпик"],
            ["legendary", "Лег"],
            ["risky", "Рисковые"],
          ]
            .map(
              ([k, lbl]) =>
                `<button type="button" class="dev-adm-btn ${state.itemRarity === k ? "on" : ""}" data-rar="${k}">${lbl}</button>`,
            )
            .join("")}
        </div>
        <div class="dev-adm-row">
          <button type="button" class="dev-adm-btn" id="dev-gal-prev">◀ Витрина</button>
          <button type="button" class="dev-adm-btn" id="dev-gal-now">3D-витрина (9 шт.)</button>
          <button type="button" class="dev-adm-btn" id="dev-gal-next">Витрина ▶</button>
          <button type="button" class="dev-adm-btn" id="dev-gal-usables">8 карманных</button>
          <button type="button" class="dev-adm-btn warn" id="dev-clear-peds">Убрать пьед.</button>
        </div>
        <div class="dev-adm-sec">Пассивные артефакты (${items.length})</div>
        <div class="dev-adm-list" id="dev-items-list">
          ${items
            .map(
              (it) => `
            <div class="dev-adm-item">
              <div class="dev-adm-item-info">
                <div class="dev-adm-item-name" style="color:${rarityColors[it.rarity] || "#fff"}">${it.name}${it.risky ? " ⚠" : ""}</div>
                <div class="dev-adm-item-sub">${it.id} · ${it.desc}</div>
              </div>
              <button type="button" class="dev-adm-btn" data-give="${it.id}">+ Себе</button>
              <button type="button" class="dev-adm-btn" data-ped="${it.id}">На пол</button>
            </div>
          `,
            )
            .join("")}
        </div>
        <div class="dev-adm-sec">Карманные предметы (клавиша F)</div>
        <div class="dev-adm-grid">
          ${(typeof USABLE_ITEMS_DB !== "undefined" ? USABLE_ITEMS_DB : [])
            .map(
              (u) => `
            <button type="button" class="dev-adm-btn" data-usable="${u.id}" style="border-color:${u.color}55">${u.fullName}</button>
          `,
            )
            .join("")}
        </div>
        <div class="dev-adm-sec">Быстрый тест Синергий (выдаст пару)</div>
        <div class="dev-adm-grid">
          ${(typeof SYNERGIES_DB !== "undefined" ? SYNERGIES_DB : [])
            .map(
              (syn) => `
            <button type="button" class="dev-adm-btn" data-syn="${syn.id}" style="border-color:${syn.color}66;color:${syn.color}">${syn.name}</button>
          `,
            )
            .join("")}
        </div>
      `;

      const inp = body.querySelector("#dev-item-search");
      inp?.addEventListener("input", (e) => {
        state.itemQuery = e.target.value;
        const pos = e.target.selectionStart;
        renderBody();
        const ni = body.querySelector("#dev-item-search");
        if (ni) {
          ni.focus();
          ni.setSelectionRange(pos, pos);
        }
      });
      body.querySelectorAll("[data-rar]").forEach((b) => {
        b.addEventListener("click", () => {
          state.itemRarity = b.dataset.rar;
          renderBody();
        });
      });
      body
        .querySelector("#dev-gal-prev")
        ?.addEventListener("click", () => spawnModelGallery(-1));
      body
        .querySelector("#dev-gal-now")
        ?.addEventListener("click", () => spawnModelGallery(0));
      body
        .querySelector("#dev-gal-next")
        ?.addEventListener("click", () => spawnModelGallery(1));
      body
        .querySelector("#dev-gal-usables")
        ?.addEventListener("click", () => spawnUsablesGallery());
      body.querySelector("#dev-clear-peds")?.addEventListener("click", () => {
        const g = getGame();
        if (g && g.currentRoom) {
          g.currentRoom.pedestals = [];
          toast("Пьедесталы очищены");
        }
      });
      body.querySelectorAll("[data-give]").forEach((b) => {
        b.addEventListener("click", () => giveItemDirect(b.dataset.give));
      });
      body.querySelectorAll("[data-ped]").forEach((b) => {
        b.addEventListener("click", () => spawnItemPedestal(b.dataset.ped));
      });
      body.querySelectorAll("[data-usable]").forEach((b) => {
        b.addEventListener("click", () => giveUsableDirect(b.dataset.usable));
      });
      body.querySelectorAll("[data-syn]").forEach((b) => {
        b.addEventListener("click", () => {
          const syn = SYNERGIES_DB.find((x) => x.id === b.dataset.syn);
          if (!syn) return;
          const pair = syn.requires || (syn.anyPairs && syn.anyPairs[0]) || [];
          pair.forEach((id) => giveItemDirect(id));
          toast(`Синергия: ${syn.name}!`, syn.color);
        });
      });
    } else if (state.tab === "spawn") {
      const filteredEnemies = ENEMY_CATALOG.filter(([id, name]) => {
        if (!state.enemyQuery) return true;
        const q = state.enemyQuery.toLowerCase();
        return id.includes(q) || name.toLowerCase().includes(q);
      });

      body.innerHTML = `
        <div class="dev-adm-row">
          <button type="button" class="dev-adm-btn warn" id="dev-kill-all">Убить всех врагов</button>
          <button type="button" class="dev-adm-btn" id="dev-clear-shots">Стереть пули</button>
        </div>
        <div class="dev-adm-sec">Чемпион / Количество</div>
        <div class="dev-adm-row">
          ${[
            ["none", "Обычный"],
            ["crimson", "Алый"],
            ["swift", "Быстрый"],
            ["armored", "Броня"],
          ]
            .map(
              ([k, lbl]) =>
                `<button type="button" class="dev-adm-btn ${state.champMode === k ? "on" : ""}" data-champ="${k}">${lbl}</button>`,
            )
            .join("")}
          ${[1, 3, 5]
            .map(
              (n) =>
                `<button type="button" class="dev-adm-btn ${state.spawnCount === n ? "on" : ""}" data-cnt="${n}">×${n}</button>`,
            )
            .join("")}
        </div>
        <div class="dev-adm-row">
          <input type="text" class="dev-adm-input" id="dev-enemy-search" placeholder="Поиск врага..." value="${state.enemyQuery.replace(/"/g, "&quot;")}" />
        </div>
        <div class="dev-adm-sec">Обычные враги (${filteredEnemies.length})</div>
        <div class="dev-adm-grid" style="max-height:175px;overflow-y:auto;">
          ${filteredEnemies.map(([id, name]) => `<button type="button" class="dev-adm-btn" data-enemy="${id}">${name}</button>`).join("")}
        </div>
        <div class="dev-adm-sec">Боссы этажей (1–8)</div>
        <div class="dev-adm-grid">
          ${(typeof FLOOR_THEMES !== "undefined" ? FLOOR_THEMES : [])
            .map(
              (th, idx) =>
                `<button type="button" class="dev-adm-btn" data-boss="${idx}">${idx + 1}. ${th.bossName}</button>`,
            )
            .join("")}
        </div>
        <div class="dev-adm-sec">Финальные боссы</div>
        <div class="dev-adm-grid">
          ${(typeof ENDINGS !== "undefined" ? Object.values(ENDINGS) : [])
            .map(
              (end) =>
                `<button type="button" class="dev-adm-btn" data-fboss="${end.id}" style="border-color:${end.portalColor}66">${end.bossName}</button>`,
            )
            .join("")}
        </div>
      `;

      body.querySelector("#dev-kill-all")?.addEventListener("click", () => {
        const g = getGame();
        if (!g || !g.currentRoom) return;
        const copy = g.currentRoom.enemies.slice();
        copy.forEach((e) => g.damageEnemy(e, 999999, "#ffd166", true));
        toast(`Уничтожено врагов: ${copy.length}`);
      });
      body.querySelector("#dev-clear-shots")?.addEventListener("click", () => {
        const g = getGame();
        if (!g) return;
        g.enemyShots = [];
        g.hazards = [];
        toast("Снаряды и зоны очищены");
      });
      body.querySelectorAll("[data-champ]").forEach((b) => {
        b.addEventListener("click", () => {
          state.champMode = b.dataset.champ;
          renderBody();
        });
      });
      body.querySelectorAll("[data-cnt]").forEach((b) => {
        b.addEventListener("click", () => {
          state.spawnCount = Number(b.dataset.cnt);
          renderBody();
        });
      });
      const einp = body.querySelector("#dev-enemy-search");
      einp?.addEventListener("input", (e) => {
        state.enemyQuery = e.target.value;
        const pos = e.target.selectionStart;
        renderBody();
        const ni = body.querySelector("#dev-enemy-search");
        if (ni) {
          ni.focus();
          ni.setSelectionRange(pos, pos);
        }
      });
      body.querySelectorAll("[data-enemy]").forEach((b) => {
        b.addEventListener("click", () =>
          spawnEnemyNow(b.dataset.enemy, state.spawnCount, state.champMode),
        );
      });
      body.querySelectorAll("[data-boss]").forEach((b) => {
        b.addEventListener("click", () =>
          spawnFloorBossNow(Number(b.dataset.boss)),
        );
      });
      body.querySelectorAll("[data-fboss]").forEach((b) => {
        b.addEventListener("click", () =>
          spawnFinalBossNow(b.dataset.fboss, false),
        );
      });
    } else if (state.tab === "player") {
      const p = getActor();
      const statsTxt = p
        ? `DMG: ${p.damage.toFixed(1)} | FR: ${p.fireRate.toFixed(2)} | SPD: ${Math.round(p.speed)} | CRIT: ${Math.round((p.critChance || 0) * 100)}% | HP: ${p.hp}/${p.maxHp} + ${p.soulHearts || 0} душ`
        : "Забег не запущен";

      body.innerHTML = `
        <div class="dev-adm-item-sub" style="color:#ffd166">${statsTxt}</div>
        <div class="dev-adm-sec">Переключатели</div>
        <div class="dev-adm-row">
          <button type="button" class="dev-adm-btn ${state.godMode ? "on" : ""}" id="dev-t-god">Бессмертие: ${state.godMode ? "ВКЛ" : "ВЫКЛ"}</button>
          <button type="button" class="dev-adm-btn ${state.infMana ? "on" : ""}" id="dev-t-mana">Беск. мана/вын.: ${state.infMana ? "ВКЛ" : "ВЫКЛ"}</button>
          <button type="button" class="dev-adm-btn ${state.noCd ? "on" : ""}" id="dev-t-cd">Без КД: ${state.noCd ? "ВКЛ" : "ВЫКЛ"}</button>
        </div>
        <div class="dev-adm-sec">Ресурсы и прокачка</div>
        <div class="dev-adm-grid-3">
          <button type="button" class="dev-adm-btn" data-act="heal">Фулл HP + 4 души</button>
          <button type="button" class="dev-adm-btn" data-act="coins">+50 Монет</button>
          <button type="button" class="dev-adm-btn" data-act="bombs">+10 Бомб</button>
          <button type="button" class="dev-adm-btn" data-act="lvl">+1 Уровень</button>
          <button type="button" class="dev-adm-btn" data-act="sp">+3 Очка нав.</button>
          <button type="button" class="dev-adm-btn" data-act="estus">Фулл Нектар</button>
          <button type="button" class="dev-adm-btn" data-act="dmg_up">Урон +2</button>
          <button type="button" class="dev-adm-btn" data-act="fr_up">Скоростр. +1</button>
          <button type="button" class="dev-adm-btn" data-act="spd_up">Скорость +40</button>
          <button type="button" class="dev-adm-btn" data-act="fly">Полёт ВКЛ/ВЫКЛ</button>
          <button type="button" class="dev-adm-btn" data-act="unlock_heroes">Открыть героев</button>
        </div>
        <div class="dev-adm-sec">Заспавнить пикап перед собой</div>
        <div class="dev-adm-grid-3">
          ${[
            ["chest_gold", "Зол. сундук"],
            ["chest_wood", "Сундук"],
            ["rune_dd", "Руна ×2"],
            ["rune_haste", "Руна Скор."],
            ["rune_regen", "Руна Реген"],
            ["heart", "Сердце"],
            ["soul_heart", "Душа"],
            ["coin", "Монета"],
            ["bomb", "Бомба"],
          ]
            .map(
              ([k, lbl]) =>
                `<button type="button" class="dev-adm-btn" data-pk="${k}">${lbl}</button>`,
            )
            .join("")}
        </div>
      `;

      body.querySelector("#dev-t-god")?.addEventListener("click", () => {
        state.godMode = !state.godMode;
        renderBody();
      });
      body.querySelector("#dev-t-mana")?.addEventListener("click", () => {
        state.infMana = !state.infMana;
        renderBody();
      });
      body.querySelector("#dev-t-cd")?.addEventListener("click", () => {
        state.noCd = !state.noCd;
        renderBody();
      });

      body.querySelectorAll("[data-act]").forEach((b) => {
        b.addEventListener("click", () => {
          const g = getGame();
          const a = getActor();
          const act = b.dataset.act;
          if (act === "unlock_heroes") {
            if (typeof trialsProfile !== "undefined") {
              trialsProfile.bestFloor = Math.max(
                trialsProfile.bestFloor || 1,
                8,
              );
              trialsProfile.bestHeatWin = Math.max(
                trialsProfile.bestHeatWin || 0,
                5,
              );
              trialsProfile.totalKills = Math.max(
                trialsProfile.totalKills || 0,
                200,
              );
              trialsProfile.totalSecrets = Math.max(
                trialsProfile.totalSecrets || 0,
                6,
              );
              trialsProfile.cryptsCleared = Math.max(
                trialsProfile.cryptsCleared || 0,
                1,
              );
              trialsProfile.flawlessBosses = Math.max(
                trialsProfile.flawlessBosses || 0,
                2,
              );
              trialsProfile.wins = Math.max(trialsProfile.wins || 0, 1);
              if (typeof saveTrialsProfile === "function") saveTrialsProfile();
              if (typeof buildCharacterSelector === "function")
                buildCharacterSelector();
              toast("Все 12 героев открыты локально!");
            }
            return;
          }
          if (!g || !a) return toast("Сначала запусти забег!", "#ff6b6b");
          if (act === "heal") {
            if (a.maxHp > 0) a.hp = a.maxHp;
            a.soulHearts = Math.max(a.soulHearts || 0, 8);
          } else if (act === "coins") {
            g.player.coins = (g.player.coins || 0) + 50;
          } else if (act === "bombs") {
            g.player.bombs = (g.player.bombs || 0) + 10;
          } else if (act === "lvl") {
            g.gainSouls(g.player.nextLevelSouls);
          } else if (act === "sp") {
            a.skillPoints = (a.skillPoints || 0) + 3;
          } else if (act === "estus") {
            a.estus = a.maxEstus;
          } else if (act === "dmg_up") {
            a.damage += 2;
          } else if (act === "fr_up") {
            a.fireRate += 1;
          } else if (act === "spd_up") {
            a.speed += 40;
          } else if (act === "fly") {
            a.flying = !a.flying;
          }
          g.updateHUD?.();
          renderBody();
          toast("Готово!");
        });
      });

      body.querySelectorAll("[data-pk]").forEach((b) => {
        b.addEventListener("click", () => {
          const g = getGame();
          const a = getActor();
          if (!g || !a || !g.currentRoom)
            return toast("Сначала запусти забег!", "#ff6b6b");
          const px = clamp(
            a.x + (a.faceX || 0) * 65,
            WALL_X + 36,
            CANVAS_W - WALL_X - 36,
          );
          const py = clamp(
            a.y + (a.faceY || 1) * 65,
            WALL_Y + 36,
            CANVAS_H - WALL_Y - 36,
          );
          g.currentRoom.pickups.push({
            kind: b.dataset.pk,
            x: px,
            y: py,
            price: 0,
          });
          toast(`Пикап: ${b.textContent}`);
        });
      });
    } else if (state.tab === "world") {
      body.innerHTML = `
        <div class="dev-adm-sec">Переход на этаж</div>
        <div class="dev-adm-grid">
          ${(typeof FLOOR_THEMES !== "undefined" ? FLOOR_THEMES : [])
            .map(
              (th, idx) =>
                `<button type="button" class="dev-adm-btn" data-floor="${idx}">${idx + 1}. ${th.name}</button>`,
            )
            .join("")}
        </div>
        <div class="dev-adm-sec">Телепорт в комнату текущего этажа</div>
        <div class="dev-adm-grid-3">
          ${[
            ["start", "Старт"],
            ["treasure", "Сокровищн."],
            ["shop", "Магазин"],
            ["boss", "Босс"],
            ["crypt", "Склеп"],
            ["altar", "Алтарь"],
            ["secret", "Секретная"],
          ]
            .map(
              ([t, lbl]) =>
                `<button type="button" class="dev-adm-btn" data-tp="${t}">${lbl}</button>`,
            )
            .join("")}
        </div>
        <div class="dev-adm-row">
          <button type="button" class="dev-adm-btn" id="dev-reveal-map">Открыть всю карту этажа</button>
          <button type="button" class="dev-adm-btn" id="dev-open-doors">Открыть все двери</button>
        </div>
        <div class="dev-adm-sec">Финальные арены (концовки)</div>
        <div class="dev-adm-grid">
          ${(typeof ENDINGS !== "undefined" ? Object.values(ENDINGS) : [])
            .map(
              (end) =>
                `<button type="button" class="dev-adm-btn" data-arena="${end.id}" style="border-color:${end.portalColor}66">${end.bossName}</button>`,
            )
            .join("")}
        </div>
      `;

      body.querySelectorAll("[data-floor]").forEach((b) => {
        b.addEventListener("click", () => {
          const g = getGame();
          if (!g) return toast("Сначала запусти забег!", "#ff6b6b");
          g.loadFloor(Number(b.dataset.floor));
          toast(`Этаж ${Number(b.dataset.floor) + 1} загружен`);
        });
      });
      body.querySelectorAll("[data-tp]").forEach((b) => {
        b.addEventListener("click", () => teleportToRoomType(b.dataset.tp));
      });
      body.querySelector("#dev-reveal-map")?.addEventListener("click", () => {
        const g = getGame();
        if (!g || !g.rooms) return;
        for (const rm of g.rooms.values()) {
          rm.visited = true;
          rm.secretFound = true;
        }
        toast("Карта этажа полностью открыта!");
      });
      body.querySelector("#dev-open-doors")?.addEventListener("click", () => {
        const g = getGame();
        if (!g || !g.currentRoom) return;
        for (const d of Object.values(g.currentRoom.doors || {})) {
          if (d) d.opened = true;
        }
        toast("Все двери в комнате открыты!");
      });
      body.querySelectorAll("[data-arena]").forEach((b) => {
        b.addEventListener("click", () =>
          spawnFinalBossNow(b.dataset.arena, true),
        );
      });
    }
  }

  function setOpen(val) {
    state.open = !!val;
    panel.classList.toggle("open", state.open);
    if (state.open) renderBody();
  }
  window.__DEV_ADMIN_TOGGLE__ = setOpen;

  fab.addEventListener("click", () => setOpen(!state.open));
  panel
    .querySelector("#dev-adm-close")
    ?.addEventListener("click", () => setOpen(false));
  panel.querySelectorAll(".dev-adm-tab").forEach((b) => {
    b.addEventListener("click", () => {
      state.tab = b.dataset.tab;
      renderBody();
    });
  });

  // Клавиша F9 для быстрого открытия/закрытия
  window.addEventListener("keydown", (e) => {
    if (e.code === "F9") {
      e.preventDefault();
      setOpen(!state.open);
    }
  });

  console.log(
    "%c[DEV-ADMIN] Локальная панель готова. Нажми F9 или кнопку DEV внизу слева.",
    "color:#ffd166;font-weight:bold",
  );
})();

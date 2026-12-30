"use strict";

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

function shouldUseAbilityLevelSlider() {
  return (
    (typeof isMobileLayout === "function" && isMobileLayout()) ||
    window.innerWidth <= 920 ||
    window.innerHeight <= 540
  );
}

function getAbilityLevelStats(abId, charId, lvl, opts = {}) {
  const ab = ABILITIES_DB[abId];
  if (!ab) return null;
  const n = clamp(Number(lvl) || 1, 1, 5);
  const ch = CHARACTERS.find((c) => c.id === charId);
  const cdMult = opts.cdMult ?? (ch && ch.cdMult ? ch.cdMult : 1);
  const manaMult = opts.manaMult ?? 1;
  const manaCost = Math.round(ab.mana * (1 + (n - 1) * 0.06) * manaMult);
  const cdAt = (k) => (ab.cd * cdMult * (1 - (k - 1) * 0.04)).toFixed(1);
  const spec = getAbilityRangeSpec(abId, n);
  const rangeVal = spec.range || spec.radius || spec.placeDist || 0;
  const rangeText = spec.label
    ? spec.label
    : rangeVal > 0
      ? String(Math.round(rangeVal))
      : "";
  return {
    lvl: n,
    manaCost,
    cd: cdAt(n),
    cd1: cdAt(1),
    cd5: cdAt(5),
    rangeText,
    desc: ab.desc(n),
  };
}

function buildAbilityDetailHtml(abId, charId, slotNum = 1, opts = {}) {
  const ab = ABILITIES_DB[abId];
  if (!ab) return "";
  const ch = CHARACTERS.find((c) => c.id === charId);
  const cdMult = opts.cdMult ?? (ch && ch.cdMult ? ch.cdMult : 1);
  const manaMult = opts.manaMult ?? 1;
  const curLvl = Number(opts.currentLevel || 0);
  const nextLvl = Number(opts.upgradeTo || 0);
  const inGame = !!opts.inGame;
  const useSlider = opts.useSlider ?? shouldUseAbilityLevelSlider();
  const dispLvl = clamp(Number(opts.selectedLevel || nextLvl || curLvl || 1), 1, 5);
  const st = getAbilityLevelStats(abId, charId, dispLvl, { cdMult, manaMult });
  const activeCd = useSlider ? st.cd : getAbilityLevelStats(abId, charId, Math.max(1, curLvl || 1), { cdMult, manaMult }).cd;
  const slotLbl = inGame
    ? nextLvl > 0
      ? `Слот ${slotNum} · Улучшение до уровня ${nextLvl}/5`
      : curLvl > 0
        ? `Слот ${slotNum} · Уровень ${curLvl}/5`
        : `Слот ${slotNum} · Не изучено`
    : Number(slotNum) === 1
      ? "Слот 1 · Стартовая способность"
      : `Слот ${slotNum} · Открывается с уровнем`;
  const lvlCls = (n) =>
    nextLvl === n
      ? "ab-tip-lvl is-next"
      : curLvl === n
        ? "ab-tip-lvl is-cur"
        : "ab-tip-lvl";
  const footerHint = inGame
    ? nextLvl > 0
      ? `<div class="ab-tip-hint">Нажми [+], чтобы улучшить до уровня ${nextLvl}</div>`
      : curLvl > 0
        ? `<div class="ab-tip-hint">Радиус показан на арене · Применение: [${formatKeyCode(keybinds[`ab${Math.max(0, Number(slotNum) - 1)}`])}]</div>`
        : `<div class="ab-tip-hint">Повысь уровень и нажми [+], чтобы изучить способность</div>`
    : `<div class="ab-tip-hint">Нажми на навык — 3D-превью</div>`;

  let levelsHtml = "";
  if (useSlider) {
    const tagTxt =
      nextLvl === dispLvl
        ? `<span class="ab-lvl-tag is-next">Улучш.</span>`
        : curLvl === dispLvl
          ? `<span class="ab-lvl-tag is-cur">Текущий</span>`
          : "";
    levelsHtml = `
      <div class="ab-lvl-slider"
        data-ab-id="${escapeTipText(abId)}"
        data-hero-id="${escapeTipText(charId || "")}"
        data-cur-lvl="${curLvl}"
        data-next-lvl="${nextLvl}"
        data-cd-mult="${cdMult}"
        data-mana-mult="${manaMult}"
        data-in-game="${inGame ? "1" : "0"}"
        data-sel-lvl="${dispLvl}">
        <div class="ab-lvl-card ${nextLvl === dispLvl ? "is-next" : curLvl === dispLvl ? "is-cur" : ""}">
          <div class="ab-lvl-card-head">
            <button type="button" class="ab-lvl-nav ab-lvl-prev" ${dispLvl <= 1 ? "disabled" : ""} aria-label="Предыдущий уровень">◀</button>
            <span class="ab-lvl-title"><b>Уровень ${dispLvl}/5</b>${tagTxt}</span>
            <button type="button" class="ab-lvl-nav ab-lvl-next" ${dispLvl >= 5 ? "disabled" : ""} aria-label="Следующий уровень">▶</button>
          </div>
          <div class="ab-lvl-card-desc">${escapeTipText(st.desc)}</div>
        </div>
      </div>
    `;
  } else {
    levelsHtml = `
      <div class="ab-tip-lvls">
        <div class="${lvlCls(1)}"><b>Ур. 1:</b> ${escapeTipText(ab.desc(1))}</div>
        <div class="${lvlCls(2)}"><b>Ур. 2:</b> ${escapeTipText(ab.desc(2))}</div>
        <div class="${lvlCls(3)}"><b>Ур. 3:</b> ${escapeTipText(ab.desc(3))}</div>
        <div class="${lvlCls(4)}"><b>Ур. 4:</b> ${escapeTipText(ab.desc(4))}</div>
        <div class="${lvlCls(5)}"><b>Ур. 5:</b> ${escapeTipText(ab.desc(5))}</div>
      </div>
    `;
  }

  return `
    <div class="ab-tip-head">
      <svg class="ab-tip-ic" viewBox="0 0 24 24">${ab.svg}</svg>
      <div>
        <div class="ui-tip-title">${escapeTipText(ab.fullName || ab.name)}</div>
        <div class="ab-tip-slot">${slotLbl}</div>
      </div>
    </div>
    <div class="ab-tip-meta">
      <span class="ab-tip-chip mana">Мана: <b>${st.manaCost}</b></span>
      ${st.rangeText ? `<span class="ab-tip-chip range">Радиус: <b>${escapeTipText(st.rangeText)}</b></span>` : ""}
      <span class="ab-tip-chip cd">КД: <b>${activeCd}с</b>${useSlider ? "" : ` <small>(Ур.1: ${st.cd1}с → Ур.5: ${st.cd5}с)</small>`}</span>
    </div>
    ${levelsHtml}
    ${footerHint}
  `;
}

let activeMenuTab = "play";


// Железобетонная резиновая автоподгонка ВСЕХ вкладок меню и ВСЕХ игровых модалок под любой экран (0 скроллов, 0 обрезок!)
function fitFluidMenuLayout() {
  const vsFit =
    typeof getViewSize === "function"
      ? getViewSize()
      : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
  const vh = vsFit.h || window.innerHeight || 600;
  const vw = vsFit.w || window.innerWidth || 800;

  const clearBoxFit = (box) => {
    if (!box) return;
    box.style.removeProperty("zoom");
    box.style.removeProperty("transform");
    box.style.removeProperty("transform-origin");
    box.style.removeProperty("max-height");
    box.style.removeProperty("height");
    box.style.removeProperty("flex");
  };

  const fitBoxToRect = (box, availW, availH, minScale = 0.42, origin = "center center") => {
    if (!box || availH <= 40 || availW <= 80) return;
    box.style.zoom = "";
    box.style.transform = "none";
    box.style.transformOrigin = origin;
    box.style.flex = "0 0 auto";
    box.style.height = "auto";
    box.style.maxHeight = "none";

    const needH = Math.max(box.offsetHeight, box.scrollHeight);
    const needW = Math.max(box.offsetWidth, box.scrollWidth);
    const sH = needH > availH ? availH / needH : 1;
    const sW = needW > availW ? availW / needW : 1;
    const sc = Math.min(sH, sW);
    if (sc < 0.994) {
      box.style.transform = `scale(${clamp(sc, minScale, 0.994).toFixed(4)})`;
    } else {
      box.style.transform = "";
    }
  };

  // 0. Верхняя навигация меню (.menu-header -> .menu-nav): с min-width: max-content и точной компенсацией marginInline — 0 обрезок!
  const headerEl = document.querySelector("#start-screen .menu-header");
  const navEl = headerEl ? headerEl.querySelector(".menu-nav") : null;
  if (gameState === STATE.MENU && headerEl && navEl) {
    navEl.style.transform = "";
    navEl.style.transformOrigin = "center center";
    navEl.style.marginLeft = "";
    navEl.style.marginRight = "";
    navEl.style.minWidth = "max-content";
    navEl.style.width = "max-content";
    navEl.style.flex = "0 0 auto";
    const isWrapped = window.getComputedStyle(headerEl).flexWrap === "wrap";
    const brandEl = headerEl.querySelector(".menu-brand");
    const actEl = headerEl.querySelector(".menu-top-actions");
    const hdrW = Math.floor(headerEl.clientWidth);
    const brandW = brandEl ? Math.ceil(brandEl.getBoundingClientRect().width) : 0;
    const actW = actEl ? Math.ceil(actEl.getBoundingClientRect().width) : 0;
    const availNavW = isWrapped
      ? Math.max(160, hdrW - 4)
      : Math.max(160, hdrW - brandW - actW - 14);
    const needNavW = Math.ceil(navEl.getBoundingClientRect().width);
    if (needNavW > availNavW + 1) {
      const nSc = clamp(availNavW / needNavW, 0.56, 0.994);
      const shrinkHalf = ((needNavW - needNavW * nSc) * 0.5).toFixed(2);
      navEl.style.marginLeft = `-${shrinkHalf}px`;
      navEl.style.marginRight = `-${shrinkHalf}px`;
      navEl.style.transform = `scale(${nSc.toFixed(4)})`;
    }
  }

  // 1. Вкладка «Игра»: карточка характеристик справа НИКОГДА не обрезает 3 кнопки навыков и не наезжает на героя
  const playView = document.getElementById("menu-view-play");
  const stageEl = playView ? playView.querySelector(".menu-hero-stage") : null;
  const statsCard = document.getElementById("menu-hero-stats-card");
  if (gameState === STATE.MENU && playView && !playView.classList.contains("hidden") && stageEl && statsCard) {
    statsCard.style.width = "";
    statsCard.style.height = "auto";
    statsCard.style.maxHeight = "none";
    statsCard.style.transform = "translateY(-50%)";
    statsCard.style.transformOrigin = "right center";

    // Проверяем переполнение строки из 3 навыков (например, «3. Откат» / «3. Затмение») ДО масштабирования!
    const skillsRow = statsCard.querySelector(".mh-skills-row");
    if (skillsRow && skillsRow.scrollWidth > skillsRow.clientWidth + 1) {
      const deficit = Math.ceil(skillsRow.scrollWidth - skillsRow.clientWidth) + 4;
      statsCard.style.width = `${Math.ceil(statsCard.offsetWidth + deficit)}px`;
    }

    const availH = Math.max(48, Math.floor(stageEl.clientHeight) - 6);
    const availW = Math.max(165, Math.floor(stageEl.clientWidth * 0.41));
    const needH = Math.max(statsCard.offsetHeight, statsCard.scrollHeight);
    const needW = Math.max(statsCard.offsetWidth, statsCard.scrollWidth);
    const sc = Math.min(needH > availH ? availH / needH : 1, needW > availW ? availW / needW : 1);
    if (sc < 0.994) {
      statsCard.style.transform = `translateY(-50%) scale(${clamp(sc, 0.48, 0.994).toFixed(4)})`;
    }
  }

  // 2. Все остальные вкладки главного меню (Сетевая / Испытания / Достижения / Обучение / Настройки)
  const menuTabs = [
    ["menu-view-mp", ".mp-inline-wrap"],
    ["menu-view-trials", ".menu-panel-inner"],
    ["menu-view-achievements", ".menu-panel-inner"],
    ["menu-view-guide", ".guide-panel-inner"],
    ["menu-view-settings", ".menu-panel-inner"],
  ];
  for (const [viewId, sel] of menuTabs) {
    const viewEl = document.getElementById(viewId);
    const box = viewEl ? viewEl.querySelector(sel) : null;
    if (!box) continue;
    if (gameState !== STATE.MENU || !viewEl || viewEl.classList.contains("hidden")) {
      clearBoxFit(box);
      continue;
    }
    const vr = viewEl.getBoundingClientRect();
    const availH = Math.max(72, Math.floor(vr.height) - 4);
    const availW = Math.max(180, Math.floor(vr.width) - 4);
    fitBoxToRect(box, availW, availH, 0.38, "center center");
  }

  // 3. Все игровые модалки и оверлеи (Пауза, Пауза гостя, Настройки, Предметы, Смерть, Победа, Финал обучения)
  const modalPairs = [
    ["pause-screen", ".pause-parchment"],
    ["client-pause-screen", ".dota-pause-card"],
    ["controls-screen", ".settings-parchment"],
    ["items-modal", ".items-modal-box"],
    ["death-screen", ".parchment"],
    ["victory-screen", ".parchment"],
    ["tutorial-complete-screen", ".tut-complete-card"],
  ];
  const padY = vh <= 430 ? 8 : 16;
  const padX = vw <= 720 ? 10 : 20;
  for (const [overlayId, boxSel] of modalPairs) {
    const ov = document.getElementById(overlayId);
    const box = ov ? ov.querySelector(boxSel) : null;
    if (!box) continue;
    if (!ov || ov.classList.contains("hidden")) {
      clearBoxFit(box);
      continue;
    }
    fitBoxToRect(box, Math.max(180, vw - padX), Math.max(96, vh - padY), 0.38, "center center");
  }

  // 4. После раскладки карточек подгоняем плашку активного лобби точно в свободный коридор сверху!
  if (gameState === STATE.MENU && typeof positionLobbyFloatingBadge === "function") {
    positionLobbyFloatingBadge(true);
  }
}

function syncMenuHeroCaption(charId = selectedCharId) {
  const ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
  if (!ch) return;
  if (typeof hideUiTooltip === "function" && window._lastCaptionHeroId && window._lastCaptionHeroId !== ch.id) {
    hideUiTooltip();
  }
  window._lastCaptionHeroId = ch.id;
  const nameEl = document.getElementById("menu-caption-name");
  const roleEl = document.getElementById("menu-caption-role");
  const descEl = document.getElementById("menu-caption-desc");
  if (nameEl) nameEl.textContent = ch.name;
  if (roleEl) roleEl.textContent = ch.roleClass || ch.tag;
  if (descEl) descEl.textContent = ch.desc || "";

  const startBtn = document.getElementById("btn-start");
  const isUnlockedNow = isCharUnlocked(ch.id);
  if (startBtn) {
    startBtn.disabled = !isUnlockedNow;
    if (!isUnlockedNow) {
      startBtn.textContent = "Герой закрыт";
    } else {
      const hasSave = !!loadRunSave("solo");
      startBtn.textContent = hasSave ? "Новый забег" : "Начать забег";
    }
  }

  const statsCard = document.getElementById("menu-hero-stats-card");
  if (statsCard) {
    const unlocked = isUnlockedNow;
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
        return `<button type="button" class="mh-skill-pill" data-tip-mode="ability" data-ability-id="${id}" data-hero-id="${ch.id}" data-skill-slot="${idx + 1}" data-tip-tap="1"><svg class="st-ic" viewBox="0 0 24 24">${ab.svg}</svg><span>${idx + 1}. ${escapeTipText(ab.name)}</span></button>`;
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
    requestAnimationFrame(fitFluidMenuLayout);
  }
}

function syncMenuBodyClass() {
  const inMenu = gameState === STATE.MENU;
  document.body.classList.toggle("in-menu", inMenu);
  document.body.classList.toggle(
    "in-tutorial",
    !inMenu && !!(window.game && window.game.isTutorial),
  );
  if (inMenu) {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    document.getElementById("hud-status-bar")?.classList.add("hidden");
    document.getElementById("hud-party-panel")?.classList.add("hidden");
    document.getElementById("tutorial-hud")?.classList.add("hidden");
    document.getElementById("tutorial-complete-screen")?.classList.add("hidden");
    const sb = document.getElementById("hud-status-bar");
    const bn = document.getElementById("banner");
    const sp = document.getElementById("skill-points-pill");
    if (sb) sb.style.top = "";
    if (bn) {
    bn.classList.remove("show");
    bn.style.top = "";
  }
    if (sp) sp.style.bottom = "";
  }
}

function positionLobbyFloatingBadge(fromFit = false) {
  const startEl = document.getElementById("start-screen");
  const pill = document.getElementById("lobby-floating-pill");
  if (!startEl || !pill || pill.classList.contains("hidden")) {
    if (startEl) startEl.style.removeProperty("--lobby-pill-offset");
    return;
  }
  const vw = window.innerWidth || 800;
  const vh = window.innerHeight || 600;
  const headerEl = startEl.querySelector(".menu-header");
  const compact =
    (typeof isMobileLayout === "function" && isMobileLayout()) ||
    vw <= 960 ||
    vh <= 540;
  const gap = compact ? 3 : 8;
  const headerBot = headerEl
    ? Math.round(headerEl.getBoundingClientRect().bottom)
    : compact
      ? 36
      : 72;
  const topPx = Math.max(gap, headerBot + gap);

  // Сбрасываем масштаб для точного замера натуральной ширины плашки
  pill.style.top = `${topPx}px`;
  pill.style.left = "50%";
  pill.style.transformOrigin = "center top";
  pill.style.transform = "translateX(-50%)";
  const natW = Math.max(pill.offsetWidth, pill.scrollWidth);

  let centerX = vw * 0.5;
  let maxAvailW = vw - 16;

  if (activeMenuTab === "play") {
    const statsCard = document.getElementById("menu-hero-stats-card");
    const scRect = statsCard ? statsCard.getBoundingClientRect() : null;
    const rightLimit =
      scRect && scRect.width > 0 ? Math.floor(scRect.left) - 8 : vw - 10;

    const tipEl = document.getElementById("ui-tooltip");
    const tipVisible =
      tipEl &&
      !tipEl.classList.contains("hidden") &&
      tipEl.classList.contains("visible") &&
      tipEl.classList.contains("ui-tooltip-menu-ability");
    const tipRect = tipVisible ? tipEl.getBoundingClientRect() : null;
    const leftLimit =
      tipRect && tipRect.width > 0 ? Math.ceil(tipRect.right) + 8 : 10;

    // Если симметричный коридор по центру (50%) вмещает плашку — оставляем строго по центру!
    // Иначе аккуратно центрируем между левым тултипом и правой карточкой характеристик и масштабируем без пересечений!
    const symW = Math.min(vw * 0.5 - leftLimit, rightLimit - vw * 0.5) * 2;
    if (symW >= natW) {
      centerX = vw * 0.5;
      maxAvailW = symW;
    } else if (rightLimit - leftLimit >= 120) {
      const corridorW = rightLimit - leftLimit;
      // Предпочитаем центр экрана, если он близок, но никогда не заходим за rightLimit или leftLimit!
      const halfNeed = Math.min(natW, corridorW) * 0.5;
      centerX = clamp(vw * 0.5, leftLimit + halfNeed, rightLimit - halfNeed);
      maxAvailW = corridorW;
    }
  }

  pill.style.left = `${Math.round(centerX)}px`;
  let pillSc = 1;
  if (natW > maxAvailW && maxAvailW > 80) {
    pillSc = clamp(maxAvailW / natW, 0.58, 0.99);
    pill.style.transform = `translateX(-50%) scale(${pillSc.toFixed(4)})`;
  } else {
    pill.style.transform = "translateX(-50%)";
  }

  const realRect = pill.getBoundingClientRect();
  const pillH = Math.ceil(realRect.height || (pill.offsetHeight * pillSc) || (compact ? 26 : 40));
  startEl.style.setProperty("--lobby-pill-offset", `${pillH + gap + 3}px`);

  if (!fromFit) {
    if (typeof uiTipTarget !== "undefined" && uiTipTarget && typeof positionUiTooltip === "function") {
      positionUiTooltip(uiTipTarget);
    }
    if (typeof fitFluidMenuLayout === "function") {
      requestAnimationFrame(fitFluidMenuLayout);
    }
  }
}

function syncLobbyFloatingBadge() {
  const startEl = document.getElementById("start-screen");
  let pill = document.getElementById("lobby-floating-pill");
  const inMenuLobby =
    gameState === STATE.MENU && net.role !== "none" && activeMenuTab !== "mp";
  if (startEl) startEl.classList.toggle("has-lobby-pill", inMenuLobby);
  if (!inMenuLobby) {
    if (pill) pill.classList.add("hidden");
    if (startEl) startEl.style.removeProperty("--lobby-pill-offset");
    return;
  }
  if (!pill) {
    pill = document.createElement("div");
    pill.id = "lobby-floating-pill";
    pill.className = "lobby-floating-pill";
    startEl?.appendChild(pill);
  }
  const cnt = (net.lobbyPlayers || []).length || 1;
  const codeTxt = net.roomId || "ЛОББИ";
  const roleTxt = net.role === "host" ? "Хост" : "Гость";
  const isCompactPill =
    (typeof isMobileLayout === "function" && isMobileLayout()) ||
    window.innerWidth <= 960 ||
    window.innerHeight <= 540;
  pill.classList.remove("hidden");
  pill.innerHTML =
    `<span class="lfp-dot"></span>` +
    `<div class="lfp-info">` +
      `<span class="lfp-title">${isCompactPill ? escapeTipText(codeTxt) : `Вы в лобби · ${escapeTipText(codeTxt)}`}</span>` +
      `<span class="lfp-sub">${isCompactPill ? `${cnt}/${MAX_PLAYERS}` : `${roleTxt} · Игроков: ${cnt}/${MAX_PLAYERS}`}</span>` +
    `</div>` +
    `<button type="button" class="btn lfp-return-btn">В лобби</button>` +
    `<button type="button" class="btn secondary lfp-leave-btn" data-tip="Покинуть лобби">×</button>`;
  pill.querySelector(".lfp-return-btn")?.addEventListener("click", () => {
    sfx.coin();
    switchMenuTab("mp");
  });
  pill.querySelector(".lfp-leave-btn")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    hideUiTooltip();
    sfx.coin();
    net.disconnect();
  });
  positionLobbyFloatingBadge();
  requestAnimationFrame(positionLobbyFloatingBadge);
}

function switchMenuTab(tab) {
  const valid = ["play", "mp", "trials", "achievements", "guide", "settings"];
  const next = valid.includes(tab) ? tab : "play";
  if (typeof listeningAction !== "undefined" && listeningAction) {
    listeningAction = null;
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

  if (next !== "settings" && typeof fitSettingsModal === "function") {
    fitSettingsModal(true);
  }
  if (next === "play") {
    buildCharacterSelector();
    syncRunSaveUI();
    requestAnimationFrame(refreshAllHeroSliders);
  } else if (next === "mp") {
    syncRunSaveUI();
    requestAnimationFrame(refreshAllHeroSliders);
  } else if (next === "trials") {
    renderTrialsModal();
  } else if (next === "achievements") {
    renderAchievementsModal();
    if (typeof activeAchTab !== "undefined" && activeAchTab === "leaderboard" && typeof renderLeaderboardPanel === "function") {
      renderLeaderboardPanel(false);
    }
  } else if (next === "guide") {
    if (typeof renderGuideTab === "function") renderGuideTab();
  } else if (next === "settings") {
    mountSettingsBody("menu-settings-mount", false);
    syncGameSettingsUI();
    renderControlsModal();
    switchSettingsTab(activeSettingsTab);
    if (typeof fitSettingsModal === "function") {
      requestAnimationFrame(() => fitSettingsModal(false));
    }
  }
  requestAnimationFrame(fitFluidMenuLayout);
  document
    .getElementById("btn-menu-leaderboard")
    ?.classList.toggle(
      "active",
      next === "achievements" &&
        typeof activeAchTab !== "undefined" &&
        activeAchTab === "leaderboard",
    );
  const activePanel = document.querySelector(`#menu-view-${next} .menu-panel-inner`);
  if (activePanel) activePanel.scrollTop = 0;
  syncLobbyFloatingBadge();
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

  const getTrack = () =>
    vp.querySelector(".hero-slider-track") || vp.firstElementChild;

  let pageCount = 1;
  let activeCols = 4;
  let activeGap = 14;
  let activeCardW = 206;
  let maxOffset = 0;
  let pageStops = [0];
  let activePage = 0;
  let currentX = 0;
  let targetX = 0;
  let rafId = null;
  let lastTs = 0;

  let dragActive = false;
  let dragPointerId = null;
  let dragStartX = 0;
  let dragStartOffset = 0;
  let dragLastX = 0;
  let dragLastTs = 0;
  let dragVel = 0;
  let dragMoved = false;

  const getCharSliderMetrics = () => {
    const compact =
      (typeof isMobileLayout === "function" && isMobileLayout()) ||
      window.innerWidth <= 920 ||
      window.innerHeight <= 540;
    const gap = compact ? 6 : 14;
    const innerW = Math.max(120, vp.clientWidth);
    if (!compact) {
      const cardW = Number(((innerW - gap * 3) / 4).toFixed(2));
      return { cols: 4, gap, cardW };
    }
    // На телефонах строго не больше 6 персонажей на слайде (12 героев = ровно 2 слайда по 6)
    const cols =
      innerW >= 460
        ? 6
        : Math.max(3, Math.min(6, Math.floor((innerW + gap) / 86)));
    const cardW = Number(((innerW - gap * (cols - 1)) / cols).toFixed(2));
    return { cols, gap, cardW };
  };

  const applyTransform = () => {
    const track = getTrack();
    if (!track) return;
    vp.scrollLeft = 0;
    track.style.transform = `translate3d(${(-currentX).toFixed(2)}px, 0, 0)`;
  };

  const findNearestPage = (xVal) => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < pageStops.length; i++) {
      const d = Math.abs(pageStops[i] - xVal);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const syncControlsUI = () => {
    const refX = dragActive ? currentX : targetX;
    activePage = maxOffset <= 4 ? 0 : findNearestPage(refX);
    const canPrev = refX > 4;
    const canNext = refX < maxOffset - 4;
    if (prevBtn) {
      prevBtn.disabled = !canPrev;
      prevBtn.classList.toggle("at-edge", !canPrev);
    }
    if (nextBtn) {
      nextBtn.disabled = !canNext;
      nextBtn.classList.toggle("at-edge", !canNext);
    }
    if (dotsEl) {
      if (dotsEl.children.length !== pageCount) {
        dotsEl.innerHTML = "";
        for (let i = 0; i < pageCount; i++) {
          const dot = document.createElement("button");
          dot.type = "button";
          dot.className = "hero-slider-dot";
          dot.setAttribute("aria-label", `Страница ${i + 1}`);
          dot.addEventListener("click", () => goToPage(i));
          dotsEl.appendChild(dot);
        }
      }
      dotsEl.classList.toggle("hidden", pageCount <= 1);
      Array.from(dotsEl.children).forEach((d, idx) =>
        d.classList.toggle("active", idx === activePage),
      );
    }
  };

  const startAnim = () => {
    if (rafId !== null) return;
    lastTs = performance.now();
    const step = (ts) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      if (dragActive) {
        rafId = null;
        return;
      }
      const diff = targetX - currentX;
      if (Math.abs(diff) <= 0.35) {
        currentX = targetX;
        applyTransform();
        syncControlsUI();
        rafId = null;
        return;
      }
      // Плавное экспоненциальное смещение (одинаково мягкое на 60/120/144 Гц)
      const alpha = 1 - Math.exp(-12.5 * dt);
      currentX += diff * alpha;
      applyTransform();
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  };

  const goToPage = (idx, instant = false) => {
    const clampedIdx = clamp(idx, 0, Math.max(0, pageStops.length - 1));
    activePage = clampedIdx;
    targetX = clamp(pageStops[clampedIdx] ?? 0, 0, maxOffset);
    if (instant) {
      currentX = targetX;
      applyTransform();
    } else {
      startAnim();
    }
    syncControlsUI();
  };

  const refresh = (instant = false) => {
    const track = getTrack();
    if (!track) return;
    let charCols = 0;
    if (viewportId === "char-slider-viewport" && vp.clientWidth > 160) {
      const m = getCharSliderMetrics();
      activeCols = m.cols;
      activeGap = m.gap;
      activeCardW = m.cardW;
      charCols = m.cols;
      vp.style.setProperty("--hero-card-w", `${m.cardW}px`);
    } else {
      vp.style.removeProperty("--hero-card-w");
    }

    const vw = Math.max(
      1,
      viewportId === "char-slider-viewport" ? vp.clientWidth : vp.clientWidth - 4,
    );
    const trackW = track.scrollWidth;
    maxOffset = Math.max(0, Math.round(trackW - vw));

    if (maxOffset <= 4) {
      pageCount = 1;
      pageStops = [0];
    } else if (charCols > 0) {
      const totalCards = track.querySelectorAll(".char-card").length;
      pageCount =
        totalCards <= charCols
          ? 1
          : Math.max(2, Math.ceil(totalCards / charCols));
      const stepPx = charCols * (activeCardW + activeGap);
      pageStops = [];
      for (let i = 0; i < pageCount; i++) {
        pageStops.push(
          i === pageCount - 1 ? maxOffset : Math.min(maxOffset, Math.round(i * stepPx)),
        );
      }
    } else {
      pageCount = Math.max(2, Math.ceil(trackW / vw));
      pageStops = [];
      for (let i = 0; i < pageCount; i++) {
        pageStops.push(
          pageCount <= 1 ? 0 : Math.round((i / (pageCount - 1)) * maxOffset),
        );
      }
    }

    targetX = clamp(pageStops[Math.min(activePage, pageStops.length - 1)] ?? targetX, 0, maxOffset);
    if (instant || Math.abs(targetX - currentX) < 1) {
      currentX = targetX;
      applyTransform();
    } else {
      currentX = clamp(currentX, 0, maxOffset);
      applyTransform();
      startAnim();
    }
    syncControlsUI();
  };

  prevBtn?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    goToPage(activePage - 1);
  });
  nextBtn?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    goToPage(activePage + 1);
  });

  // Плавная прокрутка колёсиком мыши или тачпадом с мягким доведением до слайда
  let wheelSnapTimer = null;
  let lastWheelPageTs = 0;
  vp.addEventListener(
    "wheel",
    (ev) => {
      if (maxOffset <= 4) return;
      const delta =
        Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (Math.abs(delta) < 2) return;
      ev.preventDefault();
      const now = performance.now();
      if (Math.abs(delta) >= 45 && now - lastWheelPageTs > 220) {
        lastWheelPageTs = now;
        goToPage(activePage + (delta > 0 ? 1 : -1));
        return;
      }
      targetX = clamp(targetX + delta * 1.15, 0, maxOffset);
      startAnim();
      syncControlsUI();
      if (wheelSnapTimer) clearTimeout(wheelSnapTimer);
      wheelSnapTimer = setTimeout(() => {
        goToPage(findNearestPage(targetX));
      }, 150);
    },
    { passive: false },
  );

  // Плавный свайп и перетаскивание (едино для мыши и сенсорных экранов)
  vp.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    if (maxOffset <= 4) return;
    dragActive = true;
    dragPointerId = ev.pointerId;
    dragMoved = false;
    dragStartX = ev.clientX;
    dragStartOffset = currentX;
    dragLastX = ev.clientX;
    dragLastTs = performance.now();
    dragVel = 0;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    vp.classList.add("is-dragging");
  });

  const onPointerMove = (ev) => {
    if (!dragActive || ev.pointerId !== dragPointerId) return;
    const now = performance.now();
    const dxTotal = ev.clientX - dragStartX;
    if (Math.abs(dxTotal) > 8) dragMoved = true;
    if (!dragMoved) return;
    const dtMs = Math.max(1, now - dragLastTs);
    const instVel = (ev.clientX - dragLastX) / dtMs;
    dragVel = dragVel * 0.55 + instVel * 0.45;
    dragLastX = ev.clientX;
    dragLastTs = now;

    let nextX = dragStartOffset - dxTotal;
    // Мягкое резиновое сопротивление на краях слайдера
    if (nextX < 0) nextX *= 0.28;
    else if (nextX > maxOffset) nextX = maxOffset + (nextX - maxOffset) * 0.28;
    currentX = nextX;
    targetX = clamp(nextX, 0, maxOffset);
    applyTransform();
    syncControlsUI();
  };

  const onPointerEnd = (ev) => {
    if (!dragActive || ev.pointerId !== dragPointerId) return;
    const dxTotal = ev.clientX - dragStartX;
    dragActive = false;
    dragPointerId = null;
    vp.classList.remove("is-dragging");

    if (dragMoved) {
      vp.dataset.justDragged = String(performance.now());
      const startPage = findNearestPage(dragStartOffset);
      const swipeThreshold = Math.min(90, Math.max(36, vp.clientWidth * 0.14));
      if (dxTotal < -swipeThreshold || dragVel < -0.32) {
        goToPage(Math.min(pageCount - 1, startPage + 1));
      } else if (dxTotal > swipeThreshold || dragVel > 0.32) {
        goToPage(Math.max(0, startPage - 1));
      } else {
        goToPage(findNearestPage(clamp(currentX, 0, maxOffset)));
      }
    } else {
      targetX = clamp(targetX, 0, maxOffset);
      startAnim();
    }
  };

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);

  const ctrl = { refresh, goToPage };
  heroSliderRegistry.set(viewportId, ctrl);
  requestAnimationFrame(() => refresh(true));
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


const HERO_UI_ACCENTS = {
  alchemist: ["#80ed99", "rgba(128, 237, 153, 0.34)"],
  warden: ["#ffd166", "rgba(255, 209, 102, 0.34)"],
  chronomancer: ["#72efdd", "rgba(114, 239, 221, 0.34)"],
  pyro_glass: ["#ff7b00", "rgba(255, 123, 0, 0.36)"],
  thornweaver: ["#70e000", "rgba(112, 224, 0, 0.34)"],
  mirage: ["#34d399", "rgba(52, 211, 153, 0.34)"],
  volt_smith: ["#38bdf8", "rgba(56, 189, 248, 0.34)"],
  stargazer: ["#c77dff", "rgba(199, 125, 255, 0.36)"],
  frost_knight: ["#4cc9f0", "rgba(76, 201, 240, 0.34)"],
  blood_reaper: ["#ff2a5f", "rgba(255, 42, 95, 0.36)"],
  rune_golem: ["#f4a261", "rgba(244, 162, 97, 0.36)"],
  void_harbinger: ["#c77dff", "rgba(199, 125, 255, 0.36)"],
};
function applyHeroAccentVars(el, charId) {
  if (!el) return;
  const pair = HERO_UI_ACCENTS[charId] || HERO_UI_ACCENTS.alchemist;
  el.style.setProperty("--hero-accent", pair[0]);
  el.style.setProperty("--hero-accent-glow", pair[1]);
}

function buildCharacterSelector() {
  const grid = document.getElementById("char-grid");
  if (!grid) return;
  if (!isCharUnlocked(selectedCharId) || !CHARACTERS.some((c) => c.id === selectedCharId)) {
    selectedCharId = "alchemist";
  }
  if (!CHARACTERS.some((c) => c.id === menuPreviewCharId)) {
    menuPreviewCharId = selectedCharId;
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
      (ch.id === menuPreviewCharId ? " selected" : "") +
      (!unlocked ? " locked" : "");
    card.dataset.id = ch.id;

    if (!unlocked) {
      const lock = document.createElement("span");
      lock.className = "char-lock-badge";
      lock.textContent = "🔒";
      card.appendChild(lock);
    }

    applyHeroAccentVars(card, ch.id);
    const pCanvas = document.createElement("canvas");
    pCanvas.width = 136;
    pCanvas.height = 136;
    pCanvas.className = "char-portrait";
    const pCtx = pCanvas.getContext("2d");
    pCtx.save();
    pCtx.scale(2, 2);
    pCtx.translate(34, 34);
    drawHeroSprite(pCtx, ch.id, 21.5, !!ch.flying);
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
      if (typeof hideUiTooltip === "function") hideUiTooltip();
      menuPreviewCharId = ch.id;
      if (unlocked) {
        const inOnlineLobby =
          typeof net !== "undefined" &&
          net &&
          net.role !== "none" &&
          gameState === STATE.MENU;
        const takenByOther =
          inOnlineLobby &&
          (net.lobbyPlayers || []).some(
            (x) => x.slot !== net.mySlot && x.charId === ch.id,
          );
        const lockedBySave =
          inOnlineLobby &&
          (net.lobbyPlayers || []).some(
            (x) => x.slot === net.mySlot && x.lockedBySave,
          );
        if (takenByOther || lockedBySave) {
          sfx.hurt();
        } else {
          selectedCharId = ch.id;
          saveLastHeroId(ch.id);
          if (inOnlineLobby) net.setLobbyHero(ch.id);
          sfx.coin();
        }
      } else {
        sfx.hurt();
      }
      document
        .querySelectorAll(".char-card")
        .forEach((c) =>
          c.classList.toggle(
            "selected",
            c.dataset.id === menuPreviewCharId,
          ),
        );
      syncMenuHeroCaption(menuPreviewCharId);
    });
    grid.appendChild(card);
  });
  syncMenuHeroCaption(menuPreviewCharId);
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
    applyHeroAccentVars(btn, ch.id);

    const c = document.createElement("canvas");
    c.width = 68;
    c.height = 68;
    const cCtx = c.getContext("2d");
    cCtx.save();
    cCtx.scale(2, 2);
    cCtx.translate(17, 17);
    drawHeroSprite(cCtx, ch.id, 10.8, !!ch.flying);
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
    const unlockedCnt = CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).length;
    if (track && track.children.length !== unlockedCnt) buildDeathHeroPicker();
    wrap.classList.toggle("hidden");
    net.renderRematchUI();
    requestAnimationFrame(() => heroSliderRegistry.get("mp-death-viewport")?.refresh());
  });

// Горизонтальный слайдер для полосы синергий (Окно предметов и Пауза)
const synSliderRegistry = new Map();

function renderSynergyBarSlider(barEl, activeSyns, myItems, opts = {}) {
  if (!barEl) return;
  const barId = barEl.id || "syn-bar";
  const showStatTag = !!opts.showStatTag;
  const emptyText = opts.emptyText || "Пока не собраны";
  const emptyTip = opts.emptyTip || "";

  const prevEntry = synSliderRegistry.get(barId);
  if (prevEntry && prevEntry.cleanup) prevEntry.cleanup();
  const savedOffset = prevEntry ? prevEntry.offset || 0 : 0;

  barEl.innerHTML = `<span class="synergy-bar-lbl">Синергии (${activeSyns.length})</span>`;

  if (!activeSyns || activeSyns.length === 0) {
    const emptyEl = document.createElement("span");
    emptyEl.className = "synergy-empty";
    emptyEl.textContent = emptyText;
    if (emptyTip) {
      emptyEl.dataset.tipTitle = "Синергии";
      emptyEl.dataset.tip = emptyTip;
      emptyEl.dataset.tipTap = "1";
    }
    barEl.appendChild(emptyEl);
    synSliderRegistry.delete(barId);
    return;
  }

  const shell = document.createElement("div");
  shell.className = "syn-slider-shell";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "syn-nav-btn syn-prev hidden";
  prevBtn.setAttribute("aria-label", "Предыдущие синергии");
  prevBtn.textContent = "‹";

  const vp = document.createElement("div");
  vp.className = "syn-slider-viewport";

  const track = document.createElement("div");
  track.className = "syn-slider-track";

  activeSyns.forEach((syn) => {
    const chip = document.createElement("span");
    chip.className = "synergy-chip";
    chip.dataset.tipTitle = syn.name;
    const comboLbl = getSynergyPairLabel(syn, myItems);
    if (comboLbl) chip.dataset.tipSub = comboLbl;
    chip.dataset.tip = syn.desc;
    chip.dataset.tipTap = "1";
    const shortEff = showStatTag ? SYNERGY_STAT_TAGS[syn.id] || "" : "";
    chip.innerHTML =
      `<span class="synergy-chip-dot" style="background:${syn.color}"></span>` +
      `<span class="synergy-chip-name">${syn.name}</span>` +
      (shortEff ? `<span class="synergy-chip-stat">${shortEff}</span>` : "");
    track.appendChild(chip);
  });

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "syn-nav-btn syn-next hidden";
  nextBtn.setAttribute("aria-label", "Следующие синергии");
  nextBtn.textContent = "›";

  vp.appendChild(track);
  shell.append(prevBtn, vp, nextBtn);
  barEl.appendChild(shell);

  let maxOffset = 0;
  let currentX = savedOffset;
  let targetX = savedOffset;
  let rafId = null;
  let lastTs = 0;

  let dragActive = false;
  let dragPointerId = null;
  let dragStartX = 0;
  let dragStartOffset = 0;
  let dragLastX = 0;
  let dragLastTs = 0;
  let dragVel = 0;
  let dragMoved = false;
  let suppressClickUntil = 0;

  const entry = {
    offset: savedOffset,
    refresh: null,
    cleanup: () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };

  const applyTransform = () => {
    if (track.style.transform) track.style.transform = "";
    vp.scrollLeft = Math.round(clamp(currentX, 0, maxOffset));
  };

  const syncControls = () => {
    const refX = dragActive ? currentX : targetX;
    const overflow = maxOffset > 2;
    prevBtn.classList.toggle("hidden", !overflow);
    nextBtn.classList.toggle("hidden", !overflow);
    vp.classList.toggle("is-draggable", overflow);
    const canPrev = overflow && refX > 2;
    const canNext = overflow && refX < maxOffset - 2;
    prevBtn.disabled = !canPrev;
    nextBtn.disabled = !canNext;
    vp.classList.toggle("has-left", canPrev);
    vp.classList.toggle("has-right", canNext);
    entry.offset = targetX;
  };

  const stepAnim = (ts) => {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    const diff = targetX - currentX;
    if (Math.abs(diff) < 0.45) {
      currentX = Math.round(targetX);
      applyTransform();
      syncControls();
      rafId = null;
      lastTs = 0;
      return;
    }
    const alpha = 1 - Math.exp(-15 * dt);
    currentX += diff * alpha;
    applyTransform();
    syncControls();
    rafId = requestAnimationFrame(stepAnim);
  };

  const startAnim = () => {
    if (!rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(stepAnim);
    }
  };

  const recalc = () => {
    if (!barEl.isConnected) return;
    const vw = vp.clientWidth;
    const tw = track.scrollWidth;
    if (vw <= 0) return;
    maxOffset = Math.max(0, Math.ceil(tw - vw));
    currentX = Math.round(clamp(currentX, 0, maxOffset));
    targetX = Math.round(clamp(targetX, 0, maxOffset));
    applyTransform();
    syncControls();
  };

  entry.refresh = recalc;
  synSliderRegistry.set(barId, entry);

  const slideBy = (dir) => {
    if (maxOffset <= 2) return;
    hideUiTooltip();
    const step = Math.max(105, Math.round(vp.clientWidth * 0.72));
    targetX = clamp(targetX + dir * step, 0, maxOffset);
    syncControls();
    startAnim();
  };

  prevBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    slideBy(-1);
  });
  nextBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    slideBy(1);
  });

  shell.addEventListener(
    "wheel",
    (ev) => {
      if (maxOffset <= 2) return;
      ev.preventDefault();
      ev.stopPropagation();
      hideUiTooltip();
      const delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      targetX = clamp(targetX + delta * 0.9, 0, maxOffset);
      syncControls();
      startAnim();
    },
    { passive: false },
  );

  vp.addEventListener("pointerdown", (ev) => {
    if (maxOffset <= 2) return;
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    dragActive = true;
    dragPointerId = ev.pointerId;
    dragStartX = ev.clientX;
    dragStartOffset = currentX;
    dragLastX = ev.clientX;
    dragLastTs = performance.now();
    dragVel = 0;
    dragMoved = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  });

  vp.addEventListener("pointermove", (ev) => {
    if (!dragActive || ev.pointerId !== dragPointerId) return;
    const dx = ev.clientX - dragStartX;
    if (!dragMoved && Math.abs(dx) > 5) {
      dragMoved = true;
      vp.classList.add("is-dragging");
      vp.setPointerCapture?.(ev.pointerId);
      hideUiTooltip();
    }
    if (!dragMoved) return;
    ev.preventDefault();
    const now = performance.now();
    const dtMs = Math.max(4, now - dragLastTs);
    dragVel = (ev.clientX - dragLastX) / dtMs;
    dragLastX = ev.clientX;
    dragLastTs = now;
    currentX = clamp(dragStartOffset - dx, 0, maxOffset);
    targetX = currentX;
    applyTransform();
    syncControls();
  });

  const endDrag = (ev) => {
    if (!dragActive || (ev && ev.pointerId !== dragPointerId)) return;
    const moved = dragMoved;
    dragActive = false;
    dragPointerId = null;
    dragMoved = false;
    vp.classList.remove("is-dragging");
    if (moved) {
      try {
        vp.releasePointerCapture?.(ev.pointerId);
      } catch (e) {}
      suppressClickUntil = performance.now() + 260;
      targetX = clamp(currentX - dragVel * 95, 0, maxOffset);
      syncControls();
      startAnim();
    }
  };

  vp.addEventListener("pointerup", endDrag);
  vp.addEventListener("pointercancel", endDrag);

  vp.addEventListener(
    "click",
    (ev) => {
      if (performance.now() < suppressClickUntil) {
        ev.stopPropagation();
        ev.preventDefault();
      }
    },
    true,
  );

  recalc();
  requestAnimationFrame(recalc);
}

function refreshAllSynergySliders() {
  synSliderRegistry.forEach((entry) => {
    if (entry && entry.refresh) entry.refresh();
  });
}

let itemsModalPage = 0;

function renderItemsModalPage(maxRowsOverride = null) {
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
    renderSynergyBarSlider(synBar, activeSyns, myItems, {
      showStatTag: true,
      emptyText: "Пока не собраны",
      emptyTip:
        "Некоторые комбинации предметов усиливают друг друга. Собранные синергии появятся здесь.",
    });
  }

  if (titleEl) {
    titleEl.textContent =
      totalOwnedStacks > ownedList.length
        ? `Предметы (${totalOwnedStacks}, уник. ${ownedList.length})`
        : `Предметы (${ownedList.length})`;
  }

  const vsIm = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
  const vw = vsIm.w || window.innerWidth || 800;
  const vh = vsIm.h || window.innerHeight || 600;
  const mobile = isMobileLayout();
  const ultraLow = vh <= 390;
  const cols = vw <= 480 ? 1 : vw <= 760 ? 2 : 3;
  listEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  const cs = window.getComputedStyle(listEl);
  const padY =
    (parseFloat(cs.paddingTop) || 8) + (parseFloat(cs.paddingBottom) || 8);
  const gap =
    parseFloat(cs.rowGap || cs.gap) || (ultraLow ? 5 : mobile ? 6 : 10);
  const boxEl = document.querySelector("#items-modal .items-modal-box");
  const headEl = document.querySelector("#items-modal .items-modal-header");
  const maxModalH = Math.max(140, vh - (vh <= 430 ? 10 : 18));
  const usedTop = (headEl?.offsetHeight || 34) + (synBar?.offsetHeight || 26) + (ultraLow ? 16 : 24);
  const availH = Math.max(56, maxModalH - usedTop - padY);
  const cardH = ultraLow ? 56 : mobile ? 64 : 74;
  const minRows = ultraLow ? 1 : 2;
  let rows = Math.max(
    minRows,
    Math.min(4, Math.floor((availH + gap) / (cardH + gap))),
  );
  if (maxRowsOverride !== null) {
    rows = Math.max(1, Math.min(rows, maxRowsOverride));
  }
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

  // Пост-проверка против реальной высоты окна (не clientHeight при height:auto!)
  if (
    rows > 1 &&
    ((listEl.clientHeight > 0 && listEl.scrollHeight > listEl.clientHeight + 2) ||
      (boxEl && boxEl.offsetHeight > maxModalH + 2))
  ) {
    renderItemsModalPage(rows - 1);
    return;
  }
  if (typeof fitFluidMenuLayout === "function") {
    requestAnimationFrame(fitFluidMenuLayout);
  }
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
  requestAnimationFrame(fitFluidMenuLayout);
}

function closeItemsModal() {
  hideUiTooltip();
  touchItemsOpen = false;
  document.getElementById("items-modal")?.classList.add("hidden");
}

// --- ПРОРАБОТАННЫЙ ИНВЕНТАРЬ В ОКНЕ ПАУЗЫ ---
let pauseInvPage = 0;
let clientLocalPauseOpen = false;

function renderPauseInventory(maxRowsOverride = null) {
  if (!window.game) return;
  const p = window.game.getLocalPlayer();
  const charId =
    window.game.netRole === "client"
      ? p.charId || selectedCharId
      : window.game.charConfig.id;
  const ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
  const floorTitleTxt =
    typeof window.game.getFloorTitle === "function"
      ? window.game.getFloorTitle()
      : FLOOR_THEMES[window.game.floorIndex % FLOOR_THEMES.length].name;

  // 1. Карточка героя в левой колонке паузы
  const heroBox = document.getElementById("pause-inv-hero");
  if (heroBox) {
    heroBox.innerHTML = "";
    const c = document.createElement("canvas");
    c.width = 92;
    c.height = 92;
    c.style.width = "46px";
    c.style.height = "46px";
    c.className = "pause-hero-portrait";
    applyHeroAccentVars(c, ch.id);
    const g = c.getContext("2d");
    g.save();
    g.scale(2, 2);
    g.translate(23, 23);
    drawHeroSprite(g, ch.id, 14.6, !!p.flying);
    g.restore();

    const meta = document.createElement("div");
    meta.className = "pause-hero-meta";
    meta.innerHTML =
      `<div class="pause-hero-name">${escapeTipText(ch.name)} <span class="pause-hero-cls">${escapeTipText(ch.roleClass || "")}</span></div>` +
      `<div class="pause-hero-sub">${escapeTipText(floorTitleTxt)} • Ур. ${window.game.player.level || 1}</div>`;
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
      parts.push(
        `<div class="pause-skill-chip ${lvl === 0 ? "locked" : ""}" data-tip-mode="ability" data-ability-id="${slot.id}" data-hero-id="${charId}" data-skill-slot="${idx + 1}" data-skill-level="${lvl}" data-in-game-tip="1" data-tip-tap="1">` +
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
    renderSynergyBarSlider(synBox, activeSyns, myItems, {
      showStatTag: false,
      emptyText: "Пока не активированы",
      emptyTip:
        "Некоторые комбинации предметов усиливают друг друга. Собранные синергии появятся здесь.",
    });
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

  const vsP = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
  const vwP = vsP.w || window.innerWidth || 800;
  const vhP = vsP.h || window.innerHeight || 600;
  const narrowPause = vwP <= 640;
  const colsP = narrowPause ? 1 : 2;
  // Синхронизируем колонки CSS строго с JS — исключаем разъезд 2 колонок JS против 1 колонки CSS!
  gridEl.style.gridTemplateColumns = colsP === 1 ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))";
  const compact = vwP <= 920 || vhP <= 580;
  const ultraLow = vhP <= 390;
  const csP = window.getComputedStyle(gridEl);
  const gapP = parseFloat(csP.rowGap || csP.gap) || (compact ? 5 : 8);
  const cardHP = ultraLow ? 58 : compact ? 64 : 78;

  const parchEl = document.querySelector("#pause-screen .pause-parchment");
  const topEl = document.querySelector("#pause-screen .pause-inv-top");
  const headEl = document.querySelector("#pause-screen .pause-inv-items-head");
  const maxModalH = Math.max(140, vhP - (vhP <= 430 ? 10 : 18));
  const usedAbove =
    (topEl?.offsetHeight || (compact ? 54 : 74)) +
    (synBox?.offsetHeight || (compact ? 28 : 34)) +
    (headEl?.offsetHeight || (compact ? 24 : 30)) +
    (ultraLow ? 28 : compact ? 36 : 74);
  const availHP = Math.max(cardHP, maxModalH - usedAbove);
  const minRows = ultraLow ? 1 : 2;
  let rowsP = Math.max(
    minRows,
    Math.min(4, Math.floor((availHP + gapP) / (cardHP + gapP))),
  );
  if (maxRowsOverride !== null) {
    rowsP = Math.max(1, Math.min(rowsP, maxRowsOverride));
  }
  const perPage = colsP * rowsP;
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

  // Пост-проверка против реальной высоты окна (не clientHeight при height:auto!)
  if (
    rowsP > 1 &&
    ((gridEl.clientHeight > 0 && gridEl.scrollHeight > gridEl.clientHeight + 2) ||
      (parchEl && parchEl.offsetHeight > maxModalH + 2))
  ) {
    renderPauseInventory(rowsP - 1);
    return;
  }
  if (typeof fitFluidMenuLayout === "function") {
    requestAnimationFrame(fitFluidMenuLayout);
  }
}

function toggleClientLocalPause(forceState = null) {
  if (!window.game || window.game.netRole !== "client") return;
  const next = forceState !== null ? !!forceState : !clientLocalPauseOpen;
  if (next && gameState !== STATE.PLAYING) return;
  clientLocalPauseOpen = next;
  const ps = document.getElementById("pause-screen");
  if (!ps) return;
  if (next) {
    if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
    hideUiTooltip();
    closeItemsModal();
    hoveredAbilityPreview = null;
    pauseInvPage = 0;
    const sub = document.getElementById("pause-subtitle");
    if (sub) sub.textContent = "Меню гостя — игра у хоста продолжается";
    document.getElementById("btn-pause-restart")?.classList.add("hidden");
    syncPauseSaveUI(false, true);
    ps.classList.remove("hidden");
    renderPauseInventory();
    requestAnimationFrame(fitFluidMenuLayout);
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
    if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
    hideUiTooltip();
    closeItemsModal();
    hoveredAbilityPreview = null;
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
    const savedNow = window.game ? saveRunSnapshot(window.game, "pause") : false;
    syncPauseSaveUI(savedNow, false);
    document.getElementById("pause-screen").classList.remove("hidden");
    renderPauseInventory();
    requestAnimationFrame(fitFluidMenuLayout);
    music.setDuck(0.45);
    window.YaBridge?.gameplayStop();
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
      window.YaBridge?.gameplayStart();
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
  document.getElementById("tutorial-hud")?.classList.add("hidden");
  document.getElementById("tutorial-complete-screen")?.classList.add("hidden");
  const sb = document.getElementById("hud-status-bar");
  const bn = document.getElementById("banner");
  const sp = document.getElementById("skill-points-pill");
  if (sb) sb.style.top = "";
  if (bn) {
    bn.classList.remove("show");
    bn.style.top = "";
  }
  if (sp) sp.style.bottom = "";
}

function syncPauseSaveUI(savedNow = false, isGuest = false) {
  const isTut = !!(window.game && window.game.isTutorial);
  const exitBtn = document.getElementById("btn-pause-menu");
  if (exitBtn) {
    exitBtn.textContent = isTut
      ? "Пропустить обучение"
      : isGuest
        ? "Выйти в меню"
        : "Сохранить и выйти";
  }
  const rstBtn = document.getElementById("btn-pause-restart");
  if (rstBtn) {
    rstBtn.textContent = isTut ? "Начать обучение сначала" : "Начать заново";
  }
  const actionsCol = document.querySelector("#pause-screen .pause-actions-col");
  if (!actionsCol) return;
  let badge = document.getElementById("pause-save-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "pause-save-badge";
    badge.className = "pause-save-badge hidden";
    const btnStack = actionsCol.querySelector(".pause-btn-stack");
    if (btnStack) actionsCol.insertBefore(badge, btnStack);
    else actionsCol.appendChild(badge);
  }
  if (isGuest) {
    badge.classList.add("hidden");
  } else if (savedNow) {
    const modeLabel =
      window.game && window.game.netRole === "host"
        ? "Кооп-забег сохранён"
        : "Забег сохранён";
    badge.textContent = `✓ ${modeLabel}`;
    badge.classList.remove("hidden");
  }
}

function renderLobbySaveBanner() {
  const lobbyWrap = document.getElementById("mp-lobby-wrap");
  if (!lobbyWrap) return;
  let banner = document.getElementById("mp-lobby-save-banner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "mp-lobby-save-banner";
    banner.className = "mp-lobby-save-banner hidden";
    const listEl = document.getElementById("mp-lobby-list");
    if (listEl && listEl.parentNode) {
      listEl.parentNode.insertBefore(banner, listEl);
    } else {
      lobbyWrap.prepend(banner);
    }
  }

  if (net.role === "host") {
    const coopSave = loadRunSave("coop");
    if (!coopSave) {
      banner.classList.add("hidden");
      return;
    }
    banner.classList.remove("hidden");
    banner.classList.toggle("active", !!net.lobbyUseSave);
    const sum = formatSaveSummary(coopSave);
    banner.innerHTML =
      `<div class="mp-save-info">` +
        `<div class="mp-save-title">${net.lobbyUseSave ? "Продолжение сохранения" : "Есть сохранённый кооп"}</div>` +
        `<div class="mp-save-sub">${escapeTipText(sum)}</div>` +
      `</div>` +
      `<button type="button" class="btn secondary mp-save-toggle-btn">${net.lobbyUseSave ? "Новый забег" : "Загрузить"}</button>`;
    banner.querySelector(".mp-save-toggle-btn")?.addEventListener("click", () => {
      sfx.coin();
      net.setLobbyUseSave(!net.lobbyUseSave);
    });
  } else if (net.role === "client" && net.lobbySaveInfo) {
    banner.classList.remove("hidden");
    banner.classList.add("active");
    banner.innerHTML =
      `<div class="mp-save-info">` +
        `<div class="mp-save-title">Хост продолжает сохранённый забег</div>` +
        `<div class="mp-save-sub">${escapeTipText(net.lobbySaveInfo.summary || "")}</div>` +
      `</div>`;
  } else {
    banner.classList.add("hidden");
  }
}

function syncRunSaveUI() {
  // 1. Соло-сохранение в футере главного меню
  const soloSave = loadRunSave("solo");
  const startBtn = document.getElementById("btn-start");
  const footer = startBtn ? startBtn.closest(".menu-play-footer") : null;
  if (footer && startBtn) {
    let wrap = document.getElementById("solo-continue-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "solo-continue-wrap";
      wrap.className = "solo-continue-wrap hidden";

      const contBtn = document.createElement("button");
      contBtn.type = "button";
      contBtn.id = "btn-continue-run";
      contBtn.className = "btn btn-continue-primary";
      contBtn.innerHTML =
        `<span class="cont-main">Продолжить забег</span>` +
        `<span class="cont-meta" id="btn-continue-meta"></span>`;
      contBtn.addEventListener("click", continueSoloRun);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.id = "btn-delete-solo-save";
      delBtn.className = "btn secondary btn-save-del";
      delBtn.textContent = "×";
      delBtn.dataset.tipTitle = "Удалить сохранение";
      delBtn.dataset.tip = "Сбросить сохранённый одиночный забег";
      delBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        hideUiTooltip();
        sfx.coin();
        clearRunSave("solo");
      });

      wrap.append(contBtn, delBtn);
      footer.insertBefore(wrap, startBtn);
    }

    if (soloSave) {
      const metaEl = document.getElementById("btn-continue-meta");
      if (metaEl) metaEl.textContent = formatSaveSummary(soloSave);
      wrap.classList.remove("hidden");
      startBtn.textContent = "Новый забег";
      startBtn.classList.add("has-continue");
    } else {
      wrap.classList.add("hidden");
      startBtn.textContent = "Начать забег";
      startBtn.classList.remove("has-continue");
    }
  }

  // 2. Кооп-сохранение в блоке создания комнаты (онлайн)
  const coopSave = loadRunSave("coop");
  const hostBox = document.getElementById("mp-host-box");
  if (hostBox) {
    let cBox = document.getElementById("mp-coop-save-box");
    if (!cBox) {
      cBox = document.createElement("div");
      cBox.id = "mp-coop-save-box";
      cBox.className = "mp-coop-save-box hidden";
      hostBox.appendChild(cBox);
    }
    const inLobby = net.role !== "none";
    if (coopSave && !inLobby) {
      cBox.classList.remove("hidden");
      cBox.innerHTML =
        `<div class="mp-save-info">` +
          `<div class="mp-save-title">Сохранённый кооп-забег</div>` +
          `<div class="mp-save-sub">${escapeTipText(formatSaveSummary(coopSave))}</div>` +
        `</div>` +
        `<div class="mp-coop-save-actions">` +
          `<button type="button" id="btn-mp-host-save" class="btn mp-btn-load-coop">Открыть с сохранением</button>` +
          `<button type="button" id="btn-mp-del-save" class="btn secondary btn-save-del-sm" data-tip-title="Удалить кооп-сохранение" data-tip="Сбросить сохранённый онлайн-забег">×</button>` +
        `</div>`;
      cBox.querySelector("#btn-mp-host-save")?.addEventListener("click", () => {
        ensureAudio(true);
        sfx.coin();
        net.hostRoom(true);
      });
      cBox.querySelector("#btn-mp-del-save")?.addEventListener("click", (ev) => {
        ev.stopPropagation();
        hideUiTooltip();
        sfx.coin();
        clearRunSave("coop");
      });
    } else {
      cBox.classList.add("hidden");
    }
  }
  renderLobbySaveBanner();
  requestAnimationFrame(fitFluidMenuLayout);
}

function getCurrentRunCharId() {
  if (window.game && window.game.charConfig && window.game.charConfig.id) {
    return window.game.charConfig.id;
  }
  return activeRunCharId || selectedCharId || menuPreviewCharId || "alchemist";
}

function openMainMenu() {
  if (
    window.game &&
    window.game.netRole !== "client" &&
    (gameState === STATE.PLAYING || gameState === STATE.PAUSED)
  ) {
    saveRunSnapshot(window.game, "exit");
  }
  // Сохраняем в памяти героя текущего/завершённого забега, чтобы меню открывалось на нём
  const lastPlayed = getCurrentRunCharId();
  if (lastPlayed && isCharUnlocked(lastPlayed)) {
    selectedCharId = lastPlayed;
    menuPreviewCharId = lastPlayed;
    saveLastHeroId(lastPlayed);
  }
  net.disconnect();
  gameState = STATE.MENU;
  window.YaBridge?.gameplayStop();
  syncMenuBodyClass();
  hideAllOverlays();
  document.getElementById("start-screen").classList.remove("hidden");
  document
    .querySelectorAll(".char-card")
    .forEach((c) => c.classList.toggle("selected", c.dataset.id === menuPreviewCharId));
  syncMenuHeroCaption(menuPreviewCharId);
  syncTrialsMenuBadge();
  syncAchievementsMenuBadge();
  syncRunSaveUI();
  switchMenuTab("play");
  music.setDuck(1.0);
  music.play("menu");
}

function startNewRun(forceSkipTutorial = false, overrideCharId = null) {
  const fromMenu = gameState === STATE.MENU;
  const chosenId =
    typeof overrideCharId === "string" && overrideCharId
      ? overrideCharId
      : fromMenu
        ? menuPreviewCharId
        : getCurrentRunCharId();
  if (!isCharUnlocked(chosenId)) {
    sfx.hurt();
    const lockedCard = document.querySelector(`.char-card[data-id="${chosenId}"]`);
    if (lockedCard) showUiTooltip(lockedCard, true);
    return;
  }
  selectedCharId = chosenId;
  menuPreviewCharId = chosenId;
  activeRunCharId = chosenId;
  saveLastHeroId(chosenId);
  if (forceSkipTutorial !== true && !tutorialProfile.seen) {
    startTutorialRun(0, true);
    return;
  }
  if (net.role !== "none") net.disconnect();
  if (document.activeElement) document.activeElement.blur();
  ensureAudio(true);
  hideAllOverlays();
  clearRunSave("solo");
  music.setDuck(1.0);
  if (fromMenu && window.renderer3d && typeof window.renderer3d.startMenuToGameTransition === "function") {
    window.renderer3d.startMenuToGameTransition(1.15);
  }
  window.game = new Game(selectedCharId);
  gameState = STATE.PLAYING;
  syncMenuBodyClass();
  requestAnimationFrame(syncFpsPosition);
  window.YaBridge?.gameplayStart();
  saveRunSnapshot(window.game, "start");
  music.play("floor_0");
}

function continueSoloRun() {
  const save = loadRunSave("solo");
  if (!save) {
    startNewRun();
    return;
  }
  const fromMenu = gameState === STATE.MENU;
  if (net.role !== "none") net.disconnect();
  if (document.activeElement) document.activeElement.blur();
  ensureAudio(true);
  hideAllOverlays();
  music.setDuck(1.0);
  selectedCharId = save.charId || selectedCharId;
  menuPreviewCharId = selectedCharId;
  activeRunCharId = selectedCharId;
  saveLastHeroId(selectedCharId);
  if (fromMenu && window.renderer3d && typeof window.renderer3d.startMenuToGameTransition === "function") {
    window.renderer3d.startMenuToGameTransition(1.15);
  }
  window.game = new Game(selectedCharId, { restoreSave: save });
  gameState = STATE.PLAYING;
  syncMenuBodyClass();
  requestAnimationFrame(syncFpsPosition);
  window.YaBridge?.gameplayStart();
  saveRunSnapshot(window.game, "resume");
  music.play(
    window.game.inFinalArena
      ? "final"
      : `floor_${window.game.floorIndex % FLOOR_THEMES.length}`,
  );
}

function startOnlineGame(role, roster, mySlot = 0, restoreSave = null, initialNetState = null, isResumed = false) {
  const fromMenu = gameState === STATE.MENU;
  if (document.activeElement) document.activeElement.blur();
  if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
  clientLocalPauseOpen = false;
  ensureAudio(true);
  hideAllOverlays();
  document.body.classList.remove("in-menu");
  music.setDuck(1.0);
  const hostEntry = (roster || []).find((r) => r.slot === 0);
  const myEntry = (roster || []).find((r) => r.slot === mySlot);
  const hostCharId = restoreSave
    ? restoreSave.charId
    : hostEntry
      ? hostEntry.charId
      : selectedCharId;
  if (myEntry) selectedCharId = myEntry.charId;
  menuPreviewCharId = selectedCharId;
  activeRunCharId = selectedCharId;
  saveLastHeroId(selectedCharId);
  net.initRematch(roster);
  if (fromMenu && window.renderer3d && typeof window.renderer3d.startMenuToGameTransition === "function") {
    window.renderer3d.startMenuToGameTransition(1.15);
  }
  window.game = new Game(hostCharId, {
    netRole: role,
    roster,
    mySlot,
    restoreSave: role === "host" ? restoreSave : null,
  });
  if (role === "client" && initialNetState) {
    window.game.applyNetState(initialNetState);
    if (isResumed) {
      window.game.showBanner(
        "ЗАБЕГ ПРОДОЛЖЕН",
        `${window.game.getFloorTitle()} • Ур. ${window.game.player.level || 1}`,
        "#80ed99",
        true,
      );
    }
  }
  gameState = STATE.PLAYING;
  syncMenuBodyClass();
  window.YaBridge?.gameplayStart();
  requestAnimationFrame(syncFpsPosition);
  if (role === "host") {
    saveRunSnapshot(window.game, restoreSave ? "coop_resume" : "coop_start");
  }
  music.play(
    window.game.inFinalArena
      ? "final"
      : `floor_${window.game.floorIndex % FLOOR_THEMES.length}`,
  );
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
    applyHeroAccentVars(btn, ch.id);

    const c = document.createElement("canvas");
    c.width = 68;
    c.height = 68;
    const cCtx = c.getContext("2d");
    cCtx.save();
    cCtx.scale(2, 2);
    cCtx.translate(17, 17);
    drawHeroSprite(cCtx, ch.id, 10.8, !!ch.flying);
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
  const code = net.roomId;
  const copyPromise = window.YaBridge?.copyToClipboard
    ? window.YaBridge.copyToClipboard(code)
    : navigator.clipboard?.writeText
      ? navigator.clipboard.writeText(code).then(() => true).catch(() => false)
      : Promise.resolve(false);
  copyPromise.then((ok) => {
    net.setStatus(ok ? `Код ${code} скопирован` : `Код комнаты: ${code}`);
  });
});

document.getElementById("btn-mp-join").addEventListener("click", () => {
  ensureAudio();
  const val = document.getElementById("mp-room-input").value;
  net.joinRoom(val);
});

document
  .getElementById("btn-start")
  .addEventListener("click", () => startNewRun(false, null));
document
  .getElementById("btn-restart")
  .addEventListener("click", () => {
    const runHero = getCurrentRunCharId();
    if (window.YANDEX_BUILD && window.YaBridge) {
      window.YaBridge.showInterstitial(() => startNewRun(true, runHero));
    } else {
      startNewRun(true, runHero);
    }
  });

function buildVictoryHeroPicker() {
  const wrap = document.getElementById("mp-victory-chars-track");
  if (!wrap) return;
  wrap.innerHTML = "";
  CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).forEach((ch) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mp-mini-char";
    btn.dataset.id = ch.id;
    applyHeroAccentVars(btn, ch.id);

    const c = document.createElement("canvas");
    c.width = 68;
    c.height = 68;
    const cCtx = c.getContext("2d");
    cCtx.save();
    cCtx.scale(2, 2);
    cCtx.translate(17, 17);
    drawHeroSprite(cCtx, ch.id, 10.8, !!ch.flying);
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
    const unlockedCnt = CHARACTERS.filter((ch) => isCharUnlocked(ch.id)).length;
    if (track && track.children.length !== unlockedCnt) buildVictoryHeroPicker();
    wrap.classList.toggle("hidden");
    net.renderVictoryUI();
    requestAnimationFrame(() => heroSliderRegistry.get("mp-victory-viewport")?.refresh());
  });


// Свайп влево/вправо для перелистывания страниц в Окне предметов и Инвентаре паузы (однократная привязка)
(function bindPagedGridSwipes() {
  const attach = (elId, onStep) => {
    const el = document.getElementById(elId);
    if (!el || el.dataset.swipeBound === "1") return;
    el.dataset.swipeBound = "1";
    let active = false;
    let pid = null;
    let sx = 0;
    let sy = 0;
    el.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      active = true;
      pid = ev.pointerId;
      sx = ev.clientX;
      sy = ev.clientY;
    });
    const finish = (ev) => {
      if (!active || (ev && ev.pointerId !== pid)) return;
      const dx = ev ? ev.clientX - sx : 0;
      const dy = ev ? ev.clientY - sy : 0;
      active = false;
      pid = null;
      if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        onStep(dx < 0 ? 1 : -1);
      }
    };
    el.addEventListener("pointerup", finish);
    el.addEventListener("pointercancel", finish);
  };
  attach("items-modal-list", (dir) => {
    const btn = document.getElementById(dir > 0 ? "btn-items-next" : "btn-items-prev");
    if (btn && !btn.disabled && !btn.classList.contains("hidden")) btn.click();
  });
  attach("pause-inv-grid", (dir) => {
    const btn = document.getElementById(dir > 0 ? "btn-pause-inv-next" : "btn-pause-inv-prev");
    if (btn && !btn.disabled && !btn.classList.contains("hidden")) btn.click();
  });
})();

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
  gameSettings.sfxEnabled = !!ev.target.checked;
  saveGameSettings();
  syncAudioSettingsUI();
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
    if (window.game && window.game.isTutorial) {
      startTutorialRun(0, false);
    } else if (net.role === "host" && net.isConnected()) {
      net.hostStartGame(true);
    } else if (window.YANDEX_BUILD && window.YaBridge) {
      const runHero = getCurrentRunCharId();
      window.YaBridge.showInterstitial(() => startNewRun(true, runHero));
    } else {
      startNewRun(true, getCurrentRunCharId());
    }
  });
document
  .getElementById("btn-victory-restart")
  .addEventListener("click", () => {
    const runHero = getCurrentRunCharId();
    if (window.YANDEX_BUILD && window.YaBridge) {
      window.YaBridge.showInterstitial(() => startNewRun(true, runHero));
    } else {
      startNewRun(true, runHero);
    }
  });
document.getElementById("btn-ng-plus").addEventListener("click", () => {
  if (!window.game || gameState !== STATE.VICTORY || window.game.netRole !== "none") return;
  const goNg = () => {
    if (!window.game || gameState !== STATE.VICTORY || window.game.netRole !== "none") return;
    if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
    hideAllOverlays();
    window.game.clearEndAnimState?.();
    window.game.winRecorded = false;
    music.setDuck(1.0);
    gameState = STATE.PLAYING;
    window.YaBridge?.gameplayStart();
    window.game.loadFloor(window.game.floorIndex + 1);
  };
  if (window.YANDEX_BUILD && window.YaBridge) {
    window.YaBridge.showInterstitial(goNg);
  } else {
    goNg();
  }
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
  .addEventListener("click", () => {
    if (window.game && window.game.isTutorial) {
      skipTutorialRun(true);
    } else {
      openMainMenu();
    }
  });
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
document
  .getElementById("btn-menu-leaderboard")
  ?.addEventListener("click", () => {
    sfx.coin();
    if (activeMenuTab === "achievements" && typeof activeAchTab !== "undefined" && activeAchTab === "leaderboard") {
      switchMenuTab("play");
    } else if (typeof openAchievementsModal === "function") {
      openAchievementsModal("leaderboard");
    }
  });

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
    listeningAction = null;
    keybinds = { ...DEFAULT_BINDS };
    saveKeybinds();
    gameSettings = { ...DEFAULT_GAME_SETTINGS };
    saveGameSettings();
    if (muted) toggleMute();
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


// Удержание кнопки R в HUD на телефонах для совместного рестарта в мультиплеере
(function bindMobileCoopRestartBtn() {
  const btn = document.getElementById("btn-coop-restart");
  if (!btn) return;
  let activeTouchId = null;
  let mouseHeld = false;

  const setHeld = (on) => {
    const canHold =
      on &&
      gameState === STATE.PLAYING &&
      !window.YaBridge?.isAudioBlocked();
    touchInput.restartHold = !!canHold;
    btn.classList.toggle("is-holding", !!canHold);
    if (!canHold) {
      rHoldLocked = false;
    }
  };

  btn.addEventListener("contextmenu", (ev) => ev.preventDefault());
  btn.addEventListener(
    "touchstart",
    (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      if (activeTouchId !== null) return;
      const t = ev.changedTouches && ev.changedTouches[0];
      if (!t) return;
      activeTouchId = t.identifier;
      setHeld(true);
    },
    { passive: false },
  );

  const onTouchRelease = (ev) => {
    if (activeTouchId === null) return;
    for (const t of ev.changedTouches || []) {
      if (t.identifier === activeTouchId) {
        activeTouchId = null;
        setHeld(false);
        break;
      }
    }
  };
  btn.addEventListener("touchend", onTouchRelease, { passive: false });
  btn.addEventListener("touchcancel", onTouchRelease, { passive: false });
  window.addEventListener("touchend", onTouchRelease, { passive: true });
  window.addEventListener("touchcancel", onTouchRelease, { passive: true });

  btn.addEventListener("mousedown", (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    mouseHeld = true;
    setHeld(true);
  });
  window.addEventListener("mouseup", () => {
    if (!mouseHeld) return;
    mouseHeld = false;
    setHeld(false);
  });
  if (typeof registerInputResetHook === "function") {
    registerInputResetHook(() => {
      activeTouchId = null;
      mouseHeld = false;
      setHeld(false);
    });
  }
})();

bindActionButton("btn-ab-slot-0", () => window.game.handleAbilityButtonClick(0));
bindActionButton("btn-ab-slot-1", () => window.game.handleAbilityButtonClick(1));
bindActionButton("btn-ab-slot-2", () => window.game.handleAbilityButtonClick(2));
[0, 1, 2].forEach((idx) => {
  const b = document.getElementById(`btn-ab-slot-${idx}`);
  if (!b) return;
  const setPrev = () => {
    if (gameState !== STATE.PLAYING || !window.game) return;
    const slot = (window.game.getLocalPlayer()?.abilities || [])[idx];
    if (!slot || !slot.id) return;
    hoveredAbilityPreview = { abId: slot.id, level: Math.max(1, slot.level || 1) };
  };
  const clearPrev = () => {
    if (hoveredAbilityPreview && hoveredAbilityPreview.abId === b.dataset.abilityId) {
      hoveredAbilityPreview = null;
    }
  };
  b.addEventListener("pointerenter", setPrev);
  b.addEventListener("pointerleave", clearPrev);
  b.addEventListener("touchstart", setPrev, { passive: true });
  b.addEventListener("touchend", clearPrev, { passive: true });
  b.addEventListener("touchcancel", clearPrev, { passive: true });
});
bindActionButton("btn-ab-up-0", () => window.game.upgradeAbilitySlot(0));
bindActionButton("btn-ab-up-1", () => window.game.upgradeAbilitySlot(1));
bindActionButton("btn-ab-up-2", () => window.game.upgradeAbilitySlot(2));
bindActionButton("btn-ab-usable", () => window.game.usePocketItem());
bindActionButton("btn-ab-estus", () => window.game.tryEstus());
bindActionButton("btn-ab-roll", () => window.game.tryRoll());
bindActionButton("btn-ab-bomb", () => window.game.placeBomb());

// Клик / тап по холсту: закрытие карты, открытие окна предметов или реролл в магазине
canvas.addEventListener("click", (ev) => {
  if (touchItemsOpen) {
    closeItemsModal();
    return;
  }
  if (touchMapOpen) {
    toggleTouchMap(ev);
    return;
  }
  const cRect = canvas.getBoundingClientRect();
  const localX = ev.clientX - cRect.left;
  const localY = ev.clientY - cRect.top;
  if (itemsExpandRect) {
    if (
      localX >= itemsExpandRect.x &&
      localX <= itemsExpandRect.x + itemsExpandRect.w &&
      localY >= itemsExpandRect.y &&
      localY <= itemsExpandRect.y + itemsExpandRect.h
    ) {
      openItemsModal();
      return;
    }
  }
  if (gameState !== STATE.PLAYING || !window.game) return;
  const room = window.game.currentRoom;
  if (!room) return;
  const r3d = window.renderer3d;
  const hitWorldPoint = (wx, wy, wh, screenR) => {
    if (r3d && typeof r3d.projectTo2D === "function") {
      const sp = r3d.projectTo2D(wx, wy, wh);
      return Math.hypot(localX - sp.x, localY - sp.y) <= screenR;
    }
    const mx = localX * (CANVAS_W / Math.max(1, cRect.width));
    const my = localY * (CANVAS_H / Math.max(1, cRect.height));
    return Math.hypot(mx - wx, my - wy) < 38;
  };
  if (room.type === "shop" && room.rerollMachine) {
    if (hitWorldPoint(room.rerollMachine.x, room.rerollMachine.y, 26, 46)) {
      window.game.tryShopReroll();
      return;
    }
  }
  if (
    room.altar &&
    room.altar.kind === "challenge" &&
    room.altar.state === "ready"
  ) {
    if (hitWorldPoint(room.altar.x, room.altar.y, 32, 48)) {
      window.game.tryShopReroll();
    }
  }
});

let lastTime = 0;
let fpsFrameCount = 0;
let fpsLastReport = 0;
let lastRenderedState = "";
let lastMenuRenderTs = 0;
let lastFadeActive = false;
let lastPauseSec = -1;
let wasPortraitHold = false;
const cachedHudRects = { hudBottom: 42, hudRight: 0, fpsBottom: 0, partyBottom: 0, statsBottom: 0 };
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
      if (fpsEl) fpsEl.textContent = `${curFps} кадры/сек`;
      fpsFrameCount = 0;
      fpsLastReport = timestamp;
    }
  }

  // Плавное затухание и перезапуск при удержании клавиши рестарта
  const canHoldRestart =
    net.role === "none" &&
    !window.YaBridge?.isAudioBlocked() &&
    (gameState === STATE.PLAYING ||
      gameState === STATE.PAUSED ||
      gameState === STATE.DEAD ||
      gameState === STATE.VICTORY);
  if (canHoldRestart && isActionDown("restart") && !rHoldLocked) {
    rHoldTimer = Math.min(R_HOLD_DURATION, rHoldTimer + dt);
    if (rHoldTimer >= R_HOLD_DURATION) {
      rHoldTimer = 0;
      rHoldLocked = true;
      if (window.game && window.game.isTutorial) startTutorialRun(0, false);
      else startNewRun(true, getCurrentRunCharId());
    }
  } else if (rHoldTimer > 0) {
    rHoldTimer = Math.max(0, rHoldTimer - dt * 2.8);
  }

  const coopRestartActive =
    net.role !== "none" &&
    gameState === STATE.PLAYING &&
    window.game &&
    (window.game.coopRestartTimer || 0) > 0.001;
  const effRestartTimer = coopRestartActive
    ? window.game.coopRestartTimer || 0
    : rHoldTimer;
  const fadeActive = effRestartTimer > 0.001;
  if (fadeActive || lastFadeActive) {
    lastFadeActive = fadeActive;
    const fadeEl = document.getElementById("restart-fade");
    const fillEl = document.getElementById("restart-fade-fill");
    const txtEl = document.getElementById("restart-fade-text");
    const subEl = fadeEl ? fadeEl.querySelector(".restart-fade-sub") : null;
    const keyEl = fadeEl ? fadeEl.querySelector(".restart-fade-key") : null;
    if (fadeEl && fillEl) {
      const progress = clamp(effRestartTimer / R_HOLD_DURATION, 0, 1);
      fadeEl.style.opacity =
        progress > 0.02 ? String(Math.min(1, 0.25 + progress * 0.75)) : "0";
      fillEl.style.width = `${progress * 100}%`;
      if (keyEl) {
        const mobR = typeof isMobileLayout === "function" && isMobileLayout();
        keyEl.classList.toggle("hidden", mobR);
        if (!mobR && typeof formatKeyCode === "function") {
          keyEl.textContent = formatKeyCode(keybinds.restart);
        }
      }
      if (coopRestartActive && window.game) {
        if (txtEl) txtEl.textContent = "Совместный перезапуск";
        if (subEl) {
          subEl.textContent = `Удерживают все игроки (${window.game.coopRestartHolders || 0}/${window.game.coopRestartTotal || 0})`;
        }
      } else {
        if (txtEl) txtEl.textContent = "Перезапуск забега";
        if (subEl) subEl.textContent = "Удерживайте для нового старта";
      }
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
    if (portraitHold !== wasPortraitHold) {
      wasPortraitHold = portraitHold;
      document.body.classList.toggle("portrait-mobile", portraitHold);
      if (gameState === STATE.PLAYING && net.role === "none") {
        if (portraitHold) {
          window.YaBridge?.gameplayStop();
        } else if (!window.YaBridge?.isAudioBlocked()) {
          window.YaBridge?.gameplayStart();
        }
      }
    }
    if (portraitHold) {
      clearAllActiveInputs();
      if (typeof hideUiTooltip === "function") hideUiTooltip();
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
        window.renderer3d.renderMenuBackdrop(menuPreviewCharId || selectedCharId, activeMenuTab);
      }
      // Обучение теперь запускается прямо в живой 3D-игре!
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
  const yaDev = window.YaBridge?.getDeviceType?.();
  if (yaDev === "mobile" || yaDev === "tablet") return true;
  if (yaDev === "desktop") return false;
  const coarse = !!(
    window.matchMedia && window.matchMedia("(pointer: coarse)").matches
  );
  const hasTouch = (navigator.maxTouchPoints || 0) > 0;
  return coarse || (hasTouch && window.innerWidth <= 920);
}

function isPortraitMobile() {
  return isMobileLayout() && window.innerHeight > window.innerWidth;
}

function syncMobileLayout() {
  const mobile = isMobileLayout();
  const portrait = isPortraitMobile();
  document.body.classList.toggle("mobile-layout", mobile);
  document.body.classList.toggle("desktop-layout", !mobile);
  document.body.classList.toggle("portrait-mobile", portrait);
  document.getElementById("tab-btn-controls")?.classList.toggle("hidden", mobile);
  const coopRestartBtn = document.getElementById("btn-coop-restart");
  if (coopRestartBtn) {
    const showRestartBtn = mobile;
    coopRestartBtn.classList.toggle("hidden", !showRestartBtn);
    if (!showRestartBtn && touchInput.restartHold) {
      touchInput.restartHold = false;
      coopRestartBtn.classList.remove("is-holding");
    }
  }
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
  requestAnimationFrame(fitFluidMenuLayout);
}

function syncPartyPanelPosition() {
  const partyEl = document.getElementById("hud-party-panel");
  if (!partyEl || partyEl.classList.contains("hidden")) {
    cachedHudRects.partyBottom = 0;
    return;
  }
  const mobile = isMobileLayout();
  if (mobile) {
    const hudTopEl = document.getElementById("hud-top");
    const hudTopBot = hudTopEl ? Math.round(hudTopEl.getBoundingClientRect().bottom) : 0;
    const baseHudBot = hudTopBot > 0 ? hudTopBot : (cachedHudRects.hudBottom || 40);
    if (hudTopBot > 0) cachedHudRects.hudBottom = hudTopBot;
    const topY = Math.max(
      baseHudBot + 6,
      cachedHudRects.statsBottom > 0 ? cachedHudRects.statsBottom + 6 : baseHudBot + 38,
    );
    partyEl.style.top = `${topY}px`;
    cachedHudRects.partyBottom = 0;
  } else {
    const topY = Math.max(84, (cachedHudRects.hudBottom || 74) + 10);
    partyEl.style.top = `${topY}px`;
    const pr = partyEl.getBoundingClientRect();
    cachedHudRects.partyBottom = pr.bottom > 0 ? Math.round(pr.bottom) : 0;
  }
}

function syncBottomHudOffsets() {
  const mobile = isMobileLayout();
  const vh = window.innerHeight || 600;
  let cursorBottom = mobile ? clamp(Math.round(vh * 0.018), 6, 12) : 94;

  // На ПК отталкиваемся от фактической верхней границы нижней панели способностей #hud-bottom
  if (!mobile) {
    const hudBotEl = document.getElementById("hud-bottom");
    if (hudBotEl) {
      const hbr = hudBotEl.getBoundingClientRect();
      if (hbr.height > 0 && hbr.top > 0) {
        cursorBottom = Math.max(cursorBottom, Math.round(vh - hbr.top + 8));
      }
    }
  }

  // 1. В мобильном обучении плашка обучения живёт внизу по центру (над полосой босса, если она есть)
  const tutEl = document.getElementById("tutorial-hud");
  const bossPreEl = document.getElementById("boss-bar-wrap");
  if (mobile && tutEl && !tutEl.classList.contains("hidden")) {
    let tutBottom = cursorBottom;
    if (bossPreEl && bossPreEl.classList.contains("show")) {
      const br = bossPreEl.getBoundingClientRect();
      if (br.height > 0) tutBottom = Math.max(tutBottom, Math.round(vh - br.top + 6));
    }
    tutEl.style.bottom = `${tutBottom}px`;
    const tr = tutEl.getBoundingClientRect();
    if (tr.height > 0) {
      cursorBottom = Math.max(cursorBottom, Math.round(vh - tr.top + 6));
    }
  }

  // 2. Полоса здоровья босса (если активна)
  const bossEl = document.getElementById("boss-bar-wrap");
  if (bossEl && bossEl.classList.contains("show")) {
    const br = bossEl.getBoundingClientRect();
    if (br.height > 0) {
      cursorBottom = Math.max(cursorBottom, Math.round(vh - br.top + 6));
    }
  }

  // 3. Панель эффектов героя (#hud-status-bar) — строго снизу над панелью навыков/боссом (0 наездов на верхние баннеры и артефакты!)
  const statusEl = document.getElementById("hud-status-bar");
  if (statusEl) {
    statusEl.style.top = "";
    if (statusEl.classList.contains("hidden")) {
      statusEl.style.bottom = "";
    } else {
      statusEl.style.bottom = `${cursorBottom}px`;
      const sr = statusEl.getBoundingClientRect();
      const sH = Math.ceil(sr.height || statusEl.offsetHeight || 22);
      cursorBottom += sH + 6;
    }
  }

  // 4. Подсказка свободных очков навыков (+1 НАВЫК) — строго выше эффектов героя
  const spPill = document.getElementById("skill-points-pill");
  if (spPill) {
    if (spPill.classList.contains("hidden")) {
      spPill.style.bottom = "";
    } else {
      spPill.style.bottom = `${cursorBottom}px`;
    }
  }
}

function syncFpsPosition() {
  const fpsEl = document.getElementById("fps-counter");
  const mobile = isMobileLayout();
  const rightPad = mobile ? 8 : 16;
  const shellEl = document.getElementById("game-shell");
  const shellRect = shellEl ? shellEl.getBoundingClientRect() : null;
  const shellLeft = shellRect && shellRect.width > 0 ? shellRect.left : 0;
  const shellW = shellRect && shellRect.width > 0 ? Math.round(shellRect.width) : window.innerWidth;
  const hudTop = document.getElementById("hud-top");
  let hudBottom = mobile ? 42 : 76;
  let hudRight = 0;
  let hudTopY = 10;
  if (hudTop) {
    const hr = hudTop.getBoundingClientRect();
    if (hr.width > 0 && hr.bottom > 0) {
      hudBottom = Math.round(hr.bottom);
      hudRight = Math.max(0, Math.round(hr.right - shellLeft));
      hudTopY = Math.round(hr.top);
    }
  }
  cachedHudRects.hudBottom = hudBottom;
  cachedHudRects.hudRight = hudRight;

  if (!fpsEl) return;
  fpsEl.style.right = `${rightPad}px`;
  if (hudRight > 0) {
    if (hudRight > shellW - 155) {
      fpsEl.style.top = `${hudBottom + (mobile ? 3 : 6)}px`;
    } else {
      fpsEl.style.top = `${hudTopY + 4}px`;
    }
  } else {
    fpsEl.style.top = mobile ? "44px" : "102px";
  }
  if (gameSettings.showFps && !fpsEl.classList.contains("hidden")) {
    const fr = fpsEl.getBoundingClientRect();
    cachedHudRects.fpsBottom = fr.bottom > 0 ? Math.round(fr.bottom) : 0;
    cachedHudRects.fpsLeft = fr.width > 0 ? Math.max(0, Math.round(fr.left - shellLeft)) : 0;
  } else {
    cachedHudRects.fpsBottom = 0;
    cachedHudRects.fpsLeft = 0;
  }
  // Замеряем реальную верхнюю границу левых и правых сенсорных кнопок, чтобы 2D-HUD никогда не заезжал на Стазис / Бомбу!
  if (mobile) {
    let rTop = window.innerHeight;
    for (const id of ["ab-wrap-0", "ab-wrap-1", "ab-wrap-2", "joy-shoot"]) {
      const el = document.getElementById(id);
      if (el) {
        const rc = el.getBoundingClientRect();
        if (rc.height > 0 && rc.top > 0) rTop = Math.min(rTop, Math.round(rc.top));
      }
    }
    let lTop = window.innerHeight;
    for (const id of ["btn-ab-bomb", "btn-ab-usable", "joy-move"]) {
      const el = document.getElementById(id);
      if (el) {
        const rc = el.getBoundingClientRect();
        if (rc.height > 0 && rc.top > 0) lTop = Math.min(lTop, Math.round(rc.top));
      }
    }
    cachedHudRects.rightControlsTop = rTop < window.innerHeight ? rTop : 0;
    cachedHudRects.leftControlsTop = lTop < window.innerHeight ? lTop : 0;
  } else {
    cachedHudRects.rightControlsTop = 0;
    cachedHudRects.leftControlsTop = 0;
  }
  syncPartyPanelPosition();
  syncBottomHudOffsets();
}

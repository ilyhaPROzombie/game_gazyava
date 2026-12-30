"use strict";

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
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

  // Сбрасываем старые координаты и ограничения ДО замера
  tip.style.left = "0px";
  tip.style.top = "0px";
  tip.style.maxHeight = "";
  tip.style.height = "";
  tip.style.overflow = "";
  tip.style.transform = "";
  tip.style.transformOrigin = "";

  const rect = targetEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = vw <= 920 || vh <= 540 ? 6 : 10;
  const tw = tip.offsetWidth;
  let th = tip.offsetHeight;

  let left = 0;
  let top = 0;

  const statsCard =
    targetEl.dataset.tipMode === "ability" && targetEl.closest
      ? targetEl.closest(".menu-hero-stats-card")
      : null;

  if (statsCard) {
    const cardRect = statsCard.getBoundingClientRect();
    const stageEl = document.querySelector("#menu-view-play .menu-hero-stage");
    const stageRect = stageEl ? stageEl.getBoundingClientRect() : null;
    const headerEl = document.querySelector("#start-screen .menu-header");
    const headerBot = headerEl
      ? Math.round(headerEl.getBoundingClientRect().bottom) + (vh <= 430 ? 4 : 6)
      : pad;
    let topMin = Math.max(pad, headerBot);
    const playWrap = document.querySelector("#menu-view-play .menu-play-wrap");
    const sliderEl = document.querySelector("#menu-view-play .hero-slider-wrap");
    const botRefTop = Math.min(
      playWrap ? Math.round(playWrap.getBoundingClientRect().top) : vh,
      sliderEl ? Math.round(sliderEl.getBoundingClientRect().top) : vh,
    );
    const botLimit = Math.max(topMin + 72, Math.min(vh - pad, botRefTop - 8));

    // Ставим описание навыка в свободную левую зону напротив карточки характеристик
    const stageLeft = stageRect ? Math.max(pad, Math.round(stageRect.left)) : pad;
    if (stageLeft + tw + 8 <= cardRect.left) {
      left = stageLeft;
    } else if (cardRect.left - tw - 8 >= pad) {
      left = cardRect.left - tw - 8;
    } else {
      left = clamp(
        cardRect.left + (cardRect.width - tw) / 2,
        pad,
        Math.max(pad, vw - tw - pad),
      );
    }

    // Если на вкладке «Игра» в левом верхнем углу висит плашка активного лобби — сдвигаем тултип строго ПОД неё
    const lobbyPill = document.getElementById("lobby-floating-pill");
    if (lobbyPill && !lobbyPill.classList.contains("hidden")) {
      const lpRect = lobbyPill.getBoundingClientRect();
      if (lpRect.width > 0 && lpRect.height > 0) {
        const horizOverlap = left < lpRect.right + 4 && left + tw > lpRect.left - 4;
        if (horizOverlap && lpRect.bottom + 4 < botLimit - 84) {
          topMin = Math.max(topMin, Math.round(lpRect.bottom) + 4);
        }
      }
    }

    // Также проверяем подпись героя под подиумом: если по горизонтали есть касание, останавливаем тултип выше неё
    const capEl = document.querySelector("#menu-view-play .menu-hero-caption");
    let finalBotLimit = botLimit;
    if (capEl) {
      const capR = capEl.getBoundingClientRect();
      if (capR.width > 0 && capR.height > 0 && left < capR.right + 4 && left + tw > capR.left - 4) {
        finalBotLimit = Math.min(finalBotLimit, Math.max(topMin + 84, Math.round(capR.top) - 4));
      }
    }

    // Авто-высота тултипа строго по содержимому текста; если экран сверхнизкий — мягко масштабируем без скроллов и обрезок!
    const availH = Math.max(76, finalBotLimit - topMin);
    tip.style.height = "auto";
    tip.style.maxHeight = "none";
    tip.style.overflow = "hidden";
    tip.style.left = `${Math.round(left)}px`;
    const naturalH = Math.max(tip.offsetHeight, tip.scrollHeight);
    let effH = naturalH;
    if (naturalH > availH) {
      const sc = clamp(availH / naturalH, 0.62, 0.99);
      tip.style.transformOrigin = "left top";
      tip.style.transform = `scale(${sc.toFixed(3)})`;
      effH = Math.ceil(naturalH * sc);
    } else {
      tip.style.maxHeight = `${availH}px`;
    }
    th = effH;
    const maxTop = Math.max(topMin, Math.min(vh - effH - pad, finalBotLimit - effH));
    top = clamp(Math.round(cardRect.top), topMin, maxTop);
  } else {
    left = clamp(
      rect.left + rect.width / 2 - tw / 2,
      pad,
      Math.max(pad, vw - tw - pad),
    );
    tip.style.left = `${Math.round(left)}px`;
    th = tip.offsetHeight;

    top = rect.top - th - 8;
    if (top < pad) {
      top = rect.bottom + 8;
    }
    if (top + th > vh - pad) {
      top = Math.max(pad, vh - th - pad);
    }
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

  tip.classList.remove("ui-tooltip-wide", "ui-tooltip-menu-ability", "ui-tooltip-interactive");
  if (targetEl.dataset.tipMode === "controls") {
    tip.innerHTML = buildControlsTooltipHtml();
  } else if (targetEl.dataset.tipMode === "hero") {
    const ch = CHARACTERS.find((c) => c.id === targetEl.dataset.heroId);
    if (!ch) return;
    tip.classList.add("ui-tooltip-wide");
    tip.innerHTML = buildHeroDetailHtml(ch);
  } else if (targetEl.dataset.tipMode === "ability") {
    const abId = targetEl.dataset.abilityId;
    const heroId = targetEl.dataset.heroId || selectedCharId;
    const slotNum = targetEl.dataset.skillSlot || 1;
    const inGame = targetEl.dataset.inGameTip === "1";
    const curLvl = Number(targetEl.dataset.skillLevel || 0);
    const upgradeTo = Number(targetEl.dataset.upgradeTo || 0);
    if (!ABILITIES_DB[abId]) return;
    const locP = inGame && window.game ? window.game.getLocalPlayer() : null;
    tip.classList.add("ui-tooltip-wide");
    if (!inGame && targetEl.closest && targetEl.closest(".menu-hero-stats-card")) {
      tip.classList.add("ui-tooltip-menu-ability");
    }
    const useSlider =
      typeof shouldUseAbilityLevelSlider === "function" &&
      shouldUseAbilityLevelSlider();
    tip.innerHTML = buildAbilityDetailHtml(abId, heroId, slotNum, {
      inGame,
      currentLevel: curLvl,
      upgradeTo,
      cdMult: locP ? locP.cdMult : undefined,
      manaMult: locP ? locP.manaCostMult || 1 : 1,
      useSlider,
    });
    if (useSlider) {
      tip.classList.add("ui-tooltip-interactive");
    }
    if (inGame && gameState === STATE.PLAYING) {
      hoveredAbilityPreview = {
        abId,
        level: Math.max(1, upgradeTo || curLvl || 1),
      };
    } else if (
      gameState === STATE.MENU &&
      window.renderer3d &&
      window.renderer3d.triggerMenuAbilityPreview
    ) {
      const curPrev = window.renderer3d.menuAbilityPreview;
      if (pinned || !curPrev || curPrev.abId !== abId) {
        window.renderer3d.triggerMenuAbilityPreview(heroId, abId);
      }
    }
  } else if (targetEl.dataset.tipMode === "usable") {
    const uId = targetEl.dataset.usableId;
    const u =
      typeof USABLE_ITEMS_DB !== "undefined"
        ? USABLE_ITEMS_DB.find((x) => x.id === uId)
        : null;
    if (!u) return;
    const isMobTip = typeof isMobileLayout === "function" && isMobileLayout();
    const uKeyLbl =
      typeof formatKeyCode === "function" && typeof keybinds !== "undefined"
        ? formatKeyCode(keybinds.usable)
        : "F";
    const hintTxt = isMobTip
      ? "Нажатие — применить • Описание также доступно в паузе"
      : `Клавиша [${uKeyLbl}] или клик — применить`;
    tip.innerHTML =
      `<div class="usable-tip-head">` +
        `<svg class="usable-tip-ic" viewBox="0 0 24 24" aria-hidden="true">${u.svg}</svg>` +
        `<div>` +
          `<div class="ui-tip-title" style="color:${escapeTipText(u.color || "#f5c451")}">${escapeTipText(u.fullName)}</div>` +
          `<div class="usable-tip-sub">Карманный предмет (1 заряд)</div>` +
        `</div>` +
      `</div>` +
      `<div class="ui-tip-body">${escapeTipText(u.desc)}</div>` +
      `<div class="usable-tip-hint">${escapeTipText(hintTxt)}</div>`;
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
    const isMobTip = typeof isMobileLayout === "function" && isMobileLayout();
    const body =
      isMobTip && targetEl.dataset.tipMobile
        ? targetEl.dataset.tipMobile
        : targetEl.dataset.tip || "";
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
  if (tip.classList.contains("ui-tooltip-menu-ability") && typeof positionLobbyFloatingBadge === "function") {
    positionLobbyFloatingBadge(true);
  }
}

function hideUiTooltip() {
  const tip = document.getElementById("ui-tooltip");
  if (uiTipTarget) {
    uiTipTarget.classList.remove("tip-active");
  }
  uiTipTarget = null;
  uiTipPinned = false;
  hoveredAbilityPreview = null;
  if (tip) {
    tip.style.maxHeight = "";
    tip.style.height = "";
    tip.style.overflow = "";
    tip.style.overflowY = "";
    tip.style.touchAction = "";
    tip.style.transform = "";
    tip.style.transformOrigin = "";
    const wasMenuAb = tip.classList.contains("ui-tooltip-menu-ability");
    tip.classList.remove("visible", "ui-tooltip-wide", "ui-tooltip-menu-ability", "ui-tooltip-interactive");
    tip.classList.add("hidden");
    if (wasMenuAb && typeof positionLobbyFloatingBadge === "function") {
      positionLobbyFloatingBadge(true);
    }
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

  const tipEl = document.getElementById("ui-tooltip");
  const setTooltipAbilityLevel = (slider, nextVal) => {
    if (!slider || !tipEl || typeof getAbilityLevelStats !== "function") return;
    const lvl = clamp(Number(nextVal) || 1, 1, 5);
    const abId = slider.dataset.abId;
    const heroId = slider.dataset.heroId || selectedCharId;
    const curLvl = Number(slider.dataset.curLvl || 0);
    const nextLvl = Number(slider.dataset.nextLvl || 0);
    const cdMult = Number(slider.dataset.cdMult || 1);
    const manaMult = Number(slider.dataset.manaMult || 1);
    const inGame = slider.dataset.inGame === "1";
    const st = getAbilityLevelStats(abId, heroId, lvl, { cdMult, manaMult });
    if (!st) return;

    slider.dataset.selLvl = String(lvl);
    const prevBtn = slider.querySelector(".ab-lvl-prev");
    const nextBtn = slider.querySelector(".ab-lvl-next");
    if (prevBtn) prevBtn.disabled = lvl <= 1;
    if (nextBtn) nextBtn.disabled = lvl >= 5;
    const card = slider.querySelector(".ab-lvl-card");
    if (card) {
      card.classList.toggle("is-next", nextLvl === lvl);
      card.classList.toggle("is-cur", nextLvl !== lvl && curLvl === lvl);
      const tagTxt =
        nextLvl === lvl
          ? `<span class="ab-lvl-tag is-next">Улучш.</span>`
          : curLvl === lvl
            ? `<span class="ab-lvl-tag is-cur">Текущий</span>`
            : "";
      const titleEl = card.querySelector(".ab-lvl-title");
      const desc = card.querySelector(".ab-lvl-card-desc");
      if (titleEl) titleEl.innerHTML = `<b>Уровень ${lvl}/5</b>${tagTxt}`;
      if (desc) desc.textContent = st.desc;
    }
    const manaB = tipEl.querySelector(".ab-tip-chip.mana b");
    if (manaB) manaB.textContent = String(st.manaCost);
    const rangeB = tipEl.querySelector(".ab-tip-chip.range b");
    if (rangeB && st.rangeText) rangeB.textContent = st.rangeText;
    const cdB = tipEl.querySelector(".ab-tip-chip.cd b");
    if (cdB) cdB.textContent = `${st.cd}с`;
    if (inGame && gameState === STATE.PLAYING && hoveredAbilityPreview) {
      hoveredAbilityPreview = { abId, level: lvl };
    }
    if (uiTipTarget) {
      positionUiTooltip(uiTipTarget);
    }
  };

  if (tipEl) {
    tipEl.addEventListener("click", (ev) => {
      const slider = ev.target && ev.target.closest ? ev.target.closest(".ab-lvl-slider") : null;
      if (!slider) return;
      ev.stopPropagation();
      const cur = Number(slider.dataset.selLvl || 1);
      if (ev.target.closest(".ab-lvl-prev")) {
        setTooltipAbilityLevel(slider, cur - 1);
        return;
      }
      if (ev.target.closest(".ab-lvl-next")) {
        setTooltipAbilityLevel(slider, cur + 1);
      }
    });
    let tipSwipeX = null;
    tipEl.addEventListener(
      "touchstart",
      (ev) => {
        if (!ev.touches || !ev.touches.length) return;
        if (ev.target && ev.target.closest && ev.target.closest(".ab-lvl-slider")) {
          tipSwipeX = ev.touches[0].clientX;
        }
      },
      { passive: true },
    );
    tipEl.addEventListener(
      "touchend",
      (ev) => {
        if (tipSwipeX === null || !ev.changedTouches || !ev.changedTouches.length) return;
        const dx = ev.changedTouches[0].clientX - tipSwipeX;
        tipSwipeX = null;
        if (Math.abs(dx) < 26) return;
        const slider = tipEl.querySelector(".ab-lvl-slider");
        if (!slider) return;
        const cur = Number(slider.dataset.selLvl || 1);
        setTooltipAbilityLevel(slider, dx < 0 ? cur + 1 : cur - 1);
      },
      { passive: true },
    );
  }

  document.addEventListener("pointerout", (ev) => {
    if (ev.pointerType === "touch") return;
    if (!uiTipTarget || uiTipPinned) return;
    if (
      ev.relatedTarget &&
      ((uiTipTarget.contains && uiTipTarget.contains(ev.relatedTarget)) ||
        (tipEl && tipEl.contains && tipEl.contains(ev.relatedTarget)))
    ) {
      return;
    }
    if (
      (ev.target && uiTipTarget.contains && uiTipTarget.contains(ev.target)) ||
      (tipEl && ev.target && tipEl.contains && tipEl.contains(ev.target))
    ) {
      hideUiTooltip();
    }
  });

  document.addEventListener("click", (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest("#ui-tooltip")) {
      return;
    }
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


// ====================================================================
// УНИВЕРСАЛЬНЫЙ СЛАЙДЕР КАРТОЧЕК ДЛЯ ВСЕХ ВКЛАДОК И МОДАЛОК (0 СКРОЛЛОВ)
// Стрелки ‹ › + точки-индикаторы + плавный свайп пальцем/мышью + колесо мыши
// ====================================================================
const pagedSliderPages = new Map();

function renderPagedSlider(containerEl, nodes, opts = {}) {
  if (!containerEl) return;
  const list = Array.isArray(nodes) ? nodes.filter(Boolean) : [];
  const key = opts.key || containerEl.id || "default";
  const cols = Math.max(1, Number(opts.cols) || 2);
  const rows = Math.max(1, Number(opts.rows) || 2);
  const perPage = Math.max(1, cols * rows);
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const gapStr = opts.gap || "clamp(6px, 1.1vw, 11px)";
  const compact = !!opts.compact;

  let page = clamp(Number(pagedSliderPages.get(key) || 0), 0, totalPages - 1);
  pagedSliderPages.set(key, page);

  containerEl.innerHTML = "";
  containerEl.classList.add("is-paged-slider");
  containerEl.classList.toggle("is-paged-compact", compact);
  containerEl.classList.toggle("is-paged-multi", totalPages > 1);

  if (list.length === 0) return;

  // Если весь контент спокойно влезает на 1 страницу — чистая сетка без лишних стрелок
  if (totalPages === 1) {
    const single = document.createElement("div");
    single.className = "paged-slider-slide paged-slider-single";
    single.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    single.style.gap = gapStr;
    for (const node of list) single.appendChild(node);
    containerEl.appendChild(single);
    return;
  }

  const row = document.createElement("div");
  row.className = "paged-slider-row";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "paged-slider-arrow prev";
  prevBtn.setAttribute("aria-label", "Предыдущая страница");
  prevBtn.textContent = "‹";

  const vp = document.createElement("div");
  vp.className = "paged-slider-viewport";

  const track = document.createElement("div");
  track.className = "paged-slider-track";

  const slideEls = [];
  for (let p = 0; p < totalPages; p++) {
    const slide = document.createElement("div");
    slide.className = "paged-slider-slide";
    slide.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    slide.style.gap = gapStr;
    const slice = list.slice(p * perPage, (p + 1) * perPage);
    for (const node of slice) slide.appendChild(node);
    track.appendChild(slide);
    slideEls.push(slide);
  }
  vp.appendChild(track);

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "paged-slider-arrow next";
  nextBtn.setAttribute("aria-label", "Следующая страница");
  nextBtn.textContent = "›";

  row.append(prevBtn, vp, nextBtn);

  const dotsWrap = document.createElement("div");
  dotsWrap.className = "paged-slider-dots";
  const dotBtns = [];
  for (let p = 0; p < totalPages; p++) {
    const d = document.createElement("button");
    d.type = "button";
    d.className = "paged-slider-dot";
    d.setAttribute("aria-label", `Страница ${p + 1}`);
    d.addEventListener("click", (ev) => {
      ev.stopPropagation();
      goTo(p, true);
    });
    dotsWrap.appendChild(d);
    dotBtns.push(d);
  }
  const counterEl = document.createElement("span");
  counterEl.className = "paged-slider-counter";
  dotsWrap.appendChild(counterEl);

  containerEl.append(row, dotsWrap);

  let dragActive = false;
  let dragId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTs = 0;
  let velX = 0;
  let dragDir = null;
  let suppressClickUntil = 0;
  let wheelLockUntil = 0;
  let animRaf = null;
  let dragStartScroll = 0;
  let currentScrollX = 0;

  const stopAnim = () => {
    if (animRaf !== null) {
      cancelAnimationFrame(animRaf);
      animRaf = null;
    }
  };

  const getPageScrollX = (pIdx) => {
    const s0 = slideEls[0];
    const sp = slideEls[clamp(pIdx, 0, totalPages - 1)];
    if (s0 && sp && vp.classList.contains("is-sliding")) {
      const off = Math.round(sp.offsetLeft - s0.offsetLeft);
      if (off >= 0) return off;
    }
    return Math.round(clamp(pIdx, 0, totalPages - 1) * vp.clientWidth);
  };

  const settleSlider = () => {
    stopAnim();
    if (dragActive || !vp.isConnected) return;
    vp.classList.remove("is-sliding");
    vp.scrollLeft = 0;
    currentScrollX = 0;
    vp.style.transition = "none";
    vp.style.height = "";
    if (typeof fitFluidMenuLayout === "function") {
      requestAnimationFrame(fitFluidMenuLayout);
    }
  };

  const syncHeight = (animate = true) => {
    const activeSlide = slideEls[page];
    if (!activeSlide || !vp.isConnected) return;
    if (!animate && !vp.classList.contains("is-sliding") && !dragActive) {
      vp.style.transition = "none";
      vp.style.height = "";
      return;
    }
    const h = Math.ceil(activeSlide.offsetHeight);
    if (h > 0) {
      vp.style.transition = animate
        ? "height 0.24s cubic-bezier(0.22, 1, 0.36, 1)"
        : "none";
      vp.style.height = `${h}px`;
    }
  };

  const animateScrollTo = (targetX, durMs = 240) => {
    stopAnim();
    const startXVal = currentScrollX;
    const dist = targetX - startXVal;
    if (Math.abs(dist) < 1) {
      currentScrollX = targetX;
      vp.scrollLeft = Math.round(targetX);
      settleSlider();
      return;
    }
    const t0 = performance.now();
    const step = (ts) => {
      if (dragActive || !vp.isConnected) {
        animRaf = null;
        return;
      }
      const u = clamp((ts - t0) / durMs, 0, 1);
      const ease = 1 - Math.pow(1 - u, 3);
      currentScrollX = startXVal + dist * ease;
      vp.scrollLeft = Math.round(currentScrollX);
      if (u >= 1) {
        currentScrollX = targetX;
        vp.scrollLeft = Math.round(targetX);
        animRaf = null;
        settleSlider();
        return;
      }
      animRaf = requestAnimationFrame(step);
    };
    animRaf = requestAnimationFrame(step);
  };

  const syncUi = (animate = true, fromPage = page) => {
    stopAnim();
    for (let i = 0; i < slideEls.length; i++) {
      slideEls[i].classList.toggle("is-active", i === page);
    }
    prevBtn.disabled = page <= 0;
    nextBtn.disabled = page >= totalPages - 1;
    for (let i = 0; i < dotBtns.length; i++) {
      dotBtns[i].classList.toggle("active", i === page);
    }
    counterEl.textContent = `${page + 1} / ${totalPages}`;
    pagedSliderPages.set(key, page);

    if (!animate) {
      vp.classList.remove("is-sliding");
      vp.scrollLeft = 0;
      currentScrollX = 0;
      vp.style.transition = "none";
      vp.style.height = "";
      return;
    }

    const wasSliding = vp.classList.contains("is-sliding");
    if (!wasSliding) {
      if (fromPage === page) {
        vp.scrollLeft = 0;
        currentScrollX = 0;
        vp.style.transition = "none";
        vp.style.height = "";
        return;
      }
      const startH = Math.ceil(vp.offsetHeight);
      if (startH > 0) {
        vp.style.transition = "none";
        vp.style.height = `${startH}px`;
      }
      vp.classList.add("is-sliding");
      currentScrollX = getPageScrollX(fromPage);
      vp.scrollLeft = Math.round(currentScrollX);
    } else {
      currentScrollX = vp.scrollLeft;
    }

    const targetScrollX = getPageScrollX(page);
    syncHeight(true);
    animateScrollTo(targetScrollX, 240);
    if (typeof fitFluidMenuLayout === "function") {
      requestAnimationFrame(fitFluidMenuLayout);
    }
  };

  const goTo = (nextPage, playSfx = false) => {
    const clamped = clamp(nextPage, 0, totalPages - 1);
    const prevPage = page;
    const changed = clamped !== page;
    page = clamped;
    if (changed) {
      if (typeof hideUiTooltip === "function") hideUiTooltip();
      if (playSfx && typeof sfx !== "undefined" && sfx.coin) sfx.coin();
    }
    syncUi(true, prevPage);
  };

  prevBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    goTo(page - 1, true);
  });
  nextBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    goTo(page + 1, true);
  });

  // Плавное перелистывание колёсиком мыши на ПК
  row.addEventListener(
    "wheel",
    (ev) => {
      const now = performance.now();
      const delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (Math.abs(delta) < 12) return;
      ev.preventDefault();
      if (now < wheelLockUntil) return;
      wheelLockUntil = now + 220;
      goTo(page + (delta > 0 ? 1 : -1), true);
    },
    { passive: false },
  );

  // Плавный свайп пальцем / перетаскивание мышью на нативном scrollLeft (без мыла)
  vp.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    dragActive = true;
    dragId = ev.pointerId;
    startX = ev.clientX;
    startY = ev.clientY;
    lastX = ev.clientX;
    lastTs = performance.now();
    velX = 0;
    dragDir = null;
  });

  vp.addEventListener("pointermove", (ev) => {
    if (!dragActive || ev.pointerId !== dragId) return;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!dragDir) {
      if (Math.hypot(dx, dy) < 8) return;
      dragDir = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      if (dragDir === "x") {
        stopAnim();
        if (!vp.classList.contains("is-sliding")) {
          const lockH = Math.ceil(vp.offsetHeight);
          if (lockH > 0) {
            vp.style.transition = "none";
            vp.style.height = `${lockH}px`;
          }
          vp.classList.add("is-sliding");
          dragStartScroll = getPageScrollX(page);
          currentScrollX = dragStartScroll;
          vp.scrollLeft = Math.round(dragStartScroll);
        } else {
          dragStartScroll = vp.scrollLeft;
          currentScrollX = dragStartScroll;
        }
        vp.classList.add("is-dragging");
        vp.setPointerCapture?.(ev.pointerId);
        if (typeof hideUiTooltip === "function") hideUiTooltip();
      } else {
        dragActive = false;
        return;
      }
    }
    if (dragDir !== "x") return;
    ev.preventDefault();
    const now = performance.now();
    const dtMs = Math.max(4, now - lastTs);
    velX = (ev.clientX - lastX) / dtMs;
    lastX = ev.clientX;
    lastTs = now;
    const maxScroll = Math.max(0, vp.scrollWidth - vp.clientWidth);
    currentScrollX = clamp(dragStartScroll - dx, 0, maxScroll);
    vp.scrollLeft = Math.round(currentScrollX);
  });

  const endDrag = (ev) => {
    if (!dragActive || (ev && ev.pointerId !== dragId)) return;
    const wasX = dragDir === "x";
    const dx = ev ? ev.clientX - startX : 0;
    dragActive = false;
    dragId = null;
    dragDir = null;
    vp.classList.remove("is-dragging");
    if (wasX) {
      try {
        vp.releasePointerCapture?.(ev.pointerId);
      } catch (_) {}
      suppressClickUntil = performance.now() + 260;
      const vw = Math.max(120, vp.clientWidth);
      const threshold = Math.max(36, vw * 0.16);
      if ((dx < -threshold || velX < -0.38) && page < totalPages - 1) {
        goTo(page + 1, true);
      } else if ((dx > threshold || velX > 0.38) && page > 0) {
        goTo(page - 1, true);
      } else {
        syncUi(true);
      }
    }
  };

  vp.addEventListener("pointerup", endDrag);
  vp.addEventListener("pointercancel", endDrag);
  vp.addEventListener(
    "click",
    (ev) => {
      if (performance.now() < suppressClickUntil) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true,
  );

  syncUi(false);
  requestAnimationFrame(() => {
    syncHeight(false);
    if (typeof fitFluidMenuLayout === "function") fitFluidMenuLayout();
  });
}

function renderTrialsModal() {
  syncTrialsMenuBadge();
  const pactsGrid = document.getElementById("trials-pacts-grid");
  if (pactsGrid) {
    const active = getActivePactSet();
    const cards = PACTS_DB.map((pact) => {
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
      return btn;
    });
    const vsT = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
    const vw = vsT.w || window.innerWidth || 800;
    const vh = vsT.h || window.innerHeight || 600;
    const pCols = vw <= 560 ? 1 : vw <= 720 ? 2 : 3;
    const pRows = vh <= 480 ? 1 : vw <= 960 && vh <= 580 ? 1 : 2;
    renderPagedSlider(pactsGrid, cards, {
      key: "trials_pacts",
      cols: pCols,
      rows: pRows,
      gap: "clamp(6px, 1.1vw, 12px)",
    });
  }
  const clearBtn = document.getElementById("btn-trials-clear-pacts");
  if (clearBtn) {
    clearBtn.disabled = getHeatLevel() === 0;
  }
  if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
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

  const vsA = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
  const vwA = vsA.w || window.innerWidth || 800;
  const vhA = vsA.h || window.innerHeight || 600;
  const compactA = vwA <= 960 || vhA <= 580 || (typeof isMobileLayout === "function" && isMobileLayout());

  const featsGrid = document.getElementById("trials-feats-grid");
  if (featsGrid) {
    const featCards = FEATS_DB.map((feat) => {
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
      return card;
    });
    const fCols = vwA <= 520 ? 1 : compactA ? 2 : 3;
    const fRows = vhA <= 340 ? 1 : 2;
    renderPagedSlider(featsGrid, featCards, {
      key: "ach_feats",
      cols: fCols,
      rows: fRows,
      gap: "clamp(6px, 1vw, 10px)",
    });
  }

  const endsGrid = document.getElementById("ach-endings-grid");
  if (endsGrid) {
    const endCards = Object.entries(ENDINGS).map(([key, info]) => {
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
      return card;
    });
    const eCols = vwA <= 520 ? 1 : 2;
    const eRows = compactA ? 1 : 2;
    renderPagedSlider(endsGrid, endCards, {
      key: "ach_endings",
      cols: eCols,
      rows: eRows,
      gap: "clamp(7px, 1.2vw, 12px)",
    });
  }
  if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
}

let _lbCache = null;
let _lbCacheTs = 0;
let _lbReqSeq = 0;

function formatScoreNum(val) {
  const n = Math.max(0, Math.floor(Number(val) || 0));
  return n.toLocaleString("ru-RU");
}

function invalidateLeaderboardCache() {
  _lbCache = null;
  _lbCacheTs = 0;
}
window.invalidateLeaderboardCache = invalidateLeaderboardCache;

function renderLeaderboardView(res) {
  const rankEl = document.getElementById("lb-me-rank");
  const titleEl = document.getElementById("lb-me-title");
  const subEl = document.getElementById("lb-me-sub");
  const authBtn = document.getElementById("btn-lb-auth");
  const listEl = document.getElementById("lb-entries-list");
  if (!listEl) return;

  const localBest = Math.max(0, Math.floor(Number(trialsProfile?.bestScore) || 0));
  const isYa = !!window.YaBridge?.isYandexRuntime?.();

  if (!res || res.loading) {
    if (rankEl) rankEl.textContent = "…";
    if (titleEl) titleEl.textContent = "Таблица лидеров";
    if (subEl) subEl.textContent = localBest > 0 ? `Твой лучший счёт: ${formatScoreNum(localBest)}` : "Загрузка рекордов…";
    if (authBtn) authBtn.classList.add("hidden");
    listEl.classList.remove("is-paged-slider", "is-paged-multi", "is-paged-compact");
    listEl.classList.add("is-state");
    listEl.innerHTML = `<div class="lb-empty">Загрузка таблицы лидеров…</div>`;
    return;
  }

  if (!res.available) {
    if (rankEl) rankEl.textContent = localBest > 0 ? "★" : "—";
    if (titleEl) titleEl.textContent = "Локальный режим";
    if (subEl) {
      subEl.textContent =
        localBest > 0
          ? `Твой локальный рекорд: ${formatScoreNum(localBest)}`
          : "Заверши забег, чтобы записать первый рекорд";
    }
    if (authBtn) authBtn.classList.add("hidden");
    listEl.classList.remove("is-paged-slider", "is-paged-multi", "is-paged-compact");
    listEl.classList.add("is-state");
    listEl.innerHTML =
      `<div class="lb-empty">` +
      `<div class="lb-empty-title">Таблица лидеров доступна на Яндекс Играх</div>` +
      `<div class="lb-empty-sub">${
        localBest > 0
          ? `Твой текущий лучший результат: <b>${formatScoreNum(localBest)}</b>`
          : "После публикации и авторизации здесь появится Топ-10 игроков по счёту bestScore."
      }</div>` +
      `</div>`;
    return;
  }

  const authorized = !!res.authorized;
  if (authBtn) {
    authBtn.classList.toggle("hidden", !isYa || authorized);
  }

  if (!res.ok) {
    if (rankEl) rankEl.textContent = "!";
    if (titleEl) titleEl.textContent = "Не удалось загрузить";
    if (subEl) {
      subEl.textContent =
        localBest > 0
          ? `Твой лучший счёт: ${formatScoreNum(localBest)}`
          : "Проверь подключение и нажми «Обновить»";
    }
    listEl.classList.remove("is-paged-slider", "is-paged-multi", "is-paged-compact");
    listEl.classList.add("is-state");
    listEl.innerHTML = `<div class="lb-empty">Не удалось получить таблицу лидеров. Попробуй обновить чуть позже.</div>`;
    return;
  }

  const pe = res.playerEntry;
  const bestShown = Math.max(localBest, pe ? pe.score : 0);
  if (pe && pe.rank > 0) {
    if (rankEl) rankEl.textContent = `#${pe.rank}`;
    if (titleEl) titleEl.textContent = pe.name || "Твой результат";
    if (subEl) subEl.textContent = `Счёт в таблице: ${formatScoreNum(pe.score)}`;
  } else if (!authorized) {
    if (rankEl) rankEl.textContent = "—";
    if (titleEl) titleEl.textContent = "Гостевой режим";
    if (subEl) {
      subEl.textContent =
        bestShown > 0
          ? `Рекорд: ${formatScoreNum(bestShown)} · Войди, чтобы попасть в рейтинг`
          : "Войди в аккаунт Яндекса, чтобы сохранять рекорды в таблице";
    }
  } else {
    if (rankEl) rankEl.textContent = "—";
    if (titleEl) titleEl.textContent = "Ты ещё не в рейтинге";
    if (subEl) {
      subEl.textContent =
        bestShown > 0
          ? `Рекорд: ${formatScoreNum(bestShown)} · Заверши забег для обновления`
          : "Заверши любой забег, чтобы попасть в таблицу лидеров";
    }
  }

  const topEntries = (res.entries || []).slice(0, 10);
  if (topEntries.length === 0) {
    listEl.classList.remove("is-paged-slider", "is-paged-multi", "is-paged-compact");
    listEl.classList.add("is-state");
    listEl.innerHTML =
      `<div class="lb-empty">` +
      `<div class="lb-empty-title">Таблица пока пуста</div>` +
      `<div class="lb-empty-sub">Заверши забег в подземелье и займи 1-е место!</div>` +
      `</div>`;
    return;
  }

  listEl.classList.remove("is-state");
  const myUid = res.myUniqueId || "";
  const lbNodes = topEntries.map((entry) => {
    const isMe = !!(myUid && entry.uniqueId && entry.uniqueId === myUid);
    const topCls =
      entry.rank === 1
        ? " top-1"
        : entry.rank === 2
          ? " top-2"
          : entry.rank === 3
            ? " top-3"
            : "";
    const safeName = escapeTipText(entry.name || "Игрок");
    const initial = escapeTipText((entry.name || "И").trim().charAt(0).toUpperCase() || "И");
    const validAvatar =
      typeof entry.avatar === "string" && /^https?:\/\//i.test(entry.avatar.trim())
        ? entry.avatar.trim()
        : "";
    const rowEl = document.createElement("div");
    rowEl.className = `lb-row${topCls}${isMe ? " is-me" : ""}`;
    rowEl.innerHTML =
      `<span class="lb-rank">#${entry.rank}</span>` +
      `<span class="lb-avatar"><span class="lb-avatar-fb">${initial}</span></span>` +
      `<span class="lb-name" title="${safeName}">${safeName}${isMe ? " <em>(ты)</em>" : ""}</span>` +
      `<span class="lb-score">${escapeTipText(formatScoreNum(entry.score))}</span>`;
    if (validAvatar) {
      const avWrap = rowEl.querySelector(".lb-avatar");
      if (avWrap) {
        const img = document.createElement("img");
        img.src = validAvatar;
        img.alt = "";
        img.loading = "lazy";
        img.addEventListener("error", () => img.remove());
        avWrap.prepend(img);
      }
    }
    return rowEl;
  });
  const vsLb = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
  const vwLb = vsLb.w || window.innerWidth || 800;
  const vhLb = vsLb.h || window.innerHeight || 600;
  const lbCols = vwLb <= 560 ? 1 : 2;
  const lbRows = vhLb <= 420 ? 2 : vwLb <= 960 || vhLb <= 620 ? 3 : 5;
  renderPagedSlider(listEl, lbNodes, {
    key: "ach_leaderboard",
    cols: lbCols,
    rows: lbRows,
    gap: "clamp(4px, 0.9vw, 8px)",
    compact: true,
  });
}

async function renderLeaderboardPanel(forceRefresh = false) {
  const panel = document.getElementById("ach-panel-leaderboard");
  if (!panel || panel.classList.contains("hidden")) return;

  const now = Date.now();
  if (!forceRefresh && _lbCache && now - _lbCacheTs < 15000) {
    renderLeaderboardView(_lbCache);
    return;
  }

  const reqId = ++_lbReqSeq;
  const refreshBtn = document.getElementById("btn-lb-refresh");
  if (refreshBtn) refreshBtn.disabled = true;
  renderLeaderboardView({ loading: true });

  try {
    if (!window.YaBridge?.getLeaderboardEntries) {
      if (reqId !== _lbReqSeq) return;
      renderLeaderboardView({ ok: false, available: false, entries: [] });
      return;
    }
    const res = await window.YaBridge.getLeaderboardEntries(
      window.YaBridge.leaderboardName,
      10,
    );
    if (reqId !== _lbReqSeq) return;
    if (res && res.ok) {
      _lbCache = res;
      _lbCacheTs = Date.now();
    }
    renderLeaderboardView(res);
    if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
  } catch (e) {
    if (reqId !== _lbReqSeq) return;
    renderLeaderboardView({ ok: false, available: true, entries: [] });
  } finally {
    if (reqId === _lbReqSeq && refreshBtn) {
      refreshBtn.disabled = false;
    }
  }
}

window.refreshLeaderboardUI = function (force = false) {
  if (
    typeof activeMenuTab !== "undefined" &&
    activeMenuTab === "achievements" &&
    activeAchTab === "leaderboard"
  ) {
    renderLeaderboardPanel(force);
  }
};

function switchAchievementsTab(tab) {
  activeAchTab =
    tab === "endings"
      ? "endings"
      : tab === "leaderboard"
        ? "leaderboard"
        : "feats";
  const isFeats = activeAchTab === "feats";
  const isEnd = activeAchTab === "endings";
  const isLb = activeAchTab === "leaderboard";
  hideUiTooltip();

  document.getElementById("ach-tab-feats")?.classList.toggle("active", isFeats);
  document.getElementById("ach-tab-endings")?.classList.toggle("active", isEnd);
  document.getElementById("ach-tab-leaderboard")?.classList.toggle("active", isLb);

  document.getElementById("ach-tab-feats")?.setAttribute("aria-selected", String(isFeats));
  document.getElementById("ach-tab-endings")?.setAttribute("aria-selected", String(isEnd));
  document.getElementById("ach-tab-leaderboard")?.setAttribute("aria-selected", String(isLb));

  document.getElementById("ach-panel-feats")?.classList.toggle("hidden", !isFeats);
  document.getElementById("ach-panel-endings")?.classList.toggle("hidden", !isEnd);
  document.getElementById("ach-panel-leaderboard")?.classList.toggle("hidden", !isLb);

  document
    .getElementById("btn-menu-leaderboard")
    ?.classList.toggle(
      "active",
      typeof activeMenuTab !== "undefined" && activeMenuTab === "achievements" && isLb,
    );

  renderAchievementsModal();
  if (isLb) {
    renderLeaderboardPanel(false);
  }
  if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
  const achPanel = document.querySelector("#menu-view-achievements .menu-panel-inner");
  if (achPanel) achPanel.scrollTop = 0;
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
document
  .getElementById("ach-tab-leaderboard")
  ?.addEventListener("click", () => {
    sfx.coin();
    switchAchievementsTab("leaderboard");
  });
document
  .getElementById("btn-lb-refresh")
  ?.addEventListener("click", () => {
    sfx.coin();
    renderLeaderboardPanel(true);
  });
document
  .getElementById("btn-lb-auth")
  ?.addEventListener("click", async () => {
    sfx.coin();
    const btn = document.getElementById("btn-lb-auth");
    if (btn) btn.disabled = true;
    try {
      const ok = await window.YaBridge?.openAuthDialog?.();
      if (ok) {
        renderLeaderboardPanel(true);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

function handleViewportChange() {
  hideUiTooltip();
  syncMobileLayout();
  syncFpsPosition();
  refreshAllHeroSliders();
  if (typeof refreshAllSynergySliders === "function") {
    refreshAllSynergySliders();
  }
  if (typeof positionLobbyFloatingBadge === "function") {
    positionLobbyFloatingBadge();
  }
  if (isMobileLayout() && activeSettingsTab === "controls") {
    switchSettingsTab("general");
  }
  if (typeof fitSettingsModal === "function") {
    requestAnimationFrame(() => fitSettingsModal(false));
  }
  if (touchItemsOpen) {
    renderItemsModalPage();
  }
  if (gameState === STATE.PAUSED || clientLocalPauseOpen) {
    renderPauseInventory();
  }
  if (gameState === STATE.MENU && activeMenuTab === "trials" && typeof renderTrialsModal === "function") {
    renderTrialsModal();
  }
  if (gameState === STATE.MENU && activeMenuTab === "achievements") {
    if (typeof renderAchievementsModal === "function") renderAchievementsModal();
    if (activeAchTab === "leaderboard" && typeof renderLeaderboardPanel === "function") {
      renderLeaderboardPanel(false);
    }
  }
  if (gameState === STATE.MENU && activeMenuTab === "guide" && typeof renderGuideSectionBody === "function") {
    renderGuideSectionBody();
  }
  const _ctrlScrEl = document.getElementById("controls-screen");
  if (
    ((gameState === STATE.MENU && activeMenuTab === "settings") ||
      (_ctrlScrEl && !_ctrlScrEl.classList.contains("hidden"))) &&
    activeSettingsTab === "controls" &&
    typeof renderControlsModal === "function"
  ) {
    renderControlsModal();
  }
  if (gameState === STATE.MENU && activeMenuTab === "mp" && net.role !== "none") {
    net.renderLobbyUI();
  }
  if (window.game && window.game.isTutorial && window.game.syncTutorialOffsets) {
    requestAnimationFrame(() => window.game.syncTutorialOffsets());
  }
  if (typeof fitFluidMenuLayout === "function") {
    requestAnimationFrame(fitFluidMenuLayout);
  }
  if (window.renderer3d) {
    window.renderer3d.resize();
  }
}

let _vpResizeRaf = null;
function scheduleViewportChange() {
  if (_vpResizeRaf !== null) return;
  _vpResizeRaf = requestAnimationFrame(() => {
    _vpResizeRaf = null;
    handleViewportChange();
  });
}

window.addEventListener("resize", scheduleViewportChange);
window.addEventListener("orientationchange", () => {
  setTimeout(scheduleViewportChange, 120);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", scheduleViewportChange);
}


// ====================================================================
// ПОЛНОЦЕННОЕ ОБУЧЕНИЕ В 3D-ИГРЕ + ВКЛАДКА «ОБУЧЕНИЕ» И ОНБОРДИНГ НОВИЧКОВ
// ====================================================================
const TUTORIAL_STAGE_TITLES = [
  "1. Движение и стрельба",
  "2. Идеальный перекат",
  "3. Укрытия и мыши",
  "4. Навыки и эффекты",
  "5. Прокачка (+) и Нектар",
  "6. Бомба и Секретная стена",
  "7. Артефакты и Синергия",
];

let tutorialLaunchedFromPlay = false;

function startTutorialRun(startStep = 0, fromPlayBtn = false) {
  const fromMenu = gameState === STATE.MENU;
  tutorialLaunchedFromPlay = !!fromPlayBtn;
  if (net.role !== "none") net.disconnect();
  if (document.activeElement) document.activeElement.blur();
  if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
  ensureAudio(true);
  hideAllOverlays();
  document.body.classList.remove("in-menu");
  const tutHero = isCharUnlocked(menuPreviewCharId)
    ? menuPreviewCharId
    : "alchemist";
  activeRunCharId = tutHero;
  if (fromMenu && window.renderer3d && typeof window.renderer3d.startMenuToGameTransition === "function") {
    window.renderer3d.startMenuToGameTransition(1.15);
  }
  window.game = new Game(tutHero, { isTutorial: true, tutorialStep: startStep });
  gameState = STATE.PLAYING;
  syncMenuBodyClass();
  requestAnimationFrame(syncFpsPosition);
  window.YaBridge?.gameplayStart();
  music.setDuck(1.0);
  music.play("floor_0");
  if (window.game && window.game.syncTutorialHud) {
    window.game.syncTutorialHud();
  }
}

function showTutorialSkipToast() {
  let toast = document.getElementById("tut-skip-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "tut-skip-toast";
    toast.className = "tut-skip-toast";
    document.getElementById("start-screen")?.appendChild(toast);
  }
  toast.textContent = "Обучение всегда можно пройти заново во вкладке «Обучение»";
  toast.classList.add("show");
  const navBtn = document.getElementById("nav-tab-guide");
  if (navBtn) {
    navBtn.classList.add("tut-highlight");
    setTimeout(() => navBtn.classList.remove("tut-highlight"), 4200);
  }
  clearTimeout(showTutorialSkipToast._t);
  showTutorialSkipToast._t = setTimeout(() => {
    toast.classList.remove("show");
  }, 4400);
}

function skipTutorialRun(forceToMenu = false) {
  tutorialProfile.seen = true;
  saveTutorialState();
  syncGuideBadge();
  const goPlay = tutorialLaunchedFromPlay && !forceToMenu;
  tutorialLaunchedFromPlay = false;
  if (goPlay) {
    startNewRun(true);
    if (window.game) {
      window.game.showBanner(
        "ОБУЧЕНИЕ ПРОПУЩЕНО",
        "Пройти его всегда можно в Главном меню → вкладка «Обучение»",
        "#f5c451",
      );
    }
  } else {
    openMainMenu();
    showTutorialSkipToast();
  }
}

function completeTutorialRun() {
  tutorialProfile.seen = true;
  tutorialProfile.completed = true;
  tutorialLaunchedFromPlay = false;
  saveTutorialState();
  syncGuideBadge();
  if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
  hideUiTooltip();
  document.getElementById("tutorial-hud")?.classList.add("hidden");
  gameState = STATE.PAUSED;
  window.YaBridge?.gameplayStop();
  sfx.victory();
  music.setDuck(0.5);

  let modal = document.getElementById("tutorial-complete-screen");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "tutorial-complete-screen";
    modal.className = "overlay";
    modal.innerHTML =
      `<div class="parchment tut-complete-card">` +
        `<div class="ending-badge">ОБУЧЕНИЕ ПРОЙДЕНО</div>` +
        `<h2 class="victory-title">Готов к спуску в подземелье!</h2>` +
        `<p class="subtitle">Ты освоил движение, идеальный перекат, укрытия, иконки эффектов, прокачку навыков, секретные стены и синергии артефактов.</p>` +
        `<div class="tut-complete-actions">` +
          `<button type="button" class="btn" id="btn-tut-start-real">Начать первый забег</button>` +
          `<button type="button" class="btn btn-secondary" id="btn-tut-to-menu">В главное меню</button>` +
        `</div>` +
      `</div>`;
    (document.getElementById("game-shell") || document.body).appendChild(modal);
    modal.querySelector("#btn-tut-start-real")?.addEventListener("click", () => {
      modal.classList.add("hidden");
      startNewRun(true);
    });
    modal.querySelector("#btn-tut-to-menu")?.addEventListener("click", () => {
      modal.classList.add("hidden");
      openMainMenu();
    });
  }
  modal.classList.remove("hidden");
  if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
}

function syncGuideBadge() {
  const navBtn = document.getElementById("nav-tab-guide");
  if (!navBtn) return;
  const badge = tutorialProfile.completed ? ' <span class="tut-done-dot" title="Пройдено">✓</span>' : "";
  navBtn.innerHTML = `Обучение${badge}`;
}

let activeGuideSection = "play_tut";
let activeGuideEffectCat = "debuffs";

function switchGuideSection(sec) {
  activeGuideSection = sec;
  document.querySelectorAll(".guide-subtab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.gsec === sec);
  });
  renderGuideSectionBody();
}

function renderGuideSectionBody() {
  const body = document.getElementById("guide-content-body");
  if (!body) return;
  const vsG = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth || 800, h: window.innerHeight || 600 };
  const vwG = vsG.w || window.innerWidth || 800;
  const vhG = vsG.h || window.innerHeight || 600;
  const compactG = vwG <= 960 || vhG <= 580 || (typeof isMobileLayout === "function" && isMobileLayout());

  if (activeGuideSection === "play_tut") {
    const statusTxt = tutorialProfile.completed
      ? '<span class="tut-status-pill done">Пройдено ✓</span>'
      : '<span class="tut-status-pill">Рекомендуется новичкам</span>';

    body.innerHTML =
      `<div class="tut-launch-hero">` +
        `<div class="tut-launch-left">` +
          `<div class="tut-launch-head"><h3>Интерактивное обучение прямо в 3D-игре</h3>${statusTxt}</div>` +
          `<p>Настоящий учебный этаж подземелья с защитой от гибели: ты сам попробуешь стрельбу, идеальный перекат сквозь снаряд, укрытия против стрелков и летучих мышей, 3D-радиусы и иконки эффектов, прокачку «+», Нектар, подрыв треснувшей стены бомбой и сбор Синергии!</p>` +
          `<div class="tut-launch-cta">` +
            `<button type="button" class="btn btn-tut-play-main" id="btn-guide-launch-3d">${tutorialProfile.completed ? "Пройти обучение заново" : "Начать обучение в игре"}</button>` +
          `</div>` +
        `</div>` +
        `<div class="tut-launch-stages">` +
          `<div class="guide-eff-grp-title">Быстрый запуск любого этапа</div>` +
          `<div class="tut-stages-grid" id="tut-stages-grid"></div>` +
        `</div>` +
      `</div>`;

    document.getElementById("btn-guide-launch-3d")?.addEventListener("click", () => {
      sfx.coin();
      startTutorialRun(0, false);
    });
    const stagesEl = document.getElementById("tut-stages-grid");
    if (stagesEl) {
      const stageNodes = TUTORIAL_STAGE_TITLES.map((title, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tut-stage-chip";
        btn.dataset.stageIdx = String(idx);
        btn.textContent = title;
        btn.addEventListener("click", () => {
          sfx.coin();
          startTutorialRun(idx, false);
        });
        return btn;
      });
      const stCols = vwG <= 520 ? 1 : 2;
      const stRows = vhG <= 440 ? 2 : 4;
      renderPagedSlider(stagesEl, stageNodes, {
        key: "guide_tut_stages",
        cols: stCols,
        rows: stRows,
        gap: "clamp(4px, 0.7vw, 6px)",
        compact: true,
      });
    }
  } else if (activeGuideSection === "effects") {
    const cats = [
      { id: "debuffs", label: "Дебаффы", kinds: ["debuff", "curse"] },
      { id: "buffs", label: "Баффы", kinds: ["buff"] },
      { id: "champ", label: "Чемпионы", kinds: ["champ"] },
    ];
    const allDefs = Object.values(STATUS_EFFECTS_DB);
    const curCat = cats.find((c) => c.id === activeGuideEffectCat) || cats[0];
    const catBtns = cats
      .map((c) => {
        const cnt = allDefs.filter((d) => c.kinds.includes(d.kind)).length;
        return `<button type="button" class="guide-eff-cat-btn ${c.id === curCat.id ? "active" : ""}" data-ecat="${c.id}">${c.label} <span>${cnt}</span></button>`;
      })
      .join("");

    body.innerHTML =
      `<div class="guide-eff-catbar">${catBtns}</div>` +
      `<div class="guide-eff-cards-grid is-${curCat.id}" id="guide-eff-cards-grid"></div>`;

    const effGrid = document.getElementById("guide-eff-cards-grid");
    if (effGrid) {
      const effNodes = allDefs
        .filter((d) => curCat.kinds.includes(d.kind))
        .map((d) => {
          const card = document.createElement("div");
          card.className = "guide-eff-card";
          card.style.setProperty("--se-col", d.color);
          card.dataset.tipTitle = d.name;
          card.dataset.tip = d.desc;
          card.dataset.tipTap = "1";
          card.innerHTML =
            `<div class="gec-icon"><svg class="se-ic" viewBox="0 0 24 24">${d.svg}</svg></div>` +
            `<div class="gec-meta">` +
              `<div class="gec-name" style="color:${d.color}">${escapeTipText(d.name)}</div>` +
              `<div class="gec-desc">${escapeTipText(d.desc)}</div>` +
            `</div>`;
          return card;
        });
      const eCols = vwG <= 560 ? 1 : (compactG || effNodes.length === 8) ? 2 : 3;
      const eRows = vhG <= 340 ? 1 : 2;
      renderPagedSlider(effGrid, effNodes, {
        key: `guide_effects_${curCat.id}`,
        cols: eCols,
        rows: eRows,
        gap: "clamp(6px, 1vw, 10px)",
      });
    }

    body.querySelectorAll(".guide-eff-cat-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx.coin();
        activeGuideEffectCat = btn.dataset.ecat || "debuffs";
        renderGuideSectionBody();
      });
    });
  } else {
    const infoItems =
      activeGuideSection === "world"
        ? [
            ["Комнаты этажа", `<b>Сокровищница</b> — бесплатный артефакт. <b>Магазин</b> — товары и автомат реролла${isMobileLayout() ? "" : ` <b>[${formatKeyCode(keybinds.reroll)}]</b>`}. <b>Склеп Элиты</b> — 2 волны за редкую награду. <b>Алтарь</b> — сделка кровью, испытание или Кузница.`],
            ["Чемпионы (элитные враги)", `<b>[Алый]</b> — больше HP, ярость и залп при гибели.<br><b>[Быстрый]</b> — рывки, уклонение и частые атаки.<br><b>[Броня]</b> — периодический энергощит и боевой клич союзникам.`],
            ["Артефакты, стаки и синергии", `Часть предметов <b>стакается (×2–×4)</b>. Рисковые предметы дают огромную силу с ценой, а <b>Синергии</b> открывают скрытые комбинации и часто снимают штрафы!`],
            ["Боссы, 4 концовки и Печати Тьмы", `Каждый из 8 этажей имеет <b>уникальный бестиарий</b> и босса. На 8-м этаже открываются 4 портала к разным концовкам. Включай <b>Печати Тьмы</b> в «Испытаниях» для открытия секретных героев.`],
          ]
        : [
            ["Онлайн-кооператив (до 4 игроков)", `Создай комнату во вкладке <b>Сетевая</b> и отправь код друзьям. Можно переключаться на другие вкладки — лобби не закроется, а сверху появится кнопка быстрого возврата.`],
            ["Механика Призрака", `Если один игрок пал, он становится <b>Призраком</b> и может помогать слабыми атаками. После победы над боссом этажа Призрак воскресает с 1 сердцем!`],
            ["Облачное сохранение", `Прогресс, открытые герои, достижения, концовки и текущий забег автоматически сохраняются между сессиями.`],
            isMobileLayout()
              ? ["Управление на телефоне", `<b>Левый джойстик</b> — движение, вокруг него: Бомба, Карман и Нектар. <b>Правый джойстик</b> — огонь в 4 стороны, вокруг него: 3 способности и Перекат. Тап по <b>миникарте</b> открывает карту этажа.`]
              : ["Полезные клавиши", `Движение: <b>${formatKeyCode(keybinds.moveUp)}${formatKeyCode(keybinds.moveLeft)}${formatKeyCode(keybinds.moveDown)}${formatKeyCode(keybinds.moveRight)}</b> · Стрельба: <b>${formatKeyCode(keybinds.shootUp)}${formatKeyCode(keybinds.shootLeft)}${formatKeyCode(keybinds.shootDown)}${formatKeyCode(keybinds.shootRight)}</b> · Навыки: <b>${formatKeyCode(keybinds.ab0)} ${formatKeyCode(keybinds.ab1)} ${formatKeyCode(keybinds.ab2)}</b> · Нектар: <b>${formatKeyCode(keybinds.estus)}</b> · Бомба: <b>${formatKeyCode(keybinds.bomb)}</b> · Карта: <b>${formatKeyCode(keybinds.map)}</b>.`],
          ];
    body.innerHTML = `<div class="guide-cards-grid" id="guide-cards-grid"></div>`;
    const gridEl = document.getElementById("guide-cards-grid");
    if (gridEl) {
      const cardNodes = infoItems.map(([h, pHtml]) => {
        const d = document.createElement("div");
        d.className = "guide-info-card";
        d.innerHTML = `<h4>${h}</h4><p>${pHtml}</p>`;
        return d;
      });
      const gCols = vwG <= 560 ? 1 : 2;
      const gRows = compactG ? 1 : 2;
      renderPagedSlider(gridEl, cardNodes, {
        key: `guide_${activeGuideSection}`,
        cols: gCols,
        rows: gRows,
        gap: "clamp(7px, 1.2vw, 12px)",
      });
    }
  }
  if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
}

function initGuideTab() {
  const nav = document.querySelector("#start-screen .menu-nav");
  const menuBody = document.querySelector("#start-screen .menu-body");
  if (!nav || !menuBody || document.getElementById("nav-tab-guide")) return;

  const navBtn = document.createElement("button");
  navBtn.type = "button";
  navBtn.className = "menu-nav-btn";
  navBtn.id = "nav-tab-guide";
  navBtn.dataset.menuTab = "guide";
  const settingsBtn = document.getElementById("nav-tab-settings");
  if (settingsBtn && settingsBtn.parentNode === nav) {
    nav.insertBefore(navBtn, settingsBtn);
  } else {
    nav.appendChild(navBtn);
  }
  syncGuideBadge();
  navBtn.addEventListener("click", () => {
    sfx.coin();
    switchMenuTab("guide");
  });

  const sec = document.createElement("section");
  sec.id = "menu-view-guide";
  sec.className = "menu-view hidden";
  sec.innerHTML =
    `<div class="menu-panel-inner guide-panel-inner">` +
    `<div class="menu-subhead-row">` +
    `<div><h2 class="menu-view-title">Обучение</h2><p class="subtitle">Пройди живое обучение в 3D-подземелье или изучи иконки всех эффектов</p></div>` +
    `<div class="settings-tabs guide-subtabs">` +
    `<button type="button" class="settings-tab-btn guide-subtab-btn active" data-gsec="play_tut">Пройти в игре</button>` +
    `<button type="button" class="settings-tab-btn guide-subtab-btn" data-gsec="effects">Все эффекты</button>` +
    `<button type="button" class="settings-tab-btn guide-subtab-btn" data-gsec="world">Мир и враги</button>` +
    `<button type="button" class="settings-tab-btn guide-subtab-btn" data-gsec="coop">Кооп</button>` +
    `</div>` +
    `</div>` +
    `<div id="guide-content-body" class="guide-content-body"></div>` +
    `</div>`;
  menuBody.appendChild(sec);

  sec.querySelectorAll(".guide-subtab-btn").forEach((b) => {
    b.addEventListener("click", () => {
      sfx.coin();
      switchGuideSection(b.dataset.gsec);
    });
  });
}

function renderGuideTab() {
  initGuideTab();
  syncGuideBadge();
  renderGuideSectionBody();
}

function fitSettingsModal(resetOnly = false) {
  const body = document.getElementById("settings-body");
  const ctrlScreen = document.getElementById("controls-screen");
  const menuSettings = document.getElementById("menu-view-settings");
  const ctrlBox = ctrlScreen
    ? ctrlScreen.querySelector(":scope > div") || ctrlScreen.firstElementChild
    : null;
  const menuBox = menuSettings
    ? menuSettings.querySelector(".menu-panel-inner") || menuSettings
    : null;

  if (body) body.classList.remove("gfx-ultra-tight");
  for (const bx of [ctrlBox, menuBox]) {
    if (!bx) continue;
    bx.style.removeProperty("zoom");
    bx.style.removeProperty("transform");
    bx.style.removeProperty("max-height");
    bx.style.removeProperty("height");
    bx.style.removeProperty("flex");
  }
  if (resetOnly || !body) return;

  const ctrlVisible = ctrlScreen && !ctrlScreen.classList.contains("hidden");
  const menuVisible =
    !ctrlVisible &&
    gameState === STATE.MENU &&
    menuSettings &&
    !menuSettings.classList.contains("hidden");

  if (!ctrlVisible && !menuVisible) return;

  const box = ctrlVisible ? ctrlBox : menuBox;
  if (!box) return;

  const rect = box.getBoundingClientRect();
  const vpAvailH = ctrlVisible
    ? Math.max(180, window.innerHeight - 10)
    : Math.max(180, window.innerHeight - Math.max(0, Math.round(rect.top)) - 10);
  const maxH = box.clientHeight > 0 ? Math.min(box.clientHeight, vpAvailH) : vpAvailH;
  if (maxH <= 0) return;

  // Шаг 1: мягкое уплотнение отступов только если вкладка реально выше доступной высоты
  if (
    box.scrollHeight > maxH + 2 ||
    box.offsetHeight > vpAvailH + 2 ||
    body.scrollHeight > body.clientHeight + 2
  ) {
    body.classList.add("gfx-ultra-tight");
  }

  // Шаг 2: делегируем единому универсальному авто-фиттеру (100% без обрезки и конфликтов!)
  if (typeof fitFluidMenuLayout === "function") {
    fitFluidMenuLayout();
  }
}

function initGraphicsSettingsUI() {
  const panel = document.getElementById("tab-panel-general");
  if (!panel || document.getElementById("settings-gfx-block")) return;

  const findDirectCard = (root, selector, excludeSelector = null) => {
    const target = root.querySelector(selector);
    if (!target) return null;
    let cur = target;
    while (cur && cur.parentElement && cur.parentElement !== root) {
      const parent = cur.parentElement;
      if (excludeSelector && parent.querySelector(excludeSelector)) {
        break;
      }
      cur = parent;
    }
    return cur;
  };

  // Размечаем карточки настроек независимо от вложенности в HTML
  panel.classList.add("gfx-enhanced-panel");
  const perfCard = findDirectCard(panel, "#fps-btn-group");
  if (perfCard) perfCard.classList.add("gfx-card-perf");

  const audioCard = findDirectCard(panel, "#opt-sfx-volume");
  if (audioCard) audioCard.classList.add("gfx-card-audio");

  // Переводим Настройки на 4 просторные вкладки: Экран | Эффекты | Звук | Управление (на мобильных — 3 вкладки)
  const tabGeneralBtn = document.getElementById("tab-btn-general");
  const tabControlsBtn = document.getElementById("tab-btn-controls");
  const tabsBar = tabGeneralBtn?.parentElement || tabControlsBtn?.parentElement;

  if (tabGeneralBtn) {
    tabGeneralBtn.textContent = "Экран";
  }

  const baseTabCls = tabGeneralBtn
    ? tabGeneralBtn.className.replace(/\bactive\b/g, "").trim() || "settings-tab-btn"
    : "settings-tab-btn";

  const makeTabBtn = (id, label, tabKey) => {
    let btn = document.getElementById(id);
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = id;
      btn.className = baseTabCls;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", "false");
      btn.textContent = label;
      if (tabsBar) {
        if (tabControlsBtn && tabControlsBtn.parentElement === tabsBar) {
          tabsBar.insertBefore(btn, tabControlsBtn);
        } else {
          tabsBar.appendChild(btn);
        }
      }
      btn.addEventListener("click", () => {
        sfx.coin();
        switchSettingsTab(tabKey);
      });
    }
    return btn;
  };

  makeTabBtn("tab-btn-effects", "Эффекты", "effects");
  let effectsPanel = document.getElementById("tab-panel-effects");
  if (!effectsPanel) {
    effectsPanel = document.createElement("div");
    effectsPanel.id = "tab-panel-effects";
    effectsPanel.className = "settings-subpanel hidden";
    panel.insertAdjacentElement("afterend", effectsPanel);
  }

  if (audioCard) {
    makeTabBtn("tab-btn-audio", "Звук", "audio");
    let audioPanel = document.getElementById("tab-panel-audio");
    if (!audioPanel) {
      audioPanel = document.createElement("div");
      audioPanel.id = "tab-panel-audio";
      audioPanel.className = "settings-subpanel hidden";
      effectsPanel.insertAdjacentElement("afterend", audioPanel);
    }
    audioPanel.appendChild(audioCard);
  }

  if (!document.getElementById("gfx-settings-style")) {
    const st = document.createElement("style");
    st.id = "gfx-settings-style";
    st.textContent = `
      @layer settings {
        #ui-tooltip {
          max-width: min(360px, calc(100vw - 20px));
          max-height: calc(100dvh - 20px);
          overflow: hidden;
          box-sizing: border-box;
        }

        #settings-body {
          display: flex;
          flex-direction: column;
          min-height: 0;
          gap: clamp(6px, 1.5dvh, 10px);
          box-sizing: border-box;
          width: 100%;
        }

        #menu-view-settings .settings-tabs,
        #controls-screen .settings-tabs {
          display: flex;
          flex-wrap: nowrap;
          align-items: center;
          gap: clamp(4px, 0.8vw, 7px);
          width: auto;
          min-width: 0;
          max-width: 100%;
        }

        #menu-view-settings .settings-tab-btn,
        #controls-screen .settings-tab-btn {
          white-space: nowrap;
          flex: 0 1 auto;
          font-size: clamp(0.68rem, 2.0dvh, 0.84rem);
          padding: clamp(4px, 1.1dvh, 7px) clamp(9px, 1.4vw, 15px);
        }

        #settings-body #tab-panel-general:not(.hidden),
        #settings-body .settings-subpanel:not(.hidden),
        #settings-body #tab-panel-controls:not(.hidden) {
          display: flex;
          flex-direction: column;
          gap: clamp(6px, 1.5dvh, 10px);
          min-height: 0;
          width: 100%;
          box-sizing: border-box;
        }

        #settings-body .gfx-card-perf,
        #settings-body .gfx-card-audio,
        #settings-body #settings-gfx-block,
        #settings-body #settings-effects-block {
          width: 100%;
          min-width: 0;
          margin: 0;
          padding: clamp(8px, 2.1dvh, 14px) clamp(10px, 1.8vw, 16px);
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.035);
          border: 1px solid rgba(255, 255, 255, 0.09);
          display: flex;
          flex-direction: column;
          gap: clamp(6px, 1.4dvh, 10px);
          box-sizing: border-box;
        }

        #settings-body .gfx-sec-head,
        #settings-body .voice-settings-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: clamp(0.76rem, 2.3dvh, 0.92rem);
          font-weight: 800;
          color: #f5c451;
          line-height: 1.15;
          margin: 0;
        }

        #settings-body .gfx-custom-badge {
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(245, 196, 81, 0.16);
          border: 1px solid rgba(245, 196, 81, 0.45);
          color: #fde68a;
          font-size: clamp(0.62rem, 1.85dvh, 0.72rem);
          font-weight: 700;
        }

        #settings-body .gfx-controls-row {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: clamp(8px, 1.8vw, 14px);
          width: 100%;
        }

        #settings-body .gfx-controls-row.is-single {
          grid-template-columns: minmax(0, 1fr);
        }

        #settings-body .gfx-ctrl-col {
          display: flex;
          flex-direction: column;
          gap: clamp(4px, 1.0dvh, 6px);
          min-width: 0;
        }

        #settings-body .gfx-row-label,
        #settings-body .settings-lbl {
          font-size: clamp(0.68rem, 2.05dvh, 0.8rem);
          font-weight: 600;
          color: #cbd5e1;
          white-space: nowrap;
        }

        #settings-body .gfx-btn-group,
        #settings-body .fps-btn-group {
          display: flex;
          gap: clamp(4px, 0.7vw, 7px);
          width: 100%;
        }

        #settings-body .fps-opt-btn {
          flex: 1 1 0;
          min-width: 0;
          min-height: clamp(28px, 7.6dvh, 36px);
          padding: clamp(4px, 1.0dvh, 7px) clamp(6px, 1vw, 10px);
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #eef2f9;
          font-size: clamp(0.68rem, 2.1dvh, 0.82rem);
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
          transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
        }

        #settings-body .fps-opt-btn.active {
          background: #f5c451;
          border-color: #fde68a;
          color: #16120c;
        }

        #settings-body .gfx-checks-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: clamp(6px, 1.3dvh, 9px) clamp(8px, 1.6vw, 12px);
          width: 100%;
        }

        #settings-body .gfx-check-lbl,
        #settings-body .voice-ptt-toggle {
          display: flex;
          align-items: center;
          gap: clamp(6px, 1vw, 9px);
          min-height: clamp(30px, 8dvh, 38px);
          padding: clamp(5px, 1.2dvh, 8px) clamp(8px, 1.4vw, 12px);
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: #f1f5f9;
          font-size: clamp(0.68rem, 2.1dvh, 0.82rem);
          font-weight: 600;
          cursor: pointer;
          box-sizing: border-box;
        }

        #settings-body .gfx-check-lbl input,
        #settings-body .voice-ptt-toggle input {
          width: clamp(15px, 4.4dvh, 18px);
          height: clamp(15px, 4.4dvh, 18px);
          accent-color: #f5c451;
          flex-shrink: 0;
        }

        #settings-body .fps-settings-row {
          display: grid;
          grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.95fr);
          align-items: end;
          gap: clamp(8px, 1.6vw, 14px);
        }

        #settings-body .voice-settings-row {
          display: grid;
          grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.95fr);
          align-items: center;
          gap: clamp(8px, 1.6vw, 14px);
        }

        #settings-body .voice-slider-wrap {
          display: flex;
          flex-direction: column;
          gap: clamp(4px, 1.0dvh, 6px);
          font-size: clamp(0.68rem, 2.05dvh, 0.82rem);
          font-weight: 600;
          color: #e2e8f0;
        }

        #settings-body .voice-slider-ctrl {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        #settings-body .voice-vol-val {
          min-width: 38px;
          text-align: right;
          font-size: clamp(0.7rem, 2.1dvh, 0.84rem);
          font-weight: 800;
          color: #f5c451;
        }

        #settings-body #tab-panel-controls #controls-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 6px 8px;
          min-width: 0;
        }

        #settings-body #tab-panel-controls .bind-row {
          min-width: 0;
          gap: 6px;
          padding: 6px 8px;
          font-size: 0.78rem;
          overflow: hidden;
          box-sizing: border-box;
        }

        #settings-body #tab-panel-controls .bind-btn {
          min-width: 48px;
          padding: 4px 7px;
          flex-shrink: 0;
        }

        @media (max-width: 1080px) {
          #settings-body #tab-panel-controls #controls-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 780px) {
          #settings-body #tab-panel-controls #controls-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
      }
    `;
    document.head.appendChild(st);
  }

  // Вкладка 1 («Экран»): Качество графики и Масштаб рендера (широко и без обрезок!)
  const block = document.createElement("div");
  block.id = "settings-gfx-block";
  block.innerHTML =
    `<div class="gfx-sec-head">` +
    `<span>Качество и разрешение</span>` +
    `<span id="gfx-custom-badge" class="gfx-custom-badge hidden">Своя</span>` +
    `</div>` +
    `<div class="gfx-controls-row">` +
    `<div class="gfx-ctrl-col">` +
    `<span class="gfx-row-label">Качество графики</span>` +
    `<div id="gfx-preset-group" class="gfx-btn-group">` +
    `<button type="button" class="fps-opt-btn" data-preset="low">Низкая</button>` +
    `<button type="button" class="fps-opt-btn" data-preset="medium">Средняя</button>` +
    `<button type="button" class="fps-opt-btn" data-preset="high">Высокая</button>` +
    `</div>` +
    `</div>` +
    `<div class="gfx-ctrl-col">` +
    `<span class="gfx-row-label">Масштаб рендера</span>` +
    `<div id="gfx-scale-group" class="gfx-btn-group">` +
    `<button type="button" class="fps-opt-btn" data-scale="70">70%</button>` +
    `<button type="button" class="fps-opt-btn" data-scale="85">85%</button>` +
    `<button type="button" class="fps-opt-btn" data-scale="100">100%</button>` +
    `</div>` +
    `</div>` +
    `</div>`;
  panel.appendChild(block);

  // Вкладка 2 («Эффекты»): Плотность частиц и 4 полных переключателя эффектов и камеры!
  const fxBlock = document.createElement("div");
  fxBlock.id = "settings-effects-block";
  fxBlock.innerHTML =
    `<div class="gfx-sec-head">` +
    `<span>Визуальные эффекты и камера</span>` +
    `</div>` +
    `<div class="gfx-controls-row is-single">` +
    `<div class="gfx-ctrl-col">` +
    `<span class="gfx-row-label">Плотность частиц</span>` +
    `<div id="gfx-particles-group" class="gfx-btn-group">` +
    `<button type="button" class="fps-opt-btn" data-particles="35">Минимум</button>` +
    `<button type="button" class="fps-opt-btn" data-particles="70">Средняя</button>` +
    `<button type="button" class="fps-opt-btn" data-particles="100">Максимум</button>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `<div class="gfx-checks-grid">` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-screen-shake" /><span>Тряска экрана</span></label>` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-gfx-shadows" /><span>Динамические тени</span></label>` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-gfx-postfx" /><span>Пост-обработка</span></label>` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-gfx-fog" /><span>Туман бездны</span></label>` +
    `</div>`;
  effectsPanel.appendChild(fxBlock);

  block.querySelectorAll("#gfx-preset-group .fps-opt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const presetKey = btn.dataset.preset;
      const cfg = GFX_PRESETS[presetKey];
      if (!cfg) return;
      Object.assign(gameSettings, cfg);
      gameSettings.gfxPreset = presetKey;
      saveGameSettings();
      syncGameSettingsUI();
      sfx.coin();
    });
  });

  block.querySelectorAll("#gfx-scale-group .fps-opt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.scale);
      if (![70, 85, 100].includes(val)) return;
      gameSettings.gfxScale = val;
      gameSettings.gfxPreset = detectGfxPreset(gameSettings);
      saveGameSettings();
      syncGameSettingsUI();
      sfx.coin();
    });
  });

  fxBlock.querySelectorAll("#gfx-particles-group .fps-opt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.particles);
      if (![35, 70, 100].includes(val)) return;
      gameSettings.gfxParticles = val;
      gameSettings.gfxPreset = detectGfxPreset(gameSettings);
      saveGameSettings();
      syncGameSettingsUI();
      sfx.coin();
    });
  });

  document.getElementById("opt-screen-shake")?.addEventListener("change", (ev) => {
    gameSettings.screenShake = !!ev.target.checked;
    saveGameSettings();
    syncGameSettingsUI();
  });
  document.getElementById("opt-gfx-shadows")?.addEventListener("change", (ev) => {
    gameSettings.gfxShadows = !!ev.target.checked;
    if (gameSettings.gfxShadows && gameSettings.gfxShadowRes !== 512 && gameSettings.gfxShadowRes !== 1024) {
      gameSettings.gfxShadowRes = 1024;
    }
    gameSettings.gfxPreset = detectGfxPreset(gameSettings);
    saveGameSettings();
    syncGameSettingsUI();
  });
  document.getElementById("opt-gfx-postfx")?.addEventListener("change", (ev) => {
    gameSettings.gfxPostFx = !!ev.target.checked;
    gameSettings.gfxPreset = detectGfxPreset(gameSettings);
    saveGameSettings();
    syncGameSettingsUI();
  });
  document.getElementById("opt-gfx-fog")?.addEventListener("change", (ev) => {
    gameSettings.gfxFog = !!ev.target.checked;
    gameSettings.gfxPreset = detectGfxPreset(gameSettings);
    saveGameSettings();
    syncGameSettingsUI();
  });
}

window.onload = function () {
  initGraphicsSettingsUI();
  initGuideTab();
  if (!window.renderer3d && typeof Renderer3D === "function") {
    try {
      window.renderer3d = new Renderer3D();
    } catch (_) {}
  }
  buildCharacterSelector();
  updateAbilityKeyLabels();
  syncGameSettingsUI();
  syncTrialsMenuBadge();
  syncAchievementsMenuBadge();
  renderAchievementsModal();
  syncRunSaveUI();
  initTooltips();
  syncMobileLayout();
  if (window.renderer3d) window.renderer3d.resize();
  syncFpsPosition();
  const startEl = document.getElementById("start-screen");
  if (startEl) startEl.dataset.activeTab = "play";
  syncMenuHeroCaption(selectedCharId);
  music.play("menu");
  window.game = new Game(selectedCharId);
  syncMenuBodyClass();
  const fsBtn = document.getElementById("btn-fullscreen");
  const canFs = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  if (fsBtn && (!canFs || window.YaBridge?.isYandexRuntime?.() || typeof window.YaGames !== "undefined")) {
    fsBtn.classList.add("hidden");
  }
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
  requestAnimationFrame(() => {
    window.YaBridge?.ready();
  });
};

document
  .getElementById("btn-fullscreen")
  ?.addEventListener("click", () => {
    const el = document.documentElement;
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFs) {
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) Promise.resolve(req.call(el)).catch(() => {});
    } else {
      const ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (ex) Promise.resolve(ex.call(document)).catch(() => {});
    }
  });

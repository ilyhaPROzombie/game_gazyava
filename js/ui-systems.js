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

  // Сбрасываем старые координаты и ограничения ДО замера
  tip.style.left = "0px";
  tip.style.top = "0px";
  tip.style.maxHeight = "";
  tip.style.height = "";
  tip.style.overflow = "";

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

    // Авто-высота тултипа строго по содержимому текста (с потолком availH, чтобы никогда не наезжать на карточки героев!)
    const availH = Math.max(84, finalBotLimit - topMin);
    tip.style.setProperty("height", "auto", "important");
    tip.style.setProperty("max-height", `${availH}px`, "important");
    tip.style.setProperty("overflow", "hidden", "important");
    tip.style.left = `${Math.round(left)}px`;
    th = tip.offsetHeight;
    const maxTop = Math.max(topMin, Math.min(vh - th - pad, finalBotLimit - th));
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
  hoveredAbilityPreview = null;
  if (tip) {
    tip.style.maxHeight = "";
    tip.style.height = "";
    tip.style.overflow = "";
    tip.style.overflowY = "";
    tip.style.touchAction = "";
    tip.classList.remove("visible", "ui-tooltip-wide", "ui-tooltip-menu-ability", "ui-tooltip-interactive");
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
  listEl.innerHTML = topEntries
    .map((entry) => {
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
      const avatarHtml = entry.avatar
        ? `<span class="lb-avatar"><img src="${escapeTipText(entry.avatar)}" alt="" loading="lazy" onerror="this.remove()" /><span class="lb-avatar-fb">${initial}</span></span>`
        : `<span class="lb-avatar"><span class="lb-avatar-fb">${initial}</span></span>`;
      return (
        `<div class="lb-row${topCls}${isMe ? " is-me" : ""}">` +
          `<span class="lb-rank">#${entry.rank}</span>` +
          avatarHtml +
          `<span class="lb-name" title="${safeName}">${safeName}${isMe ? " <em>(ты)</em>" : ""}</span>` +
          `<span class="lb-score">${escapeTipText(formatScoreNum(entry.score))}</span>` +
        `</div>`
      );
    })
    .join("");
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
  if (gameState === STATE.MENU && activeMenuTab === "guide" && typeof renderGuideSectionBody === "function") {
    renderGuideSectionBody();
  }
  if (gameState === STATE.MENU && activeMenuTab === "mp" && net.role !== "none") {
    net.renderLobbyUI();
  }
  if (window.game && window.game.isTutorial && window.game.syncTutorialOffsets) {
    requestAnimationFrame(() => window.game.syncTutorialOffsets());
  }
  if (window.renderer3d) {
    window.renderer3d.resize();
  }
}

window.addEventListener("resize", handleViewportChange);
window.addEventListener("orientationchange", () => {
  setTimeout(handleViewportChange, 120);
});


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
  ensureAudio(true);
  hideAllOverlays();
  document.body.classList.remove("in-menu");
  const tutHero = isCharUnlocked(menuPreviewCharId)
    ? menuPreviewCharId
    : "alchemist";
  if (fromMenu && window.renderer3d && typeof window.renderer3d.startMenuToGameTransition === "function") {
    window.renderer3d.startMenuToGameTransition(0.95);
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
  saveTutorialState();
  syncGuideBadge();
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
    document.body.appendChild(modal);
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

  if (activeGuideSection === "play_tut") {
    const statusTxt = tutorialProfile.completed
      ? '<span class="tut-status-pill done">Пройдено ✓</span>'
      : '<span class="tut-status-pill">Рекомендуется новичкам</span>';
    const stagesHtml = TUTORIAL_STAGE_TITLES.map(
      (title, idx) =>
        `<button type="button" class="tut-stage-chip" data-stage-idx="${idx}">${escapeTipText(title)}</button>`,
    ).join("");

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
          `<div class="tut-stages-grid">${stagesHtml}</div>` +
        `</div>` +
      `</div>`;

    document.getElementById("btn-guide-launch-3d")?.addEventListener("click", () => {
      sfx.coin();
      startTutorialRun(0, false);
    });
    body.querySelectorAll(".tut-stage-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx.coin();
        startTutorialRun(Number(btn.dataset.stageIdx) || 0, false);
      });
    });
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
    const cards = allDefs
      .filter((d) => curCat.kinds.includes(d.kind))
      .map(
        (d) =>
          `<div class="guide-eff-card" style="--se-col:${d.color}" data-tip-title="${escapeTipText(d.name)}" data-tip="${escapeTipText(d.desc)}" data-tip-tap="1">` +
            `<div class="gec-icon"><svg class="se-ic" viewBox="0 0 24 24">${d.svg}</svg></div>` +
            `<div class="gec-meta">` +
              `<div class="gec-name" style="color:${d.color}">${escapeTipText(d.name)}</div>` +
              `<div class="gec-desc">${escapeTipText(d.desc)}</div>` +
            `</div>` +
          `</div>`,
      )
      .join("");

    body.innerHTML =
      `<div class="guide-eff-catbar">${catBtns}</div>` +
      `<div class="guide-eff-cards-grid is-${curCat.id}">${cards}</div>`;

    body.querySelectorAll(".guide-eff-cat-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx.coin();
        activeGuideEffectCat = btn.dataset.ecat || "debuffs";
        renderGuideSectionBody();
      });
    });
  } else if (activeGuideSection === "world") {
    body.innerHTML =
      `<div class="guide-cards-grid">` +
      `<div class="guide-info-card"><h4>Комнаты этажа</h4><p><b>Сокровищница</b> — бесплатный артефакт. <b>Магазин</b> — товары и автомат реролла <b>[${formatKeyCode(keybinds.reroll)}]</b>. <b>Склеп Элиты</b> — 2 волны за редкую награду. <b>Алтарь</b> — сделка кровью, испытание или Кузница.</p></div>` +
      `<div class="guide-info-card"><h4>Чемпионы (элитные враги)</h4><p><b>[Алый]</b> — больше HP, ярость и залп при гибели.<br><b>[Быстрый]</b> — рывки, уклонение и частые атаки.<br><b>[Броня]</b> — периодический энергощит и боевой клич союзникам.</p></div>` +
      `<div class="guide-info-card"><h4>Артефакты, стаки и синергии</h4><p>Часть предметов <b>стакается (×2–×4)</b>. Рисковые предметы дают огромную силу с ценой, а <b>Синергии</b> открывают скрытые комбинации и часто снимают штрафы!</p></div>` +
      `<div class="guide-info-card"><h4>Боссы, 4 концовки и Печати Тьмы</h4><p>Каждый из 8 этажей имеет <b>уникальный бестиарий</b> и босса. На 8-м этаже открываются 4 портала к разным концовкам. Включай <b>Печати Тьмы</b> в «Испытаниях» для открытия секретных героев.</p></div>` +
      `</div>`;
  } else {
    body.innerHTML =
      `<div class="guide-cards-grid">` +
      `<div class="guide-info-card"><h4>Онлайн-кооператив (до 4 игроков)</h4><p>Создай комнату во вкладке <b>Сетевая</b> и отправь код друзьям. Можно переключаться на другие вкладки — лобби не закроется, а сверху появится кнопка быстрого возврата.</p></div>` +
      `<div class="guide-info-card"><h4>Механика Призрака</h4><p>Если один игрок пал, он становится <b>Призраком</b> и может помогать слабыми выстрелами. Как только отряд зачистит комнату или победит босса — Призрак воскресает с 1 сердцем!</p></div>` +
      `<div class="guide-info-card"><h4>Облачное сохранение</h4><p>Прогресс, открытые герои, достижения, концовки и текущий забег автоматически сохраняются между сессиями.</p></div>` +
      (isMobileLayout()
        ? `<div class="guide-info-card"><h4>Управление на телефоне</h4><p><b>Левый джойстик</b> — движение, вокруг него: Бомба, Карман и Нектар. <b>Правый джойстик</b> — огонь в 4 стороны, вокруг него: 3 способности и Перекат. Тап по <b>миникарте</b> открывает карту этажа.</p></div>`
        : `<div class="guide-info-card"><h4>Полезные клавиши</h4><p>Движение: <b>${formatKeyCode(keybinds.moveUp)}${formatKeyCode(keybinds.moveLeft)}${formatKeyCode(keybinds.moveDown)}${formatKeyCode(keybinds.moveRight)}</b> · Стрельба: <b>${formatKeyCode(keybinds.shootUp)}${formatKeyCode(keybinds.shootLeft)}${formatKeyCode(keybinds.shootDown)}${formatKeyCode(keybinds.shootRight)}</b> · Навыки: <b>${formatKeyCode(keybinds.ab0)} ${formatKeyCode(keybinds.ab1)} ${formatKeyCode(keybinds.ab2)}</b> · Нектар: <b>${formatKeyCode(keybinds.estus)}</b> · Бомба: <b>${formatKeyCode(keybinds.bomb)}</b> · Карта: <b>${formatKeyCode(keybinds.map)}</b>.</p></div>`) +
      `</div>`;
  }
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
  if (ctrlBox) ctrlBox.style.zoom = "";
  if (menuBox) menuBox.style.zoom = "";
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

  // Шаг 2: аварийный масштаб ТОЛЬКО для экстремально низких экранов (< 320px), где даже компактная вкладка не помещается
  const afterBoxH = Math.max(box.scrollHeight, box.offsetHeight);
  const afterMaxH = Math.min(box.clientHeight || vpAvailH, vpAvailH);
  if (afterBoxH > afterMaxH + 3 && afterMaxH > 120) {
    const ratio = clamp((afterMaxH - 2) / afterBoxH, 0.78, 0.99);
    box.style.zoom = ratio.toFixed(3);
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

  // Переводим Настройки на 3 чистые вкладки: Графика | Звук | Управление (на мобильных — 2 вкладки)
  const tabGeneralBtn = document.getElementById("tab-btn-general");
  const tabControlsBtn = document.getElementById("tab-btn-controls");
  const tabsBar = tabGeneralBtn?.parentElement || tabControlsBtn?.parentElement;

  if (tabGeneralBtn) {
    tabGeneralBtn.textContent = "Графика";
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

  if (audioCard) {
    makeTabBtn("tab-btn-audio", "Звук", "audio");
    let audioPanel = document.getElementById("tab-panel-audio");
    if (!audioPanel) {
      audioPanel = document.createElement("div");
      audioPanel.id = "tab-panel-audio";
      audioPanel.className = "settings-subpanel hidden";
      panel.insertAdjacentElement("afterend", audioPanel);
    }
    audioPanel.appendChild(audioCard);
  }



  if (!document.getElementById("gfx-settings-style")) {
    const st = document.createElement("style");
    st.id = "gfx-settings-style";
    st.textContent = `
      /* === Защита тултипов от выхода за края экрана на узких/низких дисплеях (без скроллов!) === */
      html body #ui-tooltip {
        max-width: min(360px, calc(100vw - 20px));
        max-height: calc(100dvh - 20px);
        overflow: hidden !important;
        box-sizing: border-box;
      }

      /* === Вкладки Настроек (Графика | Звук | Управление) === */
      html body #settings-body #tab-panel-general.hidden,
      html body #settings-body #tab-panel-audio.hidden,
      html body #settings-body #tab-panel-controls.hidden,
      html body.mobile-layout #tab-btn-controls {
        display: none !important;
      }
      html body #settings-body {
        display: flex !important;
        flex-direction: column !important;
        min-height: 0 !important;
        gap: 10px !important;
        box-sizing: border-box !important;
      }
      html body #menu-view-settings .settings-tabs,
      html body #controls-screen .settings-tabs {
        display: flex !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        gap: 6px !important;
        width: auto !important;
        min-width: 0 !important;
        max-width: 100% !important;
      }
      html body #menu-view-settings .settings-tab-btn,
      html body #controls-screen .settings-tab-btn {
        white-space: nowrap !important;
        flex: 0 1 auto !important;
      }

      /* === Вкладка 1: Графика (Производительность + Графика и камера) === */
      html body #settings-body #tab-panel-general.gfx-enhanced-panel:not(.hidden) {
        display: flex !important;
        flex-direction: column !important;
        gap: 10px !important;
        min-height: 0 !important;
        box-sizing: border-box !important;
      }
      html body #settings-body #tab-panel-general.gfx-enhanced-panel > .gfx-card-perf,
      html body #settings-body #tab-panel-general.gfx-enhanced-panel > #settings-gfx-block {
        width: 100% !important;
        min-width: 0 !important;
        margin: 0 !important;
        box-sizing: border-box !important;
      }

      /* === Вкладка 2: Звук === */
      html body #settings-body .settings-subpanel:not(.hidden) {
        display: flex !important;
        flex-direction: column !important;
        gap: 10px !important;
        min-height: 0 !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      html body #settings-body .settings-subpanel > .gfx-card-audio {
        width: 100% !important;
        min-width: 0 !important;
        margin: 0 !important;
        box-sizing: border-box !important;
      }

      /* === Вкладка 4: Управление (адаптивная сетка биндов) === */
      html body #settings-body #tab-panel-controls:not(.hidden) {
        display: flex !important;
        flex-direction: column !important;
        gap: 8px !important;
        min-height: 0 !important;
        box-sizing: border-box !important;
      }
      html body #settings-body #tab-panel-controls #controls-grid {
        display: grid !important;
        grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        gap: 6px 8px !important;
        min-width: 0 !important;
      }
      html body #settings-body #tab-panel-controls .bind-row {
        min-width: 0 !important;
        gap: 6px !important;
        padding: 6px 8px !important;
        font-size: 0.76rem !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
      }
      html body #settings-body #tab-panel-controls .bind-row > :first-child {
        min-width: 0 !important;
        line-height: 1.15 !important;
      }
      html body #settings-body #tab-panel-controls .bind-btn {
        min-width: 48px !important;
        padding: 4px 7px !important;
        flex-shrink: 0 !important;
        box-sizing: border-box !important;
      }
      @media (max-width: 1080px) {
        html body #settings-body #tab-panel-controls #controls-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        }
      }
      @media (max-width: 780px) {
        html body #settings-body #tab-panel-controls #controls-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
      }

      /* === Карточка «Графика и камера» в едином стиле интерфейса === */
      html body #settings-gfx-block {
        margin: 0 !important;
        padding: 11px 14px !important;
        border-radius: 11px !important;
        background: rgba(255, 255, 255, 0.025) !important;
        border: 1px solid rgba(255, 255, 255, 0.09) !important;
        display: flex !important;
        flex-direction: column !important;
        gap: 9px !important;
        box-sizing: border-box !important;
      }
      .gfx-sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 13px;
        font-weight: 800;
        letter-spacing: 0.03em;
        color: #f5c451;
        line-height: 1.15;
      }
      .gfx-custom-badge {
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.04em;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(245, 196, 81, 0.16);
        border: 1px solid rgba(245, 196, 81, 0.42);
        color: #ffe08a;
      }

      /* Полоса 1: 3 независимые колонки (Качество | Масштаб | Частицы) */
      .gfx-controls-row {
        display: grid;
        grid-template-columns: minmax(0, 1.24fr) minmax(0, 1fr) minmax(0, 1fr);
        gap: 8px 12px;
        align-items: end;
        min-width: 0;
      }
      .gfx-ctrl-col {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .gfx-row-label {
        font-size: 11.5px;
        font-weight: 600;
        color: #bfb5aa;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.15;
      }
      .gfx-btn-group {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 5px;
        width: 100%;
        min-width: 0;
      }
      html body #settings-gfx-block .gfx-btn-group .fps-opt-btn {
        width: 100% !important;
        min-width: 0 !important;
        padding: 5px 5px !important;
        min-height: 29px !important;
        font-size: 11.5px !important;
        text-align: center !important;
        white-space: nowrap !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        box-sizing: border-box !important;
      }

      /* Полоса 2: 4 чекбокса в одну ровную строку на всю ширину */
      .gfx-checks-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 7px;
        min-width: 0;
      }
      html body #settings-gfx-block .gfx-check-lbl {
        display: flex !important;
        align-items: center !important;
        gap: 7px !important;
        padding: 5px 9px !important;
        min-height: 30px !important;
        border-radius: 8px !important;
        background: rgba(255, 255, 255, 0.03) !important;
        border: 1px solid rgba(255, 255, 255, 0.09) !important;
        font-size: 12px !important;
        font-weight: 600 !important;
        color: #e4d9ce !important;
        cursor: pointer !important;
        user-select: none !important;
        min-width: 0 !important;
        margin: 0 !important;
        box-sizing: border-box !important;
      }
      .gfx-check-lbl span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        line-height: 1.1;
      }
      .gfx-check-lbl input[type="checkbox"] {
        accent-color: #f5c451;
        width: 15px;
        height: 15px;
        flex-shrink: 0;
        margin: 0;
        cursor: pointer;
      }

      /* === Слайдер синергий в Паузе и Окне предметов (1 строка без скроллбара) === */
      html body #pause-screen #pause-inv-synergies,
      html body #items-modal #items-synergies-bar {
        display: flex !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        overflow: hidden !important;
        gap: 6px !important;
        min-width: 0 !important;
        flex-shrink: 0 !important;
        box-sizing: border-box !important;
      }
      html body #pause-screen #pause-inv-synergies .synergy-bar-lbl,
      html body #items-modal #items-synergies-bar .synergy-bar-lbl {
        flex: 0 0 auto !important;
        white-space: nowrap !important;
      }
      .syn-slider-shell {
        display: flex;
        align-items: center;
        gap: 4px;
        flex: 1 1 auto;
        min-width: 0;
      }
      .syn-slider-viewport {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        position: relative;
        touch-action: pan-y;
        user-select: none;
        padding: 1px 0;
      }
      .syn-slider-viewport.is-draggable {
        cursor: grab;
      }
      .syn-slider-viewport.is-dragging {
        cursor: grabbing;
      }
      .syn-slider-viewport.has-left:not(.has-right) {
        -webkit-mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 100%);
        mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 100%);
      }
      .syn-slider-viewport.has-right:not(.has-left) {
        -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 18px), transparent 100%);
        mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 18px), transparent 100%);
      }
      .syn-slider-viewport.has-left.has-right {
        -webkit-mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 calc(100% - 18px), transparent 100%);
        mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 calc(100% - 18px), transparent 100%);
      }
      .syn-slider-track {
        display: flex;
        flex-wrap: nowrap;
        align-items: center;
        gap: 6px;
        width: max-content;
        will-change: transform;
      }
      html body #pause-screen #pause-inv-synergies .synergy-chip,
      html body #items-modal #items-synergies-bar .synergy-chip {
        flex: 0 0 auto !important;
        white-space: nowrap !important;
        max-width: none !important;
      }
      .syn-nav-btn {
        flex: 0 0 auto;
        width: 22px;
        height: 22px;
        padding: 0;
        border-radius: 6px;
        border: 1px solid rgba(245, 196, 81, 0.32);
        background: rgba(255, 255, 255, 0.05);
        color: #f5c451;
        font-size: 15px;
        font-weight: 800;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        user-select: none;
        transition: background 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
      }
      .syn-nav-btn:hover:not(:disabled) {
        background: rgba(245, 196, 81, 0.18);
        border-color: rgba(245, 196, 81, 0.72);
      }
      .syn-nav-btn:disabled {
        opacity: 0.28;
        cursor: default;
      }
      .syn-nav-btn.hidden {
        display: none !important;
      }
      html body #pause-screen #pause-inv-top,
      html body #pause-screen #pause-inv-skills,
      html body #pause-screen #pause-inv-stats {
        flex-wrap: wrap !important;
        overflow: visible !important;
        flex-shrink: 0 !important;
      }

      /* === Невысокие десктопные/ноутбучные экраны (высота <= 700px) === */
      @media (max-height: 700px) and (min-width: 921px) {
        html body #menu-view-settings .menu-panel-inner,
        html body #controls-screen > div {
          padding: 12px 16px !important;
          gap: 8px !important;
        }
        html body #settings-body {
          gap: 8px !important;
        }
        html body #settings-body #tab-panel-controls #controls-grid {
          gap: 5px 7px !important;
        }
        html body #settings-body #tab-panel-controls .bind-row {
          padding: 4px 8px !important;
          min-height: 28px !important;
        }
      }

      /* === Компактный безскролловый адаптив для телефонов (ландшафт и компактные экраны) === */
      @media (max-width: 920px), (max-height: 540px) {
        html body #controls-screen,
        html body #pause-screen,
        html body #items-modal {
          overflow: hidden !important;
        }
        html body #controls-screen > div {
          max-height: calc(100dvh - 10px) !important;
          overflow: hidden !important;
          display: flex !important;
          flex-direction: column !important;
          padding: 9px 12px !important;
          gap: 7px !important;
          box-sizing: border-box !important;
        }
        html body #menu-view-settings .menu-panel-inner {
          max-height: calc(100dvh - 54px) !important;
          overflow: hidden !important;
          display: flex !important;
          flex-direction: column !important;
          padding: 9px 12px !important;
          gap: 7px !important;
          box-sizing: border-box !important;
        }
        html body #controls-screen h2,
        html body #controls-screen .modal-title,
        html body #menu-view-settings .menu-view-title {
          font-size: 16px !important;
          line-height: 1.15 !important;
          margin: 0 !important;
        }
        html body #menu-view-settings .settings-tabs,
        html body #controls-screen .settings-tabs {
          gap: 5px !important;
        }
        html body #menu-view-settings .settings-tab-btn,
        html body #controls-screen .settings-tab-btn {
          padding: 4px 10px !important;
          font-size: 11.5px !important;
          min-height: 26px !important;
        }
        html body #settings-body {
          flex: 1 1 auto !important;
          gap: 7px !important;
          overflow: hidden !important;
        }
        html body #settings-body #tab-panel-general.gfx-enhanced-panel:not(.hidden),
        html body #settings-body .settings-subpanel:not(.hidden) {
          gap: 7px !important;
          flex: 1 1 auto !important;
          min-height: 0 !important;
          overflow: hidden !important;
        }
        html body #settings-body .gfx-card-perf,
        html body #settings-body .gfx-card-audio {
          padding: 8px 11px !important;
          gap: 6px !important;
          margin: 0 !important;
        }
        html body #settings-gfx-block {
          padding: 8px 11px !important;
          gap: 6px !important;
        }
        .gfx-sec-head {
          font-size: 11.5px !important;
        }
        .gfx-controls-row {
          gap: 5px 8px !important;
        }
        .gfx-row-label {
          font-size: 10.5px !important;
        }
        html body #fps-btn-group .fps-opt-btn,
        html body #settings-gfx-block .gfx-btn-group .fps-opt-btn {
          padding: 3px 5px !important;
          min-height: 25px !important;
          font-size: 11px !important;
        }
        .gfx-checks-grid {
          gap: 6px !important;
        }
        html body #settings-gfx-block .gfx-check-lbl {
          padding: 3px 7px !important;
          min-height: 25px !important;
          font-size: 11px !important;
          gap: 5px !important;
        }
        html body #btn-controls-reset,
        html body #btn-controls-close {
          padding: 5px 14px !important;
          min-height: 29px !important;
          font-size: 12px !important;
        }

        /* Пауза и Окно предметов: компактный слайдер синергий */
        html body #pause-screen #pause-inv-synergies,
        html body #items-modal #items-synergies-bar {
          padding: 3px 6px !important;
          gap: 5px !important;
        }
        html body #pause-screen #pause-inv-synergies .synergy-bar-lbl,
        html body #items-modal #items-synergies-bar .synergy-bar-lbl {
          font-size: 9.5px !important;
        }
        html body #pause-screen #pause-inv-synergies .synergy-chip,
        html body #items-modal #items-synergies-bar .synergy-chip {
          padding: 2px 6px !important;
          font-size: 10px !important;
          gap: 4px !important;
        }
        html body #items-modal #items-synergies-bar .synergy-chip-stat {
          font-size: 9.5px !important;
        }
        .syn-nav-btn {
          width: 20px;
          height: 20px;
          font-size: 13px;
        }
        .syn-slider-track {
          gap: 4px;
        }
        html body #pause-screen #pause-inv-grid,
        html body #items-modal #items-modal-list {
          overflow-y: auto !important;
          overflow-x: hidden !important;
        }
      }

      /* Ультранизкий горизонтальный телефон (высота до 430px — 667x375, 844x390, 640x360) */
      @media (max-height: 430px) {
        html body #controls-screen > div {
          padding: 6px 10px !important;
          gap: 5px !important;
        }
        html body #menu-view-settings .menu-panel-inner {
          max-height: calc(100dvh - 46px) !important;
          padding: 6px 10px !important;
          gap: 5px !important;
        }
        html body #controls-screen h2,
        html body #controls-screen .modal-title,
        html body #menu-view-settings .menu-view-title {
          font-size: 14.5px !important;
        }
        html body #menu-view-settings .settings-tab-btn,
        html body #controls-screen .settings-tab-btn {
          padding: 3px 9px !important;
          font-size: 11px !important;
          min-height: 24px !important;
        }
        html body #settings-body,
        html body #settings-body #tab-panel-general.gfx-enhanced-panel:not(.hidden),
        html body #settings-body .settings-subpanel:not(.hidden) {
          gap: 5px !important;
        }
        html body #settings-body .gfx-card-perf,
        html body #settings-body .gfx-card-audio,
        html body #settings-gfx-block {
          padding: 6px 9px !important;
          gap: 4px !important;
        }
        html body #fps-btn-group .fps-opt-btn,
        html body #settings-gfx-block .gfx-btn-group .fps-opt-btn {
          min-height: 22px !important;
          font-size: 10.5px !important;
          padding: 2px 4px !important;
        }
        html body #settings-gfx-block .gfx-check-lbl {
          min-height: 22px !important;
          font-size: 10.5px !important;
          padding: 2px 6px !important;
        }
        html body #btn-controls-reset,
        html body #btn-controls-close {
          padding: 3px 12px !important;
          min-height: 26px !important;
          font-size: 11px !important;
        }
      }

      /* Узкий вертикальный телефон (портрет <= 560px) */
      @media (max-width: 560px) {
        html body #menu-view-settings .settings-tabs,
        html body #controls-screen .settings-tabs {
          width: 100% !important;
          display: grid !important;
          grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          gap: 4px !important;
        }
        html body.mobile-layout #menu-view-settings .settings-tabs,
        html body.mobile-layout #controls-screen .settings-tabs {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
        html body #menu-view-settings .settings-tab-btn,
        html body #controls-screen .settings-tab-btn {
          width: 100% !important;
          text-align: center !important;
          padding: 5px 4px !important;
          font-size: 11.5px !important;
        }
        .gfx-controls-row {
          grid-template-columns: minmax(0, 1fr) !important;
          gap: 6px !important;
        }
        .gfx-ctrl-col {
          flex-direction: row !important;
          align-items: center !important;
          justify-content: space-between !important;
          gap: 8px !important;
        }
        .gfx-row-label {
          flex: 0 0 auto !important;
          font-size: 11.5px !important;
        }
        .gfx-btn-group {
          width: 58% !important;
          max-width: 196px !important;
          flex-shrink: 0 !important;
        }
        .gfx-checks-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 5px 6px !important;
        }
        html body #items-modal #items-synergies-bar .synergy-chip-stat {
          display: none !important;
        }
      }

      /* Режим уплотнения из fitSettingsModal (только для экстремально низких экранов) */
      html body #settings-body.gfx-ultra-tight,
      html body #settings-body.gfx-ultra-tight #tab-panel-general.gfx-enhanced-panel:not(.hidden),
      html body #settings-body.gfx-ultra-tight .settings-subpanel:not(.hidden) {
        gap: 4px !important;
      }
      html body #settings-body.gfx-ultra-tight .gfx-card-perf,
      html body #settings-body.gfx-ultra-tight .gfx-card-audio,
      html body #settings-body.gfx-ultra-tight #settings-gfx-block {
        padding: 4px 8px !important;
        gap: 3px !important;
      }
      html body #settings-body.gfx-ultra-tight #tab-panel-controls #controls-grid {
        gap: 4px 6px !important;
      }
      html body #settings-body.gfx-ultra-tight #tab-panel-controls .bind-row {
        padding: 2px 6px !important;
        min-height: 24px !important;
        font-size: 11px !important;
      }
      html body #settings-body.gfx-ultra-tight label {
        min-height: 20px !important;
        font-size: 10px !important;
        padding: 1px 6px !important;
      }
      html body #settings-body.gfx-ultra-tight .fps-opt-btn {
        min-height: 20px !important;
        font-size: 10px !important;
        padding: 1px 4px !important;
      }
    `;
    document.head.appendChild(st);
  }

  const block = document.createElement("div");
  block.id = "settings-gfx-block";
  block.innerHTML =
    `<div class="gfx-sec-head">` +
    `<span>Графика и камера</span>` +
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
    `<div class="gfx-ctrl-col">` +
    `<span class="gfx-row-label">Плотность частиц</span>` +
    `<div id="gfx-particles-group" class="gfx-btn-group">` +
    `<button type="button" class="fps-opt-btn" data-particles="35">Мин</button>` +
    `<button type="button" class="fps-opt-btn" data-particles="70">Сред</button>` +
    `<button type="button" class="fps-opt-btn" data-particles="100">Макс</button>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `<div class="gfx-checks-grid">` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-screen-shake" /><span>Тряска экрана</span></label>` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-gfx-shadows" /><span>Тени</span></label>` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-gfx-postfx" /><span>Пост-обработка</span></label>` +
    `<label class="gfx-check-lbl"><input type="checkbox" id="opt-gfx-fog" /><span>Туман бездны</span></label>` +
    `</div>`;

  panel.appendChild(block);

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

  block.querySelectorAll("#gfx-particles-group .fps-opt-btn").forEach((btn) => {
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
  syncFpsPosition();
  const startEl = document.getElementById("start-screen");
  if (startEl) startEl.dataset.activeTab = "play";
  syncMenuHeroCaption(selectedCharId);
  music.play("menu");
  window.game = new Game(selectedCharId);
  syncMenuBodyClass();
  const fsBtn = document.getElementById("btn-fullscreen");
  if (fsBtn && (window.YANDEX_BUILD || !document.fullscreenEnabled)) {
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
    if (!document.fullscreenEnabled) return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

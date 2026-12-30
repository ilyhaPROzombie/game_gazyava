"use strict";

// ====================================================================
// ЗАЩИТА ОТ НАЛОЖЕНИЯ ПРЕДМЕТОВ / СУНДУКОВ / ПЬЕДЕСТАЛОВ В ОДНОМ БЛОКЕ
// ====================================================================
function isLootSpotFree(room, x, y, opts = {}) {
  const padWall = opts.padWall || 34;
  if (
    x < WALL_X + padWall ||
    x > CANVAS_W - WALL_X - padWall ||
    y < WALL_Y + padWall ||
    y > CANVAS_H - WALL_Y - padWall
  ) {
    return false;
  }
  const obsPad = opts.obsPad || 22;
  if (room && room.obstacles) {
    for (let i = 0; i < room.obstacles.length; i++) {
      const o = room.obstacles[i];
      if (!o) continue;
      if (
        (o.kind === "rock" || o.kind === "pit" || o.kind === "barrel" || o.kind === "spikes") &&
        circleRectCollide(x, y, obsPad, o.x, o.y, o.w, o.h)
      ) {
        return false;
      }
    }
  }
  const isBig = !!opts.isBig;
  const ignorePk = opts.ignorePickup || null;
  const ignorePed = opts.ignorePedestal || null;

  if (room && room.pickups) {
    for (let i = 0; i < room.pickups.length; i++) {
      const other = room.pickups[i];
      if (!other || other === ignorePk) continue;
      const otherBig =
        other.kind === "chest_gold" ||
        other.kind === "chest_wood" ||
        other.kind === "usable";
      const minD = opts.minPickupDist || (isBig || otherBig ? 60 : 50);
      const ox = other.popToX !== undefined ? other.popToX : other.x;
      const oy = other.popToY !== undefined ? other.popToY : other.y;
      if (Math.hypot(x - ox, y - oy) < minD) return false;
    }
  }
  if (room && room.pedestals) {
    for (let i = 0; i < room.pedestals.length; i++) {
      const ped = room.pedestals[i];
      if (!ped || ped === ignorePed) continue;
      const minD = opts.minPedDist || 62;
      if (Math.hypot(x - ped.x, y - ped.y) < minD) return false;
    }
  }
  if (room && room.trapdoor && !opts.ignoreTrapdoor) {
    if (Math.hypot(x - room.trapdoor.x, y - room.trapdoor.y) < 66) return false;
  }
  if (room && room.altar && !opts.ignoreAltar) {
    if (Math.hypot(x - room.altar.x, y - room.altar.y) < 74) return false;
  }
  if (room && room.rerollMachine && !opts.ignoreReroll) {
    if (Math.hypot(x - room.rerollMachine.x, y - room.rerollMachine.y) < 64) return false;
  }
  if (room && room.endingPortals) {
    for (let i = 0; i < room.endingPortals.length; i++) {
      const pt = room.endingPortals[i];
      if (pt && Math.hypot(x - pt.x, y - pt.y) < 64) return false;
    }
  }
  return true;
}

function findNonOverlappingLootPos(room, wantX, wantY, opts = {}) {
  let baseX = Number.isFinite(wantX) ? wantX : CANVAS_W / 2;
  let baseY = Number.isFinite(wantY) ? wantY : CANVAS_H / 2;
  if (typeof findSafeDropPos === "function") {
    const safe = findSafeDropPos(room, baseX, baseY, opts.obsPad || 22);
    if (safe) {
      baseX = safe.x;
      baseY = safe.y;
    }
  }
  if (isLootSpotFree(room, baseX, baseY, opts)) {
    return { x: baseX, y: baseY };
  }
  const radii = [54, 76, 102, 130, 162, 198, 236];
  const dirs = 16;
  const seed = Math.abs(Math.round(baseX * 3 + baseY * 7)) % dirs;
  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    for (let k = 0; k < dirs; k++) {
      const a = (((k + seed) % dirs) * Math.PI * 2) / dirs;
      const cx = baseX + Math.cos(a) * r;
      const cy = baseY + Math.sin(a) * r;
      if (isLootSpotFree(room, cx, cy, opts)) {
        return { x: cx, y: cy };
      }
    }
  }
  // Запасной поиск по сетке свободных тайлов комнаты
  for (let row = 1; row < GRID_ROWS - 1; row++) {
    for (let col = 1; col < GRID_COLS - 1; col++) {
      const wp = tileToWorld(col, row);
      if (isLootSpotFree(room, wp.x, wp.y, opts)) {
        return { x: wp.x, y: wp.y };
      }
    }
  }
  return { x: baseX, y: baseY };
}

function separateRoomLoot(room) {
  if (!room) return;
  // Сначала фиксируем пьедесталы (если случайно совпали друг с другом или с люком/алтарём)
  if (Array.isArray(room.pedestals) && room.pedestals.length > 0) {
    for (let i = 0; i < room.pedestals.length; i++) {
      const ped = room.pedestals[i];
      if (!ped) continue;
      if (!isLootSpotFree(room, ped.x, ped.y, { isBig: true, ignorePedestal: ped, minPickupDist: 56, minPedDist: 62 })) {
        const pos = findNonOverlappingLootPos(room, ped.x, ped.y, {
          isBig: true,
          ignorePedestal: ped,
          minPickupDist: 1,
          minPedDist: 64,
        });
        ped.x = pos.x;
        ped.y = pos.y;
      }
    }
  }
  // Затем разводим все пикапы (сундуки, сердца, монеты, руны, бомбы) так, чтобы ни один не стоял в одном блоке с другим
  if (Array.isArray(room.pickups) && room.pickups.length > 0) {
    for (let i = 0; i < room.pickups.length; i++) {
      const pk = room.pickups[i];
      if (!pk || pk._magnetPull || (pk.popDur || 0) > 0) continue;
      const isBig = pk.kind === "chest_gold" || pk.kind === "chest_wood" || pk.kind === "usable";
      if (!isLootSpotFree(room, pk.x, pk.y, { isBig, ignorePickup: pk })) {
        const pos = findNonOverlappingLootPos(room, pk.x, pk.y, { isBig, ignorePickup: pk });
        pk.x = pos.x;
        pk.y = pos.y;
      }
      pk._placedOk = true;
    }
  }
}

// Переопределяем глобальный addSafePickup из world.js, чтобы любой спавн лута гарантированно избегал занятых блоков
window.addSafePickup = function addSafePickup(room, pk) {
  if (!room || !pk) return pk;
  if (!Array.isArray(room.pickups)) room.pickups = [];
  const isBig = pk.kind === "chest_gold" || pk.kind === "chest_wood" || pk.kind === "usable";
  const pos = findNonOverlappingLootPos(room, pk.x, pk.y, { isBig });
  pk.x = pos.x;
  pk.y = pos.y;
  pk._placedOk = true;
  room.pickups.push(pk);
  return pk;
};

// ====================================================================
// 8. ОСНОВНОЙ КЛАСС ИГРЫ (ЛОГИКА 5-Й ВЕРСИИ + BRIMSTONE + СПОСОБНОСТИ)
// ====================================================================
class Game {
  constructor(charId, opts = {}) {
    this.isTutorial = !!opts.isTutorial;
    this.tutorial = null;
    this.netRole = this.isTutorial ? "none" : opts.netRole || "none";
    this.mySlot = opts.mySlot || 0;
    this.remotePlayers = [];
    this.charConfig =
      CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    this.ownedItems = new Set();
    this.itemStacks = {};
    this.floorIndex = 0;
    this.floorModId = null;
    this.activePacts = this.isTutorial
      ? new Set()
      : opts.activePacts instanceof Set
        ? new Set(opts.activePacts)
        : new Set(opts.activePacts || getActivePactSet());
    this.runUnlocks = [];
    this.runRecorded = false;
    this.winRecorded = false;
    this.reviveUsed = false;
    this.inFinalArena = false;
    this.finalEndingId = null;
    this.kills = 0;
    this.secretsFound = 0;
    this.shakeTimer = 0;
    this.shakeMaxDur = 0.2;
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
    this.abilityVfx = [];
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
    this.coopRestartTimer = 0;
    this.coopRestartHolders = 0;
    this.coopRestartTotal = 0;
    if (!window.renderer3d && !window._renderer3dFailed && typeof Renderer3D === "function") {
      try {
        window.renderer3d = new Renderer3D();
      } catch (_) {
        window._renderer3dFailed = true;
      }
    }
    this.renderer3d = window.renderer3d || null;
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
    if (this.isTutorial) {
      this.loadTutorialFloor(opts.tutorialStep || 0);
    } else if (opts.restoreSave) {
      this.restoreFromRunSave(opts.restoreSave, opts.roster || []);
    } else if (this.netRole === "client") {
      this.rooms = new Map();
      this.currentRoomKey = "0,0";
      this.rooms.set("0,0", {
        gx: 0,
        gy: 0,
        type: "start",
        visited: true,
        cleared: true,
        secretFound: true,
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
      });
    } else {
      this.loadFloor(0);
    }
  }

  serializeActorSave(actor, ownedSet, stacksObj) {
    if (!actor) return null;
    return {
      slot: actor.slot || 0,
      charId: actor.charId || this.charConfig.id,
      name: actor.name || this.charConfig.name,
      alive: actor.alive !== false,
      isGhost: !!actor.isGhost,
      x: Math.round(actor.x || CANVAS_W / 2),
      y: Math.round(actor.y || CANVAS_H / 2),
      r: actor.r || 16,
      hp: actor.hp || 0,
      maxHp: actor.maxHp || 0,
      soulHearts: actor.soulHearts || 0,
      damage: actor.damage,
      fireRate: actor.fireRate,
      speed: actor.speed,
      tearSpeed: actor.tearSpeed || 430,
      tearSize: actor.tearSize || 7,
      multiShot: actor.multiShot || 1,
      bouncing: !!actor.bouncing,
      glueRicochet: !!actor.glueRicochet,
      beamBurst: !!actor.beamBurst,
      chargeMult: actor.chargeMult || 1,
      doubleDmgTaken: !!actor.doubleDmgTaken,
      coinDamage: !!actor.coinDamage,
      shortRange: !!actor.shortRange,
      critBonusMult: actor.critBonusMult || 0,
      dudChance: actor.dudChance || 0,
      anchorStance: !!actor.anchorStance,
      shrinkDmgPenalty: !!actor.shrinkDmgPenalty,
      heavyKnockback: !!actor.heavyKnockback,
      manaOvercharge: !!actor.manaOvercharge,
      manaCostMult: actor.manaCostMult || 1,
      leechEnhanced: !!actor.leechEnhanced,
      boomerang: !!actor.boomerang,
      executeThresh: actor.executeThresh || 0,
      flywheel: !!actor.flywheel,
      thornBurstOnHit: !!actor.thornBurstOnHit,
      dynamoBoots: actor.dynamoBoots || 0,
      dynamoCharge: actor.dynamoCharge || 0,
      homing: !!actor.homing,
      piercing: !!actor.piercing,
      flying: !!actor.flying,
      spectral: !!actor.spectral,
      melee: actor.melee ? { ...actor.melee } : null,
      brimstone: actor.brimstone || null,
      critChance: actor.critChance || 0.05,
      lightning: !!actor.lightning,
      desolator: !!actor.desolator,
      skadi: !!actor.skadi,
      aegis: !!actor.aegis,
      evasion: actor.evasion || 0,
      vampire: !!actor.vampire,
      bloodHarvest: !!actor.bloodHarvest,
      mirrorSustain: !!actor.mirrorSustain,
      runeArmor: !!actor.runeArmor,
      runeArmorActive: !!actor.runeArmorActive,
      pyro: !!actor.pyro,
      tarrasque: !!actor.tarrasque,
      soyMilk: !!actor.soyMilk,
      splitShot: !!actor.splitShot,
      explosive: !!actor.explosive,
      poison: !!actor.poison,
      holyMantle: !!actor.holyMantle,
      mantleActive: !!actor.mantleActive,
      orbitals: actor.orbitals || 0,
      bloodOath: !!actor.bloodOath,
      slowShots: !!actor.slowShots,
      magnet: !!actor.magnet,
      growingTears: !!actor.growingTears,
      frostNovaOnHit: !!actor.frostNovaOnHit,
      soulMult: actor.soulMult || 1,
      coinBonus: actor.coinBonus || 0,
      stamina: actor.stamina || 0,
      maxStamina: actor.maxStamina || 100,
      staminaRegen: actor.staminaRegen || 26,
      mana: actor.mana || 0,
      maxMana: actor.maxMana || 100,
      manaRegen: actor.manaRegen || 6.4,
      estus: actor.estus || 0,
      maxEstus: actor.maxEstus || 2,
      coins: actor.coins || 0,
      bombs: actor.bombs || 0,
      souls: actor.souls || 0,
      level: actor.level || 1,
      nextLevelSouls: actor.nextLevelSouls || 180,
      cdMult: actor.cdMult || 1,
      abilities: (actor.abilities || []).map((a) => ({
        id: a.id,
        level: a.level || 0,
      })),
      skillPoints: actor.skillPoints || 0,
      lastUpgradedSlot: actor.lastUpgradedSlot ?? -1,
      usableId: actor.usableItem ? actor.usableItem.id : null,
      ddTimer: Math.max(0, +(actor.ddTimer || 0).toFixed(1)),
      hasteTimer: Math.max(0, +(actor.hasteTimer || 0).toFixed(1)),
      regenTimer: Math.max(0, +(actor.regenTimer || 0).toFixed(1)),
      vampCounter: actor.vampCounter || 0,
      ownedItems: Array.from(ownedSet || []),
      itemStacks: { ...(stacksObj || {}) },
    };
  }

  applyActorSave(actor, data, ownedSet, stacksObj) {
    if (!actor || !data) return;
    const scalarKeys = [
      "alive",
      "isGhost",
      "x",
      "y",
      "r",
      "hp",
      "maxHp",
      "soulHearts",
      "damage",
      "fireRate",
      "speed",
      "tearSpeed",
      "tearSize",
      "multiShot",
      "bouncing",
      "glueRicochet",
      "beamBurst",
      "chargeMult",
      "doubleDmgTaken",
      "coinDamage",
      "shortRange",
      "critBonusMult",
      "dudChance",
      "anchorStance",
      "shrinkDmgPenalty",
      "heavyKnockback",
      "manaOvercharge",
      "manaCostMult",
      "leechEnhanced",
      "boomerang",
      "executeThresh",
      "flywheel",
      "thornBurstOnHit",
      "dynamoBoots",
      "dynamoCharge",
      "homing",
      "piercing",
      "flying",
      "spectral",
      "melee",
      "brimstone",
      "critChance",
      "lightning",
      "desolator",
      "skadi",
      "aegis",
      "evasion",
      "vampire",
      "bloodHarvest",
      "mirrorSustain",
      "runeArmor",
      "runeArmorActive",
      "pyro",
      "tarrasque",
      "soyMilk",
      "splitShot",
      "explosive",
      "poison",
      "holyMantle",
      "mantleActive",
      "orbitals",
      "bloodOath",
      "slowShots",
      "magnet",
      "growingTears",
      "frostNovaOnHit",
      "soulMult",
      "coinBonus",
      "stamina",
      "maxStamina",
      "staminaRegen",
      "mana",
      "maxMana",
      "manaRegen",
      "estus",
      "maxEstus",
      "coins",
      "bombs",
      "souls",
      "level",
      "nextLevelSouls",
      "cdMult",
      "skillPoints",
      "lastUpgradedSlot",
      "ddTimer",
      "hasteTimer",
      "regenTimer",
      "vampCounter",
    ];
    for (const k of scalarKeys) {
      if (data[k] !== undefined) actor[k] = data[k];
    }
    if (Array.isArray(data.abilities) && data.abilities.length > 0) {
      actor.abilities = data.abilities.map((a) => ({
        id: a.id,
        level: a.level || 0,
        cd: 0,
      }));
    }
    actor.usableItem = data.usableId
      ? USABLE_ITEMS_DB.find((u) => u.id === data.usableId) || null
      : null;
    ownedSet.clear();
    for (const k of Object.keys(stacksObj)) delete stacksObj[k];
    for (const id of data.ownedItems || []) {
      if (ITEMS_BY_ID.has(id)) ownedSet.add(id);
    }
    for (const [id, cnt] of Object.entries(data.itemStacks || {})) {
      if (ITEMS_BY_ID.has(id) && Number(cnt) > 0) {
        stacksObj[id] = Number(cnt);
        ownedSet.add(id);
      }
    }
    actor.ownedItems = ownedSet;
    actor.itemStacks = stacksObj;
    actor.synergies = new Set(getActiveSynergies(ownedSet).map((s) => s.id));
    actor.vx = 0;
    actor.vy = 0;
    actor.rollTimer = 0;
    actor.rollCd = 0;
    actor.invuln = 1.0;
    actor.hurtBlink = 0;
    actor.drinkTimer = 0;
    actor.drinkHealed = false;
    actor.castAnim = 0;
    actor.castAbilityId = null;
    actor.animState = null;
    actor.deathFall = 0;
    actor.posHistory = [];
    clampPlayerResources(actor, this.player);
  }

  serializeRunSave(mode = "solo") {
    if (!this.rooms || this.rooms.size === 0) return null;
    const activeRm = this.currentRoom;
    if (activeRm) activeRm.bombs = this.bombs;
    const roomsArr = [];
    for (const [k, rm] of this.rooms.entries()) {
      roomsArr.push([
        k,
        {
          gx: rm.gx,
          gy: rm.gy,
          type: rm.type,
          visited: !!rm.visited,
          cleared: !!rm.cleared,
          secretFound: !!rm.secretFound,
          shopPedestalSold: !!rm.shopPedestalSold,
          shopUsableSold: Array.isArray(rm.shopUsableSold)
            ? [!!rm.shopUsableSold[0], !!rm.shopUsableSold[1]]
            : [false, false],
          shopHeartSold: !!rm.shopHeartSold,
          shopBombSold: !!rm.shopBombSold,
          cryptWavesLeft: rm.cryptWavesLeft || 0,
          doors: rm.doors,
          obstacles: (rm.obstacles || []).map((o) => ({
            kind: o.kind,
            x: o.x,
            y: o.y,
            w: o.w,
            h: o.h,
            ...(o.hp !== undefined ? { hp: o.hp } : {}),
          })),
          pedestals: (rm.pedestals || []).map((ped) => ({
            x: ped.x,
            y: ped.y,
            itemId: ped.item ? ped.item.id : null,
            price: ped.price || 0,
            bloodCost: ped.bloodCost || 0,
            exclusiveGroup: ped.exclusiveGroup || null,
            taken: !!ped.taken,
          })),
          pickups: (rm.pickups || []).map((pk) => ({
            kind: pk.kind,
            x: pk.popToX !== undefined ? pk.popToX : pk.x,
            y: pk.popToY !== undefined ? pk.popToY : pk.y,
            price: pk.price || 0,
            usableId: pk.usable ? pk.usable.id : null,
            ...(pk.shopSlotIdx !== undefined ? { shopSlotIdx: pk.shopSlotIdx } : {}),
            ...(pk.opened ? { opened: true } : {}),
          })),
          decals: (rm.decals || []).slice(-32),
          bombs: (rm.bombs || []).map((b) => ({
            x: Math.round(b.x),
            y: Math.round(b.y),
            fuse: +Math.max(0.1, Number(b.fuse) || 0.8).toFixed(2),
            armTimer: +Math.max(0, Number(b.armTimer) || 0).toFixed(2),
            ownerSlot: b.ownerSlot || 0,
          })),
          trapdoor: rm.trapdoor
            ? {
                x: rm.trapdoor.x,
                y: rm.trapdoor.y,
                closed: !!rm.trapdoor.closed,
                openAnim: rm.trapdoor.closed ? 0 : 1,
                readyTimer: 0.6,
              }
            : null,
          endingPortals: (rm.endingPortals || []).map((pt) => ({
            endingId: pt.endingId,
            x: pt.x,
            y: pt.y,
            readyTimer: 0.6,
          })),
          rerollMachine: rm.rerollMachine ? { ...rm.rerollMachine } : null,
          altar: rm.altar
            ? {
                ...rm.altar,
                holdTimer: 0,
                options: rm.altar.options
                  ? rm.altar.options.map((o) => ({ ...o }))
                  : undefined,
              }
            : null,
          enemies: (rm.enemies || []).filter((e) => e && !e._isBossConstruct && !(typeof e.kind === "string" && e.kind.startsWith("boss_"))).map((e) => ({
            kind: e.kind,
            x: Math.round(e.x),
            y: Math.round(e.y),
            hp: Math.max(1, Math.round(e.hp)),
            maxHp: Math.max(1, Math.round(e.maxHp)),
            champion: e.champion || null,
            isBoss: !!e.isBoss,
            isFinalBoss: !!e.isFinalBoss,
            endingId: e.endingId || null,
            bossStyle: e.bossStyle || null,
            floorTier: e.floorTier || 0,
            phase2: !!e.phase2,
            armorBroken: !!e.armorBroken,
          })),
        },
      ]);
    }

    const activeRemotes = (this.remotePlayers || []).filter(
      (rp) => rp && (rp.alive !== false || rp.disconnected),
    );
    let totalItems = getTotalItemStacks(this.itemStacks, this.ownedItems);
    for (const rp of activeRemotes) {
      totalItems += getTotalItemStacks(rp.itemStacks, rp.ownedItems);
    }

    return {
      v: 1,
      mode,
      savedAt: Date.now(),
      charId: this.charConfig.id,
      floorIndex: this.floorIndex,
      floorModId: this.floorModId || null,
      floorTitle: this.getFloorTitle(),
      inFinalArena: !!this.inFinalArena,
      finalEndingId: this.finalEndingId || null,
      activePacts: Array.from(this.activePacts || []),
      currentRoomKey: this.currentRoomKey,
      kills: this.kills || 0,
      secretsFound: this.secretsFound || 0,
      reviveUsed: !!this.reviveUsed,
      runUnlocks: (this.runUnlocks || []).slice(),
      itemsCount: totalItems,
      player: this.serializeActorSave(
        this.player,
        this.ownedItems,
        this.itemStacks,
      ),
      remotePlayers: activeRemotes.map((rp) => {
        if (rp.disconnected && rp._preDisconnectState) {
          const snapActor = {
            ...rp,
            hp: rp._preDisconnectState.hp,
            soulHearts: rp._preDisconnectState.soulHearts,
            isGhost: rp._preDisconnectState.isGhost,
            alive: rp._preDisconnectState.alive,
          };
          return this.serializeActorSave(snapActor, rp.ownedItems, rp.itemStacks);
        }
        return this.serializeActorSave(rp, rp.ownedItems, rp.itemStacks);
      }),
      rooms: roomsArr,
    };
  }

  restoreFromRunSave(save, roster = []) {
    this.floorIndex = save.floorIndex || 0;
    this.floorModId = save.floorModId || null;
    this.inFinalArena = !!save.inFinalArena;
    this.finalEndingId = save.finalEndingId || null;
    this.activePacts = new Set(save.activePacts || []);
    this.kills = save.kills || 0;
    this.secretsFound = save.secretsFound || 0;
    this.reviveUsed = !!save.reviveUsed;
    this.runUnlocks = Array.isArray(save.runUnlocks)
      ? save.runUnlocks.slice()
      : [];

    this.applyActorSave(
      this.player,
      save.player,
      this.ownedItems,
      this.itemStacks,
    );

    // Восстанавливаем удалённых игроков в коопе по слотам
    if (this.netRole === "host") {
      const savedRemotes = save.remotePlayers || [];
      const rebuilt = [];
      for (const r of roster || []) {
        if (r.slot <= 0) continue;
        const savedRp = savedRemotes.find((sr) => sr.slot === r.slot);
        const charId = savedRp ? savedRp.charId : r.charId;
        const rp = this.createRemotePlayer(r.slot, charId);
        if (savedRp) {
          this.applyActorSave(rp, savedRp, rp.ownedItems, rp.itemStacks);
        } else {
          // Новый участник, присоединившийся к сохранённому коопу: подтягиваем уровень отряда
          const lvlDiff = Math.max(0, (this.player.level || 1) - 1);
          rp.skillPoints = Math.min(14, lvlDiff);
          rp.x = clamp(this.player.x + (r.slot % 2 ? 36 : -36), WALL_X + 26, CANVAS_W - WALL_X - 26);
          rp.y = clamp(this.player.y, WALL_Y + 26, CANVAS_H - WALL_Y - 26);
        }
        rp.alive = true;
        rebuilt.push(rp);
      }
      this.remotePlayers = rebuilt;
    }

    // Восстанавливаем карту этажа и все комнаты
    this.rooms = new Map();
    const playerCount = this.getAllPlayers().length;
    const coopMult = 1 + (playerCount - 1) * 0.45;
    const eOpts = { pacts: this.activePacts, modId: this.floorModId };
    let totalItems = this.ownedItems.size;
    for (const rp of this.remotePlayers) {
      totalItems += rp.ownedItems ? rp.ownedItems.size : 0;
    }

    for (const [k, rmData] of save.rooms || []) {
      const room = {
        gx: rmData.gx,
        gy: rmData.gy,
        type: rmData.type,
        visited: !!rmData.visited,
        cleared: !!rmData.cleared,
        secretFound: rmData.secretFound !== false,
        shopPedestalSold: !!rmData.shopPedestalSold,
        shopUsableSold: Array.isArray(rmData.shopUsableSold)
          ? [!!rmData.shopUsableSold[0], !!rmData.shopUsableSold[1]]
          : [false, false],
        shopHeartSold: !!rmData.shopHeartSold,
        shopBombSold: !!rmData.shopBombSold,
        cryptWavesLeft: rmData.cryptWavesLeft || 0,
        doors: rmData.doors || { N: null, S: null, E: null, W: null },
        obstacles: (rmData.obstacles || []).map((o) => ({ ...o })),
        pedestals: (rmData.pedestals || [])
          .map((ped) => {
            const item = ped.itemId ? ITEMS_BY_ID.get(ped.itemId) : null;
            if (!item && !ped.taken) return null;
            return {
              x: ped.x,
              y: ped.y,
              item: item || ITEMS_DB[0],
              price: ped.price || 0,
              bloodCost: ped.bloodCost || 0,
              exclusiveGroup: ped.exclusiveGroup || null,
              taken: !!ped.taken,
            };
          })
          .filter(Boolean),
        pickups: (rmData.pickups || []).map((pk) => ({
          kind: pk.kind,
          x: pk.x,
          y: pk.y,
          price: pk.price || 0,
          ...(pk.shopSlotIdx !== undefined ? { shopSlotIdx: pk.shopSlotIdx } : {}),
          ...(pk.opened ? { opened: true, openAnim: 1, openGlow: 0 } : {}),
          ...(pk.usableId
            ? { usable: USABLE_ITEMS_DB.find((u) => u.id === pk.usableId) || null }
            : {}),
        })),
        decals: (rmData.decals || []).map((d) => ({ ...d })),
        bombs: (rmData.bombs || []).map((b) => ({
          x: Number(b.x) || CANVAS_W / 2,
          y: Number(b.y) || CANVAS_H / 2,
          fuse: Math.max(0.35, Number(b.fuse) || 0.8),
          armTimer: Math.max(0, Number(b.armTimer) || 0),
          ownerSlot: b.ownerSlot || 0,
        })),
        trapdoor: rmData.trapdoor ? { ...rmData.trapdoor, readyTimer: 0.7 } : null,
        endingPortals: (rmData.endingPortals || []).map((pt) => ({
          ...pt,
          readyTimer: 0.7,
        })),
        rerollMachine: rmData.rerollMachine ? { ...rmData.rerollMachine } : null,
        altar: rmData.altar
          ? {
              ...rmData.altar,
              holdTimer: 0,
              options: rmData.altar.options
                ? rmData.altar.options.map((o) => ({ ...o }))
                : undefined,
            }
          : null,
        enemies: [],
      };

      for (const se of rmData.enemies || []) {
        if (!se || (typeof se.kind === "string" && se.kind.startsWith("boss_"))) continue;
        let ent;
        if (se.isFinalBoss) {
          ent = createFinalBoss(
            se.endingId || this.finalEndingId || "mother",
            this.floorIndex,
            totalItems,
            coopMult,
            this.activePacts,
            this.floorModId,
          );
        } else if (se.isBoss) {
          ent = createBoss(this.floorIndex, totalItems, coopMult, this.activePacts, this.floorModId);
        } else {
          ent = createEnemy(
            se.kind || "gaper",
            se.x,
            se.y,
            this.floorIndex,
            coopMult,
            false,
            eOpts,
          );
          if (se.champion) {
            ent.champion = se.champion;
            if (se.champion === "crimson") {
              ent.r = Math.round(ent.r * 1.15);
              ent.souls = Math.round(ent.souls * 1.6);
              ent.name = `${ent.name} [Алый]`;
            } else if (se.champion === "swift") {
              ent.speed *= 1.32;
              ent.cdRate = (ent.cdRate || 1) * 1.35;
              ent.souls = Math.round(ent.souls * 1.5);
              ent.name = `${ent.name} [Быстрый]`;
            } else if (se.champion === "armored") {
              ent.souls = Math.round(ent.souls * 1.7);
              ent.name = `${ent.name} [Броня]`;
            }
          }
        }
        ent.x = se.x;
        ent.y = se.y;
        ent.maxHp = se.maxHp || ent.maxHp;
        ent.hp = clamp(se.hp || ent.maxHp, 1, ent.maxHp);
        ent.phase2 = !!se.phase2;
        ent.armorBroken = !!se.armorBroken;
        room.enemies.push(ent);
      }
      separateRoomLoot(room);
      this.rooms.set(k, room);
    }

    this.currentRoomKey = this.rooms.has(save.currentRoomKey)
      ? save.currentRoomKey
      : Array.from(this.rooms.keys())[0];

    const curRoom = this.currentRoom;
    if (curRoom) {
      for (const pl of this.getAllPlayers()) {
        if (!pl) continue;
        pl.x = clamp(pl.x, WALL_X + pl.r + 4, CANVAS_W - WALL_X - pl.r - 4);
        pl.y = clamp(pl.y, WALL_Y + pl.r + 4, CANVAS_H - WALL_Y - pl.r - 4);
        if (!pl.flying) {
          if (typeof findSafeDropPos === "function") {
            const safePl = findSafeDropPos(curRoom, pl.x, pl.y, pl.r);
            if (safePl) {
              pl.x = safePl.x;
              pl.y = safePl.y;
            }
          }
          pushOutOfObstacles(pl, curRoom);
        }
      }
    }

    this.tears = [];
    this.beams = [];
    this.enemyShots = [];
    if (curRoom && !Array.isArray(curRoom.bombs)) curRoom.bombs = [];
    this.bombs = curRoom ? curRoom.bombs : [];
    this.shockwaves = [];
    this.abilityVfx = [];
    this.hazards = [];
    this.dyingEnemies = [];
    if (this._flowCache) this._flowCache.clear();
    this.roomTransition = 0.25;
    this.roomGraceTimer = curRoom && curRoom.enemies.length > 0 ? 0.85 : 0;
    this.timeFreezeTimer = 0;
    this.roomDamageTaken = false;

    if (typeof music !== "undefined" && music && gameState !== STATE.MENU) {
      music.play(
        this.inFinalArena
          ? "final"
          : `floor_${this.floorIndex % FLOOR_THEMES.length}`,
      );
    }
    this.showBanner(
      "ЗАБЕГ ПРОДОЛЖЕН",
      `${this.getFloorTitle()} • Ур. ${this.player.level}`,
      "#80ed99",
      this.netRole === "host",
    );
    this.updateHUD();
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
      bouncing: !!c.bouncing,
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
      heavyKnockback: !!c.heavyKnockback,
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
      piercing: !!c.piercing,
      isGhost: false,
      flying: c.flying,
      spectral: !!c.spectral,
      melee: c.melee ? { ...c.melee } : null,
      brimstone: c.brimstone || null,
      brimCharge: 0,
      brimCharging: false,
      brimDirX: 0,
      brimDirY: 1,
      critChance: c.critChance ?? 0.05,
      lightning: false,
      desolator: false,
      skadi: !!c.skadi,
      aegis: false,
      evasion: c.evasion || 0,
      vampire: !!c.vampire,
      bloodHarvest: !!c.bloodHarvest,
      mirrorSustain: !!c.mirrorSustain,
      runeArmor: !!c.runeArmor,
      runeArmorActive: !!c.runeArmor,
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
      staminaRegen: c.melee ? 22 : 14,
      staminaRegenDelay: 0,
      mana: c.mana,
      maxMana: c.mana,
      manaRegen: c.melee ? 4.6 : 3.6,
      manaRegenDelay: 0,
      estus: c.estus,
      maxEstus: c.estus,
      coins: c.coins,
      bombs: c.bombs,
      souls: 0,
      level: 1,
      nextLevelSouls: 180,
      cdMult: c.cdMult || 1,
      abilities: startSlots,
      skillPoints: 0,
      lastUpgradedSlot: startSlots.findIndex((s) => s.level > 0),
      usableItem: null,
      shootCd: 0,
      shootAnim: 0,
      shootMaxAnim: 0.24,
      shootHand: 1,
      shootStance: 0,
      attackCombo: 0,
      attackComboTimer: 0,
      attackCounter: 0,
      attackFaceX: 0,
      attackFaceY: 1,
      brimFireTimer: 0,
      brimFireMax: 0.48,
      castAnim: 0,
      castMaxAnim: 0.48,
      castAbilityId: null,
      invuln: 0,
      hurtBlink: 0,
      hurtAnim: 0,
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
      slowTimer: 0,
      burnTimer: 0,
      poisonTimer: 0,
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
      bouncing: !!c.bouncing,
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
      heavyKnockback: !!c.heavyKnockback,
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
      piercing: !!c.piercing,
      critChance: c.critChance ?? 0.05,
      lightning: false,
      desolator: false,
      skadi: !!c.skadi,
      vampire: !!c.vampire,
      bloodHarvest: !!c.bloodHarvest,
      mirrorSustain: !!c.mirrorSustain,
      runeArmor: !!c.runeArmor,
      runeArmorActive: !!c.runeArmor,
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
      evasion: c.evasion || 0,
      stamina: c.stamina,
      maxStamina: c.stamina,
      staminaRegen: c.melee ? 22 : 14,
      staminaRegenDelay: 0,
      mana: c.mana,
      maxMana: c.mana,
      manaRegen: c.melee ? 4.6 : 3.6,
      manaRegenDelay: 0,
      estus: c.estus,
      maxEstus: c.estus,
      bombs: 0,
      cdMult: c.cdMult || 1,
      abilities: startSlots,
      skillPoints: 0,
      lastUpgradedSlot: startSlots.findIndex((s) => s.level > 0),
      usableItem: null,
      isGhost: false,
      flying: !!c.flying,
      spectral: !!c.spectral,
      melee: c.melee ? { ...c.melee } : null,
      brimstone: c.brimstone || null,
      brimCharge: 0,
      brimCharging: false,
      brimDirX: 0,
      brimDirY: 1,
      shootCd: 0,
      shootAnim: 0,
      shootMaxAnim: 0.24,
      shootHand: 1,
      shootStance: 0,
      attackCombo: 0,
      attackComboTimer: 0,
      attackCounter: 0,
      attackFaceX: 0,
      attackFaceY: 1,
      brimFireTimer: 0,
      brimFireMax: 0.48,
      castAnim: 0,
      castMaxAnim: 0.48,
      castAbilityId: null,
      invuln: 0,
      hurtBlink: 0,
      hurtAnim: 0,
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
      slowTimer: 0,
      burnTimer: 0,
      poisonTimer: 0,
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

  getEnemyTarget(e, dt = 0) {
    const living = this.getLivingPlayers();
    if (living.length === 0) return this.player;
    if (living.length === 1) {
      e.focusSlot = living[0].slot;
      return living[0];
    }

    e.retargetTimer = (e.retargetTimer || 0) - dt;
    let current = living.find((pl) => pl.slot === e.focusSlot) || null;
    if (!current || e.retargetTimer <= 0) {
      e.retargetTimer = randRange(2.6, 4.8);
      const sorted = living
        .slice()
        .sort(
          (a, b) =>
            Math.hypot(a.x - e.x, a.y - e.y) -
            Math.hypot(b.x - e.x, b.y - e.y),
        );
      // В коопе мобы распределяют внимание между хостом и гостями, а не липнут к одному игроку
      if (Math.random() < 0.55) {
        current = sorted[0];
      } else {
        current = sorted[randInt(0, sorted.length - 1)];
      }
      e.focusSlot = current.slot;
    }
    return current;
  }

  isPointBlockedForEnemy(room, x, y, r, flying = false) {
    if (
      x < WALL_X + r + 8 ||
      x > CANVAS_W - WALL_X - r - 8 ||
      y < WALL_Y + r + 8 ||
      y > CANVAS_H - WALL_Y - r - 8
    ) {
      return true;
    }
    if (flying || !room || !room.obstacles) return false;
    for (const o of room.obstacles) {
      if (
        (o.kind === "rock" ||
          o.kind === "pit" ||
          o.kind === "barrel" ||
          o.kind === "spikes") &&
        circleRectCollide(x, y, r + 3, o.x, o.y, o.w, o.h)
      ) {
        return true;
      }
    }
    return false;
  }

  pickFreeRoomPoint(room, r, flying = false, filterFn = null) {
    const reachGrid = !flying ? computeReachableTiles(room) : null;
    let fallback = null;
    for (let tries = 0; tries < 36; tries++) {
      const c = randInt(1, GRID_COLS - 2);
      const row = randInt(1, GRID_ROWS - 2);
      if (reachGrid && !reachGrid[row][c]) continue;
      const wp = tileToWorld(c, row);
      const px = wp.x + randRange(-TILE_W * 0.22, TILE_W * 0.22);
      const py = wp.y + randRange(-TILE_H * 0.22, TILE_H * 0.22);
      if (this.isPointBlockedForEnemy(room, px, py, r, flying)) continue;
      if (reachGrid && !isTileReachableForGround(room, px, py, reachGrid)) continue;
      if (!fallback) fallback = { x: px, y: py };
      if (!filterFn || filterFn(px, py)) return { x: px, y: py };
    }
    if (fallback) return fallback;
    if (reachGrid) {
      for (let row = 1; row < GRID_ROWS - 1; row++) {
        for (let c = 1; c < GRID_COLS - 1; c++) {
          if (reachGrid[row][c]) return tileToWorld(c, row);
        }
      }
    }
    return { x: CANVAS_W / 2, y: CANVAS_H / 2 };
  }

  pickClearDirection(room, e, candidates) {
    const valid = [];
    for (const [dx, dy] of candidates) {
      const dLen = Math.hypot(dx, dy) || 1;
      const nx = dx / dLen;
      const ny = dy / dLen;
      if (
        !this.isPointBlockedForEnemy(room, e.x + nx * 28, e.y + ny * 28, e.r, e.flying) &&
        !this.isPointBlockedForEnemy(room, e.x + nx * 58, e.y + ny * 58, e.r, e.flying)
      ) {
        valid.push({ x: nx, y: ny });
      }
    }
    if (valid.length > 0) return valid[randInt(0, valid.length - 1)];
    for (const [dx, dy] of candidates) {
      const dLen = Math.hypot(dx, dy) || 1;
      const nx = dx / dLen;
      const ny = dy / dLen;
      if (!this.isPointBlockedForEnemy(room, e.x + nx * 24, e.y + ny * 24, e.r, e.flying)) {
        return { x: nx, y: ny };
      }
    }
    return { x: 0, y: 0 };
  }

  // Универсальный расчёт движения для стреляющих наземных мобов:
  // исключает вибрацию на границе видимости (canShoot / !canShoot), мёртвые зоны скорости и упирание спиной в стены!
  computeRangedMove(room, e, smart, dist, canShoot, opts) {
    const minDist = opts.minDist ?? 145;
    const maxDist = opts.maxDist ?? 275;
    const strafeWeight = opts.strafe ?? 0.8;
    const backWeight = opts.back ?? 0.72;
    const chaseMult = opts.chaseMult ?? 1.15;
    const allowBack = opts.allowBack !== false;

    // 1. Нет чистой линии огня -> уверенно идём по полю путей (smart), огибая камни и ямы
    if (!canShoot) {
      return { x: smart.x, y: smart.y, mult: chaseMult };
    }

    const dir = e.strafeDir || 1;
    const perpX = -smart.y * dir;
    const perpY = smart.x * dir;
    const perpBlocked = this.isPointBlockedForEnemy(room, e.x + perpX * 32, e.y + perpY * 32, e.r, e.flying);
    const oppBlocked = this.isPointBlockedForEnemy(room, e.x - perpX * 32, e.y - perpY * 32, e.r, e.flying);
    let sx = perpX;
    let sy = perpY;
    if (perpBlocked && !oppBlocked) {
      e.strafeDir = -dir;
      sx = -perpX;
      sy = -perpY;
    }

    // 2. Прострел есть, но тело ещё за углом камня (!smart.direct):
    // НИКОГДА не инвертируем smart (иначе моб вернётся за угол и начнёт вибрировать на месте!)
    if (!smart.direct) {
      if (dist > maxDist) {
        return { x: smart.x, y: smart.y, mult: 1.05 };
      }
      // Плавно довыходим из-за угла по smart + живой стрейф в свободную сторону
      let mx = smart.x * 0.58 + (!perpBlocked || !oppBlocked ? sx * 0.82 : 0);
      let my = smart.y * 0.58 + (!perpBlocked || !oppBlocked ? sy * 0.82 : 0);
      const mLen = Math.hypot(mx, my);
      if (mLen < 0.15) {
        return { x: smart.x, y: smart.y, mult: 1.0 };
      }
      return { x: mx / mLen, y: my / mLen, mult: 1.0 };
    }

    // 3. Полностью открытое пространство (canShoot && smart.direct): держим дистанцию + стрейф без упирания в стены
    let pull = 0;
    if (dist > maxDist) {
      pull = 0.72;
    } else if (allowBack && dist < minDist) {
      const backBlocked = this.isPointBlockedForEnemy(room, e.x - smart.x * 34, e.y - smart.y * 34, e.r, e.flying);
      pull = backBlocked ? 0.12 : -backWeight;
    } else {
      pull = 0.12;
    }
    const useStrafe = !perpBlocked || !oppBlocked ? strafeWeight : 0;
    let mx = smart.x * pull + sx * useStrafe;
    let my = smart.y * pull + sy * useStrafe;
    const mLen = Math.hypot(mx, my);
    if (mLen < 0.15) {
      const alt = this.pickClearDirection(room, e, [
        [sx, sy],
        [-sx, -sy],
        [smart.x, smart.y],
        [-smart.x, -smart.y],
      ]);
      if (alt.x !== 0 || alt.y !== 0) return { x: alt.x, y: alt.y, mult: 0.95 };
      return { x: smart.x, y: smart.y, mult: 0.95 };
    }
    return { x: mx / mLen, y: my / mLen, mult: pull < 0 ? 1.05 : 1.0 };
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
      if ((rp.attackComboTimer || 0) > 0) {
        rp.attackComboTimer = Math.max(0, rp.attackComboTimer - dt);
        if (rp.attackComboTimer <= 0) rp.attackCombo = 0;
      }
      if (rp.brimFireTimer > 0) rp.brimFireTimer = Math.max(0, rp.brimFireTimer - dt);
      if (rp.castAnim > 0) rp.castAnim = Math.max(0, rp.castAnim - dt);
      if (rp.invuln > 0) rp.invuln = Math.max(0, rp.invuln - dt);
      if (rp.hurtBlink > 0) rp.hurtBlink = Math.max(0, rp.hurtBlink - dt);
      if (rp.hurtAnim > 0) rp.hurtAnim = Math.max(0, rp.hurtAnim - dt);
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
      if ((rp.slowTimer || 0) > 0) rp.slowTimer = Math.max(0, rp.slowTimer - dt);
      if ((rp.burnTimer || 0) > 0) {
        rp.burnTimer = Math.max(0, rp.burnTimer - dt);
        if (rp.bkbTimer <= 0) rp.stamina = Math.max(0, rp.stamina - 14 * dt);
        if (Math.random() < dt * 8) this.spawnParticles(rp.x, rp.y, "#ff7b00", 1, 45);
      }
      if ((rp.poisonTimer || 0) > 0) {
        rp.poisonTimer = Math.max(0, rp.poisonTimer - dt);
        if (Math.random() < dt * 7) this.spawnParticles(rp.x, rp.y, "#70e000", 1, 40);
      }
      if (rp.regenTimer > 0) {
        rp.regenTimer -= dt;
        rp.mana = Math.min(rp.maxMana, rp.mana + 20 * dt);
        rp.stamina = Math.min(rp.maxStamina, rp.stamina + 30 * dt);
      }
      const rpRegenMult = (rp.poisonTimer || 0) > 0 && rp.bkbTimer <= 0 ? 0.5 : 1;
      if ((rp.staminaRegenDelay || 0) > 0) {
        rp.staminaRegenDelay = Math.max(0, rp.staminaRegenDelay - dt);
      } else {
        rp.stamina = Math.min(
          rp.maxStamina,
          rp.stamina + rp.staminaRegen * rpRegenMult * dt,
        );
      }
      if ((rp.manaRegenDelay || 0) > 0) {
        rp.manaRegenDelay = Math.max(0, rp.manaRegenDelay - dt);
      } else {
        rp.mana = Math.min(rp.maxMana, rp.mana + rp.manaRegen * rpRegenMult * dt);
      }

      const rpDrinking = this.tickDrinkFor(rp, dt);
      const wantRoll = inp.roll;
      if (inp.roll) inp.roll = false;
      const rpRollCost = rp.melee ? 20 : 26;
      if (
        !rp.isGhost &&
        !rpDrinking &&
        wantRoll &&
        rp.rollTimer <= 0 &&
        rp.rollCd <= 0 &&
        rp.stamina >= rpRollCost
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
        rp.stamina = Math.max(0, rp.stamina - rpRollCost);
        rp.staminaRegenDelay = rp.melee ? 0.35 : 0.65;
        if ((rp.burnTimer || 0) > 0) {
          rp.burnTimer = 0;
          this.addFloatText(rp.x, rp.y - 26, "ОГОНЬ ПОТУШЕН!", "#90e0ef");
        }
        sfx.roll();
        this.spawnParticles(rp.x, rp.y, "#d8c3a5", 8, 90);
        if (rp.synergies && rp.synergies.has("thorn_juggernaut")) {
          this.spawnThornRing(rp, 6, 1.0);
        }
      }

      rp._moveInX = rpDrinking ? 0 : (rp.rollTimer > 0 ? rp.rollDx : (inp.mx || 0));
      rp._moveInY = rpDrinking ? 0 : (rp.rollTimer > 0 ? rp.rollDy : (inp.my || 0));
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
          ((rp.slowTimer || 0) > 0 && rp.bkbTimer <= 0 ? 0.76 : 1) *
          comboSpdR;
        if (mlen > 0) {
          rp.vx +=
            ((inp.mx / mlen) * rp.speed * haste - rp.vx) *
            Math.min(1, dt * 13);
          rp.vy +=
            ((inp.my / mlen) * rp.speed * haste - rp.vy) *
            Math.min(1, dt * 13);
          const rpAtkLocked =
            (rp.brimFireTimer || 0) > 0 ||
            rp.brimCharging ||
            (rp.shootAnim || 0) > 0 ||
            (rp.castAnim || 0) > 0;
          if (!rpAtkLocked) {
            rp.faceX = inp.mx / mlen;
            rp.faceY = inp.my / mlen;
          }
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

      const rpAiming = !rpDrinking && rp.rollTimer <= 0 && (inp.sx !== 0 || inp.sy !== 0 || rp.brimCharging || (rp.brimFireTimer || 0) > 0 || (rp.shootAnim || 0) > 0.02);
      rp.shootStance = rpAiming
        ? Math.min(1, (rp.shootStance || 0) + dt * 11)
        : Math.max(0, (rp.shootStance || 0) - dt * 3.4);

      if (rpDrinking || rp.rollTimer > 0) {
        // Во время выпивания или кувырка союзник не стреляет
      } else if (rp.isGhost) {
        if ((inp.sx !== 0 || inp.sy !== 0) && rp.shootCd <= 0) {
          const slen = Math.hypot(inp.sx, inp.sy);
          const dx = inp.sx / slen,
            dy = inp.sy / slen;
          rp.faceX = dx;
          rp.faceY = dy;
          rp.attackFaceX = dx;
          rp.attackFaceY = dy;
          rp.shootCd = 0.42;
          rp.shootMaxAnim = 0.24;
          rp.shootAnim = 0.24;
          rp.shootHand = -(rp.shootHand || 1);
          if (rp.melee) {
            rp.attackCombo = (rp.attackComboTimer || 0) > 0 ? ((rp.attackCombo || 0) + 1) % 3 : 0;
            rp.attackComboTimer = 0.92;
            this.performMeleeAttack(rp, dx, dy, room, false);
          } else {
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
        }
      } else if (rp.brimstone && !rp.melee) {
        const cTierRb = this.getComboTier();
        const comboFrRb = cTierRb === 3 ? 1.26 : cTierRb === 2 ? 1.18 : cTierRb === 1 ? 1.1 : 1;
        const anchorFrRb = rp.anchorStance && Math.hypot(rp.vx, rp.vy) < 18 ? 1.35 : 1;
        const flyFrRb = rp.flywheel ? 1 + (rp.flywheelSpin || 0) * 0.65 : 1;
        const burnFrRb = (rp.burnTimer || 0) > 0 && rp.bkbTimer <= 0 ? 0.85 : 1;
        const effFrRb = rp.fireRate * comboFrRb * anchorFrRb * flyFrRb * burnFrRb;
        const chargeTime =
          Math.max(
            0.24,
            ((rp.brimstone === "volt" ? 0.46 : rp.brimstone === "short" ? 0.52 : 0.68) * (rp.chargeMult || 1)) / (effFrRb / 2.6),
          ) * (rp.hasteTimer > 0 ? 0.8 : 1);
        if (inp.sx !== 0 || inp.sy !== 0) {
          const slen = Math.hypot(inp.sx, inp.sy);
          rp.brimDirX = inp.sx / slen;
          rp.brimDirY = inp.sy / slen;
          if ((rp.brimFireTimer || 0) <= 0) {
            rp.faceX = rp.brimDirX;
            rp.faceY = rp.brimDirY;
          }
          rp.brimCharging = true;
          rp.brimCharge = Math.min(1, rp.brimCharge + dt / chargeTime);
        } else if (rp.brimCharging) {
          if (rp.brimCharge >= 0.88) {
            const baseAngle = Math.atan2(rp.brimDirY, rp.brimDirX);
            const angles = getShotAngles(rp.multiShot);
            const isFull = rp.brimstone === "full";
            const isVolt = rp.brimstone === "volt";
            const isVoltHero = isVolt || getActorCharId(rp, this) === "volt_smith";
            const sizeMult =
              (rp.synergies && rp.synergies.has("ash_titan") ? 1.4 : 1) *
              (1 + Math.max(0, (rp.tearSize || 7) - 7) * 0.045);
            const shortR = rp.shortRange && !(rp.synergies && rp.synergies.has("prism_volley"));
            const maxLen = Math.round((isFull ? 1100 : isVolt ? 340 : 220) * (shortR ? 0.52 : 1));
            const bDur = (isFull ? 0.56 : isVolt ? 0.38 : 0.44) * (rp.boomerang ? 1.28 : 1);
            const dynamoReady = rp.dynamoBoots && (rp.dynamoCharge || 0) >= 0.98;
            if (dynamoReady) rp.dynamoCharge = 0;
            const isCounterBeam = rp.counterTimer > 0;
            if (isCounterBeam) rp.counterTimer = 0;
            for (const off of angles) {
              this.beams.push({
                ownerSlot: rp.slot,
                angle: baseAngle + off,
                maxLen,
                width: (isFull ? 28 : isVolt ? 18 : 22) * sizeMult,
                life: bDur,
                maxLife: bDur,
                tickTimer: 0,
                points: null,
                dmgScale: isVolt ? 0.4 : 0.42,
                style: isVoltHero ? "volt" : null,
                forceCrit: dynamoReady,
                isCounter: isCounterBeam,
              });
            }
            rp.attackFaceX = rp.brimDirX;
            rp.attackFaceY = rp.brimDirY;
            rp.faceX = rp.brimDirX;
            rp.faceY = rp.brimDirY;
            rp.attackCombo = (rp.attackComboTimer || 0) > 0 ? ((rp.attackCombo || 0) + 1) % 3 : 0;
            rp.attackComboTimer = 0.92;
            rp.attackCounter = (rp.attackCounter || 0) + 1;
            rp.brimFireMax = bDur;
            rp.brimFireTimer = bDur;
            rp.shootMaxAnim = 0.28;
            rp.shootAnim = 0.28;
            rp.shootHand = 1;
            this.triggerPostAttackSynergies(rp, rp.brimDirX, rp.brimDirY, room, false);
            sfx.brimstone(isVoltHero ? "volt" : null);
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
        rp.attackFaceX = dx;
        rp.attackFaceY = dy;
        const cTierRf = this.getComboTier();
        const comboFrR = cTierRf === 3 ? 1.26 : cTierRf === 2 ? 1.18 : cTierRf === 1 ? 1.1 : 1;
        const anchorFrR = rp.anchorStance && Math.hypot(rp.vx, rp.vy) < 18 ? 1.35 : 1;
        const flyFrR = rp.flywheel ? 1 + (rp.flywheelSpin || 0) * 0.65 : 1;
        const burnFrR = (rp.burnTimer || 0) > 0 && rp.bkbTimer <= 0 ? 0.85 : 1;
        rp.shootCd = (1 / (rp.fireRate * comboFrR * anchorFrR * flyFrR * burnFrR)) * (rp.hasteTimer > 0 ? 0.8 : 1);
        if (rp.melee) {
          const wallHitR = this.getMeleeWallBlock(rp, dx, dy, room);
          if (wallHitR) {
            rp.shootCd = clamp(rp.shootCd, 0.22, 0.32);
            rp.shootAnim = 0;
            this.spawnParticles(wallHitR.x, wallHitR.y, "#e2e8f0", 6, 125);
            this.spawnParticles(wallHitR.x, wallHitR.y, "#ffd166", 3, 95);
            sfx.wallClang(rp.melee.style);
            continue;
          }
        }
        rp.attackCombo = (rp.attackComboTimer || 0) > 0 ? ((rp.attackCombo || 0) + 1) % 3 : 0;
        rp.attackComboTimer = 0.92;
        rp.attackCounter = (rp.attackCounter || 0) + 1;
        const rpFinisher = rp.attackCombo === 2;
        rp.shootMaxAnim = clamp(rp.shootCd * (rpFinisher ? 1.05 : 0.96), 0.2, 0.34);
        rp.shootAnim = rp.shootMaxAnim;
        rp.shootHand = -(rp.shootHand || 1);
        if (rp.melee) {
          this.performMeleeAttack(rp, dx, dy, room, false);
          this.triggerPostAttackSynergies(rp, dx, dy, room, true);
          continue;
        }
        const baseA = Math.atan2(dy, dx);
        const angles = getShotAngles(rp.multiShot);
        const sizeMult =
          rp.synergies && rp.synergies.has("ash_titan") ? 1.4 : 1;
        const shortR = rp.shortRange && !(rp.synergies && rp.synergies.has("prism_volley"));
        const tLife = rp.boomerang ? (shortR ? 1.12 : 1.9) : shortR ? 0.48 : 0.95;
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
        this.triggerPostAttackSynergies(rp, dx, dy, room, false);
        sfx.tear(getActorCharId(rp, this));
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
    if (rp.runeArmorActive) {
      rp.runeArmorActive = false;
      rp.invuln = 0.85;
      sfx.bkb();
      this.spawnParticles(rp.x, rp.y, "#ffd166", 18, 155);
      this.shockwaves.push({
        x: rp.x,
        y: rp.y,
        r: 10,
        maxR: 62,
        color: "#ffd166",
        life: 0.24,
        maxLife: 0.24,
      });
      this.addFloatText(rp.x, rp.y - 24, "РУННАЯ БРОНЯ!", "#ffd166");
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
      rp.invuln = 0.45;
      if (rp.mirrorSustain) {
        rp._mirageDodges = (rp._mirageDodges || 0) + 1;
        if (rp._mirageDodges >= 3) {
          rp._mirageDodges = 0;
          this.triggerMirageVeilHeal(rp);
        }
      }
      return;
    }
    rp.invuln = this.activePacts && this.activePacts.has("fragile") ? 0.6 : 1.0;
    rp.hurtBlink = rp.invuln;
    rp.hurtAnim = 0.24;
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
      const lost = Math.min(3, this.player.coins || 0);
      if (lost > 0) {
        this.player.coins -= lost;
        this.addFloatText(rp.x, rp.y - 32, `-${lost}$ ВЕСЫ`, "#f4b400");
      }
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
          baseR: 8,
          life: 0.9,
          maxLife: 0.9,
          bounces: 0,
          hitSet: new Set(),
          poison: true,
          shape: "thorn",
          color: "#80ed99",
          bonusDmg: (12 + rp.damage * 1.8) * (rp.synergies && rp.synergies.has("thorn_juggernaut") ? 2 : 1),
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
    const barrelSig = room.obstacles.filter((o) => o && o.kind === "barrel").map((o) => o.hp ?? 2).join("");
    const spSig = `${this.player.level || 1}:${this.player.skillPoints || 0}:${this.player.lastUpgradedSlot ?? -1}:${this.remotePlayers.map((rp) => `${rp.skillPoints || 0}_${rp.lastUpgradedSlot ?? -1}`).join(",")}`;
    return `${this.floorIndex}|${this.currentRoomKey}|${room.obstacles.length}:${barrelSig}|${doorsSig}|${visCount}|${this.secretsFound}|${pedSig}|${rerollSig}|${altSig}|${room.trapdoor ? (room.trapdoor.closed ? "c" : "o") : "0"}|${room.endingPortals.length}|${getTotalItemStacks(this.itemStacks, this.ownedItems)}|${pUsable}|${rpItems}|${spSig}`;
  }

  serializeNetState(includeStatic = true) {
    const ri = (v) => Math.round(v || 0);
    const r1 = (v) => Math.round((v || 0) * 10) / 10;
    const r2 = (v) => Math.round((v || 0) * 100) / 100;
    const room = this.currentRoom;
    const p = this.player;
    this._netSeq = (this._netSeq || 0) + 1;

    const roomOut = {
      ...(room.trapdoor && !room.trapdoor.closed && (room.trapdoor.openAnim ?? 1) < 1
        ? { trapOpen: r2(room.trapdoor.openAnim || 0) }
        : {}),
      ...(room.altar && room.altar.kind === "challenge" && room.altar.state === "ready" && (room.altar.holdTimer || 0) > 0
        ? { altarHold: r2(room.altar.holdTimer) }
        : {}),
      pickups: room.pickups
        .filter((pk) => !((pk.popDelay || 0) > 0))
        .map((pk) => ({
          kind: pk.kind,
          x: ri(pk.x),
          y: ri(pk.y),
          price: pk.price || 0,
          usableId: pk.usable ? pk.usable.id : null,
          ...(pk.opened
            ? { opened: true, openAnim: r2(pk.openAnim ?? 1), openGlow: r2(pk.openGlow || 0) }
            : {}),
          ...((pk.popZ || 0) > 0.01 ? { popZ: r2(pk.popZ), popScale: r2(pk.popScale ?? 1) } : {}),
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
        if ((e.dashWindup || 0) > 0) eo.dashWindup = r1(e.dashWindup);
        if ((e.bomberFuse || 0) > 0) eo.bomberFuse = r2(e.bomberFuse);
        if (e.slamWindup > 0) eo.slamWindup = r1(e.slamWindup);
        if (e.burrowed > 0) eo.burrowed = r1(e.burrowed);
        if (e.armorBroken) eo.armorBroken = true;
        if (e.poisonTimer > 0) eo.poisonTimer = r1(e.poisonTimer);
        if (e.burnTimer > 0) eo.burnTimer = r1(e.burnTimer);
        if ((e.freezeTimer || 0) > 0) eo.freezeTimer = r1(e.freezeTimer);
        if (e.champion) {
          eo.champion = e.champion;
          if ((e.champWindup || 0) > 0) eo.champWindup = r2(e.champWindup);
          if ((e.champShieldTimer || 0) > 0) eo.champShieldTimer = r1(e.champShieldTimer);
          if ((e.champDashTimer || 0) > 0) eo.champDashTimer = r2(e.champDashTimer);
          if (e.champEnraged) eo.champEnraged = true;
        }
        if ((e.rallyTimer || 0) > 0) eo.rallyTimer = r1(e.rallyTimer);
        if ((e.stunTimer || 0) > 0) eo.stunTimer = r1(e.stunTimer);
        if ((e.atkWindup || 0) > 0) {
          eo.atkWindup = r2(e.atkWindup);
          eo.atkMaxWindup = r2(e.atkMaxWindup || 0.45);
        }
        if ((e.atkStrike || 0) > 0) eo.atkStrike = r2(e.atkStrike);
        if ((e.phase2Anim || 0) > 0) eo.phase2Anim = r2(e.phase2Anim);
        if (e.isBoss && e.actType) eo.actType = e.actType;
        if (
          e.atkAngle !== undefined &&
          ((e.atkWindup || 0) > 0 ||
            (e.atkStrike || 0) > 0 ||
            e.actType === "hold_beam" ||
            e.jumpHeight > 0.5 ||
            e.dashTimer > 0)
        ) {
          eo.atkAngle = r2(e.atkAngle);
        }
        if (e.atkKind && ((e.atkWindup || 0) > 0 || (e.atkStrike || 0) > 0)) {
          eo.atkKind = e.atkKind;
        }
        if (e.bossShielded) eo.bossShielded = true;
        if (e.backstabBreak) eo.backstabBreak = true;
        if ((e.nodeTimer || 0) > 0) {
          eo.nodeTimer = r1(e.nodeTimer);
          eo.nodeMaxTimer = e.nodeMaxTimer || 4;
        }
        if (e.nodeColor) eo.nodeColor = e.nodeColor;
        if (e.shieldsBoss) eo.shieldsBoss = true;
        if (e.ghostX !== undefined && e.ghostY !== undefined) {
          eo.ghostX = ri(e.ghostX);
          eo.ghostY = ri(e.ghostY);
        }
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
      timeFreezeTimer: r2(this.timeFreezeTimer || 0),
      coopRestartTimer: r2(this.coopRestartTimer || 0),
      coopRestartHolders: this.coopRestartHolders || 0,
      coopRestartTotal: this.coopRestartTotal || 0,
      gameState,
      player: (() => {
        const po = {
          x: r1(p.x),
          y: r1(p.y),
          vx: ri(p.vx),
          vy: ri(p.vy),
          hp: p.hp,
          maxHp: p.maxHp,
          soulHearts: p.soulHearts,
          stamina: ri(p.stamina),
          mana: ri(p.mana),
          estus: p.estus,
          coins: p.coins,
          bombs: p.bombs,
          souls: p.souls,
          level: p.level,
          nextLevelSouls: p.nextLevelSouls,
          faceX: r1(p.faceX),
          faceY: r1(p.faceY),
        };
        if (p.isGhost) po.isGhost = true;
        if (p.animState) {
          po.animState = p.animState;
          po.deathFall = r2(p.deathFall || 0);
        }
        if (p.aegis) po.aegis = true;
        if (p.mantleActive) po.mantleActive = true;
        if (p.runeArmorActive) po.runeArmorActive = true;
        if (p.restartHold) po.restartHold = true;
        if ((p.bkbTimer || 0) > 0) po.bkbTimer = r1(p.bkbTimer);
        if ((p.refractTimer || 0) > 0) po.refractTimer = r1(p.refractTimer);
        if ((p.counterTimer || 0) > 0) po.counterTimer = r1(p.counterTimer);
        if ((p.invuln || 0) > 0) po.invuln = r2(p.invuln);
        if ((p.hurtBlink || 0) > 0) po.hurtBlink = r2(p.hurtBlink);
        if ((p.hurtAnim || 0) > 0) po.hurtAnim = r2(p.hurtAnim);
        if ((p.rollTimer || 0) > 0) {
          po.rollTimer = r2(p.rollTimer);
          po.rollDx = r1(p.rollDx || 0);
          po.rollDy = r1(p.rollDy || 0);
        }
        if ((p.drinkTimer || 0) > 0) po.drinkTimer = r1(p.drinkTimer);
        if ((p.shootAnim || 0) > 0) {
          po.shootAnim = r2(p.shootAnim);
          po.shootMaxAnim = r2(p.shootMaxAnim || 0.24);
          po.shootHand = p.shootHand || 1;
          po.attackCombo = p.attackCombo || 0;
          po.attackFaceX = r1(p.attackFaceX ?? p.faceX ?? 0);
          po.attackFaceY = r1(p.attackFaceY ?? (p.faceY === undefined ? 1 : p.faceY));
        }
        if ((p.shootStance || 0) > 0.01) po.shootStance = r2(p.shootStance);
        if ((p.brimFireTimer || 0) > 0) {
          po.brimFireTimer = r2(p.brimFireTimer);
          po.brimFireMax = r2(p.brimFireMax || 0.48);
          po.attackFaceX = r1(p.attackFaceX ?? p.faceX ?? 0);
          po.attackFaceY = r1(p.attackFaceY ?? (p.faceY === undefined ? 1 : p.faceY));
        }
        if ((p.castAnim || 0) > 0) {
          po.castAnim = r2(p.castAnim);
          po.castMaxAnim = r2(p.castMaxAnim || 0.48);
          if (p.castAbilityId) po.castAbilityId = p.castAbilityId;
          po.attackFaceX = r1(p.attackFaceX ?? p.faceX ?? 0);
          po.attackFaceY = r1(p.attackFaceY ?? (p.faceY === undefined ? 1 : p.faceY));
        }
        if (p.brimCharging) {
          po.brimCharging = true;
          po.brimCharge = r1(p.brimCharge);
        }
        if ((p.orbitals || 0) > 0) {
          po.orbitals = p.orbitals;
          po.orbitAngle = r1(p.orbitAngle);
        }
        if ((p.ddTimer || 0) > 0) po.ddTimer = r1(p.ddTimer);
        if ((p.hasteTimer || 0) > 0) po.hasteTimer = r1(p.hasteTimer);
        if ((p.regenTimer || 0) > 0) po.regenTimer = r1(p.regenTimer);
        if ((p.slowTimer || 0) > 0) po.slowTimer = r1(p.slowTimer);
        if ((p.burnTimer || 0) > 0) po.burnTimer = r1(p.burnTimer);
        if ((p.poisonTimer || 0) > 0) po.poisonTimer = r1(p.poisonTimer);
        if (includeStatic) {
          po.maxStamina = p.maxStamina;
          po.maxMana = p.maxMana;
          po.maxEstus = p.maxEstus;
          po.r = p.r || 16;
          po.damage = r2(p.damage);
          po.fireRate = r2(p.fireRate);
          po.speed = p.speed;
          po.critChance = p.critChance;
          po.evasion = p.evasion || 0;
          po.cdMult = r2(p.cdMult || 1);
          po.flying = !!p.flying;
          po.melee = p.melee || null;
          po.brimstone = p.brimstone || null;
          po.homing = !!p.homing;
          po.skadi = !!p.skadi;
          po.pyro = !!p.pyro;
          po.poison = !!p.poison;
          po.explosive = !!p.explosive;
          po.bloodOath = !!p.bloodOath;
          po.coinDamage = !!p.coinDamage;
          po.anchorStance = !!p.anchorStance;
          po.manaOvercharge = !!p.manaOvercharge;
          po.shrinkDmgPenalty = !!p.shrinkDmgPenalty;
          po.doubleDmgTaken = !!p.doubleDmgTaken;
          po.dudChance = p.dudChance || 0;
          po.skillPoints = p.skillPoints || 0;
          po.lastUpgradedSlot = p.lastUpgradedSlot ?? -1;
          po.manaCostMult = p.manaCostMult || 1;
          po.usableItemId = p.usableItem ? p.usableItem.id : null;
        }
        return po;
      })(),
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
          mana: ri(rp.mana),
          estus: rp.estus,
          faceX: r1(rp.faceX),
          faceY: r1(rp.faceY),
          alive: rp.alive,
          abilities: (rp.abilities || [null, null, null]).map((ab) =>
            ab ? (ab.cd > 0.05 ? { id: ab.id, level: ab.level, cd: r1(ab.cd) } : { id: ab.id, level: ab.level, cd: 0 }) : null,
          ),
        };
        if ((rp.rollCd || 0) > 0.05) ro.rollCd = r1(rp.rollCd);
        if (rp.isGhost) ro.isGhost = true;
        if (rp.animState) {
          ro.animState = rp.animState;
          ro.deathFall = r2(rp.deathFall || 0);
        }
        if (rp.aegis) ro.aegis = true;
        if (rp.mantleActive) ro.mantleActive = true;
        if (rp.runeArmorActive) ro.runeArmorActive = true;
        if (rp.restartHold) ro.restartHold = true;
        if (rp.disconnected) ro.disconnected = true;
        if (typeof net !== "undefined" && net && net.getAckSeq) {
          const ackSeq = net.getAckSeq(rp.slot);
          if (ackSeq > 0) ro.ackSeq = ackSeq;
        }
        if ((rp.bkbTimer || 0) > 0) ro.bkbTimer = r1(rp.bkbTimer);
        if ((rp.refractTimer || 0) > 0) ro.refractTimer = r1(rp.refractTimer);
        if ((rp.counterTimer || 0) > 0) ro.counterTimer = r1(rp.counterTimer);
        if ((rp.ddTimer || 0) > 0) ro.ddTimer = r1(rp.ddTimer);
        if ((rp.hasteTimer || 0) > 0) ro.hasteTimer = r1(rp.hasteTimer);
        if ((rp.regenTimer || 0) > 0) ro.regenTimer = r1(rp.regenTimer);
        if ((rp.slowTimer || 0) > 0) ro.slowTimer = r1(rp.slowTimer);
        if ((rp.burnTimer || 0) > 0) ro.burnTimer = r1(rp.burnTimer);
        if ((rp.poisonTimer || 0) > 0) ro.poisonTimer = r1(rp.poisonTimer);
        if ((rp.invuln || 0) > 0) ro.invuln = r2(rp.invuln);
        if ((rp.hurtBlink || 0) > 0) ro.hurtBlink = r2(rp.hurtBlink);
        if ((rp.hurtAnim || 0) > 0) ro.hurtAnim = r2(rp.hurtAnim);
        if ((rp.rollTimer || 0) > 0) {
          ro.rollTimer = r2(rp.rollTimer);
          ro.rollDx = r1(rp.rollDx || 0);
          ro.rollDy = r1(rp.rollDy || 0);
        }
        if ((rp.drinkTimer || 0) > 0) ro.drinkTimer = r1(rp.drinkTimer);
        if ((rp.shootAnim || 0) > 0) {
          ro.shootAnim = r2(rp.shootAnim);
          ro.shootMaxAnim = r2(rp.shootMaxAnim || 0.24);
          ro.shootHand = rp.shootHand || 1;
          ro.attackCombo = rp.attackCombo || 0;
          ro.attackFaceX = r1(rp.attackFaceX ?? rp.faceX ?? 0);
          ro.attackFaceY = r1(rp.attackFaceY ?? (rp.faceY === undefined ? 1 : rp.faceY));
        }
        if ((rp.shootStance || 0) > 0.01) ro.shootStance = r2(rp.shootStance);
        if ((rp.brimFireTimer || 0) > 0) {
          ro.brimFireTimer = r2(rp.brimFireTimer);
          ro.brimFireMax = r2(rp.brimFireMax || 0.48);
          ro.attackFaceX = r1(rp.attackFaceX ?? rp.faceX ?? 0);
          ro.attackFaceY = r1(rp.attackFaceY ?? (rp.faceY === undefined ? 1 : rp.faceY));
        }
        if ((rp.castAnim || 0) > 0) {
          ro.castAnim = r2(rp.castAnim);
          ro.castMaxAnim = r2(rp.castMaxAnim || 0.48);
          if (rp.castAbilityId) ro.castAbilityId = rp.castAbilityId;
          ro.attackFaceX = r1(rp.attackFaceX ?? rp.faceX ?? 0);
          ro.attackFaceY = r1(rp.attackFaceY ?? (rp.faceY === undefined ? 1 : rp.faceY));
        }
        if (rp.brimCharging) {
          ro.brimCharging = true;
          ro.brimCharge = r1(rp.brimCharge);
        }
        if ((rp.orbitals || 0) > 0) {
          ro.orbitals = rp.orbitals;
          ro.orbitAngle = r1(rp.orbitAngle);
        }
        if (includeStatic) {
          ro.maxStamina = rp.maxStamina;
          ro.maxMana = rp.maxMana;
          ro.maxEstus = rp.maxEstus;
          ro.r = rp.r || 16;
          ro.damage = r2(rp.damage);
          ro.fireRate = r2(rp.fireRate);
          ro.speed = rp.speed;
          ro.critChance = rp.critChance;
          ro.evasion = rp.evasion || 0;
          ro.cdMult = r2(rp.cdMult || 1);
          ro.flying = !!rp.flying;
          ro.melee = rp.melee || null;
          ro.brimstone = rp.brimstone || null;
          ro.homing = !!rp.homing;
          ro.skadi = !!rp.skadi;
          ro.pyro = !!rp.pyro;
          ro.poison = !!rp.poison;
          ro.explosive = !!rp.explosive;
          ro.bloodOath = !!rp.bloodOath;
          ro.coinDamage = !!rp.coinDamage;
          ro.anchorStance = !!rp.anchorStance;
          ro.manaOvercharge = !!rp.manaOvercharge;
          ro.shrinkDmgPenalty = !!rp.shrinkDmgPenalty;
          ro.doubleDmgTaken = !!rp.doubleDmgTaken;
          ro.dudChance = rp.dudChance || 0;
          ro.skillPoints = rp.skillPoints || 0;
          ro.lastUpgradedSlot = rp.lastUpgradedSlot ?? -1;
          ro.manaCostMult = rp.manaCostMult || 1;
          ro.usableItemId = rp.usableItem ? rp.usableItem.id : null;
          ro.ownedItems = Array.from(rp.ownedItems || []);
          ro.itemStacks = { ...(rp.itemStacks || {}) };
        }
        return ro;
      }),
      room: roomOut,
    };

    if (this.tears.length > 0) {
      out.tears = this.tears.map((tr) => {
        const to = { x: ri(tr.x), y: ri(tr.y), vx: ri(tr.vx), vy: ri(tr.vy), r: r1(tr.r) };
        if (tr.ownerSlot) to.ownerSlot = tr.ownerSlot;
        if (tr.isGhostTear) to.isGhostTear = true;
        if (tr.isSoulSpear) to.isSoulSpear = true;
        if (tr.color) to.color = tr.color;
        if (tr.shape) to.shape = tr.shape;
        return to;
      });
    }
    if (this.enemyShots.length > 0) {
      out.enemyShots = this.enemyShots.map((s) => {
        const so = { x: ri(s.x), y: ri(s.y), vx: ri(s.vx), vy: ri(s.vy), r: r1(s.r), color: s.color };
        if (s.shape) so.shape = s.shape;
        if (s.overRocks) so.overRocks = true;
        return so;
      });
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
        points: (b.points || []).map((pt) => ({ x: ri(pt.x), y: ri(pt.y) })),
        width: ri(b.width),
        life: r1(b.life),
        maxLife: r2(b.maxLife),
        ...(b.style ? { style: b.style } : {}),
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
    if (this.abilityVfx.length > 0) {
      out.abilityVfx = this.abilityVfx.map((av) => {
        const item = {
          kind: av.kind,
          x: ri(av.x),
          y: ri(av.y),
          sx: av.sx !== undefined ? ri(av.sx) : undefined,
          sy: av.sy !== undefined ? ri(av.sy) : undefined,
          r: ri(av.r),
          angle: r2(av.angle || 0),
          color: av.color,
          life: r2(av.life),
          maxLife: r2(av.maxLife),
        };
        if (av.count) item.count = av.count;
        if (av.lvl) item.lvl = av.lvl;
        if (av.style) item.style = av.style;
        if (av.arc) item.arc = r2(av.arc);
        if (av.hand) item.hand = av.hand;
        if (av.isEcho) item.isEcho = true;
        if (av.spectral) item.spectral = true;
        if (av.fiery) item.fiery = true;
        if (av.comboStep !== undefined) item.comboStep = av.comboStep;
        if (av.followOwner) {
          item.followOwner = true;
          item.ownerSlot = av.ownerSlot || 0;
        }
        if (Array.isArray(av.pts) && av.pts.length > 0) {
          item.pts = av.pts.map((pt) => ({ x: ri(pt.x), y: ri(pt.y) }));
        }
        return item;
      });
    }
    if (this.hazards.length > 0) {
      out.hazards = this.hazards.map((hz) => {
        const ho = {
          kind: hz.kind,
          x: ri(hz.x),
          y: ri(hz.y),
          color: hz.color,
        };
        if (hz.r) ho.r = ri(hz.r);
        if (hz.innerR) ho.innerR = ri(hz.innerR);
        if (hz.angle) ho.angle = r2(hz.angle);
        if (hz.arc) ho.arc = r2(hz.arc);
        if (hz.len) ho.len = ri(hz.len);
        if (hz.w) ho.w = ri(hz.w);
        if ((hz.timer || 0) > 0) {
          ho.timer = r2(hz.timer);
          ho.maxTimer = r2(hz.maxTimer || 0.8);
        }
        if ((hz.active || 0) > 0) {
          ho.active = r2(hz.active);
          ho.maxActive = r2(hz.maxActive || 0.4);
        }
        if (hz.kind === "line_wave" && hz.speed) ho.speed = ri(hz.speed);
        if (hz.kind === "orb_hazard") {
          if (hz.vx) ho.vx = ri(hz.vx);
          if (hz.vy) ho.vy = ri(hz.vy);
          if (hz.rotSpeed) ho.rotSpeed = r1(hz.rotSpeed);
        }
        if (hz.force) ho.force = ri(hz.force);
        if (hz.puddle) ho.puddle = true;
        if (hz.slowOnly) ho.slowOnly = true;
        if (hz.hasteOnly) ho.hasteOnly = true;
        if (hz.ground) ho.ground = true;
        if (hz.blockedByIce) ho.blockedByIce = true;
        if (hz.beamY) ho.beamY = r2(hz.beamY);
        if (hz.style) ho.style = hz.style;
        if (hz.safes) ho.safes = hz.safes.map((sf) => ({ x: ri(sf.x), y: ri(sf.y), r: ri(sf.r) }));
        return ho;
      });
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

  clearEndAnimState() {
    this.endAnimTimer = 0;
    this.endAnimElapsed = 0;
    this.endAnimKind = null;
    for (const pl of this.getAllPlayers()) {
      if (!pl) continue;
      pl.animState = null;
      pl.deathFall = 0;
    }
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
      if (typeof net !== "undefined" && net) net.pendingInputs = [];
    }

    const prevBombs = (this.bombs || []).slice();
    const oldP1 = {
      x: this.player.x,
      y: this.player.y,
      rollTimer: this.player.rollTimer || 0,
      drinkTimer: this.player.drinkTimer || 0,
      hurtAnim: this.player.hurtAnim || 0,
      castAnim: this.player.castAnim || 0,
      castAbilityId: this.player.castAbilityId || null,
    };
    const prevRemotes = new Map();
    for (const rp of this.remotePlayers) {
      prevRemotes.set(rp.slot, {
        x: rp.x,
        y: rp.y,
        vx: rp.vx || 0,
        vy: rp.vy || 0,
        isGhost: !!rp.isGhost,
        faceX: rp.faceX,
        faceY: rp.faceY,
        ownedItems: rp.ownedItems,
        itemStacks: rp.itemStacks,
        rollTimer: rp.rollTimer || 0,
        rollDx: rp.rollDx || 0,
        rollDy: rp.rollDy || 0,
        drinkTimer: rp.drinkTimer || 0,
        shootAnim: rp.shootAnim || 0,
        shootMaxAnim: rp.shootMaxAnim || 0.24,
        shootStance: rp.shootStance || 0,
        hurtAnim: rp.hurtAnim || 0,
        castAnim: rp.castAnim || 0,
        castMaxAnim: rp.castMaxAnim || 0.48,
        castAbilityId: rp.castAbilityId || null,
        _locAnimUntil: rp._locAnimUntil || 0,
      });
    }

    const prevEnemies = new Map();
    const curRm = this.rooms?.get(this.currentRoomKey);
    if (!roomChanged && curRm) {
      for (const e of curRm.enemies) {
        if (e._netId) prevEnemies.set(e._netId, e);
      }
    }

    const prevFloorIdx = this.floorIndex;
    const prevFinalArena = !!this.inFinalArena;
    this.floorIndex = s.floorIndex;
    this.floorModId = s.floorModId || null;
    if (Array.isArray(s.activePacts)) {
      this.activePacts = new Set(s.activePacts);
    }
    this.inFinalArena = s.inFinalArena;
    this.finalEndingId = s.finalEndingId;
    if (
      this.netRole === "client" &&
      (this.floorIndex !== prevFloorIdx || !!this.inFinalArena !== prevFinalArena) &&
      typeof music !== "undefined" &&
      music &&
      music.play
    ) {
      music.play(
        this.inFinalArena
          ? "final"
          : `floor_${(this.floorIndex || 0) % FLOOR_THEMES.length}`,
      );
    }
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
    this.timeFreezeTimer = s.timeFreezeTimer || 0;
    this.coopRestartTimer = s.coopRestartTimer || 0;
    this.coopRestartHolders = s.coopRestartHolders || 0;
    this.coopRestartTotal = s.coopRestartTotal || 0;

    const resetTransientActor = (act) => {
      act.isGhost = false;
      act.aegis = false;
      act.mantleActive = false;
      act.runeArmorActive = false;
      act.restartHold = false;
      act.disconnected = false;
      act.rollCd = 0;
      act.bkbTimer = 0;
      act.refractTimer = 0;
      act.counterTimer = 0;
      act.invuln = 0;
      act.hurtBlink = 0;
      act.hurtAnim = 0;
      act.rollTimer = 0;
      act.drinkTimer = 0;
      act.shootAnim = 0;
      act.shootStance = 0;
      act.brimFireTimer = 0;
      act.castAnim = 0;
      act.castAbilityId = null;
      act.brimCharging = false;
      act.brimCharge = 0;
      act.ddTimer = 0;
      act.hasteTimer = 0;
      act.regenTimer = 0;
      act.slowTimer = 0;
      act.burnTimer = 0;
      act.poisonTimer = 0;
    };
    resetTransientActor(this.player);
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
    if (!roomChanged && this.netRole === "client" && s.player) {
      if (s.player.castAbilityId && (s.player.castAnim || 0) > (oldP1.castAnim || 0) + 0.08) {
        sfx.ability(s.player.castAbilityId, 0.65, false);
      }
      if ((s.player.rollTimer || 0) > (oldP1.rollTimer || 0) + 0.08) {
        this.spawnParticles(this.player.x, this.player.y, "#d8c3a5", 7, 85);
      }
      if ((s.player.drinkTimer || 0) > (oldP1.drinkTimer || 0) + 0.12) {
        this.spawnParticles(this.player.x, this.player.y, "#ffd166", 10, 90);
      }
      if ((s.player.hurtAnim || 0) > (oldP1.hurtAnim || 0) + 0.08) {
        this.spawnParticles(this.player.x, this.player.y, "#e63946", 10, 125);
      }
    }

    const nextRemotes = [];
    for (const srp of s.remotePlayers || []) {
      let rp = this.remotePlayers.find((x) => x.slot === srp.slot);
      if (!rp) rp = this.createRemotePlayer(srp.slot, srp.charId);
      const prev = prevRemotes.get(srp.slot);
      resetTransientActor(rp);
      Object.assign(rp, srp);
      if (srp.usableItemId !== undefined) {
        rp.usableItem = srp.usableItemId
          ? USABLE_ITEMS_DB.find((u) => u.id === srp.usableItemId) || null
          : null;
      }
      if (srp.ownedItems !== undefined) {
        rp.ownedItems = new Set(srp.ownedItems || []);
        rp.synergies = new Set(
          getActiveSynergies(rp.ownedItems).map((syn) => syn.id),
        );
      } else if (prev && prev.ownedItems) {
        rp.ownedItems = prev.ownedItems;
        if (!rp.synergies) {
          rp.synergies = new Set(
            getActiveSynergies(rp.ownedItems).map((syn) => syn.id),
          );
        }
      } else if (!rp.synergies) {
        rp.synergies = new Set();
      }
      if (srp.itemStacks !== undefined) {
        rp.itemStacks = { ...srp.itemStacks };
      } else if (prev && prev.itemStacks) {
        rp.itemStacks = prev.itemStacks;
      }
      const isMe = this.netRole === "client" && srp.slot === this.mySlot;
      let targetX = srp.x;
      let targetY = srp.y;
      const curRoomForRecon = this.rooms?.get(s.currentRoomKey) || this.currentRoom;
      if (isMe && !roomChanged && typeof net !== "undefined" && net && Array.isArray(net.pendingInputs)) {
        const ackSeq = srp.ackSeq || 0;
        if (ackSeq > 0) {
          let dropCount = 0;
          while (dropCount < net.pendingInputs.length && net.pendingInputs[dropCount].seq <= ackSeq) {
            dropCount++;
          }
          if (dropCount > 0) net.pendingInputs.splice(0, dropCount);
        }
        // Реконсиляция: проигрываем неподтверждённые вводы клиента поверх позиции хоста — 0 резиновых откатов даже при 600 мс!
        if (
          curRoomForRecon &&
          net.pendingInputs.length > 0 &&
          (srp.rollTimer || 0) <= 0 &&
          (srp.drinkTimer || 0) <= 0
        ) {
          const sim = {
            x: srp.x,
            y: srp.y,
            vx: srp.vx || 0,
            vy: srp.vy || 0,
            r: rp.r || 16,
          };
          const hasteSim =
            (rp.hasteTimer > 0 ? 1.45 : 1) *
            (rp.bkbTimer > 0 ? rp.bkbSpeedBonus || 1 : 1) *
            ((rp.slowTimer || 0) > 0 && rp.bkbTimer <= 0 ? 0.76 : 1);
          const flySim = !!(rp.flying || rp.isGhost);
          const nowSim = performance.now();
          let totalReplayed = 0;
          const pList = net.pendingInputs;
          for (let pi = 0; pi < pList.length; pi++) {
            const curIn = pList[pi];
            const nextTs = pi + 1 < pList.length ? pList[pi + 1].ts : nowSim;
            let stepDt = clamp((nextTs - curIn.ts) / 1000, 0, 0.12);
            if (totalReplayed + stepDt > 0.85) stepDt = Math.max(0, 0.85 - totalReplayed);
            if (stepDt <= 0.001) continue;
            totalReplayed += stepDt;
            const ml = Math.hypot(curIn.mx, curIn.my);
            if (ml > 0) {
              sim.vx += ((curIn.mx / ml) * (rp.speed || 220) * hasteSim - sim.vx) * Math.min(1, stepDt * 13);
              sim.vy += ((curIn.my / ml) * (rp.speed || 220) * hasteSim - sim.vy) * Math.min(1, stepDt * 13);
            } else {
              sim.vx *= Math.pow(0.002, stepDt);
              sim.vy *= Math.pow(0.002, stepDt);
            }
            this.moveEntityWithObstacles(sim, stepDt, flySim, curRoomForRecon);
            if (totalReplayed >= 0.85) break;
          }
          targetX = sim.x;
          targetY = sim.y;
        }
      }
      rp._tx = targetX;
      rp._ty = targetY;
      rp._snapAge = 0;
      const snapLimit = isMe ? 220 : 180;
      if (
        !roomChanged &&
        prev &&
        (!isMe || ((srp.rollTimer || 0) <= 0 && !!srp.isGhost === !!prev.isGhost)) &&
        Math.hypot(targetX - prev.x, targetY - prev.y) < snapLimit
      ) {
        rp.x = prev.x;
        rp.y = prev.y;
        if (isMe) {
          rp.vx = prev.vx;
          rp.vy = prev.vy;
          const mv = getMoveInput();
          const sh = getShootInput();
          if (mv.mx !== 0 || mv.my !== 0 || sh.sx !== 0 || sh.sy !== 0) {
            rp.faceX = prev.faceX;
            rp.faceY = prev.faceY;
          }
        }
      }
      if (isMe && prev && (prev._locAnimUntil || 0) > performance.now()) {
        rp._locAnimUntil = prev._locAnimUntil;
        if ((srp.rollTimer || 0) <= 0 && (prev.rollTimer || 0) > 0) {
          rp.rollTimer = prev.rollTimer;
          rp.rollDx = prev.rollDx;
          rp.rollDy = prev.rollDy;
        }
        if ((srp.drinkTimer || 0) <= 0 && (prev.drinkTimer || 0) > 0) {
          rp.drinkTimer = prev.drinkTimer;
        }
        if ((srp.castAnim || 0) <= 0 && (prev.castAnim || 0) > 0) {
          rp.castAnim = prev.castAnim;
          rp.castMaxAnim = prev.castMaxAnim;
          rp.castAbilityId = prev.castAbilityId;
        }
      }
      if (isMe && prev && (srp.shootStance || 0) < (prev.shootStance || 0)) {
        const shNow = getShootInput();
        if (shNow.sx !== 0 || shNow.sy !== 0) {
          rp.shootStance = prev.shootStance;
        }
      }
      if (!roomChanged && prev) {
        if ((srp.hurtAnim || 0) > (prev.hurtAnim || 0) + 0.08) {
          this.spawnParticles(rp.x, rp.y, "#e63946", 12, 130);
          if (isMe) {
            sfx.hurt();
            this.shake(7.2, 0.24);
            this.flashLight("#e63946", 0.2);
          }
        }
        if ((srp.rollTimer || 0) > (prev.rollTimer || 0) + 0.08) {
          this.spawnParticles(rp.x, rp.y, "#d8c3a5", 8, 90);
          if (isMe) sfx.roll();
        }
        if ((srp.drinkTimer || 0) > (prev.drinkTimer || 0) + 0.12) {
          this.spawnParticles(rp.x, rp.y, "#ffd166", 10, 90);
        }
        if (isMe && (srp.shootAnim || 0) > (prev.shootAnim || 0) + 0.06 && !rp.melee && !rp.brimstone) {
          sfx.tear(getActorCharId(rp, this));
        }
        if (!isMe && srp.castAbilityId && (srp.castAnim || 0) > (prev.castAnim || 0) + 0.08) {
          sfx.ability(srp.castAbilityId, 0.65, false);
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
        burnTimer: 0,
        poisonTimer: 0,
        armorBroken: false,
        shootTimer: 1,
        dashTimer: 0,
        slamWindup: 0,
        bomberFuse: 0,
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
        if (prev._visFaceA !== undefined) e._visFaceA = prev._visFaceA;
        if (prev._visFaceMs !== undefined) e._visFaceMs = prev._visFaceMs;
      }
      if (!roomChanged && prev && prev.hp > 0 && e.hp < prev.hp) {
        const lostHp = Math.round((prev.hp - e.hp) * 10) / 10;
        e.hitFlash = Math.max(e.hitFlash || 0, 0.12);
        this.spawnParticles(e.x, e.y, "#ffd166", 6, 115);
        if (lostHp >= 0.5 && this.floatingTexts.length < 18) {
          const bigHit = lostHp >= Math.max(12, (e.maxHp || 30) * 0.28);
          this.addFloatText(
            e.x + randRange(-8, 8),
            e.y - (e.r || 14) - 6,
            bigHit ? `${lostHp}!` : `${lostHp}`,
            bigHit ? "#ffbe0b" : "#fff3d6",
          );
        }
      }
      return e;
    });
    if (!roomChanged && prevEnemies.size > 0) {
      const aliveIds = new Set(syncedEnemies.map((en) => en._netId).filter(Boolean));
      for (const [eid, oldE] of prevEnemies.entries()) {
        if (!aliveIds.has(eid) && oldE && oldE.kind !== "bomber") {
          if (this.dyingEnemies.length < 24) {
            const dDur = oldE.isBoss ? 0.68 : 0.34;
            this.dyingEnemies.push({
              kind: oldE.kind,
              bossStyle: oldE.bossStyle,
              isBoss: !!oldE.isBoss,
              isFinalBoss: !!oldE.isFinalBoss,
              floorTier: oldE.floorTier || 0,
              champion: oldE.champion || null,
              phase2: !!oldE.phase2,
              x: oldE.x,
              y: oldE.y,
              r: oldE.r || 14,
              jumpHeight: oldE.jumpHeight || 0,
              hitFlash: 0.1,
              slowTimer: 0,
              poisonTimer: 0,
              burrowed: 0,
              life: dDur,
              maxLife: dDur,
              spinDir: Math.random() < 0.5 ? -1 : 1,
            });
          }
          this.spawnParticles(oldE.x, oldE.y, oldE.isBoss ? "#ff9f1c" : "#e63946", oldE.isBoss ? 24 : 11, oldE.isBoss ? 190 : 135);
          if (typeof sfx !== "undefined" && sfx.enemyDie) sfx.enemyDie();
        }
      }
    }
    const syncedPickups = (rm.pickups || []).map((pk) => ({
      ...pk,
      usable: pk.usableId
        ? USABLE_ITEMS_DB.find((u) => u.id === pk.usableId)
        : null,
    }));

    if (s.full || s.roomsMeta) {
      const prevCurRm = !roomChanged ? this.rooms.get(s.currentRoomKey) : null;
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
      let syncedTrap = rm.trapdoor ? { ...rm.trapdoor } : null;
      if (
        syncedTrap &&
        !syncedTrap.closed &&
        prevCurRm &&
        prevCurRm.trapdoor &&
        !prevCurRm.trapdoor.closed
      ) {
        syncedTrap.openAnim = Math.max(
          syncedTrap.openAnim ?? 0,
          prevCurRm.trapdoor.openAnim ?? 0,
        );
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
        trapdoor: syncedTrap,
        endingPortals: rm.endingPortals || [],
        rerollMachine: rm.rerollMachine || null,
        altar: rm.altar ? { ...rm.altar } : null,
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
        if (existingRoom.trapdoor && !existingRoom.trapdoor.closed) {
          if (rm.trapOpen !== undefined) {
            existingRoom.trapdoor.openAnim = Math.max(
              existingRoom.trapdoor.openAnim || 0,
              rm.trapOpen,
            );
          } else {
            existingRoom.trapdoor.openAnim = 1;
          }
        }
        if (
          existingRoom.altar &&
          existingRoom.altar.kind === "challenge" &&
          existingRoom.altar.state === "ready"
        ) {
          existingRoom.altar.holdTimer = rm.altarHold || 0;
        }
      }
      if (s.sv && s.sv !== this._appliedStaticSig) {
        net.requestFullSync();
      }
    }

    this.tears = s.tears || [];
    this.enemyShots = s.enemyShots || [];
    const nextBombs = s.bombs || [];
    if (!roomChanged && prevBombs.length > nextBombs.length) {
      for (const pb of prevBombs) {
        const stillThere = nextBombs.some(
          (nb) => Math.hypot(nb.x - pb.x, nb.y - pb.y) < 18,
        );
        if (!stillThere) {
          this.spawnParticles(pb.x, pb.y, "#ff7b00", 22, 200);
          this.spawnParticles(pb.x, pb.y, "#ffd166", 12, 140);
          this.shake(4.5, 0.18);
          this.flashLight("#ff7b00", 0.2);
          if (typeof sfx !== "undefined" && sfx.bombExplode) sfx.bombExplode();
        }
      }
    }
    this.bombs = nextBombs;
    this.beams = s.beams || [];
    this.shockwaves = s.shockwaves || [];
    this.abilityVfx = s.abilityVfx || [];
    this.lightningArcs = s.lightningArcs || [];
    this.hazards = s.hazards || [];
    if (s.gameState === STATE.PLAYING && this.endAnimKind) {
      this.clearEndAnimState();
    }
    if (s.gameState === STATE.PLAYING && gameState === STATE.PAUSED && this.netRole === "client" && performance.now() - (net._pauseSyncTs || 0) > 350) {
      clientLocalPauseOpen = false;
      document.getElementById("pause-screen")?.classList.add("hidden");
      document.getElementById("client-pause-screen")?.classList.add("hidden");
      music.setDuck(1.0);
      gameState = STATE.PLAYING;
      if (!document.hidden && !window.YaBridge?.isAudioBlocked()) {
        window.YaBridge?.gameplayStart();
      }
    }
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
    if (this.player.rollTimer > 0)
      this.player.rollTimer = Math.max(0, this.player.rollTimer - dt);
    if ((this.player.drinkTimer || 0) > 0)
      this.player.drinkTimer = Math.max(0, this.player.drinkTimer - dt);
    if (this.player.hurtBlink > 0)
      this.player.hurtBlink = Math.max(0, this.player.hurtBlink - dt);
    if (this.player.castAnim > 0)
      this.player.castAnim = Math.max(0, this.player.castAnim - dt);
    if (this.player.shootAnim > 0)
      this.player.shootAnim = Math.max(0, this.player.shootAnim - dt);
    if ((this.player.shootStance || 0) > 0 && (this.player.shootAnim || 0) <= 0 && !this.player.brimCharging && (this.player.brimFireTimer || 0) <= 0)
      this.player.shootStance = Math.max(0, this.player.shootStance - dt * 3.4);
    if (this.player.brimFireTimer > 0)
      this.player.brimFireTimer = Math.max(0, this.player.brimFireTimer - dt);
    if (this.player.hurtAnim > 0)
      this.player.hurtAnim = Math.max(0, this.player.hurtAnim - dt);

    const room = this.currentRoom;
    if (room && room.trapdoor && !room.trapdoor.closed && (room.trapdoor.openAnim ?? 1) < 1) {
      room.trapdoor.openAnim = Math.min(1, (room.trapdoor.openAnim || 0) + dt / 0.85);
    }
    for (const rp of this.remotePlayers) {
      if (rp.rollTimer > 0)
        rp.rollTimer = Math.max(0, rp.rollTimer - dt);
      if ((rp.drinkTimer || 0) > 0) {
        rp.drinkTimer = Math.max(0, rp.drinkTimer - dt);
        if (Math.random() < dt * 12) {
          this.spawnParticles(rp.x + randRange(-8, 8), rp.y + randRange(-8, 8), "#ffd166", 1, 50);
        }
      }
      if (rp.hurtBlink > 0)
        rp.hurtBlink = Math.max(0, rp.hurtBlink - dt);
      if (rp.hurtAnim > 0)
        rp.hurtAnim = Math.max(0, rp.hurtAnim - dt);
      if (rp.shootAnim > 0)
        rp.shootAnim = Math.max(0, rp.shootAnim - dt);
      if ((rp.shootStance || 0) > 0 && (rp.shootAnim || 0) <= 0 && !rp.brimCharging && (rp.brimFireTimer || 0) <= 0)
        rp.shootStance = Math.max(0, rp.shootStance - dt * 3.4);
      if (rp.brimFireTimer > 0)
        rp.brimFireTimer = Math.max(0, rp.brimFireTimer - dt);
      if (rp.castAnim > 0)
        rp.castAnim = Math.max(0, rp.castAnim - dt);
      if (this.netRole === "client" && rp.slot === this.mySlot && room) {
        // Клиентское предсказание движения своего героя — 0 мс задержки отклика на управление
        const clLocalPaused =
          typeof clientLocalPauseOpen !== "undefined" && clientLocalPauseOpen;
        const { mx, my } = clLocalPaused ? { mx: 0, my: 0 } : getMoveInput();
        const { sx, sy } = clLocalPaused ? { sx: 0, sy: 0 } : getShootInput();
        const mlen = Math.hypot(mx, my);

        if (rp.rollTimer <= 0 && (rp.drinkTimer || 0) <= 0) {
          const haste =
            (rp.hasteTimer > 0 ? 1.45 : 1) *
            (rp.bkbTimer > 0 ? rp.bkbSpeedBonus || 1 : 1) *
            ((rp.slowTimer || 0) > 0 && rp.bkbTimer <= 0 ? 0.76 : 1);
          if (mlen > 0) {
            rp.vx +=
              ((mx / mlen) * rp.speed * haste - rp.vx) *
              Math.min(1, dt * 13);
            rp.vy +=
              ((my / mlen) * rp.speed * haste - rp.vy) *
              Math.min(1, dt * 13);
            const clAtkLocked =
              (rp.brimFireTimer || 0) > 0 ||
              rp.brimCharging ||
              (rp.shootAnim || 0) > 0 ||
              (rp.castAnim || 0) > 0;
            if (sx === 0 && sy === 0 && !clAtkLocked) {
              rp.faceX = mx / mlen;
              rp.faceY = my / mlen;
            }
          } else {
            rp.vx *= Math.pow(0.002, dt);
            rp.vy *= Math.pow(0.002, dt);
          }
          if ((sx !== 0 || sy !== 0) && (rp.brimFireTimer || 0) <= 0) {
            const slen = Math.hypot(sx, sy);
            rp.faceX = sx / slen;
            rp.faceY = sy / slen;
            rp.shootStance = Math.min(1, (rp.shootStance || 0) + dt * 11);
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
          if (err > 220 || rp.rollTimer > 0) {
            const kSnap = rp.rollTimer > 0 ? kOther : 1;
            rp.x += (rp._tx - rp.x) * kSnap;
            rp.y += (rp._ty - rp.y) * kSnap;
          } else if (err > 3) {
            const pullRate = mlen > 0 ? (err > 70 ? 8 : 4.5) : 14;
            const kPull = 1 - Math.exp(-pullRate * dt);
            rp.x += (rp._tx - rp.x) * kPull;
            rp.y += (rp._ty - rp.y) * kPull;
          }
        }
      } else {
        lerpEnt(rp);
      }
    }

    if ((this.timeFreezeTimer || 0) > 0) {
      this.timeFreezeTimer = Math.max(0, this.timeFreezeTimer - dt);
    }
    if (this.netRole === "client") {
      const me = this.getLocalPlayer();
      if (me) {
        me.restartHold =
          gameState === STATE.PLAYING &&
          !window.YaBridge?.isAudioBlocked() &&
          isActionDown("restart") &&
          !rHoldLocked;
      }
      const allHoldCl =
        (this.coopRestartTotal || 0) > 0 &&
        (this.coopRestartHolders || 0) >= (this.coopRestartTotal || 1);
      if (allHoldCl) {
        this.coopRestartTimer = Math.min(R_HOLD_DURATION, (this.coopRestartTimer || 0) + dt);
      } else if ((this.coopRestartTimer || 0) > 0) {
        this.coopRestartTimer = Math.max(0, this.coopRestartTimer - dt * 2.8);
      }
    }
    const clientFrozen = (this.timeFreezeTimer || 0) > 0;
    if (room) {
      for (const e of room.enemies) {
        if (!clientFrozen) {
          lerpEnt(e);
          if ((e.atkWindup || 0) > 0) e.atkWindup = Math.max(0, e.atkWindup - dt);
          if ((e.atkStrike || 0) > 0) e.atkStrike = Math.max(0, e.atkStrike - dt);
          if ((e.stunTimer || 0) > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
          if ((e.phase2Anim || 0) > 0) e.phase2Anim = Math.max(0, e.phase2Anim - dt);
        }
        if ((e.hitFlash || 0) > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      }
      for (const pk of room.pickups || []) {
        if ((pk.kind === "chest_wood" || pk.kind === "chest_gold") && pk.opened) {
          if ((pk.openAnim || 0) < 1) pk.openAnim = Math.min(1, (pk.openAnim || 0) + dt / 0.56);
          if ((pk.openGlow || 0) > 0) pk.openGlow = Math.max(0, pk.openGlow - dt);
        }
      }
    }

    for (const tr of this.tears) {
      tr.x = clamp(tr.x + (tr.vx || 0) * dt, WALL_X, CANVAS_W - WALL_X);
      tr.y = clamp(tr.y + (tr.vy || 0) * dt, WALL_Y, CANVAS_H - WALL_Y);
    }
    if (!clientFrozen) {
      for (const s of this.enemyShots) {
        s.x = clamp(s.x + (s.vx || 0) * dt, WALL_X, CANVAS_W - WALL_X);
        s.y = clamp(s.y + (s.vy || 0) * dt, WALL_Y, CANVAS_H - WALL_Y);
      }
      for (const hz of this.hazards || []) {
        if (!hz) continue;
        if ((hz.timer || 0) > 0) {
          hz.timer = Math.max(0, hz.timer - dt);
        } else if ((hz.active || 0) > 0) {
          hz.active = Math.max(0, hz.active - dt);
          if (hz.kind === "line_wave") {
            const spd = hz.speed || 360;
            hz.x = clamp(hz.x + Math.cos(hz.angle || 0) * spd * dt, WALL_X - 12, CANVAS_W - WALL_X + 12);
            hz.y = clamp(hz.y + Math.sin(hz.angle || 0) * spd * dt, WALL_Y - 12, CANVAS_H - WALL_Y + 12);
          } else if (hz.kind === "orb_hazard") {
            hz.angle = (hz.angle || 0) + (hz.rotSpeed || 8.5) * dt;
            hz.x = clamp(hz.x + (hz.vx || 0) * dt, WALL_X + 16, CANVAS_W - WALL_X - 16);
            hz.y = clamp(hz.y + (hz.vy || 0) * dt, WALL_Y + 16, CANVAS_H - WALL_Y - 16);
          }
        }
      }
    }
    for (const b of this.bombs) b.fuse = Math.max(0, b.fuse - dt);
    for (const sw of this.shockwaves) {
      sw.life = Math.max(0, sw.life - dt);
      if (sw.maxR && sw.maxLife) {
        sw.r = sw.maxR * (1 - clamp(sw.life / sw.maxLife, 0, 1));
      }
    }
    for (const b of this.beams) b.life = Math.max(0, b.life - dt);
    for (const av of this.abilityVfx) {
      av.life = Math.max(0, av.life - dt);
      if (av.followOwner) {
        const fSlot = av.ownerSlot || 0;
        const fOwner = fSlot === 0 ? this.player : this.getPlayerBySlot(fSlot) || this.player;
        if (fOwner && fOwner.alive !== false && !fOwner.isGhost) {
          av.x = fOwner.x;
          av.y = fOwner.y;
        }
      }
    }
    for (const arc of this.lightningArcs)
      arc.life = Math.max(0, arc.life - dt);
  }

  loadTutorialFloor(startStep = 0) {
    this.floorIndex = 0;
    this.floorModId = null;
    this.inFinalArena = false;
    this.finalEndingId = null;
    this.bannerTimer = 0;
    document.getElementById("banner")?.classList.remove("show");

    const mainRoom = {
      gx: 0,
      gy: 0,
      type: "start",
      visited: true,
      cleared: true,
      secretFound: true,
      doors: {
        N: null,
        S: null,
        E: { targetKey: "1,0", targetType: "secret", secret: true, opened: false },
        W: null,
      },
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

    const secretRoom = {
      gx: 1,
      gy: 0,
      type: "secret",
      visited: false,
      cleared: true,
      secretFound: false,
      doors: {
        N: null,
        S: null,
        E: null,
        W: { targetKey: "0,0", targetType: "start", secret: true, opened: false },
      },
      obstacles: [],
      enemies: [],
      pickups: [
        { kind: "coin", x: CANVAS_W / 2 - 42, y: CANVAS_H / 2 + 12 },
        { kind: "coin", x: CANVAS_W / 2 + 42, y: CANVAS_H / 2 + 12 },
      ],
      pedestals: [
        {
          x: CANVAS_W / 2 - 115,
          y: CANVAS_H / 2 - 22,
          item: ITEMS_BY_ID.get("ember_hearth") || ITEMS_DB[0],
          price: 0,
          taken: false,
        },
        {
          x: CANVAS_W / 2 + 115,
          y: CANVAS_H / 2 - 22,
          item: ITEMS_BY_ID.get("glacier_eye") || ITEMS_DB[1],
          price: 0,
          taken: false,
        },
      ],
      decals: [],
      bombs: [],
      trapdoor: { x: CANVAS_W / 2, y: CANVAS_H / 2 + 102, readyTimer: 0.4 },
      endingPortals: [],
      rerollMachine: null,
      altar: null,
    };

    this.rooms = new Map([
      ["0,0", mainRoom],
      ["1,0", secretRoom],
    ]);
    this.currentRoomKey = "0,0";
    if (!Array.isArray(mainRoom.bombs)) mainRoom.bombs = [];
    this.tears = [];
    this.beams = [];
    this.enemyShots = [];
    this.bombs = mainRoom.bombs;
    this.particles = [];
    this.dyingEnemies = [];
    this.lightningArcs = [];
    this.shockwaves = [];
    this.abilityVfx = [];
    this.hazards = [];
    this.floatingTexts = [];
    this.roomTransition = 0.25;

    const p = this.player;
    p.x = WALL_X + 135;
    p.y = CANVAS_H / 2;
    p.vx = 0;
    p.vy = 0;
    p.faceX = 1;
    p.faceY = 0;

    this.tutorial = {
      step: 0,
      totalSteps: 7,
      movedDist: 0,
      lastX: p.x,
      lastY: p.y,
      perfectRolls: 0,
      castCount: 0,
      upgradedSkill: false,
      drankEstus: false,
      secretOpened: false,
      itemsPicked: 0,
      stepDoneDelay: 0,
      hintTimer: 0,
      hudSig: "",
    };

    this.setupTutorialStep(clamp(startStep || 0, 0, 6));
  }

  setupTutorialStep(stepIdx) {
    if (!this.isTutorial || !this.tutorial) return;
    const tut = this.tutorial;
    const p = this.player;
    tut.step = stepIdx;
    tut.stepDoneDelay = 0;
    tut.hintTimer = 0;
    tut.hudSig = "";

    const mainRoom = this.rooms.get("0,0");
    const secretRoom = this.rooms.get("1,0");
    if (mainRoom) mainRoom.bombs = [];
    if (secretRoom) secretRoom.bombs = [];
    this.tears = [];
    this.beams = [];
    this.enemyShots = [];
    this.bombs = (stepIdx < 6 ? mainRoom : this.currentRoom)?.bombs || [];
    this.hazards = [];
    this.abilityVfx = [];
    const addRock = (room, c, r) => {
      const wp = tileToWorld(c, r);
      room.obstacles.push({
        kind: "rock",
        x: wp.x - TILE_W * 0.44,
        y: wp.y - TILE_H * 0.44,
        w: TILE_W * 0.88,
        h: TILE_H * 0.88,
      });
    };

    if (stepIdx < 6) {
      this.currentRoomKey = "0,0";
      mainRoom.enemies = [];
      mainRoom.obstacles = [];
      mainRoom.pickups = [];
      mainRoom.pedestals = [];
      mainRoom.cleared = true;
    }

    p.pyro = !!this.charConfig.pyro;
    p.skadi = !!this.charConfig.skadi;
    p.desolator = false;
    p.mana = p.maxMana;
    p.stamina = p.maxStamina;
    for (const ab of p.abilities || []) {
      if (!ab) continue;
      if (stepIdx >= 3) ab.level = Math.max(1, ab.level || 0);
      ab.cd = 0;
    }

    if (stepIdx === 0) {
      tut.movedDist = 0;
      p.x = WALL_X + 135;
      p.y = CANVAS_H / 2;
      tut.lastX = p.x;
      tut.lastY = p.y;
      const g1 = createEnemy("gaper", CANVAS_W - WALL_X - 150, CANVAS_H / 2 - 85, 0, 1, false);
      const g2 = createEnemy("gaper", CANVAS_W - WALL_X - 150, CANVAS_H / 2 + 85, 0, 1, false);
      g1.hp = g1.maxHp = 11;
      g2.hp = g2.maxHp = 11;
      g1.speed = 56;
      g2.speed = 56;
      mainRoom.enemies.push(g1, g2);
      mainRoom.cleared = false;
    } else if (stepIdx === 1) {
      tut.perfectRolls = 0;
      p.x = WALL_X + 155;
      p.y = CANVAS_H / 2;
      const tur = createEnemy("turret", CANVAS_W - WALL_X - 125, CANVAS_H / 2, 0, 1, false);
      tur.name = "Учебный Обелиск";
      tur.hp = tur.maxHp = 999;
      tur.isTutTurret = true;
      tur.shootTimer = 0.65;
      mainRoom.enemies.push(tur);
      mainRoom.cleared = false;
    } else if (stepIdx === 2) {
      p.x = WALL_X + 110;
      p.y = CANVAS_H / 2;
      addRock(mainRoom, 6, 2);
      addRock(mainRoom, 6, 3);
      addRock(mainRoom, 6, 4);
      const sp = createEnemy("spitter", CANVAS_W - WALL_X - 135, CANVAS_H / 2 - 90, 0, 1, false);
      const bat = createEnemy("cave_bat", CANVAS_W - WALL_X - 135, CANVAS_H / 2 + 95, 0, 1, false);
      sp.hp = sp.maxHp = 14;
      bat.hp = bat.maxHp = 12;
      mainRoom.enemies.push(sp, bat);
      mainRoom.cleared = false;
    } else if (stepIdx === 3) {
      tut.castCount = 0;
      p.x = WALL_X + 145;
      p.y = CANVAS_H / 2;
      p.hasteTimer = 4.5;
      p.slowTimer = 2.6;
      const e1 = createEnemy("gaper", CANVAS_W - WALL_X - 165, CANVAS_H / 2 - 70, 0, 1, false);
      const e2 = createEnemy("gaper", CANVAS_W - WALL_X - 165, CANVAS_H / 2 + 70, 0, 1, false);
      e1.hp = e1.maxHp = 26;
      e2.hp = e2.maxHp = 26;
      e1.speed = 46;
      e2.speed = 46;
      e1.armorBroken = true;
      e1.burnTimer = 4.5;
      e2.poisonTimer = 4.5;
      e2.slowTimer = 4.5;
      mainRoom.enemies.push(e1, e2);
      mainRoom.cleared = false;
    } else if (stepIdx === 4) {
      tut.upgradedSkill = false;
      tut.drankEstus = false;
      p.x = CANVAS_W / 2;
      p.y = CANVAS_H / 2;
      p.skillPoints = Math.max(1, p.skillPoints || 0);
      if (p.maxHp > 0) {
        p.hp = Math.max(2, p.maxHp - 2);
      } else {
        p.soulHearts = Math.max(2, (p.soulHearts || 6) - 2);
      }
      p.estus = Math.max(2, p.estus || 0);
    } else if (stepIdx === 5) {
      tut.secretOpened = !!(mainRoom.doors.E && mainRoom.doors.E.opened);
      p.x = CANVAS_W / 2;
      p.y = CANVAS_H / 2;
      p.bombs = Math.max(3, p.bombs || 0);
    } else if (stepIdx === 6) {
      if (mainRoom.doors.E) mainRoom.doors.E.opened = true;
      if (secretRoom.doors.W) secretRoom.doors.W.opened = true;
      secretRoom.secretFound = true;
      secretRoom.visited = true;
      this.currentRoomKey = "1,0";
      p.x = WALL_X + 100;
      p.y = CANVAS_H / 2;
    }
    this.updateHUD();
    this.syncTutorialHud();
  }

  getTutorialStepInfo() {
    const tut = this.tutorial;
    if (!tut) return null;
    const mob = isMobileLayout();
    const kMove = mob ? "левый джойстик" : `${formatKeyCode(keybinds.moveUp)}${formatKeyCode(keybinds.moveLeft)}${formatKeyCode(keybinds.moveDown)}${formatKeyCode(keybinds.moveRight)}`;
    const kShoot = mob ? "правый джойстик" : "Стрелки";
    const kRoll = mob ? "кнопку Переката" : `[${formatKeyCode(keybinds.roll)}]`;
    const kAb0 = mob ? "кнопку 1-го навыка" : `[${formatKeyCode(keybinds.ab0)}]`;
    const kEstus = mob ? "кнопку фляги" : `[${formatKeyCode(keybinds.estus)}]`;
    const kBomb = mob ? "кнопку Бомбы" : `[${formatKeyCode(keybinds.bomb)}]`;

    const room = this.currentRoom;
    const enemiesLeft = room ? room.enemies.length : 0;

    if (tut.step === 0) {
      const moveOk = tut.movedDist >= 90;
      const killOk = enemiesLeft === 0;
      return {
        title: "Движение и стрельба",
        desc: `Двигайся (${kMove}) и стреляй (${kShoot}), чтобы победить учебных врагов.`,
        tasks: [
          { done: moveOk, text: "Пройди по комнате" },
          { done: killOk, text: `Победи врагов (${2 - enemiesLeft}/2)` },
        ],
        complete: moveOk && killOk,
      };
    }
    if (tut.step === 1) {
      const ok = (tut.perfectRolls || 0) >= 1;
      return {
        title: "Идеальный перекат и Контратака",
        desc: `Нажми ${kRoll} прямо СКВОЗЬ летящий снаряд обелиска — получишь синюю вспышку, ману и суперкрит ×2.5!`,
        tasks: [{ done: ok, text: `Идеальный перекат (${Math.min(1, tut.perfectRolls || 0)}/1)` }],
        complete: ok,
      };
    }
    if (tut.step === 2) {
      const ok = enemiesLeft === 0;
      return {
        title: "Укрытия и Летучие мыши",
        desc: "Зелёный стрелок не пробивает камни и обходит их, а фиолетовая мышь стреляет НАД блоками. Победи обоих!",
        tasks: [{ done: ok, text: `Победи стрелка и мышь (${2 - enemiesLeft}/2)` }],
        complete: ok,
      };
    }
    if (tut.step === 3) {
      const castOk = (tut.castCount || 0) >= 1;
      const killOk = enemiesLeft === 0;
      const kAbAll = mob
        ? "любую кнопку навыка"
        : `[${formatKeyCode(keybinds.ab0)} / ${formatKeyCode(keybinds.ab1)} / ${formatKeyCode(keybinds.ab2)}]`;
      return {
        title: "Способности и иконки эффектов",
        desc: `Открыты все 3 навыка! Наведи/удержи ${kAbAll} для показа 3D-радиуса и примени способность. Следи за иконками эффектов над врагами и внизу над навыками.`,
        tasks: [
          { done: castOk, text: "Примени любую способность" },
          { done: killOk, text: `Добей врагов под эффектами (${2 - enemiesLeft}/2)` },
        ],
        complete: castOk && killOk,
      };
    }
    if (tut.step === 4) {
      const upOk = !!tut.upgradedSkill;
      const healOk = !!tut.drankEstus;
      return {
        title: "Прокачка (+) и Нектар Пепла",
        desc: `Нажми золотой «+» над способностью, чтобы прокачать её, и выпей Нектар (${kEstus}) для лечения.`,
        tasks: [
          { done: upOk, text: "Прокачай навык кнопкой «+»" },
          { done: healOk, text: `Выпей Нектар Пепла ${kEstus}` },
        ],
        complete: upOk && healOk,
      };
    }
    if (tut.step === 5) {
      const openOk = !!tut.secretOpened;
      const inSec = this.currentRoomKey === "1,0";
      return {
        title: "Бомбы и Секретная стена",
        desc: `Подойди к треснувшей правой стене, поставь бомбу ${kBomb} и войди в открывшийся проход!`,
        tasks: [
          { done: openOk, text: "Взорви трещину справа" },
          { done: inSec, text: "Войди в Секретную комнату" },
        ],
        complete: openOk && inSec,
      };
    }
    const picked = tut.itemsPicked || 0;
    return {
      title: "Артефакты, Синергия и Финал",
      desc: "Подбери оба артефакта (Огонь + Лёд = Синергия «Термошок»!), затем встань в золотой люк-портал, чтобы завершить обучение.",
      tasks: [
        { done: picked >= 2, text: `Собери оба артефакта (${Math.min(2, picked)}/2)` },
        { done: false, text: "Войди в люк-портал (или нажми «Завершить»)" },
      ],
      complete: false,
    };
  }

  updateTutorial(dt) {
    const tut = this.tutorial;
    if (!tut) return;
    const p = this.player;
    const room = this.currentRoom;

    const stepDist = Math.hypot(p.x - tut.lastX, p.y - tut.lastY);
    tut.movedDist += stepDist;
    tut.lastX = p.x;
    tut.lastY = p.y;

    if (tut.step === 1) {
      p.stamina = Math.min(p.maxStamina, p.stamina + 48 * dt);
      for (const e of room.enemies) {
        if (e.isTutTurret) {
          e.hp = e.maxHp;
          if ((e._tutShotLockTimer || 0) > 0) {
            e._tutShotLockTimer = Math.max(0, e._tutShotLockTimer - dt);
          }
          if (e.shootTimer > 1.25) e.shootTimer = 1.25;
          if (e.shootTimer <= 0.08 && (e._tutShotLockTimer || 0) <= 0) {
            e._tutShotLockTimer = 0.2;
            const a = Math.atan2(p.y - e.y, p.x - e.x);
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * 215,
              vy: Math.sin(a) * 215,
              r: 9,
              color: "#ff4d6d",
              overRocks: true,
              life: 3.0,
            });
            e.shootTimer = 1.35;
            sfx.enemy("turret", "attack");
          }
        }
      }
    } else if (tut.step === 3) {
      if (p.mana < 45) p.mana = Math.min(p.maxMana, p.mana + 35 * dt);
    } else if (tut.step === 4) {
      if (!tut.upgradedSkill && (p.skillPoints || 0) <= 0) p.skillPoints = 1;
      if (!tut.drankEstus && (p.estus || 0) <= 0) p.estus = 1;
    } else if (tut.step === 5) {
      if (!tut.secretOpened && (p.bombs || 0) <= 0 && this.bombs.length === 0) {
        p.bombs = 2;
      }
      tut.hintTimer -= dt;
      if (!tut.secretOpened && tut.hintTimer <= 0) {
        tut.hintTimer = 1.85;
        this.addFloatText(
          CANVAS_W - WALL_X - 58,
          CANVAS_H / 2 - 22,
          isMobileLayout()
            ? "ТРЕЩИНА · БОМБА"
            : `ТРЕЩИНА · [${formatKeyCode(keybinds.bomb)}]`,
          "#ffd166",
        );
        this.spawnParticles(CANVAS_W - WALL_X - 8, CANVAS_H / 2, "#ffd166", 6, 65);
      }
    }

    const info = this.getTutorialStepInfo();
    if (info && info.complete) {
      if (tut.stepDoneDelay <= 0) {
        tut.stepDoneDelay = 1.05;
        sfx.levelUp();
        this.spawnParticles(p.x, p.y, "#80ed99", 24, 175);
        this.addFloatText(p.x, p.y - 34, "ЭТАП ПРОЙДЕН!", "#80ed99");
      } else {
        tut.stepDoneDelay -= dt;
        if (tut.stepDoneDelay <= 0) {
          if (tut.step < tut.totalSteps - 1) {
            this.setupTutorialStep(tut.step + 1);
          } else {
            completeTutorialRun();
          }
        }
      }
    }

    this.syncTutorialHud();
  }

  syncTutorialOffsets() {
    const el = document.getElementById("tutorial-hud");
    const statusBar = document.getElementById("hud-status-bar");
    const bannerEl = document.getElementById("banner");
    const spPill = document.getElementById("skill-points-pill");
    if (!el || el.classList.contains("hidden")) {
      if (el) {
        el.style.top = "";
        el.style.bottom = "";
      }
      if (statusBar) statusBar.style.top = "";
      if (bannerEl) bannerEl.style.top = "";
      if (spPill) spPill.style.bottom = "";
      return;
    }
    const mob = isMobileLayout();
    if (mob) {
      // На телефоне плашка обучения живёт внизу по центру — верхний HUD и описания предметов полностью свободны
      el.style.top = "";
      el.style.bottom = "";
      if (statusBar) statusBar.style.top = "";
      if (bannerEl) bannerEl.style.top = "";
      if (typeof syncBottomHudOffsets === "function") syncBottomHudOffsets();
      return;
    }
    el.style.bottom = "";
    const hudTop = document.getElementById("hud-top");
    const topRect = hudTop ? hudTop.getBoundingClientRect() : null;
    if (topRect && topRect.bottom > 0) {
      el.style.top = `${Math.round(topRect.bottom + 10)}px`;
    }
    const tutRect = el.getBoundingClientRect();
    if (tutRect.bottom > 0) {
      if (statusBar) statusBar.style.top = "";
      if (bannerEl) bannerEl.style.top = `${Math.round(tutRect.bottom + 8)}px`;
    }
    if (typeof syncBottomHudOffsets === "function") syncBottomHudOffsets();
  }

  syncTutorialHud() {
    let el = document.getElementById("tutorial-hud");
    if (!this.isTutorial || !this.tutorial || gameState !== STATE.PLAYING) {
      if (el) el.classList.add("hidden");
      this.syncTutorialOffsets();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "tutorial-hud";
      el.className = "tutorial-hud";
      document.getElementById("game-shell")?.appendChild(el);
    }
    const info = this.getTutorialStepInfo();
    if (!info) return;
    const sig = `${this.tutorial.step}|${info.tasks.map((t) => `${t.done ? 1 : 0}:${t.text}`).join("|")}|${isMobileLayout() ? 1 : 0}`;
    if (this.tutorial.hudSig === sig && !el.classList.contains("hidden")) return;
    this.tutorial.hudSig = sig;

    const isLast = this.tutorial.step >= this.tutorial.totalSteps - 1;
    const skipLabel = tutorialLaunchedFromPlay
      ? "Пропустить → В игру"
      : "Выйти в меню";
    el.classList.remove("hidden");
    el.innerHTML =
      `<div class="tut-hud-top">` +
        `<span class="tut-step-badge">ОБУЧЕНИЕ · ${this.tutorial.step + 1} / ${this.tutorial.totalSteps}</span>` +
        `<span class="tut-step-title">${escapeTipText(info.title)}</span>` +
        `<div class="tut-hud-btns">` +
          `<button type="button" class="tut-mini-btn" id="btn-tut-next">${isLast ? "Завершить ✓" : "Далее →"}</button>` +
          `<button type="button" class="tut-mini-btn skip-primary" id="btn-tut-skip">${skipLabel}</button>` +
        `</div>` +
      `</div>` +
      `<div class="tut-hud-desc">${escapeTipText(info.desc)}</div>` +
      `<div class="tut-tasks-row">` +
        info.tasks
          .map(
            (tk) =>
              `<span class="tut-task-chip ${tk.done ? "done" : ""}">${tk.done ? "✓" : "○"} ${escapeTipText(tk.text)}</span>`,
          )
          .join("") +
      `</div>`;

    el.querySelector("#btn-tut-next")?.addEventListener("click", () => {
      sfx.coin();
      if (isLast) completeTutorialRun();
      else this.setupTutorialStep(this.tutorial.step + 1);
    });
    el.querySelector("#btn-tut-skip")?.addEventListener("click", () => {
      sfx.coin();
      skipTutorialRun();
    });
    requestAnimationFrame(() => this.syncTutorialOffsets());
  }

  loadFloor(index) {
    this._floorTransitionPending = false;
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
    for (const rm of this.rooms.values()) separateRoomLoot(rm);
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
    this.player.runeArmorActive = !!this.player.runeArmor;
    this.player._mirageRoomHeals = 0;
    this.reviveGhosts();
    if (this._flowCache) this._flowCache.clear();

    for (const rp of this.remotePlayers) {
      if (!rp.alive) continue;
      const [ox, oy] = offsets[rp.slot % offsets.length];
      rp.isGhost = false;
      if (index === 0 || !fragile) {
        rp.estus = rp.maxEstus;
      }
      rp.mantleActive = !!rp.holyMantle;
      rp.runeArmorActive = !!rp.runeArmor;
      rp._mirageRoomHeals = 0;
      rp.x = CANVAS_W / 2 + ox;
      rp.y = CANVAS_H / 2 + oy;
      rp.vx = 0;
      rp.vy = 0;
    }

    this.tears = [];
    this.beams = [];
    this.enemyShots = [];
    const startRmBombs = this.currentRoom;
    if (startRmBombs) startRmBombs.bombs = [];
    this.bombs = startRmBombs ? startRmBombs.bombs : [];
    this.shockwaves = [];
    this.abilityVfx = [];
    this.dyingEnemies = [];
    this.endAnimTimer = 0;
    this.endAnimElapsed = 0;
    this.endAnimKind = null;
    if (this.player) {
      this.player.animState = null;
      this.player.deathFall = 0;
      this.player.drinkTimer = 0;
      this.player.drinkHealed = false;
      this.player.castAnim = 0;
      this.player.castAbilityId = null;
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
    if (gameState === STATE.PLAYING) saveRunSnapshot(this, "floor");
  }

  enterFinalArena(endingId) {
    this.inFinalArena = true;
    this.finalEndingId = endingId;
    if (typeof music !== "undefined" && music) music.play("final");
    const end = ENDINGS[endingId] || ENDINGS.mother;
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
      bombs: [],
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
    this.player.runeArmorActive = !!this.player.runeArmor;
    this.player._mirageRoomHeals = 0;
    for (const rp of this.remotePlayers) {
      if (!rp.alive) continue;
      const [ox, oy] = offsets[rp.slot % offsets.length];
      rp.x = CANVAS_W / 2 + ox;
      rp.y = CANVAS_H - 115 + oy;
      rp.vx = 0;
      rp.vy = 0;
      rp.rollTimer = 0;
      rp.mantleActive = !!rp.holyMantle;
      rp.runeArmorActive = !!rp.runeArmor;
      rp._mirageRoomHeals = 0;
    }

    this.tears = [];
    this.beams = [];
    this.enemyShots = [];
    this.bombs = arenaRoom.bombs;
    this.shockwaves = [];
    this.abilityVfx = [];
    this.dyingEnemies = [];
    this.endAnimTimer = 0;
    this.endAnimElapsed = 0;
    this.endAnimKind = null;
    if (this.player) {
      this.player.animState = null;
      this.player.deathFall = 0;
      this.player.drinkTimer = 0;
      this.player.drinkHealed = false;
      this.player.castAnim = 0;
      this.player.castAbilityId = null;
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
    if (gameState === STATE.PLAYING) saveRunSnapshot(this, "final_arena");
  }

  get currentRoom() {
    return this.rooms.get(this.currentRoomKey);
  }

  getFloorTitle() {
    if (this.isTutorial) return "Обучение · Зал подготовки";
    if (this.inFinalArena) return (ENDINGS[this.finalEndingId] || ENDINGS.mother).bossName;
    const theme = FLOOR_THEMES[this.floorIndex % FLOOR_THEMES.length];
    return (
      theme.name +
      (this.floorIndex >= FLOOR_THEMES.length
        ? ` NG+${Math.floor(this.floorIndex / FLOOR_THEMES.length)}`
        : "")
    );
  }

  showBanner(title, sub = "", color = "#ffd166", localOnly = false) {
    const el = document.getElementById("banner");
    const t = document.getElementById("banner-title");
    t.textContent = title;
    t.style.color = color;
    document.getElementById("banner-sub").textContent = sub;
    el.classList.add("show");
    this.bannerTimer = 2.6;
    if (!localOnly && this.netRole === "host") {
      net.sendBanner(title, sub, color);
    }
  }

  showBannerFor(actor, title, sub = "", color = "#ffd166", sfxKind = null) {
    if (!actor || actor.slot === 0 || this.netRole === "none") {
      if (sfxKind === "item" && typeof sfx !== "undefined" && sfx.item) sfx.item();
      this.showBanner(title, sub, color, true);
    } else if (this.netRole === "host") {
      net.sendBannerToSlot(actor.slot, title, sub, color, sfxKind);
    }
  }

  shake(mag, dur) {
    if (!gameSettings.screenShake) {
      this.shakeTimer = 0;
      this.shakeMag = 0;
      this.camKick = 0;
      return;
    }
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTimer = Math.max(this.shakeTimer, dur);
    this.shakeMaxDur = Math.max(this.shakeMaxDur || 0.1, dur);
    this.camKick = Math.max(this.camKick || 0, clamp(mag / 18, 0, 0.48));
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
    const pScale = clamp((gameSettings.gfxParticles || 100) / 100, 0.25, 1.0);
    const scaledCount = count <= 0 ? 0 : Math.max(1, Math.round(count * pScale));
    const MAX_PARTICLES = Math.max(45, Math.round(140 * pScale));
    const roomLeft = MAX_PARTICLES - this.particles.length;
    if (roomLeft < scaledCount) {
      const drop = Math.min(this.particles.length, scaledCount - roomLeft);
      if (drop > 0) this.particles.splice(0, drop);
    }
    const n = Math.min(scaledCount, 28);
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
    } else {
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const prev = this.floatingTexts[i];
        if (
          prev.text === text &&
          prev.life > 0.8 &&
          Math.hypot(prev.x - x, prev.y - y) < 60
        ) {
          prev.life = 0.95;
          return;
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
    return actor.abilities.some((ab) => ab && ab.level < 5);
  }

  grantLevelPointTo(actor) {
    if (!actor || actor.alive === false) return;
    if (this.hasUpgradableAbility(actor)) {
      actor.skillPoints = (actor.skillPoints || 0) + 1;
    } else {
      // Если все 3 способности уже максимального 5 ур. — автоусиление «Сила Пепла»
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
      p.nextLevelSouls = Math.round(p.nextLevelSouls * 1.18 + 38);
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

  canUpgradeAbilitySlot(actor, slotIdx) {
    if (!actor || actor.alive === false || actor.isGhost) return false;
    if ((actor.skillPoints || 0) <= 0) return false;
    const slots = actor.abilities || [];
    const slot = slots[slotIdx];
    if (!slot || slot.level >= 5) return false;
    const lastSlot = actor.lastUpgradedSlot;
    if (lastSlot !== undefined && lastSlot !== null && lastSlot === slotIdx) {
      const otherAvailable = slots.some(
        (s, idx) => idx !== slotIdx && s && s.level < 5,
      );
      if (otherAvailable) return false;
    }
    return true;
  }

  handleAbilityKey(slotIdx) {
    const me = this.getLocalPlayer();
    if (!me || me.isGhost) return;
    if (this.canUpgradeAbilitySlot(me, slotIdx)) {
      this.upgradeAbilitySlot(slotIdx);
      return;
    }
    this.castAbilitySlot(slotIdx);
  }

  handleAbilityButtonClick(slotIdx) {
    const me = this.getLocalPlayer();
    if (!me || me.isGhost) return;
    const slot = (me.abilities || [])[slotIdx];
    if (slot && slot.level === 0 && this.canUpgradeAbilitySlot(me, slotIdx)) {
      this.upgradeAbilitySlot(slotIdx);
      return;
    }
    this.castAbilitySlot(slotIdx);
  }

  upgradeAbilitySlot(slotIdx) {
    if (this.netRole === "client") {
      const me = this.getLocalPlayer();
      if (!this.canUpgradeAbilitySlot(me, slotIdx)) return;
      net.sendAction("upgrade", slotIdx);
      sfx.item();
      return;
    }
    this.upgradeAbilityFor(this.player, slotIdx);
  }

  upgradeAbilityFor(actor, slotIdx) {
    if (!this.canUpgradeAbilitySlot(actor, slotIdx)) return;
    const slot = (actor.abilities || [])[slotIdx];
    const def = ABILITIES_DB[slot.id];
    if (!def) return;

    actor.skillPoints--;
    slot.level = Math.min(5, slot.level + 1);
    actor.lastUpgradedSlot = slotIdx;
    if (this.isTutorial && this.tutorial && actor.slot === 0) {
      this.tutorial.upgradedSkill = true;
    }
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
    saveRunSnapshot(this, "ability_upgrade");
  }

  tryRoll() {
    if (this.netRole === "client") {
      const me = this.getLocalPlayer();
      if (!me || me.isGhost || (me.drinkTimer || 0) > 0 || (me.rollTimer || 0) > 0 || (me.rollCd || 0) > 0) return;
      const rollCostC = me.melee ? 20 : 26;
      if ((me.stamina || 0) < rollCostC) {
        const nowMs = performance.now();
        if (!me._noStamMsgMs || nowMs - me._noStamMsgMs > 900) {
          me._noStamMsgMs = nowMs;
          this.addFloatText(me.x, me.y - 26, "НЕТ ВЫНОСЛИВОСТИ", "#f59e0b");
        }
        return;
      }
      let { mx: rdx, my: rdy } = getMoveInput();
      if (rdx === 0 && rdy === 0) {
        rdx = me.faceX ?? 0;
        rdy = me.faceY ?? 1;
      }
      const rlen = Math.hypot(rdx, rdy) || 1;
      me.rollDx = rdx / rlen;
      me.rollDy = rdy / rlen;
      me.faceX = me.rollDx;
      me.faceY = me.rollDy;
      me.rollTimer = 0.32;
      me._locAnimUntil = performance.now() + 260;
      this.spawnParticles(me.x, me.y, "#d8c3a5", 8, 90);
      sfx.roll();
      net.queueRoll();
      return;
    }
    if (this.player.isGhost) return;
    const p = this.player;
    const rollCost = p.melee ? 20 : 26;
    if (p.rollTimer > 0 || p.rollCd > 0 || (p.drinkTimer || 0) > 0) return;
    if (p.stamina < rollCost) {
      const nowMs = performance.now();
      if (!p._noStamMsgMs || nowMs - p._noStamMsgMs > 900) {
        p._noStamMsgMs = nowMs;
        this.addFloatText(p.x, p.y - 26, "НЕТ ВЫНОСЛИВОСТИ", "#f59e0b");
      }
      return;
    }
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
    p.stamina = Math.max(0, p.stamina - rollCost);
    p.staminaRegenDelay = p.melee ? 0.35 : 0.65;
    if ((p.burnTimer || 0) > 0) {
      p.burnTimer = 0;
      this.addFloatText(p.x, p.y - 26, "ОГОНЬ ПОТУШЕН!", "#90e0ef");
    }
    sfx.roll();
    this.spawnParticles(p.x, p.y, "#e8d5b7", 12, 115);
    if (p.synergies && p.synergies.has("thorn_juggernaut")) {
      this.spawnThornRing(p, 6, 1.0);
    }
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
      me.drinkTimer = 0.68;
      me._locAnimUntil = performance.now() + 340;
      this.spawnParticles(me.x, me.y, "#ffd166", 10, 85);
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
    if (this.isTutorial && this.tutorial && actor.slot === 0) {
      this.tutorial.drankEstus = true;
    }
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
        actor.poisonTimer = 0;
        actor.burnTimer = 0;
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
    if (this.currentRoom && this.currentRoom.bombs !== this.bombs) {
      if (!Array.isArray(this.currentRoom.bombs)) this.currentRoom.bombs = this.bombs;
      else this.bombs = this.currentRoom.bombs;
    }
    this.bombs.push({ x: actor.x, y: actor.y, fuse: 1.55, armTimer: 0.22, ownerSlot: actor.slot || 0 });
    sfx.bombPlace();
  }

  castAbilitySlot(slotIdx) {
    if (this.netRole === "client") {
      const me = this.getLocalPlayer();
      if (!me || me.isGhost || (me.drinkTimer || 0) > 0) return;
      const slot = (me.abilities || [])[slotIdx];
      if (!slot || slot.level <= 0 || slot.cd > 0) return;
      const def = ABILITIES_DB[slot.id];
      const lvlManaMult = 1 + Math.max(0, (slot.level || 1) - 1) * 0.06;
      const reqMana = def ? Math.round(def.mana * lvlManaMult * (me.manaCostMult || 1)) : 0;
      if (!def || me.mana < reqMana) return;
      me.castAbilityId = slot.id;
      me.castMaxAnim = 0.44;
      me.castAnim = 0.44;
      me.shootAnim = Math.max(me.shootAnim || 0, 0.16);
      me._locAnimUntil = performance.now() + 300;
      net.sendAction("cast", slotIdx);
      sfx.ability(slot.id, 1.0, false);
      return;
    }
    this.castAbilityFor(this.player, slotIdx);
  }

  castAbilityFor(actor, slotIdx) {
    if (!actor || actor.isGhost || actor.alive === false || (actor.drinkTimer || 0) > 0) return;
    const slot = (actor.abilities || [])[slotIdx];
    if (!slot || slot.level <= 0 || slot.cd > 0) return;
    const def = ABILITIES_DB[slot.id];
    const lvlManaMult = 1 + Math.max(0, (slot.level || 1) - 1) * 0.06;
    const reqMana = def ? Math.round(def.mana * lvlManaMult * (actor.manaCostMult || 1)) : 0;
    if (!def || actor.mana < reqMana) return;

    const ddMult = actor.ddTimer > 0 ? 2 : 1;
    const lvl = slot.level;
    const room = this.currentRoom;

    // Точное направление способности (исправлен баг faceY || 1 при горизонтальном взгляде!)
    const isMoveDash =
      slot.id === "mercury_dash" ||
      slot.id === "prism_blink" ||
      slot.id === "titan_shell" ||
      slot.id === "null_step";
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
    let castDur = 0.52;
    let manaRefund = 0;
    const FOLLOW_OWNER_VFX = new Set([
      "philosopher_transmute",
      "bell_aegis",
      "iron_toll",
      "bastion_oath",
      "cinder_ring",
      "kiln_overdrive",
      "root_carapace",
      "refraction",
      "overcharge_coil",
      "eclipse_nova",
      "blizzard_ward",
      "crimson_scythe",
      "sanguine_call",
      "bat_swarm",
    ]);
    const addVfx = (v) => {
      if (this.abilityVfx.length > 36) this.abilityVfx.shift();
      const pad = 10;
      const shouldFollow = v.followOwner !== undefined ? !!v.followOwner : FOLLOW_OWNER_VFX.has(v.kind);
      const cl = {
        ...v,
        ownerSlot: v.ownerSlot !== undefined ? v.ownerSlot : (actor.slot || 0),
        ...(shouldFollow ? { followOwner: true } : {}),
        x: clamp(v.x, WALL_X + pad, CANVAS_W - WALL_X - pad),
        y: clamp(v.y, WALL_Y + pad, CANVAS_H - WALL_Y - pad),
      };
      if (cl.sx !== undefined) cl.sx = clamp(cl.sx, WALL_X + pad, CANVAS_W - WALL_X - pad);
      if (cl.sy !== undefined) cl.sy = clamp(cl.sy, WALL_Y + pad, CANVAS_H - WALL_Y - pad);
      this.abilityVfx.push(cl);
    };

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
    const tier = (lvl - 1) * 0.5; // 1->0, 2->0.5, 3->1.0, 4->1.5, 5->2.0
    const nextVolleyId = () => {
      this._volleySeq = (this._volleySeq || 0) + 1;
      return `v_${this._volleySeq}`;
    };

    if (slot.id === "acid_flask") {
      const tgt = findNearestEnemy(40);
      const tx = tgt
        ? tgt.x
        : clamp(actor.x + Math.cos(baseA) * 170, WALL_X + 32, CANVAS_W - WALL_X - 32);
      const ty = tgt
        ? tgt.y
        : clamp(actor.y + Math.sin(baseA) * 170, WALL_Y + 32, CANVAS_H - WALL_Y - 32);
      const rad = 92 + tier * 22;
      const dmg = (11 + actor.damage * 1.85) * (1 + tier * 0.25) * ddMult;
      addVfx({
        kind: "acid_flask",
        sx: actor.x,
        sy: actor.y,
        x: tx,
        y: ty,
        r: rad,
        color: "#80ed99",
        life: 1.45,
        maxLife: 1.45,
      });
      this.shockwaves.push({
        x: tx,
        y: ty,
        r: 12,
        maxR: rad,
        color: "#80ed99",
        life: 0.4,
        maxLife: 0.4,
      });
      this.spawnParticles(tx, ty, "#70e000", 22, 165);
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
          e.poisonTimer = 3.5 + (1 + tier) * 0.8;
          e.armorBroken = true;
          this.damageEnemy(e, dmg, "#80ed99", false, actor);
        }
      }
      if (lvl >= 5) {
        const vId = nextVolleyId();
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: tx,
            y: ty,
            vx: Math.cos(a) * 340,
            vy: Math.sin(a) * 340,
            r: 8,
            life: 0.68,
            bounces: 0,
            hitSet: new Set(),
            poison: true,
            color: "#80ed99",
            shape: "thorn",
            bonusDmg: dmg * 0.35,
            useBonusDmg: true,
            ddApplied: true,
            volleyId: vId,
          });
        }
      }
      casted = true;
    } else if (slot.id === "mercury_dash") {
      const sx = actor.x,
        sy = actor.y;
      const dist = 140 + tier * 30;
      const nx = clamp(actor.x + Math.cos(baseA) * dist, WALL_X + actor.r + 4, CANVAS_W - WALL_X - actor.r - 4);
      const ny = clamp(actor.y + Math.sin(baseA) * dist, WALL_Y + actor.r + 4, CANVAS_H - WALL_Y - actor.r - 4);
      const safePos = findSafeDropPos(room, nx, ny, actor.r);
      const cloudR = 78 + tier * 18;
      this.shockwaves.push({
        x: sx,
        y: sy,
        r: 10,
        maxR: cloudR,
        color: "#a8dadc",
        life: 0.36,
        maxLife: 0.36,
      });
      const dmg = (9 + actor.damage * 1.45) * (1 + tier * 0.24) * ddMult;
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (e && Math.hypot(e.x - sx, e.y - sy) < cloudR + e.r) {
          e.poisonTimer = 3.2 + (1 + tier) * 0.7;
          this.damageEnemy(e, dmg, "#80ed99", false, actor);
        }
      }
      actor.x = safePos.x;
      actor.y = safePos.y;
      pushOutOfObstacles(actor, room);
      actor.invuln = Math.max(actor.invuln, lvl >= 5 ? 0.4 : 0.26);
      if (lvl >= 3) actor.hasteTimer = Math.max(actor.hasteTimer, 2.2);
      if (lvl >= 5) {
        clearShotsInRadius(sx, sy, cloudR, "#a8dadc");
        clearShotsInRadius(actor.x, actor.y, 96, "#a8dadc");
      }
      addVfx({
        kind: "mercury_dash",
        sx,
        sy,
        x: actor.x,
        y: actor.y,
        r: cloudR,
        color: "#a8dadc",
        life: 0.9,
        maxLife: 0.9,
      });
      castDur = 0.44;
      this.spawnParticles(actor.x, actor.y, "#a8dadc", 16, 140);
      casted = true;
    } else if (slot.id === "philosopher_transmute") {
      const rad = 175 + tier * 40;
      const cleared = clearShotsInRadius(actor.x, actor.y, rad, "#ffd166");
      addVfx({
        kind: "philosopher_transmute",
        x: actor.x,
        y: actor.y,
        r: rad * 0.92,
        color: "#ffd166",
        life: 1.25,
        maxLife: 1.25,
      });
      castDur = 0.56;
      this.shockwaves.push({
        x: actor.x,
        y: actor.y,
        r: 16,
        maxR: rad,
        color: "#ffd166",
        life: 0.4,
        maxLife: 0.4,
      });
      const dmg = (8 + actor.damage * 1.2) * (1 + tier * 0.26) * ddMult;
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < rad + e.r) {
          this.damageEnemy(e, dmg, "#ffd166", false, actor);
        }
      }
      if (cleared > 0) {
        manaRefund += Math.min(24, cleared * (lvl >= 3 ? 4 : 2));
        if (lvl >= 5 && cleared >= 4) {
          if (actor.maxHp > 0 && actor.hp < actor.maxHp) actor.hp++;
          else if (actor.maxHp === 0 && (actor.soulHearts || 0) < 8) addSoulHearts(actor, 1);
        }
      }
      casted = true;

    // ================= 2. БАСТИОН (СТРАЖ КОЛОКОЛА) =================
    } else if (slot.id === "bell_aegis") {
      actor.bkbTimer = 2.1 + tier * 0.55;
      actor.bkbSpeedBonus = 1 + tier * 0.125;
      addVfx({
        kind: "bell_aegis",
        x: actor.x,
        y: actor.y,
        r: 105,
        color: "#e9c46a",
        life: 1.2,
        maxLife: 1.2,
      });
      castDur = 0.56;
      this.spawnParticles(actor.x, actor.y, "#e9c46a", 24, 170);
      if (lvl >= 5) {
        this.shockwaves.push({
          x: actor.x,
          y: actor.y,
          r: 16,
          maxR: 155,
          color: "#e9c46a",
          life: 0.32,
          maxLife: 0.32,
        });
        for (const e of room.enemies) {
          const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
          if (d < 155 && !e.immobile) {
            e.vx += ((e.x - actor.x) / d) * 260;
            e.vy += ((e.y - actor.y) / d) * 260;
          }
        }
      }
      casted = true;
    } else if (slot.id === "iron_toll") {
      const rad = 155 + tier * 38;
      const dmg = (11 + actor.damage * 1.6) * (1 + tier * 0.26) * ddMult;
      addVfx({
        kind: "iron_toll",
        x: actor.x,
        y: actor.y,
        r: rad,
        color: "#f4a261",
        life: 1.15,
        maxLife: 1.15,
      });
      castDur = 0.58;
      this.shockwaves.push({
        x: actor.x,
        y: actor.y,
        r: 18,
        maxR: rad,
        color: "#f4a261",
        life: 0.42,
        maxLife: 0.42,
      });
      this.shake(4.2, 0.16);
      if (lvl >= 3) clearShotsInRadius(actor.x, actor.y, rad, "#f4a261");
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (!e) continue;
        const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
        if (d < rad + e.r) {
          e.slowTimer = 2.6 + (1 + tier) * 0.5;
          if (lvl >= 5) e.armorBroken = true;
          if (!e.immobile) {
            const kb = e.isBoss ? 95 : 290;
            e.vx += ((e.x - actor.x) / d) * kb;
            e.vy += ((e.y - actor.y) / d) * kb;
          }
          this.damageEnemy(e, dmg, "#f4a261", false, actor);
        }
      }
      casted = true;
    } else if (slot.id === "bastion_oath") {
      const count = lvl >= 5 ? 5 : lvl >= 3 ? 4 : 3;
      const dmg = (9 + actor.damage * 1.45) * (1 + tier * 0.2) * ddMult;
      const vId = nextVolleyId();
      for (let k = 0; k < count; k++) {
        const off = (k - (count - 1) / 2) * 0.17;
        const a = baseA + off;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 16,
          y: actor.y + Math.sin(a) * 16,
          vx: Math.cos(a) * 470,
          vy: Math.sin(a) * 470,
          r: 11,
          life: 1.0,
          bounces: 0,
          hitSet: new Set(),
          isSoulSpear: lvl >= 3,
          armorBreak: lvl >= 3,
          knockback: 210,
          color: "#e9c46a",
          shape: "boulder",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "bastion_oath",
        x: actor.x,
        y: actor.y,
        r: 84,
        angle: baseA,
        color: "#e9c46a",
        life: 0.75,
        maxLife: 0.75,
      });
      castDur = 0.46;
      if (lvl >= 5) actor.counterTimer = Math.max(actor.counterTimer, 2.4);
      casted = true;

    // ================= 3. ХРОНАР (ЧАСОВЩИК) =================
    } else if (slot.id === "time_snare") {
      const dur = 1.4 + tier * 0.45;
      this.timeFreezeTimer = Math.max(this.timeFreezeTimer, dur);
      addVfx({
        kind: "time_snare",
        x: actor.x,
        y: actor.y,
        r: 255,
        color: "#72efdd",
        life: 1.55,
        maxLife: 1.55,
      });
      castDur = 0.6;
      this.shockwaves.push({
        x: actor.x,
        y: actor.y,
        r: 20,
        maxR: 380,
        color: "#72efdd",
        life: 0.45,
        maxLife: 0.45,
      });
      // Снаряды в воздухе не исчезают, а замирают во времени и продолжают полёт после окончания стазиса!
      const dmg = lvl >= 5 ? (9 + actor.damage * 1.4) * ddMult : 0;
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (!e) continue;
        e.slowTimer = Math.max(e.slowTimer || 0, dur + 1.4);
        if (lvl >= 3) e.armorBroken = true;
        if (dmg > 0) this.damageEnemy(e, dmg, "#72efdd", false, actor);
      }
      casted = true;
    } else if (slot.id === "pendulum_ray") {
      const angles = lvl >= 5 ? [-0.22, 0, 0.22] : [0];
      const vId = nextVolleyId();
      const bDmgScale = lvl >= 5 ? 0.38 : 0.34 + tier * 0.06;
      for (const off of angles) {
        this.beams.push({
          ownerSlot: actor.slot || 0,
          angle: baseA + off,
          maxLen: 1100,
          width: lvl >= 3 ? 24 : 20,
          life: 0.36 + tier * 0.05,
          maxLife: 0.36 + tier * 0.05,
          tickTimer: 0,
          points: null,
          style: "pendulum",
          dmgScale: bDmgScale,
          armorBreak: lvl >= 3,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "pendulum_ray",
        x: actor.x,
        y: actor.y,
        r: 96,
        angle: baseA,
        color: "#ffd166",
        life: 0.72 + tier * 0.06,
        maxLife: 0.72 + tier * 0.06,
      });
      castDur = 0.52;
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
      const rad = 95 + tier * 24;
      const dmg = (10 + actor.damage * 1.5) * (1 + tier * 0.24) * ddMult;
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
          e.slowTimer = 2.6;
          this.damageEnemy(e, dmg, "#90e0ef", false, actor);
        }
      }
      const safeRew = findSafeDropPos(room, tx, ty, actor.r);
      actor.x = safeRew.x;
      actor.y = safeRew.y;
      pushOutOfObstacles(actor, room);
      actor.stamina = Math.min(actor.maxStamina, actor.stamina + actor.maxStamina * 0.6);
      if (lvl >= 3) {
        actor.rollCd = 0;
        clearShotsInRadius(actor.x, actor.y, 110, "#90e0ef");
      }
      if (lvl >= 5) {
        actor.invuln = Math.max(actor.invuln, 0.45);
        manaRefund += 14;
      }
      addVfx({
        kind: "clock_rewind",
        sx,
        sy,
        x: actor.x,
        y: actor.y,
        r: rad,
        color: "#90e0ef",
        life: 1.0,
        maxLife: 1.0,
      });
      castDur = 0.52;
      this.spawnParticles(actor.x, actor.y, "#ffd166", 18, 150);
      casted = true;

    // ================= 4. ПИРИЯ (СТЕКЛОДУВ) =================
    } else if (slot.id === "molten_lance") {
      const angles = lvl >= 5 ? [-0.2, 0, 0.2] : lvl >= 3 ? [-0.12, 0.12] : [0];
      const dmg = (10 + actor.damage * 1.55) * (1 + tier * 0.22) * ddMult;
      const vId = nextVolleyId();
      for (const off of angles) {
        const a = baseA + off;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 16,
          y: actor.y + Math.sin(a) * 16,
          vx: Math.cos(a) * 580,
          vy: Math.sin(a) * 580,
          r: 9.5,
          life: 1.25,
          bounces: 0,
          hitSet: new Set(),
          isSoulSpear: true,
          burn: true,
          explodeOnEnd: { r: 68, dmg: dmg * 0.48, color: "#ff7b00" },
          color: "#ff7b00",
          shape: "lance",
          bonusDmg: dmg,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "molten_lance",
        x: actor.x,
        y: actor.y,
        r: 94,
        angle: baseA,
        color: "#ff7b00",
        life: 0.72,
        maxLife: 0.72,
      });
      castDur = 0.46;
      casted = true;
    } else if (slot.id === "cinder_ring") {
      const count = [6, 7, 9, 10, 12][clamp(lvl - 1, 0, 4)];
      const dmg = (8 + actor.damage * 1.3) * (1 + tier * 0.22) * ddMult;
      const vId = nextVolleyId();
      this.shockwaves.push({
        x: actor.x,
        y: actor.y,
        r: 14,
        maxR: 115 + (1 + tier) * 20,
        color: "#ff595e",
        life: 0.34,
        maxLife: 0.34,
      });
      if (lvl >= 3) clearShotsInRadius(actor.x, actor.y, 145, "#ff7b00");
      for (let k = 0; k < count; k++) {
        const a = (Math.PI * 2 * k) / count;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 14,
          y: actor.y + Math.sin(a) * 14,
          vx: Math.cos(a) * 430,
          vy: Math.sin(a) * 430,
          r: 8.5,
          life: 0.95,
          bounces: lvl >= 5 ? 2 : lvl >= 3 ? 1 : 0,
          hitSet: new Set(),
          burn: true,
          color: "#ff595e",
          shape: "shard",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "cinder_ring",
        x: actor.x,
        y: actor.y,
        r: 122 + (1 + tier) * 22,
        color: "#ff595e",
        life: 0.98,
        maxLife: 0.98,
      });
      castDur = 0.52;
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < 115 + (1 + tier) * 20 + e.r) {
          e.burnTimer = 3.2 + (1 + tier) * 0.6;
        }
      }
      casted = true;
    } else if (slot.id === "kiln_overdrive") {
      const dur = 2.6 + tier * 0.65;
      actor.ddTimer = Math.max(actor.ddTimer, dur);
      if (lvl >= 3) actor.hasteTimer = Math.max(actor.hasteTimer, dur);
      const rad = 120 + (1 + tier) * 24;
      addVfx({
        kind: "kiln_overdrive",
        x: actor.x,
        y: actor.y,
        r: rad,
        color: "#ffb703",
        life: 1.25,
        maxLife: 1.25,
      });
      castDur = 0.58;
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
          e.burnTimer = 3.5;
          if (lvl >= 5) this.damageEnemy(e, (10 + actor.damage * 1.5) * ddMult, "#ffb703", false, actor);
        }
      }
      casted = true;

    // ================= 5. ВЕРЕСК (ТКАЧ ТЕРНИЙ) =================
    } else if (slot.id === "briar_volley") {
      const count = 3 + lvl;
      const dmg = (7 + actor.damage * 1.25) * (1 + tier * 0.2) * ddMult;
      const vId = nextVolleyId();
      for (let k = 0; k < count; k++) {
        const off = (k - (count - 1) / 2) * 0.14;
        const a = baseA + off;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 14,
          y: actor.y + Math.sin(a) * 14,
          vx: Math.cos(a) * 490,
          vy: Math.sin(a) * 490,
          r: 8,
          life: 1.0,
          bounces: 0,
          hitSet: new Set(),
          isSoulSpear: lvl >= 3,
          spearHoming: lvl >= 5,
          armorBreak: lvl >= 5,
          poison: true,
          color: "#70e000",
          shape: "thorn",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "briar_volley",
        x: actor.x,
        y: actor.y,
        r: 92,
        angle: baseA,
        color: "#70e000",
        life: 0.75,
        maxLife: 0.75,
      });
      castDur = 0.44;
      casted = true;
    } else if (slot.id === "spore_bloom") {
      const sorted = room.enemies
        .filter((e) => e && e.jumpHeight <= 35)
        .sort(
          (a, b) =>
            Math.hypot(a.x - actor.x, a.y - actor.y) -
            Math.hypot(b.x - actor.x, b.y - actor.y),
        );
      const maxTargets = lvl >= 5 ? 3 : lvl >= 3 ? 2 : 1;
      const targets =
        sorted.length > 0
          ? sorted.slice(0, maxTargets)
          : [
              {
                x: clamp(actor.x + Math.cos(baseA) * 165, WALL_X + 36, CANVAS_W - WALL_X - 36),
                y: clamp(actor.y + Math.sin(baseA) * 165, WALL_Y + 36, CANVAS_H - WALL_Y - 36),
              },
            ];
      const rad = 86 + tier * 18;
      const dmg = (11 + actor.damage * 1.7) * (1 + tier * 0.24) * ddMult;
      const bloomHits = new Map();
      for (const tgt of targets) {
        const tx = tgt.x,
          ty = tgt.y;
        addVfx({
          kind: "spore_bloom",
          x: tx,
          y: ty,
          r: rad,
          color: "#b5e48c",
          life: 1.38,
          maxLife: 1.38,
        });
        castDur = 0.54;
        this.shockwaves.push({
          x: tx,
          y: ty,
          r: 12,
          maxR: rad,
          color: "#b5e48c",
          life: 0.4,
          maxLife: 0.4,
        });
        this.spawnParticles(tx, ty, "#80ed99", 16, 150);
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
            const cnt = bloomHits.get(e) || 0;
            bloomHits.set(e, cnt + 1);
            e.poisonTimer = 4.0 + (1 + tier) * 0.7;
            e.slowTimer = 2.8;
            if (lvl >= 5) e.armorBroken = true;
            this.damageEnemy(e, dmg * (cnt === 0 ? 1 : 0.45), "#b5e48c", false, actor);
          }
        }
      }
      casted = true;
    } else if (slot.id === "root_carapace") {
      actor.mantleActive = true;
      actor.regenTimer = Math.max(actor.regenTimer, 2.8 + tier * 0.9);
      addVfx({
        kind: "root_carapace",
        x: actor.x,
        y: actor.y,
        r: 112,
        color: "#52b788",
        life: 1.24,
        maxLife: 1.24,
      });
      castDur = 0.56;
      this.spawnParticles(actor.x, actor.y, "#52b788", 22, 160);
      if (lvl >= 5) clearShotsInRadius(actor.x, actor.y, 185, "#52b788");
      if (lvl >= 3) {
        const spikes = lvl >= 5 ? 8 : lvl >= 4 ? 6 : 5;
        const vId = nextVolleyId();
        for (let k = 0; k < spikes; k++) {
          const a = (Math.PI * 2 * k) / spikes;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: actor.x + Math.cos(a) * 16,
            y: actor.y + Math.sin(a) * 16,
            vx: Math.cos(a) * 430,
            vy: Math.sin(a) * 430,
            r: 8,
            baseR: 8,
            life: 0.85,
            maxLife: 0.85,
            bounces: 0,
            hitSet: new Set(),
            poison: true,
            color: "#52b788",
            shape: "thorn",
            bonusDmg: (8 + actor.damage * 1.2) * ddMult,
            useBonusDmg: true,
            ddApplied: true,
            volleyId: vId,
          });
        }
      }
      casted = true;

    // ================= 6. МИРАЖ (ЗЕРКАЛЬЩИК) =================
    } else if (slot.id === "prism_blink") {
      const sx = actor.x,
        sy = actor.y;
      const dist = 155 + tier * 32;
      const nx = clamp(actor.x + Math.cos(baseA) * dist, WALL_X + actor.r + 4, CANVAS_W - WALL_X - actor.r - 4);
      const ny = clamp(actor.y + Math.sin(baseA) * dist, WALL_Y + actor.r + 4, CANVAS_H - WALL_Y - actor.r - 4);
      const safePos = findSafeDropPos(room, nx, ny, actor.r);
      const blastR = 82 + (1 + tier) * 18;
      this.shockwaves.push({
        x: sx,
        y: sy,
        r: 10,
        maxR: blastR,
        color: "#34d399",
        life: 0.3,
        maxLife: 0.3,
      });
      const dmg = (10 + actor.damage * 1.6) * (1 + tier * 0.24) * ddMult;
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (e && Math.hypot(e.x - sx, e.y - sy) < blastR + e.r) {
          this.damageEnemy(e, dmg, "#34d399", false, actor);
        }
      }
      if (lvl >= 3) {
        const sc = lvl >= 5 ? 5 : lvl >= 4 ? 4 : 3;
        const vId = nextVolleyId();
        for (let k = 0; k < sc; k++) {
          const a = (Math.PI * 2 * k) / sc;
          this.tears.push({
            ownerSlot: actor.slot || 0,
            x: sx,
            y: sy,
            vx: Math.cos(a) * 460,
            vy: Math.sin(a) * 460,
            r: 8,
            life: 0.85,
            bounces: 1,
            hitSet: new Set(),
            spearHoming: lvl >= 5,
            color: "#6ee7b7",
            shape: "mirror",
            bonusDmg: dmg * 0.45,
            useBonusDmg: true,
            ddApplied: true,
            volleyId: vId,
          });
        }
      }
      actor.x = safePos.x;
      actor.y = safePos.y;
      pushOutOfObstacles(actor, room);
      actor.counterTimer = Math.max(actor.counterTimer, 2.4);
      actor.invuln = Math.max(actor.invuln, 0.22 + tier * 0.12);
      addVfx({
        kind: "prism_blink",
        sx,
        sy,
        x: actor.x,
        y: actor.y,
        r: blastR,
        color: "#34d399",
        life: 0.92,
        maxLife: 0.92,
      });
      castDur = 0.44;
      this.spawnParticles(actor.x, actor.y, "#6ee7b7", 18, 160);
      casted = true;
    } else if (slot.id === "shard_fan") {
      const count = 4 + lvl;
      const dmg = (7 + actor.damage * 1.25) * (1 + tier * 0.2) * ddMult;
      const vId = nextVolleyId();
      for (let k = 0; k < count; k++) {
        const off = (k - (count - 1) / 2) * 0.12;
        const a = baseA + off;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 14,
          y: actor.y + Math.sin(a) * 14,
          vx: Math.cos(a) * 550,
          vy: Math.sin(a) * 550,
          r: 8,
          life: 1.0,
          bounces: lvl >= 3 ? 2 : 1,
          hitSet: new Set(),
          isSoulSpear: lvl >= 5,
          color: "#6ee7b7",
          shape: "mirror",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "shard_fan",
        x: actor.x,
        y: actor.y,
        r: 96,
        angle: baseA,
        color: "#6ee7b7",
        life: 0.74,
        maxLife: 0.74,
      });
      castDur = 0.46;
      casted = true;
    } else if (slot.id === "refraction") {
      const dur = 2.6 + tier * 0.65;
      actor.refractTimer = Math.max(actor.refractTimer || 0, dur);
      actor.hasteTimer = Math.max(actor.hasteTimer, dur);
      clearShotsInRadius(actor.x, actor.y, 150 + (1 + tier) * 26, "#6ee7b7");
      if (lvl >= 3) {
        actor.counterTimer = Math.max(actor.counterTimer, 2.4);
        for (const e of room.enemies) {
          const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
          if (d < 165 && !e.immobile) {
            e.vx += ((e.x - actor.x) / d) * 230;
            e.vy += ((e.y - actor.y) / d) * 230;
          }
        }
      }
      if (lvl >= 5) {
        actor.stamina = Math.min(actor.maxStamina, actor.stamina + actor.maxStamina * 0.3);
      }
      addVfx({
        kind: "refraction",
        x: actor.x,
        y: actor.y,
        r: 138,
        color: "#a7f3d0",
        life: 1.26,
        maxLife: 1.26,
      });
      castDur = 0.54;
      casted = true;

    // ================= 7. ГРОМОБОЙ (МЕХАНИК ИСКР) =================
    } else if (slot.id === "arc_pylon") {
      const maxTargets = [3, 3, 4, 5, 6][clamp(lvl - 1, 0, 4)];
      const dmg = (12 + actor.damage * 1.9) * (1 + tier * 0.26) * ddMult;
      let prevX = actor.x,
        prevY = actor.y;
      const hit = new Set();
      for (let step = 0; step < maxTargets; step++) {
        let best = null,
          bestD = 360;
        for (const e of room.enemies) {
          if (!e || hit.has(e) || e.hp <= 0) continue;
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
          width: 3.6,
          life: 0.32,
        });
        if (lvl >= 3) best.slowTimer = Math.max(best.slowTimer || 0, 2.0);
        if (lvl >= 5) best.armorBroken = true;
        this.damageEnemy(best, dmg * (1 - step * 0.1), "#38bdf8", false, actor);
        prevX = bx;
        prevY = by;
      }
      if (hit.size === 0) {
        const fx = clamp(actor.x + Math.cos(baseA) * 210, WALL_X + 24, CANVAS_W - WALL_X - 24);
        const fy = clamp(actor.y + Math.sin(baseA) * 210, WALL_Y + 24, CANVAS_H - WALL_Y - 24);
        this.lightningArcs.push({
          x1: actor.x,
          y1: actor.y,
          x2: fx,
          y2: fy,
          color: "#38bdf8",
          width: 3.6,
          life: 0.32,
        });
        this.spawnParticles(fx, fy, "#38bdf8", 10, 120);
      }
      addVfx({
        kind: "arc_pylon",
        x: actor.x,
        y: actor.y,
        r: 118,
        color: "#38bdf8",
        life: 1.08,
        maxLife: 1.08,
      });
      castDur = 0.52;
      casted = true;
    } else if (slot.id === "magnetic_pulse") {
      const tgt = findNearestEnemy(40);
      const cx = tgt ? tgt.x : actor.x + Math.cos(baseA) * 160;
      const cy = tgt ? tgt.y : actor.y + Math.sin(baseA) * 160;
      const rad = 175 + tier * 45;
      const dmg = (10 + actor.damage * 1.6) * (1 + tier * 0.26) * ddMult;
      addVfx({
        kind: "magnetic_pulse",
        x: cx,
        y: cy,
        r: rad * 0.94,
        color: "#60a5fa",
        life: 1.2,
        maxLife: 1.2,
      });
      castDur = 0.54;
      this.shockwaves.push({
        x: cx,
        y: cy,
        r: 16,
        maxR: rad,
        color: "#60a5fa",
        life: 0.4,
        maxLife: 0.4,
      });
      if (lvl >= 3) clearShotsInRadius(cx, cy, rad, "#60a5fa");
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (!e) continue;
        const dx = cx - e.x,
          dy = cy - e.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < rad + e.r) {
          if (!e.immobile) {
            const pull = e.isBoss ? 110 : 320;
            e.vx += (dx / d) * pull;
            e.vy += (dy / d) * pull;
          }
          if (lvl >= 5) e.armorBroken = true;
          this.damageEnemy(e, dmg, "#60a5fa", false, actor);
        }
      }
      casted = true;
    } else if (slot.id === "overcharge_coil") {
      const count = [4, 4, 5, 6, 7][clamp(lvl - 1, 0, 4)];
      const dmg = (9 + actor.damage * 1.4) * (1 + tier * 0.22) * ddMult;
      const vId = nextVolleyId();
      for (let k = 0; k < count; k++) {
        const a = baseA + (Math.PI * 2 * k) / count;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 18,
          y: actor.y + Math.sin(a) * 18,
          vx: Math.cos(a) * 280,
          vy: Math.sin(a) * 280,
          r: 11,
          life: 1.5,
          bounces: 1,
          hitSet: new Set(),
          isSoulSpear: true,
          spearHoming: lvl >= 3,
          slow: lvl >= 3,
          color: "#7dd3fc",
          shape: "orb_bolt",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "overcharge_coil",
        x: actor.x,
        y: actor.y,
        r: 118,
        color: "#7dd3fc",
        life: 0.98,
        maxLife: 0.98,
      });
      castDur = 0.52;
      if (lvl >= 5) {
        actor.stamina = Math.min(actor.maxStamina, actor.stamina + actor.maxStamina * 0.25);
      }
      casted = true;

    // ================= 8. АСТРА (ЗВЕЗДОЧЁТ) =================
    } else if (slot.id === "gravity_well") {
      const tgt = findNearestEnemy(40);
      const cx = tgt ? tgt.x : clamp(actor.x + Math.cos(baseA) * 175, WALL_X + 36, CANVAS_W - WALL_X - 36);
      const cy = tgt ? tgt.y : clamp(actor.y + Math.sin(baseA) * 175, WALL_Y + 36, CANVAS_H - WALL_Y - 36);
      const rad = 140 + tier * 36;
      const dmg = (12 + actor.damage * 1.8) * (1 + tier * 0.26) * ddMult;
      addVfx({
        kind: "gravity_well",
        x: cx,
        y: cy,
        r: rad * 0.96,
        color: "#c77dff",
        life: 1.35,
        maxLife: 1.35,
      });
      castDur = 0.58;
      this.shockwaves.push({
        x: cx,
        y: cy,
        r: 16,
        maxR: rad,
        color: "#c77dff",
        life: 0.42,
        maxLife: 0.42,
      });
      if (lvl >= 3) clearShotsInRadius(cx, cy, rad, "#c77dff");
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (!e) continue;
        const dx = cx - e.x,
          dy = cy - e.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < rad + e.r) {
          if (!e.immobile) {
            const pull = e.isBoss ? 105 : 290;
            e.vx += (dx / d) * pull;
            e.vy += (dy / d) * pull;
          }
          if (lvl >= 5) e.armorBroken = true;
          this.damageEnemy(e, dmg, "#c77dff", false, actor);
        }
      }
      casted = true;
    } else if (slot.id === "comet_rain") {
      const hits = [3, 3, 4, 5, 6][clamp(lvl - 1, 0, 4)];
      const rad = 70 + tier * 14;
      const dmg = (10 + actor.damage * 1.55) * (1 + tier * 0.22) * ddMult;
      const cometHits = new Map();
      const baseCx = clamp(actor.x + Math.cos(baseA) * 165, WALL_X + 48, CANVAS_W - WALL_X - 48);
      const baseCy = clamp(actor.y + Math.sin(baseA) * 165, WALL_Y + 48, CANVAS_H - WALL_Y - 48);
      for (let k = 0; k < hits; k++) {
        const tgt = room.enemies.length > 0 ? room.enemies[randInt(0, room.enemies.length - 1)] : null;
        const tx = tgt
          ? tgt.x + randRange(-20, 20)
          : clamp(baseCx + randRange(-75, 75), WALL_X + 36, CANVAS_W - WALL_X - 36);
        const ty = tgt
          ? tgt.y + randRange(-20, 20)
          : clamp(baseCy + randRange(-65, 65), WALL_Y + 36, CANVAS_H - WALL_Y - 36);
        addVfx({
          kind: "comet_rain",
          x: tx,
          y: ty,
          r: rad,
          color: "#f5c451",
          life: 1.08 + k * 0.08,
          maxLife: 1.08 + k * 0.08,
        });
        castDur = 0.6;
        this.shockwaves.push({
          x: tx,
          y: ty,
          r: 10,
          maxR: rad,
          color: "#f5c451",
          life: 0.34,
          maxLife: 0.34,
        });
        this.spawnParticles(tx, ty, "#ffd166", 12, 145);
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - tx, e.y - ty) < rad + e.r) {
            const ch = cometHits.get(e) || 0;
            cometHits.set(e, ch + 1);
            const cScale = ch === 0 ? 1 : ch === 1 ? 0.45 : 0.25;
            if (lvl >= 3) e.burnTimer = 3.0;
            this.damageEnemy(e, dmg * cScale, "#f5c451", false, actor);
          }
        }
      }
      casted = true;
    } else if (slot.id === "eclipse_nova") {
      const count = [8, 9, 11, 12, 14][clamp(lvl - 1, 0, 4)];
      const dmg = (8 + actor.damage * 1.3) * (1 + tier * 0.22) * ddMult;
      const vId = nextVolleyId();
      clearShotsInRadius(actor.x, actor.y, 215 + (1 + tier) * 35, "#e0aaff");
      this.shockwaves.push({
        x: actor.x,
        y: actor.y,
        r: 18,
        maxR: 215 + (1 + tier) * 35,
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
          vx: Math.cos(a) * 410,
          vy: Math.sin(a) * 410,
          r: 8.5,
          life: 1.15,
          bounces: 0,
          hitSet: new Set(),
          isSoulSpear: lvl >= 5,
          spearHoming: true,
          color: "#e0aaff",
          shape: "star",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({
        kind: "eclipse_nova",
        x: actor.x,
        y: actor.y,
        r: 185,
        color: "#e0aaff",
        life: 1.28,
        maxLife: 1.28,
      });
      castDur = 0.58;
      if (lvl >= 3) actor.hasteTimer = Math.max(actor.hasteTimer, 2.2);
      if (lvl >= 5) manaRefund += 14;
      casted = true;

    // ================= 9. ВЬЮГА (ЛЕДЯНОЙ РЫЦАРЬ) =================
    } else if (slot.id === "glacier_lance") {
      const cnt = [4, 5, 5, 6, 7][clamp(lvl - 1, 0, 4)];
      const range = 250 + tier * 45;
      const dmg = (10 + actor.damage * 1.6) * (1 + tier * 0.24) * ddMult;
      addVfx({
        kind: "glacier_lance",
        x: actor.x,
        y: actor.y,
        r: range,
        angle: baseA,
        count: cnt,
        lvl,
        color: "#72efdd",
        life: 0.96 + cnt * 0.05,
        maxLife: 0.96 + cnt * 0.05,
        sim: {
          type: "ice_ridge",
          ownerSlot: actor.slot || 0,
          angle: baseA,
          step: 0,
          maxSteps: cnt,
          nextT: 0,
          range,
          dmg,
          lvl,
          hitSet: new Set(),
        },
      });
      castDur = 0.48;
      casted = true;
    } else if (slot.id === "blizzard_ward") {
      const rad = 120 + tier * 24;
      const dur = 2.6 + tier * 0.55;
      const tickDmg = (3.4 + actor.damage * 0.6) * (1 + tier * 0.22) * ddMult;
      clearShotsInRadius(actor.x, actor.y, rad + 18, "#90e0ef");
      if (lvl >= 3) actor.mantleActive = true;
      this.spawnParticles(actor.x, actor.y, "#90e0ef", 18, 150);
      addVfx({
        kind: "blizzard_ward",
        x: actor.x,
        y: actor.y,
        r: rad,
        lvl,
        color: "#4cc9f0",
        life: dur,
        maxLife: dur,
        sim: {
          type: "blizzard_aura",
          ownerSlot: actor.slot || 0,
          tickCd: 0.08,
          rad,
          dmg: tickDmg,
          lvl,
        },
      });
      castDur = 0.5;
      casted = true;
    } else if (slot.id === "permafrost_fall") {
      const hits = lvl >= 5 ? 3 : lvl >= 3 ? 2 : 1;
      const rad = 64 + tier * 12;
      const cageDur = [1.2, 1.26, 1.37, 1.48, 1.6][clamp(lvl - 1, 0, 4)];
      const shatterDmg = (13 + actor.damage * 1.95) * (1 + tier * 0.26) * ddMult;
      const targets = room.enemies
        .filter((e) => e && e.jumpHeight <= 35)
        .sort((a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y));
      const useList =
        targets.length > 0
          ? targets.slice(0, hits)
          : [
              {
                x: clamp(actor.x + Math.cos(baseA) * 165, WALL_X + 36, CANVAS_W - WALL_X - 36),
                y: clamp(actor.y + Math.sin(baseA) * 165, WALL_Y + 36, CANVAS_H - WALL_Y - 36),
                _dummy: true,
              },
            ];
      for (let k = 0; k < useList.length; k++) {
        const tgt = useList[k];
        if (!tgt) continue;
        const tx = tgt.x, ty = tgt.y;
        if (!tgt._dummy) {
          tgt.freezeTimer = Math.max(tgt.freezeTimer || 0, tgt.isBoss ? cageDur * 0.45 : cageDur);
          tgt.slowTimer = Math.max(tgt.slowTimer || 0, cageDur + 1.8);
        }
        this.spawnParticles(tx, ty, "#caf0f8", 14, 130);
        addVfx({
          kind: "permafrost_fall",
          x: tx,
          y: ty,
          r: rad,
          lvl,
          color: "#90e0ef",
          life: cageDur,
          maxLife: cageDur,
          sim: {
            type: "ice_prison",
            ownerSlot: actor.slot || 0,
            rad: rad + 20,
            dmg: shatterDmg,
            lvl,
          },
        });
      }
      castDur = 0.54;
      casted = true;

    // ================= 10. САНГВИН (ЖНЕЦ КРОВИ) =================
    } else if (slot.id === "crimson_scythe") {
      const rad = 112 + tier * 18;
      const dmg = (12 + actor.damage * 1.85) * (1 + tier * 0.25) * ddMult;
      const halfArc = lvl >= 5 ? Math.PI + 0.1 : Math.PI * (0.6 + tier * 0.2);
      clearShotsInRadius(actor.x, actor.y, rad, "#ff2a5f");
      this.spawnParticles(actor.x + Math.cos(baseA) * 40, actor.y + Math.sin(baseA) * 40, "#ff2a5f", 20, 170);
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (!e || e.jumpHeight > 30) continue;
        const dx = e.x - actor.x, dy = e.y - actor.y;
        const d = Math.hypot(dx, dy);
        if (d > rad + e.r) continue;
        let diff = Math.atan2(dy, dx) - baseA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= halfArc || d < 36) {
          const lowHpBonus = e.hp / Math.max(1, e.maxHp) < 0.4;
          if (lvl >= 3) e.armorBroken = true;
          this.damageEnemy(e, lowHpBonus ? dmg * 1.35 : dmg, "#ff2a5f", lowHpBonus, actor);
          if (!e.immobile && d > 1) {
            const kb = e.isBoss ? 55 : 175;
            e.vx += (dx / d) * kb;
            e.vy += (dy / d) * kb;
          }
        }
      }
      if (lvl >= 5) {
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: clamp(actor.x + Math.cos(baseA) * 20, WALL_X + 34, CANVAS_W - WALL_X - 34),
          y: clamp(actor.y + Math.sin(baseA) * 20, WALL_Y + 34, CANVAS_H - WALL_Y - 34),
          vx: Math.cos(baseA) * 470,
          vy: Math.sin(baseA) * 470,
          r: 15,
          life: 1.15,
          maxLife: 1.15,
          bounces: 0,
          hitSet: new Set(),
          isSoulSpear: true,
          piercing: true,
          boomerang: true,
          forceBoomerang: true,
          boomReturned: false,
          color: "#ff2a5f",
          shape: "scythe",
          bonusDmg: dmg * 0.55,
          useBonusDmg: true,
          ddApplied: true,
        });
      }
      addVfx({ kind: "crimson_scythe", x: actor.x, y: actor.y, r: rad, angle: baseA, lvl, color: "#ff2a5f", life: 0.68, maxLife: 0.68 });
      castDur = 0.44;
      casted = true;
    } else if (slot.id === "sanguine_call") {
      const rad = 195 + tier * 35;
      const maxLinks = lvl >= 5 ? 5 : lvl >= 3 ? 4 : 3;
      const dmg = (10 + actor.damage * 1.6) * (1 + tier * 0.24) * ddMult;
      if (lvl >= 5) clearShotsInRadius(actor.x, actor.y, rad * 0.72, "#ff2a5f");
      const candidates = room.enemies
        .filter((e) => e && Math.hypot(e.x - actor.x, e.y - actor.y) < rad + e.r)
        .sort((a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y))
        .slice(0, maxLinks);
      const linkPts = [];
      let hitBoss = false;
      for (const e of candidates) {
        linkPts.push({ x: e.x, y: e.y });
        if (e.isBoss) hitBoss = true;
        e.slowTimer = Math.max(e.slowTimer || 0, 2.6 + tier * 0.6);
        if (lvl >= 3) {
          e.armorBroken = true;
          const d = Math.hypot(e.x - actor.x, e.y - actor.y) || 1;
          if (!e.isBoss && !e.immobile && d > 52) {
            e.x += ((actor.x - e.x) / d) * 48;
            e.y += ((actor.y - e.y) / d) * 48;
            pushOutOfObstacles(e, room);
          }
        }
        this.spawnParticles(e.x, e.y, "#ff2a5f", 10, 110);
        this.damageEnemy(e, dmg, "#ff2a5f", false, actor);
      }
      if (candidates.length >= 2 || hitBoss) {
        if (actor.maxHp > 0 && actor.hp < actor.maxHp) {
          actor.hp = Math.min(actor.maxHp, actor.hp + 1);
        } else if (lvl >= 5) {
          addSoulHearts(actor, 2);
        } else if (actor.maxHp === 0) {
          addSoulHearts(actor, 1);
        }
      }
      addVfx({ kind: "sanguine_call", x: actor.x, y: actor.y, r: rad, pts: linkPts, lvl, color: "#ff2a5f", life: 1.05, maxLife: 1.05 });
      castDur = 0.54;
      casted = true;
    } else if (slot.id === "bat_swarm") {
      const bats = 3 + lvl;
      const dmg = (7 + actor.damage * 1.25) * (1 + tier * 0.2) * ddMult;
      const vId = nextVolleyId();
      actor.hasteTimer = Math.max(actor.hasteTimer || 0, 2.0 + tier * 0.45);
      if (lvl >= 5) clearShotsInRadius(actor.x, actor.y, 125, "#ff4d6d");
      for (let k = 0; k < bats; k++) {
        const a = (Math.PI * 2 * k) / bats + baseA;
        this.tears.push({
          ownerSlot: actor.slot || 0,
          x: actor.x + Math.cos(a) * 16,
          y: actor.y + Math.sin(a) * 16,
          vx: Math.cos(a) * 410,
          vy: Math.sin(a) * 410,
          r: 8.5,
          life: 1.4,
          bounces: 0,
          hitSet: new Set(),
          isSoulSpear: lvl >= 5,
          spearHoming: true,
          poison: lvl >= 5,
          manaOnHit: 2,
          color: "#ff4d6d",
          shape: "bat",
          bonusDmg: dmg,
          useBonusDmg: true,
          ddApplied: true,
          volleyId: vId,
        });
      }
      addVfx({ kind: "bat_swarm", x: actor.x, y: actor.y, r: 122, lvl, color: "#ff4d6d", life: 1.08, maxLife: 1.08 });
      castDur = 0.46;
      casted = true;

    // ================= 11. МОНОЛИТ (РУННЫЙ ГОЛЕМ) =================
    } else if (slot.id === "seismic_slam") {
      const fissures = lvl >= 5 ? 5 : lvl >= 3 ? 4 : 3;
      const range = 235 + tier * 32;
      const span = 0.44 + tier * 0.1;
      const dmg = (12 + actor.damage * 1.9) * (1 + tier * 0.25) * ddMult;
      if (lvl >= 3) clearShotsInRadius(actor.x, actor.y, 145 + (1 + tier) * 22, "#f4a261");
      const hitSet = new Set();
      for (let fi = 0; fi < fissures; fi++) {
        const frac = fissures === 1 ? 0 : fi / (fissures - 1) - 0.5;
        const a = baseA + frac * span * 2;
        const fx = Math.cos(a), fy = Math.sin(a);
        for (let s = 1; s <= 4; s++) {
          const px = actor.x + fx * (s * range * 0.24);
          const py = actor.y + fy * (s * range * 0.24);
          if (px > WALL_X + 12 && px < CANVAS_W - WALL_X - 12 && py > WALL_Y + 12 && py < CANVAS_H - WALL_Y - 12) {
            this.spawnParticles(px, py, "#ffd166", 3, 95);
          }
        }
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (!e || hitSet.has(e) || e.jumpHeight > 30) continue;
          const ex = e.x - actor.x, ey = e.y - actor.y;
          const proj = ex * fx + ey * fy;
          if (proj < -10 || proj > range + e.r) continue;
          const perp = Math.abs(ex * (-fy) + ey * fx);
          if (perp <= 26 + e.r) {
            hitSet.add(e);
            if (!e.immobile) {
              const kb = e.isBoss ? 75 : 220;
              e.vx += fx * kb;
              e.vy += fy * kb;
              if (!e.isBoss) e.jumpVel = Math.max(e.jumpVel || 0, 145);
            }
            if (lvl >= 3) e.armorBroken = true;
            this.damageEnemy(e, dmg, "#f4a261", false, actor);
          }
        }
      }
      addVfx({ kind: "seismic_slam", x: actor.x, y: actor.y, r: range, angle: baseA, count: fissures, lvl, color: "#f4a261", life: 1.05, maxLife: 1.05 });
      castDur = 0.54;
      this.shake(4.5, 0.16);
      casted = true;
    } else if (slot.id === "rune_bastion") {
      const rawOx = clamp(actor.x + Math.cos(baseA) * 90, WALL_X + 32, CANVAS_W - WALL_X - 32);
      const rawOy = clamp(actor.y + Math.sin(baseA) * 90, WALL_Y + 32, CANVAS_H - WALL_Y - 32);
      const safeOb = findSafeDropPos(room, rawOx, rawOy, 20);
      const ox = safeOb.x;
      const oy = safeOb.y;
      const dur = 3.6 + tier * 0.8;
      const shotDmg = (6 + actor.damage * 1.05) * (1 + tier * 0.22) * ddMult;
      const defRad = 88 + tier * 16;
      clearShotsInRadius(ox, oy, defRad, "#ffd166");
      this.spawnParticles(ox, oy, "#ffd166", 18, 130);
      addVfx({
        kind: "rune_bastion",
        x: ox,
        y: oy,
        r: defRad,
        lvl,
        color: "#ffd166",
        life: dur,
        maxLife: dur,
        sim: {
          type: "rune_obelisk",
          ownerSlot: actor.slot || 0,
          fireCd: 0.22,
          clearCd: 0.55,
          dmg: shotDmg,
          defRad,
          lvl,
        },
      });
      castDur = 0.48;
      casted = true;
    } else if (slot.id === "titan_shell") {
      const sx = actor.x, sy = actor.y;
      const dist = 180 + tier * 30;
      const tx = clamp(actor.x + dirX * dist, WALL_X + actor.r + 6, CANVAS_W - WALL_X - actor.r - 6);
      const ty = clamp(actor.y + dirY * dist, WALL_Y + actor.r + 6, CANVAS_H - WALL_Y - actor.r - 6);
      const dmg = (11 + actor.damage * 1.75) * (1 + tier * 0.24) * ddMult;
      const laneW = 46 + tier * 8;
      const segX = tx - sx, segY = ty - sy;
      const segLen = Math.hypot(segX, segY) || 1;
      const ux = segX / segLen, uy = segY / segLen;
      for (let i = this.enemyShots.length - 1; i >= 0; i--) {
        const s = this.enemyShots[i];
        const px = s.x - sx, py = s.y - sy;
        const proj = clamp(px * ux + py * uy, 0, segLen);
        const distS = Math.hypot(px - ux * proj, py - uy * proj);
        if (distS < laneW + 14) {
          this.spawnParticles(s.x, s.y, "#ffd166", 3, 80);
          this.enemyShots.splice(i, 1);
        }
      }
      const dashHit = new Set();
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const e = room.enemies[i];
        if (!e || e.jumpHeight > 30) continue;
        const px = e.x - sx, py = e.y - sy;
        const proj = clamp(px * ux + py * uy, 0, segLen);
        const distE = Math.hypot(px - ux * proj, py - uy * proj);
        if (distE < laneW + e.r) {
          dashHit.add(e);
          if (!e.immobile) {
            const side = px * (-uy) + py * ux >= 0 ? 1 : -1;
            e.vx += (-uy * side * 170) + ux * 150;
            e.vy += (ux * side * 170) + uy * 150;
            if (!e.isBoss) e.freezeTimer = Math.max(e.freezeTimer || 0, 0.75 + tier * 0.18);
          }
          e.slowTimer = Math.max(e.slowTimer || 0, 2.5);
          if (lvl >= 3) e.armorBroken = true;
          this.damageEnemy(e, dmg, "#e9c46a", false, actor);
        }
      }
      const safePos = findSafeDropPos(room, tx, ty, actor.r);
      actor.x = safePos.x;
      actor.y = safePos.y;
      pushOutOfObstacles(actor, room);
      actor.invuln = Math.max(actor.invuln, 0.35 + tier * 0.1);
      if (lvl >= 3) actor.counterTimer = Math.max(actor.counterTimer || 0, 2.4);
      if (lvl >= 5) {
        actor.stamina = Math.min(actor.maxStamina, actor.stamina + actor.maxStamina * 0.25);
        this.shockwaves.push({ x: actor.x, y: actor.y, r: 14, maxR: 118, color: "#ffd166", life: 0.34, maxLife: 0.34 });
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const e = room.enemies[i];
          if (e && Math.hypot(e.x - actor.x, e.y - actor.y) < 118 + e.r) {
            this.damageEnemy(e, dmg * (dashHit.has(e) ? 0.35 : 0.65), "#ffd166", false, actor);
          }
        }
      }
      addVfx({ kind: "titan_shell", sx, sy, x: actor.x, y: actor.y, r: laneW, angle: baseA, lvl, color: "#e9c46a", life: 0.94, maxLife: 0.94 });
      castDur = 0.5;
      this.shake(4.0, 0.15);
      casted = true;

    // ================= 12. НУЛЬ (ВЕСТНИК БЕЗДНЫ) =================
    } else if (slot.id === "void_rift") {
      const tgt = findNearestEnemy(45);
      const cx = tgt ? tgt.x : clamp(actor.x + Math.cos(baseA) * 175, WALL_X + 36, CANVAS_W - WALL_X - 36);
      const cy = tgt ? tgt.y : clamp(actor.y + Math.sin(baseA) * 175, WALL_Y + 36, CANVAS_H - WALL_Y - 36);
      const rad = 78 + tier * 16;
      const dur = 2.0 + tier * 0.45;
      const tickDmg = (4.5 + actor.damage * 0.75) * (1 + tier * 0.22) * ddMult;
      this.spawnParticles(cx, cy, "#ff4d6d", 16, 150);
      addVfx({
        kind: "void_rift",
        x: cx,
        y: cy,
        r: rad,
        angle: baseA,
        lvl,
        color: "#9d4edd",
        life: dur,
        maxLife: dur,
        sim: {
          type: "reality_tear",
          ownerSlot: actor.slot || 0,
          tickCd: 0.08,
          rad,
          dmg: tickDmg,
          lvl,
        },
      });
      castDur = 0.52;
      casted = true;
    } else if (slot.id === "null_step") {
      const sx = actor.x, sy = actor.y;
      const dashDist = 175 + tier * 28;
      const tx = clamp(actor.x + dirX * dashDist, WALL_X + actor.r + 6, CANVAS_W - WALL_X - actor.r - 6);
      const ty = clamp(actor.y + dirY * dashDist, WALL_Y + actor.r + 6, CANVAS_H - WALL_Y - actor.r - 6);
      const reflRad = 130 + tier * 20;
      const reflDmg = (10 + actor.damage * 1.5) * (1 + tier * 0.225) * ddMult;
      const vId = nextVolleyId();
      const reflectNear = (px, py) => {
        let cnt = 0;
        for (let i = this.enemyShots.length - 1; i >= 0; i--) {
          const s = this.enemyShots[i];
          if (Math.hypot(s.x - px, s.y - py) < reflRad) {
            const spd = Math.max(380, Math.hypot(s.vx || 0, s.vy || 0) * 1.45);
            let ang = Math.atan2(-(s.vy || 0), -(s.vx || 1));
            const nearest = findNearestEnemy(45);
            if (nearest) ang = Math.atan2(nearest.y - s.y, nearest.x - s.x);
            this.tears.push({
              ownerSlot: actor.slot || 0,
              x: s.x,
              y: s.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              r: 8.5,
              life: 1.25,
              bounces: 0,
              hitSet: new Set(),
              isSoulSpear: true,
              spearHoming: true,
              color: "#ff4d6d",
              shape: "star",
              bonusDmg: reflDmg,
              useBonusDmg: true,
              ddApplied: true,
              volleyId: vId,
            });
            this.spawnParticles(s.x, s.y, "#e0aaff", 5, 95);
            this.enemyShots.splice(i, 1);
            cnt++;
          }
        }
        return cnt;
      };
      const reflected = reflectNear(sx, sy) + reflectNear(tx, ty);
      const safePos = findSafeDropPos(room, tx, ty, actor.r);
      actor.x = safePos.x;
      actor.y = safePos.y;
      actor.invuln = Math.max(actor.invuln, lvl >= 3 ? 0.42 : lvl === 2 ? 0.35 : 0.28);
      if (lvl >= 5) {
        addVfx({
          kind: "null_step_mine",
          x: sx,
          y: sy,
          r: 105,
          lvl,
          color: "#ff4d6d",
          life: 1.0,
          maxLife: 1.0,
          sim: {
            type: "void_mine",
            ownerSlot: actor.slot || 0,
            rad: 105,
            dmg: (13 + actor.damage * 1.9) * ddMult,
          },
        });
      }
      addVfx({ kind: "null_step", sx, sy, x: actor.x, y: actor.y, r: reflRad, angle: baseA, lvl, color: "#e0aaff", life: 0.98, maxLife: 0.98 });
      castDur = 0.44;
      casted = true;
    } else if (slot.id === "oblivion_ray") {
      const blades = lvl >= 5 ? 4 : lvl >= 3 ? 3 : 2;
      const rad = 70 + tier * 14;
      const tickDmg = (5.5 + actor.damage * 0.92) * (1 + tier * 0.22) * ddMult;
      const spd = 225;
      const bPad = Math.round(rad * 1.04);
      addVfx({
        kind: "oblivion_ray",
        x: clamp(actor.x + Math.cos(baseA) * 34, WALL_X + bPad, CANVAS_W - WALL_X - bPad),
        y: clamp(actor.y + Math.sin(baseA) * 34, WALL_Y + bPad, CANVAS_H - WALL_Y - bPad),
        r: rad,
        angle: baseA,
        count: blades,
        lvl,
        color: "#c77dff",
        life: 1.75 + tier * 0.3,
        maxLife: 1.75 + tier * 0.3,
        sim: {
          type: "void_cross",
          ownerSlot: actor.slot || 0,
          vx: Math.cos(baseA) * spd,
          vy: Math.sin(baseA) * spd,
          tickCd: 0.08,
          rad,
          dmg: tickDmg,
          lvl,
        },
      });
      castDur = 0.52;
      casted = true;
    }

    if (casted) {
      sfx.ability(slot.id, actor.slot === 0 ? 1.0 : 0.68, false);
      if (this.isTutorial && this.tutorial && actor.slot === 0) {
        this.tutorial.castCount = (this.tutorial.castCount || 0) + 1;
      }
      actor.attackFaceX = dirX;
      actor.attackFaceY = dirY;
      actor.faceX = dirX;
      actor.faceY = dirY;
      actor.castAbilityId = slot.id;
      actor.castMaxAnim = castDur;
      actor.castAnim = castDur;
      actor.shootAnim = Math.max(actor.shootAnim || 0, 0.16);
      actor.shootHand = -(actor.shootHand || 1);
      this.flashLight(def.color || "#ffd166", 0.22);
      actor.mana = Math.min(actor.maxMana, Math.max(0, actor.mana - reqMana) + manaRefund);
      actor.manaRegenDelay = actor.melee ? 0.6 : 1.1;
      const lvlCdFactor = 1 - (lvl - 1) * 0.04;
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
    if (
      typeof uiTipTarget !== "undefined" &&
      uiTipTarget &&
      uiTipTarget.id === "btn-ab-usable" &&
      typeof hideUiTooltip === "function"
    ) {
      hideUiTooltip();
    }

    if (u.id === "reset_seal") {
      for (const ab of actor.abilities || []) if (ab) ab.cd = 0;
      actor.mana = Math.min(actor.maxMana, actor.mana + actor.maxMana * 0.6);
      sfx.item();
      this.spawnParticles(actor.x, actor.y, "#80ed99", 24, 170);
      this.addFloatText(actor.x, actor.y - 26, "ОБНУЛЕНИЕ КД!", "#80ed99");
    } else if (u.id === "ash_grimoire") {
      const bonusSouls = Math.max(20, Math.round(this.player.nextLevelSouls * 0.35));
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
      const nonBoss = room.enemies
        .filter((e) => e && !e.isBoss && !e._isBossConstruct && e.hp > 0)
        .sort(
          (a, b) =>
            Math.hypot(a.x - actor.x, a.y - actor.y) -
            Math.hypot(b.x - actor.x, b.y - actor.y),
        );
      if (nonBoss.length > 0) {
        const target = nonBoss[0];
        this.spawnParticles(target.x, target.y, "#ffd166", 24, 170);
        this.damageEnemy(target, 9999, "#ffd166", true, actor);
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
      this.shake(5.0, 0.18);
      sfx.finger();
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        if (room.enemies[i])
          this.damageEnemy(room.enemies[i], 40, "#c77dff", true, actor);
      }
      this.addFloatText(actor.x, actor.y - 26, "ВОЛНА РАЗЛОМА!", "#c77dff");
    } else if (u.id === "prism_ward") {
      actor.invuln = Math.max(actor.invuln, 4.5);
      actor.hasteTimer = Math.max(actor.hasteTimer, 4.5);
      sfx.bkb();
      this.spawnParticles(actor.x, actor.y, "#4cc9f0", 22, 160);
      this.addFloatText(actor.x, actor.y - 26, "ПРИЗМЕННЫЙ БАРЬЕР 4.5с!", "#4cc9f0");
    } else if (u.id === "stasis_flask") {
      this.timeFreezeTimer = Math.max(this.timeFreezeTimer, 3.5);
      for (const e of room.enemies) e.slowTimer = Math.max(e.slowTimer, 5.0);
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
      this.addFloatText(actor.x, actor.y - 26, "КОЛБА СТАЗИСА: 3.5с!", "#90e0ef");
    } else if (u.id === "crimson_chalice") {
      addSoulHearts(actor, 2);
      actor.ddTimer = Math.max(actor.ddTimer, 8.0);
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
    const hasUnsold =
      !room.shopPedestalSold ||
      !(room.shopUsableSold && room.shopUsableSold[0]) ||
      !(room.shopUsableSold && room.shopUsableSold[1]) ||
      !room.shopHeartSold ||
      !room.shopBombSold;
    if (!hasUnsold) {
      this.addFloatText(rm.x, rm.y - 16, "Всё раскуплено!", "#cbd5e1");
      return;
    }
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
  tickCoopRestart(dt) {
    if (this.netRole !== "host") return false;
    const hostHold =
      gameState === STATE.PLAYING &&
      !window.YaBridge?.isAudioBlocked() &&
      isActionDown("restart") &&
      !rHoldLocked;
    this.player.restartHold = hostHold;

    const participants = [this.player];
    for (const rp of this.remotePlayers) {
      if (!rp) continue;
      if (net.conns && net.conns.has(rp.slot) && !rp.disconnected) {
        rp.restartHold = !!net.getInput(rp.slot).restartHold;
        participants.push(rp);
      } else {
        rp.restartHold = false;
      }
    }

    const total = participants.length;
    let holders = 0;
    for (const pl of participants) {
      if (pl.restartHold) holders++;
    }
    this.coopRestartHolders = holders;
    this.coopRestartTotal = total;

    if (total > 0 && holders === total) {
      this.coopRestartTimer = Math.min(R_HOLD_DURATION, (this.coopRestartTimer || 0) + dt);
      if (this.coopRestartTimer >= R_HOLD_DURATION) {
        this.coopRestartTimer = 0;
        rHoldTimer = 0;
        rHoldLocked = isActionDown("restart");
        if (net.conns && net.conns.size > 0) {
          net.hostStartGame(true);
        } else {
          startNewRun(true, getCurrentRunCharId());
        }
        return true;
      }
    } else if ((this.coopRestartTimer || 0) > 0) {
      this.coopRestartTimer = Math.max(0, this.coopRestartTimer - dt * 2.8);
    }
    return false;
  }

  update(dt) {
    if (this._floorTransitionPending) return;
    if (this.netRole === "client") {
      if (this.roomTransition > 0) {
        this.roomTransition = Math.max(0, this.roomTransition - dt);
      }
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        if (this.shakeTimer <= 0) this.shakeMag = 0;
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
      for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
        const de = this.dyingEnemies[i];
        de.life -= dt;
        de.hitFlash = Math.max(0, (de.life / Math.max(0.05, de.maxLife)) * 0.1);
        if (de.life <= 0) this.dyingEnemies.splice(i, 1);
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
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer <= 0) this.shakeMag = 0;
    }
    if (this.camKick > 0) this.camKick = Math.max(0, this.camKick - dt * 5.2);
    if (this.lightFlashTimer > 0) this.lightFlashTimer = Math.max(0, this.lightFlashTimer - dt);
    if (this.netRole === "host" && this.tickCoopRestart(dt)) {
      return;
    }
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
    if ((p.attackComboTimer || 0) > 0) {
      p.attackComboTimer = Math.max(0, p.attackComboTimer - dt);
      if (p.attackComboTimer <= 0) p.attackCombo = 0;
    }
    if (p.brimFireTimer > 0) p.brimFireTimer = Math.max(0, p.brimFireTimer - dt);
    if (p.castAnim > 0) p.castAnim = Math.max(0, p.castAnim - dt);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.hurtBlink > 0) p.hurtBlink = Math.max(0, p.hurtBlink - dt);
    if (p.hurtAnim > 0) p.hurtAnim = Math.max(0, p.hurtAnim - dt);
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
    if ((p.slowTimer || 0) > 0) p.slowTimer = Math.max(0, p.slowTimer - dt);
    if ((p.burnTimer || 0) > 0) {
      p.burnTimer = Math.max(0, p.burnTimer - dt);
      if (p.bkbTimer <= 0) p.stamina = Math.max(0, p.stamina - 14 * dt);
      if (Math.random() < dt * 8) this.spawnParticles(p.x, p.y, "#ff7b00", 1, 45);
    }
    if ((p.poisonTimer || 0) > 0) {
      p.poisonTimer = Math.max(0, p.poisonTimer - dt);
      if (Math.random() < dt * 7) this.spawnParticles(p.x, p.y, "#70e000", 1, 40);
    }
    if (p.regenTimer > 0) {
      p.regenTimer -= dt;
      p.mana = Math.min(p.maxMana, p.mana + 20 * dt);
      p.stamina = Math.min(p.maxStamina, p.stamina + 30 * dt);
    }

    const pRegenMult = (p.poisonTimer || 0) > 0 && p.bkbTimer <= 0 ? 0.5 : 1;
    if ((p.staminaRegenDelay || 0) > 0) {
      p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);
    } else {
      p.stamina = Math.min(p.maxStamina, p.stamina + p.staminaRegen * pRegenMult * dt);
    }
    if ((p.manaRegenDelay || 0) > 0) {
      p.manaRegenDelay = Math.max(0, p.manaRegenDelay - dt);
    } else {
      p.mana = Math.min(p.maxMana, p.mana + p.manaRegen * pRegenMult * dt);
    }

    const pDrinking = this.tickDrinkFor(p, dt);
    if (pDrinking) {
      p._moveInX = 0;
      p._moveInY = 0;
      p.vx = 0;
      p.vy = 0;
    } else if (p.rollTimer > 0) {
      p._moveInX = p.rollDx || 0;
      p._moveInY = p.rollDy || 0;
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
      p._moveInX = mx;
      p._moveInY = my;
      const mlen = Math.hypot(mx, my);
      const cTierP = this.getComboTier();
      const comboSpdP = cTierP === 3 ? 1.18 : cTierP === 2 ? 1.12 : cTierP === 1 ? 1.06 : 1;
      const haste =
        (p.hasteTimer > 0 ? 1.45 : 1) *
        (p.bkbTimer > 0 ? p.bkbSpeedBonus || 1 : 1) *
        ((p.slowTimer || 0) > 0 && p.bkbTimer <= 0 ? 0.76 : 1) *
        comboSpdP;
      if (mlen > 0) {
        const tx = (mx / mlen) * p.speed * haste;
        const ty = (my / mlen) * p.speed * haste;
        p.vx += (tx - p.vx) * Math.min(1, dt * 13);
        p.vy += (ty - p.vy) * Math.min(1, dt * 13);
        const pAtkLocked =
          (p.brimFireTimer || 0) > 0 ||
          p.brimCharging ||
          (p.shootAnim || 0) > 0 ||
          (p.castAnim || 0) > 0;
        if (!pAtkLocked) {
          p.faceX = mx / mlen;
          p.faceY = my / mlen;
        }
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
    const pAiming = !pDrinking && p.rollTimer <= 0 && (sx !== 0 || sy !== 0 || p.brimCharging || (p.brimFireTimer || 0) > 0 || (p.shootAnim || 0) > 0.02);
    p.shootStance = pAiming
      ? Math.min(1, (p.shootStance || 0) + dt * 11)
      : Math.max(0, (p.shootStance || 0) - dt * 3.4);
    if ((sx !== 0 || sy !== 0) && (p.brimFireTimer || 0) <= 0) {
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
        p.attackFaceX = dx;
        p.attackFaceY = dy;
        p.shootCd = 0.42;
        p.shootMaxAnim = 0.24;
        p.shootAnim = 0.24;
        p.shootHand = -(p.shootHand || 1);
        if (p.melee) {
          p.attackCombo = (p.attackComboTimer || 0) > 0 ? ((p.attackCombo || 0) + 1) % 3 : 0;
          p.attackComboTimer = 0.92;
          this.performMeleeAttack(p, dx, dy, room, false);
        } else {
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
      }
    } else if (p.brimstone && !p.melee) {
      if (p.flywheel) {
        if (sx !== 0 || sy !== 0) {
          p.flywheelSpin = Math.min(1, (p.flywheelSpin || 0) + dt * 0.48);
        } else {
          p.flywheelSpin = Math.max(0, (p.flywheelSpin || 0) - dt * 0.75);
        }
      }
      const cTierPb = this.getComboTier();
      const comboFrPb = cTierPb === 3 ? 1.26 : cTierPb === 2 ? 1.18 : cTierPb === 1 ? 1.1 : 1;
      const anchorFrPb = p.anchorStance && Math.hypot(p.vx, p.vy) < 18 ? 1.35 : 1;
      const flyFrPb = p.flywheel ? 1 + (p.flywheelSpin || 0) * 0.65 : 1;
      const burnFrPb = (p.burnTimer || 0) > 0 && p.bkbTimer <= 0 ? 0.85 : 1;
      const effFrPb = p.fireRate * comboFrPb * anchorFrPb * flyFrPb * burnFrPb;
      const chargeTime =
        Math.max(
          0.24,
          ((p.brimstone === "volt" ? 0.46 : p.brimstone === "short" ? 0.52 : 0.68) * (p.chargeMult || 1)) / (effFrPb / 2.6),
        ) * (p.hasteTimer > 0 ? 0.8 : 1);
      if (sx !== 0 || sy !== 0) {
        const slen = Math.hypot(sx, sy);
        p.brimDirX = sx / slen;
        p.brimDirY = sy / slen;
        if ((p.brimFireTimer || 0) <= 0) {
          p.faceX = p.brimDirX;
          p.faceY = p.brimDirY;
        }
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
        p.attackFaceX = dx;
        p.attackFaceY = dy;
        const cTierPf = this.getComboTier();
        const comboFrP = cTierPf === 3 ? 1.26 : cTierPf === 2 ? 1.18 : cTierPf === 1 ? 1.1 : 1;
        const anchorFrP = p.anchorStance && Math.hypot(p.vx, p.vy) < 18 ? 1.35 : 1;
        const flyFrP = p.flywheel ? 1 + (p.flywheelSpin || 0) * 0.65 : 1;
        const burnFrP = (p.burnTimer || 0) > 0 && p.bkbTimer <= 0 ? 0.85 : 1;
        p.shootCd =
          (1 / (p.fireRate * comboFrP * anchorFrP * flyFrP * burnFrP)) *
          (p.hasteTimer > 0 ? 0.8 : 1);
        if (p.melee) {
          const wallHitP = this.getMeleeWallBlock(p, dx, dy, room);
          if (wallHitP) {
            p.shootCd = clamp(p.shootCd, 0.22, 0.32);
            p.shootAnim = 0;
            this.spawnParticles(wallHitP.x, wallHitP.y, "#e2e8f0", 7, 130);
            this.spawnParticles(wallHitP.x, wallHitP.y, "#ffd166", 4, 100);
            sfx.wallClang(p.melee.style);
          } else {
            p.attackCombo = (p.attackComboTimer || 0) > 0 ? ((p.attackCombo || 0) + 1) % 3 : 0;
            p.attackComboTimer = 0.92;
            p.attackCounter = (p.attackCounter || 0) + 1;
            const pFinisher = p.attackCombo === 2;
            p.shootMaxAnim = clamp(p.shootCd * (pFinisher ? 1.05 : 0.96), 0.2, 0.34);
            p.shootAnim = p.shootMaxAnim;
            p.shootHand = -(p.shootHand || 1);
            this.performMeleeAttack(p, dx, dy, room, false);
            this.triggerPostAttackSynergies(p, dx, dy, room, true);
          }
        } else {
          p.attackCombo = (p.attackComboTimer || 0) > 0 ? ((p.attackCombo || 0) + 1) % 3 : 0;
          p.attackComboTimer = 0.92;
          p.attackCounter = (p.attackCounter || 0) + 1;
          const pFinisher = p.attackCombo === 2;
          p.shootMaxAnim = clamp(p.shootCd * (pFinisher ? 1.05 : 0.96), 0.2, 0.34);
          p.shootAnim = p.shootMaxAnim;
          p.shootHand = -(p.shootHand || 1);
          const baseA = Math.atan2(dy, dx);
          const angles = getShotAngles(p.multiShot);
          const sizeMult =
            p.synergies && p.synergies.has("ash_titan") ? 1.4 : 1;
          const shortR = p.shortRange && !(p.synergies && p.synergies.has("prism_volley"));
          const tLife = p.boomerang ? (shortR ? 1.12 : 1.9) : shortR ? 0.48 : 0.95;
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
            dynamoReady ? "#38bdf8" : p.glueRicochet ? "#f4a261" : getActorBoltColor(p, this),
            3,
            75,
          );
          this.triggerPostAttackSynergies(p, dx, dy, room, false);
          sfx.tear(getActorCharId(p, this));
        }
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
    if (this.isTutorial) this.updateTutorial(dt);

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
    if (this.lightningArcs.length > 16) {
      this.lightningArcs.splice(0, this.lightningArcs.length - 16);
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
    if (this.shockwaves.length > 18) {
      this.shockwaves.splice(0, this.shockwaves.length - 18);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      sw.r = sw.maxR * (1 - clamp(sw.life / sw.maxLife, 0, 1));
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }
    this.updateAbilityVfx(dt, room);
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

  isPointInPit(room, x, y, pad = 0) {
    if (!room || !room.obstacles) return false;
    for (let i = 0; i < room.obstacles.length; i++) {
      const o = room.obstacles[i];
      if (
        o.kind === "pit" &&
        x > o.x - pad &&
        x < o.x + o.w + pad &&
        y > o.y - pad &&
        y < o.y + o.h + pad
      ) {
        return true;
      }
    }
    return false;
  }

  getRoomSolidColliders(room) {
    if (!room || !room.obstacles) return [];
    let solidCount = 0;
    for (const o of room.obstacles) {
      if (o.kind === "rock" || o.kind === "pit" || o.kind === "barrel") solidCount++;
    }
    if (room._solidColliders && room._solidCollidersKey === `${room.obstacles.length}_${solidCount}`) {
      return room._solidColliders;
    }
    const solids = room.obstacles.filter(
      (o) => o.kind === "rock" || o.kind === "pit" || o.kind === "barrel",
    );
    const merged = [];
    const usedInRun = new Set();

    // Объединяем смежные вертикальные и горизонтальные блоки в цельные коллайдеры (без 8px стыков!)
    const colGroups = new Map();
    const rowGroups = new Map();
    for (const o of solids) {
      const cxKey = Math.round(o.x / 6);
      const cyKey = Math.round(o.y / 6);
      if (!colGroups.has(cxKey)) colGroups.set(cxKey, []);
      colGroups.get(cxKey).push(o);
      if (!rowGroups.has(cyKey)) rowGroups.set(cyKey, []);
      rowGroups.get(cyKey).push(o);
    }

    for (const grp of colGroups.values()) {
      if (grp.length < 2) continue;
      grp.sort((a, b) => a.y - b.y);
      let run = [grp[0]];
      const flushRun = () => {
        if (run.length >= 2) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const r of run) {
            usedInRun.add(r);
            if (r.x < x0) x0 = r.x;
            if (r.y < y0) y0 = r.y;
            if (r.x + r.w > x1) x1 = r.x + r.w;
            if (r.y + r.h > y1) y1 = r.y + r.h;
          }
          merged.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        }
      };
      for (let i = 1; i < grp.length; i++) {
        const prev = run[run.length - 1];
        const cur = grp[i];
        if (
          Math.abs(cur.x - prev.x) < 6 &&
          Math.abs(cur.w - prev.w) < 6 &&
          cur.y - (prev.y + prev.h) <= 18
        ) {
          run.push(cur);
        } else {
          flushRun();
          run = [cur];
        }
      }
      flushRun();
    }

    for (const grp of rowGroups.values()) {
      if (grp.length < 2) continue;
      grp.sort((a, b) => a.x - b.x);
      let run = [grp[0]];
      const flushRun = () => {
        if (run.length >= 2) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const r of run) {
            usedInRun.add(r);
            if (r.x < x0) x0 = r.x;
            if (r.y < y0) y0 = r.y;
            if (r.x + r.w > x1) x1 = r.x + r.w;
            if (r.y + r.h > y1) y1 = r.y + r.h;
          }
          merged.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        }
      };
      for (let i = 1; i < grp.length; i++) {
        const prev = run[run.length - 1];
        const cur = grp[i];
        if (
          Math.abs(cur.y - prev.y) < 6 &&
          Math.abs(cur.h - prev.h) < 6 &&
          cur.x - (prev.x + prev.w) <= 18
        ) {
          run.push(cur);
        } else {
          flushRun();
          run = [cur];
        }
      }
      flushRun();
    }

    for (const o of solids) {
      if (!usedInRun.has(o)) {
        merged.push({ x: o.x, y: o.y, w: o.w, h: o.h });
      }
    }

    room._solidColliders = merged;
    room._solidCollidersKey = `${room.obstacles.length}_${solidCount}`;
    return merged;
  }

  moveEntityWithObstacles(ent, dt, canFly, room, avoidSpikes = false) {
    const startX = ent.x;
    const startY = ent.y;
    let nx = clamp(ent.x + ent.vx * dt, WALL_X + ent.r, CANVAS_W - WALL_X - ent.r);
    let ny = clamp(ent.y + ent.vy * dt, WALL_Y + ent.r, CANVAS_H - WALL_Y - ent.r);

    if (!canFly && room && room.obstacles && room.obstacles.length > 0) {
      const colliders = this.getRoomSolidColliders(room);
      let activeSpikes = null;
      if (avoidSpikes) {
        activeSpikes = [];
        for (const o of room.obstacles) {
          if (
            o.kind === "spikes" &&
            !circleRectCollide(startX, startY, ent.r * 0.9, o.x, o.y, o.w, o.h)
          ) {
            activeSpikes.push(o);
          }
        }
      }

      const resolveBox = (o) => {
        const closestX = clamp(nx, o.x, o.x + o.w);
        const closestY = clamp(ny, o.y, o.y + o.h);
        const dx = nx - closestX;
        const dy = ny - closestY;
        const d2 = dx * dx + dy * dy;
        const rr = ent.r * ent.r;
        if (d2 >= rr) return false;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = ent.r - d + 0.05;
          nx += (dx / d) * push;
          ny += (dy / d) * push;
        } else {
          const penL = nx + ent.r - o.x;
          const penR = o.x + o.w - (nx - ent.r);
          const penT = ny + ent.r - o.y;
          const penB = o.y + o.h - (ny - ent.r);
          const minP = Math.min(penL, penR, penT, penB);
          if (minP === penL) nx = o.x - ent.r - 0.05;
          else if (minP === penR) nx = o.x + o.w + ent.r + 0.05;
          else if (minP === penT) ny = o.y - ent.r - 0.05;
          else ny = o.y + o.h + ent.r + 0.05;
        }
        nx = clamp(nx, WALL_X + ent.r, CANVAS_W - WALL_X - ent.r);
        ny = clamp(ny, WALL_Y + ent.r, CANVAS_H - WALL_Y - ent.r);
        return true;
      };

      for (let pass = 0; pass < 4; pass++) {
        let hitAny = false;
        for (let i = 0; i < colliders.length; i++) {
          if (resolveBox(colliders[i])) hitAny = true;
        }
        if (activeSpikes) {
          for (let i = 0; i < activeSpikes.length; i++) {
            if (resolveBox(activeSpikes[i])) hitAny = true;
          }
        }
        if (!hitAny) break;
      }
    }

    if (Math.abs(ent.vx * dt) > 0.2 && Math.abs(nx - startX) < 0.02) ent.vx = 0;
    if (Math.abs(ent.vy * dt) > 0.2 && Math.abs(ny - startY) < 0.02) ent.vy = 0;
    ent.x = nx;
    ent.y = ny;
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
      dmg += Math.min(4.2, coins * 0.12);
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
    if ((actor.poisonTimer || 0) > 0 && (actor.bkbTimer || 0) <= 0) {
      dmg *= 0.8;
    }
    const tier = this.getComboTier();
    if (tier === 1) dmg *= 1.08;
    else if (tier === 2) dmg *= 1.18;
    else if (tier === 3) dmg *= 1.32;
    return dmg;
  }

  explodeBarrel(bx, by, room, attacker = null) {
    const ownerAtk = attacker || this.player;
    const R = 115;
    const dmg = 38 + this.floorIndex * 14;
    sfx.bombExplode();
    this.shake(4.8, 0.18);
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
    if (room.decals.length > 36) room.decals.shift();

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
          this.secretsFound++;
          if (this.isTutorial && this.tutorial) {
            this.tutorial.secretOpened = true;
          } else {
            trialsProfile.totalSecrets = (trialsProfile.totalSecrets || 0) + 1;
            if (trialsProfile.totalSecrets >= 5) unlockFeat("secrets_5", this.runUnlocks);
            saveTrialsProfile();
          }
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
        this.damageEnemy(e, dmg, "#ff7b00", true, ownerAtk);
      }
    }

    if (this.roomGraceTimer <= 0) {
      for (const pl of this.getLivingPlayers()) {
        if (
          Math.hypot(pl.x - bx, pl.y - by) < R * 0.72 &&
          pl.rollTimer <= 0 &&
          pl.bkbTimer <= 0
        ) {
          if (pl.slot === 0)
            this.hurtPlayer(1, "Подорвался на пороховой бочке");
          else this.hurtRemotePlayer(pl, 1);
        }
      }
    }

    const chainBombs = [];
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const ob = this.bombs[i];
      if (ob && Math.hypot(ob.x - bx, ob.y - by) < R + 16) {
        this.bombs.splice(i, 1);
        chainBombs.push({ x: ob.x, y: ob.y, ownerSlot: ob.ownerSlot });
      }
    }
    for (const cPos of chain) {
      this.explodeBarrel(cPos.x, cPos.y, room, ownerAtk);
    }
    for (const cb of chainBombs) {
      const bAtk = this.getPlayerBySlot(cb.ownerSlot) || ownerAtk;
      this.explodeBomb(cb.x, cb.y, room, bAtk);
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
    const pool = getFloorEnemyPool(this.floorIndex);
    const corners = [
      [WALL_X + 95, WALL_Y + 85],
      [CANVAS_W - WALL_X - 95, WALL_Y + 85],
      [WALL_X + 95, CANVAS_H - WALL_Y - 85],
      [CANVAS_W - WALL_X - 95, CANVAS_H - WALL_Y - 85],
    ];
    const waveCount = this.floorIndex >= 1 ? 4 : 3;
    const champTypes = ["crimson", "swift", "armored"];
    const eOpts = { pacts: this.activePacts, modId: this.floorModId };
    for (let k = 0; k < waveCount; k++) {
      const [ex, ey] = corners[k % corners.length];
      const e = createEnemy(
        pickFloorEnemyKind(pool, room.enemies, 1, 0.14),
        ex,
        ey,
        this.floorIndex,
        coopMult,
        false,
        eOpts,
      );
      applyChampionTrait(e, champTypes[k % champTypes.length]);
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
      this.damageEnemy(nextTarget, jumpDmg, "#4cc9f0", false, owner);
      if (nextTarget.burnTimer > 0 && owner.synergies && owner.synergies.has("volcanic_tempest")) {
        this.triggerVolcanicEruption(nextTarget.x, nextTarget.y, owner, baseDmg, room);
      }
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
    this.shockwaves.push({
      x: e.x,
      y: e.y,
      r: 6,
      maxR: Math.round(rad * 0.62),
      color: "#ffffff",
      life: 0.2,
      maxLife: 0.2,
    });
    this.spawnParticles(e.x, e.y, "#caf0f8", 14, 145);
    const shockSnap = room.enemies.slice();
    for (let i = shockSnap.length - 1; i >= 0; i--) {
      const other = shockSnap[i];
      if (other && other.hp > 0 && room.enemies.includes(other) && Math.hypot(other.x - e.x, other.y - e.y) < rad + other.r) {
        if (!other.isBoss && !other.immobile) {
          other.stunTimer = Math.max(other.stunTimer || 0, 0.25);
        }
        this.damageEnemy(other, blastDmg, "#72efdd", false, owner);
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
    const expSnap = room.enemies.slice();
    for (let j = expSnap.length - 1; j >= 0; j--) {
      const other = expSnap[j];
      if (
        other &&
        other.hp > 0 &&
        room.enemies.includes(other) &&
        other.jumpHeight <= 22 &&
        Math.hypot(other.x - x, other.y - y) < rad + other.r
      ) {
        this.damageEnemy(other, baseDmg * 0.72, "#9ef01a", false, owner);
        if (other.burnTimer > 0 && owner.synergies && owner.synergies.has("volcanic_tempest")) {
          this.triggerVolcanicEruption(other.x, other.y, owner, baseDmg, room);
        }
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
        e.freezeTimer = Math.max(e.freezeTimer || 0, e.isBoss ? 1.1 : 2.2);
        e.slowTimer = Math.max(e.slowTimer || 0, 3.8);
        this.damageEnemy(e, 10 + this.getEffectiveDamage(actor) * 1.4, "#72efdd", false, actor);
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
        const orbSnap = room.enemies.slice();
        for (let j = orbSnap.length - 1; j >= 0; j--) {
          const e = orbSnap[j];
          if (!e || e.hp <= 0 || !room.enemies.includes(e) || e.jumpHeight > 22 || (e.burrowed || 0) > 0) continue;
          if (
            (e._orbCd || 0) <= 0 &&
            Math.hypot(e.x - bx, e.y - by) < e.r + 14
          ) {
            e._orbCd = 0.28;
            this.damageEnemy(e, bladeDmg, "#e5e5e5", false, pl);
          }
        }
      }
    }
  }

  // --- ПРОВЕРКА ПРЕПЯТСТВИЙ (КАМНИ БЛОКИРУЮТ АТАКИ БЕЗ МАСКИ ФАНТОМА) ---
  raycastRock(originX, originY, dx, dy, maxDist, room) {
    if (!room || !room.obstacles) return null;
    let bestDist = maxDist;
    let bestWall = null;
    for (let i = 0; i < room.obstacles.length; i++) {
      const o = room.obstacles[i];
      if (!o || o.kind !== "rock") continue;
      const minX = o.x + 2;
      const maxX = o.x + o.w - 2;
      const minY = o.y + 2;
      const maxY = o.y + o.h - 2;
      let tmin = 0;
      let tmax = bestDist;
      let hitAxis = "X";
      if (Math.abs(dx) < 1e-6) {
        if (originX < minX || originX > maxX) continue;
      } else {
        let tx1 = (minX - originX) / dx;
        let tx2 = (maxX - originX) / dx;
        if (tx1 > tx2) {
          const tmp = tx1;
          tx1 = tx2;
          tx2 = tmp;
        }
        if (tx1 > tmin) {
          tmin = tx1;
          hitAxis = "X";
        }
        if (tx2 < tmax) tmax = tx2;
        if (tmin > tmax) continue;
      }
      if (Math.abs(dy) < 1e-6) {
        if (originY < minY || originY > maxY) continue;
      } else {
        let ty1 = (minY - originY) / dy;
        let ty2 = (maxY - originY) / dy;
        if (ty1 > ty2) {
          const tmp = ty1;
          ty1 = ty2;
          ty2 = tmp;
        }
        if (ty1 > tmin) {
          tmin = ty1;
          hitAxis = "Y";
        }
        if (ty2 < tmax) tmax = ty2;
        if (tmin > tmax) continue;
      }
      if (tmin >= 4 && tmin < bestDist) {
        bestDist = tmin;
        bestWall = hitAxis;
      }
    }
    return bestWall ? { dist: bestDist, hitWall: bestWall } : null;
  }

  hasClearSight(room, x0, y0, x1, y1) {
    if (!room || !room.obstacles) return true;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 12) return true;
    const hit = this.raycastRock(x0, y0, dx / len, dy / len, len - 6, room);
    return !hit;
  }

  // Проверка удара ближним оружием прямо в стену комнаты или камень вплотную:
  // если впереди на дистанции замаха глухая стена и перед ней нет врага/бочки — удар и его эффект полностью отменяются!
  getMeleeWallBlock(actor, dx, dy, room) {
    if (!actor || !actor.melee || actor.spectral || !room) return null;
    const blockDist = actor.melee.style === "lance" ? 50 : 44;
    let bestDist = blockDist;
    let hitType = null;

    // 1. Периметр комнаты
    if (dx > 0.0001) {
      const d = (CANVAS_W - WALL_X - actor.x) / dx;
      if (d >= 0 && d < bestDist) { bestDist = d; hitType = "wall"; }
    } else if (dx < -0.0001) {
      const d = (WALL_X - actor.x) / dx;
      if (d >= 0 && d < bestDist) { bestDist = d; hitType = "wall"; }
    }
    if (dy > 0.0001) {
      const d = (CANVAS_H - WALL_Y - actor.y) / dy;
      if (d >= 0 && d < bestDist) { bestDist = d; hitType = "wall"; }
    } else if (dy < -0.0001) {
      const d = (WALL_Y - actor.y) / dy;
      if (d >= 0 && d < bestDist) { bestDist = d; hitType = "wall"; }
    }

    // 2. Каменные препятствия внутри комнаты (летающий герой бьёт над ними, но о внешние стены комнаты всё равно стучит!)
    if (!actor.flying) {
      const rockHit = this.raycastRock(actor.x, actor.y, dx, dy, bestDist, room);
      if (rockHit && rockHit.dist < bestDist) {
        bestDist = rockHit.dist;
        hitType = "rock";
      }
    }
    if (!hitType) return null;

    // Если прямо между героем и стеной стоит враг или бочка — разрешаем удар!
    for (const e of room.enemies || []) {
      if (!e || e.hp <= 0 || e.jumpHeight > 22) continue;
      const vx = e.x - actor.x;
      const vy = e.y - actor.y;
      const proj = vx * dx + vy * dy;
      const perp = Math.abs(vx * -dy + vy * dx);
      if (proj > -6 && proj - e.r < bestDist - 2 && perp < e.r + 22) {
        return null;
      }
    }
    for (const o of room.obstacles || []) {
      if (!o || o.kind !== "barrel") continue;
      const vx = o.x + o.w * 0.5 - actor.x;
      const vy = o.y + o.h * 0.5 - actor.y;
      const proj = vx * dx + vy * dy;
      const perp = Math.abs(vx * -dy + vy * dx);
      if (proj > -6 && proj - 20 < bestDist - 2 && perp < 34) {
        return null;
      }
    }

    const hitD = Math.max(actor.r + 2, bestDist);
    return {
      x: clamp(actor.x + dx * hitD, WALL_X, CANVAS_W - WALL_X),
      y: clamp(actor.y + dy * hitD, WALL_Y, CANVAS_H - WALL_Y),
      dist: hitD,
      hitType,
    };
  }

  // --- ВСПОМОГАТЕЛЬНЫЕ ЭФФЕКТЫ НОВЫХ СИНЕРГИЙ ПРЕДМЕТОВ ---
  spawnThornRing(actor, count = 6, dmgScale = 1.0) {
    if (!actor) return;
    for (let k = 0; k < count; k++) {
      const a = (Math.PI * 2 * k) / count + (actor.attackCombo || 0) * 0.25;
      this.tears.push({
        ownerSlot: actor.slot || 0,
        x: actor.x + Math.cos(a) * 16,
        y: actor.y + Math.sin(a) * 16,
        vx: Math.cos(a) * 430,
        vy: Math.sin(a) * 430,
        r: 7,
        baseR: 7,
        life: 0.62,
        maxLife: 0.62,
        bounces: 0,
        hitSet: new Set(),
        poison: true,
        shape: "thorn",
        color: "#80ed99",
        bonusDmg: (8 + actor.damage * 1.15) * dmgScale,
        useBonusDmg: true,
        isSplit: true,
      });
    }
    this.shockwaves.push({
      x: actor.x,
      y: actor.y,
      r: 10,
      maxR: 62,
      color: "#80ed99",
      life: 0.2,
      maxLife: 0.2,
    });
  }

  triggerVolcanicEruption(x, y, owner, baseDmg, room) {
    if (!owner || !room) return;
    if ((this._volcanicCd || 0) > performance.now()) return;
    this._volcanicCd = performance.now() + 260;
    const rad = 108;
    const ddMult = owner.ddTimer > 0 ? 2 : 1;
    this.shockwaves.push({
      x,
      y,
      r: 12,
      maxR: rad,
      color: "#ff6b00",
      life: 0.3,
      maxLife: 0.3,
    });
    this.spawnParticles(x, y, "#ff9f1c", 18, 185);
    for (let i = room.enemies.length - 1; i >= 0; i--) {
      const en = room.enemies[i];
      if (en && en.hp > 0 && en.jumpHeight <= 22 && Math.hypot(en.x - x, en.y - y) < rad + en.r) {
        en.burnTimer = Math.max(en.burnTimer || 0, 3.8);
        this.damageEnemy(en, baseDmg * 0.55 * ddMult, "#ff6b00", false, owner);
      }
    }
  }

  triggerOnHitSynergies(e, owner, baseDmg, isCrit, room, isMelee = false, wasDynamo = false, hitBehindRock = false) {
    if (!e || !owner || !owner.synergies || owner.synergies.size === 0 || !room) return;
    const syn = owner.synergies;
    const ddMult = owner.ddTimer > 0 ? 2 : 1;

    if (isCrit && syn.has("crimson_reaper")) {
      e.armorBroken = true;
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: 8,
        maxR: 72,
        color: "#ff2a5f",
        life: 0.22,
        maxLife: 0.22,
      });
    }

    if (isCrit && syn.has("vampiric_nova")) {
      const bRad = 94;
      owner.mana = Math.min(owner.maxMana, (owner.mana || 0) + 8);
      owner.stamina = Math.min(owner.maxStamina, (owner.stamina || 0) + 10);
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: 10,
        maxR: bRad,
        color: "#ff2a5f",
        life: 0.26,
        maxLife: 0.26,
      });
      this.spawnParticles(e.x, e.y, "#ff4d6d", 14, 165);
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const other = room.enemies[i];
        if (other && other !== e && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) < bRad + other.r) {
          this.damageEnemy(other, baseDmg * 0.45 * ddMult, "#ff2a5f", false, owner);
        }
      }
    }

    if (isCrit && e.slowTimer > 0 && syn.has("frostbite_shatter")) {
      e.freezeTimer = Math.max(e.freezeTimer || 0, e.isBoss ? 0.4 : 1.1);
      const fRad = 108;
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: 10,
        maxR: fRad,
        color: "#38bdf8",
        life: 0.28,
        maxLife: 0.28,
      });
      this.spawnParticles(e.x, e.y, "#caf0f8", 16, 170);
      this.addFloatText(e.x, e.y - e.r - 18, "РАСКОЛ!", "#72efdd");
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const other = room.enemies[i];
        if (other && other !== e && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) < fRad + other.r) {
          other.slowTimer = Math.max(other.slowTimer || 0, 2.8);
          this.damageEnemy(other, baseDmg * 0.65 * ddMult, "#38bdf8", false, owner);
        }
      }
    }

    if (syn.has("phantom_executioner")) {
      e.armorBroken = true;
      if (hitBehindRock) {
        this.damageEnemy(e, baseDmg * 0.35 * ddMult, "#a855f7", false, owner);
        this.spawnParticles(e.x, e.y, "#c084fc", 10, 140);
      }
      if ((owner.attackCombo || 0) === 2 && (e._phSlashCd || 0) < performance.now()) {
        e._phSlashCd = performance.now() + 340;
        const pRad = 86;
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 8,
          maxR: pRad,
          color: "#a855f7",
          life: 0.24,
          maxLife: 0.24,
        });
        for (let i = room.enemies.length - 1; i >= 0; i--) {
          const other = room.enemies[i];
          if (other && other !== e && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) < pRad + other.r) {
            this.damageEnemy(other, baseDmg * 0.42 * ddMult, "#a855f7", false, owner);
          }
        }
      }
    }

    if (syn.has("plasma_vortex") && (e._vortexCd || 0) < performance.now()) {
      e._vortexCd = performance.now() + 450;
      const vRad = 135;
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: vRad,
        maxR: 16,
        color: "#c084fc",
        life: 0.24,
        maxLife: 0.24,
      });
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const other = room.enemies[i];
        if (!other || other === e || other.hp <= 0 || other.immobile || other.isBoss) continue;
        const vx = e.x - other.x;
        const vy = e.y - other.y;
        const vd = Math.hypot(vx, vy);
        if (vd > 16 && vd < vRad + other.r) {
          const pull = (1 - vd / (vRad + other.r)) * 185;
          other.vx += (vx / vd) * pull;
          other.vy += (vy / vd) * pull;
        }
      }
    }

    if (wasDynamo && syn.has("running_storm")) {
      const visited = new Set([e]);
      let cur = e;
      for (let step = 0; step < 3; step++) {
        let nextT = null, bestD = 230;
        for (const other of room.enemies) {
          if (!other || visited.has(other) || other.hp <= 0) continue;
          const d = Math.hypot(other.x - cur.x, other.y - cur.y);
          if (d < bestD) { bestD = d; nextT = other; }
        }
        if (!nextT) break;
        visited.add(nextT);
        this.damageEnemy(nextT, baseDmg * 0.85 * ddMult, "#34d399", false, owner);
        this.lightningArcs.push({
          x1: cur.x, y1: cur.y, x2: nextT.x, y2: nextT.y,
          color: "#34d399", width: 3.4, life: 0.26,
        });
        cur = nextT;
      }
    }
  }

  triggerPostAttackSynergies(actor, dx, dy, room, isMelee = false) {
    if (!actor || !actor.synergies || actor.synergies.size === 0 || !room) return;
    const syn = actor.synergies;
    const cnt = actor.attackCounter || 0;
    const ddMult = actor.ddTimer > 0 ? 2 : 1;
    const effDmg = this.getEffectiveDamage(actor);

    if (syn.has("seismic_quake") && cnt > 0 && cnt % 3 === 0) {
      const qDist = isMelee ? 68 : 84;
      const qx = clamp(actor.x + dx * qDist, WALL_X + 24, CANVAS_W - WALL_X - 24);
      const qy = clamp(actor.y + dy * qDist, WALL_Y + 24, CANVAS_H - WALL_Y - 24);
      const qRad = 132;
      this.shockwaves.push({ x: qx, y: qy, r: 14, maxR: qRad, color: "#f59e0b", life: 0.34, maxLife: 0.34 });
      this.shockwaves.push({ x: qx, y: qy, r: 8, maxR: Math.round(qRad * 0.58), color: "#ffe066", life: 0.22, maxLife: 0.22 });
      this.spawnParticles(qx, qy, "#f59e0b", 18, 175);
      if (actor.slot === 0) this.shake(4.0, 0.14);
      for (let i = room.enemies.length - 1; i >= 0; i--) {
        const en = room.enemies[i];
        if (en && en.hp > 0 && en.jumpHeight <= 22 && Math.hypot(en.x - qx, en.y - qy) < qRad + en.r) {
          if (!en.isBoss && !en.immobile) en.stunTimer = Math.max(en.stunTimer || 0, 0.9);
          else en.slowTimer = Math.max(en.slowTimer || 0, 1.8);
          this.damageEnemy(en, effDmg * 0.75 * ddMult, "#f59e0b", false, actor);
        }
      }
    }

    if (syn.has("thorn_juggernaut") && cnt > 0 && cnt % 3 === 0) {
      this.spawnThornRing(actor, 6, 0.85);
    }

    if (syn.has("chrono_echo") && cnt > 0 && cnt % 4 === 0) {
      if (this.abilityVfx.length > 36) this.abilityVfx.shift();
      this.abilityVfx.push({
        kind: "time_snare",
        x: actor.x,
        y: actor.y,
        r: 75,
        angle: Math.atan2(dy, dx),
        color: "#72efdd",
        life: 0.26,
        maxLife: 0.26,
        sim: {
          type: isMelee ? "melee_chrono_echo" : "ranged_chrono_echo",
          ownerSlot: actor.slot || 0,
          delay: 0.17,
          dx,
          dy,
          done: false,
        },
      });
    }
  }

  // --- ПОЛНОЦЕННЫЙ БЛИЖНИЙ БОЙ СО СТАКОМ ВСЕХ ПРЕДМЕТОВ И СИНЕРГИЙ ---
  performMeleeAttack(actor, dx, dy, room, isEcho = false, echoMultOverride = null) {
    if (!actor || !actor.melee || !room) return;
    const isGhostSwing = !!actor.isGhost;
    const m = actor.melee;
    const syn = isGhostSwing ? null : actor.synergies;
    const hasPrismVolley = !!(syn && syn.has("prism_volley"));
    const hasAshTitan = !!(syn && syn.has("ash_titan"));
    const hasBloodWhirl = !!(syn && syn.has("blood_whirl"));
    const hasAmberPrism = !!(syn && syn.has("amber_prism"));
    const hasFate = !!(syn && syn.has("fate_dice"));
    const isFurnace = !isGhostSwing && !!(actor.brimstone || actor.beamBurst);
    const comboStep = isEcho ? 1 : (actor.attackCombo || 0);
    const isFinisher = !isEcho && comboStep === 2;

    let baseA = Math.atan2(dy, dx);
    const extraShots = Math.max(0, (actor.multiShot || 1) - 1);

    if (isEcho && this.getMeleeWallBlock(actor, dx, dy, room)) return;

    // 1. Расчёт дальности и угла дуги (компактные стартовые радиусы + честный стак предметов)
    const sizeScale = clamp(1 + Math.max(0, (actor.tearSize || 7) - 7) * 0.036, 0.88, 1.34);
    const speedReach = clamp(1 + ((actor.tearSpeed || 430) - 430) / 430 * 0.18, 0.92, 1.2);
    const titanMult = hasAshTitan ? 1.18 : 1;
    const shortMult = actor.shortRange ? (hasPrismVolley ? 1.12 : 0.82) : 1;
    const prismRangeMult = actor.growingTears ? 1.2 : 1;
    const homingRangeMult = actor.homing ? 1.08 : 1;
    const pierceRangeMult = actor.piercing ? 1.18 : 1;
    const spectralRangeMult = actor.spectral ? 1.22 : 1;
    const furnaceRangeMult = isFurnace ? 1.25 : 1;
    const echoRangeMult = isEcho ? 1.08 : 1;

    const range = Math.round(
      clamp(
        (m.range || 88) *
          sizeScale *
          speedReach *
          titanMult *
          shortMult *
          prismRangeMult *
          homingRangeMult *
          pierceRangeMult *
          spectralRangeMult *
          furnaceRangeMult *
          echoRangeMult *
          (isFinisher ? 1.1 : 1),
        64,
        215,
      ),
    );
    // multiShot: 3 -> широкая дуга, 4+ -> круговой 360° вихрь!
    const arc =
      extraShots >= 3
        ? Math.PI * 2
        : Math.min(Math.PI * 2, (m.arc || 2.2) + extraShots * 0.48 + (isFurnace ? 0.35 : 0));
    const halfArc = arc * 0.5;

    // Магнитный Компас (homing): плавный доворот удара (до ±39°) на ближайшего врага впереди + умеренная стяжка
    if (!isGhostSwing && actor.homing && !isEcho && room.enemies.length > 0) {
      let bestTarget = null;
      let bestScore = Infinity;
      for (const e of room.enemies) {
        if (!e || e.hp <= 0 || e.jumpHeight > 22) continue;
        const d = Math.hypot(e.x - actor.x, e.y - actor.y);
        if (d > range + e.r + 75) continue;
        let diff = Math.atan2(e.y - actor.y, e.x - actor.x) - baseA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= 0.78) {
          const score = d + Math.abs(diff) * 85;
          if (score < bestScore) {
            bestScore = score;
            bestTarget = e;
          }
        }
      }
      if (bestTarget) {
        let diff = Math.atan2(bestTarget.y - actor.y, bestTarget.x - actor.x) - baseA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        baseA += clamp(diff, -0.68, 0.68);
        actor.attackFaceX = Math.cos(baseA);
        actor.attackFaceY = Math.sin(baseA);
        actor.faceX = actor.attackFaceX;
        actor.faceY = actor.attackFaceY;
      }
    }

    const aimX = Math.cos(baseA);
    const aimY = Math.sin(baseA);
    const dynamoReady = !isGhostSwing && !isEcho && actor.dynamoBoots && (actor.dynamoCharge || 0) >= 0.98;
    if (dynamoReady) actor.dynamoCharge = 0;
    const isCounter = !isGhostSwing && !isEcho && (actor.counterTimer || 0) > 0;
    if (isCounter) actor.counterTimer = 0;

    const ddMult = actor.ddTimer > 0 ? 2 : 1;
    const effDmg = this.getEffectiveDamage(actor);
    const echoDmgMult = isEcho
      ? echoMultOverride !== null
        ? echoMultOverride
        : hasBloodWhirl
          ? 0.8
          : 0.65
      : 1;
    // Стак урона от multiShot, piercing, spectral (бонус prism_volley +25% уже учтён в getEffectiveDamage)
    const stackDmgMult =
      (m.dmgMult || 1.1) *
      (1 + extraShots * 0.22) *
      (actor.piercing ? 1.16 : 1) *
      (actor.spectral ? 1.15 : 1) *
      (isFinisher ? 1.18 : 1) *
      echoDmgMult;
    const critMult =
      (syn && syn.has("crimson_reaper") ? 3.2 : 2.5) +
      (actor.critBonusMult || 0);
    const cTier = this.getComboTier();
    const comboCrit = cTier === 3 ? 0.14 : cTier === 2 ? 0.06 : 0;
    const fxCol = isGhostSwing
      ? "#9be7ff"
      : dynamoReady
        ? "#38bdf8"
        : isFurnace
          ? "#ff7b00"
          : actor.glueRicochet
            ? "#f4a261"
            : m.color || getActorBoltColor(actor, this);

    const inArc = (tx, ty, targetR, maxR = range, checkWall = true) => {
      const vx = tx - actor.x;
      const vy = ty - actor.y;
      const d = Math.hypot(vx, vy);
      if (d > maxR + targetR) return false;
      if (checkWall && !actor.spectral && !actor.flying && !this.hasClearSight(room, actor.x, actor.y, tx, ty)) {
        return false;
      }
      if (arc >= Math.PI * 1.98 || d <= actor.r + targetR + 24) return true;
      let diff = Math.atan2(vy, vx) - baseA;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const angPad = Math.atan2(targetR * 0.65, Math.max(24, d));
      return Math.abs(diff) <= halfArc + angPad;
    };

    // Если удар прошёл рядом с камнем на средней дистанции, всё равно даём слабую искру на камне
    if (!actor.spectral && !actor.flying && !isEcho) {
      const rockHit = this.raycastRock(actor.x, actor.y, aimX, aimY, range * 0.78, room);
      if (rockHit) {
        this.spawnParticles(actor.x + aimX * rockHit.dist, actor.y + aimY * rockHit.dist, "#cbd5e1", 4, 90);
      }
    }

    // 1.5. Магнитный Компас (homing): умеренно подтягивает врагов в переднем секторе (до +34px за краем дуги)
    if (!isGhostSwing && actor.homing && !isEcho && this.timeFreezeTimer <= 0) {
      const pullMaxR = range + 34;
      let pulledAny = false;
      for (const e of room.enemies) {
        if (!e || e.hp <= 0 || e.immobile || e.jumpHeight > 22 || (e.freezeTimer || 0) > 0) continue;
        const vx = e.x - actor.x;
        const vy = e.y - actor.y;
        const d = Math.hypot(vx, vy);
        if (d <= range * 0.68 || d > pullMaxR + e.r) continue;
        let diff = Math.atan2(vy, vx) - baseA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > Math.min(Math.PI, halfArc + 0.24)) continue;
        if (!actor.spectral && !actor.flying && !this.hasClearSight(room, actor.x, actor.y, e.x, e.y)) continue;
        const stepP = e.isBoss ? 8 : Math.min(22, Math.max(12, (d - range * 0.72) * 0.5));
        e.x = clamp(e.x - (vx / d) * stepP, WALL_X + e.r, CANVAS_W - WALL_X - e.r);
        e.y = clamp(e.y - (vy / d) * stepP, WALL_Y + e.r, CANVAS_H - WALL_Y - e.r);
        if (!e.flying) pushOutOfObstacles(e, room);
        this.spawnParticles(e.x, e.y, "#c77dff", 4, 85);
        pulledAny = true;
      }
      if (pulledAny) {
        this.shockwaves.push({
          x: actor.x + aimX * (range * 0.55),
          y: actor.y + aimY * (range * 0.55),
          r: Math.round(range * 0.72),
          maxR: 16,
          color: "#c77dff",
          life: 0.16,
          maxLife: 0.16,
        });
      }
    }

    // 2. Урон всем врагам в дуге / коридоре удара
    let hitCount = 0;
    const enemySnap = room.enemies.slice();
    for (let j = enemySnap.length - 1; j >= 0; j--) {
      const e = enemySnap[j];
      if (!e || e.hp <= 0 || !room.enemies.includes(e) || e.jumpHeight > 22) continue;
      if (!inArc(e.x, e.y, e.r)) continue;
      hitCount++;

      const distToE = Math.hypot(e.x - actor.x, e.y - actor.y);
      // Призма (growingTears): свит-спот по внешней половине удара даёт до +45% урона!
      let prismSweet = 1;
      if (actor.growingTears && distToE >= range * 0.46) {
        const edgeFrac = clamp((distToE - range * 0.46) / Math.max(20, range * 0.54), 0, 1);
        prismSweet = 1 + 0.15 + edgeFrac * 0.3;
      }

      let dmg = isGhostSwing
        ? effDmg * 0.5
        : effDmg * stackDmgMult * prismSweet * ddMult;
      let isCrit = false;
      if (isCounter) {
        dmg *= critMult * 1.35;
        isCrit = true;
        this.spawnParticles(e.x, e.y, "#72efdd", 14, 160);
        this.addFloatText(e.x, e.y - e.r - 22, "КОНТРАТАКА!", "#72efdd");
      } else if (dynamoReady || Math.random() < actor.critChance + comboCrit) {
        dmg *= critMult;
        isCrit = true;
      } else if (!hasFate && actor.dudChance > 0 && Math.random() < actor.dudChance) {
        dmg *= 0.5;
      }

      if (!isGhostSwing && actor.desolator) {
        if (e.champion === "armored" && (e.champShieldTimer || 0) > 0 && !e.armorBroken) {
          e.champShieldTimer = 0;
          this.spawnParticles(e.x, e.y, "#7dd3fc", 16, 175);
          this.addFloatText(e.x, e.y - e.r - 16, "ЩИТ ПРОБИТ!", "#7dd3fc");
        }
        e.armorBroken = true;
      }
      if (e.armorBroken) dmg *= 1.3;
      // Хрустальная Игла (piercing): пробивает половину снижения урона у бронированных чемпионов!
      if (actor.piercing && e.champion === "armored" && !e.armorBroken) {
        dmg *= 1.35;
      }

      if (actor.skadi || actor.glueRicochet) e.slowTimer = Math.max(e.slowTimer || 0, actor.glueRicochet ? 3.2 : 2.6);
      if (actor.pyro || isFurnace) e.burnTimer = Math.max(e.burnTimer || 0, 3.2);
      if (actor.poison) e.poisonTimer = Math.max(e.poisonTimer || 0, 4.0);

      this.damageEnemy(e, dmg, prismSweet > 1.25 ? "#ffe066" : isCrit ? "#ffbe0b" : fxCol, isCrit, actor);
      this.spawnParticles(e.x, e.y, prismSweet > 1.25 ? "#ffe066" : fxCol, prismSweet > 1.25 ? 10 : 7, 130);

      if (!e.immobile && this.timeFreezeTimer <= 0 && (e.freezeTimer || 0) <= 0) {
        const kx = e.x - actor.x;
        const ky = e.y - actor.y;
        const klen = Math.hypot(kx, ky) || 1;
        const armMult =
          e.champion === "armored" && !e.armorBroken
            ? (e.champShieldTimer || 0) > 0
              ? 0.1
              : 0.3
            : 1;
        if (actor.homing && !actor.heavyKnockback) {
          // Магнитный Компас: ощутимо подтягивает врага в центр дуги удара (на дистанцию ~46px)
          const idealX = actor.x + aimX * Math.min(54, range * 0.56);
          const idealY = actor.y + aimY * Math.min(54, range * 0.56);
          const pxP = idealX - e.x;
          const pyP = idealY - e.y;
          const pDist = Math.hypot(pxP, pyP) || 1;
          const pullStep = Math.min(e.isBoss ? 14 : 34, pDist * (e.isBoss ? 0.22 : 0.48)) * armMult;
          if (pDist > 12) {
            e.x = clamp(e.x + (pxP / pDist) * pullStep, WALL_X + e.r, CANVAS_W - WALL_X - e.r);
            e.y = clamp(e.y + (pyP / pDist) * pullStep, WALL_Y + e.r, CANVAS_H - WALL_Y - e.r);
            if (!e.flying) pushOutOfObstacles(e, room);
            e.vx = e.vx * 0.4 + (pxP / pDist) * (e.isBoss ? 40 : 125) * armMult;
            e.vy = e.vy * 0.4 + (pyP / pDist) * (e.isBoss ? 40 : 125) * armMult;
            this.spawnParticles(e.x, e.y, "#c77dff", 5, 95);
          }
        } else {
          const kbBase =
            ((m.knockback || 110) +
              (actor.heavyKnockback ? 65 : 0) +
              (actor.bouncing || actor.glueRicochet ? 42 : 0)) *
            (actor.homing ? 0.35 : 1);
          const kb = (e.isBoss ? Math.min(95, kbBase * 0.28) : kbBase) * armMult;
          e.vx += (kx / klen) * kb;
          e.vy += (ky / klen) * kb;
        }
      }

      const hitThroughRock = !!actor.spectral && !this.hasClearSight(room, actor.x, actor.y, e.x, e.y);
      this.triggerThermalShock(e, actor, effDmg, room);
      this.triggerChainLightning(e, actor, effDmg, room, false);
      this.triggerOnHitSynergies(e, actor, effDmg, isCrit, room, true, dynamoReady, hitThroughRock);
      if (actor.explosive && !isEcho) {
        this.triggerExplosiveImpact(e.x, e.y, actor, effDmg, room, true);
      }

      // Янтарный Клей (glueRicochet / bouncing): вязкая янтарная волна отскока (+35% урона по соседям и смола!)
      if ((actor.glueRicochet || actor.bouncing) && !isEcho) {
        const gRad = actor.glueRicochet ? 96 : 76;
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 8,
          maxR: gRad,
          color: "#f4a261",
          life: 0.22,
          maxLife: 0.22,
        });
        for (let oi = room.enemies.length - 1; oi >= 0; oi--) {
          const other = room.enemies[oi];
          if (other && other !== e && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) < gRad + other.r) {
            if (actor.glueRicochet) other.slowTimer = Math.max(other.slowTimer || 0, 3.0);
            this.damageEnemy(other, effDmg * 0.35 * ddMult, "#f4a261", false, actor);
          }
        }
      }

      // Семя Раскола (splitShot): вторичная ударная волна раскола вокруг каждой цели (без лишних пуль!)
      if (actor.splitShot && !isEcho) {
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 8,
          maxR: 70,
          color: fxCol,
          life: 0.22,
          maxLife: 0.22,
        });
        for (let oi = room.enemies.length - 1; oi >= 0; oi--) {
          const other = room.enemies[oi];
          if (other && other !== e && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) < 70 + other.r) {
            this.damageEnemy(other, effDmg * 0.45 * ddMult, fxCol, false, actor);
          }
        }
      }
    }

    // 2.5. Возврат ресурсов ближникам за попадание + Кровавая Жатва Сангвина по сериям ударов (работает и на боссах!)
    if (hitCount > 0 && !isEcho) {
      actor.stamina = Math.min(actor.maxStamina, (actor.stamina || 0) + 3);
      actor.mana = Math.min(actor.maxMana, (actor.mana || 0) + 2.5);
      if (actor.bloodHarvest) {
        actor._bloodHits = (actor._bloodHits || 0) + hitCount;
        const needHits = actor.leechEnhanced ? 10 : 14;
        if (actor._bloodHits >= needHits) {
          actor._bloodHits = 0;
          if (actor.maxHp > 0 && actor.hp < actor.maxHp) {
            actor.hp = Math.min(actor.maxHp, actor.hp + 1);
            this.spawnParticles(actor.x, actor.y, "#ff2a5f", 10, 120);
            this.addFloatText(actor.x, actor.y - 24, "+0.5♥ ЖАТВА", "#ff4d6d");
          } else if ((actor.soulHearts || 0) < 4) {
            if (addSoulHearts(actor, 1) > 0) {
              this.addFloatText(actor.x, actor.y - 24, "+0.5 ДУШИ", "#4cc9f0");
            }
          }
        }
      }
    }

    // 3. Сердце Горнила (kiln_heart / beamBurst) в ближнем бою: Пылающий Удар Горнила с плазменной вспышкой!
    if (isFurnace && !isEcho) {
      const fDist = range * 0.68;
      const fx = clamp(actor.x + aimX * fDist, WALL_X + 20, CANVAS_W - WALL_X - 20);
      const fy = clamp(actor.y + aimY * fDist, WALL_Y + 20, CANVAS_H - WALL_Y - 20);
      const bRad = hasAmberPrism ? 108 : 88;
      this.shockwaves.push({
        x: fx,
        y: fy,
        r: 12,
        maxR: bRad,
        color: hasAmberPrism ? "#f4a261" : "#ff7b00",
        life: 0.26,
        maxLife: 0.26,
      });
      this.spawnParticles(fx, fy, "#ff9f1c", 14, 155);
      for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
        const en = room.enemies[ei];
        if (en && en.hp > 0 && en.jumpHeight <= 22 && Math.hypot(en.x - fx, en.y - fy) < bRad + en.r) {
          en.burnTimer = Math.max(en.burnTimer || 0, 3.5);
          if (hasAmberPrism) en.slowTimer = Math.max(en.slowTimer || 0, 3.0);
          this.damageEnemy(en, effDmg * 0.42 * ddMult, "#ff9f1c", false, actor);
        }
      }
    }

    // 4. Разрушение взрывных бочек в дуге удара
    const obsSnap = room.obstacles.slice();
    for (let oi = obsSnap.length - 1; oi >= 0; oi--) {
      const o = obsSnap[oi];
      if (!o || o.kind !== "barrel" || !room.obstacles.includes(o)) continue;
      const bcx = o.x + o.w * 0.5;
      const bcy = o.y + o.h * 0.5;
      if (inArc(bcx, bcy, 22)) {
        o.hp = (o.hp ?? 2) - (m.style === "hammer" || m.style === "bell" || isFurnace ? 2 : 1);
        this.spawnParticles(bcx, bcy, "#ff9f1c", 8, 120);
        sfx.hit();
        if (o.hp <= 0) {
          const idxNow = room.obstacles.indexOf(o);
          if (idxNow !== -1) room.obstacles.splice(idxNow, 1);
          this.explodeBarrel(bcx, bcy, room);
        }
      }
    }

    // 5. Детонация уже взведённых бомб при ударе вплотную
    if (!isGhostSwing && this.bombs.length > 0) {
      const bSnap = this.bombs.slice();
      for (let bi = bSnap.length - 1; bi >= 0; bi--) {
        const bm = bSnap[bi];
        if (!bm || !this.bombs.includes(bm)) continue;
        if ((bm.armTimer || 0) > 0 && Math.hypot(actor.x - bm.x, actor.y - bm.y) <= 44) continue;
        if (inArc(bm.x, bm.y, 17)) {
          const curIdx = this.bombs.indexOf(bm);
          if (curIdx !== -1) this.bombs.splice(curIdx, 1);
          this.explodeBomb(bm.x, bm.y, room);
        }
      }
    }

    // 6. Сбивание вражеских снарядов (молот, колокол, кинжалы, или любой ближник с Маской Фантома / Горнилом)
    if (!isGhostSwing && (m.cutShots || actor.spectral || isFurnace) && this.enemyShots.length > 0) {
      for (let si = this.enemyShots.length - 1; si >= 0; si--) {
        const s = this.enemyShots[si];
        if (!s) continue;
        if (inArc(s.x, s.y, s.r || 7, range * 0.92)) {
          this.spawnParticles(s.x, s.y, fxCol, 5, 110);
          this.enemyShots.splice(si, 1);
        }
      }
    }

    // 7. Объёмный 3D-эффект взмаха/укола + отложенный обратный эхо-удар от Серпа Бумеранга (boomerang_sickle)!
    const vfxDur = clamp((actor.shootMaxAnim || 0.24) * (isEcho ? 0.88 : 0.95), 0.18, 0.3);
    const swingHand = (actor.shootHand || 1) * (isEcho ? -1 : 1);
    if (this.abilityVfx.length > 36) this.abilityVfx.shift();
    const slashVfx = {
      kind: "melee_slash",
      style: m.style,
      ownerSlot: actor.slot || 0,
      followOwner: true,
      x: actor.x,
      y: actor.y,
      r: range,
      angle: baseA,
      arc,
      hand: swingHand,
      count: 1 + extraShots,
      comboStep,
      isEcho: !!(isEcho || isGhostSwing),
      spectral: !!(actor.spectral || isGhostSwing),
      fiery: isFurnace,
      color: fxCol,
      life: vfxDur,
      maxLife: vfxDur,
    };
    if (!isGhostSwing && actor.boomerang && !isEcho) {
      slashVfx.sim = {
        type: "melee_echo",
        ownerSlot: actor.slot || 0,
        delay: hasBloodWhirl ? 0.095 : 0.15,
        dx: aimX,
        dy: aimY,
        done: false,
      };
    }
    this.abilityVfx.push(slashVfx);

    if (!isGhostSwing && (m.style === "hammer" || m.style === "bell") && hitCount > 0 && !isEcho) {
      this.shockwaves.push({
        x: actor.x + aimX * (range * 0.62),
        y: actor.y + aimY * (range * 0.62),
        r: 10,
        maxR: Math.round(range * 0.56),
        color: fxCol,
        life: 0.2,
        maxLife: 0.2,
      });
      if (actor.slot === 0) this.shake(2.6, 0.08);
    }
    sfx.melee(m.style);
  }

  // --- BRIMSTONE (С ПОДДЕРЖКОЙ ИСКРИВЛЯЮЩЕЙСЯ АВТОНАВОДКИ И РИКОШЕТА) ---
  fireBrimstone(dx, dy) {
    const p = this.player;
    const angles = getShotAngles(p.multiShot);
    const baseAngle = Math.atan2(dy, dx);
    const isFull = p.brimstone === "full";
    const isVolt = p.brimstone === "volt";
    const isVoltHero = isVolt || getActorCharId(p, this) === "volt_smith";
    const sizeMult =
      (p.synergies && p.synergies.has("ash_titan") ? 1.4 : 1) *
      (1 + Math.max(0, (p.tearSize || 7) - 7) * 0.045);
    const shortR = p.shortRange && !(p.synergies && p.synergies.has("prism_volley"));
    const maxLen = Math.round((isFull ? 1100 : isVolt ? 340 : 220) * (shortR ? 0.52 : 1));
    const width = (isFull ? 28 : isVolt ? 18 : 22) * sizeMult;
    const duration = (isFull ? 0.56 : isVolt ? 0.38 : 0.44) * (p.boomerang ? 1.28 : 1);
    const dynamoReady = p.dynamoBoots && (p.dynamoCharge || 0) >= 0.98;
    if (dynamoReady) p.dynamoCharge = 0;
    const isCounterBeam = p.counterTimer > 0;
    if (isCounterBeam) p.counterTimer = 0;
    for (const off of angles) {
      this.beams.push({
        angle: baseAngle + off,
        maxLen,
        width,
        life: duration,
        maxLife: duration,
        tickTimer: 0,
        points: null,
        dmgScale: isVolt ? 0.4 : 0.42,
        style: isVoltHero ? "volt" : null,
        forceCrit: dynamoReady,
        isCounter: isCounterBeam,
      });
    }
    p.attackFaceX = dx;
    p.attackFaceY = dy;
    p.faceX = dx;
    p.faceY = dy;
    p.attackCombo = (p.attackComboTimer || 0) > 0 ? ((p.attackCombo || 0) + 1) % 3 : 0;
    p.attackComboTimer = 0.92;
    p.attackCounter = (p.attackCounter || 0) + 1;
    p.brimFireMax = duration;
    p.brimFireTimer = duration;
    p.shootMaxAnim = 0.28;
    p.shootAnim = 0.28;
    p.shootHand = 1;
    this.triggerPostAttackSynergies(p, dx, dy, this.currentRoom, false);
    sfx.brimstone(isVoltHero ? "volt" : null);
  }

  getBeamEnd(originX, originY, angle, maxLen, room = null, spectral = false) {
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
    if (!spectral && room) {
      const rockHit = this.raycastRock(originX, originY, dx, dy, dist, room);
      if (rockHit && rockHit.dist < dist) {
        dist = rockHit.dist;
        hitWall = rockHit.hitWall;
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
    spectral = false,
  ) {
    if (!homing || !room || room.enemies.length === 0) {
      const end = this.getBeamEnd(ox, oy, angle, maxLen, room, spectral);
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
            room,
            spectral,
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
    let bouncesLeft = ricochet ? 2 : 0;

    while (traveled < maxLen) {
      let target = null,
        bestD = 185;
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
        dirA += clamp(diff, -0.2, 0.2);
      }
      const nx = cx + Math.cos(dirA) * step;
      const ny = cy + Math.sin(dirA) * step;
      const hitX = nx <= WALL_X || nx >= CANVAS_W - WALL_X;
      const hitY = ny <= WALL_Y || ny >= CANVAS_H - WALL_Y;
      let hitRockAxis = null;
      if (!spectral && room && room.obstacles && !hitX && !hitY) {
        const rh = this.raycastRock(cx, cy, Math.cos(dirA), Math.sin(dirA), step + 2, room);
        if (rh) hitRockAxis = rh.hitWall;
      }
      if (hitX || hitY || hitRockAxis) {
        cx = clamp(nx, WALL_X, CANVAS_W - WALL_X);
        cy = clamp(ny, WALL_Y, CANVAS_H - WALL_Y);
        pts.push({ x: cx, y: cy });
        if (ricochet && bouncesLeft > 0 && maxLen - traveled > 60) {
          bouncesLeft--;
          dirA = (hitX || hitRockAxis === "X") ? Math.PI - dirA : -dirA;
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
        !!(owner.glueRicochet || owner.bouncing || (owner.synergies && owner.synergies.has("amber_prism")));
      const pts = this.computeBrimstonePath(
        ox,
        oy,
        b.angle,
        b.maxLen,
        owner.homing,
        room,
        canRicochet,
        !!(owner.spectral || owner.flying),
      );
      b.points = pts;
      const end = pts[pts.length - 1];

      const beamPal = getActorBeamPalette(owner, b.style, this);
      if (Math.random() < dt * 28) {
        this.spawnParticles(end.x, end.y, beamPal.mid, 2, 110);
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
        if (this.bombs.length > 0) {
          const bSnap = this.bombs.slice();
          for (let bi = bSnap.length - 1; bi >= 0; bi--) {
            const bm = bSnap[bi];
            if (!bm || !this.bombs.includes(bm)) continue;
            const canTrigger =
              (bm.armTimer || 0) <= 0 ||
              Math.hypot(owner.x - bm.x, owner.y - bm.y) > 42;
            if (!canTrigger) continue;
            let hitBm = false;
            for (let s = 0; s < pts.length - 1; s++) {
              const ax = pts[s].x, ay = pts[s].y;
              const segX = pts[s + 1].x - ax, segY = pts[s + 1].y - ay;
              const segLenSq = segX * segX + segY * segY || 1;
              const t = clamp(((bm.x - ax) * segX + (bm.y - ay) * segY) / segLenSq, 0, 1);
              if (Math.hypot(bm.x - (ax + segX * t), bm.y - (ay + segY * t)) < 18 + hitRadius) {
                hitBm = true;
                break;
              }
            }
            if (hitBm) {
              const idxNow = this.bombs.indexOf(bm);
              if (idxNow !== -1) this.bombs.splice(idxNow, 1);
              this.explodeBomb(bm.x, bm.y, room);
            }
          }
        }
        const beamEnemies = room.enemies.slice();
        for (let j = beamEnemies.length - 1; j >= 0; j--) {
          const e = beamEnemies[j];
          if (!e || e.hp <= 0 || !room.enemies.includes(e) || e.jumpHeight > 22 || (e.burrowed || 0) > 0) continue;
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
            let dmg = effDmg * (b.dmgScale || 0.42) * ddMult;
            // Призма (growingTears) для лучей: чем дальше враг по лучу, тем выше урон (до +40%)
            if (owner.growingTears) {
              const distB = Math.hypot(e.x - owner.x, e.y - owner.y);
              if (distB > 85) {
                dmg *= 1 + clamp((distB - 85) / 260, 0, 1) * 0.4;
              }
            }
            // Серп Бумеранга (boomerang) для лучей: усиленный возвратный импульс во второй половине луча (+24% урона)
            if (owner.boomerang && b.life < b.maxLife * 0.45) {
              dmg *= 1.24;
            }
            if (b.armorBreak) e.armorBroken = true;
            if (b.volleyId) {
              const nowTick = Math.floor(performance.now() / 65);
              const vKey = `${b.volleyId}_${nowTick}`;
              if (!e._beamTickHits) e._beamTickHits = new Map();
              const bh = e._beamTickHits.get(vKey) || 0;
              e._beamTickHits.set(vKey, bh + 1);
              if (e._beamTickHits.size > 6) e._beamTickHits.delete(e._beamTickHits.keys().next().value);
              if (bh > 0) dmg *= bh === 1 ? 0.42 : 0.25;
            }
            let isCrit = false;
            const hasFateB = owner.synergies && owner.synergies.has("fate_dice");
            if (b.isCounter) {
              dmg *= critMult * 1.25;
              isCrit = true;
            } else if (b.forceCrit || Math.random() < owner.critChance + comboCritB) {
              dmg *= critMult;
              isCrit = true;
            } else if (!hasFateB && owner.dudChance > 0 && Math.random() < owner.dudChance) {
              dmg *= 0.5;
            }
            if (owner.desolator) {
              if (e.champion === "armored" && (e.champShieldTimer || 0) > 0 && !e.armorBroken) {
                e.champShieldTimer = 0;
                this.spawnParticles(e.x, e.y, "#7dd3fc", 14, 165);
                this.addFloatText(e.x, e.y - e.r - 16, "ЩИТ ПРОБИТ!", "#7dd3fc");
              }
              e.armorBroken = true;
            }
            if (e.armorBroken) dmg *= 1.3;
            if (owner.piercing && e.champion === "armored" && !e.armorBroken) {
              dmg *= 1.35;
            }
            if (owner.skadi || owner.glueRicochet) e.slowTimer = Math.max(e.slowTimer || 0, owner.glueRicochet ? 3.0 : 2.6);
            if (owner.pyro) e.burnTimer = Math.max(e.burnTimer || 0, 3.0);
            if (owner.poison) e.poisonTimer = Math.max(e.poisonTimer || 0, 4.0);
            this.damageEnemy(
              e,
              dmg,
              isCrit ? "#ffbe0b" : beamPal.mid,
              isCrit,
              owner,
            );
            if (
              owner.heavyKnockback &&
              !e.immobile &&
              this.timeFreezeTimer <= 0 &&
              (e.freezeTimer || 0) <= 0
            ) {
              const kbB = e.isBoss ? 22 : 68;
              e.vx += Math.cos(b.angle) * kbB;
              e.vy += Math.sin(b.angle) * kbB;
            }
            const bThruRock = !!owner.spectral && !this.hasClearSight(room, owner.x, owner.y, e.x, e.y);
            this.triggerThermalShock(e, owner, effDmg * 0.9, room);
            this.triggerChainLightning(e, owner, effDmg, room, true);
            this.triggerOnHitSynergies(e, owner, effDmg * 0.85, isCrit, room, false, !!b.forceCrit, bThruRock);
            // Алхимическая Мортира (explosive) в луче: взрыв прямо на задетом враге (с КД 0.2с на луч)
            if (owner.explosive && (b._expCd || 0) <= 0) {
              b._expCd = 0.2;
              this.triggerExplosiveImpact(e.x, e.y, owner, effDmg * 0.72, room, false);
            }
            // Семя Раскола (splitShot) в луче: 2 боковых осколка вылетают из поражённой цели!
            if (owner.splitShot && (b._splitCd || 0) <= 0) {
              b._splitCd = 0.22;
              for (const sOff of [-1.25, 1.25]) {
                const sa = b.angle + sOff;
                this.tears.push({
                  ownerSlot: owner.slot || 0,
                  x: e.x,
                  y: e.y,
                  vx: Math.cos(sa) * 340,
                  vy: Math.sin(sa) * 340,
                  r: 5.5,
                  baseR: 5.5,
                  life: 0.42,
                  maxLife: 0.42,
                  bounces: 0,
                  hitSet: new Set([e]),
                  isSplit: true,
                  dmgMult: 0.48,
                  color: beamPal.mid,
                });
              }
            }
          }
        }
        if ((b._expCd || 0) > 0) b._expCd -= 0.075;
        if ((b._splitCd || 0) > 0) b._splitCd -= 0.075;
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

  updateAbilityVfx(dt, room) {
    if (!this.abilityVfx || this.abilityVfx.length === 0) return;
    const runSim = this.netRole !== "client" && !!room;
    const clearShots = (cx, cy, rad, col) => {
      for (let si = this.enemyShots.length - 1; si >= 0; si--) {
        const s = this.enemyShots[si];
        if (Math.hypot(s.x - cx, s.y - cy) < rad) {
          this.spawnParticles(s.x, s.y, col, 2, 65);
          this.enemyShots.splice(si, 1);
        }
      }
    };

    for (let i = this.abilityVfx.length - 1; i >= 0; i--) {
      const av = this.abilityVfx[i];
      av.life -= dt;
      if (av.followOwner) {
        const fSlot = av.ownerSlot ?? (av.sim ? av.sim.ownerSlot : 0) ?? 0;
        const fOwner = fSlot === 0 ? this.player : this.getPlayerBySlot(fSlot) || this.player;
        if (fOwner && fOwner.alive !== false && !fOwner.isGhost) {
          av.x = fOwner.x;
          av.y = fOwner.y;
        }
      }
      const sim = runSim ? av.sim : null;
      if (sim) {
        const owner =
          (sim.ownerSlot || 0) === 0
            ? this.player
            : this.getPlayerBySlot(sim.ownerSlot) || this.player;

        if (sim.type === "melee_echo") {
          sim.delay -= dt;
          if (!sim.done && sim.delay <= 0 && owner && owner.alive && !owner.isGhost && owner.melee) {
            sim.done = true;
            this.performMeleeAttack(owner, sim.dx, sim.dy, room, true);
          }
        } else if (sim.type === "melee_chrono_echo") {
          sim.delay -= dt;
          if (!sim.done && sim.delay <= 0 && owner && owner.alive && !owner.isGhost && owner.melee) {
            sim.done = true;
            this.performMeleeAttack(owner, sim.dx, sim.dy, room, true, 0.85);
            for (const en of room.enemies) {
              if (en && Math.hypot(en.x - owner.x, en.y - owner.y) < 165 + en.r) {
                en.slowTimer = Math.max(en.slowTimer || 0, 2.5);
              }
            }
            this.shockwaves.push({ x: owner.x, y: owner.y, r: 14, maxR: 135, color: "#72efdd", life: 0.28, maxLife: 0.28 });
          }
        } else if (sim.type === "ranged_chrono_echo") {
          sim.delay -= dt;
          if (!sim.done && sim.delay <= 0 && owner && owner.alive && !owner.isGhost) {
            sim.done = true;
            const bA = Math.atan2(sim.dy, sim.dx);
            const angles = getShotAngles(owner.multiShot);
            for (const off of angles) {
              const a = bA + off;
              this.tears.push({
                ownerSlot: owner.slot || 0,
                x: owner.x + Math.cos(a) * 16,
                y: owner.y + Math.sin(a) * 16,
                vx: Math.cos(a) * (owner.tearSpeed || 430) * 1.15,
                vy: Math.sin(a) * (owner.tearSpeed || 430) * 1.15,
                r: (owner.tearSize || 7) * 1.05,
                baseR: (owner.tearSize || 7) * 1.05,
                life: 0.85,
                maxLife: 0.85,
                bounces: 0,
                piercing: true,
                slow: true,
                dmgMult: 0.85,
                color: "#72efdd",
                isSplit: true,
                hitSet: new Set(),
              });
            }
            this.shockwaves.push({ x: owner.x, y: owner.y, r: 10, maxR: 92, color: "#72efdd", life: 0.24, maxLife: 0.24 });
            sfx.tear();
          }
        } else if (sim.type === "ice_ridge") {
          sim.nextT -= dt;
          while (sim.step < sim.maxSteps && sim.nextT <= 0) {
            const frac = sim.maxSteps <= 1 ? 1 : sim.step / (sim.maxSteps - 1);
            const d = 40 + frac * (sim.range - 40);
            const sx = clamp(av.x + Math.cos(sim.angle) * d, WALL_X + 14, CANVAS_W - WALL_X - 14);
            const sy = clamp(av.y + Math.sin(sim.angle) * d, WALL_Y + 14, CANVAS_H - WALL_Y - 14);
            if (!this.isPointInPit(room, sx, sy, 2)) {
              const hitR = 36 + (sim.step === sim.maxSteps - 1 && sim.lvl >= 5 ? 34 : 0);
              clearShots(sx, sy, hitR + 10, "#72efdd");
              this.spawnParticles(sx, sy, "#caf0f8", 7, 115);
              if (sim.step === sim.maxSteps - 1 && sim.lvl >= 5) {
                this.shockwaves.push({ x: sx, y: sy, r: 10, maxR: 88, color: "#72efdd", life: 0.3, maxLife: 0.3 });
              }
              for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
                const e = room.enemies[ei];
                if (!e || sim.hitSet.has(e)) continue;
                if (Math.hypot(e.x - sx, e.y - sy) < hitR + e.r) {
                  sim.hitSet.add(e);
                  e.slowTimer = Math.max(e.slowTimer || 0, 2.8 + (1 + (sim.lvl - 1) * 0.5) * 0.5);
                  if (sim.lvl >= 3) e.armorBroken = true;
                  const isTipBurst = sim.step === sim.maxSteps - 1 && sim.lvl >= 5;
                  this.damageEnemy(e, isTipBurst ? sim.dmg * 1.25 : sim.dmg, "#72efdd", false, owner);
                }
              }
            }
            sim.step++;
            sim.nextT += 0.064;
          }
        } else if (sim.type === "blizzard_aura") {
          if (owner && owner.alive !== false && !owner.isGhost) {
            av.x = owner.x;
            av.y = owner.y;
          }
          sim.tickCd -= dt;
          if (sim.tickCd <= 0) {
            sim.tickCd = 0.45;
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const e = room.enemies[ei];
              if (!e || e.jumpHeight > 30) continue;
              if (Math.hypot(e.x - av.x, e.y - av.y) < sim.rad + e.r) {
                e.slowTimer = Math.max(e.slowTimer || 0, 2.4);
                this.damageEnemy(e, sim.dmg, "#72efdd", false, owner);
              }
            }
          }
          if (av.life <= 0 && sim.lvl >= 5) {
            clearShots(av.x, av.y, sim.rad + 14, "#90e0ef");
            this.shockwaves.push({ x: av.x, y: av.y, r: 12, maxR: sim.rad + 28, color: "#72efdd", life: 0.34, maxLife: 0.34 });
            this._volleySeq = (this._volleySeq || 0) + 1;
            const vIdB = `v_${this._volleySeq}`;
            for (let k = 0; k < 6; k++) {
              const a = (Math.PI * 2 * k) / 6;
              this.tears.push({
                ownerSlot: sim.ownerSlot || 0,
                x: av.x + Math.cos(a) * 18,
                y: av.y + Math.sin(a) * 18,
                vx: Math.cos(a) * 430,
                vy: Math.sin(a) * 430,
                r: 8,
                life: 0.78,
                bounces: 0,
                hitSet: new Set(),
                isSoulSpear: true,
                slow: true,
                color: "#72efdd",
                shape: "lance",
                bonusDmg: sim.dmg * 1.45,
                useBonusDmg: true,
                ddApplied: true,
                volleyId: vIdB,
              });
            }
          }
        } else if (sim.type === "ice_prison") {
          if (av.life <= 0) {
            this.shockwaves.push({ x: av.x, y: av.y, r: 10, maxR: sim.rad, color: "#90e0ef", life: 0.34, maxLife: 0.34 });
            this.spawnParticles(av.x, av.y, "#caf0f8", 20, 170);
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const e = room.enemies[ei];
              if (e && Math.hypot(e.x - av.x, e.y - av.y) < sim.rad + e.r) {
                if (sim.lvl >= 3) e.armorBroken = true;
                e.slowTimer = Math.max(e.slowTimer || 0, 2.8);
                this.damageEnemy(e, sim.dmg, "#90e0ef", false, owner);
              }
            }
          }
        } else if (sim.type === "rune_obelisk") {
          sim.clearCd = (sim.clearCd ?? 0.55) - dt;
          if (sim.clearCd <= 0) {
            sim.clearCd = 0.55;
            clearShots(av.x, av.y, sim.defRad, "#ffd166");
          }
          sim.fireCd -= dt;
          if (sim.fireCd <= 0 && room.enemies.length > 0) {
            sim.fireCd = sim.lvl >= 3 ? 0.68 : 0.82;
            let best = null, bestD = Infinity;
            for (const e of room.enemies) {
              if (!e || e.jumpHeight > 30) continue;
              const d = Math.hypot(e.x - av.x, e.y - av.y);
              if (d < bestD) {
                bestD = d;
                best = e;
              }
            }
            if (best && bestD < 460) {
              const a = Math.atan2(best.y - av.y, best.x - av.x);
              this.tears.push({
                ownerSlot: sim.ownerSlot || 0,
                x: av.x + Math.cos(a) * 16,
                y: av.y + Math.sin(a) * 16,
                vx: Math.cos(a) * 490,
                vy: Math.sin(a) * 490,
                r: 8,
                life: 1.05,
                bounces: sim.lvl >= 5 ? 2 : 0,
                hitSet: new Set(),
                isSoulSpear: (sim.lvl >= 5 && sim.lvl < 5),
                piercing: sim.lvl >= 3,
                slow: sim.lvl >= 3,
                color: "#ffd166",
                shape: "boulder",
                bonusDmg: sim.dmg,
                useBonusDmg: true,
                ddApplied: true,
              });
              this.spawnParticles(av.x, av.y, "#ffd166", 4, 80);
            }
          }
        } else if (sim.type === "reality_tear") {
          sim.tickCd -= dt;
          if (sim.tickCd <= 0) {
            sim.tickCd = 0.48;
            if (sim.lvl >= 3) clearShots(av.x, av.y, sim.rad + 10, "#c77dff");
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const e = room.enemies[ei];
              if (e && Math.hypot(e.x - av.x, e.y - av.y) < sim.rad + e.r) {
                e.armorBroken = true;
                this.damageEnemy(e, sim.dmg, "#c77dff", false, owner);
              }
            }
          }
          if (av.life <= 0 && sim.lvl >= 5) {
            this.shockwaves.push({ x: av.x, y: av.y, r: 12, maxR: sim.rad + 42, color: "#ff4d6d", life: 0.34, maxLife: 0.34 });
            this.spawnParticles(av.x, av.y, "#ff4d6d", 18, 165);
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const e = room.enemies[ei];
              if (e && Math.hypot(e.x - av.x, e.y - av.y) < sim.rad + 42 + e.r) {
                this.damageEnemy(e, sim.dmg * 1.45, "#ff4d6d", false, owner);
              }
            }
            this._volleySeq = (this._volleySeq || 0) + 1;
            const vIdV = `v_${this._volleySeq}`;
            for (let k = 0; k < 4; k++) {
              const a = (Math.PI * 2 * k) / 4;
              this.tears.push({
                ownerSlot: sim.ownerSlot || 0,
                x: av.x,
                y: av.y,
                vx: Math.cos(a) * 420,
                vy: Math.sin(a) * 420,
                r: 7.5,
                life: 0.78,
                bounces: 0,
                hitSet: new Set(),
                isSoulSpear: true,
                spearHoming: true,
                color: "#e0aaff",
                shape: "shard",
                bonusDmg: sim.dmg * 0.6,
                useBonusDmg: true,
                ddApplied: true,
                volleyId: vIdV,
              });
            }
          }
        } else if (sim.type === "void_mine") {
          if (av.life <= 0) {
            clearShots(av.x, av.y, sim.rad + 14, "#ff4d6d");
            this.shockwaves.push({ x: av.x, y: av.y, r: 12, maxR: sim.rad, color: "#ff4d6d", life: 0.34, maxLife: 0.34 });
            this.spawnParticles(av.x, av.y, "#e0aaff", 20, 165);
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const e = room.enemies[ei];
              if (e && Math.hypot(e.x - av.x, e.y - av.y) < sim.rad + e.r) {
                e.armorBroken = true;
                this.damageEnemy(e, sim.dmg, "#ff4d6d", false, owner);
              }
            }
          }
        } else if (sim.type === "void_cross") {
          const bouncePad = Math.round((sim.rad || av.r || 70) * 1.04);
          const minX = WALL_X + bouncePad;
          const maxX = CANVAS_W - WALL_X - bouncePad;
          const minY = WALL_Y + bouncePad;
          const maxY = CANVAS_H - WALL_Y - bouncePad;
          av.x += sim.vx * dt;
          av.y += sim.vy * dt;
          av.angle = (av.angle || 0) + 7.5 * dt;
          if (av.x < minX) {
            av.x = minX;
            sim.vx = Math.abs(sim.vx);
            this.spawnParticles(WALL_X + 4, av.y, "#c77dff", 7, 130);
          } else if (av.x > maxX) {
            av.x = maxX;
            sim.vx = -Math.abs(sim.vx);
            this.spawnParticles(CANVAS_W - WALL_X - 4, av.y, "#c77dff", 7, 130);
          }
          if (av.y < minY) {
            av.y = minY;
            sim.vy = Math.abs(sim.vy);
            this.spawnParticles(av.x, WALL_Y + 4, "#ff4d6d", 7, 130);
          } else if (av.y > maxY) {
            av.y = maxY;
            sim.vy = -Math.abs(sim.vy);
            this.spawnParticles(av.x, CANVAS_H - WALL_Y - 4, "#ff4d6d", 7, 130);
          }
          sim.tickCd -= dt;
          if (sim.tickCd <= 0) {
            sim.tickCd = 0.34;
            if (sim.lvl >= 3) clearShots(av.x, av.y, sim.rad + 10, "#c77dff");
            for (let ei = room.enemies.length - 1; ei >= 0; ei--) {
              const e = room.enemies[ei];
              if (e && Math.hypot(e.x - av.x, e.y - av.y) < sim.rad + e.r) {
                if (sim.lvl >= 3) e.armorBroken = true;
                this.damageEnemy(e, sim.dmg, "#c77dff", false, owner);
              }
            }
          }
        }
      }
      if (av.life <= 0) this.abilityVfx.splice(i, 1);
    }
  }

  updateTears(dt, room) {
    const p = this.player;
    const MAX_TEARS = 85;
    if (this.tears.length > MAX_TEARS) {
      let excess = this.tears.length - MAX_TEARS;
      for (let k = 0; k < this.tears.length && excess > 0; k++) {
        if (this.tears[k] && this.tears[k].isSplit) {
          this.tears[k]._dead = true;
          excess--;
        }
      }
      for (let k = 0; k < this.tears.length && excess > 0; k++) {
        if (this.tears[k] && !this.tears[k]._dead) {
          this.tears[k]._dead = true;
          excess--;
        }
      }
      this.tears = this.tears.filter((item) => item && !item._dead);
    }
    const snapLen = this.tears.length;
    let anyDead = false;
    for (let i = snapLen - 1; i >= 0; i--) {
      const t = this.tears[i];
      if (!t || t._dead) continue;
      t.life -= dt;
      const shooter = this.getPlayerBySlot(t.ownerSlot) || p;

      if (shooter.growingTears && !t.isSoulSpear && !t.isGhostTear) {
        if (!t.baseR) t.baseR = t.r || 7;
        if (!t.maxLife) t.maxLife = Math.max(0.45, t.life + dt);
        const prog = clamp(1 - t.life / t.maxLife, 0, 1);
        t.r = Math.min(20, t.baseR * (1 + prog * 0.55));
        t.growMult = 1 + prog * 0.5;
      }

      if (
        (shooter.homing || t.spearHoming) &&
        !t.boomReturned &&
        room.enemies.length > 0
      ) {
        let target = null,
          bestD = t.spearHoming ? 360 : 255;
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
          const maxTurn = (t.spearHoming ? 9.5 : 6.2) * dt;
          const newA = curA + clamp(diff, -maxTurn, maxTurn);
          t.vx = Math.cos(newA) * curSpeed;
          t.vy = Math.sin(newA) * curSpeed;
        }
      }

      if (t.boomerang && (t.forceBoomerang || !t.isSoulSpear) && !t.isGhostTear) {
        const maxL = t.maxLife || 1.9;
        const halfL = maxL * 0.5;
        if (!t.boomReturned && t.life > halfL) {
          // Летит на полную нормальную дальность и плавно тормозит только перед разворотом
          const outElapsed = maxL - t.life;
          const outDur = maxL - halfL;
          if (outElapsed > outDur * 0.68) {
            const drag = Math.pow(0.03, dt);
            t.vx *= drag;
            t.vy *= drag;
          }
        } else {
          if (!t.boomReturned) {
            t.boomReturned = true;
            t.hitSet.clear();
          }
          const retSpd =
            shooter.synergies && shooter.synergies.has("blood_whirl")
              ? 720
              : 560;
          const rdx = shooter.x - t.x;
          const rdy = shooter.y - t.y;
          const rd = Math.hypot(rdx, rdy) || 1;
          t.vx += ((rdx / rd) * retSpd - t.vx) * Math.min(1, dt * 12);
          t.vy += ((rdy / rd) * retSpd - t.vy) * Math.min(1, dt * 12);
          if (rd < shooter.r + 14) t.life = 0;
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
      // Для отскакивающих и возвращающихся снарядов используем полный визуальный радиус, чтобы они касались стены и отскакивали без обрезки!
      const canWallBounce = (t.bounces || 0) > 0;
      const canBoomRebound = !!(t.boomerang && !t.boomReturned && (t.forceBoomerang || !t.isSoulSpear));
      const visWallMult =
        t.shape === "scythe"
          ? 2.2
          : t.shape === "mirror" || t.shape === "shard"
            ? 1.9
            : t.shape === "orb_bolt"
              ? 1.6
              : t.shape === "boulder"
                ? 1.4
                : 1.35;
      const wallR = canWallBounce || canBoomRebound ? Math.max(t.r, Math.round(t.r * visWallMult)) : t.r;
      const hitWallX = t.x - wallR < WALL_X || t.x + wallR > CANVAS_W - WALL_X;
      const hitWallY = t.y - wallR < WALL_Y || t.y + wallR > CANVAS_H - WALL_Y;
      if (hitWallX) {
        if (canWallBounce) {
          const hitLeft = t.x - wallR < WALL_X;
          t.vx = hitLeft ? Math.abs(t.vx) : -Math.abs(t.vx);
          t.bounces--;
          t.x = clamp(t.x, WALL_X + wallR, CANVAS_W - WALL_X - wallR);
          this.spawnParticles(hitLeft ? WALL_X + 3 : CANVAS_W - WALL_X - 3, t.y, t.color || "#ffd166", 4, 85);
          onGlueBounce();
        } else if (canBoomRebound) {
          const hitLeft = t.x - wallR < WALL_X;
          t.boomReturned = true;
          t.hitSet.clear();
          t.life = Math.min(t.life, (t.maxLife || 1.9) * 0.5);
          t.x = clamp(t.x, WALL_X + wallR, CANVAS_W - WALL_X - wallR);
          this.spawnParticles(hitLeft ? WALL_X + 3 : CANVAS_W - WALL_X - 3, t.y, t.color || "#ff2a5f", 6, 105);
          t.vx = (hitLeft ? 1 : -1) * Math.abs(t.vx) * 0.55;
        } else dead = true;
      }
      if (hitWallY) {
        if ((t.bounces || 0) > 0) {
          const hitTop = t.y - wallR < WALL_Y;
          t.vy = hitTop ? Math.abs(t.vy) : -Math.abs(t.vy);
          t.bounces--;
          t.y = clamp(t.y, WALL_Y + wallR, CANVAS_H - WALL_Y - wallR);
          this.spawnParticles(t.x, hitTop ? WALL_Y + 3 : CANVAS_H - WALL_Y - 3, t.color || "#ffd166", 4, 85);
          onGlueBounce();
        } else if (t.boomerang && !t.boomReturned && (t.forceBoomerang || !t.isSoulSpear)) {
          const hitTop = t.y - wallR < WALL_Y;
          t.boomReturned = true;
          t.hitSet.clear();
          t.life = Math.min(t.life, (t.maxLife || 1.9) * 0.5);
          t.y = clamp(t.y, WALL_Y + wallR, CANVAS_H - WALL_Y - wallR);
          this.spawnParticles(t.x, hitTop ? WALL_Y + 3 : CANVAS_H - WALL_Y - 3, t.color || "#ff2a5f", 6, 105);
          t.vy = (hitTop ? 1 : -1) * Math.abs(t.vy) * 0.55;
        } else dead = true;
      }
      if (!dead) {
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
      if (!dead && !t.isGhostTear && this.bombs.length > 0) {
        const bSnap = this.bombs.slice();
        for (let bi = bSnap.length - 1; bi >= 0; bi--) {
          const bm = bSnap[bi];
          if (!bm || !this.bombs.includes(bm)) continue;
          const canTrigger =
            (bm.armTimer || 0) <= 0 ||
            Math.hypot(shooter.x - bm.x, shooter.y - bm.y) > 42;
          if (!canTrigger) continue;
          if (Math.hypot(t.x - bm.x, t.y - bm.y) < 17 + t.r) {
            const curIdx = this.bombs.indexOf(bm);
            if (curIdx !== -1) this.bombs.splice(curIdx, 1);
            this.explodeBomb(bm.x, bm.y, room);
            if (!t.isSoulSpear && !shooter.piercing) dead = true;
            break;
          }
        }
      }
      if (
        !dead &&
        !shooter.spectral &&
        !shooter.flying &&
        !t.isSoulSpear &&
        !t.isGhostTear &&
        !t.boomReturned
      ) {
        for (const o of room.obstacles) {
          if (
            o.kind === "rock" &&
            circleRectCollide(t.x, t.y, t.r, o.x, o.y, o.w, o.h)
          ) {
            if (t.bounces > 0) {
              const cx = o.x + o.w / 2;
              const cy = o.y + o.h / 2;
              const dxo = (t.x - cx) / Math.max(1, o.w / 2);
              const dyo = (t.y - cy) / Math.max(1, o.h / 2);
              if (Math.abs(dxo) > Math.abs(dyo)) {
                t.vx = -t.vx;
                t.x += Math.sign(dxo || 1) * (t.r + 2);
              } else {
                t.vy = -t.vy;
                t.y += Math.sign(dyo || 1) * (t.r + 2);
              }
              t.bounces--;
              onGlueBounce();
            } else if (t.boomerang && !t.boomReturned) {
              t.boomReturned = true;
              t.hitSet.clear();
              t.life = Math.min(t.life, (t.maxLife || 1.9) * 0.5);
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
              (t.ddApplied ? 1 : ddMult);
            if (t.volleyId) {
              if (!e._volleyHits) e._volleyHits = new Map();
              const prevHits = e._volleyHits.get(t.volleyId) || 0;
              e._volleyHits.set(t.volleyId, prevHits + 1);
              if (e._volleyHits.size > 8) {
                const firstKey = e._volleyHits.keys().next().value;
                e._volleyHits.delete(firstKey);
              }
              const vScale = prevHits === 0 ? 1 : prevHits === 1 ? 0.42 : prevHits === 2 ? 0.24 : 0.14;
              dmg *= vScale;
            }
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
            if (shooter.desolator || t.armorBreak) {
              if (e.champion === "armored" && (e.champShieldTimer || 0) > 0 && !e.armorBroken) {
                e.champShieldTimer = 0;
                this.spawnParticles(e.x, e.y, "#7dd3fc", 16, 175);
                this.addFloatText(e.x, e.y - e.r - 16, "ЩИТ ПРОБИТ!", "#7dd3fc");
              }
              e.armorBroken = true;
            }
            if (e.armorBroken) dmg *= 1.3;
            if ((shooter.piercing || t.piercing) && e.champion === "armored" && !e.armorBroken) {
              dmg *= 1.35;
            }
            if (shooter.skadi || t.slow || t.glueBounce) e.slowTimer = Math.max(e.slowTimer || 0, 2.6);
            if (shooter.pyro || t.burn) e.burnTimer = Math.max(e.burnTimer || 0, 3.2);
            if (shooter.poison || t.poison) e.poisonTimer = Math.max(e.poisonTimer || 0, 4.0);
            if (t.manaOnHit && shooter) {
              shooter.mana = Math.min(shooter.maxMana, (shooter.mana || 0) + t.manaOnHit);
            }
            this.damageEnemy(
              e,
              dmg,
              t.color || (t.isSoulSpear ? "#90e0ef" : isCrit ? "#ffbe0b" : "#fff"),
              isCrit,
              shooter,
            );

            if (!e.immobile && this.timeFreezeTimer <= 0 && (e.freezeTimer || 0) <= 0) {
              const klen = Math.hypot(t.vx, t.vy) || 1;
              const kbBase = t.knockback || (shooter.heavyKnockback ? 175 : 65);
              const armMult =
                e.champion === "armored" && !e.armorBroken
                  ? (e.champShieldTimer || 0) > 0
                    ? 0.1
                    : 0.3
                  : 1;
              const kb = (e.isBoss ? Math.min(85, kbBase * 0.28) : kbBase) * armMult;
              e.vx += (t.vx / klen) * kb;
              e.vy += (t.vy / klen) * kb;
            }

            const tThruRock = !!shooter.spectral && !this.hasClearSight(room, shooter.x, shooter.y, e.x, e.y);
            this.triggerThermalShock(e, shooter, effDmg, room);
            this.triggerChainLightning(e, shooter, effDmg, room, false);
            this.triggerOnHitSynergies(e, shooter, effDmg, isCrit, room, false, !!t.forceCrit, tThruRock);
            if (shooter.explosive && !t.isSplit && !t.isGhostTear) {
              this.triggerExplosiveImpact(
                t.x,
                t.y,
                shooter,
                effDmg,
                room,
                true,
              );
              t._explodedOnHit = true;
            }
            if (shooter.splitShot && !t._splitDone) {
              t._splitDone = true;
              this.triggerSplitTears(t, shooter, e);
            }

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
              this.damageEnemy(en, ex.dmg, ex.color || "#ff7b00", false, shooter);
            }
          }
        }
        if (shooter.explosive && !t.isSplit && !t.isGhostTear && !t._explodedOnHit) {
          this.triggerExplosiveImpact(
            t.x,
            t.y,
            shooter,
            this.getEffectiveDamage(shooter),
            room,
            true,
          );
        }
        if (!t._splitDone && (hitEnemyObj || t.life > 0)) {
          t._splitDone = true;
          this.triggerSplitTears(t, shooter, hitEnemyObj);
        }
        this.spawnParticles(
          t.x,
          t.y,
          t.color
            ? t.color
            : t.isSoulSpear
              ? "#90e0ef"
              : getActorBoltColor(shooter, this),
          4,
          70,
        );
        t._dead = true;
        anyDead = true;
      }
    }
    if (anyDead) {
      let w = 0;
      for (let i = 0; i < this.tears.length; i++) {
        const item = this.tears[i];
        if (item && !item._dead) this.tears[w++] = item;
      }
      this.tears.length = w;
    }
    if (this.tears.length > MAX_TEARS) {
      this.tears.splice(0, this.tears.length - MAX_TEARS);
    }
  }

  fireArmoredShieldPulse(e) {
    if (!e || (e._shieldPulseCd || 0) > 0) return;
    e._shieldPulseCd = 1.05;
    e.champShieldHits = 0;
    const spd = 200 * (1 + Math.min(0.32, this.floorIndex * 0.06));
    this.shockwaves.push({
      x: e.x,
      y: e.y,
      r: 10,
      maxR: 115,
      color: "#7dd3fc",
      life: 0.3,
      maxLife: 0.3,
    });
    this.spawnParticles(e.x, e.y, "#cbd5e1", 12, 145);
    sfx.mobAbility("champ_armored_pulse");
    this.spawnBossZone({
      x: e.x,
      y: e.y,
      r: 86,
      timer: 0.46,
      active: 0.2,
      color: "#7dd3fc",
      fromBoss: false,
      cause: "Сбит импульсом бронированного врага",
    });
    sfx.hit();
  }

  damageEnemy(e, dmg, color = "#fff", isCrit = false, attacker = null) {
    if (!e || e.hp <= 0 || (e.burrowed || 0) > 0) return;
    const roomCur = this.currentRoom;
    // Прерывание луча Инквизитора ударом в спину
    if (e.isBoss && e.backstabBreak && attacker && (attacker.x !== undefined)) {
      const hasAtkA = Number.isFinite(e.atkAngle);
      const faceX = hasAtkA ? Math.cos(e.atkAngle) : Math.sin(e._visFaceA ?? 0);
      const faceY = hasAtkA ? Math.sin(e.atkAngle) : Math.cos(e._visFaceA ?? 0);
      const toAtkX = attacker.x - e.x;
      const toAtkY = attacker.y - e.y;
      const toAtkLen = Math.hypot(toAtkX, toAtkY) || 1;
      const dotBehind = (toAtkX / toAtkLen) * faceX + (toAtkY / toAtkLen) * faceY;
      if (dotBehind < -0.18) {
        e.backstabBreak = false;
        e.stunTimer = Math.max(e.stunTimer || 0, 1.1);
        e.actType = null;
        if (this.hazards) {
          this.hazards = this.hazards.filter((hz) => !(hz.kind === "beam" && hz.owner === e));
        }
        this.spawnParticles(e.x, e.y, "#ffd166", 20, 180);
        this.addFloatText(e.x, e.y - e.r - 16, "ПРЕРВАНО В СПИНУ!", "#ffd166");
        sfx.crit();
      }
    }
    // Активные щиты босса (Яйца-резонаторы Матриарха / Пилоны Архитектора)
    if (e.isBoss && roomCur && roomCur.enemies) {
      const hasShieldNode = roomCur.enemies.some((n) => n && n.hp > 0 && n.shieldsBoss && n.ownerBoss === e);
      e.bossShielded = hasShieldNode;
      if (hasShieldNode) {
        dmg *= 0.42;
        if (!e._shieldTextCd || e._shieldTextCd <= 0) {
          e._shieldTextCd = 0.9;
          this.addFloatText(e.x, e.y - e.r - 12, "ЩИТ!", "#72efdd");
        }
        this.spawnParticles(e.x, e.y, "#72efdd", 4, 95);
      }
    }
    // Окно уязвимости при оглушении (+25% урона)
    if ((e.stunTimer || 0) > 0) {
      dmg *= 1.25;
      if (Math.random() < 0.45) this.spawnParticles(e.x, e.y, "#ffd166", 4, 110);
    }
    if (e.champion === "armored" && !e.armorBroken) {
      if ((e.champShieldTimer || 0) > 0) {
        if (isCrit) {
          // Крит пробивает энергетический барьер и наносит 80% урона
          dmg *= 0.8;
          this.spawnParticles(e.x, e.y, "#ffd166", 6, 130);
        } else {
          dmg *= 0.35;
          e.champShieldHits = (e.champShieldHits || 0) + 1;
          this.spawnParticles(e.x, e.y, "#bae6fd", 5, 115);
          if (e.champShieldHits >= 3 && (e._shieldPulseCd || 0) <= 0) {
            this.fireArmoredShieldPulse(e);
          }
        }
      } else if (!isCrit) {
        dmg *= 0.75;
      }
    }
    e.hp -= dmg;
    e.hitFlash = 0.1;
    if (e.kind === "fly" && e.hp > 0) {
      if ((e.aggroTimer || 0) <= 0.2) sfx.enemy("fly", "attack");
      e.aggroTimer = 4.6;
      e.aiMode = "aggro";
      if (attacker && attacker.slot !== undefined) {
        e.focusSlot = attacker.slot;
        e.retargetTimer = 4.6;
      }
    }
    const execOwner = attacker || this.player;
    if (e.hp > 0 && execOwner && execOwner.executeThresh > 0) {
      const hasFate =
        execOwner.synergies && execOwner.synergies.has("fate_dice");
      const lim = e.isBoss
        ? hasFate
          ? 0.14
          : 0.1
        : hasFate
          ? 0.24
          : execOwner.executeThresh;
      if (e.hp / (e.maxHp || 1) <= lim) {
        e.hp = 0;
        this.spawnParticles(e.x, e.y, "#ff2a5f", 16, 170);
        this.addFloatText(e.x, e.y - e.r - 12, "КАЗНЬ!", "#ff2a5f");
        if (execOwner.synergies && execOwner.synergies.has("vampiric_nova")) {
          this.triggerOnHitSynergies(e, execOwner, this.getEffectiveDamage(execOwner), true, this.currentRoom, !!execOwner.melee, false, false);
        }
      }
    }
    if (isCrit) {
      if (attacker && attacker.mirrorSustain && !attacker.isGhost) {
        attacker._mirageCrits = (attacker._mirageCrits || 0) + 1;
        if (attacker._mirageCrits >= 8) {
          attacker._mirageCrits = 0;
          this.triggerMirageVeilHeal(attacker);
        }
      }
      sfx.crit();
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
      this.onEnemyKilled(e, room, attacker);
    }
  }

  onEnemyKilled(e, room, attacker = null) {
    if (e._isBossConstruct) {
      const colC = e.nodeColor || "#ffd166";
      this.spawnParticles(e.x, e.y, colC, 18, 165);
      this.shockwaves.push({
        x: e.x,
        y: e.y,
        r: 10,
        maxR: Math.max(70, e.r * 3.2),
        color: colC,
        life: 0.3,
        maxLife: 0.3,
      });
      if (e.kind === "boss_egg" && !e._hatched) {
        sfx.bombExplode();
        this.addFloatText(e.x, e.y - 24, "КЛАДКА РАЗБИТА!", "#80ed99");
        const boss = e.ownerBoss;
        if (boss && boss.hp > 0 && room.enemies.includes(boss)) {
          const distB = Math.hypot(boss.x - e.x, boss.y - e.y);
          if (e.shieldsBoss || distB < 185) {
            boss.stunTimer = Math.max(boss.stunTimer || 0, 0.85);
            this.damageEnemy(boss, Math.max(14, Math.round(boss.maxHp * 0.035)), "#80ed99", true);
          }
        }
      } else if (e.kind === "boss_pylon") {
        sfx.crit();
        this.shake(4.5, 0.2);
        this.addFloatText(e.x, e.y - 26, "ПИЛОН СЛОМАН!", "#4cc9f0");
        const boss = e.ownerBoss;
        if (boss && boss.hp > 0 && room.enemies.includes(boss)) {
          boss.stunTimer = Math.max(boss.stunTimer || 0, 1.0);
          this.damageEnemy(boss, Math.max(18, Math.round(boss.maxHp * 0.04)), "#4cc9f0", true);
        }
      } else if (e.kind === "boss_mirage") {
        this.addFloatText(e.x, e.y - 22, "МИРАЖ!", "#c77dff");
        sfx.enemy("cultist", "death");
      } else {
        sfx.hit();
      }
      return;
    }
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
    // Души выпадают реже: 100% с боссов, 75% с чемпионов, 45% с обычных врагов!
    const soulDropChance = e.isBoss ? 1.0 : e.champion ? 0.75 : 0.45;
    if ((e.souls || 0) > 0 && Math.random() < soulDropChance) {
      let sMult = 1;
      for (const pl of this.getLivingPlayers()) {
        if ((pl.soulMult || 1) > sMult) sMult = pl.soulMult;
      }
      const gainedS = Math.max(1, Math.round(e.souls * sMult));
      this.gainSouls(gainedS);
      this.spawnParticles(e.x, e.y, "#72efdd", e.isBoss ? 14 : 5, 115);
    }

    // Синергия «Чумной рой»: ядовитый взрыв при смерти отравленного врага
    const plagueOwner =
      e.poisonTimer > 0
        ? this.getLivingPlayers().find(
            (pl) => pl.synergies && pl.synergies.has("plague_swarm"),
          )
        : null;
    if (plagueOwner) {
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
      const plagueSnap = room.enemies.slice();
      for (let i = plagueSnap.length - 1; i >= 0; i--) {
        const other = plagueSnap[i];
        if (other && other.hp > 0 && room.enemies.includes(other) && Math.hypot(other.x - e.x, other.y - e.y) < rad + other.r) {
          other.poisonTimer = 4.5;
          this.damageEnemy(other, 14, "#70e000", false, plagueOwner);
        }
      }
    }

    if (e.isBoss) sfx.boss(e, "death");
    else sfx.enemy(e.kind, "death");

    if (e.kind === "bomber") {
      this.detonateBomber(e, room);
    }

    // При гибели босса автоматически убираем все его конструкты, опасные зоны и шальные снаряды
    if (e.isBoss && room && room.enemies) {
      e.burrowed = 0;
      e.backstabBreak = false;
      for (let ci = room.enemies.length - 1; ci >= 0; ci--) {
        if (room.enemies[ci] && room.enemies[ci]._isBossConstruct) {
          room.enemies.splice(ci, 1);
        }
      }
      this.hazards = [];
      this.enemyShots = [];
    }

    // Посмертная опасная зона (вместо булетхелл-кольца из 6–8 пуль!)
    if (
      e.kind === "magma_slime" ||
      e.kind === "abyss_weaver" ||
      e.champion === "crimson"
    ) {
      const isMagma = e.kind === "magma_slime";
      const isWeaver = e.kind === "abyss_weaver";
      const burstCol = isMagma ? "#ff7b00" : isWeaver ? "#c77dff" : "#ff4d6d";
      sfx.mobAbility("enemy_death_burst", isWeaver ? 1.15 : isMagma ? 0.85 : 1.0);
      this.spawnBossZone({
        x: e.x,
        y: e.y,
        r: isMagma ? 58 : isWeaver ? 74 : 80,
        timer: isMagma ? 0.35 : 0.62,
        active: isMagma ? 1.55 : 0.24,
        puddle: isMagma,
        color: burstCol,
        fromBoss: false,
        cause: isMagma
          ? "Сгорел в луже магмового слизня"
          : isWeaver
            ? "Поглощён разломом Ткача бездны"
            : "Погиб от кровавой вспышки чемпиона",
      });
    }
    if (e.kind !== "bomber" && this.dyingEnemies.length < 24) {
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
      this.triggerHitstop(0.045);
      this.shake(6.2, 0.26);
      this.flashLight("#ffd166", 0.32);
    }
    room.decals.push({
      x: e.x,
      y: e.y,
      r: e.isBoss ? 36 : 15,
      color: "#5c060e",
      alpha: 0.42,
    });
    if (room.decals.length > 40) {
      room.decals.splice(0, room.decals.length - 40);
    }

    for (const pl of this.getLivingPlayers()) {
      if (!pl.vampire) continue;
      pl.vampCounter = (pl.vampCounter || 0) + 1;
      const needKills = pl.bloodHarvest
        ? pl.leechEnhanced
          ? 3
          : 5
        : pl.leechEnhanced
          ? 6
          : 10;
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

    if (!this.isTutorial) {
      trialsProfile.totalKills = (trialsProfile.totalKills || 0) + 1;
      if (trialsProfile.totalKills >= 150) {
        unlockFeat("slayer_150", this.runUnlocks);
      }
    }
    const hasGoldFever = this.getLivingPlayers().some(
      (pl) => pl.synergies && pl.synergies.has("golden_fever"),
    );
    const greedCoinMult =
      this.activePacts && this.activePacts.has("greed") ? 0.5 : 1;
    let teamCoinBonus = 0;
    for (const pl of this.getLivingPlayers()) {
      teamCoinBonus += pl.coinBonus || 0;
    }
    const coinChance =
      (0.11 +
        (e.champion ? 0.1 : 0) +
        teamCoinBonus +
        (hasGoldFever ? 0.25 : 0) +
        (this.floorModId === "gold_rush" ? 0.12 : 0)) *
      greedCoinMult;
    if (!e.isBoss && this.player.coins < MAX_COINS && Math.random() < coinChance) {
      addSafePickup(room, { kind: "coin", x: e.x, y: e.y });
    }

    if (e.isFinalBoss) {
      const end = ENDINGS[e.endingId] || ENDINGS.mother;
      unlockEnding(end.id);
      sfx.item();
      this.showVictory(end);
      return;
    }

    if (room.enemies.length === 0 && room.type === "crypt" && room.cryptWavesLeft > 0) {
      room.cryptWavesLeft--;
      sfx.doorClose();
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
      const pool2 = getFloorEnemyPool(this.floorIndex);
      const corners = [
        [WALL_X + 95, WALL_Y + 85],
        [CANVAS_W - WALL_X - 95, WALL_Y + 85],
        [WALL_X + 95, CANVAS_H - WALL_Y - 85],
        [CANVAS_W - WALL_X - 95, CANVAS_H - WALL_Y - 85],
      ];
      for (let k = 0; k < 4; k++) {
        const [ex, ey] = corners[k];
        const en = createEnemy(
          pickFloorEnemyKind(pool2, room.enemies, 1, 0.14),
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
      this.hazards = [];
      sfx.doorOpen();
      setTimeout(() => {
        if (window.game === this && gameState === STATE.PLAYING) {
          saveRunSnapshot(this, "room_clear");
        }
      }, 0);
      if (room.type === "boss") {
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
        const reward = pickRandomItem(this, "boss");
        const bPedPos = findNonOverlappingLootPos(room, CANVAS_W / 2 - 90, CANVAS_H / 2 + 10, { isBig: true });
        room.pedestals.push({
          x: bPedPos.x,
          y: bPedPos.y,
          item: reward,
          price: 0,
          taken: false,
        });
        addSafePickup(room, {
          kind: Math.random() < 0.5 ? "soul_heart" : "heart",
          x: CANVAS_W / 2 - 20,
          y: CANVAS_H / 2 + 48,
        });
        if (room.trapdoor) {
          room.trapdoor.closed = false;
          room.trapdoor.openAnim = 0;
          room.trapdoor.readyTimer = 1.25;
        } else {
          room.trapdoor = {
            x: CANVAS_W / 2 + 110,
            y: CANVAS_H / 2 + 10,
            closed: false,
            openAnim: 0,
            readyTimer: 1.25,
          };
        }
        this.spawnParticles(room.trapdoor.x, room.trapdoor.y, "#d8c3a5", 18, 130);
        this.spawnParticles(room.trapdoor.x, room.trapdoor.y, "#ffd166", 12, 115);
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
          unlockFeat("flawless_boss", this.runUnlocks, true);
          addCoins(this.player, 2);
          this.gainSouls(16);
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
        sfx.item();
        trialsProfile.cryptsCleared = (trialsProfile.cryptsCleared || 0) + 1;
        unlockFeat("crypt_1", this.runUnlocks, true);
        const reward = pickRandomItem(this, "crypt");
        const cPedPos = findNonOverlappingLootPos(room, CANVAS_W / 2 - 60, CANVAS_H / 2 + 10, { isBig: true });
        room.pedestals.push({
          x: cPedPos.x,
          y: cPedPos.y,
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
        sfx.item();
        const reward = pickRandomItem(this, "altar");
        const aPedPos = findNonOverlappingLootPos(room, CANVAS_W / 2, CANVAS_H / 2 + 24, { isBig: true });
        room.pedestals.push({
          x: aPedPos.x,
          y: aPedPos.y,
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
      } else if (!this.isTutorial) {
        const flawless = !this.roomDamageTaken;
        const cx = CANVAS_W / 2,
          cy = CANVAS_H / 2;
        if (this.floorModId === "blood_moon") {
          addCoins(this.player, 1);
        }
        if (flawless) {
          const gotCoin = Math.random() < 0.5 ? addCoins(this.player, 1) : 0;
          const gotSouls = Math.random() < 0.35 ? 6 : 0;
          if (gotSouls > 0) this.gainSouls(gotSouls);
          const fTxt =
            gotCoin > 0 && gotSouls > 0
              ? "БЕЗУПРЕЧНО! +1$ +6 ДУШ"
              : gotCoin > 0
                ? "БЕЗУПРЕЧНО! +1$"
                : gotSouls > 0
                  ? "БЕЗУПРЕЧНО! +6 ДУШ"
                  : "БЕЗУПРЕЧНО!";
          this.addFloatText(this.player.x, this.player.y - 34, fTxt, "#72efdd");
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

  triggerMirageVeilHeal(actor) {
    if (!actor || !actor.mirrorSustain || actor.isGhost) return;
    if ((actor._mirageRoomHeals || 0) >= 2) return;
    actor._mirageRoomHeals = (actor._mirageRoomHeals || 0) + 1;
    if (actor.maxHp > 0 && actor.hp < actor.maxHp) {
      actor.hp = Math.min(actor.maxHp, actor.hp + 1);
      this.spawnParticles(actor.x, actor.y, "#34d399", 12, 130);
      this.addFloatText(actor.x, actor.y - 24, "+0.5♥ ЗЕРКАЛО", "#34d399");
    } else if ((actor.soulHearts || 0) < 4) {
      if (addSoulHearts(actor, 1) > 0) {
        this.spawnParticles(actor.x, actor.y, "#6ee7b7", 12, 130);
        this.addFloatText(actor.x, actor.y - 24, "+0.5 ДУШИ", "#6ee7b7");
      }
    }
  }

  triggerPerfectDodge(pl, fxX, fxY, label = "ИДЕАЛЬНЫЙ ПЕРЕКАТ!") {
    if (!pl || pl.isGhost || (pl.dodgeProcCd || 0) > 0) return false;
    pl.dodgeProcCd = 0.42;
    pl.rollCd = 0;
    pl.staminaRegenDelay = 0;
    pl.stamina = Math.min(pl.maxStamina, pl.stamina + (pl.melee ? 20 : 18));
    pl.mana = Math.min(pl.maxMana, pl.mana + (pl.melee ? 18 : 16));
    pl.counterTimer = 3.0;
    if (this.isTutorial && this.tutorial && pl.slot === 0) {
      this.tutorial.perfectRolls = (this.tutorial.perfectRolls || 0) + 1;
    }
    if (pl.mirrorSustain) {
      pl._mirageDodges = (pl._mirageDodges || 0) + 1;
      if (pl._mirageDodges >= 3) {
        pl._mirageDodges = 0;
        this.triggerMirageVeilHeal(pl);
      }
    }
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
    this.spawnParticles(fxX, fxY, "#72efdd", 14, 150);
    this.addFloatText(pl.x, pl.y - 28, label, "#72efdd", "dodge");
    return true;
  }

  updateEnemyShots(dt, room) {
    if (this.enemyShots.length > 140) {
      this.enemyShots.splice(0, this.enemyShots.length - 140);
    }
    const living = this.getLivingPlayers();
    const slowFactor = living.some((pl) => pl.slowShots) ? 0.75 : 1.0;
    const furySpd =
      this.activePacts && this.activePacts.has("fury") ? 1.22 : 1.0;
    const titanDmg =
      this.activePacts && this.activePacts.has("titan") ? 2 : 1;
    const floorSpd = 1 + Math.min(0.42, this.floorIndex * 0.08);
    const timeFrozen = (this.timeFreezeTimer || 0) > 0;
    const effDt = dt * slowFactor * floorSpd * furySpd;
    const snap = this.enemyShots.slice();
    for (let i = snap.length - 1; i >= 0; i--) {
      const s = snap[i];
      if (!s || !this.enemyShots.includes(s)) continue;

      // Во время стазиса вражеские снаряды полностью замирают в воздухе, сохраняя вектор (vx, vy) и остаток времени полёта!
      if (timeFrozen) {
        let hitWhileFrozen = false;
        for (const pl of living) {
          if (Math.hypot(s.x - pl.x, s.y - pl.y) < s.r + pl.r) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) {
              this.spawnParticles(s.x, s.y, "#72efdd", 6, 80);
              hitWhileFrozen = true;
            } else if (pl.rollTimer > 0) {
              if (this.triggerPerfectDodge(pl, s.x, s.y, "ИДЕАЛЬНЫЙ ПЕРЕКАТ!")) {
                hitWhileFrozen = true;
              }
            } else {
              const hitDmg = s.fromBoss ? titanDmg : 1;
              if (pl.slot === 0) this.hurtPlayer(hitDmg, "Сражён вражеским снарядом");
              else this.hurtRemotePlayer(pl, hitDmg);
              hitWhileFrozen = true;
            }
            if (hitWhileFrozen) break;
          }
        }
        if (hitWhileFrozen) {
          const curIdx = this.enemyShots.indexOf(s);
          if (curIdx !== -1) this.enemyShots.splice(curIdx, 1);
        }
        continue;
      }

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

      // Камни и бочки блокируют вражеские снаряды (над ними стреляют только вышки-обелиски!)
      if (!dead && !s.overRocks && room && room.obstacles) {
        for (const o of room.obstacles) {
          if (
            (o.kind === "rock" || o.kind === "barrel") &&
            circleRectCollide(s.x, s.y, s.r * 0.85, o.x, o.y, o.w, o.h)
          ) {
            if (s.bounces > 0) {
              const cx = o.x + o.w / 2;
              const cy = o.y + o.h / 2;
              const dxo = (s.x - cx) / Math.max(1, o.w / 2);
              const dyo = (s.y - cy) / Math.max(1, o.h / 2);
              if (Math.abs(dxo) > Math.abs(dyo)) {
                s.vx = -s.vx;
                s.x += Math.sign(dxo || 1) * (s.r + 2);
              } else {
                s.vy = -s.vy;
                s.y += Math.sign(dyo || 1) * (s.r + 2);
              }
              s.bounces--;
              this.spawnParticles(s.x, s.y, s.color || "#ffd166", 4, 70);
            } else {
              this.spawnParticles(s.x, s.y, s.color || "#d8c3a5", 4, 65);
              dead = true;
            }
            break;
          }
        }
      }

      if (!dead) {
        for (const pl of living) {
          if (Math.hypot(s.x - pl.x, s.y - pl.y) < s.r + pl.r) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) {
              this.spawnParticles(s.x, s.y, "#ffd166", 6, 80);
              dead = true;
            } else if (pl.rollTimer > 0) {
              // Идеальный перекат сквозь вражеский снаряд!
              if (this.triggerPerfectDodge(pl, s.x, s.y, "ИДЕАЛЬНЫЙ ПЕРЕКАТ!")) {
                dead = true;
              }
            } else {
              const hitDmg = s.fromBoss ? titanDmg : 1;
              const sCol = (s.color || "").toLowerCase();
              if (s.slow || sCol === "#72efdd" || sCol === "#4cc9f0" || sCol === "#90e0ef" || sCol === "#7dd3fc") {
                pl.slowTimer = Math.max(pl.slowTimer || 0, 2.4);
              } else if (s.poison || sCol === "#70e000" || sCol === "#80ed99" || sCol === "#9ef01a") {
                pl.poisonTimer = Math.max(pl.poisonTimer || 0, 3.0);
              } else if (s.burn || sCol === "#ff7b00" || sCol === "#ff9f1c" || sCol === "#ff595e") {
                pl.burnTimer = Math.max(pl.burnTimer || 0, 2.6);
              }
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
    if (this.hazards.length > 36) {
      let dropNeed = this.hazards.length - 36;
      for (let hi = 0; hi < this.hazards.length && dropNeed > 0; hi++) {
        const h0 = this.hazards[hi];
        if (h0 && h0.kind === "zone" && (h0.puddle || h0.slowOnly || h0.hasteOnly)) {
          this.hazards.splice(hi, 1);
          hi--;
          dropNeed--;
        }
      }
      if (this.hazards.length > 44) {
        this.hazards.splice(0, this.hazards.length - 44);
      }
    }
    // Во время стазиса все бегущие волны, пилы, валуны, лучи и таймеры атак боссов тоже замирают на месте,
    // а после выхода из стазиса продолжают лететь и вращаться в своём прежнем направлении!
    if ((this.timeFreezeTimer || 0) > 0) {
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const hz = this.hazards[i];
        if (!hz) continue;
        if (hz.followOwner && (!hz.owner || hz.owner.hp <= 0 || !room.enemies.includes(hz.owner))) {
          this.hazards.splice(i, 1);
        }
      }
      return;
    }
    const living = this.getLivingPlayers();
    const titanDmg =
      this.activePacts && this.activePacts.has("titan") ? 2 : 1;

    const getEffectiveBeamLen = (hz) => {
      const dx = Math.cos(hz.angle);
      const dy = Math.sin(hz.angle);
      let effLen = hz.len || 1100;
      // Обрезаем луч точно по стенам комнаты, чтобы он никогда не обрывался в пустоте
      if (dx > 0.0001) {
        const d = (CANVAS_W - WALL_X - hz.x) / dx;
        if (d > 8 && d < effLen) effLen = d;
      } else if (dx < -0.0001) {
        const d = (WALL_X - hz.x) / dx;
        if (d > 8 && d < effLen) effLen = d;
      }
      if (dy > 0.0001) {
        const d = (CANVAS_H - WALL_Y - hz.y) / dy;
        if (d > 8 && d < effLen) effLen = d;
      } else if (dy < -0.0001) {
        const d = (WALL_Y - hz.y) / dy;
        if (d > 8 && d < effLen) effLen = d;
      }
      if (hz.blockedByIce && room && room.enemies) {
        for (const blk of room.enemies) {
          if (!blk || blk.hp <= 0 || blk.kind !== "boss_ice_wall") continue;
          const ox = blk.x - hz.x;
          const oy = blk.y - hz.y;
          const proj = ox * dx + oy * dy;
          if (proj < 12 || proj > effLen) continue;
          const perp = Math.abs(ox * dy - oy * dx);
          if (perp < blk.r + (hz.w || 22) * 0.42) {
            effLen = Math.min(effLen, Math.max(16, proj - blk.r * 0.55));
          }
        }
      }
      return Math.max(12, effLen);
    };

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

      if (hz.kind === "line_wave") {
        // Бегущая ударная волна (волна шлака, ледяной вал, разрез клинка) — можно перекатиться СКВОЗЬ!
        if (hz.timer > 0) {
          hz.timer -= dt;
          if (hz.timer <= 0) {
            hz.timer = 0;
            sfx.boss(hz.bossKey || (hz.owner ? hz.owner : "tier_5"), "zone_pop");
            this.spawnParticles(hz.x, hz.y, hz.color || "#ff7b00", 10, 140);
          }
        } else {
          hz.active -= dt;
          const spd = hz.speed || 360;
          const nx = Math.cos(hz.angle);
          const ny = Math.sin(hz.angle);
          hz.x += nx * spd * dt;
          hz.y += ny * spd * dt;
          if (hz.dropPuddle) {
            hz._puddleCd = (hz._puddleCd || 0) - dt;
            if (hz._puddleCd <= 0) {
              hz._puddleCd = 0.24;
              this.spawnBossZone({
                x: hz.x,
                y: hz.y,
                r: 36,
                timer: 0.08,
                active: 1.2,
                puddle: true,
                color: hz.color || "#ff595e",
                owner: hz.owner,
                cause: hz.cause || "Сгорел в следе волны",
              });
            }
          }
          if (Math.random() < dt * 22) {
            this.spawnParticles(hz.x, hz.y, hz.color || "#ff9f1c", 1, 95);
          }
          const halfW = (hz.w || 92) * 0.5;
          const halfThick = (hz.len || 28) * 0.5;
          for (const pl of living) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) continue;
            const relX = pl.x - hz.x;
            const relY = pl.y - hz.y;
            const along = relX * nx + relY * ny;
            const across = -relX * ny + relY * nx;
            if (Math.abs(along) < halfThick + pl.r * 0.72 && Math.abs(across) < halfW + pl.r * 0.55) {
              if (pl.rollTimer > 0) {
                this.triggerPerfectDodge(pl, pl.x, pl.y, "КОНТРПЕРЕКАТ!");
                continue;
              }
              const dmg = hz.fromBoss ? titanDmg : 1;
              if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Сметён ударной волной");
              else this.hurtRemotePlayer(pl, dmg);
            }
          }
          // Волновые снаряды останавливаются о каменные стены/блоки внутри комнаты (и взрывают бочки)!
          let hitObstacle = false;
          if (room && room.obstacles) {
            const waveCheckR = Math.max(12, Math.min(24, halfThick * 0.85));
            for (let oi = room.obstacles.length - 1; oi >= 0; oi--) {
              const o = room.obstacles[oi];
              if (!o || (o.kind !== "rock" && o.kind !== "barrel")) continue;
              if (circleRectCollide(hz.x, hz.y, waveCheckR, o.x, o.y, o.w, o.h)) {
                hitObstacle = true;
                this.spawnParticles(hz.x, hz.y, hz.color || "#ff9f1c", 10, 125);
                if (o.kind === "barrel") {
                  const bcx = o.x + o.w * 0.5;
                  const bcy = o.y + o.h * 0.5;
                  room.obstacles.splice(oi, 1);
                  this.explodeBarrel(bcx, bcy, room);
                }
                break;
              }
            }
          }
          const outWall =
            hz.x < WALL_X - 12 ||
            hz.x > CANVAS_W - WALL_X + 12 ||
            hz.y < WALL_Y - 12 ||
            hz.y > CANVAS_H - WALL_Y + 12;
          if (hz.active <= 0 || outWall || hitObstacle) {
            this.hazards.splice(i, 1);
          }
        }
        continue;
      }

      if (hz.kind === "orb_hazard") {
        // Крупный физический объект арены (валун, циркулярная пила, вращающаяся коса, самонаводящаяся сфера)
        if (hz.timer > 0) {
          hz.timer -= dt;
          if (hz.timer <= 0) {
            hz.timer = 0;
            sfx.boss(hz.bossKey || (hz.owner ? hz.owner : "tier_3"), "attack");
          }
        } else {
          hz.active -= dt;
          hz.age = (hz.age || 0) + dt;
          hz.angle = (hz.angle || 0) + (hz.rotSpeed || 8.5) * dt;
          if (hz.boomAt && !hz._boomed && hz.age >= hz.boomAt) {
            hz._boomed = true;
            if (hz.owner && hz.owner.hp > 0) {
              const rdx = hz.owner.x - hz.x;
              const rdy = hz.owner.y - hz.y;
              const rd = Math.hypot(rdx, rdy) || 1;
              const spd = Math.hypot(hz.vx || 0, hz.vy || 0) || 320;
              hz.vx = (rdx / rd) * spd * 1.1;
              hz.vy = (rdy / rd) * spd * 1.1;
            } else {
              hz.vx = -(hz.vx || 0);
              hz.vy = -(hz.vy || 0);
            }
          }
          if (hz.homing && living.length > 0) {
            const tgt = this.getTargetPlayer(hz.x, hz.y);
            const hdx = tgt.x - hz.x;
            const hdy = tgt.y - hz.y;
            const hd = Math.hypot(hdx, hdy) || 1;
            const wantSpd = hz.speed || 175;
            hz.vx += ((hdx / hd) * wantSpd - (hz.vx || 0)) * Math.min(1, dt * 3.4);
            hz.vy += ((hdy / hd) * wantSpd - (hz.vy || 0)) * Math.min(1, dt * 3.4);
          }
          hz.x += (hz.vx || 0) * dt;
          hz.y += (hz.vy || 0) * dt;
          const pad = hz.r || 24;
          const wallPad = Math.round(pad * (hz.style === "scythe" ? 1.55 : hz.style === "saw" || hz.style === "hammer" ? 1.35 : 1.2));
          let hitWall = false;
          if (hz.x < WALL_X + wallPad) {
            hz.x = WALL_X + wallPad;
            if ((hz.bounces || 0) > 0) { hz.vx = Math.abs(hz.vx || 0); hz.bounces--; this.spawnParticles(WALL_X + 4, hz.y, hz.color || "#ffd166", 6, 110); } else hitWall = true;
          } else if (hz.x > CANVAS_W - WALL_X - wallPad) {
            hz.x = CANVAS_W - WALL_X - wallPad;
            if ((hz.bounces || 0) > 0) { hz.vx = -Math.abs(hz.vx || 0); hz.bounces--; this.spawnParticles(CANVAS_W - WALL_X - 4, hz.y, hz.color || "#ffd166", 6, 110); } else hitWall = true;
          }
          if (hz.y < WALL_Y + wallPad) {
            hz.y = WALL_Y + wallPad;
            if ((hz.bounces || 0) > 0) { hz.vy = Math.abs(hz.vy || 0); hz.bounces--; this.spawnParticles(hz.x, WALL_Y + 4, hz.color || "#ffd166", 6, 110); } else hitWall = true;
          } else if (hz.y > CANVAS_H - WALL_Y - wallPad) {
            hz.y = CANVAS_H - WALL_Y - wallPad;
            if ((hz.bounces || 0) > 0) { hz.vy = -Math.abs(hz.vy || 0); hz.bounces--; this.spawnParticles(hz.x, CANVAS_H - WALL_Y - 4, hz.color || "#ffd166", 6, 110); } else hitWall = true;
          }
          if (Math.random() < dt * 14) {
            this.spawnParticles(hz.x, hz.y, hz.color || "#f5c451", 1, 75);
          }
          for (const pl of living) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) continue;
            if (Math.hypot(pl.x - hz.x, pl.y - hz.y) < pad + pl.r * 0.65) {
              if (pl.rollTimer > 0) {
                this.triggerPerfectDodge(pl, hz.x, hz.y, "ИДЕАЛЬНЫЙ ПЕРЕКАТ!");
                continue;
              }
              const dmg = hz.fromBoss ? titanDmg : 1;
              if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Сбит снарядом-механизмом босса");
              else this.hurtRemotePlayer(pl, dmg);
            }
          }
          if (hz.active <= 0 || hitWall) {
            if (hz.explodeOnEnd) {
              this.spawnBossZone({
                x: hz.x,
                y: hz.y,
                r: hz.explodeR || 76,
                timer: 0.42,
                active: 0.24,
                color: hz.color || "#c77dff",
                owner: hz.owner,
                cause: hz.cause || "Поглощён взрывом сферы",
              });
            }
            this.spawnParticles(hz.x, hz.y, hz.color || "#ffd166", 12, 135);
            this.hazards.splice(i, 1);
          }
        }
        continue;
      }

      if (hz.kind === "cone") {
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
            sfx.boss(hz.bossKey || (hz.owner ? hz.owner : "tier_5"), "zone_pop");
            this.shake(hz.fromBoss ? 3.8 : 2.0, 0.14);
            const rC = hz.r || 150;
            for (let k = -2; k <= 2; k++) {
              const a = hz.angle + (k / 2) * ((hz.arc || 1.3) * 0.48);
              this.spawnParticles(hz.x + Math.cos(a) * rC * 0.62, hz.y + Math.sin(a) * rC * 0.62, hz.color || "#ff9f1c", 4, 130);
            }
          }
        } else {
          hz.active -= dt;
          const rC = hz.r || 150;
          const halfArc = (hz.arc || 1.3) * 0.5;
          for (const pl of living) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) continue;
            const d = Math.hypot(pl.x - hz.x, pl.y - hz.y);
            if (d < rC + pl.r * 0.45) {
              const angToPl = Math.atan2(pl.y - hz.y, pl.x - hz.x);
              const diff = Math.atan2(Math.sin(angToPl - hz.angle), Math.cos(angToPl - hz.angle));
              if (Math.abs(diff) <= halfArc + 0.08 || d < pl.r + 16) {
                if (pl.rollTimer > 0) {
                  this.triggerPerfectDodge(pl, pl.x, pl.y, "КОНТРПЕРЕКАТ!");
                  continue;
                }
                const dmg = hz.fromBoss ? titanDmg : 1;
                if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Попал под размах удара");
                else this.hurtRemotePlayer(pl, dmg);
              }
            }
          }
          if (hz.active <= 0) {
            this.hazards.splice(i, 1);
          }
        }
        continue;
      }

      if (hz.kind === "donut") {
        if (hz.followOwner && hz.owner && hz.owner.hp > 0 && room.enemies.includes(hz.owner)) {
          hz.x = hz.owner.x;
          hz.y = hz.owner.y;
        }
        if (hz.timer > 0) {
          hz.timer -= dt;
          if (hz.timer <= 0) {
            hz.timer = 0;
            sfx.boss(hz.bossKey || (hz.owner ? hz.owner : "tier_2"), "zone_pop");
            this.shake(hz.fromBoss ? 4.4 : 2.2, 0.16);
            this.shockwaves.push({
              x: hz.x,
              y: hz.y,
              r: hz.innerR || 75,
              maxR: (hz.r || 210) * 1.04,
              color: hz.color || "#72efdd",
              life: 0.3,
              maxLife: 0.3,
            });
          }
        } else {
          hz.active -= dt;
          const inR = hz.innerR || 75;
          const outR = hz.r || 210;
          for (const pl of living) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) continue;
            const d = Math.hypot(pl.x - hz.x, pl.y - hz.y);
            if (d > inR - pl.r * 0.2 && d < outR + pl.r * 0.4) {
              if (pl.rollTimer > 0) {
                this.triggerPerfectDodge(pl, pl.x, pl.y, "КОНТРПЕРЕКАТ!");
                continue;
              }
              const dmg = hz.fromBoss ? titanDmg : 1;
              if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Попал в ударное кольцо босса");
              else this.hurtRemotePlayer(pl, dmg);
            }
          }
          if (hz.active <= 0) {
            this.hazards.splice(i, 1);
          }
        }
        continue;
      }

      if (hz.kind === "safe_nova") {
        if (hz.timer > 0) {
          hz.timer -= dt;
          if (hz.timer <= 0) {
            hz.timer = 0;
            sfx.boss(hz.bossKey || "final_delirium", "zone_pop");
            this.shake(6.0, 0.26);
            this.flashLight(hz.color || "#c77dff", 0.25);
            this.shockwaves.push({
              x: CANVAS_W / 2,
              y: CANVAS_H / 2,
              r: 24,
              maxR: 540,
              color: hz.color || "#c77dff",
              life: 0.38,
              maxLife: 0.38,
            });
          }
        } else {
          hz.active -= dt;
          const safes = hz.safes || [];
          for (const pl of living) {
            if (pl.bkbTimer > 0 || pl.rollTimer > 0 || this.roomGraceTimer > 0) continue;
            const isSafe = safes.some((sf) => Math.hypot(pl.x - sf.x, pl.y - sf.y) <= (sf.r || 68) + pl.r * 0.35);
            if (!isSafe) {
              const dmg = hz.fromBoss ? titanDmg : 1;
              if (pl.slot === 0) this.hurtPlayer(dmg, hz.cause || "Стёрт волной Архива Безумия");
              else this.hurtRemotePlayer(pl, dmg);
            }
          }
          if (hz.active <= 0) {
            this.hazards.splice(i, 1);
          }
        }
        continue;
      }

      if (hz.kind === "zone") {
        if (hz.timer > 0) {
          hz.timer -= dt;
          if (hz.timer <= 0) {
            hz.timer = 0;
            if (!hz.slowOnly && !hz.hasteOnly) {
              sfx.boss(hz.bossKey || "tier_0", "zone_pop");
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
            }
          }
        } else {
          hz.active -= dt;
          for (const pl of living) {
            if (Math.hypot(pl.x - hz.x, pl.y - hz.y) < (hz.r || 48) + pl.r * 0.45) {
              if (hz.hasteOnly) {
                pl.hasteTimer = Math.max(pl.hasteTimer || 0, 0.55);
                continue;
              }
              if (hz.slowOnly) {
                if (pl.bkbTimer <= 0 && !pl.flying) {
                  pl.slowTimer = Math.max(pl.slowTimer || 0, 0.45);
                }
                continue;
              }
              if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) continue;
              if (hz.puddle && pl.flying) continue;
              if (pl.rollTimer > 0) {
                if (!hz.puddle) this.triggerPerfectDodge(pl, pl.x, pl.y, "КОНТРПЕРЕКАТ!");
                continue;
              }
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
          if (hz.trackPlayer && hz.timer > (hz.maxTimer || 0.6) * 0.52 && living.length > 0) {
            const tp = this.getTargetPlayer(hz.x, hz.y);
            const wantA = Math.atan2(tp.y - hz.y, tp.x - hz.x);
            const diffA = Math.atan2(Math.sin(wantA - hz.angle), Math.cos(wantA - hz.angle));
            hz.angle += clamp(diffA, -2.6 * dt, 2.6 * dt);
            if (hz.owner) hz.owner.atkAngle = hz.angle;
          }
          hz.timer -= dt;
          if (hz.timer <= 0) {
            hz.timer = 0;
            if (hz.owner) hz.owner.atkStrike = Math.max(hz.owner.atkStrike || 0, 0.28);
            sfx.boss(hz.bossKey || (hz.owner ? hz.owner : "tier_6"), "beam_fire");
          }
        } else {
          hz.active -= dt;
          if (hz.rotSpeed) hz.angle += hz.rotSpeed * dt;
          if (hz.followOwner && hz.owner && !hz.noFaceLock) {
            hz.owner.atkAngle = hz.angle;
            hz.owner.atkStrike = Math.max(hz.owner.atkStrike || 0, 0.14);
          }
          const len = getEffectiveBeamLen(hz);
          const x2 = hz.x + Math.cos(hz.angle) * len;
          const y2 = hz.y + Math.sin(hz.angle) * len;
          const halfW = (hz.w || 22) * 0.5;
          for (const pl of living) {
            if (pl.bkbTimer > 0 || this.roomGraceTimer > 0) continue;
            const abx = x2 - hz.x,
              aby = y2 - hz.y;
            const lenSq = abx * abx + aby * aby || 1;
            const proj = clamp(((pl.x - hz.x) * abx + (pl.y - hz.y) * aby) / lenSq, 0, 1);
            const cx = hz.x + abx * proj;
            const cy = hz.y + aby * proj;
            if (Math.hypot(pl.x - cx, pl.y - cy) < halfW + pl.r * 0.72) {
              if (pl.rollTimer > 0) {
                this.triggerPerfectDodge(pl, cx, cy, "КОНТРПЕРЕКАТ!");
                continue;
              }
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
      if (b.armTimer > 0) b.armTimer = Math.max(0, b.armTimer - dt);
      b.fuse -= dt;
      if (b.fuse <= 0) {
        const curIdx = this.bombs.indexOf(b);
        if (curIdx !== -1) this.bombs.splice(curIdx, 1);
        const bombOwner = this.getPlayerBySlot(b.ownerSlot) || this.player;
        this.explodeBomb(b.x, b.y, room, bombOwner);
      }
    }
  }

  explodeBomb(bx, by, room, attacker = null) {
    const ownerAtk = attacker || this.player;
    const R = 105;
    sfx.bombExplode();
    this.shake(5.5, 0.2);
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
    if (room.decals.length > 36) room.decals.shift();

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
    const chainBombs = [];
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const ob = this.bombs[i];
      if (ob && Math.hypot(ob.x - bx, ob.y - by) < R + 16) {
        this.bombs.splice(i, 1);
        chainBombs.push({ x: ob.x, y: ob.y });
      }
    }
    for (const cb of chainBarrels) this.explodeBarrel(cb.x, cb.y, room);
    for (const cb of chainBombs) this.explodeBomb(cb.x, cb.y, room);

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
          this.secretsFound++;
          if (this.isTutorial && this.tutorial) {
            this.tutorial.secretOpened = true;
          } else {
            trialsProfile.totalSecrets = (trialsProfile.totalSecrets || 0) + 1;
            if (trialsProfile.totalSecrets >= 5) unlockFeat("secrets_5", this.runUnlocks);
            saveTrialsProfile();
          }
          sfx.secret();
          this.showBanner(
            "СЕКРЕТНАЯ КОМНАТА",
            "Открыт тайный проход",
            "#c77dff",
          );
        }
      }
    }

    const bombDmg = 48 + this.floorIndex * 14;
    const bombEnemies = room.enemies.slice();
    for (let i = bombEnemies.length - 1; i >= 0; i--) {
      const e = bombEnemies[i];
      if (e && e.hp > 0 && Math.hypot(e.x - bx, e.y - by) < R + e.r) {
        this.damageEnemy(e, bombDmg, "#ff7b00", true, ownerAtk);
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

  detonateBomber(e, room) {
    if (!e || e._bomberExploded) return;
    e._bomberExploded = true;
    const bx = e.x;
    const by = e.y;
    const R = 96;

    sfx.bombExplode();
    this.shake(5.5, 0.22);
    this.flashLight("#ff7b00", 0.24);
    this.shockwaves.push({
      x: bx,
      y: by,
      r: 14,
      maxR: R * 1.15,
      color: "#ff595e",
      life: 0.32,
      maxLife: 0.32,
    });
    this.spawnParticles(bx, by, "#ff7b00", 26, 220);
    this.spawnParticles(bx, by, "#ffd166", 14, 150);
    room.decals.push({
      x: bx,
      y: by,
      r: 30,
      color: "#140c0e",
      alpha: 0.46,
    });
    if (room.decals.length > 36) room.decals.shift();

    // Разрушает камни и запускает цепную реакцию бочек и заложенных бомб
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
    const chainBombs = [];
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const ob = this.bombs[i];
      if (ob && Math.hypot(ob.x - bx, ob.y - by) < R + 16) {
        this.bombs.splice(i, 1);
        chainBombs.push({ x: ob.x, y: ob.y });
      }
    }
    for (const cb of chainBarrels) this.explodeBarrel(cb.x, cb.y, room);
    for (const cb of chainBombs) this.explodeBomb(cb.x, cb.y, room);

    // Урон игрокам в радиусе взрыва
    if (this.roomGraceTimer <= 0) {
      for (const pl of this.getLivingPlayers()) {
        if (
          Math.hypot(pl.x - bx, pl.y - by) < R * 0.85 &&
          pl.rollTimer <= 0 &&
          pl.bkbTimer <= 0
        ) {
          if (pl.slot === 0) this.hurtPlayer(1, "Подорван Подрывником");
          else this.hurtRemotePlayer(pl, 1);
        }
      }
    }

    // Урон соседним врагам
    const nearEnemies = room.enemies.slice();
    for (let i = nearEnemies.length - 1; i >= 0; i--) {
      const other = nearEnemies[i];
      if (
        other &&
        other !== e &&
        other.hp > 0 &&
        Math.hypot(other.x - bx, other.y - by) < R + other.r
      ) {
        this.damageEnemy(other, 22, "#ff7b00", false);
      }
    }

    // Оставляет короткий след тлеющего пепла вместо кольца пуль
    this.spawnParticles(bx, by, "#ff595e", 18, 210);
  }

  updateEnemies(dt, room) {
    if (this.timeFreezeTimer > 0) {
      for (const e of room.enemies) {
        if (!e) continue;
        // Сохраняем точный вектор скорости и полёта перед заморозкой времени (не обнуляем vx/vy!)
        if (!e._stasisVel) {
          e._stasisVel = { vx: e.vx || 0, vy: e.vy || 0 };
        }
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
        const fKey = `${this.floorIndex}_${this.currentRoomKey}_${room.obstacles.length}_${tile.c}_${tile.r}`;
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
      if ((e._shieldTextCd || 0) > 0) e._shieldTextCd -= dt;
      if (e.slamWindup > 0) e.slamWindup = Math.max(0, e.slamWindup - dt);
      if ((e.atkStrike || 0) > 0) e.atkStrike = Math.max(0, e.atkStrike - dt);
      if ((e.phase2Anim || 0) > 0) e.phase2Anim = Math.max(0, e.phase2Anim - dt);
      if ((e.atkWindup || 0) > 0) {
        e.atkWindup -= dt;
        if (e.atkWindup <= 0) {
          e.atkWindup = 0;
          e.atkStrike = Math.max(e.atkStrike || 0, 0.28);
        }
      }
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
      if ((e.freezeTimer || 0) > 0) {
        if (!e._stasisVel) {
          e._stasisVel = { vx: e.vx || 0, vy: e.vy || 0 };
        }
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        continue;
      }
      // Восстанавливаем исходный импульс после выхода из остановки времени / стазиса
      if (e._stasisVel) {
        e.vx = e._stasisVel.vx;
        e.vy = e._stasisVel.vy;
        delete e._stasisVel;
      }
      if ((e.stunTimer || 0) > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.vx *= Math.pow(0.05, dt);
        e.vy *= Math.pow(0.05, dt);
        if (Math.random() < dt * 8) {
          this.spawnParticles(e.x, e.y - 10, "#ffd166", 1, 55);
        }
        continue;
      }
      if (e._isBossConstruct) {
        e.vx = 0;
        e.vy = 0;
        if (e.nodeTimer !== undefined) {
          e.nodeTimer -= dt;
          if (e.kind === "boss_pylon") {
            e.shootTimer = (e.shootTimer || 1.6) - dt * (e.slowTimer > 0 ? 0.55 : 1);
            if (e.shootTimer <= 0) {
              e.shootTimer = 2.6;
              const tp = this.getTargetPlayer(e.x, e.y);
              this.spawnBossBeam({
                x: e.x,
                y: e.y,
                angle: Math.atan2(tp.y - e.y, tp.x - e.x),
                len: 1100,
                w: 16,
                timer: 0.72,
                active: 0.35,
                beamY: 1.55,
                trackPlayer: true,
                color: "#4cc9f0",
                owner: e,
                followOwner: true,
                cause: "Пронзён лучом рунного пилона",
              });
            }
          } else if (e.kind === "boss_mirage") {
            e.shootTimer = (e.shootTimer || 1.2) - dt;
            if (e.shootTimer <= 0) {
              e.shootTimer = 2.1;
              const tp = this.getTargetPlayer(e.x, e.y);
              this.spawnBossCone({
                x: e.x,
                y: e.y,
                r: 135,
                angle: Math.atan2(tp.y - e.y, tp.x - e.x),
                arc: 1.15,
                timer: 0.65,
                active: 0.22,
                color: "#c77dff",
                owner: e,
                followOwner: true,
                cause: "Рассечён миражом Архива",
              });
            }
          }
          if (e.nodeTimer <= 0) {
            const idxC = room.enemies.indexOf(e);
            if (idxC !== -1) room.enemies.splice(idxC, 1);
            if (e.kind === "boss_egg") {
              e._hatched = true;
              this.spawnParticles(e.x, e.y, "#80ed99", 14, 130);
              const bossAlive = !e.ownerBoss || (e.ownerBoss.hp > 0 && room.enemies.includes(e.ownerBoss));
              if (bossAlive && room.enemies.length < 5) {
                room.enemies.push(createEnemy("fly", e.x, e.y, this.floorIndex, 1, false));
              }
              this.spawnBossZone({
                x: e.x,
                y: e.y,
                r: 52,
                timer: 0.12,
                active: 1.45,
                puddle: true,
                color: "#80ed99",
                cause: "Разъеден кислотой лопнувшего кокона",
              });
            } else {
              this.spawnParticles(e.x, e.y, e.nodeColor || "#72efdd", 12, 110);
            }
          }
        }
        continue;
      }
      e._airSlowScaled = false;

      const target =
        e.isBoss || e.isFinalBoss
          ? this.getTargetPlayer(e.x, e.y)
          : this.getEnemyTarget(e, dt);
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
        // Муха: мирно кружит по комнате, но при получении урона (aggroTimer) яростно бросается на атаковавшего героя!
        if ((e.aggroTimer || 0) > 0) {
          e.aggroTimer = Math.max(0, e.aggroTimer - dt);
          const buzz = Math.sin(nowSec * 14 + e.animOffset) * 0.24;
          const dirX = dx / dist - (dy / dist) * buzz;
          const dirY = dy / dist + (dx / dist) * buzz;
          const dLen = Math.hypot(dirX, dirY) || 1;
          const spd = e.speed * 1.28 * slowMult;
          e.vx += ((dirX / dLen) * spd - e.vx) * Math.min(1, dt * 9);
          e.vy += ((dirY / dLen) * spd - e.vy) * Math.min(1, dt * 9);
          if (Math.random() < dt * 7) {
            this.spawnParticles(e.x, e.y, "#ff4d6d", 1, 40);
          }
          if (e.aggroTimer <= 0) e.aiMode = "orbit";
        } else {
          e.aiTimer = (e.aiTimer || 0) - dt;
          const rdx = (e.roamX ?? e.x) - e.x;
          const rdy = (e.roamY ?? e.y) - e.y;
          const rDist = Math.hypot(rdx, rdy) || 1;
          if (e.aiTimer <= 0 || (e.aiMode !== "swoop" && rDist < 42)) {
            if (e.aiMode === "swoop") {
              e.aiMode = "orbit";
              e.aiTimer = randRange(1.7, 3.0);
              e.strafeDir = Math.random() < 0.5 ? -1 : 1;
              const wp = this.pickFreeRoomPoint(room, e.r, true, (px, py) => Math.hypot(px - e.x, py - e.y) > 130);
              e.roamX = wp.x;
              e.roamY = wp.y;
            } else if (Math.random() < 0.36 && dist < 340) {
              e.aiMode = "swoop";
              e.aiTimer = randRange(0.95, 1.45);
              e.strafeDir *= -1;
            } else {
              e.aiMode = "orbit";
              e.aiTimer = randRange(1.4, 2.6);
              const wp = this.pickFreeRoomPoint(room, e.r, true);
              e.roamX = wp.x;
              e.roamY = wp.y;
            }
          }
          let dirX, dirY;
          if (e.aiMode === "swoop") {
            const perpX = (-dy / dist) * e.strafeDir;
            const perpY = (dx / dist) * e.strafeDir;
            const curve = 0.55 + Math.sin(nowSec * 6.5 + e.animOffset) * 0.35;
            dirX = dx / dist + perpX * curve;
            dirY = dy / dist + perpY * curve;
          } else {
            const perpX = (-rdy / rDist) * e.strafeDir;
            const perpY = (rdx / rDist) * e.strafeDir;
            const flutter = Math.sin(nowSec * 7.5 + e.animOffset) * 0.72;
            dirX = (rdx / rDist) * 0.85 + perpX * (0.65 + flutter * 0.4);
            dirY = (rdy / rDist) * 0.85 + perpY * (0.65 + flutter * 0.4);
          }
          const dLen = Math.hypot(dirX, dirY) || 1;
          const spd = e.speed * (e.aiMode === "swoop" ? 1.15 : 0.92) * slowMult;
          e.vx += ((dirX / dLen) * spd - e.vx) * Math.min(1, dt * 6.5);
          e.vy += ((dirY / dLen) * spd - e.vy) * Math.min(1, dt * 6.5);
        }
      } else if (e.kind === "gaper") {
        // Бродяга: классическое упорное преследование (с небольшим ускорением вблизи и лёгким разбросом)
        const boost = dist < 165 ? 1.24 : 1.0;
        const flank = smart.direct ? Math.sin(nowSec * 2.2 + e.animOffset) * 0.16 : 0;
        const gx = smart.x - smart.y * flank;
        const gy = smart.y + smart.x * flank;
        const gLen = Math.hypot(gx, gy) || 1;
        e.vx +=
          ((gx / gLen) * e.speed * boost * slowMult - e.vx) *
          Math.min(1, dt * 8);
        e.vy +=
          ((gy / gLen) * e.speed * boost * slowMult - e.vy) *
          Math.min(1, dt * 8);
      } else if (e.kind === "hollow") {
        // Полый рыцарь: караульный марш, рывок с немедленным замахом и размахом двуручника (синхронизированная анимация!)
        if ((e.atkWindup || 0) > 0 || (e.atkStrike || 0) > 0) {
          e.vx *= Math.pow(0.008, dt);
          e.vy *= Math.pow(0.008, dt);
        } else if (e.dashWindup > 0) {
          e.dashWindup -= dt;
          e.vx *= 0.82;
          e.vy *= 0.82;
          if (e.dashWindup <= 0) {
            e.dashTimer = 0.32;
            e.dashX = dx / dist;
            e.dashY = dy / dist;
            sfx.enemy("hollow", "attack");
          }
        } else if (e.dashTimer > 0) {
          e.dashTimer -= dt;
          e.vx = e.dashX * e.speed * 2.75 * slowMult;
          e.vy = e.dashY * e.speed * 2.75 * slowMult;
          if (Math.random() < dt * 20)
            this.spawnParticles(e.x, e.y, "#ff9f1c", 1, 50);
          const hitWallH = this.isPointBlockedForEnemy(room, e.x + e.dashX * 22, e.y + e.dashY * 22, e.r, false);
          if (hitWallH) {
            e.dashTimer = 0;
            e.stunTimer = 0.55;
            this.spawnParticles(e.x, e.y, "#ffd166", 10, 120);
            this.addFloatText(e.x, e.y - 24, "УДАР!", "#ffd166");
          } else if (dist < 92 || e.dashTimer <= 0) {
            e.dashTimer = 0;
            e.aiTimer = 0.45;
            e.patrolDx = 0;
            e.patrolDy = 0;
            if (dist < 145) {
              e.vx *= 0.15;
              e.vy *= 0.15;
              this.spawnBossCone({
                x: e.x,
                y: e.y,
                r: 118,
                angle: Math.atan2(dy, dx),
                arc: 1.3,
                timer: 0.24,
                active: 0.18,
                color: "#ff9f1c",
                owner: e,
                followOwner: true,
                fromBoss: false,
                cause: "Рассечён мечом Полого рыцаря",
              });
            }
          }
        } else {
          e.aiTimer = (e.aiTimer || 0) - dt;
          const blockedAhead =
            (e.patrolDx === 0 && e.patrolDy === 0) ||
            this.isPointBlockedForEnemy(
              room,
              e.x + e.patrolDx * 30,
              e.y + e.patrolDy * 30,
              e.r,
              false,
            );
          if (e.aiTimer <= 0 || blockedAhead) {
            e.aiTimer = randRange(1.05, 1.95);
            // Выбирает кардинальный коридор: старается занять смежную линию или патрулировать свободный проход
            const preferAxis =
              Math.random() < 0.6
                ? Math.abs(dx) > Math.abs(dy)
                  ? [
                      [Math.sign(dx) || 1, 0],
                      [0, Math.sign(dy) || 1],
                      [0, -(Math.sign(dy) || 1)],
                      [-(Math.sign(dx) || 1), 0],
                    ]
                  : [
                      [0, Math.sign(dy) || 1],
                      [Math.sign(dx) || 1, 0],
                      [-(Math.sign(dx) || 1), 0],
                      [0, -(Math.sign(dy) || 1)],
                    ]
                : [
                    [1, 0],
                    [-1, 0],
                    [0, 1],
                    [0, -1],
                  ];
            // Находим первый свободный из приоритетных (или случайный свободный при патруле)
            let chosen = null;
            if (Math.random() < 0.55) {
              for (const [cx, cy] of preferAxis) {
                if (
                  !this.isPointBlockedForEnemy(room, e.x + cx * 42, e.y + cy * 42, e.r, false)
                ) {
                  chosen = { x: cx, y: cy };
                  break;
                }
              }
            }
            if (!chosen) chosen = this.pickClearDirection(room, e, preferAxis);
            e.patrolDx = chosen.x;
            e.patrolDy = chosen.y;
          }
          const marchX = e.patrolDx !== 0 || e.patrolDy !== 0 ? e.patrolDx : smart.x;
          const marchY = e.patrolDx !== 0 || e.patrolDy !== 0 ? e.patrolDy : smart.y;
          e.vx +=
            (marchX * e.speed * 0.94 * slowMult - e.vx) * Math.min(1, dt * 7);
          e.vy +=
            (marchY * e.speed * 0.94 * slowMult - e.vy) * Math.min(1, dt * 7);
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          const alignedAxis = Math.abs(dx) < 58 || Math.abs(dy) < 58;
          if (
            e.shootTimer <= 0 &&
            dist < 115 &&
            hasLineOfSight(room, e.x, e.y, target.x, target.y)
          ) {
            e.shootTimer = 1.65;
            e.vx *= 0.15;
            e.vy *= 0.15;
            this.spawnBossCone({
              x: e.x,
              y: e.y,
              r: 122,
              angle: Math.atan2(dy, dx),
              arc: 1.35,
              timer: 0.36,
              active: 0.18,
              color: "#ff9f1c",
              owner: e,
              followOwner: true,
              fromBoss: false,
              cause: "Рассечён мечом Полого рыцаря",
            });
          } else if (
            e.shootTimer <= 0 &&
            (dist < 245 || (alignedAxis && dist < 330)) &&
            hasLineOfSight(room, e.x, e.y, target.x, target.y)
          ) {
            e.dashWindup = 0.3;
            e.shootTimer = 1.85;
            sfx.mobAbility("enemy_dash_windup", 0.9);
          }
        }
      } else if (e.kind === "spitter") {
        // Плевака: сначала выходит на чистую линию огня (не стреляет в камни!), держит дистанцию и плюётся
        const canShoot = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        e.aiTimer = (e.aiTimer || 0) - dt;
        const rdx = (e.roamX ?? e.x) - e.x;
        const rdy = (e.roamY ?? e.y) - e.y;
        const rDist = Math.hypot(rdx, rdy) || 1;

        const tooClose = dist < 145;
        const needNewSpot =
          e.aiTimer <= 0 ||
          rDist < 24 ||
          tooClose ||
          (!canShoot && !hasShotLineOfSight(room, e.roamX ?? e.x, e.roamY ?? e.y, target.x, target.y, 8)) ||
          this.isPointBlockedForEnemy(room, e.roamX ?? e.x, e.roamY ?? e.y, e.r, false);

        if (needNewSpot) {
          e.aiTimer = randRange(1.4, 2.4);
          const wp = this.pickFreeRoomPoint(room, e.r, false, (px, py) => {
            const dToTgt = Math.hypot(px - target.x, py - target.y);
            const dFromSelf = Math.hypot(px - e.x, py - e.y);
            return (
              dToTgt >= 185 &&
              dToTgt <= 370 &&
              dFromSelf >= 75 &&
              hasShotLineOfSight(room, px, py, target.x, target.y, 8)
            );
          });
          e.roamX = wp.x;
          e.roamY = wp.y;
        }

        if (canShoot && e.shootTimer < 0.34 && dist < 440) {
          // Коротко замирает, прицеливаясь перед плевком
          e.vx *= Math.pow(0.06, dt);
          e.vy *= Math.pow(0.06, dt);
        } else {
          let moveX, moveY;
          if (!canShoot) {
            // Чистый обход препятствия по полю путей без вдавливания в угол
            moveX = smart.x;
            moveY = smart.y;
          } else if (tooClose) {
            const mvSp = this.computeRangedMove(room, e, smart, dist, canShoot, {
              minDist: 165,
              maxDist: 320,
              strafe: 0.85,
              back: 0.75,
              chaseMult: 1.18,
            });
            moveX = mvSp.x;
            moveY = mvSp.y;
          } else if (hasLineOfSight(room, e.x, e.y, e.roamX, e.roamY, e.r + 3)) {
            moveX = (e.roamX - e.x) / rDist;
            moveY = (e.roamY - e.y) / rDist;
          } else {
            moveX = smart.x;
            moveY = smart.y;
          }
          const mLen = Math.hypot(moveX, moveY) || 1;
          const spd = e.speed * (tooClose || !canShoot ? 1.18 : 1.0) * slowMult;
          e.vx += ((moveX / mLen) * spd - e.vx) * Math.min(1, dt * 6.8);
          e.vy += ((moveY / mLen) * spd - e.vy) * Math.min(1, dt * 6.8);
        }

        if (canShoot) {
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          if (e.shootTimer <= 0) {
            e.shootTimer = randRange(1.55, 1.95);
            e.shootAnim = 0.24;
            e.strafeDir *= -1;
            e.aiTimer = Math.min(e.aiTimer, 0.25);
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
            sfx.enemy("spitter", "attack");
          }
        } else {
          e.shootTimer = Math.max(e.shootTimer, 0.52);
        }
      } else if (e.kind === "clotty") {
        // Сгусток: огибает камни и ямы по полю путей (smart), выходит на чистую линию огня и только тогда атакует волной/залпом!
        const canShootCl = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 12);
        e.aiTimer = (e.aiTimer || 0) - dt;
        if (e.aiTimer <= 0) {
          e.aiTimer = randRange(1.2, 2.0);
          e.strafeDir *= -1;
        }
        const stride = 0.68 + Math.max(0, Math.sin(nowSec * 5.2 + e.animOffset)) * 0.56;
        if ((e.atkWindup || 0) > 0 || (e.atkStrike || 0) > 0) {
          e.vx *= Math.pow(0.05, dt);
          e.vy *= Math.pow(0.05, dt);
        } else {
          const mv = this.computeRangedMove(room, e, smart, dist, canShootCl, {
            minDist: 135,
            maxDist: 265,
            strafe: 0.82,
            back: 0.55,
            chaseMult: 1.16,
          });
          const spdCl = e.speed * stride * mv.mult * slowMult;
          e.vx += (mv.x * spdCl - e.vx) * Math.min(1, dt * 6.5);
          e.vy += (mv.y * spdCl - e.vy) * Math.min(1, dt * 6.5);
        }
        if (canShootCl) {
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        } else {
          e.shootTimer = Math.max(e.shootTimer, 0.52);
        }
        if (canShootCl && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.5, 1.85);
          e.shootAnim = 0.26;
          sfx.enemy("clotty", "attack");
          e.shotToggle = (e.shotToggle + 1) % 2;
          const aimA = Math.atan2(dy, dx);
          if (e.shotToggle === 0) {
            // Кровавая ударная волна по полу к игроку (только при чистой линии видимости!)
            this.spawnBossLineWave({
              x: e.x,
              y: e.y,
              angle: aimA,
              w: 62,
              len: 20,
              speed: 260,
              timer: 0.38,
              active: 1.1,
              color: "#e63946",
              owner: e,
              fromBoss: false,
              cause: "Смят кровавой волной Сгустка",
            });
          } else {
            for (const off of [-0.14, 0.14]) {
              this.enemyShots.push({
                x: e.x,
                y: e.y,
                vx: Math.cos(aimA + off) * 255,
                vy: Math.sin(aimA + off) * 255,
                r: 8,
                color: "#ff4d6d",
                life: 2.2,
              });
            }
          }
        }
      } else if (e.kind === "hopper") {
        // Паук-прыгун: точная параболическая траектория (замедление масштабирует и высоту, и горизонталь одинаково)
        if (e.jumpHeight > 0 || e.jumpVel !== 0) {
          const airDt = dt * slowMult;
          e._airSlowScaled = true;
          e.jumpHeight += e.jumpVel * airDt;
          e.jumpVel -= 780 * airDt;
          const airSpd = Math.hypot(e.vx, e.vy);
          const maxAirSpd = Math.min(340, e.speed * 1.25);
          if (airSpd > maxAirSpd) {
            const sc = maxAirSpd / airSpd;
            e.vx *= sc;
            e.vy *= sc;
          }
          if (e.jumpHeight <= 0) {
            e.jumpHeight = 0;
            e.jumpVel = 0;
            e._airSlowScaled = false;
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
            e.hopTimer = randRange(0.75, 1.3);
            e.jumpVel = 245;
            const hopBaseA = smart.direct
              ? Math.atan2(dy, dx)
              : Math.atan2(smart.y, smart.x);
            const ang = hopBaseA + randRange(-0.18, 0.18);
            const hopSpd = Math.min(e.speed, 310);
            e.vx = Math.cos(ang) * hopSpd;
            e.vy = Math.sin(ang) * hopSpd;
            e._airSlowScaled = true;
            sfx.enemy("hopper", "move");
          }
        }
      } else if (e.kind === "cultist") {
        // Культист: ритуальный обход по периметру арены + защитный блинк в другой сектор, если игрок подбежал вплотную
        if ((e.blinkCd || 0) > 0) e.blinkCd -= dt;
        if (dist < 135 && (e.blinkCd || 0) <= 0) {
          const farSpot = this.pickFreeRoomPoint(room, e.r, false, (px, py) =>
            living.every((pl) => Math.hypot(px - pl.x, py - pl.y) > 220),
          );
          this.spawnParticles(e.x, e.y, "#c77dff", 12, 130);
          e.x = farSpot.x;
          e.y = farSpot.y;
          e.vx = 0;
          e.vy = 0;
          e.blinkCd = 4.8;
          e.strafeDir *= -1;
          e.shootTimer = Math.min(e.shootTimer, 0.55);
          this.spawnParticles(e.x, e.y, "#ff4d6d", 14, 140);
          sfx.enemy("cultist", "move");
        } else {
          // Движется по широкому эллиптическому периметру комнаты (независимо от положения игрока)
          e.aiTimer = (e.aiTimer || 0) - dt;
          if (e.aiTimer <= 0) {
            e.aiTimer = randRange(2.4, 4.0);
            if (Math.random() < 0.45) e.strafeDir *= -1;
          }
          const cx = CANVAS_W / 2;
          const cy = CANVAS_H / 2;
          const rx = (CANVAS_W - WALL_X * 2) * 0.36;
          const ry = (CANVAS_H - WALL_Y * 2) * 0.34;
          const curAng = Math.atan2((e.y - cy) / ry, (e.x - cx) / rx);
          const nextAng = curAng + e.strafeDir * 0.58;
          const tx = cx + Math.cos(nextAng) * rx;
          const ty = cy + Math.sin(nextAng) * ry;
          let moveX = tx - e.x;
          let moveY = ty - e.y;
          if (dist < 185) {
            moveX += (-dx / dist) * 140;
            moveY += (-dy / dist) * 140;
          }
          const mLen = Math.hypot(moveX, moveY) || 1;
          let dirX = moveX / mLen;
          let dirY = moveY / mLen;
          if (this.isPointBlockedForEnemy(room, e.x + dirX * 26, e.y + dirY * 26, e.r, false)) {
            const alt = this.pickClearDirection(room, e, [
              [-dirY, dirX],
              [dirY, -dirX],
              [-dirX, -dirY],
            ]);
            dirX = alt.x;
            dirY = alt.y;
          }
          const cultLosMove = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
          if (!cultLosMove) {
            e.vx += (smart.x * e.speed * 1.14 * slowMult - e.vx) * Math.min(1, dt * 6.5);
            e.vy += (smart.y * e.speed * 1.14 * slowMult - e.vy) * Math.min(1, dt * 6.5);
          } else {
            e.vx += (dirX * e.speed * slowMult - e.vx) * Math.min(1, dt * 5.5);
            e.vy += (dirY * e.speed * slowMult - e.vy) * Math.min(1, dt * 5.5);
          }
        }
        const cultLos = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        if (!cultLos) {
          e.shootTimer = Math.max(e.shootTimer, 0.52);
        } else {
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          if (e.shootTimer <= 0) {
            e.shootTimer = 1.65;
            e.shootAnim = 0.28;
            e.shotToggle = (e.shotToggle + 1) % 2;
            if (e.shotToggle === 0) {
              this.spawnBossZone({
                x: target.x,
                y: target.y,
                r: 48,
                timer: 0.62,
                active: 0.22,
                color: "#ff4d6d",
                fromBoss: false,
                cause: "Сожжён ритуалом Культиста",
              });
              this.spawnBossZone({
                x: target.x + (target.vx || 0) * 0.42,
                y: target.y + (target.vy || 0) * 0.42,
                r: 48,
                timer: 0.88,
                active: 0.22,
                color: "#c77dff",
                fromBoss: false,
                cause: "Сожжён ритуалом Культиста",
              });
            } else {
              const baseA = Math.atan2(
                target.y + target.vy * 0.18 - e.y,
                target.x + target.vx * 0.18 - e.x,
              );
              for (const off of [-0.12, 0.12]) {
                this.enemyShots.push({
                  x: e.x,
                  y: e.y,
                  vx: Math.cos(baseA + off) * 295,
                  vy: Math.sin(baseA + off) * 295,
                  r: 7.5,
                  color: "#ff4d6d",
                  life: 2.4,
                });
              }
            }
            sfx.enemy("cultist", "attack");
          }
        }
      } else if (e.kind === "turret") {
        // Обелиск: неподвижный страж, чередующий вращающийся веер и прицельный парный залп по разным игрокам
        e.vx = 0;
        e.vy = 0;
        e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        if (e.shootTimer <= 0) {
          e.shootAnim = 0.28;
          sfx.enemy("turret", "attack");
          e.shotToggle = (e.shotToggle + 1) % 2;
          const aimPl = living.length > 1 ? living[randInt(0, living.length - 1)] : target;
          const baseA = Math.atan2(aimPl.y - e.y, aimPl.x - e.x);
          if (e.shotToggle === 0) {
            e.shootTimer = 2.35;
            this.spawnBossBeam({
              x: e.x,
              y: e.y,
              angle: baseA,
              len: 1100,
              w: 18,
              timer: 0.62,
              active: 0.34,
              beamY: 1.55,
              trackPlayer: true,
              color: "#c77dff",
              owner: e,
              followOwner: true,
              fromBoss: false,
              cause: "Пробит лучом Обелиска",
            });
          } else {
            e.shootTimer = 1.4;
            for (const off of [-0.14, 0.14]) {
              this.enemyShots.push({
                x: e.x,
                y: e.y,
                vx: Math.cos(baseA + off) * 305,
                vy: Math.sin(baseA + off) * 305,
                r: 8,
                color: "#f5c451",
                bounces: 1,
                life: 2.6,
                overRocks: true,
              });
            }
          }
        }
      } else if (e.kind === "bomber") {
        // Подрывник: бежит наперерез, при сближении поджигает короткий фитиль и взрывается
        if ((e.bomberFuse || 0) > 0) {
          e.bomberFuse -= dt * slowMult;
          const pullX = dx / dist;
          const pullY = dy / dist;
          e.vx += (pullX * e.speed * 0.35 * slowMult - e.vx) * Math.min(1, dt * 8);
          e.vy += (pullY * e.speed * 0.35 * slowMult - e.vy) * Math.min(1, dt * 8);
          if (Math.random() < dt * 28) {
            this.spawnParticles(e.x, e.y, "#ffd166", 1, 75);
          }
          if (e.bomberFuse <= 0) {
            const idx = room.enemies.indexOf(e);
            if (idx !== -1) room.enemies.splice(idx, 1);
            this.detonateBomber(e, room);
            this.onEnemyKilled(e, room);
            continue;
          }
        } else {
          e.aiTimer = (e.aiTimer || 0) - dt;
          if (e.aiTimer <= 0) {
            e.aiTimer = randRange(0.55, 0.95);
            e.strafeDir *= -1;
          }
          const leadT = clamp(dist / 260, 0.15, 0.72);
          const predX = clamp(
            target.x + (target.vx || 0) * leadT,
            WALL_X + e.r + 8,
            CANVAS_W - WALL_X - e.r - 8,
          );
          const predY = clamp(
            target.y + (target.vy || 0) * leadT,
            WALL_Y + e.r + 8,
            CANVAS_H - WALL_Y - e.r - 8,
          );
          let dirX, dirY;
          if (hasLineOfSight(room, e.x, e.y, predX, predY, e.r + 3)) {
            const pdx = predX - e.x;
            const pdy = predY - e.y;
            const pLen = Math.hypot(pdx, pdy) || 1;
            const zig = dist < 130 ? 0.12 : 0.45;
            dirX = pdx / pLen - (pdy / pLen) * zig * e.strafeDir;
            dirY = pdy / pLen + (pdx / pLen) * zig * e.strafeDir;
          } else {
            dirX = smart.x;
            dirY = smart.y;
          }
          const bLen = Math.hypot(dirX, dirY) || 1;
          const boost = dist < 155 ? 1.38 : 1.05;
          e.vx +=
            ((dirX / bLen) * e.speed * boost * slowMult - e.vx) *
            Math.min(1, dt * 8.5);
          e.vy +=
            ((dirY / bLen) * e.speed * boost * slowMult - e.vy) *
            Math.min(1, dt * 8.5);
          if (Math.random() < dt * (dist < 155 ? 18 : 10))
            this.spawnParticles(e.x, e.y, "#ff7b00", 1, 45);
          // Запускаем фитиль, когда Подрывник добежал до любого живого игрока
          let armTrigger = dist < e.r + target.r + 34;
          if (!armTrigger && living.length > 1) {
            for (const pl of living) {
              if (Math.hypot(pl.x - e.x, pl.y - e.y) < e.r + pl.r + 34) {
                armTrigger = true;
                break;
              }
            }
          }
          if (armTrigger && this.roomGraceTimer <= 0) {
            e.bomberFuse = 0.65;
            sfx.bombPlace();
          }
        }
      } else if (e.kind === "cave_bat") {
        // Пещерная мышь: пикирует дугой и пускает 2 изогнутых ультразвуковых дуги
        e.aiTimer = (e.aiTimer || 0) - dt;
        if (e.aiTimer <= 0) {
          e.aiTimer = randRange(1.2, 2.2);
          e.strafeDir *= -1;
        }
        const perpX = (-dy / dist) * e.strafeDir;
        const perpY = (dx / dist) * e.strafeDir;
        const pull = dist > 230 ? 0.75 : dist < 120 ? -0.55 : 0.15;
        const mx = (dx / dist) * pull + perpX * 0.92;
        const my = (dy / dist) * pull + perpY * 0.92;
        const mLen = Math.hypot(mx, my) || 1;
        e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 7);
        e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 7);
        e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        if (e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.35);
          e.shootAnim = 0.24;
          const baseA = Math.atan2(dy, dx);
          for (const sgn of [-1, 1]) {
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(baseA + sgn * 0.28) * 245,
              vy: Math.sin(baseA + sgn * 0.28) * 245,
              r: 6.5,
              color: "#c77dff",
              curve: -sgn * 0.55,
              overRocks: true,
              life: 2.3,
            });
          }
          sfx.enemy("cave_bat", "attack");
        }
      } else if (e.kind === "stone_beetle") {
        // Каменный жук: копит разгон, таранит по прямой и при остановке разбрасывает 4 каменных осколка
        if (e.dashWindup > 0) {
          e.dashWindup -= dt;
          e.vx *= 0.8;
          e.vy *= 0.8;
          if (e.dashWindup <= 0) {
            e.dashTimer = 0.48;
            e.dashX = dx / dist;
            e.dashY = dy / dist;
            sfx.enemy("stone_beetle", "attack");
          }
        } else if (e.dashTimer > 0) {
          e.dashTimer -= dt;
          e.vx = e.dashX * e.speed * 2.85 * slowMult;
          e.vy = e.dashY * e.speed * 2.85 * slowMult;
          const hitAhead = this.isPointBlockedForEnemy(room, e.x + e.dashX * 22, e.y + e.dashY * 22, e.r, false);
          if (e.dashTimer <= 0 || hitAhead) {
            e.dashTimer = 0;
            e.shootTimer = randRange(1.6, 2.15);
            this.spawnParticles(e.x, e.y, "#adb5bd", 12, 130);
            this.spawnBossZone({
              x: e.x,
              y: e.y,
              r: 62,
              timer: 0.36,
              active: 0.2,
              color: "#d4a373",
              fromBoss: false,
              cause: "Раздавлен ударом Каменного жука",
            });
            if (hitAhead) {
              e.stunTimer = 0.72;
              this.shake(2.6, 0.12);
              this.addFloatText(e.x, e.y - 24, "ОГЛУШЁН!", "#ffd166");
            }
          }
        } else {
          e.vx += (smart.x * e.speed * slowMult - e.vx) * Math.min(1, dt * 6);
          e.vy += (smart.y * e.speed * slowMult - e.vy) * Math.min(1, dt * 6);
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          if (e.shootTimer <= 0 && dist < 320 && hasLineOfSight(room, e.x, e.y, target.x, target.y)) {
            e.dashWindup = 0.45;
            sfx.mobAbility("enemy_dash_windup", 0.78);
          }
        }
      } else if (e.kind === "spore_shroom") {
        // Споровик: выходит на видимость к игроку (обходя углы по полю путей!) и выпускает кольцо из 6 ядовитых спор
        const canShoot = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        const mvSpore = this.computeRangedMove(room, e, smart, dist, canShoot, {
          minDist: 175,
          maxDist: 300,
          strafe: 0.78,
          back: 0.75,
          chaseMult: 1.15,
        });
        e.vx += (mvSpore.x * e.speed * mvSpore.mult * slowMult - e.vx) * Math.min(1, dt * 5.8);
        e.vy += (mvSpore.y * e.speed * mvSpore.mult * slowMult - e.vy) * Math.min(1, dt * 5.8);
        if (canShoot) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.52);
        if (canShoot && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.25);
          e.shootAnim = 0.26;
          e.strafeDir *= -1;
          this.spawnBossZone({
            x: target.x + (target.vx || 0) * 0.26,
            y: target.y + (target.vy || 0) * 0.26,
            r: 66,
            timer: 0.56,
            active: 1.65,
            puddle: true,
            color: "#70e000",
            fromBoss: false,
            cause: "Отравлен облаком Споровика",
          });
          sfx.enemy("spore_shroom", "attack");
        }
      } else if (e.kind === "bone_archer") {
        // Костяной лучник: выходит на чистую линию огня, держит дистанцию и стреляет быстрой стрелой
        const canShoot = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 7);
        if (canShoot && e.shootTimer < 0.44) {
          e.vx *= Math.pow(0.05, dt);
          e.vy *= Math.pow(0.05, dt);
        } else {
          const mvBa = this.computeRangedMove(room, e, smart, dist, canShoot, {
            minDist: 205,
            maxDist: 345,
            strafe: 0.78,
            back: 0.78,
            chaseMult: 1.15,
          });
          e.vx += (mvBa.x * e.speed * mvBa.mult * slowMult - e.vx) * Math.min(1, dt * 6.5);
          e.vy += (mvBa.y * e.speed * mvBa.mult * slowMult - e.vy) * Math.min(1, dt * 6.5);
        }
        if (canShoot) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.55);
        if (canShoot && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.25);
          e.shootAnim = 0.26;
          e.strafeDir *= -1;
          const aimA = Math.atan2(target.y + (target.vy || 0) * 0.16 - e.y, target.x + (target.vx || 0) * 0.16 - e.x);
          this.enemyShots.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(aimA) * 345,
            vy: Math.sin(aimA) * 345,
            r: 6.5,
            color: "#e0fbfc",
            shape: "octa",
            bounces: 1,
            life: 2.5,
          });
          sfx.enemy("bone_archer", "attack");
        }
      } else if (e.kind === "crypt_wraith") {
        // Призрак склепа: летает, чередует фазу быстрого смещения и залп 2 самонаводящихся огоньков
        e.aiTimer = (e.aiTimer || 0) - dt;
        if (e.aiTimer <= 0) {
          e.aiMode = e.aiMode === "phase" ? "drift" : "phase";
          e.aiTimer = e.aiMode === "phase" ? 1.15 : 2.1;
          e.strafeDir *= -1;
          if (e.aiMode === "phase") sfx.enemy("crypt_wraith", "move");
        }
        const canShootW = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        const mult = e.aiMode === "phase" ? 1.48 : canShootW ? 0.78 : 1.1;
        const pullW = !canShootW ? 0.85 : dist > 220 ? 0.6 : -0.35;
        const mx = (dx / dist) * pullW - (dy / dist) * e.strafeDir * (canShootW ? 0.9 : 0.55);
        const my = (dy / dist) * pullW + (dx / dist) * e.strafeDir * (canShootW ? 0.9 : 0.55);
        const mLen = Math.hypot(mx, my) || 1;
        e.vx += ((mx / mLen) * e.speed * mult * slowMult - e.vx) * Math.min(1, dt * 6);
        e.vy += ((my / mLen) * e.speed * mult * slowMult - e.vy) * Math.min(1, dt * 6);
        if (canShootW) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootW && e.shootTimer <= 0) {
          e.shootTimer = randRange(2.1, 2.7);
          e.shootAnim = 0.25;
          const baseA = Math.atan2(dy, dx);
          for (const off of [-0.45, 0.45]) {
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(baseA + off) * 165,
              vy: Math.sin(baseA + off) * 165,
              r: 7,
              color: "#72efdd",
              homing: true,
              life: 2.3,
            });
          }
          sfx.enemy("crypt_wraith", "attack");
        }
      } else if (e.kind === "chrono_tick") {
        // Часовой клещ: ритмичные перебежки-тики и залп 2 бумеранг-шестерёнок
        e.aiTimer = (e.aiTimer || 0) - dt;
        if (e.aiTimer <= 0) {
          e.aiMode = e.aiMode === "tick" ? "pause" : "tick";
          e.aiTimer = e.aiMode === "tick" ? 0.62 : 0.42;
          if (e.aiMode === "tick") {
            e.strafeDir *= -1;
            sfx.enemy("chrono_tick", "move");
          }
        }
        if (e.aiMode === "pause") {
          e.vx *= Math.pow(0.05, dt);
          e.vy *= Math.pow(0.05, dt);
        } else {
          const strafeCt = smart.direct ? 0.8 : 0;
          const mx = smart.x * (smart.direct ? 0.6 : 1.0) - smart.y * e.strafeDir * strafeCt;
          const my = smart.y * (smart.direct ? 0.6 : 1.0) + smart.x * e.strafeDir * strafeCt;
          const mLen = Math.hypot(mx, my) || 1;
          e.vx += ((mx / mLen) * e.speed * 1.25 * slowMult - e.vx) * Math.min(1, dt * 10);
          e.vy += ((my / mLen) * e.speed * 1.25 * slowMult - e.vy) * Math.min(1, dt * 10);
        }
        const canShootT = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        if (!canShootT) {
          e.vx += (smart.x * e.speed * 1.1 * slowMult - e.vx) * Math.min(1, dt * 7);
          e.vy += (smart.y * e.speed * 1.1 * slowMult - e.vy) * Math.min(1, dt * 7);
          e.shootTimer = Math.max(e.shootTimer, 0.5);
        } else {
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        }
        if (canShootT && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.85, 2.45);
          e.shootAnim = 0.24;
          const baseA = Math.atan2(dy, dx);
          for (const off of [-0.26, 0.26]) {
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(baseA + off) * 265,
              vy: Math.sin(baseA + off) * 265,
              r: 7,
              color: "#ffd166",
              shape: "octa",
              boomAt: 0.56,
              life: 2.2,
            });
          }
          sfx.enemy("chrono_tick", "attack");
        }
      } else if (e.kind === "deep_leech") {
        // Глубинная пиявка: плавно извивается к герою и плюётся из пасти вперёд веером кислотных капель
        const slither = smart.direct ? Math.sin(nowSec * 3.4 + e.animOffset) * 0.28 : 0;
        const mx = smart.x - smart.y * slither;
        const my = smart.y + smart.x * slither;
        const mLen = Math.hypot(mx, my) || 1;
        const canSpit = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 7);
        const spitWind = canSpit && dist < 340 && e.shootTimer < 0.28;
        const spd = e.speed * (spitWind ? 0.35 : dist < 180 ? 1.2 : 1.0) * slowMult;
        e.vx += ((mx / mLen) * spd - e.vx) * Math.min(1, dt * 8);
        e.vy += ((my / mLen) * spd - e.vy) * Math.min(1, dt * 8);
        if (canSpit && dist < 360) {
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        } else {
          e.shootTimer = Math.max(e.shootTimer, 0.45);
        }
        if (canSpit && dist < 360 && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.65, 2.2);
          e.shootAnim = 0.26;
          const aimA = Math.atan2(dy, dx);
          const mouthDist = e.r + 9;
          const spread = [-0.28, 0, 0.28];
          for (let k = 0; k < spread.length; k++) {
            const off = spread[k];
            const shotA = aimA + off;
            const shotSpd = off === 0 ? 235 : 205;
            const sideShift = (k - 1) * 7;
            const perpX = -Math.sin(aimA) * sideShift;
            const perpY = Math.cos(aimA) * sideShift;
            this.enemyShots.push({
              x: e.x + Math.cos(aimA) * mouthDist + perpX,
              y: e.y + Math.sin(aimA) * mouthDist + perpY,
              vx: Math.cos(shotA) * shotSpd,
              vy: Math.sin(shotA) * shotSpd,
              r: off === 0 ? 5.8 : 4.8,
              color: "#80ed99",
              shape: "drop",
              poison: true,
              life: 1.9,
            });
          }
          this.spawnParticles(
            e.x + Math.cos(aimA) * mouthDist,
            e.y + Math.sin(aimA) * mouthDist,
            "#9ef01a",
            6,
            95,
          );
          sfx.enemy("deep_leech", "attack");
        }
      } else if (e.kind === "frost_wisp") {
        // Ледяной огонёк: летает по орбите и выпускает раскалывающийся в полёте ледяной осколок
        const canShootFw = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        const perpX = (-dy / dist) * e.strafeDir;
        const perpY = (dx / dist) * e.strafeDir;
        const pull = !canShootFw ? 0.85 : dist > 260 ? 0.55 : dist < 150 ? -0.55 : 0;
        const mx = (dx / dist) * pull + perpX * (canShootFw ? 0.9 : 0.55);
        const my = (dy / dist) * pull + perpY * (canShootFw ? 0.9 : 0.55);
        const mLen = Math.hypot(mx, my) || 1;
        e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 6);
        e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 6);
        if (canShootFw) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootFw && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.85, 2.4);
          e.shootAnim = 0.24;
          e.strafeDir *= -1;
          const aimA = Math.atan2(dy, dx);
          this.enemyShots.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(aimA) * 235,
            vy: Math.sin(aimA) * 235,
            r: 8.5,
            color: "#4cc9f0",
            shape: "octa",
            slow: true,
            splitAt: 0.62,
            splitCount: 4,
            splitSpeed: 225,
            splitColor: "#72efdd",
            splitShape: "octa",
            life: 2.2,
          });
          sfx.enemy("frost_wisp", "attack");
        }
      } else if (e.kind === "ice_golem") {
        // Ледяной голем: вблизи поднимает кулаки и обрушивает ледяной конус, издалека — пускает ледяной вал
        const canShootIg = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 12);
        if ((e.atkWindup || 0) > 0 || (e.atkStrike || 0) > 0) {
          e.vx *= Math.pow(0.01, dt);
          e.vy *= Math.pow(0.01, dt);
        } else {
          e.vx += (smart.x * e.speed * (canShootIg ? 1 : 1.15) * slowMult - e.vx) * Math.min(1, dt * 5.5);
          e.vy += (smart.y * e.speed * (canShootIg ? 1 : 1.15) * slowMult - e.vy) * Math.min(1, dt * 5.5);
        }
        if (canShootIg) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.52);
        if (canShootIg && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.25);
          e.shootAnim = 0.3;
          const aimA = Math.atan2(dy, dx);
          if (dist < 165) {
            this.spawnBossCone({
              x: e.x,
              y: e.y,
              r: 142,
              angle: aimA,
              arc: 1.35,
              timer: 0.46,
              active: 0.22,
              color: "#72efdd",
              owner: e,
              followOwner: true,
              fromBoss: false,
              cause: "Заморожен ударом Ледяного голема",
            });
          } else {
            this.spawnBossLineWave({
              x: e.x,
              y: e.y,
              angle: aimA,
              w: 74,
              len: 22,
              speed: 285,
              timer: 0.42,
              active: 1.3,
              color: "#72efdd",
              owner: e,
              fromBoss: false,
              cause: "Смят ледяным валом Голема",
            });
          }
          sfx.enemy("ice_golem", "attack");
        }
      } else if (e.kind === "glacier_turret") {
        // Ледяной шпиль (вышка): стреляет НАД камнями ледяными копьями с упреждением и морозным крестом
        e.vx = 0;
        e.vy = 0;
        e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        if (e.shootTimer <= 0) {
          e.shootAnim = 0.28;
          e.shotToggle = (e.shotToggle + 1) % 2;
          sfx.enemy("glacier_turret", "attack");
          if (e.shotToggle === 0) {
            e.shootTimer = 2.35;
            const aimA = Math.atan2(target.y - e.y, target.x - e.x);
            this.spawnBossBeam({
              x: e.x,
              y: e.y,
              angle: aimA,
              len: 1100,
              w: 18,
              timer: 0.6,
              active: 0.36,
              beamY: 1.55,
              trackPlayer: true,
              color: "#72efdd",
              owner: e,
              followOwner: true,
              fromBoss: false,
              cause: "Пробит лучом Ледяного шпиля",
            });
          } else {
            e.shootTimer = 1.55;
            this.spawnBossZone({
              x: target.x + (target.vx || 0) * 0.22,
              y: target.y + (target.vy || 0) * 0.22,
              r: 58,
              timer: 0.6,
              active: 0.24,
              color: "#4cc9f0",
              fromBoss: false,
              cause: "Пронзён шипом Ледяного шпиля",
            });
          }
        }
      } else if (e.kind === "snow_stalker") {
        // Снежный хищник: флангует цель и делает быстрый ледяной выпад с парой ледяных брызг
        if (e.dashWindup > 0) {
          e.dashWindup -= dt;
          e.vx *= 0.78;
          e.vy *= 0.78;
          if (e.dashWindup <= 0) {
            e.dashTimer = 0.34;
            const a = Math.atan2(dy, dx) + e.strafeDir * 0.18;
            e.dashX = Math.cos(a);
            e.dashY = Math.sin(a);
            e.strafeDir *= -1;
            sfx.enemy("snow_stalker", "attack");
            this.spawnBossZone({
              x: e.x,
              y: e.y,
              r: 44,
              timer: 0.15,
              active: 2.6,
              slowOnly: true,
              color: "#90e0ef",
              fromBoss: false,
            });
          }
        } else if (e.dashTimer > 0) {
          e.dashTimer -= dt;
          e.vx = e.dashX * e.speed * 2.5 * slowMult;
          e.vy = e.dashY * e.speed * 2.5 * slowMult;
        } else {
          const strafeSs = smart.direct ? 0.65 : 0;
          const mx = smart.x * (smart.direct ? 0.75 : 1.0) - smart.y * e.strafeDir * strafeSs;
          const my = smart.y * (smart.direct ? 0.75 : 1.0) + smart.x * e.strafeDir * strafeSs;
          const mLen = Math.hypot(mx, my) || 1;
          e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 8);
          e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 8);
          e.shootTimer -= dt * slowMult * (e.cdRate || 1);
          if (e.shootTimer <= 0 && dist < 275 && hasLineOfSight(room, e.x, e.y, target.x, target.y)) {
            e.dashWindup = 0.32;
            e.shootTimer = randRange(1.75, 2.3);
            sfx.mobAbility("enemy_dash_windup", 1.18);
          }
        }
      } else if (e.kind === "cinder_imp") {
        // Угольный бес: плавно парит на средней дистанции, облетает стены и мечет дуговые угли (поджигают)
        e.aiTimer = (e.aiTimer || 0) - dt;
        if (e.aiTimer <= 0) {
          e.aiTimer = randRange(1.5, 2.4);
          e.strafeDir *= -1;
        }
        const canShootCi = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        // Непрерывное приближение/отход без ступенчатых рывков на порогах 160 и 300 px
        const mvCi = this.computeRangedMove(room, e, smart, dist, canShootCi, {
          minDist: 175,
          maxDist: 270,
          strafe: 0.86,
          back: 0.52,
          chaseMult: 1.12,
        });
        let mx = mvCi.x;
        let my = mvCi.y;

        // Мягкое отталкивание от стен, чтобы бес не залипал и не дёргался спиной в стене
        const wallPad = 68;
        const leftD = e.x - (WALL_X + e.r);
        const rightD = CANVAS_W - WALL_X - e.r - e.x;
        const topD = e.y - (WALL_Y + e.r);
        const botD = CANVAS_H - WALL_Y - e.r - e.y;
        if (leftD < wallPad) mx += (1 - leftD / wallPad) * 1.15;
        if (rightD < wallPad) mx -= (1 - rightD / wallPad) * 1.15;
        if (topD < wallPad) my += (1 - topD / wallPad) * 1.15;
        if (botD < wallPad) my -= (1 - botD / wallPad) * 1.15;

        const mLen = Math.hypot(mx, my) || 1;
        e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 5.2);
        e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 5.2);
        if (canShootCi) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootCi && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.45, 1.9);
          e.shootAnim = 0.26;
          const baseA = Math.atan2(dy, dx);
          e.atkAngle = baseA;
          e.atkStrike = 0.24;
          const shotSpd = 285;
          const curveRate = e.strafeDir * 0.56;
          // Точный угол упреждения дуги: снаряд летит по дуге и гарантированно попадает в стоячую (AFK) цель!
          const chordArg = clamp((curveRate * dist) / (2 * shotSpd), -0.62, 0.62);
          const launchA = baseA - Math.asin(chordArg);
          this.enemyShots.push({
            x: e.x + Math.cos(baseA) * 14,
            y: e.y + Math.sin(baseA) * 14,
            vx: Math.cos(launchA) * shotSpd,
            vy: Math.sin(launchA) * shotSpd,
            r: 7.5,
            color: "#ff7b00",
            burn: true,
            curve: curveRate,
            life: 2.4,
          });
          sfx.enemy("cinder_imp", "attack");
        }
      } else if (e.kind === "slag_brute") {
        // Шлаковый громила: замахивается молотом (полная 3D-анимация) и бьёт конусом вблизи или огненной волной издалека
        const canShootSb = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 12);
        if ((e.atkWindup || 0) > 0 || (e.atkStrike || 0) > 0) {
          e.vx *= Math.pow(0.01, dt);
          e.vy *= Math.pow(0.01, dt);
        } else {
          e.vx += (smart.x * e.speed * (canShootSb ? 1 : 1.15) * slowMult - e.vx) * Math.min(1, dt * 5.5);
          e.vy += (smart.y * e.speed * (canShootSb ? 1 : 1.15) * slowMult - e.vy) * Math.min(1, dt * 5.5);
        }
        if (canShootSb) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.55);
        if (canShootSb && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.7, 2.2);
          e.shootAnim = 0.32;
          const aimA = Math.atan2(dy, dx);
          if (dist < 165) {
            this.spawnBossCone({
              x: e.x,
              y: e.y,
              r: 145,
              angle: aimA,
              arc: 1.4,
              timer: 0.44,
              active: 0.22,
              color: "#ff7b00",
              owner: e,
              followOwner: true,
              fromBoss: false,
              cause: "Сокрушён молотом Шлакового громилы",
            });
          } else {
            this.spawnBossLineWave({
              x: e.x,
              y: e.y,
              angle: aimA,
              w: 78,
              len: 24,
              speed: 310,
              timer: 0.42,
              active: 1.3,
              color: "#ff7b00",
              owner: e,
              fromBoss: false,
              cause: "Смят огненной волной Громилы",
            });
          }
          sfx.enemy("slag_brute", "attack");
        }
      } else if (e.kind === "magma_slime") {
        // Магмовый слизень: ползёт к герою, плюёт вязкими углями, а при смерти взрывается кольцом огня
        const canShootMs = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        const stride = 0.72 + Math.max(0, Math.sin(nowSec * 5.5 + e.animOffset)) * 0.52;
        e.vx += (smart.x * e.speed * stride * slowMult - e.vx) * Math.min(1, dt * 6);
        e.vy += (smart.y * e.speed * stride * slowMult - e.vy) * Math.min(1, dt * 6);
        if (canShootMs) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootMs && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.3);
          e.shootAnim = 0.24;
          const aimA = Math.atan2(dy, dx);
          this.enemyShots.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(aimA) * 210,
            vy: Math.sin(aimA) * 210,
            r: 8.5,
            color: "#ff595e",
            burn: true,
            life: 2.3,
          });
          sfx.enemy("magma_slime", "attack");
        }
      } else if (e.kind === "forge_brazier") {
        // Жаровня горна (вышка): стреляет НАД камнями вращающейся 6-лучевой огненной спиралью
        e.vx = 0;
        e.vy = 0;
        e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        if (e.shootTimer <= 0) {
          e.shootAnim = 0.28;
          e.shotToggle = (e.shotToggle + 1) % 2;
          if (e.shotToggle === 0) {
            e.shootTimer = 1.65;
            this.spawnBossZone({
              x: target.x + (target.vx || 0) * 0.22,
              y: target.y + (target.vy || 0) * 0.22,
              r: 58,
              timer: 0.6,
              active: 1.45,
              puddle: true,
              color: "#ff7b00",
              fromBoss: false,
              cause: "Обожжён лавой Жаровни горна",
            });
          } else {
            e.shootTimer = 2.55;
            const aimA = Math.atan2(dy, dx);
            for (const off of [0, Math.PI]) {
              this.spawnBossBeam({
                x: e.x,
                y: e.y,
                angle: aimA + off + 0.45,
                rotSpeed: 0.88,
                len: 1100,
                w: 18,
                timer: 0.6,
                active: 0.95,
                beamY: 1.25,
                color: "#ff7b00",
                owner: e,
                followOwner: true,
                fromBoss: false,
                cause: "Опалён огненным лучом Жаровни",
              });
            }
          }
          sfx.enemy("forge_brazier", "attack");
        }
      } else if (e.kind === "shadow_acolyte") {
        // Адепт теней: блинкается на фланг игрока и пускает 3 изогнутых теневых клинка
        if ((e.blinkCd || 0) > 0) e.blinkCd -= dt;
        if (dist < 155 && (e.blinkCd || 0) <= 0) {
          const spot = this.pickFreeRoomPoint(room, e.r, false, (px, py) => {
            const d = Math.hypot(px - target.x, py - target.y);
            return d >= 180 && d <= 310;
          });
          this.spawnParticles(e.x, e.y, "#c77dff", 10, 120);
          e.x = spot.x;
          e.y = spot.y;
          e.vx = 0;
          e.vy = 0;
          e.blinkCd = 3.8;
          e.shootTimer = Math.min(e.shootTimer, 0.42);
          this.spawnParticles(e.x, e.y, "#e0aaff", 12, 130);
          sfx.enemy("shadow_acolyte", "move");
        } else {
          const saLos = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
          const mvSa = this.computeRangedMove(room, e, smart, dist, saLos, {
            minDist: 170,
            maxDist: 270,
            strafe: 0.88,
            back: 0.45,
            chaseMult: 1.14,
          });
          e.vx += (mvSa.x * e.speed * mvSa.mult * slowMult - e.vx) * Math.min(1, dt * 6.5);
          e.vy += (mvSa.y * e.speed * mvSa.mult * slowMult - e.vy) * Math.min(1, dt * 6.5);
        }
        const canShootSa = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        if (canShootSa) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootSa && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.25);
          e.shootAnim = 0.26;
          e.strafeDir *= -1;
          const baseA = Math.atan2(dy, dx);
          for (const sgn of [-1, 0, 1]) {
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(baseA + sgn * 0.3) * 255,
              vy: Math.sin(baseA + sgn * 0.3) * 255,
              r: 7,
              color: "#c77dff",
              shape: "octa",
              curve: -sgn * 0.48,
              life: 2.4,
            });
          }
          sfx.enemy("shadow_acolyte", "attack");
        }
      } else if (e.kind === "bell_gargoyle") {
        // Соборная горгулья: летает, пикирует и испускает звуковой крест из 4 золотых сфер
        e.aiTimer = (e.aiTimer || 0) - dt;
        if (e.aiTimer <= 0) {
          e.aiTimer = randRange(1.5, 2.4);
          e.strafeDir *= -1;
        }
        const mx = (dx / dist) * 0.65 - (dy / dist) * e.strafeDir * 0.78;
        const my = (dy / dist) * 0.65 + (dx / dist) * e.strafeDir * 0.78;
        const mLen = Math.hypot(mx, my) || 1;
        const canShootBg = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 5.5);
        e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 5.5);
        if (canShootBg) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootBg && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.85, 2.4);
          e.shootAnim = 0.25;
          e.shotToggle = (e.shotToggle + 1) % 2;
          const off = e.shotToggle === 0 ? 0 : Math.PI / 4;
          for (let k = 0; k < 4; k++) {
            const a = off + (Math.PI * 2 * k) / 4;
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * 240,
              vy: Math.sin(a) * 240,
              r: 7.5,
              color: "#ffd166",
              life: 2.4,
            });
          }
          sfx.enemy("bell_gargoyle", "attack");
        }
      } else if (e.kind === "censer_monk") {
        // Монах с кадилом: медленно теснит игрока и выпускает 3 искры, зависающие и перенацеливающиеся
        const canShootCm = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        e.vx += (smart.x * e.speed * (canShootCm ? 1 : 1.15) * slowMult - e.vx) * Math.min(1, dt * 6);
        e.vy += (smart.y * e.speed * (canShootCm ? 1 : 1.15) * slowMult - e.vy) * Math.min(1, dt * 6);
        if (canShootCm) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.52);
        if (canShootCm && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.65, 2.15);
          e.shootAnim = 0.28;
          this.spawnBossZone({
            x: target.x,
            y: target.y,
            r: 52,
            timer: 0.58,
            active: 0.24,
            color: "#f5c451",
            fromBoss: false,
            cause: "Очищен пламенем Монаха с кадилом",
          });
          this.spawnBossZone({
            x: target.x + (target.vx || 0) * 0.4,
            y: target.y + (target.vy || 0) * 0.4,
            r: 52,
            timer: 0.82,
            active: 0.24,
            color: "#ffd166",
            fromBoss: false,
            cause: "Очищен пламенем Монаха с кадилом",
          });
          sfx.enemy("censer_monk", "attack");
        }
      } else if (e.kind === "stained_idol") {
        // Витражный идол (вышка): стреляет НАД камнями 5-лучевым разноцветным витражным веером
        e.vx = 0;
        e.vy = 0;
        e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        if (e.shootTimer <= 0) {
          e.shootAnim = 0.28;
          const canWaveIdol = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 12);
          e.shotToggle = (e.shotToggle + 1) % 2;
          if (e.shotToggle === 0 || !canWaveIdol) {
            e.shootTimer = 2.35;
            this.spawnBossBeam({
              x: e.x,
              y: e.y,
              angle: Math.atan2(dy, dx),
              len: 1100,
              w: 20,
              timer: 0.6,
              active: 0.38,
              beamY: 1.5,
              trackPlayer: true,
              color: "#ffd166",
              owner: e,
              followOwner: true,
              fromBoss: false,
              cause: "Ослеплён лучом Витражного идола",
            });
          } else {
            e.shootTimer = 1.65;
            this.spawnBossLineWave({
              x: e.x,
              y: e.y,
              angle: Math.atan2(dy, dx),
              w: 84,
              len: 22,
              speed: 310,
              timer: 0.42,
              active: 1.5,
              color: "#c77dff",
              owner: e,
              fromBoss: false,
              cause: "Поражён витражной волной идола",
            });
          }
          sfx.enemy("stained_idol", "attack");
        }
      } else if (e.kind === "void_eye") {
        // Око пустоты: парит на дистанции и выпускает 3 ускоряющихся разряда Бездны
        const canShootVe = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        const pull = !canShootVe ? 0.85 : dist > 280 ? 0.6 : dist < 175 ? -0.65 : 0;
        const mx = (dx / dist) * pull - (dy / dist) * e.strafeDir * (canShootVe ? 0.8 : 0.55);
        const my = (dy / dist) * pull + (dx / dist) * e.strafeDir * (canShootVe ? 0.8 : 0.55);
        const mLen = Math.hypot(mx, my) || 1;
        e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 6);
        e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 6);
        if (canShootVe) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.5);
        if (canShootVe && e.shootTimer <= 0) {
          e.shootTimer = randRange(1.75, 2.3);
          e.shootAnim = 0.25;
          e.strafeDir *= -1;
          const baseA = Math.atan2(dy, dx);
          for (const off of [-0.22, 0, 0.22]) {
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(baseA + off) * 140,
              vy: Math.sin(baseA + off) * 140,
              r: 7.5,
              color: "#ff4d6d",
              accel: 1.45,
              life: 2.4,
            });
          }
          sfx.enemy("void_eye", "attack");
        }
      } else if (e.kind === "rift_hound") {
        // Гончая разлома: делает короткий блинк вперёд через разлом и стремительно атакует
        if ((e.blinkCd || 0) > 0) e.blinkCd -= dt;
        if (dist > 140 && dist < 310 && (e.blinkCd || 0) <= 0) {
          const step = Math.min(115, dist * 0.55);
          const nx = clamp(e.x + (dx / dist) * step, WALL_X + e.r + 6, CANVAS_W - WALL_X - e.r - 6);
          const ny = clamp(e.y + (dy / dist) * step, WALL_Y + e.r + 6, CANVAS_H - WALL_Y - e.r - 6);
          if (
            !this.isPointBlockedForEnemy(room, nx, ny, e.r, false) &&
            isTileReachableForGround(room, nx, ny)
          ) {
            this.spawnParticles(e.x, e.y, "#c77dff", 10, 120);
            e.x = nx;
            e.y = ny;
            e.blinkCd = 3.2;
            e.dashTimer = 0.28;
            e.shootAnim = 0.26;
            this.spawnParticles(e.x, e.y, "#e0aaff", 12, 140);
            sfx.enemy("rift_hound", "attack");
          }
        }
        const flank = smart.direct ? Math.sin(nowSec * 5 + e.animOffset) * 0.28 : 0;
        const mx = smart.x - smart.y * flank;
        const my = smart.y + smart.x * flank;
        const mLen = Math.hypot(mx, my) || 1;
        e.vx += ((mx / mLen) * e.speed * slowMult - e.vx) * Math.min(1, dt * 9);
        e.vy += ((my / mLen) * e.speed * slowMult - e.vy) * Math.min(1, dt * 9);
      } else if (e.kind === "abyss_weaver") {
        // Ткач бездны: кружит вокруг героя, выпускает 2 самонаводящиеся сферы и взрывается кольцом при гибели
        const canShootAw = hasShotLineOfSight(room, e.x, e.y, target.x, target.y, 8);
        const mvAw = this.computeRangedMove(room, e, smart, dist, canShootAw, {
          minDist: 165,
          maxDist: 260,
          strafe: 0.88,
          back: 0.48,
          chaseMult: 1.14,
        });
        e.vx += (mvAw.x * e.speed * mvAw.mult * slowMult - e.vx) * Math.min(1, dt * 6);
        e.vy += (mvAw.y * e.speed * mvAw.mult * slowMult - e.vy) * Math.min(1, dt * 6);
        if (canShootAw) e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        else e.shootTimer = Math.max(e.shootTimer, 0.52);
        if (canShootAw && e.shootTimer <= 0) {
          e.shootTimer = randRange(2.0, 2.6);
          e.shootAnim = 0.25;
          e.strafeDir *= -1;
          const baseA = Math.atan2(dy, dx);
          for (const off of [-0.55, 0.55]) {
            this.enemyShots.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(baseA + off) * 170,
              vy: Math.sin(baseA + off) * 170,
              r: 7.5,
              color: "#c77dff",
              homing: true,
              life: 2.3,
            });
          }
          sfx.enemy("abyss_weaver", "attack");
        }
      } else if (e.kind === "void_obelisk") {
        // Монолит бездны (вышка): стреляет НАД камнями рикошетящими фиолетовыми призмами
        e.vx = 0;
        e.vy = 0;
        e.shootTimer -= dt * slowMult * (e.cdRate || 1);
        if (e.shootTimer <= 0) {
          e.shootTimer = 2.35;
          e.shootAnim = 0.28;
          this.spawnBossPull({
            x: e.x,
            y: e.y,
            r: 180,
            force: 120,
            active: 0.65,
            color: "#c77dff",
            owner: e,
            followOwner: true,
          });
          this.spawnBossZone({
            x: target.x + (target.vx || 0) * 0.2,
            y: target.y + (target.vy || 0) * 0.2,
            r: 58,
            timer: 0.62,
            active: 0.24,
            color: "#c77dff",
            fromBoss: false,
            cause: "Смят разломом Монолита бездны",
          });
          sfx.enemy("void_obelisk", "attack");
        }
      }

      if (!e.isBoss && !e.isFinalBoss && e.kind !== "hopper" && (e.jumpHeight > 0 || e.jumpVel !== 0)) {
        const airDt = dt * slowMult;
        e._airSlowScaled = true;
        e.jumpHeight += e.jumpVel * airDt;
        e.jumpVel -= 780 * airDt;
        if (e.jumpHeight <= 0) {
          e.jumpHeight = 0;
          e.jumpVel = 0;
          e._airSlowScaled = false;
          pushOutOfObstacles(e, room);
        }
      }

      let moveDt = e._airSlowScaled ? dt * slowMult : dt;
      if (!e.isBoss && !e.isFinalBoss) {
        if ((e.rallyTimer || 0) > 0) {
          e.rallyTimer = Math.max(0, e.rallyTimer - dt);
          moveDt *= 1.18;
        }
        if (e.champion) {
          this.updateChampionBehavior(e, dt, room, target, dx, dy, dist, slowMult, nowSec);
        }
      }

      if (e.bossStyle !== "ancient" && !e.immobile) {
        // Универсальная анти-застревательная страховка для ВСЕХ подвижных обычных мобов:
        // если моб не в атаке/паузе и почти не сдвинулся за 0.42с — выводим его из угла/кармана!
        const checkStuck =
          !e.isBoss &&
          !e.isFinalBoss &&
          e.kind !== "hopper" &&
          (e.jumpHeight || 0) <= 2 &&
          (e.atkWindup || 0) <= 0 &&
          (e.atkStrike || 0) <= 0 &&
          (e.dashWindup || 0) <= 0 &&
          (e.dashTimer || 0) <= 0 &&
          (e.stunTimer || 0) <= 0 &&
          (e.freezeTimer || 0) <= 0 &&
          !(e.kind === "chrono_tick" && e.aiMode === "pause") &&
          !(e.kind === "spitter" && e.shootTimer < 0.36 && dist < 440) &&
          !(e.kind === "bone_archer" && e.shootTimer < 0.46) &&
          dist > e.r + target.r + 14;

        if ((e._unstuckTimer || 0) > 0) {
          e._unstuckTimer = Math.max(0, e._unstuckTimer - dt);
          if (checkStuck) {
            const uSpd = e.speed * 1.12 * slowMult;
            e.vx += ((e._unstuckX || smart.x) * uSpd - e.vx) * Math.min(1, dt * 10);
            e.vy += ((e._unstuckY || smart.y) * uSpd - e.vy) * Math.min(1, dt * 10);
          }
        }

        const preMoveX = e.x;
        const preMoveY = e.y;
        this.moveEntityWithObstacles(
          e,
          moveDt,
          e.flying || (e.jumpHeight && e.jumpHeight > 5),
          room,
          !e.isBoss,
        );
        if (!e.flying && (!e.jumpHeight || e.jumpHeight <= 0)) {
          pushOutOfObstacles(e, room);
        }

        if (checkStuck) {
          if (e._stuckRefX === undefined) {
            e._stuckRefX = preMoveX;
            e._stuckRefY = preMoveY;
            e._stuckCheckT = 0;
          }
          e._stuckCheckT = (e._stuckCheckT || 0) + dt;
          if (e._stuckCheckT >= 0.42) {
            const moved = Math.hypot(e.x - e._stuckRefX, e.y - e._stuckRefY);
            e._stuckRefX = e.x;
            e._stuckRefY = e.y;
            e._stuckCheckT = 0;
            if (moved < 11) {
              e.strafeDir = -(e.strafeDir || 1);
              e.roamX = null;
              e.roamY = null;
              e.patrolDx = 0;
              e.patrolDy = 0;
              const perpA = [-smart.y * e.strafeDir, smart.x * e.strafeDir];
              const perpB = [smart.y * e.strafeDir, -smart.x * e.strafeDir];
              const cands = [
                [smart.x, smart.y],
                [smart.x * 0.7 + perpA[0] * 0.7, smart.y * 0.7 + perpA[1] * 0.7],
                perpA,
                perpB,
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
              ];
              let pickX = smart.x;
              let pickY = smart.y;
              for (const [cx, cy] of cands) {
                const cl = Math.hypot(cx, cy) || 1;
                const nx = cx / cl;
                const ny = cy / cl;
                if (
                  !this.isPointBlockedForEnemy(room, e.x + nx * 28, e.y + ny * 28, e.r, e.flying) &&
                  !this.isPointBlockedForEnemy(room, e.x + nx * 50, e.y + ny * 50, e.r, e.flying)
                ) {
                  pickX = nx;
                  pickY = ny;
                  break;
                }
              }
              e._unstuckX = pickX;
              e._unstuckY = pickY;
              e._unstuckTimer = 0.6;
            }
          }
        } else {
          e._stuckRefX = e.x;
          e._stuckRefY = e.y;
          e._stuckCheckT = 0;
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
          const overlap = minDist - dist;
          const nx = dx / dist;
          const ny = dy / dist;
          if (a.noContactDmg) {
            // Конструкты (ледяные столбы, яйца, пилоны) твёрдо отталкивают игрока без урона
            pl.x = clamp(pl.x - nx * overlap, WALL_X + pl.r, CANVAS_W - WALL_X - pl.r);
            pl.y = clamp(pl.y - ny * overlap, WALL_Y + pl.r, CANVAS_H - WALL_Y - pl.r);
            if (!pl.flying) pushOutOfObstacles(pl, room);
            continue;
          }
          const wasInvuln = (pl.invuln || 0) > 0;
          if (this.roomGraceTimer <= 0 && (a.stunTimer || 0) <= 0) {
            const contactDmg =
              a.isBoss && this.activePacts && this.activePacts.has("titan") ? 2 : 1;
            if (pl.slot === 0)
              this.hurtPlayer(contactDmg, `Повержен врагом: ${a.name || a.kind}`);
            else this.hurtRemotePlayer(pl, contactDmg);
          }
          // Запрещаем толкать телом ЛЮБЫХ мобов и башни:
          // башни всегда твёрдо выталкивают игрока; подвижных мобов игрок не сдвигает (при получении удара мягко отскакивает сам, а в окне неуязвимости не застревает в углу)
          if (a.immobile) {
            pl.x = clamp(pl.x - nx * overlap, WALL_X + pl.r, CANVAS_W - WALL_X - pl.r);
            pl.y = clamp(pl.y - ny * overlap, WALL_Y + pl.r, CANVAS_H - WALL_Y - pl.r);
            if (!pl.flying) pushOutOfObstacles(pl, room);
          } else if (!wasInvuln) {
            pl.x = clamp(pl.x - nx * overlap * 0.72, WALL_X + pl.r, CANVAS_W - WALL_X - pl.r);
            pl.y = clamp(pl.y - ny * overlap * 0.72, WALL_Y + pl.r, CANVAS_H - WALL_Y - pl.r);
            if (!pl.flying) pushOutOfObstacles(pl, room);
          }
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
    const a = opts.active ?? (opts.puddle ? 1.55 : opts.slowOnly || opts.hasteOnly ? 2.4 : 0.28);
    if (opts.owner && t >= 0.25 && t <= 1.25 && !opts.slowOnly && !opts.hasteOnly) {
      const wDur = Math.min(0.65, t);
      opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, wDur);
      opts.owner.atkMaxWindup = Math.max(0.15, wDur);
      opts.owner.atkKind = "cast";
    }
    if (t >= 0.35 && !opts.slowOnly && !opts.hasteOnly) sfx.boss(opts.owner || "tier_0", "zone_warn");
    this.hazards.push({
      kind: "zone",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x,
      y,
      r: opts.r || 50,
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      puddle: !!opts.puddle,
      slowOnly: !!opts.slowOnly,
      hasteOnly: !!opts.hasteOnly,
      style: opts.style || null,
      color: opts.color || "#ff4d6d",
      burstCount: opts.burstCount || 0,
      burstSpeed: opts.burstSpeed || 240,
      burstOffset: opts.burstOffset || 0,
      cause: opts.cause || "Попал в атаку босса",
      fromBoss: opts.fromBoss !== false,
    });
  }

  spawnBossCone(opts) {
    const t = opts.timer ?? 0.62;
    const a = opts.active ?? 0.22;
    if (opts.owner) {
      opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, t);
      opts.owner.atkMaxWindup = Math.max(0.12, t);
      opts.owner.atkAngle = opts.angle || 0;
      opts.owner.atkKind = "cone";
      opts.owner.slamWindup = Math.max(opts.owner.slamWindup || 0, t);
    }
    if (t > 0.15) sfx.boss(opts.owner || "tier_5", "zone_warn");
    this.hazards.push({
      kind: "cone",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x: opts.x,
      y: opts.y,
      r: opts.r || 155,
      angle: opts.angle || 0,
      arc: opts.arc || 1.3,
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      color: opts.color || "#ff9f1c",
      followOwner: !!opts.followOwner,
      owner: opts.owner || null,
      cause: opts.cause || "Попал под размах босса",
      fromBoss: opts.fromBoss !== false,
    });
  }

  spawnBossDonut(opts) {
    const t = opts.timer ?? 0.82;
    const a = opts.active ?? 0.26;
    if (opts.owner && t <= 0.95) {
      opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, t);
      opts.owner.atkMaxWindup = Math.max(0.15, t);
      opts.owner.atkKind = "slam";
      opts.owner.slamWindup = Math.max(opts.owner.slamWindup || 0, t);
    }
    if (t > 0.15) sfx.boss(opts.owner || "tier_2", "zone_warn");
    this.hazards.push({
      kind: "donut",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x: opts.x,
      y: opts.y,
      innerR: opts.innerR || 82,
      r: opts.r || 225,
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      color: opts.color || "#72efdd",
      followOwner: !!opts.followOwner,
      owner: opts.owner || null,
      cause: opts.cause || "Накрыт ударным кольцом босса",
      fromBoss: opts.fromBoss !== false,
    });
  }

  spawnBossSafeNova(opts) {
    const t = opts.timer ?? 1.28;
    const a = opts.active ?? 0.24;
    if (opts.owner) {
      opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, Math.min(1.15, t));
      opts.owner.atkMaxWindup = Math.max(0.25, Math.min(1.15, t));
      opts.owner.atkKind = "nova";
    }
    sfx.boss(opts.owner || "final_delirium", "beam_warn");
    this.hazards.push({
      kind: "safe_nova",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x: CANVAS_W / 2,
      y: CANVAS_H / 2,
      r: 520,
      safes: opts.safes || [],
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      color: opts.color || "#c77dff",
      cause: opts.cause || "Стёрт волной Архива Безумия",
      fromBoss: true,
    });
  }

  spawnBossLineWave(opts) {
    const t = opts.timer ?? 0.44;
    const a = opts.active ?? 1.75;
    if (opts.owner) {
      const fromOwner =
        Math.hypot((opts.x ?? opts.owner.x) - opts.owner.x, (opts.y ?? opts.owner.y) - opts.owner.y) < 75;
      opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, t);
      opts.owner.atkMaxWindup = Math.max(0.12, t);
      if (fromOwner && !opts.noFaceLock) {
        opts.owner.atkAngle = opts.angle || 0;
      }
      opts.owner.atkKind = "wave";
      opts.owner.slamWindup = Math.max(opts.owner.slamWindup || 0, t);
    }
    if (t > 0.12) sfx.boss(opts.owner || "tier_5", "zone_warn");
    this.hazards.push({
      kind: "line_wave",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x: opts.x,
      y: opts.y,
      angle: opts.angle || 0,
      w: opts.w || 92,
      len: opts.len || 26,
      speed: opts.speed || 365,
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      dropPuddle: !!opts.dropPuddle,
      color: opts.color || "#ff7b00",
      owner: opts.owner || null,
      cause: opts.cause || "Сметён ударной волной босса",
      fromBoss: opts.fromBoss !== false,
    });
  }

  spawnBossOrbHazard(opts) {
    const t = opts.timer ?? 0.34;
    const a = opts.active ?? 4.2;
    if (opts.owner) {
      opts.owner.shootAnim = Math.max(opts.owner.shootAnim || 0, 0.28);
      if (t >= 0.22 && (opts.owner.atkWindup || 0) <= 0.05) {
        opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, Math.min(0.42, t));
        opts.owner.atkMaxWindup = Math.max(0.15, Math.min(0.42, t));
        opts.owner.atkKind = "cast";
      }
    }
    this.hazards.push({
      kind: "orb_hazard",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x: clamp(opts.x, WALL_X + 26, CANVAS_W - WALL_X - 26),
      y: clamp(opts.y, WALL_Y + 26, CANVAS_H - WALL_Y - 26),
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      r: opts.r || 24,
      speed: opts.speed || 260,
      angle: opts.angle || 0,
      rotSpeed: opts.rotSpeed ?? 9.0,
      bounces: opts.bounces || 0,
      boomAt: opts.boomAt || 0,
      homing: !!opts.homing,
      explodeOnEnd: !!opts.explodeOnEnd,
      explodeR: opts.explodeR || 78,
      style: opts.style || "saw",
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      color: opts.color || "#f5c451",
      owner: opts.owner || null,
      cause: opts.cause || "Сбит снарядом босса",
      fromBoss: opts.fromBoss !== false,
    });
  }

  spawnBossConstruct(room, owner, kind, x, y, opts = {}) {
    const cx = clamp(x, WALL_X + 42, CANVAS_W - WALL_X - 42);
    const cy = clamp(y, WALL_Y + 42, CANVAS_H - WALL_Y - 42);
    const hp = Math.max(1, Math.round(opts.hp || 32));
    const node = {
      id: `bc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      name: opts.name || "Конструкт",
      x: cx,
      y: cy,
      vx: 0,
      vy: 0,
      r: opts.r || 20,
      hp,
      maxHp: hp,
      speed: 0,
      souls: 0,
      immobile: true,
      flying: false,
      hitFlash: 0,
      slowTimer: 0,
      poisonTimer: 0,
      burnTimer: 0,
      jumpHeight: 0,
      jumpVel: 0,
      shootTimer: opts.shootTimer ?? 1.1,
      animOffset: Math.random() * 6.28,
      _isBossConstruct: true,
      ownerBoss: owner || null,
      shieldsBoss: !!opts.shieldsBoss,
      noContactDmg: opts.noContactDmg !== false,
      nodeTimer: opts.duration ?? 7.0,
      nodeMaxTimer: opts.duration ?? 7.0,
      nodeColor: opts.color || "#72efdd",
    };
    room.enemies.push(node);
    this.spawnParticles(cx, cy, node.nodeColor, 12, 120);
    return node;
  }

  spawnBossBeam(opts) {
    const t = opts.timer ?? 0.62;
    const a = opts.active ?? 0.9;
    if (opts.owner && t > 0.1) {
      const wDur = Math.min(0.85, t);
      const nearOwner =
        !!opts.followOwner ||
        Math.hypot((opts.x ?? opts.owner.x) - opts.owner.x, (opts.y ?? opts.owner.y) - opts.owner.y) < 55;
      opts.owner.atkWindup = Math.max(opts.owner.atkWindup || 0, wDur);
      opts.owner.atkMaxWindup = Math.max(0.15, wDur);
      if (nearOwner && !opts.noFaceLock) opts.owner.atkAngle = opts.angle || 0;
      opts.owner.atkKind = "beam";
    }
    if (t > 0.15) sfx.boss(opts.owner || "tier_6", "beam_warn");
    this.hazards.push({
      kind: "beam",
      bossKey: opts.owner ? _getBossKey(opts.owner) : null,
      x: opts.x,
      y: opts.y,
      angle: opts.angle || 0,
      rotSpeed: opts.rotSpeed || 0,
      len: opts.len || 1100,
      w: opts.w || 22,
      timer: t,
      maxTimer: t,
      active: a,
      maxActive: a,
      color: opts.color || "#ff4d6d",
      followOwner: !!opts.followOwner,
      noFaceLock: !!opts.noFaceLock,
      ground: !!opts.ground,
      blockedByIce: !!opts.blockedByIce,
      trackPlayer: !!opts.trackPlayer,
      beamY: opts.beamY || (opts.ground ? 0.16 : 0.92),
      owner: opts.owner || null,
      cause: opts.cause || "Испепелён лучом босса",
      fromBoss: opts.fromBoss !== false,
    });
  }

  spawnBossPull(opts) {
    if (opts.owner) {
      opts.owner.shootAnim = Math.max(opts.owner.shootAnim || 0, 0.34);
    }
    sfx.boss(opts.owner || "tier_7", "pull");
    this.hazards.push({
      kind: "pull",
      x: opts.x,
      y: opts.y,
      r: opts.r || 240,
      force: opts.force ?? 170,
      active: opts.active || 1.4,
      maxActive: opts.active || 1.4,
      color: opts.color || "#c77dff",
      followOwner: !!opts.followOwner,
      owner: opts.owner || null,
    });
  }

  triggerBossPhase2(b, ringColor = "#ff4d6d") {
    const p2Thresh =
      this.activePacts && this.activePacts.has("titan") ? 0.7 : 0.55;
    if (b.phase2 || b.hp > b.maxHp * p2Thresh) return;
    b.phase2 = true;
    b.phase2Anim = 0.85;
    b.speed *= 1.18;
    b.phaseTimer = Math.min(b.phaseTimer || 0.5, 0.45);
    this.shake(6.5, 0.28);
    sfx.boss(b, "phase2");
    this.shockwaves.push({
      x: b.x,
      y: b.y,
      r: 16,
      maxR: 250,
      color: ringColor,
      life: 0.42,
      maxLife: 0.42,
    });
    this.spawnParticles(b.x, b.y, ringColor, 32, 220);
    this.addFloatText(b.x, b.y - b.r - 12, "ФАЗА II: ЯРОСТЬ!", ringColor);
    this.spawnBossPull({
      x: b.x,
      y: b.y,
      r: 260,
      force: -275,
      active: 0.42,
      color: ringColor,
      followOwner: true,
      owner: b,
    });
  }

  tickBossActiveAction(b, dt, p, room, slowMult) {
    if (!b.actType) return false;
    b.actTimer -= dt;
    const d = b.actData || {};

    if (b.actType === "lunge_cone") {
      // Резкий выпад к цели -> мгновенный конусный размах (никогда не бьёт в пустоту издалека!)
      const toP = Math.atan2(p.y - b.y, p.x - b.x);
      const distP = Math.hypot(p.x - b.x, p.y - b.y);
      if (b.actStep === 0) {
        const spd = (d.spd || 465) * slowMult;
        b.vx = Math.cos(toP) * spd;
        b.vy = Math.sin(toP) * spd;
        b.atkAngle = toP;
        if (Math.random() < dt * 18) this.spawnParticles(b.x, b.y, d.color || "#ff9f1c", 1, 80);
        if (b.actTimer <= 0 || distP < (d.stopDist || 112)) {
          b.actStep = 1;
          b.actTimer = (d.warn || 0.42) + 0.14;
          b.vx *= 0.2;
          b.vy *= 0.2;
          this.spawnBossCone({
            x: b.x,
            y: b.y,
            r: d.coneR || 170,
            angle: toP,
            arc: d.arc || 1.45,
            timer: d.warn || 0.42,
            active: 0.22,
            color: d.color || "#ff9f1c",
            followOwner: true,
            owner: b,
            cause: d.cause || "Рассечён выпадом босса",
          });
          if (d.followDonut) {
            this.spawnBossDonut({
              x: b.x,
              y: b.y,
              innerR: 88,
              r: 245,
              timer: (d.warn || 0.42) + 0.46,
              active: 0.26,
              color: d.donutColor || d.color || "#ffccd5",
              followOwner: true,
              owner: b,
              cause: d.cause || "Накрыт обратной волной босса",
            });
            b.actTimer += 0.32;
          }
        }
      } else {
        b.vx *= 0.78;
        b.vy *= 0.78;
        if (b.actTimer <= 0) {
          if ((d.strikesLeft || 0) > 0) {
            d.strikesLeft--;
            b.actStep = 0;
            b.actTimer = 0.34;
          } else {
            b.actType = null;
          }
        }
      }
      return true;
    }

    if (b.actType === "burrow") {
      // Обсидиановый Бурильщик: подкоп -> выныривание -> 2 катящихся обсидиановых валуна (и повторный подкоп в Фазе II!)
      if (b.actStep === 0) {
        b.burrowed = Math.max(0.05, b.actTimer);
        const dx = p.x - b.x,
          dy = p.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const spd = (b.phase2 ? 320 : 265) * slowMult;
        b.vx = (dx / dist) * spd;
        b.vy = (dy / dist) * spd;
        if (Math.random() < dt * 20) {
          this.spawnParticles(b.x, b.y, "#a68a64", 2, 75);
        }
        if (b.actTimer <= 0) {
          b.actStep = 1;
          b.actTimer = 0.46;
          b.burrowed = 0.46;
          b.vx = 0;
          b.vy = 0;
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 84,
            timer: 0.44,
            active: 0.24,
            color: "#ff7b00",
            owner: b,
            cause: "Протаранен буром из-под земли",
          });
        }
      } else {
        b.burrowed = Math.max(0.05, b.actTimer);
        b.vx = 0;
        b.vy = 0;
        if (b.actTimer <= 0) {
          b.burrowed = 0;
          pushOutOfObstacles(b, room);
          this.shake(5.5, 0.22);
          sfx.boss(b, "burrow_out");
          const baseA = Math.atan2(p.y - b.y, p.x - b.x);
          for (const off of [-0.55, 0.55]) {
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + off) * 310,
              vy: Math.sin(baseA + off) * 310,
              r: 22,
              bounces: 1,
              active: 2.8,
              style: "boulder",
              color: "#f4a261",
              owner: b,
              cause: "Раздавлен валуном Бурильщика",
            });
          }
          if ((d.popsLeft || 0) > 0) {
            d.popsLeft--;
            b.actStep = 0;
            b.actTimer = 0.85;
            b.burrowed = 0.85;
            sfx.boss(b, "burrow_in");
          } else {
            b.actType = null;
          }
        }
      }
      return true;
    }

    if (b.actType === "drill_ram") {
      // Таран с рикошетом и оглушением о стену/камень (быстрее и опаснее!)
      if (b.actStep === 0) {
        b.vx *= 0.78;
        b.vy *= 0.78;
        b.atkAngle = Math.atan2(p.y - b.y, p.x - b.x);
        if (b.actTimer <= 0) {
          const toP = Math.atan2(p.y + (p.vy || 0) * 0.16 - b.y, p.x + (p.vx || 0) * 0.16 - b.x);
          d.dx = Math.cos(toP);
          d.dy = Math.sin(toP);
          b.atkAngle = toP;
          b.actStep = 1;
          b.actTimer = 1.65;
          sfx.boss(b, "drill_drift");
        }
      } else {
        b.vx = d.dx * (d.spd || 455) * slowMult;
        b.vy = d.dy * (d.spd || 455) * slowMult;
        b.atkAngle = Math.atan2(d.dy, d.dx);
        if (Math.random() < dt * 24) {
          this.spawnParticles(b.x, b.y, "#ff9f1c", 1, 95);
        }
        let crashed = false;
        const hitLeft = b.x <= WALL_X + b.r + 6;
        const hitRight = b.x >= CANVAS_W - WALL_X - b.r - 6;
        const hitTop = b.y <= WALL_Y + b.r + 6;
        const hitBot = b.y >= CANVAS_H - WALL_Y - b.r - 6;
        const hitX = hitLeft || hitRight;
        const hitY = hitTop || hitBot;
        if (hitX || hitY) {
          if (d.bouncesLeft > 0) {
            d.bouncesLeft--;
            // Отводим бурильщика от стены на 14px и не даём направлению смотреть обратно в ту же стену
            if (hitLeft) b.x = WALL_X + b.r + 16;
            if (hitRight) b.x = CANVAS_W - WALL_X - b.r - 16;
            if (hitTop) b.y = WALL_Y + b.r + 16;
            if (hitBot) b.y = CANVAS_H - WALL_Y - b.r - 16;
            let aim = Math.atan2(p.y - b.y, p.x - b.x);
            let ndx = Math.cos(aim);
            let ndy = Math.sin(aim);
            if (hitLeft && ndx < 0.25) ndx = 0.45;
            if (hitRight && ndx > -0.25) ndx = -0.45;
            if (hitTop && ndy < 0.25) ndy = 0.45;
            if (hitBot && ndy > -0.25) ndy = -0.45;
            const nLen = Math.hypot(ndx, ndy) || 1;
            d.dx = ndx / nLen;
            d.dy = ndy / nLen;
            b.atkAngle = Math.atan2(d.dy, d.dx);
            this.spawnParticles(b.x, b.y, "#ff9f1c", 12, 150);
            sfx.boss(b, "drill_bounce");
            this.shake(4.2, 0.14);
          } else {
            crashed = true;
          }
        } else if (room && room.obstacles) {
          for (let oi = room.obstacles.length - 1; oi >= 0; oi--) {
            const o = room.obstacles[oi];
            if (o && o.kind === "rock" && circleRectCollide(b.x + d.dx * 16, b.y + d.dy * 16, b.r + 4, o.x, o.y, o.w, o.h)) {
              room.obstacles.splice(oi, 1);
              this.spawnParticles(o.x + o.w / 2, o.y + o.h / 2, "#d4a373", 14, 150);
              crashed = true;
              break;
            }
          }
        }
        if (crashed) {
          b.actType = null;
          b.vx = 0;
          b.vy = 0;
          b.stunTimer = 0.95;
          this.shake(6.2, 0.22);
          sfx.bombExplode();
          this.spawnParticles(b.x, b.y, "#ffd166", 20, 180);
          this.addFloatText(b.x, b.y - b.r - 14, "БУР ЗАКЛИНИЛО!", "#ffd166");
          return true;
        }
        if (b.actTimer <= 0) {
          b.actType = null;
          b.vx *= 0.25;
          b.vy *= 0.25;
        }
      }
      return true;
    }

    if (b.actType === "hammer_combo") {
      // Кузнец Шлака: 2 наступающих выпада молотом + сокрушительный удар с волной -> короткое окно оглушения!
      const toP = Math.atan2(p.y - b.y, p.x - b.x);
      if (b.actStep < 2) {
        const moveS = b.speed * (b.actTimer > 0.34 ? 2.15 : 0.45) * slowMult;
        b.vx += (Math.cos(toP) * moveS - b.vx) * Math.min(1, dt * 8);
        b.vy += (Math.sin(toP) * moveS - b.vy) * Math.min(1, dt * 8);
        if (b.actTimer <= 0) {
          b.slamWindup = 0.4;
          this.spawnBossCone({
            x: b.x,
            y: b.y,
            r: 185,
            angle: toP,
            arc: 1.45,
            timer: 0.44,
            active: 0.22,
            color: "#ff7b00",
            followOwner: true,
            owner: b,
            cause: "Смят молотом Кузнеца Шлака",
          });
          b.actStep++;
          b.actTimer = 0.66;
        }
      } else if (b.actStep === 2) {
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.actTimer <= 0) {
          b.slamWindup = 0.56;
          this.spawnBossZone({
            x: b.x + Math.cos(toP) * 62,
            y: b.y + Math.sin(toP) * 62,
            r: 118,
            timer: 0.54,
            active: 0.26,
            color: "#ff595e",
            owner: b,
            cause: "Раздавлен наковальней Кузнеца",
          });
          this.spawnBossLineWave({
            x: b.x,
            y: b.y,
            angle: toP,
            w: 96,
            len: 28,
            speed: 375,
            timer: 0.54,
            active: 1.5,
            color: "#ff7b00",
            owner: b,
            cause: "Сметён волной молота Кузнеца",
          });
          b.actStep = 3;
          b.actTimer = 0.64;
        }
      } else {
        b.vx *= 0.75;
        b.vy *= 0.75;
        if (b.actTimer <= 0) {
          b.actType = null;
          b.stunTimer = 0.95;
          this.addFloatText(b.x, b.y - b.r - 14, "МОЛОТ УВЯЗ!", "#ffd166");
        }
      }
      return true;
    }

    if (b.actType === "solaris_combo") {
      // Солярис: дуэльная соулслайк-серия с рывками подшага — 2 быстрых взмаха + огненный выпад-полоса!
      const toP = Math.atan2(p.y - b.y, p.x - b.x);
      if (b.actStep < 2) {
        const dashBoost = b.actTimer > 0.32 ? 2.65 : 0.42;
        b.vx += (Math.cos(toP) * b.speed * dashBoost * slowMult - b.vx) * Math.min(1, dt * 10);
        b.vy += (Math.sin(toP) * b.speed * dashBoost * slowMult - b.vy) * Math.min(1, dt * 10);
        if (b.actTimer <= 0) {
          this.spawnBossCone({
            x: b.x,
            y: b.y,
            r: 195,
            angle: toP,
            arc: 1.55,
            timer: 0.4,
            active: 0.22,
            color: "#ffb703",
            followOwner: true,
            owner: b,
            cause: "Разрублен двуручником Соляриса",
          });
          b.actStep++;
          b.actTimer = 0.58;
        }
      } else if (b.actStep === 2) {
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.actTimer <= 0) {
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: toP,
            len: 1100,
            w: 34,
            timer: 0.46,
            active: 0.34,
            ground: true,
            color: "#ff7b00",
            owner: b,
            cause: "Пронзён выпадом Соляриса",
          });
          b.actStep = 3;
          b.actTimer = 0.58;
        }
      } else {
        b.vx *= 0.75;
        b.vy *= 0.75;
        if (b.actTimer <= 0) {
          b.actType = null;
          b.stunTimer = 0.65;
        }
      }
      return true;
    }

    if (b.actType === "chrono_rewind") {
      // Часовщик: золотой якорь -> стремительный рывок-рассечение -> возврат со взрывом и волной
      if (b.actStep === 0) {
        b.vx = d.dx * (d.spd || 450) * slowMult;
        b.vy = d.dy * (d.spd || 450) * slowMult;
        b.atkAngle = Math.atan2(d.dy, d.dx);
        if (b.actTimer <= 0) {
          b.actStep = 1;
          b.actTimer = 0.68;
          b.vx = 0;
          b.vy = 0;
          this.spawnBossCone({
            x: b.x,
            y: b.y,
            r: 165,
            angle: Math.atan2(p.y - b.y, p.x - b.x),
            arc: 1.4,
            timer: 0.42,
            active: 0.2,
            color: "#f5c451",
            followOwner: true,
            owner: b,
            cause: "Рассечён маятником Часовщика",
          });
          this.spawnBossZone({
            x: b.ghostX,
            y: b.ghostY,
            r: 96,
            timer: 0.66,
            active: 0.26,
            color: "#72efdd",
            owner: b,
            cause: "Накрыт временным откатом Часовщика",
          });
        }
      } else {
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.actTimer <= 0) {
          this.spawnParticles(b.x, b.y, "#f5c451", 16, 140);
          if (b.ghostX !== undefined && b.ghostY !== undefined) {
            b.x = b.ghostX;
            b.y = b.ghostY;
          }
          delete b.ghostX;
          delete b.ghostY;
          sfx.boss(b, "blink");
          this.spawnParticles(b.x, b.y, "#72efdd", 18, 160);
          b.actType = null;
        }
      }
      return true;
    }

    if (b.actType === "blink_cleave") {
      // Быстрая серия блинков на фланг с чётким конусным размахом
      b.vx *= 0.8;
      b.vy *= 0.8;
      if (b.actTimer <= 0) {
        this.spawnParticles(b.x, b.y, d.color || "#34d399", 16, 145);
        const ang = Math.atan2(p.y - b.y, p.x - b.x) + (b.actStep % 2 === 0 ? 1.5 : -1.5);
        const distB = d.blinkDist || 112;
        b.x = clamp(p.x + Math.cos(ang) * distB, WALL_X + b.r + 16, CANVAS_W - WALL_X - b.r - 16);
        b.y = clamp(p.y + Math.sin(ang) * distB, WALL_Y + b.r + 16, CANVAS_H - WALL_Y - b.r - 16);
        pushOutOfObstacles(b, room);
        sfx.boss(b, "blink");
        this.spawnBossCone({
          x: b.x,
          y: b.y,
          r: d.coneR || 178,
          angle: Math.atan2(p.y - b.y, p.x - b.x),
          arc: d.arc || 1.55,
          timer: d.warn || 0.44,
          active: 0.22,
          color: d.color || "#34d399",
          followOwner: true,
          owner: b,
          cause: d.cause || "Рассечён ударом из тени",
        });
        b.actStep++;
        if (b.actStep >= (d.count || 2)) {
          b.actType = null;
        } else {
          b.actTimer = d.interval || 0.68;
        }
      }
      return true;
    }

    if (b.actType === "sword_pins") {
      // Инквизитор: 5–6 парящих мечей быстро прорезают линии через путь игрока
      b.vx *= 0.86;
      b.vy *= 0.86;
      if (b.actTimer <= 0) {
        const sideA = (Math.PI * 2 * b.actStep) / (d.count || 5) + 0.4;
        const sx = clamp(p.x + Math.cos(sideA) * 215, WALL_X + 32, CANVAS_W - WALL_X - 32);
        const sy = clamp(p.y + Math.sin(sideA) * 175, WALL_Y + 32, CANVAS_H - WALL_Y - 32);
        const aimA = Math.atan2(p.y + (p.vy || 0) * 0.16 - sy, p.x + (p.vx || 0) * 0.16 - sx);
        this.spawnParticles(sx, sy, d.color || "#f5c451", 10, 110);
        this.spawnBossBeam({
          x: sx,
          y: sy,
          angle: aimA,
          len: 1100,
          w: 20,
          timer: 0.5,
          active: 0.26,
          ground: true,
          color: d.color || "#f5c451",
          owner: b,
          cause: "Пронзён парящим мечом Инквизитора",
        });
        b.actStep++;
        if (b.actStep >= (d.count || 5)) {
          b.actType = null;
        } else {
          b.actTimer = d.interval || 0.24;
        }
      }
      return true;
    }

    if (b.actType === "widow_prism") {
      // Хрустальная Вдова: ставит 2 ледяных столба-укрытия и пускает быстрый широкий призменный луч!
      b.vx *= 0.82;
      b.vy *= 0.82;
      if (b.actStep === 0 && b.actTimer <= 0) {
        const toP = Math.atan2(p.y - b.y, p.x - b.x);
        const midX = (b.x + p.x) * 0.5;
        const midY = (b.y + p.y) * 0.5;
        const perpX = -Math.sin(toP);
        const perpY = Math.cos(toP);
        const existingWalls = room.enemies.filter((x) => x && x.kind === "boss_ice_wall").length;
        if (existingWalls < 3) {
          for (const ws of [1, -1]) {
            let wx = clamp(midX + perpX * 78 * ws, WALL_X + 52, CANVAS_W - WALL_X - 52);
            let wy = clamp(midY + perpY * 78 * ws, WALL_Y + 52, CANVAS_H - WALL_Y - 52);
            if (Math.hypot(wx - p.x, wy - p.y) < 58 || Math.hypot(wx - b.x, wy - b.y) < 62) {
              wx = clamp(CANVAS_W / 2 + perpX * 135 * ws, WALL_X + 52, CANVAS_W - WALL_X - 52);
              wy = clamp(CANVAS_H / 2 + perpY * 105 * ws, WALL_Y + 52, CANVAS_H - WALL_Y - 52);
            }
            this.spawnBossConstruct(room, b, "boss_ice_wall", wx, wy, {
              name: "Ледяной столб",
              hp: 28,
              r: 22,
              duration: 8.0,
              color: "#72efdd",
            });
          }
        }
        const dir = Math.random() < 0.5 ? 1 : -1;
        this.spawnBossBeam({
          x: b.x,
          y: b.y,
          angle: toP - dir * 0.65,
          rotSpeed: dir * (b.phase2 ? 1.15 : 0.92),
          len: 1100,
          w: 32,
          timer: 0.72,
          active: 1.25,
          blockedByIce: true,
          followOwner: true,
          color: "#72efdd",
          owner: b,
          cause: "Пронзён призменным лучом Вдовы (прячься за ледяным столбом!)",
        });
        b.actStep = 1;
        b.actTimer = 1.65;
      } else if (b.actStep === 1 && b.actTimer <= 0) {
        b.actType = null;
      }
      return true;
    }

    if (b.actType === "wave_barrage") {
      // Серия быстрых ударных волн (line_wave) с упреждением по движению игрока!
      b.vx *= 0.85;
      b.vy *= 0.85;
      if (b.actTimer <= 0) {
        const aimA = Math.atan2(p.y + (p.vy || 0) * 0.14 - b.y, p.x + (p.vx || 0) * 0.14 - b.x);
        b.atkAngle = aimA;
        const spreads = d.spreads || [0];
        for (const off of spreads) {
          this.spawnBossLineWave({
            x: b.x,
            y: b.y,
            angle: aimA + off,
            noFaceLock: spreads.length > 1,
            w: d.w || 96,
            len: d.len || 26,
            speed: d.speed || 380,
            timer: d.warn || 0.36,
            active: 1.6,
            dropPuddle: !!d.dropPuddle,
            color: d.color || "#ff9f1c",
            owner: b,
            cause: d.cause || "Сметён ударной волной босса",
          });
        }
        b.actStep++;
        if (b.actStep >= (d.count || 2)) {
          b.actType = null;
        } else {
          b.actTimer = d.interval || 0.38;
        }
      }
      return true;
    }

    if (b.actType === "chess_matrix") {
      // Архитектор Монолита: 2-тактная шахматная матрица (белые -> чёрные клетки без паузы!)
      b.vx = 0;
      b.vy = 0;
      if (b.actTimer <= 0) {
        const parity = (d.startParity + b.actStep) % 2;
        for (let gx = 0; gx < 5; gx++) {
          for (let gy = 0; gy < 3; gy++) {
            if ((gx + gy) % 2 !== parity) continue;
            this.spawnBossZone({
              x: WALL_X + 85 + (gx / 4) * (CANVAS_W - WALL_X * 2 - 170),
              y: WALL_Y + 75 + (gy / 2) * (CANVAS_H - WALL_Y * 2 - 150),
              r: 58,
              timer: 0.7,
              active: 0.28,
              color: parity === 0 ? "#72efdd" : "#4cc9f0",
              owner: b,
              cause: "Стёрт матрицей Архитектора",
            });
          }
        }
        b.actStep++;
        if (b.actStep >= 2) {
          b.actType = null;
        } else {
          b.actTimer = 0.72;
        }
      }
      return true;
    }

    if (b.actType === "step_zones") {
      b.vx *= 0.86;
      b.vy *= 0.86;
      if (b.actTimer <= 0) {
        const item = d.list && d.list[b.actStep];
        if (item) {
          this.spawnBossZone({ ...item, owner: b });
        }
        b.actStep++;
        if (!d.list || b.actStep >= d.list.length) {
          b.actType = null;
        } else {
          b.actTimer = d.interval || 0.16;
        }
      }
      return true;
    }

    if (b.actType === "pillar_chase") {
      b.vx *= 0.9;
      b.vy *= 0.9;
      if (b.actTimer <= 0) {
        this.spawnBossZone({
          x: p.x + p.vx * 0.22,
          y: p.y + p.vy * 0.22,
          r: d.r || 54,
          timer: d.warn || 0.52,
          active: d.active || 0.24,
          puddle: !!d.puddle,
          slowOnly: !!d.slowOnly,
          color: d.color || "#f5c451",
          owner: b,
          cause: d.cause || "Накрыт ударом сверху",
        });
        b.actStep++;
        if (b.actStep >= (d.count || 5)) {
          b.actType = null;
        } else {
          b.actTimer = d.interval || 0.22;
        }
      }
      return true;
    }

    if (b.actType === "zigzag") {
      if (b.actStep % 2 === 0) {
        b.vx *= 0.8;
        b.vy *= 0.8;
        if (b.actTimer <= 0) {
          const toP = Math.atan2(p.y - b.y, p.x - b.x);
          const sideOff = (b.actStep / 2) % 2 === 0 ? (d.off || 0.2) : -(d.off || 0.2);
          d.dx = Math.cos(toP + sideOff);
          d.dy = Math.sin(toP + sideOff);
          b.atkAngle = toP + sideOff;
          b.actStep++;
          b.actTimer = d.dashDur || 0.32;
          sfx.boss(b, "zigzag");
        }
      } else {
        b.vx = d.dx * (d.spd || 490) * slowMult;
        b.vy = d.dy * (d.spd || 490) * slowMult;
        b.atkAngle = Math.atan2(d.dy, d.dx);
        if (d.trailZones && Math.random() < dt * 8) {
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 44,
            timer: 0.16,
            active: 1.35,
            puddle: !d.trailSlow,
            slowOnly: !!d.trailSlow,
            style: d.trailSlow ? "frost" : "acid",
            color: d.color || "#72efdd",
            owner: b,
            cause: d.cause || "Попал в след рывка босса",
          });
        }
        if (b.actTimer <= 0) {
          if (d.endCone && Math.hypot(p.x - b.x, p.y - b.y) < 195) {
            this.spawnBossCone({
              x: b.x,
              y: b.y,
              r: d.coneR || 168,
              angle: Math.atan2(p.y - b.y, p.x - b.x),
              arc: 1.35,
              timer: 0.36,
              active: 0.2,
              color: d.color || "#ff9f1c",
              followOwner: true,
              owner: b,
              cause: d.cause || "Рассечён выпадом босса",
            });
          }
          b.actStep++;
          if (b.actStep >= (d.dashes || 3) * 2) {
            b.actType = null;
          } else {
            b.actTimer = d.pause || 0.16;
          }
        }
      }
      return true;
    }

    if (b.actType === "hold_beam") {
      b.vx *= 0.8;
      b.vy *= 0.8;
      if (b.actTimer <= 0) {
        b.actType = null;
        b.backstabBreak = false;
      }
      return true;
    }

    b.actType = null;
    return false;
  }

  updateChampionBehavior(e, dt, room, target, dx, dy, dist, slowMult, nowSec) {
    if (e.champCd === undefined) e.champCd = randRange(2.0, 3.4);
    if ((e._shieldPulseCd || 0) > 0) e._shieldPulseCd = Math.max(0, e._shieldPulseCd - dt);

    if (e.champion === "crimson") {
      // АЛЫЙ: Берсерк (< 50% HP) + Кровавый импульс-зона с подгоном союзников (без пулевого кольца)
      if (!e.champEnraged && e.hp <= e.maxHp * 0.5) {
        e.champEnraged = true;
        e.speed *= 1.22;
        e.cdRate = (e.cdRate || 1) * 1.25;
        e.champCd = Math.min(e.champCd, 0.85);
        this.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 8,
          maxR: 105,
          color: "#ff2a5f",
          life: 0.32,
          maxLife: 0.32,
        });
        this.spawnParticles(e.x, e.y, "#ff2a5f", 18, 175);
        this.addFloatText(e.x, e.y - e.r - 14, "ЯРОСТЬ!", "#ff2a5f");
      }

      if ((e.champWindup || 0) > 0) {
        e.champWindup -= dt;
        if (!e.jumpHeight || e.jumpHeight <= 0) {
          e.vx *= 0.55;
          e.vy *= 0.55;
        }
        if (Math.random() < dt * 16) {
          this.spawnParticles(e.x, e.y, "#ff2a5f", 1, 70);
        }
        if (e.champWindup <= 0) {
          e.champWindup = 0;
          e.champCd = e.champEnraged ? randRange(3.2, 4.0) : randRange(4.4, 5.4);
          this.spawnBossZone({
            x: e.x,
            y: e.y,
            r: e.champEnraged ? 115 : 92,
            timer: 0.45,
            active: 0.22,
            color: "#ff2a5f",
            fromBoss: false,
            cause: "Поражён кровавым импульсом чемпиона",
          });
          // Кровавый зов: ускоряет ближайших союзников в комнате
          for (const ally of room.enemies) {
            if (!ally || ally === e || ally.isBoss) continue;
            if (Math.hypot(ally.x - e.x, ally.y - e.y) < 195) {
              ally.rallyTimer = Math.max(ally.rallyTimer || 0, 2.2);
              if (ally.shootTimer > 0.35) ally.shootTimer = Math.max(0.25, ally.shootTimer - 0.45);
              if (ally.hopTimer > 0.3) ally.hopTimer = Math.max(0.2, ally.hopTimer - 0.35);
              this.spawnParticles(ally.x, ally.y, "#ff4d6d", 5, 85);
            }
          }
          sfx.mobAbility("champ_crimson_rally");
        }
      } else {
        e.champCd -= dt * slowMult;
        if (e.champCd <= 0 && dist < 440) {
          e.champWindup = 0.55;
          sfx.mobAbility("champ_crimson_windup");
        }
      }
    } else if (e.champion === "swift") {
      // БЫСТРЫЙ: Реактивный стрейф от выстрелов + фланговый рывок (без лишних пуль)
      if ((e.champDodgeCd || 0) > 0) e.champDodgeCd -= dt;

      if (e.immobile) {
        e.champCd -= dt * slowMult * (e.cdRate || 1);
        if (e.champCd <= 0) {
          e.champCd = randRange(3.4, 4.2);
          this.spawnBossZone({
            x: target.x + (target.vx || 0) * 0.2,
            y: target.y + (target.vy || 0) * 0.2,
            r: 46,
            timer: 0.65,
            active: 0.2,
            color: "#ffd166",
            fromBoss: false,
            cause: "Поражён золотой вспышкой обелиска",
          });
          this.spawnParticles(e.x, e.y, "#ffd166", 7, 110);
        }
        return;
      }

      if ((e.champDashTimer || 0) > 0) {
        e.champDashTimer -= dt;
        const baseDash = e.kind === "hopper" ? e.speed * 1.25 : e.speed * 2.15;
        const dSpd = clamp(baseDash, 260, 365) * slowMult;
        e.vx = e.champDashX * dSpd;
        e.vy = e.champDashY * dSpd;
        if (Math.random() < dt * 28) {
          this.spawnParticles(e.x, e.y, "#ffd166", 1, 55);
        }
        return;
      }

      const canDash = (!e.jumpHeight || e.jumpHeight <= 0) && (e.dashTimer || 0) <= 0;
      if (canDash && (e.champDodgeCd || 0) <= 0) {
        let threat = null;
        for (const tr of this.tears) {
          if (!tr || tr.isGhostTear) continue;
          const tx = e.x - tr.x;
          const ty = e.y - tr.y;
          const td = Math.hypot(tx, ty);
          if (td > 125 || td < 10) continue;
          const tvLen = Math.hypot(tr.vx || 0, tr.vy || 0) || 1;
          const nvx = (tr.vx || 0) / tvLen;
          const nvy = (tr.vy || 0) / tvLen;
          const dot = (tx / td) * nvx + (ty / td) * nvy;
          if (dot > 0.72) {
            const perpDist = Math.abs(tx * nvy - ty * nvx);
            if (perpDist < e.r + (tr.r || 7) + 18) {
              threat = { nvx, nvy };
              break;
            }
          }
        }
        if (threat) {
          const sideA = { x: -threat.nvy, y: threat.nvx };
          const sideB = { x: threat.nvy, y: -threat.nvx };
          const aFree = !this.isPointBlockedForEnemy(room, e.x + sideA.x * 52, e.y + sideA.y * 52, e.r, e.flying);
          const bFree = !this.isPointBlockedForEnemy(room, e.x + sideB.x * 52, e.y + sideB.y * 52, e.r, e.flying);
          const pick = aFree && !bFree ? sideA : bFree && !aFree ? sideB : Math.random() < 0.5 ? sideA : sideB;
          e.champDashX = pick.x;
          e.champDashY = pick.y;
          e.champDashTimer = 0.2;
          e.champDodgeCd = 2.45;
          e.strafeDir *= -1;
          this.spawnParticles(e.x, e.y, "#ffd166", 9, 130);
          sfx.mobAbility("champ_swift_dash", 1.12);
          return;
        }
      }

      e.champCd -= dt * slowMult;
      if (canDash && e.champCd <= 0 && dist > 85 && dist < 440) {
        const baseAng = Math.atan2(dy, dx);
        const flankAng = baseAng + e.strafeDir * 0.92;
        const fx = Math.cos(flankAng);
        const fy = Math.sin(flankAng);
        const chosen = !this.isPointBlockedForEnemy(room, e.x + fx * 54, e.y + fy * 54, e.r, e.flying)
          ? { x: fx, y: fy }
          : { x: Math.cos(baseAng - e.strafeDir * 0.92), y: Math.sin(baseAng - e.strafeDir * 0.92) };
        e.champDashX = chosen.x;
        e.champDashY = chosen.y;
        e.champDashTimer = 0.24;
        e.champCd = randRange(3.4, 4.5);
        e.strafeDir *= -1;
        this.spawnParticles(e.x, e.y, "#ffd166", 10, 135);
        sfx.mobAbility("champ_swift_dash", 0.96);
      }
    } else if (e.champion === "armored") {
      // БРОНЯ: Циклический силовой щит с ответным импульсом-зоной
      if (e.armorBroken) {
        e.champShieldTimer = 0;
        e.champWindup = 0;
        return;
      }
      if ((e.champShieldTimer || 0) > 0) {
        e.champShieldTimer -= dt;
        if (!e.jumpHeight || e.jumpHeight <= 0) {
          e.vx *= 0.8;
          e.vy *= 0.8;
        }
        if (e.champShieldTimer <= 0) {
          e.champShieldTimer = 0;
          e.champCd = randRange(4.8, 6.0);
          if (dist < 175 && (e._shieldPulseCd || 0) <= 0) {
            this.fireArmoredShieldPulse(e);
          }
        }
      } else if ((e.champWindup || 0) > 0) {
        e.champWindup -= dt;
        if (!e.jumpHeight || e.jumpHeight <= 0) {
          e.vx *= 0.58;
          e.vy *= 0.58;
        }
        if (Math.random() < dt * 12) {
          this.spawnParticles(e.x, e.y, "#7dd3fc", 1, 65);
        }
        if (e.champWindup <= 0) {
          e.champWindup = 0;
          e.champShieldTimer = 2.25;
          e.champShieldHits = 0;
          this.shockwaves.push({
            x: e.x,
            y: e.y,
            r: 10,
            maxR: Math.max(48, e.r * 2.2),
            color: "#7dd3fc",
            life: 0.28,
            maxLife: 0.28,
          });
          this.spawnParticles(e.x, e.y, "#bae6fd", 10, 120);
          sfx.mobAbility("champ_armored_shield");
        }
      } else {
        e.champCd -= dt * slowMult;
        if (e.champCd <= 0 && dist < 430) {
          e.champWindup = 0.42;
        }
      }
    }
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
      this.activePacts && this.activePacts.has("titan") ? 0.76 : 1.0;
    const rage = (b.phase2 ? 0.72 : 1.0) * titanRate;

    // Прыжок босса — приземление с ударной зоной + направленной волной или бубликом!
    if (b.jumpHeight > 0 || b.jumpVel !== 0) {
      const airDt = dt * slowMult;
      b._airSlowScaled = true;
      b.jumpHeight += b.jumpVel * airDt;
      b.jumpVel -= 820 * airDt;
      if (b.jumpHeight <= 0) {
        b.jumpHeight = 0;
        b.jumpVel = 0;
        b._airSlowScaled = false;
        b.jumpVx = undefined;
        b.jumpVy = undefined;
        pushOutOfObstacles(b, room);
        b.atkStrike = Math.max(b.atkStrike || 0, 0.3);
        this.shake(5.4, 0.2);
        sfx.boss(b, "jump_land");
        const landCol = b.jumpLandColor || tierColors[tier] || "#ff7b00";
        this.spawnBossZone({
          x: b.x,
          y: b.y,
          r: 82,
          timer: 0.04,
          active: b.jumpSpawnPuddle ? 1.55 : 0.22,
          puddle: !!b.jumpSpawnPuddle,
          style: tier === 0 ? "acid" : tier === 5 ? "lava" : null,
          color: landCol,
          owner: b,
          cause: "Раздавлен прыжком босса",
        });
        if (b.jumpDonut) {
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 80,
            r: b.phase2 ? 235 : 205,
            timer: 0.46,
            active: 0.26,
            color: landCol,
            owner: b,
            cause: "Сбит ударным кольцом прыжка",
          });
        } else {
          const aimL = Math.atan2(p.y - b.y, p.x - b.x);
          this.spawnBossLineWave({
            x: b.x,
            y: b.y,
            angle: aimL,
            w: 88,
            len: 26,
            speed: 350,
            timer: 0.28,
            active: 1.4,
            color: landCol,
            owner: b,
            cause: "Сметён волной приземления",
          });
        }
        if (b.jumpsLeft > 0) {
          b.jumpsLeft--;
          b.jumpVel = 375;
          const ndx = p.x - b.x;
          const ndy = p.y - b.y;
          const ndist = Math.hypot(ndx, ndy) || 1;
          const jSpd = Math.min(340, Math.max(b.speed * 1.9, ndist * 1.15));
          b.jumpVx = (ndx / ndist) * jSpd;
          b.jumpVy = (ndy / ndist) * jSpd;
          b.vx = b.jumpVx;
          b.vy = b.jumpVy;
          b.atkAngle = Math.atan2(b.jumpVy, b.jumpVx);
          b.atkWindup = 0;
          b._airSlowScaled = true;
          sfx.boss(b, "jump_takeoff");
        } else {
          b.jumpSpawnPuddle = false;
          b.jumpDonut = false;
        }
      }
    }

    // Стандартный рывок босса
    if (b.dashWindup > 0) {
      b.dashWindup -= dt;
      b.vx *= 0.8;
      b.vy *= 0.8;
      b.atkAngle = Math.atan2(p.y - b.y, p.x - b.x);
      if (b.dashWindup <= 0) {
        b.dashTimer = 0.4;
        const lx = p.x + p.vx * 0.16 - b.x,
          ly = p.y + p.vy * 0.16 - b.y;
        const ll = Math.hypot(lx, ly) || 1;
        b.dashX = lx / ll;
        b.dashY = ly / ll;
        b.atkAngle = Math.atan2(b.dashY, b.dashX);
        sfx.boss(b, "dash_go");
      }
    } else if (b.dashTimer > 0) {
      b.dashTimer -= dt;
      b.vx = b.dashX * (b.speed * 3.45) * slowMult;
      b.vy = b.dashY * (b.speed * 3.45) * slowMult;
      b.atkAngle = Math.atan2(b.dashY, b.dashX);
      if (b.dashDropZones && Math.random() < dt * 8) {
        this.spawnBossZone({
          x: b.x,
          y: b.y,
          r: 46,
          timer: 0.32,
          active: 1.4,
          puddle: true,
          style: "acid",
          color: tierColors[tier] || "#80ed99",
          owner: b,
          cause: "Разъеден кислотным следом босса",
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
    } else if (b.jumpHeight > 0 || b.jumpVel !== 0) {
      if (b.jumpVx === undefined || b.jumpVy === undefined) {
        const jSpd = b.speed * 1.95;
        b.jumpVx = (dx / dist) * jSpd;
        b.jumpVy = (dy / dist) * jSpd;
      }
      b.vx = b.jumpVx;
      b.vy = b.jumpVy;
      b.atkAngle = Math.atan2(b.jumpVy, b.jumpVx);
      b._airSlowScaled = true;
    } else if (this.tickBossActiveAction(b, dt, p, room, slowMult)) {
      // Активное спецдействие босса управляет движением само
    } else {
      const spd = b.speed * slowMult * 0.96;
      b.vx += (smart.x * spd - b.vx) * Math.min(1, dt * 7);
      b.vy += (smart.y * spd - b.vy) * Math.min(1, dt * 7);
    }

    // Плотный темп без долгих пауз + 5 УНИКАЛЬНЫХ механик на каждого босса!
    b.phaseTimer -= dt * slowMult;
    const busy =
      b.actType ||
      b.jumpHeight > 0 ||
      b.dashTimer > 0 ||
      b.dashWindup > 0;
    if (!b.actType && b.backstabBreak) b.backstabBreak = false;
    if (b.phaseTimer <= 0 && !busy) {
      const atk = this.pickBossAttack(b, 5);
      const baseA = Math.atan2(dy, dx);
      b.phaseTimer = Math.max(0.58, (1.16 - Math.min(6, tier) * 0.05) * rage);
      sfx.boss(b, "attack");

      if (tier === 0) {
        // === ЭТАЖ I: МАТКА РЖАВЧИНЫ (паутина+прыжок, инкубатор-кладки+натиск, 2 кислотных тарана, V-волна кислоты, выпад-жвалы) ===
        if (atk === 0) {
          // 3 липкие паутины веером вокруг игрока + прыжок Матки (стиль "web" рисует настоящую 3D-паутину!)
          for (let k = -1; k <= 1; k++) {
            const wa = baseA + k * 0.92;
            this.spawnBossZone({
              x: p.x + Math.cos(wa) * (k === 0 ? 16 : 112),
              y: p.y + Math.sin(wa) * (k === 0 ? 16 : 112),
              r: 56,
              timer: 0.26,
              active: 3.8,
              slowOnly: true,
              style: "web",
              color: "#e2f5e6",
              owner: b,
            });
          }
          b.jumpVel = 375;
          b.jumpsLeft = b.phase2 ? 1 : 0;
          b.jumpLandColor = "#80ed99";
          b.jumpSpawnPuddle = true;
          b.jumpDonut = false;
          const jSpd = Math.min(340, Math.max(b.speed * 1.9, dist * 1.15));
          b.jumpVx = (dx / dist) * jSpd;
          b.jumpVy = (dy / dist) * jSpd;
          b.vx = b.jumpVx;
          b.vy = b.jumpVy;
          b.atkAngle = Math.atan2(b.jumpVy, b.jumpVx);
          b.atkWindup = 0;
          b._airSlowScaled = true;
          sfx.boss(b, "jump_takeoff");
        } else if (atk === 1) {
          // 2 кислотные кладки (если не разбить — вылупятся мухи!) + быстрый защитный рывок
          const eggsNow = room.enemies.filter((x) => x && x.kind === "boss_egg").length;
          const toSpawn = Math.max(0, 2 - eggsNow);
          for (let k = 0; k < toSpawn; k++) {
            const ea = baseA + (k === 0 ? 1.2 : -1.2);
            this.spawnBossConstruct(room, b, "boss_egg", b.x + Math.cos(ea) * 115, b.y + Math.sin(ea) * 95, {
              name: "Кислотная кладка",
              hp: 26 + this.floorIndex * 6,
              r: 18,
              duration: 3.8,
              color: "#80ed99",
            });
          }
          sfx.boss(b, "summon");
          b.dashWindup = 0.34;
          b.dashesLeft = 0;
          b.dashDropZones = true;
        } else if (atk === 2) {
          // 2 стремительных кислотных тарана со следом луж
          b.dashWindup = 0.32;
          b.dashesLeft = b.phase2 ? 2 : 1;
          b.dashDropZones = true;
        } else if (atk === 3) {
          // V-волна бегущих кислотных валов (перекатывайся сквозь или уходи в карман!)
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 2 : 1,
            interval: 0.42,
            spreads: [-0.34, 0.34],
            w: 78,
            len: 24,
            speed: 345,
            warn: 0.38,
            color: "#80ed99",
            cause: "Разъеден кислотной волной Матки",
          };
        } else {
          // Резкий выпад вплотную + быстрый укус жвалами
          b.actType = "lunge_cone";
          b.actStep = 0;
          b.actTimer = 0.55;
          b.actData = {
            spd: b.phase2 ? 495 : 440,
            stopDist: 105,
            coneR: 165,
            arc: 1.4,
            warn: 0.4,
            strikesLeft: b.phase2 ? 1 : 0,
            color: "#80ed99",
            cause: "Разорван жвалами Матки Ржавчины",
          };
        }
      } else if (tier === 1) {
        // === ЭТАЖ II: ОБСИДИАНОВЫЙ БУРИЛЬЩИК (подкоп+валуны, таран с рикошетом, обвал 3 валунов, 2-такт разлом, сейсмо-пресс) ===
        if (atk === 0) {
          b.actType = "burrow";
          b.actStep = 0;
          b.actTimer = b.phase2 ? 0.85 : 1.0;
          b.burrowed = b.actTimer;
          b.actData = { popsLeft: b.phase2 ? 1 : 0 };
          this.spawnParticles(b.x, b.y, "#8d6e63", 20, 150);
          sfx.boss(b, "burrow_in");
        } else if (atk === 1) {
          b.actType = "drill_ram";
          b.actStep = 0;
          b.actTimer = 0.36;
          b.actData = {
            spd: b.phase2 ? 480 : 430,
            bouncesLeft: b.phase2 ? 2 : 1,
          };
          sfx.mobAbility("enemy_dash_windup", 0.72);
        } else if (atk === 2) {
          // Обвал: 3 (4 в Фазе II) крупных катящихся обсидиановых валуна от краёв арены!
          const cnt = b.phase2 ? 4 : 3;
          const horiz = Math.random() < 0.5;
          for (let k = 0; k < cnt; k++) {
            const frac = (k + 0.5) / cnt;
            if (horiz) {
              const fromL = k % 2 === 0;
              const sy = WALL_Y + 65 + frac * (CANVAS_H - WALL_Y * 2 - 130);
              this.spawnBossOrbHazard({
                x: fromL ? WALL_X + 34 : CANVAS_W - WALL_X - 34,
                y: sy,
                vx: fromL ? 320 : -320,
                vy: 0,
                r: 25,
                bounces: 1,
                active: 3.4,
                timer: 0.42 + k * 0.12,
                style: "boulder",
                color: "#f4a261",
                owner: b,
                cause: "Раздавлен камнепадом Бурильщика",
              });
            } else {
              const fromT = k % 2 === 0;
              const sx = WALL_X + 80 + frac * (CANVAS_W - WALL_X * 2 - 160);
              this.spawnBossOrbHazard({
                x: sx,
                y: fromT ? WALL_Y + 34 : CANVAS_H - WALL_Y - 34,
                vx: 0,
                vy: fromT ? 295 : -295,
                r: 25,
                bounces: 1,
                active: 3.4,
                timer: 0.42 + k * 0.12,
                style: "boulder",
                color: "#f4a261",
                owner: b,
                cause: "Раздавлен камнепадом Бурильщика",
              });
            }
          }
        } else if (atk === 3) {
          // 2-тактный сейсмический крест (сначала +, через 0.45с — ×!)
          b.atkAngle = baseA;
          for (let k = 0; k < 4; k++) {
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + (Math.PI / 2) * k,
              len: 1100,
              w: 24,
              timer: 0.56,
              active: 0.34,
              ground: true,
              noFaceLock: true,
              color: "#ff7b00",
              owner: b,
              cause: "Сожжён сейсмическим разломом",
            });
            if (b.phase2) {
              this.spawnBossBeam({
                x: b.x,
                y: b.y,
                angle: baseA + Math.PI / 4 + (Math.PI / 2) * k,
                len: 1100,
                w: 24,
                timer: 1.02,
                active: 0.34,
                ground: true,
                noFaceLock: true,
                color: "#f4a261",
                owner: b,
                cause: "Сожжён сейсмическим разломом",
              });
            }
          }
          b.actType = "hold_beam";
          b.actTimer = b.phase2 ? 1.08 : 0.68;
        } else {
          // 2-тактный пресс: центр -> внешнее кольцо-бублик
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 95,
            timer: 0.52,
            active: 0.24,
            color: "#ff595e",
            owner: b,
            cause: "Раздавлен ударом Бурильщика",
          });
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 92,
            r: 240,
            timer: 0.96,
            active: 0.26,
            color: "#ff7b00",
            followOwner: true,
            owner: b,
            cause: "Сбит сейсмической волной Бурильщика",
          });
          b.actType = "hold_beam";
          b.actTimer = 0.95;
        }
      } else if (tier === 2) {
        // === ЭТАЖ III: ПЛАКАЛЬЩИК СКЛЕПА (2-такт набат, блинк-коса, привязь+волны, вращающиеся косы-бумеранги, шествие призраков) ===
        if (atk === 0) {
          // 2-тактный погребальный набат: сначала удар вокруг себя -> затем бублик наружу (заставляет танцевать вперёд-назад!)
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 98,
            timer: 0.5,
            active: 0.24,
            color: "#72efdd",
            owner: b,
            cause: "Оглушён звоном у Плакальщика",
          });
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 96,
            r: b.phase2 ? 275 : 240,
            timer: 0.96,
            active: 0.28,
            color: "#34d399",
            followOwner: true,
            owner: b,
            cause: "Оглушён погребальным колоколом",
          });
          b.actType = "hold_beam";
          b.actTimer = 0.98;
        } else if (atk === 1) {
          // Быстрые фланговые блинки с косой
          b.actType = "blink_cleave";
          b.actStep = 0;
          b.actTimer = 0.06;
          b.actData = {
            count: b.phase2 ? 3 : 2,
            interval: 0.64,
            blinkDist: 108,
            coneR: 180,
            arc: 1.55,
            warn: 0.42,
            color: "#72efdd",
            cause: "Рассечён косой Плакальщика",
          };
        } else if (atk === 2) {
          // Призрачная привязь + встречные спектральные волны с боков!
          this.spawnBossPull({
            x: b.x,
            y: b.y,
            r: 320,
            force: 220,
            active: 0.95,
            color: "#34d399",
            followOwner: true,
            owner: b,
          });
          for (const sgn of [-1, 1]) {
            const wx = clamp(p.x + sgn * 220, WALL_X + 26, CANVAS_W - WALL_X - 26);
            const wy = clamp(p.y, WALL_Y + 40, CANVAS_H - WALL_Y - 40);
            this.spawnBossLineWave({
              x: wx,
              y: wy,
              angle: sgn > 0 ? Math.PI : 0,
              w: 115,
              len: 24,
              speed: 315,
              timer: 0.46,
              active: 1.4,
              color: "#72efdd",
              owner: b,
              cause: "Смят волнами Плакальщика",
            });
          }
          b.actType = "hold_beam";
          b.actTimer = 0.82;
        } else if (atk === 3) {
          // 2 (3 в Фазе II) гигантские вращающиеся косы-бумеранги (`orb_hazard`)
          const n = b.phase2 ? 3 : 2;
          for (let k = 0; k < n; k++) {
            const off = (k / Math.max(1, n - 1) - 0.5) * 0.72;
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + off) * 355,
              vy: Math.sin(baseA + off) * 355,
              r: 24,
              boomAt: 0.68,
              active: 1.65,
              timer: 0.25,
              rotSpeed: 13.0,
              style: "scythe",
              color: "#72efdd",
              owner: b,
              cause: "Разрублен летящей косой Плакальщика",
            });
          }
        } else {
          // Шествие призрачных полос через арену + призыв духа, если босс один
          if (room.enemies.length < 2) {
            const sxW = clamp(b.x + (b.x > CANVAS_W / 2 ? -68 : 68), WALL_X + 34, CANVAS_W - WALL_X - 34);
            const syW = clamp(b.y, WALL_Y + 34, CANVAS_H - WALL_Y - 34);
            room.enemies.push(createEnemy("crypt_wraith", sxW, syW, this.floorIndex, 1, false));
            sfx.boss(b, "summon");
          }
          const horiz = Math.random() < 0.5;
          const cnt = b.phase2 ? 4 : 3;
          for (let k = 0; k < cnt; k++) {
            const frac = (k + 0.5) / cnt;
            if (horiz) {
              const sy = WALL_Y + 65 + frac * (CANVAS_H - WALL_Y * 2 - 130);
              this.spawnBossBeam({
                x: WALL_X + 2,
                y: sy,
                angle: 0,
                len: 1100,
                w: 24,
                timer: 0.62 + k * 0.12,
                active: 0.34,
                ground: true,
                color: "#a7f3d0",
                owner: b,
                cause: "Смят шествием склепа",
              });
            } else {
              const sx = WALL_X + 80 + frac * (CANVAS_W - WALL_X * 2 - 160);
              this.spawnBossBeam({
                x: sx,
                y: WALL_Y + 2,
                angle: Math.PI / 2,
                len: 1100,
                w: 24,
                timer: 0.62 + k * 0.12,
                active: 0.34,
                ground: true,
                color: "#a7f3d0",
                owner: b,
                cause: "Смят шествием склепа",
              });
            }
          }
          b.actType = "hold_beam";
          b.actTimer = 0.88;
        }
      } else if (tier === 3) {
        // === ЭТАЖ IV: ЧАСОВЩИК БЕЗДНЫ (стрелки-лучи, поля времени + мины, временной откат-эхо, циркулярные шестерни-пилы, хроно-разрезы) ===
        if (atk === 0) {
          const dir = Math.random() < 0.5 ? 1 : -1;
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA + 0.55,
            rotSpeed: dir * (b.phase2 ? 1.25 : 0.95),
            len: 1100,
            w: 22,
            timer: 0.62,
            active: 1.45,
            color: "#72efdd",
            followOwner: true,
            owner: b,
            cause: "Разрезан минутной стрелой Часовщика",
          });
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA - 0.55 + Math.PI,
            rotSpeed: -dir * (b.phase2 ? 0.72 : 0.58),
            len: 1100,
            w: 24,
            timer: 0.62,
            active: 1.45,
            color: "#f5c451",
            followOwner: true,
            noFaceLock: true,
            owner: b,
            cause: "Разрезан часовой стрелой Часовщика",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.65;
        } else if (atk === 1) {
          // Поля времени + немедленная серия тикающих часовых мин!
          for (const s of [-1, 1]) {
            this.spawnBossZone({
              x: p.x + Math.cos(baseA + s * 1.0) * 92,
              y: p.y + Math.sin(baseA + s * 1.0) * 92,
              r: 68,
              timer: 0.25,
              active: 4.0,
              slowOnly: true,
              style: "chrono_slow",
              color: "#4cc9f0",
              owner: b,
            });
          }
          const hasteA = baseA + (Math.random() < 0.5 ? 1.57 : -1.57);
          this.spawnBossZone({
            x: CANVAS_W / 2 + Math.cos(hasteA) * 140,
            y: CANVAS_H / 2 + Math.sin(hasteA) * 105,
            r: 60,
            timer: 0.2,
            active: 4.5,
            hasteOnly: true,
            style: "chrono_haste",
            color: "#ffd166",
            owner: b,
          });
          b.actType = "pillar_chase";
          b.actStep = 0;
          b.actTimer = 0.14;
          b.actData = {
            count: b.phase2 ? 5 : 4,
            interval: 0.22,
            r: 52,
            warn: 0.56,
            color: "#ffd166",
            cause: "Подорван часовой миной",
          };
        } else if (atk === 2) {
          // Временной откат (золотой якорь -> выпад -> возврат со взрывом)
          b.ghostX = b.x;
          b.ghostY = b.y;
          b.actType = "chrono_rewind";
          b.actStep = 0;
          b.actTimer = 0.34;
          b.actData = {
            dx: Math.cos(baseA),
            dy: Math.sin(baseA),
            spd: b.phase2 ? 475 : 420,
          };
          sfx.boss(b, "blink");
        } else if (atk === 3) {
          // 2 (3 в Фазе II) рикошетящие циркулярные латунные шестерни-пилы!
          const cnt = b.phase2 ? 3 : 2;
          for (let k = 0; k < cnt; k++) {
            const a = baseA + (k - (cnt - 1) / 2) * 0.65;
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * 295,
              vy: Math.sin(a) * 295,
              r: 23,
              bounces: 3,
              active: 4.4,
              timer: 0.28,
              rotSpeed: 12.0,
              style: "saw",
              color: "#f5c451",
              owner: b,
              cause: "Разрезан шестернёй Часовщика",
            });
          }
        } else {
          // 3 последовательных хроно-разреза через текущую позицию игрока
          b.actType = "sword_pins";
          b.actStep = 0;
          b.actTimer = 0.06;
          b.actData = {
            count: b.phase2 ? 4 : 3,
            interval: 0.28,
            color: "#72efdd",
          };
        }
      } else if (tier === 4) {
        // === ЭТАЖ V: ХРУСТАЛЬНАЯ ВДОВА (ледяные столбы+призменный луч, ледяная клетка-капкан, зигзаг со льдом, ледяные валы, взрыв столбов) ===
        if (atk === 0) {
          b.actType = "widow_prism";
          b.actStep = 0;
          b.actTimer = 0.1;
          b.actData = {};
        } else if (atk === 1) {
          // Захлопывающаяся ледяная клетка: кольцо-бублик -> через 0.45с центральный ледяной шип!
          this.spawnBossDonut({
            x: p.x,
            y: p.y,
            innerR: 56,
            r: 162,
            timer: 0.6,
            active: 0.24,
            color: "#72efdd",
            owner: b,
            cause: "Зажат хрустальной клеткой Вдовы",
          });
          this.spawnBossZone({
            x: p.x,
            y: p.y,
            r: 64,
            timer: 1.02,
            active: 0.24,
            color: "#4cc9f0",
            owner: b,
            cause: "Пронзён ледяным шипом Вдовы",
          });
          b.actType = "hold_beam";
          b.actTimer = 0.85;
        } else if (atk === 2) {
          // Резкий зигзаг-натиск со льдом и финальным конусом
          b.actType = "zigzag";
          b.actStep = 0;
          b.actTimer = 0.14;
          b.actData = {
            dashes: b.phase2 ? 4 : 3,
            spd: 505,
            dashDur: 0.3,
            pause: 0.16,
            off: 0.24,
            trailZones: true,
            trailSlow: true,
            endCone: true,
            coneR: 165,
            color: "#72efdd",
            cause: "Растерзана Хрустальной Вдовой",
          };
        } else if (atk === 3) {
          // Серия из 3 ледяных ударных валов, отслеживающих стрейф игрока!
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.06;
          b.actData = {
            count: b.phase2 ? 3 : 2,
            interval: 0.38,
            spreads: [0],
            w: 96,
            len: 26,
            speed: 395,
            warn: 0.34,
            color: "#72efdd",
            cause: "Сметён ледяным валом Вдовы",
          };
        } else {
          // Подрыв существующих ледяных столбов (или 3 ледяные мины-кристалла вокруг игрока) + 2 ледяных бумеранга
          const walls = room.enemies.filter((x) => x && x.kind === "boss_ice_wall");
          if (walls.length > 0) {
            for (const w of walls) {
              this.spawnBossZone({
                x: w.x,
                y: w.y,
                r: 92,
                timer: 0.56,
                active: 0.24,
                color: "#4cc9f0",
                owner: b,
                cause: "Поражён взрывом ледяного столба",
              });
              w.nodeTimer = Math.min(w.nodeTimer || 1, 0.58);
            }
          } else {
            for (let k = 0; k < 3; k++) {
              const a = baseA + (k - 1) * 1.1;
              this.spawnBossZone({
                x: p.x + Math.cos(a) * 75,
                y: p.y + Math.sin(a) * 75,
                r: 58,
                timer: 0.58,
                active: 0.24,
                color: "#72efdd",
                owner: b,
                cause: "Разорван хрустальной миной Вдовы",
              });
            }
          }
          for (const off of [-0.32, 0.32]) {
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + off) * 335,
              vy: Math.sin(baseA + off) * 335,
              r: 20,
              bounces: 1,
              active: 2.5,
              timer: 0.25,
              style: "crystal",
              color: "#90e0ef",
              owner: b,
              cause: "Пронзён кристаллом Вдовы",
            });
          }
        }
      } else if (tier === 5) {
        // === ЭТАЖ VI: КУЗНЕЦ ШЛАКА (тройное комбо молотом, бегущая лавовая волна, прыжок-бублик, дождь наковален, вращающийся молот-маховик) ===
        if (atk === 0) {
          b.actType = "hammer_combo";
          b.actStep = 0;
          b.actTimer = 0.1;
          b.actData = {};
        } else if (atk === 1) {
          // Широкая бегущая волна расплавленного шлака (оставляет огненные лужи!)
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.06;
          b.actData = {
            count: b.phase2 ? 2 : 1,
            interval: 0.45,
            spreads: [0],
            w: 112,
            len: 30,
            speed: 355,
            warn: 0.42,
            dropPuddle: true,
            color: "#ff6b00",
            cause: "Сожжён волной расплавленного шлака",
          };
        } else if (atk === 2) {
          // Литейный прыжок с лужей лавы и ударным бубликом!
          b.jumpVel = 400;
          b.jumpsLeft = b.phase2 ? 1 : 0;
          b.jumpLandColor = "#ff7b00";
          b.jumpSpawnPuddle = true;
          b.jumpDonut = true;
          const jSpd = Math.min(350, Math.max(b.speed * 1.9, dist * 1.15));
          b.jumpVx = (dx / dist) * jSpd;
          b.jumpVy = (dy / dist) * jSpd;
          b.vx = b.jumpVx;
          b.vy = b.jumpVy;
          b.atkAngle = Math.atan2(b.jumpVy, b.jumpVx);
          b.atkWindup = 0;
          b._airSlowScaled = true;
          sfx.boss(b, "jump_takeoff");
        } else if (atk === 3) {
          // Дождь раскалённых наковален
          b.actType = "pillar_chase";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 7 : 5,
            interval: 0.22,
            r: 58,
            warn: 0.54,
            puddle: true,
            active: 1.25,
            color: "#ff9f1c",
            cause: "Смят падающей наковальней",
          };
        } else {
          // Метание 2 раскалённых молотов-бумерангов + дуговой луч горна
          for (const off of [-0.4, 0.4]) {
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + off) * 340,
              vy: Math.sin(baseA + off) * 340,
              r: 25,
              boomAt: 0.72,
              active: 1.75,
              timer: 0.26,
              rotSpeed: 14.0,
              style: "hammer",
              color: "#ff7b00",
              owner: b,
              cause: "Сокрушён летящим молотом Кузнеца",
            });
          }
          const dir = Math.random() < 0.5 ? 1 : -1;
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA - dir * 0.75,
            rotSpeed: dir * (b.phase2 ? 1.25 : 1.0),
            len: 1100,
            w: 32,
            timer: 0.64,
            active: 1.2,
            color: "#ff6b00",
            followOwner: true,
            owner: b,
            cause: "Расплавлен литейным лучом Кузнеца",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.45;
        }
      } else if (tier === 6) {
        // === ЭТАЖ VII: ИНКВИЗИТОР ЗАТМЕНИЯ (дождь клинков, колесо Затмения + столбы, прерываемый в спину Луч Суда, цепная кара, золотые полумесяцы) ===
        if (atk === 0) {
          b.actType = "sword_pins";
          b.actStep = 0;
          b.actTimer = 0.06;
          b.actData = {
            count: b.phase2 ? 6 : 5,
            interval: 0.22,
            color: "#f5c451",
          };
        } else if (atk === 1) {
          // Вращающийся солнечный крест + преследующие столбы света
          const dir = Math.random() < 0.5 ? 1 : -1;
          b.atkAngle = baseA;
          for (let k = 0; k < 4; k++) {
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + (Math.PI / 2) * k + Math.PI / 4,
              rotSpeed: dir * (b.phase2 ? 0.92 : 0.68),
              len: 1100,
              w: 20,
              timer: 0.66,
              active: 1.55,
              color: "#f5c451",
              followOwner: true,
              noFaceLock: true,
              owner: b,
              cause: "Осуждён крестом Затмения",
            });
          }
          b.actType = "pillar_chase";
          b.actStep = 0;
          b.actTimer = 0.45;
          b.actData = {
            count: 3,
            interval: 0.36,
            r: 48,
            warn: 0.54,
            color: "#ffd166",
            cause: "Испепелён столбом Затмения",
          };
        } else if (atk === 2) {
          // Луч Суда: можно ПРЕРВАТЬ ударом в спину!
          b.backstabBreak = true;
          this.addFloatText(b.x, b.y - b.r - 12, "БЕЙ В СПИНУ!", "#ffd166");
          const dir = Math.random() < 0.5 ? 1 : -1;
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA - dir * 0.4,
            rotSpeed: dir * (b.phase2 ? 0.95 : 0.72),
            len: 1100,
            w: 34,
            timer: 0.72,
            active: 1.55,
            color: "#c77dff",
            followOwner: true,
            owner: b,
            cause: "Испепелён лучом Суда Инквизитора",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.85;
        } else if (atk === 3) {
          // 2-тактная кара: притяжение -> центр -> золотой бублик!
          this.spawnBossPull({
            x: b.x,
            y: b.y,
            r: 320,
            force: 195,
            active: 0.9,
            color: "#c77dff",
            followOwner: true,
            owner: b,
          });
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 92,
            timer: 0.66,
            active: 0.24,
            color: "#c77dff",
            owner: b,
            cause: "Сокрушён печатью Затмения",
          });
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 92,
            r: 255,
            timer: 1.08,
            active: 0.28,
            color: "#f5c451",
            followOwner: true,
            owner: b,
            cause: "Осуждён кольцом Затмения",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.1;
        } else {
          // 2 быстрые золотые волны-полумесяцы
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 3 : 2,
            interval: 0.34,
            spreads: [0],
            w: 112,
            len: 24,
            speed: 420,
            warn: 0.34,
            color: "#ffd166",
            cause: "Рассечён волной Затмения",
          };
        }
      } else {
        // === ЭТАЖ VIII: ЛЕВИАФАН ПУСТОТЫ (ножницы+разлом, портальная решётка, 2-такт сингулярность, выпад-щупальца, самонаводящиеся сферы Бездны) ===
        if (atk === 0) {
          b.atkAngle = baseA;
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA - 0.85,
            rotSpeed: 1.08,
            len: 1100,
            w: 24,
            timer: 0.6,
            active: 1.15,
            color: "#f72585",
            followOwner: true,
            noFaceLock: true,
            owner: b,
            cause: "Поглощён лучом Левиафана",
          });
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA + 0.85,
            rotSpeed: -1.08,
            len: 1100,
            w: 24,
            timer: 0.6,
            active: 1.15,
            color: "#4cc9f0",
            followOwner: true,
            noFaceLock: true,
            owner: b,
            cause: "Поглощён лучом Левиафана",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.45;
        } else if (atk === 1) {
          // Портальная решётка из 3–4 лучей через всю арену
          const pairs = b.phase2 ? 4 : 3;
          for (let k = 0; k < pairs; k++) {
            const horiz = k % 2 === 0;
            if (horiz) {
              const py = k === 0 ? p.y : randRange(WALL_Y + 75, CANVAS_H - WALL_Y - 75);
              this.spawnBossBeam({
                x: WALL_X + 2,
                y: py,
                angle: 0,
                len: 1100,
                w: 26,
                timer: 0.64 + k * 0.11,
                active: 0.34,
                color: "#c77dff",
                owner: b,
                cause: "Разрезан портальным разломом Левиафана",
              });
            } else {
              const px = k === 1 ? p.x : randRange(WALL_X + 85, CANVAS_W - WALL_X - 85);
              this.spawnBossBeam({
                x: px,
                y: WALL_Y + 2,
                angle: Math.PI / 2,
                len: 1100,
                w: 26,
                timer: 0.64 + k * 0.11,
                active: 0.34,
                color: "#4cc9f0",
                owner: b,
                cause: "Разрезан портальным разломом Левиафана",
              });
            }
          }
          b.actType = "hold_beam";
          b.actTimer = 0.95;
        } else if (atk === 2) {
          // 2-тактная сингулярность: тянет -> центр -> внешнее кольцо
          this.spawnBossPull({
            x: b.x,
            y: b.y,
            r: 350,
            force: 225,
            active: 0.88,
            color: "#f72585",
            followOwner: true,
            owner: b,
          });
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 122,
            timer: 0.72,
            active: 0.26,
            color: "#f72585",
            owner: b,
            cause: "Раздавлен коллапсом Пустоты",
          });
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 118,
            r: 285,
            timer: 1.24,
            active: 0.28,
            color: "#4cc9f0",
            followOwner: true,
            owner: b,
            cause: "Смят обратной волной Пустоты",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.28;
        } else if (atk === 3) {
          // Стремительный выпад + 2 хлёста щупальцами (никогда не бьёт в пустоту!)
          b.actType = "lunge_cone";
          b.actStep = 0;
          b.actTimer = 0.45;
          b.actData = {
            spd: 510,
            stopDist: 115,
            coneR: 195,
            arc: 1.5,
            warn: 0.4,
            strikesLeft: b.phase2 ? 2 : 1,
            color: "#f72585",
            cause: "Раздавлен щупальцем Левиафана",
          };
        } else {
          // 2 (3 в Фазе II) преследующие сферы Пустоты (взрываются при исчезновении!)
          const cnt = b.phase2 ? 3 : 2;
          for (let k = 0; k < cnt; k++) {
            const a = baseA + (k - (cnt - 1) / 2) * 1.15;
            this.spawnBossOrbHazard({
              x: b.x + Math.cos(a) * 48,
              y: b.y + Math.sin(a) * 48,
              vx: Math.cos(a) * 185,
              vy: Math.sin(a) * 185,
              r: 22,
              speed: b.phase2 ? 205 : 175,
              homing: true,
              bounces: 2,
              explodeOnEnd: true,
              explodeR: 84,
              active: 3.4,
              timer: 0.25,
              style: "void_orb",
              color: "#c77dff",
              owner: b,
              cause: "Поглощён сферой Пустоты",
            });
          }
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
      this.activePacts && this.activePacts.has("titan") ? 0.76 : 1.0;
    const rage = (b.phase2 ? 0.72 : 1.0) * titanRate;

    if (b.bossStyle === "ancient") {
      b.x = CANVAS_W / 2;
      b.y = CANVAS_H / 2 - 20;
      b.vx = 0;
      b.vy = 0;
    }

    // Прыжок Соляриса
    if (b.jumpHeight > 0 || b.jumpVel !== 0) {
      const airDt = dt * slowMult;
      b._airSlowScaled = true;
      b.jumpHeight += b.jumpVel * airDt;
      b.jumpVel -= 840 * airDt;
      if (b.jumpHeight <= 0) {
        b.jumpHeight = 0;
        b.jumpVel = 0;
        b._airSlowScaled = false;
        b.jumpVx = undefined;
        b.jumpVy = undefined;
        pushOutOfObstacles(b, room);
        b.atkStrike = Math.max(b.atkStrike || 0, 0.32);
        this.shake(6.0, 0.22);
        sfx.boss(b, "jump_land");
        this.spawnBossZone({
          x: b.x,
          y: b.y,
          r: 96,
          timer: 0.04,
          active: 1.5,
          puddle: true,
          style: "lava",
          color: "#ff595e",
          owner: b,
          cause: "Испепелён ударом Соляриса",
        });
        this.spawnBossDonut({
          x: b.x,
          y: b.y,
          innerR: 94,
          r: 265,
          timer: 0.48,
          active: 0.28,
          color: "#ffb703",
          owner: b,
          cause: "Сожжён солнечным кольцом Соляриса",
        });
      } else {
        b.vx = b.jumpVx || 0;
        b.vy = b.jumpVy || 0;
        return;
      }
    }

    const activeHandled = this.tickBossActiveAction(b, dt, p, room, slowMult);
    if (!activeHandled && b.bossStyle !== "ancient") {
      const moveSpd = b.speed * slowMult * (b.bossStyle === "mother" ? 0.92 : 1.04);
      b.vx += (smart.x * moveSpd - b.vx) * Math.min(1, dt * 7);
      b.vy += (smart.y * moveSpd - b.vy) * Math.min(1, dt * 7);
    }

    b.phaseTimer -= dt * slowMult;
    if (b.phaseTimer <= 0 && !b.actType) {
      const atk = this.pickBossAttack(b, 5);
      const baseA = Math.atan2(dy, dx);
      b.phaseTimer = Math.max(0.55, 0.96 * rage);
      sfx.boss(b, "attack");

      if (b.bossStyle === "mother") {
        // === ФИНАЛ I: МАТРИАРХ КОКОНА ===
        if (atk === 0) {
          // Шёлковая гильотина: 4–5 быстрых перекрестных струн через арену
          const cnt = b.phase2 ? 5 : 4;
          for (let k = 0; k < cnt; k++) {
            const ang = (Math.PI * k) / cnt + (Math.random() - 0.5) * 0.22;
            const ox = clamp(p.x + (k === 0 ? 0 : randRange(-130, 130)), WALL_X + 42, CANVAS_W - WALL_X - 42);
            const oy = clamp(p.y + (k === 0 ? 0 : randRange(-100, 100)), WALL_Y + 42, CANVAS_H - WALL_Y - 42);
            // Точно находим точку входа луча на стене арены, чтобы шёлковая струна ВСЕГДА шла строго от стены до стены!
            const cA = Math.cos(ang);
            const sA = Math.sin(ang);
            let backD = 900;
            if (cA > 0.001) backD = Math.min(backD, (ox - (WALL_X + 2)) / cA);
            else if (cA < -0.001) backD = Math.min(backD, (CANVAS_W - WALL_X - 2 - ox) / -cA);
            if (sA > 0.001) backD = Math.min(backD, (oy - (WALL_Y + 2)) / sA);
            else if (sA < -0.001) backD = Math.min(backD, (CANVAS_H - WALL_Y - 2 - oy) / -sA);
            backD = Math.max(4, backD);
            this.spawnBossBeam({
              x: ox - cA * backD,
              y: oy - sA * backD,
              angle: ang,
              len: 1200,
              w: 18,
              timer: 0.64 + k * 0.1,
              active: 0.28,
              ground: true,
              color: "#ffccd5",
              owner: b,
              cause: "Разрезан шёлковой струной Матриарха",
            });
          }
          b.actType = "hold_beam";
          b.actTimer = 0.95;
        } else if (atk === 1) {
          // Яйца-резонаторы щита + немедленный натиск!
          const eggsNow = room.enemies.filter((x) => x && x.kind === "boss_egg").length;
          if (eggsNow < 2) {
            for (const s of [-1, 1]) {
              const ea = baseA + s * 1.45;
              this.spawnBossConstruct(room, b, "boss_egg", b.x + Math.cos(ea) * 145, b.y + Math.sin(ea) * 115, {
                name: "Яйцо-резонатор",
                hp: 46,
                r: 20,
                duration: 9.5,
                shieldsBoss: true,
                color: "#ff4d6d",
              });
            }
            this.addFloatText(b.x, b.y - b.r - 14, "РАЗБЕЙ РЕЗОНАТОРЫ!", "#ffccd5");
            sfx.boss(b, "summon");
          }
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.12;
          b.actData = {
            count: 2,
            interval: 0.36,
            spreads: [0],
            w: 105,
            len: 24,
            speed: 385,
            warn: 0.36,
            color: "#ff4d6d",
            cause: "Разрезан шёлковой волной Матриарха",
          };
        } else if (atk === 2) {
          // Быстрое обрушение коконов на пути игрока
          b.actType = "pillar_chase";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 6 : 5,
            interval: 0.22,
            r: 58,
            warn: 0.54,
            color: "#ff4d6d",
            cause: "Раздавлен падением кокона",
          };
        } else if (atk === 3) {
          // Королевский натиск: выпад вплотную -> широкий конус лапами -> шёлковый бублик!
          b.actType = "lunge_cone";
          b.actStep = 0;
          b.actTimer = 0.45;
          b.actData = {
            spd: 500,
            stopDist: 112,
            coneR: 195,
            arc: 1.65,
            warn: 0.42,
            followDonut: true,
            color: "#ff4d6d",
            donutColor: "#ffccd5",
            cause: "Разорван лапами Матриарха",
          };
        } else {
          // 2 преследующих веретена + муха поддержки
          if (room.enemies.length < 3) {
            const sxF = clamp(b.x + (b.x > CANVAS_W / 2 ? -60 : 60), WALL_X + 34, CANVAS_W - WALL_X - 34);
            const syF = clamp(b.y, WALL_Y + 34, CANVAS_H - WALL_Y - 34);
            room.enemies.push(createEnemy("fly", sxF, syF, this.floorIndex, 1, false));
          }
          for (const off of [-0.6, 0.6]) {
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + off) * 210,
              vy: Math.sin(baseA + off) * 210,
              r: 22,
              speed: 195,
              homing: true,
              bounces: 2,
              explodeOnEnd: true,
              explodeR: 82,
              active: 3.3,
              timer: 0.25,
              style: "crystal",
              color: "#ff758f",
              owner: b,
              cause: "Пронзён веретеном Матриарха",
            });
          }
        }
      } else if (b.bossStyle === "gwyn") {
        // === ФИНАЛ II: СОЛЯРИС, КОРОЛЬ ПЕПЛА ===
        if (atk === 0) {
          b.actType = "solaris_combo";
          b.actStep = 0;
          b.actTimer = 0.16;
          b.actData = {};
        } else if (atk === 1) {
          // Солнечный прыжок -> кратер + бублик огня
          b.jumpVel = 425;
          const jSpd = Math.min(370, Math.max(240, dist * 1.25));
          b.jumpVx = (dx / dist) * jSpd;
          b.jumpVy = (dy / dist) * jSpd;
          b.vx = b.jumpVx;
          b.vy = b.jumpVy;
          b.atkAngle = Math.atan2(b.jumpVy, b.jumpVx);
          b.atkWindup = 0;
          b._airSlowScaled = true;
          sfx.boss(b, "jump_takeoff");
        } else if (atk === 2) {
          // Огромные пылающие волны двуручника (2–3 подряд!)
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 3 : 2,
            interval: 0.34,
            spreads: [0],
            w: 118,
            len: 28,
            speed: 440,
            warn: 0.34,
            dropPuddle: true,
            color: "#ff9f1c",
            cause: "Испепелён волной клинка Соляриса",
          };
        } else if (atk === 3) {
          // Быстрый круговой срез лучом Зари
          const dir = Math.random() < 0.5 ? 1 : -1;
          this.spawnBossBeam({
            x: b.x,
            y: b.y,
            angle: baseA - dir * 1.05,
            rotSpeed: dir * (b.phase2 ? 1.55 : 1.25),
            len: 1100,
            w: 30,
            timer: 0.58,
            active: 1.35,
            color: "#ffb703",
            followOwner: true,
            owner: b,
            cause: "Испепелён клинком Соляриса",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.65;
        } else {
          // Небесное пламя — быстрая цепочка огненных столбов!
          b.actType = "pillar_chase";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 8 : 6,
            interval: 0.19,
            r: 56,
            warn: 0.5,
            puddle: true,
            active: 1.25,
            color: "#ff595e",
            cause: "Сожжён небесным пламенем Соляриса",
          };
        }
      } else if (b.bossStyle === "ancient") {
        // === ФИНАЛ III: АРХИТЕКТОР МОНОЛИТА ===
        if (atk === 0) {
          // Рунные пилоны + немедленная приливная волна!
          const pylonsNow = room.enemies.filter((x) => x && x.kind === "boss_pylon").length;
          if (pylonsNow < 2) {
            const axis = Math.random() < 0.5 ? 0 : Math.PI / 2;
            for (const s of [-1, 1]) {
              const px = CANVAS_W / 2 + Math.cos(axis) * s * 225;
              const py = CANVAS_H / 2 + Math.sin(axis) * s * 150;
              this.spawnBossConstruct(room, b, "boss_pylon", px, py, {
                name: "Рунный пилон",
                hp: 52,
                r: 22,
                duration: 12.0,
                shieldsBoss: true,
                shootTimer: 1.25,
                color: "#4cc9f0",
              });
            }
            this.addFloatText(b.x, b.y - b.r - 16, "СЛОМАЙ ПИЛОНЫ!", "#4cc9f0");
            sfx.boss(b, "summon");
          }
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 112,
            r: 325,
            timer: 0.68,
            active: 0.28,
            color: "#72efdd",
            owner: b,
            cause: "Стёрт кольцом Монолита",
          });
          b.actType = "hold_beam";
          b.actTimer = 0.72;
        } else if (atk === 1) {
          // 2-тактная шахматная матрица (белые -> чёрные!)
          b.actType = "chess_matrix";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = { startParity: Math.random() < 0.5 ? 0 : 1 };
        } else if (atk === 2) {
          // Вращающийся гироскоп лучей + 2 рикошетящие призмы-пилы!
          const beams = b.phase2 ? 4 : 3;
          const dir = Math.random() < 0.5 ? 1 : -1;
          for (let k = 0; k < beams; k++) {
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + 0.52 + (Math.PI * 2 * k) / beams,
              rotSpeed: dir * (b.phase2 ? 0.96 : 0.76),
              len: 1100,
              w: 22,
              timer: 0.68,
              active: 1.65,
              color: "#4cc9f0",
              owner: b,
              cause: "Разрезан гироскопом Монолита",
            });
          }
          for (const sgn of [-1, 1]) {
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + sgn * 0.9) * 285,
              vy: Math.sin(baseA + sgn * 0.9) * 285,
              r: 22,
              bounces: 3,
              active: 3.6,
              timer: 0.35,
              style: "crystal",
              color: "#ffd166",
              owner: b,
              cause: "Разрезан призмой Архитектора",
            });
          }
          b.actType = "hold_beam";
          b.actTimer = 1.85;
        } else if (atk === 3) {
          // Отталкивание -> внешнее кольцо -> внутренний удар
          this.spawnBossPull({
            x: b.x,
            y: b.y,
            r: 370,
            force: -235,
            active: 0.72,
            color: "#4cc9f0",
            owner: b,
          });
          this.spawnBossDonut({
            x: b.x,
            y: b.y,
            innerR: 122,
            r: 350,
            timer: 0.88,
            active: 0.28,
            color: "#72efdd",
            owner: b,
            cause: "Раздавлен внешним кольцом Обсерватории",
          });
          this.spawnBossZone({
            x: b.x,
            y: b.y,
            r: 132,
            timer: 1.42,
            active: 0.26,
            color: "#4cc9f0",
            owner: b,
            cause: "Стёрт ядром Обсерватории",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.48;
        } else {
          // 3 параллельных сканирующих лазерных барьера
          b.actType = "wave_barrage";
          b.actStep = 0;
          b.actTimer = 0.06;
          b.actData = {
            count: b.phase2 ? 3 : 2,
            interval: 0.38,
            spreads: [-0.28, 0.28],
            w: 88,
            len: 24,
            speed: 385,
            warn: 0.38,
            color: "#4cc9f0",
            cause: "Сметён барьером Монолита",
          };
        }
      } else {
        // === ФИНАЛ IV: АРХИВ БЕЗУМИЯ ===
        if (atk === 0) {
          // Зоны стабильности (Safe Nova) + волна-помеха по центру!
          const sideA = Math.random() * Math.PI;
          const sf1 = {
            x: clamp(CANVAS_W / 2 + Math.cos(sideA) * 190, WALL_X + 95, CANVAS_W - WALL_X - 95),
            y: clamp(CANVAS_H / 2 + Math.sin(sideA) * 125, WALL_Y + 95, CANVAS_H - WALL_Y - 95),
            r: b.phase2 ? 64 : 74,
          };
          const sf2 = {
            x: clamp(CANVAS_W / 2 - Math.cos(sideA) * 190, WALL_X + 95, CANVAS_W - WALL_X - 95),
            y: clamp(CANVAS_H / 2 - Math.sin(sideA) * 125, WALL_Y + 95, CANVAS_H - WALL_Y - 95),
            r: b.phase2 ? 64 : 74,
          };
          this.addFloatText(b.x, b.y - b.r - 16, "В ЗОНУ СТАБИЛЬНОСТИ!", "#80ed99");
          this.spawnBossSafeNova({
            safes: [sf1, sf2],
            timer: b.phase2 ? 1.15 : 1.32,
            active: 0.25,
            color: "#c77dff",
            owner: b,
            cause: "Стёрт волной Архива Безумия",
          });
          this.spawnBossLineWave({
            x: b.x,
            y: b.y,
            angle: baseA,
            w: 92,
            len: 24,
            speed: 340,
            timer: 0.35,
            active: 1.4,
            color: "#ff4d6d",
            owner: b,
            cause: "Рассечён сбоем Архива",
          });
          b.actType = "hold_beam";
          b.actTimer = 1.38;
        } else if (atk === 1) {
          // Миражи + быстрая серия фланговых блинков!
          const miragesNow = room.enemies.filter((x) => x && x.kind === "boss_mirage").length;
          if (miragesNow < 2) {
            for (const s of [-1, 1]) {
              const ma = baseA + s * 1.35;
              this.spawnBossConstruct(room, b, "boss_mirage", p.x + Math.cos(ma) * 170, p.y + Math.sin(ma) * 130, {
                name: "Мираж Архива",
                hp: 1,
                r: 26,
                duration: 6.5,
                shootTimer: 0.85,
                color: "#c77dff",
              });
            }
          }
          b.actType = "blink_cleave";
          b.actStep = 0;
          b.actTimer = 0.08;
          b.actData = {
            count: b.phase2 ? 3 : 2,
            interval: 0.62,
            blinkDist: 118,
            coneR: 175,
            arc: 1.45,
            warn: 0.42,
            color: "#c77dff",
            cause: "Рассечён иллюзией Архива",
          };
        } else if (atk === 2) {
          // Украденная страница: чередует 3 знаковых приёма других боссов!
          b._stolenIdx = ((b._stolenIdx || 0) + 1) % 3;
          if (b._stolenIdx === 0) {
            b.atkAngle = baseA;
            this.addFloatText(b.x, b.y - b.r - 14, "СТРАНИЦА: НОЖНИЦЫ!", "#ff4d6d");
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA - 0.88,
              rotSpeed: 1.12,
              len: 1100,
              w: 24,
              timer: 0.58,
              active: 1.2,
              color: "#ff4d6d",
              followOwner: true,
              noFaceLock: true,
              owner: b,
              cause: "Разрезан сбоем Архива",
            });
            this.spawnBossBeam({
              x: b.x,
              y: b.y,
              angle: baseA + 0.88,
              rotSpeed: -1.12,
              len: 1100,
              w: 24,
              timer: 0.58,
              active: 1.2,
              color: "#ffd166",
              followOwner: true,
              noFaceLock: true,
              owner: b,
              cause: "Разрезан сбоем Архива",
            });
            b.actType = "hold_beam";
            b.actTimer = 1.45;
          } else if (b._stolenIdx === 1) {
            this.addFloatText(b.x, b.y - b.r - 14, "СТРАНИЦА: ШЕСТЕРНИ!", "#ffd166");
            for (let k = 0; k < 3; k++) {
              const a = baseA + (k - 1) * 0.65;
              this.spawnBossOrbHazard({
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * 315,
                vy: Math.sin(a) * 315,
                r: 23,
                bounces: 3,
                active: 4.0,
                timer: 0.25,
                style: "saw",
                color: "#ffd166",
                owner: b,
                cause: "Разрезан украденной пилой Архива",
              });
            }
          } else {
            this.addFloatText(b.x, b.y - b.r - 14, "СТРАНИЦА: ПЕПЕЛ!", "#ff9f1c");
            b.actType = "wave_barrage";
            b.actStep = 0;
            b.actTimer = 0.05;
            b.actData = {
              count: 2,
              interval: 0.34,
              spreads: [-0.25, 0.25],
              w: 100,
              len: 26,
              speed: 410,
              warn: 0.34,
              color: "#ff9f1c",
              cause: "Испепелён украденной волной Архива",
            };
          }
        } else if (atk === 3) {
          // Гравитационный сбой: тянет к центру + взрыв + 4 диагональных разлома!
          this.spawnBossPull({
            x: CANVAS_W / 2,
            y: CANVAS_H / 2,
            r: 370,
            force: 205,
            active: 0.95,
            color: "#c77dff",
          });
          this.spawnBossZone({
            x: CANVAS_W / 2,
            y: CANVAS_H / 2,
            r: 112,
            timer: 0.78,
            active: 0.26,
            color: "#ff4d6d",
            owner: b,
            cause: "Стёрт сингулярностью Архива",
          });
          for (let k = 0; k < 4; k++) {
            this.spawnBossBeam({
              x: CANVAS_W / 2,
              y: CANVAS_H / 2,
              angle: Math.PI / 4 + (Math.PI / 2) * k,
              len: 1100,
              w: 22,
              timer: 0.78,
              active: 0.34,
              ground: true,
              color: "#4cc9f0",
              owner: b,
              cause: "Разрезан трещиной реальности",
            });
          }
          b.actType = "hold_beam";
          b.actTimer = 0.98;
        } else {
          // Печати гримуара + 2 самонаводящиеся сферы Бездны
          b.actType = "pillar_chase";
          b.actStep = 0;
          b.actTimer = 0.05;
          b.actData = {
            count: b.phase2 ? 7 : 5,
            interval: 0.2,
            r: 54,
            warn: 0.52,
            color: "#c77dff",
            cause: "Накрыт печатью Архива",
          };
          for (const off of [-0.55, 0.55]) {
            this.spawnBossOrbHazard({
              x: b.x,
              y: b.y,
              vx: Math.cos(baseA + off) * 200,
              vy: Math.sin(baseA + off) * 200,
              r: 22,
              speed: 195,
              homing: true,
              bounces: 2,
              explodeOnEnd: true,
              explodeR: 80,
              active: 3.2,
              timer: 0.25,
              style: "void_orb",
              color: "#ff4d6d",
              owner: b,
              cause: "Поглощён сферой Архива",
            });
          }
        }
      }
    }
  }

  updatePickupsAndPortals(dt, room) {
    const p = this.player;
    const living = this.getLivingPlayers();
    if (living.length === 0) return;

    // Если в комнате появились неразведённые пикапы (напр. из генератора или админки), разносим их по свободным местам
    if (room.pickups && room.pickups.some((pk) => pk && !pk._placedOk && !pk._magnetPull)) {
      separateRoomLoot(room);
    }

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
        } else if ((actor.soulHearts || 0) >= 5) {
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
      if (!this.isTutorial) {
        recordDiscovery(
          ped.item.id,
          nowSyns.map((syn) => syn.id),
        );
        if (unlockedSyns.length > 0) {
          unlockFeat("synergy_1", this.runUnlocks);
        }
      } else if (this.tutorial) {
        this.tutorial.itemsPicked = (this.tutorial.itemsPicked || 0) + 1;
      }

      const rarInfo = ITEM_RARITIES[ped.item.rarity] || ITEM_RARITIES.common;
      const stackSuffix = newStack > 1 ? ` ×${newStack}` : "";
      if (unlockedSyns.length > 0) {
        const syn = unlockedSyns[0];
        this.showBannerFor(
          actor,
          `СИНЕРГИЯ: ${syn.name.toUpperCase()}`,
          `${ped.item.name}${stackSuffix} • ${syn.desc}`,
          syn.color,
          "item",
        );
        this.spawnParticles(ped.x, ped.y, syn.color, 34, 210);
      } else {
        this.showBannerFor(
          actor,
          `${ped.item.name.toUpperCase()}${stackSuffix}`,
          `[${rarInfo.label}] ${ped.item.desc}`,
          ped.item.rarity === "legendary" || ped.item.rarity === "epic"
            ? rarInfo.color
            : ped.item.color,
          "item",
        );
        this.spawnParticles(ped.x, ped.y, rarInfo.color, 24, 170);
      }
      saveRunSnapshot(this, "item");
    }

    for (let i = room.pickups.length - 1; i >= 0; i--) {
      const pk = room.pickups[i];
      // 1. Анимация уже открытого сундука (крышка откидывается, тёплое сияние плавно гаснет, сундук остаётся на полу)
      if ((pk.kind === "chest_wood" || pk.kind === "chest_gold") && pk.opened) {
        if ((pk.openAnim || 0) < 1) {
          pk.openAnim = Math.min(1, (pk.openAnim || 0) + dt / 0.56);
        }
        if ((pk.openGlow || 0) > 0) {
          pk.openGlow = Math.max(0, pk.openGlow - dt);
          if (pk.openGlow > 0.2 && Math.random() < dt * 16) {
            const pScaleG = clamp((gameSettings.gfxParticles || 100) / 100, 0.25, 1.0);
            const maxPtG = Math.max(45, Math.round(140 * pScaleG));
            if (this.particles.length >= maxPtG) this.particles.shift();
            const isG = pk.kind === "chest_gold";
            this.particles.push({
              x: pk.x + randRange(-14, 14),
              y: pk.y + randRange(-8, 8),
              vx: randRange(-18, 18),
              vy: randRange(-18, 18),
              z: 18 + Math.random() * 10,
              vz: randRange(95, 165),
              r: isG ? 2.6 : 2.2,
              color: isG ? "#ffe066" : "#ffbe55",
              life: 0.42,
              maxLife: 0.42,
            });
          }
        }
        continue;
      }

      // 2. Анимация вылета предметов из сундука по 3D-дуге с лёгким отскоком при приземлении
      if ((pk.popDur || 0) > 0) {
        if ((pk.popDelay || 0) > 0) {
          pk.popDelay = Math.max(0, pk.popDelay - dt);
          if (pk.popDelay <= 0) {
            this.spawnParticles(pk.popFromX, pk.popFromY, pk.popGlowCol || "#ffd166", 4, 85);
          }
          continue;
        }
        pk.popT = (pk.popT || 0) + dt;
        const u = clamp(pk.popT / pk.popDur, 0, 1);
        const hProg = clamp(u / 0.88, 0, 1);
        const hEase = 1 - Math.pow(1 - hProg, 2.2);
        pk.x = pk.popFromX + (pk.popToX - pk.popFromX) * hEase;
        pk.y = pk.popFromY + (pk.popToY - pk.popFromY) * hEase;
        pk.popScale = clamp(0.42 + (pk.popT / 0.14) * 0.58, 0.42, 1);
        const peakH = pk.popHeight || 1.5;
        if (u <= 0.76) {
          const k = u / 0.76;
          pk.popZ = 0.52 * (1 - k) + 4 * k * (1 - k) * peakH;
        } else {
          if (!pk._bounced) {
            pk._bounced = true;
            this.spawnParticles(pk.x, pk.y, pk.popGlowCol || "#e9d8a6", 4, 65);
          }
          const b = (u - 0.76) / 0.24;
          pk.popZ = 4 * b * (1 - b) * (peakH * 0.22);
        }
        if (u >= 1) {
          pk.x = pk.popToX;
          pk.y = pk.popToY;
          pk.popZ = 0;
          pk.popScale = 1;
          pk.popDur = 0;
          delete pk.popFromX;
          delete pk.popFromY;
          delete pk.popToX;
          delete pk.popToY;
          delete pk.popT;
          delete pk.popHeight;
          delete pk._bounced;
          delete pk.popGlowCol;
        }
      }
      if ((pk.pickupDelay || 0) > 0) {
        pk.pickupDelay = Math.max(0, pk.pickupDelay - dt);
        continue;
      }

      if (!pk.price) {
        for (const pl of living) {
          if (!pl.magnet) continue;
          const canPull =
            (pk.kind === "coin" && p.coins < MAX_COINS) ||
            (pk.kind === "bomb" && p.bombs < MAX_BOMBS) ||
            (pk.kind === "heart" && pl.maxHp > 0 && pl.hp < pl.maxHp) ||
            (pk.kind === "soul_heart" && (pl.soulHearts || 0) < getMaxSoulHearts(pl));
          if (!canPull) continue;
          const dx = pl.x - pk.x,
            dy = pl.y - pk.y,
            d = Math.hypot(dx, dy);
          if (d > 4 && d < 220) {
            const pull = 310 * dt;
            pk.x += (dx / d) * pull;
            pk.y += (dy / d) * pull;
            pk._magnetPull = true;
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
          if (pk.kind === "shop_bomb" && room.type === "shop") room.shopBombSold = true;
          sfx.coin();
          this.addFloatText(pk.x, pk.y - 12, "+1 Бомба", "#cbd5e1");
        } else taken = false;
      } else if (pk.kind === "heart" || pk.kind === "shop_heart") {
        if (actor.maxHp > 0 && actor.hp < actor.maxHp) {
          actor.hp = Math.min(actor.maxHp, actor.hp + 2);
          if (pk.kind === "shop_heart" && room.type === "shop") room.shopHeartSold = true;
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
        if (actor.usableItem) {
          taken = false;
          const nowW = performance.now();
          if (!pk._fullWarnMs || nowW - pk._fullWarnMs > 1200) {
            pk._fullWarnMs = nowW;
            this.addFloatText(pk.x, pk.y - 16, "Карман занят!", "#ff595e");
          }
        } else {
          actor.usableItem = pk.usable;
          if (room.type === "shop") {
            if (!Array.isArray(room.shopUsableSold)) room.shopUsableSold = [false, false];
            const sIdx = pk.shopSlotIdx !== undefined ? pk.shopSlotIdx : (pk.x < CANVAS_W / 2 - 40 ? 0 : 1);
            room.shopUsableSold[sIdx] = true;
          }
          const usableKeyHint =
            actor.slot === 0 && !isMobileLayout()
              ? ` (Нажми ${typeof formatKeyCode === "function" ? formatKeyCode(keybinds.usable) : "F"})`
              : "";
          this.showBannerFor(
            actor,
            pk.usable.fullName.toUpperCase(),
            `${pk.usable.desc}${usableKeyHint}`,
            pk.usable.color,
            "item",
          );
        }
      } else if (pk.kind === "rune_dd") {
        actor.ddTimer = Math.max(actor.ddTimer || 0, 14);
        this.showBannerFor(
          actor,
          "РУНА ДВОЙНОГО УРОНА",
          "Урон x2 на 14 секунд!",
          "#4cc9f0",
          "item",
        );
      } else if (pk.kind === "rune_haste") {
        actor.hasteTimer = Math.max(actor.hasteTimer || 0, 12);
        this.showBannerFor(
          actor,
          "РУНА УСКОРЕНИЯ",
          "Максимальная скорость на 12 сек!",
          "#ff4d6d",
          "item",
        );
      } else if (pk.kind === "rune_regen") {
        actor.regenTimer = Math.max(actor.regenTimer || 0, 10);
        this.showBannerFor(
          actor,
          "РУНА РЕГЕНЕРАЦИИ",
          "Быстрое восстановление Маны и Выносл.!",
          "#52b788",
          "item",
        );
      } else if (pk.kind === "chest_wood" || pk.kind === "chest_gold") {
        // Плавное открытие сундука с фонтаном физических 3D-предметов по дуге — без лишних всплывающих надписей!
        const isGold = pk.kind === "chest_gold";
        taken = false;
        pk.opened = true;
        pk.openAnim = 0;
        pk.openGlow = isGold ? 1.15 : 0.88;
        sfx.chest();
        this.shake(isGold ? 3.2 : 2.1, 0.14);
        this.flashLight(isGold ? "#ffd166" : "#ff9f1c", 0.18);
        this.shockwaves.push({
          x: pk.x,
          y: pk.y,
          r: 10,
          maxR: isGold ? 82 : 58,
          color: isGold ? "#ffd166" : "#f4a261",
          life: 0.28,
          maxLife: 0.28,
        });
        // Искры и пыль, вылетающие вверх из-под откидывающейся крышки
        const pScaleC = clamp((gameSettings.gfxParticles || 100) / 100, 0.25, 1.0);
        const maxPtC = Math.max(45, Math.round(140 * pScaleC));
        const burstCnt = Math.max(4, Math.round((isGold ? 22 : 16) * pScaleC));
        if (this.particles.length + burstCnt > maxPtC) {
          this.particles.splice(0, Math.min(this.particles.length, this.particles.length + burstCnt - maxPtC));
        }
        for (let bi = 0; bi < burstCnt; bi++) {
          const ba = (Math.PI * 2 * bi) / burstCnt + randRange(-0.2, 0.2);
          const bSpd = randRange(55, isGold ? 175 : 135);
          this.particles.push({
            x: pk.x + Math.cos(ba) * 6,
            y: pk.y + Math.sin(ba) * 6,
            vx: Math.cos(ba) * bSpd,
            vy: Math.sin(ba) * bSpd,
            z: 16 + Math.random() * 10,
            vz: randRange(130, 250),
            r: bi % 3 === 0 ? 3.2 : 2.2,
            color: bi % 2 === 0 ? (isGold ? "#ffe066" : "#f4a261") : "#fff3b0",
            life: randRange(0.32, 0.56),
            maxLife: 0.56,
          });
        }

        const drops = [];
        const coinCount = isGold ? randInt(2, 3) : randInt(1, 2);
        for (let ci = 0; ci < coinCount; ci++) drops.push("coin");
        if (isGold) {
          if (Math.random() < 0.55) drops.push("soul_heart");
          if (Math.random() < 0.52) {
            drops.push("bomb");
          } else {
            const runes = ["rune_dd", "rune_haste", "rune_regen"];
            drops.push(runes[randInt(0, 2)]);
          }
        } else {
          const wr = Math.random();
          if (wr < 0.4) drops.push("bomb");
          else if (wr < 0.8) drops.push("heart");
          else drops.push("coin");
        }

        const dropColors = {
          coin: "#ffd166",
          bomb: "#cbd5e1",
          heart: "#ff595e",
          soul_heart: "#4cc9f0",
          rune_dd: "#4cc9f0",
          rune_haste: "#ff4d6d",
          rune_regen: "#52b788",
        };
        const awayFromPlayer = Math.atan2(pk.y - actor.y, pk.x - actor.x);
        const spreadSpan = Math.min(Math.PI * 1.65, Math.max(1.2, (drops.length - 1) * 0.72));
        for (let di = 0; di < drops.length; di++) {
          const dKind = drops[di];
          const frac = drops.length === 1 ? 0 : di / (drops.length - 1) - 0.5;
          const a = awayFromPlayer + frac * spreadSpan + randRange(-0.18, 0.18);
          const distPop = randRange(54, 78);
          const wantX = pk.x + Math.cos(a) * distPop;
          const wantY = pk.y + Math.sin(a) * distPop;
          const landPos = findNonOverlappingLootPos(room, wantX, wantY, {
            isBig: false,
            minPickupDist: 42,
            obsPad: 20,
          });
          const delay = 0.08 + di * 0.07;
          const dur = randRange(0.46, 0.56);
          room.pickups.push({
            kind: dKind,
            x: pk.x,
            y: pk.y,
            popFromX: pk.x,
            popFromY: pk.y,
            popToX: landPos.x,
            popToY: landPos.y,
            popDelay: delay,
            popT: 0,
            popDur: dur,
            popHeight: randRange(1.35, 1.85),
            popZ: 0.52,
            popScale: 0.42,
            popGlowCol: dropColors[dKind] || "#ffd166",
            pickupDelay: delay + dur + 0.12,
            _placedOk: true,
          });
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
          saveRunSnapshot(this, "forge");
          break;
        }
      }
    }

    if (room.trapdoor) {
      if (room.trapdoor.closed) {
        room.trapdoor.openAnim = 0;
      } else {
        if ((room.trapdoor.openAnim ?? 1) < 1) {
          room.trapdoor.openAnim = Math.min(1, (room.trapdoor.openAnim || 0) + dt / 0.85);
        }
        if (room.trapdoor.readyTimer > 0) room.trapdoor.readyTimer -= dt;
        else if (
          living.some(
            (a) =>
              Math.hypot(a.x - room.trapdoor.x, a.y - room.trapdoor.y) <
              28,
          )
        ) {
        if (this.isTutorial) {
          completeTutorialRun();
          return;
        }
        const nextFloorIdx = this.floorIndex + 1;
        if (window.YANDEX_BUILD && window.YaBridge && this.netRole === "none" && nextFloorIdx >= 2) {
          room.trapdoor.readyTimer = 99;
          this._floorTransitionPending = true;
          window.YaBridge.showInterstitial(() => {
            this._floorTransitionPending = false;
            if (window.game === this && gameState === STATE.PLAYING) {
              this.loadFloor(nextFloorIdx);
            } else if (room && room.trapdoor) {
              room.trapdoor.readyTimer = 0.8;
            }
          });
        } else {
          this.loadFloor(nextFloorIdx);
        }
        return;
        }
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
      room.bombs = this.bombs;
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
        const isMobAltar = typeof isMobileLayout === "function" && isMobileLayout();
        const rKeyAltar =
          typeof formatKeyCode === "function" && typeof keybinds !== "undefined"
            ? formatKeyCode(keybinds.reroll)
            : "G";
        const subMap = {
          blood: "Пожертвуй здоровьем ради редкого артефакта",
          challenge: isMobAltar
            ? "Встань в круг обелиска, чтобы начать волну чемпионов"
            : `Встань в круг обелиска (или ${rKeyAltar}), чтобы начать волну чемпионов`,
          forge:
            this.netRole !== "none"
              ? "Выбери одно из двух благословений для всего отряда"
              : "Выбери одно из двух благословений",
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
        if (!pl.flying && !pl.isGhost) pushOutOfObstacles(pl, nextRoom);
        pl.vx = 0;
        pl.vy = 0;
        pl.rollTimer = 0;
        pl.posHistory = [];
        pl.mantleActive = !!pl.holyMantle;
        pl.runeArmorActive = !!pl.runeArmor;
        pl._mirageRoomHeals = 0;
        if (!wasVisited && !pl.isGhost && pl.tarrasque) {
          if (pl.maxHp > 0 && pl.hp < pl.maxHp) {
            pl.hp++;
            this.addFloatText(pl.x, pl.y - 26, "+0.5♥ ЖИВОЕ СЕРДЦЕ", "#ff4d6d");
          } else if (pl.maxHp === 0 && addSoulHearts(pl, 1) > 0) {
            this.addFloatText(pl.x, pl.y - 26, "+0.5 ДУШИ ЖИВОЕ СЕРДЦЕ", "#4cc9f0");
          }
        }
      }

      this.tears = [];
      this.beams = [];
      this.enemyShots = [];
      if (!Array.isArray(nextRoom.bombs)) nextRoom.bombs = [];
      for (const bm of nextRoom.bombs) {
        if (bm && bm.fuse < 0.35) bm.fuse = 0.35;
      }
      this.bombs = nextRoom.bombs;
      this.shockwaves = [];
      this.lightningArcs = [];
      this.particles = [];
      this.abilityVfx = [];
      this.hazards = [];
      this.dyingEnemies = [];
      this.roomTransition = 0.22;
      this.roomGraceTimer = nextRoom.enemies.length > 0 ? 0.5 : 0;
      this.timeFreezeTimer = 0;
      saveRunSnapshot(this, "room_enter");
      return true;
    };

    // Вход в дверь только когда герой направленно заходит в проём (а не просто скользит вдоль стены)
    const wantsDir = (a, dx, dy) => {
      const ix = a._moveInX || 0;
      const iy = a._moveInY || 0;
      const ilen = Math.hypot(ix, iy);
      if (ilen < 0.25) return false;
      const dot = (ix * dx + iy * dy) / ilen;
      return dot >= 0.62;
    };
    if (
      check(
        "N",
        (a) =>
          a.y <= WALL_Y + a.r + 3 &&
          Math.abs(a.x - CANVAS_W / 2) < 28 &&
          wantsDir(a, 0, -1),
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
          Math.abs(a.x - CANVAS_W / 2) < 28 &&
          wantsDir(a, 0, 1),
        CANVAS_W / 2,
        WALL_Y + p.r + 24,
      )
    )
      return;
    if (
      check(
        "W",
        (a) =>
          a.x <= WALL_X + a.r + 3 &&
          Math.abs(a.y - CANVAS_H / 2) < 28 &&
          wantsDir(a, -1, 0),
        CANVAS_W - WALL_X - p.r - 24,
        CANVAS_H / 2,
      )
    )
      return;
    check(
      "E",
      (a) =>
        a.x >= CANVAS_W - WALL_X - a.r - 3 &&
        Math.abs(a.y - CANVAS_H / 2) < 28 &&
        wantsDir(a, 1, 0),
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
    if (p.runeArmorActive) {
      p.runeArmorActive = false;
      p.invuln = 0.85;
      sfx.bkb();
      this.spawnParticles(p.x, p.y, "#ffd166", 18, 155);
      this.shockwaves.push({
        x: p.x,
        y: p.y,
        r: 10,
        maxR: 62,
        color: "#ffd166",
        life: 0.24,
        maxLife: 0.24,
      });
      this.addFloatText(p.x, p.y - 24, "РУННАЯ БРОНЯ!", "#ffd166");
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
      p.invuln = 0.45;
      if (p.mirrorSustain) {
        p._mirageDodges = (p._mirageDodges || 0) + 1;
        if (p._mirageDodges >= 3) {
          p._mirageDodges = 0;
          this.triggerMirageVeilHeal(p);
        }
      }
      return;
    }
    p.invuln = this.activePacts && this.activePacts.has("fragile") ? 0.6 : 1.0;
    p.hurtBlink = p.invuln;
    p.hurtAnim = 0.24;
    this.roomDamageTaken = true;
    this.combo = 0;
    this.comboTimer = 0;
    this.shake(7.2, 0.24);
    this.flashLight("#e63946", 0.2);
    sfx.hurt();
    this.spawnParticles(p.x, p.y, "#e63946", 16, 150);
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
          baseR: 8,
          life: 0.9,
          maxLife: 0.9,
          bounces: 0,
          hitSet: new Set(),
          poison: true,
          shape: "thorn",
          color: "#80ed99",
          bonusDmg: (12 + p.damage * 1.8) * (p.synergies && p.synergies.has("thorn_juggernaut") ? 2 : 1),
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

    if (
      this.isTutorial &&
      ((p.maxHp > 0 && p.hp <= 1 && p.soulHearts <= 0) ||
        (p.maxHp === 0 && (p.soulHearts || 0) <= 1))
    ) {
      if (p.maxHp > 0) {
        p.hp = Math.min(p.maxHp, Math.max(2, Math.min(p.maxHp, 4)));
      } else {
        p.soulHearts = Math.max(4, p.soulHearts || 0);
      }
      p.invuln = 1.5;
      if ((p.estus || 0) <= 0) p.estus = 1;
      this.addFloatText(p.x, p.y - 30, "УЧЕБНАЯ ЗАЩИТА!", "#80ed99");
      return;
    }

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
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer <= 0) this.shakeMag = 0;
    }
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
    this.updateAbilityVfx(dt, this.currentRoom);
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  reviveFromRewardedAd() {
    if (this.reviveUsed || this.netRole !== "none" || this.isTutorial) return false;
    const p = this.player;
    if (!p) return false;
    this.reviveUsed = true;
    if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
    p.isGhost = false;
    p.animState = null;
    p.deathFall = 0;
    if (p.maxHp > 0) {
      p.hp = Math.min(p.maxHp, Math.max(4, Math.ceil(p.maxHp * 0.5)));
      p.soulHearts = Math.max(p.soulHearts || 0, 2);
    } else {
      p.soulHearts = Math.max(4, p.soulHearts || 0);
    }
    clampPlayerResources(p);
    p.invuln = 3.0;
    p.hurtBlink = 0;
    p.mana = p.maxMana;
    p.stamina = p.maxStamina;
    p.vx = 0;
    p.vy = 0;
    this.endAnimKind = null;
    this.endAnimTimer = 0;
    this.endAnimElapsed = 0;
    this.enemyShots = [];
    this.hazards = [];
    document.getElementById("btn-death-revive")?.classList.add("hidden");
    document.getElementById("death-screen")?.classList.add("hidden");
    gameState = STATE.PLAYING;
    music.setDuck(1.0);
    sfx.item();
    this.spawnParticles(p.x, p.y, "#80ed99", 30, 200);
    this.shockwaves.push({
      x: p.x,
      y: p.y,
      r: 14,
      maxR: 260,
      color: "#80ed99",
      life: 0.45,
      maxLife: 0.45,
    });
    this.addFloatText(p.x, p.y - 32, "ВТОРОЙ ШАНС!", "#80ed99");
    window.YaBridge?.gameplayStart();
    saveRunSnapshot(this, "revive");
    this.updateHUD();
    return true;
  }

  syncDeathReviveButton() {
    const restartBtn = document.getElementById("btn-restart");
    if (!restartBtn || !restartBtn.parentElement) return;
    let revBtn = document.getElementById("btn-death-revive");
    const canRevive =
      !!window.YANDEX_BUILD &&
      !!window.YaBridge &&
      (!window.YaBridge.canShowRewarded || window.YaBridge.canShowRewarded()) &&
      !this.reviveUsed &&
      !this.isTutorial &&
      this.netRole === "none";

    if (!canRevive) {
      if (revBtn) {
        revBtn.disabled = true;
        revBtn.classList.add("hidden");
      }
      return;
    }
    if (!revBtn) {
      revBtn = document.createElement("button");
      revBtn.type = "button";
      revBtn.id = "btn-death-revive";
      revBtn.className = "btn";
      revBtn.innerHTML =
        '<svg class="ad-icon" viewBox="0 0 24 24" aria-hidden="true">' +
        '<rect x="2" y="4" width="20" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/>' +
        '<polygon points="10,8.5 16.5,12 10,15.5" fill="currentColor"/>' +
        "</svg><span>Второй шанс (реклама)</span>";
      restartBtn.parentElement.insertBefore(revBtn, restartBtn);
      revBtn.addEventListener("click", () => {
        if (!window.game || window.game.reviveUsed || gameState !== STATE.DEAD) return;
        revBtn.disabled = true;
        window.YaBridge.showRewarded(
          () => {},
          (rewarded) => {
            if (rewarded && window.game && gameState === STATE.DEAD) {
              window.game.reviveFromRewardedAd();
            } else if (revBtn) {
              revBtn.disabled = false;
            }
          },
        );
      });
    }
    revBtn.disabled = false;
    revBtn.classList.remove("hidden");
  }

  applyEndScreenScore(prefix, runScore) {
    const score = Math.max(0, Math.floor(Number(runScore) || 0));
    const fmt = (v) =>
      typeof formatScoreNum === "function"
        ? formatScoreNum(v)
        : Math.max(0, Math.floor(Number(v) || 0)).toLocaleString("ru-RU");

    const barEl = document.getElementById(`${prefix}-score-bar`);
    const valEl = document.getElementById(`${prefix}-score-val`);
    const bestEl = document.getElementById(`${prefix}-score-best`);
    const newEl = document.getElementById(`${prefix}-score-new`);

    if (this.isTutorial) {
      if (barEl) barEl.classList.add("hidden");
      return { score: 0, best: trialsProfile.bestScore || 0, isNewRecord: false };
    }

    const prevBest = Math.max(0, Math.floor(Number(trialsProfile.bestScore) || 0));
    let isNewRecord = false;
    if (score > 0 && score > prevBest) {
      trialsProfile.bestScore = score;
      this._runRecordScore = score;
      isNewRecord = true;
      saveTrialsProfile();
    } else if (
      score > 0 &&
      this._runRecordScore > 0 &&
      score >= this._runRecordScore &&
      score >= prevBest
    ) {
      isNewRecord = true;
    }

    const shownBest = Math.max(prevBest, trialsProfile.bestScore || 0, score);
    if (barEl) {
      barEl.classList.remove("hidden");
      barEl.classList.toggle("is-record", isNewRecord);
    }
    if (valEl) valEl.textContent = fmt(score);
    if (bestEl) bestEl.textContent = fmt(shownBest);
    if (newEl) newEl.classList.toggle("hidden", !isNewRecord);

    return { score, best: shownBest, isNewRecord };
  }

  showDeath(cause) {
    gameState = STATE.DEAD;
    window.YaBridge?.gameplayStop();
    if (this.netRole !== "client") {
      clearRunSave(this.netRole === "host" ? "coop" : "solo");
    }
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
    this.shake(5.5, 0.26);
    this.flashLight("#ff2a5f", 0.45);
    for (const pl of this.getAllPlayers()) {
      if (!pl) continue;
      pl.animState = "dead";
      pl.deathFall = 0;
      pl.vx = 0;
      pl.vy = 0;
      pl.invuln = 0;
      pl.hurtBlink = 0;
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
    if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
    net.prepareDeathLobby(this, true);
    this.syncDeathReviveButton();
    const deathRunScore = (this.floorIndex + 1) * 1000 + (this.kills || 0);
    this.applyEndScreenScore("death", deathRunScore);
    window.YaBridge?.scheduleCloudSave(true);
    if (!this.isTutorial) {
      window.YaBridge?.submitScore(deathRunScore);
    }
    if (this.netRole === "host") {
      net.sendDeath(cause, this);
    }
  }

  showVictory(end) {
    gameState = STATE.VICTORY;
    window.YaBridge?.gameplayStop();
    const victoryRunScore = (this.floorIndex + 2) * 1500 + (this.kills || 0);
    this.applyEndScreenScore("victory", victoryRunScore);
    if (this.netRole !== "client") {
      clearRunSave(this.netRole === "host" ? "coop" : "solo");
    }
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
    }
    if (!this.winRecorded) {
      this.winRecorded = true;
      trialsProfile.wins = (trialsProfile.wins || 0) + 1;
      const heat = getHeatLevel(this.activePacts);
      if (heat > (trialsProfile.bestHeatWin || 0)) {
        trialsProfile.bestHeatWin = heat;
      }
      unlockFeat("victory_1", this.runUnlocks);
      if (unlocked.length >= 2) unlockFeat("endings_2", this.runUnlocks);
      if (heat >= 3) unlockFeat("heat_3_win", this.runUnlocks);
      if (heat >= 5) unlockFeat("heat_5_win", this.runUnlocks);
      saveTrialsProfile();
    }
    window.YaBridge?.scheduleCloudSave(true);
    if (!this.isTutorial) {
      window.YaBridge?.submitScore(victoryRunScore);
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
    if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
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
    const viewSz = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth, h: window.innerHeight };
    ctx.clearRect(0, 0, viewSz.w, viewSz.h);
    const transFogNow =
      this.renderer3d && typeof this.renderer3d.getTransitionFogStrength === "function"
        ? this.renderer3d.getTransitionFogStrength()
        : 0;
    if (transFogNow < 0.55) {
      this.renderEnemyHealthBars();
      this.renderBrimChargeBar();
      this.renderOnlineSelfIndicator();
    this.renderCoopRestartIndicators();
    }

    const mobileView = isMobileLayout();
    const ftMaxW = Math.min(mobileView ? 190 : 320, viewSz.w - 28);
    const ftLineH = mobileView ? 13 : 22;
    const ftGap = mobileView ? 3 : 6;
    const ftFont = mobileView
      ? "800 11px Rubik, sans-serif"
      : "800 19px Rubik, sans-serif";

    if (this.floatingTexts.length > 0) {
      ctx.save();
      ctx.font = ftFont;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#120a0d";
      ctx.lineWidth = mobileView ? 2.4 : 4.2;

      const ftItems = [];
      for (const ft of this.floatingTexts) {
        const pos = this.renderer3d
          ? this.renderer3d.projectTo2D(ft.x, ft.y, 32)
          : { x: ft.x, y: ft.y };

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
        const drawX = clamp(
          pos.x,
          maxLW / 2 + 12,
          Math.max(maxLW / 2 + 12, viewSz.w - maxLW / 2 - 12),
        );
        const totalH = lines.length * ftLineH;
        ftItems.push({
          ft,
          lines,
          drawX,
          centerY: pos.y,
          halfW: maxLW / 2,
          totalH,
        });
      }

      // Разводим пересекающиеся всплывающие тексты по вертикали (старые поднимаются выше новых)
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let i = ftItems.length - 1; i >= 0; i--) {
          const newer = ftItems[i];
          for (let j = i - 1; j >= 0; j--) {
            const older = ftItems[j];
            if (Math.abs(newer.drawX - older.drawX) >= newer.halfW + older.halfW + 10) {
              continue;
            }
            const minDistY = (newer.totalH + older.totalH) / 2 + ftGap;
            const dy = newer.centerY - older.centerY;
            if (dy < minDistY && dy > -minDistY) {
              older.centerY = newer.centerY - minDistY;
              moved = true;
            }
          }
        }
        if (!moved) break;
      }

      for (const item of ftItems) {
        const cy = Math.max(12 + item.totalH / 2, item.centerY);
        const startY = cy - ((item.lines.length - 1) * ftLineH) / 2;
        ctx.globalAlpha = clamp(item.ft.life * 1.4, 0, 1);
        ctx.fillStyle = item.ft.color;
        item.lines.forEach((ln, idx) => {
          const ly = startY + idx * ftLineH;
          ctx.strokeText(ln, item.drawX, ly);
          ctx.fillText(ln, item.drawX, ly);
        });
      }
      ctx.restore();
    }

    const fullMapOpen = isActionDown("map") || touchMapOpen;
    if (!fullMapOpen) this.renderItemPreview();
    else cachedHudRects.previewBottom = 0;
    this.renderIsaacHUD();
    if (fullMapOpen) this.renderFullMap();
    this.renderMinimap();

    if (this.roomTransition > 0 && transFogNow <= 0.01) {
      const a = clamp((this.roomTransition / 0.22) * 0.56, 0, 0.56);
      ctx.save();
      ctx.fillStyle = `rgba(8, 6, 12, ${a.toFixed(3)})`;
      ctx.fillRect(0, 0, viewSz.w, viewSz.h);
      ctx.restore();
    }
    if (!gameSettings.gfxPostFx && transFogNow > 0.01) {
      const w = viewSz.w, h = viewSz.h;
      ctx.save();
      const innerR = Math.max(0, Math.min(w, h) * 0.32 * (1 - transFogNow));
      const gr = ctx.createRadialGradient(w * 0.5, h * 0.5, innerR, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      const midA = clamp(transFogNow * 1.05, 0, 1);
      const edgeA = clamp(transFogNow * 1.18, 0, 1);
      gr.addColorStop(0, `rgba(48, 34, 33, ${midA.toFixed(3)})`);
      gr.addColorStop(1, `rgba(22, 16, 17, ${edgeA.toFixed(3)})`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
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
          rm.pickups.some((pk) => (pk.kind === "chest_wood" || pk.kind === "chest_gold") && !pk.opened)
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

    // Коридоры между соединёнными комнатами (рисуем каждое ребро ровно 1 раз без наложений)
    const drawnMiniEdges = new Set();
    miniCtx.lineWidth = 2.2;
    for (const [k, room] of visible) {
      const x1 = cx + (room.gx - cur.gx) * stepX;
      const y1 = cy + (room.gy - cur.gy) * stepY;
      for (const d of Object.values(room.doors)) {
        if (!d || !d.opened) continue;
        const nb = this.rooms.get(d.targetKey);
        if (!nb) continue;
        if (nb.type === "secret" && !nb.secretFound) continue;
        const eKey = k < d.targetKey ? `${k}|${d.targetKey}` : `${d.targetKey}|${k}`;
        if (drawnMiniEdges.has(eKey)) continue;
        drawnMiniEdges.add(eKey);
        const x2 = cx + (nb.gx - cur.gx) * stepX;
        const y2 = cy + (nb.gy - cur.gy) * stepY;
        miniCtx.strokeStyle =
          d.secret || room.type === "secret" || nb.type === "secret"
            ? "rgba(199, 125, 255, 0.78)"
            : "rgba(244, 234, 220, 0.36)";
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
          room.pickups.some((pk) => (pk.kind === "chest_wood" || pk.kind === "chest_gold") && !pk.opened));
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

    // --- ЛЕВАЯ ПАНЕЛЬ ХАРАКТЕРИСТИК ---
    const stats = [
      { lbl: "СКОР.", val: (p.speed / 235).toFixed(2), col: "#80ed99" },
      { lbl: "АТК/С", val: p.fireRate.toFixed(2), col: "#74c7ff" },
      {
        lbl: "УРОН",
        val: (this.getEffectiveDamage(p) * (p.ddTimer > 0 ? 2 : 1)).toFixed(2),
        col: p.ddTimer > 0 ? "#66e3ff" : "#ffd166",
      },
      {
        lbl: "КРИТ",
        val: `${Math.round(p.critChance * 100)}%`,
        col: "#ff595e",
      },
    ];
    if (p.evasion > 0) {
      stats.push({
        lbl: "УКЛ.",
        val: `${Math.round(p.evasion * 100)}%`,
        col: "#95d5b2",
      });
    }

    const mobile = isMobileLayout();
    if (mobile) {
      // Компактные характеристики на телефонах, чтобы не наезжать на плашку союзника и кнопку Бомбы
      const shortMob = window.innerHeight <= 360;
      const colsS = this.isTutorial ? 1 : 2;
      const rowsS = Math.ceil(stats.length / colsS);
      const colW = shortMob ? 60 : 66;
      const rowH = shortMob ? 11.5 : 12.5;
      const hudBotL = cachedHudRects.hudBottom || 40;
      const sx = 6,
        sy = Math.max(36, hudBotL + 4);
      const boxW = colsS * colW + 10;
      const boxH = rowsS * rowH + (shortMob ? 6 : 7);
      const newStatsBot = Math.round(sy + boxH);
      const pEl = document.getElementById("hud-party-panel");
      const wantPartyTop = `${newStatsBot + 6}px`;
      if (cachedHudRects.statsBottom !== newStatsBot) {
        cachedHudRects.statsBottom = newStatsBot;
        if (pEl && !pEl.classList.contains("hidden")) {
          pEl.style.top = wantPartyTop;
        }
      } else if (pEl && !pEl.classList.contains("hidden") && pEl.style.top !== wantPartyTop) {
        pEl.style.top = wantPartyTop;
      }

      ctx.fillStyle = "rgba(14, 16, 21, 0.68)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.lineWidth = 1;
      drawRoundRect(ctx, sx, sy, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = shortMob ? "700 8.5px Rubik, sans-serif" : "700 9.2px Rubik, sans-serif";
      ctx.textBaseline = "middle";
      stats.forEach((st, idx) => {
        const cIdx = idx % colsS;
        const rIdx = Math.floor(idx / colsS);
        const cx = sx + 5 + cIdx * colW;
        const cy = sy + (shortMob ? 3 : 3.5) + rIdx * rowH + rowH / 2;
        ctx.textAlign = "left";
        ctx.fillStyle = st.col;
        ctx.fillText(st.lbl, cx, cy);
        ctx.textAlign = "right";
        ctx.fillStyle = "#f8efe2";
        ctx.fillText(st.val, cx + colW - 5, cy);
      });
    } else {
      const sx = 14,
        rowH = 26,
        boxW = 118,
        padX = 10,
        padY = 8;
      const boxH = stats.length * rowH + padY * 1.4;
      let minSy =
        cachedHudRects.partyBottom > 0
          ? Math.max(215, cachedHudRects.partyBottom + 16 + padY)
          : 215;
      if (cachedHudRects.previewBottom > 0) {
        minSy = Math.max(minSy, cachedHudRects.previewBottom + 10 + padY);
      }
      const maxSy = Math.max(120, window.innerHeight - boxH - 86);
      const sy = Math.min(minSy, maxSy);
      cachedHudRects.statsBottom = Math.round(sy - padY + boxH);
      ctx.fillStyle = "rgba(14, 16, 21, 0.66)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.lineWidth = 1;
      drawRoundRect(ctx, sx, sy - padY, boxW, boxH, 10);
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
      const hudViewW = typeof getViewSize === "function" ? getViewSize().w : window.innerWidth;
      const bPad = mobile ? 4 : 6;
      let cols = mobile ? 4 : 2;
      let cell = mobile ? (window.innerHeight <= 360 ? 19 : 22) : 32;
      let iconSz = mobile ? (window.innerHeight <= 360 ? 14 : 16) : 24;
      let startY = mobile ? Math.max(36, (cachedHudRects.hudBottom || 38) + 4) : 112;
      let placeLeftOfFps = false;

      if (!mobile) {
        const tmpStartX = hudViewW - cols * cell - 18;
        if (cachedHudRects.hudBottom > 0 && cachedHudRects.hudRight > tmpStartX - 16) {
          startY = Math.max(startY, cachedHudRects.hudBottom + 10);
        }
        if (gameSettings.showFps && cachedHudRects.fpsBottom > 0) {
          startY = Math.max(startY, cachedHudRects.fpsBottom + 10);
        }
      } else {
        // Замеряем реальную свободную высоту над правой дугой кнопок (Стазис) — 0 наложений!
        let rTop = cachedHudRects.rightControlsTop || 0;
        if (!rTop) {
          const ab0 = document.getElementById("ab-wrap-0");
          if (ab0) {
            const rc = ab0.getBoundingClientRect();
            if (rc.height > 0 && rc.top > 0) rTop = Math.round(rc.top);
          }
        }
        const rightLimitY = (rTop > 40 ? rTop : window.innerHeight - 132) - 6;
        const fpsActive = !!(gameSettings.showFps && cachedHudRects.fpsBottom > 0);
        const yBelowFps = fpsActive ? Math.max(startY, cachedHudRects.fpsBottom + 5) : startY;
        const availBelowFps = rightLimitY - yBelowFps - bPad * 2;
        if (availBelowFps >= cell * 2) {
          startY = yBelowFps;
        } else if (availBelowFps >= 18) {
          // 1 аккуратная строка под FPS, чтобы вообще не касаться кнопки Стазис!
          startY = yBelowFps;
          cols = 5;
          cell = clamp(Math.floor(availBelowFps), 17, 21);
          iconSz = Math.max(12, cell - 5);
        } else {
          // Сверхнизкий экран: ставим 1 строку предметов слева от счётчика FPS на самом верху!
          placeLeftOfFps = fpsActive && (cachedHudRects.fpsLeft || 0) > 160;
          cols = 5;
          cell = 18;
          iconSz = 13;
        }
      }

      const availItemsH = Math.max(64, window.innerHeight - startY - (mobile ? 120 : 110));
      let maxRows = mobile ? (cols > 4 ? 1 : 2) : clamp(Math.floor(availItemsH / 32), 3, 8);
      if (mobile && maxRows > 1) {
        const rTopCheck = (cachedHudRects.rightControlsTop || window.innerHeight - 132) - 6;
        if (startY + 2 * cell + bPad * 2 > rTopCheck) maxRows = 1;
      }
      const maxSlots = cols * maxRows;
      const hasMore = ownedList.length > maxSlots;
      const visible = hasMore
        ? ownedList.slice(0, maxSlots - 1)
        : ownedList.slice(-maxSlots);
      const totalCells = hasMore ? maxSlots : visible.length;
      const usedCols = Math.min(cols, totalCells);
      const rows = Math.ceil(totalCells / cols);
      let startX = hudViewW - usedCols * cell - (mobile ? 10 : 18);
      if (placeLeftOfFps && cachedHudRects.fpsLeft > 0) {
        startX = Math.max(160, cachedHudRects.fpsLeft - usedCols * cell - bPad * 2 - 6);
      }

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
              ? "СДЕЛКА КРОВИ (−1 СЕРДЦЕ)"
              : "СДЕЛКА КРОВИ (−2 ДУШИ)"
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
        const pocketBusy = !!p.usableItem;
        const baseTag = isMobileLayout()
          ? "КАРМАННЫЙ ПРЕДМЕТ"
          : `КАРМАН [${typeof formatKeyCode === "function" ? formatKeyCode(keybinds.usable) : "F"}]`;
        preview = {
          name: pk.usable.fullName,
          desc: pk.usable.desc,
          color: pk.usable.color,
          icon: `usable_${pk.usable.id}`,
          price: pk.price || 0,
          tag: pocketBusy ? `${baseTag} • КАРМАН ЗАНЯТ` : baseTag,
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
                icon: `forge_${def.id}`,
                price: 0,
                tag: "КУЗНИЦА ПЕПЛА",
              };
            }
          }
        }
      } else if (room.altar.kind === "challenge") {
        const d = Math.hypot(p.x - room.altar.x, p.y - room.altar.y);
        if (d < 145) {
          const actHint = isMobileLayout()
            ? "или нажми на алтарь"
            : "или нажми G";
          preview = {
            name: "Алтарь Испытания",
            desc: `Встань в круг (${actHint}): победи волну чемпионов и получи артефакт, руну и сундук!`,
            color: "#ff9f1c",
            icon: "altar_challenge",
            price: 0,
            tag: "ИСПЫТАНИЕ ПЕПЛА",
          };
        }
      }
    }

    if (!preview) {
      cachedHudRects.previewBottom = 0;
      return;
    }

    // Перенос заголовка, подзаголовка, тегов и описания на строки (адаптивно без наложений)
    const mobPrev = isMobileLayout();
    const ultraLowPrev = mobPrev && window.innerHeight <= 380;
    const descFont = ultraLowPrev
      ? "600 10.5px Rubik, sans-serif"
      : mobPrev
        ? "600 11.5px Rubik, sans-serif"
        : "600 12px Rubik, sans-serif";
    const titleFont = ultraLowPrev
      ? "800 11.5px Rubik, sans-serif"
      : mobPrev
        ? "800 12.5px Rubik, sans-serif"
        : "800 13px Rubik, sans-serif";
    const tagFont = ultraLowPrev
      ? "700 8.5px Rubik, sans-serif"
      : mobPrev
        ? "700 9.5px Rubik, sans-serif"
        : "700 9.5px Rubik, sans-serif";
    const chipFont = ultraLowPrev
      ? "700 8.8px Rubik, sans-serif"
      : mobPrev
        ? "700 9.5px Rubik, sans-serif"
        : "700 10px Rubik, sans-serif";
    const lineH = ultraLowPrev ? 13 : mobPrev ? 14.5 : 16;
    const titleLineH = ultraLowPrev ? 13 : mobPrev ? 14.5 : 16;
    const subLineH = ultraLowPrev ? 11 : mobPrev ? 12 : 13;
    const safeCenterW = mobPrev ? Math.max(200, window.innerWidth - 250) : 308;
    const boxW = mobPrev ? Math.min(276, safeCenterW) : 308;
    const pad = ultraLowPrev ? 8 : mobPrev ? 9 : 14;
    const maxW = boxW - pad * 2;
    const textOffX = ultraLowPrev ? 28 : mobPrev ? 31 : 42;
    const headMaxW = boxW - textOffX - pad;

    const wrapText = (str, font, maxWidth, maxLines = 0) => {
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
      if (!out.length) return [""];
      if (maxLines > 0 && out.length > maxLines) {
        const trimmed = out.slice(0, maxLines);
        let last = trimmed[maxLines - 1];
        while (last.length > 1 && ctx.measureText(last + "…").width > maxWidth) {
          last = last.slice(0, -1).trimEnd();
        }
        trimmed[maxLines - 1] = last + "…";
        return trimmed;
      }
      return out;
    };

    ctx.save();
    const subTag =
      preview.price > 0
        ? `${preview.tag} • ${preview.price}$`
        : preview.tag;
    const titleLines = wrapText(preview.name, titleFont, headMaxW, mobPrev ? 2 : 0);
    const subLines = wrapText(subTag, tagFont, headMaxW, mobPrev ? 2 : 0);
    const maxDescLines = ultraLowPrev ? 2 : mobPrev ? 3 : 6;
    const lines = wrapText(preview.desc, descFont, maxW, maxDescLines);

    // Предрасчёт многострочных тегов (+ / −)
    const chipH = ultraLowPrev ? 11.5 : mobPrev ? 12.5 : 16;
    const chipGap = ultraLowPrev ? 3 : 4;
    const chipLayout = [];
    let chipRows = 0;
    if (Array.isArray(preview.tags) && preview.tags.length > 0) {
      ctx.font = chipFont;
      let rx = 0;
      let rowIdx = 0;
      for (const [label, kind] of preview.tags) {
        const tw = Math.min(
          maxW,
          Math.ceil(ctx.measureText(label).width) + (mobPrev ? 7 : 10),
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

    const hasTitle = !!(preview.name && preview.name.trim());
    const headerTop = ultraLowPrev ? 5 : mobPrev ? 6 : 10;
    const titleBlockH = hasTitle ? titleLines.length * titleLineH + 2 : 0;
    const headerContentH =
      headerTop + titleBlockH + subLines.length * subLineH + (mobPrev ? 4 : 6);
    const headerH = Math.max(hasTitle ? (ultraLowPrev ? 28 : 32) : 24, headerContentH);
    const tagBlockH = chipRows > 0 ? chipRows * (chipH + (ultraLowPrev ? 3 : 4)) + 2 : 0;
    const boxH = headerH + tagBlockH + lines.length * lineH + (ultraLowPrev ? 6 : mobPrev ? 7 : 10);
    const hudBotPrev = cachedHudRects.hudBottom || (mobPrev ? 42 : 76);
    const boxX = mobPrev ? Math.round((window.innerWidth - boxW) / 2) : 14;
    let boxY = mobPrev ? Math.max(46, hudBotPrev + 6) : Math.max(82, hudBotPrev + 8);
    if (mobPrev) {
      // На телефоне переносим описание предмета вниз — туда же, где эффекты игрока, строго над полосой босса и эффектами!
      let bottomReserve = 10;
      const statusEl = document.getElementById("hud-status-bar");
      if (statusEl && !statusEl.classList.contains("hidden")) {
        const sr = statusEl.getBoundingClientRect();
        if (sr.height > 0) bottomReserve = Math.max(bottomReserve, Math.round(window.innerHeight - sr.top + 6));
      }
      const bossEl = document.getElementById("boss-bar-wrap");
      if (bossEl && bossEl.classList.contains("show")) {
        const br = bossEl.getBoundingClientRect();
        if (br.height > 0) bottomReserve = Math.max(bottomReserve, Math.round(window.innerHeight - br.top + 6));
      }
      const tutEl = document.getElementById("tutorial-hud");
      if (this.isTutorial && tutEl && !tutEl.classList.contains("hidden")) {
        const tr = tutEl.getBoundingClientRect();
        if (tr.height > 0) bottomReserve = Math.max(bottomReserve, Math.round(window.innerHeight - tr.top + 6));
      }
      boxY = Math.max(hudBotPrev + 6, window.innerHeight - boxH - bottomReserve);
    } else {
      if (cachedHudRects.partyBottom > 0) {
        boxY = Math.max(boxY, cachedHudRects.partyBottom + 8);
      }
      if (this.isTutorial) {
        const tutEl = document.getElementById("tutorial-hud");
        if (tutEl && !tutEl.classList.contains("hidden")) {
          const tr = tutEl.getBoundingClientRect();
          if (tr.width > 0 && boxX + boxW > tr.left - 8) {
            boxY = Math.max(boxY, Math.round(tr.bottom + 8));
          }
        }
      }
    }
    const maxBoxY = Math.max(46, window.innerHeight - boxH - (mobPrev ? 10 : 94));
    boxY = Math.min(boxY, maxBoxY);
    cachedHudRects.previewBottom = !mobPrev ? Math.round(boxY + boxH) : 0;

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
    const iconY = boxY + Math.min(headerH / 2, mobPrev ? 16 : 26);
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

    // Заголовок (если есть) и подзаголовок с переносом
    const textX = boxX + textOffX;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    if (hasTitle) {
      ctx.font = titleFont;
      ctx.fillStyle = preview.color || "#ffd166";
      titleLines.forEach((ln, idx) => {
        ctx.fillText(ln, textX, boxY + headerTop + idx * titleLineH);
      });
    }

    ctx.font = tagFont;
    ctx.fillStyle = "#bcaaa4";
    const subStartY = boxY + headerTop + titleBlockH;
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

    const vsM = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth, h: window.innerHeight };
    const W = vsM.w;
    const H = vsM.h;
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

    const vsFm = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth, h: window.innerHeight };
    const W = vsFm.w;
    const H = vsFm.h;
    const mobMap = isMobileLayout();

    ctx.save();
    const narrowMap = W <= 560;
    const panelW = narrowMap
      ? Math.min(W - 20, 440)
      : mobMap
        ? Math.max(240, Math.min(W * 0.54, W - 300, 440))
        : Math.min(W * 0.76, 760);
    const mapTopPad = mobMap ? Math.max(46, (cachedHudRects.hudBottom || 42) + 6) : 24;
    const maxMapH = Math.max(160, H - mapTopPad - (mobMap ? 14 : 24));
    const panelH = Math.min(
      maxMapH,
      mobMap ? Math.min(H * 0.78, 296) : Math.min(H * 0.74, 520),
    );
    const px = (W - panelW) / 2;
    const py = Math.max(mapTopPad, Math.round((H - panelH) / 2));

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

    // Коридоры между комнатами (каждый коридор ровно 1 раз — без артефактов двойного наложения пунктира!)
    const drawnFullEdges = new Set();
    for (const [k, room] of visibleRooms) {
      const rx = cx + (room.gx - midGx) * (rw + gap);
      const ry = cy + (room.gy - midGy) * (rh + gap);
      for (const d of Object.values(room.doors)) {
        if (!d || !d.opened) continue;
        const nb = this.rooms.get(d.targetKey);
        if (!nb) continue;
        if (nb.type === "secret" && !nb.secretFound) continue;
        const eKey = k < d.targetKey ? `${k}|${d.targetKey}` : `${d.targetKey}|${k}`;
        if (drawnFullEdges.has(eKey)) continue;
        drawnFullEdges.add(eKey);
        const nx = cx + (nb.gx - midGx) * (rw + gap);
        const ny = cy + (nb.gy - midGy) * (rh + gap);
        const isSecEdge = !!(d.secret || room.type === "secret" || nb.type === "secret");
        ctx.save();
        if (isSecEdge) {
          // Аккуратные фиолетовые точки ровно в промежутке между границами комнат
          const horiz = Math.abs(nx - rx) >= Math.abs(ny - ry);
          const halfSpan = (horiz ? rw : rh) * 0.5;
          const dLen = Math.hypot(nx - rx, ny - ry) || 1;
          const ux = (nx - rx) / dLen;
          const uy = (ny - ry) / dLen;
          const sx = rx + ux * halfSpan;
          const sy = ry + uy * halfSpan;
          const ex = nx - ux * halfSpan;
          const ey = ny - uy * halfSpan;
          const dotR = Math.max(1.8, 2.6 * fitScale);
          ctx.fillStyle = "rgba(216, 168, 255, 0.92)";
          for (const frac of [0.28, 0.5, 0.72]) {
            ctx.beginPath();
            ctx.arc(sx + (ex - sx) * frac, sy + (ey - sy) * frac, dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.strokeStyle = "rgba(244, 234, 220, 0.42)";
          ctx.lineWidth = Math.max(3, 5 * fitScale);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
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
          room.pickups.some((pk) => (pk.kind === "chest_wood" || pk.kind === "chest_gold") && !pk.opened));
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
    const mobBrim = isMobileLayout();
    const bSc = mobBrim ? clamp((window.innerHeight || 380) / 560, 0.54, 0.78) : 1;
    const cx = pos.x + 24 * bSc;
    const cy = pos.y - 15 * bSc;
    const r = 11.5 * bSc;
    const ringW = 3.6 * bSc;
    const padR = 2.0 * bSc;
    const ready = p.brimCharge >= 0.88;
    const pulse = ready
      ? 1 + Math.sin(performance.now() * 0.025) * 0.12
      : 1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // Тёмная подложка кольца
    ctx.beginPath();
    ctx.arc(0, 0, r + padR, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(12, 8, 12, 0.82)";
    ctx.fill();

    // Фон дорожки
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = ringW;
    ctx.stroke();

    // Заполнение по часовой стрелке от 12 часов в палитре героя
    const chargePal = getActorBeamPalette(p, null, this);
    const fillCol = ready
      ? Math.floor(performance.now() / 80) % 2 === 0
        ? chargePal.core
        : "#ffffff"
      : chargePal.mid;

    ctx.beginPath();
    ctx.arc(
      0,
      0,
      r,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * clamp(p.brimCharge, 0, 1),
    );
    ctx.strokeStyle = fillCol;
    ctx.lineWidth = ringW;
    ctx.lineCap = "round";
    ctx.stroke();

    // Тонкая чёрная обводка по краю
    ctx.beginPath();
    ctx.arc(0, 0, r + padR, 0, Math.PI * 2);
    ctx.strokeStyle = "#120a0d";
    ctx.lineWidth = Math.max(1, 1.35 * bSc);
    ctx.stroke();

    ctx.restore();
  }

  // Полоски здоровья и понятные векторные иконки всех эффектов над врагами и героями
  renderEnemyHealthBars() {
    const room = this.currentRoom;
    if (!room) return;

    const mobHud = isMobileLayout();
    const effBadgeSz = mobHud
      ? clamp(Math.round((window.innerHeight || 380) * 0.03), 10, 12.5)
      : 15;
    const drawBadgeRow = (cx, cy, ids, sz = effBadgeSz) => {
      if (!ids.length) return;
      const gap = mobHud ? 2 : 3;
      const radB = mobHud ? 3 : 4;
      const totalW = ids.length * sz + (ids.length - 1) * gap;
      let sx = cx - totalW / 2;
      for (const id of ids) {
        const def = STATUS_EFFECTS_DB[id];
        if (!def) continue;
        ctx.fillStyle = "rgba(10, 12, 18, 0.9)";
        drawRoundRect(ctx, sx, cy - sz / 2, sz, sz, radB);
        ctx.fill();
        ctx.strokeStyle = def.color;
        ctx.lineWidth = mobHud ? 1.1 : 1.35;
        drawRoundRect(ctx, sx, cy - sz / 2, sz, sz, radB);
        ctx.stroke();
        drawStatusGlyph(ctx, id, sx + sz / 2, cy, sz * 0.34, def.color);
        sx += sz + gap;
      }
    };

    ctx.save();
    for (const e of room.enemies || []) {
      if (e.isBoss) continue;
      const badges = [];
      if ((this.timeFreezeTimer || 0) > 0 || (e.freezeTimer || 0) > 0) badges.push("freeze");
      if ((e.burnTimer || 0) > 0) badges.push("burn");
      if ((e.poisonTimer || 0) > 0) badges.push("poison");
      if ((e.slowTimer || 0) > 0) badges.push("slow");
      if (e.armorBroken) badges.push("armor");
      if ((e.champShieldTimer || 0) > 0) badges.push("champ_shield");
      if (e.champEnraged) badges.push("champ_rage");
      if ((e.rallyTimer || 0) > 0) badges.push("rally");

      if (e.hp >= e.maxHp && badges.length === 0) continue;

      const jumpVisual = (e.jumpHeight || 0) * 1.45;
      const headH = jumpVisual + (e.flying ? 78 : e.r * 2.1 + 12);
      const pos = this.renderer3d
        ? this.renderer3d.projectTo2D(e.x, e.y, headH)
        : { x: e.x, y: e.y - e.r - 12 };

      if (e.hp < e.maxHp) {
        const mobHp = isMobileLayout();
        const w = mobHp ? 26 : 34;
        const h = mobHp ? 3.8 : 4.6;
        const x = pos.x - w / 2;
        const y = pos.y - h / 2;
        const ratio = clamp(e.hp / e.maxHp, 0, 1);

        ctx.fillStyle = "rgba(12, 14, 18, 0.78)";
        drawRoundRect(ctx, x - 1, y - 1, w + 2, h + 2, 3);
        ctx.fill();

        if (ratio > 0) {
          ctx.fillStyle = e.armorBroken ? "#f59e0b" : "#f43f5e";
          drawRoundRect(ctx, x, y, Math.max(3, w * ratio), h, 2.5);
          ctx.fill();
        }
      }
      if (badges.length > 0) {
        drawBadgeRow(pos.x, pos.y - (e.hp < e.maxHp ? (mobHud ? 10 : 13) : (mobHud ? 4 : 6)), badges, effBadgeSz);
      }
    }

    // Векторные иконки всех активных эффектов над героем и гостями
    for (const pl of this.getAllPlayers()) {
      if (!pl || pl.alive === false || pl.isGhost) continue;
      const pBadges = [];
      if ((pl.slowTimer || 0) > 0) pBadges.push("slow");
      if ((pl.burnTimer || 0) > 0) pBadges.push("burn");
      if ((pl.poisonTimer || 0) > 0) pBadges.push("poison");
      if ((pl.bkbTimer || 0) > 0) pBadges.push("bkb");
      if ((pl.ddTimer || 0) > 0) pBadges.push("dd");
      if ((pl.hasteTimer || 0) > 0) pBadges.push("haste");
      if ((pl.regenTimer || 0) > 0) pBadges.push("regen");
      if ((pl.refractTimer || 0) > 0) pBadges.push("refract");
      if ((pl.counterTimer || 0) > 0) pBadges.push("counter");
      if (pl.runeArmorActive) pBadges.push("rune_armor");
      if (pBadges.length === 0) continue;
      const pos = this.renderer3d
        ? this.renderer3d.projectTo2D(pl.x, pl.y, 68)
        : { x: pl.x, y: pl.y - 36 };
      drawBadgeRow(pos.x, pos.y, pBadges.slice(0, 5), effBadgeSz);
    }
    ctx.restore();
  }

  renderOnlineSelfIndicator() {
    if (this.netRole === "none" || gameState !== STATE.PLAYING) return;
    const me = this.getLocalPlayer();
    if (!me || me.disconnected) return;
    if ((this.coopRestartHolders || 0) > 0 || me.restartHold) return;
    const mob = isMobileLayout();
    const mySlot = this.netRole === "client" ? this.mySlot || 1 : 0;
    const ringCol =
      (typeof PLAYER_RING_COLORS !== "undefined" && PLAYER_RING_COLORS[mySlot]) ||
      "#ffd166";
    const hasBadges =
      !me.isGhost &&
      ((me.slowTimer || 0) > 0 ||
        (me.burnTimer || 0) > 0 ||
        (me.poisonTimer || 0) > 0 ||
        (me.bkbTimer || 0) > 0 ||
        (me.ddTimer || 0) > 0 ||
        (me.hasteTimer || 0) > 0 ||
        (me.refractTimer || 0) > 0 ||
        (me.counterTimer || 0) > 0);
    const headZ = (me.flying ? 78 : 66) + (hasBadges ? 22 : 0);
    const pos = this.renderer3d
      ? this.renderer3d.projectTo2D(me.x, me.y, headZ)
      : { x: me.x, y: me.y - 38 };
    const vs = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth, h: window.innerHeight };
    const label = "ТЫ";
    ctx.save();
    ctx.font = `800 ${mob ? 9 : 10.5}px Rubik, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tw = ctx.measureText(label).width;
    const pw = tw + (mob ? 10 : 12);
    const ph = mob ? 15 : 17;
    const dx = clamp(pos.x, pw * 0.5 + 6, Math.max(pw * 0.5 + 6, vs.w - pw * 0.5 - 6));
    const dy = clamp(pos.y - (mob ? 8 : 10), ph * 0.5 + 6, vs.h - ph * 0.5 - 10);
    drawRoundRect(ctx, dx - pw * 0.5, dy - ph * 0.5, pw, ph, ph * 0.5);
    ctx.fillStyle = "rgba(12, 14, 22, 0.82)";
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = ringCol;
    ctx.stroke();
    ctx.fillStyle = ringCol;
    ctx.beginPath();
    ctx.moveTo(dx - 3.5, dy + ph * 0.5);
    ctx.lineTo(dx + 3.5, dy + ph * 0.5);
    ctx.lineTo(dx, dy + ph * 0.5 + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, dx, dy + 0.5);
    ctx.restore();
  }

  renderCoopRestartIndicators() {
    if (this.netRole === "none") return;
    const activePlayers = [
      this.player,
      ...this.remotePlayers.filter((rp) => {
        if (!rp || rp.disconnected) return false;
        if (this.netRole === "host") return !!(net.conns && net.conns.has(rp.slot));
        return true;
      }),
    ].filter(Boolean);
    if (activePlayers.length === 0) return;

    const localHolders = activePlayers.filter((pl) => pl.restartHold).length;
    const total = Math.max(activePlayers.length, this.coopRestartTotal || activePlayers.length);
    const holders = Math.max(localHolders, this.coopRestartHolders || 0);
    const prog = clamp((this.coopRestartTimer || 0) / Math.max(0.1, R_HOLD_DURATION), 0, 1);
    if (holders <= 0 && prog <= 0.01) return;

    const allHolding = holders >= total;
    const mob = isMobileLayout();
    const rKey =
      typeof formatKeyCode === "function" && typeof keybinds !== "undefined"
        ? formatKeyCode(keybinds.restart)
        : "R";
    const nowSec = performance.now() * 0.001;

    ctx.save();
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    for (const pl of activePlayers) {
      const hasBadges =
        !pl.isGhost &&
        ((pl.slowTimer || 0) > 0 ||
          (pl.burnTimer || 0) > 0 ||
          (pl.poisonTimer || 0) > 0 ||
          (pl.bkbTimer || 0) > 0 ||
          (pl.ddTimer || 0) > 0 ||
          (pl.hasteTimer || 0) > 0 ||
          (pl.refractTimer || 0) > 0 ||
          (pl.counterTimer || 0) > 0);
      const headZ = (pl.flying ? 86 : 74) + (hasBadges ? 22 : 0);
      const pos = this.renderer3d
        ? this.renderer3d.projectTo2D(pl.x, pl.y, headZ)
        : { x: pl.x, y: pl.y - 44 };

      const isHolding = !!pl.restartHold;
      const label = allHolding
        ? `РЕСТАРТ ${holders}/${total}`
        : isHolding
          ? `ГОТОВ ${holders}/${total}`
          : mob
            ? `РЕСТАРТ (${holders}/${total})`
            : `ЗАЖМИ ${rKey} (${holders}/${total})`;

      const fontPx = mob ? 10 : 12;
      ctx.font = `700 ${fontPx}px Rubik, sans-serif`;
      const textW = ctx.measureText(label).width;
      const ringR = mob ? 9 : 11;
      const padX = mob ? 7 : 9;
      const gap = mob ? 6 : 7;
      const pillH = mob ? 24 : 28;
      const pillW = padX + ringR * 2 + gap + textW + padX;
      const vsCr = typeof getViewSize === "function" ? getViewSize() : { w: window.innerWidth, h: window.innerHeight };
      const drawX = clamp(pos.x, pillW * 0.5 + 8, Math.max(pillW * 0.5 + 8, vsCr.w - pillW * 0.5 - 8));
      const drawY = clamp(pos.y - (mob ? 12 : 16), pillH * 0.5 + 8, vsCr.h - pillH * 0.5 - 12);
      const leftX = drawX - pillW * 0.5;
      const topY = drawY - pillH * 0.5;

      const accentCol = allHolding ? "#80ed99" : isHolding ? "#f5c451" : "#e2e8f0";
      const pulse = !isHolding ? 0.72 + Math.sin(nowSec * 7.5) * 0.24 : 1.0;

      // Тёмная готическая плашка над головой
      ctx.globalAlpha = pulse;
      drawRoundRect(ctx, leftX, topY, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = allHolding
        ? "rgba(12, 26, 20, 0.94)"
        : isHolding
          ? "rgba(24, 20, 14, 0.92)"
          : "rgba(14, 17, 24, 0.88)";
      ctx.fill();
      ctx.lineWidth = allHolding ? 1.8 : 1.4;
      ctx.strokeStyle = allHolding
        ? "rgba(128, 237, 153, 0.92)"
        : isHolding
          ? "rgba(245, 196, 81, 0.88)"
          : "rgba(255, 255, 255, 0.26)";
      ctx.stroke();

      // Маленький указатель вниз к голове героя
      ctx.beginPath();
      ctx.moveTo(drawX - 4.5, topY + pillH - 0.5);
      ctx.lineTo(drawX + 4.5, topY + pillH - 0.5);
      ctx.lineTo(drawX, topY + pillH + 5);
      ctx.closePath();
      ctx.fill();

      // Кольцевой индикатор прогресса вокруг кнопки [R]
      const cx = leftX + padX + ringR;
      const cy = drawY;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 10, 16, 0.85)";
      ctx.fill();
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.stroke();

      if (allHolding && prog > 0.005) {
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = "#80ed99";
        ctx.stroke();
      } else if (isHolding) {
        const spinA = nowSec * 3.4;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, spinA, spinA + Math.PI * 1.15);
        ctx.lineWidth = 2.3;
        ctx.strokeStyle = "#f5c451";
        ctx.stroke();
      }

      // В центре кольца: на мобильных — векторная стрелка рестарта, на ПК — символ клавиши R
      if (mob) {
        const ir = 4.4;
        ctx.beginPath();
        ctx.arc(cx, cy, ir, -Math.PI * 0.2, Math.PI * 1.35);
        ctx.lineWidth = 1.65;
        ctx.lineCap = "round";
        ctx.strokeStyle = accentCol;
        ctx.stroke();
        const ax = cx + Math.cos(-Math.PI * 0.2) * ir;
        const ay = cy + Math.sin(-Math.PI * 0.2) * ir;
        ctx.beginPath();
        ctx.moveTo(ax - 2.6, ay - 0.6);
        ctx.lineTo(ax + 0.3, ay + 0.5);
        ctx.lineTo(ax - 0.3, ay - 2.6);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.font = "800 10.5px Rubik, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = accentCol;
        ctx.fillText(rKey.slice(0, 2), cx, cy + 0.5);
      }

      // Подпись статуса справа от кольца
      ctx.font = `700 ${fontPx}px Rubik, sans-serif`;
      ctx.textAlign = "left";
      ctx.fillStyle = allHolding ? "#d8ffe2" : isHolding ? "#ffe8a3" : "#f1f5f9";
      ctx.fillText(label, cx + ringR + gap, cy + 0.5);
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
      staminaLbl: document.getElementById("bar-stamina-lbl"),
      manaBar: document.getElementById("bar-mana"),
      manaLbl: document.getElementById("bar-mana-lbl"),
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
      coopRestartBtn: document.getElementById("btn-coop-restart"),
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

    const curStam = Math.max(0, Math.round(me.stamina ?? me.maxStamina ?? 0));
    const maxStam = Math.max(1, Math.round(me.maxStamina || 100));
    const stamPct = Math.round(clamp((curStam / maxStam) * 100, 0, 100));
    if (prev.stamPct !== stamPct) {
      prev.stamPct = stamPct;
      h.staminaBar.style.width = `${stamPct}%`;
    }
    const compactBars = isMobileLayout() || window.innerWidth <= 820;
    const stamTxt = compactBars ? `${curStam}/${maxStam}` : `ВЫН ${curStam}/${maxStam}`;
    if (h.staminaLbl && prev.stamTxt !== stamTxt) {
      prev.stamTxt = stamTxt;
      h.staminaLbl.textContent = stamTxt;
    }

    const curMana = Math.max(0, Math.round(me.mana ?? me.maxMana ?? 0));
    const maxMana = Math.max(1, Math.round(me.maxMana || 100));
    const manaPct = Math.round(clamp((curMana / maxMana) * 100, 0, 100));
    if (prev.manaPct !== manaPct) {
      prev.manaPct = manaPct;
      h.manaBar.style.width = `${manaPct}%`;
    }
    const manaTxt = compactBars ? `${curMana}/${maxMana}` : `МАНА ${curMana}/${maxMana}`;
    if (h.manaLbl && prev.manaTxt !== manaTxt) {
      prev.manaTxt = manaTxt;
      h.manaLbl.textContent = manaTxt;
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

    const curMod = this.floorModId
      ? FLOOR_MODIFIERS_BY_ID.get(this.floorModId)
      : null;
    const runHeat = getHeatLevel(this.activePacts);
    const pactsKey = `${runHeat}|${Array.from(this.activePacts || []).sort().join(",")}`;
    if (h.pactsBadge && prev.pactsKey !== pactsKey) {
      prev.pactsKey = pactsKey;
      h.pactsBadge.classList.toggle("hidden", runHeat <= 0);
      h.pactsBadge.classList.toggle("heat-high", runHeat >= 4);
      if (h.pactsVal) h.pactsVal.textContent = String(runHeat);
    }

    // Модификатор этажа под названием этажа
    const modTxt = curMod ? `${curMod.name}` : "";
    if (prev.modTxt !== modTxt) {
      prev.modTxt = modTxt;
      h.buffsEl.textContent = modTxt;
      h.buffsEl.style.color = curMod ? curMod.color : "#93c5fd";
      if (curMod) {
        h.buffsEl.dataset.tipTitle = `Модификатор этажа: ${curMod.name}`;
        h.buffsEl.dataset.tip = curMod.desc;
        h.buffsEl.dataset.tipTap = "1";
      } else {
        delete h.buffsEl.dataset.tipTitle;
        delete h.buffsEl.dataset.tip;
      }
    }

    // Единая наглядная панель ВСЕХ баффов и дебаффов локального героя с векторными иконками и таймерами
    const myEffects = getActorStatusList(me, true, this);
    const myEffKey = myEffects
      .map((ef) => `${ef.id}:${ef.label || ""}:${ef.timer ? (Math.ceil(ef.timer * 5) / 5).toFixed(1) : ""}`)
      .join("|");
    if (prev.myEffKey !== myEffKey) {
      prev.myEffKey = myEffKey;
      const myEffLayoutChanged = prev.myEffCount !== myEffects.length;
      prev.myEffCount = myEffects.length;
      let barEl = document.getElementById("hud-status-bar");
      if (!barEl) {
        barEl = document.createElement("div");
        barEl.id = "hud-status-bar";
        barEl.className = "hud-status-bar hidden";
        document.getElementById("game-shell")?.appendChild(barEl);
      }
      if (myEffects.length === 0) {
        barEl.classList.add("hidden");
        barEl.innerHTML = "";
      } else {
        barEl.classList.remove("hidden");
        barEl.innerHTML = myEffects
          .map((ef) => renderStatusPillHtml(ef.id, ef.timer, ef.label))
          .join("");
      }
      if (myEffLayoutChanged && typeof syncBottomHudOffsets === "function") {
        syncBottomHudOffsets();
      }
    }

    // Панель отряда в онлайн-кооперативе: ХП и ВСЕ активные эффекты союзников/гостей
    const allPls = this.getAllPlayers();
    const allies =
      this.netRole !== "none"
        ? allPls.filter((pl) => pl && pl.slot !== (this.netRole === "client" ? this.mySlot : 0))
        : [];
    const partySig = allies
      .map((al) => {
        const alEf = getActorStatusList(al, false, this)
          .map((x) => `${x.id}${x.timer ? Math.ceil(x.timer) : ""}`)
          .join(",");
        return `${al.slot}|${al.charId}|${al.isGhost ? 1 : 0}|${al.hp}|${al.maxHp}|${al.soulHearts}|${alEf}`;
      })
      .join(";");
    if (prev.partySig !== partySig) {
      prev.partySig = partySig;
      let partyEl = document.getElementById("hud-party-panel");
      if (!partyEl) {
        partyEl = document.createElement("div");
        partyEl.id = "hud-party-panel";
        partyEl.className = "hud-party-panel hidden";
        document.getElementById("game-shell")?.appendChild(partyEl);
      }
      if (allies.length === 0) {
        partyEl.classList.add("hidden");
        partyEl.innerHTML = "";
        partyEl.style.top = "";
        cachedHudRects.partyBottom = 0;
      } else {
        partyEl.classList.remove("hidden");
        partyEl.innerHTML = allies
          .map((al) => {
            const cid = al.charId || (al.slot === 0 && this.charConfig ? this.charConfig.id : "");
            const chDef = CHARACTERS.find((c) => c.id === cid);
            const nameStr = chDef ? chDef.name : al.name || `Игрок ${(al.slot || 0) + 1}`;
            const roleStr = al.slot === 0 ? "Хост" : `P${(al.slot || 0) + 1}`;
            const ringCol = PLAYER_RING_COLORS[al.slot || 0] || "#ffd166";
            const redHpNum = al.hp > 0 ? (al.hp / 2).toFixed(al.hp % 2 ? 1 : 0) : "";
            const soulHpNum = al.soulHearts > 0 ? (al.soulHearts / 2).toFixed(al.soulHearts % 2 ? 1 : 0) : "";
            const hpParts = [];
            if (redHpNum) {
              hpParts.push(`<span class="party-hp-item is-red">${STAT_SVG.heart}<b>${redHpNum}</b></span>`);
            }
            if (soulHpNum) {
              hpParts.push(`<span class="party-hp-item is-soul">${STAT_SVG.soul}<b>${soulHpNum}</b></span>`);
            }
            const hpStr = al.isGhost
              ? '<span class="party-ghost-tag">ПРИЗРАК</span>'
              : hpParts.length
                ? `<span class="party-hp-txt">${hpParts.join("")}</span>`
                : "";
            const efList = al.isGhost ? [] : getActorStatusList(al, false, this);
            const efHtml = efList.length
              ? `<div class="party-eff-row">${efList.map((ef) => renderStatusPillHtml(ef.id, ef.timer, ef.label)).join("")}</div>`
              : "";
            return (
              `<div class="party-card ${al.isGhost ? "is-ghost" : ""}">` +
              `<div class="party-card-top">` +
              `<span class="party-dot" style="background:${ringCol}"></span>` +
              `<span class="party-name">${escapeTipText(roleStr)} · ${escapeTipText(nameStr)}</span>` +
              hpStr +
              `</div>${efHtml}</div>`
            );
          })
          .join("");
        if (typeof syncPartyPanelPosition === "function") {
          syncPartyPanelPosition();
        }
      }
    }

    const slots = me.abilities || [null, null, null];
    const sp = me.isGhost ? 0 : me.skillPoints || 0;
    let anyUpgradable = false;
    for (let i = 0; i < 3; i++) {
      const slot = slots[i];
      const ui = h.slots[i];
      const canUp = this.canUpgradeAbilitySlot(me, i);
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
          const heroIdNow =
            this.netRole === "client"
              ? me.charId || selectedCharId
              : this.charConfig.id;
          if (ui.upBtn) {
            ui.upBtn.classList.toggle("hidden", !canUp);
            ui.upBtn.removeAttribute("title");
            delete ui.upBtn.dataset.tipTitle;
            delete ui.upBtn.dataset.tip;
            ui.upBtn.dataset.tipMode = "ability";
            ui.upBtn.dataset.abilityId = slot.id;
            ui.upBtn.dataset.heroId = heroIdNow;
            ui.upBtn.dataset.skillSlot = String(i + 1);
            ui.upBtn.dataset.skillLevel = String(slot.level);
            ui.upBtn.dataset.upgradeTo = String(Math.min(5, slot.level + 1));
            ui.upBtn.dataset.inGameTip = "1";
          }
          ui.btn.removeAttribute("title");
          delete ui.btn.dataset.tipTitle;
          delete ui.btn.dataset.tip;
          ui.btn.dataset.tipMode = "ability";
          ui.btn.dataset.abilityId = slot.id;
          ui.btn.dataset.heroId = heroIdNow;
          ui.btn.dataset.skillSlot = String(i + 1);
          ui.btn.dataset.skillLevel = String(slot.level);
          delete ui.btn.dataset.upgradeTo;
          ui.btn.dataset.inGameTip = "1";
          const costLvlMul = 1 + Math.max(0, (slot.level || 1) - 1) * 0.06;
          ui.costEl.textContent = Math.round(def.mana * costLvlMul * manaMult);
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
        if (typeof syncBottomHudOffsets === "function") {
          syncBottomHudOffsets();
        }
      }
    }

    const usableKeyLbl = typeof formatKeyCode === "function" && typeof keybinds !== "undefined" ? formatKeyCode(keybinds.usable) : "F";
    const usableStateKey = `${me.usableItem ? me.usableItem.id : "empty"}|${isMobileLayout() ? "m" : usableKeyLbl}`;
    if (prev.usableId !== usableStateKey) {
      prev.usableId = usableStateKey;
      h.usableBtn.removeAttribute("title");
      if (me.usableItem) {
        h.usableBtn.classList.remove("empty");
        h.usableBtn.classList.add("has-usable");
        h.usableIcon.innerHTML = me.usableItem.svg;
        h.usableName.textContent = me.usableItem.name;
        h.usableBtn.dataset.tipMode = "usable";
        h.usableBtn.dataset.usableId = me.usableItem.id;
        h.usableBtn.dataset.tipTitle = me.usableItem.fullName;
        h.usableBtn.dataset.tip = me.usableItem.desc;
      } else {
        h.usableBtn.classList.add("empty");
        h.usableBtn.classList.remove("has-usable");
        h.usableIcon.innerHTML = "";
        h.usableName.textContent = "Карман";
        delete h.usableBtn.dataset.tipMode;
        delete h.usableBtn.dataset.usableId;
        h.usableBtn.dataset.tipTitle = "Карманный слот";
        delete h.usableBtn.dataset.tipSub;
        h.usableBtn.dataset.tip = "Пусто — купите расходуемый предмет в магазине (1 слот).";
        delete h.usableBtn.dataset.tipMobile;
        if (
          typeof uiTipTarget !== "undefined" &&
          uiTipTarget === h.usableBtn &&
          typeof hideUiTooltip === "function"
        ) {
          hideUiTooltip();
        }
      }
    }

    if (h.coopRestartBtn) {
      const isMob = isMobileLayout();
      const isOnline = this.netRole !== "none";
      const showRestartBtn = isMob;
      const meHold = isOnline
        ? !!(me && me.restartHold)
        : !!(typeof touchInput !== "undefined" && touchInput.restartHold);
      const cHolders = isOnline ? this.coopRestartHolders || 0 : 0;
      const cTotal = isOnline ? this.coopRestartTotal || 0 : 0;
      const cAll = isOnline && showRestartBtn && cTotal > 0 && cHolders >= cTotal;
      const cReq = isOnline && showRestartBtn && cHolders > 0 && !meHold;
      const crKey = `${showRestartBtn ? 1 : 0}|${meHold ? 1 : 0}|${cReq ? 1 : 0}|${cAll ? 1 : 0}`;
      if (prev.coopRestartKey !== crKey) {
        prev.coopRestartKey = crKey;
        h.coopRestartBtn.classList.toggle("hidden", !showRestartBtn);
        h.coopRestartBtn.classList.toggle("is-holding", showRestartBtn && meHold);
        h.coopRestartBtn.classList.toggle("is-requested", cReq);
        h.coopRestartBtn.classList.toggle("is-all-ready", cAll);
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
        if (typeof syncBottomHudOffsets === "function") {
          requestAnimationFrame(syncBottomHudOffsets);
        }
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
      // Отрицательные эффекты на полоске босса (векторные SVG-иконки + таймеры)
      const bDebs = [];
      const bossFreeze = Math.max(this.timeFreezeTimer || 0, boss.freezeTimer || 0);
      if (bossFreeze > 0.05) bDebs.push({ id: "freeze", timer: bossFreeze });
      if ((boss.burnTimer || 0) > 0.05) bDebs.push({ id: "burn", timer: boss.burnTimer });
      if ((boss.poisonTimer || 0) > 0.05) bDebs.push({ id: "poison", timer: boss.poisonTimer });
      if ((boss.slowTimer || 0) > 0.05) bDebs.push({ id: "slow", timer: boss.slowTimer });
      if (boss.armorBroken) bDebs.push({ id: "armor", timer: null });
      const bDebKey = bDebs.map((d) => `${d.id}:${d.timer ? (Math.ceil(d.timer * 5) / 5).toFixed(1) : ""}`).join("|");
      if (prev.bossDebKey !== bDebKey) {
        prev.bossDebKey = bDebKey;
        const bDebLayoutChanged = prev.bossDebCount !== bDebs.length;
        prev.bossDebCount = bDebs.length;
        let bDebEl = document.getElementById("boss-debuffs");
        if (!bDebEl && h.bossWrap) {
          bDebEl = document.createElement("div");
          bDebEl.id = "boss-debuffs";
          bDebEl.className = "boss-debuffs-row hidden";
          h.bossWrap.appendChild(bDebEl);
        }
        if (bDebEl) {
          if (bDebs.length === 0) {
            bDebEl.classList.add("hidden");
            bDebEl.innerHTML = "";
          } else {
            bDebEl.classList.remove("hidden");
            bDebEl.innerHTML = bDebs
              .map((d) => renderStatusPillHtml(d.id, d.timer))
              .join("");
          }
          if (bDebLayoutChanged && typeof syncBottomHudOffsets === "function") {
            syncBottomHudOffsets();
          }
        }
      }
    } else if (prev.bossShown !== false) {
      prev.bossShown = false;
      prev.bossName = "";
      prev.bossPct = -1;
      prev.bossDebKey = "";
      prev.bossDebCount = 0;
      h.bossWrap.classList.remove("show");
      h.bossFill.style.width = "0%";
      const bDebEl = document.getElementById("boss-debuffs");
      if (bDebEl) {
        bDebEl.classList.add("hidden");
        bDebEl.innerHTML = "";
      }
      if (typeof syncBottomHudOffsets === "function") {
        syncBottomHudOffsets();
      }
    }
  }
}

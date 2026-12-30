"use strict";

// ====================================================================
// ИНТЕГРАЦИЯ ЯНДЕКС ИГР (SDK v2: LoadingAPI, GameplayAPI, Реклама, Облако, Лидерборд)
// Подключать в index.html сразу после <script src="/sdk.js"></script> и ДО core.js
// ====================================================================
window.YANDEX_BUILD = true;

(function () {
  function stableStringify(value) {
    if (value === null || typeof value !== "object") {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return "[" + value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",") + "]";
    }
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort();
    return (
      "{" +
      keys
        .map((k) => JSON.stringify(k) + ":" + stableStringify(value[k]))
        .join(",") +
      "}"
    );
  }

  const YaBridge = {
    ysdk: null,
    player: null,
    leaderboards: null,
    initialized: false,
    initializing: false,
    readyCalled: false,
    readySent: false,
    gameplayActive: false,
    adOpen: false,
    adPending: false,
    platformPaused: false,
    deviceType: null,
    lang: "ru",
    leaderboardEnabled: true,
    leaderboardName: "bestScore",
    lastInterstitialTs: 0,
    interstitialCooldownMs: 65000,
    _cloudTimer: null,
    _lastCloudJson: null,
    _pendingCloudData: null,
    _pendingDeviceRefresh: false,
    _applyingCloud: false,
    _adPausedGameplay: false,
    _platPausedGameplay: false,

    isAdBusy() {
      return !!(this.adOpen || this.adPending);
    },

    isAudioBlocked() {
      return !!(this.adOpen || this.adPending || this.platformPaused);
    },

    getDeviceType() {
      return this.deviceType;
    },

    isYandexRuntime() {
      return !!this.ysdk;
    },

    canShowRewarded() {
      if (this.ysdk?.adv?.showRewardedVideo) return true;
      const host = (window.location && window.location.hostname) || "";
      return (
        host === "localhost" ||
        host === "127.0.0.1" ||
        (window.location && window.location.protocol === "file:")
      );
    },

    _applyBodyCompliance() {
      if (document.body) {
        document.body.classList.add("yandex-build");
        if (typeof window.YaGames !== "undefined") {
          document.body.classList.add("yandex-runtime");
        }
      }
      if (!document.getElementById("yandex-build-style")) {
        const st = document.createElement("style");
        st.id = "yandex-build-style";
        st.textContent = `
          @layer state {
          html, body, #game-shell, .overlay {
            user-select: none;
            -webkit-user-select: none;
            -webkit-touch-callout: none;
            overscroll-behavior: none;
          }
          body.yandex-runtime #btn-fullscreen {
            display: none;
          }
          body.yandex-build #btn-death-revive:not(.hidden) {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            background: linear-gradient(135deg, #2ecc71, #1f9d55);
            border: 1px solid rgba(167, 243, 208, 0.72);
            color: #062814;
            font-weight: 800;
            box-shadow: 0 0 18px rgba(46, 204, 113, 0.35);
          }
          body.yandex-build #btn-death-revive.hidden {
            display: none;
          }
          body.yandex-build #btn-death-revive .ad-icon {
            width: 17px;
            height: 17px;
            flex-shrink: 0;
          }
          body.yandex-build #btn-death-revive:not(.hidden):hover {
            filter: brightness(1.08);
          }
          @media (max-width: 960px), (max-height: 540px), (pointer: coarse) {
            body.yandex-build #btn-death-revive:not(.hidden) {
              gap: 5px;
            }
            body.yandex-build #btn-death-revive .ad-icon {
              width: 14px;
              height: 14px;
            }
          }
        
          }
        `;
        (document.head || document.documentElement).appendChild(st);
      }
    },

    _bindComplianceGuards() {
      if (this._guardsBound) return;
      this._guardsBound = true;
      document.addEventListener("contextmenu", (e) => e.preventDefault());
      document.addEventListener("dragstart", (e) => e.preventDefault());
      document.addEventListener("selectstart", (e) => {
        const tag = e.target && e.target.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
      });
    },

    _muteAudioNow() {
      if (typeof appAudioSuspended !== "undefined") {
        appAudioSuspended = true;
      }
      if (typeof audioCtx !== "undefined" && audioCtx && audioCtx.state === "running") {
        audioCtx.suspend().catch(() => {});
      }
      if (typeof music !== "undefined" && music && music.syncVolume) {
        music.syncVolume();
      }
    },

    _restoreAudioNow() {
      if (this.isAudioBlocked() || document.hidden) return;
      if (typeof appAudioSuspended !== "undefined") {
        appAudioSuspended = false;
      }
      if (
        typeof muted !== "undefined" &&
        !muted &&
        typeof audioCtx !== "undefined" &&
        audioCtx &&
        (audioCtx.state === "suspended" || audioCtx.state === "interrupted")
      ) {
        audioCtx.resume().catch(() => {});
      }
      if (typeof music !== "undefined" && music && music.syncVolume) {
        music.syncVolume();
      }
    },

    _enterAdBlock() {
      this.adPending = false;
      this.adOpen = true;
      const wasAutoPaused =
        typeof autoPausedByVisibility !== "undefined" &&
        autoPausedByVisibility &&
        typeof gameState !== "undefined" &&
        typeof STATE !== "undefined" &&
        gameState === STATE.PAUSED;
      if (wasAutoPaused) {
        autoPausedByVisibility = false;
      }
      this._adPausedGameplay =
        wasAutoPaused ||
        (typeof gameState !== "undefined" &&
          typeof STATE !== "undefined" &&
          gameState === STATE.PLAYING);
      if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
      this.gameplayStop();
      this._muteAudioNow();
      if (
        this._adPausedGameplay &&
        gameState === STATE.PLAYING &&
        typeof setGamePaused === "function"
      ) {
        setGamePaused(true, "Реклама");
      }
    },

    _exitAdBlock() {
      this.adPending = false;
      this.adOpen = false;
      if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
      this._restoreAudioNow();
      const shouldResume =
        this._adPausedGameplay ||
        (typeof autoPausedByVisibility !== "undefined" && autoPausedByVisibility);
      this._adPausedGameplay = false;
      if (typeof autoPausedByVisibility !== "undefined") {
        autoPausedByVisibility = false;
      }
      const isClientLocalPaused =
        typeof clientLocalPauseOpen !== "undefined" && clientLocalPauseOpen;
      if (
        shouldResume &&
        !this.platformPaused &&
        !document.hidden &&
        typeof gameState !== "undefined" &&
        typeof STATE !== "undefined" &&
        (gameState === STATE.PAUSED || isClientLocalPaused)
      ) {
        if (typeof setGamePaused === "function") setGamePaused(false);
      }
    },

    _onPlatformPause() {
      this.platformPaused = true;
      if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
      this.gameplayStop();
      this._muteAudioNow();
      if (
        typeof gameState !== "undefined" &&
        typeof STATE !== "undefined" &&
        gameState === STATE.PLAYING
      ) {
        this._platPausedGameplay = true;
        if (typeof setGamePaused === "function") setGamePaused(true, "Пауза");
      }
    },

    _onPlatformResume() {
      this.platformPaused = false;
      this._restoreAudioNow();
      const isClientLocalPaused =
        typeof clientLocalPauseOpen !== "undefined" && clientLocalPauseOpen;
      if (
        this._platPausedGameplay &&
        !this.adOpen &&
        !document.hidden &&
        typeof gameState !== "undefined" &&
        typeof STATE !== "undefined" &&
        (gameState === STATE.PAUSED || isClientLocalPaused)
      ) {
        this._platPausedGameplay = false;
        if (typeof setGamePaused === "function") setGamePaused(false);
      } else {
        this._platPausedGameplay = false;
      }
    },

    async init() {
      this._applyBodyCompliance();
      this._bindComplianceGuards();
      if (this.initialized || this.initializing) return this.ysdk;
      this.initializing = true;

      if (typeof window.YaGames === "undefined" || !window.YaGames.init) {
        this.initialized = true;
        this.initializing = false;
        return null;
      }

      try {
        const ysdk = await window.YaGames.init();
        this.ysdk = ysdk;
        if (document.body) {
          document.body.classList.add("yandex-runtime");
        }
        this.initialized = true;
        this.initializing = false;

        try {
          const di = ysdk.deviceInfo;
          if (di) {
            if (typeof di.isMobile === "function" && di.isMobile()) {
              this.deviceType = "mobile";
            } else if (typeof di.isTablet === "function" && di.isTablet()) {
              this.deviceType = "tablet";
            } else if (typeof di.isDesktop === "function" && di.isDesktop()) {
              this.deviceType = "desktop";
            } else if (typeof di.type === "string") {
              this.deviceType = di.type;
            }
          }
          if (ysdk.environment?.i18n?.lang) {
            this.lang = ysdk.environment.i18n.lang;
          }
        } catch (e) {}

        // События паузы/возобновления от платформы Яндекс Игр
        try {
          if (typeof ysdk.on === "function") {
            ysdk.on("game_api_pause", () => this._onPlatformPause());
            ysdk.on("game_api_resume", () => this._onPlatformResume());
          }
        } catch (e) {}

        // Обновляем раскладку под точный deviceInfo от SDK
        if (typeof handleViewportChange === "function") {
          handleViewportChange();
        } else {
          this._pendingDeviceRefresh = true;
        }

        // Если игра уже прогрузилась к моменту резолва SDK — сразу отправляем LoadingAPI.ready()
        if (this.readyCalled && !this.readySent) {
          this._sendReady();
        }

        // Инициализация облачного игрока без навязчивой авторизации (scopes: false)
        try {
          this.player = await ysdk.getPlayer({ scopes: false });
          const cloudData = await this.player.getData();
          if (cloudData && typeof cloudData === "object") {
            if (Object.keys(cloudData).length > 0) {
              this._lastCloudJson = stableStringify(cloudData);
            }
            if (typeof applyYandexCloudData === "function") {
              this._applyingCloud = true;
              try {
                applyYandexCloudData(cloudData);
              } finally {
                this._applyingCloud = false;
              }
            } else {
              this._pendingCloudData = cloudData;
            }
          }
        } catch (e) {}

        // Инициализация таблицы лидеров (таблица bestScore в Консоли Яндекс Игр)
        try {
          if (this.leaderboardEnabled) {
            if (ysdk.leaderboards) {
              this.leaderboards = ysdk.leaderboards;
            } else if (typeof ysdk.getLeaderboards === "function") {
              this.leaderboards = await ysdk.getLeaderboards();
            }
          }
        } catch (e) {}

        if (typeof window.refreshLeaderboardUI === "function") {
          window.refreshLeaderboardUI(true);
        }

        return ysdk;
      } catch (e) {
        this.initialized = true;
        this.initializing = false;
        return null;
      }
    },

    _sendReady() {
      if (this.readySent) return;
      try {
        if (this.ysdk?.features?.LoadingAPI?.ready) {
          this.ysdk.features.LoadingAPI.ready();
          this.readySent = true;
        }
      } catch (e) {}
    },

    ready() {
      this._applyBodyCompliance();
      this.readyCalled = true;
      if (this._pendingCloudData && typeof applyYandexCloudData === "function") {
        const pending = this._pendingCloudData;
        this._pendingCloudData = null;
        this._applyingCloud = true;
        try {
          applyYandexCloudData(pending);
        } finally {
          this._applyingCloud = false;
        }
      }
      if (this._pendingDeviceRefresh && typeof handleViewportChange === "function") {
        this._pendingDeviceRefresh = false;
        handleViewportChange();
      }
      if (this.ysdk) {
        this._sendReady();
      }
    },

    gameplayStart() {
      if (this.gameplayActive || this.isAdBusy() || this.platformPaused || document.hidden) return;
      this.gameplayActive = true;
      try {
        this.ysdk?.features?.GameplayAPI?.start?.();
      } catch (e) {}
    },

    gameplayStop() {
      if (!this.gameplayActive) return;
      this.gameplayActive = false;
      try {
        this.ysdk?.features?.GameplayAPI?.stop?.();
      } catch (e) {}
    },

    showInterstitial(onDone, opts = {}) {
      const done = (() => {
        let called = false;
        return () => {
          if (called) return;
          called = true;
          if (typeof onDone === "function") onDone();
        };
      })();

      if (this.isAdBusy()) {
        done();
        return;
      }

      // Не прерываем активный сетевой забег рекламой, чтобы не вызывать рассинхрон в коопе
      if (
        !opts.allowCoop &&
        typeof net !== "undefined" &&
        net &&
        net.role !== "none" &&
        typeof gameState !== "undefined" &&
        typeof STATE !== "undefined" &&
        gameState === STATE.PLAYING
      ) {
        done();
        return;
      }

      const now = Date.now();
      const cooldown = opts.cooldownMs ?? this.interstitialCooldownMs;
      if (!opts.force && this.lastInterstitialTs > 0 && now - this.lastInterstitialTs < cooldown) {
        done();
        return;
      }

      if (!this.ysdk?.adv?.showFullscreenAdv) {
        this.lastInterstitialTs = now;
        done();
        return;
      }

      let opened = false;
      let cleaned = false;
      let pendingWatchdog = null;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (pendingWatchdog !== null) {
          clearTimeout(pendingWatchdog);
          pendingWatchdog = null;
        }
        this.adPending = false;
        if (opened) this._exitAdBlock();
        else this._restoreAudioNow();
        done();
      };
      this.adPending = true;
      pendingWatchdog = setTimeout(() => {
        if (!opened && !cleaned) cleanup();
      }, 10000);
      try {
        this.ysdk.adv.showFullscreenAdv({
          callbacks: {
            onOpen: () => {
              if (cleaned) return;
              if (pendingWatchdog !== null) {
                clearTimeout(pendingWatchdog);
                pendingWatchdog = null;
              }
              opened = true;
              this.lastInterstitialTs = Date.now();
              this._enterAdBlock();
            },
            onClose: cleanup,
            onError: cleanup,
            onOffline: cleanup,
          },
        });
      } catch (e) {
        cleanup();
      }
    },

    showRewarded(onRewarded, onDone) {
      let rewarded = false;
      const finish = (() => {
        let called = false;
        return () => {
          if (called) return;
          called = true;
          if (typeof onDone === "function") onDone(rewarded);
        };
      })();

      if (this.isAdBusy()) {
        finish();
        return;
      }

      if (!this.ysdk?.adv?.showRewardedVideo) {
        // Бесплатная выдача награды разрешена ТОЛЬКО при локальной отладке (не в продакшене)
        const host = (window.location && window.location.hostname) || "";
        const isLocalDev =
          host === "localhost" ||
          host === "127.0.0.1" ||
          (window.location && window.location.protocol === "file:");
        if (isLocalDev) {
          rewarded = true;
          if (typeof onRewarded === "function") onRewarded();
        }
        finish();
        return;
      }

      let opened = false;
      let cleaned = false;
      let pendingWatchdog = null;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (pendingWatchdog !== null) {
          clearTimeout(pendingWatchdog);
          pendingWatchdog = null;
        }
        this.adPending = false;
        if (opened) this._exitAdBlock();
        else this._restoreAudioNow();
        finish();
      };
      this.adPending = true;
      pendingWatchdog = setTimeout(() => {
        if (!opened && !cleaned) cleanup();
      }, 10000);
      try {
        this.ysdk.adv.showRewardedVideo({
          callbacks: {
            onOpen: () => {
              if (cleaned) return;
              if (pendingWatchdog !== null) {
                clearTimeout(pendingWatchdog);
                pendingWatchdog = null;
              }
              opened = true;
              this._enterAdBlock();
            },
            onRewarded: () => {
              rewarded = true;
              if (typeof onRewarded === "function") onRewarded();
            },
            onClose: cleanup,
            onError: cleanup,
          },
        });
      } catch (e) {
        cleanup();
      }
    },

    scheduleCloudSave(immediate = false) {
      if (
        this._applyingCloud ||
        !this.player ||
        typeof this.player.setData !== "function"
      ) {
        return;
      }
      if (this._cloudTimer) {
        clearTimeout(this._cloudTimer);
        this._cloudTimer = null;
      }
      const flush = () => {
        this._cloudTimer = null;
        if (
          this._applyingCloud ||
          !this.player ||
          typeof exportYandexCloudState !== "function"
        ) {
          return;
        }
        try {
          const rawPayload = exportYandexCloudState();
          if (!rawPayload || typeof rawPayload !== "object") return;
          const payload = { ...rawPayload };
          // Ограничение Яндекс Облака — 200 КБ; если снимок забега велик, сохраняем весь мета-прогресс без него
          let str = JSON.stringify(payload);
          const byteLen =
            typeof Blob === "function" ? new Blob([str]).size : str.length * 2;
          if (byteLen > 180000 && payload.soloSave) {
            delete payload.soloSave;
          }
          const canonical = stableStringify(payload);
          if (canonical === this._lastCloudJson) return;

          const prevJson = this._lastCloudJson;
          this._lastCloudJson = canonical;

          Promise.resolve(this.player.setData(payload, !!immediate)).catch(
            (err) => {
              const msg = String((err && err.message) || err || "");
              if (
                msg.indexOf("does not differ") === -1 &&
                this._lastCloudJson === canonical
              ) {
                this._lastCloudJson = prevJson;
              }
            },
          );
        } catch (e) {}
      };
      if (immediate) flush();
      else this._cloudTimer = setTimeout(flush, 2200);
    },

    async copyToClipboard(text) {
      const str = String(text || "");
      if (!str) return false;
      try {
        if (this.ysdk?.clipboard?.writeText) {
          await this.ysdk.clipboard.writeText(str);
          return true;
        }
      } catch (e) {}
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(str);
          return true;
        }
      } catch (e) {}
      try {
        const ta = document.createElement("textarea");
        ta.value = str;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        const prevFocus = document.activeElement;
        ta.select();
        const ok = document.execCommand("copy");
        ta.blur();
        ta.remove();
        if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === "function") {
          try { prevFocus.focus(); } catch (_) {}
        }
        return !!ok;
      } catch (e) {
        return false;
      }
    },

    isPlayerAuthorized() {
      if (!this.player) return false;
      try {
        if (typeof this.player.isAuthorized === "function") {
          return !!this.player.isAuthorized();
        }
        if (typeof this.player.getMode === "function") {
          return this.player.getMode() !== "lite";
        }
      } catch (e) {}
      return false;
    },

    getPlayerUniqueId() {
      try {
        if (this.player && typeof this.player.getUniqueID === "function") {
          return this.player.getUniqueID() || "";
        }
      } catch (e) {}
      return "";
    },

    async openAuthDialog() {
      if (!this.ysdk?.auth?.openAuthDialog) return false;
      try {
        await this.ysdk.auth.openAuthDialog();
        this.player = await this.ysdk.getPlayer({ scopes: false });
        try {
          const cloudData = await this.player.getData();
          if (cloudData && typeof cloudData === "object") {
            if (Object.keys(cloudData).length > 0) {
              this._lastCloudJson = stableStringify(cloudData);
            }
            if (typeof applyYandexCloudData === "function") {
              this._applyingCloud = true;
              try {
                applyYandexCloudData(cloudData);
              } finally {
                this._applyingCloud = false;
              }
            }
          }
        } catch (e) {}
        if (typeof trialsProfile !== "undefined" && (trialsProfile.bestScore || 0) > 0) {
          this.submitScore(trialsProfile.bestScore);
        }
        if (typeof window.invalidateLeaderboardCache === "function") {
          window.invalidateLeaderboardCache();
        }
        return this.isPlayerAuthorized();
      } catch (e) {
        return false;
      }
    },

    async getLeaderboardEntries(lbName = this.leaderboardName, topCount = 10) {
      if (!this.leaderboardEnabled || !lbName) {
        return { ok: false, available: false, reason: "disabled", entries: [] };
      }
      if (!this.ysdk) {
        return { ok: false, available: false, reason: "offline", entries: [] };
      }
      const authorized = this.isPlayerAuthorized();
      const myUniqueId = this.getPlayerUniqueId();
      const opts = {
        quantityTop: Math.max(1, Math.min(20, Number(topCount) || 10)),
        includeUser: authorized,
        quantityAround: authorized ? 1 : 0,
      };
      const normalize = (e) => {
        const pl = e && e.player ? e.player : {};
        let avatar = "";
        try {
          if (typeof pl.getAvatarSrc === "function") {
            avatar = pl.getAvatarSrc("small") || "";
          }
        } catch (err) {}
        return {
          rank: Number(e?.rank) || 0,
          score: Number(e?.score) || 0,
          formattedScore: e?.formattedScore || String(Number(e?.score) || 0),
          name: (pl.publicName && String(pl.publicName).trim()) || "Игрок",
          avatar,
          uniqueId: pl.uniqueID || "",
        };
      };

      try {
        let raw = null;
        if (this.ysdk.leaderboards && typeof this.ysdk.leaderboards.getEntries === "function") {
          raw = await this.ysdk.leaderboards.getEntries(lbName, opts);
        } else if (this.leaderboards && typeof this.leaderboards.getLeaderboardEntries === "function") {
          raw = await this.leaderboards.getLeaderboardEntries(lbName, opts);
        } else {
          return { ok: false, available: false, reason: "unsupported", entries: [] };
        }

        const list = Array.isArray(raw?.entries) ? raw.entries.map(normalize) : [];
        let playerEntry = null;
        if (myUniqueId) {
          playerEntry = list.find((it) => it.uniqueId && it.uniqueId === myUniqueId) || null;
        }
        if (!playerEntry && authorized) {
          try {
            let pe = null;
            if (this.ysdk.leaderboards && typeof this.ysdk.leaderboards.getPlayerEntry === "function") {
              pe = await this.ysdk.leaderboards.getPlayerEntry(lbName);
            } else if (this.leaderboards && typeof this.leaderboards.getLeaderboardPlayerEntry === "function") {
              pe = await this.leaderboards.getLeaderboardPlayerEntry(lbName);
            }
            if (pe) playerEntry = normalize(pe);
          } catch (err) {}
        }

        return {
          ok: true,
          available: true,
          authorized,
          myUniqueId,
          userRank: Number(raw?.userRank) || (playerEntry ? playerEntry.rank : 0),
          playerEntry,
          entries: list,
        };
      } catch (e) {
        return {
          ok: false,
          available: true,
          authorized,
          reason: "error",
          entries: [],
        };
      }
    },

    submitScore(score, lbName = this.leaderboardName) {
      if (!this.leaderboardEnabled || !lbName) return;
      const val = Math.max(0, Math.floor(Number(score) || 0));
      if (val <= 0 || !this.ysdk) return;
      if (typeof window.invalidateLeaderboardCache === "function") {
        window.invalidateLeaderboardCache();
      }
      try {
        if (this.ysdk.leaderboards && typeof this.ysdk.leaderboards.setScore === "function") {
          const sendV2 = () => this.ysdk.leaderboards.setScore(lbName, val).catch(() => {});
          if (typeof this.ysdk.isAvailableMethod === "function") {
            this.ysdk
              .isAvailableMethod("leaderboards.setScore")
              .then((ok) => {
                if (ok) sendV2();
              })
              .catch(() => {});
          } else {
            sendV2();
          }
          return;
        }
        if (this.leaderboards && typeof this.leaderboards.setLeaderboardScore === "function") {
          const sendLegacy = () => this.leaderboards.setLeaderboardScore(lbName, val).catch(() => {});
          if (typeof this.ysdk.isAvailableMethod === "function") {
            this.ysdk
              .isAvailableMethod("leaderboards.setLeaderboardScore")
              .then((ok) => {
                if (ok) sendLegacy();
              })
              .catch(() => {});
          } else {
            sendLegacy();
          }
        }
      } catch (e) {}
    },
  };

  window.YaBridge = YaBridge;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => YaBridge._applyBodyCompliance(), { once: true });
  } else {
    YaBridge._applyBodyCompliance();
  }
  YaBridge.init().catch(() => {});
})();

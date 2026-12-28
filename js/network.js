"use strict";

// ====================================================================
// СЕТЕВОЙ МЕНЕДЖЕР (CLOUDFLARE WORKER RELAY)
// ====================================================================
const RELAY_WS_URL = "wss://ash-dungeon-relay.ilazombei.workers.dev";
const RELAY_NAME = "Cloudflare Relay";
const RELAY_MAX_FRAME_LEN = 65000;
let _relayWarmupPromise = null;
let _relayWarmupTs = 0;

function warmupRelayConnection(force = false) {
  const now = performance.now();
  if (!force && _relayWarmupPromise && now - _relayWarmupTs < 30000) {
    return _relayWarmupPromise;
  }
  _relayWarmupTs = now;
  const httpUrl = RELAY_WS_URL.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://");
  _relayWarmupPromise = fetch(`${httpUrl}/?warmup=1`, {
    method: "GET",
    mode: "no-cors",
    cache: "no-store",
    credentials: "omit",
  }).catch(() => {});
  return _relayWarmupPromise;
}

const MAX_PLAYERS = 4;
const PLAYER_RING_COLORS = ["#ffd166", "#80ed99", "#4cc9f0", "#ff758f"];

// Прямой WebSocket-клиент для комнатного ретранслятора на Cloudflare Workers
class WorkerRelayClient {
  constructor(baseUrl, roomId) {
    this.baseUrl = String(baseUrl || "").replace(/\/+$/, "");
    this.roomId = String(roomId || "").trim().toUpperCase();
    this.ws = null;
    this.connected = false;
    this.closed = false;
    this.pingTimer = null;
    this.topics = new Set();
    this.connectMs = 0;
    this.onMessage = null;
    this.onClose = null;
  }

  get bufferedAmount() {
    return this.ws ? this.ws.bufferedAmount : 0;
  }

  get activeNames() {
    return this.connected ? [RELAY_NAME] : [];
  }

  hasFullRelay() {
    return this.connected;
  }

  connect(timeoutMs = 7500) {
    const t0 = performance.now();
    const wsUrl = `${this.baseUrl}/?room=${encodeURIComponent(this.roomId)}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (ok) {
          this.connectMs = Math.max(1, Math.round(performance.now() - t0));
          resolve(this);
        } else {
          this.close();
          reject(err || new Error("Таймаут подключения к серверу"));
        }
      };

      timer = setTimeout(
        () => done(false, new Error("Таймаут подключения к серверу")),
        timeoutMs,
      );

      try {
        this.ws = new WebSocket(wsUrl);
      } catch (err) {
        done(false, err);
        return;
      }

      this.ws.onopen = () => {
        if (this.closed) {
          this.close();
          return;
        }
        this.connected = true;
        this.pingTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
              this.ws.send('{"_ping":1}');
            } catch (e) {}
          }
        }, 25000);
        done(true);
      };

      this.ws.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        let frame;
        try {
          frame = JSON.parse(ev.data);
        } catch (e) {
          return;
        }
        if (!frame || frame._ping || frame._pong) return;
        if (frame.t && typeof frame.p === "string") {
          if (this.topics.has(frame.t) && this.onMessage) {
            this.onMessage(frame.t, frame.p, "W");
          }
        }
      };

      this.ws.onerror = () => {
        if (!settled) done(false, new Error("Ошибка подключения к серверу"));
      };

      this.ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!settled) done(false, new Error("Соединение с сервером закрыто"));
        else if (wasConnected && !this.closed && this.onClose) {
          this.onClose();
        }
      };
    });
  }

  subscribe(topic) {
    if (topic) this.topics.add(topic);
  }

  publish(topic, obj) {
    this.publishRaw(topic, typeof obj === "string" ? obj : JSON.stringify(obj));
  }

  publishRaw(topic, strPayload) {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const frame = JSON.stringify({ t: topic, p: strPayload });
    if (frame.length > RELAY_MAX_FRAME_LEN) return false;
    try {
      this.ws.send(frame);
      return true;
    } catch (e) {
      return false;
    }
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
        this.ws.close();
      } catch (e) {}
      this.ws = null;
    }
    this.topics.clear();
  }
}

class NetManager {
  constructor() {
    this.mqtt = null;
    this.broker = null;
    this.clientId = "";
    this.topicHost = "";
    this.topicSelf = "";
    this.conn = null;
    this.conns = new Map();
    this.clientJoined = false;
    this.joinRetryTimer = null;
    this.sessionGen = 0;
    this.role = "none";
    this.mySlot = 0;
    this.roomId = "";
    this.sendTimer = 0;
    this.inputSeq = 0;
    this.runEpoch = 0;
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
    this.lobbyUseSave = false;
    this.lobbySaveInfo = null;
    this.rematchPlayers = [];
    this.rematch = { hostReady: false, hostCharId: "alchemist" };
    this.victoryMode = "ngplus";
    this.victoryPlayers = [];
    this.pauseStartTs = 0;
    this.pausedBy = "";

    window.addEventListener("beforeunload", () => {
      if (window.game && window.game.netRole !== "client") {
        saveRunSnapshot(window.game, "unload");
      }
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
    if (window.YANDEX_BUILD) return;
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

  getTransportTag() {
    if (this.role === "client") return "Relay";
    if (this.role === "host" && this.conns.size > 0) return "Relay";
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
        restartHold: false,
      }
    );
  }

  _hostSendRaw(entry, jsonStr, mqttStr, fast = false, checkBuffer = false) {
    if (!entry || entry.closed) return;
    if (this.mqtt && this.mqtt.connected && entry.clientTopic) {
      if (checkBuffer && this.mqtt.bufferedAmount > 8192) return;
      this.mqtt.publishRaw(
        entry.clientTopic,
        mqttStr || `{"_app":${jsonStr}}`,
      );
    }
  }

  _hostSendToEntry(entry, payload, checkBuffer = false, fast = false) {
    if (!entry || entry.closed) return;
    const jsonStr = JSON.stringify(payload);
    this._hostSendRaw(entry, jsonStr, null, fast, checkBuffer);
  }

  _clientSend(payload, checkBuffer = false, fast = false) {
    if (this.mqtt && this.mqtt.connected && this.topicHost) {
      if (checkBuffer && this.mqtt.bufferedAmount > 8192) return;
      const jsonStr = JSON.stringify(payload);
      this.mqtt.publishRaw(
        this.topicHost,
        `{"from":"${this.clientId}","_app":${jsonStr}}`,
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
  }

  disconnect() {
    this.sessionGen++;
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    if (this.joinRetryTimer) {
      clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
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

    if (this.mqtt) {
      try {
        this.mqtt.close();
      } catch (e) {}
    }

    this.mqtt = null;
    this.broker = null;
    this.conn = null;
    this.clientJoined = false;
    this.topicHost = "";
    this.topicSelf = "";
    this.role = "none";
    this.mySlot = 0;
    this.roomId = "";
    this.inputSeq = 0;
    this.runEpoch = 0;
    this.pendingRoll = false;
    this.lastInputSent = null;
    this.pingMs = 0;
    this.pingSamples = [];
    this.lobbyPlayers = [];
    this.lobbyHostReady = false;
    this.lobbyUseSave = false;
    this.lobbySaveInfo = null;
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
    if (typeof syncRunSaveUI === "function") syncRunSaveUI();
    if (typeof syncLobbyFloatingBadge === "function") syncLobbyFloatingBadge();
  }

  async hostRoom(useSavedCoop = false) {
    this.disconnect();
    const coopSave = loadRunSave("coop");
    this.lobbyUseSave = !!(useSavedCoop && coopSave);
    const myGen = this.sessionGen;
    this.role = "host";
    this.mySlot = 0;
    this.clientId = "h" + Math.random().toString(36).slice(2, 11);
    this.setStatus("Подключение к сети...");

    this.roomId = `ASH-${randInt(1000, 9999)}`;
    const bus = new WorkerRelayClient(RELAY_WS_URL, this.roomId);
    try {
      warmupRelayConnection();
      await bus.connect(20000);
    } catch (err) {
      if (this.sessionGen === myGen) {
        this.role = "none";
        this.roomId = "";
        this.setStatus(
          "Не удалось подключиться к серверу. Проверь интернет.",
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
    this.topicHost = `tears_gazyava/${this.roomId}/to_host`;

    bus.onMessage = (topic, raw, relayCode) => {
      this._onHostMqtt(raw, relayCode);
    };
    bus.onClose = () => {
      if (this.sessionGen !== myGen) return;
      this.log("HOST", "Все сигнальные серверы отключились");
      if (gameState === STATE.MENU) {
        this.setStatus("Потеряна связь с сервером лобби. Пересоздай комнату.", true);
      }
    };

    bus.subscribe(this.topicHost);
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
    document.getElementById("mp-coop-save-box")?.classList.add("hidden");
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
    if (typeof syncRunSaveUI === "function") syncRunSaveUI();
    this.syncLobby();
    this.setStatus(
      `Комната открыта (${this.broker.name}, ${bus.connectMs} мс)`,
    );
  }

  _findSlotByPeer(peerId) {
    for (const [slot, entry] of this.conns.entries()) {
      if (entry.peerId === peerId) return slot;
    }
    return -1;
  }

  async _onHostMqtt(raw) {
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
        closed: false,
        lastStaticSig: "",
        lastInputSeq: 0,
        lastInputEpoch: -1,
        charId: msg.charId || "warden",
        input: { mx: 0, my: 0, sx: 0, sy: 0, roll: false, restartHold: false },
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
          return null;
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

    if (msg._sig === "leave") {
      this.onHostClientClose(slot);
    } else if (msg._app) {
      this.onHostData(slot, msg._app);
    }
  }

  onHostClientClose(slot) {
    if (!this.conns.has(slot)) return;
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
        rp.disconnected = true;
        rp.restartHold = false;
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

    this.setStatus(`Подключение к ${cleanId}...`);
    const bus = new WorkerRelayClient(RELAY_WS_URL, cleanId);
    try {
      warmupRelayConnection();
      await bus.connect(20000);
    } catch (err) {
      if (this.sessionGen === myGen) {
        this.role = "none";
        this.roomId = "";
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
        return !!(self.clientJoined && self.mqtt && self.mqtt.connected);
      },
      get dataChannel() {
        return null;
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

    bus.onMessage = (topic, raw) => {
      this._onClientMqtt(raw);
    };
    bus.onClose = () => {
      if (this.sessionGen !== myGen) return;
      this._onHostLost();
    };

    bus.subscribe(this.topicSelf);

    setTimeout(sendJoin, 120);
    this.joinRetryTimer = setInterval(sendJoin, 1500);

    this.connectTimeout = setTimeout(() => {
      if (this.sessionGen !== myGen) return;
      if (!this.clientJoined) {
        if (this.joinRetryTimer) {
          clearInterval(this.joinRetryTimer);
          this.joinRetryTimer = null;
        }
        this.connectTimeout = null;
        try {
          if (this.mqtt) this.mqtt.close();
        } catch (e) {}
        this.mqtt = null;
        this.broker = null;
        this.conn = null;
        this.role = "none";
        this.roomId = "";
        this.topicHost = "";
        this.topicSelf = "";
        this.setStatus(
          `Комната ${cleanId} не найдена или уже закрыта.`,
          true,
        );
      }
    }, 15000);
  }

  _onHostLost() {
    if ((gameState === STATE.PLAYING || gameState === STATE.PAUSED) && window.game) {
      if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
      gameState = STATE.PAUSED;
      window.YaBridge?.gameplayStop();
      this.pauseStartTs = 0;
      const cp = document.getElementById("client-pause-screen");
      if (cp) {
        const badge = cp.querySelector(".dota-pause-badge");
        const title = cp.querySelector(".dota-pause-title");
        const byEl = document.getElementById("client-pause-by");
        const tEl = document.getElementById("client-pause-timer");
        const hintEl = cp.querySelector(".dota-pause-hint");
        if (badge) badge.textContent = "ПОТЕРЯ СВЯЗИ";
        if (title) title.textContent = "СВЯЗЬ С ХОСТОМ ПОТЕРЯНА";
        if (byEl) byEl.textContent = "Хост вышел из комнаты или соединение прервалось";
        if (tEl) tEl.textContent = "—";
        if (hintEl) hintEl.textContent = "Вернитесь в главное меню, чтобы начать новый забег";
        cp.classList.remove("hidden");
        if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
      } else {
        window.game.showBanner("СВЯЗЬ С ХОСТОМ ПОТЕРЯНА", "Вернись в меню", "#ff595e");
      }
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

  _onClientMqtt(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    if (!msg) return;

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
    const coopSave = this.lobbyUseSave ? loadRunSave("coop") : null;
    if (this.lobbyUseSave && !coopSave) this.lobbyUseSave = false;
    const hostChar = coopSave ? coopSave.charId : selectedCharId;
    const list = [
      {
        slot: 0,
        charId: hostChar,
        isHost: true,
        ready: !!this.lobbyHostReady,
        lockedBySave: !!coopSave,
      },
    ];
    const slots = Array.from(this.conns.keys()).sort((a, b) => a - b);
    for (const s of slots) {
      const entry = this.conns.get(s);
      const savedSlot = coopSave
        ? (coopSave.remotePlayers || []).find((rp) => rp.slot === s)
        : null;
      const slotChar = savedSlot ? savedSlot.charId : entry.charId;
      list.push({
        slot: s,
        charId: slotChar,
        isHost: false,
        ready: !!entry.ready,
        lockedBySave: !!savedSlot,
      });
    }
    return list;
  }

  setLobbyUseSave(useSave) {
    if (this.role !== "host") return;
    const coopSave = loadRunSave("coop");
    this.lobbyUseSave = !!(useSave && coopSave);
    this.lobbyHostReady = false;
    for (const entry of this.conns.values()) entry.ready = false;
    this.syncLobby();
  }

  syncLobby() {
    if (this.role !== "host") return;
    const coopSave = this.lobbyUseSave ? loadRunSave("coop") : null;
    if (this.lobbyUseSave && !coopSave) this.lobbyUseSave = false;
    this.lobbySaveInfo = coopSave
      ? {
          summary: formatSaveSummary(coopSave),
          floorTitle: coopSave.floorTitle || "",
          slots: [
            { slot: 0, charId: coopSave.charId },
            ...(coopSave.remotePlayers || []).map((rp) => ({
              slot: rp.slot,
              charId: rp.charId,
            })),
          ],
        }
      : null;
    this.lobbyPlayers = this.getLobbyRoster();
    this.broadcast({
      type: "lobby_sync",
      players: this.lobbyPlayers,
      saveInfo: this.lobbySaveInfo,
    });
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
    const meLocked = (this.lobbyPlayers || []).find(
      (x) => x.slot === this.mySlot && x.lockedBySave,
    );
    if (meLocked) return;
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
    document.getElementById("mp-coop-save-box")?.classList.add("hidden");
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
    const myHeroLocked = !!(me && me.lockedBySave);
    if (charsWrap) {
      charsWrap.classList.toggle("save-locked", myHeroLocked);
      charsWrap.querySelectorAll(".mp-lobby-char-btn").forEach((btn) => {
        btn.classList.toggle("selected", btn.dataset.id === myCharId);
        btn.disabled = myHeroLocked;
      });
    }
    if (typeof renderLobbySaveBanner === "function") renderLobbySaveBanner();
    if (typeof syncLobbyFloatingBadge === "function") syncLobbyFloatingBadge();

    if (readyBtn) {
      readyBtn.classList.toggle("active", myReady);
      const readyCount = players.filter((x) => x.ready).length;
      const compactMob = typeof isMobileLayout === "function" && isMobileLayout();
      if (players.length < 2) {
        readyBtn.textContent = myReady
          ? compactMob
            ? "Отменить (ждём…)"
            : "Отменить готовность (ждём игроков)"
          : "Готов";
      } else {
        readyBtn.textContent = myReady
          ? compactMob
            ? `Отменить (${readyCount}/${players.length})`
            : `Отменить готовность (${readyCount}/${players.length})`
          : `Готов (${readyCount}/${players.length})`;
      }
    }
    if (typeof refreshAllHeroSliders === "function") {
      requestAnimationFrame(refreshAllHeroSliders);
    }
    if (typeof fitFluidMenuLayout === "function") {
      requestAnimationFrame(fitFluidMenuLayout);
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

  hostStartGame(forceFresh = false) {
    if (this.role !== "host" || this.conns.size === 0) return;
    // При рестарте прямо из забега сохраняем текущих выбранных героев хоста и всех подключённых гостей
    if (forceFresh && window.game) {
      if (window.game.charConfig && window.game.charConfig.id) {
        selectedCharId = window.game.charConfig.id;
      }
      for (const [s, entry] of this.conns.entries()) {
        const curRp = window.game.getPlayerBySlot ? window.game.getPlayerBySlot(s) : null;
        if (curRp && curRp.charId) entry.charId = curRp.charId;
      }
    }
    const coopSave = !forceFresh && this.lobbyUseSave ? loadRunSave("coop") : null;
    const roster = this.getLobbyRoster();
    this.runEpoch = (this.runEpoch || 0) + 1;
    this.lobbyHostReady = false;
    this.lobbyUseSave = false;
    this.lobbySaveInfo = null;
    for (const entry of this.conns.values()) {
      entry.lastStaticSig = "";
      entry.lastInputSeq = 0;
      entry.lastInputEpoch = this.runEpoch;
      entry.ready = false;
      entry.input = { mx: 0, my: 0, sx: 0, sy: 0, roll: false, restartHold: false };
    }
    rHoldTimer = 0;
    rHoldLocked = isActionDown("restart");
    if (!coopSave) clearRunSave("coop");
    startOnlineGame("host", roster, 0, coopSave);
    const initState = coopSave && window.game ? window.game.serializeNetState(true) : null;
    this.broadcast({ type: "start", epoch: this.runEpoch, roster, state: initState });
    if (initState) {
      const curSig = window.game.getNetStaticSig();
      for (const entry of this.conns.values()) entry.lastStaticSig = curSig;
    }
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
      const msgEpoch = Number.isFinite(msg.epoch) ? msg.epoch : 0;
      if (msgEpoch < (this.runEpoch || 0)) {
        return;
      }
      if (entry.lastInputEpoch === undefined || msgEpoch > entry.lastInputEpoch) {
        entry.lastInputEpoch = msgEpoch;
        entry.lastInputSeq = 0;
      }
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
        restartHold: !!msg.restartHold,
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
      else if (msg.action === "reroll") {
        if (rp.alive !== false && !rp.isGhost) window.game.tryShopReroll();
      }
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
      this.lobbySaveInfo = msg.saveInfo || null;
      this.renderLobbyUI();
    } else if (msg.type === "start") {
      this.clientJoined = true;
      this.runEpoch = Number.isFinite(msg.epoch) ? msg.epoch : (this.runEpoch || 0) + 1;
      this.lastInputSent = null;
      this.pendingRoll = false;
      touchInput.roll = false;
      rHoldTimer = 0;
      rHoldLocked = isActionDown("restart");
      startOnlineGame("client", msg.roster || [], this.mySlot, null, msg.state || null);
    } else if (msg.type === "ng_plus" && window.game) {
      this.clientJoined = true;
      hideAllOverlays();
      if (msg.state) window.game.applyNetState(msg.state);
      gameState = STATE.PLAYING;
      window.YaBridge?.gameplayStart();
    } else if (msg.type === "pause_sync") {
      this.clientJoined = true;
      if (msg.paused) {
        gameState = STATE.PAUSED;
        window.YaBridge?.gameplayStop();
        this.pauseStartTs = performance.now();
        this.pausedBy = msg.by || "Хост";
        const cpEl = document.getElementById("client-pause-screen");
        const badgeEl = cpEl ? cpEl.querySelector(".dota-pause-badge") : null;
        const titleEl = cpEl ? cpEl.querySelector(".dota-pause-title") : null;
        const hintEl = cpEl ? cpEl.querySelector(".dota-pause-hint") : null;
        if (badgeEl) badgeEl.textContent = "СЕТЕВАЯ ПАУЗА";
        if (titleEl) titleEl.textContent = "ИГРА ПРИОСТАНОВЛЕНА";
        if (hintEl) hintEl.textContent = "Ожидание хоста";
        const byEl = document.getElementById("client-pause-by");
        if (byEl) byEl.textContent = `${this.pausedBy} поставил игру на паузу`;
        const tEl = document.getElementById("client-pause-timer");
        if (tEl) tEl.textContent = "00:00";
        document
          .getElementById("client-pause-screen")
          ?.classList.remove("hidden");
        if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
      } else {
        document
          .getElementById("client-pause-screen")
          ?.classList.add("hidden");
        if (gameState === STATE.PAUSED) {
          gameState = STATE.PLAYING;
          window.YaBridge?.gameplayStart();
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
    this.runEpoch = (this.runEpoch || 0) + 1;
    this.rematch.hostReady = false;
    for (const entry of this.conns.values()) {
      entry.ready = false;
      entry.lastStaticSig = "";
      entry.lastInputSeq = 0;
      entry.lastInputEpoch = this.runEpoch;
      entry.input = { mx: 0, my: 0, sx: 0, sy: 0, roll: false, restartHold: false };
    }
    this.broadcast({ type: "start", epoch: this.runEpoch, roster });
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
      this.runEpoch = (this.runEpoch || 0) + 1;
      this.rematch.hostReady = false;
      for (const entry of this.conns.values()) {
        entry.ready = false;
        entry.lastStaticSig = "";
        entry.lastInputSeq = 0;
        entry.lastInputEpoch = this.runEpoch;
        entry.input = { mx: 0, my: 0, sx: 0, sy: 0, roll: false, restartHold: false };
      }
      this.broadcast({ type: "start", epoch: this.runEpoch, roster });
      startOnlineGame("host", roster, 0);
    } else {
      this.rematch.hostReady = false;
      for (const entry of this.conns.values()) {
        entry.ready = false;
        entry.lastStaticSig = "";
      }
      hideAllOverlays();
      gameState = STATE.PLAYING;
      window.YaBridge?.gameplayStart();
      window.game.loadFloor(window.game.floorIndex + 1);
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
    const restartNow =
      gameState === STATE.PLAYING &&
      !window.YaBridge?.isAudioBlocked() &&
      isActionDown("restart") &&
      !rHoldLocked;

    const prev = this.lastInputSent;
    const restartChanged = !prev || prev.restartHold !== restartNow;
    const changed =
      !prev ||
      prev.mx !== mx ||
      prev.my !== my ||
      prev.sx !== sx ||
      prev.sy !== sy ||
      rollNow ||
      restartChanged;

    const now = performance.now();
    const elapsed = now - this.lastInputSendTs;
    const keepaliveMs = mx !== 0 || my !== 0 || sx !== 0 || sy !== 0 || restartNow ? 33 : 90;
    const minGapMs = rollNow || restartChanged ? 0 : 12;

    if (!changed && elapsed < keepaliveMs) return;
    if (changed && elapsed < minGapMs) return;

    this.pendingRoll = false;
    touchInput.roll = false;
    this.lastInputSendTs = now;
    this.lastInputSent = { mx, my, sx, sy, restartHold: restartNow };

    this._clientSend(
      {
        type: "input",
        epoch: this.runEpoch || 0,
        seq: ++this.inputSeq,
        mx,
        my,
        sx,
        sy,
        roll: rollNow,
        restartHold: restartNow,
      },
      !(rollNow || restartChanged),
      true,
    );
  }

  tickHostState(game, dt) {
    if (this.role !== "host" || this.conns.size === 0) return;
    this.sendTimer -= dt;
    if (this.sendTimer > 0) return;

    const curSig = game.getNetStaticSig();
    const needFull = [];
    const deltaList = [];

    for (const entry of this.conns.values()) {
      if (entry.lastStaticSig !== curSig) needFull.push(entry);
      else deltaList.push(entry);
    }
    this.sendTimer = 0.033;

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

// Фоновый прогрев соединения при открытии вкладки «Сетевая» или взаимодействии с формой комнаты
document.addEventListener(
  "click",
  (ev) => {
    const target =
      ev.target && ev.target.closest
        ? ev.target.closest(
            '#nav-tab-mp, [data-menu-tab="mp"], #mp-room-input, #btn-mp-host, #btn-mp-join',
          )
        : null;
    if (target) warmupRelayConnection();
  },
  { passive: true },
);

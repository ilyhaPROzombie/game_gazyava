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
    this._chunks = new Map();
    this._chunkSeq = 0;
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
        }, 10000);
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
          if (!this.topics.has(frame.t) || !this.onMessage) return;
          if (frame.p.startsWith('{"_chk":')) {
            let chk;
            try {
              chk = JSON.parse(frame.p);
            } catch (e) {
              return;
            }
            if (
              !chk ||
              typeof chk._chk !== "string" ||
              !chk._chk ||
              !Number.isInteger(chk.n) ||
              chk.n <= 0 ||
              chk.n > 32 ||
              !Number.isInteger(chk.i) ||
              chk.i < 0 ||
              chk.i >= chk.n ||
              typeof chk.d !== "string"
            ) {
              return;
            }
            const now = performance.now();
            if (this._chunks.size > 16) {
              for (const [k, v] of this._chunks.entries()) {
                if (now - v.ts > 10000) this._chunks.delete(k);
              }
              while (this._chunks.size >= 32) {
                const oldestKey = this._chunks.keys().next().value;
                this._chunks.delete(oldestKey);
              }
            }
            const cKey = `${frame.t}|${chk._chk}`;
            let entry = this._chunks.get(cKey);
            if (!entry || entry.n !== chk.n) {
              entry = { n: chk.n, parts: new Array(chk.n), got: 0, ts: now };
              this._chunks.set(cKey, entry);
            }
            if (entry.parts[chk.i] === undefined) {
              entry.parts[chk.i] = chk.d;
              entry.got++;
            }
            if (entry.got >= entry.n) {
              this._chunks.delete(cKey);
              this.onMessage(frame.t, entry.parts.join(""), "W");
            }
            return;
          }
          this.onMessage(frame.t, frame.p, "W");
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
    if (frame.length <= RELAY_MAX_FRAME_LEN) {
      try {
        this.ws.send(frame);
        return true;
      } catch (e) {
        return false;
      }
    }
    const CHUNK_CHARS = 18000;
    const total = Math.ceil(strPayload.length / CHUNK_CHARS);
    if (total > 32) return false;
    const cid = `${(this._chunkSeq = (this._chunkSeq + 1) % 100000)}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      for (let i = 0; i < total; i++) {
        const part = strPayload.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS);
        const cFrame = JSON.stringify({
          t: topic,
          p: JSON.stringify({ _chk: cid, i, n: total, d: part }),
        });
        if (cFrame.length > RELAY_MAX_FRAME_LEN) return false;
        this.ws.send(cFrame);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  close(delayMs = 0) {
    this.closed = true;
    this.connected = false;
    this.onMessage = null;
    this.onClose = null;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    const wsRef = this.ws;
    this.ws = null;
    this.topics.clear();
    this._chunks.clear();
    if (wsRef) {
      const doClose = () => {
        try {
          wsRef.close();
        } catch (e) {}
      };
      if (delayMs > 0 && wsRef.readyState === WebSocket.OPEN) {
        setTimeout(doClose, delayMs);
      } else {
        doClose();
      }
    }
  }
}

class NetManager {
  constructor() {
    this.mqtt = null;
    this.broker = null;
    this.clientId = "";
    this.topicHost = "";
    this.topicSelf = "";
    this.topicRoom = "";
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
    this._joinInitTimer = null;
    this._pauseSyncTs = 0;
    this.pendingInputs = [];
    this._lastHostMsgTs = 0;
    this._hostReconnectTimer = null;
    this._hostReconnecting = false;
    this.pendingRoll = false;
    this.lastInputSent = null;
    this.lastInputSendTs = 0;
    this.lastSyncReqTs = 0;
    this.pingMs = 0;
    this.pingSamples = [];
    this.pingTimer = 0;
    this._bgPingInterval = null;
    this._hostResumeGraceUntil = 0;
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

    this._unloadSentGen = -1;
    const notifyUnload = () => {
      if (window.game && window.game.netRole !== "client") {
        saveRunSnapshot(window.game, "unload");
      }
      if (this._unloadSentGen === this.sessionGen) return;
      this._unloadSentGen = this.sessionGen;
      if (this.role === "client" && this.mqtt && this.mqtt.connected && this.topicHost) {
        this.mqtt.publish(this.topicHost, { _sig: "leave", from: this.clientId });
      } else if (this.role === "host" && this.mqtt && this.mqtt.connected) {
        if (this.topicRoom) {
          this.mqtt.publish(this.topicRoom, { _sig: "host_closed" });
        } else {
          for (const entry of this.conns.values()) {
            if (entry.clientTopic) {
              this.mqtt.publish(entry.clientTopic, { _sig: "host_closed" });
            }
          }
        }
      }
    };
    window.addEventListener("beforeunload", notifyUnload);
    window.addEventListener("pagehide", (ev) => {
      if (ev && ev.persisted) return;
      notifyUnload();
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

  getAckSeq(slot) {
    return this.conns.get(slot)?.lastInputSeq || 0;
  }

  _hostBroadcastRaw(mqttStr, checkBuffer = false) {
    if (this.role !== "host" || !this.mqtt || !this.mqtt.connected || !this.topicRoom) return false;
    if (checkBuffer && this.mqtt.bufferedAmount > 32768) return false;
    return !!this.mqtt.publishRaw(this.topicRoom, mqttStr);
  }

  _hostSendRaw(entry, jsonStr, mqttStr, fast = false, checkBuffer = false) {
    if (!entry || entry.closed) return false;
    if (this.mqtt && this.mqtt.connected && entry.clientTopic) {
      if (checkBuffer && this.mqtt.bufferedAmount > 32768) return false;
      return !!this.mqtt.publishRaw(
        entry.clientTopic,
        mqttStr || `{"_app":${jsonStr}}`,
      );
    }
    return false;
  }

  _hostSendToEntry(entry, payload, checkBuffer = false, fast = false) {
    if (!entry || entry.closed) return;
    const jsonStr = JSON.stringify(payload);
    this._hostSendRaw(entry, jsonStr, null, fast, checkBuffer);
  }

  _clientSend(payload, checkBuffer = false, fast = false) {
    if (this.mqtt && this.mqtt.connected && this.topicHost) {
      if (checkBuffer && this.mqtt.bufferedAmount > 16384) return;
      const jsonStr = JSON.stringify(payload);
      this.mqtt.publishRaw(
        this.topicHost,
        `{"from":"${this.clientId}","_app":${jsonStr}}`,
      );
    }
  }

  broadcast(payload, checkBuffer = false, fast = false) {
    if (this.role !== "host" || this.conns.size === 0) return false;
    const jsonStr = JSON.stringify(payload);
    const mqttStr = `{"_app":${jsonStr}}`;
    if (this.topicRoom) {
      return this._hostBroadcastRaw(mqttStr, checkBuffer);
    }
    let anyOk = false;
    for (const entry of this.conns.values()) {
      if (this._hostSendRaw(entry, jsonStr, mqttStr, fast, checkBuffer)) anyOk = true;
    }
    return anyOk;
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
    if (this._joinInitTimer) {
      clearTimeout(this._joinInitTimer);
      this._joinInitTimer = null;
    }
    if (this._bgPingInterval) {
      clearInterval(this._bgPingInterval);
      this._bgPingInterval = null;
    }
    if (this._hostReconnectTimer) {
      clearTimeout(this._hostReconnectTimer);
      this._hostReconnectTimer = null;
    }
    this._hostReconnecting = false;

    let sentBye = false;
    if (this.role === "client" && this.mqtt && this.mqtt.connected && this.topicHost) {
      try {
        sentBye = !!this.mqtt.publish(this.topicHost, { _sig: "leave", from: this.clientId });
      } catch (e) {}
    } else if (this.role === "host" && this.mqtt && this.mqtt.connected) {
      if (this.topicRoom) {
        try {
          sentBye = !!this.mqtt.publish(this.topicRoom, { _sig: "host_closed" });
        } catch (e) {}
      }
      for (const entry of this.conns.values()) {
        if (entry.clientTopic) {
          try {
            if (this.mqtt.publish(entry.clientTopic, { _sig: "host_closed" })) sentBye = true;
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
        this.mqtt.close(sentBye ? 160 : 0);
      } catch (e) {}
    }

    this.mqtt = null;
    this.broker = null;
    this.conn = null;
    this.clientJoined = false;
    this.topicHost = "";
    this.topicSelf = "";
    this.topicRoom = "";
    this.role = "none";
    this.mySlot = 0;
    this.roomId = "";
    this.inputSeq = 0;
    this.runEpoch = 0;
    this.pendingRoll = false;
    this.lastInputSent = null;
    this.pendingInputs = [];
    this._lastHostMsgTs = 0;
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
    const _cpReset = document.getElementById("client-pause-screen");
    if (_cpReset) {
      _cpReset.classList.add("hidden");
      _cpReset.classList.remove("is-disconnected");
      document.getElementById("btn-client-pause-items")?.classList.remove("hidden");
      document.getElementById("btn-client-pause-controls")?.classList.remove("hidden");
      document.getElementById("client-pause-timer")?.classList.remove("hidden");
      const _cpMenuBtn = document.getElementById("btn-client-pause-menu");
      if (_cpMenuBtn) {
        _cpMenuBtn.classList.add("btn-secondary");
        _cpMenuBtn.textContent = "Выйти в меню";
      }
    }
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
    this.topicRoom = `tears_gazyava/${this.roomId}/from_host`;

    const attachHostBus = (activeBus) => {
      this.mqtt = activeBus;
      this.broker = { name: activeBus.activeNames.join(" + ") };
      activeBus.onMessage = (topic, raw, relayCode) => {
        this._onHostMqtt(raw, relayCode);
      };
      activeBus.onClose = () => {
        if (this.sessionGen !== myGen) return;
        this.log("HOST", "Соединение с релеем прервалось");
        if (gameState === STATE.MENU) {
          this._tryReconnectHostLobby(myGen, attachHostBus);
          return;
        }
        for (const s of Array.from(this.conns.keys())) {
          this.onHostClientClose(s);
        }
        if ((gameState === STATE.PLAYING || gameState === STATE.PAUSED) && window.game) {
          window.game.showBanner(
            "СВЯЗЬ С СЕРВЕРОМ ПОТЕРЯНА",
            "Онлайн-сессия завершена, забег продолжается соло",
            "#ff595e",
          );
        } else if (gameState === STATE.DEAD) {
          this.prepareDeathLobby(null);
        } else if (gameState === STATE.VICTORY) {
          this.prepareVictoryLobby(null);
        }
      };
      activeBus.subscribe(this.topicHost);
    };
    attachHostBus(bus);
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

  _getStableClientId() {
    try {
      let cid = sessionStorage.getItem("ash_mp_tab_cid");
      if (!cid || !/^c[a-z0-9]{6,14}$/i.test(cid)) {
        cid = "c" + Math.random().toString(36).slice(2, 11);
        sessionStorage.setItem("ash_mp_tab_cid", cid);
      }
      return cid;
    } catch (_) {
      return "c" + Math.random().toString(36).slice(2, 11);
    }
  }

  async _tryReconnectHostLobby(myGen, attachHostBus) {
    if (this._hostReconnecting || this.sessionGen !== myGen || this.role !== "host") return;
    this._hostReconnecting = true;
    const roomCode = this.roomId;
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (this.sessionGen !== myGen || this.role !== "host" || gameState !== STATE.MENU) {
        this._hostReconnecting = false;
        return;
      }
      this.setStatus(`Переподключение лобби ${roomCode} (${attempt}/3)...`);
      await new Promise((res) => {
        this._hostReconnectTimer = setTimeout(() => {
          this._hostReconnectTimer = null;
          res();
        }, attempt * 900);
      });
      if (this.sessionGen !== myGen || this.role !== "host" || gameState !== STATE.MENU) {
        this._hostReconnecting = false;
        return;
      }
      const nextBus = new WorkerRelayClient(RELAY_WS_URL, roomCode);
      try {
        warmupRelayConnection(true);
        await nextBus.connect(8000);
      } catch (_) {
        nextBus.close();
        continue;
      }
      if (this.sessionGen !== myGen || this.role !== "host" || gameState !== STATE.MENU) {
        nextBus.close();
        this._hostReconnecting = false;
        return;
      }
      this._hostReconnecting = false;
      attachHostBus(nextBus);
      const nowR = performance.now();
      for (const entry of this.conns.values()) {
        entry.lastSeen = nowR;
      }
      this.syncLobby();
      this.setStatus(`Комната ${roomCode} восстановлена (${nextBus.connectMs} мс)`);
      return;
    }
    this._hostReconnecting = false;
    if (this.sessionGen === myGen && gameState === STATE.MENU) {
      this.disconnect();
      this.setStatus("Потеряна связь с сервером лобби. Пересоздай комнату.", true);
    }
  }

  kickSlot(slot) {
    if (this.role !== "host" || slot <= 0 || !this.conns.has(slot)) return;
    this.sendToSlot(slot, {
      type: "rejected",
      reason: "Хост освободил слот в лобби",
    });
    this.onHostClientClose(slot);
  }

  _getTakenHeroes(excludeSlot = -1, mode = "lobby") {
    const taken = new Set();
    if (mode === "lobby") {
      const coopSave = this.lobbyUseSave ? loadRunSave("coop") : null;
      const hostChar = coopSave ? coopSave.charId : selectedCharId;
      if (excludeSlot !== 0 && hostChar) taken.add(hostChar);
      for (const [s, e] of this.conns.entries()) {
        if (s === excludeSlot || !e) continue;
        const savedSlot = coopSave
          ? (coopSave.remotePlayers || []).find((rp) => rp.slot === s)
          : null;
        const cid = savedSlot ? savedSlot.charId : e.charId;
        if (cid) taken.add(cid);
      }
    } else {
      if (excludeSlot !== 0 && this.rematch?.hostCharId) taken.add(this.rematch.hostCharId);
      for (const [s, e] of this.conns.entries()) {
        if (s !== excludeSlot && e && e.charId) taken.add(e.charId);
      }
    }
    return taken;
  }

  _pickFreeHero(preferredId, excludeSlot = -1, mode = "lobby") {
    const taken = this._getTakenHeroes(excludeSlot, mode);
    if (preferredId && CHARACTERS.some((c) => c.id === preferredId) && !taken.has(preferredId)) {
      return preferredId;
    }
    for (const c of CHARACTERS) {
      if (!taken.has(c.id)) return c.id;
    }
    return preferredId || "warden";
  }

  _startClientBgPing() {
    if (this._bgPingInterval) {
      clearInterval(this._bgPingInterval);
      this._bgPingInterval = null;
    }
    this._bgPingInterval = setInterval(() => {
      if (this.role === "client" && this.conn && this.conn.open) {
        this._clientSend(
          { type: "ping", ts: performance.now(), pingMs: this.pingMs },
          false,
          true,
        );
      }
    }, 1500);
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
      const _joinSave = this.lobbyUseSave ? loadRunSave("coop") : null;
      const _savedJoinSlot = _joinSave
        ? (_joinSave.remotePlayers || []).find((rp) => rp && rp.slot === freeSlot)
        : null;
      const entry = {
        peerId: fromId,
        clientTopic,
        closed: false,
        lastStaticSig: "",
        lastInputSeq: 0,
        lastInputEpoch: -1,
        charId: _savedJoinSlot
          ? _savedJoinSlot.charId
          : this._pickFreeHero(msg.charId || "alchemist", freeSlot, "lobby"),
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
        if (!rp._preDisconnectState) {
          rp._preDisconnectState = {
            hp: rp.hp,
            soulHearts: rp.soulHearts,
            isGhost: !!rp.isGhost,
            alive: rp.alive !== false,
          };
        }
        rp.alive = false;
        rp.isGhost = true;
        rp.disconnected = true;
        rp.restartHold = false;
        rp.waitingLevelUp = false;
        rp.pendingLevelUps = 0;
      }

      // Если живых игроков не осталось (например, хост был призраком, а последний гость вышел) — конец игры в любом активном состоянии!
      if (
        (gameState === STATE.PLAYING || gameState === STATE.PAUSED) &&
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
    this.clientId = this._getStableClientId();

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
    this.topicRoom = `tears_gazyava/${cleanId}/from_host`;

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

    this._joinInitTimer = setTimeout(() => {
      this._joinInitTimer = null;
      sendJoin();
    }, 60);
    this.joinRetryTimer = setInterval(sendJoin, 700);

    this.connectTimeout = setTimeout(() => {
      if (this.sessionGen !== myGen) return;
      if (!this.clientJoined) {
        this.disconnect();
        this.setStatus(
          `Комната ${cleanId} не найдена или уже закрыта.`,
          true,
        );
      }
    }, 5000);
  }

  _onHostLost() {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    if (this.joinRetryTimer) {
      clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
    if (this._joinInitTimer) {
      clearTimeout(this._joinInitTimer);
      this._joinInitTimer = null;
    }
    if (this._bgPingInterval) {
      clearInterval(this._bgPingInterval);
      this._bgPingInterval = null;
    }
    this.clientJoined = false;
    if (gameState === STATE.MENU) {
      this.disconnect();
      this.setStatus("Соединение с комнатой разорвано.", true);
      return;
    }
    if (this.mqtt) {
      try {
        this.mqtt.close();
      } catch (e) {}
      this.mqtt = null;
    }
    if ((gameState === STATE.PLAYING || gameState === STATE.PAUSED) && window.game) {
      if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
      if (typeof hideUiTooltip === "function") hideUiTooltip();
      if (typeof closeItemsModal === "function") closeItemsModal();
      clientLocalPauseOpen = false;
      document.getElementById("pause-screen")?.classList.add("hidden");
      document.getElementById("controls-screen")?.classList.add("hidden");
      document.getElementById("banner")?.classList.remove("show");
      window.game.bannerTimer = 0;
      gameState = STATE.PAUSED;
      window.YaBridge?.gameplayStop();
      this.pauseStartTs = 0;
      this.pendingInputs = [];
      this._lastHostMsgTs = 0;
      const cp = document.getElementById("client-pause-screen");
      if (cp) {
        cp.classList.add("is-disconnected");
        const badge = cp.querySelector(".dota-pause-badge");
        const title = cp.querySelector(".dota-pause-title");
        const byEl = document.getElementById("client-pause-by");
        const tEl = document.getElementById("client-pause-timer");
        const hintEl = cp.querySelector(".dota-pause-hint");
        const itemsBtn = document.getElementById("btn-client-pause-items");
        const ctrlBtn = document.getElementById("btn-client-pause-controls");
        const menuBtn = document.getElementById("btn-client-pause-menu");
        if (badge) badge.textContent = "СОЕДИНЕНИЕ ПРЕРВАНО";
        if (title) title.textContent = "СВЯЗЬ С ХОСТОМ ПОТЕРЯНА";
        if (byEl) byEl.textContent = "Хост вышел из комнаты или соединение оборвалось";
        if (tEl) {
          tEl.textContent = "";
          tEl.classList.add("hidden");
        }
        if (hintEl) hintEl.textContent = "Вернитесь в главное меню, чтобы подключиться снова";
        if (itemsBtn) itemsBtn.classList.add("hidden");
        if (ctrlBtn) ctrlBtn.classList.add("hidden");
        if (menuBtn) {
          menuBtn.classList.remove("btn-secondary");
          menuBtn.textContent = "Выйти в главное меню";
        }
        cp.classList.remove("hidden");
        if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
      } else {
        window.game.showBanner("СВЯЗЬ С ХОСТОМ ПОТЕРЯНА", "Вернись в меню", "#ff595e", true);
      }
    }
    if (gameState === STATE.DEAD) this.prepareDeathLobby(null);
    if (gameState === STATE.VICTORY) this.prepareVictoryLobby(null);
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
      if (this.topicRoom) this.mqtt?.subscribe(this.topicRoom);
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
        this._startClientBgPing();
      }
      return;
    }

    if (msg._sig === "host_closed") {
      this.clientJoined = false;
      if (gameState === STATE.MENU) {
        this.disconnect();
        this.setStatus("Комната закрыта хостом.", true);
      } else {
        this._onHostLost();
      }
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
    const nowT = performance.now();
    for (const [s, entry] of Array.from(this.conns.entries())) {
      if (nowT - (entry.lastSeen || 0) > 6500) {
        this._closeHostEntry(s);
        this.conns.delete(s);
      }
    }
    for (const [s, entry] of this.conns.entries()) {
      entry.ready = false;
      const savedSlot =
        this.lobbyUseSave && coopSave
          ? (coopSave.remotePlayers || []).find((rp) => rp.slot === s)
          : null;
      if (savedSlot) {
        entry.charId = savedSlot.charId;
      } else {
        entry.charId = this._pickFreeHero(entry.charId, s, "lobby");
      }
    }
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
    if ((this.lobbyPlayers || []).some((x) => x.slot !== this.mySlot && x.charId === charId)) return;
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
        const canKick = this.role === "host" && pl.slot > 0;
        div.innerHTML =
          `<div class="mp-slot-left"><span class="mp-dot" style="background:${dotCol}"></span><div class="mp-slot-meta"><div class="mp-slot-name">${roleTag}${youTag}</div><div class="mp-slot-hero">${heroName}</div></div></div>` +
          `<div class="mp-slot-right"><span class="mp-slot-badge">${badge}</span>${canKick ? `<button type="button" class="mp-slot-kick" data-kick-slot="${pl.slot}" title="Удалить игрока из лобби" aria-label="Удалить игрока из лобби">×</button>` : ""}</div>`;
        if (canKick) {
          div.querySelector(".mp-slot-kick")?.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (typeof sfx !== "undefined" && sfx.coin) sfx.coin();
            this.kickSlot(pl.slot);
          });
        }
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
      const takenLobby = new Set(
        players.filter((x) => x.slot !== this.mySlot).map((x) => x.charId),
      );
      charsWrap.querySelectorAll(".mp-lobby-char-btn").forEach((btn) => {
        const isTaken = takenLobby.has(btn.dataset.id);
        btn.classList.toggle("selected", btn.dataset.id === myCharId);
        btn.classList.toggle("taken-by-other", isTaken);
        btn.disabled = myHeroLocked || isTaken;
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
    const initState = window.game ? window.game.serializeNetState(true) : null;
    const sentStart = this.broadcast({ type: "start", epoch: this.runEpoch, roster, state: initState, resumed: !!coopSave });
    if (initState && sentStart) {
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
      const _hSave = this.lobbyUseSave ? loadRunSave("coop") : null;
      const _hSavedSlot = _hSave
        ? (_hSave.remotePlayers || []).find((rp) => rp && rp.slot === slot)
        : null;
      entry.charId = _hSavedSlot
        ? _hSavedSlot.charId
        : this._pickFreeHero(msg.charId || "alchemist", slot, "lobby");
      entry.ready = false;
      this.sendToSlot(slot, { type: "welcome", slot });
      this.syncLobby();
      this.setStatus(`В лобби: ${this.conns.size + 1}/4`);
    } else if (msg.type === "lobby_update") {
      if (gameState !== STATE.MENU) return;
      const _uSave = this.lobbyUseSave ? loadRunSave("coop") : null;
      const _uSavedSlot = _uSave
        ? (_uSave.remotePlayers || []).find((rp) => rp && rp.slot === slot)
        : null;
      if (_uSavedSlot) {
        entry.charId = _uSavedSlot.charId;
      } else if (msg.charId && CHARACTERS.some((c) => c.id === msg.charId)) {
        const taken = this._getTakenHeroes(slot, "lobby");
        if (!taken.has(msg.charId)) entry.charId = msg.charId;
      }
      if (msg.ready !== undefined) entry.ready = !!msg.ready;
      this.syncLobby();
      this.checkLobbyStart();
    } else if (msg.type === "need_sync") {
      entry.lastStaticSig = "";
      if (gameState === STATE.PAUSED) {
        this.sendToSlot(slot, {
          type: "pause_sync",
          paused: true,
          by: this.pausedBy || "Хост",
        });
      } else if (gameState === STATE.PLAYING) {
        this.sendToSlot(slot, { type: "pause_sync", paused: false });
      }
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
      else if (
        msg.action === "upgrade" &&
        Number.isInteger(msg.slotIdx) &&
        msg.slotIdx >= 0 &&
        msg.slotIdx < 3
      ) {
        window.game.upgradeAbilityFor(rp, msg.slotIdx);
      } else if (
        msg.action === "cast" &&
        Number.isInteger(msg.slotIdx) &&
        msg.slotIdx >= 0 &&
        msg.slotIdx < 3
      ) {
        window.game.castAbilityFor(rp, msg.slotIdx);
      }

    } else if (msg.type === "rematch_sync_req") {
      if (gameState === STATE.DEAD) this.sendRematchSync();
    } else if (msg.type === "victory_sync_req") {
      if (gameState === STATE.VICTORY) this.sendVictorySync();
    } else if (msg.type === "rematch_update") {
      if (msg.charId && CHARACTERS.some((c) => c.id === msg.charId)) {
        const taken = this._getTakenHeroes(slot, "rematch");
        if (!taken.has(msg.charId)) entry.charId = msg.charId;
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
        const taken = this._getTakenHeroes(slot, "victory");
        if (!taken.has(msg.charId)) entry.charId = msg.charId;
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
    this._lastHostMsgTs = performance.now();
    if (msg.type === "rejected") {
      const rejectReason = msg.reason || "Вход отклонён хостом";
      this.disconnect();
      this.setStatus(rejectReason, true);
    } else if (msg.type === "welcome") {
      this.mySlot = msg.slot || 1;
      if (this.topicRoom) this.mqtt?.subscribe(this.topicRoom);
      this.setStatus(`Подключение к лобби (Игрок ${this.mySlot + 1})...`);
    } else if (msg.type === "lobby_sync") {
      const roster = Array.isArray(msg.players) ? msg.players : [];
      if (!roster.some((p) => p && p.slot === 0)) return;
      this.clientJoined = true;
      if (this.connectTimeout) {
        clearTimeout(this.connectTimeout);
        this.connectTimeout = null;
      }
      if (this.joinRetryTimer) {
        clearInterval(this.joinRetryTimer);
        this.joinRetryTimer = null;
      }
      this._startClientBgPing();
      this.lobbyPlayers = roster;
      this.lobbySaveInfo = msg.saveInfo || null;
      this.setStatus(`Подключено: Игрок ${this.mySlot + 1}`);
      this.renderLobbyUI();
    } else if (msg.type === "start") {
      this.clientJoined = true;
      this.runEpoch = Number.isFinite(msg.epoch) ? msg.epoch : (this.runEpoch || 0) + 1;
      this.lastInputSent = null;
      this.pendingInputs = [];
      this.pendingRoll = false;
      touchInput.roll = false;
      rHoldTimer = 0;
      rHoldLocked = isActionDown("restart");
      startOnlineGame("client", msg.roster || [], this.mySlot, null, msg.state || null, !!msg.resumed);
    } else if (msg.type === "ng_plus" && window.game) {
      this.clientJoined = true;
      hideAllOverlays();
      window.game.clearEndAnimState?.();
      if (msg.state) window.game.applyNetState(msg.state);
      else this.requestFullSync();
      gameState = STATE.PLAYING;
      music.setDuck(1.0);
      music.play(
        window.game.inFinalArena
          ? "final"
          : `floor_${(window.game.floorIndex || 0) % FLOOR_THEMES.length}`,
      );
      window.YaBridge?.gameplayStart();
    } else if (msg.type === "pause_sync") {
      this._pauseSyncTs = performance.now();
      this.clientJoined = true;
      if (msg.paused) {
        if (typeof clearAllActiveInputs === "function") clearAllActiveInputs();
        clientLocalPauseOpen = false;
        document.getElementById("pause-screen")?.classList.add("hidden");
        gameState = STATE.PAUSED;
        music.setDuck(0.45);
        window.YaBridge?.gameplayStop();
        this.pauseStartTs = performance.now();
        this.pausedBy = msg.by || "Хост";
        const cpEl = document.getElementById("client-pause-screen");
        if (cpEl) cpEl.classList.remove("is-disconnected");
        document.getElementById("btn-client-pause-items")?.classList.remove("hidden");
        document.getElementById("btn-client-pause-controls")?.classList.remove("hidden");
        const _pMenuBtn = document.getElementById("btn-client-pause-menu");
        if (_pMenuBtn) {
          _pMenuBtn.classList.add("btn-secondary");
          _pMenuBtn.textContent = "Выйти в меню";
        }
        const badgeEl = cpEl ? cpEl.querySelector(".dota-pause-badge") : null;
        const titleEl = cpEl ? cpEl.querySelector(".dota-pause-title") : null;
        const hintEl = cpEl ? cpEl.querySelector(".dota-pause-hint") : null;
        if (badgeEl) badgeEl.textContent = "СЕТЕВАЯ ПАУЗА";
        if (titleEl) titleEl.textContent = "ИГРА ПРИОСТАНОВЛЕНА";
        if (hintEl) hintEl.textContent = "Ожидание хоста";
        const byEl = document.getElementById("client-pause-by");
        if (byEl) byEl.textContent = `${this.pausedBy} поставил игру на паузу`;
        const tEl = document.getElementById("client-pause-timer");
        if (tEl) {
          tEl.classList.remove("hidden");
          tEl.textContent = "00:00";
        }
        document
          .getElementById("client-pause-screen")
          ?.classList.remove("hidden");
        if (typeof fitFluidMenuLayout === "function") requestAnimationFrame(fitFluidMenuLayout);
      } else {
        clientLocalPauseOpen = false;
        document.getElementById("pause-screen")?.classList.add("hidden");
        document
          .getElementById("client-pause-screen")
          ?.classList.add("hidden");
        music.setDuck(1.0);
        if (gameState === STATE.PAUSED) {
          gameState = STATE.PLAYING;
          window.YaBridge?.gameplayStart();
        }
      }

    } else if (msg.type === "state" && window.game) {
      this.clientJoined = true;
      window.game.applyNetState(msg.state);
    } else if (msg.type === "banner" && window.game && gameState !== STATE.MENU) {
      window.game.showBanner(msg.title, msg.sub, msg.color, true);
      if (msg.sfx === "item" && typeof sfx !== "undefined" && sfx.item) sfx.item();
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

  sendBannerToSlot(slot, title, sub, color, sfxKind = null) {
    if (this.role !== "host" || slot <= 0) return;
    this.sendToSlot(slot, {
      type: "banner",
      title,
      sub,
      color,
      ...(sfxKind ? { sfx: sfxKind } : {}),
    });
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
    if (this.getRematchPlayers().some((x) => x.slot !== this.mySlot && x.charId === charId)) return;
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
    rHoldTimer = 0;
    rHoldLocked = isActionDown("restart");
    clearRunSave("coop");
    startOnlineGame("host", roster, 0);
    const initState = window.game ? window.game.serializeNetState(true) : null;
    const sentRematch = this.broadcast({ type: "start", epoch: this.runEpoch, roster, state: initState });
    if (initState && sentRematch) {
      const curSig = window.game.getNetStaticSig();
      for (const entry of this.conns.values()) entry.lastStaticSig = curSig;
    }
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
    const takenRematch = new Set(
      players.filter((x) => x.slot !== this.mySlot).map((x) => x.charId),
    );
    document
      .querySelectorAll("#mp-death-chars .mp-mini-char")
      .forEach((btn) => {
        const isTaken = takenRematch.has(btn.dataset.id);
        btn.classList.toggle("selected", btn.dataset.id === myCharId);
        btn.classList.toggle("taken-by-other", isTaken);
        btn.disabled = isTaken;
      });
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
    if (this.getVictoryPlayers().some((x) => x.slot !== this.mySlot && x.charId === charId)) return;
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
      rHoldTimer = 0;
      rHoldLocked = isActionDown("restart");
      clearRunSave("coop");
      startOnlineGame("host", roster, 0);
      const initState = window.game ? window.game.serializeNetState(true) : null;
      const sentVicNew = this.broadcast({ type: "start", epoch: this.runEpoch, roster, state: initState });
      if (initState && sentVicNew) {
        const curSig = window.game.getNetStaticSig();
        for (const entry of this.conns.values()) entry.lastStaticSig = curSig;
      }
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
      const ngState = window.game.serializeNetState(true);
      const sentNg = this.broadcast({
        type: "ng_plus",
        floorIndex: window.game.floorIndex,
        state: ngState,
      });
      if (sentNg) {
        const curSig = window.game.getNetStaticSig();
        for (const entry of this.conns.values()) entry.lastStaticSig = curSig;
      }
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
    const takenVic = new Set(
      players.filter((x) => x.slot !== this.mySlot).map((x) => x.charId),
    );
    document
      .querySelectorAll("#mp-victory-chars .mp-mini-char")
      .forEach((btn) => {
        const isTaken = takenVic.has(btn.dataset.id);
        btn.classList.toggle("selected", btn.dataset.id === myCharId);
        btn.classList.toggle("taken-by-other", isTaken);
        btn.disabled = isTaken;
      });
  }

  // Пульс соединения в любых состояниях (даже в паузе и при выборе способностей)
  tickHeartbeat(dt) {
    if (this.role === "client" && this.conn && this.conn.open) {
      const nowC = performance.now();
      if (
        (gameState === STATE.PLAYING || gameState === STATE.MENU) &&
        !document.hidden &&
        this._lastHostMsgTs > 0 &&
        nowC - this._lastHostMsgTs > (gameState === STATE.MENU ? 7500 : 9500)
      ) {
        this._onHostLost();
        return;
      }
      this.pingTimer -= dt;
      if (this.pingTimer <= 0) {
        this.pingTimer = 1.0;
        this._clientSend(
          {
            type: "ping",
            ts: nowC,
            pingMs: this.pingMs,
          },
          false,
          true,
        );
      }
    } else if (
      this.role === "host" &&
      this.conns.size > 0 &&
      gameState !== STATE.PAUSED &&
      !document.hidden &&
      performance.now() >= (this._hostResumeGraceUntil || 0)
    ) {
      const now = performance.now();
      const staleLimitMs = gameState === STATE.MENU ? 6500 : 15000;
      for (const [slot, entry] of Array.from(this.conns.entries())) {
        if (now - entry.lastSeen > staleLimitMs) {
          this.onHostClientClose(slot);
        }
      }
    }
  }

  tickClientInput(dt) {
    if (this.role !== "client" || !this.conn || !this.conn.open) return;

    const q = (v) => Math.round((v || 0) * 20) / 20;
    const localPaused =
      typeof clientLocalPauseOpen !== "undefined" && clientLocalPauseOpen;
    const mv = localPaused ? { mx: 0, my: 0 } : getMoveInput();
    const sh = localPaused ? { sx: 0, sy: 0 } : getShootInput();
    const mx = q(mv.mx);
    const my = q(mv.my);
    const sx = q(sh.sx);
    const sy = q(sh.sy);
    const rollNow = localPaused
      ? false
      : this.pendingRoll || isActionDown("roll") || touchInput.roll;
    const restartNow =
      !localPaused &&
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
    const isMoving = mx !== 0 || my !== 0;
    const isStop = !isMoving && prev && (prev.mx !== 0 || prev.my !== 0);
    const highPing = (this.pingMs || 0) >= 220;
    const keepaliveMs = isMoving || sx !== 0 || sy !== 0 || restartNow ? (highPing ? 48 : 33) : 110;
    const minGapMs = rollNow || restartChanged || isStop ? 0 : (highPing ? 20 : 12);

    if (!changed && elapsed < keepaliveMs) return;
    if (changed && elapsed < minGapMs) return;

    this.pendingRoll = false;
    touchInput.roll = false;
    const prevTs = this.lastInputSendTs || now;
    this.lastInputSendTs = now;
    this.lastInputSent = { mx, my, sx, sy, restartHold: restartNow };
    const nextSeq = ++this.inputSeq;

    if (gameState === STATE.PLAYING) {
      this.pendingInputs.push({
        seq: nextSeq,
        mx,
        my,
        ts: now,
        dt: clamp((now - prevTs) / 1000, 0.012, 0.08),
      });
      if (this.pendingInputs.length > 90) {
        this.pendingInputs.splice(0, this.pendingInputs.length - 90);
      }
    }

    this._clientSend(
      {
        type: "input",
        epoch: this.runEpoch || 0,
        seq: nextSeq,
        mx,
        my,
        sx,
        sy,
        roll: rollNow,
        restartHold: restartNow,
      },
      !(rollNow || restartChanged || isStop),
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
    this.sendTimer = (this.pingMs || 0) >= 280 ? 0.05 : (this.pingMs || 0) >= 180 ? 0.04 : 0.033;

    // Один общий пакет в комнату (this.topicRoom): в 3x меньше трафика и JSON.parse у всех игроков!
    if (needFull.length > 0) {
      const fullStr = JSON.stringify({
        type: "state",
        state: game.serializeNetState(true),
      });
      const fullMqtt = `{"_app":${fullStr}}`;
      if (this.topicRoom) {
        if (this._hostBroadcastRaw(fullMqtt, false)) {
          for (const entry of this.conns.values()) {
            entry.lastStaticSig = curSig;
          }
        }
      } else {
        for (const entry of needFull) {
          if (this._hostSendRaw(entry, fullStr, fullMqtt, false, false)) {
            entry.lastStaticSig = curSig;
          }
        }
      }
      return;
    }

    if (deltaList.length > 0) {
      const deltaStr = JSON.stringify({
        type: "state",
        state: game.serializeNetState(false),
      });
      const deltaMqtt = `{"_app":${deltaStr}}`;
      if (this.topicRoom) {
        this._hostBroadcastRaw(deltaMqtt, true);
      } else {
        for (const entry of deltaList) {
          this._hostSendRaw(entry, deltaStr, deltaMqtt, true, true);
        }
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

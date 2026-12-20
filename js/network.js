"use strict";

// ====================================================================
// СЕТЕВОЙ МЕНЕДЖЕР (ЧИСТЫЙ WEBRTC ИЗ ВЕРСИИ С ВОЙС-ЧАТОМ + MULTI-RELAY VPN/NO-VPN)
// ====================================================================
const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.sipnet.ru:3478" },
  { urls: "stun:stun.relay.metered.ca:80" },
  {
    urls: "turn:openrelay.metered.ca:80",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:openrelay.metered.ca:443",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:openrelay.metered.ca:443?transport=tcp",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turns:openrelay.metered.ca:443?transport=tcp",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
];

const ICE_CONFIG = {
  iceCandidatePoolSize: 6,
  iceTransportPolicy: "all",
  iceServers: ICE_SERVERS,
};

function refreshIceConfig(forceRelay = false) {
  return {
    iceCandidatePoolSize: 6,
    iceTransportPolicy: forceRelay ? "relay" : "all",
    iceServers: ICE_SERVERS,
  };
}

// Сигнальные ретрансляторы (автовыбор минимального пинга + 443-портовый резерв без VPN)
const SIGNAL_RELAYS = [
  {
    code: "E",
    name: "EMQX",
    kind: "mqtt",
    url: "wss://broker.emqx.io:8084/mqtt",
  },
  {
    code: "H",
    name: "HiveMQ",
    kind: "mqtt",
    url: "wss://broker.hivemq.com:8884/mqtt",
  },
  {
    code: "M",
    name: "Mosquitto",
    kind: "mqtt",
    url: "wss://test.mosquitto.org:8081",
  },
  {
    code: "T",
    name: "Tyckr",
    kind: "mqtt",
    url: "wss://mqtt.tyckr.io:8081",
  },
  {
    code: "S",
    name: "Shiftr 443",
    kind: "mqtt",
    url: "wss://public.cloud.shiftr.io",
    username: "public",
    password: "public",
  },
  {
    code: "N",
    name: "ntfy 443",
    kind: "ntfy",
    baseHttp: "https://ntfy.sh",
    baseWs: "wss://ntfy.sh",
    signalingOnly: true,
  },
];

const MAX_PLAYERS = 4;
const PLAYER_RING_COLORS = ["#ffd166", "#80ed99", "#4cc9f0", "#ff758f"];

class MiniMqttClient {
  constructor(url, clientId, opts = {}) {
    this.url = url;
    this.clientId = clientId;
    this.username = opts.username || "";
    this.password = opts.password || "";
    this.signalingOnly = false;
    this.ws = null;
    this.connected = false;
    this.closed = false;
    this.pingTimer = null;
    this.pktId = 1;
    this.buf = new Uint8Array(0);
    this.enc = new TextEncoder();
    this.dec = new TextDecoder();
    this._topicCache = new Map();
    this.connectMs = 0;
    this.onMessage = null;
    this.onClose = null;
  }

  get bufferedAmount() {
    return this.ws ? this.ws.bufferedAmount : 0;
  }

  _encLen(n) {
    const out = [];
    do {
      let b = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) b |= 0x80;
      out.push(b);
    } while (n > 0);
    return out;
  }

  _encStr(s) {
    const bytes = this.enc.encode(s);
    const out = new Uint8Array(2 + bytes.length);
    out[0] = (bytes.length >> 8) & 0xff;
    out[1] = bytes.length & 0xff;
    out.set(bytes, 2);
    return out;
  }

  _getTopicBytes(topic) {
    let cached = this._topicCache.get(topic);
    if (!cached) {
      cached = this._encStr(topic);
      this._topicCache.set(topic, cached);
    }
    return cached;
  }

  _concat(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
      out.set(p, off);
      off += p.length;
    }
    return out;
  }

  connect(timeoutMs = 5500) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ok) {
          this.connectMs = Math.max(1, Math.round(performance.now() - t0));
          resolve();
        } else {
          this.close();
          reject(err || new Error("MQTT timeout"));
        }
      };
      const timer = setTimeout(
        () => done(false, new Error("Таймаут подключения к серверу")),
        timeoutMs,
      );

      try {
        this.ws = new WebSocket(this.url, "mqtt");
        this.ws.binaryType = "arraybuffer";
      } catch (err) {
        done(false, err);
        return;
      }

      this.ws.onopen = () => {
        let flags = 0x02;
        const payloadParts = [this._encStr(this.clientId)];
        if (this.username) {
          flags |= 0x80;
          payloadParts.push(this._encStr(this.username));
        }
        if (this.password) {
          flags |= 0x40;
          payloadParts.push(this._encStr(this.password));
        }
        const vh = new Uint8Array([
          0x00, 0x04, 0x4d, 0x51, 0x54, 0x54,
          0x04,
          flags,
          0x00, 0x3c,
        ]);
        const payload = this._concat(payloadParts);
        const rem = this._encLen(vh.length + payload.length);
        this.ws.send(
          this._concat([new Uint8Array([0x10, ...rem]), vh, payload]),
        );
      };

      this.ws.onmessage = (ev) => {
        const chunk = new Uint8Array(ev.data);
        this.buf = this._concat([this.buf, chunk]);
        this._drain(
          this.connected
            ? null
            : (ok) => {
                if (ok) {
                  this.connected = true;
                  this.pingTimer = setInterval(() => {
                    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                      this.ws.send(new Uint8Array([0xc0, 0x00]));
                    }
                  }, 25000);
                  done(true);
                } else {
                  done(false, new Error("Брокер отклонил подключение"));
                }
              },
        );
      };

      this.ws.onerror = () => done(false, new Error("WebSocket error"));
      this.ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!settled) done(false, new Error("WebSocket closed"));
        else if (wasConnected && !this.closed && this.onClose) {
          this.onClose();
        }
      };
    });
  }

  _drain(onConnack) {
    while (this.buf.length >= 2) {
      let mult = 1,
        remLen = 0,
        pos = 1,
        b = 0;
      let complete = true;
      do {
        if (pos >= this.buf.length) {
          complete = false;
          break;
        }
        b = this.buf[pos++];
        remLen += (b & 0x7f) * mult;
        mult *= 128;
      } while ((b & 0x80) !== 0);

      if (!complete || this.buf.length < pos + remLen) break;

      const firstByte = this.buf[0];
      const pktType = firstByte >> 4;
      const flags = firstByte & 0x0f;
      const body = this.buf.subarray(pos, pos + remLen);
      this.buf = this.buf.subarray(pos + remLen);

      if (pktType === 2 && onConnack) {
        onConnack(body.length >= 2 && body[1] === 0);
      } else if (pktType === 3 && body.length >= 2) {
        const tLen = (body[0] << 8) | body[1];
        const qos = (flags >> 1) & 0x03;
        let off = 2 + tLen;
        if (qos > 0) off += 2;
        if (off <= body.length) {
          const topic = this.dec.decode(body.subarray(2, 2 + tLen));
          const text = this.dec.decode(body.subarray(off));
          if (this.onMessage) this.onMessage(topic, text);
        }
      }
    }
  }

  subscribe(topic) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const pid = this.pktId++;
    if (this.pktId > 65000) this.pktId = 1;
    const tBytes = this._getTopicBytes(topic);
    const vh = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
    const qos = new Uint8Array([0x00]);
    const rem = this._encLen(vh.length + tBytes.length + qos.length);
    this.ws.send(
      this._concat([new Uint8Array([0x82, ...rem]), vh, tBytes, qos]),
    );
  }

  publishRaw(topic, strPayload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const tBytes = this._getTopicBytes(topic);
    const payload = this.enc.encode(strPayload);
    const rem = this._encLen(tBytes.length + payload.length);
    const out = new Uint8Array(1 + rem.length + tBytes.length + payload.length);
    out[0] = 0x30;
    out.set(rem, 1);
    out.set(tBytes, 1 + rem.length);
    out.set(payload, 1 + rem.length + tBytes.length);
    this.ws.send(out);
  }

  publish(topic, obj) {
    this.publishRaw(topic, typeof obj === "string" ? obj : JSON.stringify(obj));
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
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(new Uint8Array([0xe0, 0x00]));
        }
        this.ws.close();
      } catch (e) {}
      this.ws = null;
    }
  }
}

// Резервный HTTPS/WSS-ретранслятор на порту 443 (без сигнатуры MQTT — для обхода мобильного DPI)
class NtfyRelayClient {
  constructor(baseHttp, baseWs, clientId) {
    this.baseHttp = baseHttp;
    this.baseWs = baseWs;
    this.clientId = clientId;
    this.signalingOnly = true;
    this.connected = false;
    this.closed = false;
    this.connectMs = 0;
    this.sockets = new Map();
    this.probeWs = null;
    this.onMessage = null;
    this.onClose = null;
  }

  get bufferedAmount() {
    return 0;
  }

  _safeTopic(topic) {
    return (
      "tg_" +
      topic
        .replace("tears_gazyava/", "")
        .replace(/[^A-Za-z0-9_-]/g, "_")
        .slice(0, 58)
    );
  }

  connect(timeoutMs = 5500) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ok) {
          this.connectMs = Math.max(1, Math.round(performance.now() - t0));
          this.connected = true;
          resolve();
        } else {
          this.close();
          reject(err || new Error("ntfy timeout"));
        }
      };
      const timer = setTimeout(
        () => done(false, new Error("ntfy timeout")),
        timeoutMs,
      );
      try {
        this.probeWs = new WebSocket(
          `${this.baseWs}/tg_p_${this.clientId}/ws`,
        );
        this.probeWs.onopen = () => {
          try {
            this.probeWs.close();
          } catch (e) {}
          this.probeWs = null;
          done(true);
        };
        this.probeWs.onerror = () => done(false, new Error("ntfy WS error"));
        this.probeWs.onclose = () => {
          if (!settled) done(false, new Error("ntfy WS closed"));
        };
      } catch (err) {
        done(false, err);
      }
    });
  }

  subscribe(topic) {
    if (this.closed || this.sockets.has(topic)) return;
    const safe = this._safeTopic(topic);
    try {
      const ws = new WebSocket(`${this.baseWs}/${safe}/ws`);
      this.sockets.set(topic, ws);
      ws.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data);
          if (d && d.event === "message" && typeof d.message === "string") {
            if (this.onMessage) this.onMessage(topic, d.message);
          }
        } catch (e) {}
      };
      ws.onclose = () => {
        this.sockets.delete(topic);
        if (!this.closed) {
          setTimeout(() => {
            if (!this.closed && !this.sockets.has(topic)) {
              this.subscribe(topic);
            }
          }, 2500);
        }
      };
    } catch (e) {}
  }

  publishRaw(topic, strPayload) {
    if (this.closed || !this.connected) return;
    if (strPayload.length > 4096) return;
    const safe = this._safeTopic(topic);
    fetch(`${this.baseHttp}/${safe}?cache=no`, {
      method: "POST",
      body: strPayload,
    }).catch(() => {});
  }

  publish(topic, obj) {
    this.publishRaw(topic, typeof obj === "string" ? obj : JSON.stringify(obj));
  }

  close() {
    this.closed = true;
    this.connected = false;
    try {
      if (this.probeWs) this.probeWs.close();
    } catch (e) {}
    this.probeWs = null;
    for (const ws of this.sockets.values()) {
      try {
        ws.close();
      } catch (e) {}
    }
    this.sockets.clear();
  }
}

// Мульти-шина: подключается ко всем доступным ретрансляторам и выбирает канал с минимальным пингом
class MultiRelayBus {
  constructor(clientId) {
    this.clientId = clientId;
    this.entries = [];
    this.topics = new Set();
    this.seen = new Map();
    this.closed = false;
    this.onMessage = null;
    this.onClose = null;
    this.onRelayAdded = null;
  }

  get connected() {
    return this.entries.some((e) => e.cli.connected);
  }

  get bufferedAmount() {
    const fast = this.getFastClient();
    return fast ? fast.bufferedAmount : 0;
  }

  get connectMs() {
    const full = this.entries.find((e) => e.cli.connected && !e.relay.signalingOnly);
    if (full) return full.cli.connectMs;
    return this.entries.length > 0 ? this.entries[0].cli.connectMs : 0;
  }

  get activeNames() {
    return this.entries
      .filter((e) => e.cli.connected)
      .map((e) => e.relay.name);
  }

  hasFullRelay() {
    return this.entries.some((e) => e.cli.connected && !e.relay.signalingOnly);
  }

  getFastClient(preferredCode = "") {
    if (preferredCode) {
      const pref = this.entries.find(
        (e) =>
          e.relay.code === preferredCode &&
          e.cli.connected &&
          !e.relay.signalingOnly,
      );
      if (pref) return pref.cli;
    }
    const full = this.entries.find(
      (e) => e.cli.connected && !e.relay.signalingOnly,
    );
    return full ? full.cli : null;
  }

  _sortEntries() {
    this.entries.sort((a, b) => {
      if (!!a.relay.signalingOnly !== !!b.relay.signalingOnly) {
        return a.relay.signalingOnly ? 1 : -1;
      }
      return (a.cli.connectMs || 9999) - (b.cli.connectMs || 9999);
    });
  }

  _attachEntry(relay, cli) {
    if (this.closed) {
      cli.close();
      return;
    }
    const entry = { relay, cli };
    this.entries.push(entry);
    this._sortEntries();
    cli.onMessage = (topic, raw) => {
      // Дедупликация только для сигнальных/голосовых сообщений (6 сек), игровые кадры идут без задержек
      const isSig =
        raw.indexOf('"_sig"') !== -1 || topic.endsWith("/voice");
      if (isSig && raw.indexOf('"r_probe"') === -1 && raw.indexOf('"r_ack"') === -1) {
        const now = performance.now();
        const key = `${topic}|${raw}`;
        const prev = this.seen.get(key);
        if (prev && now - prev < 6000) return;
        this.seen.set(key, now);
        if (this.seen.size > 160) {
          for (const [k, ts] of this.seen.entries()) {
            if (now - ts > 6500) this.seen.delete(k);
          }
        }
      }
      if (this.onMessage) this.onMessage(topic, raw, relay.code);
    };
    cli.onClose = () => {
      if (!this.closed && !this.connected && this.onClose) {
        this.onClose();
      }
    };
    for (const t of this.topics) cli.subscribe(t);
    if (this.onRelayAdded) this.onRelayAdded(entry);
  }

  connectAll(timeoutMs = 7000) {
    return new Promise((resolve, reject) => {
      let resolved = false;
      let failed = 0;
      let deferredNtfy = null;

      const finish = () => {
        if (resolved || this.closed) return;
        resolved = true;
        if (deferredNtfy) {
          clearTimeout(deferredNtfy);
          deferredNtfy = null;
        }
        resolve(this);
      };

      for (const relay of SIGNAL_RELAYS) {
        const cli =
          relay.kind === "ntfy"
            ? new NtfyRelayClient(
                relay.baseHttp,
                relay.baseWs,
                `${this.clientId}_${relay.code}`,
              )
            : new MiniMqttClient(relay.url, `${this.clientId}_${relay.code}`, {
                username: relay.username,
                password: relay.password,
              });

        cli
          .connect(timeoutMs)
          .then(() => {
            if (this.closed) {
              cli.close();
              return;
            }
            this._attachEntry(relay, cli);
            if (!resolved) {
              if (!relay.signalingOnly) finish();
              else if (!deferredNtfy) {
                deferredNtfy = setTimeout(finish, 500);
              }
            }
          })
          .catch(() => {
            failed++;
            if (failed === SIGNAL_RELAYS.length && !resolved) {
              if (this.entries.length > 0) finish();
              else reject(new Error("Все ретрансляторы недоступны"));
            }
          });
      }
    });
  }

  subscribe(topic) {
    this.topics.add(topic);
    for (const e of this.entries) {
      if (e.cli.connected) e.cli.subscribe(topic);
    }
  }

  publishOnCode(code, topic, obj) {
    if (this.closed) return false;
    const e = this.entries.find(
      (x) => x.relay.code === code && x.cli.connected,
    );
    if (!e) return false;
    const str = typeof obj === "string" ? obj : JSON.stringify(obj);
    e.cli.publishRaw(topic, str);
    return true;
  }

  // Сигнальные сообщения: по MQTT-брокерам (или по конкретному коду), ntfy 443 — только при необходимости
  publish(topic, obj, preferredCode = "", includeNtfy = true) {
    if (this.closed) return;
    const str = typeof obj === "string" ? obj : JSON.stringify(obj);
    if (preferredCode && this.publishOnCode(preferredCode, topic, str)) {
      return;
    }
    let sentFull = false;
    for (const e of this.entries) {
      if (!e.cli.connected) continue;
      if (e.relay.signalingOnly) continue;
      e.cli.publishRaw(topic, str);
      sentFull = true;
    }
    if (includeNtfy || !sentFull) {
      for (const e of this.entries) {
        if (e.cli.connected && e.relay.signalingOnly) {
          e.cli.publishRaw(topic, str);
        }
      }
    }
  }

  // Игровые сообщения: всегда шлём только по одному самому быстрому общему каналу (без дублей и bufferbloat)
  publishRaw(topic, strPayload, preferredCode = "", broadcastControl = false) {
    if (this.closed) return;
    const fastCli = this.getFastClient(preferredCode);
    if (fastCli) {
      fastCli.publishRaw(topic, strPayload);
      return;
    }
    if (broadcastControl) {
      for (const e of this.entries) {
        if (e.cli.connected) e.cli.publishRaw(topic, strPayload);
      }
    }
  }

  close() {
    this.closed = true;
    for (const e of this.entries) {
      try {
        e.cli.close();
      } catch (err) {}
    }
    this.entries = [];
    this.topics.clear();
    this.seen.clear();
  }
}

const ICON_MIC_ON =
  '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#80ed99"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8" fill="none" stroke="#e9fff2" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_MIC_OFF =
  '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="#9e8f8a"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8" fill="none" stroke="#9e8f8a" stroke-width="2" stroke-linecap="round"/><path d="M4 4l16 16" stroke="#ff595e" stroke-width="2.2" stroke-linecap="round"/></svg>';

class VoiceManager {
  constructor() {
    this.mqtt = null;
    this.roomId = "";
    this.clientId = "";
    this.topic = "";
    this.localStream = null;
    this.micEnabled = false;
    this.pttHeld = false;
    this._requestingMic = false;
    this.peers = new Map();
    this.helloTimer = null;
    this.meterCtx = null;
    this.meterAnalyser = null;
    this.meterTimer = null;

    this.appMuted = false;
    const saved = this._loadSettings();
    this.volume = saved.volume;
    this.pttMode = saved.pttMode;
  }

  setAppMuted(isMuted) {
    this.appMuted = !!isMuted;
    this._applyLocalTrackState();
    this._applyRemoteVolume();
    if (!this.appMuted) this.resumePlayback();
  }

  _loadSettings() {
    try {
      const raw = JSON.parse(
        localStorage.getItem("tears_dungeon_voice") || "{}",
      );
      const vol = Number.isFinite(Number(raw.volume))
        ? clamp(Math.round(Number(raw.volume)), 0, 100)
        : 100;
      return {
        volume: vol,
        pttMode: !!raw.pttMode,
      };
    } catch (e) {
      return { volume: 100, pttMode: false };
    }
  }

  _saveSettings() {
    try {
      localStorage.setItem(
        "tears_dungeon_voice",
        JSON.stringify({
          volume: this.volume,
          pttMode: this.pttMode,
        }),
      );
    } catch (e) {}
  }

  isTransmitting() {
    if (!this.localStream || this.appMuted) return false;
    return this.pttMode ? this.pttHeld : this.micEnabled;
  }

  _applyLocalTrackState() {
    if (!this.localStream) return;
    const active = this.isTransmitting();
    this.localStream.getAudioTracks().forEach((tr) => {
      tr.enabled = active;
    });
  }

  _applyRemoteVolume() {
    const vol = this.appMuted ? 0 : clamp(this.volume / 100, 0, 1);
    for (const entry of this.peers.values()) {
      if (entry.audioEl) {
        entry.audioEl.muted = this.appMuted;
        entry.audioEl.volume = vol;
      }
    }
    const rack = document.getElementById("voice-audio-rack");
    if (rack) {
      rack.querySelectorAll("audio").forEach((a) => {
        a.muted = this.appMuted;
        a.volume = vol;
      });
    }
  }

  setVolume(pct) {
    const val = clamp(Math.round(Number(pct) || 0), 0, 100);
    this.volume = val;
    this._saveSettings();
    this._applyRemoteVolume();
    this.syncSettingsUI();
  }

  setPttMode(enabled) {
    const next = !!enabled;
    if (this.pttMode === next) {
      this.syncSettingsUI();
      return;
    }
    this.pttMode = next;
    this.pttHeld = false;
    this.micEnabled = false;
    this._saveSettings();
    this._applyLocalTrackState();
    this._updateUI();
    if (this.pttMode && this.topic && !this.localStream) {
      this.ensureLocalStream(false);
    }
  }

  resetSettings() {
    this.volume = 100;
    this.pttMode = false;
    this.pttHeld = false;
    this.micEnabled = false;
    this._saveSettings();
    this._applyRemoteVolume();
    this._applyLocalTrackState();
    this._updateUI();
  }

  syncSettingsUI() {
    const pttKey = formatKeyCode(keybinds.ptt);
    const optVol = document.getElementById("opt-voice-volume");
    const optVolVal = document.getElementById("opt-voice-volume-val");
    const optPtt = document.getElementById("opt-voice-ptt");
    const optPttLbl = document.getElementById("opt-voice-ptt-label");
    const mpVol = document.getElementById("mp-voice-volume");
    const mpVolVal = document.getElementById("mp-voice-volume-val");
    const mpPtt = document.getElementById("mp-voice-ptt");
    const mpPttLbl = document.getElementById("mp-voice-ptt-label");

    if (optVol && Number(optVol.value) !== this.volume) {
      optVol.value = String(this.volume);
    }
    if (optVolVal) optVolVal.textContent = `${this.volume}%`;
    const compactMob =
      typeof isMobileLayout === "function" && isMobileLayout();
    if (optPtt) optPtt.checked = this.pttMode;
    if (optPttLbl) {
      optPttLbl.textContent = compactMob
        ? "Режим Push-to-Talk (удерж. кнопку микрофона)"
        : `Режим Push-to-Talk (удерживать [${pttKey}])`;
    }

    if (mpVol && Number(mpVol.value) !== this.volume) {
      mpVol.value = String(this.volume);
    }
    if (mpVolVal) mpVolVal.textContent = `${this.volume}%`;
    if (mpPtt) mpPtt.checked = this.pttMode;
    if (mpPttLbl) mpPttLbl.textContent = compactMob ? "PTT" : `PTT [${pttKey}]`;
  }

  joinRoom(mqtt, roomId, clientId) {
    this.leave();
    if (!mqtt || !roomId || !clientId) return;
    this.mqtt = mqtt;
    this.roomId = roomId;
    this.clientId = clientId;
    this.topic = `tears_gazyava/${roomId}/voice`;
    this.mqtt.subscribe(this.topic);
    this._updateUI();
    this._send({ type: "v_hello" });
    this.helloTimer = setTimeout(() => {
      if (this.mqtt && this.mqtt.connected && this.topic) {
        this._send({ type: "v_hello" });
      }
    }, 900);
  }

  leave() {
    if (this.helloTimer) {
      clearTimeout(this.helloTimer);
      this.helloTimer = null;
    }
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.meterCtx) {
      try {
        this.meterCtx.close();
      } catch (e) {}
      this.meterCtx = null;
      this.meterAnalyser = null;
    }
    if (this.mqtt && this.mqtt.connected && this.topic && this.clientId) {
      try {
        this._send({ type: "v_leave" });
      } catch (e) {}
    }
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.peers.clear();
    if (this.localStream) {
      try {
        this.localStream.getTracks().forEach((tr) => tr.stop());
      } catch (e) {}
      this.localStream = null;
    }
    this.micEnabled = false;
    this.pttHeld = false;
    this._requestingMic = false;
    this.mqtt = null;
    this.roomId = "";
    this.clientId = "";
    this.topic = "";
    const rack = document.getElementById("voice-audio-rack");
    if (rack) rack.innerHTML = "";
    this._updateUI();
  }

  _send(payload) {
    if (!this.mqtt || !this.mqtt.connected || !this.topic) return;
    this.mqtt.publish(this.topic, { ...payload, from: this.clientId });
  }

  resumePlayback() {
    const rack = document.getElementById("voice-audio-rack");
    if (!rack) return;
    const vol = clamp(this.volume / 100, 0, 1);
    rack.querySelectorAll("audio").forEach((a) => {
      a.volume = vol;
      a.play?.().catch(() => {});
    });
  }

  _updateUI() {
    const inRoom = !!this.topic;
    const transmitting = this.isTransmitting();
    const pttStandby = this.pttMode && !!this.localStream && !this.pttHeld;
    const pttKey = formatKeyCode(keybinds.ptt);

    const hudBtn = document.getElementById("btn-voice");
    const lobbyBtn = document.getElementById("btn-mp-voice");
    if (hudBtn) {
      hudBtn.classList.toggle("hidden", !inRoom);
      hudBtn.classList.toggle("voice-on", transmitting);
      hudBtn.classList.toggle("voice-ptt-standby", pttStandby);
      if (!transmitting) hudBtn.classList.remove("voice-speaking");
      hudBtn.innerHTML = transmitting ? ICON_MIC_ON : ICON_MIC_OFF;
      hudBtn.removeAttribute("title");
      if (this.pttMode) {
        hudBtn.dataset.tip = transmitting
          ? `Push-to-Talk [${pttKey}]: передача`
          : this.localStream
            ? `Push-to-Talk: удерживай [${pttKey}] (или эту кнопку), чтобы говорить`
            : `Push-to-Talk [${pttKey}]: нажми чтобы разрешить микрофон`;
      } else {
        hudBtn.dataset.tip = transmitting
          ? "Голосовой чат: ВКЛ (нажми чтобы выключить микрофон)"
          : "Голосовой чат: ВЫКЛ (нажми чтобы включить микрофон)";
      }
    }
    if (lobbyBtn) {
      lobbyBtn.classList.toggle("voice-on", transmitting);
      if (this.pttMode) {
        lobbyBtn.textContent = transmitting
          ? `Передача [${pttKey}]`
          : this.localStream
            ? `PTT [${pttKey}]: удерживайте`
            : `Микрофон (PTT [${pttKey}])`;
      } else {
        lobbyBtn.textContent = transmitting
          ? "Микрофон: вкл."
          : "Микрофон: выкл.";
      }
    }
    this.syncSettingsUI();
  }

  _startSpeakingMeter() {
    if (!this.localStream || this.meterTimer) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.meterCtx = new AC();
      const src = this.meterCtx.createMediaStreamSource(this.localStream);
      this.meterAnalyser = this.meterCtx.createAnalyser();
      this.meterAnalyser.fftSize = 256;
      src.connect(this.meterAnalyser);
      const data = new Uint8Array(this.meterAnalyser.frequencyBinCount);
      this.meterTimer = setInterval(() => {
        const btn = document.getElementById("btn-voice");
        if (!btn || !this.isTransmitting() || !this.meterAnalyser) {
          btn?.classList.remove("voice-speaking");
          return;
        }
        this.meterAnalyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128);
          if (v > peak) peak = v;
        }
        btn.classList.toggle("voice-speaking", peak > 10);
      }, 120);
    } catch (e) {}
  }

  async ensureLocalStream(enableImmediately = true) {
    if (this.localStream) return true;
    if (this._requestingMic || !this.topic) return false;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      net.setStatus(
        "Микрофон недоступен в этом браузере (нужен HTTPS).",
        true,
      );
      if (window.game && gameState === STATE.PLAYING) {
        window.game.addFloatText(
          window.game.getLocalPlayer().x,
          window.game.getLocalPlayer().y - 34,
          "МИКРОФОН НЕДОСТУПЕН",
          "#ff595e",
          "voice",
        );
      }
      return false;
    }

    this._requestingMic = true;
    this._micPromptOpen = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      if (!this.topic) {
        stream.getTracks().forEach((tr) => tr.stop());
        return false;
      }
      this.localStream = stream;
      this.appMuted = false;
      this.micEnabled = !this.pttMode && !!enableImmediately;
      if (this.pttMode && keys[keybinds.ptt]) {
        this.pttHeld = true;
      }
      this._applyLocalTrackState();
      this._startSpeakingMeter();
      this._updateUI();

      const track = this.localStream.getAudioTracks()[0];
      for (const [peerId, entry] of this.peers.entries()) {
        if (track && entry.pc) {
          try {
            const sender = entry.pc
              .getSenders()
              .find((s) => s.track && s.track.kind === "audio");
            if (sender) {
              await sender.replaceTrack(track);
            } else {
              const trans = entry.pc
                .getTransceivers()
                .find(
                  (tr) =>
                    tr.receiver &&
                    tr.receiver.track &&
                    tr.receiver.track.kind === "audio",
                );
              if (trans) {
                trans.direction = "sendrecv";
                await trans.sender.replaceTrack(track);
              } else {
                entry.pc.addTrack(track, this.localStream);
              }
            }
            await this._makeOffer(peerId, entry);
          } catch (e) {}
        }
      }
      this._send({ type: "v_hello" });
      return true;
    } catch (err) {
      this.micEnabled = false;
      this.pttHeld = false;
      this._updateUI();
      net.setStatus("Нет доступа к микрофону (разреши в браузере).", true);
      if (window.game && gameState === STATE.PLAYING) {
        window.game.addFloatText(
          window.game.getLocalPlayer().x,
          window.game.getLocalPlayer().y - 34,
          "НЕТ ДОСТУПА К МИКРОФОНУ",
          "#ff595e",
          "voice",
        );
      }
      return false;
    } finally {
      this._requestingMic = false;
      this._micPromptOpen = false;
    }
  }

  setPttHeld(held) {
    if (!this.pttMode || !this.topic) {
      if (!held && this.pttHeld) {
        this.pttHeld = false;
        this._applyLocalTrackState();
        this._updateUI();
      }
      return;
    }
    if (held) {
      if (this.pttHeld) return;
      this.resumePlayback();
      this.pttHeld = true;
      if (!this.localStream) {
        this.ensureLocalStream(false);
      } else {
        this._applyLocalTrackState();
      }
      this._updateUI();
    } else {
      if (!this.pttHeld) return;
      this.pttHeld = false;
      this._applyLocalTrackState();
      this._updateUI();
    }
  }

  async toggleMic() {
    this.resumePlayback();
    if (!this.topic) return;

    if (this.pttMode) {
      const pttKey = formatKeyCode(keybinds.ptt);
      if (!this.localStream) {
        const ok = await this.ensureLocalStream(false);
        if (ok && window.game && gameState === STATE.PLAYING) {
          window.game.addFloatText(
            window.game.getLocalPlayer().x,
            window.game.getLocalPlayer().y - 34,
            `PTT ГОТОВ: УДЕРЖИВАЙ [${pttKey}]`,
            "#ffd166",
            "voice",
          );
        }
      } else if (window.game && gameState === STATE.PLAYING) {
        window.game.addFloatText(
          window.game.getLocalPlayer().x,
          window.game.getLocalPlayer().y - 34,
          `РЕЖИМ PTT: УДЕРЖИВАЙ [${pttKey}]`,
          "#ffd166",
          "voice",
        );
      }
      return;
    }

    if (!this.localStream) {
      const ok = await this.ensureLocalStream(true);
      if (ok && window.game && gameState === STATE.PLAYING) {
        window.game.addFloatText(
          window.game.getLocalPlayer().x,
          window.game.getLocalPlayer().y - 34,
          "МИКРОФОН ВКЛ",
          "#80ed99",
          "voice",
        );
      }
      return;
    }

    this.micEnabled = !this.micEnabled;
    this._applyLocalTrackState();
    this._updateUI();
    if (window.game && gameState === STATE.PLAYING) {
      window.game.addFloatText(
        window.game.getLocalPlayer().x,
        window.game.getLocalPlayer().y - 34,
        this.micEnabled ? "МИКРОФОН ВКЛ" : "МИКРОФОН ВЫКЛ",
        this.micEnabled ? "#80ed99" : "#ff595e",
        "voice",
      );
    }
  }

  _ensurePeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);
    if (typeof RTCPeerConnection === "undefined") return null;

    const pc = new RTCPeerConnection(refreshIceConfig());
    const entry = {
      pc,
      remoteDescSet: false,
      iceQueue: [],
      audioEl: null,
    };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      const track = this.localStream.getAudioTracks()[0];
      if (track) pc.addTrack(track, this.localStream);
    } else {
      try {
        pc.addTransceiver("audio", { direction: "recvonly" });
      } catch (e) {}
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this._send({
          type: "v_ice",
          to: peerId,
          candidate: ev.candidate,
        });
      }
    };

    pc.ontrack = (ev) => {
      const stream =
        (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
      let audio = entry.audioEl;
      if (!audio) {
        audio = document.createElement("audio");
        audio.autoplay = true;
        audio.playsInline = true;
        audio.volume = clamp(this.volume / 100, 0, 1);
        const rack = document.getElementById("voice-audio-rack");
        if (rack) rack.appendChild(audio);
        entry.audioEl = audio;
      }
      audio.volume = clamp(this.volume / 100, 0, 1);
      audio.srcObject = stream;
      audio.play?.().catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.removePeer(peerId);
      }
    };

    return entry;
  }

  async _makeOffer(peerId, entry) {
    if (!entry || !entry.pc) return;
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this._send({
        type: "v_offer",
        to: peerId,
        sdp: entry.pc.localDescription,
      });
    } catch (e) {}
  }

  removePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      if (entry.pc) entry.pc.close();
    } catch (e) {}
    if (entry.audioEl) {
      try {
        entry.audioEl.srcObject = null;
        entry.audioEl.remove();
      } catch (e) {}
    }
    this.peers.delete(peerId);
  }

  async onSignal(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    if (!msg || !msg.from || msg.from === this.clientId) return;
    if (msg.to && msg.to !== this.clientId) return;

    const peerId = msg.from;

    if (msg.type === "v_leave") {
      this.removePeer(peerId);
      return;
    }

    if (msg.type === "v_hello") {
      const entry = this._ensurePeer(peerId);
      if (!entry) return;
      if (this.clientId < peerId) {
        await this._makeOffer(peerId, entry);
      } else {
        this._send({ type: "v_ack", to: peerId });
      }
      return;
    }

    if (msg.type === "v_ack") {
      const entry = this._ensurePeer(peerId);
      if (entry && entry.pc.signalingState === "stable") {
        await this._makeOffer(peerId, entry);
      }
      return;
    }

    if (msg.type === "v_offer" && msg.sdp) {
      const entry = this._ensurePeer(peerId);
      if (!entry || !entry.pc) return;
      try {
        const polite = this.clientId > peerId;
        if (entry.pc.signalingState !== "stable") {
          if (!polite) return;
          await entry.pc.setLocalDescription({ type: "rollback" });
        }
        await entry.pc.setRemoteDescription(
          new RTCSessionDescription(msg.sdp),
        );
        entry.remoteDescSet = true;
        while (entry.iceQueue.length > 0) {
          const c = entry.iceQueue.shift();
          entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        if (this.localStream) {
          const track = this.localStream.getAudioTracks()[0];
          if (track) {
            const hasAudioSender = entry.pc
              .getSenders()
              .some((s) => s.track && s.track.kind === "audio");
            if (!hasAudioSender) {
              const trans = entry.pc
                .getTransceivers()
                .find(
                  (tr) =>
                    tr.receiver &&
                    tr.receiver.track &&
                    tr.receiver.track.kind === "audio",
                );
              if (trans) {
                trans.direction = "sendrecv";
                await trans.sender.replaceTrack(track);
              } else {
                entry.pc.addTrack(track, this.localStream);
              }
            }
          }
        }
        const ans = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(ans);
        this._send({
          type: "v_answer",
          to: peerId,
          sdp: entry.pc.localDescription,
        });
      } catch (e) {}
      return;
    }

    if (msg.type === "v_answer" && msg.sdp) {
      const entry = this.peers.get(peerId);
      if (!entry || !entry.pc) return;
      try {
        if (entry.pc.signalingState === "have-local-offer") {
          await entry.pc.setRemoteDescription(
            new RTCSessionDescription(msg.sdp),
          );
          entry.remoteDescSet = true;
          while (entry.iceQueue.length > 0) {
            const c = entry.iceQueue.shift();
            entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
        }
      } catch (e) {}
      return;
    }

    if (msg.type === "v_ice" && msg.candidate) {
      const entry = this.peers.get(peerId);
      if (!entry || !entry.pc) return;
      if (entry.remoteDescSet) {
        entry.pc
          .addIceCandidate(new RTCIceCandidate(msg.candidate))
          .catch(() => {});
      } else {
        entry.iceQueue.push(msg.candidate);
      }
    }
  }
}

const voice = new VoiceManager();

class NetManager {
  constructor() {
    this.mqtt = null;
    this.broker = null;
    this.clientId = "";
    this.topicHost = "";
    this.topicSelf = "";
    this.conn = null;
    this.conns = new Map();
    this.pc = null;
    this.clientDc = null;
    this.clientDcOpen = false;
    this.clientDcFast = null;
    this.clientDcFastOpen = false;
    this.clientIceMode = "";
    this.clientRelayCode = "";
    this.clientRelayRtt = Infinity;
    this.clientRelayRtts = new Map();
    this.clientHasMqttHost = false;
    this.clientOfferId = 0;
    this.relayReprobeTimeout = null;
    this.relayProbeTimer = 0;
    this.clientWebRtcFallbackTimer = null;
    this.clientJoined = false;
    this.clientRemoteDescSet = false;
    this.clientIceQueue = [];
    this.joinRetryTimer = null;
    this.sessionGen = 0;
    this.role = "none";
    this.mySlot = 0;
    this.roomId = "";
    this.sendTimer = 0;
    this.inputSeq = 0;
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

  _inspectIceType(pc, cb) {
    if (!pc || typeof pc.getStats !== "function") return;
    pc.getStats()
      .then((stats) => {
        let activePair = null;
        stats.forEach((r) => {
          if (r.type === "transport" && r.selectedCandidatePairId) {
            activePair = stats.get(r.selectedCandidatePairId);
          }
        });
        if (!activePair) {
          stats.forEach((r) => {
            if (r.type === "candidate-pair" && r.state === "succeeded" && (r.nominated || !activePair)) {
              activePair = r;
            }
          });
        }
        if (!activePair) return;
        const loc = stats.get(activePair.localCandidateId);
        const rem = stats.get(activePair.remoteCandidateId);
        const isTurn =
          (loc && loc.candidateType === "relay") ||
          (rem && rem.candidateType === "relay");
        cb(isTurn ? "TURN" : "P2P");
      })
      .catch(() => {});
  }

  getTransportTag() {
    if (this.role === "client") {
      if (this.clientDcFastOpen || this.clientDcOpen) {
        return this.clientIceMode || "P2P";
      }
      return "Relay";
    }
    if (this.role === "host" && this.conns.size > 0) {
      let hasTurn = false;
      for (const e of this.conns.values()) {
        if (!e.dcFastOpen && !e.dcOpen) return "Relay";
        if (e.iceMode === "TURN") hasTurn = true;
      }
      return hasTurn ? "TURN" : "P2P";
    }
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
      }
    );
  }

  _hostSendRaw(entry, jsonStr, mqttStr, fast = false, checkBuffer = false) {
    if (!entry || entry.closed) return;
    if (fast && entry.dcFastOpen && entry.dcFast && entry.dcFast.readyState === "open") {
      if (checkBuffer && entry.dcFast.bufferedAmount > 16384) return;
      try {
        entry.dcFast.send(jsonStr);
        return;
      } catch (e) {
        entry.dcFastOpen = false;
      }
    }
    if (entry.dcOpen && entry.dc && entry.dc.readyState === "open") {
      if (checkBuffer && entry.dc.bufferedAmount > 16384) return;
      try {
        entry.dc.send(jsonStr);
        return;
      } catch (e) {
        entry.dcOpen = false;
      }
    }
    if (this.mqtt && this.mqtt.connected && entry.clientTopic) {
      if (checkBuffer && this.mqtt.bufferedAmount > 8192) return;
      this.mqtt.publishRaw(
        entry.clientTopic,
        mqttStr || `{"_app":${jsonStr}}`,
        entry.relayCode || "",
        !fast,
      );
    }
  }

  _hostSendToEntry(entry, payload, checkBuffer = false, fast = false) {
    if (!entry || entry.closed) return;
    const jsonStr = JSON.stringify(payload);
    this._hostSendRaw(entry, jsonStr, null, fast, checkBuffer);
  }

  _clientSend(payload, checkBuffer = false, fast = false) {
    const jsonStr = JSON.stringify(payload);
    if (fast && this.clientDcFastOpen && this.clientDcFast && this.clientDcFast.readyState === "open") {
      if (checkBuffer && this.clientDcFast.bufferedAmount > 16384) return;
      try {
        this.clientDcFast.send(jsonStr);
        return;
      } catch (e) {
        this.clientDcFastOpen = false;
      }
    }
    if (this.clientDcOpen && this.clientDc && this.clientDc.readyState === "open") {
      if (checkBuffer && this.clientDc.bufferedAmount > 16384) return;
      try {
        this.clientDc.send(jsonStr);
        return;
      } catch (e) {
        this.clientDcOpen = false;
      }
    }
    if (this.mqtt && this.mqtt.connected && this.topicHost) {
      if (checkBuffer && this.mqtt.bufferedAmount > 8192) return;
      this.mqtt.publishRaw(
        this.topicHost,
        `{"from":"${this.clientId}","_app":${jsonStr}}`,
        this.clientRelayCode || "",
        !fast,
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
    entry.dcOpen = false;
    entry.dcFastOpen = false;
    try {
      if (entry.dcFast) entry.dcFast.close();
    } catch (e) {}
    try {
      if (entry.dc) entry.dc.close();
    } catch (e) {}
    try {
      if (entry.pc) entry.pc.close();
    } catch (e) {}
  }

  disconnect() {
    this.sessionGen++;
    voice.leave();
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    if (this.joinRetryTimer) {
      clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
    if (this.clientWebRtcFallbackTimer) {
      clearTimeout(this.clientWebRtcFallbackTimer);
      this.clientWebRtcFallbackTimer = null;
    }
    if (this.relayReprobeTimeout) {
      clearTimeout(this.relayReprobeTimeout);
      this.relayReprobeTimeout = null;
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

    try {
      if (this.clientDcFast) this.clientDcFast.close();
    } catch (e) {}
    try {
      if (this.clientDc) this.clientDc.close();
    } catch (e) {}
    try {
      if (this.pc) this.pc.close();
    } catch (e) {}
    if (this.mqtt) {
      try {
        this.mqtt.close();
      } catch (e) {}
    }

    this.mqtt = null;
    this.broker = null;
    this.conn = null;
    this.pc = null;
    this.clientDc = null;
    this.clientDcOpen = false;
    this.clientDcFast = null;
    this.clientDcFastOpen = false;
    this.clientIceMode = "";
    this.clientRelayCode = "";
    this.clientRelayRtt = Infinity;
    this.clientRelayRtts.clear();
    this.clientHasMqttHost = false;
    this.clientOfferId = 0;
    this.relayProbeTimer = 0;
    this.clientJoined = false;
    this.clientRemoteDescSet = false;
    this.clientIceQueue = [];
    this.topicHost = "";
    this.topicSelf = "";
    this.role = "none";
    this.mySlot = 0;
    this.roomId = "";
    this.inputSeq = 0;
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

    refreshIceConfig();
    const bus = new MultiRelayBus(this.clientId);
    try {
      await bus.connectAll(7500);
    } catch (err) {
      if (this.sessionGen === myGen) {
        this.role = "none";
        this.setStatus(
          "Не удалось подключиться ни к одному серверу. Проверь интернет.",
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
    this.roomId = `ASH-${randInt(1000, 9999)}`;
    this.topicHost = `tears_gazyava/${this.roomId}/to_host`;

    bus.onMessage = (topic, raw, relayCode) => {
      if (topic === voice.topic) {
        voice.onSignal(raw);
        return;
      }
      this._onHostMqtt(raw, relayCode);
    };
    bus.onClose = () => {
      if (this.sessionGen !== myGen) return;
      this.log("HOST", "Все сигнальные серверы отключились");
      if (gameState === STATE.MENU) {
        this.setStatus("Потеряна связь с сервером лобби. Пересоздай комнату.", true);
      }
    };
    bus.onRelayAdded = () => {
      if (this.sessionGen !== myGen) return;
      this.broker = { name: bus.activeNames.join(" + ") };
      if (gameState === STATE.MENU && this.conns.size === 0) {
        this.setStatus(`Комната открыта (${this.broker.name})`);
      }
    };

    bus.subscribe(this.topicHost);
    voice.joinRoom(bus, this.roomId, this.clientId);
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
    this.syncLobby();
    this.setStatus(
      `Комната открыта (${this.broker.name}, ${bus.connectMs} мс)`,
    );
  }

  _attachHostPc(slot, entry, offerId = 0) {
    if (typeof RTCPeerConnection === "undefined") {
      entry.pc = null;
      return;
    }
    if (entry.pc) {
      try {
        entry.pc.close();
      } catch (e) {}
    }
    entry.dc = null;
    entry.dcOpen = false;
    entry.dcFast = null;
    entry.dcFastOpen = false;
    entry.remoteDescSet = false;
    // Сохраняем ранние ICE-кандидаты, успевшие прийти по более быстрому каналу раньше offer
    entry.iceQueue = (entry.iceQueue || []).filter(
      (item) => !item.oid || !offerId || item.oid === offerId,
    );

    // Хост всегда остаётся в режиме "all" (P2P + TURN), даже если клиент делает retry через TURN
    const pc = new RTCPeerConnection(refreshIceConfig(false));
    entry.pc = pc;
    const myOid = offerId;

    pc.onicecandidate = (ev) => {
      if (entry.pc !== pc || entry.closed) return;
      if (ev.candidate && this.mqtt && this.mqtt.connected) {
        const needNtfy = !this.mqtt.hasFullRelay() || !entry.hasMqttPeer;
        this.mqtt.publish(
          entry.clientTopic,
          { _sig: "ice", oid: myOid, candidate: ev.candidate },
          "",
          needNtfy,
        );
      }
    };
    pc.ondatachannel = (ev) => {
      if (entry.pc !== pc) return;
      const dc = ev.channel;
      const isFast = dc.label === "fast";
      if (isFast) entry.dcFast = dc;
      else entry.dc = dc;

      dc.onopen = () => {
        if (entry.pc !== pc) return;
        if (isFast) entry.dcFastOpen = true;
        else entry.dcOpen = true;
        this._inspectIceType(pc, (mode) => {
          if (entry.pc === pc) entry.iceMode = mode;
        });
        this.log(
          `HOST-P${slot + 1}`,
          `WebRTC ${dc.label} канал открыт!`,
        );
      };
      dc.onclose = () => {
        if (entry.pc !== pc) return;
        if (isFast) entry.dcFastOpen = false;
        else entry.dcOpen = false;
      };
      dc.onmessage = (mev) => {
        entry.lastSeen = performance.now();
        try {
          this.onHostData(slot, JSON.parse(mev.data));
        } catch (e) {}
      };
    };
  }

  _findSlotByPeer(peerId) {
    for (const [slot, entry] of this.conns.entries()) {
      if (entry.peerId === peerId) return slot;
    }
    return -1;
  }

  async _onHostMqtt(raw, relayCode = "") {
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
        if (
          !existing.relayLocked &&
          relayCode &&
          (relayCode !== "N" || !existing.relayCode)
        ) {
          existing.relayCode = relayCode;
        }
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
        relayCode: relayCode || "",
        relayLocked: false,
        hasMqttPeer: !!(relayCode && relayCode !== "N"),
        lastOfferId: 0,
        pc: null,
        dc: null,
        dcOpen: false,
        dcFast: null,
        dcFastOpen: false,
        iceMode: "",
        closed: false,
        remoteDescSet: false,
        iceQueue: [],
        lastStaticSig: "",
        lastInputSeq: 0,
        charId: msg.charId || "warden",
        input: { mx: 0, my: 0, sx: 0, sy: 0, roll: false },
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
          return entry.dcFastOpen
            ? entry.dcFast
            : entry.dcOpen
              ? entry.dc
              : null;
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
    if (relayCode && relayCode !== "N") {
      entry.hasMqttPeer = true;
      if (!entry.relayLocked && !entry.relayCode) {
        entry.relayCode = relayCode;
      }
    }

    if (msg._sig === "r_probe") {
      const echoCode = relayCode || msg.rc || "";
      if (echoCode) {
        this.mqtt?.publishOnCode(echoCode, clientTopic, {
          _sig: "r_ack",
          ts: msg.ts,
          rc: echoCode,
        });
      }
      return;
    }

    if (msg._sig === "r_select" && msg.rc) {
      entry.relayCode = msg.rc;
      entry.relayLocked = true;
      this.log(`HOST-P${slot + 1}`, `Выбран быстрейший ретранслятор: ${msg.rc}`);
      return;
    }

    if (msg._sig === "offer" && msg.sdp) {
      const oid = msg.oid || 1;
      // Игнорируем дубликат уже обработанного offer с другого ретранслятора — не ломаем P2P
      if (entry.lastOfferId && oid <= entry.lastOfferId) {
        return;
      }
      entry.lastOfferId = oid;
      try {
        this._attachHostPc(slot, entry, oid);
        const pc = entry.pc;
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        if (entry.pc !== pc) return;
        entry.remoteDescSet = true;
        while (entry.iceQueue.length > 0) {
          const item = entry.iceQueue.shift();
          if (item && item.candidate) {
            pc.addIceCandidate(new RTCIceCandidate(item.candidate)).catch(() => {});
          }
        }
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        if (entry.pc !== pc) return;
        // Шлём answer по всем открытым каналам (включая 443-резерв), чтобы он точно дошёл при любом NAT/VPN
        this.mqtt?.publish(
          clientTopic,
          {
            _sig: "answer",
            oid,
            sdp: pc.localDescription,
          },
          "",
          true,
        );
      } catch (err) {
        this.log(`HOST-P${slot + 1}`, "WebRTC offer err (работает Relay):", err);
      }
    } else if (msg._sig === "ice" && msg.candidate) {
      const candOid = msg.oid || 0;
      if (candOid && entry.lastOfferId && candOid < entry.lastOfferId) return;
      if (entry.pc && entry.remoteDescSet && (!candOid || candOid === entry.lastOfferId)) {
        entry.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else {
        // Кладём в очередь даже если entry.pc ещё не создан (ICE пришёл раньше offer)
        entry.iceQueue.push({ oid: candOid, candidate: msg.candidate });
        if (entry.iceQueue.length > 64) entry.iceQueue.shift();
      }
    } else if (msg._sig === "leave") {
      this.onHostClientClose(slot);
    } else if (msg._app) {
      this.onHostData(slot, msg._app);
    }
  }

  onHostClientClose(slot) {
    if (!this.conns.has(slot)) return;
    const leavingPeerId = this.conns.get(slot)?.peerId;
    if (leavingPeerId) voice.removePeer(leavingPeerId);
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

    refreshIceConfig();
    this.setStatus(`Подключение к ${cleanId}...`);
    const bus = new MultiRelayBus(this.clientId);
    try {
      await bus.connectAll(8000);
    } catch (err) {
      if (this.sessionGen === myGen) {
        this.role = "none";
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
        return !!(
          self.clientJoined &&
          (self.clientDcFastOpen ||
            self.clientDcOpen ||
            (self.mqtt && self.mqtt.connected))
        );
      },
      get dataChannel() {
        return self.clientDcFastOpen
          ? self.clientDcFast
          : self.clientDcOpen
            ? self.clientDc
            : null;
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

    bus.onMessage = (topic, raw, relayCode) => {
      if (topic === voice.topic) {
        voice.onSignal(raw);
        return;
      }
      this._onClientMqtt(raw, relayCode);
    };
    bus.onClose = () => {
      if (this.sessionGen !== myGen) return;
      if (!this.clientDcOpen && !this.clientDcFastOpen) {
        this._onHostLost();
      }
    };
    bus.onRelayAdded = (added) => {
      if (this.sessionGen !== myGen) return;
      this.broker = { name: bus.activeNames.join(" + ") };
      if (!this.clientJoined) {
        sendJoin();
      } else if (added && !added.relay.signalingOnly) {
        this._probeRelayCode(added.relay.code);
      }
    };

    bus.subscribe(this.topicSelf);
    voice.joinRoom(bus, cleanId, this.clientId);

    setTimeout(sendJoin, 120);
    this.joinRetryTimer = setInterval(sendJoin, 1500);

    this.connectTimeout = setTimeout(() => {
      if (this.sessionGen !== myGen) return;
      if (!this.clientJoined) {
        if (this.joinRetryTimer) {
          clearInterval(this.joinRetryTimer);
          this.joinRetryTimer = null;
        }
        this.setStatus(
          `Комната ${cleanId} не найдена или уже закрыта.`,
          true,
        );
      }
    }, 15000);
  }

  _onHostLost() {
    if (gameState === STATE.PLAYING && window.game) {
      window.game.showBanner(
        "СВЯЗЬ С ХОСТОМ ПОТЕРЯНА",
        "Вернись в меню",
        "#ff595e",
      );
    }
    if (gameState === STATE.PAUSED) {
      document.getElementById("client-pause-screen")?.classList.add("hidden");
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

  _probeRelayCode(code) {
    if (
      this.role !== "client" ||
      !this.mqtt ||
      !this.topicHost ||
      !code ||
      code === "N"
    )
      return;
    this.mqtt.publishOnCode(code, this.topicHost, {
      _sig: "r_probe",
      from: this.clientId,
      ts: performance.now(),
      rc: code,
    });
  }

  _probeAllRelays() {
    if (!this.mqtt || !this.mqtt.entries) return;
    for (const e of this.mqtt.entries) {
      if (e.cli.connected && !e.relay.signalingOnly) {
        this._probeRelayCode(e.relay.code);
      }
    }
  }

  async _startClientWebRTC(forceRelay = false) {
    if (typeof RTCPeerConnection === "undefined") return;
    if (this.pc && !forceRelay) return;
    const myGen = this.sessionGen;
    if (this.clientWebRtcFallbackTimer) {
      clearTimeout(this.clientWebRtcFallbackTimer);
      this.clientWebRtcFallbackTimer = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch (e) {}
      this.pc = null;
      this.clientDc = null;
      this.clientDcOpen = false;
      this.clientDcFast = null;
      this.clientDcFastOpen = false;
      this.clientRemoteDescSet = false;
      this.clientIceQueue = [];
    }

    const myOid = ++this.clientOfferId;

    const retryViaTurn = () => {
      if (
        forceRelay ||
        this.sessionGen !== myGen ||
        this.clientOfferId !== myOid ||
        this.clientDcOpen ||
        this.clientDcFastOpen
      )
        return;
      this.log("CLIENT", "P2P заблокирован NAT — переключаюсь на TURN:443...");
      this._startClientWebRTC(true);
    };

    try {
      const pc = new RTCPeerConnection(refreshIceConfig(forceRelay));
      this.pc = pc;

      pc.oniceconnectionstatechange = () => {
        if (this.pc !== pc) return;
        if (!forceRelay && pc.iceConnectionState === "failed") {
          retryViaTurn();
        }
      };

      // Надёжный канал для событий (лобби, способности, смена комнат)
      this.clientDc = pc.createDataChannel("ctrl", { ordered: true });
      this.clientDc.onopen = () => {
        if (this.pc !== pc) return;
        this.clientDcOpen = true;
        if (this.clientWebRtcFallbackTimer) {
          clearTimeout(this.clientWebRtcFallbackTimer);
          this.clientWebRtcFallbackTimer = null;
        }
        this._inspectIceType(pc, (mode) => {
          if (this.pc === pc) this.clientIceMode = mode;
        });
        this.pingSamples = [];
        this.pingTimer = 0.05;
        this.log("CLIENT", "WebRTC ctrl канал открыт!");
      };
      this.clientDc.onclose = () => {
        if (this.pc === pc) this.clientDcOpen = false;
      };
      this.clientDc.onmessage = (ev) => {
        try {
          this.onClientData(JSON.parse(ev.data));
        } catch (e) {}
      };

      // Быстрый UDP-подобный канал без задержек повторной доставки (state / input / ping)
      this.clientDcFast = pc.createDataChannel("fast", {
        ordered: false,
        maxRetransmits: 0,
      });
      this.clientDcFast.onopen = () => {
        if (this.pc !== pc) return;
        this.clientDcFastOpen = true;
        if (this.clientWebRtcFallbackTimer) {
          clearTimeout(this.clientWebRtcFallbackTimer);
          this.clientWebRtcFallbackTimer = null;
        }
        this._inspectIceType(pc, (mode) => {
          if (this.pc === pc) this.clientIceMode = mode;
        });
        this.pingSamples = [];
        this.pingTimer = 0.05;
        this.log("CLIENT", "WebRTC fast (UDP) канал открыт!");
      };
      this.clientDcFast.onclose = () => {
        if (this.pc === pc) this.clientDcFastOpen = false;
      };
      this.clientDcFast.onmessage = (ev) => {
        try {
          this.onClientData(JSON.parse(ev.data));
        } catch (e) {}
      };

      pc.onicecandidate = (ev) => {
        if (this.pc !== pc) return;
        if (ev.candidate && this.mqtt && this.mqtt.connected) {
          const needNtfy = !this.mqtt.hasFullRelay() || !this.clientHasMqttHost;
          this.mqtt.publish(
            this.topicHost,
            {
              _sig: "ice",
              from: this.clientId,
              oid: myOid,
              candidate: ev.candidate,
            },
            "",
            needNtfy,
          );
        }
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.pc !== pc) return;
      // Шлём offer по всем открытым каналам (включая 443-резерв) для быстрого старта P2P с VPN и без него
      this.mqtt?.publish(
        this.topicHost,
        {
          _sig: "offer",
          from: this.clientId,
          oid: myOid,
          sdp: pc.localDescription,
          reneg: forceRelay,
          forceRelay,
        },
        "",
        true,
      );

      if (!forceRelay) {
        this.clientWebRtcFallbackTimer = setTimeout(retryViaTurn, 6500);
      }
    } catch (err) {
      this.log("CLIENT", "WebRTC init err (работает Relay):", err);
    }
  }

  async _onClientMqtt(raw, relayCode = "") {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    if (!msg) return;
    if (relayCode && relayCode !== "N") {
      this.clientHasMqttHost = true;
      if (this.clientRelayRtt === Infinity && !this.clientRelayCode) {
        this.clientRelayCode = relayCode;
      }
    }

    if (msg._sig === "r_ack" && msg.ts) {
      const rtt = Math.max(1, Math.round(performance.now() - msg.ts));
      const code = msg.rc || relayCode;
      if (code && code !== "N") {
        const prevRtt = this.clientRelayRtts.get(code);
        const smoothRtt = prevRtt ? Math.round(prevRtt * 0.4 + rtt * 0.6) : rtt;
        this.clientRelayRtts.set(code, smoothRtt);

        // Выбираем канал с минимальным пингом среди всех ответивших
        let bestCode = this.clientRelayCode;
        let bestRtt = this.clientRelayRtts.get(bestCode) ?? Infinity;
        for (const [rc, val] of this.clientRelayRtts.entries()) {
          if (val < bestRtt) {
            bestRtt = val;
            bestCode = rc;
          }
        }
        const curRtt = this.clientRelayRtts.get(this.clientRelayCode) ?? Infinity;
        if (
          bestCode &&
          (bestCode !== this.clientRelayCode
            ? bestRtt + 12 < curRtt || this.clientRelayRtt === Infinity
            : this.clientRelayRtt === Infinity)
        ) {
          this.clientRelayRtt = bestRtt;
          this.clientRelayCode = bestCode;
          this.mqtt?.publishOnCode(bestCode, this.topicHost, {
            _sig: "r_select",
            from: this.clientId,
            rc: bestCode,
          });
          this.log("CLIENT", `Быстрейший ретранслятор: ${bestCode} (${bestRtt} мс)`);
        }
      }
      return;
    }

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
        this._probeAllRelays();
        const myGen = this.sessionGen;
        this.relayReprobeTimeout = setTimeout(() => {
          if (this.sessionGen === myGen && this.clientJoined) {
            this._probeAllRelays();
          }
        }, 1600);
        this.relayProbeTimer = 5.0;
        this._startClientWebRTC(false);
      }
      return;
    }

    if (msg._sig === "answer" && this.pc && msg.sdp) {
      if (msg.oid && msg.oid !== this.clientOfferId) return;
      if (this.clientRemoteDescSet) return;
      try {
        await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        this.clientRemoteDescSet = true;
        while (this.clientIceQueue.length > 0) {
          const item = this.clientIceQueue.shift();
          if (item && item.candidate && (!item.oid || item.oid === this.clientOfferId)) {
            this.pc.addIceCandidate(new RTCIceCandidate(item.candidate)).catch(() => {});
          }
        }
      } catch (err) {
        this.log("CLIENT", "WebRTC answer err:", err);
      }
      return;
    }

    if (msg._sig === "ice" && msg.candidate) {
      const candOid = msg.oid || 0;
      if (candOid && candOid !== this.clientOfferId) return;
      if (this.pc && this.clientRemoteDescSet) {
        this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else {
        this.clientIceQueue.push({ oid: candOid, candidate: msg.candidate });
        if (this.clientIceQueue.length > 64) this.clientIceQueue.shift();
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
    const coopSave = !forceFresh && this.lobbyUseSave ? loadRunSave("coop") : null;
    const roster = this.getLobbyRoster();
    this.lobbyHostReady = false;
    this.lobbyUseSave = false;
    this.lobbySaveInfo = null;
    for (const entry of this.conns.values()) {
      entry.lastStaticSig = "";
      entry.lastInputSeq = 0;
      entry.ready = false;
    }
    if (!coopSave) clearRunSave("coop");
    startOnlineGame("host", roster, 0, coopSave);
    const initState = coopSave && window.game ? window.game.serializeNetState(true) : null;
    this.broadcast({ type: "start", roster, state: initState });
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
      else if (msg.action === "reroll") window.game.tryShopReroll();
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
      this.inputSeq = 0;
      this.lastInputSent = null;
      startOnlineGame("client", msg.roster || [], this.mySlot, null, msg.state || null);
    } else if (msg.type === "ng_plus" && window.game) {
      this.clientJoined = true;
      hideAllOverlays();
      if (msg.state) window.game.applyNetState(msg.state);
      gameState = STATE.PLAYING;
    } else if (msg.type === "pause_sync") {
      this.clientJoined = true;
      if (msg.paused) {
        gameState = STATE.PAUSED;
        this.pauseStartTs = performance.now();
        this.pausedBy = msg.by || "Хост";
        const byEl = document.getElementById("client-pause-by");
        if (byEl) byEl.textContent = `${this.pausedBy} поставил игру на паузу`;
        const tEl = document.getElementById("client-pause-timer");
        if (tEl) tEl.textContent = "00:00";
        document
          .getElementById("client-pause-screen")
          ?.classList.remove("hidden");
      } else {
        document
          .getElementById("client-pause-screen")
          ?.classList.add("hidden");
        if (gameState === STATE.PAUSED) {
          gameState = STATE.PLAYING;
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
    this.rematch.hostReady = false;
    for (const entry of this.conns.values()) {
      entry.ready = false;
      entry.lastStaticSig = "";
      entry.lastInputSeq = 0;
    }
    this.broadcast({ type: "start", roster });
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
      this.rematch.hostReady = false;
      for (const entry of this.conns.values()) {
        entry.ready = false;
        entry.lastStaticSig = "";
        entry.lastInputSeq = 0;
      }
      this.broadcast({ type: "start", roster });
      startOnlineGame("host", roster, 0);
    } else {
      this.rematch.hostReady = false;
      for (const entry of this.conns.values()) {
        entry.ready = false;
        entry.lastStaticSig = "";
      }
      hideAllOverlays();
      gameState = STATE.PLAYING;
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
      // Повторный замер всех ретрансляторов каждые 6с, пока игра идёт через Relay
      if (!this.clientDcFastOpen && !this.clientDcOpen) {
        this.relayProbeTimer -= dt;
        if (this.relayProbeTimer <= 0) {
          this.relayProbeTimer = 6.0;
          this._probeAllRelays();
        }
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

    const prev = this.lastInputSent;
    const changed =
      !prev ||
      prev.mx !== mx ||
      prev.my !== my ||
      prev.sx !== sx ||
      prev.sy !== sy ||
      rollNow;

    const now = performance.now();
    const elapsed = now - this.lastInputSendTs;
    const isP2P = this.clientDcFastOpen || this.clientDcOpen;
    const keepaliveMs =
      mx !== 0 || my !== 0 || sx !== 0 || sy !== 0
        ? isP2P
          ? 16
          : 33
        : 90;
    const minGapMs = rollNow || isP2P ? 0 : 12;

    if (!changed && elapsed < keepaliveMs) return;
    if (changed && elapsed < minGapMs) return;

    this.pendingRoll = false;
    touchInput.roll = false;
    this.lastInputSendTs = now;
    this.lastInputSent = { mx, my, sx, sy };

    this._clientSend(
      {
        type: "input",
        seq: ++this.inputSeq,
        mx,
        my,
        sx,
        sy,
        roll: rollNow,
      },
      !rollNow,
      true,
    );
  }

  tickHostState(game, dt) {
    if (this.role !== "host" || this.conns.size === 0) return;
    this.sendTimer -= dt;
    if (this.sendTimer > 0) return;

    let allFast = true;
    const curSig = game.getNetStaticSig();
    const needFull = [];
    const deltaList = [];

    for (const entry of this.conns.values()) {
      if (!entry.dcFastOpen && !entry.dcOpen) allFast = false;
      if (entry.lastStaticSig !== curSig) needFull.push(entry);
      else deltaList.push(entry);
    }
    this.sendTimer = allFast ? 0.016 : 0.033;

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

"use strict";

// ====================================================================
// 3D-РЕНДЕРЕР НА THREE.JS С ДЕТАЛИЗИРОВАННЫМИ 3D-МОДЕЛЯМИ И ТЕКСТУРАМИ
// ====================================================================
class Renderer3D {
  constructor() {
    this.container = document.getElementById("canvas-3d");
    this.scale = 1 / 30;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#120c10");
    this.scene.fog = new THREE.FogExp2("#120c10", 0.016);

    // near=2.5, far=75 даёт ×25 точность Z-буфера на мобильных GPU (убирает Z-fighting на полу, ямах и люке)
    this.camera = new THREE.PerspectiveCamera(
      42,
      CANVAS_W / CANVAS_H,
      2.5,
      75,
    );
    this.camera.position.set(0, 21.5, 18.8);
    this.camera.lookAt(0, 0, 1.1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(CANVAS_W, CANVAS_H, false);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, 1.5),
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.localClippingEnabled = true;
    const arenaHalfW3 = ((CANVAS_W - WALL_X * 2) * this.scale) / 2 - 0.03;
    const arenaHalfH3 = ((CANVAS_H - WALL_Y * 2) * this.scale) / 2 - 0.03;
    this.arenaClipPlanes = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), arenaHalfW3),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), arenaHalfW3),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), arenaHalfH3),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), arenaHalfH3),
    ];
    this._clipArenaActive = false;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    // Глубокое атмосферное освещение подземелья (без выбеленного пластикового пересвета)
    this.ambient = new THREE.AmbientLight("#d8c4b8", 0.38);
    this.scene.add(this.ambient);

    this.hemiLight = new THREE.HemisphereLight("#f2cba0", "#171022", 0.32);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight("#ffe6c4", 0.78);
    this.dirLight.position.set(9, 25, 11);
    this.dirLight.castShadow = true;
    const shadowSz = 1024;
    this.dirLight.shadow.mapSize.set(shadowSz, shadowSz);
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.045;
    this.dirLight.shadow.camera.near = 6;
    this.dirLight.shadow.camera.far = 55;
    this.dirLight.shadow.camera.left = -20;
    this.dirLight.shadow.camera.right = 20;
    this.dirLight.shadow.camera.top = 16;
    this.dirLight.shadow.camera.bottom = -16;
    this.scene.add(this.dirLight);

    this.playerLight = new THREE.PointLight("#ffbe73", 1.05, 15.5, 1.35);
    this.scene.add(this.playerLight);

    this.roomGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.roomGroup, this.dynamicGroup);

    const makeHoodCowlGeo = () => {
      // Остроконечный рваный капюшон: чёткий острый угол макушки и рваный зубчатый край ткани у лица
      const uSegs = 32;
      const ys = [
        -0.5, -0.4, -0.31, -0.23, -0.15, -0.09, -0.03,
        0.03, 0.09, 0.14, 0.22,
        0.34, 0.47, 0.6,
      ];
      // Прямой острый конус до самого острого пика (y = 0.60, r = 0)
      const rs = ys.map((y) => Math.max(0, 0.45 * ((0.6 - y) / 1.1)));
      const zsh = ys.map((y) => -0.06 * Math.pow((y + 0.5) / 1.1, 1.45));
      const raggedKeys = [-0.5, -0.4, -0.31, -0.23, -0.15, -0.09, -0.03, 0.03, 0.09, 0.14];
      const raggedOx = [0.232, 0.206, 0.244, 0.21, 0.242, 0.178, 0.202, 0.125, 0.088, 0.0];
      const getOpenTh = (y, r) => {
        if (y >= 0.14 - 1e-5 || r < 0.04) return 0;
        let ox = raggedOx[0];
        for (let k = 0; k < raggedKeys.length - 1; k++) {
          if (y >= raggedKeys[k] - 1e-5 && y <= raggedKeys[k + 1] + 1e-5) {
            const t = (y - raggedKeys[k]) / Math.max(1e-5, raggedKeys[k + 1] - raggedKeys[k]);
            ox = raggedOx[k] + (raggedOx[k + 1] - raggedOx[k]) * clamp(t, 0, 1);
            break;
          }
        }
        return Math.asin(Math.min(0.92, ox / Math.max(r, 1e-5)));
      };

      const positions = [];
      const uvs = [];
      const indices = [];
      const stride = uSegs + 1;

      const addShell = (rOff, flipWinding) => {
        const base = positions.length / 3;
        for (let iv = 0; iv < ys.length; iv++) {
          const y = ys[iv];
          const v = iv / (ys.length - 1);
          const r = iv === ys.length - 1 ? 0 : Math.max(0, rs[iv] + rOff);
          const ot = getOpenTh(y, rs[iv]);
          for (let iu = 0; iu <= uSegs; iu++) {
            const frac = iu / uSegs;
            const th = ot + frac * (Math.PI * 2 - 2 * ot);
            positions.push(r * Math.sin(th), y, r * Math.cos(th) + zsh[iv]);
            uvs.push(frac, v);
          }
        }
        for (let iv = 0; iv < ys.length - 1; iv++) {
          for (let iu = 0; iu < uSegs; iu++) {
            const a = base + iv * stride + iu;
            const b = a + 1;
            const c = a + stride;
            const d = c + 1;
            if (!flipWinding) indices.push(a, b, c, b, d, c);
            else indices.push(a, c, b, b, c, d);
          }
        }
        return base;
      };

      const outerBase = addShell(0, false);
      const innerBase = addShell(-0.032, true);

      const pushVertCopy = (idx, uVal, vVal) => {
        positions.push(positions[idx * 3], positions[idx * 3 + 1], positions[idx * 3 + 2]);
        uvs.push(uVal, vVal);
      };

      // Чёткая рваная кромка выреза без сглаживания нормалей
      const openRows = [];
      for (let iv = 0; iv < ys.length; iv++) {
        if (ys[iv] <= 0.14 + 1e-5) openRows.push(iv);
      }
      const addEdgeStrip = (iuIdx, flip) => {
        const sBase = positions.length / 3;
        for (let k = 0; k < openRows.length; k++) {
          const iv = openRows[k];
          const v = k / Math.max(1, openRows.length - 1);
          pushVertCopy(outerBase + iv * stride + iuIdx, 0, v);
          pushVertCopy(innerBase + iv * stride + iuIdx, 1, v);
        }
        for (let k = 0; k < openRows.length - 1; k++) {
          const o0 = sBase + k * 2;
          const i0 = o0 + 1;
          const o1 = o0 + 2;
          const i1 = o0 + 3;
          if (!flip) indices.push(o0, o1, i0, i0, o1, i1);
          else indices.push(o0, i0, o1, i0, i1, o1);
        }
      };
      addEdgeStrip(0, false);
      addEdgeStrip(uSegs, true);

      // Нижняя кромка капюшона (нормаль вниз -Y)
      const bBase = positions.length / 3;
      for (let iu = 0; iu <= uSegs; iu++) {
        const u = iu / uSegs;
        pushVertCopy(outerBase + iu, u, 0);
        pushVertCopy(innerBase + iu, u, 1);
      }
      for (let iu = 0; iu < uSegs; iu++) {
        const o0 = bBase + iu * 2;
        const i0 = o0 + 1;
        const o1 = o0 + 2;
        const i1 = o0 + 3;
        indices.push(o0, i0, o1, i0, i1, o1);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const makeScytheBladeGeo = () => {
      const sh = new THREE.Shape();
      sh.moveTo(0.03, 0.062);
      sh.quadraticCurveTo(-0.24, 0.14, -0.55, -0.115);
      sh.quadraticCurveTo(-0.23, 0.004, 0.03, -0.06);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.026,
        bevelEnabled: false,
        curveSegments: 16,
      });
      geo.translate(0, 0, -0.013);
      return geo;
    };

    const makeScytheSpineGeo = () => {
      const sh = new THREE.Shape();
      sh.moveTo(0.04, 0.072);
      sh.quadraticCurveTo(-0.18, 0.135, -0.4, 0.02);
      sh.quadraticCurveTo(-0.18, 0.09, 0.04, 0.022);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.042,
        bevelEnabled: false,
        curveSegments: 14,
      });
      geo.translate(0, 0, -0.021);
      return geo;
    };

    this.geo = {
      box: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(1, 20, 16),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
      cylBarrel: new THREE.CylinderGeometry(1, 1, 1, 24),
      cylSmooth: new THREE.CylinderGeometry(1, 1, 1, 36),
      cone: new THREE.ConeGeometry(0.5, 1, 20),
      hoodCowl: makeHoodCowlGeo(),
      scytheBlade: makeScytheBladeGeo(),
      scytheSpine: makeScytheSpineGeo(),
      ring: new THREE.RingGeometry(0.8, 1, 32),
      ringSmooth: new THREE.RingGeometry(0.84, 1, 48),
      torus: new THREE.TorusGeometry(0.9, 0.1, 12, 32),
      torusThin: new THREE.TorusGeometry(0.93, 0.07, 10, 32),
      octa: new THREE.OctahedronGeometry(1, 0),
      plane: new THREE.PlaneGeometry(1, 1),
    };
    this.menuParallax = { tx: 0, ty: 0, x: 0, y: 0 };
    this.menuHeroSwitch = { id: "", pop: 1 };
    this.menuAbilityPreview = null;
    this._lastMenuNow = 0;
    this.matCache = new Map();
    this.floorMatCache = new Map();
    this.wallMatCache = new Map();
    this.propMatCache = new Map();
    this.boxGeoCache = new Map();
    this.thinRingGeoCache = new Map();
    this.itemTexCache = new Map();
    this.labelCache = new Map();
    this.torchFlames = [];
    this._meshPool = [];
    this._meshPoolIdx = 0;
    this._usedMeshes = 0;
    this._groupPool = [];
    this._groupPoolIdx = 0;
    this._usedGroups = 0;
    this._spritePool = [];
    this._spritePoolIdx = 0;
    this._usedSprites = 0;
    this._usePool = false;
    this._tmpVec3 = new THREE.Vector3();
    this._postBiomeColor = new THREE.Color("#ffd29d");
    this._initTactileTextures();
    this.diceMat = this.createDiceMaterial();
    this.crackMatCache = new Map();
    this.lastRoomSig = "";
    this._pitMaskActive = false;
    this.initPitMask();
    this.initWallCutout();
    this.initAbyssFog();
    this._appliedShadows = true;
    this._appliedShadowRes = 1024;
    this._appliedScale = 100;
    this.initPostShader();
    this.applyGraphicsSettings();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener(
      "pointermove",
      (ev) => {
        if (gameState !== STATE.MENU || ev.pointerType !== "mouse") return;
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        this.menuParallax.tx = clamp((ev.clientX / w) * 2 - 1, -1, 1);
        this.menuParallax.ty = clamp((ev.clientY / h) * 2 - 1, -1, 1);
      },
      { passive: true },
    );
    window.addEventListener("mouseleave", () => {
      this.menuParallax.tx = 0;
      this.menuParallax.ty = 0;
    });
    window.addEventListener("blur", () => {
      this.menuParallax.tx = 0;
      this.menuParallax.ty = 0;
    });
  }

  _prepTex(canvasEl, wrap = true, repeatX = 1, repeatY = 1) {
    const tex = new THREE.CanvasTexture(canvasEl);
    if (wrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    if (repeatX !== 1 || repeatY !== 1) {
      tex.repeat.set(repeatX, repeatY);
    }
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  // Мягкие 256px микро-текстуры с плавными переходами (без пикселизации и резкого шума)
  _initTactileTextures() {
    const makeGrain = (isMetal) => {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = S;
      bc.height = S;
      const bg = bc.getContext("2d");

      g.fillStyle = isMetal ? "#e6e6e8" : "#e7e5e2";
      g.fillRect(0, 0, S, S);
      bg.fillStyle = "#808080";
      bg.fillRect(0, 0, S, S);

      // Мягкие бесшовные перепады тона (рисуем с переносом через края, чтобы не было швов)
      const drawSoftBlob = (ctx2, x, y, r, colInner) => {
        for (const ox of [-S, 0, S]) {
          if (x + ox + r < 0 || x + ox - r > S) continue;
          for (const oy of [-S, 0, S]) {
            if (y + oy + r < 0 || y + oy - r > S) continue;
            const grd = ctx2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
            grd.addColorStop(0, colInner);
            grd.addColorStop(1, "rgba(0,0,0,0)");
            ctx2.fillStyle = grd;
            ctx2.beginPath();
            ctx2.arc(x + ox, y + oy, r, 0, Math.PI * 2);
            ctx2.fill();
          }
        }
      };

      for (let i = 0; i < 72; i++) {
        const x = this._hash2D(i, 3, isMetal ? 301 : 101) * S;
        const y = this._hash2D(i, 7, isMetal ? 307 : 107) * S;
        const r = 14 + this._hash2D(i, 11, isMetal ? 311 : 113) * 32;
        const dark = this._hash2D(i, 13, 19) > 0.5;
        drawSoftBlob(g, x, y, r, dark ? "rgba(0,0,0,0.045)" : "rgba(255,255,255,0.04)");
        drawSoftBlob(bg, x, y, r * 0.9, dark ? "rgba(40,40,40,0.14)" : "rgba(215,215,215,0.12)");
      }

      const count = isMetal ? 180 : 280;
      for (let i = 0; i < count; i++) {
        const x = this._hash2D(i, 21, isMetal ? 401 : 211) * S;
        const y = this._hash2D(i, 23, isMetal ? 409 : 223) * S;
        const r = isMetal
          ? 2.2 + this._hash2D(i, 29, 419) * 5.2
          : 1.8 + this._hash2D(i, 47, 227) * 4.2;
        const light = this._hash2D(i, 31, isMetal ? 421 : 229) > 0.48;
        drawSoftBlob(
          g,
          x,
          y,
          r,
          light ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.06)",
        );
        drawSoftBlob(
          bg,
          x,
          y,
          r,
          light ? "rgba(210,210,210,0.16)" : "rgba(55,55,55,0.18)",
        );
      }

      const mapTex = this._prepTex(c, true, 1.5, 1.5);
      const bumpTex = this._prepTex(bc, true, 1.5, 1.5);
      return { mapTex, bumpTex };
    };

    const matte = makeGrain(false);
    const metal = makeGrain(true);
    this.grainTex = matte.mapTex;
    this.grainBumpTex = matte.bumpTex;
    this.metalGrainTex = metal.mapTex;
    this.metalBumpTex = metal.bumpTex;

    // Бесшовные изотропные микро-текстуры для героев (ткань/кожа и сатинированный металл без полос и растяжений)
    const makeHeroTex = (kind) => {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = S;
      bc.height = S;
      const bg = bc.getContext("2d");

      g.fillStyle = kind === "metal" ? "#eeeeee" : "#edeae5";
      g.fillRect(0, 0, S, S);
      bg.fillStyle = "#808080";
      bg.fillRect(0, 0, S, S);

      const drawTiledBlob = (ctx2, x, y, r, colInner) => {
        for (const ox of [-S, 0, S]) {
          if (x + ox + r < 0 || x + ox - r > S) continue;
          for (const oy of [-S, 0, S]) {
            if (y + oy + r < 0 || y + oy - r > S) continue;
            const grd = ctx2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
            grd.addColorStop(0, colInner);
            grd.addColorStop(1, "rgba(0,0,0,0)");
            ctx2.fillStyle = grd;
            ctx2.beginPath();
            ctx2.arc(x + ox, y + oy, r, 0, Math.PI * 2);
            ctx2.fill();
          }
        }
      };

      if (kind === "cloth") {
        for (let i = 0; i < 84; i++) {
          const x = this._hash2D(i, 7, 811) * S;
          const y = this._hash2D(i, 13, 821) * S;
          const r = 14 + this._hash2D(i, 19, 827) * 32;
          const dark = this._hash2D(i, 23, 829) > 0.5;
          drawTiledBlob(g, x, y, r, dark ? "rgba(0,0,0,0.048)" : "rgba(255,250,242,0.04)");
        }
        for (let i = 0; i < 240; i++) {
          const x = this._hash2D(i, 29, 853) * S;
          const y = this._hash2D(i, 31, 857) * S;
          const r = 2.0 + this._hash2D(i, 37, 859) * 4.8;
          const light = this._hash2D(i, 41, 863) > 0.5;
          drawTiledBlob(g, x, y, r, light ? "rgba(255,252,245,0.05)" : "rgba(0,0,0,0.055)");
        }
      } else {
        for (let i = 0; i < 76; i++) {
          const x = this._hash2D(i, 5, 907) * S;
          const y = this._hash2D(i, 11, 911) * S;
          const r = 12 + this._hash2D(i, 17, 919) * 28;
          const light = this._hash2D(i, 29, 929) > 0.48;
          drawTiledBlob(g, x, y, r, light ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.065)");
        }
        for (let i = 0; i < 160; i++) {
          const x = this._hash2D(i, 31, 937) * S;
          const y = this._hash2D(i, 37, 941) * S;
          const r = 2.2 + this._hash2D(i, 43, 953) * 5.2;
          const light = i % 2 === 0;
          drawTiledBlob(g, x, y, r, light ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.055)");
        }
      }

      return {
        mapTex: this._prepTex(c, true, 1, 1),
        bumpTex: this._prepTex(bc, true, 1, 1),
      };
    };

    const hCloth = makeHeroTex("cloth");
    const hMetal = makeHeroTex("metal");
    this.heroClothTex = hCloth.mapTex;
    this.heroClothBumpTex = hCloth.bumpTex;
    this.heroMetalTex = hMetal.mapTex;
    this.heroMetalBumpTex = hMetal.bumpTex;
  }

  initPitMask() {
    this._maxPitMasks = 24;
    this._pitRectsList = [];
    const rects = [];
    for (let i = 0; i < this._maxPitMasks; i++) {
      rects.push(new THREE.Vector4(999, 999, 999, 999));
    }
    this.pitMaskUniforms = {
      uPitCount: { value: 0 },
      uPitRects: { value: rects },
    };
  }

  updatePitMask(room) {
    if (!this.pitMaskUniforms) return;
    const u = this.pitMaskUniforms;
    const arr = u.uPitRects.value;
    const list = [];
    if (room && room.obstacles && room.obstacles.length > 0) {
      for (const o of room.obstacles) {
        if (!o || o.kind !== "pit") continue;
        if (list.length >= this._maxPitMasks) break;
        const p3 = this.to3D(o.x + o.w / 2, o.y + o.h / 2, 0);
        const hw = o.w * this.scale * 0.5 - 0.02;
        const hh = o.h * this.scale * 0.5 - 0.02;
        const xMin = p3.x - hw;
        const zMin = p3.z - hh;
        const xMax = p3.x + hw;
        const zMax = p3.z + hh;
        arr[list.length].set(xMin, zMin, xMax, zMax);
        list.push({ xMin, zMin, xMax, zMax });
      }
    }
    u.uPitCount.value = list.length;
    this._pitRectsList = list;
    for (let i = list.length; i < this._maxPitMasks; i++) {
      arr[i].set(999, 999, 999, 999);
    }
  }

  isWorldInPit(wx, wz, pad = 0) {
    const list = this._pitRectsList;
    if (!list || list.length === 0) return false;
    for (let i = 0; i < list.length; i++) {
      const pr = list[i];
      if (
        wx > pr.xMin - pad &&
        wx < pr.xMax + pad &&
        wz > pr.zMin - pad &&
        wz < pr.zMax + pad
      ) {
        return true;
      }
    }
    return false;
  }

  _applyPitMaskToMat(mat, keyTag) {
    if (!mat || !this.pitMaskUniforms) return mat;
    const uniforms = this.pitMaskUniforms;
    const maxPits = this._maxPitMasks || 24;
    mat.customProgramCacheKey = () => `pit_mask_v1_${mat.type}_${keyTag}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPitCount = uniforms.uPitCount;
      shader.uniforms.uPitRects = uniforms.uPitRects;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vPitWorldPos;`,
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vPitWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vPitWorldPos;
          uniform int uPitCount;
          uniform vec4 uPitRects[${maxPits}];`,
        )
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
          if (uPitCount > 0) {
            for (int i = 0; i < ${maxPits}; i++) {
              if (i >= uPitCount) break;
              vec4 pr = uPitRects[i];
              if (vPitWorldPos.x > pr.x && vPitWorldPos.x < pr.z && vPitWorldPos.z > pr.y && vPitWorldPos.z < pr.w) {
                discard;
              }
            }
          }`,
        );
    };
    mat.needsUpdate = true;
    return mat;
  }

  initWallCutout() {
    this._wallCutCache = new WeakMap();
    this._tmpVec3Edge = new THREE.Vector3();
    this._tmpVec3B = new THREE.Vector3();
    this._maxWallCuts = 24;
    this._maxWallLineCuts = 8;
    this._wallCutTracks = [];
    this._wallLineTracks = [];
    this._wallCutFrame = 0;
    this._wallCutLastMs = 0;
    this._wallCutRoomRef = null;
    const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
    const cutSlots = [];
    for (let i = 0; i < this._maxWallCuts; i++) {
      cutSlots.push(new THREE.Vector4(0.5, 0.5, 0.14, 0.0));
    }
    const lineSlotsA = [];
    const lineSlotsB = [];
    for (let i = 0; i < this._maxWallLineCuts; i++) {
      lineSlotsA.push(new THREE.Vector4(0.5, 0.5, 0.5, 0.5));
      lineSlotsB.push(new THREE.Vector4(0.06, 0.0, 0.0, 0.0));
    }
    this.wallCutUniforms = {
      uCutRes: { value: new THREE.Vector2(1, 1) },
      uCutZ0: { value: innerH / 2 - 0.06 },
      uCutTime: { value: 0 },
      uCutFogCol: { value: new THREE.Color("#b8a596") },
      uCutCount: { value: 0 },
      uCuts: { value: cutSlots },
      uLineCutCount: { value: 0 },
      uLineCutsA: { value: lineSlotsA },
      uLineCutsB: { value: lineSlotsB },
    };
  }

  getWallCutoutMat(baseMat, keepDepthWrite = true) {
    if (!baseMat) return baseMat;
    let pair = this._wallCutCache.get(baseMat);
    if (!pair) {
      pair = {};
      this._wallCutCache.set(baseMat, pair);
    }
    const key = keepDepthWrite ? "dw1" : "dw0";
    if (pair[key]) return pair[key];

    const mat = baseMat.clone();
    mat.transparent = true;
    mat.depthWrite = keepDepthWrite;
    const uniforms = this.wallCutUniforms;
    const maxCuts = this._maxWallCuts || 24;
    const maxLineCuts = this._maxWallLineCuts || 8;
    const showGrid = keepDepthWrite;
    mat.customProgramCacheKey = () => `south_wall_cutout_v7_${baseMat.type}_${key}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCutRes = uniforms.uCutRes;
      shader.uniforms.uCutZ0 = uniforms.uCutZ0;
      shader.uniforms.uCutTime = uniforms.uCutTime;
      shader.uniforms.uCutFogCol = uniforms.uCutFogCol;
      shader.uniforms.uCutCount = uniforms.uCutCount;
      shader.uniforms.uCuts = uniforms.uCuts;
      shader.uniforms.uLineCutCount = uniforms.uLineCutCount;
      shader.uniforms.uLineCutsA = uniforms.uLineCutsA;
      shader.uniforms.uLineCutsB = uniforms.uLineCutsB;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vCutWorldPos;
          varying vec3 vCutWorldNorm;`,
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vCutWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vCutWorldNorm = normalize(mat3(modelMatrix) * normal);`,
        );

      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>
        varying vec3 vCutWorldPos;
        varying vec3 vCutWorldNorm;
        uniform vec2 uCutRes;
        uniform float uCutZ0;
        uniform float uCutTime;
        uniform vec3 uCutFogCol;
        uniform int uCutCount;
        uniform vec4 uCuts[${maxCuts}];
        uniform int uLineCutCount;
        uniform vec4 uLineCutsA[${maxLineCuts}];
        uniform vec4 uLineCutsB[${maxLineCuts}];
        float calcWallCutFactor(vec2 fragUv, float asp, vec4 c) {
          if (c.w <= 0.001 || c.z <= 0.001) return 0.0;
          vec2 d = (fragUv - c.xy) * vec2(asp, 1.0);
          float dist = length(d);
          float inside = 1.0 - smoothstep(c.z * 0.44, c.z, dist);
          return inside * c.w;
        }
        float calcWallLineCutFactor(vec2 fragUv, float asp, vec4 seg, vec4 params) {
          if (params.y <= 0.001 || params.x <= 0.001) return 0.0;
          vec2 sc = vec2(asp, 1.0);
          vec2 p = fragUv * sc;
          vec2 a = seg.xy * sc;
          vec2 b = seg.zw * sc;
          vec2 ab = b - a;
          float denom = max(dot(ab, ab), 0.00001);
          float h = clamp(dot(p - a, ab) / denom, 0.0, 1.0);
          float dist = length(p - a - ab * h);
          float inside = 1.0 - smoothstep(params.x * 0.42, params.x, dist);
          return inside * params.y;
        }`,
      );

      const anchor = shader.fragmentShader.includes("#include <dithering_fragment>")
        ? "#include <dithering_fragment>"
        : "#include <premultiplied_alpha_fragment>";
      const gridBlock = showGrid
        ? `
          if (cut > 0.001) {
            vec3 wn = abs(normalize(vCutWorldNorm));
            vec2 gUV;
            if (wn.y > 0.5) {
              gUV = vec2(vCutWorldPos.x / 0.36, (vCutWorldPos.z - uCutZ0) / 0.36);
            } else if (wn.z > 0.5) {
              gUV = vec2(vCutWorldPos.x / 0.36, vCutWorldPos.y / 0.36);
            } else {
              gUV = vec2((vCutWorldPos.z - uCutZ0) / 0.36, vCutWorldPos.y / 0.36);
            }
            // Чёткая аккуратная 3D-сетка по граням стены с мягким плавным переходом прозрачности
            vec2 f = abs(fract(gUV) - 0.5);
            float distToLine = min(0.5 - f.x, 0.5 - f.y);
            float lineMask = 1.0 - smoothstep(0.035, 0.095, distToLine);

            float cellA = mix(1.0, 0.03, cut);
            float lineA = mix(1.0, 0.46, cut);
            float cutA = mix(cellA, lineA, lineMask);

            vec3 gridTint = mix(gl_FragColor.rgb * 1.24 + vec3(0.10, 0.08, 0.06), uCutFogCol, 0.38);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gridTint, lineMask * cut * 0.65);
            gl_FragColor.a *= clamp(cutA, 0.03, 1.0);
          }`
        : `
          if (cut > 0.001) {
            gl_FragColor.a *= mix(1.0, 0.08, cut);
            if (gl_FragColor.a < 0.015) discard;
          }`;

      shader.fragmentShader = shader.fragmentShader.replace(
        anchor,
        `${anchor}
        {
          vec2 cutUv = gl_FragCoord.xy / max(uCutRes, vec2(1.0));
          float cutAsp = uCutRes.x / max(uCutRes.y, 1.0);
          float cut = 0.0;
          for (int i = 0; i < ${maxCuts}; i++) {
            if (i >= uCutCount) break;
            cut = max(cut, calcWallCutFactor(cutUv, cutAsp, uCuts[i]));
          }
          for (int j = 0; j < ${maxLineCuts}; j++) {
            if (j >= uLineCutCount) break;
            cut = max(cut, calcWallLineCutFactor(cutUv, cutAsp, uLineCutsA[j], uLineCutsB[j]));
          }
          ${gridBlock}
        }`,
      );
    };
    mat.needsUpdate = true;
    pair[key] = mat;
    return mat;
  }

  updateWallCutout(game) {
    if (!this.wallCutUniforms) return;
    const u = this.wallCutUniforms;
    const slots = u.uCuts.value;
    const maxSlots = slots.length;
    const nowMs = performance.now();
    const dt = this._wallCutLastMs
      ? clamp((nowMs - this._wallCutLastMs) * 0.001, 0.001, 0.06)
      : 0.016;
    this._wallCutLastMs = nowMs;
    u.uCutTime.value = nowMs * 0.001;

    const lineSlotsA = u.uLineCutsA.value;
    const lineSlotsB = u.uLineCutsB.value;
    const maxLineSlots = lineSlotsA.length;

    if (!game) {
      this._wallCutTracks.length = 0;
      this._wallLineTracks.length = 0;
      this._wallCutRoomRef = null;
      u.uCutCount.value = 0;
      u.uLineCutCount.value = 0;
      for (let i = 0; i < maxSlots; i++) slots[i].set(0.5, 0.5, 0.14, 0.0);
      for (let i = 0; i < maxLineSlots; i++) lineSlotsB[i].set(0.06, 0.0, 0.0, 0.0);
      return;
    }

    const room = game.currentRoom;
    if (room !== this._wallCutRoomRef) {
      this._wallCutTracks.length = 0;
      this._wallLineTracks.length = 0;
      this._wallCutRoomRef = room;
    }

    // Оттенок тумана просвета под текущий биом этажа
    const theme = FLOOR_THEMES[(game.floorIndex || 0) % FLOOR_THEMES.length];
    if (theme && theme.floorA) {
      u.uCutFogCol.value.set(theme.floorA).lerp(new THREE.Color("#e8dfd8"), 0.42);
    }

    const useRt = !!gameSettings.gfxPostFx && !!this.rt;
    const rw = useRt ? this.rt.width : this.renderer.domElement.width;
    const rh = useRt ? this.rt.height : this.renderer.domElement.height;
    u.uCutRes.value.set(Math.max(1, rw), Math.max(1, rh));
    const aspect = rw / Math.max(1, rh);

    this.camera.updateMatrixWorld();
    const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
    const southZ = innerH / 2;
    const desired = [];

    const pushCut = (
      ref,
      priority,
      wx,
      wz,
      wy,
      worldRadius,
      distThresh,
      ramp,
      minUvR = 0.055,
      mergeDist = 0,
      fadeInRate = 12.0,
      fadeOutRate = 3.2,
    ) => {
      const distToSouth = southZ - wz;
      let s = clamp((distThresh - distToSouth) / ramp, 0, 1);
      s = s * s * (3 - 2 * s);
      if (s <= 0.001) return;

      const c = this._tmpVec3.set(wx, wy, wz).project(this.camera);
      const e = this._tmpVec3Edge
        .set(wx + worldRadius, wy, wz)
        .project(this.camera);
      const ux = c.x * 0.5 + 0.5;
      const uy = c.y * 0.5 + 0.5;
      const ur = Math.max(minUvR, Math.abs(e.x * 0.5 + 0.5 - ux) * aspect);

      if (mergeDist > 0) {
        for (let k = 0; k < desired.length; k++) {
          const d = desired[k];
          const dx = (ux - d.ux) * aspect;
          const dy = uy - d.uy;
          if (dx * dx + dy * dy <= mergeDist * mergeDist) {
            if (s > d.s) d.s = s;
            if (ur > d.ur) d.ur = ur;
            return;
          }
        }
      }
      desired.push({
        ref,
        priority,
        ux,
        uy,
        ur,
        s,
        fadeInRate,
        fadeOutRate,
      });
    };

    // 1. Герои (высший приоритет)
    const players = [];
    const me = game.getLocalPlayer ? game.getLocalPlayer() : game.player;
    if (me) players.push(me);
    if (game.getAllPlayers) {
      for (const pl of game.getAllPlayers()) {
        if (pl && !players.includes(pl) && (pl.alive !== false || pl === game.player)) {
          players.push(pl);
        }
      }
    }
    const southPlayers = [];
    for (let i = 0; i < Math.min(4, players.length); i++) {
      const pl = players[i];
      const p3 = this.to3D(pl.x, pl.y, 0);
      const distP = southZ - p3.z;
      let ps = clamp((5.9 - distP) / 3.1, 0, 1);
      ps = ps * ps * (3 - 2 * ps);
      if (ps > 0.01) southPlayers.push({ pl, s: ps });
      pushCut(pl, 3, p3.x, p3.z, 0.72, 3.85, 5.9, 3.1, 0.085, 0, 13.0, 3.0);
    }

    // Просвет для пуль и лучей работает только когда герой стоит горизонтально в нижней зоне стены
    // и сам выстрел летит горизонтально вдоль стены (при вертикальной стрельбе вниз стена не просвечивается)
    const isHorizontalAtSouth = (shotY, vx, vy) => {
      if (southPlayers.length === 0) return false;
      const ax = Math.abs(vx || 0);
      const ay = Math.abs(vy || 0);
      if (ax <= 1 || ax <= ay * 1.15) return false;
      for (let i = 0; i < southPlayers.length; i++) {
        if (Math.abs(shotY - southPlayers[i].pl.y) < 135) return true;
      }
      return false;
    };

    // 2. Существа и боссы у южной стены (ближайшие к южной стене — первыми)
    if (room && room.enemies && room.enemies.length > 0) {
      const nearEnemies = [];
      for (const en of room.enemies) {
        if (!en) continue;
        const e3 = this.to3D(en.x, en.y, 0);
        const thresh = en.isBoss ? 6.5 : 5.7;
        if (southZ - e3.z < thresh) nearEnemies.push({ en, e3, thresh });
      }
      nearEnemies.sort((a, b) => b.e3.z - a.e3.z);
      for (const item of nearEnemies) {
        if (desired.length >= maxSlots) break;
        const en = item.en;
        const eRad = Math.max(0.45, (en.r || 17) * this.scale);
        const wy = Math.min(2.2, eRad * 1.15) + (en.jumpHeight || 0) * 1.45 * this.scale;
        const wRad = en.isBoss
          ? Math.min(5.0, 3.25 + eRad * 1.15)
          : clamp(2.4 + eRad * 1.55, 2.7, 3.8);
        pushCut(en, 2, item.e3.x, item.e3.z, wy, wRad, item.thresh, 2.9, 0.075, 0, 12.0, 2.8);
      }
    }

    // 3. Вражеские выстрелы у южной стены — только горизонтальные, когда герой на той же линии у стены
    if (southPlayers.length > 0 && game.enemyShots && game.enemyShots.length > 0 && desired.length < maxSlots) {
      for (const sh of game.enemyShots) {
        if (!isHorizontalAtSouth(sh.y, sh.vx, sh.vy)) continue;
        const s3 = this.to3D(sh.x, sh.y, 0);
        if (southZ - s3.z >= 4.8) continue;
        const wy = sh.overRocks ? 1.58 : 0.82;
        const wRad = clamp(2.0 + (sh.r || 6) * this.scale * 1.4, 2.05, 3.0);
        pushCut(sh, 1, s3.x, s3.z, wy, wRad, 4.8, 2.4, 0.056, 0.05, 16.0, 3.6);
      }
    }

    // 4. Выстрелы героев у южной стены — только горизонтальные, когда герой на той же линии у стены
    if (southPlayers.length > 0 && game.tears && game.tears.length > 0 && desired.length < maxSlots) {
      for (const tr of game.tears) {
        if (!isHorizontalAtSouth(tr.y, tr.vx, tr.vy)) continue;
        const t3 = this.to3D(tr.x, tr.y, 0);
        if (southZ - t3.z >= 4.8) continue;
        const wRad = clamp(1.9 + (tr.r || 6) * this.scale * 1.3, 1.95, 2.8);
        pushCut(tr, 1, t3.x, t3.z, 0.8, wRad, 4.8, 2.4, 0.054, 0.05, 16.0, 3.8);
      }
    }

    // 5. Горизонтальные лучи (цельная непрерывная линия-капсула вместо точек!), бомбы и опасные зоны
    const desiredLines = [];
    const pushLineCut = (
      ref,
      wx1,
      wz1,
      wx2,
      wz2,
      wy,
      worldRadius,
      distThresh,
      ramp,
      minUvR = 0.064,
      fadeInRate = 24.0,
      fadeOutRate = 4.2,
    ) => {
      if (desiredLines.length >= maxLineSlots) return;
      const midZ = (wz1 + wz2) * 0.5;
      const nearZ = Math.max(wz1, wz2, midZ);
      const distToSouth = southZ - nearZ;
      let s = clamp((distThresh - distToSouth) / ramp, 0, 1);
      s = s * s * (3 - 2 * s);
      if (s <= 0.001) return;

      const cA = this._tmpVec3.set(wx1, wy, wz1).project(this.camera);
      const cB = this._tmpVec3B.set(wx2, wy, wz2).project(this.camera);
      const mx = (wx1 + wx2) * 0.5;
      const mz = (wz1 + wz2) * 0.5;
      const cM = this._tmpVec3Edge.set(mx, wy, mz).project(this.camera);
      const umx = cM.x * 0.5 + 0.5;
      const eM = this._tmpVec3Edge.set(mx + worldRadius, wy, mz).project(this.camera);
      const ur = Math.max(minUvR, Math.abs(eM.x * 0.5 + 0.5 - umx) * aspect);

      desiredLines.push({
        ref,
        ax: cA.x * 0.5 + 0.5,
        ay: cA.y * 0.5 + 0.5,
        bx: cB.x * 0.5 + 0.5,
        by: cB.y * 0.5 + 0.5,
        ur,
        s,
        fadeInRate,
        fadeOutRate,
      });
    };

    if (southPlayers.length > 0 && game.beams && game.beams.length > 0) {
      for (const bm of game.beams) {
        if (!bm || !bm.points || bm.points.length < 2) continue;
        const pts = bm.points;
        const wRad = clamp(2.25 + (bm.width || 18) * this.scale * 0.75, 2.35, 3.15);
        for (let pi = 0; pi < pts.length - 1; pi++) {
          const pA = pts[pi];
          const pB = pts[pi + 1];
          const dx = pB.x - pA.x;
          const dy = pB.y - pA.y;
          if (!isHorizontalAtSouth((pA.y + pB.y) * 0.5, dx, dy)) continue;
          const a3 = this.to3D(pA.x, pA.y, 0);
          const b3 = this.to3D(pB.x, pB.y, 0);
          if (southZ - Math.max(a3.z, b3.z) < 5.2) {
            pushLineCut(`${bm.ownerSlot || 0}_${pi}`, a3.x, a3.z, b3.x, b3.z, 0.82, wRad, 5.2, 2.5, 0.068, 26.0, 4.4);
          }
        }
      }
    }
    if (game.bombs && game.bombs.length > 0 && desired.length < maxSlots) {
      for (const b of game.bombs) {
        const b3 = this.to3D(b.x, b.y, 0);
        if (southZ - b3.z >= 5.3) continue;
        pushCut(b, 1, b3.x, b3.z, 0.55, 2.55, 5.3, 2.6, 0.062, 0.045, 13.0, 2.8);
      }
    }
    if (game.hazards && game.hazards.length > 0) {
      for (const hz of game.hazards) {
        if (!hz || hz.x === undefined || hz.y === undefined) continue;
        if (hz.kind === "beam") {
          const lenPx = hz.len || 640;
          const x2 = hz.x + Math.cos(hz.angle || 0) * lenPx;
          const y2 = hz.y + Math.sin(hz.angle || 0) * lenPx;
          const a3 = this.to3D(hz.x, hz.y, 0);
          const b3 = this.to3D(x2, y2, 0);
          if (southZ - Math.max(a3.z, b3.z) < 5.2) {
            const bwRad = clamp(2.1 + (hz.w || 22) * this.scale * 0.7, 2.2, 3.1);
            pushLineCut(hz, a3.x, a3.z, b3.x, b3.z, 0.78, bwRad, 5.2, 2.5, 0.062, 22.0, 4.0);
          }
          continue;
        }
        if (desired.length >= maxSlots) continue;
        const h3 = this.to3D(hz.x, hz.y, 0);
        if (southZ - h3.z >= 5.5) continue;
        const wRad = clamp(2.1 + (hz.r || 42) * this.scale * 0.9, 2.3, 4.1);
        pushCut(hz, 1, h3.x, h3.z, 0.4, wRad, 5.5, 2.7, 0.068, 0.055, 12.0, 2.8);
      }
    }

    // Сопоставление с треками для плавного появления и плавного затухания при потере видимости
    const frame = ++this._wallCutFrame;
    const tracks = this._wallCutTracks;
    const posK = 1 - Math.exp(-22 * dt);

    for (const d of desired) {
      let matched = null;
      if (d.ref) {
        for (let i = 0; i < tracks.length; i++) {
          const tr = tracks[i];
          if (tr.seenFrame !== frame && tr.ref === d.ref) {
            const jump = Math.hypot((d.ux - tr.ux) * aspect, d.uy - tr.uy);
            if (jump < 0.22) {
              matched = tr;
            } else {
              // При резком телепорте старый просвет плавно затухает на месте, а на новом месте открывается новый
              tr.ref = null;
            }
            break;
          }
        }
      }
      if (!matched) {
        let bestDist = 0.062;
        for (let i = 0; i < tracks.length; i++) {
          const tr = tracks[i];
          if (tr.seenFrame === frame || tr.ref) continue;
          const dist = Math.hypot((d.ux - tr.ux) * aspect, d.uy - tr.uy);
          if (dist < bestDist) {
            bestDist = dist;
            matched = tr;
          }
        }
      }

      if (matched) {
        matched.seenFrame = frame;
        matched.priority = d.priority;
        matched.ux += (d.ux - matched.ux) * posK;
        matched.uy += (d.uy - matched.uy) * posK;
        matched.ur += (d.ur - matched.ur) * posK;
        matched.targetS = d.s;
        matched.fadeInRate = d.fadeInRate;
        matched.fadeOutRate = d.fadeOutRate;
      } else if (tracks.length < maxSlots + 12) {
        tracks.push({
          ref: d.ref,
          priority: d.priority,
          ux: d.ux,
          uy: d.uy,
          ur: d.ur,
          curS: Math.min(d.s, 0.12),
          targetS: d.s,
          fadeInRate: d.fadeInRate,
          fadeOutRate: d.fadeOutRate,
          seenFrame: frame,
        });
      }
    }

    // Плавный переход видимости для всех треков (включая исчезающие объекты и ушедшие из зоны)
    for (let i = tracks.length - 1; i >= 0; i--) {
      const tr = tracks[i];
      if (tr.seenFrame !== frame) {
        tr.targetS = 0;
        tr.priority = Math.min(tr.priority, 1);
        // При затухании туман мягко стягивается обратно в стену
        tr.ur = Math.max(0.02, tr.ur * (1 - 0.22 * dt));
      }
      const rate = tr.targetS > tr.curS ? tr.fadeInRate : tr.fadeOutRate;
      const k = 1 - Math.exp(-rate * dt);
      tr.curS += (tr.targetS - tr.curS) * k;
      if (tr.targetS <= 0.001 && tr.curS <= 0.008) {
        tracks.splice(i, 1);
      }
    }

    tracks.sort((a, b) => (b.priority - a.priority) || (b.curS - a.curS));
    const count = Math.min(maxSlots, tracks.length);
    for (let i = 0; i < count; i++) {
      const tr = tracks[i];
      slots[i].set(tr.ux, tr.uy, tr.ur, tr.curS);
    }
    u.uCutCount.value = count;
    for (let i = count; i < maxSlots; i++) {
      slots[i].w = 0.0;
    }

    // Треки линейных просветов (лучи) с плавным появлением и затуханием
    const lineTracks = this._wallLineTracks;
    for (const dl of desiredLines) {
      let matched = null;
      if (dl.ref) {
        for (let i = 0; i < lineTracks.length; i++) {
          const lt = lineTracks[i];
          if (lt.seenFrame !== frame && lt.ref === dl.ref) {
            matched = lt;
            break;
          }
        }
      }
      if (matched) {
        matched.seenFrame = frame;
        matched.ax += (dl.ax - matched.ax) * posK;
        matched.ay += (dl.ay - matched.ay) * posK;
        matched.bx += (dl.bx - matched.bx) * posK;
        matched.by += (dl.by - matched.by) * posK;
        matched.ur += (dl.ur - matched.ur) * posK;
        matched.targetS = dl.s;
        matched.fadeInRate = dl.fadeInRate;
        matched.fadeOutRate = dl.fadeOutRate;
      } else if (lineTracks.length < maxLineSlots + 4) {
        lineTracks.push({
          ref: dl.ref,
          ax: dl.ax,
          ay: dl.ay,
          bx: dl.bx,
          by: dl.by,
          ur: dl.ur,
          curS: Math.min(dl.s, 0.35),
          targetS: dl.s,
          fadeInRate: dl.fadeInRate,
          fadeOutRate: dl.fadeOutRate,
          seenFrame: frame,
        });
      }
    }
    for (let i = lineTracks.length - 1; i >= 0; i--) {
      const lt = lineTracks[i];
      if (lt.seenFrame !== frame) {
        lt.targetS = 0;
        lt.ur = Math.max(0.02, lt.ur * (1 - 0.25 * dt));
      }
      const rate = lt.targetS > lt.curS ? lt.fadeInRate : lt.fadeOutRate;
      const k = 1 - Math.exp(-rate * dt);
      lt.curS += (lt.targetS - lt.curS) * k;
      if (lt.targetS <= 0.001 && lt.curS <= 0.008) {
        lineTracks.splice(i, 1);
      }
    }
    const lineCount = Math.min(maxLineSlots, lineTracks.length);
    for (let i = 0; i < lineCount; i++) {
      const lt = lineTracks[i];
      lineSlotsA[i].set(lt.ax, lt.ay, lt.bx, lt.by);
      lineSlotsB[i].set(lt.ur, lt.curS, 0, 0);
    }
    u.uLineCutCount.value = lineCount;
    for (let i = lineCount; i < maxLineSlots; i++) {
      lineSlotsB[i].y = 0.0;
    }
  }

  initAbyssFog() {
    const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
    const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
    const wallT = 1.4;
    const halfW = innerW / 2 + wallT;
    const halfH = innerH / 2 + wallT;

    this.abyssFogGroup = new THREE.Group();
    this.abyssFogMats = [];

    const vertShader = `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `;

    const fragShader = `
      precision highp float;
      uniform float uTime;
      uniform vec2 uRoomHalf;
      uniform vec3 uFogColor;
      uniform vec3 uFogDeep;
      uniform vec2 uDrift;
      uniform float uInnerPad;
      uniform float uRamp;
      uniform float uLayerAlpha;
      uniform float uDensity;
      uniform float uSeed;
      varying vec2 vWorldXZ;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += amp * vnoise(p);
          p = rot * p * 2.02 + vec2(13.7, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      float sdBox(vec2 p, vec2 b) {
        vec2 d = abs(p) - b;
        return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      }

      void main() {
        float dist = sdBox(vWorldXZ, uRoomHalf);
        if (dist < uInnerPad - 0.05) discard;

        // Плавное появление сразу за внешними стенами и растворение вдали
        float innerMask = smoothstep(uInnerPad, uInnerPad + uRamp, dist);
        float outerMask = smoothstep(32.0, 4.5, dist);

        // Мягкий вырез перед порогом южной двери, чтобы не перекрывать проём
        float southDoorCut = 1.0;
        if (vWorldXZ.y > uRoomHalf.y - 0.1) {
          float dx = abs(vWorldXZ.x);
          float dz = vWorldXZ.y - uRoomHalf.y;
          float doorZone = (1.0 - smoothstep(1.35, 2.35, dx)) * (1.0 - smoothstep(0.1, 1.45, dz));
          southDoorCut = 1.0 - doorZone * 0.72;
        }

        vec2 uv = vWorldXZ * 0.14 + vec2(uSeed * 3.7, uSeed * 2.1);
        vec2 warp = vec2(
          fbm(uv + uDrift * uTime * 0.65),
          fbm(uv * 1.15 - uDrift.yx * uTime * 0.55 + vec2(4.3, 1.9))
        );
        float clouds = fbm(uv * 1.15 + warp * 1.15 + uDrift * uTime);
        float wisps = smoothstep(0.24, 0.82, clouds);

        // Тёплый отблеск света комнаты у самых стен + глубокая дымка дальше
        float wallGlow = exp(-max(0.0, dist - uInnerPad) * 0.24);
        vec3 col = mix(uFogDeep, uFogColor, clamp(wisps * 0.85 + wallGlow * 0.35, 0.0, 1.0));

        float alpha = innerMask * outerMask * southDoorCut * (0.28 + 0.72 * wisps) * uLayerAlpha * uDensity;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
      }
    `;

    const fogGeo = new THREE.PlaneGeometry(120, 100);
    const layers = [
      { y: 0.08, pad: 0.02, ramp: 2.3, alpha: 0.72, drift: [0.048, -0.024], seed: 1.0, order: 1 },
      { y: 1.15, pad: 1.05, ramp: 3.9, alpha: 0.44, drift: [-0.036, 0.028], seed: 5.4, order: 2 },
    ];

    for (const l of layers) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uRoomHalf: { value: new THREE.Vector2(halfW, halfH) },
          uFogColor: { value: new THREE.Color("#7d5c50") },
          uFogDeep: { value: new THREE.Color("#3b2724") },
          uDrift: { value: new THREE.Vector2(l.drift[0], l.drift[1]) },
          uInnerPad: { value: l.pad },
          uRamp: { value: l.ramp },
          uLayerAlpha: { value: l.alpha },
          uDensity: { value: 1.0 },
          uSeed: { value: l.seed },
        },
        vertexShader: vertShader,
        fragmentShader: fragShader,
      });
      const mesh = new THREE.Mesh(fogGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, l.y, 0);
      mesh.renderOrder = l.order;
      mesh.frustumCulled = false;
      this.abyssFogGroup.add(mesh);
      this.abyssFogMats.push(mat);
    }

    this.scene.add(this.abyssFogGroup);
  }

  updateAbyssFog(timeSec, fogColorHex, fogDeepHex, density = 1.0) {
    if (this.abyssFogGroup) {
      this.abyssFogGroup.visible = !!gameSettings.gfxFog;
    }
    if (!gameSettings.gfxFog || !this.abyssFogMats || !this.abyssFogMats.length) return;
    for (let i = 0; i < this.abyssFogMats.length; i++) {
      const u = this.abyssFogMats[i].uniforms;
      u.uTime.value = timeSec;
      u.uFogColor.value.set(fogColorHex);
      u.uFogDeep.value.set(fogDeepHex);
      u.uDensity.value = density;
    }
  }

  initPostShader() {
    try {
      const w = Math.max(1, Math.floor(window.innerWidth * Math.min(window.devicePixelRatio || 1, 1.5)));
      const h = Math.max(1, Math.floor(window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.5)));
      this.rt = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      });
      this.postScene = new THREE.Scene();
      this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.postMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tDiffuse: { value: this.rt.texture },
          uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
          uTime: { value: 0 },
          uPlayerUv: { value: new THREE.Vector2(0.5, 0.5) },
          uBiomeTint: { value: new THREE.Color("#ffd099") },
          uShadowTint: { value: new THREE.Color("#160e20") },
          uLowHp: { value: 0 },
          uHitPulse: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: `
          precision highp float;
          uniform sampler2D tDiffuse;
          uniform vec2 uTexel;
          uniform float uTime;
          uniform vec2 uPlayerUv;
          uniform vec3 uBiomeTint;
          uniform vec3 uShadowTint;
          uniform float uLowHp;
          uniform float uHitPulse;
          varying vec2 vUv;

          float lumaOf(vec3 c) {
            return dot(c, vec3(0.299, 0.587, 0.114));
          }

          vec3 extractBright(vec3 c) {
            float l = lumaOf(c);
            return c * smoothstep(0.68, 1.08, l);
          }

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          void main() {
            vec2 toCenter = vUv - 0.5;
            vec2 abOff = toCenter * uHitPulse * 0.0032;
            vec3 base;
            base.r = texture2D(tDiffuse, clamp(vUv + abOff, 0.001, 0.999)).r;
            base.g = texture2D(tDiffuse, vUv).g;
            base.b = texture2D(tDiffuse, clamp(vUv - abOff, 0.001, 0.999)).b;

            // 1. Деликатная чернильная обводка контуров (убирает «пластмассовый» 3D-вид, стиль тёмного фэнтези)
            vec2 px = uTexel * 1.25;
            float lC = lumaOf(base);
            float lN = lumaOf(texture2D(tDiffuse, clamp(vUv + vec2(0.0, px.y), 0.001, 0.999)).rgb);
            float lS = lumaOf(texture2D(tDiffuse, clamp(vUv - vec2(0.0, px.y), 0.001, 0.999)).rgb);
            float lE = lumaOf(texture2D(tDiffuse, clamp(vUv + vec2(px.x, 0.0), 0.001, 0.999)).rgb);
            float lW = lumaOf(texture2D(tDiffuse, clamp(vUv - vec2(px.x, 0.0), 0.001, 0.999)).rgb);
            float edge = abs(lN - lS) + abs(lE - lW) + abs(4.0 * lC - (lN + lS + lE + lW)) * 0.35;
            float ink = smoothstep(0.11, 0.36, edge) * 0.22;

            // 2. Избирательный мягкий bloom только для огня, слёз, лучей и магии
            vec3 glow = vec3(0.0);
            vec2 t2 = uTexel * 2.5;
            vec2 t5 = uTexel * 5.6;
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( t2.x,  0.0), 0.001, 0.999)).rgb);
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-t2.x,  0.0), 0.001, 0.999)).rgb);
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( 0.0,  t2.y), 0.001, 0.999)).rgb);
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( 0.0, -t2.y), 0.001, 0.999)).rgb);
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( t5.x,  t5.y), 0.001, 0.999)).rgb) * 0.72;
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-t5.x,  t5.y), 0.001, 0.999)).rgb) * 0.72;
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( t5.x, -t5.y), 0.001, 0.999)).rgb) * 0.72;
            glow += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-t5.x, -t5.y), 0.001, 0.999)).rgb) * 0.72;
            glow *= 0.145;

            // 3. Живое мерцание факела героя + тёплый ореол + холодные глубокие тени (split-toning)
            float flicker = 0.95 + 0.05 * sin(uTime * 6.4) * cos(uTime * 10.9);
            float pDist = length((vUv - uPlayerUv) * vec2(1.48, 1.0));
            float torch = smoothstep(0.58, 0.0, pDist) * flicker;

            vec3 col = base * (1.0 - ink);
            col = mix(col, col * (vec3(0.86) + uBiomeTint * 0.28), torch * 0.42);
            col += base * uBiomeTint * (torch * 0.11);
            col += glow;

            // Глубокое тонирование теней оттенком подземелья (вместо серого мыла)
            float lum = lumaOf(col);
            float shadowMask = smoothstep(0.42, 0.04, lum);
            col = mix(col, col * 0.82 + uShadowTint * 0.34, shadowMask * 0.52);

            // Сбалансированный готический ACES-контраст (без выбеливания пола!)
            col = max(vec3(0.0), col);
            col = (col * (2.05 * col + 0.03)) / (col * (2.02 * col + 0.48) + 0.07);
            float lPost = lumaOf(col);
            col = mix(vec3(lPost), col, 1.14);

            // 4. Тончайшее органическое зерно камня
            float grain = (hash21(floor(vUv / uTexel) * 0.5 + fract(uTime * 0.25)) - 0.5) * 0.02;
            col += grain;

            // 5. Глубокая готическая виньетка подземелья + алый пульс при 1 HP
            float vig = smoothstep(0.94, 0.28, length(toCenter * vec2(1.16, 1.08)));
            col *= mix(0.58, 1.03, vig);
            if (uLowHp > 0.01) {
              float edge = smoothstep(0.30, 0.84, length(toCenter));
              float pulse = 0.52 + 0.48 * sin(uTime * 5.0);
              col += vec3(0.38, 0.025, 0.055) * edge * uLowHp * pulse;
            }

            gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          }
        `,
      });
      this.postQuad = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        this.postMat,
      );
      this.postScene.add(this.postQuad);
    } catch (e) {
      this.rt = null;
      this.postMat = null;
    }
  }

  applyGraphicsSettings() {
    const shOn = !!gameSettings.gfxShadows;
    const targetRes = gameSettings.gfxShadowRes === 512 ? 512 : 1024;
    const shChanged = this._appliedShadows !== shOn;
    const resChanged = this._appliedShadowRes !== targetRes;

    if (shChanged || resChanged) {
      this._appliedShadows = shOn;
      this._appliedShadowRes = targetRes;
      this.renderer.shadowMap.enabled = shOn;
      if (this.dirLight) {
        this.dirLight.castShadow = shOn;
        if (resChanged && this.dirLight.shadow) {
          this.dirLight.shadow.mapSize.set(targetRes, targetRes);
          if (this.dirLight.shadow.map) {
            this.dirLight.shadow.map.dispose();
            this.dirLight.shadow.map = null;
          }
        }
      }
      this.renderer.shadowMap.needsUpdate = true;
      if (shChanged && this.scene) {
        this.scene.traverse((obj) => {
          if (!obj || !obj.material) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (let i = 0; i < mats.length; i++) {
            if (mats[i]) mats[i].needsUpdate = true;
          }
        });
      }
    }

    if (this.abyssFogGroup) {
      this.abyssFogGroup.visible = !!gameSettings.gfxFog;
    }

    if (this._appliedScale !== gameSettings.gfxScale) {
      this._appliedScale = gameSettings.gfxScale;
      this.resize();
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isMob = typeof isMobileLayout === "function" ? isMobileLayout() : w <= 920;
    const maxDpr = isMob ? 1.25 : 1.5;
    const dpr2d = Math.min(window.devicePixelRatio || 1, maxDpr);
    const scaleMul = clamp((gameSettings.gfxScale || 100) / 100, 0.6, 1.0);
    const dpr3d = Math.max(0.55, dpr2d * scaleMul);
    const rKey = `${w}x${h}|${dpr2d.toFixed(3)}|${dpr3d.toFixed(3)}`;
    if (this._lastResizeKey === rKey && canvas.width === Math.max(1, Math.floor(w * dpr2d))) {
      return;
    }
    this._lastResizeKey = rKey;
    this.dpr = dpr2d;
    const aspect = w / Math.max(1, h);

    this.camZoom = aspect < 1.38 ? clamp(1.44 / aspect, 1, 2.55) : 1;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr3d);
    this.renderer.setSize(w, h, false);

    // 3D рендер-таргет масштабируется по настройке графики, а 2D-интерфейс всегда остаётся чётким
    const rw = Math.max(1, Math.floor(w * dpr3d));
    const rh = Math.max(1, Math.floor(h * dpr3d));
    if (this.rt) {
      this.rt.setSize(rw, rh);
      if (this.postMat && this.postMat.uniforms && this.postMat.uniforms.uTexel) {
        this.postMat.uniforms.uTexel.value.set(1 / rw, 1 / rh);
      }
    }
    const cw = Math.max(1, Math.floor(w * dpr2d));
    const ch = Math.max(1, Math.floor(h * dpr2d));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    ctx.setTransform(dpr2d, 0, 0, dpr2d, 0, 0);
  }

  to3D(x, y, h = 0) {
    return {
      x: (x - CANVAS_W / 2) * this.scale,
      y: h * this.scale,
      z: (y - CANVAS_H / 2) * this.scale,
    };
  }

  projectTo2D(x, y, h = 0) {
    const v = this._tmpVec3;
    v.set(
      (x - CANVAS_W / 2) * this.scale,
      h * this.scale,
      (y - CANVAS_H / 2) * this.scale,
    ).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  _hash2D(x, y, seed = 1) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  _shadeHex(hex, delta) {
    const h = (hex || "#666666").replace("#", "");
    const num = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16) || 0x666666;
    const r = clamp(((num >> 16) & 255) + delta, 0, 255);
    const g = clamp(((num >> 8) & 255) + delta, 0, 255);
    const b = clamp((num & 255) + delta, 0, 255);
    return `rgb(${r},${g},${b})`;
  }

  getFloorMat(colA, colB, roomType = "normal", tier = 0) {
    const key = `${colA}_${colB}_${roomType}_${tier}`;
    let mat = this.floorMatCache.get(key);
    if (!mat) {
      const tileSz = window.innerWidth <= 920 ? 96 : 128;
      const W = GRID_COLS * tileSz;
      const H = GRID_ROWS * tileSz;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = W;
      bc.height = H;
      const bg = bc.getContext("2d");

      // Тёмный каменный раствор между плитами
      g.fillStyle = this._shadeHex(colB, -42);
      g.fillRect(0, 0, W, H);
      bg.fillStyle = "#1a1a1a";
      bg.fillRect(0, 0, W, H);

      for (let r = 0; r < GRID_ROWS; r++) {
        for (let col = 0; col < GRID_COLS; col++) {
          const tx = col * tileSz;
          const ty = r * tileSz;
          const rnd = this._hash2D(col, r, tier * 17 + 3);
          const baseCol = (r + col) % 2 === 1 ? colB : colA;
          // Приглушаем базовый тон, чтобы камень был глубоким и не выглядел белым пластиком
          const toneShift = Math.round((rnd - 0.5) * 18) - 10;

          // Делим часть плит на неровную кладку (1 крупная плита или 2 состыкованных камня)
          const splitH = rnd > 0.72;
          const splitV = !splitH && rnd < 0.24;
          const subRects = splitH
            ? [
                [tx + 3, ty + 3, tileSz - 6, tileSz * 0.5 - 4],
                [tx + 3, ty + tileSz * 0.5 + 1, tileSz - 6, tileSz * 0.5 - 4],
              ]
            : splitV
              ? [
                  [tx + 3, ty + 3, tileSz * 0.5 - 4, tileSz - 6],
                  [tx + tileSz * 0.5 + 1, ty + 3, tileSz * 0.5 - 4, tileSz - 6],
                ]
              : [[tx + 3, ty + 3, tileSz - 6, tileSz - 6]];

          subRects.forEach(([rx, ry, rw, rh], si) => {
            const sShift = toneShift + (si ? -5 : 3);
            g.fillStyle = this._shadeHex(baseCol, sShift);
            g.fillRect(rx, ry, rw, rh);

            // Смягчённые потёртые края камня (без стерильных белых полос)
            g.fillStyle = "rgba(255,244,228,0.06)";
            g.fillRect(rx, ry, rw, 2);
            g.fillRect(rx, ry, 2, rh);
            g.fillStyle = "rgba(0,0,0,0.26)";
            g.fillRect(rx, ry + rh - 2.5, rw, 2.5);
            g.fillRect(rx + rw - 2.5, ry, 2.5, rh);

            // Рельеф плиты в bump-карте
            const bVal = clamp(150 + sShift * 2, 90, 210);
            bg.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
            bg.fillRect(rx, ry, rw, rh);
          });

          // Органические пятна сырости, сажи и выветривания камня
          for (let m = 0; m < 4; m++) {
            const mx0 = tx + 6 + this._hash2D(col * 11 + m, r * 13, 71) * (tileSz - 12);
            const my0 = ty + 6 + this._hash2D(col * 13, r * 11 + m, 79) * (tileSz - 12);
            const mr = 6 + this._hash2D(col + m, r + m, 83) * 14;
            const isDark = this._hash2D(m, col * 5 + r, 89) > 0.35;
            g.fillStyle = isDark ? "rgba(0,0,0,0.085)" : "rgba(255,240,220,0.045)";
            g.beginPath();
            g.arc(mx0, my0, mr, 0, Math.PI * 2);
            g.fill();
            bg.fillStyle = isDark ? "rgba(40,40,40,0.18)" : "rgba(210,210,210,0.15)";
            bg.beginPath();
            bg.arc(mx0, my0, mr * 0.7, 0, Math.PI * 2);
            bg.fill();
          }

          // Мягкая минеральная зернистость камня (без пиксельной крошки)
          const spScale = tileSz / 64;
          for (let s = 0; s < 24; s++) {
            const sx = tx + 5 * spScale + this._hash2D(col * 19 + s, r * 7, 11) * (tileSz - 10 * spScale);
            const sy = ty + 5 * spScale + this._hash2D(col * 7, r * 23 + s, 19) * (tileSz - 10 * spScale);
            const sr = (1.2 + this._hash2D(col + s, r + s, 29) * 2.6) * spScale;
            const bright = this._hash2D(s, col * 3 + r, 37) > 0.62;
            g.fillStyle = bright ? "rgba(255,245,230,0.045)" : "rgba(0,0,0,0.095)";
            g.beginPath();
            g.arc(sx, sy, sr, 0, Math.PI * 2);
            g.fill();
            bg.fillStyle = bright ? "rgba(220,220,220,0.18)" : "rgba(35,35,35,0.24)";
            bg.beginPath();
            bg.arc(sx, sy, sr, 0, Math.PI * 2);
            bg.fill();
          }

          // Процедурные трещины и сколы углов
          if (rnd > 0.56) {
            const cx0 = tx + 8 + this._hash2D(col, r, 41) * (tileSz - 16);
            const cy0 = ty + 8 + this._hash2D(col, r, 43) * (tileSz - 16);
            const cx1 = cx0 + (this._hash2D(col, r, 47) - 0.5) * 30;
            const cy1 = cy0 + (this._hash2D(col, r, 53) - 0.5) * 30;
            const cx2 = cx1 + (this._hash2D(col, r, 59) - 0.5) * 20;
            const cy2 = cy1 + (this._hash2D(col, r, 61) - 0.5) * 20;
            g.strokeStyle =
              tier === 5
                ? "rgba(255,115,30,0.36)"
                : tier === 4
                  ? "rgba(180,240,255,0.3)"
                  : "rgba(10,6,10,0.38)";
            g.lineWidth = 1.6;
            g.beginPath();
            g.moveTo(cx0, cy0);
            g.lineTo(cx1, cy1);
            g.lineTo(cx2, cy2);
            g.stroke();
            bg.strokeStyle = "#101010";
            bg.lineWidth = 2.4;
            bg.beginPath();
            bg.moveTo(cx0, cy0);
            bg.lineTo(cx1, cy1);
            bg.lineTo(cx2, cy2);
            bg.stroke();
          }

          // Биомные детали (мох в швах, иней, пепел, соборная резьба)
          if ((tier === 0 || tier === 2) && rnd < 0.3) {
            g.fillStyle = "rgba(74, 126, 62, 0.24)";
            g.beginPath();
            g.arc(tx + 5, ty + 5, 5 + rnd * 15, 0, Math.PI * 2);
            g.fill();
          } else if (tier === 1 && rnd < 0.3) {
            g.fillStyle = "rgba(18, 22, 28, 0.2)";
            g.beginPath();
            g.arc(tx + tileSz * 0.5, ty + tileSz * 0.5, 10 + rnd * 14, 0, Math.PI * 2);
            g.fill();
          } else if (tier === 4 && rnd < 0.38) {
            g.strokeStyle = "rgba(200, 245, 255, 0.2)";
            g.lineWidth = 1.2;
            g.beginPath();
            g.moveTo(tx + 8, ty + 8);
            g.lineTo(tx + 24, ty + 22);
            g.moveTo(tx + 18, ty + 10);
            g.lineTo(tx + 12, ty + 24);
            g.stroke();
          } else if (tier === 6) {
            g.strokeStyle = "rgba(245, 196, 81, 0.11)";
            g.lineWidth = 1;
            g.strokeRect(tx + 6, ty + 6, tileSz - 12, tileSz - 12);
          }
        }
      }

      // Уникальная резьба пола по типу комнаты (масштабируем под разрешение плитки)
      const rSc = tileSz / 64;
      g.save();
      g.scale(rSc, rSc);
      const mx = (W / rSc) / 2;
      const my = (H / rSc) / 2;
      if (roomType === "boss" || roomType === "final") {
        g.save();
        g.strokeStyle = roomType === "final" ? "rgba(199, 125, 255, 0.3)" : "rgba(220, 52, 66, 0.28)";
        g.lineWidth = 4;
        g.beginPath();
        g.arc(mx, my, 130, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 2;
        g.setLineDash([12, 8]);
        g.beginPath();
        g.arc(mx, my, 102, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          g.beginPath();
          g.moveTo(mx + Math.cos(a) * 102, my + Math.sin(a) * 102);
          g.lineTo(mx + Math.cos(a) * 130, my + Math.sin(a) * 130);
          g.stroke();
        }
        g.restore();
      } else if (roomType === "shop") {
        g.save();
        g.fillStyle = "rgba(116, 22, 38, 0.48)";
        g.fillRect(mx - 250, my - 76, 500, 162);
        g.strokeStyle = "rgba(245, 196, 81, 0.56)";
        g.lineWidth = 3;
        g.strokeRect(mx - 244, my - 70, 488, 150);
        g.strokeStyle = "rgba(245, 196, 81, 0.24)";
        g.lineWidth = 1.5;
        g.strokeRect(mx - 234, my - 60, 468, 130);
        g.restore();
      } else if (roomType === "treasure") {
        g.save();
        g.strokeStyle = "rgba(255, 209, 102, 0.34)";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(mx, my, 82, 0, Math.PI * 2);
        g.stroke();
        for (let k = 0; k < 12; k++) {
          const a = (k * Math.PI) / 6;
          g.beginPath();
          g.moveTo(mx + Math.cos(a) * 48, my + Math.sin(a) * 48);
          g.lineTo(mx + Math.cos(a) * 82, my + Math.sin(a) * 82);
          g.stroke();
        }
        g.restore();
      } else if (roomType === "altar") {
        // Алтарь: готическая роза компаса (двойной круг + два перекрещённых ромба / октограмма)
        g.save();
        g.strokeStyle = "rgba(255, 138, 76, 0.34)";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(mx, my, 98, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(mx, my, 62, 0, Math.PI * 2);
        g.stroke();
        // Два квадрата под углом 45° (8-гранный медальон)
        for (const rot of [0, Math.PI / 4]) {
          g.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = rot + (k * Math.PI) / 2;
            const px = mx + Math.cos(a) * 86;
            const py = my + Math.sin(a) * 86;
            k === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
          }
          g.closePath();
          g.stroke();
        }
        // 4 кардинальных указателя
        g.lineWidth = 2.2;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          g.beginPath();
          g.moveTo(mx + Math.cos(a) * 62, my + Math.sin(a) * 62);
          g.lineTo(mx + Math.cos(a) * 112, my + Math.sin(a) * 112);
          g.stroke();
        }
        g.restore();
      } else if (roomType === "crypt") {
        // Склеп Элиты: резной каменный восьмиугольный щит с диагональными клинками
        g.save();
        g.strokeStyle = "rgba(196, 69, 178, 0.34)";
        g.lineWidth = 3;
        for (const rad of [100, 74]) {
          g.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = Math.PI / 8 + (k * Math.PI) / 4;
            const px = mx + Math.cos(a) * rad;
            const py = my + Math.sin(a) * rad;
            k === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
          }
          g.closePath();
          g.stroke();
          g.lineWidth = 1.8;
        }
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2;
          g.beginPath();
          g.moveTo(mx + Math.cos(a) * 26, my + Math.sin(a) * 26);
          g.lineTo(mx + Math.cos(a) * 92, my + Math.sin(a) * 92);
          g.stroke();
        }
        g.restore();
      } else if (roomType === "secret") {
        // Секретная комната: концентрический узор лабиринта с ромбом-ключом в центре
        g.save();
        g.strokeStyle = "rgba(199, 125, 255, 0.36)";
        g.lineWidth = 2.8;
        for (let ring = 0; ring < 3; ring++) {
          const r = 42 + ring * 26;
          const gapStart = ring * 1.1;
          g.beginPath();
          g.arc(mx, my, r, gapStart, gapStart + Math.PI * 1.55);
          g.stroke();
        }
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(mx, my - 26);
        g.lineTo(mx + 26, my);
        g.lineTo(mx, my + 26);
        g.lineTo(mx - 26, my);
        g.closePath();
        g.stroke();
        g.restore();
      }

      g.restore();

      // Глубокое впечённое затенение (Ambient Occlusion) вдоль всех 4 стен и углов
      const aoTop = g.createLinearGradient(0, 0, 0, 72);
      aoTop.addColorStop(0, "rgba(0,0,0,0.56)");
      aoTop.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = aoTop;
      g.fillRect(0, 0, W, 72);

      const aoBot = g.createLinearGradient(0, H, 0, H - 72);
      aoBot.addColorStop(0, "rgba(0,0,0,0.54)");
      aoBot.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = aoBot;
      g.fillRect(0, H - 72, W, 72);

      const aoL = g.createLinearGradient(0, 0, 72, 0);
      aoL.addColorStop(0, "rgba(0,0,0,0.54)");
      aoL.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = aoL;
      g.fillRect(0, 0, 72, H);

      const aoR = g.createLinearGradient(W, 0, W - 72, 0);
      aoR.addColorStop(0, "rgba(0,0,0,0.54)");
      aoR.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = aoR;
      g.fillRect(W - 72, 0, 72, H);

      const tex = this._prepTex(c, false);
      const bump = this._prepTex(bc, false);

      mat = new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: 0.14,
        roughness: tier === 4 ? 0.56 : 0.94,
        metalness: tier === 4 ? 0.12 : 0.02,
      });
      this.floorMatCache.set(key, mat);
    }
    return mat;
  }

  // Кэшированный BoxGeometry с мировыми 1:1 UV на всех 6 гранях (гарантированно 0 растяжений текстур!)
  getTiledBoxGeo(sx, sy, sz, tileU = 1.6, tileV = 1.6) {
    const k = `${Math.round(sx * 100)}_${Math.round(sy * 100)}_${Math.round(sz * 100)}_${Math.round(tileU * 100)}_${Math.round(tileV * 100)}`;
    let geo = this.boxGeoCache.get(k);
    if (!geo) {
      geo = new THREE.BoxGeometry(sx, sy, sz);
      const uv = geo.attributes.uv;
      const faceDims = [
        [sz, sy], // +X
        [sz, sy], // -X
        [sx, sz], // +Y
        [sx, sz], // -Y
        [sx, sy], // +Z
        [sx, sy], // -Z
      ];
      for (let f = 0; f < 6; f++) {
        const [fw, fh] = faceDims[f];
        const su = fw / Math.max(0.05, tileU);
        const sv = fh / Math.max(0.05, tileV);
        for (let v = 0; v < 4; v++) {
          const idx = f * 4 + v;
          uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
        }
      }
      uv.needsUpdate = true;
      this.boxGeoCache.set(k, geo);
    }
    return geo;
  }

  addTiledBox(parent, mat, sx, sy, sz, px, py, pz, tileU = 1.6, tileV = 1.6, cast = false, receive = false) {
    const geo = this.getTiledBoxGeo(sx, sy, sz, tileU, tileV);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  getWallMat(wallCol, wallDark) {
    const key = `w_${wallCol}_${wallDark}`;
    let mat = this.wallMatCache.get(key);
    if (!mat) {
      const W = 512;
      const H = 256;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = W;
      bc.height = H;
      const bg = bc.getContext("2d");

      g.fillStyle = wallDark || this._shadeHex(wallCol, -36);
      g.fillRect(0, 0, W, H);
      bg.fillStyle = "#141414";
      bg.fillRect(0, 0, W, H);

      const rows = 4;
      const cols = 4;
      const bh = H / rows;
      const bw = W / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const x = col * bw + offset;
          const y = r * bh;
          const rnd = this._hash2D(((col % cols) + cols) % cols + 10, r + 5, 73);
          const delta = Math.round((rnd - 0.5) * 22) - 6;
          g.fillStyle = this._shadeHex(wallCol, delta);
          g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
          g.fillStyle = "rgba(255,244,228,0.07)";
          g.fillRect(x + 2, y + 2, bw - 4, 2);
          g.fillStyle = "rgba(0,0,0,0.28)";
          g.fillRect(x + 2, y + bh - 4, bw - 4, 2);

          for (let s = 0; s < 10; s++) {
            const sx = x + 4 + this._hash2D(col * 7 + s, r * 11, 131) * (bw - 8);
            const sy = y + 4 + this._hash2D(col * 11, r * 7 + s, 137) * (bh - 8);
            g.fillStyle = s % 2 ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.06)";
            g.fillRect(sx, sy, 2, 2);
          }

          const bv = clamp(160 + delta * 2, 95, 215);
          bg.fillStyle = `rgb(${bv},${bv},${bv})`;
          bg.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        }
      }

      const tex = this._prepTex(c, true);
      const bump = this._prepTex(bc, true);

      mat = new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: 0.16,
        roughness: 0.94,
        metalness: 0.03,
      });
      this.wallMatCache.set(key, mat);
    }
    return mat;
  }

  // Бесшовная квадратная кладка каменных плит для карнизов и угловых пилястр (без растяжений!)
  getCapMat(wallDark, wallCol) {
    const key = `cap_${wallDark}_${wallCol}`;
    let mat = this.wallMatCache.get(key);
    if (!mat) {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = S;
      bc.height = S;
      const bg = bc.getContext("2d");

      const base = wallDark || this._shadeHex(wallCol, -28);
      g.fillStyle = this._shadeHex(base, -26);
      g.fillRect(0, 0, S, S);
      bg.fillStyle = "#1c1c1c";
      bg.fillRect(0, 0, S, S);

      const half = S / 2;
      for (let r = 0; r < 2; r++) {
        for (let col = 0; col < 2; col++) {
          const x = col * half;
          const y = r * half;
          const rnd = this._hash2D(col + 3, r + 7, 173);
          const d = Math.round((rnd - 0.5) * 16);
          g.fillStyle = this._shadeHex(base, d);
          g.fillRect(x + 2, y + 2, half - 4, half - 4);
          g.fillStyle = "rgba(255,244,225,0.07)";
          g.fillRect(x + 2, y + 2, half - 4, 2);
          g.fillRect(x + 2, y + 2, 2, half - 4);
          g.fillStyle = "rgba(0,0,0,0.3)";
          g.fillRect(x + 2, y + half - 4, half - 4, 2);
          g.fillRect(x + half - 4, y + 2, 2, half - 4);

          for (let k = 0; k < 18; k++) {
            const px = x + 4 + this._hash2D(col * 19 + k, r * 11, 179) * (half - 8);
            const py = y + 4 + this._hash2D(col * 11, r * 17 + k, 181) * (half - 8);
            g.fillStyle = k % 3 ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.06)";
            g.fillRect(px, py, 2.2, 2.2);
          }
          const bv = clamp(150 + d * 2, 95, 205);
          bg.fillStyle = `rgb(${bv},${bv},${bv})`;
          bg.fillRect(x + 2, y + 2, half - 4, half - 4);
        }
      }

      const tex = this._prepTex(c, true);
      const bump = this._prepTex(bc, true);

      mat = new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: 0.15,
        roughness: 0.92,
        metalness: 0.04,
      });
      this.wallMatCache.set(key, mat);
    }
    return mat;
  }

  // Изотропная резная каменная/дубовая фактура дверной рамы (без полос и растяжений!)
  getDoorFrameMat(frameCol) {
    const key = `dframe_${frameCol}`;
    let mat = this.propMatCache.get(key);
    if (!mat) {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");
      const bc = document.createElement("canvas");
      bc.width = S;
      bc.height = S;
      const bg = bc.getContext("2d");

      g.fillStyle = this._shadeHex(frameCol, -12);
      g.fillRect(0, 0, S, S);
      bg.fillStyle = "#888888";
      bg.fillRect(0, 0, S, S);

      // Изотропные сколы, потёртости и каменное/древесное зерно
      for (let i = 0; i < 60; i++) {
        const x = this._hash2D(i, 3, 251) * S;
        const y = this._hash2D(i, 7, 257) * S;
        const r = 4 + this._hash2D(i, 11, 263) * 12;
        const d = Math.round((this._hash2D(i, 13, 269) - 0.5) * 26) - 6;
        g.fillStyle = this._shadeHex(frameCol, d);
        g.globalAlpha = 0.45;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        bg.fillStyle = `rgb(${128 + d * 2},${128 + d * 2},${128 + d * 2})`;
        bg.globalAlpha = 0.4;
        bg.beginPath();
        bg.arc(x, y, r * 0.85, 0, Math.PI * 2);
        bg.fill();
      }
      g.globalAlpha = 1;
      bg.globalAlpha = 1;

      for (let i = 0; i < 240; i++) {
        const x = this._hash2D(i, 17, 271) * S;
        const y = this._hash2D(i, 19, 277) * S;
        const sz = 1 + this._hash2D(i, 23, 281) * 2.2;
        const dark = this._hash2D(i, 29, 283) > 0.48;
        g.fillStyle = dark ? "rgba(0,0,0,0.14)" : "rgba(255,244,225,0.08)";
        g.fillRect(x, y, sz, sz);
        bg.fillStyle = dark ? "rgba(35,35,35,0.35)" : "rgba(220,220,220,0.28)";
        bg.fillRect(x, y, sz, sz);
      }

      const tex = this._prepTex(c, true);
      const bump = this._prepTex(bc, true);

      mat = new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: 0.12,
        roughness: 0.86,
        metalness: 0.1,
      });
      this.propMatCache.set(key, mat);
    }
    return mat;
  }

  getRockMat(rockCol) {
    const key = `rock_v2_${rockCol}`;
    let mat = this.propMatCache.get(key);
    if (!mat) {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");
      const bc = document.createElement("canvas");
      bc.width = S;
      bc.height = S;
      const bg = bc.getContext("2d");

      g.fillStyle = this._shadeHex(rockCol, -6);
      g.fillRect(0, 0, S, S);
      bg.fillStyle = "#909090";
      bg.fillRect(0, 0, S, S);

      // Тёсаные каменные блоки со сколами и фасками
      for (let row = 0; row < 4; row++) {
        const y0 = row * 64;
        const off = (row % 2) * 38;
        for (let col = -1; col < 3; col++) {
          const x0 = col * 128 + off;
          const shift = Math.round((this._hash2D(col + 5, row + 2, 191) - 0.5) * 16) - 4;
          g.fillStyle = this._shadeHex(rockCol, shift);
          g.fillRect(x0 + 2, y0 + 2, 124, 60);
          g.fillStyle = "rgba(255,244,228,0.08)";
          g.fillRect(x0 + 2, y0 + 2, 124, 3);
          g.fillRect(x0 + 2, y0 + 2, 3, 60);
          g.fillStyle = "rgba(0,0,0,0.28)";
          g.fillRect(x0 + 2, y0 + 59, 124, 3);
          g.fillRect(x0 + 123, y0 + 2, 3, 60);

          const bv = clamp(152 + shift * 2, 105, 200);
          bg.fillStyle = `rgb(${bv},${bv},${bv})`;
          bg.fillRect(x0 + 2, y0 + 2, 124, 60);
          bg.fillStyle = "#262626";
          bg.fillRect(x0, y0, 128, 2.5);
          bg.fillRect(x0, y0, 2.5, 64);
        }
      }

      // Мелкое минеральное зерно гранита
      for (let i = 0; i < 240; i++) {
        const px = this._hash2D(i, 1, 291) * S;
        const py = this._hash2D(i, 2, 291) * S;
        const r = 1.2 + this._hash2D(i, 3, 291) * 3.2;
        const light = this._hash2D(i, 5, 291) > 0.55;
        g.fillStyle = light ? "rgba(255,246,232,0.065)" : "rgba(0,0,0,0.095)";
        g.beginPath();
        g.arc(px, py, r, 0, Math.PI * 2);
        g.fill();
        bg.fillStyle = light ? "rgba(210,210,210,0.22)" : "rgba(50,50,50,0.26)";
        bg.beginPath();
        bg.arc(px, py, r, 0, Math.PI * 2);
        bg.fill();
      }

      // Тонкие естественные микротрещины
      const cracks = [
        [[24, 18], [46, 36], [58, 56], [76, 62]],
        [[182, 92], [164, 118], [174, 146], [156, 168]],
        [[68, 196], [98, 210], [116, 232]],
      ];
      g.lineCap = "round";
      g.lineJoin = "round";
      bg.lineCap = "round";
      bg.lineJoin = "round";
      for (const pts of cracks) {
        g.strokeStyle = "rgba(12, 8, 10, 0.36)";
        g.lineWidth = 1.4;
        g.beginPath();
        pts.forEach(([x, y], idx) => (idx === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
        g.stroke();

        g.strokeStyle = "rgba(255, 244, 228, 0.08)";
        g.lineWidth = 1;
        g.beginPath();
        pts.forEach(([x, y], idx) => (idx === 0 ? g.moveTo(x + 1.2, y + 1.2) : g.lineTo(x + 1.2, y + 1.2)));
        g.stroke();

        bg.strokeStyle = "#202020";
        bg.lineWidth = 2.0;
        bg.beginPath();
        pts.forEach(([x, y], idx) => (idx === 0 ? bg.moveTo(x, y) : bg.lineTo(x, y)));
        bg.stroke();
      }

      g.strokeStyle = "rgba(0,0,0,0.22)";
      g.lineWidth = 6;
      g.strokeRect(3, 3, S - 6, S - 6);

      const tex = this._prepTex(c, true);
      const bump = this._prepTex(bc, true);
      mat = new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bump,
        bumpScale: 0.14,
        roughness: 0.92,
        metalness: 0.05,
      });
      this.propMatCache.set(key, mat);
    }
    return mat;
  }

  // Детализированные 512px материалы для круглого подиума в меню (без растяжений и пикселей)
  getDaisMaterials() {
    const key = "menu_dais_mats_v1";
    let cached = this.propMatCache.get(key);
    if (cached) return cached;

    const makeRadialTop = (baseHex, accentGold, ringCount) => {
      const S = 512;
      const cx = S / 2;
      const cy = S / 2;
      const R = S * 0.49;
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = S;
      bc.height = S;
      const bg = bc.getContext("2d");

      g.fillStyle = this._shadeHex(baseHex, -12);
      g.fillRect(0, 0, S, S);
      bg.fillStyle = "#888888";
      bg.fillRect(0, 0, S, S);

      // Радиальная резная каменная кладка из 16 секторов
      const segs = 16;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const shift = Math.round((this._hash2D(i, ringCount, 521) - 0.5) * 14);
        g.fillStyle = this._shadeHex(baseHex, shift);
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, R, a0, a1);
        g.closePath();
        g.fill();

        const bv = clamp(148 + shift * 2, 100, 195);
        bg.fillStyle = `rgb(${bv},${bv},${bv})`;
        bg.beginPath();
        bg.moveTo(cx, cy);
        bg.arc(cx, cy, R, a0, a1);
        bg.closePath();
        bg.fill();
      }

      // Мягкое выветривание камня
      for (let i = 0; i < 90; i++) {
        const x = this._hash2D(i, 11, 541) * S;
        const y = this._hash2D(i, 17, 547) * S;
        const rad = 14 + this._hash2D(i, 23, 557) * 38;
        const dark = this._hash2D(i, 29, 563) > 0.45;
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        grd.addColorStop(0, dark ? "rgba(0,0,0,0.08)" : "rgba(255,244,225,0.05)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.fill();
      }

      // Тонкие швы между каменными сегментами
      g.strokeStyle = "rgba(10, 8, 12, 0.55)";
      g.lineWidth = 3;
      bg.strokeStyle = "#181818";
      bg.lineWidth = 4;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const rStart = accentGold ? R * 0.34 : R * 0.62;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * rStart, cy + Math.sin(a) * rStart);
        g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        g.stroke();

        bg.beginPath();
        bg.moveTo(cx + Math.cos(a) * rStart, cy + Math.sin(a) * rStart);
        bg.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        bg.stroke();
      }

      // Концентрические резные кольца и фаска по краю
      g.strokeStyle = "rgba(255, 240, 215, 0.14)";
      g.lineWidth = 5;
      g.beginPath();
      g.arc(cx, cy, R - 4, 0, Math.PI * 2);
      g.stroke();

      g.strokeStyle = "rgba(0, 0, 0, 0.45)";
      g.lineWidth = 4;
      g.beginPath();
      g.arc(cx, cy, R * (accentGold ? 0.84 : 0.72), 0, Math.PI * 2);
      g.stroke();

      if (accentGold) {
        // Центральный каменный медальон + золотая инкрустация без алиасинга
        g.fillStyle = this._shadeHex(baseHex, -8);
        g.beginPath();
        g.arc(cx, cy, R * 0.34, 0, Math.PI * 2);
        g.fill();

        g.strokeStyle = "rgba(217, 168, 78, 0.65)";
        g.lineWidth = 5;
        g.beginPath();
        g.arc(cx, cy, R * 0.89, 0, Math.PI * 2);
        g.stroke();

        g.strokeStyle = "rgba(217, 168, 78, 0.35)";
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(cx, cy, R * 0.34, 0, Math.PI * 2);
        g.stroke();
      }

      return new THREE.MeshStandardMaterial({
        map: this._prepTex(c, false),
        bumpMap: this._prepTex(bc, false),
        bumpScale: 0.1,
        roughness: 0.88,
        metalness: 0.06,
      });
    };

    const makeRimSide = (baseHex) => {
      const W = 512;
      const H = 128;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");

      const bc = document.createElement("canvas");
      bc.width = W;
      bc.height = H;
      const bg = bc.getContext("2d");

      g.fillStyle = this._shadeHex(baseHex, -22);
      g.fillRect(0, 0, W, H);
      bg.fillStyle = "#222222";
      bg.fillRect(0, 0, W, H);

      const blocks = 8;
      const bw = W / blocks;
      for (let i = 0; i < blocks; i++) {
        const shift = Math.round((this._hash2D(i, 4, 601) - 0.5) * 16);
        g.fillStyle = this._shadeHex(baseHex, shift);
        g.fillRect(i * bw + 3, 6, bw - 6, H - 12);
        g.fillStyle = "rgba(255,244,225,0.1)";
        g.fillRect(i * bw + 3, 6, bw - 6, 6);
        g.fillStyle = "rgba(0,0,0,0.34)";
        g.fillRect(i * bw + 3, H - 12, bw - 6, 6);

        const bv = clamp(150 + shift * 2, 100, 200);
        bg.fillStyle = `rgb(${bv},${bv},${bv})`;
        bg.fillRect(i * bw + 3, 6, bw - 6, H - 12);
      }

      return new THREE.MeshStandardMaterial({
        map: this._prepTex(c, true, 2, 1),
        bumpMap: this._prepTex(bc, true, 2, 1),
        bumpScale: 0.12,
        roughness: 0.9,
        metalness: 0.05,
      });
    };

    const outerSide = makeRimSide("#3b3033");
    const outerTop = makeRadialTop("#43373b", false, 1);
    const innerSide = makeRimSide("#4d3f43");
    const innerTop = makeRadialTop("#54464a", true, 2);
    const bottomMat = this.getMat("#1b1518", { hero: true, rough: 0.95 });

    cached = {
      outer: [outerSide, outerTop, bottomMat],
      inner: [innerSide, innerTop, bottomMat],
    };
    this.propMatCache.set(key, cached);
    return cached;
  }

  // Детализированная бочка с порохом/динамитом: отдельные 256px текстуры стенок и верхней крышки
  getBarrelMat(damaged = false) {
    const key = damaged ? "barrel_dmg_v2" : "barrel_ok_v2";
    let mats = this.propMatCache.get(key);
    if (!mats) {
      const S = 256;
      const base = damaged ? "#b82420" : "#7c241b";

      // 1. Боковая поверхность бочки (доски + древесные волокна + клёпаный пояс + знак огня)
      const cSide = document.createElement("canvas");
      cSide.width = S;
      cSide.height = S;
      const gs = cSide.getContext("2d");

      const bcSide = document.createElement("canvas");
      bcSide.width = S;
      bcSide.height = S;
      const bgs = bcSide.getContext("2d");

      gs.fillStyle = this._shadeHex(base, -26);
      gs.fillRect(0, 0, S, S);
      bgs.fillStyle = "#181818";
      bgs.fillRect(0, 0, S, S);

      const planks = 10;
      const pw = S / planks;
      for (let i = 0; i < planks; i++) {
        const shift = Math.round((this._hash2D(i, 3, 701) - 0.5) * 18);
        const x0 = i * pw;
        const pGrad = gs.createLinearGradient(x0, 0, x0 + pw, 0);
        pGrad.addColorStop(0, this._shadeHex(base, shift - 16));
        pGrad.addColorStop(0.25, this._shadeHex(base, shift + 8));
        pGrad.addColorStop(0.75, this._shadeHex(base, shift + 2));
        pGrad.addColorStop(1, this._shadeHex(base, shift - 18));
        gs.fillStyle = pGrad;
        gs.fillRect(x0 + 1.5, 0, pw - 3, S);

        // Мягкие волокна дерева
        gs.strokeStyle = "rgba(0,0,0,0.12)";
        gs.lineWidth = 1.2;
        for (let f = 0; f < 3; f++) {
          const fx = x0 + 4 + ((f + 0.5) / 3) * (pw - 8);
          gs.beginPath();
          gs.moveTo(fx, 0);
          gs.lineTo(fx + (this._hash2D(i, f, 709) - 0.5) * 3, S);
          gs.stroke();
        }

        // Шов между досками
        gs.fillStyle = damaged ? "rgba(255,140,35,0.6)" : "rgba(12,6,8,0.68)";
        gs.fillRect(x0, 0, 2.2, S);

        bgs.fillStyle = `rgb(${150 + shift * 2},${150 + shift * 2},${150 + shift * 2})`;
        bgs.fillRect(x0 + 2, 0, pw - 4, S);
      }

      // Тонкая жёлто-янтарная полоса опасности по центру бочки
      gs.fillStyle = damaged ? "rgba(255, 224, 102, 0.55)" : "rgba(235, 168, 62, 0.34)";
      gs.fillRect(0, S * 0.455, S, S * 0.09);
      gs.fillStyle = "rgba(18, 10, 12, 0.38)";
      gs.fillRect(0, S * 0.445, S, 3);
      gs.fillRect(0, S * 0.545, S, 3);

      // Затемнение у верхнего и нижнего ободов
      const rimTop = gs.createLinearGradient(0, 0, 0, 32);
      rimTop.addColorStop(0, "rgba(0,0,0,0.42)");
      rimTop.addColorStop(1, "rgba(0,0,0,0)");
      gs.fillStyle = rimTop;
      gs.fillRect(0, 0, S, 32);

      const rimBot = gs.createLinearGradient(0, S, 0, S - 32);
      rimBot.addColorStop(0, "rgba(0,0,0,0.48)");
      rimBot.addColorStop(1, "rgba(0,0,0,0)");
      gs.fillStyle = rimBot;
      gs.fillRect(0, S - 32, S, 32);

      // 2. Верхняя крышка бочки (круглая утопленная крышка, доски, железный обод с заклёпками, отверстие фитиля)
      const cTop = document.createElement("canvas");
      cTop.width = S;
      cTop.height = S;
      const gt = cTop.getContext("2d");

      const bcTop = document.createElement("canvas");
      bcTop.width = S;
      bcTop.height = S;
      const bgt = bcTop.getContext("2d");

      const cx = S / 2;
      const cy = S / 2;
      const R = S * 0.495;

      // Внешний кованый обод крышки
      gt.fillStyle = "#2b2e3b";
      gt.fillRect(0, 0, S, S);
      bgt.fillStyle = "#c8c8c8";
      bgt.fillRect(0, 0, S, S);

      // Внутренняя утопленная деревянная крышка
      const innerR = R * 0.84;
      gt.save();
      gt.beginPath();
      gt.arc(cx, cy, innerR, 0, Math.PI * 2);
      gt.clip();

      const topPlanks = 6;
      const tph = (innerR * 2) / topPlanks;
      for (let i = 0; i < topPlanks; i++) {
        const y0 = cy - innerR + i * tph;
        const shift = Math.round((this._hash2D(i, 7, 733) - 0.5) * 18) - 8;
        gt.fillStyle = this._shadeHex(base, shift);
        gt.fillRect(cx - innerR, y0, innerR * 2, tph - 1.5);
        gt.fillStyle = "rgba(10, 6, 8, 0.55)";
        gt.fillRect(cx - innerR, y0 + tph - 2, innerR * 2, 2.2);

        // Лёгкая текстура волокон вдоль доски крышки
        gt.strokeStyle = "rgba(0,0,0,0.12)";
        gt.lineWidth = 1.2;
        for (let f = 0; f < 3; f++) {
          const fy = y0 + 5 + f * (tph / 3.4);
          gt.beginPath();
          gt.moveTo(cx - innerR, fy);
          gt.lineTo(cx + innerR, fy + (this._hash2D(i, f, 739) - 0.5) * 3);
          gt.stroke();
        }

        bgt.fillStyle = `rgb(${128 + shift * 2},${128 + shift * 2},${128 + shift * 2})`;
        bgt.fillRect(cx - innerR, y0, innerR * 2, tph - 2);
        bgt.fillStyle = "#181818";
        bgt.fillRect(cx - innerR, y0 + tph - 2.2, innerR * 2, 2.5);
      }

      // Тень от выступающего борта бочки внутри крышки
      const innerAo = gt.createRadialGradient(cx, cy, innerR * 0.58, cx, cy, innerR);
      innerAo.addColorStop(0, "rgba(0,0,0,0)");
      innerAo.addColorStop(0.82, "rgba(0,0,0,0.22)");
      innerAo.addColorStop(1, "rgba(0,0,0,0.62)");
      gt.fillStyle = innerAo;
      gt.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);
      gt.restore();

      // Металлический обод, фаска и 12 заклёпок
      gt.strokeStyle = "#484e61";
      gt.lineWidth = 5;
      gt.beginPath();
      gt.arc(cx, cy, R * 0.92, 0, Math.PI * 2);
      gt.stroke();

      gt.strokeStyle = "#12131a";
      gt.lineWidth = 3;
      gt.beginPath();
      gt.arc(cx, cy, innerR, 0, Math.PI * 2);
      gt.stroke();

      bgt.strokeStyle = "#e8e8e8";
      bgt.lineWidth = 16;
      bgt.beginPath();
      bgt.arc(cx, cy, R * 0.92, 0, Math.PI * 2);
      bgt.stroke();

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const rx = cx + Math.cos(a) * R * 0.91;
        const ry = cy + Math.sin(a) * R * 0.91;
        gt.fillStyle = "#8a92a6";
        gt.beginPath();
        gt.arc(rx, ry, 3.2, 0, Math.PI * 2);
        gt.fill();
        bgt.fillStyle = "#ffffff";
        bgt.beginPath();
        bgt.arc(rx, ry, 3.8, 0, Math.PI * 2);
        bgt.fill();
      }

      // Центральная железная пробка / гнездо фитиля с мягким жарким отблеском
      gt.fillStyle = "#222530";
      gt.beginPath();
      gt.arc(cx, cy, 24, 0, Math.PI * 2);
      gt.fill();
      gt.strokeStyle = "#7a8296";
      gt.lineWidth = 3;
      gt.stroke();

      gt.fillStyle = damaged ? "#ff9f1c" : "#4a2018";
      gt.beginPath();
      gt.arc(cx, cy, 12, 0, Math.PI * 2);
      gt.fill();

      const sideMat = new THREE.MeshStandardMaterial({
        map: this._prepTex(cSide, true),
        bumpMap: this._prepTex(bcSide, true),
        bumpScale: 0.14,
        emissive: damaged ? "#ff7b00" : "#3a0914",
        emissiveIntensity: damaged ? 0.85 : 0.15,
        roughness: 0.84,
        metalness: 0.08,
      });
      const topMat = new THREE.MeshStandardMaterial({
        map: this._prepTex(cTop, false),
        bumpMap: this._prepTex(bcTop, false),
        bumpScale: 0.14,
        emissive: damaged ? "#ff7b00" : "#2a0810",
        emissiveIntensity: damaged ? 0.65 : 0.1,
        roughness: 0.8,
        metalness: 0.16,
      });
      const botMat = this.getMat("#261212", { hero: true, rough: 0.95 });

      mats = [sideMat, topMat, botMat];
      this.propMatCache.set(key, mats);
    }
    return mats;
  }

  getMat(color, opts = {}) {
    // Квантуем opacity до шага 0.1, чтобы кэш материалов никогда не разрастался в утечку GPU-памяти
    const op =
      opts.opacity === undefined
        ? 1
        : Math.round(clamp(opts.opacity, 0.1, 1) * 10) / 10;
    const side = opts.side || THREE.FrontSide;
    const clip = !!(opts.clipArena || this._clipArenaActive);
    const pitMask = !!(opts.maskPits || this._pitMaskActive);
    const clipPlanes = clip ? this.arenaClipPlanes : null;
    if (opts.unlit) {
      const key = `u_${color}_${op}_${side}_${clip ? 1 : 0}_${pitMask ? 1 : 0}`;
      let mat = this.matCache.get(key);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({
          color,
          transparent: op < 1,
          opacity: op,
          side,
          ...(clipPlanes ? { clippingPlanes: clipPlanes } : {}),
        });
        if (pitMask) this._applyPitMaskToMat(mat, `u_${clip ? 1 : 0}`);
        this.matCache.set(key, mat);
      }
      return mat;
    }
    const metal = opts.metal ?? 0.06;
    const em = opts.emissive || "";
    const emInt = em ? Math.round((opts.emissiveInt ?? 0.7) * 10) / 10 : 0;
    // Разумные фактурные PBR-материалы для героев: ткань/кожа, сатинированный металл и гладкие светящиеся/стеклянные детали
    if (opts.hero) {
      const isSmooth = !!opts.smooth || op < 0.95 || emInt >= 0.9;
      const isMetallic = metal >= 0.35;
      const rough = Math.round(
        clamp(
          opts.rough ?? (isMetallic ? 0.44 : isSmooth ? 0.35 : 0.88),
          0.22,
          0.96,
        ) * 10,
      ) / 10;
      const mVal = Math.round(clamp(metal, 0, 0.82) * 100) / 100;
      const texKind = isSmooth ? "s" : isMetallic ? "m" : "c";
      const key = `h_${texKind}_${color}_${em}_${emInt}_${op}_${rough}_${mVal}_${side}`;
      let mat = this.matCache.get(key);
      if (!mat) {
        const mapTex =
          texKind === "m"
            ? this.heroMetalTex || null
            : texKind === "c"
              ? this.heroClothTex || null
              : null;
        mat = new THREE.MeshStandardMaterial({
          color,
          map: mapTex,
          emissive: em || "#000000",
          emissiveIntensity: emInt,
          roughness: rough,
          metalness: mVal,
          transparent: op < 1,
          opacity: op,
          side,
        });
        if (mapTex) {
          mat.customProgramCacheKey = () => `hero_triplanar_v1_${texKind}`;
          mat.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
              .replace(
                "#include <common>",
                `#include <common>
                varying vec3 vTriPos;
                varying vec3 vTriNorm;`,
              )
              .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
                vec3 triScale = vec3(
                  length(modelMatrix[0].xyz),
                  length(modelMatrix[1].xyz),
                  length(modelMatrix[2].xyz)
                );
                vTriPos = transformed * triScale;
                vTriNorm = normalize(objectNormal / max(triScale, vec3(0.001)));`,
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                "#include <common>",
                `#include <common>
                varying vec3 vTriPos;
                varying vec3 vTriNorm;`,
              )
              .replace(
                "#include <map_fragment>",
                `#ifdef USE_MAP
                  vec3 triW = pow(abs(normalize(vTriNorm)), vec3(4.0));
                  triW /= max(triW.x + triW.y + triW.z, 0.0001);
                  float triFreq = 1.35;
                  vec4 tx = texture2D(map, vTriPos.zy * triFreq);
                  vec4 ty = texture2D(map, vTriPos.xz * triFreq);
                  vec4 tz = texture2D(map, vTriPos.xy * triFreq);
                  vec4 texelColor = tx * triW.x + ty * triW.y + tz * triW.z;
                  texelColor = mapTexelToLinear(texelColor);
                  diffuseColor *= texelColor;
                #endif`,
              );
          };
        }
        this.matCache.set(key, mat);
      }
      return mat;
    }
    const useGrain = !opts.flat && op >= 0.95 && emInt < 1.15;
    if (metal <= 0.18) {
      const rough = Math.round(clamp(opts.rough ?? 0.88, 0.62, 0.98) * 10) / 10;
      const key = `m_${color}_${em}_${emInt}_${op}_${rough}_${side}_${useGrain ? 1 : 0}_${clip ? 1 : 0}_${pitMask ? 1 : 0}`;
      let mat = this.matCache.get(key);
      if (!mat) {
        mat = useGrain
          ? new THREE.MeshStandardMaterial({
              color,
              map: this.grainTex || null,
              bumpMap: this.grainBumpTex || null,
              bumpScale: 0.035,
              emissive: em || "#000000",
              emissiveIntensity: emInt,
              roughness: rough,
              metalness: 0.04,
              transparent: op < 1,
              opacity: op,
              side,
              ...(clipPlanes ? { clippingPlanes: clipPlanes } : {}),
            })
          : new THREE.MeshLambertMaterial({
              color,
              emissive: em || "#000000",
              emissiveIntensity: emInt,
              transparent: op < 1,
              opacity: op,
              side,
              ...(clipPlanes ? { clippingPlanes: clipPlanes } : {}),
            });
        if (pitMask) this._applyPitMaskToMat(mat, `m_${useGrain ? 1 : 0}_${clip ? 1 : 0}`);
        this.matCache.set(key, mat);
      }
      return mat;
    }
    const rough = Math.round(clamp(opts.rough ?? 0.48, 0.24, 0.82) * 10) / 10;
    const key = `s_${color}_${em}_${emInt}_${op}_${rough}_${metal}_${side}_${useGrain ? 1 : 0}_${clip ? 1 : 0}_${pitMask ? 1 : 0}`;
    let mat = this.matCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        map: useGrain ? this.metalGrainTex || null : null,
        bumpMap: useGrain ? this.metalBumpTex || null : null,
        bumpScale: 0.045,
        emissive: em || "#000000",
        emissiveIntensity: emInt,
        roughness: rough,
        metalness: Math.min(0.82, metal),
        transparent: op < 1,
        opacity: op,
        side,
        ...(clipPlanes ? { clippingPlanes: clipPlanes } : {}),
      });
      if (pitMask) this._applyPitMaskToMat(mat, `s_${useGrain ? 1 : 0}_${clip ? 1 : 0}`);
      this.matCache.set(key, mat);
    }
    return mat;
  }

  // Процедурная текстура грани игрального кубика (5 точек)
  createDiceMaterial() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#f3e4c6";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#5c3b23";
    g.lineWidth = 10;
    g.strokeRect(5, 5, 118, 118);
    g.fillStyle = "#2c1d14";
    [
      [34, 34],
      [94, 34],
      [64, 64],
      [34, 94],
      [94, 94],
    ].forEach(([px, py]) => {
      g.beginPath();
      g.arc(px, py, 11, 0, Math.PI * 2);
      g.fill();
    });
    const tex = new THREE.CanvasTexture(c);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.65,
    });
  }

  // Органичный ступенчатый разлом кладки в тон стен текущего биома (освещаемый PBR + bump, без «паука» и засвета)
  getCrackMat(wallCol = "#4a352a", wallDark = "#2d1f18") {
    const key = `cr_${wallCol}_${wallDark}`;
    let mat = this.crackMatCache.get(key);
    if (mat) return mat;

    const S = 256;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const g = c.getContext("2d");
    g.clearRect(0, 0, S, S);

    const bc = document.createElement("canvas");
    bc.width = S;
    bc.height = S;
    const bg = bc.getContext("2d");
    bg.fillStyle = "#808080";
    bg.fillRect(0, 0, S, S);

    const chipLight = this._shadeHex(wallCol, 22);
    const chipMid = this._shadeHex(wallCol, -18);
    const mortarDeep = this._shadeHex(wallDark || wallCol, -28);

    // Мягкое затемнение швов и обветренной кладки вокруг разлома (вписывается в кирпич)
    const ao = g.createRadialGradient(128, 130, 12, 128, 130, 108);
    ao.addColorStop(0, "rgba(8, 5, 7, 0.42)");
    ao.addColorStop(0.55, "rgba(10, 7, 9, 0.16)");
    ao.addColorStop(1, "rgba(10, 7, 9, 0)");
    g.fillStyle = ao;
    g.fillRect(0, 0, S, S);

    // Два выщербленных/просевших кирпича вдоль вертикального разлома (ступеньки по рядам кладки)
    const cavities = [
      [102, 74, 48, 22],
      [116, 126, 44, 24],
      [98, 168, 36, 18],
    ];
    for (const [cx, cy, cw, ch] of cavities) {
      // Тёмная полость внутри кладки
      g.fillStyle = "rgba(7, 5, 7, 0.88)";
      g.beginPath();
      g.moveTo(cx + 3, cy);
      g.lineTo(cx + cw - 2, cy + 2);
      g.lineTo(cx + cw, cy + ch - 3);
      g.lineTo(cx + cw - 5, cy + ch);
      g.lineTo(cx + 2, cy + ch - 1);
      g.lineTo(cx, cy + 4);
      g.closePath();
      g.fill();

      // Едва заметная нижняя сколотая грань кирпича в тон стены
      g.strokeStyle = chipLight;
      g.globalAlpha = 0.28;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(cx + 2, cy + ch + 1);
      g.lineTo(cx + cw - 3, cy + ch + 1);
      g.stroke();
      g.globalAlpha = 1;

      bg.fillStyle = "#181818";
      bg.fillRect(cx, cy, cw, ch);
    }

    // Ступенчатые трещины строго по кирпичным швам + короткие диагональные расколы камня
    const cracks = [
      // Главный ступенчатый вертикальный разлом по швам кладки
      { w: 5.5, pts: [[124, 22], [124, 52], [104, 52], [104, 96], [136, 96], [136, 126], [116, 126], [116, 168], [134, 168], [134, 212], [122, 236]] },
      // Горизонтальные разошедшиеся швы раствора
      { w: 3.4, pts: [[104, 52], [68, 52], [62, 62]] },
      { w: 3.6, pts: [[136, 96], [178, 96], [186, 86], [202, 86]] },
      { w: 3.4, pts: [[116, 126], [72, 126], [64, 140], [46, 140]] },
      { w: 3.2, pts: [[136, 150], [174, 150], [184, 166], [204, 166]] },
      { w: 2.6, pts: [[116, 168], [82, 168], [76, 184]] },
      // Тонкие сколы внутри отдельных кирпичей
      { w: 2.2, pts: [[124, 52], [142, 66], [146, 78]] },
      { w: 2.0, pts: [[104, 96], [90, 108], [86, 122]] },
      { w: 2.0, pts: [[134, 186], [156, 198], [168, 212]] },
    ];

    g.lineCap = "square";
    g.lineJoin = "miter";
    bg.lineCap = "square";
    bg.lineJoin = "miter";

    // Тонкая световая фаска в цвет камня стены (1.4px, естественный скол, а не белая обводка)
    for (const cr of cracks) {
      g.strokeStyle = chipLight;
      g.globalAlpha = 0.24;
      g.lineWidth = cr.w + 1.2;
      g.beginPath();
      cr.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x + 1.4, y + 1.4) : g.lineTo(x + 1.4, y + 1.4)));
      g.stroke();
    }
    g.globalAlpha = 1;

    // Ореол осыпавшегося раствора вокруг трещины
    for (const cr of cracks) {
      g.strokeStyle = mortarDeep;
      g.globalAlpha = 0.72;
      g.lineWidth = cr.w + 2.4;
      g.beginPath();
      cr.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.stroke();
    }
    g.globalAlpha = 1;

    // Глубокая чёрная щель разлома
    for (const cr of cracks) {
      g.strokeStyle = "rgba(6, 4, 6, 0.96)";
      g.lineWidth = cr.w * 0.84;
      g.beginPath();
      cr.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.stroke();

      bg.strokeStyle = "#101010";
      bg.lineWidth = cr.w + 1.5;
      bg.beginPath();
      cr.pts.forEach(([x, y], i) => (i === 0 ? bg.moveTo(x, y) : bg.lineTo(x, y)));
      bg.stroke();
    }

    // Мелкая крошка раствора и сколы на прилегающих кирпичах (в палитре биома)
    for (let i = 0; i < 34; i++) {
      const a = this._hash2D(i, 3, 613) * Math.PI * 2;
      const d = 14 + this._hash2D(i, 7, 617) * 76;
      const rx = 128 + Math.cos(a) * d;
      const ry = 128 + Math.sin(a) * d;
      const rw = 2 + this._hash2D(i, 11, 619) * 4.5;
      const rh = 1.6 + this._hash2D(i, 17, 631) * 3.2;
      g.fillStyle = i % 3 === 0 ? chipMid : "rgba(10, 7, 9, 0.62)";
      g.fillRect(rx, ry, rw, rh);
    }

    const tex = this._prepTex(c, false);
    const bump = this._prepTex(bc, false);
    mat = new THREE.MeshStandardMaterial({
      map: tex,
      bumpMap: bump,
      bumpScale: 0.14,
      roughness: 0.95,
      metalness: 0.02,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.crackMatCache.set(key, mat);
    return mat;
  }

  // Спрайт любой иконки предмета из 2D drawItemIcon
  getItemSpriteMat(icon, color) {
    const key = `${icon}_${color}`;
    if (!this.itemTexCache.has(key)) {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const g = c.getContext("2d");
      const grad = g.createRadialGradient(64, 64, 8, 64, 64, 54);
      grad.addColorStop(0, color + "66");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(64, 64, 54, 0, Math.PI * 2);
      g.fill();
      drawItemIcon(g, icon, color, 64, 64, 78);
      const tex = new THREE.CanvasTexture(c);
      this.itemTexCache.set(
        key,
        new THREE.SpriteMaterial({ map: tex, transparent: true }),
      );
    }
    return this.itemTexCache.get(key);
  }

  _wrapLabelLines(text, maxChars = 16) {
    const raw = String(text || "").trim();
    if (!raw) return [""];
    const result = [];
    for (const part of raw.split("\n")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const parenIdx = trimmed.indexOf(" (");
      if (trimmed.length > maxChars && parenIdx > 2) {
        result.push(
          ...this._wrapLabelLines(trimmed.slice(0, parenIdx).trim(), maxChars),
          ...this._wrapLabelLines(trimmed.slice(parenIdx + 1).trim(), maxChars + 3),
        );
        continue;
      }
      const words = trimmed.split(/\s+/);
      let cur = "";
      for (const w of words) {
        const next = cur ? `${cur} ${w}` : w;
        if (cur && next.length > maxChars) {
          result.push(cur);
          cur = w;
        } else {
          cur = next;
        }
      }
      if (cur) result.push(cur);
    }
    return result.length ? result : [raw];
  }

  // Кэшированный 3D-текст с динамической шириной и переносом строк (без обрезки!)
  getLabelSprite(text, color = "#ffd166", scaleW = 2.6, maxChars = 16) {
    const key = `${text}_${color}_${maxChars}`;
    let entry = this.labelCache.get(key);
    if (!entry) {
      const lines = this._wrapLabelLines(text, maxChars);
      const fontSize = lines.length > 1 ? 42 : 48;
      const lineH = Math.round(fontSize * 1.24);
      const strokeW = 10;
      const padX = 28;
      const padY = 18;

      const c = document.createElement("canvas");
      const g = c.getContext("2d");
      const fontStr = `800 ${fontSize}px Rubik, sans-serif`;
      g.font = fontStr;

      let maxPx = 64;
      for (const ln of lines) {
        maxPx = Math.max(maxPx, g.measureText(ln).width);
      }

      c.width = Math.ceil(maxPx + padX * 2);
      c.height = Math.ceil(lines.length * lineH + padY * 2);

      g.font = fontStr;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = strokeW;
      g.lineJoin = "round";
      g.strokeStyle = "#120a0d";
      g.fillStyle = color;

      lines.forEach((ln, idx) => {
        const y = padY + lineH * (idx + 0.5);
        g.strokeText(ln, c.width / 2, y);
        g.fillText(ln, c.width / 2, y);
      });

      const tex = new THREE.CanvasTexture(c);
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      entry = {
        mat: new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          fog: false,
        }),
        aspect: c.width / Math.max(1, c.height),
        linesCount: lines.length,
      };
      this.labelCache.set(key, entry);
    }
    const sp = this._usePool
      ? this.allocSprite(entry.mat)
      : new THREE.Sprite(entry.mat);
    const lineWorldH = clamp(scaleW * 0.21, 0.44, 0.62);
    const worldH = lineWorldH * entry.linesCount;
    const worldW = worldH * entry.aspect;
    sp.scale.set(worldW, worldH, 1);
    sp.renderOrder = 60;
    return sp;
  }

  allocGroup() {
    if (!this._usePool) return new THREE.Group();
    let g = this._groupPool[this._groupPoolIdx];
    if (!g) {
      g = new THREE.Group();
      this._groupPool[this._groupPoolIdx] = g;
    }
    this._groupPoolIdx++;
    g.position.set(0, 0, 0);
    g.rotation.order = "XYZ";
    g.rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1);
    g.visible = true;
    g.children.length = 0;
    g.parent = null;
    return g;
  }

  allocSprite(mat) {
    let sp = this._spritePool[this._spritePoolIdx];
    if (!sp) {
      sp = new THREE.Sprite(mat);
      this._spritePool[this._spritePoolIdx] = sp;
    } else {
      sp.material = mat;
    }
    this._spritePoolIdx++;
    sp.position.set(0, 0, 0);
    sp.visible = true;
    sp.renderOrder = 0;
    sp.parent = null;
    return sp;
  }

  resetDynamicPool() {
    for (let i = 0; i < this._usedGroups; i++) {
      const g = this._groupPool[i];
      g.children.length = 0;
      g.parent = null;
    }
    for (let i = 0; i < this._usedMeshes; i++) {
      this._meshPool[i].parent = null;
    }
    for (let i = 0; i < this._usedSprites; i++) {
      this._spritePool[i].parent = null;
    }
    const dKids = this.dynamicGroup.children;
    for (let i = 0; i < dKids.length; i++) dKids[i].parent = null;
    dKids.length = 0;
    this._groupPoolIdx = 0;
    this._meshPoolIdx = 0;
    this._spritePoolIdx = 0;
  }

  clearGroup(group) {
    const kids = group.children;
    for (let i = 0; i < kids.length; i++) kids[i].parent = null;
    kids.length = 0;
  }

  addPart(
    parent,
    geo,
    mat,
    sx,
    sy,
    sz,
    px = 0,
    py = 0,
    pz = 0,
    cast = true,
  ) {
    let m;
    if (this._usePool) {
      m = this._meshPool[this._meshPoolIdx];
      if (!m) {
        m = new THREE.Mesh(geo, mat);
        this._meshPool[this._meshPoolIdx] = m;
      } else {
        m.geometry = geo;
        m.material = mat;
      }
      this._meshPoolIdx++;
      m.rotation.set(0, 0, 0, "XYZ");
      m.visible = true;
      m.receiveShadow = false;
      m.renderOrder = 0;
      m.parent = null;
    } else {
      m = new THREE.Mesh(geo, mat);
    }
    m.scale.set(sx, sy, sz);
    m.position.set(px, py, pz);
    m.castShadow = cast;
    m.parent = parent;
    parent.children.push(m);
    return m;
  }

  // --- 3D-МОДЕЛЬ ГЕРОЯ (8 УНИКАЛЬНЫХ ОБРАЗОВ + IDLE / КУВЫРОК / ВЫПИВАНИЕ / ВЫСТРЕЛ / СМЕРТЬ / ПОБЕДА) ---
  buildHero3D(charId, p, t) {
    const root = this.allocGroup();
    const g = this.allocGroup();
    root.add(g);
    const hMat = (col, o = {}) => this.getMat(col, { ...o, hero: true });
    const speedLen = Math.hypot(p.vx || 0, p.vy || 0);
    const isMoving = speedLen > 18 && !(p.drinkTimer > 0);
    const isMenu = !!p.isMenuIdle;
    const isDead = p.animState === "dead";
    const isWin = p.animState === "victory";
    const isDrinking = (p.drinkTimer || 0) > 0 && !isDead;
    const drinkProg = isDrinking ? 1 - clamp(p.drinkTimer / 0.68, 0, 1) : 0;
    const isCasting = (p.castAnim || 0) > 0 && !isDead && !isDrinking && !((p.rollTimer || 0) > 0);
    const castId = isCasting ? p.castAbilityId || "" : "";
    const castMax = Math.max(0.18, p.castMaxAnim || 0.48);
    const castProg = isCasting ? clamp(1 - (p.castAnim || 0) / castMax, 0, 1) : 0;
    const castBell = isCasting ? Math.sin(castProg * Math.PI) : 0;
    const shootFrac = !isDead && !isDrinking && !isCasting ? clamp((p.shootAnim || 0) / 0.16, 0, 1) : 0;
    const shootHand = p.shootHand || 1;
    const breath = Math.sin(t * (charId === "warden" ? 1.55 : charId === "mirage" ? 2.75 : 2.1));
    const walkCycle = isMoving ? Math.sin(t * 10.5) : 0;
    const walk = walkCycle * 0.16;
    const stepHop = isMoving && !p.flying && !p.isGhost && !isDead ? Math.abs(Math.sin(t * 10.5)) * 0.085 : 0;
    const bobY = p.isGhost
      ? (isMenu ? 0.68 : 1.34) + Math.sin(t * 3.2) * 0.14
      : p.flying
        ? (isMenu ? 0.62 : 1.28) + Math.sin(t * 2.15) * 0.1
        : isMenu && charId === "stargazer"
          ? 0.18 + Math.sin(t * 1.9) * 0.08
          : isMenu && charId === "chronomancer"
            ? 0.09 + Math.sin(t * 1.65) * 0.055
            : isMenu && charId === "mirage"
              ? Math.abs(Math.sin(t * 2.4)) * 0.045
              : 0;
    // Во время переката модель всегда повёрнута строго вдоль направления переката/взгляда
    const useRollDir = (p.rollTimer || 0) > 0 && Math.hypot(p.rollDx || 0, p.rollDy || 0) > 0.1;
    const faceXVal = useRollDir ? p.rollDx : (p.faceX ?? 0);
    const faceYVal = useRollDir ? p.rollDy : (p.faceY === undefined ? 1 : p.faceY);
    const faceAngle = Math.atan2(faceXVal, faceYVal);

    const baseY = 0.55 + bobY;
    root.position.set(0, baseY, 0);
    g.position.set(0, stepHop, 0);
    g.rotation.order = "YXZ";
    g.rotation.y = faceAngle;

    // Лёгкое дыхание (squash & stretch)
    const bAmt = isDead ? 0 : breath * (isMenu ? 0.028 : 0.018);
    g.scale.set(1 - bAmt * 0.45, 1 + bAmt, 1 - bAmt * 0.45);

    if (isDead) {
      const fall = clamp((p.deathFall || 0) / 0.62, 0, 1);
      const ease = 1 - Math.pow(1 - fall, 3);
      g.rotation.z = ease * 1.48;
      g.rotation.x = ease * 0.22;
      g.position.y = Math.max(0.24, baseY * (1 - ease * 0.62)) - baseY;
    } else if (isWin) {
      g.position.y += Math.abs(Math.sin(t * 3.8)) * 0.26;
      g.rotation.z = Math.sin(t * 1.9) * 0.09;
      g.rotation.x = -0.06;
    } else if ((p.rollTimer || 0) > 0) {
      // Плавный кувырок вперёд: группировка -> дуга 360° по направлению -> мягкое приземление (без скачков на стыках)
      const rp = 1 - clamp(p.rollTimer / 0.32, 0, 1);
      if (rp < 0.14) {
        const k = rp / 0.14;
        g.rotation.x = k * 0.48;
        g.position.y -= k * 0.1;
        g.scale.set(1 + k * 0.1, 1 - k * 0.18, 1 + k * 0.1);
      } else if (rp < 0.84) {
        const k = (rp - 0.14) / 0.7;
        const easeFlip = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        g.rotation.x = 0.48 + easeFlip * (Math.PI * 2 - 0.48);
        g.position.y += -0.1 * (1 - k) + Math.sin(k * Math.PI) * 0.42;
        const blend = Math.sin(k * Math.PI);
        g.scale.set(1 - blend * 0.06, 1 - 0.18 * (1 - blend) - blend * 0.16, 1 + blend * 0.1);
      } else {
        const k = (rp - 0.84) / 0.16;
        const landSq = Math.sin(k * Math.PI);
        g.rotation.x = 0;
        g.position.y -= landSq * 0.08;
        g.scale.set(1 + landSq * 0.1, 1 - landSq * 0.14, 1 + landSq * 0.1);
      }
    } else if (isDrinking) {
      // Анимация выпивания Нектара: остановка, запрокидывание головы, подъём фляги
      const tip = Math.sin(drinkProg * Math.PI);
      g.rotation.x = -tip * 0.34;
      g.rotation.z = Math.sin(drinkProg * Math.PI * 2) * 0.04;
      g.scale.set(1 + tip * 0.03, 1 + tip * 0.05, 1 + tip * 0.03);
    } else if (isCasting) {
      // Уникальная 3D-хореография корпуса при применении каждой из 36 способностей
      if (castId === "acid_flask" || castId === "briar_volley" || castId === "crimson_scythe") {
        const swing = castProg < 0.35 ? -(castProg / 0.35) * 0.42 : -0.42 + ((castProg - 0.35) / 0.65) * 0.85;
        g.rotation.x = swing * 0.68;
        g.rotation.y += (castProg < 0.35 ? -0.35 : 0.42) * castBell;
        g.position.y += castBell * 0.12;
        g.scale.set(1 - castBell * 0.05, 1 + castBell * 0.09, 1 + castBell * 0.06);
      } else if (castId === "mercury_dash" || castId === "prism_blink" || castId === "bat_swarm" || castId === "null_step") {
        g.rotation.x = castBell * 0.56;
        g.rotation.y += (1 - castProg) * Math.PI * 2;
        g.position.y += castBell * 0.16;
        g.scale.set(1 - castBell * 0.18, 1 + castBell * 0.06, 1 + castBell * 0.28);
      } else if (castId === "clock_rewind") {
        g.rotation.y -= castProg * Math.PI * 2;
        g.rotation.x = -castBell * 0.24;
        g.position.y += castBell * 0.24;
        g.scale.set(1 - castBell * 0.1, 1 + castBell * 0.14, 1 - castBell * 0.1);
      } else if (
        castId === "iron_toll" ||
        castId === "bell_aegis" ||
        castId === "root_carapace" ||
        castId === "seismic_slam" ||
        castId === "titan_shell" ||
        castId === "blizzard_ward"
      ) {
        const hop = castProg < 0.45 ? Math.sin((castProg / 0.45) * Math.PI) * 0.32 : -Math.sin(((castProg - 0.45) / 0.55) * Math.PI) * 0.12;
        g.position.y += hop;
        g.rotation.x = castProg < 0.45 ? -0.22 * (castProg / 0.45) : 0.26 * Math.sin(((castProg - 0.45) / 0.55) * Math.PI);
        const sq = castProg >= 0.45 ? Math.sin(((castProg - 0.45) / 0.55) * Math.PI) : 0;
        g.scale.set(1 + sq * 0.16, 1 - sq * 0.16, 1 + sq * 0.16);
      } else if (
        castId === "bastion_oath" ||
        castId === "molten_lance" ||
        castId === "pendulum_ray" ||
        castId === "glacier_lance" ||
        castId === "rune_bastion" ||
        castId === "oblivion_ray"
      ) {
        const recoil = Math.sin(castProg * Math.PI);
        g.rotation.x = -recoil * 0.34;
        g.position.y += recoil * 0.06;
        g.scale.set(1 + recoil * 0.1, 1 - recoil * 0.08, 1 + recoil * 0.14);
      } else if (castId === "cinder_ring" || castId === "shard_fan" || castId === "overcharge_coil") {
        g.rotation.y += castProg * Math.PI * 2;
        g.rotation.z = Math.sin(castProg * Math.PI * 2) * 0.14;
        g.position.y += castBell * 0.18;
        g.scale.set(1 + castBell * 0.08, 1 - castBell * 0.06, 1 + castBell * 0.08);
      } else if (
        castId === "philosopher_transmute" ||
        castId === "time_snare" ||
        castId === "kiln_overdrive" ||
        castId === "gravity_well" ||
        castId === "comet_rain" ||
        castId === "eclipse_nova" ||
        castId === "permafrost_fall" ||
        castId === "sanguine_call" ||
        castId === "void_rift"
      ) {
        g.position.y += castBell * 0.34;
        g.rotation.x = -castBell * 0.28;
        g.rotation.z = Math.sin(castProg * Math.PI * 3) * 0.07;
        g.scale.set(1 - castBell * 0.06, 1 + castBell * 0.14, 1 - castBell * 0.06);
      } else {
        // spore_bloom, refraction, arc_pylon, magnetic_pulse
        g.position.y += castBell * 0.2;
        g.rotation.x = -castBell * 0.24;
        g.rotation.y += Math.sin(castProg * Math.PI * 2) * 0.25;
        g.scale.set(1 + castBell * 0.08, 1 + castBell * 0.08, 1 + castBell * 0.08);
      }
    } else {
      const menuLean = isMenu
        ? charId === "pyro_glass"
          ? 0.05 + Math.sin(t * 1.6) * 0.035
          : charId === "mirage"
            ? 0.09 + Math.sin(t * 2.4) * 0.03
            : 0
        : 0;
      const menuSway = isMenu
        ? charId === "thornweaver"
          ? Math.sin(t * 1.35) * 0.055
          : charId === "stargazer"
            ? Math.sin(t * 1.2) * 0.045
            : 0
        : 0;
      g.rotation.x = (isMoving ? 0.11 : menuLean) - shootFrac * 0.19;
      g.rotation.y += shootFrac * 0.14 * shootHand;
      g.rotation.z = isMoving ? walkCycle * 0.05 : menuSway;
      if (shootFrac > 0.02) {
        g.scale.set(1 + shootFrac * 0.06, 1 - shootFrac * 0.05, 1 + shootFrac * 0.08);
      }
    }

    if (charId === "warden") {
      // Бастион — бронзовый страж колокола в соборной кирасе с башенным щитом и боевым колоколом
      const bronze = hMat("#b58656", { metal: 0.7, rough: 0.34 });
      const darkBronze = hMat("#5c3f2a", { metal: 0.58, rough: 0.46 });
      const gold = hMat("#e6b84c", { metal: 0.76, rough: 0.28 });
      const iron = hMat("#242834", { metal: 0.6, rough: 0.44 });
      const tabard = hMat("#661c24", { rough: 0.92 });
      const glow = hMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.4, smooth: true });
      const guardBob = isDead ? 0 : Math.sin(t * 1.55) * 0.04;
      const bellSwing = isDead ? 0 : Math.sin(t * 2.1) * 0.06;

      // Латы, профилированная кираса, горжет и набедренные щитки
      this.addPart(g, this.geo.cyl, iron, 0.39, 0.56, 0.34, 0, -0.15, 0);
      this.addPart(g, this.geo.octa, bronze, 0.4, 0.22, 0.32, 0, -0.04, 0.04);
      const chestGem = 0.09 + (isDead ? 0 : Math.sin(t * 3.4) * 0.012);
      this.addPart(g, this.geo.octa, glow, chestGem, chestGem * 1.4, chestGem * 0.65, 0, 0.0, 0.36, false);
      const gorget = this.addPart(g, this.geo.torusThin, gold, 0.42, 0.42, 0.42, 0, 0.16, 0, false);
      gorget.rotation.x = Math.PI / 2;

      // Ремень с золотой пряжкой, табард поверх брони (без пересечений) и плащ за спиной
      this.addPart(g, this.geo.cyl, darkBronze, 0.44, 0.11, 0.4, 0, -0.29, 0);
      this.addPart(g, this.geo.box, gold, 0.16, 0.12, 0.09, 0, -0.29, 0.39, false);
      this.addPart(g, this.geo.octa, glow, 0.055, 0.055, 0.055, 0, -0.29, 0.44, false);
      const frontTab = this.addPart(g, this.geo.box, tabard, 0.27, 0.34, 0.055, 0, -0.44, 0.375);
      frontTab.rotation.x = -0.1;
      this.addPart(g, this.geo.box, gold, 0.28, 0.042, 0.062, 0, -0.58, 0.39, false);
      const backCape = this.addPart(g, this.geo.box, tabard, 0.44, 0.62, 0.06, 0, -0.21, -0.37);
      backCape.rotation.x = 0.14 + (isMoving ? 0.12 : 0);
      this.addPart(g, this.geo.box, gold, 0.45, 0.045, 0.065, 0, -0.49, -0.41, false);

      // Соборный шлем-колокол с золотым ободом, гребнем и фонарём-вершием
      const helmRim = this.addPart(g, this.geo.torus, gold, 0.46, 0.46, 0.46, 0, 0.23, 0, false);
      helmRim.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, bronze, 0.45, 0.12, 0.45, 0, 0.27, 0);
      this.addPart(g, this.geo.cone, bronze, 0.94, 0.68, 0.94, 0, 0.56, 0);
      const helmRidge = this.addPart(g, this.geo.box, gold, 0.055, 0.34, 0.065, 0, 0.61, 0.22, false);
      helmRidge.rotation.x = -0.6;
      this.addPart(g, this.geo.cyl, darkBronze, 0.2, 0.12, 0.2, 0, 0.88, 0);
      this.addPart(g, this.geo.torus, gold, 0.15, 0.15, 0.15, 0, 0.99, 0, false);
      const topGemS = 0.095 + (isDead ? 0 : Math.sin(t * 3.1) * 0.014);
      const topGem = this.addPart(g, this.geo.octa, glow, topGemS, topGemS * 1.35, topGemS, 0, 0.99, 0, false);
      topGem.rotation.y = t * 2.2;
      this.addPart(g, this.geo.box, iron, 0.56, 0.13, 0.15, 0, 0.42, 0.36, false);
      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, glow, 0.105, 0.045, 0.05, s * 0.14, 0.42, 0.44, false);
        eye.rotation.z = -s * 0.18;
        // Набедренные щитки, многослойные соборные наплечники, наручи и сабатоны
        const tasset = this.addPart(g, this.geo.box, darkBronze, 0.1, 0.24, 0.26, s * 0.38, -0.39, 0.02);
        tasset.rotation.z = s * 0.24;
        this.addPart(g, this.geo.sphere, bronze, 0.24, 0.19, 0.24, s * 0.47, 0.09 + guardBob * 0.35, 0);
        const pCrest = this.addPart(g, this.geo.cone, gold, 0.32, 0.26, 0.32, s * 0.5, 0.16 + guardBob * 0.35, 0, false);
        pCrest.rotation.z = -s * 0.65;
        const pRim = this.addPart(g, this.geo.torusThin, darkBronze, 0.22, 0.22, 0.22, s * 0.47, -0.01 + guardBob * 0.35, 0, false);
        pRim.rotation.x = Math.PI / 2;
        this.addPart(g, this.geo.cyl, iron, 0.115, 0.32, 0.115, s * 0.48, -0.19, -walk * s);
        this.addPart(g, this.geo.cyl, bronze, 0.13, 0.11, 0.13, s * 0.48, -0.28, -walk * s, false);
        this.addPart(g, this.geo.cyl, iron, 0.135, 0.28, 0.135, s * 0.18, -0.45, walk * s);
        this.addPart(g, this.geo.box, darkBronze, 0.19, 0.1, 0.27, s * 0.18, -0.56, 0.05 + walk * s);
      }

      // Многослойный башенный щит Твердыни на левой руке
      const shY = -0.11 + guardBob;
      const shRot = 0.28 + guardBob * 1.4;
      const shield = this.addPart(g, this.geo.box, darkBronze, 0.11, 0.72, 0.5, -0.59, shY, 0.16);
      shield.rotation.y = shRot;
      const shCore = this.addPart(g, this.geo.box, iron, 0.125, 0.56, 0.36, -0.6, shY, 0.16, false);
      shCore.rotation.y = shRot;
      const shV = this.addPart(g, this.geo.box, gold, 0.14, 0.6, 0.085, -0.61, shY, 0.16, false);
      shV.rotation.y = shRot;
      const shH = this.addPart(g, this.geo.box, gold, 0.14, 0.085, 0.4, -0.61, shY + 0.04, 0.16, false);
      shH.rotation.y = shRot;
      const shGem = this.addPart(g, this.geo.octa, glow, 0.075, 0.11, 0.075, -0.65, shY + 0.04, 0.18, false);
      shGem.rotation.y = shRot;

      // Боевой посох-колокол справа с золотым ободом, языком и резонансным кольцом
      const stY = isWin ? 0.2 : 0.02 - guardBob * 0.6;
      const staff = this.addPart(g, this.geo.cyl, iron, 0.052, 1.12, 0.052, 0.57, stY, 0.22);
      staff.rotation.x = bellSwing;
      this.addPart(g, this.geo.cyl, gold, 0.075, 0.08, 0.075, 0.57, stY - 0.18, 0.22 - bellSwing * 0.18, false);
      const bellZ = 0.22 + bellSwing * 0.42;
      const bell = this.addPart(g, this.geo.cone, bronze, 0.4, 0.38, 0.4, 0.57, stY + 0.56, bellZ);
      bell.rotation.x = bellSwing;
      const bellRim = this.addPart(g, this.geo.torus, gold, 0.2, 0.2, 0.2, 0.57, stY + 0.39, bellZ - bellSwing * 0.12, false);
      bellRim.rotation.x = Math.PI / 2 + bellSwing;
      this.addPart(g, this.geo.sphere, glow, 0.105, 0.105, 0.105, 0.57 + Math.sin(t * 3.4) * 0.028, stY + 0.35, bellZ - bellSwing * 0.14, false);
      const resRing = this.addPart(g, this.geo.torusThin, glow, 0.28, 0.28, 0.28, 0.57, stY + 0.44, bellZ, false);
      resRing.rotation.x = Math.PI / 2 + Math.sin(t * 2.2) * 0.2;
      resRing.rotation.y = t * 1.8;
    } else if (charId === "chronomancer") {
      // Хронар — часовщик времени в бархатном камзоле с песочной брошью, двойным циферблатом и маятником
      const coat = hMat("#17223d", { rough: 0.9 });
      const trim = hMat("#2d426e", { rough: 0.85 });
      const brass = hMat("#e6b84c", { metal: 0.74, rough: 0.3 });
      const darkBrass = hMat("#8c6626", { metal: 0.62, rough: 0.42 });
      const coal = hMat("#0a0f1c", { smooth: true, rough: 0.5 });
      const cyan = hMat("#72efdd", { emissive: "#72efdd", emissiveInt: 1.45, smooth: true });
      const iceWhite = hMat("#dff9ff", { emissive: "#90e0ef", emissiveInt: 1.25, smooth: true });

      // Камзол, латунная окантовка подола и точно подогнанный пояс
      this.addPart(g, this.geo.cone, coat, 0.94, 0.92, 0.94, 0, -0.12, 0);
      const hemRing = this.addPart(g, this.geo.torusThin, brass, 0.47, 0.47, 0.47, 0, -0.55, 0, false);
      hemRing.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, brass, 0.33, 0.085, 0.33, 0, -0.16, 0);
      // Шарф/стола поверх пояса с золотой вышивкой и брошью-песочными часами
      const scarf = this.addPart(g, this.geo.box, trim, 0.24, 0.62, 0.075, 0, -0.12, 0.38);
      scarf.rotation.x = -0.18;
      const scarfGold = this.addPart(g, this.geo.box, brass, 0.055, 0.56, 0.082, 0, -0.12, 0.386, false);
      scarfGold.rotation.x = -0.18;
      const hgTop = this.addPart(g, this.geo.cone, brass, 0.13, 0.1, 0.13, 0, 0.12, 0.41, false);
      hgTop.rotation.x = Math.PI;
      this.addPart(g, this.geo.cone, brass, 0.13, 0.1, 0.13, 0, 0.02, 0.41, false);
      this.addPart(g, this.geo.octa, cyan, 0.055, 0.07, 0.055, 0, 0.07, 0.425, false);

      // Воротник, золотой кант, многослойные плечи и рукава
      this.addPart(g, this.geo.cyl, trim, 0.39, 0.14, 0.39, 0, 0.14, 0);
      const colRim = this.addPart(g, this.geo.torusThin, brass, 0.42, 0.42, 0.42, 0, 0.2, 0, false);
      colRim.rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        const sh = this.addPart(g, this.geo.cone, coat, 0.3, 0.34, 0.3, s * 0.44, 0.07, 0);
        sh.rotation.z = -s * 0.92;
        const armZ = isMenu ? Math.sin(t * 2.0 + s) * 0.05 : -walk * s;
        this.addPart(g, this.geo.cyl, trim, 0.095, 0.3, 0.095, s * 0.41, -0.15, armZ);
        this.addPart(g, this.geo.cyl, brass, 0.105, 0.06, 0.105, s * 0.41, -0.26, armZ, false);
      }

      // Гладкий скруглённый капюшон часовщика без острых выступов, с латунным ободком проёма и 3D-моноклем
      this.addPart(g, this.geo.sphere, coat, 0.44, 0.45, 0.44, 0, 0.42, -0.04);
      this.addPart(g, this.geo.sphere, coat, 0.33, 0.3, 0.33, 0, 0.35, -0.19);
      this.addPart(g, this.geo.sphere, coal, 0.35, 0.35, 0.34, 0, 0.4, 0.09);
      const hoodRim = this.addPart(g, this.geo.torusThin, brass, 0.33, 0.33, 0.33, 0, 0.38, 0.27, false);
      hoodRim.rotation.x = -0.15;
      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, cyan, 0.082, 0.052, 0.05, s * 0.135, 0.4, 0.398, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.42;
        eye.rotation.z = -s * 0.14;
      }
      const mono = this.addPart(g, this.geo.torus, brass, 0.145, 0.145, 0.145, 0.135, 0.4, 0.412, false);
      mono.rotation.order = "YXZ";
      mono.rotation.y = 0.4;
      mono.rotation.z = t * 1.2;
      for (let k = 0; k < 3; k++) {
        const ma = t * 1.2 + (k * Math.PI * 2) / 3;
        const lx = Math.cos(ma) * 0.155;
        const ly = Math.sin(ma) * 0.155;
        this.addPart(g, this.geo.box, darkBrass, 0.03, 0.03, 0.03, 0.135 + lx * Math.cos(0.4), 0.4 + ly, 0.412 - lx * Math.sin(0.4), false);
      }

      // Двойной объёмный часовой циферблат за спиной с 8 часовыми делениями и стрелками
      const tickStep = Math.floor(t * 2.2) + Math.pow(t * 2.2 - Math.floor(t * 2.2), 6);
      const halo = this.addPart(g, this.geo.torus, brass, 0.62, 0.62, 0.62, 0, 0.62, -0.38, false);
      halo.rotation.z = isDead ? 0 : t * 0.45;
      const innerGear = this.addPart(g, this.geo.torusThin, darkBrass, 0.42, 0.42, 0.42, 0, 0.62, -0.37, false);
      innerGear.rotation.z = isDead ? 0 : -t * 0.85;
      for (let k = 0; k < 8; k++) {
        const ha = (isDead ? 0 : t * 0.45) + (k * Math.PI) / 4;
        const stud = this.addPart(g, this.geo.box, k % 2 === 0 ? iceWhite : brass, 0.042, 0.1, 0.042, Math.cos(ha) * 0.56, 0.62 + Math.sin(ha) * 0.56, -0.37, false);
        stud.rotation.z = ha - Math.PI / 2;
      }
      const hHand = this.addPart(g, this.geo.box, cyan, 0.048, 0.48, 0.04, 0, 0.62, -0.35, false);
      hHand.rotation.z = isDead ? 0 : -tickStep * 0.5236;
      const mHand = this.addPart(g, this.geo.box, brass, 0.052, 0.32, 0.042, 0, 0.62, -0.34, false);
      mHand.rotation.z = isDead ? 0 : -t * 0.55;
      this.addPart(g, this.geo.octa, iceWhite, 0.085, 0.085, 0.085, 0, 0.62, -0.33, false);

      // Посох с латунной колыбелью-кольцом и парящим маятником + сфера стазиса в левой руке
      const pSwing = isDead ? 0 : Math.sin(t * 2.4) * 0.065;
      const stY = isWin ? 0.16 : 0.02;
      const cStaff = this.addPart(g, this.geo.cyl, brass, 0.044, 0.96, 0.044, 0.52, stY, 0.18);
      cStaff.rotation.z = pSwing;
      const headX = 0.52 - pSwing * 0.52;
      const headY = stY + 0.56;
      const cradle = this.addPart(g, this.geo.torus, brass, 0.21, 0.21, 0.21, headX, headY, 0.18, false);
      cradle.rotation.y = t * 1.1;
      const pend = this.addPart(g, this.geo.octa, cyan, 0.13, 0.21, 0.13, headX, headY + Math.sin(t * 3.4) * 0.05, 0.18, false);
      pend.rotation.y = t * 2.8;
      pend.rotation.x = Math.sin(t * 2.4) * 0.25;
      const pOrbit = this.addPart(g, this.geo.torusThin, iceWhite, 0.27, 0.27, 0.27, headX, headY, 0.18, false);
      pOrbit.rotation.x = Math.PI / 2 + 0.35;
      pOrbit.rotation.y = -t * 2.2;
      const orbL = this.addPart(g, this.geo.octa, cyan, 0.095, 0.095, 0.095, -0.45, -0.06 + Math.sin(t * 3.0) * 0.045, 0.28, false);
      orbL.rotation.y = -t * 3.2;
    } else if (charId === "pyro_glass") {
      // Пирия — стеклодув пепла в обсидиановом капюшоне с витражными огненными перьями-клинками
      const obs = hMat("#221920", { metal: 0.48, rough: 0.38 });
      const mantle = hMat("#4a1b22", { rough: 0.9 });
      const trimGold = hMat("#c98a38", { metal: 0.72, rough: 0.32 });
      const magma = hMat("#ff6b00", { emissive: "#ff4d1a", emissiveInt: 1.45, smooth: true });
      const amber = hMat("#ffe066", { emissive: "#ff9f1c", emissiveInt: 1.35, smooth: true });
      const coal = hMat("#120c10", { smooth: true, rough: 0.92 });

      this.addPart(g, this.geo.cone, mantle, 0.88, 0.86, 0.86, 0, -0.18, 0);
      this.addPart(g, this.geo.cyl, obs, 0.34, 0.48, 0.32, 0, -0.12, 0);
      const neckTrimP = this.addPart(g, this.geo.torusThin, trimGold, 0.4, 0.4, 0.4, 0, 0.115, 0, false);
      neckTrimP.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, trimGold, 0.365, 0.06, 0.365, 0, -0.25, 0);
      const coreS = isDead ? 0.13 : 0.13 + Math.sin(t * 4.2) * 0.018;
      this.addPart(g, this.geo.octa, amber, coreS, coreS * 1.35, coreS * 0.7, 0, -0.02, 0.34, false);

      // Без капюшона: скульптурная обсидиановая голова-маска, золотой венец и тройная корона из витражного пламени
      this.addPart(g, this.geo.cyl, obs, 0.165, 0.16, 0.165, 0, 0.17, 0);
      this.addPart(g, this.geo.sphere, obs, 0.35, 0.37, 0.35, 0, 0.42, 0);
      this.addPart(g, this.geo.sphere, coal, 0.29, 0.27, 0.21, 0, 0.4, 0.17);
      this.addPart(g, this.geo.octa, obs, 0.21, 0.24, 0.1, 0, 0.38, 0.29);
      this.addPart(g, this.geo.box, trimGold, 0.042, 0.27, 0.045, 0, 0.42, 0.38, false);
      const browP = this.addPart(g, this.geo.torusThin, trimGold, 0.365, 0.365, 0.365, 0, 0.56, 0, false);
      browP.rotation.x = Math.PI / 2;
      // Красные детали на голове в цвет низа (mantle): обод над венцом, гребень и височные вставки
      const redCapRim = this.addPart(g, this.geo.torusThin, mantle, 0.345, 0.345, 0.345, 0, 0.615, 0, false);
      redCapRim.rotation.x = Math.PI / 2;
      const redCrest = this.addPart(g, this.geo.octa, mantle, 0.135, 0.2, 0.06, 0, 0.72, 0.03);
      redCrest.rotation.x = -0.14;
      const crownMid = this.addPart(g, this.geo.octa, amber, 0.085, 0.28, 0.06, 0, 0.84, 0.1, false);
      crownMid.rotation.x = -0.18;
      this.addPart(g, this.geo.octa, obs, 0.115, 0.22, 0.05, 0, 0.78, 0.06);
      for (const s of [-1, 1]) {
        const redSide = this.addPart(g, this.geo.octa, mantle, 0.09, 0.18, 0.07, s * 0.255, 0.57, 0.12);
        redSide.rotation.z = -s * 0.58;
        const redFlank = this.addPart(g, this.geo.octa, mantle, 0.085, 0.19, 0.055, s * 0.16, 0.7, 0.05);
        redFlank.rotation.z = -s * 0.38;
        const cSp = this.addPart(g, this.geo.octa, magma, 0.065, 0.22, 0.05, s * 0.2, 0.76, 0.06, false);
        cSp.rotation.z = -s * 0.42;
        cSp.rotation.x = -0.12;
        const cBack = this.addPart(g, this.geo.octa, obs, 0.09, 0.22, 0.06, s * 0.25, 0.64, -0.08);
        cBack.rotation.z = -s * 0.65;
        const eye = this.addPart(g, this.geo.octa, amber, 0.086, 0.045, 0.048, s * 0.125, 0.43, 0.346, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.38;
        eye.rotation.z = -s * 0.24;
        const sh = this.addPart(g, this.geo.cone, obs, 0.28, 0.34, 0.28, s * 0.44, 0.08, 0);
        sh.rotation.z = -s * 0.95;
        const armZ = isMenu ? Math.sin(t * 2.2 + s) * 0.06 : -walk * s;
        this.addPart(g, this.geo.cyl, mantle, 0.095, 0.3, 0.095, s * 0.41, -0.15, armZ);
        this.addPart(g, this.geo.cyl, trimGold, 0.105, 0.06, 0.105, s * 0.41, -0.26, armZ, false);
        const handShard = this.addPart(g, this.geo.octa, s > 0 ? amber : magma, 0.075, 0.13, 0.075, s * 0.46, -0.22 + Math.sin(t * 3.4 + s) * 0.03, armZ + 0.18, false);
        handShard.rotation.y = t * 2.8 * s;
      }

      // Парящие витражные перья-осколки за спиной
      const plumeWave = isDead ? 0 : Math.sin(t * (isWin ? 6.0 : 3.2));
      for (const s of [-1, 1]) {
        const tiers = [
          { ox: 0.48, oy: 0.46, oz: -0.32, len: 0.72, w: 0.14, rz: 0.56, ry: 0.38 },
          { ox: 0.62, oy: 0.22, oz: -0.36, len: 0.62, w: 0.12, rz: 0.92, ry: 0.32 },
          { ox: 0.5, oy: -0.02, oz: -0.34, len: 0.48, w: 0.1, rz: 1.24, ry: 0.26 },
        ];
        tiers.forEach((ft, fi) => {
          const lag = isDead ? 0 : Math.sin(t * 3.2 - fi * 0.55) * 0.12;
          const px = s * (ft.ox + lag * 0.16);
          const py = ft.oy + lag * 0.18;
          const quill = this.addPart(g, this.geo.octa, obs, ft.w, ft.len * 0.54, 0.055, px, py, ft.oz);
          quill.rotation.z = -s * (ft.rz + plumeWave * 0.12);
          quill.rotation.y = s * ft.ry;
          const edge = this.addPart(g, this.geo.octa, fi === 0 ? amber : magma, ft.w * 0.55, ft.len * 0.48, 0.065, px + s * 0.03, py + 0.03, ft.oz + 0.02, false);
          edge.rotation.z = quill.rotation.z;
          edge.rotation.y = quill.rotation.y;
        });
      }

      const halo = this.addPart(g, this.geo.torus, trimGold, 0.44, 0.44, 0.44, 0, 0.62, -0.36, false);
      halo.rotation.z = t * 1.4;
      if (!isDead) {
        const levR = 0.46 + plumeWave * 0.04;
        const levRing = this.addPart(root, this.geo.torusThin, magma, levR, levR, levR, 0, -0.62, 0, false);
        levRing.rotation.x = Math.PI / 2;
        levRing.rotation.z = -t * 1.8;
      }
    } else if (charId === "thornweaver") {
      // Вереск — лесной друид в листовой мантии с резной деревянной маской, оленьими рогами и венцом спор
      const moss = hMat("#223f2b", { rough: 0.94 });
      const leaf = hMat("#3d7047", { rough: 0.9 });
      const bark = hMat("#54351e", { rough: 0.93 });
      const darkBark = hMat("#331f11", { rough: 0.95 });
      const coal = hMat("#101a12", { smooth: true, rough: 0.5 });
      const spore = hMat("#70e000", { emissive: "#70e000", emissiveInt: 1.45, smooth: true });
      const mint = hMat("#c7f9cc", { emissive: "#80ed99", emissiveInt: 1.25, smooth: true });

      // Моховой плащ, переплетённый корневой пояс с капсулами спор и сердце-семя на груди
      this.addPart(g, this.geo.cone, moss, 0.9, 0.88, 0.9, 0, -0.15, 0);
      this.addPart(g, this.geo.cyl, darkBark, 0.34, 0.44, 0.32, 0, -0.12, 0);
      const sash = this.addPart(g, this.geo.torus, bark, 0.36, 0.36, 0.36, 0, -0.19, 0, false);
      sash.rotation.x = Math.PI / 2;
      const seedS = 0.095 + (isDead ? 0 : Math.sin(t * 3.5) * 0.014);
      this.addPart(g, this.geo.octa, spore, seedS, seedS * 1.4, seedS * 0.65, 0, -0.02, 0.34, false);

      // Шестилепестковая листовая накидка на плечи
      for (let k = 0; k < 6; k++) {
        const la = (k * Math.PI * 2) / 6 + Math.PI / 6;
        const petal = this.addPart(
          g,
          this.geo.octa,
          k % 2 === 0 ? leaf : moss,
          0.2,
          0.26,
          0.075,
          Math.cos(la) * 0.34,
          0.09,
          Math.sin(la) * 0.34,
        );
        petal.rotation.y = -la + Math.PI / 2;
        petal.rotation.x = 0.52;
      }

      // Гладкий скруглённый капюшон из мха, резная маска из коры и скошенные споровые глаза
      this.addPart(g, this.geo.sphere, moss, 0.43, 0.44, 0.43, 0, 0.41, -0.04);
      this.addPart(g, this.geo.sphere, moss, 0.32, 0.3, 0.32, 0, 0.35, -0.18);
      this.addPart(g, this.geo.sphere, coal, 0.34, 0.34, 0.33, 0, 0.4, 0.09);
      const cowlRimT = this.addPart(g, this.geo.torusThin, leaf, 0.32, 0.32, 0.32, 0, 0.38, 0.265, false);
      cowlRimT.rotation.x = -0.15;
      this.addPart(g, this.geo.octa, bark, 0.24, 0.25, 0.12, 0, 0.38, 0.31);
      this.addPart(g, this.geo.box, darkBark, 0.048, 0.27, 0.055, 0, 0.39, 0.415, false);

      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, spore, 0.086, 0.048, 0.05, s * 0.13, 0.4, 0.388, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.42;
        eye.rotation.z = -s * 0.24;
        // Ветвистые оленьи рога из 3 сегментов с листьями и светящимися споровыми бутонами
        const antBase = this.addPart(g, this.geo.cyl, bark, 0.048, 0.42, 0.048, s * 0.26, 0.74, 0);
        antBase.rotation.z = -s * 0.52;
        const antTop = this.addPart(g, this.geo.cyl, bark, 0.036, 0.36, 0.036, s * 0.44, 0.98, 0.03);
        antTop.rotation.z = -s * 0.22;
        const tine = this.addPart(g, this.geo.cyl, darkBark, 0.03, 0.24, 0.03, s * 0.34, 0.96, 0.05);
        tine.rotation.z = s * 0.48;
        const tuft = this.addPart(g, this.geo.octa, leaf, 0.085, 0.14, 0.05, s * 0.41, 0.88, 0.06, false);
        tuft.rotation.z = -s * 0.7;
        const spR = isDead ? 0.07 : 0.075 + Math.sin(t * 3.4 + s * 1.5) * 0.018;
        const spTip = this.addPart(g, this.geo.octa, mint, spR, spR * 1.25, spR, s * 0.5, 1.16 + Math.sin(t * 2.6 + s) * 0.03, 0.05, false);
        spTip.rotation.y = t * 2.6 * s;
        // Поясные мешочки со спорами, руки с терновыми шипами
        this.addPart(g, this.geo.sphere, spore, 0.065, 0.085, 0.065, s * 0.32, -0.22 + Math.sin(t * 2.8 + s) * 0.02, 0.2, false);
        const armZ = isMenu ? Math.sin(t * 2.0 + s) * 0.05 : -walk * s;
        this.addPart(g, this.geo.cyl, bark, 0.09, 0.28, 0.09, s * 0.41, -0.14, armZ);
        const thorn = this.addPart(g, this.geo.cone, leaf, 0.11, 0.2, 0.11, s * 0.48, -0.18, armZ + 0.04, false);
        thorn.rotation.z = -s * 1.15;
      }

      // Корневой венец за спиной с 4 парящими огоньками спор
      const wreath = this.addPart(g, this.geo.torusThin, bark, 0.5, 0.5, 0.5, 0, 0.48, -0.36, false);
      wreath.rotation.z = isDead ? 0 : Math.sin(t * 1.1) * 0.14;
      for (let k = 0; k < 4; k++) {
        const wa = t * 1.3 + (k * Math.PI) / 2;
        const mote = this.addPart(g, this.geo.octa, k % 2 === 0 ? spore : mint, 0.065, 0.085, 0.065, Math.cos(wa) * 0.5, 0.48 + Math.sin(wa) * 0.5, -0.34, false);
        mote.rotation.y = t * 3.0;
      }

      // Живой посох терний слева с развилкой, вращающимся бутоном и кольцом спор
      const staffY = isWin ? 0.16 : Math.sin(t * 1.8) * 0.035;
      this.addPart(g, this.geo.cyl, bark, 0.048, 1.0, 0.048, -0.52, staffY, 0.18);
      for (const fs of [-1, 1]) {
        const prong = this.addPart(g, this.geo.cyl, darkBark, 0.03, 0.24, 0.03, -0.52 + fs * 0.1, staffY + 0.52, 0.18, false);
        prong.rotation.z = -fs * 0.45;
      }
      const budY = staffY + 0.6 + Math.sin(t * 3.2) * 0.06;
      const bud = this.addPart(g, this.geo.octa, spore, 0.14, 0.2, 0.14, -0.52, budY, 0.18, false);
      bud.rotation.y = t * 2.4;
      bud.rotation.z = Math.sin(t * 2.1) * 0.22;
      const budRing = this.addPart(g, this.geo.torusThin, mint, 0.24, 0.24, 0.24, -0.52, budY, 0.18, false);
      budRing.rotation.x = Math.PI / 2 + 0.38;
      budRing.rotation.y = -t * 2.0;
    } else if (charId === "mirage") {
      // Мираж — зеркальный ассасин в гранёной маске с двойным шарфом, кристальными клинками и призмой
      const cloth = hMat("#141e27", { rough: 0.88 });
      const scarf = hMat("#1b4d42", { rough: 0.9 });
      const obsidian = hMat("#222c38", { metal: 0.56, rough: 0.34 });
      const glass = hMat("#c7f9e8", { metal: 0.82, rough: 0.18 });
      const emerald = hMat("#34d399", { emissive: "#34d399", emissiveInt: 1.45, smooth: true });
      const glint = hMat("#d1fae5", { emissive: "#6ee7b7", emissiveInt: 1.3, smooth: true });

      // Спортивный силуэт, нагрудник из обсидиана, пояс с изумрудным ромбом и высокий шарф
      this.addPart(g, this.geo.cyl, cloth, 0.31, 0.52, 0.28, 0, -0.16, 0);
      this.addPart(g, this.geo.octa, obsidian, 0.34, 0.3, 0.26, 0, -0.04, 0.08);
      this.addPart(g, this.geo.cyl, obsidian, 0.34, 0.08, 0.31, 0, -0.26, 0);
      this.addPart(g, this.geo.octa, emerald, 0.075, 0.1, 0.06, 0, -0.26, 0.32, false);
      this.addPart(g, this.geo.cyl, scarf, 0.37, 0.14, 0.35, 0, 0.1, 0);
      const scarfWrap = this.addPart(g, this.geo.torus, scarf, 0.38, 0.38, 0.38, 0, 0.14, 0.01, false);
      scarfWrap.rotation.x = Math.PI / 2;

      // Двойной развевающийся раздвоенный шарф за спиной
      for (const s of [-1, 1]) {
        const tail = this.addPart(
          g,
          this.geo.box,
          scarf,
          0.15,
          0.62,
          0.055,
          s * 0.12,
          -0.14,
          -0.34 - Math.abs(walk) * 0.28,
        );
        tail.rotation.x = 0.3 + Math.sin(t * 4.8 + s * 0.9) * 0.15;
        tail.rotation.z = s * (0.14 + Math.sin(t * 2.7 + s) * 0.09);
        const tTip = this.addPart(
          g,
          this.geo.octa,
          emerald,
          0.075,
          0.12,
          0.04,
          s * 0.16,
          -0.44,
          -0.44 - Math.abs(walk) * 0.34,
          false,
        );
        tTip.rotation.x = tail.rotation.x;
      }

      // Фирменный гранёный капюшон ассасина, кристальная маска, скошенные глаза и боковые плавники
      this.addPart(g, this.geo.octa, cloth, 0.45, 0.46, 0.43, 0, 0.4, -0.02);
      const hood = this.addPart(g, this.geo.cone, cloth, 0.84, 0.58, 0.84, 0, 0.56, -0.14);
      hood.rotation.x = -0.42;
      this.addPart(g, this.geo.octa, glass, 0.31, 0.38, 0.22, 0, 0.4, 0.28);
      this.addPart(g, this.geo.box, obsidian, 0.05, 0.4, 0.07, 0, 0.41, 0.46, false);

      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, emerald, 0.092, 0.042, 0.05, s * 0.135, 0.41, 0.388, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.62;
        eye.rotation.z = -s * 0.26;
        const earFin = this.addPart(g, this.geo.octa, glass, 0.055, 0.28, 0.09, s * 0.37, 0.52, -0.06, false);
        earFin.rotation.z = -s * 0.52;
        earFin.rotation.x = -0.35;

        // Заострённые обсидиановые наплечники с зеркальной гранью, руки и лёгкие сапоги
        const pauld = this.addPart(g, this.geo.octa, obsidian, 0.2, 0.26, 0.16, s * 0.42, 0.08, 0);
        pauld.rotation.z = -s * 0.88;
        const pGlint = this.addPart(g, this.geo.octa, glass, 0.1, 0.22, 0.07, s * 0.46, 0.11, 0.04, false);
        pGlint.rotation.z = pauld.rotation.z;
        this.addPart(g, this.geo.cyl, cloth, 0.088, 0.28, 0.088, s * 0.39, -0.15, -walk * s);
        this.addPart(g, this.geo.cyl, emerald, 0.098, 0.05, 0.098, s * 0.39, -0.25, -walk * s, false);
        this.addPart(g, this.geo.cyl, cloth, 0.11, 0.26, 0.11, s * 0.15, -0.44, walk * s);
        this.addPart(g, this.geo.box, obsidian, 0.15, 0.09, 0.23, s * 0.15, -0.55, 0.04 + walk * s);

        // Парные гранёные зеркальные кинжалы со светящейся кромкой
        const dagWave = isDead ? 0 : Math.sin(t * 3.1 + s * 1.4) * 0.18;
        const dagPitch = (isWin ? 0.35 : 0.95) + dagWave;
        const dagRoll = s * (0.18 + Math.sin(t * 2.4) * 0.08);
        const dx = s * 0.47;
        const dy = -0.1 + dagWave * 0.2;
        const blade = this.addPart(g, this.geo.octa, glass, 0.065, 0.38, 0.045, dx, dy, 0.26);
        blade.rotation.x = dagPitch;
        blade.rotation.z = dagRoll;
        const edge = this.addPart(g, this.geo.octa, emerald, 0.036, 0.34, 0.055, dx + s * 0.02, dy + 0.01, 0.27, false);
        edge.rotation.x = dagPitch;
        edge.rotation.z = dagRoll;
        const guard = this.addPart(g, this.geo.box, obsidian, 0.14, 0.045, 0.06, dx, dy - 0.12, 0.14, false);
        guard.rotation.x = dagPitch;
        guard.rotation.z = dagRoll;
      }

      // Парящая зеркальная призма с 2 орбитальными осколками и кольцом преломления
      const pY = 0.54 + Math.sin(t * 3.5) * 0.09;
      const prism = this.addPart(g, this.geo.octa, glass, 0.17, 0.32, 0.17, 0, pY, -0.48, false);
      prism.rotation.y = t * 3.1;
      prism.rotation.x = Math.sin(t * 2.0) * 0.32;
      const refAura = this.addPart(g, this.geo.torusThin, emerald, 0.36, 0.36, 0.36, 0, pY, -0.48, false);
      refAura.rotation.x = Math.PI / 2 + 0.45;
      refAura.rotation.y = -t * 2.1;
      for (const s of [-1, 1]) {
        const sa = t * 2.6 + (s > 0 ? 0 : Math.PI);
        const shard = this.addPart(g, this.geo.octa, s > 0 ? glint : glass, 0.065, 0.18, 0.045, Math.cos(sa) * 0.42, pY + Math.sin(sa) * 0.18, -0.46 + Math.sin(sa) * 0.12, false);
        shard.rotation.z = sa;
      }
    } else if (charId === "volt_smith") {
      // Громобой — механик искр в медном шлеме, с динамо-ранцем, катушками Теслы и электро-ключом
      const copper = hMat("#9c5d2a", { metal: 0.72, rough: 0.34 });
      const darkCopper = hMat("#59341a", { metal: 0.6, rough: 0.44 });
      const brass = hMat("#e6b84c", { metal: 0.75, rough: 0.3 });
      const leather = hMat("#3f281a", { rough: 0.92 });
      const suit = hMat("#1b2738", { rough: 0.88 });
      const volt = hMat("#38bdf8", { emissive: "#38bdf8", emissiveInt: 1.55, smooth: true });
      const spark = hMat("#e0f2fe", { emissive: "#7dd3fc", emissiveInt: 1.4, smooth: true });

      // Комбинезон, фартук кузнеца, ремень и нагрудный дуговой конденсатор
      this.addPart(g, this.geo.cyl, suit, 0.38, 0.54, 0.35, 0, -0.15, 0);
      this.addPart(g, this.geo.box, leather, 0.42, 0.5, 0.09, 0, -0.21, 0.33);
      this.addPart(g, this.geo.cyl, copper, 0.41, 0.09, 0.38, 0, -0.23, 0);
      this.addPart(g, this.geo.box, brass, 0.15, 0.11, 0.08, 0, -0.23, 0.38, false);
      const gaugeRim = this.addPart(g, this.geo.torus, brass, 0.13, 0.13, 0.13, 0, -0.02, 0.38, false);
      gaugeRim.rotation.z = t * 1.6;
      const gPulse = 0.075 + (isDead ? 0 : Math.sin(t * 6.0) * 0.014);
      this.addPart(g, this.geo.sphere, volt, gPulse, gPulse, gPulse * 0.6, 0, -0.02, 0.39, false);

      // Клёпаный медный водолазно-сварочный шлем с гребнем и дуговым визором
      const neckSeal = this.addPart(g, this.geo.torus, darkCopper, 0.41, 0.41, 0.41, 0, 0.12, 0, false);
      neckSeal.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.sphere, copper, 0.45, 0.45, 0.44, 0, 0.4, 0);
      this.addPart(g, this.geo.box, brass, 0.075, 0.14, 0.36, 0, 0.79, -0.01, false);
      this.addPart(g, this.geo.box, leather, 0.54, 0.075, 0.2, 0, 0.52, 0.37);
      this.addPart(g, this.geo.box, darkCopper, 0.52, 0.18, 0.14, 0, 0.4, 0.38, false);
      this.addPart(g, this.geo.box, volt, 0.43, 0.11, 0.08, 0, 0.4, 0.44, false);
      this.addPart(g, this.geo.box, spark, 0.32, 0.04, 0.06, 0, 0.4, 0.47, false);

      // Динамо-аккумулятор за спиной с 2 латунными баллонами и плазменным стержнем
      this.addPart(g, this.geo.box, darkCopper, 0.46, 0.48, 0.24, 0, -0.06, -0.36);
      const coreH = 0.34 + (isDead ? 0 : Math.sin(t * 5.2) * 0.05);
      this.addPart(g, this.geo.cyl, volt, 0.085, coreH, 0.085, 0, -0.06, -0.49, false);
      for (const cy of [-0.14, 0.04]) {
        const cr = this.addPart(g, this.geo.torusThin, brass, 0.115, 0.115, 0.115, 0, cy, -0.49, false);
        cr.rotation.x = Math.PI / 2;
      }

      for (const s of [-1, 1]) {
        // Боковые клеммы на шлеме и батареи на ранце
        const ear = this.addPart(g, this.geo.cyl, brass, 0.11, 0.09, 0.11, s * 0.45, 0.4, 0.02, false);
        ear.rotation.z = Math.PI / 2;
        this.addPart(g, this.geo.cyl, brass, 0.08, 0.38, 0.08, s * 0.18, -0.06, -0.44, false);

        // Плечевые катушки Теслы с 3 медными кольцами трансформатора и искровыми сферами
        const coil = this.addPart(g, this.geo.cyl, copper, 0.08, 0.48, 0.08, s * 0.48, 0.28, -0.14);
        coil.rotation.z = -s * 0.2;
        for (let ri = 0; ri < 3; ri++) {
          const ry = 0.16 + ri * 0.13;
          const tr = this.addPart(g, this.geo.torusThin, brass, 0.135, 0.135, 0.135, s * (0.46 + ri * 0.024), ry, -0.14, false);
          tr.rotation.x = Math.PI / 2;
          tr.rotation.y = -s * 0.2;
        }
        const orbR = isDead ? 0.11 : 0.115 + Math.abs(Math.sin(t * 7.5 + s * 1.3)) * 0.03;
        const orbY = 0.56 + Math.sin(t * 8 + s) * 0.035;
        this.addPart(g, this.geo.sphere, volt, orbR, orbR, orbR, s * 0.53, orbY, -0.14, false);
        const arcHalo = this.addPart(g, this.geo.torusThin, spark, 0.18, 0.18, 0.18, s * 0.53, orbY, -0.14, false);
        arcHalo.rotation.x = t * 4.2 + s;
        arcHalo.rotation.y = t * 3.1;

        // Наплечники, руки и тяжёлые сапоги
        this.addPart(g, this.geo.sphere, copper, 0.18, 0.15, 0.18, s * 0.43, 0.06, 0.02);
        this.addPart(g, this.geo.cyl, suit, 0.095, 0.28, 0.095, s * 0.43, -0.15, -walk * s);
        this.addPart(g, this.geo.cyl, leather, 0.11, 0.09, 0.11, s * 0.43, -0.26, -walk * s, false);
        this.addPart(g, this.geo.cyl, suit, 0.11, 0.28, 0.11, s * 0.16, -0.44, walk * s);
        this.addPart(g, this.geo.box, leather, 0.17, 0.1, 0.25, s * 0.16, -0.55, 0.04 + walk * s);
      }

      // Заряженный дуговой гаечный ключ-молот в правой руке с парящей искрой между зубцами
      const wSwing = isDead ? 0 : Math.sin(t * 2.5) * 0.08;
      const wY = isWin ? 0.16 : -0.02;
      const wHaft = this.addPart(g, this.geo.cyl, darkCopper, 0.045, 0.78, 0.045, 0.52, wY, 0.24);
      wHaft.rotation.x = 0.28 + wSwing;
      this.addPart(g, this.geo.box, copper, 0.26, 0.1, 0.12, 0.52, wY + 0.36, 0.34 + wSwing * 0.3, false);
      for (const ps of [-1, 1]) {
        this.addPart(g, this.geo.box, brass, 0.065, 0.18, 0.1, 0.52 + ps * 0.1, wY + 0.48, 0.36 + wSwing * 0.32, false);
      }
      const wSpark = this.addPart(g, this.geo.octa, spark, 0.075, 0.075, 0.075, 0.52, wY + 0.49, 0.36 + wSwing * 0.32, false);
      wSpark.rotation.y = t * 6.0;
      wSpark.rotation.x = t * 4.5;
    } else if (charId === "stargazer") {
      // Астра — звездочёт бездны в звёздной мантии с двухосной астролябией, диадемой и астральным скипетром
      const robe = hMat("#22133b", { rough: 0.92 });
      const trim = hMat("#4b2780", { rough: 0.86 });
      const voidM = hMat("#0c061a", { smooth: true, rough: 0.45 });
      const gold = hMat("#ecc04d", { metal: 0.76, rough: 0.28 });
      const star = hMat("#e0aaff", { emissive: "#c77dff", emissiveInt: 1.5, smooth: true });
      const starWhite = hMat("#faf0ff", { emissive: "#e0aaff", emissiveInt: 1.4, smooth: true });

      // Звёздная мантия, золотая окантовка подола и вышитая стола с 3 звёздными камнями
      this.addPart(g, this.geo.cone, robe, 0.94, 0.92, 0.94, 0, -0.13, 0);
      const hemG = this.addPart(g, this.geo.torusThin, gold, 0.48, 0.48, 0.48, 0, -0.56, 0, false);
      hemG.rotation.x = Math.PI / 2;
      const stole = this.addPart(g, this.geo.box, gold, 0.15, 0.72, 0.075, 0, -0.13, 0.365);
      stole.rotation.x = -0.16;
      for (let gi = 0; gi < 3; gi++) {
        const gy = 0.04 - gi * 0.22;
        const gz = 0.385 + gi * 0.036;
        this.addPart(g, this.geo.octa, gi === 0 ? starWhite : star, 0.048, 0.065, 0.04, 0, gy, gz, false);
      }

      // Аметистовый воротник, золотой кант, крылатые эполеты и рукава
      this.addPart(g, this.geo.cyl, trim, 0.42, 0.14, 0.42, 0, 0.12, 0);
      const neckG = this.addPart(g, this.geo.torusThin, gold, 0.44, 0.44, 0.44, 0, 0.19, 0, false);
      neckG.rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        const sh = this.addPart(g, this.geo.octa, trim, 0.18, 0.32, 0.12, s * 0.45, 0.11, 0);
        sh.rotation.z = -s * 0.98;
        const shGold = this.addPart(g, this.geo.octa, gold, 0.09, 0.26, 0.08, s * 0.49, 0.14, 0.03, false);
        shGold.rotation.z = sh.rotation.z;
        const armZ = isMenu ? Math.sin(t * 2.0 + s) * 0.05 : -walk * s;
        this.addPart(g, this.geo.cyl, robe, 0.092, 0.29, 0.092, s * 0.41, -0.14, armZ);
        this.addPart(g, this.geo.cyl, gold, 0.102, 0.055, 0.102, s * 0.41, -0.25, armZ, false);
      }

      // Гладкий звёздный капюшон, золотая корона, парящая диадема-кольцо со звездой и сияющие глаза
      this.addPart(g, this.geo.sphere, robe, 0.44, 0.45, 0.44, 0, 0.42, -0.04);
      this.addPart(g, this.geo.sphere, robe, 0.33, 0.3, 0.33, 0, 0.35, -0.19);
      this.addPart(g, this.geo.sphere, voidM, 0.35, 0.35, 0.34, 0, 0.4, 0.09);
      const crownBand = this.addPart(g, this.geo.torusThin, gold, 0.37, 0.37, 0.37, 0, 0.67, -0.01, false);
      crownBand.rotation.x = Math.PI / 2 - 0.12;
      const cresY = 0.84 + Math.sin(t * 2.6) * 0.025;
      const cres = this.addPart(g, this.geo.torus, gold, 0.2, 0.2, 0.2, 0, cresY, 0.22, false);
      cres.rotation.z = 0.2 + Math.sin(t * 1.8) * 0.16;
      const browStar = this.addPart(g, this.geo.octa, starWhite, 0.075, 0.1, 0.075, 0, cresY, 0.22, false);
      browStar.rotation.y = t * 2.8;
      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, star, 0.086, 0.052, 0.05, s * 0.135, 0.4, 0.398, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.42;
        eye.rotation.z = -s * 0.18;
      }

      // Двухосная 3D-астролябия + орбитальная звезда и малая луна + левитирующее кольцо у ног
      const astro = this.addPart(g, this.geo.torus, gold, 0.68, 0.68, 0.68, 0, 0.42, 0, false);
      astro.rotation.x = Math.PI / 2 + 0.36 + Math.sin(t * 1.4) * 0.14;
      astro.rotation.y = t * 1.25;
      const astroInner = this.addPart(g, this.geo.torusThin, star, 0.54, 0.54, 0.54, 0, 0.42, 0, false);
      astroInner.rotation.x = Math.PI / 2 - 0.44 + Math.cos(t * 1.3) * 0.12;
      astroInner.rotation.y = -t * 1.6;

      const orbA = t * 2.3;
      const orbitS = this.addPart(
        g,
        this.geo.octa,
        gold,
        0.16,
        0.16,
        0.16,
        Math.cos(orbA) * 0.68,
        0.42 + Math.sin(orbA) * 0.24,
        Math.sin(orbA) * 0.68,
        false,
      );
      orbitS.rotation.y = t * 3.4;
      orbitS.rotation.x = t * 1.8;
      this.addPart(
        g,
        this.geo.sphere,
        starWhite,
        0.085,
        0.085,
        0.085,
        Math.cos(orbA + Math.PI) * 0.54,
        0.42 - Math.sin(orbA + Math.PI) * 0.2,
        Math.sin(orbA + Math.PI) * 0.54,
        false,
      );
      if (!isDead) {
        const levStar = this.addPart(root, this.geo.torusThin, star, 0.46, 0.46, 0.46, 0, -0.62, 0, false);
        levStar.rotation.x = Math.PI / 2;
        levStar.rotation.z = t * 1.4;
      }

      // Астральный скипетр в правой руке с кольцом и парящим кристаллом
      const scepY = isWin ? 0.16 : 0.02 + Math.sin(t * 1.9) * 0.03;
      this.addPart(g, this.geo.cyl, gold, 0.038, 0.94, 0.038, 0.52, scepY, 0.18);
      const sRing = this.addPart(g, this.geo.torus, gold, 0.17, 0.17, 0.17, 0.52, scepY + 0.58, 0.18, false);
      sRing.rotation.y = t * 1.6;
      const sGem = this.addPart(g, this.geo.octa, starWhite, 0.095, 0.14, 0.095, 0.52, scepY + 0.58, 0.18, false);
      sGem.rotation.y = -t * 3.0;
    } else if (charId === "frost_knight") {
      // Вьюга (frost_knight) — ледяной рыцарь в стальной кирасе с горжетом, короной кристаллов, резным щитом и копьём
      const steel = hMat("#3a6d8c", { metal: 0.72, rough: 0.3 });
      const darkBlue = hMat("#1a2f4a", { metal: 0.58, rough: 0.44 });
      const silver = hMat("#cbdce6", { metal: 0.78, rough: 0.24 });
      const cloak = hMat("#142238", { rough: 0.9 });
      const ice = hMat("#72efdd", { emissive: "#4cc9f0", emissiveInt: 1.4, smooth: true });
      const crystal = hMat("#caf0f8", { emissive: "#90e0ef", emissiveInt: 1.15, metal: 0.35, rough: 0.2 });
      const visor = hMat("#0a1424", { smooth: true, rough: 0.35 });
      const guardBob = isDead ? 0 : Math.sin(t * 1.8) * 0.035;

      // Плащ с серебряной каймой, профилированная кираса, горжет и пояс с ледяной пряжкой
      this.addPart(g, this.geo.cone, cloak, 0.92, 0.88, 0.86, 0, -0.17, -0.04);
      const hemF = this.addPart(g, this.geo.torusThin, silver, 0.45, 0.45, 0.45, 0, -0.57, -0.04, false);
      hemF.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, darkBlue, 0.38, 0.54, 0.34, 0, -0.12, 0);
      this.addPart(g, this.geo.octa, steel, 0.4, 0.23, 0.31, 0, -0.03, 0.05);
      const cGem = 0.09 + (isDead ? 0 : Math.sin(t * 3.4) * 0.012);
      this.addPart(g, this.geo.octa, ice, cGem, cGem * 1.45, cGem * 0.7, 0, -0.01, 0.35, false);
      this.addPart(g, this.geo.cyl, darkBlue, 0.41, 0.095, 0.38, 0, -0.25, 0);
      this.addPart(g, this.geo.box, silver, 0.16, 0.11, 0.08, 0, -0.25, 0.38, false);
      this.addPart(g, this.geo.octa, ice, 0.05, 0.05, 0.05, 0, -0.25, 0.425, false);
      const gorgetF = this.addPart(g, this.geo.torusThin, silver, 0.42, 0.42, 0.42, 0, 0.16, 0, false);
      gorgetF.rotation.x = Math.PI / 2;

      // Рыцарский шлем с серебряным ободом, гребнем, ледяной короной и скошенными глазами-ромбами
      const hRimF = this.addPart(g, this.geo.torusThin, silver, 0.43, 0.43, 0.43, 0, 0.24, 0, false);
      hRimF.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.sphere, steel, 0.42, 0.43, 0.41, 0, 0.42, 0);
      this.addPart(g, this.geo.box, silver, 0.06, 0.14, 0.34, 0, 0.8, -0.02, false);
      this.addPart(g, this.geo.box, visor, 0.5, 0.13, 0.14, 0, 0.42, 0.35, false);
      this.addPart(g, this.geo.cone, crystal, 0.15, 0.42, 0.15, 0, 0.93, 0.06, false);

      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, ice, 0.095, 0.048, 0.052, s * 0.135, 0.42, 0.422, false);
        eye.rotation.z = -s * 0.2;
        const sp = this.addPart(g, this.geo.cone, crystal, 0.125, 0.32, 0.125, s * 0.21, 0.85, 0.04, false);
        sp.rotation.z = -s * 0.28;
        // Многослойные стальные наплечники с ледяным шипом, наручами и сабатонами
        this.addPart(g, this.geo.sphere, steel, 0.22, 0.18, 0.22, s * 0.46, 0.08 + guardBob * 0.3, 0);
        const pRimF = this.addPart(g, this.geo.torusThin, silver, 0.2, 0.2, 0.2, s * 0.46, 0.0 + guardBob * 0.3, 0, false);
        pRimF.rotation.x = Math.PI / 2;
        const shSp = this.addPart(g, this.geo.cone, crystal, 0.12, 0.34, 0.12, s * 0.52, 0.23 + guardBob * 0.3, 0, false);
        shSp.rotation.z = -s * 0.52;
        const armZ = isMenu ? Math.sin(t * 2 + s) * 0.04 : -walk * s;
        this.addPart(g, this.geo.cyl, darkBlue, 0.1, 0.3, 0.1, s * 0.43, -0.15, armZ);
        this.addPart(g, this.geo.cyl, silver, 0.115, 0.07, 0.115, s * 0.43, -0.26, armZ, false);
        this.addPart(g, this.geo.cyl, darkBlue, 0.125, 0.26, 0.125, s * 0.16, -0.45, walk * s);
        this.addPart(g, this.geo.box, steel, 0.17, 0.1, 0.25, s * 0.16, -0.55, 0.04 + walk * s);
      }

      // Резной ледяной щит в стальной оправе слева
      const shY = -0.09 + guardBob;
      const shF = this.addPart(g, this.geo.octa, darkBlue, 0.1, 0.44, 0.34, -0.55, shY, 0.18);
      shF.rotation.y = 0.28;
      const shCoreF = this.addPart(g, this.geo.octa, crystal, 0.115, 0.34, 0.25, -0.57, shY, 0.19, false);
      shCoreF.rotation.y = 0.28;
      const shGemF = this.addPart(g, this.geo.octa, ice, 0.07, 0.14, 0.1, -0.6, shY, 0.21, false);
      shGemF.rotation.y = 0.28;

      // Ледяное копьё с серебряной гардой справа
      const lanceY = isWin ? 0.18 : 0.02 + Math.sin(t * 2.1) * 0.03;
      const lance = this.addPart(g, this.geo.cyl, darkBlue, 0.042, 1.04, 0.042, 0.53, lanceY, 0.2);
      lance.rotation.x = 0.22;
      const lGuard = this.addPart(g, this.geo.box, silver, 0.24, 0.055, 0.08, 0.53, lanceY + 0.44, 0.29, false);
      lGuard.rotation.x = 0.22;
      const tip = this.addPart(g, this.geo.cone, ice, 0.18, 0.46, 0.18, 0.53, lanceY + 0.66, 0.33, false);
      tip.rotation.x = 0.22;

      // Шестилучевой снежный нимб-кристалл за спиной
      const halo = this.addPart(g, this.geo.torusThin, ice, 0.56, 0.56, 0.56, 0, 0.44, -0.36, false);
      halo.rotation.z = t * 1.15;
      for (let k = 0; k < 6; k++) {
        const sa = t * 1.15 + (k * Math.PI) / 3;
        const spk = this.addPart(g, this.geo.octa, k % 2 === 0 ? crystal : ice, 0.055, 0.12, 0.04, Math.cos(sa) * 0.56, 0.44 + Math.sin(sa) * 0.56, -0.36, false);
        spk.rotation.z = sa - Math.PI / 2;
      }
    } else if (charId === "blood_reaper") {
      // Сангвин (blood_reaper) — жнец крови в багровом камзоле с золотым кантом, костяной полумаской и косой
      const cloak = hMat("#2b0a14", { rough: 0.92 });
      const crimson = hMat("#7a1026", { rough: 0.85 });
      const bone = hMat("#eadfd5", { rough: 0.78 });
      const iron = hMat("#1f1b24", { metal: 0.64, rough: 0.38 });
      const gold = hMat("#d9a145", { metal: 0.76, rough: 0.28 });
      const bloodGlow = hMat("#ff2a5f", { emissive: "#e63946", emissiveInt: 1.55, smooth: true });
      const shadow = hMat("#0d0408", { smooth: true, rough: 0.92 });

      // Камзол с золотым подолом, корсет-кираса, пояс с рубиновой пряжкой и высокий двойной воротник
      this.addPart(g, this.geo.cone, cloak, 0.92, 0.9, 0.86, 0, -0.17, -0.03);
      const hemB = this.addPart(g, this.geo.torusThin, gold, 0.45, 0.45, 0.45, 0, -0.58, -0.03, false);
      hemB.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, crimson, 0.36, 0.5, 0.32, 0, -0.09, 0);
      this.addPart(g, this.geo.cyl, iron, 0.39, 0.09, 0.36, 0, -0.24, 0);
      this.addPart(g, this.geo.box, gold, 0.15, 0.1, 0.08, 0, -0.24, 0.36, false);
      const bCore = 0.085 + (isDead ? 0 : Math.sin(t * 3.8) * 0.012);
      this.addPart(g, this.geo.octa, bloodGlow, bCore, bCore * 1.4, bCore * 0.7, 0, 0.04, 0.35, false);
      const colRimB = this.addPart(g, this.geo.torusThin, gold, 0.42, 0.42, 0.42, 0, 0.16, 0, false);
      colRimB.rotation.x = Math.PI / 2;
      const colL = this.addPart(g, this.geo.box, crimson, 0.075, 0.26, 0.28, -0.365, 0.29, -0.04);
      colL.rotation.z = 0.3;
      const colR = this.addPart(g, this.geo.box, crimson, 0.075, 0.26, 0.28, 0.365, 0.29, -0.04);
      colR.rotation.z = -0.3;

      // Голова жнеца: ровная симметричная готическая шляпа-шапка строго над золотым обручем + фирменная морда
      const faceDark = hMat("#22121a", { smooth: true, rough: 0.72 });
      this.addPart(g, this.geo.cyl, cloak, 0.165, 0.18, 0.165, 0, 0.2, 0);
      this.addPart(g, this.geo.sphere, faceDark, 0.345, 0.355, 0.345, 0, 0.43, 0);
      // Ровный центрированный купол шляпы (строго больше черепа над y=0.57, без просвечивания и пятен) + симметричный острый пик
      this.addPart(g, this.geo.sphere, cloak, 0.366, 0.255, 0.366, 0, 0.57, 0);
      const capPeak = this.addPart(g, this.geo.cone, cloak, 0.6, 0.44, 0.6, 0, 0.88, -0.015);
      capPeak.rotation.x = -0.06;
      for (const s of [-1, 1]) {
        const capFin = this.addPart(g, this.geo.cone, crimson, 0.13, 0.28, 0.13, s * 0.275, 0.72, -0.02);
        capFin.rotation.z = -s * 0.34;
      }
      // Золотой обруч с рубином на лбу строго по кромке шляпы
      const circletB = this.addPart(g, this.geo.torusThin, gold, 0.376, 0.376, 0.376, 0, 0.57, 0, false);
      circletB.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.octa, bloodGlow, 0.056, 0.088, 0.045, 0, 0.58, 0.348, false);
      // Фирменная готическая морда: острый костяной ромб-оскал с железным гребнем и парные щёчные клыки
      this.addPart(g, this.geo.octa, bone, 0.112, 0.062, 0.052, 0, 0.305, 0.315, false);
      this.addPart(g, this.geo.box, iron, 0.036, 0.135, 0.044, 0, 0.31, 0.36, false);

      for (const s of [-1, 1]) {
        const cheekFang = this.addPart(g, this.geo.octa, bone, 0.038, 0.022, 0.032, s * 0.215, 0.345, 0.268, false);
        cheekFang.rotation.y = s * 0.62;
        const eye = this.addPart(g, this.geo.octa, bloodGlow, 0.084, 0.044, 0.048, s * 0.122, 0.455, 0.322, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.38;
        eye.rotation.z = -s * 0.26;
        // Заострённые латные наплечники, рукава с золотыми наручами и сапоги
        const pauldB = this.addPart(g, this.geo.octa, iron, 0.19, 0.24, 0.17, s * 0.44, 0.07, 0);
        pauldB.rotation.z = -s * 0.9;
        const armZ = isMenu ? Math.sin(t * 2.4 + s) * 0.05 : -walk * s;
        this.addPart(g, this.geo.cyl, cloak, 0.095, 0.28, 0.095, s * 0.41, -0.14, armZ);
        this.addPart(g, this.geo.cyl, gold, 0.105, 0.06, 0.105, s * 0.41, -0.25, armZ, false);
        this.addPart(g, this.geo.cyl, iron, 0.115, 0.25, 0.115, s * 0.15, -0.45, walk * s);
        this.addPart(g, this.geo.box, cloak, 0.15, 0.09, 0.23, s * 0.15, -0.55, 0.04 + walk * s);
      }

      // Цельная изогнутая коса Жнеца в единой группе (без стыков, ступенек и артефактов)
      const scY = isWin ? 0.3 : 0.2 + Math.sin(t * 2.2) * 0.03;
      const scytheG = this.allocGroup();
      scytheG.position.set(0.57, scY, 0.16);
      scytheG.rotation.z = -0.08;
      this.addPart(scytheG, this.geo.cyl, iron, 0.04, 1.38, 0.04, 0, 0, 0);
      this.addPart(scytheG, this.geo.sphere, iron, 0.048, 0.048, 0.048, 0, 0.71, 0, false);
      this.addPart(scytheG, this.geo.cyl, gold, 0.064, 0.095, 0.064, 0, 0.61, 0, false);
      this.addPart(scytheG, this.geo.octa, bloodGlow, 0.068, 0.1, 0.068, 0, -0.71, 0, false);
      this.addPart(scytheG, this.geo.scytheBlade, bloodGlow, 1, 1, 1, 0, 0.66, 0, false);
      this.addPart(scytheG, this.geo.scytheSpine, iron, 1, 1, 1, 0, 0.66, 0);
      g.add(scytheG);

      // Багровый ореол и 2 орбитальных нетопыря за спиной
      const bHalo = this.addPart(g, this.geo.torusThin, bloodGlow, 0.52, 0.52, 0.52, 0, 0.44, -0.36, false);
      bHalo.rotation.z = -t * 1.1;
      for (let k = 0; k < 2; k++) {
        const a = t * 2.4 + k * Math.PI;
        const bat = this.addPart(g, this.geo.octa, bloodGlow, 0.11, 0.06, 0.15, Math.cos(a) * 0.56, 0.48 + Math.sin(t * 4 + k) * 0.08, -0.3 + Math.sin(a) * 0.18, false);
        bat.rotation.y = -a;
      }
    } else if (charId === "rune_golem") {
      // Монолит (rune_golem) — скульптурный рунный страж в едином стиле игры: каменная кираса с бронзой, купольный шлем, парящие наплечники и тотем-молот
      const stone = hMat("#505863", { rough: 0.86, metal: 0.28 });
      const darkStone = hMat("#2c313a", { rough: 0.9, metal: 0.24 });
      const bronze = hMat("#b58656", { metal: 0.72, rough: 0.34 });
      const gold = hMat("#e6b84c", { metal: 0.78, rough: 0.26 });
      const visor = hMat("#151920", { smooth: true, rough: 0.35 });
      const runeGlow = hMat("#ffd166", { emissive: "#f4a261", emissiveInt: 1.5, smooth: true });
      const hov = isDead ? 0 : Math.sin(t * 2.4) * 0.04;

      // Скульптурная каменная кираса, бронзовый пояс с рунической пряжкой и золотой горжет
      this.addPart(g, this.geo.cyl, darkStone, 0.41, 0.56, 0.36, 0, -0.14, 0);
      this.addPart(g, this.geo.octa, stone, 0.45, 0.28, 0.36, 0, -0.02, 0.04);
      const rGem = 0.115 + (isDead ? 0 : Math.sin(t * 3.2) * 0.014);
      this.addPart(g, this.geo.octa, runeGlow, rGem, rGem * 1.4, rGem * 0.7, 0, -0.01, 0.37, false);
      this.addPart(g, this.geo.cyl, bronze, 0.44, 0.11, 0.4, 0, -0.27, 0);
      this.addPart(g, this.geo.box, gold, 0.18, 0.12, 0.09, 0, -0.27, 0.4, false);
      const gorgetG = this.addPart(g, this.geo.torusThin, gold, 0.44, 0.44, 0.44, 0, 0.17, 0, false);
      gorgetG.rotation.x = Math.PI / 2;

      // Гранёно-купольный рунный шлем-монолит с золотым лбом, тёмным визором и скошенными янтарными глазами-ромбами
      this.addPart(g, this.geo.cyl, stone, 0.4, 0.4, 0.39, 0, 0.4, 0);
      this.addPart(g, this.geo.sphere, stone, 0.41, 0.26, 0.4, 0, 0.58, 0);
      const browBand = this.addPart(g, this.geo.torusThin, bronze, 0.43, 0.43, 0.43, 0, 0.56, 0, false);
      browBand.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.box, gold, 0.075, 0.24, 0.07, 0, 0.62, 0.39, false);
      this.addPart(g, this.geo.box, visor, 0.52, 0.13, 0.14, 0, 0.42, 0.35, false);

      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, runeGlow, 0.095, 0.052, 0.052, s * 0.14, 0.42, 0.425, false);
        eye.rotation.z = -s * 0.16;
        // Парящие гранёные каменные наплечники в золотых ободах
        const py = 0.17 + hov * s;
        const pauldron = this.addPart(g, this.geo.octa, stone, 0.24, 0.27, 0.24, s * 0.55, py, 0);
        pauldron.rotation.y = t * 1.1 * s;
        const pRing = this.addPart(g, this.geo.torusThin, gold, 0.24, 0.24, 0.24, s * 0.55, py, 0, false);
        pRing.rotation.x = Math.PI / 2;
        this.addPart(g, this.geo.octa, runeGlow, 0.085, 0.1, 0.085, s * 0.55, py, 0.2, false);
        // Массивные руки с латунными наручами, кулаками и тяжёлые каменные сабатоны
        const armZ = isMenu ? Math.sin(t * 1.8 + s) * 0.04 : -walk * s;
        this.addPart(g, this.geo.cyl, darkStone, 0.13, 0.32, 0.13, s * 0.49, -0.15, armZ);
        this.addPart(g, this.geo.cyl, bronze, 0.145, 0.08, 0.145, s * 0.49, -0.27, armZ, false);
        this.addPart(g, this.geo.octa, stone, 0.16, 0.15, 0.16, s * 0.49, -0.35, armZ + 0.04);
        this.addPart(g, this.geo.cyl, darkStone, 0.145, 0.28, 0.145, s * 0.19, -0.45, walk * s);
        this.addPart(g, this.geo.box, stone, 0.2, 0.11, 0.27, s * 0.19, -0.56, 0.05 + walk * s);
      }

      // Каменный рунический молот-тотем в правой руке
      const mSwing = isDead ? 0 : Math.sin(t * 2.0) * 0.06;
      const mY = isWin ? 0.14 : -0.02;
      const mHaft = this.addPart(g, this.geo.cyl, bronze, 0.048, 0.88, 0.048, 0.57, mY, 0.22);
      mHaft.rotation.x = 0.2 + mSwing;
      this.addPart(g, this.geo.box, stone, 0.32, 0.22, 0.24, 0.57, mY + 0.42, 0.3 + mSwing * 0.3);
      this.addPart(g, this.geo.box, runeGlow, 0.34, 0.065, 0.26, 0.57, mY + 0.42, 0.3 + mSwing * 0.3, false);

      // Вращающийся золотой рунический нимб с 4 рунами-кристаллами за спиной
      const rHalo = this.addPart(g, this.geo.torusThin, runeGlow, 0.62, 0.62, 0.62, 0, 0.4, -0.38, false);
      rHalo.rotation.z = -t * 0.9;
      for (let k = 0; k < 4; k++) {
        const ra = -t * 0.9 + (k * Math.PI) / 2;
        this.addPart(g, this.geo.octa, gold, 0.075, 0.11, 0.05, Math.cos(ra) * 0.62, 0.4 + Math.sin(ra) * 0.62, -0.38, false);
      }
    } else if (charId === "void_harbinger") {
      // Нуль (void_harbinger) — парящий вестник Бездны в мантии с золотой окантовкой, рогами в кольцах, третьим глазом и порталом
      const voidRobe = hMat("#140924", { rough: 0.88 });
      const violet = hMat("#3c096c", { rough: 0.78, emissive: "#5a189a", emissiveInt: 0.3 });
      const gold = hMat("#d9a145", { metal: 0.76, rough: 0.28 });
      const glow = hMat("#c77dff", { emissive: "#9d4edd", emissiveInt: 1.65, smooth: true });
      const crimson = hMat("#ff4d6d", { emissive: "#ff2a5f", emissiveInt: 1.75, smooth: true });
      const pitch = hMat("#05020a", { smooth: true, rough: 0.92 });

      // Мантия с аметистовым кантом подола, корсет, пояс с пустотной пряжкой и золотой горжет
      this.addPart(g, this.geo.cone, voidRobe, 0.9, 0.94, 0.88, 0, -0.17, 0);
      const hemV = this.addPart(g, this.geo.torusThin, glow, 0.45, 0.45, 0.45, 0, -0.6, 0, false);
      hemV.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, violet, 0.35, 0.48, 0.33, 0, -0.07, 0);
      this.addPart(g, this.geo.cyl, voidRobe, 0.38, 0.085, 0.36, 0, -0.23, 0);
      this.addPart(g, this.geo.octa, crimson, 0.085, 0.125, 0.07, 0, -0.02, 0.35, false);
      const gorgetV = this.addPart(g, this.geo.torusThin, gold, 0.42, 0.42, 0.42, 0, 0.16, 0, false);
      gorgetV.rotation.x = Math.PI / 2;

      // Остроконечный рваный капюшон Бездны — плотнее придвинут к лицу, чётко обрамляет все 3 глаза
      this.addPart(g, this.geo.hoodCowl, voidRobe, 0.81, 0.82, 0.83, 0, 0.515, 0.03);
      this.addPart(g, this.geo.sphere, pitch, 0.22, 0.31, 0.205, 0, 0.31, 0.015);

      const thirdEye = this.addPart(g, this.geo.octa, crimson, 0.054, 0.082, 0.042, 0, 0.44, 0.205, false);
      thirdEye.rotation.order = "YXZ";
      thirdEye.rotation.x = -0.26;
      for (const s of [-1, 1]) {
        const eye = this.addPart(g, this.geo.octa, glow, 0.072, 0.042, 0.045, s * 0.092, 0.34, 0.205, false);
        eye.rotation.order = "YXZ";
        eye.rotation.y = s * 0.42;
        eye.rotation.x = -0.05;
        eye.rotation.z = -s * 0.22;
        // Обсидиановые рога с золотыми кольцами-оковами, выходящие из граней капюшона
        const horn = this.addPart(g, this.geo.cone, violet, 0.122, 0.41, 0.122, s * 0.22, 0.7, -0.01);
        horn.rotation.z = -s * 0.48;
        const hRing = this.addPart(g, this.geo.torusThin, gold, 0.068, 0.068, 0.068, s * 0.21, 0.682, -0.01, false);
        hRing.rotation.x = Math.PI / 2;
        hRing.rotation.y = s * 0.48;
        // Заострённые пустотные наплечники, рукава с золотыми манжетами и парящие сферы Бездны в ладонях
        const shV = this.addPart(g, this.geo.octa, violet, 0.18, 0.28, 0.14, s * 0.44, 0.08, 0);
        shV.rotation.z = -s * 0.94;
        this.addPart(g, this.geo.cyl, voidRobe, 0.09, 0.26, 0.09, s * 0.4, -0.14, 0);
        this.addPart(g, this.geo.cyl, gold, 0.1, 0.055, 0.1, s * 0.4, -0.24, 0, false);
        const handY = -0.12 + Math.sin(t * 2.8 + s) * 0.055;
        const orbV = this.addPart(g, this.geo.octa, s > 0 ? glow : crimson, 0.11, 0.14, 0.11, s * 0.52, handY, 0.22, false);
        orbV.rotation.y = t * 3.0 * s;
      }

      // Двойной портал Бездны за спиной и кольцо левитации
      const portalCore = this.addPart(g, this.geo.sphere, pitch, 0.42, 0.42, 0.08, 0, 0.42, -0.38, false);
      portalCore.rotation.z = t;
      const pRing = this.addPart(g, this.geo.torus, glow, 0.6, 0.6, 0.6, 0, 0.42, -0.38, false);
      pRing.rotation.z = t * 1.6;
      const pRing2 = this.addPart(g, this.geo.torusThin, crimson, 0.76, 0.76, 0.76, 0, 0.42, -0.4, false);
      pRing2.rotation.z = -t * 1.1;
      pRing2.rotation.y = Math.sin(t * 1.8) * 0.32;
      if (!isDead) {
        const levRing = this.addPart(root, this.geo.torusThin, glow, 0.48, 0.48, 0.48, 0, -0.62, 0, false);
        levRing.rotation.x = Math.PI / 2;
        levRing.rotation.z = -t * 2.2;
      }
    } else {
      // Сольвер (alchemist) — мастер алхимии в фирменной зелёной каске с отогнутыми полями, 3D-очками, респиратором и алембиком
      const coat = hMat("#243329", { rough: 0.91 });
      const helmet = hMat("#283b2f", { metal: 0.38, rough: 0.52 });
      const leather = hMat("#4b301d", { rough: 0.92 });
      const iron = hMat("#1d2228", { metal: 0.56, rough: 0.44 });
      const brass = hMat("#e6b84c", { metal: 0.74, rough: 0.3 });
      const coal = hMat("#101712", { smooth: true, rough: 0.5 });
      const lens = hMat("#80ed99", { emissive: "#38b000", emissiveInt: 1.4, smooth: true });
      const amber = hMat("#ffb703", { emissive: "#ff9f1c", emissiveInt: 1.35, smooth: true });
      const vialBob = isDead ? 0 : Math.sin(t * 3.1) * 0.025;

      // Пальто, внутренний жилет, кожаная портупея и пояс с 3 покачивающимися зельями
      this.addPart(g, this.geo.cone, coat, 0.88, 0.84, 0.84, 0, -0.17, 0);
      this.addPart(g, this.geo.cyl, iron, 0.35, 0.48, 0.32, 0, -0.12, 0);
      const strap = this.addPart(g, this.geo.box, leather, 0.085, 0.58, 0.06, 0, -0.07, 0.34, false);
      strap.rotation.z = 0.62;
      this.addPart(g, this.geo.sphere, lens, 0.048, 0.068, 0.048, -0.11, -0.01, 0.37, false);
      this.addPart(g, this.geo.sphere, amber, 0.048, 0.068, 0.048, 0.09, -0.12, 0.37, false);
      this.addPart(g, this.geo.cyl, leather, 0.39, 0.1, 0.37, 0, -0.22, 0);
      this.addPart(g, this.geo.box, brass, 0.15, 0.11, 0.08, 0, -0.22, 0.38, false);
      this.addPart(g, this.geo.sphere, lens, 0.082, 0.115, 0.082, -0.29, -0.24 + vialBob, 0.25, false);
      this.addPart(g, this.geo.cyl, brass, 0.036, 0.05, 0.036, -0.29, -0.13 + vialBob, 0.25, false);
      this.addPart(g, this.geo.sphere, amber, 0.082, 0.115, 0.082, 0.29, -0.24 - vialBob, 0.25, false);
      this.addPart(g, this.geo.cyl, brass, 0.036, 0.05, 0.036, 0.29, -0.13 - vialBob, 0.25, false);

      // Кожаный воротник, фирменная алхимическая КАСКА с гладким куполом и отогнутыми полями, респиратор и 3D-латунные очки
      this.addPart(g, this.geo.cyl, leather, 0.42, 0.14, 0.4, 0, 0.11, 0);
      const colB = this.addPart(g, this.geo.torusThin, brass, 0.43, 0.43, 0.43, 0, 0.18, 0, false);
      colB.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.sphere, coal, 0.38, 0.38, 0.37, 0, 0.38, 0.04);
      // Гладкий купол каски (без острого торчка сверху!) + отогнутые поля-козырёк и латунный кант
      this.addPart(g, this.geo.sphere, helmet, 0.44, 0.39, 0.44, 0, 0.48, -0.02);
      const helmBrim = this.addPart(g, this.geo.cyl, helmet, 0.495, 0.055, 0.495, 0, 0.43, -0.03);
      helmBrim.rotation.x = -0.16;
      const helmEdge = this.addPart(g, this.geo.torusThin, brass, 0.515, 0.515, 0.515, 0, 0.43, -0.03, false);
      helmEdge.rotation.x = Math.PI / 2 - 0.16;
      // Маленькая латунная клёпка-эмблема на лбу каски
      this.addPart(g, this.geo.octa, brass, 0.055, 0.065, 0.04, 0, 0.63, 0.39, false);

      // Маска-респиратор с двумя боковыми латунными фильтрами
      this.addPart(g, this.geo.octa, leather, 0.26, 0.21, 0.18, 0, 0.28, 0.31);
      this.addPart(g, this.geo.box, iron, 0.13, 0.12, 0.08, 0, 0.28, 0.43, false);
      this.addPart(g, this.geo.box, leather, 0.46, 0.11, 0.1, 0, 0.41, 0.39, false);
      this.addPart(g, this.geo.box, brass, 0.1, 0.045, 0.06, 0, 0.41, 0.455, false);

      for (const s of [-1, 1]) {
        // Латунные 3D-ободки очков + изумрудные линзы (изогнуты по дуге лица)
        const gRim = this.addPart(g, this.geo.torus, brass, 0.125, 0.125, 0.125, s * 0.135, 0.41, 0.415, false);
        gRim.rotation.y = s * 0.36;
        const gLens = this.addPart(g, this.geo.sphere, lens, 0.088, 0.088, 0.05, s * 0.135, 0.41, 0.422, false);
        gLens.rotation.y = s * 0.36;
        // Боковые фильтры респиратора
        const filt = this.addPart(g, this.geo.cyl, brass, 0.075, 0.11, 0.075, s * 0.2, 0.28, 0.38, false);
        filt.rotation.z = s * 0.68;
        filt.rotation.x = 0.35;
        // Кожаные наплечники, руки с латунными наручами и сапоги
        const sh = this.addPart(g, this.geo.cone, leather, 0.28, 0.32, 0.28, s * 0.43, 0.06, 0);
        sh.rotation.z = -s * 0.94;
        const armZ = isMenu ? Math.sin(t * 2.1 + s) * 0.05 : -walk * s;
        this.addPart(g, this.geo.cyl, coat, 0.098, 0.28, 0.098, s * 0.41, -0.14, armZ);
        this.addPart(g, this.geo.cyl, brass, 0.108, 0.06, 0.108, s * 0.41, -0.25, armZ, false);
        this.addPart(g, this.geo.cyl, leather, 0.12, 0.25, 0.12, s * 0.16, -0.45, walk * s);
        this.addPart(g, this.geo.box, leather, 0.16, 0.09, 0.24, s * 0.16, -0.55, 0.04 + walk * s);
      }

      // Кислотная колба в правой руке (покачивается при ходьбе и в меню)
      const fBob = isDead ? 0 : Math.sin(t * 2.8) * 0.035;
      const handFlaskY = (isWin ? 0.05 : -0.22) + fBob;
      this.addPart(g, this.geo.sphere, lens, 0.12, 0.14, 0.12, 0.45, handFlaskY, 0.22, false);
      this.addPart(g, this.geo.cyl, brass, 0.048, 0.08, 0.048, 0.45, handFlaskY + 0.14, 0.22, false);
      this.addPart(g, this.geo.cyl, leather, 0.058, 0.04, 0.058, 0.45, handFlaskY + 0.19, 0.22, false);

      // Детализированный перегонный алембик за спиной с трубками, змеевиком и пузырьками пара
      const alPulse = isDead ? 1 : 1 + Math.sin(t * 3.6) * 0.06;
      this.addPart(g, this.geo.box, iron, 0.36, 0.44, 0.16, 0, -0.02, -0.32);
      this.addPart(g, this.geo.sphere, lens, 0.2 * alPulse, 0.23 * alPulse, 0.2 * alPulse, 0, -0.03, -0.43, false);
      const alBand = this.addPart(g, this.geo.torusThin, brass, 0.22, 0.22, 0.22, 0, -0.03, -0.43, false);
      alBand.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, brass, 0.075, 0.2, 0.075, 0, 0.2, -0.43, false);
      const coilTop = this.addPart(g, this.geo.torusThin, brass, 0.12, 0.12, 0.12, 0, 0.28, -0.43, false);
      coilTop.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, leather, 0.095, 0.055, 0.095, 0, 0.32, -0.43, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.cyl, brass, 0.038, 0.34, 0.038, s * 0.21, 0.02, -0.38, false);
      }
      if (!isDead) {
        for (let bi = 0; bi < 2; bi++) {
          const bp = (t * 0.55 + bi * 0.5) % 1;
          const bs = 0.055 * (1 - bp * 0.65);
          this.addPart(g, this.geo.sphere, lens, bs, bs, bs, Math.sin(t * 3 + bi * 2.4) * 0.06, 0.38 + bp * 0.38, -0.43, false);
        }
      }
    }

    if (p.flying && charId !== "pyro_glass" && charId !== "void_harbinger") {
      const wMat = hMat("#e8f4fa", {
        rough: 0.55,
        emissive: "#a8dadc",
        emissiveInt: 0.22,
      });
      const flap = Math.sin(t * (isWin ? 7.2 : 4.4));
      for (const s of [-1, 1]) {
        for (let fi = 0; fi < 3; fi++) {
          const lag = Math.sin(t * (isWin ? 7.2 : 4.4) - fi * 0.45);
          const fMesh = this.addPart(
            g,
            this.geo.octa,
            wMat,
            0.15 - fi * 0.02,
            0.56 - fi * 0.1,
            0.05,
            s * (0.52 + fi * 0.12),
            0.28 - fi * 0.16 + lag * 0.1,
            -0.28,
          );
          fMesh.rotation.z = -s * (0.72 + fi * 0.26 - flap * 0.22);
          fMesh.rotation.y = s * 0.28;
        }
      }
    }

    // 3D-анимация выпивания Нектара Пепла (поднятая янтарная фляга + аура исцеления)
    if (isDrinking) {
      const lift = Math.sin(drinkProg * Math.PI);
      const flaskBody = hMat("#ffb703", {
        emissive: "#ff9f1c",
        emissiveInt: 1.45,
        smooth: true,
      });
      const flaskNeck = hMat("#d97706", { metal: 0.55, rough: 0.35 });
      const fy = 0.06 + lift * 0.36;
      const fz = 0.42 + lift * 0.14;
      const bottle = this.addPart(g, this.geo.sphere, flaskBody, 0.16, 0.19, 0.16, 0.12 * (1 - lift), fy, fz, false);
      bottle.rotation.x = -lift * 1.15;
      const neck = this.addPart(g, this.geo.cyl, flaskNeck, 0.06, 0.14, 0.06, 0.12 * (1 - lift), fy + 0.14 * (1 - lift * 0.45), fz - lift * 0.12, false);
      neck.rotation.x = -lift * 1.15;
      const hr = 0.42 + drinkProg * 0.52;
      const healRing = this.addPart(
        root,
        this.geo.torusThin,
        this.getMat("#ffd166", {
          unlit: true,
          opacity: clamp(lift * 0.85, 0.1, 0.9),
        }),
        hr,
        hr,
        hr,
        0,
        -0.44 + drinkProg * 0.95,
        0,
        false,
      );
      healRing.rotation.x = Math.PI / 2;
    }

    // 3D-анимация выстрела героя (короткая вспышка заряда)
    if (shootFrac > 0.08 && !isMenu) {
      const flashCol = getActorBoltColor({ ...p, charId });
      const flScale = shootFrac * 0.28;
      const muzzle = this.addPart(
        g,
        this.geo.octa,
        this.getMat(flashCol, { unlit: true, opacity: clamp(shootFrac * 1.1, 0.2, 1) }),
        flScale,
        flScale,
        flScale * 1.5,
        shootHand * 0.14,
        0.2,
        0.56 + (1 - shootFrac) * 0.16,
        false,
      );
      muzzle.rotation.z = t * 14;
    }

    // 3D-анимация и модели способностей непосредственно на герое (работают в бою и на подиуме в меню)
    if (isCasting && !p.isGhost) {
      const abDef = ABILITIES_DB[castId];
      const abCol = (abDef && abDef.color) || "#ffd166";
      const cPulse = Math.sin(castProg * Math.PI);
      const cFade = clamp(1 - castProg * 0.85, 0.15, 1);

      if (castId === "acid_flask") {
        const fLift = Math.sin(castProg * Math.PI);
        const fz = 0.35 + castProg * 0.62;
        const fy = 0.24 + fLift * 0.42;
        const fl = this.addPart(g, this.geo.sphere, hMat("#70e000", { emissive: "#80ed99", emissiveInt: 1.5, smooth: true }), 0.16, 0.19, 0.16, 0.28 * (1 - castProg), fy, fz, false);
        fl.rotation.x = castProg * 5.2;
        this.addPart(g, this.geo.cyl, hMat("#e6b84c", { metal: 0.7, rough: 0.3 }), 0.055, 0.14, 0.055, 0.28 * (1 - castProg), fy + 0.14, fz, false);
      } else if (castId === "mercury_dash") {
        const mCol = hMat("#d8f3ff", { emissive: "#80ed99", emissiveInt: 1.2, opacity: cFade, smooth: true });
        for (let ri = 0; ri < 2; ri++) {
          const mr = this.addPart(root, this.geo.torusThin, mCol, 0.65 + ri * 0.22, 0.65 + ri * 0.22, 0.65 + ri * 0.22, 0, -0.1 + ri * 0.45, 0, false);
          mr.rotation.x = Math.PI / 2 + (ri ? 0.35 : -0.35);
          mr.rotation.z = t * 14 * (ri ? -1 : 1);
        }
      } else if (castId === "philosopher_transmute") {
        const gMat = hMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.5, opacity: cFade, smooth: true });
        const ring = this.addPart(root, this.geo.torusThin, gMat, 0.78 * (0.7 + cPulse * 0.4), 0.78 * (0.7 + cPulse * 0.4), 0.78, 0, 1.05 + cPulse * 0.15, 0, false);
        ring.rotation.x = Math.PI / 2;
        const tri = this.addPart(root, this.geo.octa, gMat, 0.28 * cPulse, 0.08, 0.28 * cPulse, 0, 1.08 + cPulse * 0.15, 0, false);
        tri.rotation.y = t * 8;
      } else if (castId === "bell_aegis") {
        const bMat = hMat("#e9c46a", { emissive: "#ffd166", emissiveInt: 1.1, opacity: 0.32 * cFade, smooth: true });
        this.addPart(root, this.geo.cone, bMat, 2.2, 1.75, 2.2, 0, 0.55 - castProg * 0.2, 0, false);
        const rim = this.addPart(root, this.geo.torus, hMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.4, opacity: cFade }), 1.12, 1.12, 1.12, 0, -0.3, 0, false);
        rim.rotation.x = Math.PI / 2;
      } else if (castId === "iron_toll") {
        const bMat = hMat("#f4a261", { emissive: "#ffd166", emissiveInt: 1.3, opacity: 0.85 * cFade, metal: 0.65, rough: 0.28 });
        const swingZ = Math.sin(castProg * Math.PI * 3) * 0.28;
        const bellTop = this.addPart(g, this.geo.cone, bMat, 1.15, 0.88, 1.15, 0, 1.45 + cPulse * 0.2, 0, false);
        bellTop.rotation.z = swingZ;
        const bRim = this.addPart(g, this.geo.torus, hMat("#ffd166", { emissive: "#ffd166", emissiveInt: 1.6, opacity: cFade }), 0.62, 0.62, 0.62, 0, 1.04 + cPulse * 0.2, 0, false);
        bRim.rotation.x = Math.PI / 2;
        bRim.rotation.y = swingZ;
        this.addPart(g, this.geo.sphere, hMat("#fff3b0", { unlit: true, opacity: cFade }), 0.16, 0.16, 0.16, Math.sin(swingZ) * 0.25, 0.96 + cPulse * 0.2, 0, false);
      } else if (castId === "bastion_oath") {
        const sMat = hMat("#e9c46a", { emissive: "#ff9f1c", emissiveInt: 1.35, opacity: 0.78 * cFade });
        const sc = 0.6 + cPulse * 0.6;
        this.addPart(g, this.geo.box, sMat, 0.92 * sc, 0.98 * sc, 0.08, 0, 0.18, 0.72 + castProg * 0.26, false);
        this.addPart(g, this.geo.octa, hMat("#fff3b0", { unlit: true, opacity: cFade }), 0.22 * sc, 0.3 * sc, 0.12, 0, 0.18, 0.78 + castProg * 0.26, false);
      } else if (castId === "time_snare") {
        const cMat = hMat("#72efdd", { emissive: "#4cc9f0", emissiveInt: 1.5, opacity: cFade, smooth: true });
        const dial = this.addPart(g, this.geo.torusThin, hMat("#ffd166", { emissive: "#ffd166", emissiveInt: 1.2, opacity: cFade }), 1.15 * (0.6 + cPulse * 0.55), 1.15 * (0.6 + cPulse * 0.55), 1.15, 0, 0.35, -0.35, false);
        dial.rotation.z = t * 5;
        const hand1 = this.addPart(g, this.geo.box, cMat, 0.07, 0.75, 0.05, 0, 0.58, -0.32, false);
        hand1.rotation.z = -castProg * Math.PI * 2;
        const hand2 = this.addPart(g, this.geo.box, hMat("#ffd166", { unlit: true, opacity: cFade }), 0.06, 0.52, 0.05, 0, 0.45, -0.3, false);
        hand2.rotation.z = castProg * Math.PI * 4;
      } else if (castId === "pendulum_ray") {
        const pAng = Math.sin(castProg * Math.PI * 2) * 0.55;
        const rod = this.addPart(g, this.geo.cyl, hMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.3 }), 0.04, 0.72, 0.04, Math.sin(pAng) * 0.2, 0.22, 0.68, false);
        rod.rotation.z = pAng;
        this.addPart(g, this.geo.sphere, hMat("#72efdd", { emissive: "#4cc9f0", emissiveInt: 1.8, smooth: true }), 0.22 * cPulse + 0.08, 0.22 * cPulse + 0.08, 0.22 * cPulse + 0.08, Math.sin(pAng) * 0.4, -0.1, 0.72, false);
      } else if (castId === "clock_rewind") {
        const rMat = hMat("#90e0ef", { emissive: "#4cc9f0", emissiveInt: 1.5, opacity: cFade, smooth: true });
        for (let ri = 0; ri < 2; ri++) {
          const tr = this.addPart(root, this.geo.torusThin, rMat, 0.85, 0.85, 0.85, 0, -0.1 + castProg * 0.8 + ri * 0.28, 0, false);
          tr.rotation.x = Math.PI / 2 + (ri ? 0.45 : -0.45);
          tr.rotation.y = -castProg * Math.PI * 4;
        }
      } else if (castId === "molten_lance") {
        const lMat = hMat("#ff7b00", { emissive: "#ffe066", emissiveInt: 1.7, opacity: cFade });
        const spear = this.addPart(g, this.geo.cone, lMat, 0.34, 1.35, 0.34, 0, 0.22, 0.82 + castProg * 0.45, false);
        spear.rotation.x = Math.PI / 2;
        this.addPart(g, this.geo.torusThin, hMat("#ffe066", { unlit: true, opacity: cFade }), 0.42 * cPulse, 0.42 * cPulse, 0.42, 0, 0.22, 0.62, false);
      } else if (castId === "cinder_ring") {
        const fMat = hMat("#ff595e", { emissive: "#ff9f1c", emissiveInt: 1.6, opacity: cFade });
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + castProg * 2.5;
          const rr = 0.55 + castProg * 0.85;
          const sh = this.addPart(g, this.geo.octa, fMat, 0.14, 0.26, 0.1, Math.cos(a) * rr, 0.18 + Math.sin(k + t * 8) * 0.12, Math.sin(a) * rr, false);
          sh.rotation.y = -a;
          sh.rotation.x = 0.6;
        }
      } else if (castId === "kiln_overdrive") {
        const kMat = hMat("#ffb703", { emissive: "#ff595e", emissiveInt: 1.8, opacity: cFade });
        for (let k = 0; k < 3; k++) {
          const a = (Math.PI * 2 * k) / 3 + t * 7;
          const pr = this.addPart(g, this.geo.octa, kMat, 0.16, 0.34, 0.16, Math.cos(a) * 0.72, 0.85 + Math.sin(t * 9 + k) * 0.14, Math.sin(a) * 0.72, false);
          pr.rotation.y = a;
        }
        const baseFlame = this.addPart(g, this.geo.cyl, hMat("#ff7b00", { unlit: true, opacity: 0.36 * cFade }), 0.75 * cPulse + 0.2, 1.5, 0.75 * cPulse + 0.2, 0, 0.25, 0, false);
        baseFlame.rotation.y = t * 6;
      } else if (castId === "briar_volley") {
        const vMat = hMat("#70e000", { emissive: "#38b000", emissiveInt: 1.35, opacity: cFade });
        for (const s of [-1, 0, 1]) {
          const th = this.addPart(g, this.geo.cone, vMat, 0.22, 0.88, 0.22, s * 0.34, 0.16, 0.68 + castProg * 0.3, false);
          th.rotation.x = Math.PI / 2;
          th.rotation.z = -s * 0.28;
        }
      } else if (castId === "spore_bloom") {
        const sMat = hMat("#b5e48c", { emissive: "#70e000", emissiveInt: 1.5, opacity: cFade, smooth: true });
        for (let k = 0; k < 5; k++) {
          const a = (Math.PI * 2 * k) / 5 + castProg * 2.2;
          const rr = 0.45 + castProg * 0.55;
          this.addPart(g, this.geo.sphere, sMat, 0.13 * cPulse + 0.04, 0.13 * cPulse + 0.04, 0.13 * cPulse + 0.04, Math.cos(a) * rr, 0.45 + castProg * 0.65 + (k % 2) * 0.18, Math.sin(a) * rr, false);
        }
      } else if (castId === "root_carapace") {
        const barkMat = hMat("#54351e", { rough: 0.85, opacity: cFade });
        const glowLeaf = hMat("#52b788", { emissive: "#70e000", emissiveInt: 1.2, opacity: cFade });
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + 0.2;
          const hRoot = 0.3 + cPulse * 1.05;
          const rt = this.addPart(g, this.geo.cone, barkMat, 0.22, hRoot, 0.22, Math.cos(a) * 0.82, -0.45 + hRoot * 0.48, Math.sin(a) * 0.82, false);
          rt.rotation.z = Math.cos(a) * 0.32;
          rt.rotation.x = -Math.sin(a) * 0.32;
          this.addPart(g, this.geo.octa, glowLeaf, 0.1, 0.16, 0.08, Math.cos(a) * 0.72, -0.42 + hRoot * 0.9, Math.sin(a) * 0.72, false);
        }
      } else if (castId === "prism_blink") {
        const pMat = hMat("#34d399", { emissive: "#6ee7b7", emissiveInt: 1.5, opacity: 0.55 * cFade });
        const prism = this.addPart(g, this.geo.octa, pMat, 0.88 * cPulse + 0.2, 1.35 * cPulse + 0.3, 0.88 * cPulse + 0.2, 0, 0.22, 0, false);
        prism.rotation.y = castProg * Math.PI * 3;
      } else if (castId === "shard_fan") {
        const sMat = hMat("#a7f3d0", { emissive: "#34d399", emissiveInt: 1.6, opacity: cFade });
        for (let k = -2; k <= 2; k++) {
          const ang = k * 0.34;
          const bld = this.addPart(g, this.geo.octa, sMat, 0.12, 0.05, 0.48, Math.sin(ang) * (0.68 + castProg * 0.32), 0.18, Math.cos(ang) * (0.68 + castProg * 0.32), false);
          bld.rotation.y = ang;
        }
      } else if (castId === "refraction") {
        const dMat = hMat("#6ee7b7", { emissive: "#34d399", emissiveInt: 1.25, opacity: 0.45 * cFade });
        for (const s of [-1, 1]) {
          this.addPart(g, this.geo.octa, dMat, 0.32, 0.72, 0.32, s * (0.62 + cPulse * 0.42), 0.18, -0.18, false);
        }
      } else if (castId === "arc_pylon") {
        const eMat = hMat("#38bdf8", { emissive: "#bae6fd", emissiveInt: 1.9, opacity: cFade, smooth: true });
        const orb = this.addPart(g, this.geo.sphere, eMat, 0.28 * cPulse + 0.08, 0.28 * cPulse + 0.08, 0.28 * cPulse + 0.08, 0, 1.22, 0, false);
        orb.rotation.y = t * 12;
        for (const s of [-1, 1]) {
          const bolt = this.addPart(g, this.geo.box, hMat("#e0f2fe", { unlit: true, opacity: cFade }), 0.06, 0.55, 0.06, s * 0.34, 0.92, 0, false);
          bolt.rotation.z = s * 0.58;
        }
      } else if (castId === "magnetic_pulse") {
        const mMat = hMat("#60a5fa", { emissive: "#38bdf8", emissiveInt: 1.5, opacity: cFade, smooth: true });
        for (let ri = 0; ri < 2; ri++) {
          const rSz = 1.45 - castProg * 0.75 + ri * 0.25;
          const ring = this.addPart(root, this.geo.torusThin, mMat, rSz, rSz, rSz, 0, 0.15 + ri * 0.35, 0, false);
          ring.rotation.x = Math.PI / 2;
        }
      } else if (castId === "overcharge_coil") {
        const oMat = hMat("#7dd3fc", { emissive: "#38bdf8", emissiveInt: 1.8, opacity: cFade, smooth: true });
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * 2 * k) / 4 + castProg * Math.PI * 3;
          this.addPart(g, this.geo.sphere, oMat, 0.14, 0.14, 0.14, Math.cos(a) * 0.85, 0.42 + Math.sin(a * 2) * 0.15, Math.sin(a) * 0.85, false);
        }
      } else if (castId === "gravity_well") {
        this.addPart(g, this.geo.sphere, hMat("#12061e", { rough: 0.2 }), 0.24 * cPulse + 0.08, 0.24 * cPulse + 0.08, 0.24 * cPulse + 0.08, 0, 1.25, 0, false);
        const acc = this.addPart(g, this.geo.torusThin, hMat("#c77dff", { emissive: "#e0aaff", emissiveInt: 1.8, opacity: cFade }), 0.55 * cPulse + 0.2, 0.55 * cPulse + 0.2, 0.55, 0, 1.25, 0, false);
        acc.rotation.x = Math.PI / 2 + 0.42;
        acc.rotation.z = t * 10;
      } else if (castId === "comet_rain") {
        const stMat = hMat("#f5c451", { emissive: "#ffe066", emissiveInt: 1.8, opacity: cFade });
        for (let k = 0; k < 3; k++) {
          const a = (Math.PI * 2 * k) / 3 + t * 5;
          const st = this.addPart(g, this.geo.octa, stMat, 0.16, 0.28, 0.16, Math.cos(a) * 0.65, 1.15 + castProg * 0.45, Math.sin(a) * 0.65, false);
          st.rotation.y = t * 8;
        }
      } else if (castId === "eclipse_nova") {
        this.addPart(g, this.geo.sphere, hMat("#140826", { rough: 0.25 }), 0.42 * cPulse + 0.15, 0.42 * cPulse + 0.15, 0.12, 0, 0.82, -0.45, false);
        const cor = this.addPart(g, this.geo.torus, hMat("#f5c451", { emissive: "#e0aaff", emissiveInt: 1.8, opacity: cFade }), 0.58 * cPulse + 0.22, 0.58 * cPulse + 0.22, 0.58, 0, 0.82, -0.45, false);
        cor.rotation.z = t * 7;
      } else if (castId === "glacier_lance") {
        // Удар рукоятью копья в пол -> иней у ног
        const iMat = hMat("#72efdd", { emissive: "#4cc9f0", emissiveInt: 1.7, opacity: cFade });
        for (let k = 0; k < 3; k++) {
          const sp = this.addPart(g, this.geo.cone, iMat, 0.16, 0.55 + k * 0.14, 0.16, (k - 1) * 0.24, -0.1 + cPulse * 0.18, 0.55 + k * 0.22, false);
          sp.rotation.x = 0.25;
        }
      } else if (castId === "blizzard_ward") {
        // Вращающиеся наклонные ленты снежной метели
        const swMat = hMat("#72efdd", { unlit: true, opacity: 0.85 * cFade });
        for (let ri = 0; ri < 2; ri++) {
          const swirl = this.addPart(root, this.geo.torusThin, swMat, 0.95 + ri * 0.24, 0.95 + ri * 0.24, 0.95, 0, 0.08 + ri * 0.42, 0, false);
          swirl.rotation.x = Math.PI / 2 + (ri ? -0.28 : 0.28);
          swirl.rotation.z = t * (ri ? -11 : 13);
        }
      } else if (castId === "permafrost_fall") {
        const ic = hMat("#caf0f8", { emissive: "#4cc9f0", emissiveInt: 1.8, opacity: cFade });
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * k) / 2 + t * 4;
          this.addPart(g, this.geo.cone, ic, 0.12, 0.42, 0.12, Math.cos(a) * 0.52, 1.05 + cPulse * 0.2, Math.sin(a) * 0.52, false);
        }
      } else if (castId === "crimson_scythe") {
        // Широкий дуговой размах косы вокруг корпуса
        const sMat = hMat("#ff2a5f", { emissive: "#ff4d6d", emissiveInt: 1.9, opacity: cFade });
        const swA = -1.6 + castProg * 4.4;
        const bld = this.addPart(g, this.geo.box, sMat, 0.92, 0.08, 0.24, Math.cos(swA) * 0.72, 0.16, Math.sin(swA) * 0.72, false);
        bld.rotation.y = -swA + 0.5;
      } else if (castId === "sanguine_call") {
        // Алые капли-кристаллы в ладонях без дубля сферы
        const rMat = hMat("#ff2a5f", { emissive: "#ff4d6d", emissiveInt: 1.8, opacity: cFade });
        for (const s of [-1, 1]) {
          const dr = this.addPart(g, this.geo.octa, rMat, 0.14, 0.26, 0.14, s * 0.62, 0.42 + cPulse * 0.28, 0.32, false);
          dr.rotation.y = t * 8;
        }
      } else if (castId === "bat_swarm") {
        // Взлетающие крылатые силуэты нетопырей вокруг плеч
        const bMat = hMat("#ff4d6d", { emissive: "#ff2a5f", emissiveInt: 1.6, opacity: cFade });
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * 2 * k) / 4 + castProg * 5.2;
          const bx = Math.cos(a) * (0.55 + castProg * 0.5);
          const bz = Math.sin(a) * (0.55 + castProg * 0.5);
          const by = 0.25 + castProg * 0.6 + Math.sin(t * 16 + k) * 0.12;
          const wing = this.addPart(g, this.geo.box, bMat, 0.34, 0.04, 0.12, bx, by, bz, false);
          wing.rotation.y = -a;
          wing.rotation.z = Math.sin(t * 22 + k) * 0.55;
        }
      } else if (castId === "seismic_slam") {
        const gMat = hMat("#f4a261", { emissive: "#ffd166", emissiveInt: 1.6, opacity: cFade });
        for (let k = -1; k <= 1; k++) {
          this.addPart(g, this.geo.box, gMat, 0.16, 0.22 * cPulse + 0.08, 0.36, k * 0.36, -0.32, 0.52 + castProg * 0.45, false);
        }
      } else if (castId === "rune_bastion") {
        // Поднятые руки с парящей золотой руной
        const rMat = hMat("#ffd166", { emissive: "#f4a261", emissiveInt: 1.8, opacity: cFade });
        const rn = this.addPart(g, this.geo.octa, rMat, 0.22, 0.44, 0.14, 0, 1.18 + cPulse * 0.22, 0.35, false);
        rn.rotation.y = t * 7;
      } else if (castId === "titan_shell") {
        // Массивный каменный клин-щит перед големом для тарана
        const tMat = hMat("#8d99ae", { emissive: "#f4a261", emissiveInt: 0.9, opacity: 0.92 * cFade });
        const ram = this.addPart(g, this.geo.box, tMat, 1.15, 1.05, 0.26, 0, 0.16, 0.78, false);
        ram.rotation.y = 0;
        this.addPart(g, this.geo.octa, hMat("#ffd166", { unlit: true, opacity: cFade }), 0.24, 0.42, 0.14, 0, 0.18, 0.96, false);
      } else if (castId === "void_rift") {
        // Резкий вертикальный разрез перед героем
        const sl = this.addPart(g, this.geo.octa, hMat("#ffffff", { unlit: true, opacity: cFade }), 0.08, 1.05 * cPulse + 0.2, 0.14, 0, 0.52, 0.65, false);
        sl.rotation.z = 0.22;
      } else if (castId === "null_step") {
        // Вертикальная портальная арка вокруг героя
        const nMat = hMat("#e0aaff", { emissive: "#ff4d6d", emissiveInt: 1.6, opacity: cFade, smooth: true });
        const portal = this.addPart(g, this.geo.torusThin, nMat, 0.72, 1.05, 0.72, 0, 0.38, 0.2, false);
        portal.rotation.z = t * 6;
      } else if (castId === "oblivion_ray") {
        // Вращающийся малый крест пустоты перед руками
        const oMat = hMat("#c77dff", { emissive: "#ff4d6d", emissiveInt: 1.9, opacity: cFade });
        const b1 = this.addPart(g, this.geo.box, oMat, 0.85, 0.08, 0.14, 0, 0.34, 0.76, false);
        const b2 = this.addPart(g, this.geo.box, oMat, 0.14, 0.08, 0.85, 0, 0.34, 0.76, false);
        b1.rotation.y = t * 12;
        b2.rotation.y = t * 12;
      }

      // Общее мягкое руническое кольцо каста у ног героя (на root — не наклоняется вместе с корпусом)
      const castRing = this.addPart(
        root,
        this.geo.torusThin,
        hMat(abCol, { emissive: abCol, emissiveInt: 1.35, opacity: 0.72 * cFade, smooth: true }),
        0.65 + castProg * 0.68,
        0.65 + castProg * 0.68,
        0.65,
        0,
        -0.46,
        0,
        false,
      );
      castRing.rotation.x = Math.PI / 2;
    }

    if (p.aegis && !isDead) {
      const halo = this.addPart(
        root,
        this.geo.torusThin,
        hMat("#ffd166", {
          emissive: "#ffd166",
          smooth: true,
        }),
        0.45,
        0.45,
        0.45,
        0,
        1.12,
        0,
        false,
      );
      halo.rotation.x = Math.PI / 2;
    }

    if (p.bkbTimer > 0 && !isDead) {
      this.addPart(
        root,
        this.geo.sphere,
        hMat("#e9c46a", { emissive: "#ffd166", opacity: 0.24 }),
        1.18,
        1.18,
        1.18,
        0,
        0.15,
        0,
        false,
      );
      const bkbRing = this.addPart(
        root,
        this.geo.torusThin,
        hMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.3, opacity: 0.72, smooth: true }),
        1.16,
        1.16,
        1.16,
        0,
        -0.25 + Math.sin(t * 5) * 0.14,
        0,
        false,
      );
      bkbRing.rotation.x = Math.PI / 2;
    }

    if (p.refractTimer > 0 && !p.isGhost && !isDead) {
      const refRing = this.addPart(
        root,
        this.geo.torusThin,
        hMat("#6ee7b7", {
          emissive: "#34d399",
          opacity: 0.72,
          smooth: true,
        }),
        1.05,
        1.05,
        1.05,
        0,
        0.25 + Math.sin(t * 6) * 0.12,
        0,
        false,
      );
      refRing.rotation.x = Math.PI / 2;
      const mShardMat = hMat("#a7f3d0", { emissive: "#34d399", emissiveInt: 1.2, opacity: 0.55 });
      for (let k = 0; k < 3; k++) {
        const a = t * 3.8 + (Math.PI * 2 * k) / 3;
        const sh = this.addPart(root, this.geo.octa, mShardMat, 0.14, 0.34, 0.08, Math.cos(a) * 0.96, 0.25 + Math.sin(t * 5 + k) * 0.1, Math.sin(a) * 0.96, false);
        sh.rotation.y = -a;
      }
    }

    if (p.mantleActive && !p.isGhost && !isDead) {
      const mRing = this.addPart(
        root,
        this.geo.torusThin,
        hMat("#90e0ef", {
          emissive: "#4cc9f0",
          opacity: 0.65,
          smooth: true,
        }),
        0.95,
        0.95,
        0.95,
        0,
        -0.32,
        0,
        false,
      );
      mRing.rotation.x = -Math.PI / 2;
    }

    if (p.counterTimer > 0 && !p.isGhost && !isDead) {
      const cRing = this.addPart(
        root,
        this.geo.torusThin,
        hMat("#72efdd", {
          emissive: "#ffd166",
          emissiveInt: 1.2,
          opacity: 0.85,
          smooth: true,
        }),
        1.12,
        1.12,
        1.12,
        0,
        -0.26,
        0,
        false,
      );
      cRing.rotation.x = -Math.PI / 2;
    }

    if (p.brimCharging && p.brimCharge > 0) {
      const bCol = getActorBeamPalette({ ...p, charId }).mid;
      const sz = 0.06 + p.brimCharge * 0.1;
      this.addPart(
        g,
        this.geo.sphere,
        hMat(bCol, {
          emissive: bCol,
          emissiveInt: 1.2,
          opacity: 0.88,
        }),
        sz,
        sz,
        sz,
        0,
        0.28,
        0.55,
        false,
      );
    }

    if (p.isGhost) {
      const ghostMat = hMat("#bde0fe", {
        emissive: "#4cc9f0",
        emissiveInt: 0.75,
        opacity: 0.48,
        rough: 0.25,
      });
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.material = ghostMat;
          obj.castShadow = false;
        }
      });
    }
    return root;
  }

  // --- 3D-МОДЕЛИ ВРАГОВ, БОССОВ ЭТАЖЕЙ И ФИНАЛЬНЫХ БОССОВ ---
  buildEnemy3D(e, p, t) {
    const g = this.allocGroup();
    const rad = e.r * this.scale;
    const flash = e.hitFlash > 0;
    const iced = !flash && e.slowTimer > 0;
    const poisoned = !flash && !iced && e.poisonTimer > 0;
    const col = (base) =>
      flash ? "#ffffff" : iced ? "#72efdd" : poisoned ? "#80ed99" : base;
    const moveSpdSq = (e.vx || 0) * (e.vx || 0) + (e.vy || 0) * (e.vy || 0);
    const rangedKinds =
      e.kind === "spitter" ||
      e.kind === "cultist" ||
      e.kind === "bone_archer" ||
      e.kind === "frost_wisp" ||
      e.kind === "cinder_imp" ||
      e.kind === "shadow_acolyte" ||
      e.kind === "void_eye" ||
      e.kind === "abyss_weaver";
    const aimAtPlayer =
      e.isBoss ||
      e.immobile ||
      (e.dashWindup || 0) > 0 ||
      (e.shootAnim || 0) > 0 ||
      (rangedKinds && (e.shootTimer || 9) < 0.52);
    const followMoveDir =
      !aimAtPlayer &&
      moveSpdSq > 320 &&
      e.kind !== "gaper" &&
      e.kind !== "void_eye";
    let faceA = followMoveDir
      ? Math.atan2(e.vx, e.vy)
      : Math.atan2(p.x - e.x, p.y - e.y);
    if (e._frozenT !== undefined) {
      if (e._frozenFaceA === undefined) e._frozenFaceA = faceA;
      faceA = e._frozenFaceA;
    } else if (e._frozenFaceA !== undefined) {
      delete e._frozenFaceA;
    }
    g.rotation.y = faceA;

    const eyeDark = this.getMat("#110a0d", { rough: 0.3 });
    const whiteMat = this.getMat("#f8f9fa", { rough: 0.4 });
    const eyeGlow = (c) =>
      this.getMat(c, { emissive: c, emissiveInt: 1.35 });

    if (e.isBoss && (e.burrowed || 0) > 0) {
      const dirt = this.getMat("#4a3728", { rough: 0.95 });
      const glow = this.getMat("#ff7b00", { emissive: "#ff595e", emissiveInt: 1.2 });
      const tremble = Math.sin(t * 28) * 0.08;
      this.addPart(g, this.geo.cone, dirt, rad * 1.15, 0.52, rad * 1.15, tremble, 0.26, 0);
      const r = this.addPart(
        g,
        this.geo.ring,
        this.getMat("#ff9f1c", { emissive: "#ff7b00", opacity: 0.75, side: THREE.DoubleSide }),
        rad * 1.25,
        rad * 1.25,
        1,
        0,
        0.1,
        0,
        false,
      );
      r.rotation.x = -Math.PI / 2;
      this.addPart(g, this.geo.octa, glow, 0.24, 0.24, 0.24, 0, 0.56 + Math.abs(tremble), 0, false);
      return g;
    }

    if (e.isFinalBoss || e.isBoss) {
      // Фактурные PBR-материалы уровня героев (трипланарная ткань/хитин и сатинированный металл)
      const bMat = (c, o = {}) => this.getMat(col(c), { ...o, hero: true });
      const bFix = (c, o = {}) => this.getMat(c, { ...o, hero: true });
      const bGlow = (c, em = c, emInt = 1.45, op = 1) =>
        this.getMat(c, { emissive: em, emissiveInt: emInt, opacity: op, hero: true, smooth: true });
      const breathB = Math.sin(t * 2.15 + (e.animOffset || 0));
      const p2Boost = e.phase2 ? 1.4 : 1.0;

      if (e.isFinalBoss) {
        if (e.bossStyle === "mother") {
          // ФИНАЛ I: МАТРИАРХ КОКОНА — императрица Улья в золочёном багровом коконе с бронёй, вуалью и 6 трёхсегментными лапами
          const cocoon = bMat("#6b1830", { rough: 0.74, emissive: e.phase2 ? "#ff2a5f" : "#3a0918", emissiveInt: e.phase2 ? 0.42 : 0.16 });
          const velvet = bMat("#3b0c1b", { rough: 0.88 });
          const chitin = bMat("#240914", { metal: 0.48, rough: 0.38 });
          const silk = bFix("#f3dce5", { rough: 0.72, opacity: 0.9 });
          const gold = bFix("#e6b84c", { metal: 0.78, rough: 0.26 });
          const darkGold = bFix("#8c6626", { metal: 0.66, rough: 0.38 });
          const eyeM = bGlow("#ff4d6d", "#ff2a5f", 1.6 * p2Boost);
          const coreM = bGlow("#ffccd5", "#ff4d6d", 1.4 * p2Boost);
          const hov = 1.26 + Math.sin(t * 2.3) * 0.13;
          const cy = rad * 1.18 + hov;
          const pulse = 1 + breathB * 0.035;

          // Многослойный царственный кокон с нижней хитиновой чашей и золотыми рёбрами
          this.addPart(g, this.geo.sphere, cocoon, rad * 0.84 * pulse, rad * 1.12, rad * 0.8 * pulse, 0, cy, 0);
          this.addPart(g, this.geo.cone, chitin, rad * 0.82, rad * 0.68, rad * 0.82, 0, cy - rad * 1.08, 0).rotation.x = Math.PI;
          this.addPart(g, this.geo.octa, eyeM, 0.24, 0.42, 0.24, 0, cy - rad * 1.42, 0, false);
          for (let k = 0; k < 4; k++) {
            const frac = (k - 1.5) * 0.32;
            const bR = rad * (0.88 - Math.abs(frac) * 0.24);
            const band = this.addPart(g, this.geo.torusThin, k % 2 === 0 ? gold : silk, bR, bR, bR, 0, cy + frac * rad, 0, false);
            band.rotation.x = Math.PI / 2 + (k % 2 ? 0.15 : -0.15);
          }
          // Вертикальные шёлковые нити-вуали, струящиеся вниз
          for (let k = 0; k < 6; k++) {
            const va = (k * Math.PI * 2) / 6 + Math.sin(t * 1.8 + k) * 0.08;
            const vStrip = this.addPart(g, this.geo.box, silk, 0.09, rad * 0.92, 0.04, Math.cos(va) * rad * 0.56, cy - rad * 1.18, Math.sin(va) * rad * 0.56, false);
            vStrip.rotation.y = -va;
            vStrip.rotation.z = Math.sin(t * 2.6 + k) * 0.12;
          }
          // Бронированный царский бюст, горжет и наплечники над коконом
          this.addPart(g, this.geo.cyl, velvet, rad * 0.54, rad * 0.56, rad * 0.48, 0, cy + rad * 0.88, 0.06);
          this.addPart(g, this.geo.octa, gold, rad * 0.26, rad * 0.34, 0.16, 0, cy + rad * 0.92, rad * 0.48, false);
          this.addPart(g, this.geo.octa, coreM, 0.15, 0.22, 0.1, 0, cy + rad * 0.92, rad * 0.56, false);
          const collar = this.addPart(g, this.geo.torus, gold, rad * 0.54, rad * 0.54, rad * 0.54, 0, cy + rad * 1.14, 0.04, false);
          collar.rotation.x = Math.PI / 2;
          // Скульптурная голова королевы, 5 глаз и зубчатая корона
          this.addPart(g, this.geo.sphere, chitin, rad * 0.38, rad * 0.42, rad * 0.38, 0, cy + rad * 1.46, 0.08);
          const crownBase = this.addPart(g, this.geo.torusThin, gold, rad * 0.42, rad * 0.42, rad * 0.42, 0, cy + rad * 1.72, 0.06, false);
          crownBase.rotation.x = Math.PI / 2;
          for (let k = 0; k < 5; k++) {
            const ca = ((k - 2) / 2) * 0.85;
            const hSp = k === 2 ? 0.54 : 0.38;
            const sp = this.addPart(g, this.geo.cone, gold, 0.11, hSp, 0.11, Math.sin(ca) * 0.42, cy + rad * 1.88 + (k === 2 ? 0.08 : 0), Math.cos(ca) * 0.34 + 0.06);
            sp.rotation.z = -ca * 0.32;
          }
          for (const [ex, ey, er] of [[-0.26, 0.04, 0.12], [0.26, 0.04, 0.12], [0, 0.2, 0.15], [-0.14, -0.1, 0.08], [0.14, -0.1, 0.08]]) {
            this.addPart(g, this.geo.octa, eyeM, er, er * 0.72, 0.09, ex, cy + rad * 1.46 + ey, rad * 0.44, false);
          }
          // Золотой ореол-паутина и 2 парящих веретена за спиной
          const webHalo = this.addPart(g, this.geo.torusThin, darkGold, rad * 1.05, rad * 1.05, rad * 1.05, 0, cy + rad * 1.25, -0.52, false);
          webHalo.rotation.z = t * 0.65;
          for (const s of [-1, 1]) {
            const spY = cy + rad * 0.95 + Math.sin(t * 3.1 + s) * 0.18;
            const spin = this.addPart(g, this.geo.octa, gold, 0.18, 0.52, 0.18, s * rad * 1.18, spY, -0.34, false);
            spin.rotation.y = t * 3.2 * s;
            this.addPart(g, this.geo.sphere, silk, 0.16, 0.22, 0.16, s * rad * 1.18, spY, -0.34, false);
            // Многослойные наплечники
            this.addPart(g, this.geo.sphere, chitin, 0.3, 0.24, 0.3, s * rad * 0.62, cy + rad * 1.06, 0.02);
            const shCrest = this.addPart(g, this.geo.cone, gold, 0.2, 0.42, 0.2, s * rad * 0.78, cy + rad * 1.2, 0.02, false);
            shCrest.rotation.z = -s * 0.72;
            // 3 сочленённых трёхсегментных лапы с золотыми суставами на каждую сторону
            for (let l = -1; l <= 1; l++) {
              const sw = Math.sin(t * 4.4 + l * 1.5 + s) * 0.14;
              const jx = s * rad * 0.76;
              const jy = cy + 0.12 + l * 0.12;
              const jz = l * 0.46;
              this.addPart(g, this.geo.sphere, gold, 0.15, 0.15, 0.15, jx, jy, jz);
              const fem = this.addPart(g, this.geo.cyl, chitin, 0.1, rad * 0.74, 0.1, jx + s * 0.32, jy + 0.24 + sw, jz);
              fem.rotation.z = -s * 0.96;
              this.addPart(g, this.geo.sphere, darkGold, 0.13, 0.13, 0.13, jx + s * 0.64, jy + 0.42 + sw, jz + 0.04);
              const tib = this.addPart(g, this.geo.cone, chitin, 0.16, rad * 1.05, 0.16, jx + s * 0.84, jy - 0.16 + sw * 0.6, jz + 0.1);
              tib.rotation.z = s * 0.24;
              tib.rotation.x = Math.PI;
              this.addPart(g, this.geo.cone, gold, 0.09, 0.26, 0.09, jx + s * 0.96, jy - 0.68 + sw * 0.6, jz + 0.12, false).rotation.x = Math.PI;
            }
          }
        } else if (e.bossStyle === "gwyn") {
          // ФИНАЛ II: СОЛЯРИС, КОРОЛЬ ПЕПЛА — венценосный монарх в рифлёных латах, царской мантии, с солнечной короной и пылающим двуручником
          const cloak = bMat("#301313", { rough: 0.9 });
          const tabard = bMat("#5c181d", { rough: 0.88 });
          const armor = bMat("#4a2d1f", { metal: 0.72, rough: 0.34 });
          const darkIron = bMat("#201a1e", { metal: 0.64, rough: 0.42 });
          const gold = bFix("#e6b84c", { metal: 0.8, rough: 0.24 });
          const solar = bGlow("#ffb703", "#ff7b00", 1.55 * p2Boost);
          const ember = bGlow("#ffe066", "#ff9f1c", 1.75 * p2Boost);
          const walk = Math.hypot(e.vx || 0, e.vy || 0) > 12 ? Math.sin(t * 7.2) * 0.16 : 0;

          // Сабатоны, поножи и царский пояс с расщеплённым табардом и мантией
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.cyl, darkIron, 0.2, 0.64, 0.2, s * rad * 0.3, 0.36, s * walk);
            this.addPart(g, this.geo.box, armor, 0.26, 0.16, 0.36, s * rad * 0.3, 0.08, 0.08 + s * walk);
            this.addPart(g, this.geo.octa, gold, 0.14, 0.16, 0.12, s * rad * 0.3, 0.52, 0.18 + s * walk, false);
            // Набедренные латные щитки
            const tas = this.addPart(g, this.geo.box, armor, 0.14, 0.56, 0.42, s * rad * 0.62, rad * 0.68, 0.04);
            tas.rotation.z = s * 0.24;
          }
          const cape = this.addPart(g, this.geo.cone, cloak, rad * 1.42, rad * 1.62, rad * 1.18, 0, rad * 0.84, -0.22);
          cape.rotation.x = 0.08;
          this.addPart(g, this.geo.box, tabard, rad * 0.56, rad * 0.92, 0.1, 0, rad * 0.56, rad * 0.44);
          this.addPart(g, this.geo.box, gold, rad * 0.58, 0.09, 0.12, 0, rad * 0.16, rad * 0.46, false);
          // Профилированная кираса, ремень с солнечной пряжкой и золотой горжет
          this.addPart(g, this.geo.cyl, darkIron, rad * 0.6, rad * 0.86, rad * 0.5, 0, rad * 1.18, 0);
          this.addPart(g, this.geo.octa, armor, rad * 0.68, rad * 0.52, rad * 0.52, 0, rad * 1.32, 0.06);
          this.addPart(g, this.geo.cyl, armor, rad * 0.64, 0.18, rad * 0.56, 0, rad * 0.88, 0);
          this.addPart(g, this.geo.box, gold, 0.32, 0.22, 0.12, 0, rad * 0.88, rad * 0.54, false);
          this.addPart(g, this.geo.octa, solar, 0.26, 0.34, 0.14, 0, rad * 1.34, rad * 0.54, false);
          this.addPart(g, this.geo.octa, ember, 0.12, 0.18, 0.09, 0, rad * 1.34, rad * 0.6, false);
          const gorget = this.addPart(g, this.geo.torus, gold, rad * 0.58, rad * 0.58, rad * 0.58, 0, rad * 1.66, 0, false);
          gorget.rotation.x = Math.PI / 2;
          // Многослойные королевские наплечники, руки и наручи
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, armor, 0.38, 0.3, 0.38, s * rad * 0.74, rad * 1.56, 0);
            const pRim = this.addPart(g, this.geo.torusThin, gold, 0.36, 0.36, 0.36, s * rad * 0.74, rad * 1.44, 0, false);
            pRim.rotation.x = Math.PI / 2;
            const pFin = this.addPart(g, this.geo.cone, gold, 0.22, 0.52, 0.22, s * rad * 0.88, rad * 1.8, 0, false);
            pFin.rotation.z = -s * 0.54;
            this.addPart(g, this.geo.cyl, darkIron, 0.16, 0.56, 0.16, s * rad * 0.78, rad * 1.18, s * 0.06);
            this.addPart(g, this.geo.cyl, gold, 0.18, 0.18, 0.18, s * rad * 0.78, rad * 0.96, s * 0.08, false);
          }
          // Величественный шлем с прорезью, тлеющими глазами и 7-зубцовой короной зари
          this.addPart(g, this.geo.cyl, armor, rad * 0.38, rad * 0.44, rad * 0.38, 0, rad * 1.98, 0);
          this.addPart(g, this.geo.sphere, armor, rad * 0.4, rad * 0.36, rad * 0.4, 0, rad * 2.18, 0);
          this.addPart(g, this.geo.box, darkIron, rad * 0.64, 0.16, 0.14, 0, rad * 2.02, rad * 0.34, false);
          this.addPart(g, this.geo.box, gold, 0.08, 0.48, 0.1, 0, rad * 2.14, rad * 0.4, false);
          for (const s of [-1, 1]) {
            const eye = this.addPart(g, this.geo.octa, ember, 0.13, 0.065, 0.07, s * 0.18, rad * 2.02, rad * 0.42, false);
            eye.rotation.z = -s * 0.2;
          }
          const cBand = this.addPart(g, this.geo.torusThin, gold, rad * 0.44, rad * 0.44, rad * 0.44, 0, rad * 2.28, 0, false);
          cBand.rotation.x = Math.PI / 2;
          for (let k = 0; k < 7; k++) {
            const ca = ((k - 3) / 3) * 1.18;
            const hSp = k === 3 ? 0.52 : k === 2 || k === 4 ? 0.4 : 0.3;
            const sp = this.addPart(g, this.geo.cone, k === 3 ? ember : gold, 0.11, hSp, 0.11, Math.sin(ca) * 0.46, rad * 2.46 + (k === 3 ? 0.08 : 0), Math.cos(ca) * 0.44, false);
            sp.rotation.z = -ca * 0.32;
          }
          // Двойной солнечный нимб с 12 лучами позади плеч
          const haloO = this.addPart(g, this.geo.torusThin, solar, rad * 1.14, rad * 1.14, rad * 1.14, 0, rad * 2.04, -0.52, false);
          haloO.rotation.z = t * 1.1;
          const haloI = this.addPart(g, this.geo.torusThin, gold, rad * 0.84, rad * 0.84, rad * 0.84, 0, rad * 2.04, -0.5, false);
          haloI.rotation.z = -t * 0.8;
          for (let k = 0; k < 12; k++) {
            const a = t * 1.1 + (k * Math.PI * 2) / 12;
            const rayL = k % 2 === 0 ? 0.52 : 0.32;
            const ray = this.addPart(g, this.geo.cone, k % 2 === 0 ? ember : solar, 0.11, rayL, 0.11, Math.cos(a) * rad * 1.22, rad * 2.04 + Math.sin(a) * rad * 1.22, -0.52, false);
            ray.rotation.z = a - Math.PI / 2;
          }
          // Пылающий королевский двуручник с гардой, рукоятью, навершием и раскалённой кромкой
          const swordG = this.allocGroup();
          swordG.position.set(rad * 0.86, rad * 1.05, 0.24);
          swordG.rotation.x = e.dashTimer > 0 ? 1.38 : 0.44 + Math.sin(t * 2.4) * 0.12;
          this.addPart(swordG, this.geo.cyl, darkIron, 0.09, 0.62, 0.09, 0, -0.32, 0);
          this.addPart(swordG, this.geo.octa, gold, 0.18, 0.18, 0.18, 0, -0.66, 0, false);
          this.addPart(swordG, this.geo.box, gold, 0.82, 0.14, 0.18, 0, 0.02, 0);
          for (const s of [-1, 1]) {
            const cg = this.addPart(swordG, this.geo.cone, gold, 0.14, 0.34, 0.14, s * 0.44, 0.1, 0, false);
            cg.rotation.z = -s * 0.9;
          }
          this.addPart(swordG, this.geo.box, armor, 0.12, rad * 2.15, 0.16, 0, rad * 1.12, 0);
          this.addPart(swordG, this.geo.box, solar, 0.24, rad * 2.22, 0.09, 0, rad * 1.15, 0, false);
          this.addPart(swordG, this.geo.cone, ember, 0.26, 0.56, 0.12, 0, rad * 2.52, 0, false);
          g.add(swordG);
        } else if (e.bossStyle === "ancient") {
          // ФИНАЛ III: АРХИТЕКТОР МОНОЛИТА — небесная обсерватория со ступенчатым алтарём, 3 гироскопами и 4 рунными пилонами
          const slate = bMat("#102133", { metal: 0.56, rough: 0.38 });
          const sapphire = bMat("#1c3f63", { metal: 0.62, rough: 0.28, emissive: "#0077b6", emissiveInt: 0.3 });
          const gold = bFix("#f5c451", { metal: 0.82, rough: 0.22 });
          const darkGold = bFix("#997324", { metal: 0.72, rough: 0.34 });
          const cyan = bGlow("#72efdd", "#4cc9f0", 1.55 * p2Boost);
          const starM = bGlow("#e0fbfc", "#ffffff", 1.8 * p2Boost);
          const hov = Math.sin(t * 2.1) * 0.16;

          // 3-ступенчатый астрономический постамент с золотым ободом и светящейся рунической канавкой
          this.addPart(g, this.geo.cyl, slate, rad * 1.26, 0.22, rad * 1.26, 0, 0.11, 0);
          const dRim1 = this.addPart(g, this.geo.torusThin, darkGold, rad * 1.28, rad * 1.28, rad * 1.28, 0, 0.22, 0, false);
          dRim1.rotation.x = Math.PI / 2;
          this.addPart(g, this.geo.cyl, sapphire, rad * 0.96, 0.22, rad * 0.96, 0, 0.32, 0);
          const dRim2 = this.addPart(g, this.geo.torusThin, cyan, rad * 0.98, rad * 0.98, rad * 0.98, 0, 0.43, 0, false);
          dRim2.rotation.x = Math.PI / 2;
          this.addPart(g, this.geo.cyl, slate, rad * 0.66, 0.16, rad * 0.66, 0, 0.5, 0);
          // Парящее кристаллическое ядро обсерватории в золотой оправе
          const coreY = rad * 1.62 + hov;
          const core = this.addPart(g, this.geo.octa, cyan, rad * 0.56, rad * 1.14, rad * 0.56, 0, coreY, 0);
          core.rotation.y = t * 1.1;
          const innerStar = this.addPart(g, this.geo.octa, starM, rad * 0.28, rad * 0.58, rad * 0.28, 0, coreY, 0, false);
          innerStar.rotation.y = -t * 2.4;
          // Верхняя и нижняя короны-иглы над и под ядром
          this.addPart(g, this.geo.cone, gold, 0.32, 0.56, 0.32, 0, coreY + rad * 1.38, 0, false);
          this.addPart(g, this.geo.cone, gold, 0.32, 0.52, 0.32, 0, coreY - rad * 1.32, 0, false).rotation.x = Math.PI;
          // 3 вложенных прецизионных кольца гироскопа с кардинальными узлами
          const g1 = this.addPart(g, this.geo.torus, gold, rad * 1.16, rad * 1.16, rad * 1.16, 0, coreY, 0, false);
          g1.rotation.set(t * 0.85, t * 0.65, 0);
          const g2 = this.addPart(g, this.geo.torusThin, cyan, rad * 1.46, rad * 1.46, rad * 1.46, 0, coreY, 0, false);
          g2.rotation.set(-t * 0.75 + 0.8, 0, t * 0.6);
          const g3 = this.addPart(g, this.geo.torusThin, darkGold, rad * 0.9, rad * 0.9, rad * 0.9, 0, coreY, 0, false);
          g3.rotation.set(Math.PI / 2 + Math.sin(t) * 0.3, -t * 1.2, 0.4);
          for (let k = 0; k < 4; k++) {
            const na = t * 1.4 + (k * Math.PI) / 2;
            this.addPart(g, this.geo.octa, gold, 0.16, 0.16, 0.16, Math.cos(na) * rad * 1.46, coreY + Math.sin(na) * rad * 0.55, Math.sin(na) * rad * 1.46, false);
          }
          // 4 орбитальных скульптурных пилона с золотыми навершиями, рунной полосой и эмиттером
          for (let k = 0; k < 4; k++) {
            const a = t * 0.82 + (k * Math.PI) / 2;
            const px = Math.cos(a) * (rad + 0.74);
            const pz = Math.sin(a) * (rad + 0.74);
            const py = rad * 1.05 + Math.sin(t * 2.5 + k) * 0.16;
            const pil = this.allocGroup();
            pil.position.set(px, py, pz);
            pil.rotation.y = -a;
            this.addPart(pil, this.geo.box, slate, 0.36, 1.22, 0.36, 0, 0, 0);
            this.addPart(pil, this.geo.box, gold, 0.42, 0.12, 0.42, 0, 0.62, 0);
            this.addPart(pil, this.geo.box, gold, 0.42, 0.12, 0.42, 0, -0.62, 0);
            this.addPart(pil, this.geo.box, cyan, 0.1, 0.92, 0.4, 0, 0, 0, false);
            const em = this.addPart(pil, this.geo.octa, starM, 0.18, 0.32, 0.18, 0, 0.92, 0, false);
            em.rotation.y = t * 3 + k;
            g.add(pil);
          }
        } else {
          // ФИНАЛ IV: АРХИВ БЕЗУМИЯ — реликвийный тессеракт в золотой оправе с 8 иллюминированными страницами и 3 глазами разлома
          const cubeM = bMat("#26103d", { metal: 0.46, rough: 0.34, emissive: "#7b2cbf", emissiveInt: 0.48 * p2Boost });
          const gold = bFix("#ecc04d", { metal: 0.8, rough: 0.24 });
          const cageM = bGlow("#e0aaff", "#c77dff", 1.25 * p2Boost, 0.65);
          const pageM = bFix("#f8edff", { rough: 0.72, emissive: "#c77dff", emissiveInt: 0.32, opacity: 0.94 });
          const hov = 0.64 + Math.sin(t * 2.7) * 0.16;
          const cy = rad * 1.28 + hov;
          const jx = Math.sin(t * 17) * 0.045;

          // Вращающийся куб-реликварий с золотыми рёбрами-скобами и внутренним ядром
          const cubeG = this.allocGroup();
          cubeG.position.set(jx, cy, 0);
          cubeG.rotation.set(Math.sin(t * 1.3) * 0.35, t * 0.85, Math.cos(t * 0.9) * 0.18);
          const cs = rad * 0.94;
          this.addPart(cubeG, this.geo.box, cubeM, cs, cs, cs, 0, 0, 0);
          this.addPart(cubeG, this.geo.box, gold, cs * 1.06, 0.12, cs * 1.06, 0, cs * 0.46, 0, false);
          this.addPart(cubeG, this.geo.box, gold, cs * 1.06, 0.12, cs * 1.06, 0, -cs * 0.46, 0, false);
          this.addPart(cubeG, this.geo.box, bGlow("#ff4d6d", "#ff2a5f", 1.5), 0.14, cs * 1.04, cs * 1.04, 0, 0, 0, false);
          g.add(cubeG);

          // Внешний вращающийся октаэдр-каркас и двойное искажённое кольцо
          const outer = this.addPart(g, this.geo.octa, cageM, rad * 1.26, rad * 1.26, rad * 1.26, 0, cy, 0, false);
          outer.rotation.set(-t * 0.6, -t * 1.1, 0.3);
          const ringV = this.addPart(g, this.geo.torusThin, gold, rad * 1.54, rad * 1.54, rad * 1.54, 0, cy, 0, false);
          ringV.rotation.set(Math.PI / 2 + Math.sin(t * 1.4) * 0.45, t * 1.2, 0);

          // 8 парящих иллюминированных страниц гримуара с золотой строкой
          for (let k = 0; k < 8; k++) {
            const a = t * 1.55 + (k * Math.PI * 2) / 8;
            const pG = this.allocGroup();
            pG.position.set(Math.cos(a) * (rad + 0.68), cy + Math.sin(t * 3.0 + k) * 0.32, Math.sin(a) * (rad + 0.68));
            pG.rotation.y = -a + Math.PI / 2;
            pG.rotation.z = Math.sin(t * 2.1 + k) * 0.24;
            this.addPart(pG, this.geo.box, pageM, 0.44, 0.6, 0.045, 0, 0, 0, false);
            this.addPart(pG, this.geo.box, gold, 0.32, 0.06, 0.055, 0, 0.14, 0, false);
            this.addPart(pG, this.geo.box, bGlow("#c77dff"), 0.28, 0.05, 0.055, 0, -0.06, 0, false);
            g.add(pG);
          }
          // 3 всевидящих ока безумия в золотых оправах со зрачками
          const eyeCols = ["#ff4d6d", "#ffd166", "#4cc9f0"];
          for (let k = 0; k < 3; k++) {
            const a = t * 2.1 + (k * Math.PI * 2) / 3;
            const ex = Math.cos(a) * 0.66;
            const ey = cy + Math.sin(a) * 0.48;
            const ez = rad * 0.84;
            this.addPart(g, this.geo.torusThin, gold, 0.24, 0.24, 0.24, ex, ey, ez - 0.02, false);
            this.addPart(g, this.geo.sphere, bGlow(eyeCols[k], eyeCols[k], 1.7), 0.18, 0.18, 0.12, ex, ey, ez, false);
            this.addPart(g, this.geo.box, eyeDark, 0.055, 0.2, 0.08, ex, ey, ez + 0.09, false);
          }
        }
      } else {
        const tier = e.floorTier || 0;
        if (tier === 0) {
          // ЭТАЖ I: МАТКА РЖАВЧИНЫ — бронированная королева-арахнид с латунными щитками, 5 кислотными железами и 6 трёхсегментными лапами
          const rust = bMat("#8c381c", { metal: 0.38, rough: 0.62, emissive: e.phase2 ? "#70e000" : null, emissiveInt: 0.22 });
          const plate = bMat("#4f1d0e", { metal: 0.56, rough: 0.44 });
          const brass = bFix("#d49b42", { metal: 0.76, rough: 0.28 });
          const legM = bMat("#2f1710", { metal: 0.42, rough: 0.58 });
          const acid = bGlow("#80ed99", "#70e000", 1.25 * p2Boost);
          const acidBright = bGlow("#ccff33", "#9ef01a", 1.65 * p2Boost);
          const pulse = 1 + Math.sin(t * 4.2) * 0.06;

          // Многослойная головогрудь с трёмя ступенчатыми хитиновыми щитками и латунными заклёпками
          this.addPart(g, this.geo.sphere, rust, rad * 0.78, rad * 0.58, rad * 0.84, 0, rad * 0.64, 0.26);
          this.addPart(g, this.geo.octa, plate, rad * 0.66, 0.28, rad * 0.74, 0, rad * 1.02, 0.22);
          this.addPart(g, this.geo.box, brass, 0.14, 0.22, rad * 0.72, 0, rad * 1.14, 0.2, false);
          // Кислотное брюшко-улей, стянутое 3 железными обручами с 5 светящимися железами
          this.addPart(g, this.geo.sphere, acid, rad * 0.74 * pulse, rad * 0.64, rad * 0.86 * pulse, 0, rad * 0.82, -rad * 0.66);
          for (const rz of [-0.36, -0.66, -0.96]) {
            const rib = this.addPart(g, this.geo.torusThin, plate, rad * 0.72 * pulse, rad * 0.62, rad * 0.68, 0, rad * 0.82, rad * rz);
            rib.rotation.y = 0;
          }
          for (const [px, py, pz, ps] of [
            [-0.42, 1.08, -0.64, 0.16],
            [0.42, 1.08, -0.64, 0.16],
            [-0.28, 1.22, -0.96, 0.14],
            [0.28, 1.22, -0.96, 0.14],
            [0, 1.32, -0.78, 0.19],
          ]) {
            this.addPart(g, this.geo.sphere, acidBright, ps * pulse, ps * pulse, ps * pulse, px, rad * py, pz, false);
          }
          // Голова-шлем, 6 кластерных глаз, изогнутые хелицеры и передние косы-педипальпы
          this.addPart(g, this.geo.sphere, plate, rad * 0.42, rad * 0.36, rad * 0.42, 0, rad * 0.72, rad * 0.86);
          this.addPart(g, this.geo.sphere, acidBright, 0.13, 0.13, 0.1, 0, rad * 0.92, rad * 1.18, false);
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, acidBright, 0.16, 0.16, 0.11, s * 0.22, rad * 0.8, rad * 1.14, false);
            this.addPart(g, this.geo.sphere, acidBright, 0.09, 0.09, 0.08, s * 0.36, rad * 0.72, rad * 1.04, false);
            // Зазубренные жвалы с кислотными клыками
            const jaw = this.addPart(g, this.geo.cone, plate, 0.22, 0.62, 0.22, s * 0.34, rad * 0.46, rad * 1.16);
            jaw.rotation.x = Math.PI * 0.56;
            jaw.rotation.z = s * 0.34;
            this.addPart(g, this.geo.cone, acidBright, 0.1, 0.28, 0.1, s * 0.24, rad * 0.4, rad * 1.44, false).rotation.x = Math.PI * 0.65;
            // 3 трёхсегментных паучьих лапы с латунными коленями на каждую сторону
            for (let l = -1; l <= 1; l++) {
              const lift = Math.sin(t * 8.5 + l * 1.7 + (s > 0 ? Math.PI : 0)) * 0.12;
              const jx = s * rad * 0.68;
              const jy = rad * 0.66;
              const jz = l * 0.42 + 0.12;
              this.addPart(g, this.geo.sphere, brass, 0.14, 0.14, 0.14, jx, jy, jz);
              const fem = this.addPart(g, this.geo.cyl, legM, 0.1, rad * 0.72, 0.1, jx + s * 0.34, jy + 0.22 + lift, jz);
              fem.rotation.z = -s * 0.95;
              this.addPart(g, this.geo.sphere, brass, 0.13, 0.13, 0.13, jx + s * 0.66, jy + 0.42 + lift, jz + 0.04);
              const tib = this.addPart(g, this.geo.cone, legM, 0.16, rad * 0.98, 0.16, jx + s * 0.86, jy - 0.1 + lift * 0.5, jz + 0.08);
              tib.rotation.z = s * 0.2;
              tib.rotation.x = Math.PI;
            }
          }
        } else if (tier === 1) {
          // ЭТАЖ II: ОБСИДИАНОВЫЙ БУРИЛЬЩИК — осадный крот-танк с клёпаной бронёй, гусеницами на катках, башней-печью и 4-ступенчатым буром
          const obs = bMat("#222630", { metal: 0.66, rough: 0.38 });
          const gunmetal = bMat("#444c5c", { metal: 0.74, rough: 0.3 });
          const brass = bFix("#d9a145", { metal: 0.78, rough: 0.26 });
          const steel = bFix("#d8e0e8", { metal: 0.82, rough: 0.22 });
          const lava = bGlow("#ff7b00", "#ff4d00", 1.5 * p2Boost);
          const ember = bGlow("#ffe066", "#ff9f1c", 1.7 * p2Boost);

          // Скошенный бронированный корпус, верхняя башня с маячком и задний реактор магмы
          this.addPart(g, this.geo.box, obs, rad * 1.24, rad * 0.86, rad * 1.38, 0, rad * 0.74, -0.06);
          this.addPart(g, this.geo.box, gunmetal, rad * 1.08, 0.22, rad * 1.18, 0, rad * 1.2, -0.1);
          this.addPart(g, this.geo.cyl, obs, rad * 0.56, 0.34, rad * 0.56, 0, rad * 1.44, -0.18);
          const hatchRim = this.addPart(g, this.geo.torusThin, brass, rad * 0.56, rad * 0.56, rad * 0.56, 0, rad * 1.6, -0.18, false);
          hatchRim.rotation.x = Math.PI / 2;
          const beacon = this.addPart(g, this.geo.octa, ember, 0.22, 0.26, 0.22, 0, rad * 1.76, -0.18, false);
          beacon.rotation.y = t * 4.5;
          // Заднее сопло-реактор и 3 светящихся ребра охлаждения
          this.addPart(g, this.geo.cyl, lava, rad * 0.44, 0.22, rad * 0.44, 0, rad * 0.78, -rad * 0.76, false).rotation.x = Math.PI / 2;
          for (let k = -1; k <= 1; k++) {
            this.addPart(g, this.geo.box, lava, rad * 1.3, 0.08, 0.12, 0, rad * 0.84, k * 0.38 - 0.06, false);
            this.addPart(g, this.geo.box, brass, rad * 1.32, 0.05, 0.06, 0, rad * 0.96, k * 0.38 - 0.06, false);
          }
          // Две бронированные гусеницы с 3 катками, щитками и парными выхлопными трубами
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.box, gunmetal, 0.38, 0.52, rad * 1.64, s * rad * 0.84, 0.32, -0.06);
            this.addPart(g, this.geo.box, obs, 0.44, 0.14, rad * 1.72, s * rad * 0.84, 0.6, -0.06);
            for (const wz of [-0.56, 0, 0.56]) {
              const wh = this.addPart(g, this.geo.cyl, brass, 0.19, 0.42, 0.19, s * rad * 0.84, 0.24, wz - 0.06);
              wh.rotation.z = Math.PI / 2;
            }
            // Наклонные выхлопные трубы печи с тлеющим верхом
            const pipe = this.addPart(g, this.geo.cyl, gunmetal, 0.13, 0.68, 0.13, s * rad * 0.58, rad * 1.38, -0.58);
            pipe.rotation.x = -0.26;
            this.addPart(g, this.geo.sphere, lava, 0.12, 0.12, 0.12, s * rad * 0.58, rad * 1.72, -0.66, false);
            // Бронированный визор-фара
            this.addPart(g, this.geo.box, obs, 0.28, 0.16, 0.12, s * 0.34, rad * 1.12, rad * 0.62);
            this.addPart(g, this.geo.box, ember, 0.22, 0.09, 0.08, s * 0.34, rad * 1.12, rad * 0.67, false);
          }
          // 4-ступенчатый вращающийся бур-таран с латунной муфтой и спиральными рёбрами
          const drillG = this.allocGroup();
          drillG.position.set(0, rad * 0.66, rad * 0.64);
          drillG.rotation.z = t * (10 + (e.phase2 ? 6 : 0));
          const collarD = this.addPart(drillG, this.geo.cyl, brass, rad * 0.56, 0.24, rad * 0.56, 0, 0, 0.1);
          collarD.rotation.x = Math.PI / 2;
          const coneD = this.addPart(drillG, this.geo.cone, steel, rad * 1.02, rad * 1.32, rad * 1.02, 0, 0, 0.82);
          coneD.rotation.x = Math.PI / 2;
          for (let f = 0; f < 4; f++) {
            const flR = rad * (0.48 - f * 0.095);
            this.addPart(drillG, this.geo.torusThin, f % 2 === 0 ? lava : gunmetal, flR, flR, rad * 0.25, 0, 0, 0.3 + f * 0.24, false);
          }
          g.add(drillG);
        } else if (tier === 2) {
          // ЭТАЖ III: ПЛАКАЛЬЩИК СКЛЕПА — призрачный соборный звонарь в рваном саване с костяной маской, колоколом и косой
          const shroud = bMat("#1f3329", { rough: 0.92, opacity: 0.95 });
          const drape = bMat("#2f4a3c", { rough: 0.9, opacity: 0.86 });
          const bronze = bFix("#b58656", { metal: 0.72, rough: 0.34 });
          const gold = bFix("#e6b84c", { metal: 0.78, rough: 0.26 });
          const bone = bFix("#e6dfd0", { rough: 0.78 });
          const ghost = bGlow("#72efdd", "#34d399", 1.55 * p2Boost);
          const hov = 1.2 + Math.sin(t * 2.5) * 0.14;

          // Многослойный саван с 4 развевающимися лентами и золотой столой
          this.addPart(g, this.geo.cone, shroud, rad * 1.14, rad * 1.66, rad * 1.08, 0, rad * 0.92 + hov, 0);
          this.addPart(g, this.geo.box, gold, 0.24, rad * 1.28, 0.08, 0, rad * 0.98 + hov, rad * 0.42, false);
          for (let k = 0; k < 4; k++) {
            const da = (k * Math.PI) / 2 + 0.78;
            const dr = this.addPart(g, this.geo.box, drape, 0.26, rad * 0.95, 0.08, Math.cos(da) * rad * 0.52, rad * 0.36 + hov, Math.sin(da) * rad * 0.52);
            dr.rotation.y = -da;
            dr.rotation.x = Math.sin(t * 3.1 + k) * 0.16;
          }
          // Золотой ворот-горжет, бронзовые соборные наплечники с шипами
          const yoke = this.addPart(g, this.geo.torus, gold, rad * 0.6, rad * 0.6, rad * 0.6, 0, rad * 1.62 + hov, 0, false);
          yoke.rotation.x = Math.PI / 2;
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, bronze, 0.34, 0.28, 0.34, s * rad * 0.68, rad * 1.58 + hov, 0);
            const sp = this.addPart(g, this.geo.cone, gold, 0.18, 0.44, 0.18, s * rad * 0.84, rad * 1.76 + hov, 0, false);
            sp.rotation.z = -s * 0.58;
            this.addPart(g, this.geo.cyl, shroud, 0.14, 0.52, 0.14, s * rad * 0.78, rad * 1.28 + hov, 0.12);
          }
          // Глубокий остроконечный капюшон, бледная погребальная маска и слёзы душ
          this.addPart(g, this.geo.sphere, this.getMat("#0b120e", { rough: 0.4 }), rad * 0.42, rad * 0.46, rad * 0.42, 0, rad * 1.92 + hov, 0.04);
          const hood = this.addPart(g, this.geo.cone, shroud, rad * 0.92, rad * 0.84, rad * 0.92, 0, rad * 2.16 + hov, -0.1);
          hood.rotation.x = -0.26;
          this.addPart(g, this.geo.octa, bone, rad * 0.32, rad * 0.38, 0.12, 0, rad * 1.92 + hov, rad * 0.4, false);
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.octa, ghost, 0.12, 0.08, 0.07, s * 0.15, rad * 1.98 + hov, rad * 0.48, false);
            this.addPart(g, this.geo.box, ghost, 0.045, 0.24, 0.045, s * 0.15, rad * 1.76 + hov, rad * 0.46, false);
          }
          // Расколотый готический нимб с 3 блуждающими огоньками душ
          const halo = this.addPart(g, this.geo.torusThin, bronze, rad * 0.88, rad * 0.88, rad * 0.88, 0, rad * 2.02 + hov, -0.38, false);
          halo.rotation.z = t * 0.8;
          for (let k = 0; k < 3; k++) {
            const wa = t * 1.9 + (k * Math.PI * 2) / 3;
            this.addPart(g, this.geo.sphere, ghost, 0.13, 0.16, 0.13, Math.cos(wa) * rad * 0.95, rad * 2.02 + hov + Math.sin(wa) * rad * 0.95, -0.38, false);
          }
          // Левая рука: детализированный соборный бронзовый колокол с короной, ободами и светящимся языком
          const bellG = this.allocGroup();
          bellG.position.set(-rad * 0.94, rad * 1.2 + hov, 0.24);
          bellG.rotation.z = Math.sin(t * 4.2) * 0.26;
          this.addPart(bellG, this.geo.torusThin, gold, 0.16, 0.16, 0.16, 0, 0.08, 0, false);
          this.addPart(bellG, this.geo.cyl, bronze, 0.22, 0.16, 0.22, 0, -0.06, 0);
          this.addPart(bellG, this.geo.cone, bronze, 0.72, 0.66, 0.72, 0, -0.34, 0);
          const bBand = this.addPart(bellG, this.geo.torusThin, gold, 0.36, 0.36, 0.36, 0, -0.64, 0, false);
          bBand.rotation.x = Math.PI / 2;
          this.addPart(bellG, this.geo.sphere, ghost, 0.15, 0.15, 0.15, 0, -0.72, 0, false);
          g.add(bellG);
          // Правая рука: призрачная коса-реликвия с фонарём на навершии и двуслойным лезвием
          const scyG = this.allocGroup();
          scyG.position.set(rad * 0.92, rad * 1.12 + hov, 0.22);
          scyG.rotation.x = 0.24 + Math.sin(t * 2.5) * 0.1;
          this.addPart(scyG, this.geo.cyl, bFix("#3b281e", { rough: 0.85 }), 0.075, rad * 2.15, 0.075, 0, 0, 0);
          this.addPart(scyG, this.geo.octa, ghost, 0.14, 0.2, 0.14, 0, -rad * 1.08, 0, false);
          this.addPart(scyG, this.geo.cyl, gold, 0.14, 0.22, 0.14, 0, rad * 0.98, 0);
          const bl1 = this.addPart(scyG, this.geo.octa, bronze, 0.98, 0.22, 0.09, -0.44, rad * 0.96, 0.05);
          bl1.rotation.z = 0.24;
          const bl2 = this.addPart(scyG, this.geo.octa, ghost, 1.12, 0.16, 0.06, -0.54, rad * 0.9, 0.09, false);
          bl2.rotation.z = 0.28;
          g.add(scyG);
        } else if (tier === 3) {
          // ЭТАЖ IV: ЧАСОВЩИК БЕЗДНЫ — латунный владыка времени с 12-часовым циферблатом, шестернёй в груди, моноклем и клинками-маятниками
          const coat = bMat("#1d1736", { rough: 0.88 });
          const vest = bMat("#2e2454", { rough: 0.82 });
          const brass = bFix("#f0be4a", { metal: 0.8, rough: 0.24 });
          const darkBrass = bFix("#8c6420", { metal: 0.72, rough: 0.36 });
          const cyan = bGlow("#72efdd", "#4cc9f0", 1.55 * p2Boost);
          const whiteC = bGlow("#e0fbfc", "#ffffff", 1.7);

          // Сюртук часовщика с золотым подолом, латунным корсетом и открытым часовым сердцем
          this.addPart(g, this.geo.cone, coat, rad * 1.12, rad * 1.24, rad * 1.04, 0, rad * 0.64, 0);
          const hem = this.addPart(g, this.geo.torusThin, brass, rad * 0.56, rad * 0.56, rad * 0.56, 0, 0.14, 0, false);
          hem.rotation.x = Math.PI / 2;
          this.addPart(g, this.geo.cyl, vest, rad * 0.54, rad * 0.86, rad * 0.48, 0, rad * 1.12, 0);
          this.addPart(g, this.geo.cyl, darkBrass, rad * 0.58, 0.14, rad * 0.52, 0, rad * 0.86, 0);
          // Светящееся часовое сердце-шестерня в груди
          const heartG = this.addPart(g, this.geo.torus, brass, 0.28, 0.28, 0.28, 0, rad * 1.2, rad * 0.48, false);
          heartG.rotation.z = -t * 3.2;
          this.addPart(g, this.geo.octa, cyan, 0.16, 0.2, 0.12, 0, rad * 1.2, rad * 0.5, false);
          // Воротник, латунные наплечники с ключами завода и голова в часовой маске с моноклем и короной-шестернёй
          const colC = this.addPart(g, this.geo.torus, brass, rad * 0.52, rad * 0.52, rad * 0.52, 0, rad * 1.56, 0, false);
          colC.rotation.x = Math.PI / 2;
          this.addPart(g, this.geo.sphere, coat, rad * 0.4, rad * 0.44, rad * 0.4, 0, rad * 1.9, 0);
          this.addPart(g, this.geo.octa, brass, rad * 0.34, rad * 0.36, 0.14, 0, rad * 1.9, rad * 0.36, false);
          this.addPart(g, this.geo.cyl, coat, rad * 0.42, 0.38, rad * 0.42, 0, rad * 2.34, 0);
          const hatRim = this.addPart(g, this.geo.torusThin, brass, rad * 0.52, rad * 0.52, rad * 0.52, 0, rad * 2.18, 0, false);
          hatRim.rotation.x = Math.PI / 2;
          this.addPart(g, this.geo.octa, cyan, 0.13, 0.09, 0.08, -0.15, rad * 1.92, rad * 0.44, false);
          this.addPart(g, this.geo.torusThin, brass, 0.16, 0.16, 0.16, 0.16, rad * 1.92, rad * 0.46, false);
          this.addPart(g, this.geo.sphere, whiteC, 0.1, 0.1, 0.06, 0.16, rad * 1.92, rad * 0.46, false);
          // Гигантский астрономический циферблат за спиной с 12 делениями, 2 кольцами и стрелками
          const dial = this.addPart(g, this.geo.torus, brass, rad * 1.44, rad * 1.44, rad * 1.44, 0, rad * 1.42, -0.5, false);
          dial.rotation.z = t * 0.45;
          const dialIn = this.addPart(g, this.geo.torusThin, darkBrass, rad * 1.12, rad * 1.12, rad * 1.12, 0, rad * 1.42, -0.48, false);
          dialIn.rotation.z = -t * 0.85;
          for (let k = 0; k < 12; k++) {
            const a = t * 0.45 + (k * Math.PI * 2) / 12;
            const isCard = k % 3 === 0;
            const tk = this.addPart(g, this.geo.box, isCard ? cyan : darkBrass, isCard ? 0.11 : 0.07, isCard ? 0.28 : 0.16, 0.08, Math.cos(a) * rad * 1.26, rad * 1.42 + Math.sin(a) * rad * 1.26, -0.48, false);
            tk.rotation.z = a + Math.PI / 2;
          }
          const hand1 = this.addPart(g, this.geo.box, cyan, 0.1, rad * 1.22, 0.08, 0, rad * 1.42, -0.44, false);
          hand1.rotation.z = t * 1.9;
          const hand2 = this.addPart(g, this.geo.box, brass, 0.14, rad * 0.82, 0.08, 0, rad * 1.42, -0.4, false);
          hand2.rotation.z = -t * 0.5;
          // Две руки с наплечниками и качающимися маятниками-клинками
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, brass, 0.3, 0.24, 0.3, s * rad * 0.68, rad * 1.46, 0);
            const sw = Math.sin(t * 4.5 + s) * 0.24;
            const armG = this.allocGroup();
            armG.position.set(s * rad * 0.84, rad * 1.36, 0.16);
            armG.rotation.z = sw;
            this.addPart(armG, this.geo.cyl, brass, 0.075, rad * 1.18, 0.075, 0, -rad * 0.56, 0);
            this.addPart(armG, this.geo.torusThin, brass, 0.26, 0.26, 0.26, 0, -rad * 1.18, 0, false);
            this.addPart(armG, this.geo.octa, cyan, 0.2, 0.24, 0.12, 0, -rad * 1.18, 0, false);
            g.add(armG);
          }
        } else if (tier === 4) {
          // ЭТАЖ V: ХРУСТАЛЬНАЯ ВДОВА — ледяная императрица-арахнид с кристальным шпилем-брюшком, тиарой, снежинкой и 6 трёхсегментными лапами
          const ice = bMat("#3aaed8", { metal: 0.6, rough: 0.2, emissive: "#0096c7", emissiveInt: 0.42 });
          const deepIce = bMat("#184263", { metal: 0.58, rough: 0.28 });
          const silver = bFix("#d6edf7", { metal: 0.78, rough: 0.22 });
          const crystal = bGlow("#caf0f8", "#72efdd", 1.15 * p2Boost);
          const starW = bGlow("#ffffff", "#caf0f8", 1.75 * p2Boost);

          // Гранёная головогрудь с серебряной окантовкой и утопленным ледяным сердцем
          this.addPart(g, this.geo.octa, ice, rad * 0.82, rad * 0.64, rad * 0.88, 0, rad * 0.78, 0.22);
          this.addPart(g, this.geo.octa, deepIce, rad * 0.64, 0.28, rad * 0.68, 0, rad * 1.14, 0.18);
          this.addPart(g, this.geo.octa, starW, 0.22, 0.28, 0.16, 0, rad * 0.86, rad * 0.84, false);
          // Высокий кристальный кластер-брюшко из главного шпиля и 4 боковых граней
          this.addPart(g, this.geo.octa, crystal, rad * 0.64, rad * 0.92, rad * 0.74, 0, rad * 1.14, -rad * 0.62);
          this.addPart(g, this.geo.octa, starW, rad * 0.3, rad * 0.48, rad * 0.3, 0, rad * 1.14, -rad * 0.62, false);
          for (let k = 0; k < 4; k++) {
            const ca = (k * Math.PI) / 2 + 0.78;
            const sh = this.addPart(g, this.geo.cone, ice, 0.28, rad * 0.92, 0.28, Math.cos(ca) * 0.46, rad * 1.28, -rad * 0.62 + Math.sin(ca) * 0.46);
            sh.rotation.z = -Math.cos(ca) * 0.42;
            sh.rotation.x = Math.sin(ca) * 0.42;
          }
          // 7-зубцовая корона-тиара и вращающаяся снежинка-нимб позади
          for (let k = 0; k < 7; k++) {
            const a = (k * Math.PI * 2) / 7;
            const sp = this.addPart(g, this.geo.cone, k % 2 === 0 ? crystal : silver, 0.15, 0.52 + (k % 2 === 0 ? 0.14 : 0), 0.15, Math.cos(a) * 0.38, rad * 1.54, Math.sin(a) * 0.38 + 0.18);
            sp.rotation.z = -Math.cos(a) * 0.24;
            sp.rotation.x = Math.sin(a) * 0.24;
          }
          const snowHalo = this.addPart(g, this.geo.torusThin, crystal, rad * 0.92, rad * 0.92, rad * 0.92, 0, rad * 1.62, -0.32, false);
          snowHalo.rotation.z = t * 1.2;
          // 6 звёздных глаз, ледяные хелицеры и 6 трёхсегментных лап с серебряными суставами
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.octa, starW, 0.15, 0.11, 0.09, s * 0.22, rad * 0.94, rad * 0.92, false);
            this.addPart(g, this.geo.octa, crystal, 0.09, 0.08, 0.07, s * 0.38, rad * 0.86, rad * 0.82, false);
            const fang = this.addPart(g, this.geo.cone, silver, 0.14, 0.46, 0.14, s * 0.24, rad * 0.56, rad * 1.06);
            fang.rotation.x = Math.PI * 0.62;
            fang.rotation.z = s * 0.26;
            for (let l = -1; l <= 1; l++) {
              const lift = Math.sin(t * 7.2 + l * 1.6 + (s > 0 ? Math.PI : 0)) * 0.12;
              const jx = s * rad * 0.68;
              const jy = rad * 0.74;
              const jz = l * 0.42 + 0.08;
              this.addPart(g, this.geo.octa, silver, 0.15, 0.15, 0.15, jx, jy, jz);
              const up = this.addPart(g, this.geo.cyl, deepIce, 0.09, rad * 0.76, 0.09, jx + s * 0.34, jy + 0.22 + lift, jz);
              up.rotation.z = -s * 0.94;
              this.addPart(g, this.geo.octa, crystal, 0.15, 0.15, 0.15, jx + s * 0.66, jy + 0.44 + lift, jz + 0.04, false);
              const lo = this.addPart(g, this.geo.cone, crystal, 0.17, rad * 1.04, 0.17, jx + s * 0.86, jy - 0.12 + lift * 0.5, jz + 0.08);
              lo.rotation.z = s * 0.18;
              lo.rotation.x = Math.PI;
            }
          }
        } else if (tier === 5) {
          // ЭТАЖ VI: КУЗНЕЦ ШЛАКА — великан-горн в клёпаных латах с дымящимися трубами-наплечниками, решёткой-топкой, щитом и молотом-наковальней
          const iron = bMat("#362220", { metal: 0.7, rough: 0.42 });
          const steel = bFix("#78818c", { metal: 0.8, rough: 0.28 });
          const darkMetal = bMat("#1d1619", { metal: 0.62, rough: 0.48 });
          const magma = bGlow("#ff6b00", "#ff4500", 1.6 * p2Boost);
          const hotCore = bGlow("#ffe066", "#ff9f1c", 1.8 * p2Boost);
          const walk = Math.hypot(e.vx || 0, e.vy || 0) > 15 ? Math.sin(t * 6.2) * 0.18 : 0;

          // Сабатоны, поножи, кольчужный фартук и пояс кузнеца
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.box, iron, 0.44, 0.66, 0.48, s * rad * 0.44, 0.34, s * walk);
            this.addPart(g, this.geo.box, steel, 0.48, 0.16, 0.58, s * rad * 0.44, 0.1, 0.06 + s * walk);
            this.addPart(g, this.geo.box, steel, 0.28, 0.22, 0.12, s * rad * 0.44, 0.5, 0.26 + s * walk, false);
          }
          this.addPart(g, this.geo.box, darkMetal, rad * 0.92, 0.54, 0.12, 0, rad * 0.46, rad * 0.52);
          this.addPart(g, this.geo.box, steel, rad * 1.44, 0.16, rad * 1.12, 0, rad * 0.66, 0);
          // Массивная печь-грудь с утопленной раскалённой топкой и кованой решёткой
          this.addPart(g, this.geo.box, iron, rad * 1.38, rad * 1.18, rad * 1.04, 0, rad * 1.24, 0);
          this.addPart(g, this.geo.box, magma, rad * 0.86, rad * 0.68, 0.14, 0, rad * 1.22, rad * 0.5, false);
          this.addPart(g, this.geo.box, hotCore, rad * 0.56, rad * 0.36, 0.12, 0, rad * 1.22, rad * 0.54, false);
          for (const bx of [-0.3, -0.1, 0.1, 0.3]) {
            this.addPart(g, this.geo.box, steel, 0.08, rad * 0.72, 0.12, bx, rad * 1.22, rad * 0.58, false);
          }
          for (const by of [-0.18, 0.18]) {
            this.addPart(g, this.geo.box, steel, rad * 0.92, 0.09, 0.12, 0, rad * 1.22 + by, rad * 0.6, false);
          }
          // Наплечники-дымоходы с рогами и пылающими трубами
          for (const s of [-1, 1]) {
            this.addPart(g, this.geo.sphere, iron, 0.44, 0.36, 0.44, s * rad * 0.88, rad * 1.66, 0);
            const pipe = this.addPart(g, this.geo.cyl, darkMetal, 0.16, 0.62, 0.16, s * rad * 0.96, rad * 2.02, -0.22);
            pipe.rotation.z = -s * 0.24;
            this.addPart(g, this.geo.sphere, magma, 0.16, 0.16, 0.16, s * rad * 1.02, rad * 2.34, -0.22, false);
            const horn = this.addPart(g, this.geo.cone, steel, 0.16, 0.46, 0.16, s * rad * 0.46, rad * 2.32, 0.04);
            horn.rotation.z = -s * 0.46;
          }
          // Клёпаный литейный шлем с прорезью, рогами и раскалённой бородой-решёткой
          this.addPart(g, this.geo.cyl, iron, rad * 0.46, 0.58, rad * 0.46, 0, rad * 2.06, 0);
          this.addPart(g, this.geo.box, steel, rad * 0.66, 0.12, 0.16, 0, rad * 2.22, rad * 0.38, false);
          this.addPart(g, this.geo.box, hotCore, 0.52, 0.1, 0.1, 0, rad * 2.08, rad * 0.44, false);
          this.addPart(g, this.geo.box, magma, 0.38, 0.2, 0.12, 0, rad * 1.86, rad * 0.44, false);
          // Левая рука: кузнечный щит-заслонка горна
          this.addPart(g, this.geo.cyl, darkMetal, 0.18, 0.68, 0.18, -rad * 0.96, rad * 1.24, 0.12);
          this.addPart(g, this.geo.box, iron, 0.18, 0.96, 0.72, -rad * 1.08, rad * 1.12, 0.26);
          this.addPart(g, this.geo.box, steel, 0.22, 0.14, 0.76, -rad * 1.09, rad * 1.12, 0.26, false);
          this.addPart(g, this.geo.octa, magma, 0.14, 0.28, 0.28, -rad * 1.16, rad * 1.12, 0.26, false);
          // Правая рука: гигантский молот-наковальня в отдельной анимируемой группе
          const hammer = this.allocGroup();
          hammer.position.set(rad * 1.0, rad * 1.32, 0.18);
          hammer.rotation.x = e.slamWindup > 0 ? -1.32 : 0.22 + Math.sin(t * 2.5) * 0.14;
          this.addPart(hammer, this.geo.cyl, bFix("#5c3b23", { rough: 0.88 }), 0.13, rad * 2.05, 0.13, 0, 0.2, 0.18);
          this.addPart(hammer, this.geo.octa, steel, 0.22, 0.22, 0.22, 0, -rad * 0.84, 0.18);
          this.addPart(hammer, this.geo.box, steel, 0.96, 0.56, 0.6, 0, rad * 1.16, 0.18);
          this.addPart(hammer, this.geo.box, magma, 1.02, 0.22, 0.64, 0, rad * 1.16, 0.18, false);
          this.addPart(hammer, this.geo.box, hotCore, 1.05, 0.08, 0.44, 0, rad * 1.16, 0.18, false);
          g.add(hammer);
        } else if (tier === 6) {
          // ЭТАЖ VII: ИНКВИЗИТОР ЗАТМЕНИЯ — парящий судья с митрой, чёрным солнцем, 3-ярусными крыльями серафима и 4 мечами
          const robe = bMat("#221038", { rough: 0.88 });
          const mantle = bMat("#3b1c63", { rough: 0.82 });
          const voidM = bFix("#08040e", { rough: 0.24, smooth: true });
          const gold = bFix("#f5c451", { metal: 0.8, rough: 0.24 });
          const wingM = bMat("#4c2885", { emissive: "#7b2cbf", emissiveInt: 0.45 });
          const goldGlow = bGlow("#ffd166", "#ff9f1c", 1.55 * p2Boost);
          const hov = 1.24 + Math.sin(t * 2.4) * 0.14;

          // Многослойные соборные облачения с золотой столой, поясом и оплечьем
          this.addPart(g, this.geo.cone, robe, rad * 1.12, rad * 1.74, rad * 1.08, 0, rad * 0.9 + hov, 0);
          this.addPart(g, this.geo.cone, mantle, rad * 1.18, rad * 0.62, rad * 1.14, 0, rad * 1.48 + hov, 0);
          this.addPart(g, this.geo.box, gold, 0.24, rad * 1.44, 0.09, 0, rad * 0.92 + hov, rad * 0.44, false);
          const sash = this.addPart(g, this.geo.torusThin, gold, rad * 0.56, rad * 0.56, rad * 0.56, 0, rad * 1.16 + hov, 0, false);
          sash.rotation.x = Math.PI / 2;
          // Чёрное солнце-голова, золотая маска инквизитора и соборная митра
          this.addPart(g, this.geo.sphere, voidM, rad * 0.46, rad * 0.48, rad * 0.46, 0, rad * 2.0 + hov, 0);
          this.addPart(g, this.geo.octa, gold, rad * 0.34, rad * 0.42, 0.12, 0, rad * 2.0 + hov, rad * 0.44, false);
          this.addPart(g, this.geo.box, goldGlow, 0.36, 0.08, 0.08, 0, rad * 2.04 + hov, rad * 0.51, false);
          this.addPart(g, this.geo.cone, mantle, rad * 0.58, rad * 0.64, rad * 0.44, 0, rad * 2.54 + hov, 0);
          this.addPart(g, this.geo.box, gold, 0.1, 0.58, 0.08, 0, rad * 2.54 + hov, rad * 0.22, false);
          // Нимб Затмения с 12 чередующимися лучами
          const eclipse = this.addPart(g, this.geo.torus, goldGlow, rad * 0.94, rad * 0.94, rad * 0.94, 0, rad * 2.02 + hov, -0.34, false);
          eclipse.rotation.z = t * 1.3;
          for (let k = 0; k < 12; k++) {
            const a = t * 1.3 + (k * Math.PI * 2) / 12;
            const rL = k % 2 === 0 ? 0.44 : 0.24;
            const ray = this.addPart(g, this.geo.cone, goldGlow, 0.09, rL, 0.09, Math.cos(a) * rad * 1.02, rad * 2.02 + hov + Math.sin(a) * rad * 1.02, -0.34, false);
            ray.rotation.z = a - Math.PI / 2;
          }
          // 3-ярусные крылья серафима с золотыми осями
          for (const s of [-1, 1]) {
            const fl = Math.sin(t * 3.4) * 0.16;
            this.addPart(g, this.geo.sphere, gold, 0.28, 0.24, 0.28, s * rad * 0.64, rad * 1.56 + hov, 0);
            for (let f = 0; f < 3; f++) {
              const wLen = rad * (1.58 - f * 0.26);
              const wY = rad * (1.56 - f * 0.28) + hov;
              const w = this.addPart(g, this.geo.box, f === 1 ? gold : wingM, wLen, 0.08, 0.34 - f * 0.04, s * (rad * 0.64 + wLen * 0.46), wY, -0.34 - f * 0.04);
              w.rotation.z = s * (0.48 - f * 0.24 + fl * (1 - f * 0.18));
            }
          }
          // 4 парящих освящённых меча с полными рукоятями, навершиями и гардами
          for (let k = 0; k < 4; k++) {
            const a = t * 1.85 + (k * Math.PI) / 2;
            const sw = this.allocGroup();
            sw.position.set(Math.cos(a) * (rad + 0.64), rad * 1.32 + hov + Math.sin(t * 3 + k) * 0.14, Math.sin(a) * (rad + 0.64));
            sw.rotation.y = -a;
            this.addPart(sw, this.geo.cyl, robe, 0.055, 0.32, 0.055, 0, -0.44, 0, false);
            this.addPart(sw, this.geo.octa, gold, 0.11, 0.11, 0.11, 0, -0.62, 0, false);
            this.addPart(sw, this.geo.box, gold, 0.42, 0.09, 0.1, 0, -0.26, 0, false);
            this.addPart(sw, this.geo.box, goldGlow, 0.13, 0.96, 0.06, 0, 0.24, 0, false);
            this.addPart(sw, this.geo.cone, bGlow("#fff3b0"), 0.16, 0.28, 0.07, 0, 0.84, 0, false);
            g.add(sw);
          }
        } else {
          // ЭТАЖ VIII: ЛЕВИАФАН ПУСТОТЫ — древняя сущность бездны с рогатым панцирем, веками, пастью, 2 кольцами и 6 сочленёнными щупальцами
          const abyss = bMat("#170a24", { metal: 0.46, rough: 0.34, emissive: "#5a189a", emissiveInt: 0.42 });
          const carapace = bMat("#2d1247", { metal: 0.58, rough: 0.28 });
          const gold = bFix("#c9a24b", { metal: 0.74, rough: 0.28 });
          const rift = bGlow("#c77dff", "#f72585", 1.45 * p2Boost);
          const crimsonE = bGlow("#ff2a5f", "#ff4d6d", 1.65 * p2Boost);
          const cyanE = bGlow("#4cc9f0", "#72efdd", 1.55 * p2Boost);
          const hov = 1.4 + Math.sin(t * 2.7) * 0.14;
          const cy = rad * 1.08 + hov;

          // Основной купол тела, сегментированный верхний панцирь и 6 рогов короны
          this.addPart(g, this.geo.sphere, abyss, rad * 0.98, rad * 0.88, rad * 1.08, 0, cy, 0);
          this.addPart(g, this.geo.sphere, carapace, rad * 0.88, rad * 0.58, rad * 0.94, 0, cy + rad * 0.44, -0.08);
          for (let k = 0; k < 6; k++) {
            const ha = ((k - 2.5) / 2.5) * 1.25;
            const horn = this.addPart(g, this.geo.cone, carapace, 0.18, 0.68, 0.18, Math.sin(ha) * rad * 0.74, cy + rad * 0.96, Math.cos(ha) * rad * 0.32 - 0.18);
            horn.rotation.z = -ha * 0.45;
            horn.rotation.x = -0.22;
          }
          // Центральное гигантское око с золотой оправой, веками и вертикальным зрачком + 4 боковых ока
          this.addPart(g, this.geo.torusThin, gold, 0.36, 0.36, 0.36, 0, cy + 0.14, rad * 1.02, false);
          this.addPart(g, this.geo.sphere, crimsonE, 0.3, 0.3, 0.16, 0, cy + 0.14, rad * 1.02, false);
          this.addPart(g, this.geo.box, eyeDark, 0.085, 0.36, 0.1, 0, cy + 0.14, rad * 1.14, false);
          for (const [ox, oy, colE] of [[-0.6, 0.28, cyanE], [0.6, 0.28, cyanE], [-0.46, -0.16, crimsonE], [0.46, -0.16, crimsonE]]) {
            this.addPart(g, this.geo.torusThin, gold, 0.19, 0.19, 0.19, ox, cy + oy, rad * 0.88, false);
            this.addPart(g, this.geo.sphere, colE, 0.14, 0.14, 0.11, ox, cy + oy, rad * 0.9, false);
          }
          // Нижняя челюсть-пасть с 6 пустотными клыками
          for (let k = 0; k < 6; k++) {
            const fa = ((k - 2.5) / 2.5) * 0.75;
            const fang = this.addPart(g, this.geo.cone, bFix("#e8d6ff", { rough: 0.5 }), 0.1, 0.32, 0.1, Math.sin(fa) * 0.48, cy - rad * 0.56, Math.cos(fa) * 0.56 + 0.22);
            fang.rotation.x = Math.PI + 0.25;
          }
          // Двойные кольца разлома с 6 орбитальными кристаллами пустоты
          const r1 = this.addPart(g, this.geo.torusThin, rift, rad * 1.5, rad * 1.5, rad * 1.5, 0, cy, 0, false);
          r1.rotation.set(Math.PI / 2 + Math.sin(t * 1.5) * 0.32, t * 1.35, 0);
          const r2 = this.addPart(g, this.geo.torusThin, cyanE, rad * 1.24, rad * 1.24, rad * 1.24, 0, cy, 0, false);
          r2.rotation.set(Math.PI / 2 - Math.cos(t * 1.3) * 0.36, -t * 1.05, 0.4);
          for (let k = 0; k < 6; k++) {
            const ca = t * 1.6 + (k * Math.PI * 2) / 6;
            this.addPart(g, this.geo.octa, k % 2 ? rift : cyanE, 0.14, 0.24, 0.14, Math.cos(ca) * rad * 1.5, cy + Math.sin(ca * 2) * 0.28, Math.sin(ca) * rad * 1.5, false);
          }
          // 6 двусегментных извивающихся щупалец бездны со светящимися кончиками
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI * 2) / 6 + t * 0.95;
            const sway = Math.sin(t * 3.6 + k * 1.2) * 0.24;
            const tx = Math.cos(a) * rad * 0.72;
            const tz = Math.sin(a) * rad * 0.72;
            const seg1 = this.addPart(g, this.geo.cyl, abyss, 0.14, rad * 0.72, 0.14, tx, cy - rad * 0.64, tz);
            seg1.rotation.z = Math.cos(a) * (0.35 + sway);
            seg1.rotation.x = Math.sin(a) * (0.35 + sway);
            const seg2 = this.addPart(g, this.geo.cone, carapace, 0.2, rad * 0.78, 0.2, tx * 1.22, cy - rad * 1.22, tz * 1.22);
            seg2.rotation.x = Math.PI + Math.sin(a) * 0.28;
            seg2.rotation.z = Math.cos(a) * (0.25 - sway);
            this.addPart(g, this.geo.octa, k % 2 ? rift : cyanE, 0.12, 0.18, 0.12, tx * 1.3, cy - rad * 1.56, tz * 1.3, false);
          }
        }
      }
    } else if (e.kind === "fly") {
      // Муха: сегментированное брюшко, 4 крыла, усики и фасеточные глаза (летит выше блоков)
      const flap = Math.sin(t * 26) * 0.5;
      const fy = 1.72 + Math.sin(t * 6.5 + (e.animOffset || 0)) * 0.1;
      const bodyMat = this.getMat(col("#1e2030"), { rough: 0.72 });
      const thoraxMat = this.getMat(col("#32354d"), { rough: 0.78 });
      const wingMat = this.getMat("#dceeff", { opacity: 0.62, rough: 0.25 });
      this.addPart(g, this.geo.sphere, bodyMat, rad * 0.84, rad * 0.76, rad * 0.9, 0, fy, 0.05);
      this.addPart(g, this.geo.sphere, thoraxMat, rad * 0.66, rad * 0.56, rad * 0.72, 0, fy - 0.1, -rad * 0.72);
      this.addPart(g, this.geo.cyl, this.getMat("#4b4f6e"), rad * 0.52, 0.08, rad * 0.52, 0, fy - 0.1, -rad * 0.55, false);
      for (const s of [-1, 1]) {
        const w1 = this.addPart(g, this.geo.box, wingMat, 0.72, 0.035, 0.3, s * 0.58, fy + 0.14, 0.04, false);
        w1.rotation.z = s * (0.28 + flap);
        const w2 = this.addPart(g, this.geo.box, wingMat, 0.52, 0.03, 0.22, s * 0.48, fy + 0.08, -0.24, false);
        w2.rotation.z = s * (0.18 - flap * 0.7);
        this.addPart(g, this.geo.sphere, eyeGlow("#ff2a5f"), 0.16, 0.16, 0.13, s * 0.17, fy + 0.06, rad * 0.78, false);
        const ant = this.addPart(g, this.geo.cyl, bodyMat, 0.025, 0.26, 0.025, s * 0.12, fy + 0.26, rad * 0.68, false);
        ant.rotation.x = 0.55;
        ant.rotation.z = -s * 0.35;
      }
    } else if (e.kind === "hopper") {
      // Паук-прыгун: хитиновый панцирь с узором, сочленённые лапы, хелицеры и 6 глаз
      const bodyMat = this.getMat(col("#c9522a"), { rough: 0.82 });
      const stripeMat = this.getMat(col("#4a1b0d"), { rough: 0.88 });
      const legMat = this.getMat("#361508", { rough: 0.9 });
      const wig = Math.sin(t * 12) * 0.14;
      this.addPart(g, this.geo.sphere, bodyMat, rad * 0.96, rad * 0.72, rad * 0.98, 0, rad * 0.68, -0.14);
      this.addPart(g, this.geo.box, stripeMat, rad * 0.46, 0.1, rad * 1.05, 0, rad * 1.15, -0.16, false);
      this.addPart(g, this.geo.sphere, this.getMat(col("#a63c1a")), rad * 0.64, rad * 0.52, rad * 0.64, 0, rad * 0.58, rad * 0.64);
      for (const s of [-1, 1]) {
        // Жвалы
        const fang = this.addPart(g, this.geo.cone, legMat, 0.13, 0.34, 0.13, s * 0.16, rad * 0.42, rad * 1.16);
        fang.rotation.x = Math.PI * 0.78;
        for (let l = -1; l <= 1; l++) {
          const up = this.addPart(g, this.geo.box, legMat, 0.44, 0.07, 0.07, s * (rad * 0.88), rad * 0.68 + wig * l, l * 0.25);
          up.rotation.z = s * 0.35;
          const lo = this.addPart(g, this.geo.box, legMat, 0.42, 0.06, 0.06, s * (rad * 1.24), rad * 0.42 + wig * l, l * 0.25);
          lo.rotation.z = -s * 0.95;
        }
      }
      [
        [-0.17, 0.04, 0.085],
        [0.17, 0.04, 0.085],
        [-0.07, 0.15, 0.06],
        [0.07, 0.15, 0.06],
      ].forEach(([ex, ey, er]) => {
        this.addPart(g, this.geo.sphere, eyeGlow("#ffbe0b"), er, er, er, ex, rad * 0.62 + ey, rad * 1.16, false);
      });
    } else if (e.kind === "spitter") {
      // Плевака: надувается перед плевком с ядовитым шаром в пасти и резко бросается вперёд при выстреле
      const bodyG = this.allocGroup();
      const wind = e.shootTimer < 0.42 ? clamp((0.42 - e.shootTimer) / 0.42, 0, 1) : 0;
      const recoil = clamp((e.shootAnim || 0) / 0.24, 0, 1);
      bodyG.scale.set(
        1 + wind * 0.22 - recoil * 0.14,
        1 - wind * 0.12 + recoil * 0.1,
        1 + wind * 0.18 + recoil * 0.22,
      );
      bodyG.position.z = recoil * 0.18 - wind * 0.08;
      const bodyMat = this.getMat(col("#4d754c"), { rough: 0.86 });
      const bellyMat = this.getMat(col("#7a9e68"), { rough: 0.9 });
      const pustuleMat = this.getMat("#c7e872", { emissive: "#9ef01a", emissiveInt: 0.55 + wind * 0.9 });
      this.addPart(bodyG, this.geo.sphere, bodyMat, rad * 1.02, rad * 0.74, rad * 1.05, 0, rad * 0.72, 0);
      this.addPart(bodyG, this.geo.sphere, bellyMat, rad * 0.72, rad * 0.42, rad * 0.74, 0, rad * 0.42, 0.14);
      for (const [px, py, pz, pr] of [[-0.36, 1.12, -0.14, 0.16], [0.34, 1.08, -0.2, 0.14], [0, 1.26, -0.32, 0.18]]) {
        const ps = pr * (1 + wind * 0.28);
        this.addPart(bodyG, this.geo.sphere, pustuleMat, ps, ps * 0.85, ps, px, rad * py, pz, false);
      }
      for (const s of [-1, 1]) {
        this.addPart(bodyG, this.geo.box, bodyMat, 0.24, 0.14, 0.38, s * rad * 0.72, 0.12, 0.22);
        this.addPart(bodyG, this.geo.sphere, eyeGlow("#ffbe0b"), 0.16, 0.16, 0.13, s * 0.25, rad * 1.12, rad * 0.66, false);
        this.addPart(bodyG, this.geo.sphere, eyeDark, 0.07, 0.07, 0.06, s * 0.25, rad * 1.12, rad * 0.78, false);
        this.addPart(bodyG, this.geo.cone, whiteMat, 0.07, 0.14, 0.07, s * 0.14, rad * 0.56, rad * 0.94, false);
      }
      this.addPart(bodyG, this.geo.box, eyeDark, 0.46, 0.18 + (wind + recoil) * 0.16, 0.14, 0, rad * 0.54, rad * 0.92, false);
      if (wind > 0.12 || recoil > 0.1) {
        const orbR = 0.14 + wind * 0.14 + recoil * 0.12;
        this.addPart(bodyG, this.geo.sphere, eyeGlow("#9ef01a"), orbR, orbR, orbR, 0, rad * 0.54, rad * 1.08, false);
      }
      g.add(bodyG);
    } else if (e.kind === "clotty") {
      // Сгусток: набухает и дрожит перед 4-сторонним залпом, затем резко выстреливает
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const recoil = clamp((e.shootAnim || 0) / 0.24, 0, 1);
      const pulse = 1 + Math.sin(t * 4) * 0.07 + wind * 0.2 + recoil * 0.24;
      const pulseY = 0.84 - wind * 0.14 - recoil * 0.18;
      const blob = this.getMat(col("#9e192a"), { rough: 0.76, emissive: wind > 0.1 ? "#ff2a5f" : null, emissiveInt: wind * 0.55 });
      const darkBlob = this.getMat(col("#660e1a"), { rough: 0.84 });
      const bone = this.getMat("#dfd3c3", { rough: 0.88 });
      this.addPart(g, this.geo.sphere, blob, rad * pulse, rad * pulseY, rad * pulse, Math.sin(t * 32) * wind * 0.04, rad * 0.8, 0);
      if (recoil > 0.12) {
        const burst = this.addPart(g, this.geo.ring, eyeGlow("#ff4d6d"), rad * (1.2 + (1 - recoil) * 0.9), rad * (1.2 + (1 - recoil) * 0.9), 1, 0, rad * 0.8, 0, false);
        burst.rotation.x = -Math.PI / 2;
      }
      this.addPart(g, this.geo.sphere, darkBlob, rad * 0.58, rad * 0.52, rad * 0.58, -0.34, rad * 0.62, 0.22);
      this.addPart(g, this.geo.sphere, blob, rad * 0.52, rad * 0.48, rad * 0.52, 0.34, rad * 0.68, -0.18);
      this.addPart(g, this.geo.sphere, darkBlob, rad * 0.44, rad * 0.42, rad * 0.44, 0, rad * 1.24, -0.1);
      const rib1 = this.addPart(g, this.geo.cone, bone, 0.13, 0.46, 0.13, -0.3, rad * 1.28, -0.05);
      rib1.rotation.z = 0.52;
      const rib2 = this.addPart(g, this.geo.cone, bone, 0.11, 0.38, 0.11, 0.32, rad * 1.18, 0.08);
      rib2.rotation.z = -0.45;
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, this.getMat("#ffccd5"), 0.13, 0.13, 0.09, s * 0.2, rad * 0.98, rad * 0.88, false);
        this.addPart(g, this.geo.sphere, eyeDark, 0.06, 0.06, 0.05, s * 0.2, rad * 0.98, rad * 0.96, false);
      }
    } else if (e.kind === "hollow") {
      // Полый рыцарь: потёртая кираса, наплечники, треснувший шлем с гребнем, щит и двуручник
      const armor = this.getMat(col("#444b54"), { metal: 0.58, rough: 0.52 });
      const darkArm = this.getMat(col("#282c34"), { metal: 0.5, rough: 0.6 });
      const steel = this.getMat("#c4ccd4", { metal: 0.76, rough: 0.28 });
      const plume = this.getMat("#7a1c24", { rough: 0.92 });
      const walk = Math.hypot(e.vx, e.vy) > 12 ? Math.sin(t * 7) * 0.12 : 0;
      this.addPart(g, this.geo.cyl, armor, 0.42, 0.82, 0.36, 0, 0.46, 0);
      this.addPart(g, this.geo.cyl, darkArm, 0.45, 0.11, 0.39, 0, 0.28, 0);
      this.addPart(g, this.geo.sphere, this.getMat(col("#9aa3ad"), { metal: 0.52, rough: 0.42 }), 0.39, 0.4, 0.39, 0, 1.06, 0);
      const cr = this.addPart(g, this.geo.box, plume, 0.08, 0.28, 0.42, 0, 1.38, -0.06);
      cr.rotation.x = -0.22;
      this.addPart(g, this.geo.box, eyeDark, 0.46, 0.09, 0.1, 0, 1.08, 0.35, false);
      this.addPart(g, this.geo.box, eyeGlow("#ff7b00"), 0.09, 0.05, 0.05, -0.11, 1.08, 0.41, false);
      this.addPart(g, this.geo.box, eyeGlow("#ff7b00"), 0.09, 0.05, 0.05, 0.11, 1.08, 0.41, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, armor, 0.22, 0.18, 0.22, s * 0.46, 0.78, 0);
        this.addPart(g, this.geo.cyl, darkArm, 0.13, 0.3, 0.13, s * 0.16, 0.15, walk * s);
      }
      // Щит с металлической окантовкой и меч с гардой
      this.addPart(g, this.geo.box, darkArm, 0.11, 0.6, 0.46, -0.5, 0.54, 0.14);
      this.addPart(g, this.geo.box, steel, 0.13, 0.1, 0.48, -0.51, 0.54, 0.14, false);
      const swordPitch = e.dashTimer > 0 ? 1.3 : (e.dashWindup || 0) > 0 ? -0.52 : 0.42;
      const sword = this.addPart(g, this.geo.box, steel, 0.09, 1.12, 0.14, 0.52, 0.76 + ((e.dashWindup || 0) > 0 ? 0.16 : 0), 0.24);
      sword.rotation.x = swordPitch;
      const guard = this.addPart(g, this.geo.box, armor, 0.34, 0.08, 0.09, 0.52, 0.38 + ((e.dashWindup || 0) > 0 ? 0.12 : 0), 0.12);
      guard.rotation.x = swordPitch;
    } else if (e.kind === "cultist") {
      // Культист: поднимает посох и заряжает кристалл перед залпом, затем резко направляет посох вперёд
      const wind = e.shootTimer < 0.46 ? clamp((0.46 - e.shootTimer) / 0.46, 0, 1) : 0;
      const recoil = clamp((e.shootAnim || 0) / 0.26, 0, 1);
      const robe = this.getMat(col("#420d28"), { rough: 0.92 });
      const bone = this.getMat("#dfd0be", { rough: 0.85 });
      const trim = this.getMat("#ff4d6d", { emissive: "#ff2a5f", emissiveInt: 0.85 + wind * 0.85 + recoil * 0.7 });
      this.addPart(g, this.geo.cone, robe, 0.94, 0.96, 0.94, 0, 0.48, 0);
      this.addPart(g, this.geo.cyl, trim, 0.54, 0.07, 0.54, 0, 0.1, 0, false);
      this.addPart(g, this.geo.box, trim, 0.16, 0.72, 0.06, 0, 0.48, 0.36, false);
      this.addPart(g, this.geo.sphere, this.getMat("#120914"), 0.36, 0.36, 0.36, 0, 1.0, 0.02);
      this.addPart(g, this.geo.box, bone, 0.34, 0.36, 0.1, 0, 0.98, 0.32);
      this.addPart(g, this.geo.cone, robe, 0.68, 0.52, 0.68, 0, 1.3, -0.06);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#ff4d6d"), 0.075 + wind * 0.025, 0.075 + wind * 0.025, 0.06, s * 0.11, 1.01, 0.37, false);
      }
      const stLift = wind * 0.34;
      const stPitch = recoil * 0.75 - wind * 0.2;
      const stZ = 0.16 + recoil * 0.26;
      const staff = this.addPart(g, this.geo.cyl, this.getMat("#3d2a22"), 0.05, 1.22, 0.05, 0.48, 0.62 + stLift, stZ);
      staff.rotation.x = stPitch;
      const tipY = 1.24 + stLift - recoil * 0.16;
      const tipZ = stZ + recoil * 0.36;
      const haloR = 0.24 + wind * 0.18 + recoil * 0.22;
      const halo = this.addPart(g, this.geo.torus, trim, haloR, haloR, haloR, 0.48, tipY, tipZ, false);
      halo.rotation.y = t * (2.2 + wind * 6);
      const crysS = 1 + wind * 0.45 + recoil * 0.35;
      this.addPart(g, this.geo.octa, trim, 0.15 * crysS, 0.22 * crysS, 0.15 * crysS, 0.48, tipY + Math.sin(t * 4) * 0.05, tipZ, false);
    } else if (e.kind === "turret") {
      // Обелиск: кристалл взмывает и раскручивается перед залпом, затем с импульсом выстреливает кольцом
      const wind = e.shootTimer < 0.44 ? clamp((0.44 - e.shootTimer) / 0.44, 0, 1) : 0;
      const recoil = clamp((e.shootAnim || 0) / 0.26, 0, 1);
      const stone = this.getMat(col("#363140"), { rough: 0.88, metal: 0.18 });
      const trimS = this.getMat(col("#524a61"), { rough: 0.8, metal: 0.28 });
      const orb = this.getMat("#c77dff", { emissive: "#9d4edd", emissiveInt: 1.3 + wind * 0.9 + recoil * 0.8 });
      this.addPart(g, this.geo.cyl, stone, rad * 0.94, 0.26, rad * 0.94, 0, 0.13, 0);
      this.addPart(g, this.geo.box, stone, rad * 0.88, 1.25, rad * 0.88, 0, 0.88, 0);
      this.addPart(g, this.geo.box, trimS, rad * 1.0, 0.14, rad * 1.0, 0, 1.48, 0);
      this.addPart(g, this.geo.box, orb, rad * (0.94 + wind * 0.08), 0.08 + wind * 0.06, rad * (0.94 + wind * 0.08), 0, 0.9, 0, false);
      const cy = 1.98 + Math.sin(t * 3) * 0.1 + wind * 0.32 - recoil * 0.24;
      const ringR = 0.54 + wind * 0.24 + recoil * 0.38;
      const ring = this.addPart(g, this.geo.torus, orb, ringR, ringR, ringR, 0, cy, 0, false);
      ring.rotation.x = Math.PI / 2 + Math.sin(t * (1.8 + wind * 4)) * 0.3;
      ring.rotation.y = t * (1.6 + wind * 5);
      const cs = 1 + wind * 0.25 + recoil * 0.3;
      const crystal = this.addPart(g, this.geo.octa, orb, 0.3 * cs, 0.48 * cs, 0.3 * cs, 0, cy, 0, false);
      crystal.rotation.y = t * (2.2 + wind * 8);
    } else if (e.kind === "bomber") {
      // Подрывник: окованная железом бомба-существо с трещиной пламени и лапками
      const pulse = 1 + Math.sin(t * 9) * 0.08;
      const body = this.getMat(col("#291d24"), { emissive: "#ff595e", emissiveInt: 0.35, rough: 0.72 });
      const iron = this.getMat("#4f5666", { metal: 0.65, rough: 0.4 });
      this.addPart(g, this.geo.sphere, body, rad * pulse, rad * pulse, rad * pulse, 0, rad * 0.94, 0);
      this.addPart(g, this.geo.cyl, iron, rad * 1.03 * pulse, 0.1, rad * 1.03 * pulse, 0, rad * 0.94, 0, false);
      this.addPart(g, this.geo.cyl, iron, 0.2, 0.24, 0.2, 0, rad * 1.88, 0);
      const fuse = this.addPart(g, this.geo.cyl, this.getMat("#c9b086"), 0.045, 0.26, 0.045, 0.08, rad * 2.04, 0, false);
      fuse.rotation.z = -0.45;
      this.addPart(g, this.geo.sphere, eyeGlow("#ffd166"), 0.13, 0.13, 0.13, 0.16, rad * 2.16, 0, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.box, iron, 0.18, 0.14, 0.26, s * 0.22, 0.08, 0.05);
        this.addPart(g, this.geo.sphere, eyeGlow("#ff7b00"), 0.13, 0.13, 0.09, s * 0.22, rad * 1.06, rad * 0.88, false);
      }
    } else if (e.kind === "cave_bat") {
      // Пещерная мышь: кожистые крылья с частыми взмахами, острые уши и ультразвуковая пасть
      const flap = Math.sin(t * 20 + (e.animOffset || 0)) * 0.65;
      const hov = 1.66 + Math.sin(t * 5.5 + (e.animOffset || 0)) * 0.14;
      const fur = this.getMat(col("#3a2f42"), { rough: 0.88 });
      const wingM = this.getMat(col("#5c4469"), { rough: 0.82 });
      this.addPart(g, this.geo.sphere, fur, rad * 0.72, rad * 0.62, rad * 0.86, 0, hov, 0);
      for (const s of [-1, 1]) {
        const ear = this.addPart(g, this.geo.cone, fur, 0.14, 0.34, 0.12, s * 0.18, hov + 0.34, 0.08);
        ear.rotation.z = -s * 0.25;
        const w = this.addPart(g, this.geo.box, wingM, rad * 1.55, 0.05, rad * 0.82, s * rad * 0.98, hov + flap * 0.24, -0.05, false);
        w.rotation.z = s * (0.28 + flap);
        this.addPart(g, this.geo.sphere, eyeGlow("#c77dff"), 0.09, 0.09, 0.07, s * 0.14, hov + 0.05, rad * 0.74, false);
      }
      this.addPart(g, this.geo.cone, whiteMat, 0.06, 0.14, 0.06, -0.08, hov - 0.12, rad * 0.78, false);
      this.addPart(g, this.geo.cone, whiteMat, 0.06, 0.14, 0.06, 0.08, hov - 0.12, rad * 0.78, false);
    } else if (e.kind === "stone_beetle") {
      // Каменный жук: массивный гранёный панцирь, рог-таран и светящиеся швы при разгоне
      const wind = (e.dashWindup || 0) > 0 ? 1 : 0;
      const dash = (e.dashTimer || 0) > 0 ? 1 : 0;
      const rockM = this.getMat(col("#4d565e"), { rough: 0.9, metal: 0.25 });
      const crestM = this.getMat(col("#788691"), { rough: 0.78, metal: 0.35 });
      const seamM = this.getMat("#f5c451", { emissive: "#ff9f1c", emissiveInt: 0.4 + (wind + dash) * 1.2 });
      const wig = Math.sin(t * (dash ? 22 : 10)) * 0.08;
      this.addPart(g, this.geo.sphere, rockM, rad * 1.05, rad * 0.78, rad * 1.18, 0, rad * 0.74, 0);
      this.addPart(g, this.geo.box, crestM, rad * 0.74, 0.18, rad * 1.05, 0, rad * 1.28, -0.06);
      this.addPart(g, this.geo.box, seamM, 0.08, 0.16, rad * 1.12, 0, rad * 1.32, -0.04, false);
      const horn = this.addPart(g, this.geo.cone, crestM, 0.22, 0.62, 0.22, 0, rad * 0.78, rad * 1.25);
      horn.rotation.x = Math.PI * 0.42;
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#ff9f1c"), 0.1, 0.08, 0.08, s * 0.22, rad * 0.76, rad * 0.98, false);
        for (let l = -1; l <= 1; l++) {
          this.addPart(g, this.geo.box, rockM, 0.36, 0.1, 0.12, s * rad * 0.96, 0.14 + wig * l, l * 0.32);
        }
      }
    } else if (e.kind === "spore_shroom") {
      // Споровик: мясистая ножка и широкая пятнистая шляпка, приседающая перед облаком спор
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const sq = 1 - wind * 0.26;
      const stemM = this.getMat(col("#c9bc9c"), { rough: 0.9 });
      const capM = this.getMat(col("#4d6e35"), { rough: 0.85, emissive: wind > 0.1 ? "#70e000" : null, emissiveInt: wind * 0.7 });
      const spotM = this.getMat("#d9ed92", { emissive: "#9ef01a", emissiveInt: 0.6 + wind * 0.9 });
      this.addPart(g, this.geo.cyl, stemM, rad * 0.56, 0.72 * sq, rad * 0.56, 0, 0.36 * sq, 0);
      this.addPart(g, this.geo.sphere, capM, rad * (1.28 + wind * 0.16), rad * 0.68 * sq, rad * (1.28 + wind * 0.16), 0, 0.86 * sq, 0);
      for (const [sx, sy, sz] of [[-0.36, 0.22, 0.2], [0.34, 0.24, -0.18], [0, 0.36, -0.26], [0.1, 0.3, 0.32]]) {
        this.addPart(g, this.geo.sphere, spotM, 0.14, 0.08, 0.14, sx, 0.86 * sq + sy, sz, false);
      }
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#9ef01a"), 0.09, 0.09, 0.06, s * 0.15, 0.44 * sq, rad * 0.54, false);
      }
    } else if (e.kind === "bone_archer") {
      // Костяной лучник: обнажённая грудная клетка, череп с челюстью, колчан за спиной и изогнутый лук
      const wind = e.shootTimer < 0.5 ? clamp((0.5 - e.shootTimer) / 0.5, 0, 1) : 0;
      const bone = this.getMat(col("#e6ded0"), { rough: 0.78 });
      const rag = this.getMat(col("#2c362e"), { rough: 0.92 });
      const bowM = this.getMat("#8a5a32", { rough: 0.78 });
      const walk = Math.hypot(e.vx, e.vy) > 12 ? Math.sin(t * 9) * 0.12 : 0;
      // Костяные ноги, позвоночник и 3 пары рёбер
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.cyl, bone, 0.075, 0.42, 0.075, s * 0.15, 0.21, s * walk);
      }
      this.addPart(g, this.geo.cyl, bone, 0.08, 0.52, 0.08, 0, 0.64, 0);
      for (const ry of [0.54, 0.66, 0.78]) {
        this.addPart(g, this.geo.box, bone, 0.42, 0.06, 0.24, 0, ry, 0.02);
      }
      // Рваный наплечник и колчан со стрелами за спиной
      this.addPart(g, this.geo.box, rag, 0.58, 0.18, 0.34, 0, 0.86, -0.04);
      const quiv = this.addPart(g, this.geo.cyl, bowM, 0.11, 0.54, 0.11, -0.18, 0.84, -0.24);
      quiv.rotation.z = 0.32;
      // Череп с челюстью и утопленными бирюзовыми глазницами
      this.addPart(g, this.geo.sphere, bone, 0.31, 0.32, 0.31, 0, 1.15, 0.02);
      this.addPart(g, this.geo.box, bone, 0.24, 0.14, 0.22, 0, 0.98, 0.1);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeDark, 0.09, 0.09, 0.06, s * 0.11, 1.16, 0.27, false);
        this.addPart(g, this.geo.sphere, eyeGlow("#72efdd"), 0.055, 0.055, 0.05, s * 0.11, 1.16, 0.3, false);
      }
      // Составной лук (два изогнутых плеча + тетива + светящаяся стрела)
      const bowG = this.allocGroup();
      bowG.position.set(0.36, 0.78, 0.34);
      const limbUp = this.addPart(bowG, this.geo.cyl, bowM, 0.045, 0.46, 0.045, 0, 0.2, 0.08);
      limbUp.rotation.x = -0.45;
      const limbDn = this.addPart(bowG, this.geo.cyl, bowM, 0.045, 0.46, 0.045, 0, -0.2, 0.08);
      limbDn.rotation.x = 0.45;
      this.addPart(bowG, this.geo.box, eyeGlow("#e0fbfc"), 0.05, 0.05, 0.82, 0, 0, 0.16 - wind * 0.22, false);
      g.add(bowG);
    } else if (e.kind === "crypt_wraith") {
      // Призрак склепа: парящий полупрозрачный саван, цепи и бледно-бирюзовое ядро
      const hov = 1.88 + Math.sin(t * 3.8 + (e.animOffset || 0)) * 0.14;
      const phase = e.aiMode === "phase";
      const op = phase ? 0.45 : 0.84;
      const shroud = this.getMat(col("#3a5a6e"), { opacity: op, emissive: "#4cc9f0", emissiveInt: phase ? 0.85 : 0.35 });
      const core = this.getMat("#caf0f8", { emissive: "#72efdd", emissiveInt: 1.2, opacity: op });
      this.addPart(g, this.geo.cone, shroud, rad * 1.1, 1.28, rad * 1.1, 0, hov, 0, false);
      this.addPart(g, this.geo.sphere, core, 0.32, 0.36, 0.32, 0, hov + 0.52, 0.04, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#ffffff"), 0.09, 0.09, 0.07, s * 0.13, hov + 0.54, 0.33, false);
        const arm = this.addPart(g, this.geo.cone, shroud, 0.16, 0.62, 0.16, s * 0.44, hov + 0.15, 0.22, false);
        arm.rotation.x = 0.85;
      }
    } else if (e.kind === "chrono_tick") {
      // Часовой клещ: латунный корпус-циферблат с вращающейся шестернёй на спине и 4 лапами
      const brass = this.getMat(col("#c9973e"), { metal: 0.72, rough: 0.32 });
      const darkM = this.getMat("#26222e", { metal: 0.55, rough: 0.45 });
      const wig = Math.sin(t * 15) * 0.12;
      this.addPart(g, this.geo.cyl, brass, rad * 0.92, 0.34, rad * 0.92, 0, 0.42, 0);
      const gear = this.addPart(g, this.geo.torus, eyeGlow("#72efdd"), rad * 0.75, rad * 0.75, rad * 0.75, 0, 0.68, 0, false);
      gear.rotation.x = Math.PI / 2;
      gear.rotation.z = t * 5.5;
      this.addPart(g, this.geo.octa, eyeGlow("#ffd166"), 0.2, 0.24, 0.2, 0, 0.72, 0, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#72efdd"), 0.09, 0.09, 0.07, s * 0.18, 0.44, rad * 0.88, false);
        for (const lz of [-0.26, 0.24]) {
          const leg = this.addPart(g, this.geo.box, darkM, 0.46, 0.07, 0.08, s * rad * 0.98, 0.22 + wig * s, lz);
          leg.rotation.z = -s * 0.55;
        }
      }
    } else if (e.kind === "deep_leech") {
      // Глубинная пиявка: сегментированное извивающееся тело с зубастой присоской
      const bodyM = this.getMat(col("#4a2545"), { rough: 0.68 });
      const ringM = this.getMat(col("#80b918"), { emissive: "#70e000", emissiveInt: 0.45 });
      for (let seg = 0; seg < 4; seg++) {
        const sx = Math.sin(t * 10 - seg * 1.1) * 0.14 * seg;
        const sc = 1 - seg * 0.16;
        this.addPart(g, this.geo.sphere, seg % 2 ? ringM : bodyM, rad * 0.76 * sc, rad * 0.62 * sc, rad * 0.78 * sc, sx, rad * 0.54 * sc, -seg * 0.34);
      }
      this.addPart(g, this.geo.torusThin, ringM, rad * 0.42, rad * 0.42, rad * 0.42, 0, rad * 0.54, rad * 0.66, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#ccff33"), 0.08, 0.08, 0.06, s * 0.2, rad * 0.72, rad * 0.58, false);
      }
    } else if (e.kind === "frost_wisp") {
      // Ледяной огонёк: парящий хрустальный кристалл в ледяном ореоле
      const hov = 1.84 + Math.sin(t * 4.5 + (e.animOffset || 0)) * 0.14;
      const iceM = this.getMat(col("#48cae4"), { emissive: "#00b4d8", emissiveInt: 0.95, metal: 0.3, rough: 0.18 });
      const core = this.addPart(g, this.geo.octa, iceM, rad * 0.74, rad * 1.18, rad * 0.74, 0, hov, 0);
      core.rotation.y = t * 2.6;
      const ring = this.addPart(g, this.geo.torusThin, eyeGlow("#caf0f8"), rad * 1.05, rad * 1.05, rad * 1.05, 0, hov, 0, false);
      ring.rotation.x = Math.PI / 2 + Math.sin(t * 3) * 0.35;
      ring.rotation.y = t * 3.2;
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#ffffff"), 0.09, 0.09, 0.07, s * 0.14, hov + 0.06, rad * 0.56, false);
      }
    } else if (e.kind === "ice_golem") {
      // Ледяной голем: гранёный ледниковый колосс с раздельными ногами, кристаллической короной и ледяными кулаками
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const walk = Math.hypot(e.vx, e.vy) > 10 ? Math.sin(t * 6) * 0.12 : 0;
      const iceBody = this.getMat(col("#326482"), { metal: 0.38, rough: 0.32 });
      const iceDark = this.getMat(col("#1c3f57"), { metal: 0.42, rough: 0.42 });
      const frostTrim = this.getMat("#90e0ef", { emissive: "#48cae4", emissiveInt: 0.8 + wind * 0.9 });
      // Мощные гранёные ноги и пояс
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.box, iceDark, 0.28, 0.44, 0.3, s * 0.26, 0.22, s * walk);
      }
      this.addPart(g, this.geo.cyl, iceDark, rad * 0.62, 0.2, rad * 0.56, 0, 0.46, 0);
      // Широкая кристаллическая грудь с утопленным ледяным сердцем
      this.addPart(g, this.geo.octa, iceBody, rad * 0.92, 0.58, rad * 0.72, 0, 0.88, 0);
      this.addPart(g, this.geo.octa, frostTrim, 0.22, 0.3, 0.14, 0, 0.88, rad * 0.56, false);
      // Голова с ледяным шлемом-короной и утопленным визором
      this.addPart(g, this.geo.octa, iceBody, rad * 0.44, 0.38, rad * 0.44, 0, 1.44, 0.04);
      this.addPart(g, this.geo.cone, frostTrim, 0.18, 0.36, 0.18, 0, 1.78, 0.02, false);
      this.addPart(g, this.geo.box, eyeDark, 0.36, 0.09, 0.08, 0, 1.45, rad * 0.38, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#caf0f8"), 0.07, 0.06, 0.05, s * 0.11, 1.45, rad * 0.43, false);
        // Кристаллические наплечники и массивные ледяные кулаки
        const pSh = this.addPart(g, this.geo.cone, frostTrim, 0.34, 0.52, 0.34, s * rad * 0.92, 1.18 + wind * 0.16, 0);
        pSh.rotation.z = -s * 0.55;
        this.addPart(g, this.geo.box, iceDark, 0.22, 0.46, 0.22, s * rad * 0.96, 0.78 + wind * 0.24, 0.08);
        this.addPart(g, this.geo.octa, frostTrim, 0.26, 0.26, 0.28, s * rad * 0.96, 0.46 + wind * 0.32, 0.16);
      }
    } else if (e.kind === "glacier_turret") {
      // Ледяной шпиль (вышка): ступенчатый постамент, 3 гранёных кристалла и парящая снежинка-призма
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const baseM = this.getMat(col("#1d4059"), { metal: 0.4, rough: 0.36 });
      const iceM = this.getMat(col("#48cae4"), { metal: 0.45, rough: 0.2 });
      const crysM = this.getMat("#90e0ef", { emissive: "#4cc9f0", emissiveInt: 1.15 + wind * 0.9 });
      this.addPart(g, this.geo.cyl, baseM, rad * 0.96, 0.24, rad * 0.96, 0, 0.12, 0);
      this.addPart(g, this.geo.cyl, iceM, rad * 0.72, 0.16, rad * 0.72, 0, 0.3, 0);
      this.addPart(g, this.geo.cone, baseM, rad * 0.9, 1.32, rad * 0.9, 0, 0.98, 0);
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3;
        const sub = this.addPart(g, this.geo.cone, iceM, 0.28, 0.76, 0.28, Math.cos(a) * 0.36, 0.64, Math.sin(a) * 0.36);
        sub.rotation.z = -Math.cos(a) * 0.25;
        sub.rotation.x = Math.sin(a) * 0.25;
      }
      const topY = 1.94 + wind * 0.24 + Math.sin(t * 3.5) * 0.08;
      const top = this.addPart(g, this.geo.octa, crysM, 0.32, 0.52, 0.32, 0, topY, 0, false);
      top.rotation.y = t * (2.5 + wind * 6);
      const r1 = this.addPart(g, this.geo.torusThin, crysM, 0.56 + wind * 0.18, 0.56 + wind * 0.18, 0.56 + wind * 0.18, 0, topY, 0, false);
      r1.rotation.x = Math.PI / 2;
      r1.rotation.z = t * 3;
    } else if (e.kind === "snow_stalker") {
      // Снежный хищник: аккуратный арктический волк с чёткой мордой, стоячими ушами, ледяным гребнем и хвостом (без вылезаний!)
      const fur = this.getMat(col("#dbeaf2"), { rough: 0.78 });
      const furShade = this.getMat(col("#a8c4d4"), { rough: 0.84 });
      const darkClaw = this.getMat("#243442", { rough: 0.65 });
      const ice = this.getMat("#48cae4", { emissive: "#00b4d8", emissiveInt: 0.7 });
      const wig = Math.sin(t * 14) * 0.12;
      // Обтекаемое туловище (грудина + круп) ровно над лапами
      this.addPart(g, this.geo.sphere, fur, rad * 0.56, 0.32, rad * 0.76, 0, 0.46, 0.12);
      this.addPart(g, this.geo.sphere, furShade, rad * 0.48, 0.28, rad * 0.66, 0, 0.44, -0.26);
      // Шея и аккуратно посаженная волчья голова с вытянутой мордой и носом
      this.addPart(g, this.geo.sphere, fur, 0.27, 0.25, 0.28, 0, 0.64, rad * 0.58);
      this.addPart(g, this.geo.box, fur, 0.2, 0.14, 0.24, 0, 0.58, rad * 0.86);
      this.addPart(g, this.geo.sphere, darkClaw, 0.055, 0.045, 0.045, 0, 0.6, rad * 1.0, false);
      // Ледяной гребень строго по позвоночнику + пушистый хвост
      for (let k = 0; k < 3; k++) {
        const sp = this.addPart(g, this.geo.cone, ice, 0.11, 0.28 - k * 0.03, 0.14, 0, 0.74 - k * 0.03, 0.16 - k * 0.26, false);
        sp.rotation.x = -0.38;
      }
      const tail = this.addPart(g, this.geo.cone, furShade, 0.16, 0.48, 0.16, Math.sin(t * 10) * 0.08, 0.52, -rad * 0.94);
      tail.rotation.x = -1.15;
      for (const s of [-1, 1]) {
        // Стоячие уши на макушке
        const ear = this.addPart(g, this.geo.cone, furShade, 0.1, 0.22, 0.09, s * 0.15, 0.88, rad * 0.52);
        ear.rotation.z = -s * 0.18;
        // Утопленные светящиеся глаза ровно на морде
        this.addPart(g, this.geo.sphere, eyeGlow("#38bdf8"), 0.055, 0.05, 0.045, s * 0.13, 0.68, rad * 0.8, false);
        // 4 лапы с тёмными когтями ровно под корпусом
        this.addPart(g, this.geo.cyl, fur, 0.075, 0.34, 0.075, s * 0.24, 0.19, 0.3 + wig * s);
        this.addPart(g, this.geo.box, darkClaw, 0.11, 0.07, 0.14, s * 0.24, 0.04, 0.34 + wig * s);
        this.addPart(g, this.geo.cyl, furShade, 0.075, 0.34, 0.075, s * 0.22, 0.19, -0.32 - wig * s);
        this.addPart(g, this.geo.box, darkClaw, 0.11, 0.07, 0.14, s * 0.22, 0.04, -0.28 - wig * s);
      }
    } else if (e.kind === "cinder_imp") {
      // Угольный бес: шустрый рогатый огненный чертёнок с пылающим хвостом
      const bodyM = this.getMat(col("#7a1f16"), { rough: 0.75, emissive: "#ff595e", emissiveInt: 0.35 });
      const fireM = eyeGlow("#ff9f1c");
      const hop = Math.abs(Math.sin(t * 9 + (e.animOffset || 0))) * 0.2;
      this.addPart(g, this.geo.sphere, bodyM, rad * 0.78, rad * 0.82, rad * 0.78, 0, 0.56 + hop, 0);
      this.addPart(g, this.geo.sphere, bodyM, rad * 0.64, rad * 0.6, rad * 0.64, 0, 1.04 + hop, 0.04);
      for (const s of [-1, 1]) {
        const horn = this.addPart(g, this.geo.cone, this.getMat("#241414"), 0.11, 0.34, 0.11, s * 0.22, 1.38 + hop, 0);
        horn.rotation.z = -s * 0.42;
        this.addPart(g, this.geo.sphere, fireM, 0.09, 0.08, 0.07, s * 0.14, 1.06 + hop, rad * 0.56, false);
      }
      this.addPart(g, this.geo.cone, fireM, 0.2, 0.42, 0.2, 0, 0.54 + hop, -rad * 0.92, false);
    } else if (e.kind === "slag_brute") {
      // Шлаковый громила: ходячий горн с решётчатым брюхом, рогатым кузнечным шлемом и тяжёлой булавой на рукояти
      const wind = e.shootTimer < 0.48 ? clamp((0.48 - e.shootTimer) / 0.48, 0, 1) : 0;
      const walk = Math.hypot(e.vx, e.vy) > 10 ? Math.sin(t * 6.5) * 0.12 : 0;
      const slag = this.getMat(col("#36201c"), { rough: 0.78, metal: 0.52 });
      const iron = this.getMat("#524646", { metal: 0.72, rough: 0.35 });
      const lava = this.getMat("#ff6b00", { emissive: "#ff7b00", emissiveInt: 1.05 + wind * 0.9 });
      // Бронированные ноги + бочкообразный корпус-печь с решёткой
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.cyl, iron, 0.16, 0.42, 0.16, s * 0.28, 0.21, s * walk);
      }
      this.addPart(g, this.geo.cyl, slag, rad * 0.72, 0.86, rad * 0.66, 0, 0.82, 0);
      this.addPart(g, this.geo.box, lava, rad * 0.56, 0.44, 0.14, 0, 0.82, rad * 0.56, false);
      for (const gy of [-0.12, 0.12]) {
        this.addPart(g, this.geo.box, iron, rad * 0.62, 0.07, 0.1, 0, 0.82 + gy, rad * 0.64, false);
      }
      // Рогатый железный шлем с дымоходом
      this.addPart(g, this.geo.cyl, iron, rad * 0.42, 0.42, rad * 0.42, 0, 1.44, 0.02);
      this.addPart(g, this.geo.cyl, slag, 0.12, 0.26, 0.12, 0, 1.72, -0.06);
      for (const s of [-1, 1]) {
        const horn = this.addPart(g, this.geo.cone, iron, 0.12, 0.36, 0.12, s * 0.32, 1.62, 0.02);
        horn.rotation.z = -s * 0.58;
        this.addPart(g, this.geo.box, eyeGlow("#ffe066"), 0.14, 0.06, 0.06, s * 0.14, 1.44, rad * 0.41, false);
      }
      // Молот-булава на рукояти в отдельной группе (замахивается ровно без отрыва)
      const hamG = this.allocGroup();
      hamG.position.set(rad * 0.86, 0.94, 0.14);
      hamG.rotation.x = 0.25 - wind * 1.15;
      this.addPart(hamG, this.geo.cyl, this.getMat("#4a2d1b"), 0.07, 0.96, 0.07, 0, 0.2, 0.12);
      this.addPart(hamG, this.geo.box, iron, 0.44, 0.34, 0.58, 0, 0.68, 0.12);
      this.addPart(hamG, this.geo.box, lava, 0.48, 0.14, 0.62, 0, 0.68, 0.12, false);
      g.add(hamG);
    } else if (e.kind === "magma_slime") {
      // Магмовый слизень: булькающий купол лавы в треснувшей корке базальта
      const pulse = 1 + Math.sin(t * 7 + (e.animOffset || 0)) * 0.1;
      const crust = this.getMat(col("#382320"), { rough: 0.92 });
      const magma = this.getMat("#ff6b00", { emissive: "#ff4500", emissiveInt: 1.15 });
      this.addPart(g, this.geo.sphere, magma, rad * 1.02 * pulse, rad * 0.72 / pulse, rad * 1.02 * pulse, 0, rad * 0.62, 0);
      this.addPart(g, this.geo.sphere, crust, rad * 0.86, rad * 0.56, rad * 0.86, 0, rad * 0.82, -0.05);
      this.addPart(g, this.geo.sphere, eyeGlow("#ffe066"), 0.16, 0.16, 0.16, -0.24, rad * 1.14 + Math.sin(t * 9) * 0.08, 0.12, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#fff3b0"), 0.1, 0.1, 0.07, s * 0.22, rad * 0.68, rad * 0.92, false);
      }
    } else if (e.kind === "forge_brazier") {
      // Жаровня горна (вышка): кованая тренога из 3 ног, ребристая чаша с раскалёнными углями и двуслойное пламя
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const iron = this.getMat(col("#2d272b"), { metal: 0.74, rough: 0.38 });
      const fire = this.getMat("#ff7b00", { emissive: "#ff9f1c", emissiveInt: 1.3 + wind * 0.9 });
      const coreF = eyeGlow("#ffe066");
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3;
        const leg = this.addPart(g, this.geo.cyl, iron, 0.11, 1.12, 0.11, Math.cos(a) * 0.36, 0.52, Math.sin(a) * 0.36);
        leg.rotation.z = Math.cos(a) * 0.26;
        leg.rotation.x = -Math.sin(a) * 0.26;
      }
      const bowl = this.addPart(g, this.geo.cyl, iron, rad * 0.98, 0.34, rad * 0.98, 0, 1.18, 0);
      const rim = this.addPart(g, this.geo.torusThin, iron, rad * 1.02, rad * 1.02, rad * 1.02, 0, 1.35, 0, false);
      rim.rotation.x = Math.PI / 2;
      this.addPart(g, this.geo.cyl, fire, rad * 0.84, 0.08, rad * 0.84, 0, 1.36, 0, false);
      const flH = 0.92 + Math.sin(t * 9) * 0.14 + wind * 0.35;
      const flame = this.addPart(g, this.geo.cone, fire, rad * (0.8 + wind * 0.2), flH, rad * (0.8 + wind * 0.2), 0, 1.38 + flH * 0.46, 0, false);
      flame.rotation.y = t * 4;
      this.addPart(g, this.geo.cone, coreF, rad * 0.42, flH * 0.68, rad * 0.42, 0, 1.38 + flH * 0.32, 0, false);
    } else if (e.kind === "shadow_acolyte") {
      // Адепт теней: стремительный ассасин с раздвоенными фалдами плаща, высоким воротником, золотой полумаской и парными серпами
      const wind = e.shootTimer < 0.4 ? clamp((0.4 - e.shootTimer) / 0.4, 0, 1) : 0;
      const robe = this.getMat(col("#1c142e"), { rough: 0.86 });
      const trim = this.getMat("#4a2d7a", { rough: 0.72 });
      const gold = this.getMat("#e6b84c", { metal: 0.76, rough: 0.24 });
      const blade = eyeGlow("#c77dff");
      // Стройный силуэт + раздвоенные фалды вместо конуса
      this.addPart(g, this.geo.cyl, robe, 0.28, 0.74, 0.24, 0, 0.64, 0);
      this.addPart(g, this.geo.box, trim, 0.32, 0.56, 0.07, 0, 0.34, -0.22).rotation.x = 0.22;
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.cyl, robe, 0.09, 0.36, 0.09, s * 0.13, 0.18, 0);
        // Высокий заострённый воротник
        const colP = this.addPart(g, this.geo.box, trim, 0.1, 0.42, 0.22, s * 0.32, 1.1, -0.06);
        colP.rotation.z = -s * 0.26;
      }
      // Голова с рогатой золотой венецианской маской
      this.addPart(g, this.geo.sphere, robe, 0.3, 0.34, 0.3, 0, 1.24, 0);
      this.addPart(g, this.geo.octa, gold, 0.24, 0.28, 0.08, 0, 1.22, 0.27);
      for (const s of [-1, 1]) {
        const brow = this.addPart(g, this.geo.cone, gold, 0.07, 0.24, 0.07, s * 0.16, 1.44, 0.22);
        brow.rotation.z = -s * 0.42;
        this.addPart(g, this.geo.octa, blade, 0.08, 0.045, 0.05, s * 0.1, 1.25, 0.33, false);
        // Парные теневые клинки обратным хватом
        const dgr = this.addPart(g, this.geo.octa, blade, 0.1, 0.52, 0.06, s * (0.44 + wind * 0.1), 0.74 + wind * 0.14, 0.24, false);
        dgr.rotation.x = Math.PI * 0.42 - wind * 0.35;
        dgr.rotation.z = s * 0.24;
      }
    } else if (e.kind === "bell_gargoyle") {
      // Соборная горгулья: каменные крылья, рога и бронзовый колокол на груди
      const flap = Math.sin(t * 12 + (e.animOffset || 0)) * 0.48;
      const hov = 1.7 + Math.sin(t * 4.2 + (e.animOffset || 0)) * 0.14;
      const stone = this.getMat(col("#524e63"), { rough: 0.86, metal: 0.22 });
      const bronze = this.getMat("#d9a84e", { metal: 0.72, rough: 0.32 });
      this.addPart(g, this.geo.box, stone, rad * 0.88, 0.84, rad * 0.72, 0, hov, 0);
      this.addPart(g, this.geo.sphere, stone, 0.36, 0.36, 0.36, 0, hov + 0.54, 0.08);
      this.addPart(g, this.geo.cone, bronze, 0.3, 0.36, 0.3, 0, hov + 0.04, rad * 0.44);
      for (const s of [-1, 1]) {
        const w = this.addPart(g, this.geo.box, stone, rad * 1.45, 0.07, 0.62, s * rad * 0.96, hov + 0.24 + flap * 0.2, -0.14);
        w.rotation.z = s * (0.3 + flap);
        this.addPart(g, this.geo.sphere, eyeGlow("#ffd166"), 0.09, 0.08, 0.07, s * 0.14, hov + 0.58, 0.4, false);
      }
    } else if (e.kind === "censer_monk") {
      // Монах с кадилом: соборная митра, золотая епитрахиль, кронштейн с цепью и качающееся кадило
      const robe = this.getMat(col("#36264a"), { rough: 0.9 });
      const cowl = this.getMat(col("#221633"), { rough: 0.92 });
      const gold = this.getMat("#f5c451", { metal: 0.76, rough: 0.24 });
      const swing = Math.sin(t * 5.8 + (e.animOffset || 0)) * 0.48;
      this.addPart(g, this.geo.cyl, robe, 0.42, 0.92, 0.38, 0, 0.46, 0);
      this.addPart(g, this.geo.box, gold, 0.16, 0.84, 0.06, 0, 0.46, 0.38, false);
      // Митра-капюшон и утопленное лицо
      this.addPart(g, this.geo.sphere, cowl, 0.34, 0.34, 0.34, 0, 1.12, 0);
      this.addPart(g, this.geo.cone, gold, 0.44, 0.44, 0.34, 0, 1.46, 0);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.sphere, eyeGlow("#ffd166"), 0.075, 0.075, 0.055, s * 0.12, 1.14, 0.31, false);
      }
      // Стержень-кронштейн + качающаяся цепь и золотое кадило (в сгруппированном маятнике)
      this.addPart(g, this.geo.cyl, gold, 0.045, 0.58, 0.045, 0.44, 0.96, 0.24).rotation.x = 1.25;
      const censerG = this.allocGroup();
      censerG.position.set(0.44, 1.04, 0.5);
      censerG.rotation.z = swing;
      this.addPart(censerG, this.geo.cyl, gold, 0.028, 0.46, 0.028, 0, -0.23, 0, false);
      this.addPart(censerG, this.geo.octa, eyeGlow("#ff9f1c"), 0.18, 0.22, 0.18, 0, -0.5, 0, false);
      g.add(censerG);
    } else if (e.kind === "stained_idol") {
      // Витражный идол (вышка): готическая арка из 2 колонн, мозаичный витраж из 3 стёкол и солнечный нимб
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const stone = this.getMat(col("#39314d"), { rough: 0.82, metal: 0.26 });
      const gold = this.getMat("#f5c451", { metal: 0.74, rough: 0.26 });
      this.addPart(g, this.geo.box, stone, rad * 1.16, 0.22, rad * 0.92, 0, 0.11, 0);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.box, stone, 0.24, 1.46, 0.34, s * rad * 0.48, 0.94, 0);
        this.addPart(g, this.geo.box, gold, 0.28, 0.1, 0.38, s * rad * 0.48, 1.66, 0);
      }
      this.addPart(g, this.geo.box, stone, rad * 1.2, 0.2, 0.38, 0, 1.72, 0);
      // 3 цветных витражных панели строго между колоннами (без наложений)
      this.addPart(g, this.geo.box, this.getMat("#c77dff", { emissive: "#9d4edd", emissiveInt: 0.9 + wind * 0.9 }), 0.24, 1.24, 0.1, -0.22, 0.94, 0, false);
      this.addPart(g, this.geo.box, this.getMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.0 + wind * 0.9 }), 0.22, 1.32, 0.12, 0, 0.94, 0, false);
      this.addPart(g, this.geo.box, this.getMat("#4cc9f0", { emissive: "#38bdf8", emissiveInt: 0.9 + wind * 0.9 }), 0.24, 1.24, 0.1, 0.22, 0.94, 0, false);
      const halo = this.addPart(g, this.geo.torusThin, eyeGlow("#f5c451"), 0.52 + wind * 0.18, 0.52 + wind * 0.18, 0.52 + wind * 0.18, 0, 2.08, 0, false);
      halo.rotation.y = t * 2.5;
    } else if (e.kind === "void_eye") {
      // Око пустоты: крупное парящее глазное яблоко Бездны в тёмном кольце рун
      const hov = 1.82 + Math.sin(t * 3.8 + (e.animOffset || 0)) * 0.14;
      const orbM = this.getMat(col("#221233"), { rough: 0.35, metal: 0.35, emissive: "#7b2cbf", emissiveInt: 0.55 });
      this.addPart(g, this.geo.sphere, orbM, rad * 0.96, rad * 0.96, rad * 0.96, 0, hov, 0);
      this.addPart(g, this.geo.sphere, eyeGlow("#ff4d6d"), rad * 0.52, rad * 0.52, 0.2, 0, hov, rad * 0.82, false);
      this.addPart(g, this.geo.sphere, eyeDark, rad * 0.24, rad * 0.42, 0.14, 0, hov, rad * 0.96, false);
      const r1 = this.addPart(g, this.geo.torusThin, eyeGlow("#c77dff"), rad * 1.38, rad * 1.38, rad * 1.38, 0, hov, 0, false);
      r1.rotation.x = Math.PI / 2 + Math.sin(t * 2.5) * 0.4;
      r1.rotation.y = t * 2.8;
    } else if (e.kind === "rift_hound") {
      // Гончая разлома: обсидиановый скелет-хищник со светящимся хребтом, рогатой маской-черепом и двумя хвостами-хлыстами
      const hide = this.getMat(col("#170d24"), { rough: 0.62, metal: 0.36 });
      const boneV = this.getMat(col("#3a2254"), { rough: 0.55, metal: 0.42 });
      const glow = eyeGlow("#e0aaff");
      const crimson = eyeGlow("#ff4d6d");
      const wig = Math.sin(t * 16) * 0.14;
      // Горбатое туловище с открытым светящимся позвоночником и 3 рёберными дугами
      this.addPart(g, this.geo.cyl, glow, 0.12, rad * 1.32, 0.12, 0, 0.52, -0.02, false).rotation.x = Math.PI / 2;
      for (const rz of [-0.24, 0.04, 0.3]) {
        this.addPart(g, this.geo.torusThin, hide, 0.26, 0.26, 0.26, 0, 0.52, rz);
      }
      // Вытянутый рогатый череп без вылезающих глаз
      this.addPart(g, this.geo.octa, boneV, 0.26, 0.24, 0.38, 0, 0.66, rad * 0.72);
      for (const s of [-1, 1]) {
        const horn = this.addPart(g, this.geo.cone, hide, 0.09, 0.34, 0.09, s * 0.18, 0.86, rad * 0.54);
        horn.rotation.x = -0.58;
        horn.rotation.z = -s * 0.28;
        this.addPart(g, this.geo.octa, crimson, 0.075, 0.045, 0.05, s * 0.12, 0.69, rad * 0.96, false);
        this.addPart(g, this.geo.cyl, hide, 0.07, 0.4, 0.07, s * 0.26, 0.21, 0.32 + wig * s);
        this.addPart(g, this.geo.cyl, boneV, 0.07, 0.4, 0.07, s * 0.24, 0.21, -0.32 - wig * s);
        const tail = this.addPart(g, this.geo.cone, glow, 0.08, 0.62, 0.08, s * 0.18, 0.66, -rad * 0.94, false);
        tail.rotation.x = -0.92;
        tail.rotation.z = -s * 0.24;
      }
    } else if (e.kind === "abyss_weaver") {
      // Ткач бездны: парящий 4-рукий дух с тремя вертикальными глазами-разломами и кольцом рун-веретён
      const hov = 0.72 + Math.sin(t * 3.2 + (e.animOffset || 0)) * 0.12;
      const robe = this.getMat(col("#190b26"), { rough: 0.82, emissive: "#5a189a", emissiveInt: 0.35 });
      const orb = eyeGlow("#c77dff");
      const eyeC = eyeGlow("#ff4d6d");
      // Раздвоенная мантия и обсидиановая маска-ромб
      this.addPart(g, this.geo.cyl, robe, 0.3, 0.82, 0.26, 0, hov + 0.12, 0);
      this.addPart(g, this.geo.octa, robe, 0.34, 0.48, 0.26, 0, hov + 0.78, 0);
      for (const ey of [-0.12, 0.02, 0.16]) {
        this.addPart(g, this.geo.octa, eyeC, 0.08, 0.05, 0.05, 0, hov + 0.78 + ey, 0.25, false);
      }
      // 4 вытянутые руки ткача
      for (const s of [-1, 1]) {
        for (const ay of [0.22, 0.44]) {
          const arm = this.addPart(g, this.geo.cyl, robe, 0.05, 0.56, 0.05, s * 0.44, hov + ay, 0.12);
          arm.rotation.z = s * (ay > 0.3 ? 1.1 : 1.4);
        }
      }
      // 3 орбитальных рунных веретена на тонком кольце
      const rLoom = this.addPart(g, this.geo.torusThin, orb, 0.76, 0.76, 0.76, 0, hov + 0.26, 0, false);
      rLoom.rotation.x = Math.PI / 2;
      for (let k = 0; k < 3; k++) {
        const a = t * 3.2 + (k * Math.PI * 2) / 3;
        this.addPart(g, this.geo.octa, orb, 0.12, 0.24, 0.12, Math.cos(a) * 0.76, hov + 0.26, Math.sin(a) * 0.76, false);
      }
    } else if (e.kind === "void_obelisk") {
      // Монолит бездны (вышка): расколотый парящий обелиск с антигравитационным кольцом и ало-фиолетовым ядром
      const wind = e.shootTimer < 0.45 ? clamp((0.45 - e.shootTimer) / 0.45, 0, 1) : 0;
      const obs = this.getMat(col("#140d1c"), { metal: 0.68, rough: 0.26 });
      const rift = this.getMat("#c77dff", { emissive: "#9d4edd", emissiveInt: 1.45 + wind * 0.9 });
      const edge = eyeGlow("#ff4d6d");
      this.addPart(g, this.geo.box, obs, rad * 0.94, 0.2, rad * 0.94, 0, 0.1, 0);
      this.addPart(g, this.geo.box, obs, rad * 0.68, 0.52, rad * 0.68, 0, 0.46, 0);
      const coreY = 1.06 + wind * 0.08;
      const core = this.addPart(g, this.geo.octa, rift, 0.28 + wind * 0.1, 0.38 + wind * 0.1, 0.28 + wind * 0.1, 0, coreY, 0, false);
      core.rotation.y = -t * 4;
      const ring = this.addPart(g, this.geo.torusThin, edge, 0.54 + wind * 0.14, 0.54 + wind * 0.14, 0.54 + wind * 0.14, 0, coreY, 0, false);
      ring.rotation.x = Math.PI / 2 + Math.sin(t * 2.4) * 0.25;
      const top = this.addPart(g, this.geo.cone, obs, rad * 0.88, 0.96, rad * 0.88, 0, 1.78 + Math.sin(t * 3.5) * 0.08 + wind * 0.18, 0);
      top.rotation.y = t * 1.4;
    } else {
      // Бродяга: обтрёпанный плащ, сгорбленная поза, впалые глаза и пепельные трещины
      const skin = this.getMat(col("#c78184"), { rough: 0.92 });
      const rag = this.getMat(col("#4d383b"), { rough: 0.95 });
      const scarM = this.getMat("#4a1822", { rough: 0.9 });
      const bob = Math.sin(t * 7) * 0.08;
      this.addPart(g, this.geo.cyl, rag, 0.34, 0.48, 0.28, 0, 0.32, 0);
      this.addPart(g, this.geo.sphere, skin, 0.47, 0.45, 0.45, 0, 0.88 + bob * 0.3, 0);
      this.addPart(g, this.geo.box, skin, 0.42, 0.07, 0.12, 0, 1.0, 0.39, false);
      for (const s of [-1, 1]) {
        this.addPart(g, this.geo.box, skin, 0.11, 0.11, 0.48, s * 0.38, 0.46 + s * bob, 0.28);
        this.addPart(g, this.geo.sphere, eyeDark, 0.11, 0.11, 0.06, s * 0.17, 0.92, 0.41, false);
        this.addPart(g, this.geo.box, scarM, 0.04, 0.14, 0.04, s * 0.17, 0.79, 0.42, false);
      }
      this.addPart(g, this.geo.sphere, eyeDark, 0.15, 0.13, 0.06, 0, 0.72, 0.43, false);
    }

    const groundLiftY = (e.jumpHeight || 0) * 1.45 * this.scale;
    if (e.isBoss && e.phase2) {
      const aura = this.addPart(
        g,
        this.geo.ring,
        this.getMat("#ff2a5f", {
          emissive: "#ff2a5f",
          opacity: 0.6,
          side: THREE.DoubleSide,
        }),
        rad + 0.4,
        rad + 0.4,
        1,
        0,
        0.08 - groundLiftY,
        0,
        false,
      );
      aura.rotation.x = -Math.PI / 2;
    }
    if (e.champion) {
      const cCol =
        e.champion === "crimson"
          ? "#ff2a5f"
          : e.champion === "swift"
            ? "#ffd166"
            : "#adb5bd";
      const ringPulse =
        e.champion === "crimson" && e.champEnraged
          ? 1 + Math.sin(t * 14) * 0.12
          : 1;
      const cRing = this.addPart(
        g,
        this.geo.ring,
        this.getMat(cCol, {
          emissive: cCol,
          opacity: e.champEnraged ? 0.92 : 0.72,
          side: THREE.DoubleSide,
        }),
        (rad + 0.28) * ringPulse,
        (rad + 0.28) * ringPulse,
        1,
        0,
        0.07 - groundLiftY,
        0,
        false,
      );
      cRing.rotation.x = -Math.PI / 2;

      if (e.champion === "crimson") {
        if (e.champEnraged) {
          const rageMat = this.getMat("#ff2a5f", {
            emissive: "#ff595e",
            emissiveInt: 1.7,
            unlit: true,
          });
          for (let k = 0; k < 3; k++) {
            const a = t * 5.2 + (Math.PI * 2 * k) / 3;
            const sh = this.addPart(
              g,
              this.geo.octa,
              rageMat,
              0.13,
              0.24,
              0.13,
              Math.cos(a) * (rad + 0.32),
              rad * 1.1 + Math.sin(t * 8 + k) * 0.14,
              Math.sin(a) * (rad + 0.32),
              false,
            );
            sh.rotation.y = a;
          }
        }
        if ((e.champWindup || 0) > 0) {
          const wp = 1 - clamp(e.champWindup / 0.55, 0, 1);
          const wRing = this.addPart(
            g,
            this.geo.torusThin,
            this.getMat("#ff2a5f", {
              emissive: "#ff4d6d",
              emissiveInt: 1.8,
              opacity: 0.9,
            }),
            rad + 1.05 * (1 - wp * 0.55),
            rad + 1.05 * (1 - wp * 0.55),
            rad + 0.3,
            0,
            0.22 + wp * 0.45,
            0,
            false,
          );
          wRing.rotation.x = Math.PI / 2;
        }
      } else if (e.champion === "swift") {
        const spMat = this.getMat("#ffd166", {
          emissive: "#ffe066",
          emissiveInt: 1.5,
          unlit: true,
        });
        const orbSpd = (e.champDashTimer || 0) > 0 ? 15 : 6.8;
        for (let k = 0; k < 2; k++) {
          const a = t * orbSpd + k * Math.PI;
          const sp = this.addPart(
            g,
            this.geo.octa,
            spMat,
            0.12,
            0.08,
            0.24,
            Math.cos(a) * (rad + 0.34),
            rad * 0.78 + Math.sin(t * 10 + k) * 0.1,
            Math.sin(a) * (rad + 0.34),
            false,
          );
          sp.rotation.y = -a;
        }
        if ((e.champDashTimer || 0) > 0) {
          const dRing = this.addPart(
            g,
            this.geo.torusThin,
            this.getMat("#ffe066", { unlit: true, opacity: 0.85 }),
            rad + 0.48,
            rad + 0.48,
            rad + 0.48,
            0,
            rad * 0.72,
            0,
            false,
          );
          dRing.rotation.x = Math.PI / 2;
        }
      } else if (e.champion === "armored" && !e.armorBroken) {
        const plateMat = this.getMat("#cbd5e1", {
          metal: 0.78,
          rough: 0.25,
          emissive: (e.champShieldTimer || 0) > 0 ? "#38bdf8" : null,
          emissiveInt: 0.65,
        });
        const pSpeed = (e.champShieldTimer || 0) > 0 ? 4.4 : 1.9;
        const pDist = rad + ((e.champShieldTimer || 0) > 0 ? 0.46 : 0.34);
        for (let k = 0; k < 3; k++) {
          const a = t * pSpeed + (Math.PI * 2 * k) / 3;
          const pl = this.addPart(
            g,
            this.geo.box,
            plateMat,
            0.1,
            0.42,
            0.38,
            Math.cos(a) * pDist,
            rad * 0.82,
            Math.sin(a) * pDist,
            false,
          );
          pl.rotation.y = -a;
        }
        if ((e.champWindup || 0) > 0) {
          const wp = 1 - clamp(e.champWindup / 0.42, 0, 1);
          const wRing = this.addPart(
            g,
            this.geo.torusThin,
            this.getMat("#7dd3fc", { unlit: true, opacity: 0.85 }),
            rad + 0.9 - wp * 0.42,
            rad + 0.9 - wp * 0.42,
            rad + 0.4,
            0,
            0.24 + wp * 0.45,
            0,
            false,
          );
          wRing.rotation.x = Math.PI / 2;
        }
        if ((e.champShieldTimer || 0) > 0) {
          this.addPart(
            g,
            this.geo.sphere,
            this.getMat("#7dd3fc", {
              emissive: "#38bdf8",
              emissiveInt: 0.8,
              opacity: 0.24,
            }),
            rad + 0.56,
            rad + 0.56,
            rad + 0.56,
            0,
            rad * 0.82,
            0,
            false,
          );
          const sRim = this.addPart(
            g,
            this.geo.torusThin,
            this.getMat("#e0f2fe", { unlit: true, opacity: 0.82 }),
            rad + 0.58,
            rad + 0.58,
            rad + 0.58,
            0,
            rad * 0.82,
            0,
            false,
          );
          sRim.rotation.x = Math.PI / 2;
        }
      }
    } else if ((e.rallyTimer || 0) > 0) {
      const rRing = this.addPart(
        g,
        this.geo.torusThin,
        this.getMat("#ff4d6d", { unlit: true, opacity: 0.65 }),
        rad + 0.22,
        rad + 0.22,
        rad + 0.22,
        0,
        0.12 - groundLiftY,
        0,
        false,
      );
      rRing.rotation.x = Math.PI / 2;
    }
    if (e.slamWindup > 0) {
      const slamR = rad + 1.5 * (1 - e.slamWindup / 0.55);
      const ring = this.addPart(
        g,
        this.geo.ring,
        this.getMat("#ff4d6d", {
          emissive: "#ff4d6d",
          opacity: 0.7,
          side: THREE.DoubleSide,
        }),
        slamR,
        slamR,
        1,
        0,
        0.12 - groundLiftY,
        0,
        false,
      );
      ring.rotation.x = -Math.PI / 2;
    }
    return g;
  }

  // --- 3D-МОДЕЛЬ ПИКАПА ---
  buildPickup3D(pk, t) {
    const g = this.allocGroup();
    const bob = Math.sin(t * 2.2 + pk.x) * 0.1;

    if (pk.kind === "coin") {
      const coin = this.addPart(
        g,
        this.geo.cyl,
        this.getMat("#ffd12e", {
          emissive: "#d99100",
          emissiveInt: 0.35,
          metal: 0.75,
          rough: 0.25,
        }),
        0.34,
        0.1,
        0.34,
        0,
        0.42 + bob,
        0,
      );
      coin.rotation.z = Math.PI / 2;
      coin.rotation.y = t * 2.4;
    } else if (pk.kind.includes("heart") || pk.kind.includes("soul")) {
      const isSoul = pk.kind.includes("soul");
      const hMat = this.getMat(isSoul ? "#4cc9f0" : "#e63946", {
        emissive: isSoul ? "#0077b6" : "#9d0208",
        emissiveInt: 0.45,
        rough: 0.35,
      });
      const hg = this.allocGroup();
      hg.position.y = 0.45 + bob;
      hg.rotation.y = t * 1.4;
      this.addPart(
        hg,
        this.geo.sphere,
        hMat,
        0.2,
        0.2,
        0.18,
        -0.14,
        0.1,
        0,
      );
      this.addPart(
        hg,
        this.geo.sphere,
        hMat,
        0.2,
        0.2,
        0.18,
        0.14,
        0.1,
        0,
      );
      const tip = this.addPart(
        hg,
        this.geo.cone,
        hMat,
        0.56,
        0.45,
        0.34,
        0,
        -0.12,
        0,
      );
      tip.rotation.x = Math.PI;
      g.add(hg);
    } else if (pk.kind.includes("bomb")) {
      this.addPart(
        g,
        this.geo.sphere,
        this.getMat("#2b2d42", { metal: 0.45, rough: 0.4 }),
        0.34,
        0.34,
        0.34,
        0,
        0.38 + bob,
        0,
      );
      this.addPart(
        g,
        this.geo.cyl,
        this.getMat("#6c757d", { metal: 0.6 }),
        0.12,
        0.14,
        0.12,
        0,
        0.72 + bob,
        0,
      );
      const fuse = this.addPart(
        g,
        this.geo.cyl,
        this.getMat("#ffd166"),
        0.04,
        0.22,
        0.04,
        0.08,
        0.85 + bob,
        0,
        false,
      );
      fuse.rotation.z = -0.5;
      this.addPart(
        g,
        this.geo.sphere,
        this.getMat("#ff595e", {
          emissive: "#ff595e",
          emissiveInt: 1.5,
        }),
        0.09,
        0.09,
        0.09,
        0.16,
        0.94 + bob,
        0,
        false,
      );
    } else if (pk.kind === "shop_usable" && pk.usable) {
      const u = pk.usable;
      this.addPart(
        g,
        this.geo.cyl,
        this.getMat("#23172b", { rough: 0.6 }),
        0.46,
        0.25,
        0.46,
        0,
        0.13,
        0,
      );
      const gem = this.addPart(
        g,
        this.geo.octa,
        this.getMat(u.color, { emissive: u.color, emissiveInt: 0.85 }),
        0.34,
        0.44,
        0.34,
        0,
        0.72 + bob,
        0,
      );
      gem.rotation.y = t * 1.8;
      const lbl = this.getLabelSprite(u.name, "#f3d5ff", 2.1);
      lbl.position.set(0, 1.62, 0);
      g.add(lbl);
    } else if (pk.kind === "chest_wood" || pk.kind === "chest_gold") {
      const isGold = pk.kind === "chest_gold";
      const bodyMat = this.getMat(isGold ? "#e09f1f" : "#6f4518", {
        emissive: isGold ? "#b37400" : null,
        emissiveInt: isGold ? 0.35 : 0,
        metal: isGold ? 0.65 : 0.15,
        rough: isGold ? 0.3 : 0.82,
      });
      const trimMat = this.getMat(isGold ? "#fff3b0" : "#adb5bd", {
        metal: 0.78,
        rough: 0.25,
      });
      this.addPart(g, this.geo.box, bodyMat, 1.08, 0.56, 0.76, 0, 0.28, 0);
      this.addPart(g, this.geo.box, bodyMat, 1.12, 0.2, 0.8, 0, 0.62, 0);
      this.addPart(g, this.geo.box, trimMat, 1.14, 0.1, 0.82, 0, 0.52, 0, false);
      this.addPart(
        g,
        this.geo.box,
        this.getMat("#ffd166", { emissive: "#ffd166", emissiveInt: isGold ? 1.1 : 0.4 }),
        0.18,
        0.22,
        0.12,
        0,
        0.46,
        0.4,
        false,
      );
      const cLbl = this.getLabelSprite(
        isGold ? "ЗОЛОТОЙ СУНДУК" : "СУНДУК",
        isGold ? "#ffd166" : "#e9d8a6",
        2.2,
      );
      cLbl.position.set(0, 1.32, 0);
      g.add(cLbl);
    } else if (pk.kind.startsWith("rune_")) {
      const col =
        pk.kind === "rune_dd"
          ? "#4cc9f0"
          : pk.kind === "rune_haste"
            ? "#ff4d6d"
            : "#52b788";
      const cr = this.addPart(
        g,
        this.geo.octa,
        this.getMat(col, { emissive: col, emissiveInt: 1.0 }),
        0.34,
        0.5,
        0.34,
        0,
        0.65 + bob,
        0,
      );
      cr.rotation.y = t * 2.2;
    }

    if (pk.price) {
      const isShopUsable = pk.kind === "shop_usable";
      const pr = this.getLabelSprite(`${pk.price}$`, "#ffd166", 1.65);
      pr.position.set(0, isShopUsable ? 0.96 : 1.12, isShopUsable ? 0.48 : 0.2);
      g.add(pr);
    }
    return g;
  }

  // --- 3D-МОДЕЛИ ПАССИВНЫХ ПРЕДМЕТОВ НА ПЬЕДЕСТАЛАХ ---
  buildItem3D(icon, color, t) {
    const g = this.allocGroup();
    const mainMat = this.getMat(color, {
      emissive: color,
      emissiveInt: 0.32,
      rough: 0.35,
      metal: 0.25,
    });
    const goldMat = this.getMat("#ffd166", {
      metal: 0.72,
      rough: 0.28,
      emissive: "#b37400",
      emissiveInt: 0.2,
    });
    const metalMat = this.getMat("#ced4da", {
      metal: 0.8,
      rough: 0.22,
    });
    const darkMat = this.getMat("#1b1116", { rough: 0.55 });
    const woodMat = this.getMat("#6f4518", { rough: 0.85 });
    const whiteMat = this.getMat("#f8f9fa", { rough: 0.3 });

    g.position.y = 1.28 + Math.sin(t * 2.2) * 0.14;
    g.rotation.y = t * 1.25;

    if (icon === "onion") {
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.44,
        0.36,
        0.44,
        0,
        -0.05,
        0,
      );
      const leafMat = this.getMat("#52b788", { rough: 0.6 });
      this.addPart(
        g,
        this.geo.cone,
        leafMat,
        0.16,
        0.42,
        0.16,
        0,
        0.42,
        0,
      );
      const l1 = this.addPart(
        g,
        this.geo.cone,
        leafMat,
        0.12,
        0.34,
        0.12,
        -0.12,
        0.36,
        0,
      );
      l1.rotation.z = 0.35;
      const l2 = this.addPart(
        g,
        this.geo.cone,
        leafMat,
        0.12,
        0.34,
        0.12,
        0.12,
        0.36,
        0,
      );
      l2.rotation.z = -0.35;
    } else if (icon === "star") {
      this.addPart(
        g,
        this.geo.torus,
        this.getMat(color, {
          emissive: color,
          emissiveInt: 0.6,
          metal: 0.35,
          rough: 0.32,
        }),
        0.56,
        0.56,
        0.56,
        0,
        0.05,
        0,
        false,
      );
      // Два скрещённых квадрата-ромба + центральный рубин-октаэдр
      const sq1 = this.addPart(g, this.geo.box, mainMat, 0.52, 0.52, 0.08, 0, 0.05, 0);
      sq1.rotation.z = 0;
      const sq2 = this.addPart(g, this.geo.box, mainMat, 0.52, 0.52, 0.08, 0, 0.05, 0);
      sq2.rotation.z = Math.PI / 4;
      this.addPart(g, this.geo.octa, goldMat, 0.22, 0.22, 0.22, 0, 0.05, 0, false);
    } else if (icon === "brimstone") {
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.11,
        0.74,
        0.11,
        0,
        0.08,
        0,
      );
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.48,
        0.1,
        0.11,
        0,
        0.24,
        0,
      );
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.4,
        0.1,
        0.11,
        0,
        0.04,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.18,
        0.18,
        0.16,
        -0.2,
        -0.26,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.18,
        0.18,
        0.16,
        0.2,
        -0.26,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        darkMat,
        0.09,
        0.09,
        0.18,
        -0.2,
        -0.26,
        0,
        false,
      );
      this.addPart(
        g,
        this.geo.sphere,
        darkMat,
        0.09,
        0.09,
        0.18,
        0.2,
        -0.26,
        0,
        false,
      );
    } else if (icon === "eye" || icon === "megaeye" || icon === "ice") {
      const s = icon === "megaeye" ? 0.46 : 0.36;
      this.addPart(
        g,
        this.geo.sphere,
        icon === "ice" ? mainMat : whiteMat,
        s,
        s,
        s,
        0,
        0.04,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        icon === "ice" ? this.getMat("#03045e") : mainMat,
        s * 0.56,
        s * 0.56,
        0.12,
        0,
        0.04,
        s * 0.86,
        false,
      );
      this.addPart(
        g,
        this.geo.sphere,
        darkMat,
        s * 0.28,
        s * 0.36,
        0.1,
        0,
        0.04,
        s * 0.96,
        false,
      );
      this.addPart(
        g,
        this.geo.sphere,
        whiteMat,
        s * 0.12,
        s * 0.12,
        0.08,
        -s * 0.16,
        0.04 + s * 0.18,
        s * 0.98,
        false,
      );
      if (icon === "ice") {
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          const sp = this.addPart(
            g,
            this.geo.cone,
            this.getMat("#caf0f8", {
              emissive: "#72efdd",
              emissiveInt: 0.6,
            }),
            0.14,
            0.34,
            0.14,
            Math.cos(a) * 0.48,
            0.04 + Math.sin(a) * 0.48,
            0,
          );
          sp.rotation.z = a - Math.PI / 2;
        }
      }
    } else if (icon === "crossbow") {
      this.addPart(g, this.geo.box, woodMat, 0.12, 0.12, 0.78, 0, 0, 0);
      const bowL = this.addPart(
        g,
        this.geo.box,
        goldMat,
        0.46,
        0.09,
        0.09,
        -0.22,
        0.02,
        0.2,
      );
      bowL.rotation.y = 0.42;
      const bowR = this.addPart(
        g,
        this.geo.box,
        goldMat,
        0.46,
        0.09,
        0.09,
        0.22,
        0.02,
        0.2,
      );
      bowR.rotation.y = -0.42;
      this.addPart(
        g,
        this.geo.box,
        whiteMat,
        0.78,
        0.025,
        0.025,
        0,
        0.02,
        0.06,
        false,
      );
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.06,
        0.06,
        0.74,
        0,
        0.09,
        0.08,
      );
      const tip = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.18,
        0.26,
        0.18,
        0,
        0.09,
        0.5,
      );
      tip.rotation.x = Math.PI / 2;
    } else if (icon === "spoon") {
      const h1 = this.addPart(
        g,
        this.geo.cyl,
        mainMat,
        0.045,
        0.44,
        0.045,
        0,
        -0.18,
        0,
      );
      h1.rotation.z = 0.25;
      const h2 = this.addPart(
        g,
        this.geo.cyl,
        mainMat,
        0.045,
        0.34,
        0.045,
        -0.06,
        0.12,
        0.06,
      );
      h2.rotation.z = -0.55;
      h2.rotation.x = 0.35;
      const bowl = this.addPart(
        g,
        this.geo.sphere,
        this.getMat("#e0aaff", { metal: 0.65, rough: 0.25 }),
        0.22,
        0.26,
        0.1,
        0.06,
        0.34,
        0.12,
      );
      bowl.rotation.z = -0.35;
    } else if (icon === "fang") {
      for (const s of [-1, 1]) {
        const f = this.addPart(
          g,
          this.geo.cone,
          whiteMat,
          0.22,
          0.68,
          0.22,
          s * 0.2,
          0.08,
          0,
        );
        f.rotation.x = Math.PI;
        this.addPart(
          g,
          this.geo.sphere,
          mainMat,
          0.09,
          0.11,
          0.09,
          s * 0.2,
          -0.28,
          0,
          false,
        );
      }
    } else if (icon === "orb") {
      this.addPart(
        g,
        this.geo.octa,
        mainMat,
        0.36,
        0.46,
        0.36,
        0,
        0.05,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        whiteMat,
        0.14,
        0.14,
        0.14,
        0,
        0.05,
        0,
        false,
      );
      const r1 = this.addPart(
        g,
        this.geo.torusThin,
        this.getMat("#f3d5ff", {
          emissive: color,
          metal: 0.35,
          rough: 0.3,
        }),
        0.56,
        0.56,
        0.56,
        0,
        0.05,
        0,
        false,
      );
      r1.rotation.x = Math.PI / 3;
      const r2 = this.addPart(
        g,
        this.geo.torusThin,
        this.getMat("#f3d5ff", {
          emissive: color,
          metal: 0.35,
          rough: 0.3,
        }),
        0.56,
        0.56,
        0.56,
        0,
        0.05,
        0,
        false,
      );
      r2.rotation.x = -Math.PI / 3;
    } else if (icon === "sword") {
      const blade = this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.1,
        0.92,
        0.05,
        0.08,
        0.12,
        0,
      );
      blade.rotation.z = -0.45;
      const guard = this.addPart(
        g,
        this.geo.box,
        goldMat,
        0.44,
        0.09,
        0.12,
        -0.15,
        -0.14,
        0,
      );
      guard.rotation.z = -0.45;
      this.addPart(
        g,
        this.geo.sphere,
        goldMat,
        0.1,
        0.1,
        0.1,
        -0.32,
        -0.32,
        0,
      );
    } else if (icon === "arrow") {
      const shaft = this.addPart(
        g,
        this.geo.cyl,
        goldMat,
        0.04,
        0.88,
        0.04,
        0,
        0.04,
        0,
      );
      shaft.rotation.z = -0.65;
      const head = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.24,
        0.28,
        0.12,
        0.3,
        0.32,
        0,
      );
      head.rotation.z = -0.65;
      const feather = this.addPart(
        g,
        this.geo.box,
        whiteMat,
        0.24,
        0.16,
        0.04,
        -0.3,
        -0.22,
        0,
      );
      feather.rotation.z = -0.65;
    } else if (icon === "scythe") {
      const handle = this.addPart(
        g,
        this.geo.cyl,
        darkMat,
        0.05,
        0.96,
        0.05,
        -0.08,
        0.02,
        0,
      );
      handle.rotation.z = -0.25;
      const b1 = this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.5,
        0.14,
        0.06,
        0.18,
        0.42,
        0,
      );
      b1.rotation.z = -0.25;
      const b2 = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.18,
        0.34,
        0.06,
        0.42,
        0.26,
        0,
      );
      b2.rotation.z = -2.4;
    } else if (icon === "shield" || icon === "aegis") {
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.58,
        0.66,
        0.14,
        0,
        0.06,
        0,
      );
      const tip = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.64,
        0.32,
        0.14,
        0,
        -0.4,
        0,
      );
      tip.rotation.x = Math.PI;
      this.addPart(
        g,
        this.geo.sphere,
        icon === "aegis" ? whiteMat : metalMat,
        0.18,
        0.18,
        0.12,
        0,
        0.08,
        0.08,
        false,
      );
    } else if (icon === "heart" || icon === "tarrasque") {
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.24,
        0.24,
        0.22,
        -0.16,
        0.14,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.24,
        0.24,
        0.22,
        0.16,
        0.14,
        0,
      );
      const tip = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.66,
        0.52,
        0.4,
        0,
        -0.12,
        0,
      );
      tip.rotation.x = Math.PI;
      if (icon === "tarrasque") {
        this.addPart(
          g,
          this.geo.box,
          goldMat,
          0.32,
          0.08,
          0.28,
          0,
          0.08,
          0.08,
          false,
        );
        this.addPart(
          g,
          this.geo.box,
          goldMat,
          0.08,
          0.32,
          0.28,
          0,
          0.08,
          0.08,
          false,
        );
      }
    } else if (icon === "wings" || icon === "butterfly") {
      for (const s of [-1, 1]) {
        const wTop = this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.44,
          0.36,
          0.06,
          s * 0.26,
          0.14,
          0,
        );
        wTop.rotation.y = s * 0.35;
        wTop.rotation.z = s * 0.2;
        const wBot = this.addPart(
          g,
          this.geo.box,
          mainMat,
          0.32,
          0.26,
          0.06,
          s * 0.2,
          -0.14,
          0,
        );
        wBot.rotation.y = s * 0.35;
      }
      if (icon === "butterfly") {
        this.addPart(
          g,
          this.geo.cyl,
          darkMat,
          0.05,
          0.52,
          0.05,
          0,
          0.02,
          0,
        );
      }
    } else if (icon === "crown") {
      this.addPart(
        g,
        this.geo.cyl,
        mainMat,
        0.4,
        0.24,
        0.4,
        0,
        -0.05,
        0,
      );
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5;
        this.addPart(
          g,
          this.geo.cone,
          mainMat,
          0.18,
          0.32,
          0.18,
          Math.cos(a) * 0.34,
          0.22,
          Math.sin(a) * 0.34,
        );
      }
    } else if (icon === "flask" || icon === "bounce") {
      this.addPart(
        g,
        this.geo.cyl,
        icon === "bounce" ? whiteMat : mainMat,
        0.32,
        0.46,
        0.32,
        0,
        -0.06,
        0,
      );
      if (icon === "bounce") {
        this.addPart(
          g,
          this.geo.cyl,
          mainMat,
          0.33,
          0.2,
          0.33,
          0,
          -0.06,
          0,
          false,
        );
        this.addPart(
          g,
          this.geo.cyl,
          this.getMat("#e63946"),
          0.18,
          0.22,
          0.18,
          0,
          0.26,
          0,
        );
      } else {
        this.addPart(
          g,
          this.geo.cyl,
          goldMat,
          0.16,
          0.24,
          0.16,
          0,
          0.26,
          0,
        );
      }
    } else if (icon === "ring") {
      this.addPart(
        g,
        this.geo.torus,
        this.getMat(color, {
          emissive: color,
          emissiveInt: 0.45,
          metal: 0.55,
          rough: 0.28,
        }),
        0.46,
        0.46,
        0.46,
        0,
        0,
        0,
      );
      this.addPart(
        g,
        this.geo.octa,
        this.getMat("#d8f3dc", {
          emissive: "#52b788",
          emissiveInt: 0.7,
        }),
        0.16,
        0.16,
        0.16,
        0,
        0.44,
        0,
      );
    } else if (icon === "flame") {
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.3,
        0.28,
        0.3,
        0,
        -0.14,
        0,
      );
      this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.56,
        0.82,
        0.56,
        0,
        0.18,
        0,
      );
      this.addPart(
        g,
        this.geo.cone,
        goldMat,
        0.3,
        0.52,
        0.3,
        0,
        0.08,
        0.12,
        false,
      );
    } else if (icon === "bolt") {
      const b1 = this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.16,
        0.48,
        0.1,
        0.08,
        0.22,
        0,
      );
      b1.rotation.z = -0.45;
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.38,
        0.14,
        0.1,
        0,
        0.02,
        0,
      );
      const b3 = this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.16,
        0.48,
        0.1,
        -0.08,
        -0.18,
        0,
      );
      b3.rotation.z = -0.45;
    } else if (icon === "spider") {
      this.addPart(g, this.geo.sphere, mainMat, 0.34, 0.26, 0.34, 0, 0, 0);
      for (const s of [-1, 1]) {
        for (const lz of [-0.2, 0, 0.2]) {
          const leg = this.addPart(
            g,
            this.geo.box,
            darkMat,
            0.42,
            0.05,
            0.05,
            s * 0.42,
            0.04,
            lz,
          );
          leg.rotation.z = -s * 0.5;
        }
      }
    } else if (icon === "milk") {
      this.addPart(g, this.geo.box, whiteMat, 0.4, 0.55, 0.4, 0, -0.05, 0);
      this.addPart(
        g,
        this.geo.cone,
        metalMat,
        0.54,
        0.26,
        0.54,
        0,
        0.34,
        0,
      );
      this.addPart(
        g,
        this.geo.box,
        this.getMat("#74c7ff"),
        0.42,
        0.18,
        0.42,
        0,
        -0.05,
        0,
        false,
      );
    } else if (icon === "parasite" || icon === "ipecac" || icon === "venom") {
      this.addPart(g, this.geo.sphere, mainMat, 0.36, 0.36, 0.36, 0, 0, 0);
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.22,
        0.22,
        0.22,
        0.24,
        0.18,
        0.1,
      );
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.18,
        0.18,
        0.18,
        -0.22,
        -0.16,
        0.12,
      );
    } else if (icon === "mantle" || icon === "orbit") {
      this.addPart(
        g,
        this.geo.torus,
        this.getMat(color, {
          emissive: color,
          emissiveInt: 0.5,
          metal: 0.45,
          rough: 0.3,
        }),
        0.5,
        0.5,
        0.5,
        0,
        0.04,
        0,
        false,
      );
      this.addPart(g, this.geo.box, whiteMat, 0.12, 0.48, 0.08, 0, 0.04, 0);
      this.addPart(g, this.geo.box, whiteMat, 0.48, 0.12, 0.08, 0, 0.04, 0);
    } else if (icon === "mask") {
      this.addPart(
        g,
        this.geo.sphere,
        mainMat,
        0.36,
        0.46,
        0.16,
        0,
        0.04,
        0,
      );
      this.addPart(
        g,
        this.geo.sphere,
        darkMat,
        0.09,
        0.12,
        0.06,
        -0.14,
        0.1,
        0.14,
        false,
      );
      this.addPart(
        g,
        this.geo.sphere,
        darkMat,
        0.09,
        0.12,
        0.06,
        0.14,
        0.1,
        0.14,
        false,
      );
    } else if (icon === "chalice") {
      this.addPart(g, this.geo.cyl, goldMat, 0.24, 0.08, 0.24, 0, -0.34, 0);
      this.addPart(g, this.geo.cyl, goldMat, 0.08, 0.34, 0.08, 0, -0.14, 0);
      const cup = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.62,
        0.44,
        0.62,
        0,
        0.22,
        0,
      );
      cup.rotation.x = Math.PI;
    } else if (icon === "hourglass") {
      this.addPart(g, this.geo.cyl, goldMat, 0.34, 0.07, 0.34, 0, 0.36, 0);
      this.addPart(g, this.geo.cyl, goldMat, 0.34, 0.07, 0.34, 0, -0.36, 0);
      const topC = this.addPart(
        g,
        this.geo.cone,
        mainMat,
        0.52,
        0.34,
        0.52,
        0,
        0.16,
        0,
      );
      topC.rotation.x = Math.PI;
      this.addPart(g, this.geo.cone, mainMat, 0.52, 0.34, 0.52, 0, -0.16, 0);
    } else if (icon === "magnet") {
      this.addPart(g, this.geo.box, mainMat, 0.14, 0.52, 0.14, -0.24, 0, 0);
      this.addPart(g, this.geo.box, mainMat, 0.14, 0.52, 0.14, 0.24, 0, 0);
      this.addPart(
        g,
        this.geo.box,
        mainMat,
        0.62,
        0.16,
        0.14,
        0,
        0.26,
        0,
      );
      this.addPart(
        g,
        this.geo.box,
        metalMat,
        0.16,
        0.14,
        0.16,
        -0.24,
        -0.28,
        0,
      );
      this.addPart(
        g,
        this.geo.box,
        metalMat,
        0.16,
        0.14,
        0.16,
        0.24,
        -0.28,
        0,
      );
    } else if (icon === "prism" || icon === "frostcore") {
      this.addPart(g, this.geo.octa, mainMat, 0.38, 0.54, 0.38, 0, 0.04, 0);
    } else if (icon === "lantern") {
      this.addPart(g, this.geo.box, darkMat, 0.36, 0.08, 0.36, 0, 0.32, 0);
      this.addPart(g, this.geo.box, darkMat, 0.36, 0.08, 0.36, 0, -0.32, 0);
      this.addPart(g, this.geo.box, mainMat, 0.28, 0.52, 0.28, 0, 0, 0);
    } else if (icon === "kilncore") {
      this.addPart(g, this.geo.octa, mainMat, 0.36, 0.52, 0.36, 0, 0.04, 0);
      const r1 = this.addPart(
        g,
        this.geo.torusThin,
        goldMat,
        0.56,
        0.56,
        0.56,
        0,
        0.04,
        0,
        false,
      );
      r1.rotation.x = Math.PI / 3;
    } else if (icon === "amber") {
      this.addPart(g, this.geo.octa, mainMat, 0.42, 0.48, 0.36, 0, 0.02, 0);
      this.addPart(g, this.geo.sphere, goldMat, 0.16, 0.16, 0.16, 0, 0.04, 0, false);
    } else if (icon === "spring" || icon === "flywheel" || icon === "thorns") {
      this.addPart(
        g,
        this.geo.torus,
        this.getMat(color, {
          emissive: color,
          emissiveInt: 0.45,
          metal: 0.5,
          rough: 0.3,
        }),
        0.48,
        0.48,
        0.48,
        0,
        0.04,
        0,
        false,
      );
      this.addPart(g, this.geo.cyl, goldMat, 0.14, 0.24, 0.14, 0, 0.04, 0);
    } else if (icon === "scales") {
      this.addPart(g, this.geo.cyl, goldMat, 0.06, 0.72, 0.06, 0, 0, 0);
      this.addPart(g, this.geo.box, goldMat, 0.72, 0.07, 0.07, 0, 0.26, 0);
      this.addPart(g, this.geo.cyl, mainMat, 0.2, 0.08, 0.2, -0.32, 0.04, 0);
      this.addPart(g, this.geo.cyl, mainMat, 0.2, 0.08, 0.2, 0.32, 0.04, 0);
    } else if (icon === "dice") {
      this.addPart(g, this.geo.box, this.diceMat, 0.54, 0.54, 0.54, 0, 0.04, 0);
    } else if (icon === "anchor" || icon === "maul") {
      this.addPart(g, this.geo.cyl, woodMat, 0.07, 0.82, 0.07, 0, 0, 0);
      this.addPart(g, this.geo.box, mainMat, 0.56, 0.24, 0.24, 0, 0.32, 0);
    } else if (icon === "fan" || icon === "sickle" || icon === "guillotine") {
      this.addPart(g, this.geo.box, mainMat, 0.64, 0.44, 0.08, 0, 0.08, 0);
      this.addPart(g, this.geo.cyl, woodMat, 0.06, 0.42, 0.06, 0, -0.26, 0);
    } else if (icon === "boots") {
      this.addPart(g, this.geo.box, mainMat, 0.26, 0.46, 0.32, -0.14, 0.04, 0);
      this.addPart(g, this.geo.box, mainMat, 0.26, 0.22, 0.48, 0.14, -0.08, 0.08);
    } else {
      this.addPart(g, this.geo.sphere, mainMat, 0.36, 0.36, 0.36, 0, 0.04, 0);
    }
    return g;
  }

  syncStaticRoom(game, room, theme) {
    const inCombat = room.enemies.length > 0;
    const doorsSig = Object.values(room.doors)
      .map((d) => (d ? (d.opened ? "1" : "0") : "x"))
      .join("");
    const barrelSig = room.obstacles.filter((o) => o.kind === "barrel").map((o) => o.hp).join("");
    const sig = `${game.floorIndex}_${game.currentRoomKey}_${room.obstacles.length}_${barrelSig}_${doorsSig}_${inCombat}`;
    if (sig === this.lastRoomSig) return;
    this.lastRoomSig = sig;

    this.clearGroup(this.roomGroup);
    this.torchFlames = [];
    this.updatePitMask(room);

    const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
    const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
    const floorTier = game.floorIndex % FLOOR_THEMES.length;

    const floorColA =
      room.type === "secret"
        ? "#3b2e47"
        : room.type === "altar"
          ? "#45292d"
          : room.type === "crypt"
            ? "#341e2e"
            : theme.floorA;
    const floorColB =
      room.type === "secret"
        ? "#33273d"
        : room.type === "altar"
          ? "#3b2226"
          : room.type === "crypt"
            ? "#2b1826"
            : theme.floorB;
    const floor = new THREE.Mesh(
      this.geo.box,
      this.getFloorMat(floorColA, floorColB, room.type, floorTier),
    );
    floor.scale.set(innerW, 0.4, innerH);
    floor.position.set(0, -0.2, 0);
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    const wallMat = this.getWallMat(theme.wall, theme.wallDark);
    const capMat = this.getCapMat(theme.wallDark, theme.wall);
    const southWallMat = this.getWallCutoutMat(wallMat, true);
    const southCapMat = this.getWallCutoutMat(capMat, true);
    const wallH = 2.6;
    const wallT = 1.4;
    const capH = 0.16;
    // Все 4 стены цельные и ровные; южная стена поддерживает прозрачный круг обзора
    const fullNS = innerW + wallT * 2;
    const walls = [
      [0, wallH / 2, -innerH / 2 - wallT / 2, fullNS, wallH, wallT, fullNS + 0.12, wallT + 0.12, false],
      [0, wallH / 2, innerH / 2 + wallT / 2, fullNS, wallH, wallT, fullNS + 0.12, wallT + 0.12, true],
      [-innerW / 2 - wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14, false],
      [innerW / 2 + wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14, false],
    ];
    for (const [wx, wy, wz, sx, sy, sz, csx, csz, isSouth] of walls) {
      // Стены и карнизы с мировыми 1:1 UV — никаких растяжений на боковых и торцевых стенах
      const wm = this.addTiledBox(
        this.roomGroup,
        isSouth ? southWallMat : wallMat,
        sx,
        sy,
        sz,
        wx,
        wy,
        wz,
        3.8,
        1.9,
        true,
        true,
      );
      const cm = this.addTiledBox(
        this.roomGroup,
        isSouth ? southCapMat : capMat,
        csx,
        capH,
        csz,
        wx,
        wallH + capH / 2,
        wz,
        2.6,
        2.6,
        false,
        true,
      );
      if (isSouth) {
        wm.renderOrder = 23;
        cm.renderOrder = 22;
      }
    }

    // Угловые каменные пилястры с навершием (южные тоже просвечивают в круге обзора)
    for (const cx of [-innerW / 2, innerW / 2]) {
      for (const cz of [-innerH / 2, innerH / 2]) {
        const isSouthCorner = cz > 0;
        const pMat = isSouthCorner ? southCapMat : capMat;
        const p1 = this.addTiledBox(this.roomGroup, pMat, 0.74, wallH + 0.28, 0.74, cx, (wallH + 0.28) / 2, cz, 1.8, 1.8, false, true);
        const p2 = this.addTiledBox(this.roomGroup, pMat, 0.88, 0.14, 0.88, cx, wallH + 0.34, cz, 1.8, 1.8, false, true);
        if (isSouthCorner) {
          p1.renderOrder = 22;
          p2.renderOrder = 22;
        }
      }
    }

    // Настенные факелы с коваными кронштейнами и мягким пламенем
    const torchCol =
      floorTier === 4
        ? "#72efdd"
        : floorTier === 6 || floorTier === 7
          ? "#c77dff"
          : room.type === "crypt"
            ? "#ff4d6d"
            : "#ff9f1c";
    const torchEm =
      floorTier === 4
        ? "#4cc9f0"
        : floorTier === 6 || floorTier === 7
          ? "#9d4edd"
          : "#ff6b00";
    const ironMat = this.getMat("#2d303e", { metal: 0.72, rough: 0.42 });
    const flameMat = this.getMat(torchCol, {
      emissive: torchEm,
      emissiveInt: 1.55,
      rough: 0.2,
    });
    const torchSpots = [
      [-innerW * 0.28, -innerH / 2 + 0.16],
      [innerW * 0.28, -innerH / 2 + 0.16],
      [-innerW / 2 + 0.16, -innerH * 0.24],
      [innerW / 2 - 0.16, -innerH * 0.24],
    ];
    for (const [tx, tz] of torchSpots) {
      this.addPart(this.roomGroup, this.geo.box, ironMat, 0.16, 0.24, 0.12, tx, 1.48, tz, false);
      this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.08, 0.56, 0.08, tx, 1.56, tz, false);
      this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.18, 0.12, 0.18, tx, 1.82, tz, false);
      const fl = this.addPart(this.roomGroup, this.geo.cone, flameMat, 0.3, 0.44, 0.3, tx, 2.06, tz, false);
      this.torchFlames.push(fl);
    }

    const doorPos = {
      N: [0, -innerH / 2, 2.2, 2.1, 0.5, 0],
      S: [0, innerH / 2 + wallT, 2.2, 2.1, 0.5, 0],
      W: [-innerW / 2, 0, 0.5, 2.1, 2.2, Math.PI / 2],
      E: [innerW / 2, 0, 0.5, 2.1, 2.2, -Math.PI / 2],
    };
    const barMat = this.getMat("#8a95a8", {
      metal: 0.76,
      rough: 0.34,
      emissive: "#232738",
      emissiveInt: 0.22,
    });
    const southBarMat = this.getWallCutoutMat(barMat, true);
    const openBaseMat = this.getMat("#060408", { unlit: true });
    const southOpenMat = this.getWallCutoutMat(openBaseMat, true);
    const crackMat = this.getCrackMat(theme.wall, theme.wallDark);
    const southCrackMat = this.getWallCutoutMat(crackMat, false);
    const chipDarkMat = this.getMat(theme.wallDark || "#2d1f18", { rough: 0.94 });
    const rockMat = this.getRockMat(theme.rock);
    for (const dir of ["N", "S", "E", "W"]) {
      const d = room.doors[dir];
      if (!d) continue;
      const [dx, dz, sx, sy, sz, rotY] = doorPos[dir];
      const isNS = dir === "N" || dir === "S";
      const isSouth = dir === "S";

      if (d.secret && !d.opened) {
        // 1. Вписанный в швы кладки ступенчатый разлом с освещением биома
        const crack = new THREE.Mesh(
          this.geo.plane,
          isSouth ? southCrackMat : crackMat,
        );
        crack.scale.set(2.05, 1.95, 1);
        const inset = 0.025;
        crack.position.set(
          dx + (dir === "W" ? inset : dir === "E" ? -inset : 0),
          1.18,
          dz + (isNS ? inset : 0),
        );
        crack.rotation.y = rotY;
        if (isSouth) crack.renderOrder = 24;
        this.roomGroup.add(crack);

        // 2. Слегка сдвинутый 3D-кирпич в просевшей кладке (ловит свет и тень)
        const looseMat = isSouth ? southWallMat : wallMat;
        const bOffX = dir === "W" ? 0.04 : dir === "E" ? -0.04 : 0.24;
        const bOffZ = isNS ? 0.04 : 0.24;
        const looseBrick = this.addTiledBox(
          this.roomGroup,
          looseMat,
          isNS ? 0.56 : 0.09,
          0.27,
          isNS ? 0.09 : 0.56,
          dx + bOffX,
          1.42,
          dz + bOffZ,
          1.2,
          1.2,
          false,
          true,
        );
        looseBrick.rotation.z = isNS ? -0.065 : 0;
        looseBrick.rotation.x = isNS ? 0 : 0.065;
        if (isSouth) looseBrick.renderOrder = 24;

        // 3. Мелкие осыпавшиеся камни и крошка кладки на полу прямо у секретной стены
        const rubBaseX =
          dir === "W" ? -innerW / 2 + 0.34 : dir === "E" ? innerW / 2 - 0.34 : 0;
        const rubBaseZ =
          dir === "N" ? -innerH / 2 + 0.34 : dir === "S" ? innerH / 2 - 0.34 : 0;
        const rubbleLayout = [
          [-0.46, 0.06, 0.16, 0.09, 0.14, 0.4],
          [-0.12, 0.16, 0.12, 0.07, 0.11, 1.1],
          [0.22, 0.04, 0.18, 0.1, 0.15, 2.2],
          [0.52, 0.12, 0.11, 0.06, 0.1, 0.8],
        ];
        for (let ri = 0; ri < rubbleLayout.length; ri++) {
          const [along, out, rx, ry, rz, rot] = rubbleLayout[ri];
          const px = isNS ? rubBaseX + along : rubBaseX + (dir === "W" ? out : -out);
          const pz = isNS ? rubBaseZ + (dir === "N" ? out : -out) : rubBaseZ + along;
          const chip = this.addPart(
            this.roomGroup,
            this.geo.octa,
            ri % 2 === 0 ? rockMat : chipDarkMat,
            rx,
            ry,
            rz,
            px,
            ry * 0.55,
            pz,
            false,
          );
          chip.rotation.y = rot;
        }
        continue;
      }

      let frameCol = "#7f5539";
      if (d.targetType === "treasure") frameCol = "#c79638";
      else if (d.targetType === "boss") frameCol = "#962026";
      else if (d.targetType === "shop") frameCol = "#368863";
      else if (d.targetType === "altar") frameCol = "#b8502b";
      else if (d.targetType === "crypt") frameCol = "#762869";
      else if (d.secret) frameCol = "#6d4885";

      const baseFrameMat = this.getDoorFrameMat(frameCol);
      const frameMat = isSouth ? this.getWallCutoutMat(baseFrameMat, true) : baseFrameMat;

      const ox = dir === "W" ? -0.1 : dir === "E" ? 0.1 : 0;
      const oz = isNS ? -0.1 : 0;
      const px = dx + ox;
      const pz = dz + oz;

      const postSpan = (isNS ? sx : sz) * 0.5 + 0.08;
      for (const sideS of [-1, 1]) {
        const postMesh = this.addTiledBox(
          this.roomGroup,
          frameMat,
          isNS ? 0.34 : 0.52,
          sy + 0.18,
          isNS ? 0.52 : 0.34,
          px + (isNS ? sideS * postSpan : 0),
          (sy + 0.18) / 2,
          pz + (isNS ? 0 : sideS * postSpan),
          1.4,
          1.4,
          false,
          true,
        );
        if (isSouth) postMesh.renderOrder = 21;
      }
      const lintelMesh = this.addTiledBox(
        this.roomGroup,
        frameMat,
        isNS ? sx + 0.58 : 0.58,
        0.3,
        isNS ? 0.58 : sz + 0.58,
        px,
        sy + 0.12,
        pz,
        1.4,
        1.4,
        false,
        true,
      );
      if (isSouth) lintelMesh.renderOrder = 21;

      const openW = isNS ? sx * 0.86 : 0.44;
      const openD = isNS ? 0.44 : sz * 0.86;
      const openShiftX = dir === "W" ? 0.06 : dir === "E" ? -0.06 : 0;
      const openShiftZ = isNS ? 0.06 : 0;
      const openMesh = this.addPart(
        this.roomGroup,
        this.geo.box,
        isSouth ? southOpenMat : openBaseMat,
        openW,
        sy * 0.92,
        openD,
        px + openShiftX,
        sy * 0.46,
        pz + openShiftZ,
        false,
      );
      if (isSouth) openMesh.renderOrder = 21;

      if (d.targetType !== "normal" && d.targetType !== "start") {
        const baseGemMat = this.getMat(frameCol, { emissive: frameCol, emissiveInt: 1.3 });
        const gemMesh = this.addPart(
          this.roomGroup,
          this.geo.octa,
          isSouth ? this.getWallCutoutMat(baseGemMat, true) : baseGemMat,
          0.22,
          0.22,
          0.22,
          px + (dir === "W" ? 0.32 : dir === "E" ? -0.32 : 0),
          sy + 0.12,
          pz + (isNS ? 0.32 : 0),
          false,
        );
        if (isSouth) gemMesh.renderOrder = 20;
      }

      if (inCombat) {
        const insetX = dir === "W" ? 0.34 : dir === "E" ? -0.34 : 0;
        const insetZ = isNS ? 0.34 : 0;
        const span = (isNS ? sx : sz) * 0.72;
        const activeBarMat = isSouth ? southBarMat : barMat;
        for (let i = 0; i < 4; i++) {
          const off = (i / 3 - 0.5) * span;
          const barV = this.addPart(
            this.roomGroup,
            this.geo.cyl,
            activeBarMat,
            0.075,
            sy * 0.88,
            0.075,
            px + insetX + (isNS ? off : 0),
            sy * 0.44,
            pz + insetZ + (isNS ? 0 : off),
            false,
          );
          if (isSouth) barV.renderOrder = 20;
        }
        for (const hy of [sy * 0.28, sy * 0.62]) {
          const barH = this.addPart(
            this.roomGroup,
            this.geo.box,
            activeBarMat,
            isNS ? span + 0.24 : 0.14,
            0.12,
            isNS ? 0.14 : span + 0.24,
            px + insetX,
            hy,
            pz + insetZ,
            false,
          );
          if (isSouth) barH.renderOrder = 20;
        }
      }
    }

    const rockTopMat = this.getMat(this._shadeHex(theme.rock, 14), { rough: 0.9 });
    const pitRimMat = this.getMat(theme.wallDark || "#1d1418", { rough: 0.95 });
    const pitMat = this.getMat("#050307", { rough: 1 });
    const spikeMat = this.getMat("#dce3ea", {
      metal: 0.78,
      rough: 0.22,
    });

    for (const o of room.obstacles) {
      const p3 = this.to3D(o.x + o.w / 2, o.y + o.h / 2, 0);
      const ow = o.w * this.scale;
      const oh = o.h * this.scale;
      if (o.kind === "rock") {
        const rockDarkMat = this.getRockMat(this._shadeHex(theme.rock, -18));
        // Ступенчатый цоколь основания
        this.addTiledBox(
          this.roomGroup,
          rockDarkMat,
          ow * 0.98,
          0.18,
          oh * 0.98,
          p3.x,
          0.09,
          p3.z,
          1.6,
          1.6,
          true,
          true,
        );
        // Основной тёсаный монолит
        this.addTiledBox(
          this.roomGroup,
          rockMat,
          ow * 0.9,
          0.66,
          oh * 0.9,
          p3.x,
          0.5,
          p3.z,
          1.5,
          1.5,
          true,
          true,
        );
        // Верхняя скошенная каменная плита с той же проработанной текстурой
        this.addTiledBox(
          this.roomGroup,
          rockMat,
          ow * 0.74,
          0.16,
          oh * 0.74,
          p3.x,
          0.9,
          p3.z,
          1.5,
          1.5,
          true,
          true,
        );
        // Каменные сколы и обломки у основания (детерминированные по позиции)
        const rSeed = Math.abs(Math.round(o.x * 7 + o.y * 13));
        const ch1 = this.addPart(
          this.roomGroup,
          this.geo.octa,
          rockDarkMat,
          0.22,
          0.14,
          0.2,
          p3.x + ow * 0.45,
          0.08,
          p3.z + oh * 0.38,
          false,
        );
        ch1.rotation.y = (rSeed % 7) * 0.5;
        const ch2 = this.addPart(
          this.roomGroup,
          this.geo.octa,
          rockMat,
          0.18,
          0.12,
          0.17,
          p3.x - ow * 0.44,
          0.07,
          p3.z + oh * 0.34,
          false,
        );
        ch2.rotation.y = ((rSeed + 3) % 7) * 0.6;
        const ch3 = this.addPart(
          this.roomGroup,
          this.geo.octa,
          rockDarkMat,
          0.15,
          0.1,
          0.15,
          p3.x + ow * 0.22,
          0.99,
          p3.z - oh * 0.16,
          false,
        );
        ch3.rotation.y = (rSeed % 5) * 0.7;
      } else if (o.kind === "barrel") {
        this.addPart(
          this.roomGroup,
          this.geo.cylBarrel,
          this.getBarrelMat(o.hp <= 1),
          ow * 0.44,
          1.02,
          oh * 0.44,
          p3.x,
          0.51,
          p3.z,
          true,
        );
        const bandMat = this.getMat("#2b2d42", { metal: 0.72, rough: 0.35 });
        this.addPart(
          this.roomGroup,
          this.geo.cyl,
          bandMat,
          ow * 0.47,
          0.1,
          oh * 0.47,
          p3.x,
          0.25,
          p3.z,
          false,
        );
        this.addPart(
          this.roomGroup,
          this.geo.cyl,
          bandMat,
          ow * 0.47,
          0.1,
          oh * 0.47,
          p3.x,
          0.78,
          p3.z,
          false,
        );
        this.addPart(
          this.roomGroup,
          this.geo.octa,
          this.getMat("#ff9f1c", { emissive: "#ff7b00", emissiveInt: 1.35 }),
          0.2,
          0.22,
          0.2,
          p3.x,
          1.14,
          p3.z,
          false,
        );
      } else if (o.kind === "pit") {
        const pitVoidMat = this.getMat("#060409", { unlit: true });
        const rimT = Math.max(0.11, ow * 0.08);
        const rimH = 0.09;
        const innerW = Math.max(0.2, ow - rimT * 2);
        const innerH = Math.max(0.2, oh - rimT * 2);
        // 4 отдельных бортика без пересечений с дном ямы (полностью убирает полосы Z-fighting на мобильных GPU)
        this.addPart(this.roomGroup, this.geo.box, pitRimMat, ow, rimH, rimT, p3.x, rimH * 0.5, p3.z - (oh - rimT) * 0.5, false);
        this.addPart(this.roomGroup, this.geo.box, pitRimMat, ow, rimH, rimT, p3.x, rimH * 0.5, p3.z + (oh - rimT) * 0.5, false);
        this.addPart(this.roomGroup, this.geo.box, pitRimMat, rimT, rimH, innerH, p3.x - (ow - rimT) * 0.5, rimH * 0.5, p3.z, false);
        this.addPart(this.roomGroup, this.geo.box, pitRimMat, rimT, rimH, innerH, p3.x + (ow - rimT) * 0.5, rimH * 0.5, p3.z, false);
        // Чистое тёмное дно строго внутри рамки
        this.addPart(this.roomGroup, this.geo.box, pitVoidMat, innerW, 0.04, innerH, p3.x, 0.02, p3.z, false);
      } else if (o.kind === "spikes") {
        // Утопленная в уровень пола решётка-плита (высота 0.04), чтобы лужи/кольца ровно обтекали торчащие вверх шипы
        const plateMat = this.getMat("#352e33", { metal: 0.42, rough: 0.58 });
        const holeMat = this.getMat("#171316", { rough: 0.9 });
        this.addPart(
          this.roomGroup,
          this.geo.box,
          plateMat,
          ow * 0.88,
          0.04,
          oh * 0.88,
          p3.x,
          0.02,
          p3.z,
          false,
        );
        for (const sx of [-0.36, 0.36]) {
          for (const sz of [-0.36, 0.36]) {
            this.addPart(
              this.roomGroup,
              this.geo.cyl,
              holeMat,
              0.24,
              0.014,
              0.24,
              p3.x + sx,
              0.042,
              p3.z + sz,
              false,
            );
            this.addPart(
              this.roomGroup,
              this.geo.cone,
              spikeMat,
              0.44,
              0.74,
              0.44,
              p3.x + sx,
              0.4,
              p3.z + sz,
              false,
            );
          }
        }
      }
    }
  }

  render(game) {
    const room = game.currentRoom;
    if (!room) return;
    const baseTheme =
      FLOOR_THEMES[game.floorIndex % FLOOR_THEMES.length];
    const theme = game.inFinalArena
      ? { ...baseTheme, ...(ENDINGS[game.finalEndingId] || ENDINGS.mother).arena }
      : baseTheme;

    this._usePool = false;
    this.syncStaticRoom(game, room, theme);
    this.resetDynamicPool();
    this._usePool = true;

    const t = performance.now() * 0.005;
    const p = game.player;
    const p3 = this.to3D(p.x, p.y, 0);
    const camTarget = game.getLocalPlayer ? game.getLocalPlayer() : p;
    const cam3 = this.to3D(camTarget.x, camTarget.y, 0);

    // Плавное слежение камеры + мягкая затухающая тряска (отключаемая в настройках)
    const shakeOn = !!gameSettings.screenShake && game.shakeTimer > 0;
    const sDecay = shakeOn
      ? clamp(game.shakeTimer / Math.max(0.08, game.shakeMaxDur || 0.2), 0, 1)
      : 0;
    const sEnv = sDecay * sDecay;
    const sAmp = shakeOn ? game.shakeMag * sEnv * 0.022 : 0;
    const sPhase = performance.now() * 0.042;
    const shakeX = sAmp > 0 ? Math.sin(sPhase * 1.15) * sAmp : 0;
    const shakeZ = sAmp > 0 ? Math.cos(sPhase * 1.47) * sAmp : 0;
    const zScale = this.camZoom || 1;
    const kick = gameSettings.screenShake ? (game.camKick || 0) : 0;
    const endKind = game.endAnimKind;
    const endT = game.endAnimElapsed || 0;

    if (endKind === "death") {
      const k = 1 - Math.pow(1 - clamp(endT / 1.8, 0, 1), 3);
      const desX = cam3.x * (0.22 / zScale) + (cam3.x * 0.72 - cam3.x * (0.22 / zScale)) * k + Math.sin(endT * 0.55) * 0.9 * k;
      const desY = (21.5 - k * 8.2) * zScale;
      const desZ = (18.8 - k * 7.2) * zScale + cam3.z * (0.18 / zScale + k * 0.45);
      this.camera.position.x += (desX - this.camera.position.x) * 0.1;
      this.camera.position.y += (desY - this.camera.position.y) * 0.1;
      this.camera.position.z += (desZ - this.camera.position.z) * 0.1;
      this.camera.lookAt(
        cam3.x * (0.12 + k * 0.78) + shakeX,
        0.18 * k,
        cam3.z * (0.12 + k * 0.78) + 1.1 * (1 - k * 0.5) + shakeZ,
      );
    } else if (endKind === "victory") {
      const k = 1 - Math.pow(1 - clamp(endT / 1.6, 0, 1), 3);
      const orbit = endT * 0.68;
      const radius = (11.5 - k * 2.2) * Math.min(1.4, zScale);
      const desX = cam3.x + Math.sin(orbit) * radius * k + (cam3.x * (0.22 / zScale) - cam3.x) * (1 - k);
      const desY = (21.5 - k * 10.0) * zScale;
      const desZ = cam3.z + Math.cos(orbit) * radius * k + (18.8 * zScale - cam3.z) * (1 - k);
      this.camera.position.x += (desX - this.camera.position.x) * 0.08;
      this.camera.position.y += (desY - this.camera.position.y) * 0.08;
      this.camera.position.z += (desZ - this.camera.position.z) * 0.08;
      this.camera.lookAt(
        cam3.x * (0.12 + k * 0.88),
        0.55 * k,
        cam3.z * (0.12 + k * 0.88),
      );
    } else {
      const targetCamY = (21.5 - kick * 0.42) * zScale;
      const targetCamZ = (18.8 - kick * 0.28) * zScale + cam3.z * (0.18 / zScale);
      this.camera.position.x +=
        (cam3.x * (0.22 / zScale) - this.camera.position.x) * 0.14;
      this.camera.position.y += (targetCamY - this.camera.position.y) * 0.18;
      this.camera.position.z += (targetCamZ - this.camera.position.z) * 0.14;
      this.camera.lookAt(
        cam3.x * 0.12 + shakeX,
        0,
        cam3.z * 0.12 + 1.1 + shakeZ,
      );
    }

    this.playerLight.position.set(cam3.x, 3.2, cam3.z + 1.2);
    if (endKind === "death") {
      const dim = clamp(endT / 1.5, 0, 1);
      this.playerLight.color.set("#d62839");
      this.playerLight.intensity = 1.05 - dim * 0.42;
    } else if (endKind === "victory") {
      this.playerLight.color.set(game.endAnimColor || "#ffd166");
      this.playerLight.intensity = 1.55 + Math.sin(endT * 4.5) * 0.25;
    } else if ((game.lightFlashTimer || 0) > 0) {
      const lf = clamp(game.lightFlashTimer / 0.22, 0, 1);
      this.playerLight.color.set(game.lightFlashColor || "#ffd166");
      this.playerLight.intensity = 1.05 + lf * 1.45;
    } else {
      this.playerLight.color.set("#ffbe73");
      this.playerLight.intensity = 1.05;
    }

    // 1. Герой 1 (Хост — рендерим и в анимации падения при смерти)
    if (p.hp > 0 || p.soulHearts > 0 || p.isGhost || p.animState === "dead") {
      if ((p.flying || p.isGhost) && p.animState !== "dead") {
        const flSh = this.addPart(
          this.dynamicGroup,
          this.geo.cylSmooth,
          this.getMat("#050308", { unlit: true, opacity: 0.28 }),
          0.52,
          0.012,
          0.52,
          p3.x,
          0.035,
          p3.z,
          false,
        );
        flSh.renderOrder = 2;
      }
      const hero = this.buildHero3D(game.charConfig.id, p, t);
      hero.position.x = p3.x;
      hero.position.z = p3.z;
      if (
        p.animState !== "dead" &&
        (p.hurtBlink || 0) > 0 &&
        p.rollTimer <= 0 &&
        Math.floor(p.hurtBlink * 18) % 2 === 0
      )
        hero.visible = false;
      this.dynamicGroup.add(hero);
    }

    // 1.5. Сетевые напарники (поддержка и player2, и remotePlayers)
    const ringColors = ["#ffd166", "#80ed99", "#4cc9f0", "#ff758f"];
    const mates =
      game.remotePlayers && game.remotePlayers.length
        ? game.remotePlayers
        : game.player2
          ? [game.player2]
          : [];

    for (const rp of mates) {
      if (!rp || !rp.alive) continue;
      const rp3 = this.to3D(rp.x, rp.y, 0);
      const heroN = this.buildHero3D(rp.charId, rp, t);
      heroN.position.x = rp3.x;
      heroN.position.z = rp3.z;
      if (
        (rp.hurtBlink || 0) > 0 &&
        rp.rollTimer <= 0 &&
        Math.floor(rp.hurtBlink * 18) % 2 === 0
      )
        heroN.visible = false;
      const ringCol =
        ringColors[(rp.slot ?? 1) % ringColors.length] || "#80ed99";
      const ringN = this.addPart(
        this.dynamicGroup,
        this.geo.ring,
        this.getMat(ringCol, {
          emissive: ringCol,
          opacity: 0.78,
          side: THREE.DoubleSide,
        }),
        0.72,
        0.72,
        1,
        rp3.x,
        0.08,
        rp3.z,
        false,
      );
      ringN.rotation.x = -Math.PI / 2;
      this.dynamicGroup.add(heroN);
    }

    // 1.7. Орбитальные клинки и индикатор паузы безопасности на входе в комнату
    for (const pl of game.getLivingPlayers()) {
      const pl3 = this.to3D(pl.x, pl.y, 0);
      if (game.roomGraceTimer > 0) {
        const gRing = this.addPart(
          this.dynamicGroup,
          this.geo.ring,
          this.getMat("#ffd166", {
            emissive: "#ffd166",
            opacity: clamp((game.roomGraceTimer / 0.5) * 0.65, 0.15, 0.65),
            side: THREE.DoubleSide,
          }),
          1.15,
          1.15,
          1,
          pl3.x,
          0.1,
          pl3.z,
          false,
        );
        gRing.rotation.x = -Math.PI / 2;
      }
      if ((game.combo || 0) >= 6) {
        const isStorm = game.combo >= 10;
        const fCol = isStorm ? "#ff9f1c" : "#ff4d6d";
        const fRing = this.addPart(
          this.dynamicGroup,
          this.geo.ring,
          this.getMat(fCol, {
            emissive: fCol,
            emissiveInt: isStorm ? 1.15 : 0.7,
            opacity: isStorm ? 0.72 : 0.48,
            side: THREE.DoubleSide,
          }),
          isStorm ? 1.08 : 0.92,
          isStorm ? 1.08 : 0.92,
          1,
          pl3.x,
          0.09,
          pl3.z,
          false,
        );
        fRing.rotation.x = -Math.PI / 2;
      }
      const baseOrbs = pl.orbitals || 0;
      if (baseOrbs > 0) {
        const hasBladeRing =
          pl.synergies && pl.synergies.has("blade_ring");
        const totalOrbs = hasBladeRing ? baseOrbs * 2 : baseOrbs;
        const orbR = 46 * this.scale;
        const baseAng = pl.orbitAngle || t * (hasBladeRing ? 1.5 : 1.0);
        const bladeMat = this.getMat(hasBladeRing ? "#80ed99" : "#e5e5e5", {
          emissive: hasBladeRing ? "#52b788" : "#adb5bd",
          emissiveInt: 0.55,
          metal: 0.8,
          rough: 0.2,
        });
        for (let k = 0; k < totalOrbs; k++) {
          const a = baseAng + (k * Math.PI * 2) / totalOrbs;
          const bx = pl3.x + Math.cos(a) * orbR;
          const bz = pl3.z + Math.sin(a) * orbR;
          const blade = this.addPart(
            this.dynamicGroup,
            this.geo.octa,
            bladeMat,
            0.24,
            0.12,
            0.42,
            bx,
            pl.flying ? 1.56 : 0.78,
            bz,
            false,
          );
          blade.rotation.y = -a;
        }
      }
    }

    // 2. Враги и боссы (с пружинистой отдачей при попадании)
    for (const e of room.enemies) {
      const jumpVisual = (e.jumpHeight || 0) * 1.45;
      const ep = this.to3D(e.x, e.y, jumpVisual);
      if (e.flying) {
        const shR = Math.max(0.32, e.r * this.scale * 0.85);
        const fSh = this.addPart(
          this.dynamicGroup,
          this.geo.cylSmooth,
          this.getMat("#050308", { unlit: true, opacity: 0.26 }),
          shR,
          0.012,
          shR,
          ep.x,
          0.032,
          ep.z,
          false,
        );
        fSh.renderOrder = 2;
      }
      const targetP = game.getTargetPlayer(e.x, e.y);
      const isFrozen = (game.timeFreezeTimer || 0) > 0 || (e.freezeTimer || 0) > 0;
      if (isFrozen) {
        if (e._frozenT === undefined) e._frozenT = t;
      } else if (e._frozenT !== undefined) {
        delete e._frozenT;
      }
      const em = this.buildEnemy3D(e, targetP, isFrozen ? e._frozenT : t);
      em.position.set(ep.x, ep.y, ep.z);
      if (e.hitFlash > 0) {
        const sq = clamp(e.hitFlash / 0.1, 0, 1);
        em.scale.set(1 + sq * 0.16, 1 - sq * 0.14, 1 + sq * 0.16);
      }
      this.dynamicGroup.add(em);
    }

    // 2.5. Анимация растворения поверженных врагов и боссов
    for (const de of game.dyingEnemies || []) {
      const frac = clamp(de.life / Math.max(0.05, de.maxLife), 0, 1);
      const prog = 1 - frac;
      const ep = this.to3D(de.x, de.y, (de.jumpHeight || 0) * 1.45);
      const dm = this.buildEnemy3D(de, camTarget, t);
      dm.position.set(ep.x, ep.y + prog * (de.isBoss ? 0.55 : 0.25), ep.z);
      dm.rotation.y += prog * (de.isBoss ? 4.8 : 6.2) * (de.spinDir || 1);
      const scXZ = Math.max(0.04, frac * (1 + prog * 0.28));
      const scY = Math.max(0.04, Math.pow(frac, 1.35));
      dm.scale.set(scXZ, scY, scXZ);
      this.dynamicGroup.add(dm);
    }

    // 2.8. Индикатор радиуса способности на полу при наведении/удержании (тонкие чёткие линии, обрезка по стенам и ямам!)
    if (gameState === STATE.PLAYING && hoveredAbilityPreview && !game.endAnimKind) {
      this._clipArenaActive = true;
      this._pitMaskActive = true;
      const meLoc = game.getLocalPlayer ? game.getLocalPlayer() : p;
      if (meLoc && !meLoc.isGhost) {
        const spec = getAbilityRangeSpec(
          hoveredAbilityPreview.abId,
          hoveredAbilityPreview.level || 1,
        );
        const mp = this.to3D(meLoc.x, meLoc.y, 0);
        const col = spec.color || "#ffd166";
        const pulse = 0.992 + Math.sin(t * 6) * 0.008;
        const isMoveDash =
          hoveredAbilityPreview.abId === "mercury_dash" ||
          hoveredAbilityPreview.abId === "prism_blink" ||
          hoveredAbilityPreview.abId === "titan_shell" ||
          hoveredAbilityPreview.abId === "null_step";
        let aimX = Number.isFinite(meLoc.faceX) ? meLoc.faceX : 0;
        let aimY = Number.isFinite(meLoc.faceY) ? meLoc.faceY : 1;
        const mv = getMoveInput();
        const sh = getShootInput();
        if (isMoveDash && (mv.mx !== 0 || mv.my !== 0)) {
          aimX = mv.mx;
          aimY = mv.my;
        } else if (!isMoveDash && (sh.sx !== 0 || sh.sy !== 0)) {
          aimX = sh.sx;
          aimY = sh.sy;
        } else if (isMoveDash && (sh.sx !== 0 || sh.sy !== 0)) {
          aimX = sh.sx;
          aimY = sh.sy;
        }
        const aimLen = Math.hypot(aimX, aimY);
        const dirX = aimLen > 0.01 ? aimX / aimLen : 0;
        const dirY = aimLen > 0.01 ? aimY / aimLen : 1;
        const baseA = Math.atan2(dirY, dirX);

        // Кеш тонких колец постоянной мировой толщины (не раздуваются на больших радиусах!)
        const getThinRingGeo = (r3, thickness = 0.068) => {
          const inner = clamp(1 - thickness / Math.max(0.18, r3), 0.72, 0.992);
          const key = Math.round(inner * 500);
          let g = this.thinRingGeoCache.get(key);
          if (!g) {
            g = new THREE.RingGeometry(key / 500, 1, 64);
            this.thinRingGeoCache.set(key, g);
          }
          return g;
        };

        const drawGroundRing = (wx, wz, rPx, opFill = 0.08, opRing = 0.82, lineW = 0.068) => {
          if (!rPx || rPx <= 2) return;
          const r3 = rPx * this.scale * pulse;
          if (opFill > 0.005) {
            const fillDisk = this.addPart(
              this.dynamicGroup,
              this.geo.cylSmooth,
              this.getMat(col, { unlit: true, opacity: opFill }),
              r3,
              0.01,
              r3,
              wx,
              0.072,
              wz,
              false,
            );
            fillDisk.renderOrder = 3;
          }
          const outerRing = this.addPart(
            this.dynamicGroup,
            getThinRingGeo(r3, lineW),
            this.getMat(col, { unlit: true, opacity: opRing }),
            r3,
            r3,
            1,
            wx,
            0.095,
            wz,
            false,
          );
          outerRing.rotation.x = -Math.PI / 2;
          outerRing.renderOrder = 4;
        };

        const drawBand = (x0, z0, ang, len3, width3, opFill = 0.14, opEdge = 0.78) => {
          if (len3 <= 0.08) return;
          const cx = x0 + Math.cos(ang) * (len3 * 0.5);
          const cz = z0 + Math.sin(ang) * (len3 * 0.5);
          if (opFill > 0.005 && width3 > 0.09) {
            const bar = this.addPart(
              this.dynamicGroup,
              this.geo.box,
              this.getMat(col, { unlit: true, opacity: opFill }),
              len3,
              0.012,
              width3,
              cx,
              0.076,
              cz,
              false,
            );
            bar.rotation.y = -ang;
            bar.renderOrder = 3;
          }
          const railW = 0.058;
          if (width3 <= 0.16) {
            const rail = this.addPart(
              this.dynamicGroup,
              this.geo.box,
              this.getMat(col, { unlit: true, opacity: opEdge }),
              len3,
              0.016,
              Math.max(railW, width3),
              cx,
              0.092,
              cz,
              false,
            );
            rail.rotation.y = -ang;
            rail.renderOrder = 4;
          } else {
            const nx = -Math.sin(ang);
            const nz = Math.cos(ang);
            const half = width3 * 0.5;
            for (const sgn of [-1, 1]) {
              const rail = this.addPart(
                this.dynamicGroup,
                this.geo.box,
                this.getMat(col, { unlit: true, opacity: opEdge }),
                len3,
                0.016,
                railW,
                cx + nx * half * sgn,
                0.094,
                cz + nz * half * sgn,
                false,
              );
              rail.rotation.y = -ang;
              rail.renderOrder = 4;
            }
            const cap = this.addPart(
              this.dynamicGroup,
              this.geo.box,
              this.getMat(col, { unlit: true, opacity: opEdge }),
              railW,
              0.016,
              width3,
              x0 + Math.cos(ang) * len3,
              0.094,
              z0 + Math.sin(ang) * len3,
              false,
            );
            cap.rotation.y = -ang;
            cap.renderOrder = 4;
          }
        };

        const rayToWallDist = (ox, oy, ang, maxD) => {
          const dx = Math.cos(ang), dy = Math.sin(ang);
          let best = maxD;
          if (dx > 1e-4) best = Math.min(best, (CANVAS_W - WALL_X - 6 - ox) / dx);
          else if (dx < -1e-4) best = Math.min(best, (WALL_X + 6 - ox) / dx);
          if (dy > 1e-4) best = Math.min(best, (CANVAS_H - WALL_Y - 6 - oy) / dy);
          else if (dy < -1e-4) best = Math.min(best, (WALL_Y + 6 - oy) / dy);
          return Math.max(20, best);
        };

        const drawArcOutline = (wx, wz, rPx, centerA, halfArc, opRing = 0.85) => {
          const r3 = rPx * this.scale * pulse;
          const segs = Math.max(10, Math.round((halfArc * 2) / 0.16));
          const step = (halfArc * 2) / segs;
          const chord = 2 * r3 * Math.sin(step * 0.5) + 0.04;
          for (let si = 0; si < segs; si++) {
            const a = centerA - halfArc + (si + 0.5) * step;
            const seg = this.addPart(
              this.dynamicGroup,
              this.geo.box,
              this.getMat(col, { unlit: true, opacity: opRing }),
              0.066,
              0.016,
              chord,
              wx + Math.cos(a) * r3,
              0.095,
              wz + Math.sin(a) * r3,
              false,
            );
            seg.rotation.y = -a;
            seg.renderOrder = 4;
          }
          for (const sgn of [-1, 1]) {
            const ea = centerA + sgn * halfArc;
            drawBand(wx, wz, ea, r3, 0.062, 0, opRing * 0.78);
          }
        };

        if (spec.kind === "circle") {
          drawGroundRing(mp.x, mp.z, spec.radius, 0.08, 0.82);
        } else if (spec.kind === "arc") {
          if ((spec.halfArc || Math.PI) >= Math.PI - 0.05) {
            drawGroundRing(mp.x, mp.z, spec.radius, 0.09, 0.84);
          } else {
            drawGroundRing(mp.x, mp.z, spec.radius, 0.04, 0.16, 0.045);
            drawArcOutline(mp.x, mp.z, spec.radius, baseA, spec.halfArc, 0.88);
          }
        } else if (spec.kind === "room") {
          const innerW = (CANVAS_W - WALL_X * 2 - 18) * this.scale;
          const innerH = (CANVAS_H - WALL_Y * 2 - 18) * this.scale;
          const rMid = this.to3D(CANVAS_W * 0.5, CANVAS_H * 0.5, 0);
          const rw = 0.072;
          for (const sgn of [-1, 1]) {
            const hb = this.addPart(this.dynamicGroup, this.geo.box, this.getMat(col, { unlit: true, opacity: 0.72 }), innerW, 0.016, rw, rMid.x, 0.095, rMid.z + sgn * innerH * 0.5, false);
            hb.renderOrder = 4;
            const vb = this.addPart(this.dynamicGroup, this.geo.box, this.getMat(col, { unlit: true, opacity: 0.72 }), rw, 0.016, innerH, rMid.x + sgn * innerW * 0.5, 0.095, rMid.z, false);
            vb.renderOrder = 4;
          }
          if (spec.radius > 0) {
            const live = (room.enemies || []).filter((e) => e && e.hp > 0).slice(0, 3);
            for (const en of live) {
              const ep = this.to3D(en.x, en.y, 0);
              drawGroundRing(ep.x, ep.z, spec.radius, 0.1, 0.78);
            }
          }
        } else if (spec.kind === "aoe_cast") {
          if (spec.castRange > 0) {
            drawGroundRing(mp.x, mp.z, spec.castRange, 0.03, 0.42, 0.055);
          }
          const sortedEnemies = (room.enemies || [])
            .filter((e) => e && e.hp > 0)
            .sort((a, b) => Math.hypot(a.x - meLoc.x, a.y - meLoc.y) - Math.hypot(b.x - meLoc.x, b.y - meLoc.y));
          const maxT = spec.multiTargets || 1;
          const targets = sortedEnemies.slice(0, maxT);
          if (targets.length > 0) {
            for (const en of targets) {
              const ep = this.to3D(en.x, en.y, 0);
              const d3 = Math.hypot(ep.x - mp.x, ep.z - mp.z);
              if (d3 > 0.25) {
                drawBand(mp.x, mp.z, Math.atan2(ep.z - mp.z, ep.x - mp.x), d3, 0.055, 0, 0.42);
              }
              drawGroundRing(ep.x, ep.z, spec.radius, 0.12, 0.88);
            }
          } else {
            const fb = spec.fallbackDist || 180;
            const tx = clamp(meLoc.x + dirX * fb, WALL_X + 24, CANVAS_W - WALL_X - 24);
            const ty = clamp(meLoc.y + dirY * fb, WALL_Y + 24, CANVAS_H - WALL_Y - 24);
            const tp = this.to3D(tx, ty, 0);
            const d3 = Math.hypot(tp.x - mp.x, tp.z - mp.z);
            if (d3 > 0.2) drawBand(mp.x, mp.z, Math.atan2(tp.z - mp.z, tp.x - mp.x), d3, 0.055, 0, 0.4);
            drawGroundRing(tp.x, tp.z, spec.radius, 0.1, 0.78);
          }
        } else if (spec.kind === "place") {
          const ox = clamp(meLoc.x + dirX * (spec.placeDist || 95), WALL_X + 32, CANVAS_W - WALL_X - 32);
          const oy = clamp(meLoc.y + dirY * (spec.placeDist || 95), WALL_Y + 32, CANVAS_H - WALL_Y - 32);
          const op = this.to3D(ox, oy, 0);
          const d3 = Math.hypot(op.x - mp.x, op.z - mp.z);
          if (d3 > 0.15) drawBand(mp.x, mp.z, Math.atan2(op.z - mp.z, op.x - mp.x), d3, 0.06, 0, 0.55);
          drawGroundRing(op.x, op.z, spec.radius, 0.09, 0.84);
          drawGroundRing(op.x, op.z, 26, 0.18, 0.92, 0.06);
        } else if (spec.kind === "rewind") {
          drawGroundRing(mp.x, mp.z, spec.radius, 0.1, 0.84);
          const hist = meLoc.posHistory || [];
          if (hist.length > 0) {
            const rx = clamp(hist[0].x, WALL_X + 20, CANVAS_W - WALL_X - 20);
            const ry = clamp(hist[0].y, WALL_Y + 20, CANVAS_H - WALL_Y - 20);
            const rp = this.to3D(rx, ry, 0);
            const d3 = Math.hypot(rp.x - mp.x, rp.z - mp.z);
            if (d3 > 0.2) drawBand(mp.x, mp.z, Math.atan2(rp.z - mp.z, rp.x - mp.x), d3, 0.06, 0, 0.55);
            drawGroundRing(rp.x, rp.z, spec.endRadius || 32, 0.08, 0.78);
          }
        } else if (spec.kind === "dash") {
          const tx = clamp(meLoc.x + dirX * spec.range, WALL_X + 20, CANVAS_W - WALL_X - 20);
          const ty = clamp(meLoc.y + dirY * spec.range, WALL_Y + 20, CANVAS_H - WALL_Y - 20);
          const tp = this.to3D(tx, ty, 0);
          const dx3 = tp.x - mp.x;
          const dz3 = tp.z - mp.z;
          const len3 = Math.hypot(dx3, dz3);
          if (len3 > 0.1) {
            const lw3 = spec.laneWidth ? spec.laneWidth * this.scale : 0.12;
            drawBand(mp.x, mp.z, Math.atan2(dz3, dx3), len3, lw3, spec.laneWidth ? 0.12 : 0.0, 0.78);
          }
          if (spec.startRadius > 0) drawGroundRing(mp.x, mp.z, spec.startRadius, 0.07, 0.68);
          if (spec.endRadius > 0) drawGroundRing(tp.x, tp.z, spec.endRadius, 0.1, 0.86);
          else drawGroundRing(tp.x, tp.z, 24, 0.16, 0.86, 0.06);
        } else if (spec.kind === "line") {
          const cnt = spec.rays || (spec.spread > 0 ? 3 : 1);
          const width3 = (spec.width || 24) * this.scale;
          for (let k = 0; k < cnt; k++) {
            const frac = cnt === 1 ? 0 : k / (cnt - 1) - 0.5;
            const a = baseA + frac * (spec.spread || 0) * 2;
            const dPx = spec.toWall
              ? rayToWallDist(meLoc.x, meLoc.y, a, spec.range || 600)
              : Math.min(spec.range || 320, rayToWallDist(meLoc.x, meLoc.y, a, spec.range || 320));
            const len3 = dPx * this.scale;
            drawBand(mp.x, mp.z, a, len3, width3, k === Math.floor(cnt / 2) ? 0.13 : 0.08, k === Math.floor(cnt / 2) ? 0.82 : 0.58);
            if (spec.endRadius > 0 && k === Math.floor(cnt / 2)) {
              drawGroundRing(mp.x + Math.cos(a) * len3, mp.z + Math.sin(a) * len3, spec.endRadius, 0.1, 0.82);
            }
          }
        } else if (spec.kind === "cone") {
          const cnt = spec.rays || 3;
          const spread = spec.spread || 0.35;
          const rayW3 = (spec.rayWidth || 10) * this.scale;
          for (let k = 0; k < cnt; k++) {
            const frac = cnt === 1 ? 0 : k / (cnt - 1) - 0.5;
            const a = baseA + frac * spread * 2;
            const dPx = spec.toWall
              ? rayToWallDist(meLoc.x, meLoc.y, a, spec.range || 360)
              : Math.min(spec.range || 320, rayToWallDist(meLoc.x, meLoc.y, a, spec.range || 320));
            const len3 = dPx * this.scale;
            const isEdge = k === 0 || k === cnt - 1;
            drawBand(mp.x, mp.z, a, len3, rayW3, spec.rayWidth ? 0.1 : 0, isEdge ? 0.78 : 0.52);
          }
          if (!spec.toWall) {
            drawArcOutline(mp.x, mp.z, spec.range || 300, baseA, spread, 0.58);
          }
        }
      }
      this._pitMaskActive = false;
      this._clipArenaActive = false;
    }

    // 3. Автомат реролла в магазине
    if (room.type === "shop" && room.rerollMachine) {
      const rm = this.to3D(
        room.rerollMachine.x,
        room.rerollMachine.y,
        0,
      );
      const mg = this.allocGroup();
      mg.position.set(rm.x, 0, rm.z);
      this.addPart(
        mg,
        this.geo.box,
        this.getMat("#3d2a22"),
        1.35,
        1.0,
        1.15,
        0,
        0.5,
        0,
      );
      this.addPart(
        mg,
        this.geo.box,
        this.getMat("#ffd166", { metal: 0.6, rough: 0.35 }),
        1.44,
        0.12,
        1.24,
        0,
        1.02,
        0,
        false,
      );
      const die = this.addPart(
        mg,
        this.geo.box,
        this.diceMat,
        0.72,
        0.72,
        0.72,
        0,
        1.48 + Math.sin(t * 2) * 0.08,
        0,
      );
      die.rotation.y = t * 1.1;
      die.rotation.x = 0.25;
      const rerollLabel = isMobileLayout()
        ? `Тап: Реролл ${room.rerollMachine.cost}$`
        : `[G] Реролл ${room.rerollMachine.cost}$`;
      const lbl = this.getLabelSprite(
        rerollLabel,
        "#ffd166",
        2.8,
      );
      lbl.position.set(0, 2.3, 0);
      mg.add(lbl);
      this.dynamicGroup.add(mg);
    }

    // 4. Резные 3-ярусные каменные пьедесталы с 3D-моделями предметов
    for (const ped of room.pedestals) {
      const pp = this.to3D(ped.x, ped.y, 0);
      const pedBase = this.getMat("#474d56", { rough: 0.92 });
      const pedShaft = this.getMat("#616973", { rough: 0.88 });
      const pedTop = this.getMat(ped.bloodCost > 0 ? "#6b1f2b" : "#78808a", { rough: 0.82 });
      this.addPart(this.dynamicGroup, this.geo.box, pedBase, 1.38, 0.14, 1.38, pp.x, 0.07, pp.z, false);
      this.addPart(this.dynamicGroup, this.geo.cyl, pedShaft, 0.56, 0.42, 0.56, pp.x, 0.34, pp.z);
      this.addPart(this.dynamicGroup, this.geo.box, pedTop, 1.24, 0.12, 1.24, pp.x, 0.6, pp.z, false);
      this.addPart(
        this.dynamicGroup,
        this.geo.box,
        this.getMat(ped.bloodCost > 0 ? "#ff4d6d" : "#d4a84f", { metal: 0.55, rough: 0.4 }),
        1.28,
        0.05,
        1.28,
        pp.x,
        0.53,
        pp.z,
        false,
      );

      if (!ped.taken) {
        const rDef = ITEM_RARITIES[ped.item.rarity] || ITEM_RARITIES.common;
        if (ped.item.rarity && ped.item.rarity !== "common") {
          const rarRing = this.addPart(
            this.dynamicGroup,
            this.geo.ring,
            this.getMat(rDef.color, {
              emissive: rDef.color,
              emissiveInt: ped.item.rarity === "legendary" ? 1.4 : 0.9,
              opacity: 0.78,
              side: THREE.DoubleSide,
            }),
            0.96,
            0.96,
            1,
            pp.x,
            0.08,
            pp.z,
            false,
          );
          rarRing.rotation.x = -Math.PI / 2;
        }
        const item3d = this.buildItem3D(
          ped.item.icon,
          ped.item.color,
          t,
        );
        item3d.position.x = pp.x;
        item3d.position.z = pp.z;
        this.dynamicGroup.add(item3d);

        if (ped.bloodCost > 0) {
          const localP = game.getLocalPlayer ? game.getLocalPlayer() : p;
          const useSouls = (localP.maxHp || 0) < 4;
          const pr = this.getLabelSprite(
            useSouls ? "♦2 ДУШИ" : "♥1 СЕРДЦЕ",
            useSouls ? "#4cc9f0" : "#ff4d6d",
            2.2,
          );
          pr.position.set(pp.x, 2.2, pp.z);
          this.dynamicGroup.add(pr);
        } else if (ped.price > 0) {
          const pr = this.getLabelSprite(
            `${ped.price}$`,
            "#ffd166",
            1.8,
          );
          pr.position.set(pp.x, 2.15, pp.z);
          this.dynamicGroup.add(pr);
        }
      }
    }

    // 5. Пикапы
    for (const pk of room.pickups) {
      const pp = this.to3D(pk.x, pk.y, 0);
      const pm = this.buildPickup3D(pk, t);
      pm.position.set(pp.x, 0, pp.z);
      this.dynamicGroup.add(pm);
    }

    // 5.5. Алтари Пепла (Испытание / Кузница / Кровь)
    if (room.altar) {
      const alt = room.altar;
      if (alt.kind === "blood") {
        const ap = this.to3D(CANVAS_W / 2, WALL_Y + 78, 0);
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat("#3d141c", { rough: 0.7 }),
          2.1,
          0.65,
          1.05,
          ap.x,
          0.33,
          ap.z,
        );
        const orb = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat("#ff2a5f", { emissive: "#ff2a5f", emissiveInt: 1.25 }),
          0.34,
          0.52,
          0.34,
          ap.x,
          1.28 + Math.sin(t * 2.5) * 0.12,
          ap.z,
          false,
        );
        orb.rotation.y = t * 1.4;
        const aLbl = this.getLabelSprite("АЛТАРЬ КРОВИ", "#ff4d6d", 2.8, 16);
        aLbl.position.set(ap.x, 2.38, ap.z);
        this.dynamicGroup.add(aLbl);
      } else if (alt.kind === "challenge") {
        const ap = this.to3D(alt.x, alt.y, 0);
        const isReady = alt.state === "ready";
        const isDone = alt.state === "done";
        const gemCol = isReady ? "#e85d1a" : "#e0244a";
        const gemEm = isReady ? "#a33208" : "#9c1230";
        this.addPart(
          this.dynamicGroup,
          this.geo.cyl,
          this.getMat("#2d1f26", { rough: 0.7 }),
          1.0,
          0.36,
          1.0,
          ap.x,
          0.18,
          ap.z,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat("#3d2a34", { rough: 0.6 }),
          0.72,
          isDone ? 0.55 : 1.55,
          0.72,
          ap.x,
          isDone ? 0.45 : 0.95,
          ap.z,
        );
        if (!isDone) {
          const gem = this.addPart(
            this.dynamicGroup,
            this.geo.octa,
            this.getMat(gemCol, {
              metal: 0.38,
              rough: 0.28,
              emissive: gemEm,
              emissiveInt: 0.32,
              flat: true,
            }),
            0.38,
            0.58,
            0.38,
            ap.x,
            2.2 + Math.sin(t * 3) * 0.12,
            ap.z,
            false,
          );
          gem.rotation.y = t * 2.1;
        }
        if (isReady) {
          const ringR = 56 * this.scale;
          const ring = this.addPart(
            this.dynamicGroup,
            this.geo.ringSmooth,
            this.getMat("#d9771c", {
              emissive: "#a33208",
              emissiveInt: 0.4,
              opacity: 0.58,
              side: THREE.DoubleSide,
              flat: true,
            }),
            ringR,
            ringR,
            1,
            ap.x,
            0.08,
            ap.z,
            false,
          );
          ring.rotation.x = -Math.PI / 2;
          if ((alt.holdTimer || 0) > 0.02) {
            const progR = Math.max(0.15, ringR * clamp(alt.holdTimer / 0.85, 0, 1));
            const pRing = this.addPart(
              this.dynamicGroup,
              this.geo.ringSmooth,
              this.getMat("#d99212", {
                emissive: "#996106",
                emissiveInt: 0.45,
                opacity: 0.84,
                side: THREE.DoubleSide,
                flat: true,
              }),
              progR,
              progR,
              1,
              ap.x,
              0.12,
              ap.z,
              false,
            );
            pRing.rotation.x = -Math.PI / 2;
          }
          const cLbl = this.getLabelSprite("АЛТАРЬ ИСПЫТАНИЯ", "#ffd166", 2.55, 16);
          cLbl.position.set(ap.x, 2.65, ap.z);
          this.dynamicGroup.add(cLbl);
        }
      } else if (alt.kind === "forge") {
        const ap = this.to3D(CANVAS_W / 2, WALL_Y + 86, 0);
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat("#3a3d45", { metal: 0.65, rough: 0.4 }),
          1.45,
          0.62,
          0.85,
          ap.x,
          0.31,
          ap.z,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.box,
          this.getMat("#4e535e", { metal: 0.72, rough: 0.3 }),
          1.75,
          0.22,
          0.95,
          ap.x,
          0.72,
          ap.z,
        );
        this.addPart(
          this.dynamicGroup,
          this.geo.cone,
          this.getMat("#ff7b00", { emissive: "#ff9f1c", emissiveInt: 1.4 }),
          0.42,
          0.65,
          0.42,
          ap.x,
          1.15 + Math.sin(t * 5) * 0.08,
          ap.z,
          false,
        );
        const fLbl = this.getLabelSprite(
          alt.state === "done" ? "КУЗНИЦА ПОГАСЛА" : "КУЗНИЦА ПЕПЛА",
          alt.state === "done" ? "#adb5bd" : "#ffd166",
          2.8,
          16,
        );
        fLbl.position.set(ap.x, 2.25, ap.z);
        this.dynamicGroup.add(fLbl);

        const forgeCrystalPalette = {
          fury: { col: "#e0244a", em: "#a81434" },
          wind: { col: "#22b862", em: "#127d40" },
          vessel: { col: "#1d94d8", em: "#106096" },
          greed: { col: "#d99212", em: "#996106" },
        };
        const forgeBaseMat = this.getMat("#2b2630", { metal: 0.42, rough: 0.68 });
        const forgeCoreMat = this.getMat("#19151e", { metal: 0.52, rough: 0.56 });

        for (const opt of alt.options || []) {
          const def = FORGE_BLESSINGS.find((b) => b.id === opt.id);
          if (!def) continue;
          const op = this.to3D(opt.x, opt.y, 0);
          const active = alt.state === "ready" && !opt.taken;
          const pal = forgeCrystalPalette[opt.id] || {
            col: def.color,
            em: def.color,
          };
          // Тёмный каменный постамент без пересвета, чтобы кристалл и его грани чётко читались
          this.addPart(
            this.dynamicGroup,
            this.geo.cyl,
            forgeBaseMat,
            0.94,
            0.16,
            0.94,
            op.x,
            0.08,
            op.z,
            false,
          );
          this.addPart(
            this.dynamicGroup,
            this.geo.cyl,
            forgeCoreMat,
            0.64,
            0.08,
            0.64,
            op.x,
            0.19,
            op.z,
            false,
          );
          if (active) {
            const rim = this.addPart(
              this.dynamicGroup,
              this.geo.ringSmooth,
              this.getMat(pal.col, {
                emissive: pal.em,
                emissiveInt: 0.4,
                opacity: 0.78,
                side: THREE.DoubleSide,
                flat: true,
              }),
              0.96,
              0.96,
              1,
              op.x,
              0.175,
              op.z,
              false,
            );
            rim.rotation.x = -Math.PI / 2;

            const crystal = this.addPart(
              this.dynamicGroup,
              this.geo.octa,
              this.getMat(pal.col, {
                metal: 0.38,
                rough: 0.28,
                emissive: pal.em,
                emissiveInt: 0.3,
                flat: true,
              }),
              0.38,
              0.58,
              0.38,
              op.x,
              1.08 + Math.sin(t * 2.5 + opt.x) * 0.12,
              op.z,
              false,
            );
            crystal.rotation.y = t * 1.6;
            const oLbl = this.getLabelSprite(def.short, def.color, 2.3);
            oLbl.position.set(op.x, 2.02, op.z);
            this.dynamicGroup.add(oLbl);
          }
        }
      }
    }

    // 6. Резной люк вниз с раздельной рамкой, без пересечений (без Z-fighting на телефонах) + рунические порталы
    if (room.trapdoor) {
      const tp = this.to3D(room.trapdoor.x, room.trapdoor.y, 0);
      const woodM = this.getMat("#6b4c35", { rough: 0.88 });
      const ironM = this.getMat("#3a3f4e", { metal: 0.65, rough: 0.42 });
      const holeM = this.getMat("#060409", { unlit: true });
      const outer = 1.96;
      const barW = 0.26;
      const inner = outer - barW * 2;
      // 4 непересекающиеся стороны железной рамы
      this.addPart(this.dynamicGroup, this.geo.box, ironM, outer, 0.14, barW, tp.x, 0.07, tp.z - (outer - barW) * 0.5, false);
      this.addPart(this.dynamicGroup, this.geo.box, ironM, outer, 0.14, barW, tp.x, 0.07, tp.z + (outer - barW) * 0.5, false);
      this.addPart(this.dynamicGroup, this.geo.box, ironM, barW, 0.14, inner, tp.x - (outer - barW) * 0.5, 0.07, tp.z, false);
      this.addPart(this.dynamicGroup, this.geo.box, ironM, barW, 0.14, inner, tp.x + (outer - barW) * 0.5, 0.07, tp.z, false);
      // Деревянные накладки поверх рамы (строго выше y=0.14)
      this.addPart(this.dynamicGroup, this.geo.box, woodM, outer - 0.08, 0.04, 0.14, tp.x, 0.16, tp.z - (outer - barW) * 0.5, false);
      this.addPart(this.dynamicGroup, this.geo.box, woodM, outer - 0.08, 0.04, 0.14, tp.x, 0.16, tp.z + (outer - barW) * 0.5, false);
      this.addPart(this.dynamicGroup, this.geo.box, woodM, 0.14, 0.04, inner - 0.02, tp.x - (outer - barW) * 0.5, 0.16, tp.z, false);
      this.addPart(this.dynamicGroup, this.geo.box, woodM, 0.14, 0.04, inner - 0.02, tp.x + (outer - barW) * 0.5, 0.16, tp.z, false);
      // Чёрный проём строго внутри рамы (без пересечений)
      this.addPart(this.dynamicGroup, this.geo.box, holeM, inner, 0.04, inner, tp.x, 0.02, tp.z, false);
      // Лестница: направляющие и перекладины строго между ними без наложения
      for (const lx of [-0.36, 0.36]) {
        this.addPart(this.dynamicGroup, this.geo.box, woodM, 0.09, 0.05, inner - 0.1, tp.x + lx, 0.085, tp.z, false);
      }
      for (let r = -0.4; r <= 0.41; r += 0.265) {
        this.addPart(this.dynamicGroup, this.geo.box, woodM, 0.62, 0.04, 0.08, tp.x, 0.085, tp.z + r, false);
      }
      const lbl = this.getLabelSprite("ЛЮК ВНИЗ", "#ffd166", 2.55);
      lbl.position.set(tp.x, 1.48, tp.z);
      this.dynamicGroup.add(lbl);
    }

    for (const pt of room.endingPortals) {
      const end = ENDINGS[pt.endingId] || ENDINGS.mother;
      const pp = this.to3D(pt.x, pt.y, 0);
      const pCol = end.portalColor;
      this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#2d2636", { rough: 0.88 }), 1.28, 0.18, 1.28, pp.x, 0.09, pp.z, false);
      this.addPart(
        this.dynamicGroup,
        this.geo.cyl,
        this.getMat(pCol, { emissive: pCol, emissiveInt: 1.05, opacity: 0.72 }),
        0.95,
        2.25,
        0.95,
        pp.x,
        1.15,
        pp.z,
        false,
      );
      const r1 = this.addPart(
        this.dynamicGroup,
        this.geo.torusThin,
        this.getMat(pCol, { emissive: pCol, emissiveInt: 1.4, opacity: 0.85 }),
        1.28,
        1.28,
        1.28,
        pp.x,
        0.35 + ((t * 0.4) % 1.6),
        pp.z,
        false,
      );
      r1.rotation.x = Math.PI / 2;
      const lbl = this.getLabelSprite(end.portalLabel, "#fff8e8", 2.8, 16);
      lbl.position.set(pp.x, 2.75, pp.z);
      this.dynamicGroup.add(lbl);
    }

    // 7. Энергетические снаряды героев (светящееся ядро + ореол + шлейф), снаряды врагов, бомбы, лучи
    for (const tr of game.tears) {
      const tp = this.to3D(tr.x, tr.y, 0);
      const rad = tr.r * this.scale;
      const trOwner = game.getPlayerBySlot(tr.ownerSlot) || p;
      const ownerBoltCol = getActorBoltColor(trOwner, game);
      const c = tr.isGhostTear
        ? "#bde0fe"
        : tr.color
          ? tr.color
          : tr.isSoulSpear
            ? "#90e0ef"
            : ownerBoltCol;
      const ang = Math.atan2(tr.vx || 0, tr.vy || 1);
      const ghostOp = tr.isGhostTear ? 0.55 : 1;

      if (tr.shape === "boulder") {
        const rockM = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat("#8d99ae", { emissive: "#e9c46a", emissiveInt: 0.45, rough: 0.72 }),
          rad * 1.35,
          rad * 1.15,
          rad * 1.35,
          tp.x,
          0.8,
          tp.z,
          false,
        );
        rockM.rotation.set(t * 7, ang, t * 5);
        const band = this.addPart(
          this.dynamicGroup,
          this.geo.torusThin,
          this.getMat("#ffd166", { unlit: true, opacity: 0.85 }),
          rad * 1.3,
          rad * 1.3,
          rad * 1.3,
          tp.x,
          0.8,
          tp.z,
          false,
        );
        band.rotation.x = Math.PI / 2;
      } else if (tr.shape === "lance") {
        const spear = this.addPart(
          this.dynamicGroup,
          this.geo.cone,
          this.getMat("#ff7b00", { emissive: "#ffe066", emissiveInt: 1.6, unlit: true }),
          rad * 1.5,
          rad * 4.4,
          rad * 1.5,
          tp.x,
          0.84,
          tp.z,
          false,
        );
        spear.rotation.order = "YXZ";
        spear.rotation.y = ang;
        spear.rotation.x = Math.PI / 2;
        const core = this.addPart(
          this.dynamicGroup,
          this.geo.cone,
          this.getMat("#fff3b0", { unlit: true }),
          rad * 0.75,
          rad * 3.1,
          rad * 0.75,
          tp.x,
          0.84,
          tp.z,
          false,
        );
        core.rotation.order = "YXZ";
        core.rotation.y = ang;
        core.rotation.x = Math.PI / 2;
      } else if (tr.shape === "shard") {
        const sh = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat(c, { unlit: true }),
          rad * 0.85,
          rad * 0.45,
          rad * 2.25,
          tp.x,
          0.82,
          tp.z,
          false,
        );
        sh.rotation.y = ang;
        sh.rotation.z = t * 12;
        this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#fff3b0", { unlit: true }), rad * 0.42, rad * 0.3, rad * 1.15, tp.x, 0.82, tp.z, false).rotation.y = ang;
      } else if (tr.shape === "thorn") {
        const th = this.addPart(
          this.dynamicGroup,
          this.geo.cone,
          this.getMat("#70e000", { emissive: "#38b000", emissiveInt: 1.4 }),
          rad * 1.35,
          rad * 3.5,
          rad * 1.35,
          tp.x,
          0.82,
          tp.z,
          false,
        );
        th.rotation.order = "YXZ";
        th.rotation.y = ang;
        th.rotation.x = Math.PI / 2;
        const stem = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#54351e", { rough: 0.8 }), rad * 0.35, rad * 1.5, rad * 0.35, tp.x, 0.82, tp.z, false);
        stem.rotation.order = "YXZ";
        stem.rotation.y = ang;
        stem.rotation.x = Math.PI / 2;
      } else if (tr.shape === "mirror") {
        const bld = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat("#c7f9e8", { emissive: "#34d399", emissiveInt: 1.5, unlit: true }),
          rad * 1.3,
          rad * 0.22,
          rad * 2.15,
          tp.x,
          0.84,
          tp.z,
          false,
        );
        bld.rotation.y = ang + t * 14;
        const glint = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#34d399", { unlit: true, opacity: 0.72 }), rad * 1.2, rad * 1.2, rad * 1.2, tp.x, 0.84, tp.z, false);
        glint.rotation.x = Math.PI / 2;
      } else if (tr.shape === "orb_bolt") {
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#38bdf8", { unlit: true, opacity: 0.45 }), rad * 1.55, rad * 1.55, rad * 1.55, tp.x, 0.86, tp.z, false);
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#e0f2fe", { unlit: true }), rad * 0.82, rad * 0.82, rad * 0.82, tp.x, 0.86, tp.z, false);
        const r1m = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#ffd166", { unlit: true }), rad * 1.45, rad * 1.45, rad * 1.45, tp.x, 0.86, tp.z, false);
        r1m.rotation.set(t * 10, t * 7, 0);
        const r2m = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#7dd3fc", { unlit: true }), rad * 1.35, rad * 1.35, rad * 1.35, tp.x, 0.86, tp.z, false);
        r2m.rotation.set(-t * 8, 0, t * 11);
      } else if (tr.shape === "star") {
        const st1 = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#f5c451", { unlit: true }), rad * 1.45, rad * 0.45, rad * 1.45, tp.x, 0.85, tp.z, false);
        st1.rotation.y = t * 9;
        const st2 = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#e0aaff", { unlit: true }), rad * 1.2, rad * 1.2, rad * 0.45, tp.x, 0.85, tp.z, false);
        st2.rotation.y = t * 9 + Math.PI / 4;
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#ffffff", { unlit: true }), rad * 0.48, rad * 0.48, rad * 0.48, tp.x, 0.85, tp.z, false);
      } else if (tr.shape === "scythe") {
        // Вращающаяся огромная алая коса-бумеранг
        const spin = t * 18;
        const shaft = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#c9b086", { rough: 0.55 }), rad * 0.16, rad * 2.4, rad * 0.16, tp.x, 0.84, tp.z, false);
        shaft.rotation.z = Math.PI / 2;
        shaft.rotation.y = spin;
        const bld = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#ff2a5f", { emissive: "#ff4d6d", emissiveInt: 1.8, unlit: true }), rad * 1.25, rad * 1.25, rad * 0.42, tp.x, 0.84, tp.z, false);
        bld.rotation.x = Math.PI / 2;
        bld.rotation.z = spin;
        const edge = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#ffd6e0", { unlit: true }), rad * 1.9, rad * 0.14, rad * 0.55, tp.x + Math.cos(spin) * rad * 0.55, 0.85, tp.z - Math.sin(spin) * rad * 0.55, false);
        edge.rotation.y = spin + 0.65;
      } else if (tr.shape === "bat") {
        // Объёмная 3D-летучая мышь с машущими треугольными крыльями
        const flap = Math.sin(t * 28 + tp.x * 2) * 0.58;
        const bCol = tr.color || "#ff4d6d";
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#2b0a14", { emissive: bCol, emissiveInt: 0.7 }), rad * 0.65, rad * 0.48, rad * 0.95, tp.x, 0.92, tp.z, false).rotation.y = ang;
        for (const s of [-1, 1]) {
          const w = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat(bCol, { emissive: "#ff2a5f", emissiveInt: 1.2, unlit: true }), rad * 1.35, rad * 0.12, rad * 0.72, tp.x + Math.cos(ang) * s * rad * 0.9, 0.95 + Math.abs(flap) * 0.08, tp.z - Math.sin(ang) * s * rad * 0.9, false);
          w.rotation.y = ang;
          w.rotation.z = s * flap;
        }
      } else {
        const outer = this.addPart(
          this.dynamicGroup,
          tr.isSoulSpear ? this.geo.octa : this.geo.sphere,
          this.getMat(c, {
            unlit: true,
            opacity: tr.isGhostTear ? 0.35 : 0.42,
          }),
          rad * 1.42,
          rad * 1.25,
          rad * (tr.isSoulSpear ? 2.4 : 1.9),
          tp.x,
          0.82,
          tp.z,
          false,
        );
        outer.rotation.y = ang;

        const body = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat(c, {
            unlit: true,
            opacity: ghostOp,
          }),
          rad * 0.92,
          rad * 0.92,
          rad * (tr.isSoulSpear ? 1.85 : 1.42),
          tp.x,
          0.82,
          tp.z,
          false,
        );
        body.rotation.y = ang;
        body.rotation.z = t * 9;

        if (!tr.isGhostTear) {
          this.addPart(
            this.dynamicGroup,
            this.geo.sphere,
            this.getMat("#ffffff", { unlit: true }),
            rad * 0.46,
            rad * 0.46,
            rad * 0.62,
            tp.x,
            0.82,
            tp.z,
            false,
          );
          if (game.tears.length <= 36) {
            const vLen = Math.hypot(tr.vx || 0, tr.vy || 0) || 1;
            const tailX = tp.x - ((tr.vx || 0) / vLen) * rad * 1.55;
            const tailZ = tp.z - ((tr.vy || 0) / vLen) * rad * 1.55;
            this.addPart(
              this.dynamicGroup,
              this.geo.sphere,
              this.getMat(c, { unlit: true, opacity: 0.5 }),
              rad * 0.52,
              rad * 0.52,
              rad * 0.52,
              tailX,
              0.82,
              tailZ,
              false,
            );
          }
        }
      }
    }

    for (const s of game.enemyShots) {
      const sp = this.to3D(s.x, s.y, 0);
      const rad = s.r * this.scale;
      const geo =
        s.shape === "octa"
          ? this.geo.octa
          : s.shape === "box"
            ? this.geo.box
            : this.geo.sphere;
      const m = this.addPart(
        this.dynamicGroup,
        geo,
        this.getMat(s.color, { unlit: true }),
        rad * (s.shape === "box" ? 1.45 : 1),
        rad * (s.shape === "box" ? 0.85 : 1),
        rad * (s.shape === "octa" ? 1.45 : s.shape === "box" ? 1.45 : 1),
        sp.x,
        s.overRocks ? 1.58 : 0.82,
        sp.z,
        false,
      );
      if (s.shape === "box" || s.shape === "octa") {
        m.rotation.y = t * 6 + (s.x + s.y) * 0.05;
      }
    }

    for (const b of game.bombs) {
      const bp = this.to3D(b.x, b.y, 0);
      const pulse = Math.sin(b.fuse * 24) > 0;
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        this.getMat(pulse ? "#ff4d6d" : "#2b2d42", {
          emissive: pulse ? "#ff4d6d" : null,
        }),
        0.42,
        0.42,
        0.42,
        bp.x,
        0.42,
        bp.z,
      );
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        this.getMat("#ffd166", {
          emissive: "#ff595e",
          emissiveInt: 1.5,
        }),
        0.12,
        0.12,
        0.12,
        bp.x + 0.12,
        0.9,
        bp.z,
        false,
      );
    }

    this._clipArenaActive = true;
    for (const b of game.beams) {
      const pts = b.points;
      if (!pts || pts.length < 2) continue;

      const fade = clamp(b.life / (b.maxLife * 0.35), 0, 1);
      const pulse = 1 + Math.sin(t * 28) * 0.14;
      const baseR = b.width * 0.36 * this.scale * fade * pulse;

      const bOwner = game.getPlayerBySlot(b.ownerSlot) || p;
      const bPal = getActorBeamPalette(bOwner, b.style, game);
      const outerCol = bPal.outer;
      const midCol = bPal.mid;
      const coreCol = bPal.core;

      const outerMat = this.getMat(midCol, {
        unlit: true,
        opacity: 0.3,
      });
      const midMat = this.getMat(midCol, {
        unlit: true,
        opacity: 0.85,
      });
      const coreMat = this.getMat(coreCol, {
        unlit: true,
      });

      for (let k = 0; k < pts.length - 1; k++) {
        const a = this.to3D(pts[k].x, pts[k].y, 0);
        const c2 = this.to3D(pts[k + 1].x, pts[k + 1].y, 0);
        const len = Math.hypot(c2.x - a.x, c2.z - a.z);
        if (len < 0.01) continue;

        const mx = (a.x + c2.x) / 2;
        const mz = (a.z + c2.z) / 2;
        const rotY = -Math.atan2(c2.z - a.z, c2.x - a.x);

        const layers = [
          [outerMat, baseR * 1.48],
          [midMat, baseR],
          [coreMat, baseR * 0.42],
        ];
        for (const [mat, rad] of layers) {
          const seg = this.addPart(
            this.dynamicGroup,
            this.geo.cyl,
            mat,
            rad,
            len,
            rad,
            mx,
            0.82,
            mz,
            false,
          );
          seg.rotation.z = Math.PI / 2;
          seg.rotation.y = rotY;
        }
      }

      const start3 = this.to3D(pts[0].x, pts[0].y, 0);
      const end3 = this.to3D(
        pts[pts.length - 1].x,
        pts[pts.length - 1].y,
        0,
      );
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        midMat,
        baseR * 1.3,
        baseR * 1.3,
        baseR * 1.3,
        start3.x,
        0.82,
        start3.z,
        false,
      );
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        coreMat,
        baseR * 0.65,
        baseR * 0.65,
        baseR * 0.65,
        start3.x,
        0.82,
        start3.z,
        false,
      );
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        outerMat,
        baseR * 1.75,
        baseR * 1.75,
        baseR * 1.75,
        end3.x,
        0.82,
        end3.z,
        false,
      );
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        coreMat,
        baseR * 0.75,
        baseR * 0.75,
        baseR * 0.75,
        end3.x,
        0.82,
        end3.z,
        false,
      );
      const endRing = this.addPart(
        this.dynamicGroup,
        this.geo.ring,
        midMat,
        baseR * 2.1,
        baseR * 2.1,
        1,
        end3.x,
        0.2,
        end3.z,
        false,
      );
      endRing.rotation.x = -Math.PI / 2;
    }

    for (const sw of game.shockwaves) {
      const sp = this.to3D(sw.x, sw.y, 0);
      const rad = Math.max(0.1, sw.r * this.scale);
      const ring = this.addPart(
        this.dynamicGroup,
        this.geo.ring,
        this.getMat(sw.color, {
          unlit: true,
          opacity: clamp(sw.life / sw.maxLife, 0, 1),
          side: THREE.DoubleSide,
          maskPits: true,
        }),
        rad,
        rad,
        1,
        sp.x,
        0.15,
        sp.z,
        false,
      );
      ring.rotation.x = -Math.PI / 2;
    }

    // 7.15. Уникальные 3D-модели и эффекты способностей героев
    if (game.abilityVfx && game.abilityVfx.length > 0) {
      this.renderAbilityVfx(game.abilityVfx, t, false);
    }
    this._clipArenaActive = false;

    // 7.2. Телеграфируемые зоны, лазеры и гравитационные воронки боссов
    this._clipArenaActive = true;
    for (const hz of game.hazards || []) {
      if (hz.kind === "zone") {
        const hp = this.to3D(hz.x, hz.y, 0);
        const rad = Math.max(0.2, (hz.r || 48) * this.scale);
        const isWarn = (hz.timer || 0) > 0;
        if (isWarn) {
          const prog = clamp(1 - hz.timer / Math.max(0.05, hz.maxTimer || 0.8), 0.1, 1);
          const outer = this.addPart(
            this.dynamicGroup,
            this.geo.ring,
            this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.85, side: THREE.DoubleSide, maskPits: true }),
            rad,
            rad,
            1,
            hp.x,
            0.12,
            hp.z,
            false,
          );
          outer.rotation.x = -Math.PI / 2;
          this.addPart(
            this.dynamicGroup,
            this.geo.cyl,
            this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.25, maskPits: true }),
            rad * prog,
            0.04,
            rad * prog,
            hp.x,
            0.06,
            hp.z,
            false,
          );
        } else {
          const op = hz.puddle
            ? clamp((hz.active || 0.2) / Math.max(0.4, hz.maxActive || 2.5), 0.25, 0.72)
            : clamp((hz.active || 0.1) / Math.max(0.15, hz.maxActive || 0.35), 0.2, 0.9);
          this.addPart(
            this.dynamicGroup,
            this.geo.cylSmooth,
            this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: op, maskPits: true }),
            rad,
            hz.puddle ? 0.036 : 0.45,
            rad,
            hp.x,
            hz.puddle ? 0.068 : 0.24,
            hp.z,
            false,
          );
        }
      } else if (hz.kind === "beam") {
        const isWarn = (hz.timer || 0) > 0;
        const lenPx = hz.len || 640;
        const x2 = hz.x + Math.cos(hz.angle) * lenPx;
        const y2 = hz.y + Math.sin(hz.angle) * lenPx;
        const a3 = this.to3D(hz.x, hz.y, 0);
        const b3 = this.to3D(x2, y2, 0);
        const len3 = Math.hypot(b3.x - a3.x, b3.z - a3.z);
        if (len3 > 0.05) {
          const mx = (a3.x + b3.x) / 2;
          const mz = (a3.z + b3.z) / 2;
          const rotY = -Math.atan2(b3.z - a3.z, b3.x - a3.x);
          if (isWarn) {
            const line = this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.48 }),
              0.08,
              len3,
              0.08,
              mx,
              0.28,
              mz,
              false,
            );
            line.rotation.z = Math.PI / 2;
            line.rotation.y = rotY;
          } else {
            const rad = Math.max(0.16, (hz.w || 22) * 0.42 * this.scale);
            const outer = this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              this.getMat(hz.color || "#ff4d6d", { unlit: true, opacity: 0.78 }),
              rad,
              len3,
              rad,
              mx,
              0.82,
              mz,
              false,
            );
            outer.rotation.z = Math.PI / 2;
            outer.rotation.y = rotY;
            const core = this.addPart(
              this.dynamicGroup,
              this.geo.cyl,
              this.getMat("#ffffff", { unlit: true, opacity: 0.95 }),
              rad * 0.42,
              len3,
              rad * 0.42,
              mx,
              0.82,
              mz,
              false,
            );
            core.rotation.z = Math.PI / 2;
            core.rotation.y = rotY;
          }
        }
      } else if (hz.kind === "pull") {
        const pp = this.to3D(hz.x, hz.y, 0);
        const maxR = Math.max(0.5, (hz.r || 190) * this.scale);
        const frac = (t * 1.4) % 1;
        const rNow = (hz.force || 0) >= 0 ? maxR * (1 - frac * 0.78) : maxR * (0.22 + frac * 0.78);
        const ring = this.addPart(
          this.dynamicGroup,
          this.geo.ring,
          this.getMat(hz.color || "#c77dff", { unlit: true, opacity: 0.65, side: THREE.DoubleSide, maskPits: true }),
          rNow,
          rNow,
          1,
          pp.x,
          0.14,
          pp.z,
          false,
        );
        ring.rotation.x = -Math.PI / 2;
        const core = this.addPart(
          this.dynamicGroup,
          this.geo.octa,
          this.getMat(hz.color || "#c77dff", { unlit: true, opacity: 0.85 }),
          0.32,
          0.32,
          0.32,
          pp.x,
          0.55,
          pp.z,
          false,
        );
        core.rotation.y = t * 5;
      }
    }

    // 7.5. 3D-молнии (Maelstrom и Finger of Death)
    for (const arc of game.lightningArcs || []) {
      const pA = this.to3D(arc.x1, arc.y1, 0);
      const pB = this.to3D(arc.x2, arc.y2, 0);
      const dx = pB.x - pA.x;
      const dz = pB.z - pA.z;
      const totalLen = Math.hypot(dx, dz);
      if (totalLen < 0.05) continue;

      const fade = clamp(arc.life / 0.28, 0, 1);
      const baseR =
        Math.max(0.045, (arc.width || 3) * 0.022) * (0.5 + 0.5 * fade);
      const outerOp =
        Math.round(clamp(fade * 0.55, 0.1, 0.6) * 10) / 10;
      const coreOp = Math.round(clamp(fade * 0.95, 0.2, 1) * 10) / 10;

      const outerMat = this.getMat(arc.color || "#4cc9f0", {
        unlit: true,
        opacity: outerOp,
      });
      const coreMat = this.getMat("#ffffff", {
        unlit: true,
        opacity: coreOp,
      });

      const segs = clamp(Math.round(totalLen / 0.85), 4, 14);
      const px = -dz / totalLen;
      const pz = dx / totalLen;
      const jitter = Math.min(0.45, 0.14 + (arc.width || 3) * 0.03);

      const pts = [];
      for (let k = 0; k <= segs; k++) {
        const frac = k / segs;
        const off =
          k === 0 || k === segs ? 0 : randRange(-jitter, jitter);
        pts.push({
          x: pA.x + dx * frac + px * off,
          z: pA.z + dz * frac + pz * off,
        });
      }

      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.01) continue;

        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        const rotY = -Math.atan2(b.z - a.z, b.x - a.x);

        for (const [mat, rad] of [
          [outerMat, baseR * 2.1],
          [coreMat, baseR * 0.72],
        ]) {
          const seg = this.addPart(
            this.dynamicGroup,
            this.geo.cyl,
            mat,
            rad,
            len,
            rad,
            mx,
            0.92,
            mz,
            false,
          );
          seg.rotation.z = Math.PI / 2;
          seg.rotation.y = rotY;
        }
      }

      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        outerMat,
        baseR * 3.1,
        baseR * 3.1,
        baseR * 3.1,
        pB.x,
        0.92,
        pB.z,
        false,
      );
      this.addPart(
        this.dynamicGroup,
        this.geo.sphere,
        coreMat,
        baseR * 1.4,
        baseR * 1.4,
        baseR * 1.4,
        pB.x,
        0.92,
        pB.z,
        false,
      );
    }

    // 8. 3D-частицы с высотой, дугой полёта и отскоком от пола
    this._clipArenaActive = false;
    for (const pt of game.particles) {
      const pp = this.to3D(pt.x, pt.y, 0);
      const lifeFrac = clamp(pt.life / Math.max(0.05, pt.maxLife), 0, 1);
      const rad = pt.r * this.scale * (0.45 + 0.65 * lifeFrac);
      const py = 0.16 + Math.max(0, pt.z !== undefined ? pt.z * this.scale : 0.4);
      const mesh = this.addPart(
        this.dynamicGroup,
        this.geo.box,
        this.getMat(pt.color, {
          unlit: true,
          opacity: clamp(lifeFrac * 1.15, 0.1, 1),
        }),
        rad,
        rad,
        rad,
        pp.x,
        py,
        pp.z,
        false,
      );
      mesh.rotation.y = lifeFrac * 5.2;
      mesh.rotation.x = lifeFrac * 3.4;
    }

    // Лёгкое живое мерцание пламени настенных факелов
    for (let ti = 0; ti < this.torchFlames.length; ti++) {
      const fl = this.torchFlames[ti];
      const flick = 0.88 + Math.sin(t * 3.4 + ti * 1.7) * 0.16;
      fl.scale.set(0.32 * (0.94 + flick * 0.08), 0.44 * flick, 0.32 * (0.94 + flick * 0.08));
    }

    this._usedGroups = Math.max(this._usedGroups, this._groupPoolIdx);
    this._usedMeshes = Math.max(this._usedMeshes, this._meshPoolIdx);
    this._usedSprites = Math.max(this._usedSprites, this._spritePoolIdx);
    this._usePool = false;
    this.updateWallCutout(game);

    const biomePalette = [
      { tint: "#ffca8a", shadow: "#1b1014", fog: "#7d5c50", fogDeep: "#362321" }, // Подвал
      { tint: "#a8cde8", shadow: "#0f1520", fog: "#54738f", fogDeep: "#213140" }, // Пещеры
      { tint: "#a7ddb6", shadow: "#0e1a14", fog: "#51785d", fogDeep: "#203328" }, // Катакомбы
      { tint: "#d0a8f5", shadow: "#1a1024", fog: "#74528c", fogDeep: "#2d1d3b" }, // Глубины
      { tint: "#9cecf8", shadow: "#0a1726", fog: "#5892ad", fogDeep: "#1e3a4d" }, // Ледяной Чертог
      { tint: "#ff9b5e", shadow: "#220c0c", fog: "#8c4a35", fogDeep: "#3d1a13" }, // Багровое Горнило
      { tint: "#c29eff", shadow: "#160d26", fog: "#664d94", fogDeep: "#281c42" }, // Собор Теней
      { tint: "#d99cff", shadow: "#14081c", fog: "#783f7d", fogDeep: "#2b1430" }, // Бездна
    ];
    const bCfg = biomePalette[game.floorIndex % biomePalette.length];
    const tintHex = game.inFinalArena
      ? (ENDINGS[game.finalEndingId]?.portalColor || bCfg.tint)
      : bCfg.tint;
    const fogCol = game.inFinalArena ? tintHex : bCfg.fog;
    const fogDens = game.floorModId === "abyss_fog" ? 1.28 : 1.0;
    const nowSec = performance.now() * 0.001;
    this.updateAbyssFog(nowSec, fogCol, bCfg.fogDeep, fogDens);

    if (gameSettings.gfxPostFx && this.rt && this.postMat && this.postScene && this.postCamera) {
      const u = this.postMat.uniforms;
      u.uTime.value = nowSec;

      // Проецируем героя в экранные UV-координаты WebGL для динамического света факела
      const pv = this._tmpVec3.set(cam3.x, 0.8, cam3.z).project(this.camera);
      u.uPlayerUv.value.set(
        clamp(pv.x * 0.5 + 0.5, 0.05, 0.95),
        clamp(pv.y * 0.5 + 0.5, 0.05, 0.95),
      );

      u.uBiomeTint.value.set(tintHex);
      u.uShadowTint.value.set(bCfg.shadow);

      const me = game.getLocalPlayer ? game.getLocalPlayer() : p;
      const totHp = me.isGhost ? 99 : (me.hp || 0) + (me.soulHearts || 0);
      // Красная индикация включается только на 1 HP (1 сердце или полсердца: totHp <= 2)
      u.uLowHp.value =
        game.endAnimKind === "death"
          ? 0.85
          : game.endAnimKind === "victory"
            ? 0.0
            : totHp <= 1
              ? 1.0
              : totHp <= 2
                ? 0.6
                : 0.0;
      u.uHitPulse.value = shakeOn
        ? clamp((game.shakeMag * sEnv) / 14, 0, 0.75)
        : 0.0;

      this.renderer.setRenderTarget(this.rt);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  // Живая 3D-комната подземелья на фоне главного меню с выбранным героем
  syncMenuRoom() {
    const sig = "menu_diorama_v2";
    if (this.lastRoomSig === sig) return;
    this.lastRoomSig = sig;

    this.clearGroup(this.roomGroup);
    this.torchFlames = [];
    this.updatePitMask(null);

    const innerW = (CANVAS_W - WALL_X * 2) * this.scale;
    const innerH = (CANVAS_H - WALL_Y * 2) * this.scale;
    const floorMat = this.getFloorMat("#463a3e", "#3c3136", "treasure", 0);
    const wallMat = this.getWallMat("#3c2f33", "#1d1619");
    const capMat = this.getCapMat("#1d1619", "#3c2f33");
    const rockMat = this.getRockMat("#4a3f42");

    // Пол каменного зала
    const floor = new THREE.Mesh(this.geo.box, floorMat);
    floor.scale.set(innerW, 0.4, innerH);
    floor.position.set(0, -0.2, 0);
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    // Стены с карнизами
    const wallH = 3.0;
    const wallT = 1.4;
    const capH = 0.16;
    const walls = [
      [0, wallH / 2, -innerH / 2 - wallT / 2, innerW + wallT * 2, wallH, wallT, innerW + wallT * 2 + 0.12, wallT + 0.12],
      [0, wallH / 2, innerH / 2 + wallT / 2, innerW + wallT * 2, wallH, wallT, innerW + wallT * 2 + 0.12, wallT + 0.12],
      [-innerW / 2 - wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14],
      [innerW / 2 + wallT / 2, wallH / 2, 0, wallT, wallH, innerH, wallT + 0.12, innerH - 0.14],
    ];
    for (const [wx, wy, wz, sx, sy, sz, csx, csz] of walls) {
      this.addTiledBox(this.roomGroup, wallMat, sx, sy, sz, wx, wy, wz, 3.8, 1.9, true, true);
      this.addTiledBox(this.roomGroup, capMat, csx, capH, csz, wx, wallH + capH / 2, wz, 2.6, 2.6, false, true);
    }

    // Арка закрытого входа в подземелье на задней стене
    const gateFrameMat = this.getDoorFrameMat("#5a4236");
    const gateVoidMat = this.getMat("#09070b", { rough: 1.0, flat: true });
    const gateBarMat = this.getMat("#7b8596", { metal: 0.72, rough: 0.36 });
    const gz = -innerH / 2 + 0.08;
    this.addTiledBox(this.roomGroup, gateFrameMat, 2.9, 2.55, 0.55, 0, 1.28, gz, 1.4, 1.4, true, true);
    this.addPart(this.roomGroup, this.geo.box, gateVoidMat, 2.1, 2.15, 0.35, 0, 1.08, gz + 0.14, false);
    for (let bx = -0.82; bx <= 0.84; bx += 0.41) {
      this.addPart(this.roomGroup, this.geo.cyl, gateBarMat, 0.055, 2.12, 0.055, bx, 1.08, gz + 0.32, false);
    }
    this.addPart(this.roomGroup, this.geo.box, gateBarMat, 2.1, 0.09, 0.08, 0, 1.48, gz + 0.32, false);

    // Центральный каменный подиум под героем (36 граней + радиальная 512px текстура без растяжений)
    const daisMats = this.getDaisMaterials();
    const daisOuter = new THREE.Mesh(this.geo.cylSmooth, daisMats.outer);
    daisOuter.scale.set(2.38, 0.18, 2.38);
    daisOuter.position.set(0, 0.09, -0.3);
    daisOuter.receiveShadow = true;
    this.roomGroup.add(daisOuter);

    const daisInner = new THREE.Mesh(this.geo.cylSmooth, daisMats.inner);
    daisInner.scale.set(1.76, 0.28, 1.76);
    daisInner.position.set(0, 0.14, -0.3);
    daisInner.receiveShadow = true;
    this.roomGroup.add(daisInner);

    const rimMat = this.getMat("#d9a84e", {
      hero: true,
      emissive: "#9a6318",
      emissiveInt: 0.35,
      metal: 0.68,
      rough: 0.34,
    });
    const rim = new THREE.Mesh(this.geo.ringSmooth, rimMat);
    rim.scale.set(1.73, 1.73, 1);
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(0, 0.286, -0.3);
    this.roomGroup.add(rim);

    // Четыре колонны с горящими факелами по бокам зала
    const ironMat = this.getMat("#2c2f3c", { metal: 0.72, rough: 0.42 });
    const flameMat = this.getMat("#ff9f1c", {
      emissive: "#ff6b00",
      emissiveInt: 1.55,
      rough: 0.2,
    });
    const pillars = [
      [-5.6, -4.2],
      [5.6, -4.2],
      [-7.8, 1.6],
      [7.8, 1.6],
    ];
    for (const [px, pz] of pillars) {
      this.addTiledBox(this.roomGroup, rockMat, 1.15, 2.4, 1.15, px, 1.2, pz, 1.5, 1.5, true, true);
      this.addTiledBox(this.roomGroup, capMat, 1.32, 0.22, 1.32, px, 2.45, pz, 1.5, 1.5, false, true);
      this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.36, 0.26, 0.36, px, 2.66, pz, false);
      const fl = this.addPart(this.roomGroup, this.geo.cone, flameMat, 0.44, 0.68, 0.44, px, 3.04, pz, false);
      this.torchFlames.push(fl);
    }

    // Настенные факелы рядом с воротами
    for (const tx of [-2.4, 2.4]) {
      const tz = -innerH / 2 + 0.18;
      this.addPart(this.roomGroup, this.geo.box, ironMat, 0.16, 0.24, 0.12, tx, 1.62, tz, false);
      this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.08, 0.56, 0.08, tx, 1.7, tz, false);
      this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.18, 0.12, 0.18, tx, 1.96, tz, false);
      const fl = this.addPart(this.roomGroup, this.geo.cone, flameMat, 0.32, 0.48, 0.32, tx, 2.22, tz, false);
      this.torchFlames.push(fl);
    }

    // Детали из игры по краям зала (пороховые бочки с проработанной крышкой, обручами и фитилём)
    const barrelMat = this.getBarrelMat(false);
    const fuseMat = this.getMat("#cbb28a", { hero: true, rough: 0.92 });
    const sparkMat = this.getMat("#ffae33", {
      hero: true,
      emissive: "#ff6b00",
      emissiveInt: 1.5,
      rough: 0.25,
    });
    const sideProps = [
      [-6.6, -2.5],
      [6.8, -2.1],
    ];
    for (const [bx, bz] of sideProps) {
      this.addPart(this.roomGroup, this.geo.cylBarrel, barrelMat, 0.48, 0.96, 0.48, bx, 0.48, bz, true);
      this.addPart(this.roomGroup, this.geo.cylBarrel, ironMat, 0.505, 0.085, 0.505, bx, 0.22, bz, false);
      this.addPart(this.roomGroup, this.geo.cylBarrel, ironMat, 0.505, 0.085, 0.505, bx, 0.74, bz, false);
      // Пробка и фитиль сверху крышки
      this.addPart(this.roomGroup, this.geo.cyl, ironMat, 0.1, 0.07, 0.1, bx, 0.985, bz, false);
      const fuse = this.addPart(this.roomGroup, this.geo.cyl, fuseMat, 0.028, 0.18, 0.028, bx + 0.02, 1.07, bz, false);
      fuse.rotation.z = -0.35;
      this.addPart(this.roomGroup, this.geo.octa, sparkMat, 0.075, 0.09, 0.075, bx + 0.06, 1.15, bz, false);
    }
    this.addTiledBox(this.roomGroup, rockMat, 1.35, 0.95, 1.25, -8.8, 0.48, -3.4, 1.2, 1.2, true, true);
    this.addTiledBox(this.roomGroup, rockMat, 1.25, 0.85, 1.35, 8.7, 0.43, -3.6, 1.2, 1.2, true, true);
  }

  triggerMenuAbilityPreview(charId, abId) {
    if (!charId || !abId || !ABILITIES_DB[abId]) return;
    const durMap = {
      time_snare: 1.25,
      gravity_well: 1.2,
      comet_rain: 1.15,
      acid_flask: 1.1,
      iron_toll: 1.05,
      bell_aegis: 1.1,
      root_carapace: 1.1,
      kiln_overdrive: 1.1,
      eclipse_nova: 1.1,
      refraction: 1.15,
      glacier_lance: 1.15,
      blizzard_ward: 1.3,
      permafrost_fall: 1.25,
      crimson_scythe: 0.95,
      sanguine_call: 1.15,
      bat_swarm: 1.1,
      seismic_slam: 1.1,
      rune_bastion: 1.3,
      titan_shell: 1.05,
      void_rift: 1.25,
      null_step: 1.1,
      oblivion_ray: 1.2,
    };
    const maxT = durMap[abId] || 0.95;
    this.menuAbilityPreview = {
      charId,
      abId,
      timer: maxT,
      maxTimer: maxT,
    };
    if (sfx && typeof sfx.ability === "function") {
      sfx.ability(abId, 0.78, true);
    }
  }

  renderAbilityVfx(vfxList, t, isMenuSpace = false) {
    if (!vfxList || !vfxList.length) return;
    const pos3 = (x, y) =>
      isMenuSpace
        ? { x: x, z: y - 0.3 }
        : this.to3D(x, y, 0);
    const scR = (r) => (isMenuSpace ? r : r * this.scale);
    const yBase = isMenuSpace ? 0.28 : 0;
    const inPit = (wx, wz, pad = 0.04) => !isMenuSpace && this.isWorldInPit(wx, wz, pad);
    const fPit = !isMenuSpace;
    const getFlatRingGeo = (r3, thickness = 0.14) => {
      const inner = clamp(1 - thickness / Math.max(0.22, r3), 0.65, 0.985);
      const key = Math.round(inner * 500);
      let rg = this.thinRingGeoCache.get(key);
      if (!rg) {
        rg = new THREE.RingGeometry(key / 500, 1, 64);
        this.thinRingGeoCache.set(key, rg);
      }
      return rg;
    };
    const addFloorRing = (r3, thickness, mat, wx, wy, wz) => {
      if (!r3 || r3 <= 0.05) return null;
      const m = this.addPart(
        this.dynamicGroup,
        getFlatRingGeo(r3, thickness),
        mat,
        r3,
        r3,
        1,
        wx,
        wy,
        wz,
        false,
      );
      m.rotation.x = -Math.PI / 2;
      return m;
    };

    for (const v of vfxList) {
      if (!v || v.life <= 0) continue;
      const maxL = Math.max(0.08, v.maxLife || 0.7);
      const prog = clamp(1 - v.life / maxL, 0, 1);
      const fade = clamp(v.life / Math.min(0.28, maxL * 0.45), 0, 1);
      const p1 = pos3(v.x, v.y);
      const p0 = v.sx !== undefined ? pos3(v.sx, v.sy) : p1;
      const rad = Math.max(0.55, scR(v.r || 95));

      if (v.kind === "acid_flask") {
        const flyCut = 0.28;
        if (prog < flyCut) {
          const k = prog / flyCut;
          const fx = p0.x + (p1.x - p0.x) * k;
          const fz = p0.z + (p1.z - p0.z) * k;
          const fy = yBase + 0.75 + Math.sin(k * Math.PI) * 2.4;
          const fl = this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#70e000", { emissive: "#80ed99", emissiveInt: 1.4 }), 0.28, 0.34, 0.28, fx, fy, fz, false);
          fl.rotation.x = k * 8;
          this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#e6b84c", { metal: 0.7, rough: 0.3 }), 0.09, 0.2, 0.09, fx, fy + 0.22, fz, false);
        } else {
          const k = (prog - flyCut) / (1 - flyCut);
          const poolR = rad * (0.35 + Math.min(1, k * 2.4) * 0.65);
          this.addPart(this.dynamicGroup, this.geo.cylSmooth, this.getMat("#38b000", { emissive: "#70e000", emissiveInt: 1.1, opacity: 0.54 * fade, maskPits: fPit }), poolR, 0.036, poolR, p1.x, yBase + 0.068, p1.z, false);
          addFloorRing(poolR, 0.15, this.getMat("#ccff33", { unlit: true, opacity: 0.82 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.09, p1.z);
          for (let b = 0; b < 5; b++) {
            const ba = b * 1.256 + k * 2.4;
            const br = poolR * (0.28 + (b % 3) * 0.24);
            const bx = p1.x + Math.cos(ba) * br;
            const bz = p1.z + Math.sin(ba) * br;
            if (inPit(bx, bz, 0.06)) continue;
            const bp = (k * 2.2 + b * 0.23) % 1;
            this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#ccff33", { unlit: true, opacity: (1 - bp) * fade }), 0.14 * (1 - bp * 0.5), 0.14 * (1 - bp * 0.5), 0.14 * (1 - bp * 0.5), bx, yBase + 0.14 + bp * 0.9, bz, false);
          }
        }
      } else if (v.kind === "mercury_dash") {
        const mMat = this.getMat("#cbd5e1", { emissive: "#80ed99", emissiveInt: 1.0, opacity: 0.65 * fade, metal: 0.85, rough: 0.2 });
        this.addPart(this.dynamicGroup, this.geo.cyl, mMat, 0.34, 1.05 * fade, 0.34, p0.x, yBase + 0.55 * fade, p0.z, false);
        this.addPart(this.dynamicGroup, this.geo.sphere, mMat, 0.28, 0.28, 0.28, p0.x, yBase + 1.12 * fade, p0.z, false);
        for (let k = 1; k <= 5; k++) {
          const u = k / 5;
          const tx = p0.x + (p1.x - p0.x) * u;
          const tz = p0.z + (p1.z - p0.z) * u;
          const sz = (0.18 + u * 0.14) * fade;
          this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#a8dadc", { unlit: true, opacity: 0.65 * fade }), sz, sz * 0.7, sz, tx, yBase + 0.45 + Math.sin(u * Math.PI) * 0.35, tz, false);
        }
        addFloorRing(0.5 + prog * 1.4, 0.14, this.getMat("#80ed99", { unlit: true, opacity: 0.8 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.088, p1.z);
      } else if (v.kind === "philosopher_transmute") {
        const gMat = this.getMat("#ffd166", { unlit: true, opacity: 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit });
        const rCur = rad * (0.45 + prog * 0.55);
        addFloorRing(rCur, 0.16, gMat, p1.x, yBase + 0.085, p1.z);
        addFloorRing(rCur * 0.66, 0.12, this.getMat("#fff3b0", { unlit: true, opacity: 0.7 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.092, p1.z);
        for (let k = 0; k < 3; k++) {
          const a = (Math.PI * 2 * k) / 3 + prog * 2.2;
          const bar = this.addPart(this.dynamicGroup, this.geo.box, gMat, rCur * 1.12, 0.05, 0.08, p1.x + Math.cos(a) * rCur * 0.33, yBase + 0.14, p1.z + Math.sin(a) * rCur * 0.33, false);
          bar.rotation.y = -a + Math.PI / 2;
        }
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + prog * 4;
          const cr = rCur * 0.55;
          const coin = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.4, opacity: fade }), 0.16, 0.05, 0.16, p1.x + Math.cos(a) * cr, yBase + 0.35 + prog * 1.55 + (k % 2) * 0.25, p1.z + Math.sin(a) * cr, false);
          coin.rotation.x = Math.PI / 2;
          coin.rotation.z = t * 10 + k;
        }
      } else if (v.kind === "bell_aegis") {
        const drop = (1 - clamp(prog * 2.5, 0, 1)) * 1.6;
        const domeMat = this.getMat("#e9c46a", { emissive: "#ffd166", emissiveInt: 0.9, opacity: 0.3 * fade });
        this.addPart(this.dynamicGroup, this.geo.cone, domeMat, 2.7, 2.2, 2.7, p1.x, yBase + 1.15 + drop, p1.z, false);
        const rim = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.4, opacity: 0.9 * fade }), 1.38, 1.38, 1.38, p1.x, yBase + 0.14 + drop * 0.5, p1.z, false);
        rim.rotation.x = Math.PI / 2;
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * k) / 2 + prog * 1.4;
          this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#fff3b0", { unlit: true, opacity: fade }), 0.13, 0.22, 0.13, p1.x + Math.cos(a) * 1.35, yBase + 0.8 + Math.sin(t * 7 + k) * 0.2, p1.z + Math.sin(a) * 1.35, false);
        }
      } else if (v.kind === "iron_toll") {
        const swing = Math.sin(prog * Math.PI * 4) * 0.32 * fade;
        const bellY = yBase + 2.55 - Math.sin(clamp(prog * 2.2, 0, 1) * Math.PI * 0.5) * 0.35;
        const bMat = this.getMat("#b58656", { emissive: "#f4a261", emissiveInt: 1.0, opacity: 0.92 * fade, metal: 0.72, rough: 0.26 });
        const bell = this.addPart(this.dynamicGroup, this.geo.cone, bMat, 1.85, 1.45, 1.85, p1.x, bellY, p1.z, false);
        bell.rotation.z = swing;
        const bRim = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.5, opacity: fade }), 0.96, 0.96, 0.96, p1.x, bellY - 0.66, p1.z, false);
        bRim.rotation.x = Math.PI / 2;
        bRim.rotation.y = swing;
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#fff3b0", { unlit: true, opacity: fade }), 0.22, 0.22, 0.22, p1.x + Math.sin(swing) * 0.45, bellY - 0.8, p1.z, false);
        for (let ri = 0; ri < 3; ri++) {
          const rp = clamp((prog - ri * 0.14) / 0.72, 0, 1);
          if (rp <= 0 || rp >= 1) continue;
          addFloorRing(0.5 + rp * rad, 0.16, this.getMat("#f4a261", { unlit: true, opacity: (1 - rp) * 0.9, side: THREE.DoubleSide, maskPits: fPit && ri === 0 }), p1.x, yBase + 0.09 + ri * 0.14, p1.z);
        }
      } else if (v.kind === "bastion_oath") {
        const ang = v.angle || 0;
        const d = 0.85 + prog * 1.1;
        const sx = p1.x + Math.cos(ang) * d;
        const sz = p1.z + Math.sin(ang) * d;
        const sh = this.addPart(this.dynamicGroup, this.geo.box, this.getMat("#e9c46a", { emissive: "#ffd166", emissiveInt: 1.35, opacity: 0.75 * fade }), 0.14, 1.15 * (0.7 + prog * 0.4), 1.45 * (0.7 + prog * 0.4), sx, yBase + 0.72, sz, false);
        sh.rotation.y = -ang;
        addFloorRing(0.6 + prog * 1.4, 0.14, this.getMat("#ffd166", { unlit: true, opacity: 0.75 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.088, p1.z);
      } else if (v.kind === "time_snare") {
        const dialR = rad * (0.35 + Math.min(1, prog * 2.4) * 0.65);
        const goldM = this.getMat("#e6b84c", { emissive: "#ffd166", emissiveInt: 1.0, opacity: 0.85 * fade });
        const cyanM = this.getMat("#72efdd", { unlit: true, opacity: 0.88 * fade });
        const goldFloorM = this.getMat("#ffd166", { unlit: true, opacity: 0.88 * fade, side: THREE.DoubleSide, maskPits: fPit });
        const cyanFloorM = this.getMat("#72efdd", { unlit: true, opacity: 0.82 * fade, side: THREE.DoubleSide, maskPits: fPit });
        addFloorRing(dialR, 0.16, goldFloorM, p1.x, yBase + 0.085, p1.z);
        addFloorRing(dialR * 0.76, 0.12, cyanFloorM, p1.x, yBase + 0.095, p1.z);
        for (let k = 0; k < 12; k++) {
          const a = (Math.PI * 2 * k) / 12;
          const tk = this.addPart(this.dynamicGroup, this.geo.box, k % 3 === 0 ? cyanFloorM : goldFloorM, 0.08, 0.05, k % 3 === 0 ? 0.34 : 0.18, p1.x + Math.cos(a) * dialR * 0.88, yBase + 0.15, p1.z + Math.sin(a) * dialR * 0.88, false);
          tk.rotation.y = -a + Math.PI / 2;
        }
        const h1 = this.addPart(this.dynamicGroup, this.geo.box, cyanFloorM, dialR * 0.75, 0.06, 0.1, p1.x, yBase + 0.19, p1.z, false);
        h1.rotation.y = -prog * Math.PI * 2.5;
        const h2 = this.addPart(this.dynamicGroup, this.geo.box, goldFloorM, dialR * 0.48, 0.06, 0.12, p1.x, yBase + 0.21, p1.z, false);
        h2.rotation.y = prog * Math.PI * 1.2;
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * k) / 2 + prog * 1.6;
          const cr = this.addPart(this.dynamicGroup, this.geo.octa, cyanM, 0.16, 0.36, 0.16, p1.x + Math.cos(a) * dialR * 0.65, yBase + 0.65 + Math.sin(t * 5 + k) * 0.22, p1.z + Math.sin(a) * dialR * 0.65, false);
          cr.rotation.y = t * 5;
        }
      } else if (v.kind === "pendulum_ray") {
        const ang = v.angle || 0;
        const px = p1.x + Math.cos(ang) * 1.0;
        const pz = p1.z + Math.sin(ang) * 1.0;
        const gate = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#ffd166", { emissive: "#ff9f1c", emissiveInt: 1.5, opacity: fade }), 0.75, 0.75, 0.75, px, yBase + 0.85, pz, false);
        gate.rotation.y = -ang + Math.PI / 2;
        if (isMenuSpace) {
          const bLen = 4.2 * (0.4 + Math.sin(prog * Math.PI) * 0.6);
          const bm = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#f5c451", { unlit: true, opacity: 0.78 * fade }), 0.22 * fade, bLen, 0.22 * fade, px + Math.cos(ang) * (bLen * 0.5), yBase + 0.85, pz + Math.sin(ang) * (bLen * 0.5), false);
          bm.rotation.z = Math.PI / 2;
          bm.rotation.y = -ang;
          const core = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#dff9ff", { unlit: true, opacity: fade }), 0.09 * fade, bLen, 0.09 * fade, px + Math.cos(ang) * (bLen * 0.5), yBase + 0.85, pz + Math.sin(ang) * (bLen * 0.5), false);
          core.rotation.z = Math.PI / 2;
          core.rotation.y = -ang;
        }
      } else if (v.kind === "clock_rewind") {
        const cMat = this.getMat("#90e0ef", { unlit: true, opacity: 0.85 * fade });
        const gMat = this.getMat("#ffd166", { unlit: true, opacity: 0.85 * fade });
        const cFloorM = this.getMat("#90e0ef", { unlit: true, opacity: 0.85 * fade, maskPits: fPit });
        for (const pt of [p0, p1]) {
          const r1 = this.addPart(this.dynamicGroup, this.geo.torusThin, cFloorM, 0.95 * (1 - prog * 0.35), 0.95 * (1 - prog * 0.35), 0.95, pt.x, yBase + 0.18, pt.z, false);
          r1.rotation.x = Math.PI / 2;
          const r2 = this.addPart(this.dynamicGroup, this.geo.torusThin, gMat, 0.65, 0.65, 0.65, pt.x, yBase + 0.45 + prog * 0.8, pt.z, false);
          r2.rotation.x = Math.PI / 2;
        }
        for (let k = 1; k <= 4; k++) {
          const u = k / 5;
          const tr = this.addPart(this.dynamicGroup, this.geo.torusThin, cMat, 0.42 * fade, 0.42 * fade, 0.42, p0.x + (p1.x - p0.x) * u, yBase + 0.65, p0.z + (p1.z - p0.z) * u, false);
          tr.rotation.y = -Math.atan2(p1.z - p0.z, p1.x - p0.x) + Math.PI / 2;
        }
      } else if (v.kind === "molten_lance") {
        const ang = v.angle || 0;
        const mx = p1.x + Math.cos(ang) * 0.95;
        const mz = p1.z + Math.sin(ang) * 0.95;
        const r1 = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#ff7b00", { unlit: true, opacity: 0.9 * fade }), 0.45 + prog * 0.7, 0.45 + prog * 0.7, 0.45, mx, yBase + 0.85, mz, false);
        r1.rotation.y = -ang + Math.PI / 2;
        if (isMenuSpace) {
          for (const off of [-0.22, 0, 0.22]) {
            const a = ang + off;
            const dist = 0.8 + prog * 3.8;
            const sp = this.addPart(this.dynamicGroup, this.geo.cone, this.getMat("#ff7b00", { unlit: true, opacity: fade }), 0.34, 1.35, 0.34, p1.x + Math.cos(a) * dist, yBase + 0.85, p1.z + Math.sin(a) * dist, false);
            sp.rotation.order = "YXZ";
            sp.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
            sp.rotation.x = Math.PI / 2;
          }
        }
      } else if (v.kind === "cinder_ring") {
        const fMat = this.getMat("#ff595e", { emissive: "#ff9f1c", emissiveInt: 1.6, opacity: 0.82 * fade });
        const coreMat = this.getMat("#ffe066", { unlit: true, opacity: fade });
        const ringR = rad * (0.28 + prog * 0.72);
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI * 2 * k) / 8 + prog * 0.8;
          const fx = p1.x + Math.cos(a) * ringR;
          const fz = p1.z + Math.sin(a) * ringR;
          if (inPit(fx, fz, 0.04)) continue;
          const h = 0.45 + Math.sin(prog * Math.PI) * 1.45;
          this.addPart(this.dynamicGroup, this.geo.cone, fMat, 0.42, h, 0.42, fx, yBase + h * 0.5, fz, false);
          this.addPart(this.dynamicGroup, this.geo.octa, coreMat, 0.15, 0.26, 0.15, fx, yBase + h * 0.85, fz, false);
        }
      } else if (v.kind === "kiln_overdrive") {
        const pH = 2.8 * Math.sin(prog * Math.PI) + 0.4;
        const pR = 0.75 + prog * 0.95;
        this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#ff7b00", { unlit: true, opacity: 0.32 * fade }), pR, pH, pR, p1.x, yBase + pH * 0.5, p1.z, false);
        this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#ffe066", { unlit: true, opacity: 0.48 * fade }), pR * 0.46, pH * 1.1, pR * 0.46, p1.x, yBase + pH * 0.52, p1.z, false);
        addFloorRing(rad * prog + 0.5, 0.16, this.getMat("#ffb703", { unlit: true, opacity: fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.09, p1.z);
      } else if (v.kind === "briar_volley") {
        const ang = v.angle || 0;
        const vMat = this.getMat("#70e000", { emissive: "#38b000", emissiveInt: 1.4, opacity: fade });
        for (let k = -2; k <= 2; k++) {
          const a = ang + k * 0.18;
          const d = 0.75 + prog * (isMenuSpace ? 3.5 : 1.5);
          const th = this.addPart(this.dynamicGroup, this.geo.cone, vMat, 0.26, 0.95, 0.26, p1.x + Math.cos(a) * d, yBase + 0.72, p1.z + Math.sin(a) * d, false);
          th.rotation.order = "YXZ";
          th.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
          th.rotation.x = Math.PI / 2;
        }
      } else if (v.kind === "spore_bloom") {
        const grow = Math.min(1, prog * 2.6);
        const stemH = 0.85 * grow;
        if (!inPit(p1.x, p1.z, 0.05)) {
          this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#54351e", { rough: 0.85, opacity: fade }), 0.22 * grow, stemH, 0.22 * grow, p1.x, yBase + stemH * 0.5, p1.z, false);
          const capR = (0.75 + prog * 0.45) * grow;
          this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#38b000", { emissive: "#70e000", emissiveInt: 1.25, opacity: 0.85 * fade }), capR, capR * 0.52, capR, p1.x, yBase + stemH + 0.12, p1.z, false);
        }
        const cloudR = rad * (0.3 + prog * 0.7);
        addFloorRing(cloudR, 0.16, this.getMat("#b5e48c", { unlit: true, opacity: 0.8 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.09, p1.z);
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + prog * 2.2;
          this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#d9ed92", { unlit: true, opacity: fade }), 0.16 * fade, 0.16 * fade, 0.16 * fade, p1.x + Math.cos(a) * cloudR * 0.65, yBase + 0.55 + prog * 1.35 + (k % 2) * 0.25, p1.z + Math.sin(a) * cloudR * 0.65, false);
        }
      } else if (v.kind === "root_carapace") {
        const barkM = this.getMat("#54351e", { rough: 0.86, opacity: fade });
        const leafM = this.getMat("#52b788", { emissive: "#80ed99", emissiveInt: 1.35, opacity: fade });
        const emerge = Math.sin(clamp(prog * 1.4, 0, 1) * Math.PI * 0.5);
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + 0.25;
          const rx = p1.x + Math.cos(a) * 1.25;
          const rz = p1.z + Math.sin(a) * 1.25;
          if (inPit(rx, rz, 0.04)) continue;
          const hR = 1.65 * emerge;
          const rt = this.addPart(this.dynamicGroup, this.geo.cone, barkM, 0.34, hR, 0.34, rx, yBase + hR * 0.46, rz, false);
          rt.rotation.z = Math.cos(a) * 0.36;
          rt.rotation.x = -Math.sin(a) * 0.36;
          this.addPart(this.dynamicGroup, this.geo.octa, leafM, 0.16, 0.24, 0.12, p1.x + Math.cos(a) * 1.05, yBase + hR * 0.92, p1.z + Math.sin(a) * 1.05, false);
        }
        addFloorRing(1.3, 0.14, this.getMat("#80ed99", { unlit: true, opacity: 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.09, p1.z);
      } else if (v.kind === "prism_blink") {
        const pMat = this.getMat("#34d399", { emissive: "#6ee7b7", emissiveInt: 1.5, opacity: 0.72 * fade });
        for (const pt of [p0, p1]) {
          const dia = this.addPart(this.dynamicGroup, this.geo.octa, pMat, 0.65 * fade, 1.45 * fade, 0.22, pt.x, yBase + 0.9, pt.z, false);
          dia.rotation.y = t * 6;
        }
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        const len = Math.hypot(dx, dz);
        if (len > 0.15) {
          const beam = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#a7f3d0", { unlit: true, opacity: 0.75 * fade }), 0.14 * fade, len, 0.14 * fade, (p0.x + p1.x) / 2, yBase + 0.85, (p0.z + p1.z) / 2, false);
          beam.rotation.z = Math.PI / 2;
          beam.rotation.y = -Math.atan2(dz, dx);
        }
      } else if (v.kind === "shard_fan") {
        const ang = v.angle || 0;
        const mMat = this.getMat("#a7f3d0", { emissive: "#34d399", emissiveInt: 1.6, opacity: fade });
        for (let k = -3; k <= 3; k++) {
          const a = ang + k * 0.18;
          const d = 0.85 + prog * (isMenuSpace ? 3.8 : 1.7);
          const bld = this.addPart(this.dynamicGroup, this.geo.octa, mMat, 0.34, 0.08, 0.62, p1.x + Math.cos(a) * d, yBase + 0.82, p1.z + Math.sin(a) * d, false);
          bld.rotation.y = -a + Math.PI / 2;
        }
      } else if (v.kind === "refraction") {
        const dMat = this.getMat("#6ee7b7", { emissive: "#34d399", emissiveInt: 1.3, opacity: 0.52 * fade });
        const spread = 0.85 + Math.sin(prog * Math.PI) * 1.15;
        for (let k = 0; k < 3; k++) {
          const a = (Math.PI * 2 * k) / 3 + prog * 3.8;
          const cx = p1.x + Math.cos(a) * spread;
          const cz = p1.z + Math.sin(a) * spread;
          const body = this.addPart(this.dynamicGroup, this.geo.octa, dMat, 0.36, 0.82, 0.36, cx, yBase + 0.72, cz, false);
          body.rotation.y = -a;
          const rr = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#a7f3d0", { unlit: true, opacity: 0.7 * fade, maskPits: fPit }), 0.5, 0.5, 0.5, cx, yBase + 0.14, cz, false);
          rr.rotation.x = Math.PI / 2;
        }
      } else if (v.kind === "arc_pylon") {
        const rise = Math.min(1, prog * 3.2);
        const pH = 1.95 * rise;
        this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#9c5d2a", { metal: 0.78, rough: 0.28, opacity: fade }), 0.2, pH, 0.2, p1.x, yBase + pH * 0.5, p1.z, false);
        for (let ri = 0; ri < 3; ri++) {
          const coil = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#e6b84c", { metal: 0.8, rough: 0.24, opacity: fade }), 0.34 - ri * 0.04, 0.34 - ri * 0.04, 0.34, p1.x, yBase + (0.55 + ri * 0.42) * rise, p1.z, false);
          coil.rotation.x = Math.PI / 2;
        }
        const orb = this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#38bdf8", { emissive: "#e0f2fe", emissiveInt: 2.0, opacity: fade }), 0.34 * (0.8 + Math.sin(t * 22) * 0.2), 0.34, 0.34, p1.x, yBase + pH + 0.22, p1.z, false);
        orb.rotation.y = t * 14;
        const halo = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#bae6fd", { unlit: true, opacity: 0.85 * fade }), 0.7 + prog * 1.3, 0.7 + prog * 1.3, 0.7, p1.x, yBase + pH + 0.22, p1.z, false);
        halo.rotation.set(t * 9, t * 7, 0);
      } else if (v.kind === "magnetic_pulse") {
        const cMat = this.getMat("#38bdf8", { emissive: "#60a5fa", emissiveInt: 1.6, opacity: 0.85 * fade });
        const core = this.addPart(this.dynamicGroup, this.geo.octa, cMat, 0.36, 0.65, 0.36, p1.x, yBase + 0.88, p1.z, false);
        core.rotation.y = t * 10;
        const coilRing = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#f5c451", { metal: 0.8, rough: 0.24, opacity: fade }), 0.56, 0.56, 0.56, p1.x, yBase + 0.88, p1.z, false);
        coilRing.rotation.x = Math.PI / 2 + 0.4;
        coilRing.rotation.z = t * 8;
        for (let ri = 0; ri < 3; ri++) {
          const rp = (prog * 1.6 + ri * 0.33) % 1;
          const rIn = rad * (1 - rp * 0.82);
          addFloorRing(rIn, 0.14, this.getMat("#60a5fa", { unlit: true, opacity: (1 - rp) * 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit && ri === 0 }), p1.x, yBase + 0.09 + ri * 0.2, p1.z);
        }
      } else if (v.kind === "overcharge_coil") {
        const ring = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#7dd3fc", { unlit: true, opacity: 0.85 * fade }), 0.6 + prog * 1.9, 0.6 + prog * 1.9, 0.6, p1.x, yBase + 0.75, p1.z, false);
        ring.rotation.x = Math.PI / 2;
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + prog * 4;
          const rr = 0.7 + prog * (isMenuSpace ? 2.6 : 1.5);
          this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#38bdf8", { unlit: true, opacity: fade }), 0.2 * fade, 0.2 * fade, 0.2 * fade, p1.x + Math.cos(a) * rr, yBase + 0.82, p1.z + Math.sin(a) * rr, false);
        }
      } else if (v.kind === "gravity_well") {
        const coreR = 0.55 * Math.sin(clamp(prog * 1.35, 0, 1) * Math.PI * 0.5) * fade + 0.18;
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#0c0416", { rough: 0.15 }), coreR, coreR, coreR, p1.x, yBase + 0.82, p1.z, false);
        const acc = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#c77dff", { emissive: "#e0aaff", emissiveInt: 1.8, opacity: 0.9 * fade }), coreR * 2.1, coreR * 2.1, coreR * 1.4, p1.x, yBase + 0.82, p1.z, false);
        acc.rotation.x = Math.PI / 2 + 0.36;
        acc.rotation.z = t * 11;
        for (let ri = 0; ri < 3; ri++) {
          const rp = (prog * 1.5 + ri * 0.33) % 1;
          const pullR = rad * (1 - rp * 0.82);
          addFloorRing(pullR, 0.15, this.getMat("#9d4edd", { unlit: true, opacity: (1 - rp) * 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit && rp < 0.28 }), p1.x, yBase + 0.09 + rp * 0.65, p1.z);
        }
      } else if (v.kind === "comet_rain") {
        const hitCut = 0.42;
        if (prog < hitCut) {
          const k = prog / hitCut;
          const cy = yBase + 8.5 * (1 - k) + 0.35;
          const cx = p1.x + 2.4 * (1 - k);
          const cz = p1.z - 1.6 * (1 - k);
          this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#f5c451", { unlit: true }), 0.38, 0.38, 0.38, cx, cy, cz, false);
          const tail = this.addPart(this.dynamicGroup, this.geo.cone, this.getMat("#e0aaff", { unlit: true, opacity: 0.72 }), 0.65, 2.5, 0.65, cx + 0.48, cy + 1.15, cz - 0.32, false);
          tail.rotation.z = -0.34;
          tail.rotation.x = -0.22;
          addFloorRing(rad * (0.4 + k * 0.6), 0.13, this.getMat("#f5c451", { unlit: true, opacity: 0.75, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.088, p1.z);
        } else {
          const k = (prog - hitCut) / (1 - hitCut);
          const bR = rad * (0.3 + k * 0.75);
          addFloorRing(bR, 0.16, this.getMat("#f5c451", { unlit: true, opacity: (1 - k) * 0.95, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.092, p1.z);
          const star = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#ffe066", { unlit: true, opacity: (1 - k) }), 0.65 * (1 - k) + 0.1, 1.45 * (1 - k) + 0.1, 0.65 * (1 - k) + 0.1, p1.x, yBase + 0.75, p1.z, false);
          star.rotation.y = k * 6;
        }
      } else if (v.kind === "eclipse_nova") {
        const discH = yBase + 1.55 + Math.sin(prog * Math.PI) * 0.55;
        this.addPart(this.dynamicGroup, this.geo.sphere, this.getMat("#120624", { rough: 0.2 }), 0.68 * fade + 0.15, 0.68 * fade + 0.15, 0.68 * fade + 0.15, p1.x, discH, p1.z, false);
        const cor = this.addPart(this.dynamicGroup, this.geo.torus, this.getMat("#f5c451", { emissive: "#e0aaff", emissiveInt: 1.9, opacity: fade }), 0.92 * fade + 0.2, 0.92 * fade + 0.2, 0.92, p1.x, discH, p1.z, false);
        cor.rotation.x = Math.PI / 2;
        cor.rotation.y = Math.sin(t * 4) * 0.35;
        addFloorRing(0.6 + prog * rad, 0.16, this.getMat("#e0aaff", { unlit: true, opacity: 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.09, p1.z);
        if (isMenuSpace) {
          for (let k = 0; k < 8; k++) {
            const a = (Math.PI * 2 * k) / 8 + prog * 1.4;
            const sr = 0.75 + prog * 2.8;
            const st = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#f5c451", { unlit: true, opacity: fade }), 0.2, 0.2, 0.2, p1.x + Math.cos(a) * sr, yBase + 0.85, p1.z + Math.sin(a) * sr, false);
            st.rotation.y = t * 9;
          }
        }
      } else if (v.kind === "glacier_lance") {
        // 9.1 ВЬЮГА — Ледяной хребет: последовательно вырастающая гряда ледяных шипов-сталагмитов
        const a = v.angle || 0;
        const cnt = v.count || 6;
        const totalLen = isMenuSpace ? 3.4 : Math.max(2.6, scR(v.r || 320));
        const iceM = this.getMat("#4cc9f0", { emissive: "#72efdd", emissiveInt: 1.35, opacity: 0.92 * fade });
        const tipM = this.getMat("#e0fbfc", { unlit: true, opacity: fade });
        const trailLen = totalLen * clamp(prog * 1.8, 0.08, 1);
        const frost = this.addPart(this.dynamicGroup, this.geo.box, this.getMat("#90e0ef", { unlit: true, opacity: 0.45 * fade, maskPits: fPit }), trailLen, 0.05, 0.46, p1.x + Math.cos(a) * (0.45 + trailLen * 0.5), yBase + 0.05, p1.z + Math.sin(a) * (0.45 + trailLen * 0.5), false);
        frost.rotation.y = -a;
        for (let k = 0; k < cnt; k++) {
          const appear = clamp((prog - k * 0.075) * 4.5, 0, 1);
          if (appear <= 0.02) continue;
          const d = 0.55 + (k / Math.max(1, cnt - 1)) * (totalLen - 0.55);
          const sx = p1.x + Math.cos(a) * d;
          const sz = p1.z + Math.sin(a) * d;
          if (inPit(sx, sz, 0.04)) continue;
          const h = (0.72 + (k / Math.max(1, cnt - 1)) * 0.95) * appear * fade;
          const w = (0.28 + (k === cnt - 1 ? 0.14 : 0)) * appear;
          const sp = this.addPart(this.dynamicGroup, this.geo.cone, k === cnt - 1 ? tipM : iceM, w, h, w, sx, yBase + h * 0.48, sz, false);
          sp.rotation.z = -Math.cos(a) * 0.22;
          sp.rotation.x = Math.sin(a) * 0.22;
          if (k % 2 === 1) {
            const side = k % 4 === 1 ? 1 : -1;
            const px = sx - Math.sin(a) * side * 0.28;
            const pz = sz + Math.cos(a) * side * 0.28;
            if (!inPit(px, pz, 0.03)) {
              this.addPart(this.dynamicGroup, this.geo.cone, tipM, w * 0.65, h * 0.58, w * 0.65, px, yBase + h * 0.28, pz, false);
            }
          }
        }
      } else if (v.kind === "blizzard_ward") {
        // 9.2 ВЬЮГА — Вихрь Бурана: снежный торнадо из 3 наклонных лент и 6 орбитальных ледяных кристаллов
        const bR = isMenuSpace ? 1.85 : rad;
        const swirlMat = this.getMat("#72efdd", { unlit: true, opacity: 0.72 * fade });
        const snowMat = this.getMat("#e0fbfc", { unlit: true, opacity: 0.85 * fade });
        for (let ri = 0; ri < 3; ri++) {
          const ringR = bR * (0.58 + ri * 0.2);
          const band = this.addPart(this.dynamicGroup, this.geo.torusThin, ri === 1 ? snowMat : swirlMat, ringR, ringR, ringR, p1.x, yBase + 0.22 + ri * 0.42 + Math.sin(t * 6 + ri) * 0.08, p1.z, false);
          band.rotation.x = Math.PI / 2 + (ri - 1) * 0.24;
          band.rotation.z = t * (8 + ri * 3) * (ri % 2 === 0 ? 1 : -1);
        }
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + t * 5.2;
          const cr = bR * (0.68 + (k % 2) * 0.22);
          const shard = this.addPart(this.dynamicGroup, this.geo.octa, k % 2 === 0 ? snowMat : this.getMat("#4cc9f0", { unlit: true, opacity: fade }), 0.16, 0.36, 0.16, p1.x + Math.cos(a) * cr, yBase + 0.45 + ((k % 3) * 0.32) + Math.sin(t * 7 + k) * 0.14, p1.z + Math.sin(a) * cr, false);
          shard.rotation.y = -a;
          shard.rotation.z = 0.35;
        }
      } else if (v.kind === "permafrost_fall") {
        // 9.3 ВЬЮГА — Ледяная тюрьма: 6 наклонных ледяных колонн, смыкающихся клеткой вокруг цели
        const cageR = isMenuSpace ? 1.22 : Math.max(0.85, rad * 0.85);
        const emerge = clamp(prog * 4.5, 0.1, 1);
        const colMat = this.getMat("#90e0ef", { emissive: "#4cc9f0", emissiveInt: 1.3, opacity: 0.9 * fade });
        const rimMat = this.getMat("#caf0f8", { unlit: true, opacity: 0.88 * fade });
        addFloorRing(cageR, 0.13, this.getMat("#caf0f8", { unlit: true, opacity: 0.88 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.088, p1.z);
        const topRing = this.addPart(this.dynamicGroup, this.geo.torusThin, rimMat, cageR * 0.42, cageR * 0.42, cageR * 0.42, p1.x, yBase + 1.55 * emerge, p1.z, false);
        topRing.rotation.x = Math.PI / 2;
        topRing.rotation.z = t * 5;
        let placedCols = 0;
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + 0.25;
          const cx = p1.x + Math.cos(a) * cageR * 0.82;
          const cz = p1.z + Math.sin(a) * cageR * 0.82;
          if (inPit(cx, cz, 0.04)) continue;
          placedCols++;
          const h = 1.85 * emerge * fade;
          const col = this.addPart(this.dynamicGroup, this.geo.cone, k % 2 === 0 ? colMat : rimMat, 0.24, h, 0.24, cx, yBase + h * 0.46, cz, false);
          col.rotation.z = Math.cos(a) * 0.34;
          col.rotation.x = -Math.sin(a) * 0.34;
        }
        if (placedCols === 0) {
          const airCage = this.addPart(this.dynamicGroup, this.geo.octa, colMat, cageR * 0.65, 1.15 * emerge, cageR * 0.65, p1.x, yBase + 1.15, p1.z, false);
          airCage.rotation.y = t * 2.5;
        }
      } else if (v.kind === "crimson_scythe") {
        // 10.1 САНГВИН — Жатва Косы: широкий алый дуговой серп с кровавым шлейфом вокруг героя
        const a0 = v.angle || 0;
        const sweepR = isMenuSpace ? 1.9 : rad;
        const span = (v.lvl || 1) >= 3 ? Math.PI * 2 : (v.lvl || 1) === 2 ? Math.PI * 1.65 : Math.PI * 1.2;
        const curA = a0 - span * 0.5 + prog * span;
        const slashMat = this.getMat("#ff2a5f", { emissive: "#ff4d6d", emissiveInt: 1.9, opacity: 0.88 * fade });
        const edgeMat = this.getMat("#ffd6e0", { unlit: true, opacity: fade });
        for (let k = 0; k < 5; k++) {
          const ta = curA - k * 0.2;
          const segOp = (1 - k * 0.18) * fade;
          const seg = this.addPart(this.dynamicGroup, this.geo.box, this.getMat(k === 0 ? "#ffd6e0" : "#ff2a5f", { unlit: true, opacity: segOp }), sweepR * 0.62, 0.06, 0.36 - k * 0.05, p1.x + Math.cos(ta) * sweepR * 0.68, yBase + 0.72, p1.z + Math.sin(ta) * sweepR * 0.68, false);
          seg.rotation.y = -ta + 0.28;
        }
        const handle = this.addPart(this.dynamicGroup, this.geo.cyl, this.getMat("#c9b086", { rough: 0.5, opacity: fade }), 0.08, sweepR * 0.9, 0.08, p1.x + Math.cos(curA) * sweepR * 0.45, yBase + 0.72, p1.z + Math.sin(curA) * sweepR * 0.45, false);
        handle.rotation.z = Math.PI / 2;
        handle.rotation.y = -curA;
        const tip = this.addPart(this.dynamicGroup, this.geo.octa, edgeMat, 0.26, 0.09, 0.72, p1.x + Math.cos(curA + 0.22) * sweepR * 0.9, yBase + 0.74, p1.z + Math.sin(curA + 0.22) * sweepR * 0.9, false);
        tip.rotation.y = -(curA + 0.22);
        const arcRing = this.addPart(this.dynamicGroup, this.geo.torusThin, slashMat, sweepR * 0.92, sweepR * 0.92, sweepR * 0.92, p1.x, yBase + 0.7, p1.z, false);
        arcRing.rotation.x = Math.PI / 2;
      } else if (v.kind === "sanguine_call") {
        // 10.2 САНГВИН — Кровавые узы: живые алые цепи-лучи от героя к целям с бегущими каплями крови
        const tetherMat = this.getMat("#ff2a5f", { unlit: true, opacity: 0.88 * fade });
        const dropMat = this.getMat("#ffccd5", { unlit: true, opacity: fade });
        const pts =
          Array.isArray(v.pts) && v.pts.length > 0
            ? v.pts.map((pt) => pos3(pt.x, pt.y))
            : [0, 1, 2, 3].map((k) => {
                const a = (Math.PI * 2 * k) / 4 + 0.4;
                const rr = isMenuSpace ? 2.15 : rad * 0.7;
                return { x: p1.x + Math.cos(a) * rr, z: p1.z + Math.sin(a) * rr };
              });
        for (let ti = 0; ti < pts.length; ti++) {
          const tp = pts[ti];
          const dx = tp.x - p1.x;
          const dz = tp.z - p1.z;
          const len = Math.hypot(dx, dz);
          if (len < 0.12) continue;
          const ang = Math.atan2(dz, dx);
          const beam = this.addPart(this.dynamicGroup, this.geo.cyl, tetherMat, 0.08 * fade + 0.02, len, 0.08 * fade + 0.02, (p1.x + tp.x) * 0.5, yBase + 0.72, (p1.z + tp.z) * 0.5, false);
          beam.rotation.z = Math.PI / 2;
          beam.rotation.y = -ang;
          // Бегущие капли крови от цели обратно к герою
          for (let b = 0; b < 2; b++) {
            const u = clamp(1 - ((prog * 2.2 + b * 0.5 + ti * 0.13) % 1), 0, 1);
            const bx = p1.x + dx * u;
            const bz = p1.z + dz * u;
            const dr = this.addPart(this.dynamicGroup, this.geo.octa, b === 0 ? dropMat : tetherMat, 0.15, 0.22, 0.15, bx, yBase + 0.78 + Math.sin(u * Math.PI) * 0.22, bz, false);
            dr.rotation.y = t * 9;
          }
          const tMark = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#ff2a5f", { unlit: true, opacity: 0.88 * fade, maskPits: fPit }), 0.42 * fade + 0.12, 0.42 * fade + 0.12, 0.42, tp.x, yBase + 0.18, tp.z, false);
          tMark.rotation.x = Math.PI / 2;
        }
      } else if (v.kind === "bat_swarm") {
        // 10.3 САНГВИН — Кровавый рой: стая 3D-летучих мышей с машущими треугольными крыльями
        const batCount = isMenuSpace ? 7 : 6;
        const bMat = this.getMat("#ff4d6d", { emissive: "#ff2a5f", emissiveInt: 1.4, opacity: fade });
        const bodyMat = this.getMat("#2b0a14", { rough: 0.4, opacity: fade });
        for (let k = 0; k < batCount; k++) {
          const a = (Math.PI * 2 * k) / batCount + prog * 3.8;
          const rr = 0.55 + prog * (isMenuSpace ? 2.15 : 1.9);
          const bx = p1.x + Math.cos(a) * rr;
          const bz = p1.z + Math.sin(a) * rr;
          const by = yBase + 0.62 + prog * 0.95 + Math.sin(t * 14 + k * 1.4) * 0.22;
          const flap = Math.sin(t * 26 + k * 1.7) * 0.62;
          this.addPart(this.dynamicGroup, this.geo.sphere, bodyMat, 0.14, 0.1, 0.2, bx, by, bz, false).rotation.y = -a;
          for (const s of [-1, 1]) {
            const wing = this.addPart(this.dynamicGroup, this.geo.octa, bMat, 0.28, 0.04, 0.15, bx + Math.cos(a) * s * 0.18, by + 0.03, bz + Math.sin(a) * s * 0.18, false);
            wing.rotation.y = -a + Math.PI / 2;
            wing.rotation.z = s * flap;
          }
        }
        const swirl = this.addPart(this.dynamicGroup, this.geo.torusThin, this.getMat("#ff2a5f", { unlit: true, opacity: 0.55 * fade, maskPits: fPit }), 0.6 + prog * 1.8, 0.6 + prog * 1.8, 0.6, p1.x, yBase + 0.2, p1.z, false);
        swirl.rotation.x = Math.PI / 2;
      } else if (v.kind === "seismic_slam") {
        // 11.1 МОНОЛИТ — Тектонический разлом: расходящиеся трещины с вырывающимися каменными пиками
        const baseA = v.angle || 0;
        const cnt = v.count || 3;
        const totalLen = isMenuSpace ? 3.2 : Math.max(2.6, scR(v.r || 295));
        const span = 0.46 + (cnt - 3) * 0.12;
        const crackM = this.getMat("#ff9f1c", { unlit: true, opacity: 0.88 * fade, maskPits: fPit });
        const rockM = this.getMat("#5c636e", { emissive: "#f4a261", emissiveInt: 0.45, rough: 0.78, opacity: fade });
        for (let fi = 0; fi < cnt; fi++) {
          const frac = cnt === 1 ? 0 : fi / (cnt - 1) - 0.5;
          const a = baseA + frac * span * 2;
          const curL = totalLen * clamp(prog * 2.2, 0.12, 1);
          const crack = this.addPart(this.dynamicGroup, this.geo.box, crackM, curL, 0.06, 0.22, p1.x + Math.cos(a) * (0.4 + curL * 0.5), yBase + 0.06, p1.z + Math.sin(a) * (0.4 + curL * 0.5), false);
          crack.rotation.y = -a;
          for (let si = 1; si <= 3; si++) {
            const appear = clamp((prog - si * 0.08) * 4, 0, 1);
            if (appear <= 0.02) continue;
            const sd = 0.5 + (si / 3) * (totalLen - 0.45);
            const rx = p1.x + Math.cos(a) * sd;
            const rz = p1.z + Math.sin(a) * sd;
            if (inPit(rx, rz, 0.05)) continue;
            const sh = (0.42 + si * 0.22) * appear * fade;
            const pk = this.addPart(this.dynamicGroup, this.geo.octa, rockM, 0.28 * appear, sh, 0.28 * appear, rx, yBase + sh * 0.42, rz, false);
            pk.rotation.y = a + si;
          }
        }
      } else if (v.kind === "rune_bastion") {
        // 11.2 МОНОЛИТ — Рунный обелиск: высокая каменная стела-турель с парящей золотой руной
        const rise = clamp(prog * 5.0, 0.15, 1);
        const stoneM = this.getMat("#4b525c", { rough: 0.72, opacity: fade });
        const trimM = this.getMat("#ffd166", { emissive: "#f4a261", emissiveInt: 1.5, opacity: fade });
        const auraM = this.getMat("#ffd166", { unlit: true, opacity: 0.5 * fade, maskPits: fPit });
        this.addPart(this.dynamicGroup, this.geo.box, stoneM, 0.92, 0.22, 0.92, p1.x, yBase + 0.11, p1.z, false);
        this.addPart(this.dynamicGroup, this.geo.box, stoneM, 0.58, 1.55 * rise, 0.58, p1.x, yBase + 0.22 + 0.77 * rise, p1.z, false);
        const cap = this.addPart(this.dynamicGroup, this.geo.cone, stoneM, 0.62, 0.48, 0.62, p1.x, yBase + 0.22 + 1.55 * rise + 0.24, p1.z, false);
        cap.rotation.y = Math.PI / 4;
        const gem = this.addPart(this.dynamicGroup, this.geo.octa, trimM, 0.26, 0.46, 0.26, p1.x, yBase + 1.2 + Math.sin(t * 5) * 0.12, p1.z, false);
        gem.rotation.y = t * 5;
        const halo = this.addPart(this.dynamicGroup, this.geo.torusThin, trimM, 0.74, 0.74, 0.74, p1.x, yBase + 1.2, p1.z, false);
        halo.rotation.x = Math.PI / 2 + 0.35;
        halo.rotation.z = t * 6;
        const zoneR = isMenuSpace ? 1.8 : Math.min(3.0, rad * 0.45);
        addFloorRing(zoneR, 0.12, this.getMat("#ffd166", { unlit: true, opacity: 0.5 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.086, p1.z);
      } else if (v.kind === "titan_shell") {
        // 11.3 МОНОЛИТ — Каменный таран: массивный рунный щит-клин впереди и борозда из обломков
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        const len = Math.hypot(dx, dz);
        const a = len > 0.1 ? Math.atan2(dz, dx) : (v.angle || 0);
        const stoneM = this.getMat("#6c757d", { emissive: "#f4a261", emissiveInt: 0.5, rough: 0.7, opacity: fade });
        const runeM = this.getMat("#ffd166", { unlit: true, opacity: 0.9 * fade });
        if (len > 0.15) {
          const furrow = this.addPart(this.dynamicGroup, this.geo.box, this.getMat("#f4a261", { unlit: true, opacity: 0.42 * fade, maskPits: fPit }), len, 0.06, 0.78, (p0.x + p1.x) * 0.5, yBase + 0.06, (p0.z + p1.z) * 0.5, false);
          furrow.rotation.y = -a;
          for (let k = 0; k < 5; k++) {
            const u = k / 4;
            const side = k % 2 === 0 ? 1 : -1;
            const rx = p0.x + dx * u - Math.sin(a) * side * 0.48;
            const rz = p0.z + dz * u + Math.cos(a) * side * 0.48;
            if (inPit(rx, rz, 0.04)) continue;
            this.addPart(this.dynamicGroup, this.geo.box, stoneM, 0.24 * fade, 0.22 * fade, 0.24 * fade, rx, yBase + 0.14, rz, false);
          }
        }
        const plow = this.addPart(this.dynamicGroup, this.geo.box, stoneM, 0.26, 1.2, 1.55, p1.x + Math.cos(a) * 0.55, yBase + 0.7, p1.z + Math.sin(a) * 0.55, false);
        plow.rotation.y = -a;
        const crest = this.addPart(this.dynamicGroup, this.geo.octa, runeM, 0.22, 0.56, 0.22, p1.x + Math.cos(a) * 0.78, yBase + 0.72, p1.z + Math.sin(a) * 0.78, false);
        crest.rotation.y = -a;
      } else if (v.kind === "void_rift") {
        // 12.1 НУЛЬ — Разрез Реальности: острый вертикальный разлом пространства с белым ядром и алой каймой (БЕЗ сферы!)
        const open = clamp(prog * 5.0, 0.15, 1);
        const slH = 2.45 * open * fade;
        const slW = 0.28 * open * fade;
        const outerM = this.getMat("#9d4edd", { emissive: "#c77dff", emissiveInt: 1.9, opacity: 0.85 * fade });
        const edgeM = this.getMat("#ff4d6d", { unlit: true, opacity: 0.9 * fade });
        const coreM = this.getMat("#ffffff", { unlit: true, opacity: fade });
        const slash = this.addPart(this.dynamicGroup, this.geo.octa, outerM, slW * 1.9, slH, 0.14, p1.x, yBase + 1.15, p1.z, false);
        slash.rotation.y = t * 1.4;
        slash.rotation.z = 0.18;
        const core = this.addPart(this.dynamicGroup, this.geo.octa, coreM, slW * 0.7, slH * 0.86, 0.16, p1.x, yBase + 1.15, p1.z, false);
        core.rotation.y = t * 1.4;
        core.rotation.z = 0.18;
        const seam = this.addPart(this.dynamicGroup, this.geo.box, edgeM, 0.08, slH * 1.05, 0.08, p1.x, yBase + 1.15, p1.z, false);
        seam.rotation.z = 0.18;
        const cutFloor = this.addPart(this.dynamicGroup, this.geo.box, this.getMat("#ff4d6d", { unlit: true, opacity: 0.9 * fade, maskPits: fPit }), 1.85 * open, 0.05, 0.14, p1.x, yBase + 0.06, p1.z, false);
        cutFloor.rotation.y = (v.angle || 0) + Math.PI / 2;
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * 2 * k) / 4 + t * 4.5;
          const sr = 0.72 + Math.sin(t * 7 + k) * 0.18;
          this.addPart(this.dynamicGroup, this.geo.octa, k % 2 === 0 ? edgeM : outerM, 0.12, 0.28, 0.12, p1.x + Math.cos(a) * sr, yBase + 0.65 + (k % 2) * 0.65, p1.z + Math.sin(a) * sr, false);
        }
      } else if (v.kind === "null_step") {
        // 12.2 НУЛЬ — Инверсия Бездны: два вертикальных портала-арки + отражённые заряды
        const arcM = this.getMat("#c77dff", { emissive: "#e0aaff", emissiveInt: 1.8, opacity: 0.9 * fade });
        const rimM = this.getMat("#ff4d6d", { unlit: true, opacity: 0.85 * fade });
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        const ang = Math.hypot(dx, dz) > 0.1 ? Math.atan2(dz, dx) : (v.angle || 0);
        for (const pt of [p0, p1]) {
          const gate = this.addPart(this.dynamicGroup, this.geo.torusThin, arcM, 0.72 * fade + 0.15, 1.1 * fade + 0.2, 0.72, pt.x, yBase + 0.95, pt.z, false);
          gate.rotation.y = -ang + Math.PI / 2;
          const inner = this.addPart(this.dynamicGroup, this.geo.torusThin, rimM, 0.45 * fade + 0.1, 0.78 * fade + 0.15, 0.45, pt.x, yBase + 0.95, pt.z, false);
          inner.rotation.y = -ang + Math.PI / 2;
        }
        const reflR = (isMenuSpace ? 1.7 : Math.min(2.6, rad * 0.65)) * (0.35 + prog * 0.65);
        addFloorRing(reflR, 0.15, this.getMat("#ff4d6d", { unlit: true, opacity: 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.092, p1.z);
      } else if (v.kind === "null_step_mine") {
        // Отложенная мина Бездны на 3 ур. Инверсии
        const pulse = 0.85 + Math.sin(t * 16) * 0.18;
        addFloorRing(rad * 0.75 * pulse, 0.14, this.getMat("#ff4d6d", { unlit: true, opacity: 0.85 * fade, side: THREE.DoubleSide, maskPits: fPit }), p1.x, yBase + 0.088, p1.z);
        const mine = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#e0aaff", { emissive: "#9d4edd", emissiveInt: 2.0 }), 0.32 * pulse, 0.52 * pulse, 0.32 * pulse, p1.x, yBase + 0.55, p1.z, false);
        mine.rotation.y = t * 10;
      } else if (v.kind === "oblivion_ray") {
        // 12.3 НУЛЬ — Коллапс Небытия: вращающийся крест из 2/3/4 лезвий пустоты с глазом Бездны
        const blades = v.count || 3;
        const armR = isMenuSpace ? 1.85 : rad;
        const spin = isMenuSpace ? t * 7.5 : (v.angle || t * 7.5);
        const cx = isMenuSpace ? p1.x + Math.cos(v.angle || 0) * (0.4 + prog * 1.45) : p1.x;
        const cz = isMenuSpace ? p1.z + Math.sin(v.angle || 0) * (0.4 + prog * 1.45) : p1.z;
        const bMat = this.getMat("#9d4edd", { emissive: "#c77dff", emissiveInt: 1.85, opacity: 0.9 * fade });
        const edgeM = this.getMat("#ff4d6d", { unlit: true, opacity: fade });
        for (let k = 0; k < blades; k++) {
          const ba = spin + (Math.PI * k) / blades;
          const arm = this.addPart(this.dynamicGroup, this.geo.box, bMat, armR * 1.9, 0.08, 0.24, cx, yBase + 0.8, cz, false);
          arm.rotation.y = ba;
          const hi = this.addPart(this.dynamicGroup, this.geo.box, edgeM, armR * 1.95, 0.04, 0.08, cx, yBase + 0.85, cz, false);
          hi.rotation.y = ba;
        }
        const eye = this.addPart(this.dynamicGroup, this.geo.octa, this.getMat("#ffffff", { unlit: true, opacity: fade }), 0.24, 0.42, 0.24, cx, yBase + 0.85, cz, false);
        eye.rotation.y = -spin;
        const halo = this.addPart(this.dynamicGroup, this.geo.torusThin, edgeM, armR * 0.92, armR * 0.92, armR * 0.92, cx, yBase + 0.78, cz, false);
        halo.rotation.x = Math.PI / 2;
      }
    }
  }

  renderMenuBackdrop(charId, tab = "play") {
    this._usePool = false;
    this.syncMenuRoom();
    this.resetDynamicPool();
    this._usePool = true;

    const now = performance.now();
    const dtMenu = this._lastMenuNow ? clamp((now - this._lastMenuNow) / 1000, 0.004, 0.06) : 0.016;
    this._lastMenuNow = now;
    const t = now * 0.004;
    const mp = this.menuParallax;
    mp.x += (mp.tx - mp.x) * 0.08;
    mp.y += (mp.ty - mp.y) * 0.08;

    const ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    const sw = this.menuHeroSwitch;
    if (sw.id !== ch.id) {
      sw.id = ch.id;
      sw.pop = 0;
      this.menuAbilityPreview = null;
    }
    sw.pop = Math.min(1, sw.pop + 0.085);
    const prev = this.menuAbilityPreview;
    let activePrev = null;
    if (prev && prev.charId === ch.id) {
      prev.timer -= dtMenu;
      if (prev.timer <= 0) this.menuAbilityPreview = null;
      else activePrev = prev;
    }
    // Лёгкий пружинистый выход при переключении героя на подиуме
    const popEase = sw.pop >= 1 ? 1 : 1 - Math.pow(1 - sw.pop, 3) * Math.cos(sw.pop * Math.PI * 1.4);
    const yaw = Math.sin(t * 0.2) * 0.24 + mp.x * 0.32 + (1 - popEase) * 0.9;
    const dummyPlayer = {
      vx: 0,
      vy: 0,
      faceX: Math.sin(yaw),
      faceY: Math.cos(yaw),
      flying: !!ch.flying,
      isGhost: false,
      rollTimer: 0,
      isMenuIdle: true,
      castAnim: activePrev ? activePrev.timer : 0,
      castMaxAnim: activePrev ? activePrev.maxTimer : 0.9,
      castAbilityId: activePrev ? activePrev.abId : null,
    };

    const hero = this.buildHero3D(ch.id, dummyPlayer, t);
    hero.position.x = 0;
    hero.position.z = -0.3;
    hero.position.y += 0.28 + (1 - popEase) * 0.22;
    const baseSc = 1.26 * (0.86 + popEase * 0.14);
    hero.scale.multiplyScalar(baseSc);
    this.dynamicGroup.add(hero);

    // Превью мировой 3D-модели способности прямо на подиуме в меню
    if (activePrev && tab === "play") {
      const abDef = ABILITIES_DB[activePrev.abId];
      const previewAngle = Math.PI / 2 - yaw;
      const isDash =
        activePrev.abId === "mercury_dash" ||
        activePrev.abId === "prism_blink" ||
        activePrev.abId === "clock_rewind" ||
        activePrev.abId === "titan_shell" ||
        activePrev.abId === "null_step";
      const isFwd =
        activePrev.abId === "acid_flask" ||
        activePrev.abId === "spore_bloom" ||
        activePrev.abId === "gravity_well" ||
        activePrev.abId === "comet_rain" ||
        activePrev.abId === "magnetic_pulse" ||
        activePrev.abId === "permafrost_fall" ||
        activePrev.abId === "rune_bastion" ||
        activePrev.abId === "void_rift";
      const demoVfx = {
        kind: activePrev.abId,
        x: isFwd ? Math.cos(previewAngle) * 1.45 : 0,
        y: isFwd ? Math.sin(previewAngle) * 1.45 : 0,
        sx: isDash ? -Math.cos(previewAngle) * 2.1 : 0,
        sy: isDash ? -Math.sin(previewAngle) * 2.1 : 0,
        r: 2.35,
        angle: previewAngle,
        count: activePrev.abId === "glacier_lance" ? 6 : activePrev.abId === "seismic_slam" ? 4 : activePrev.abId === "oblivion_ray" ? 3 : undefined,
        lvl: 2,
        color: (abDef && abDef.color) || "#ffd166",
        life: activePrev.timer,
        maxLife: activePrev.maxTimer,
      };
      this.renderAbilityVfx([demoVfx], t, true);
    }

    // Несколько мягких парящих искр от факелов в воздухе
    const emberMat = this.getMat("#ffbe73", {
      emissive: "#ff9f1c",
      emissiveInt: 1.5,
      unlit: true,
    });
    for (let i = 0; i < 8; i++) {
      const phase = t * 0.35 + i * 1.37;
      const ex = Math.sin(phase * 0.9 + i) * 6.5;
      const ez = -3.8 + ((i * 1.4) % 5.6);
      const ey = 0.5 + ((phase * 0.7 + i * 0.6) % 3.6);
      this.addPart(this.dynamicGroup, this.geo.sphere, emberMat, 0.045, 0.045, 0.045, ex, ey, ez, false);
    }

    // Мерцание пламени факелов
    for (let i = 0; i < this.torchFlames.length; i++) {
      const fl = this.torchFlames[i];
      const f = 0.88 + Math.sin(now * 0.011 + i * 2.1) * 0.16;
      fl.scale.set(0.36 * (0.95 + (f - 0.88) * 0.35), 0.56 * f, 0.36 * (0.95 + (f - 0.88) * 0.35));
    }

    const zScale = this.camZoom || 1;
    const isPlay = tab === "play";
    const isCompactMenu =
      isPlay &&
      (window.innerWidth <= 1040 ||
        window.innerHeight <= 580 ||
        (typeof isMobileLayout === "function" && isMobileLayout()));
    const mobileShiftX = isCompactMenu ? 1.15 : 0;
    const parScale = isPlay ? 1.0 : 0.65;
    const camX = mobileShiftX + Math.sin(t * 0.1) * 0.48 + mp.x * 1.15 * parScale;
    const targetY = (isPlay ? (isCompactMenu ? 5.9 : 5.6) : 7.8) * Math.min(1.25, zScale) - mp.y * 0.44 * parScale;
    const targetZ = (isPlay ? (isCompactMenu ? 10.2 : 9.6) : 12.2) * Math.min(1.25, zScale) - mp.y * 0.32 * parScale;
    this.camera.position.set(camX, targetY, targetZ);
    // На вкладке «Игра» смещаем точку взгляда чуть ниже, а на телефонах — правее, чтобы герой стоял слева от карточки характеристик
    this.camera.lookAt(
      mobileShiftX + mp.x * 0.26 * parScale,
      (isPlay ? 0.15 : 0.75) - mp.y * 0.14 * parScale,
      isPlay ? 1.55 : -0.2,
    );

    this.playerLight.position.set(0.4, 3.3, 1.5);
    this.playerLight.color.set("#ffbe73");
    this.playerLight.intensity = 1.25 + Math.sin(now * 0.008) * 0.1;

    this._usedGroups = Math.max(this._usedGroups, this._groupPoolIdx);
    this._usedMeshes = Math.max(this._usedMeshes, this._meshPoolIdx);
    this._usedSprites = Math.max(this._usedSprites, this._spritePoolIdx);

    this.updateWallCutout(null);
    this.updateAbyssFog(now * 0.001, "#6b4f4a", "#261a1e", 0.72);
    if (gameSettings.gfxPostFx && this.rt && this.postMat) {
      const u = this.postMat.uniforms;
      u.uTime.value = now * 0.001;
      const pv = this._tmpVec3.set(0, 1.1, -0.3).project(this.camera);
      u.uPlayerUv.value.set(
        clamp(pv.x * 0.5 + 0.5, 0.1, 0.9),
        clamp(pv.y * 0.5 + 0.5, 0.1, 0.9),
      );
      u.uBiomeTint.value.set("#f2be7a");
      u.uShadowTint.value.set("#111018");
      u.uLowHp.value = 0.0;
      u.uHitPulse.value = 0.0;

      this.renderer.setRenderTarget(this.rt);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}

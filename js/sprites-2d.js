"use strict";

// ====================================================================
// 7. ОТРИСОВКА ГЕРОЕВ (1-В-1 С 3D-МОДЕЛЯМИ buildHero3D) И ИКОНОК ПРЕДМЕТОВ
// ====================================================================
function drawHeroSprite(c, charId, r = 16, flying = false) {
  if (!c || !(r > 0)) return;
  if (
    typeof window !== "undefined" &&
    window.renderer3d &&
    typeof window.renderer3d.getHeroPortraitCanvas === "function"
  ) {
    const p3d = window.renderer3d.getHeroPortraitCanvas(charId, !!flying);
    if (p3d) {
      c.save();
      const sz = r * 3.16;
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(p3d, -sz * 0.5, -sz * 0.5, sz, sz);
      c.restore();
      return;
    }
  }
  c.save();
  const sc = r / 16;
  c.scale(sc, sc);
  c.lineJoin = "round";
  c.lineCap = "round";

  // Общие примитивы с мягким объёмным 3D-затенением (без плоского контурного «мультяшного» вида)
  const radGrad = (x0, y0, r0, x1, y1, r1, c0, c1, c2 = null) => {
    const gr = c.createRadialGradient(x0, y0, r0, x1, y1, r1);
    gr.addColorStop(0, c0);
    if (c2) {
      gr.addColorStop(0.58, c1);
      gr.addColorStop(1, c2);
    } else {
      gr.addColorStop(1, c1);
    }
    return gr;
  };

  const linGrad = (x0, y0, x1, y1, c0, c1, c2 = null) => {
    const gr = c.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, c0);
    if (c2) {
      gr.addColorStop(0.5, c1);
      gr.addColorStop(1, c2);
    } else {
      gr.addColorStop(1, c1);
    }
    return gr;
  };

  const drawRoundRect = (x, y, w, h, rad) => {
    const rr = Math.min(rad, w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  };

  const drawGlow = (x, y, radG, colRgba) => {
    const gr = c.createRadialGradient(x, y, 0, x, y, radG);
    gr.addColorStop(0, colRgba);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = gr;
    c.beginPath();
    c.arc(x, y, radG, 0, Math.PI * 2);
    c.fill();
  };

  const drawCrystal = (x, y, rx, ry, fill, stroke = null, lw = 0.95, rot = 0) => {
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.beginPath();
    c.moveTo(0, -ry);
    c.lineTo(rx, 0);
    c.lineTo(0, ry);
    c.lineTo(-rx, 0);
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.stroke();
    }
    c.restore();
  };

  const drawSlantEye = (x, y, rx, ry, angle, fill, core = "#ffffff", rimCol = null) => {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    if (rimCol) {
      drawCrystal(0, 0, rx * 1.28, ry * 1.38, rimCol);
    }
    drawCrystal(0, 0, rx, ry, fill);
    if (core) drawCrystal(0, 0, rx * 0.45, ry * 0.45, core);
    c.restore();
  };

  const drawGear = (x, y, outerR, innerR, teeth, fill, stroke, lw = 0.9, rot = 0) => {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.beginPath();
    const step = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.18;
      const a2 = a0 + step * 0.34;
      const a3 = a0 + step * 0.66;
      const a4 = a0 + step * 0.82;
      const pts = [
        [Math.cos(a0) * innerR, Math.sin(a0) * innerR],
        [Math.cos(a1) * outerR, Math.sin(a1) * outerR],
        [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
        [Math.cos(a3) * innerR, Math.sin(a3) * innerR],
        [Math.cos(a4) * innerR, Math.sin(a4) * innerR],
      ];
      for (let p = 0; p < pts.length; p++) {
        if (i === 0 && p === 0) c.moveTo(pts[p][0], pts[p][1]);
        else c.lineTo(pts[p][0], pts[p][1]);
      }
    }
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.stroke();
    }
    c.restore();
  };

  // Бюст-кираса + наплечники в пропорциях 3D-модели (центр головы y ~ -3.5, плечи y ~ +11..+20)
  const drawBustTorso = (bodyCol, bodyDark, pauldCol, pauldDark, rimCol, strokeCol) => {
    // Наплечники heroPauldron
    for (const s of [-1, 1]) {
      c.fillStyle = radGrad(s * 11 - 1.5, 9.5, 1, s * 11.5, 11.5, 7.5, pauldCol, pauldDark);
      c.strokeStyle = strokeCol;
      c.lineWidth = 1.25;
      c.beginPath();
      c.ellipse(s * 12.2, 12.6, 5.6, 4.4, s * 0.32, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    // Основной силуэт грудной кирасы / робы
    c.fillStyle = linGrad(0, 7, 0, 22, bodyCol, bodyDark);
    c.strokeStyle = strokeCol;
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(-11.5, 12.2);
    c.quadraticCurveTo(0, 8.6, 11.5, 12.2);
    c.lineTo(13.6, 21.6);
    c.quadraticCurveTo(0, 23.8, -13.6, 21.6);
    c.closePath();
    c.fill();
    c.stroke();
    // Воротник-горжет
    if (rimCol) {
      c.strokeStyle = rimCol;
      c.lineWidth = 2.0;
      c.beginPath();
      c.arc(0, 7.2, 8.2, 0.22 * Math.PI, 0.78 * Math.PI);
      c.stroke();
    }
  };

  // Гладкий круглый капюшон 1-в-1 с 3D-сферой (Хронар, Вереск, Астра)
  const drawSmoothHood = (hoodHi, hoodMid, hoodDark, strokeCol, faceCol, trimCol = null) => {
    c.fillStyle = radGrad(-3.2, -9.2, 1.8, 0, -3.2, 13.5, hoodHi, hoodMid, hoodDark);
    c.strokeStyle = strokeCol;
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, -3.2, 11.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // Проём лица (углублённый внутрь капюшона)
    c.fillStyle = faceCol;
    c.beginPath();
    c.ellipse(0, -1.6, 8.1, 8.4, 0, 0, Math.PI * 2);
    c.fill();
    if (trimCol) {
      c.strokeStyle = trimCol;
      c.lineWidth = 1.45;
      c.beginPath();
      c.ellipse(0, -1.6, 8.3, 8.6, 0, 0, Math.PI * 2);
      c.stroke();
    }
  };

  // Остроконечный скульптурный капюшон hoodCowl (Мираж, Нуль)
  const drawCowlHood = (hoodHi, hoodDark, strokeCol, faceCol) => {
    c.fillStyle = linGrad(-6, -18, 8, 9, hoodHi, hoodDark);
    c.strokeStyle = strokeCol;
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, -18.2);
    c.quadraticCurveTo(10.5, -10.5, 11.6, 4.8);
    c.quadraticCurveTo(0, 8.6, -11.6, 4.8);
    c.quadraticCurveTo(-10.5, -10.5, 0, -18.2);
    c.closePath();
    c.fill();
    c.stroke();
    // Проём лица
    c.fillStyle = faceCol;
    c.beginPath();
    c.moveTo(0, -10.8);
    c.quadraticCurveTo(7.4, -5.6, 7.2, 4.6);
    c.quadraticCurveTo(0, 6.8, -7.2, 4.6);
    c.quadraticCurveTo(-7.4, -5.6, 0, -10.8);
    c.closePath();
    c.fill();
  };

  if (charId === "warden") {
    // 2. БАСТИОН — бронзовый страж колокола: багровый плащ, бронзовая кираса с аркой и кристаллом,
    // соборный шлем-колокол с золотым ободом, гребнем, фонарём-кристаллом на макушке и янтарными глазами!
    c.fillStyle = "#6e1c26";
    c.strokeStyle = "#2b0d12";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-13.5, 9.5);
    c.lineTo(13.5, 9.5);
    c.lineTo(16.8, 21.8);
    c.lineTo(-16.8, 21.8);
    c.closePath();
    c.fill();
    c.stroke();

    drawBustTorso("#c99860", "#7d5834", "#b88954", "#5c3f2a", "#e8bc52", "#2b1c12");
    // Соборная арка и нагрудный кристалл на кирасе
    c.strokeStyle = "#e8bc52";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 17.5, 4.2, Math.PI, 0);
    c.stroke();
    drawGlow(0, 17.2, 4.6, "rgba(255, 209, 102, 0.42)");
    drawCrystal(0, 17.4, 2.2, 3.2, "#ffd166", "#9a5d10", 0.7);

    // Соборный шлем-колокол: тёмно-бронзовый край-юбка + бронзовый конический купол + золотой обод
    c.fillStyle = linGrad(-11, -12, 11, 8, "#d4a66a", "#b88954", "#6e4b2a");
    c.strokeStyle = "#2b1c12";
    c.lineWidth = 1.45;
    c.beginPath();
    c.moveTo(-11.4, 5.2);
    c.quadraticCurveTo(-10.2, -10.2, 0, -14.8);
    c.quadraticCurveTo(10.2, -10.2, 11.4, 5.2);
    c.quadraticCurveTo(0, 8.2, -11.4, 5.2);
    c.closePath();
    c.fill();
    c.stroke();
    // Тёмно-бронзовый нижний пояс шлема + толстый золотой обод
    c.strokeStyle = "#5c3f2a";
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(-11.0, 4.4);
    c.quadraticCurveTo(0, 7.2, 11.0, 4.4);
    c.stroke();
    c.strokeStyle = "#e8bc52";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-11.8, 5.5);
    c.quadraticCurveTo(0, 8.6, 11.8, 5.5);
    c.stroke();
    // Вертикальный золотой гребень на лбу колокола
    c.fillStyle = "#e8bc52";
    c.fillRect(-1.1, -13.6, 2.2, 10.6);

    // Фонарь-навершие с золотыми кольцами и светящимся кристаллом
    c.fillStyle = "#5c3f2a";
    c.strokeStyle = "#2b1c12";
    c.lineWidth = 1.0;
    c.fillRect(-2.8, -16.8, 5.6, 2.6);
    c.strokeRect(-2.8, -16.8, 5.6, 2.6);
    c.strokeStyle = "#e8bc52";
    c.lineWidth = 1.45;
    c.beginPath();
    c.arc(0, -19.6, 3.3, 0, Math.PI * 2);
    c.stroke();
    drawGlow(0, -19.6, 6.2, "rgba(255, 209, 102, 0.55)");
    drawCrystal(0, -19.6, 2.4, 3.6, "#ffd166", "#fff8d6", 0.7);

    // Тёмно-железный визор и скошенные золотые глаза
    c.fillStyle = "#242936";
    c.strokeStyle = "#141820";
    c.lineWidth = 1.1;
    drawRoundRect(-7.8, -3.0, 15.6, 4.4, 1.8);
    c.fill();
    c.stroke();
    drawGlow(-3.6, -0.8, 4.4, "rgba(255, 209, 102, 0.48)");
    drawGlow(3.6, -0.8, 4.4, "rgba(255, 209, 102, 0.48)");
    drawSlantEye(-3.6, -0.8, 2.5, 1.25, 0.18, "#ffd166", "#fff8dc");
    drawSlantEye(3.6, -0.8, 2.5, 1.25, -0.18, "#ffd166", "#fff8dc");

  } else if (charId === "chronomancer") {
    // 3. ХРОНАР — часовщик времени: огромный золотой часовой механизм за спиной (шестерня, стрелки, кристаллы),
    // тёмно-синий капюшон с латунным ободком, зубчатый монокль на правом глазу, синий шарф с песочными часами!
    const gCy = -9.5;
    drawGlow(0, gCy, 15.5, "rgba(230, 184, 76, 0.24)");
    drawGear(0, gCy, 14.2, 11.4, 10, "#e6b84c", "#7a5318", 1.0, 0.18);
    drawGear(0, gCy, 9.2, 7.0, 8, "#8c6626", "#4d3510", 0.9, -0.2);
    c.strokeStyle = "#f5d06e";
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(0, gCy, 15.6, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      drawCrystal(Math.cos(a) * 14.2, gCy + Math.sin(a) * 14.2, 1.2, 2.0, k % 2 === 0 ? "#dff9ff" : "#e6b84c", null, 0, a + Math.PI / 2);
    }
    // Часовые стрелки, выглядывающие сверху из-за капюшона
    c.strokeStyle = "#72efdd";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, gCy);
    c.lineTo(5.6, gCy - 10.6);
    c.stroke();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, gCy);
    c.lineTo(-7.2, gCy - 6.8);
    c.stroke();
    drawCrystal(0, gCy, 2.0, 2.6, "#dff9ff");

    drawBustTorso("#2e4778", "#172442", "#1f3258", "#111b33", "#e6b84c", "#0a1020");
    // Синий шарф с золотой полосой и песочными часами на груди
    c.fillStyle = "#2e4778";
    c.strokeStyle = "#0f1930";
    c.lineWidth = 1.0;
    c.fillRect(-3.6, 10.4, 7.2, 11.6);
    c.strokeRect(-3.6, 10.4, 7.2, 11.6);
    c.fillStyle = "#e6b84c";
    c.fillRect(-0.85, 10.6, 1.7, 11.2);
    // Миниатюрные песочные часы
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.moveTo(-2.7, 12.0);
    c.lineTo(2.7, 12.0);
    c.lineTo(0, 15.2);
    c.closePath();
    c.moveTo(-2.7, 18.4);
    c.lineTo(2.7, 18.4);
    c.lineTo(0, 15.2);
    c.closePath();
    c.fill();
    drawCrystal(0, 15.2, 1.7, 2.4, "#72efdd", "#dff9ff", 0.6);

    // Гладкий тёмно-синий капюшон с золотым ободом
    drawSmoothHood("#283d6b", "#172442", "#0e172c", "#080d18", "#090e1a", "#e6b84c");

    // Сияющие циановые глаза + латунный зубчатый монокль на правом глазу!
    drawGlow(-3.6, -1.6, 4.4, "rgba(114, 239, 221, 0.45)");
    drawGlow(3.6, -1.6, 5.2, "rgba(114, 239, 221, 0.55)");
    drawSlantEye(-3.6, -1.6, 2.3, 1.35, 0.14, "#72efdd", "#ffffff");
    drawGear(3.8, -1.6, 4.7, 3.6, 8, "#e6b84c", "#7a5318", 0.8, 0.25);
    c.fillStyle = "#091b24";
    c.beginPath();
    c.arc(3.8, -1.6, 2.8, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#8c6626";
    c.lineWidth = 0.9;
    c.stroke();
    drawSlantEye(3.8, -1.6, 2.1, 1.3, -0.14, "#72efdd", "#ffffff");

  } else if (charId === "pyro_glass") {
    // 4. ПИРИЯ — Императрица Витражного Горна: золотая роза-шестерня за головой, витражные крылья феникса,
    // 5-лучевая корона, фарфоровая маска слоновой кости с золотым гребнем, рубином и огненными глазами!
    // Витражные крылья феникса за плечами (янтарь, магма, рубин в золотой оправе)
    for (const s of [-1, 1]) {
      const wingPanes = [
        { ox: 12.5, oy: 1.5, rx: 9.8, ry: 3.1, ang: -0.45, col: "#ffe066" },
        { ox: 14.5, oy: 6.8, rx: 8.6, ry: 2.8, ang: -0.14, col: "#ff7b00" },
        { ox: 12.4, oy: 12.2, rx: 7.2, ry: 2.4, ang: 0.22, col: "#ff4d6d" },
      ];
      for (const wp of wingPanes) {
        c.save();
        c.translate(s * wp.ox, wp.oy);
        c.rotate(s * wp.ang);
        drawCrystal(0, 0, wp.rx, wp.ry, wp.col, "#201829", 1.2);
        drawCrystal(0, 0, wp.rx * 0.6, wp.ry * 0.52, "#fff3b0");
        c.restore();
      }
    }
    // Золотой нимб-роза (mobGear + огненное внешнее кольцо) за головой
    const hY = -8.5;
    drawGlow(0, hY, 15.0, "rgba(255, 123, 0, 0.34)");
    drawGear(0, hY, 13.0, 10.2, 8, "#f0be4f", "#8a5c16", 0.95, 0.3);
    c.strokeStyle = "#ff7b00";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, hY, 14.6, 0, Math.PI * 2);
    c.stroke();

    drawBustTorso("#2c2238", "#17111f", "#8c1d2f", "#4d101c", "#f0be4f", "#140b16");
    // Соборная арка-горнило и расплавленное ядро на груди
    c.strokeStyle = "#f0be4f";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 17.5, 4.2, Math.PI, 0);
    c.stroke();
    drawGlow(0, 17.4, 5.2, "rgba(255, 123, 0, 0.55)");
    drawCrystal(0, 17.4, 2.5, 3.6, "#ff7b00");
    drawCrystal(0, 17.4, 1.3, 2.1, "#ffe066");

    // 5-лучевая солнечная корона из витражных кристаллов
    drawCrystal(-8.4, -12.2, 2.4, 6.2, "#201829", "#f0be4f", 0.9, -0.56);
    drawCrystal(8.4, -12.2, 2.4, 6.2, "#201829", "#f0be4f", 0.9, 0.56);
    drawCrystal(-4.8, -15.4, 2.6, 7.6, "#ff4d6d", "#f0be4f", 0.95, -0.28);
    drawCrystal(4.8, -15.4, 2.6, 7.6, "#ff4d6d", "#f0be4f", 0.95, 0.28);
    drawCrystal(0, -17.6, 3.0, 9.2, "#ffe066", "#f0be4f", 1.0);
    drawCrystal(0, -17.6, 1.4, 5.0, "#ffffff");

    // Обсидиановый шлем-купол + контрастная фарфоровая венецианская маска (#f2e4cc)
    c.fillStyle = radGrad(-3, -9, 1, 0, -4.5, 11.2, "#352947", "#201829", "#120d1a");
    c.strokeStyle = "#0e0914";
    c.lineWidth = 1.35;
    c.beginPath();
    c.arc(0, -4.4, 10.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // Фарфоровая маска с заострённым подбородком
    c.fillStyle = radGrad(-2.2, -5.5, 1.2, 0, -2.5, 10.5, "#fff8eb", "#f2e4cc", "#cbb99e");
    c.strokeStyle = "#3a2520";
    c.lineWidth = 1.15;
    c.beginPath();
    c.moveTo(-7.8, -6.2);
    c.quadraticCurveTo(0, -10.8, 7.8, -6.2);
    c.quadraticCurveTo(8.2, 2.0, 0, 6.4);
    c.quadraticCurveTo(-8.2, 2.0, -7.8, -6.2);
    c.closePath();
    c.fill();
    c.stroke();
    // Багровая лента + золотая диадема + носовой гребень + рубин
    c.strokeStyle = "#8c1d2f";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, -5.0, 9.6, 1.16 * Math.PI, 1.84 * Math.PI);
    c.stroke();
    c.strokeStyle = "#f0be4f";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, -4.0, 9.5, 1.14 * Math.PI, 1.86 * Math.PI);
    c.stroke();
    c.fillStyle = "#f0be4f";
    c.fillRect(-0.85, -7.2, 1.7, 9.6);
    drawCrystal(0, -7.8, 1.8, 2.6, "#ff4d6d", "#f0be4f", 0.7);
    // Скуловой золотой узор и скошенные огненные глаза в обсидиановой оправе
    c.strokeStyle = "#d9a43d";
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(-6.2, 0.8);
    c.lineTo(-2.6, 2.4);
    c.moveTo(6.2, 0.8);
    c.lineTo(2.6, 2.4);
    c.stroke();
    drawSlantEye(-3.6, -2.5, 2.2, 1.15, 0.22, "#ffe066", "#ffffff", "#201829");
    drawSlantEye(3.6, -2.5, 2.2, 1.15, -0.22, "#ffe066", "#ffffff", "#201829");

  } else if (charId === "thornweaver") {
    // 5. ВЕРЕСК — лесной друид: ветвистые деревянные рога-ветви со светящимися мятными спорами,
    // моховой капюшон, 6-лепестковый воротник из листьев, резная маска из коры и кислотные глаза!
    // Ветвистые рога-ветви из коры + пучки листьев + парящие мятные споры на кончиках
    for (const s of [-1, 1]) {
      c.strokeStyle = "#2b190d";
      c.lineWidth = 4.6;
      c.beginPath();
      c.moveTo(s * 5.2, -9.5);
      c.quadraticCurveTo(s * 12.5, -14.8, s * 13.8, -21.2);
      c.stroke();
      c.strokeStyle = "#57371f";
      c.lineWidth = 2.8;
      c.stroke();
      // Внутренний отросток рога
      c.strokeStyle = "#2b190d";
      c.lineWidth = 3.2;
      c.beginPath();
      c.moveTo(s * 10.0, -14.2);
      c.lineTo(s * 6.8, -19.8);
      c.stroke();
      c.strokeStyle = "#331f11";
      c.lineWidth = 1.9;
      c.stroke();
      // Пучок листьев на ветви
      drawCrystal(s * 12.8, -15.8, 2.2, 3.8, "#3f7848", "#182e1d", 0.85, s * 0.68);
      // Парящая мятная спора-кристалл у вершины рога
      drawGlow(s * 14.2, -21.6, 5.2, "rgba(199, 249, 204, 0.52)");
      drawCrystal(s * 14.2, -21.6, 2.0, 3.1, "#c7f9cc", "#38b000", 0.75);
    }

    drawBustTorso("#422816", "#26160c", "#2d5737", "#1a3320", null, "#121f15");
    // 6-лепестковый воротник из листьев вокруг шеи
    for (let k = -2; k <= 2; k++) {
      const lx = k * 4.5;
      const ly = 9.4 + Math.abs(k) * 0.9;
      drawCrystal(lx, ly, 2.8, 4.4, k % 2 === 0 ? "#3f7848" : "#22422b", "#122416", 0.9, k * 0.28);
    }
    // Светящееся кислотное семя-кристалл на груди
    drawGlow(0, 17.0, 4.8, "rgba(112, 224, 0, 0.5)");
    drawCrystal(0, 17.0, 2.2, 3.4, "#70e000", "#c7f9cc", 0.7);

    // Моховой капюшон с листовой каймой
    drawSmoothHood("#325e3d", "#22422b", "#152b1b", "#0e1c12", "#0e1810", "#3f7848");

    // Резная деревянная маска из коры с вертикальным гребнем и трещинами
    c.fillStyle = linGrad(-6, -8, 6, 5, "#6b4528", "#57371f", "#382212");
    c.strokeStyle = "#1f1208";
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(0, -8.8);
    c.lineTo(7.2, -4.4);
    c.lineTo(6.2, 2.4);
    c.lineTo(0, 6.2);
    c.lineTo(-6.2, 2.4);
    c.lineTo(-7.2, -4.4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#331f11";
    c.fillRect(-0.95, -7.8, 1.9, 13.0);

    // Кислотные светящиеся глаза
    drawGlow(-3.5, -1.8, 4.4, "rgba(112, 224, 0, 0.52)");
    drawGlow(3.5, -1.8, 4.4, "rgba(112, 224, 0, 0.52)");
    drawSlantEye(-3.5, -1.8, 2.4, 1.2, 0.24, "#70e000", "#e9ff70", "#172410");
    drawSlantEye(3.5, -1.8, 2.4, 1.2, -0.24, "#70e000", "#e9ff70", "#172410");

  } else if (charId === "mirage") {
    // 6. МИРАЖ — зеркальный ассасин: хрустальные боковые плавники, остроконечный тёмный капюшон hoodCowl,
    // гранёная зеркально-хрустальная маска с обсидиановой переносицей, высокий изумрудный шарф и изумрудные глаза!
    // Хвосты бирюзового шарфа за спиной
    for (const s of [-1, 1]) {
      c.fillStyle = "#195448";
      c.strokeStyle = "#0a241f";
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(s * 6.5, 10.5);
      c.lineTo(s * 16.5, 16.5);
      c.lineTo(s * 13.8, 22.0);
      c.lineTo(s * 5.2, 16.5);
      c.closePath();
      c.fill();
      c.stroke();
    }
    // Хрустальные боковые плавники капюшона
    for (const s of [-1, 1]) {
      drawCrystal(s * 12.6, -8.5, 3.0, 8.6, linGrad(0, -8, 0, 8, "#eefef8", "#c7f9e8", "#5cd6b3"), "#14262e", 1.15, s * 0.56);
    }

    drawBustTorso("#263546", "#16202b", "#1d2938", "#0f1720", null, "#0a1017");
    // Высокий изумрудно-бирюзовый воротник-шарф ассасина
    c.fillStyle = linGrad(0, 5.5, 0, 14.5, "#236e5f", "#195448", "#103830");
    c.strokeStyle = "#0a1f1c";
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(-11.2, 7.6);
    c.quadraticCurveTo(0, 11.4, 11.2, 7.6);
    c.lineTo(12.2, 13.6);
    c.quadraticCurveTo(0, 17.6, -12.2, 13.6);
    c.closePath();
    c.fill();
    c.stroke();
    drawGlow(0, 17.8, 4.2, "rgba(52, 211, 153, 0.45)");
    drawCrystal(0, 18.0, 2.0, 3.0, "#34d399", "#d1fae5", 0.65);

    // Остроконечный капюшон hoodCowl
    drawCowlHood("#223245", "#131d28", "#090e14", "#0a1118");

    // Гранёная зеркально-хрустальная маска (2 контрастные полуграни + обсидиановый гребень)
    c.beginPath();
    c.moveTo(0, -10.2);
    c.lineTo(7.4, -1.8);
    c.lineTo(0, 6.2);
    c.lineTo(-7.4, -1.8);
    c.closePath();
    c.fillStyle = "#c7f9e8";
    c.fill();
    // Правая грань чуть темнее для чёткого 3D-перелома кристалла
    c.beginPath();
    c.moveTo(0, -10.2);
    c.lineTo(7.4, -1.8);
    c.lineTo(0, 6.2);
    c.closePath();
    c.fillStyle = "#8ce8cc";
    c.fill();
    c.strokeStyle = "#16262e";
    c.lineWidth = 1.15;
    c.beginPath();
    c.moveTo(0, -10.2);
    c.lineTo(7.4, -1.8);
    c.lineTo(0, 6.2);
    c.lineTo(-7.4, -1.8);
    c.closePath();
    c.stroke();

    // Обсидиановая переносица-гребень + изумрудный лобный камень
    drawCrystal(0, -1.8, 1.8, 7.8, "#1f2b38", "#0c131a", 0.8);
    drawCrystal(0, -6.8, 1.35, 2.1, "#34d399", "#d1fae5", 0.55);

    // Острые скошенные изумрудные глаза в тёмных оправах
    drawGlow(-3.6, -2.0, 4.2, "rgba(52, 211, 153, 0.52)");
    drawGlow(3.6, -2.0, 4.2, "rgba(52, 211, 153, 0.52)");
    drawSlantEye(-3.6, -2.0, 2.3, 1.1, 0.25, "#34d399", "#ffffff", "#131d28");
    drawSlantEye(3.6, -2.0, 2.3, 1.1, -0.25, "#34d399", "#ffffff", "#131d28");

  } else if (charId === "volt_smith") {
    // 7. ГРОМОБОЙ — механик искр: две плечевые катушки Теслы с плазменными шарами,
    // медный водолазно-сварочный шлем с латунным гребнем, кожаным козырьком, широким синим дуговым визором и шестернёй на груди!
    // Плечевые катушки Теслы за плечами
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 12.6, 5.5);
      c.rotate(s * 0.28);
      c.fillStyle = "#a8632d";
      c.strokeStyle = "#2b160a";
      c.lineWidth = 1.05;
      c.fillRect(-1.8, -14.5, 3.6, 15.5);
      c.strokeRect(-1.8, -14.5, 3.6, 15.5);
      // 3 латунных витка катушки
      c.fillStyle = "#e8bc52";
      for (const ry of [-4.5, -8.2, -11.9]) {
        c.fillRect(-3.4, ry, 6.8, 1.8);
        c.strokeRect(-3.4, ry, 6.8, 1.8);
      }
      // Плазменный шар на вершине катушки
      drawGlow(0, -16.8, 6.4, "rgba(56, 189, 248, 0.65)");
      c.fillStyle = "#38bdf8";
      c.beginPath();
      c.arc(0, -16.8, 3.2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#e0f2fe";
      c.beginPath();
      c.arc(-0.7, -17.4, 1.3, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(224, 242, 254, 0.85)";
      c.lineWidth = 0.85;
      c.beginPath();
      c.ellipse(0, -16.8, 4.8, 1.8, -0.45 * s, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    drawBustTorso("#243550", "#141e30", "#a8632d", "#5e361b", "#5e361b", "#141016");
    // Нагрудный дуговой конденсатор (шестерня + голубая искра)
    drawGear(0, 16.5, 5.2, 3.8, 8, "#e8bc52", "#5e361b", 0.85, 0.2);
    drawGlow(0, 16.5, 4.6, "rgba(56, 189, 248, 0.62)");
    c.fillStyle = "#38bdf8";
    c.beginPath();
    c.arc(0, 16.5, 2.3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#e0f2fe";
    c.beginPath();
    c.arc(0, 16.5, 1.1, 0, Math.PI * 2);
    c.fill();

    // Боковые латунные клеммы на шлеме
    for (const s of [-1, 1]) {
      c.fillStyle = "#e8bc52";
      c.strokeStyle = "#3d2210";
      c.lineWidth = 1.05;
      drawRoundRect(s > 0 ? 10.0 : -13.2, -5.8, 3.2, 5.6, 1.2);
      c.fill();
      c.stroke();
    }
    // Латунный гребень сверху шлема
    c.fillStyle = "#e8bc52";
    c.strokeStyle = "#4d2d12";
    c.lineWidth = 1.05;
    drawRoundRect(-2.4, -17.6, 4.8, 5.2, 1.6);
    c.fill();
    c.stroke();

    // Клёпаный медный водолазно-сварочный шлем
    c.fillStyle = radGrad(-3.8, -8.5, 1.5, 0, -2.8, 12.6, "#cf8144", "#a8632d", "#5e361b");
    c.strokeStyle = "#2b160a";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, -2.8, 11.4, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // Кожаный козырёк над визором
    c.fillStyle = "#4a2d1b";
    c.strokeStyle = "#24140b";
    c.lineWidth = 1.1;
    drawRoundRect(-9.2, -8.2, 18.4, 3.0, 1.2);
    c.fill();
    c.stroke();
    // Тёмно-медная оправа и широкий светящийся дуговой визор
    c.fillStyle = "#3a2112";
    c.strokeStyle = "#1c0f08";
    c.lineWidth = 1.15;
    drawRoundRect(-9.2, -5.4, 18.4, 6.2, 2.2);
    c.fill();
    c.stroke();
    drawGlow(0, -2.3, 9.5, "rgba(56, 189, 248, 0.55)");
    c.fillStyle = "#38bdf8";
    drawRoundRect(-7.6, -4.1, 15.2, 3.6, 1.4);
    c.fill();
    c.fillStyle = "#e0f2fe";
    drawRoundRect(-5.8, -3.0, 11.6, 1.4, 0.7);
    c.fill();

  } else if (charId === "stargazer") {
    // 8. АСТРА — звездочёт бездны: двухосная золотая и лавандовая астролябия вокруг головы,
    // звёздный индиго-капюшон, золотой венец, парящее кольцо-диадема с белой звездой, золотые крылышки на плечах!
    // Задние дуги двухосной 3D-астролябии
    c.save();
    c.strokeStyle = "rgba(240, 194, 80, 0.85)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(0, -1.5, 20.5, 8.2, -0.36, Math.PI, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "rgba(224, 170, 255, 0.8)";
    c.lineWidth = 1.25;
    c.beginPath();
    c.ellipse(0, -1.5, 17.5, 6.8, 0.42, Math.PI, Math.PI * 2);
    c.stroke();
    c.restore();

    drawBustTorso("#4d2885", "#20123a", "#3d1f6b", "#1b0e33", "#f0c250", "#0e061d");
    // Золотые звёздные крылышки на плечах
    for (const s of [-1, 1]) {
      drawCrystal(s * 13.5, 8.2, 2.5, 5.4, "#f0c250", "#7d5918", 0.85, s * 0.62);
    }
    // Нагрудная белая звезда-брошь
    drawGlow(0, 16.5, 5.0, "rgba(250, 240, 255, 0.55)");
    drawCrystal(0, 16.5, 2.3, 3.6, "#faf0ff", "#c77dff", 0.7);

    // Гладкий тёмно-фиолетовый звёздный капюшон
    drawSmoothHood("#341e5c", "#20123a", "#120924", "#080312", "#090414");
    // Золотой венец по верху капюшона
    c.strokeStyle = "#f0c250";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, -5.8, 10.6, 1.15 * Math.PI, 1.85 * Math.PI);
    c.stroke();

    // Парящее золотое кольцо-диадема с сияющей белой звездой над лбом
    c.strokeStyle = "#f0c250";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, -16.8, 4.4, 0, Math.PI * 2);
    c.stroke();
    drawGlow(0, -16.8, 6.8, "rgba(250, 240, 255, 0.68)");
    drawCrystal(0, -16.8, 2.4, 3.8, "#faf0ff", "#e0aaff", 0.65);

    // Сияющие лавандовые глаза
    drawGlow(-3.6, -1.6, 4.4, "rgba(224, 170, 255, 0.52)");
    drawGlow(3.6, -1.6, 4.4, "rgba(224, 170, 255, 0.52)");
    drawSlantEye(-3.6, -1.6, 2.35, 1.3, 0.18, "#e0aaff", "#ffffff");
    drawSlantEye(3.6, -1.6, 2.35, 1.3, -0.18, "#e0aaff", "#ffffff");

    // Передние дуги астролябии + орбитальная золотая звезда и белая луна
    c.save();
    c.strokeStyle = "rgba(240, 194, 80, 0.9)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(0, -1.5, 20.5, 8.2, -0.36, 0, Math.PI);
    c.stroke();
    c.strokeStyle = "rgba(224, 170, 255, 0.85)";
    c.lineWidth = 1.25;
    c.beginPath();
    c.ellipse(0, -1.5, 17.5, 6.8, 0.42, 0, Math.PI);
    c.stroke();
    c.restore();
    drawGlow(16.8, -5.2, 4.8, "rgba(240, 194, 80, 0.58)");
    drawCrystal(16.8, -5.2, 2.3, 3.4, "#f0c250", "#fff8d6", 0.7);
    c.fillStyle = "#faf0ff";
    c.beginPath();
    c.arc(-15.5, 3.4, 2.1, 0, Math.PI * 2);
    c.fill();

  } else if (charId === "frost_knight") {
    // 9. ВЬЮГА — ледяной рыцарь: 6-лучевой снежный нимб за шлемом, стальной шлем с серебряным гребнем,
    // 3-лучевая полупрозрачная ледяная корона, шипы льда на наплечниках, кираса с ледяным кристаллом и бирюзовые глаза!
    const hY = -6.5;
    drawGlow(0, hY, 15.5, "rgba(114, 239, 221, 0.28)");
    c.strokeStyle = "#72efdd";
    c.lineWidth = 1.45;
    c.beginPath();
    c.arc(0, hY, 14.2, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 - Math.PI / 6;
      drawCrystal(Math.cos(a) * 14.2, hY + Math.sin(a) * 14.2, 1.8, 3.4, k % 2 === 0 ? "#bceeff" : "#72efdd", "#1a3b52", 0.65, a + Math.PI / 2);
    }

    drawBustTorso("#4b88ad", "#1f3e5c", "#3d7496", "#1a2f4a", "#d0e1ec", "#0d1a2a");
    // Ледяные шипы на наплечниках
    for (const s of [-1, 1]) {
      drawCrystal(s * 14.0, 7.6, 2.5, 5.6, "#bceeff", "#22577a", 0.9, s * 0.52);
    }
    // Серебряная соборная арка и ледяной кристалл на кирасе
    c.strokeStyle = "#d0e1ec";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 17.5, 4.2, Math.PI, 0);
    c.stroke();
    drawGlow(0, 17.4, 4.8, "rgba(114, 239, 221, 0.5)");
    drawCrystal(0, 17.4, 2.2, 3.3, "#72efdd", "#e0fbfc", 0.65);

    // 3-лучевая ледяная корона над шлемом
    drawCrystal(-5.8, -15.4, 2.6, 6.8, "#bceeff", "#22577a", 0.95, -0.28);
    drawCrystal(5.8, -15.4, 2.6, 6.8, "#bceeff", "#22577a", 0.95, 0.28);
    drawCrystal(0, -17.6, 3.0, 8.4, "#e0fbfc", "#22577a", 1.0);

    // Стально-голубой рыцарский шлем + серебряный обод + серебряный гребень
    c.fillStyle = radGrad(-3.4, -8.2, 1.5, 0, -2.8, 12.2, "#63a4c9", "#3d7496", "#1a2f4a");
    c.strokeStyle = "#0e1d2e";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, -2.8, 10.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#d0e1ec";
    c.fillRect(-1.2, -13.4, 2.4, 7.6);
    c.strokeStyle = "#d0e1ec";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-10.2, 4.0);
    c.quadraticCurveTo(0, 7.0, 10.2, 4.0);
    c.stroke();

    // Тёмный визор и острые ледяные глаза
    c.fillStyle = "#091322";
    c.strokeStyle = "#183047";
    c.lineWidth = 1.0;
    drawRoundRect(-7.8, -4.4, 15.6, 4.2, 1.6);
    c.fill();
    c.stroke();
    drawGlow(-3.6, -2.3, 4.4, "rgba(114, 239, 221, 0.55)");
    drawGlow(3.6, -2.3, 4.4, "rgba(114, 239, 221, 0.55)");
    drawSlantEye(-3.6, -2.3, 2.45, 1.2, 0.2, "#72efdd", "#ffffff");
    drawSlantEye(3.6, -2.3, 2.45, 1.2, -0.2, "#72efdd", "#ffffff");

  } else if (charId === "blood_reaper") {
    // 10. САНГВИН — жнец крови: багровый ореол и 2 нетопыря за спиной, высокий двойной вампирский воротник,
    // готическая остроконечная шляпа с багровыми плавниками и золотым обручем, костяная полумаска-оскал и алые глаза!
    // Багровый ореол + 2 маленьких силуэта летучих мышей за спиной
    c.strokeStyle = "rgba(255, 42, 95, 0.8)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, -4.5, 14.5, 0, Math.PI * 2);
    c.stroke();
    for (const s of [-1, 1]) {
      const bx = s * 15.8;
      const by = s < 0 ? -9.8 : -2.2;
      c.fillStyle = "#ff2a5f";
      c.beginPath();
      c.moveTo(bx, by);
      c.lineTo(bx - 4.0, by - 2.4);
      c.lineTo(bx - 2.4, by + 1.4);
      c.lineTo(bx, by + 0.6);
      c.lineTo(bx + 2.4, by + 1.4);
      c.lineTo(bx + 4.0, by - 2.4);
      c.closePath();
      c.fill();
    }

    // Высокий двойной багровый вампирский воротник за головой
    for (const s of [-1, 1]) {
      c.fillStyle = "#80122a";
      c.strokeStyle = "#24060d";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 6.5, 11.5);
      c.lineTo(s * 14.2, -2.5);
      c.lineTo(s * 9.0, 0.5);
      c.lineTo(s * 3.8, 10.2);
      c.closePath();
      c.fill();
      c.stroke();
    }

    drawBustTorso("#80122a", "#3d0916", "#2c2633", "#18141d", "#e0a846", "#14060b");
    // Багровые шипы на наплечниках и нагрудный кровавый кристалл в золотой оправе
    for (const s of [-1, 1]) {
      drawCrystal(s * 13.6, 8.2, 2.2, 4.6, "#80122a", "#1e070e", 0.85, s * 0.56);
    }
    c.strokeStyle = "#e0a846";
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(0, 17.0, 3.2, 0, Math.PI * 2);
    c.stroke();
    drawGlow(0, 17.0, 4.8, "rgba(255, 42, 95, 0.58)");
    drawCrystal(0, 17.0, 2.1, 3.3, "#ff2a5f", "#ffd6e0", 0.65);

    // Тёмное лицо жнеца
    c.fillStyle = "#201018";
    c.strokeStyle = "#0e060a";
    c.lineWidth = 1.25;
    c.beginPath();
    c.arc(0, -1.6, 9.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Костяная полумаска-оскал в нижней части лица (фирменная черта Сангвина!)
    c.fillStyle = "#ece0d5";
    c.strokeStyle = "#2b161c";
    c.lineWidth = 1.05;
    c.beginPath();
    c.moveTo(-6.8, 1.0);
    c.lineTo(0, -0.6);
    c.lineTo(6.8, 1.0);
    c.lineTo(4.2, 5.6);
    c.lineTo(0, 6.8);
    c.lineTo(-4.2, 5.6);
    c.closePath();
    c.fill();
    c.stroke();
    // Тёмно-железный вертикальный шов и зубы-насечки на костяной маске
    c.fillStyle = "#201c26";
    c.fillRect(-0.8, -0.4, 1.6, 7.0);
    c.fillRect(-3.4, 2.0, 1.1, 3.4);
    c.fillRect(2.3, 2.0, 1.1, 3.4);

    // Готическая остроконечная шляпа с багровыми боковыми плавниками, золотым обручем и алым камнем
    for (const s of [-1, 1]) {
      drawCrystal(s * 7.8, -11.5, 2.6, 6.4, "#80122a", "#1f070d", 0.95, s * 0.36);
    }
    c.fillStyle = linGrad(-6, -21, 8, -4, "#471122", "#2b0a14", "#17050a");
    c.strokeStyle = "#120408";
    c.lineWidth = 1.35;
    c.beginPath();
    c.moveTo(0, -21.2);
    c.lineTo(10.6, -5.6);
    c.quadraticCurveTo(0, -3.2, -10.6, -5.6);
    c.closePath();
    c.fill();
    c.stroke();
    // Золотой обруч шляпы и кровавый камень во лбу
    c.strokeStyle = "#e0a846";
    c.lineWidth = 1.9;
    c.beginPath();
    c.moveTo(-10.2, -5.8);
    c.quadraticCurveTo(0, -3.4, 10.2, -5.8);
    c.stroke();
    drawCrystal(0, -5.6, 1.8, 2.8, "#ff2a5f", "#e0a846", 0.7);

    // Острые алые глаза
    drawGlow(-3.4, -1.6, 4.4, "rgba(255, 42, 95, 0.58)");
    drawGlow(3.4, -1.6, 4.4, "rgba(255, 42, 95, 0.58)");
    drawSlantEye(-3.4, -1.6, 2.4, 1.18, 0.26, "#ff2a5f", "#ffd6e0");
    drawSlantEye(3.4, -1.6, 2.4, 1.18, -0.26, "#ff2a5f", "#ffd6e0");

  } else if (charId === "rune_golem") {
    // 11. МОНОЛИТ — базальтовый страж: золотой рунический нимб с 4 кристаллами за головой,
    // парящие каменные наплечники в золотых кольцах, базальтовый шлем с бронзовым обручем, рунным гребнем и золотыми глазами!
    const hY = -5.5;
    drawGlow(0, hY, 16.0, "rgba(255, 209, 102, 0.28)");
    c.strokeStyle = "#ffd166";
    c.lineWidth = 1.65;
    c.beginPath();
    c.arc(0, hY, 15.2, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      drawCrystal(Math.cos(a) * 15.2, hY + Math.sin(a) * 15.2, 2.2, 3.6, "#ebb94c", "#7a5318", 0.8, a + Math.PI / 2);
    }

    // Тяжёлая каменная кираса + золотой горжет + рунная арка
    drawBustTorso("#636d7c", "#343b47", "#555e6b", "#2d333d", "#ebb94c", "#1a1e26");
    // Парящие каменные наплечники в золотых кольцах с рунами
    for (const s of [-1, 1]) {
      const px = s * 14.4;
      const py = 10.6;
      c.fillStyle = radGrad(px - 1.5, py - 2, 1, px, py, 5.5, "#6b7585", "#434b57", "#262b33");
      c.strokeStyle = "#191d24";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(px - 4.4, py - 2.2);
      c.lineTo(px, py - 5.2);
      c.lineTo(px + 4.4, py - 1.8);
      c.lineTo(px + 3.6, py + 4.0);
      c.lineTo(px - 3.6, py + 4.0);
      c.closePath();
      c.fill();
      c.stroke();
      c.strokeStyle = "#ebb94c";
      c.lineWidth = 1.3;
      c.beginPath();
      c.ellipse(px, py, 5.8, 2.2, s * 0.25, 0, Math.PI * 2);
      c.stroke();
      drawCrystal(px, py, 1.5, 2.3, "#ffd166");
    }
    // Рунная арка и кристалл на груди
    c.strokeStyle = "#ebb94c";
    c.lineWidth = 1.45;
    c.beginPath();
    c.arc(0, 17.8, 4.4, Math.PI, 0);
    c.stroke();
    drawGlow(0, 17.6, 5.0, "rgba(255, 209, 102, 0.52)");
    drawCrystal(0, 17.6, 2.3, 3.5, "#ffd166", "#fff3b0", 0.65);

    // Базальтовый купольный шлем-монолит
    c.fillStyle = linGrad(-10, -14, 10, 6, "#6d7787", "#555e6b", "#2d333d");
    c.strokeStyle = "#171b22";
    c.lineWidth = 1.45;
    c.beginPath();
    c.moveTo(-10.4, 5.4);
    c.lineTo(-10.6, -7.2);
    c.lineTo(-6.2, -13.6);
    c.lineTo(0, -15.4);
    c.lineTo(6.2, -13.6);
    c.lineTo(10.6, -7.2);
    c.lineTo(10.4, 5.4);
    c.quadraticCurveTo(0, 7.6, -10.4, 5.4);
    c.closePath();
    c.fill();
    c.stroke();
    // Бронзовый обруч лба и вертикальный золотой рунный гребень
    c.strokeStyle = "#bd8c58";
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-10.6, -7.6);
    c.quadraticCurveTo(0, -5.8, 10.6, -7.6);
    c.stroke();
    c.fillStyle = "#ebb94c";
    c.strokeStyle = "#5c3d12";
    c.lineWidth = 0.9;
    c.fillRect(-1.7, -14.6, 3.4, 8.6);
    c.strokeRect(-1.7, -14.6, 3.4, 8.6);

    // Тёмная ниша визора и золотые рунные глаза
    c.fillStyle = "#13171f";
    drawRoundRect(-8.2, -4.4, 16.4, 4.6, 1.4);
    c.fill();
    drawGlow(-3.8, -2.1, 4.6, "rgba(255, 209, 102, 0.56)");
    drawGlow(3.8, -2.1, 4.6, "rgba(255, 209, 102, 0.56)");
    drawSlantEye(-3.8, -2.1, 2.5, 1.3, 0.16, "#ffd166", "#fff8dc");
    drawSlantEye(3.8, -2.1, 2.5, 1.3, -0.16, "#ffd166", "#fff8dc");

  } else if (charId === "void_harbinger") {
    // 12. НУЛЬ — вестник Бездны: двойной портал Бездны (фиолетовое + алое кольцо и чёрное ядро) за спиной,
    // остроконечный тёмный капюшон, изогнутые фиолетовые рога в золотых оковах, 3 глаза и нагрудное око Бездны!
    const pY = -4.2;
    drawGlow(0, pY, 17.5, "rgba(199, 125, 255, 0.34)");
    c.fillStyle = "#05020a";
    c.beginPath();
    c.arc(0, pY, 12.4, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#c77dff";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, pY, 13.8, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#ff4d6d";
    c.lineWidth = 1.45;
    c.beginPath();
    c.ellipse(0, pY, 17.2, 15.4, 0.18, 0, Math.PI * 2);
    c.stroke();

    drawBustTorso("#430c78", "#160a28", "#430c78", "#1a0730", "#e0a846", "#07020e");
    // Золотые гребни на наплечниках и багровое око Бездны на груди
    for (const s of [-1, 1]) {
      drawCrystal(s * 13.6, 8.2, 2.2, 4.8, "#e0a846", "#5e3d10", 0.85, s * 0.62);
    }
    c.strokeStyle = "#e0a846";
    c.lineWidth = 1.35;
    c.beginPath();
    c.arc(0, 16.8, 3.4, 0, Math.PI * 2);
    c.stroke();
    drawGlow(0, 16.8, 5.2, "rgba(255, 77, 109, 0.6)");
    drawCrystal(0, 16.8, 2.2, 3.5, "#ff4d6d", "#ffffff", 0.65);

    // Изогнутые фиолетовые рога Бездны с золотыми кольцами-оковами
    for (const s of [-1, 1]) {
      c.fillStyle = linGrad(s * 5, -6, s * 15, -20, "#5a189a", "#3a0a69");
      c.strokeStyle = "#0c0318";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 6.0, -7.8);
      c.quadraticCurveTo(s * 13.8, -11.5, s * 14.8, -20.6);
      c.quadraticCurveTo(s * 10.0, -14.2, s * 4.4, -12.6);
      c.closePath();
      c.fill();
      c.stroke();
      // Золотое кольцо-окова на роге
      c.strokeStyle = "#e0a846";
      c.lineWidth = 1.9;
      c.beginPath();
      c.moveTo(s * 9.8, -15.6);
      c.lineTo(s * 13.2, -13.4);
      c.stroke();
    }

    // Остроконечный капюшон Бездны + бездонно-чёрное лицо
    drawCowlHood("#281347", "#160a28", "#07020e", "#05020a");

    // 3 горящих ока: 2 скошенных фиолетовых + 1 вертикальный багровый третий глаз во лбу!
    drawGlow(0, -6.2, 4.4, "rgba(255, 77, 109, 0.62)");
    drawCrystal(0, -6.2, 1.5, 2.7, "#ff4d6d", "#ffd6e0", 0.55);
    drawGlow(-3.4, -0.8, 4.4, "rgba(199, 125, 255, 0.56)");
    drawGlow(3.4, -0.8, 4.4, "rgba(199, 125, 255, 0.56)");
    drawSlantEye(-3.4, -0.8, 2.3, 1.2, 0.24, "#c77dff", "#ffffff");
    drawSlantEye(3.4, -0.8, 2.3, 1.2, -0.24, "#c77dff", "#ffffff");

  } else {
    // 1. СОЛЬВЕР (alchemist) — мастер алхимии: светящийся алембик за спиной, кожаный воротник и портупея с зельями,
    // оливково-зелёная каска с золотым кантом, круглые латунные очки с неоново-зелёными линзами и кожаный респиратор с фильтрами!
    // Алембик за спиной (латунное горлышко + зелёная светящаяся колба чуть выглядывают справа за плечом)
    drawGlow(13.8, 2.5, 6.2, "rgba(128, 237, 153, 0.42)");
    c.fillStyle = "#e6b84c";
    c.strokeStyle = "#3d2612";
    c.lineWidth = 0.9;
    c.fillRect(11.6, -7.8, 3.2, 7.6);
    c.strokeRect(11.6, -7.8, 3.2, 7.6);
    c.fillStyle = "#80ed99";
    c.beginPath();
    c.arc(13.2, 3.0, 4.4, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.2;
    c.stroke();

    drawBustTorso("#24362b", "#142019", "#5c3b23", "#382213", "#e6b84c", "#101712");
    // Кожаная портупея через грудь + зелёная и янтарная нагрудные колбы!
    c.strokeStyle = "#4f321d";
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-7.2, 10.6);
    c.lineTo(7.4, 21.4);
    c.stroke();
    drawCrystal(-3.4, 15.2, 1.8, 2.5, "#80ed99", "#e6b84c", 0.7);
    drawCrystal(3.2, 18.6, 1.8, 2.5, "#ffb703", "#e6b84c", 0.7);
    // Латунные заклёпки на кожаных наплечниках
    c.fillStyle = "#e6b84c";
    for (const s of [-1, 1]) {
      c.beginPath();
      c.arc(s * 12.2, 11.4, 1.15, 0, Math.PI * 2);
      c.fill();
    }

    // Тёмная угольная основа головы под каской
    c.fillStyle = "#101712";
    c.strokeStyle = "#080c09";
    c.lineWidth = 1.25;
    c.beginPath();
    c.arc(0, -1.6, 10.0, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Оливково-зелёная алхимическая каска-купол + поля с золотым кантом + золотой ромб на лбу
    c.fillStyle = radGrad(-3.5, -10.5, 1.5, 0, -5.8, 12.2, "#3c5c49", "#294032", "#16241b");
    c.strokeStyle = "#0d1711";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, -5.6, 10.8, Math.PI * 0.94, Math.PI * 2.06);
    c.closePath();
    c.fill();
    c.stroke();
    // Поля каски с латунным ободком
    c.fillStyle = "#294032";
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.75;
    c.beginPath();
    c.ellipse(0, -5.0, 12.6, 3.0, 0, Math.PI * 0.04, Math.PI * 0.96);
    c.fill();
    c.stroke();
    drawCrystal(0, -10.8, 1.8, 2.4, "#e6b84c", "#5e4312", 0.7);

    // Кожаный ремень очков + 2 крупных латунных окуляра со светящимися неоново-зелёными линзами
    c.fillStyle = "#4f321d";
    c.fillRect(-10.4, -3.4, 20.8, 3.2);
    c.fillStyle = "#e6b84c";
    c.fillRect(-1.8, -2.5, 3.6, 1.6);
    for (const s of [-1, 1]) {
      const gx = s * 4.5;
      const gy = -1.8;
      drawGlow(gx, gy, 5.6, "rgba(128, 237, 153, 0.52)");
      c.fillStyle = radGrad(gx - 1.0, gy - 1.0, 0.6, gx, gy, 3.6, "#d9ffe3", "#80ed99", "#2c9e4b");
      c.strokeStyle = "#e6b84c";
      c.lineWidth = 1.85;
      c.beginPath();
      c.arc(gx, gy, 3.7, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      // Стеклянный блик на линзе
      c.fillStyle = "rgba(255, 255, 255, 0.82)";
      c.beginPath();
      c.arc(gx - 1.2, gy - 1.2, 1.05, 0, Math.PI * 2);
      c.fill();
    }

    // Кожаная маска-респиратор с железной решёткой, 2 латунными планками и 2 боковыми фильтрами!
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 6.6, 4.4);
      c.rotate(s * 0.55);
      c.fillStyle = "#e6b84c";
      c.strokeStyle = "#3d2612";
      c.lineWidth = 1.0;
      drawRoundRect(-2.1, -2.6, 4.2, 5.2, 1.3);
      c.fill();
      c.stroke();
      c.restore();
    }
    c.fillStyle = "#4f321d";
    c.strokeStyle = "#22140a";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-5.2, 1.4);
    c.lineTo(5.2, 1.4);
    c.lineTo(3.8, 7.6);
    c.lineTo(0, 8.8);
    c.lineTo(-3.8, 7.6);
    c.closePath();
    c.fill();
    c.stroke();
    // Железная решётка респиратора + 2 золотые горизонтальные планки
    c.fillStyle = "#1d232b";
    c.fillRect(-3.0, 2.4, 6.0, 4.4);
    c.fillStyle = "#e6b84c";
    c.fillRect(-2.6, 3.3, 5.2, 0.95);
    c.fillRect(-2.6, 5.1, 5.2, 0.95);
  }

  c.restore();
}

function drawItemIcon(context, icon, color, x, y, size) {
  if (!context || !(size > 0)) return;
  const c = context;
  c.save();
  c.translate(x, y);
  const s = size / 24;
  c.scale(s, s);
  c.lineWidth = 1.8;
  c.lineJoin = "round";
  c.lineCap = "round";
  c.strokeStyle = "#171015";

  const drawDiamond = (dx, dy, rx, ry, fill, stroke = "#171015", lw = 1.4) => {
    c.beginPath();
    c.moveTo(dx, dy - ry);
    c.lineTo(dx + rx, dy);
    c.lineTo(dx, dy + ry);
    c.lineTo(dx - rx, dy);
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.stroke();
    }
  };

  if (icon === "spring") {
    // 1. Заводная Пружина — латунная часовая спираль + шестерня + заводной ключ
    c.fillStyle = "#b86b35";
    c.beginPath();
    c.arc(0, 7.5, 4.5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#171015";
    c.lineWidth = 4.4;
    for (const cy of [4, -0.5, -5]) {
      c.beginPath();
      c.ellipse(0, cy, 8.2, 2.7, 0.14, 0, Math.PI * 2);
      c.stroke();
    }
    c.strokeStyle = "#ffd166";
    c.lineWidth = 2.4;
    for (const cy of [4, -0.5, -5]) {
      c.beginPath();
      c.ellipse(0, cy, 8.2, 2.7, 0.14, 0, Math.PI * 2);
      c.stroke();
    }
    // Заводной барашек сверху
    c.strokeStyle = "#171015";
    c.fillStyle = "#e6b84c";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(-3.5, -9.8, 2.6, 0, Math.PI * 2);
    c.arc(3.5, -9.8, 2.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(0, -1, 2.2, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "star") {
    // 2. Печать Пепла — 8-лучевая чугунно-золотая алхимическая печать с рубином
    c.fillStyle = "#2b303c";
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? 11.2 : 6.6;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      i === 0 ? c.moveTo(px, py) : c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 0, 7.6, 0, Math.PI * 2);
    c.stroke();
    drawDiamond(0, 0, 4.6, 5.4, color, "#171015", 1.3);
    drawDiamond(0, -0.4, 2.0, 2.4, "#fff3b0", null);
  } else if (icon === "eye") {
    // 3. Тройная Линза — 3 голубые линзы в латунной оправе треугольником
    const pts = [[0, -5.6], [-5.8, 4.2], [5.8, 4.2]];
    c.strokeStyle = "#8c6222";
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(0, 0.5);
    for (const [px, py] of pts) {
      c.moveTo(0, 0.5);
      c.lineTo(px, py);
    }
    c.stroke();
    for (const [px, py] of pts) {
      c.fillStyle = "#e6b84c";
      c.strokeStyle = "#171015";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(px, py, 5.2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = color;
      c.beginPath();
      c.arc(px, py, 3.6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(px - 1.3, py - 1.3, 1.2, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(0, 0.5, 1.8, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "amber") {
    // 4. Янтарный Клей — гранёный кристалл янтаря в оправе со стекающими каплями смолы
    c.fillStyle = "#f4a261";
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(8.5, -2.5);
    c.lineTo(6.2, 7.2);
    c.lineTo(-6.2, 7.2);
    c.lineTo(-8.5, -2.5);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, -1.5, 4.2, 5.4, "#ffb703", "#b45309", 1.1);
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(-2.2, -4.0, 2.0, 0, Math.PI * 2);
    c.fill();
    // Бронзовая оправа снизу и вязкие капли
    c.fillStyle = "#8c6222";
    drawRoundRect(c, -6.5, 6.2, 13, 3.4, 1.2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ffb703";
    c.beginPath();
    c.ellipse(-8.0, 4.2, 2.2, 3.0, 0.2, 0, Math.PI * 2);
    c.ellipse(8.2, 6.0, 1.8, 2.6, -0.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "spoon") {
    // 5. Магнитный Компас — латунный компас с ушком и фиолетовой магнитной стрелкой
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, -10.5, 2.4, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#e6b84c";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(0, 1, 9.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#18122b";
    c.beginPath();
    c.arc(0, 1, 7.4, 0, Math.PI * 2);
    c.fill();
    // Стрелка компаса (север — фиолетовый, юг — сталь)
    c.save();
    c.translate(0, 1);
    c.rotate(-0.45);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -6.6);
    c.lineTo(2.5, 0);
    c.lineTo(-2.5, 0);
    c.closePath();
    c.fill();
    c.fillStyle = "#cbd5e1";
    c.beginPath();
    c.moveTo(0, 6.6);
    c.lineTo(2.5, 0);
    c.lineTo(-2.5, 0);
    c.closePath();
    c.fill();
    c.fillStyle = "#ffd166";
    c.beginPath();
    c.arc(0, 0, 1.7, 0, Math.PI * 2);
    c.fill();
    c.restore();
  } else if (icon === "arrow") {
    // 6. Хрустальная Игла — гранёная розовая игла с золотым ушком и витком света
    c.save();
    c.rotate(-0.78);
    // Золотое игольное ушко
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.2;
    c.beginPath();
    c.ellipse(0, 9.0, 2.2, 3.6, 0, 0, Math.PI * 2);
    c.stroke();
    // Хрустальный стержень и остриё
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, -12.5);
    c.lineTo(3.2, -3.5);
    c.lineTo(1.7, 6.2);
    c.lineTo(-1.7, 6.2);
    c.lineTo(-3.2, -3.5);
    c.closePath();
    c.fill();
    c.stroke();
    // Блик и виток розовой энергии
    c.strokeStyle = "#ffd6e0";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-4.8, 2.0);
    c.quadraticCurveTo(0, -1.5, 4.8, -4.5);
    c.stroke();
    c.restore();
  } else if (icon === "kilncore") {
    // 7. Сердце Горнила — обсидиановая клетка-решётка с пылающим ядром внутри
    c.fillStyle = "#2b303c";
    drawRoundRect(c, -8.8, -8.8, 17.6, 17.6, 4.2);
    c.fill();
    c.stroke();
    drawDiamond(0, 0, 6.8, 7.6, "#ff6b00", "#171015", 1.2);
    drawDiamond(0, 0, 3.4, 4.2, "#fff3b0", null);
    // Кованые прутья клетки и золотые ободки сверху/снизу
    c.strokeStyle = "#171015";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-4.6, -8.4);
    c.lineTo(-4.6, 8.4);
    c.moveTo(4.6, -8.4);
    c.lineTo(4.6, 8.4);
    c.stroke();
    c.fillStyle = "#e6b84c";
    drawRoundRect(c, -9.2, -10.4, 18.4, 3.0, 1.2);
    c.fill();
    c.stroke();
    drawRoundRect(c, -9.2, 7.4, 18.4, 3.0, 1.2);
    c.fill();
    c.stroke();
  } else if (icon === "wings") {
    // 8. Крылья Ветра — многоперьевые белые крылья с золотым центральным гребнем
    for (const s of [-1, 1]) {
      c.fillStyle = color;
      c.strokeStyle = "#171015";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(s * 2, 0);
      c.quadraticCurveTo(s * 10, -11, s * 11.5, -5.5);
      c.lineTo(s * 8.5, -1.5);
      c.lineTo(s * 10.5, 1.0);
      c.lineTo(s * 7.2, 3.6);
      c.lineTo(s * 8.5, 6.4);
      c.quadraticCurveTo(s * 4.5, 7.2, s * 2, 3.2);
      c.closePath();
      c.fill();
      c.stroke();
    }
    drawDiamond(0, 1, 2.8, 4.8, "#e6b84c", "#171015", 1.3);
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, 1, 1.3, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "heart") {
    // 9. Сердцевина Дуба — древесное кольцо-кора вокруг алого живого сердца с побегами
    c.fillStyle = "#6b4226";
    c.beginPath();
    c.arc(0, 1.2, 9.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#3d2415";
    c.beginPath();
    c.arc(0, 1.2, 7.0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 6.6);
    c.bezierCurveTo(-7.2, 1.8, -7.2, -5.0, 0, -1.4);
    c.bezierCurveTo(7.2, -5.0, 7.2, 1.8, 0, 6.6);
    c.fill();
    c.stroke();
    // Зелёные дубовые листочки сверху
    c.fillStyle = "#52b788";
    c.beginPath();
    c.ellipse(-3.5, -8.8, 3.4, 2.0, -0.45, 0, Math.PI * 2);
    c.ellipse(3.5, -8.8, 3.4, 2.0, 0.45, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "crown") {
    // 10. Солнечная Диадема — золотая корона с солнечными лучами и сияющим диском
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-10, 7.5);
    c.lineTo(-10.5, -3.5);
    c.lineTo(-5.2, 1.2);
    c.lineTo(-3.2, -7.2);
    c.lineTo(0, -11.2);
    c.lineTo(3.2, -7.2);
    c.lineTo(5.2, 1.2);
    c.lineTo(10.5, -3.5);
    c.lineTo(10, 7.5);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#b45309";
    c.fillRect(-9.2, 4.4, 18.4, 2.4);
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(0, 0.2, 3.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "flame") {
    // 11. Угольный Очаг — чугунная жаровня с углями и двухслойным пламенем
    c.fillStyle = "#2b303c";
    c.beginPath();
    c.moveTo(-9.5, 2.5);
    c.lineTo(9.5, 2.5);
    c.lineTo(7.2, 8.8);
    c.lineTo(-7.2, 8.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#b86b35";
    c.fillRect(-10, 1.4, 20, 2.4);
    c.strokeRect(-10, 1.4, 20, 2.4);
    // Пламя из очага
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -11.5);
    c.quadraticCurveTo(9, -3.5, 6.2, 2.0);
    c.lineTo(-6.2, 2.0);
    c.quadraticCurveTo(-9, -3.5, 0, -11.5);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#ffe066";
    c.beginPath();
    c.moveTo(0, -6.2);
    c.quadraticCurveTo(4.2, -1.5, 2.8, 1.8);
    c.lineTo(-2.8, 1.8);
    c.quadraticCurveTo(-4.2, -1.5, 0, -6.2);
    c.closePath();
    c.fill();
  } else if (icon === "ring") {
    // 12. Кольцо Выдоха — золотое кольцо с крылышками и изумрудным камнем ветра
    c.strokeStyle = "#171015";
    c.lineWidth = 5.4;
    c.beginPath();
    c.arc(0, 2.4, 7.2, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 3.0;
    c.beginPath();
    c.arc(0, 2.4, 7.2, 0, Math.PI * 2);
    c.stroke();
    // Крылышки по бокам камня
    c.fillStyle = "#d8f3dc";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.3;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(s * 3.2, -4.5);
      c.lineTo(s * 9.8, -8.5);
      c.lineTo(s * 7.8, -3.2);
      c.closePath();
      c.fill();
      c.stroke();
    }
    drawDiamond(0, -5.6, 3.8, 4.4, color, "#171015", 1.4);
    drawDiamond(0, -6.0, 1.5, 1.8, "#d8f3dc", null);
  } else if (icon === "flask") {
    // 13. Сосуд Пламени — пузатая фляга в бронзовой оплётке с ручкой и огненным эликсиром
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(7.2, 1.2, 3.4, -Math.PI * 0.5, Math.PI * 0.5);
    c.stroke();
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(0, 3.2, 7.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // Бронзовый пояс-решётка и горлышко с пробкой
    c.strokeStyle = "#8c6222";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-7.2, 3.2);
    c.lineTo(7.2, 3.2);
    c.stroke();
    c.fillStyle = "#b86b35";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.fillRect(-3.4, -7.2, 6.8, 4.2);
    c.strokeRect(-3.4, -7.2, 6.8, 4.2);
    c.fillStyle = "#6b4226";
    c.fillRect(-2.4, -10.5, 4.8, 3.4);
    c.strokeRect(-2.4, -10.5, 4.8, 3.4);
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(-2.6, 0.8, 2.0, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "shield") {
    // 14. Железный Панцирь — стальная кираса со слоистыми пластинами и рунным камнем
    c.fillStyle = "#8d99ae";
    c.beginPath();
    c.moveTo(-8.5, -8.5);
    c.lineTo(-4.0, -9.8);
    c.lineTo(0, -7.2);
    c.lineTo(4.0, -9.8);
    c.lineTo(8.5, -8.5);
    c.lineTo(10.0, -2.5);
    c.lineTo(7.4, 8.8);
    c.lineTo(0, 10.6);
    c.lineTo(-7.4, 8.8);
    c.lineTo(-10.0, -2.5);
    c.closePath();
    c.fill();
    c.stroke();
    // Центральное ребро и поясные пластины
    c.strokeStyle = "#495057";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(0, -6.5);
    c.lineTo(0, 9.5);
    c.moveTo(-7.6, 3.4);
    c.lineTo(7.6, 3.4);
    c.stroke();
    drawDiamond(0, -1.6, 2.8, 3.6, "#90e0ef", "#171015", 1.2);
  } else if (icon === "crossbow") {
    // 15. Обсидиановый Клык — выразительный изогнутый гранёный клык с чётким контуром, золотой оправой и алой руной
    // Тело клыка с градиентом вулканического стекла (хорошо читается и на тёмном HUD, и на светлом фоне)
    const fGrad = c.createLinearGradient(7, -8, -8, 10);
    fGrad.addColorStop(0, "#5c497d");
    fGrad.addColorStop(0.42, "#322449");
    fGrad.addColorStop(1, "#1a1326");
    c.fillStyle = fGrad;
    c.strokeStyle = "#c4b5fd";
    c.lineWidth = 1.35;
    c.beginPath();
    c.moveTo(-0.5, -7.8);
    c.lineTo(8.4, -3.6);
    c.quadraticCurveTo(7.4, 6.2, -7.8, 10.4);
    c.quadraticCurveTo(0.4, 3.2, -0.5, -7.8);
    c.closePath();
    c.fill();
    c.stroke();

    // Гранёный световой скос вдоль внешней режущей дуги клыка
    c.fillStyle = "rgba(196, 181, 253, 0.38)";
    c.beginPath();
    c.moveTo(4.2, -5.2);
    c.lineTo(8.0, -3.4);
    c.quadraticCurveTo(6.6, 5.2, -6.8, 9.6);
    c.quadraticCurveTo(3.2, 3.4, 4.2, -5.2);
    c.closePath();
    c.fill();

    // Алая светящаяся руна-трещина вдоль изгиба клыка
    c.strokeStyle = "#ff2a5f";
    c.lineWidth = 1.9;
    c.beginPath();
    c.moveTo(2.4, -4.4);
    c.quadraticCurveTo(2.6, 2.2, -3.6, 7.2);
    c.stroke();
    c.strokeStyle = "#ffb3c6";
    c.lineWidth = 0.75;
    c.beginPath();
    c.moveTo(2.3, -4.0);
    c.quadraticCurveTo(2.4, 2.0, -3.2, 6.8);
    c.stroke();

    // Золотая фигурная коронка-оправа с лапками и рубином у основания клыка
    c.save();
    c.translate(4.2, -6.6);
    c.rotate(0.42);
    c.fillStyle = "#e6b84c";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.35;
    drawRoundRect(c, -5.8, -3.2, 11.6, 4.6, 1.6);
    c.fill();
    c.stroke();
    // Подвесное колечко сверху оправы
    c.strokeStyle = "#ffd166";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, -4.6, 1.8, 0, Math.PI * 2);
    c.stroke();
    // Рубин в центре золотой оправы
    drawDiamond(0, -0.9, 1.8, 1.9, "#ff2a5f", "#171015", 0.9);
    c.restore();

    // Острая алая искра крита на самом кончике клыка
    drawDiamond(-8.2, 10.2, 2.3, 2.6, "#ff2a5f", "#ffe5ec", 0.7);
  } else if (icon === "bolt") {
    // 16. Катушка Искр — медная башня Теслы с 3 витками и сияющим разрядником
    c.fillStyle = "#2b303c";
    drawRoundRect(c, -7.5, 6.8, 15, 3.4, 1.2);
    c.fill();
    c.stroke();
    c.fillStyle = "#b86b35";
    c.fillRect(-3.0, -4.2, 6.0, 11.2);
    c.strokeRect(-3.0, -4.2, 6.0, 11.2);
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.0;
    for (const cy of [-1.2, 1.8, 4.8]) {
      c.beginPath();
      c.moveTo(-5.6, cy);
      c.lineTo(5.6, cy);
      c.stroke();
    }
    // Верхний шар-разрядник и искры
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, -6.8, 4.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, -6.8, 1.7, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#7dd3fc";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-9.5, -8.5);
    c.lineTo(-6.2, -6.2);
    c.lineTo(-8.2, -3.6);
    c.moveTo(9.5, -8.5);
    c.lineTo(6.2, -6.2);
    c.lineTo(8.2, -3.6);
    c.stroke();
  } else if (icon === "scythe") {
    // 17. Ржавый Монолит — расколотый каменный обелиск с ржавыми скобами и багровым разломом
    c.fillStyle = "#433c44";
    c.beginPath();
    c.moveTo(-6.4, 10.2);
    c.lineTo(-5.2, -1.0);
    c.lineTo(5.6, 1.2);
    c.lineTo(6.4, 10.2);
    c.closePath();
    c.fill();
    c.stroke();
    // Парящая отколотая верхушка
    c.fillStyle = "#7c3a27";
    c.beginPath();
    c.moveTo(0.8, -11.4);
    c.lineTo(6.2, -3.8);
    c.lineTo(-4.8, -5.2);
    c.closePath();
    c.fill();
    c.stroke();
    // Ржавая скоба и багровый разлом между половинами
    c.strokeStyle = color;
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(-7.2, -3.0);
    c.lineTo(0, -1.6);
    c.lineTo(7.4, -0.6);
    c.stroke();
    c.fillStyle = "#7c3a27";
    c.fillRect(-6.0, 5.2, 12.0, 2.6);
    c.strokeRect(-6.0, 5.2, 12.0, 2.6);
  } else if (icon === "ice") {
    // 18. Око Ледника — ледяное око с вертикальным зрачком в 6-лучевой короне кристаллов
    c.fillStyle = "#caf0f8";
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const r = k % 2 === 0 ? 11.4 : 9.4;
      c.save();
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(2.4, -5.5);
      c.lineTo(-2.4, -5.5);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 0, 6.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#023e8a";
    c.beginPath();
    c.ellipse(0, 0, 2.3, 5.0, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(-2.0, -2.0, 1.5, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "aegis") {
    // 19. Печать Феникса — золотой щит-медальон с раскрытыми огненными крыльями
    for (const s of [-1, 1]) {
      c.fillStyle = "#ff7b00";
      c.beginPath();
      c.moveTo(s * 5.2, -2.0);
      c.lineTo(s * 11.6, -7.2);
      c.lineTo(s * 9.8, 0.2);
      c.lineTo(s * 11.0, 4.4);
      c.lineTo(s * 5.2, 4.6);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -10.8);
    c.lineTo(6.8, -5.8);
    c.lineTo(5.6, 4.8);
    c.lineTo(0, 10.8);
    c.lineTo(-5.6, 4.8);
    c.lineTo(-6.8, -5.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#fff3b0";
    c.beginPath();
    c.arc(0, -0.5, 3.2, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "butterfly") {
    // 20. Плащ Мотылька — изумрудный плащ-крылья с воротником, застёжкой и 4 глазками
    c.fillStyle = "#1f6e50";
    c.beginPath();
    c.moveTo(0, -8.5);
    c.lineTo(10.5, -5.2);
    c.lineTo(9.2, 4.0);
    c.lineTo(5.0, 10.2);
    c.lineTo(0, 5.2);
    c.lineTo(-5.0, 10.2);
    c.lineTo(-9.2, 4.0);
    c.lineTo(-10.5, -5.2);
    c.closePath();
    c.fill();
    c.stroke();
    for (const s of [-1, 1]) {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(s * 5.8, -1.6, 2.8, 2.2, s * 0.3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fff3b0";
      c.beginPath();
      c.arc(s * 5.8, -1.6, 1.1, 0, Math.PI * 2);
      c.fill();
    }
    drawDiamond(0, -7.2, 2.8, 2.4, "#e6b84c", "#171015", 1.3);
  } else if (icon === "orb") {
    // 21. Хроно-Ядро — фиолетовый кристалл в двойном золотом гироскопе
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.0;
    c.save();
    c.rotate(0.5);
    c.beginPath();
    c.ellipse(0, 0, 10.4, 4.6, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    c.save();
    c.rotate(-0.5);
    c.beginPath();
    c.ellipse(0, 0, 10.4, 4.6, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    drawDiamond(0, 0, 5.2, 7.2, color, "#171015", 1.5);
    drawDiamond(0, 0, 2.2, 3.2, "#ffffff", null);
  } else if (icon === "tarrasque") {
    // 22. Живое Сердце — пульсирующее алое сердце с золотыми артериями и обручем
    c.fillStyle = "#e6b84c";
    c.fillRect(-4.6, -10.8, 3.2, 5.5);
    c.strokeRect(-4.6, -10.8, 3.2, 5.5);
    c.fillRect(1.6, -10.2, 2.8, 5.0);
    c.strokeRect(1.6, -10.2, 2.8, 5.0);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 10.4);
    c.bezierCurveTo(-11.5, 2.8, -11.5, -8.5, 0, -3.2);
    c.bezierCurveTo(11.5, -8.5, 11.5, 2.8, 0, 10.4);
    c.fill();
    c.stroke();
    c.strokeStyle = "#ffd166";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-6.2, 0.5);
    c.lineTo(6.2, 0.5);
    c.moveTo(0, -3.8);
    c.lineTo(0, 6.6);
    c.stroke();
  } else if (icon === "parasite") {
    // 23. Семя Раскола — расколотый стручок со светящейся трещиной и 2 боковыми осколками
    c.fillStyle = "#b5523b";
    c.beginPath();
    c.ellipse(-3.6, 0.5, 4.6, 8.2, -0.22, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.ellipse(3.6, 0.5, 4.6, 8.2, 0.22, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    drawDiamond(0, 0.5, 3.2, 5.8, "#ffd166", "#ff7b00", 1.1);
    for (const s of [-1, 1]) {
      c.fillStyle = "#ffd166";
      c.strokeStyle = "#171015";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 11.5, -4.5);
      c.lineTo(s * 6.5, -1.5);
      c.lineTo(s * 7.8, -6.2);
      c.closePath();
      c.fill();
      c.stroke();
    }
  } else if (icon === "venom") {
    // 24. Шип Паслёна — острый тёмно-зелёный шип с бутоном и кислотной каплей яда
    c.fillStyle = "#2d1638";
    c.beginPath();
    c.ellipse(-4.5, 6.8, 3.8, 2.4, -0.35, 0, Math.PI * 2);
    c.ellipse(4.5, 6.8, 3.8, 2.4, 0.35, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#1b4332";
    c.beginPath();
    c.moveTo(0, -10.5);
    c.quadraticCurveTo(5.6, -0.5, 4.6, 8.6);
    c.lineTo(-4.6, 8.6);
    c.quadraticCurveTo(-5.6, -0.5, 0, -10.5);
    c.closePath();
    c.fill();
    c.stroke();
    // Ядовитое остриё и капля яда
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -10.5);
    c.lineTo(2.4, -3.0);
    c.lineTo(-2.4, -3.0);
    c.closePath();
    c.fill();
    c.beginPath();
    c.arc(6.6, -7.2, 2.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "mantle") {
    // 25. Эфирный Плащ — парящая голубая мантия с золотой фибулой и щитовым кольцом
    c.strokeStyle = "#e0fbfc";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, 0.5, 10.2, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-4.8, -7.6);
    c.lineTo(4.8, -7.6);
    c.lineTo(8.2, 8.2);
    c.quadraticCurveTo(0, 10.4, -8.2, 8.2);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, -4.6, 2.6, 3.0, "#e6b84c", "#171015", 1.2);
  } else if (icon === "orbit") {
    // 26. Орбитальный Клинок — стальной серповидный клинок на золотой орбите
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(0, 0, 9.8, 5.2, -0.45, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.arc(0, 0, 2.2, 0, Math.PI * 2);
    c.fill();
    // Сам стальной клинок-полумесяц на дуге
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-8.2, -7.2);
    c.quadraticCurveTo(2.5, -12.5, 9.8, -4.5);
    c.quadraticCurveTo(1.5, -7.2, -4.8, -3.5);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (icon === "mask") {
    // 27. Маска Фантома — изящная фарфоровая маска с прорезями, бирюзовыми искрами и ромбом на лбу
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -10.8);
    c.quadraticCurveTo(9.2, -9.2, 8.4, 1.2);
    c.quadraticCurveTo(6.2, 8.2, 0, 11.0);
    c.quadraticCurveTo(-6.2, 8.2, -8.4, 1.2);
    c.quadraticCurveTo(-9.2, -9.2, 0, -10.8);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, -6.8, 1.8, 2.4, "#e6b84c", "#171015", 1.0);
    for (const s of [-1, 1]) {
      c.fillStyle = "#140c12";
      c.beginPath();
      c.ellipse(s * 3.6, -1.2, 2.6, 1.6, s * -0.25, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#72efdd";
      c.beginPath();
      c.arc(s * 3.6, -1.2, 0.9, 0, Math.PI * 2);
      c.fill();
    }
  } else if (icon === "hourglass") {
    // 28. Песочные Часы — латунная рама, стекло и золотисто-бирюзовый песок
    c.fillStyle = "#e6b84c";
    drawRoundRect(c, -8.5, -10.8, 17, 2.8, 1.0);
    c.fill();
    c.stroke();
    drawRoundRect(c, -8.5, 8.0, 17, 2.8, 1.0);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(223, 246, 255, 0.35)";
    c.beginPath();
    c.moveTo(-6.4, -8.0);
    c.lineTo(6.4, -8.0);
    c.lineTo(1.2, 0);
    c.lineTo(6.4, 8.0);
    c.lineTo(-6.4, 8.0);
    c.lineTo(-1.2, 0);
    c.closePath();
    c.fill();
    c.stroke();
    // Песок сверху и снизу + струйка
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-4.4, -6.2);
    c.lineTo(4.4, -6.2);
    c.lineTo(0, -0.6);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(-5.0, 7.6);
    c.lineTo(5.0, 7.6);
    c.lineTo(0, 2.2);
    c.closePath();
    c.fill();
    c.strokeStyle = "#72efdd";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, -0.6);
    c.lineTo(0, 5.5);
    c.stroke();
  } else if (icon === "magnet") {
    // 29. Магнит Бездны — алая подкова со стальными наконечниками и силовой дугой
    c.strokeStyle = "#171015";
    c.lineWidth = 6.8;
    c.beginPath();
    c.arc(0, -1.5, 7.0, Math.PI, 0);
    c.lineTo(7.0, 6.2);
    c.moveTo(-7.0, -1.5);
    c.lineTo(-7.0, 6.2);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 4.2;
    c.beginPath();
    c.arc(0, -1.5, 7.0, Math.PI, 0);
    c.lineTo(7.0, 6.2);
    c.moveTo(-7.0, -1.5);
    c.lineTo(-7.0, 6.2);
    c.stroke();
    c.fillStyle = "#cbd5e1";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.4;
    c.fillRect(-9.5, 5.2, 5.0, 4.2);
    c.strokeRect(-9.5, 5.2, 5.0, 4.2);
    c.fillRect(4.5, 5.2, 5.0, 4.2);
    c.strokeRect(4.5, 5.2, 5.0, 4.2);
    c.strokeStyle = "#ffccd5";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-3.8, 7.4);
    c.lineTo(0, 5.6);
    c.lineTo(3.8, 7.4);
    c.stroke();
  } else if (icon === "prism") {
    // 30. Призма — хрустальный треугольник с входящим лучом и радужным спектром
    c.strokeStyle = "#ffffff";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-11.5, 2.5);
    c.lineTo(-4.0, 0.2);
    c.stroke();
    const spec = ["#ff4d6d", "#ffd166", "#72efdd"];
    spec.forEach((scol, idx) => {
      c.strokeStyle = scol;
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(3.8, 0.2);
      c.lineTo(11.5, -3.2 + idx * 3.8);
      c.stroke();
    });
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(0, -10.5);
    c.lineTo(9.2, 7.8);
    c.lineTo(-9.2, 7.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = "#ffffff";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, -6.2);
    c.lineTo(4.0, 5.2);
    c.stroke();
  } else if (icon === "frostcore") {
    // 31. Ледяное Ядро — гранёный сапфировый кристалл в морозном кольце с осколками
    c.strokeStyle = "#caf0f8";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 0, 9.6, 0, Math.PI * 2);
    c.stroke();
    drawDiamond(0, 0, 6.8, 9.8, color, "#171015", 1.6);
    drawDiamond(0, 0, 3.0, 4.8, "#e0fbfc", null);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      drawDiamond(Math.cos(a) * 9.2, Math.sin(a) * 9.2, 1.8, 1.8, "#caf0f8", "#171015", 0.9);
    }
  } else if (icon === "lantern") {
    // 32. Фонарь Душ — кованый готический фонарь с куполом, кольцом и огоньком души
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, -10.2, 2.2, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#2b303c";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, -8.5);
    c.lineTo(7.8, -4.4);
    c.lineTo(-7.8, -4.4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(199, 125, 255, 0.35)";
    c.fillRect(-5.6, -4.4, 11.2, 11.6);
    c.strokeRect(-5.6, -4.4, 11.2, 11.6);
    c.fillStyle = "#2b303c";
    drawRoundRect(c, -7.2, 7.0, 14.4, 3.0, 1.0);
    c.fill();
    c.stroke();
    // Огонёк души внутри
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -2.2);
    c.quadraticCurveTo(4.0, 1.8, 0, 5.6);
    c.quadraticCurveTo(-4.0, 1.8, 0, -2.2);
    c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, 2.0, 1.4, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "boots") {
    // 33. Динамо-Сапоги — тяжёлый сапог со стальным мыском, медным ободом и крылом-молнией
    c.fillStyle = "#1e3a5f";
    c.beginPath();
    c.moveTo(-6.5, -9.2);
    c.lineTo(1.8, -9.2);
    c.lineTo(1.8, 1.2);
    c.lineTo(9.4, 3.6);
    c.lineTo(9.4, 8.8);
    c.lineTo(-6.5, 8.8);
    c.closePath();
    c.fill();
    c.stroke();
    // Медный обод и стальной мысок
    c.fillStyle = "#b86b35";
    c.fillRect(-6.5, -4.8, 8.3, 2.8);
    c.strokeRect(-6.5, -4.8, 8.3, 2.8);
    c.fillStyle = "#cbd5e1";
    c.beginPath();
    c.arc(7.4, 6.2, 2.4, -Math.PI / 2, Math.PI / 2);
    c.fill();
    // Крыло-молния сзади сапога
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-6.5, -2.5);
    c.lineTo(-11.4, -7.2);
    c.lineTo(-8.8, -1.0);
    c.lineTo(-11.0, 1.8);
    c.lineTo(-6.5, 2.5);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (icon === "mirror_charm") {
    // 34. Зеркальный Оберег — серебряный овальный амулет-зеркало с бликом и самоцветами
    c.strokeStyle = "#cbd5e1";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, -10.5, 2.1, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#cbd5e1";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(0, 1.0, 7.8, 9.6, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(0, 1.0, 5.4, 7.2, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#ffffff";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-3.0, -2.5);
    c.lineTo(2.4, 3.6);
    c.stroke();
    drawDiamond(0, -8.2, 1.6, 1.8, "#34d399", "#171015", 0.9);
  } else if (icon === "bellows") {
    // 35. Монетный Мех — кожаный мешок с золотой перевязью и высыпающимися монетами
    for (const [cx, cy] of [[-4.2, -7.4], [0.5, -9.2], [4.6, -7.0]]) {
      c.fillStyle = "#ffd12e";
      c.beginPath();
      c.arc(cx, cy, 2.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.fillStyle = "#8c5828";
    c.beginPath();
    c.moveTo(-4.6, -5.2);
    c.lineTo(4.6, -5.2);
    c.quadraticCurveTo(10.0, 1.5, 7.2, 8.8);
    c.quadraticCurveTo(0, 11.0, -7.2, 8.8);
    c.quadraticCurveTo(-10.0, 1.5, -4.6, -5.2);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#e6b84c";
    c.fillRect(-5.0, -5.8, 10.0, 2.6);
    c.strokeRect(-5.0, -5.8, 10.0, 2.6);
    c.fillStyle = color;
    c.font = "800 9.5px Rubik, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("$", 0, 3.2);
  } else if (icon === "filter") {
    // 36. Сапфировый Фильтр — латунная воронка с сапфиром внутри и каплей маны снизу
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.moveTo(-9.5, -8.5);
    c.lineTo(9.5, -8.5);
    c.lineTo(2.6, 0.8);
    c.lineTo(2.6, 6.2);
    c.lineTo(-2.6, 6.2);
    c.lineTo(-2.6, 0.8);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, -6.2, 5.2, 3.0, color, "#171015", 1.2);
    // Капля чистой маны снизу
    c.fillStyle = "#bae6fd";
    c.beginPath();
    c.moveTo(0, 7.0);
    c.quadraticCurveTo(3.0, 10.2, 0, 11.6);
    c.quadraticCurveTo(-3.0, 10.2, 0, 7.0);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (icon === "crystal_crown") {
    // 37. Хрустальная Корона — острая хрупкая хрустальная корона с алым кристаллом риска
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-9.6, 7.2);
    c.lineTo(-10.8, -5.2);
    c.lineTo(-5.0, 0.5);
    c.lineTo(0, -11.2);
    c.lineTo(5.0, 0.5);
    c.lineTo(10.8, -5.2);
    c.lineTo(9.6, 7.2);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#94a3b8";
    c.fillRect(-9.2, 4.4, 18.4, 2.8);
    drawDiamond(0, 0.2, 2.8, 3.8, "#fb7185", "#171015", 1.2);
  } else if (icon === "scales") {
    // 38. Весы Менялы — золотые весы с чашами и стопками монет
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(0, -10.2);
    c.lineTo(0, 9.2);
    c.moveTo(-9.2, -5.6);
    c.lineTo(9.2, -3.2);
    c.moveTo(-5.6, 9.2);
    c.lineTo(5.6, 9.2);
    c.stroke();
    // Левая и правая чаши с монетами
    c.strokeStyle = "#8c6222";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-8.2, -5.4);
    c.lineTo(-8.2, 0.8);
    c.moveTo(8.2, -3.4);
    c.lineTo(8.2, 2.8);
    c.stroke();
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(-8.2, 0.8, 4.0, 0, Math.PI);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(8.2, 2.8, 4.0, 0, Math.PI);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (icon === "fan") {
    // 39. Кремнёвый Веер — раскрытый веер из 5 стальных клинков с раскалённой кромкой
    c.fillStyle = "#2b303c";
    c.beginPath();
    c.moveTo(0, 8.8);
    c.arc(0, 8.8, 16.5, -Math.PI * 0.84, -Math.PI * 0.16);
    c.closePath();
    c.fill();
    c.stroke();
    // Раскалённая кремнёвая дуга по внешнему краю
    c.strokeStyle = color;
    c.lineWidth = 3.2;
    c.beginPath();
    c.arc(0, 8.8, 15.2, -Math.PI * 0.82, -Math.PI * 0.18);
    c.stroke();
    c.strokeStyle = "#cbd5e1";
    c.lineWidth = 1.2;
    for (const ang of [-2.24, -1.9, -1.57, -1.24, -0.9]) {
      c.beginPath();
      c.moveTo(0, 8.8);
      c.lineTo(Math.cos(ang) * 14.5, 8.8 + Math.sin(ang) * 14.5);
      c.stroke();
    }
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.arc(0, 8.2, 2.4, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "dice") {
    // 40. Шулерская Кость — игральный кубик с 5 точками и алым контуром риска
    c.fillStyle = "#fff3e6";
    drawRoundRect(c, -8.8, -8.8, 17.6, 17.6, 3.0);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 2.0;
    c.stroke();
    c.fillStyle = color;
    for (const [dx, dy] of [[-4.2, -4.2], [4.2, -4.2], [0, 0], [-4.2, 4.2], [4.2, 4.2]]) {
      c.beginPath();
      c.arc(dx, dy, 1.8, 0, Math.PI * 2);
      c.fill();
    }
  } else if (icon === "anchor") {
    // 41. Якорь Бастиона — массивный стальной якорь с золотым рым-кольцом и острыми лапами
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, -8.6, 2.6, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#171015";
    c.lineWidth = 4.6;
    c.beginPath();
    c.moveTo(0, -6.0);
    c.lineTo(0, 9.2);
    c.moveTo(-6.2, -2.5);
    c.lineTo(6.2, -2.5);
    c.stroke();
    c.beginPath();
    c.arc(0, 1.8, 7.6, 0.25, Math.PI - 0.25);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(0, -6.0);
    c.lineTo(0, 9.2);
    c.moveTo(-6.2, -2.5);
    c.lineTo(6.2, -2.5);
    c.stroke();
    c.beginPath();
    c.arc(0, 1.8, 7.6, 0.25, Math.PI - 0.25);
    c.stroke();
    // Лапы якоря
    c.fillStyle = "#cbd5e1";
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(s * 8.6, 2.2);
      c.lineTo(s * 5.2, 3.8);
      c.lineTo(s * 7.6, 6.2);
      c.closePath();
      c.fill();
    }
  } else if (icon === "potion") {
    // 42. Зелье Уменьшения — изумрудная колба с пробкой и пузырьками
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 3.6, 7.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#cbd5e1";
    c.fillRect(-3.0, -7.2, 6.0, 4.4);
    c.strokeRect(-3.0, -7.2, 6.0, 4.4);
    c.fillStyle = "#6b4226";
    c.fillRect(-2.4, -10.5, 4.8, 3.4);
    c.strokeRect(-2.4, -10.5, 4.8, 3.4);
    c.fillStyle = "#d1fae5";
    c.beginPath();
    c.arc(-2.4, 2.4, 1.8, 0, Math.PI * 2);
    c.arc(2.2, 5.2, 1.3, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "milk") {
    // 43. Склянка Ртути — пробирка в серебряных кольцах с жидкой ртутью и парящими каплями
    c.save();
    c.rotate(-0.32);
    c.fillStyle = "rgba(226, 232, 240, 0.32)";
    drawRoundRect(c, -4.4, -8.5, 8.8, 17.5, 4.4);
    c.fill();
    c.stroke();
    // Серебристая ртуть внутри нижней части пробирки
    c.fillStyle = color;
    drawRoundRect(c, -3.6, -1.2, 7.2, 9.6, 3.6);
    c.fill();
    c.fillStyle = "#ffffff";
    c.fillRect(-2.2, 0.2, 1.6, 6.2);
    // Серебряные обручи и тёмная пробка
    c.fillStyle = "#171015";
    c.fillRect(-3.4, -11.2, 6.8, 3.2);
    c.strokeStyle = "#94a3b8";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-4.8, -3.5);
    c.lineTo(4.8, -3.5);
    c.moveTo(-4.8, 4.2);
    c.lineTo(4.8, 4.2);
    c.stroke();
    c.restore();
    // Капли ртути рядом
    c.fillStyle = "#e2e8f0";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(8.2, -3.2, 2.0, 0, Math.PI * 2);
    c.arc(-8.4, 4.2, 1.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "maul") {
    // 44. Кувалда Голема — тяжёлый каменный молот с оковками и алой трещиной магмы
    c.save();
    c.rotate(-0.48);
    c.fillStyle = "#6b4226";
    c.fillRect(-1.8, -2.5, 3.6, 13.5);
    c.strokeRect(-1.8, -2.5, 3.6, 13.5);
    c.fillStyle = "#4b525c";
    drawRoundRect(c, -8.8, -9.8, 17.6, 8.2, 1.8);
    c.fill();
    c.stroke();
    c.fillStyle = color;
    c.fillRect(-8.4, -6.4, 16.8, 2.2);
    c.fillStyle = "#2b303c";
    c.fillRect(-2.0, -10.2, 4.0, 9.0);
    c.restore();
  } else if (icon === "ipecac") {
    // 45. Алхимическая Мортира — бронзовая мортира на лафете с кислотным ядром в дуле
    c.fillStyle = "#3d2415";
    drawRoundRect(c, -8.5, 4.5, 17.0, 5.2, 1.5);
    c.fill();
    c.stroke();
    c.save();
    c.translate(-0.5, 2.0);
    c.rotate(-0.55);
    c.fillStyle = "#3d424a";
    drawRoundRect(c, -5.0, -7.8, 10.0, 11.8, 2.2);
    c.fill();
    c.stroke();
    c.fillStyle = "#b86b35";
    c.fillRect(-5.8, -8.2, 11.6, 2.6);
    c.strokeRect(-5.8, -8.2, 11.6, 2.6);
    // Кислотное ядро в дуле
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, -8.6, 4.0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#d9ed92";
    c.beginPath();
    c.arc(-1.2, -9.8, 1.4, 0, Math.PI * 2);
    c.fill();
    c.restore();
  } else if (icon === "reactor") {
    // 46. Реактор Маны — техномагический цилиндр со стальными крышками и сферой маны
    c.fillStyle = "#2b303c";
    drawRoundRect(c, -8.2, -10.2, 16.4, 4.0, 1.4);
    c.fill();
    c.stroke();
    drawRoundRect(c, -8.2, 6.2, 16.4, 4.0, 1.4);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(56, 189, 248, 0.35)";
    c.fillRect(-6.4, -6.2, 12.8, 12.4);
    c.strokeRect(-6.4, -6.2, 12.8, 12.4);
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 0, 4.4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, 0, 1.8, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "leech") {
    // 47. Пиявка Бездны — изогнутая кольчатая багровая пиявка с зубастой присоской
    c.strokeStyle = "#171015";
    c.lineWidth = 7.4;
    c.beginPath();
    c.arc(0, 0.5, 6.8, 0.3, Math.PI * 1.65);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 4.6;
    c.beginPath();
    c.arc(0, 0.5, 6.8, 0.3, Math.PI * 1.65);
    c.stroke();
    // Присоска с клыками
    c.fillStyle = "#ff4d6d";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(5.6, -4.6, 3.4, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(5.6, -4.6, 1.4, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "sickle") {
    // 48. Серп Бумеранга — изогнутый золотой полумесяц-серп с рукоятью и рубином
    c.strokeStyle = "#6b4226";
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-7.2, 10.0);
    c.lineTo(-2.5, 3.8);
    c.stroke();
    c.fillStyle = "#ff4d6d";
    c.beginPath();
    c.arc(-7.6, 10.4, 2.0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = color;
    c.strokeStyle = "#171015";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-2.8, 4.0);
    c.quadraticCurveTo(-8.8, -8.5, 7.6, -9.2);
    c.quadraticCurveTo(10.8, -2.5, 6.5, 3.2);
    c.quadraticCurveTo(6.5, -4.8, 0.4, -4.6);
    c.quadraticCurveTo(-3.2, -3.5, -1.0, 3.2);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (icon === "guillotine") {
    // 49. Гильотина Пепла — тёмная рама и скошенное стально-алое лезвие
    c.strokeStyle = "#475569";
    c.lineWidth = 2.6;
    c.strokeRect(-7.8, -9.8, 15.6, 19.6);
    c.fillStyle = "#cbd5e1";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-6.2, -7.2);
    c.lineTo(6.2, -7.2);
    c.lineTo(6.2, 3.2);
    c.lineTo(-6.2, -1.6);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-6.0, -1.4);
    c.lineTo(6.0, 3.0);
    c.stroke();
  } else if (icon === "flywheel") {
    // 50. Маховик Ярости — зубчатое колесо со спицами и раскалённым ободом
    c.fillStyle = color;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      c.save();
      c.rotate(a);
      c.fillRect(-1.8, -11.4, 3.6, 3.2);
      c.strokeRect(-1.8, -11.4, 3.6, 3.2);
      c.restore();
    }
    c.strokeStyle = "#171015";
    c.lineWidth = 5.2;
    c.beginPath();
    c.arc(0, 0, 7.8, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 2.8;
    c.beginPath();
    c.arc(0, 0, 7.8, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#b86b35";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-7.2, 0);
    c.lineTo(7.2, 0);
    c.moveTo(0, -7.2);
    c.lineTo(0, 7.2);
    c.stroke();
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.arc(0, 0, 2.5, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "thorns") {
    // 51. Терновый Венец — сплетённое кольцо лоз с 8 ядовито-зелёными шипами
    c.strokeStyle = "#1b4332";
    c.lineWidth = 3.6;
    c.beginPath();
    c.arc(0, 0.5, 7.2, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      c.save();
      c.translate(0, 0.5);
      c.rotate(a);
      c.fillStyle = k % 2 ? color : "#2d6a4f";
      c.strokeStyle = "#171015";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(0, -11.4);
      c.lineTo(2.0, -6.5);
      c.lineTo(-2.0, -6.5);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
  } else if (icon === "sword") {
    // 52. Клинок Клятвы — благородный длинный меч с крылатой гардой и алым рубином
    c.save();
    c.rotate(-0.78);
    c.fillStyle = "#cbd5e1";
    c.beginPath();
    c.moveTo(0, -12.2);
    c.lineTo(2.8, -7.8);
    c.lineTo(2.2, 4.2);
    c.lineTo(-2.2, 4.2);
    c.lineTo(-2.8, -7.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, -9.2);
    c.lineTo(0, 3.2);
    c.stroke();
    // Гарда, рукоять и рубин клятвы
    c.fillStyle = "#e6b84c";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.4;
    drawRoundRect(c, -6.8, 3.6, 13.6, 2.8, 1.2);
    c.fill();
    c.stroke();
    c.fillStyle = "#2b303c";
    c.fillRect(-1.5, 6.4, 3.0, 4.5);
    c.strokeRect(-1.5, 6.4, 3.0, 4.5);
    drawDiamond(0, 5.0, 2.0, 2.2, "#ff2a5f", "#171015", 1.0);
    c.restore();
  } else if (icon === "chalice") {
    // 53. Багровый Сосуд — золотой готический кубок с багровым зельем и каплей
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.moveTo(-8.0, -8.5);
    c.lineTo(8.0, -8.5);
    c.quadraticCurveTo(7.8, 1.5, 0, 2.8);
    c.quadraticCurveTo(-7.8, 1.5, -8.0, -8.5);
    c.closePath();
    c.fill();
    c.stroke();
    // Багровое содержимое сверху и стекающая капля
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(0, -7.6, 6.8, 2.4, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(6.6, -3.5, 1.8, 0, Math.PI * 2);
    c.fill();
    // Ножка и подставка кубка
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.8;
    c.beginPath();
    c.moveTo(0, 2.8);
    c.lineTo(0, 9.6);
    c.moveTo(-5.2, 9.6);
    c.lineTo(5.2, 9.6);
    c.stroke();
  } else if (icon === "spider") {
    // 54. Четырёхгранная Линза — латунный оптический крест с 4 бирюзовыми линзами ромбом
    const pts4 = [[0, -6.4], [0, 6.4], [-6.4, 0], [6.4, 0]];
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(-6.4, 0);
    c.lineTo(6.4, 0);
    c.moveTo(0, -6.4);
    c.lineTo(0, 6.4);
    c.stroke();
    for (const [px, py] of pts4) {
      c.fillStyle = "#e6b84c";
      c.strokeStyle = "#171015";
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(px, py, 4.2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = color;
      c.beginPath();
      c.arc(px, py, 2.8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(px - 1.0, py - 1.0, 0.9, 0, Math.PI * 2);
      c.fill();
    }
    drawDiamond(0, 0, 2.2, 2.2, "#ffffff", "#171015", 1.0);
  } else if (icon === "forge_greed") {
    // Золото (Печать Алчности): стопка и крупная чеканная золотая монета
    c.fillStyle = "#b37400";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(-3.5, 5.2, 6.2, 2.8, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#f4b400";
    c.beginPath();
    c.ellipse(-3.5, 3.0, 6.2, 2.8, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ffd166";
    c.beginPath();
    c.arc(2.5, -1.2, 7.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#b37400";
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(2.5, -1.2, 4.9, 0, Math.PI * 2);
    c.stroke();
    drawDiamond(2.5, -1.2, 2.2, 3.0, "#fff8d6", "#b37400", 0.8);
  } else if (icon === "forge_vessel") {
    // Души (Сосуд Душ): эфирный голубой дух-огонёк с хвостом и светящимися глазами
    c.fillStyle = "rgba(76, 201, 240, 0.32)";
    c.beginPath();
    c.arc(0, -1.5, 10.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#4cc9f0";
    c.strokeStyle = "#121826";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, -9.8);
    c.quadraticCurveTo(8.2, -5.2, 6.8, 2.4);
    c.quadraticCurveTo(5.2, 7.8, -1.6, 10.0);
    c.quadraticCurveTo(1.2, 6.4, -2.8, 5.2);
    c.quadraticCurveTo(-8.2, 3.4, -6.8, -2.8);
    c.quadraticCurveTo(-5.8, -8.2, 0, -9.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#e0fbff";
    c.beginPath();
    c.arc(0, -1.8, 4.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#121826";
    c.beginPath();
    c.ellipse(-2.3, -2.0, 1.1, 1.6, 0, 0, Math.PI * 2);
    c.ellipse(2.3, -2.0, 1.1, 1.6, 0, 0, Math.PI * 2);
    c.fill();
  } else if (icon === "forge_fury") {
    // Ярость (Клеймо Ярости): скрещённые раскалённые клинки
    for (const s of [-1, 1]) {
      c.save();
      c.rotate(s * 0.72);
      c.fillStyle = "#ff4d6d";
      c.strokeStyle = "#171015";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(0, -10.5);
      c.lineTo(2.7, -5.2);
      c.lineTo(2.0, 4.8);
      c.lineTo(-2.0, 4.8);
      c.lineTo(-2.7, -5.2);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = "#ffd166";
      c.fillRect(-4.6, 3.8, 9.2, 2.4);
      c.strokeRect(-4.6, 3.8, 9.2, 2.4);
      c.fillStyle = "#4b2e19";
      c.fillRect(-1.4, 6.2, 2.8, 3.8);
      c.restore();
    }
    drawDiamond(0, -1.0, 2.4, 2.4, "#ffe066", "#171015", 0.9);
  } else if (icon === "forge_wind") {
    // Ветер (Благословение Ветра): изумрудные крылья и потоки ветра
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s, 1);
      c.fillStyle = "#80ed99";
      c.strokeStyle = "#12241a";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(1.2, 3.5);
      c.quadraticCurveTo(10.8, 1.5, 10.6, -7.8);
      c.quadraticCurveTo(5.6, -5.8, 2.2, -1.2);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = "#d8f3dc";
      c.beginPath();
      c.moveTo(2.2, 1.2);
      c.quadraticCurveTo(8.2, -0.4, 8.2, -5.4);
      c.quadraticCurveTo(4.6, -3.8, 2.2, 1.2);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.strokeStyle = "#b7efc5";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 4.2, 6.5, 0.2, Math.PI - 0.2);
    c.stroke();
  } else if (icon === "altar_challenge") {
    // Алтарь Испытания: огненная корона/пламя вызова
    c.fillStyle = "#ff7b00";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-8.2, 6.8);
    c.lineTo(-9.2, -3.5);
    c.lineTo(-4.0, 0.5);
    c.lineTo(0, -9.2);
    c.lineTo(4.0, 0.5);
    c.lineTo(9.2, -3.5);
    c.lineTo(8.2, 6.8);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, 1.2, 2.8, 3.8, "#ffe066", "#171015", 0.9);
  } else if (icon === "usable_reset_seal") {
    c.fillStyle = "#2d6a4f";
    c.strokeStyle = "#80ed99";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, 0, 8.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#ffffff";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, 0, 4.2, -0.6, Math.PI * 1.35);
    c.stroke();
    drawDiamond(4.0, -2.5, 2.0, 2.0, "#ffffff", null);
  } else if (icon === "usable_ash_grimoire") {
    c.fillStyle = "#9a3412";
    c.strokeStyle = "#ffd166";
    c.lineWidth = 1.6;
    c.fillRect(-7.2, -8.8, 14.4, 17.6);
    c.strokeRect(-7.2, -8.8, 14.4, 17.6);
    c.fillStyle = "#ffd166";
    c.fillRect(-7.2, -8.8, 3.2, 17.6);
    drawDiamond(1.4, 0, 3.0, 4.2, "#ffe066", "#171015", 0.9);
  } else if (icon === "usable_amber_balm") {
    c.fillStyle = "#38b000";
    c.strokeStyle = "#ccff33";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 2.4, 7.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#e6b84c";
    c.fillRect(-2.6, -7.8, 5.2, 4.8);
    c.fillStyle = "#7c4d26";
    c.fillRect(-3.2, -9.8, 6.4, 2.6);
  } else if (icon === "usable_gold_stamp") {
    c.fillStyle = "#f4b400";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.5;
    c.fillRect(-8.2, 2.8, 16.4, 4.8);
    c.strokeRect(-8.2, 2.8, 16.4, 4.8);
    c.fillStyle = "#7c4d26";
    c.fillRect(-2.6, -4.5, 5.2, 7.3);
    c.strokeRect(-2.6, -4.5, 5.2, 7.3);
    c.fillStyle = "#ffd166";
    c.beginPath();
    c.arc(0, -6.2, 4.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  } else if (icon === "usable_rift_scroll") {
    c.save();
    c.rotate(-0.3);
    c.fillStyle = "#6d28d9";
    c.strokeStyle = "#e0aaff";
    c.lineWidth = 1.5;
    c.fillRect(-4.8, -7.6, 9.6, 15.2);
    c.strokeRect(-4.8, -7.6, 9.6, 15.2);
    c.fillStyle = "#ffd166";
    c.fillRect(-6.8, -9.2, 13.6, 2.6);
    c.fillRect(-6.8, 6.6, 13.6, 2.6);
    drawDiamond(0, 0, 2.6, 3.4, "#ffe066", "#171015", 0.9);
    c.restore();
  } else if (icon === "usable_prism_ward") {
    c.fillStyle = "#4cc9f0";
    c.strokeStyle = "#e2e8f0";
    c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(0, -9.5);
    c.lineTo(8.0, -5.2);
    c.lineTo(6.6, 3.4);
    c.lineTo(0, 9.8);
    c.lineTo(-6.6, 3.4);
    c.lineTo(-8.0, -5.2);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, 0, 3.0, 4.4, "#ffffff", null);
  } else if (icon === "usable_stasis_flask") {
    c.fillStyle = "#cbd5e1";
    c.fillRect(-7.0, -9.2, 14.0, 2.4);
    c.fillRect(-7.0, 6.8, 14.0, 2.4);
    c.fillStyle = "#4cc9f0";
    c.strokeStyle = "#121826";
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(-5.8, -6.8);
    c.lineTo(5.8, -6.8);
    c.lineTo(0, 0);
    c.lineTo(5.8, 6.8);
    c.lineTo(-5.8, 6.8);
    c.lineTo(0, 0);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (icon === "usable_crimson_chalice") {
    c.fillStyle = "#e6b84c";
    c.strokeStyle = "#171015";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(-7.2, -6.6);
    c.lineTo(7.2, -6.6);
    c.quadraticCurveTo(6.2, 2.2, 0, 3.0);
    c.quadraticCurveTo(-6.2, 2.2, -7.2, -6.6);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#ff2a5f";
    c.beginPath();
    c.ellipse(0, -6.4, 6.0, 2.2, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#e6b84c";
    c.fillRect(-1.8, 2.8, 3.6, 4.8);
    c.fillRect(-5.6, 7.2, 11.2, 2.4);
  } else {
    drawDiamond(0, 0, 8.2, 9.4, color, "#171015", 1.6);
    drawDiamond(0, 0, 3.6, 4.2, "#ffffff", null);
  }
  c.restore();
}

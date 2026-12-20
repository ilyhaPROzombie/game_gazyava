"use strict";

// ====================================================================
// 7. ОТРИСОВКА ГЕРОЕВ И ИКОНОК ПРЕДМЕТОВ (ИЗ 5-Й ВЕРСИИ + BRIMSTONE)
// ====================================================================
function drawHeroSprite(c, charId, r = 16, flying = false) {
  c.save();
  const sc = r / 16;
  c.scale(sc, sc);
  c.lineJoin = "round";
  c.lineCap = "round";

  const drawDiamond = (x, y, rx, ry, fill, stroke = null, lw = 1.2) => {
    c.beginPath();
    c.moveTo(x, y - ry);
    c.lineTo(x + rx, y);
    c.lineTo(x, y + ry);
    c.lineTo(x - rx, y);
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

  const drawSlantEye = (x, y, rx, ry, angle, fill, core = "#ffffff") => {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    drawDiamond(0, 0, rx, ry, fill);
    if (core) drawDiamond(0, 0, rx * 0.46, ry * 0.44, core);
    c.restore();
  };

  // Общий гладкий скруглённый капюшон 1-в-1 с 3D-моделями (без острых рогов-треугольников)
  const drawRoundedHood = (hoodCol, strokeCol, faceCol, trimCol = null) => {
    c.fillStyle = hoodCol;
    c.strokeStyle = strokeCol;
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, -0.5, 13.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // Мягкий объёмный блик сверху на куполе капюшона
    c.fillStyle = "rgba(255, 255, 255, 0.11)";
    c.beginPath();
    c.ellipse(-4.0, -7.2, 4.6, 2.5, -0.35, 0, Math.PI * 2);
    c.fill();
    // Тёмный круглый проём лица, утопленный внутрь капюшона
    c.fillStyle = faceCol;
    c.beginPath();
    c.arc(0, 1.4, 9.8, 0, Math.PI * 2);
    c.fill();
    if (trimCol) {
      c.strokeStyle = trimCol;
      c.lineWidth = 1.7;
      c.beginPath();
      c.arc(0, 1.4, 10.1, 0, Math.PI * 2);
      c.stroke();
    }
  };

  // Остроконечный рваный капюшон с острым углом макушки и зубчатым краем у лица
  const drawConicalHood = (hoodCol, strokeCol, faceCol) => {
    c.fillStyle = hoodCol;
    c.strokeStyle = strokeCol;
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(0, -18.2);
    c.lineTo(13.0, 11.0);
    c.quadraticCurveTo(0, 13.6, -13.0, 11.0);
    c.closePath();
    c.fill();
    c.stroke();
    // Рваный зубчатый вырез лица плотнее к глазам
    c.fillStyle = faceCol;
    c.beginPath();
    c.moveTo(0, -6.2);
    c.lineTo(3.2, -2.8);
    c.lineTo(4.8, -3.6);
    c.lineTo(7.2, 1.0);
    c.lineTo(6.1, 3.8);
    c.lineTo(7.4, 7.2);
    c.lineTo(6.4, 11.2);
    c.lineTo(-6.4, 11.2);
    c.lineTo(-7.4, 7.2);
    c.lineTo(-6.1, 3.8);
    c.lineTo(-7.2, 1.0);
    c.lineTo(-4.8, -3.6);
    c.lineTo(-3.2, -2.8);
    c.closePath();
    c.fill();
  };

  if (flying && charId !== "pyro_glass" && charId !== "void_harbinger") {
    c.fillStyle = "#e2e8f0";
    c.strokeStyle = "#161922";
    c.lineWidth = 1.4;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.ellipse(s * 16.5, 2, 9.5, 4.6, s * 0.42, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }

  if (charId === "warden") {
    // Бастион — соборный бронзовый шлем-колокол, золотой гребень, фонарь-кристалл, наплечники и багровый табард
    for (const s of [-1, 1]) {
      c.fillStyle = "#b58656";
      c.strokeStyle = "#2b1c12";
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(s * 13.2, 12.2, 5.0, 3.8, s * 0.22, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#e6b84c";
      c.beginPath();
      c.moveTo(s * 13.0, 8.0);
      c.lineTo(s * 18.2, 10.6);
      c.lineTo(s * 14.0, 13.2);
      c.closePath();
      c.fill();
    }
    c.fillStyle = "#661c24";
    c.strokeStyle = "#241710";
    c.lineWidth = 1.4;
    drawRoundRect(c, -7.2, 11.0, 14.4, 7.2, 2.0);
    c.fill();
    c.stroke();
    drawDiamond(0, 14.4, 2.6, 3.4, "#ffd166");

    // Соборный бронзовый шлем-колокол (точно по 3D-конусу с золотым ободом)
    c.fillStyle = "#b58656";
    c.strokeStyle = "#332013";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-4.0, -13.2);
    c.lineTo(4.0, -13.2);
    c.quadraticCurveTo(13.0, -5.0, 14.6, 10.0);
    c.quadraticCurveTo(0, 13.2, -14.6, 10.0);
    c.quadraticCurveTo(-13.0, -5.0, -4.0, -13.2);
    c.closePath();
    c.fill();
    c.stroke();

    c.fillStyle = "rgba(255, 236, 194, 0.2)";
    c.beginPath();
    c.ellipse(-5.2, -3.5, 2.8, 5.6, 0.25, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#e6b84c";
    c.fillRect(-1.4, -12.6, 2.8, 10.2);

    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(-14.4, 9.6);
    c.quadraticCurveTo(0, 12.8, 14.4, 9.6);
    c.stroke();

    c.fillStyle = "#242834";
    c.strokeStyle = "#5c3f2a";
    c.lineWidth = 1.3;
    drawRoundRect(c, -10.4, -1.2, 20.8, 5.4, 2.0);
    c.fill();
    c.stroke();
    drawSlantEye(-5.0, 1.5, 3.1, 1.5, 0.16, "#ff9f1c", "#fff3b0");
    drawSlantEye(5.0, 1.5, 3.1, 1.5, -0.16, "#ff9f1c", "#fff3b0");

    c.fillStyle = "#5c3f2a";
    c.fillRect(-3.8, -15.6, 7.6, 3.0);
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(0, -18.2, 3.5, 0, Math.PI * 2);
    c.stroke();
    drawDiamond(0, -18.2, 2.3, 3.1, "#ffd166", "#ff9f1c", 0.9);
  } else if (charId === "chronomancer") {
    // Хронар — двойной циферблат за спиной, гладкий синий капюшон с латунным ободом проёма, 3D-монокль и песочная брошь
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 2.3;
    c.beginPath();
    c.arc(0, -3.2, 18.8, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#8c6626";
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(0, -3.2, 14.8, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      c.strokeStyle = k % 2 === 0 ? "#dff9ff" : "#e6b84c";
      c.lineWidth = k % 2 === 0 ? 1.6 : 1.1;
      c.beginPath();
      c.moveTo(Math.cos(a) * 15.6, -3.2 + Math.sin(a) * 15.6);
      c.lineTo(Math.cos(a) * 18.6, -3.2 + Math.sin(a) * 18.6);
      c.stroke();
    }
    c.strokeStyle = "#72efdd";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, -11.5);
    c.lineTo(6.2, -18.6);
    c.stroke();

    // Воротник, острые плечи и золотая стола
    for (const s of [-1, 1]) {
      c.fillStyle = "#17223d";
      c.strokeStyle = "#0e1526";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 9.5, 10.8);
      c.lineTo(s * 17.5, 12.2);
      c.lineTo(s * 11.8, 16.4);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.fillStyle = "#2d426e";
    c.strokeStyle = "#0e1526";
    c.lineWidth = 1.4;
    c.beginPath();
    c.ellipse(0, 13.6, 12.0, 4.5, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 12.6, 11.4, 0.25, Math.PI - 0.25);
    c.stroke();

    // Гладкий круглый капюшон с латунной окантовкой проёма
    drawRoundedHood("#17223d", "#0c1324", "#0a0f1c", "#e6b84c");

    // Скошенные циановые глаза и латунный монокль
    drawSlantEye(-4.6, 1.4, 2.9, 1.8, 0.14, "#72efdd", "#ffffff");
    drawSlantEye(4.6, 1.4, 2.9, 1.8, -0.14, "#72efdd", "#ffffff");
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.9;
    c.beginPath();
    c.arc(4.6, 1.4, 4.7, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#8c6626";
    for (const ang of [-0.5, 1.5, 3.6]) {
      c.beginPath();
      c.arc(4.6 + Math.cos(ang) * 5.4, 1.4 + Math.sin(ang) * 5.4, 1.1, 0, Math.PI * 2);
      c.fill();
    }

    // Мини-песочные часы на воротнике
    c.fillStyle = "#e6b84c";
    c.beginPath();
    c.moveTo(-3.2, 12.2);
    c.lineTo(3.2, 12.2);
    c.lineTo(0, 15.2);
    c.lineTo(3.2, 18.2);
    c.lineTo(-3.2, 18.2);
    c.lineTo(0, 15.2);
    c.closePath();
    c.fill();
    drawDiamond(0, 15.2, 1.4, 1.6, "#72efdd");
  } else if (charId === "pyro_glass") {
    // Пирия — 1-в-1 с 3D: золотой нимб, 3 веерных витражных крыла-клинка, 3 высоких пика короны, обсидиановая голова с бордовым и золотым ободами и золотой переносицей
    c.strokeStyle = "#b8822e";
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(0, -6.4, 13.8, 0, Math.PI * 2);
    c.stroke();

    // Веер из 3 витражных огненных клинков за спиной с каждой стороны
    for (const s of [-1, 1]) {
      const blades = [
        { x: 14.2, y: -6.4, rx: 3.1, ry: 9.8, rot: 0.46, col: "#f7f3a8" },
        { x: 16.4, y: 0.6, rx: 2.6, ry: 8.2, rot: 0.82, col: "#f2d657" },
        { x: 15.0, y: 6.2, rx: 2.1, ry: 6.4, rot: 1.14, col: "#e6a82e" },
      ];
      for (const bl of blades) {
        c.save();
        c.translate(s * bl.x, bl.y);
        c.rotate(s * bl.rot);
        drawDiamond(0, 0, bl.rx, bl.ry, "#22181f", "#100a0e", 1.1);
        drawDiamond(0, -0.4, bl.rx * 0.62, bl.ry * 0.78, bl.col);
        c.restore();
      }
      // Тёмные острые наплечники
      c.fillStyle = "#22181f";
      c.strokeStyle = "#100a0e";
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(s * 7.8, 10.0);
      c.lineTo(s * 15.2, 7.6);
      c.lineTo(s * 12.0, 14.8);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // 3 высоких пика витражной короны + тёмные боковые шипы
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 9.2, -10.8);
      c.rotate(s * 0.56);
      drawDiamond(0, 0, 2.3, 5.4, "#22181f");
      c.restore();

      c.save();
      c.translate(s * 6.0, -13.0);
      c.rotate(s * 0.36);
      drawDiamond(0, 0, 2.7, 6.8, "#e6c835", "#22181f", 1.0);
      drawDiamond(0, -0.4, 1.5, 4.4, "#fff7b0");
      c.restore();
    }
    drawDiamond(0, -14.8, 3.2, 8.2, "#f7f3a8", "#22181f", 1.0);
    drawDiamond(0, -15.2, 1.7, 5.4, "#ffffff");

    // Золотой воротник и крупный светящийся ромб на груди
    c.fillStyle = "#22181f";
    c.strokeStyle = "#b8822e";
    c.lineWidth = 2.0;
    c.beginPath();
    c.ellipse(0, 13.4, 11.4, 4.2, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    drawDiamond(0, 15.0, 3.4, 4.4, "#fff29c", "#b8822e", 0.9);

    // Круглая обсидиановая голова (без золотой рамки-ромба вокруг лица)
    c.fillStyle = "#23181e";
    c.strokeStyle = "#100a0e";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 0.2, 11.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(255, 224, 210, 0.08)";
    c.beginPath();
    c.ellipse(-3.2, -6.8, 3.8, 2.0, -0.25, 0, Math.PI * 2);
    c.fill();

    // Бордовый ободок с ушками-крылышками прямо над золотым венцом
    for (const s of [-1, 1]) {
      c.fillStyle = "#6e262e";
      c.beginPath();
      c.moveTo(s * 8.6, -5.8);
      c.lineTo(s * 12.2, -9.8);
      c.lineTo(s * 11.2, -4.4);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = "#6e262e";
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(-10.8, -6.2);
    c.quadraticCurveTo(0, -4.0, 10.8, -6.2);
    c.stroke();

    c.strokeStyle = "#b8822e";
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-11.4, -4.0);
    c.quadraticCurveTo(0, -1.8, 11.4, -4.0);
    c.stroke();

    // Вертикальная золотая переносица и светящиеся палево-жёлтые скошенные глаза
    c.fillStyle = "#b8822e";
    c.fillRect(-1.2, -2.8, 2.4, 10.6);
    drawSlantEye(-5.0, 1.8, 3.4, 1.65, 0.22, "#f7f3a8", "#ffffff");
    drawSlantEye(5.0, 1.8, 3.4, 1.65, -0.22, "#f7f3a8", "#ffffff");
  } else if (charId === "thornweaver") {
    // Вереск — 1-в-1 с 3D: деревянный корневой венец, ветвистые рога с листьями и белыми спорами, большой округлый зелёный капюшон, тёмный вырез лица с тонкой коричневой переносицей и листовым подбородком
    c.strokeStyle = "#6e4422";
    c.lineWidth = 2.3;
    c.beginPath();
    c.arc(0, -2.0, 16.2, 0, Math.PI * 2);
    c.stroke();

    // Ветвистые рога с листьями и светящимися белыми/салатовыми спорами
    for (const s of [-1, 1]) {
      c.strokeStyle = "#6e4422";
      c.lineWidth = 2.8;
      c.beginPath();
      c.moveTo(s * 7.8, -8.8);
      c.lineTo(s * 12.6, -15.4);
      c.lineTo(s * 14.4, -20.6);
      c.stroke();
      c.strokeStyle = "#472b14";
      c.lineWidth = 2.1;
      c.beginPath();
      c.moveTo(s * 11.4, -13.8);
      c.lineTo(s * 8.2, -18.8);
      c.stroke();
      c.save();
      c.translate(s * 12.8, -12.6);
      c.rotate(s * 0.52);
      drawDiamond(0, 0, 2.6, 4.4, "#4a7a4f", "#1e3622", 0.9);
      c.restore();
      drawDiamond(s * 14.8, -20.8, 2.4, 3.2, "#e8f5e9", "#80ed99", 0.7);
    }
    drawDiamond(2.2, -17.6, 2.1, 2.8, "#e8f5e9", "#80ed99", 0.7);
    drawDiamond(-15.6, -5.2, 2.0, 2.6, "#ccff33");
    drawDiamond(15.6, -5.2, 2.0, 2.6, "#ccff33");

    // Округлый пышный зелёный капюшон с гладким лбом
    c.fillStyle = "#3a6640";
    c.strokeStyle = "#19301e";
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(0, -0.4, 13.4, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(166, 214, 162, 0.14)";
    c.beginPath();
    c.ellipse(-3.2, -7.8, 5.2, 2.8, -0.2, 0, Math.PI * 2);
    c.fill();

    // Тёмный проём лица в нижней части капюшона (неровный зубчатый верх, как в 3D)
    c.fillStyle = "#142116";
    c.beginPath();
    c.moveTo(0, -6.2);
    c.lineTo(3.4, -5.2);
    c.lineTo(6.4, -3.4);
    c.lineTo(8.8, 0.6);
    c.lineTo(8.2, 6.2);
    c.lineTo(4.6, 10.2);
    c.lineTo(-4.6, 10.2);
    c.lineTo(-8.2, 6.2);
    c.lineTo(-8.8, 0.6);
    c.lineTo(-6.4, -3.4);
    c.lineTo(-3.4, -5.2);
    c.closePath();
    c.fill();

    // Тонкая вертикальная коричневая переносица и ярко-салатовые скошенные глаза
    c.fillStyle = "#63381c";
    c.fillRect(-1.35, -3.2, 2.7, 10.2);
    drawSlantEye(-4.7, 1.8, 3.2, 1.65, 0.22, "#c8f028", "#f4ff99");
    drawSlantEye(4.7, 1.8, 3.2, 1.65, -0.22, "#c8f028", "#f4ff99");

    // Боковые зелёные листья у щёк, крупный центральный лист-подбородок и кристалл спор на груди
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 9.8, 9.2);
      c.rotate(s * -0.42);
      drawDiamond(0, 0, 3.2, 5.4, "#4a7c4e", "#19301e", 1.1);
      c.restore();
    }
    c.fillStyle = "#2b5232";
    c.strokeStyle = "#162b1b";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(0, 5.6);
    c.lineTo(6.6, 11.4);
    c.lineTo(0, 14.4);
    c.lineTo(-6.6, 11.4);
    c.closePath();
    c.fill();
    c.stroke();
    drawDiamond(0, 16.4, 3.0, 3.8, "#d4ff33", "#4a7c4e", 0.9);
  } else if (charId === "mirage") {
    // Мираж — 1-в-1 с 3D: яркое мятное кольцо-нимб с 2 осколками и призмой сзади, тёмный пирамидальный капюшон с оливково-серыми ушками и щитком лба, тёмная переносица, циановые глаза и пышный изумрудный шарф
    c.strokeStyle = "#8ef2dc";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, -7.2, 13.0, 0, Math.PI * 2);
    c.stroke();

    // Два парящих мятных осколка вдоль кольца и тёмная призма за макушкой
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 9.8, -9.8);
      c.rotate(s * 0.72);
      drawDiamond(0, 0, 2.2, 4.8, "#d4fcf0");
      c.restore();
    }
    drawDiamond(0, -15.4, 4.2, 5.8, "#38423c", "#141d24", 1.1);

    // Боковые остроконечные оливково-стальные плавники-рожки на висках
    for (const s of [-1, 1]) {
      c.fillStyle = "#5a6349";
      c.strokeStyle = "#11181e";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 8.6, -2.0);
      c.lineTo(s * 16.4, -10.8);
      c.lineTo(s * 13.0, 2.6);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // Заострённые обсидиановые наплечники со светлой зеркальной гранью
    for (const s of [-1, 1]) {
      c.fillStyle = "#182128";
      c.strokeStyle = "#0b1014";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 8.4, 9.2);
      c.lineTo(s * 18.0, 8.8);
      c.lineTo(s * 14.0, 16.2);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = "#d4ece4";
      c.beginPath();
      c.moveTo(s * 10.6, 10.0);
      c.lineTo(s * 16.2, 9.8);
      c.lineTo(s * 13.4, 14.0);
      c.closePath();
      c.fill();
    }

    // Пышный изумрудно-бирюзовый шарф на шее (как в 3D-модели)
    c.fillStyle = "#2d8a6e";
    c.strokeStyle = "#11382d";
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(0, 12.2, 12.2, 5.0, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#48b895";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 11.4, 10.8, 0.25, Math.PI - 0.25);
    c.stroke();

    // Широкий тёмный пирамидальный капюшон ассасина
    c.fillStyle = "#253036";
    c.strokeStyle = "#10161c";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, -14.2);
    c.lineTo(13.6, 1.4);
    c.lineTo(11.6, 4.4);
    c.lineTo(0, 11.6);
    c.lineTo(-11.6, 4.4);
    c.lineTo(-13.6, 1.4);
    c.closePath();
    c.fill();
    c.stroke();

    // Тёмный низ лица + характерный оливково-серый треугольный лобный щиток маски
    c.fillStyle = "#11171d";
    c.beginPath();
    c.moveTo(-9.6, 3.0);
    c.lineTo(9.6, 3.0);
    c.lineTo(0, 12.0);
    c.closePath();
    c.fill();

    c.fillStyle = "#5c6648";
    c.strokeStyle = "#222c30";
    c.lineWidth = 1.0;
    c.beginPath();
    c.moveTo(0, -6.8);
    c.lineTo(10.0, 3.2);
    c.lineTo(0, 5.4);
    c.lineTo(-10.0, 3.2);
    c.closePath();
    c.fill();
    c.stroke();

    // Светящиеся ледяные циановые глаза под щитком и толстая тёмная вертикальная переносица
    drawSlantEye(-4.8, 4.6, 3.4, 1.55, 0.22, "#9bf7e8", "#ffffff");
    drawSlantEye(4.8, 4.6, 3.4, 1.55, -0.22, "#9bf7e8", "#ffffff");
    c.fillStyle = "#1a2229";
    c.strokeStyle = "#0b1014";
    c.lineWidth = 0.9;
    c.fillRect(-1.6, -1.6, 3.2, 14.0);
    c.strokeRect(-1.6, -1.6, 3.2, 14.0);
  } else if (charId === "volt_smith") {
    // Громобой — плечевые катушки Теслы с кольцами и искрами, клёпаный медный шлем, гребень и дуговой визор
    for (const s of [-1, 1]) {
      c.strokeStyle = "#9c5d2a";
      c.lineWidth = 3.2;
      c.beginPath();
      c.moveTo(s * 14.5, 11.5);
      c.lineTo(s * 18.0, -9.2);
      c.stroke();
      c.strokeStyle = "#e6b84c";
      c.lineWidth = 1.6;
      for (let ri = 0; ri < 3; ri++) {
        const tK = 0.25 + ri * 0.27;
        const cx = s * (14.5 + 3.5 * tK);
        const cy = 11.5 - 20.7 * tK;
        c.beginPath();
        c.moveTo(cx - 2.8, cy);
        c.lineTo(cx + 2.8, cy);
        c.stroke();
      }
      c.strokeStyle = "rgba(224, 242, 254, 0.85)";
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(s * 18.4, -12.0, 4.4, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = "#38bdf8";
      c.beginPath();
      c.arc(s * 18.4, -12.0, 3.0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#e0f2fe";
      c.beginPath();
      c.arc(s * 18.4, -12.0, 1.3, 0, Math.PI * 2);
      c.fill();
    }

    c.fillStyle = "#59341a";
    c.strokeStyle = "#26160b";
    c.lineWidth = 1.4;
    c.beginPath();
    c.ellipse(0, 14.2, 12.6, 4.4, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#38bdf8";
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 15.4, 3.0, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.fillStyle = "#e6b84c";
    c.strokeStyle = "#3d2410";
    c.lineWidth = 1.3;
    drawRoundRect(c, -2.4, -16.8, 4.8, 5.0, 1.4);
    c.fill();
    c.stroke();
    for (const s of [-1, 1]) {
      drawRoundRect(c, s * 13.6 - 2.0, -3.5, 4.0, 7.6, 1.4);
      c.fill();
      c.stroke();
    }

    c.fillStyle = "#9c5d2a";
    c.strokeStyle = "#381f0e";
    c.lineWidth = 1.9;
    c.beginPath();
    c.arc(0, 0.6, 14.0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(255, 224, 180, 0.2)";
    c.beginPath();
    c.arc(-4.6, -5.8, 4.2, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#3f281a";
    drawRoundRect(c, -12.2, -7.0, 24.4, 3.4, 1.4);
    c.fill();
    c.fillStyle = "#59341a";
    c.strokeStyle = "#26160b";
    c.lineWidth = 1.3;
    drawRoundRect(c, -11.8, -3.8, 23.6, 8.4, 2.8);
    c.fill();
    c.stroke();
    c.fillStyle = "#38bdf8";
    drawRoundRect(c, -10.0, -2.2, 20.0, 5.2, 2.0);
    c.fill();
    c.fillStyle = "#e0f2fe";
    drawRoundRect(c, -7.4, -0.8, 14.8, 2.2, 1.1);
    c.fill();
  } else if (charId === "stargazer") {
    // Астра — двухосная астролябия, звезда и луна, гладкий звёздный капюшон с золотой короной-обручем и диадемой
    c.save();
    c.rotate(-0.38);
    c.strokeStyle = "#ecc04d";
    c.lineWidth = 2.0;
    c.beginPath();
    c.ellipse(0, 0, 21.0, 9.0, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    c.save();
    c.rotate(0.42);
    c.strokeStyle = "#c77dff";
    c.lineWidth = 1.4;
    c.beginPath();
    c.ellipse(0, 0, 18.8, 7.8, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    drawDiamond(18.4, -7.8, 3.1, 3.1, "#ecc04d", "#5e3e08", 0.9);
    c.fillStyle = "#faf0ff";
    c.beginPath();
    c.arc(-16.6, 7.6, 2.2, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#4b2780";
    c.strokeStyle = "#150a29";
    c.lineWidth = 1.4;
    c.beginPath();
    c.ellipse(0, 13.8, 12.4, 4.6, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ecc04d";
    c.fillRect(-2.4, 11.4, 4.8, 7.2);
    drawDiamond(0, 15.2, 1.8, 2.2, "#faf0ff");

    // Гладкий скруглённый звёздный капюшон (без жёлтой обводки по всему контуру)
    drawRoundedHood("#22133b", "#110821", "#0c061a");

    // Золотой венец на куполе капюшона и парящее кольцо со звездой на лбу
    c.strokeStyle = "#ecc04d";
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(0, -10.6, 11.6, Math.PI * 0.14, Math.PI * 0.86);
    c.stroke();
    drawSlantEye(-4.6, 1.6, 3.1, 1.8, 0.18, "#e0aaff", "#faf0ff");
    drawSlantEye(4.6, 1.6, 3.1, 1.8, -0.18, "#e0aaff", "#faf0ff");

    c.strokeStyle = "#ecc04d";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, -13.6, 5.0, 0, Math.PI * 2);
    c.stroke();
    drawDiamond(0, -13.6, 2.4, 3.2, "#faf0ff", "#c77dff", 0.9);
  } else if (charId === "frost_knight") {
    // Вьюга — 1-в-1 с 3D: шестилучевой ледяной нимб, тройная корона с наклонными боковыми пиками, серебряный гребень и шлем
    c.strokeStyle = "#72efdd";
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(0, -1.0, 17.8, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      drawDiamond(Math.cos(a) * 17.8, -1.0 + Math.sin(a) * 17.8, 1.8, 2.4, k % 2 === 0 ? "#caf0f8" : "#72efdd");
    }
    for (const s of [-1, 1]) {
      c.fillStyle = "#3a6d8c";
      c.strokeStyle = "#0a1424";
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(s * 13.2, 12.2, 5.2, 3.8, s * 0.28, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.save();
      c.translate(s * 15.2, 7.8);
      c.rotate(s * 0.48);
      drawDiamond(0, 0, 2.3, 4.4, "#caf0f8", "#0077b6", 0.9);
      c.restore();
    }
    for (const [cx, cy, h, rot] of [[-7.6, -13.2, 8.2, -0.28], [0, -16.6, 10.6, 0], [7.6, -13.2, 8.2, 0.28]]) {
      c.save();
      c.translate(cx, cy);
      c.rotate(rot);
      c.fillStyle = "#caf0f8";
      c.strokeStyle = "#0077b6";
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(-2.9, 5.4);
      c.lineTo(0, -h * 0.56);
      c.lineTo(2.9, 5.4);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    c.fillStyle = "#cbdce6";
    c.fillRect(-1.4, -14.0, 2.8, 5.2);
    c.fillStyle = "#3a6d8c";
    c.strokeStyle = "#0a1424";
    c.lineWidth = 1.9;
    c.beginPath();
    c.arc(0, 0.2, 13.6, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(202, 240, 248, 0.2)";
    c.beginPath();
    c.ellipse(-4.5, -5.8, 3.8, 2.6, -0.35, 0, Math.PI * 2);
    c.fill();
    // Серебряный горжет и тёмный визор со скошенными ледяными глазами-ромбами
    c.strokeStyle = "#cbdce6";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 12.2, 11.4, 0.22, Math.PI - 0.22);
    c.stroke();
    c.fillStyle = "#0a1424";
    drawRoundRect(c, -10.2, -2.0, 20.4, 5.4, 2.0);
    c.fill();
    drawSlantEye(-4.8, 0.7, 3.2, 1.6, 0.2, "#72efdd", "#ffffff");
    drawSlantEye(4.8, 0.7, 3.2, 1.6, -0.2, "#72efdd", "#ffffff");
    drawDiamond(0, 14.2, 2.8, 3.8, "#72efdd", "#023e8a", 0.9);
  } else if (charId === "blood_reaper") {
    // Сангвин — 1-в-1 с 3D: розовый ореол, высокий алый воротник с золотым кантом, ровная остроконечная бордовая шляпа, золотой обруч с рубином и возвращённая готическая морда
    c.strokeStyle = "#f29ab4";
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, -2.4, 16.8, 0, Math.PI * 2);
    c.stroke();

    // Высокий алый воротник и тёмные латные плечи
    for (const s of [-1, 1]) {
      c.fillStyle = "#241b24";
      c.beginPath();
      c.moveTo(s * 9.6, 11.4);
      c.lineTo(s * 17.6, 10.4);
      c.lineTo(s * 13.8, 16.4);
      c.closePath();
      c.fill();

      c.fillStyle = "#9e1633";
      c.strokeStyle = "#4d0a18";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 10.4, 11.4);
      c.lineTo(s * 14.8, -5.6);
      c.lineTo(s * 10.2, -1.2);
      c.lineTo(s * 8.4, 11.0);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // Воротник с золотым кольцом и нагрудный рубин
    c.fillStyle = "#7a1026";
    c.strokeStyle = "#d9a145";
    c.lineWidth = 1.9;
    c.beginPath();
    c.ellipse(0, 12.8, 11.6, 4.2, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    drawDiamond(0, 15.2, 2.9, 3.8, "#ff9eb8", "#d9a145", 0.8);

    // Боковые алые шипы шляпы + ровная симметричная остроконечная бордовая шляпа
    for (const s of [-1, 1]) {
      c.fillStyle = "#8a122b";
      c.strokeStyle = "#2b0a14";
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(s * 7.2, -6.0);
      c.lineTo(s * 11.4, -14.2);
      c.lineTo(s * 11.2, -3.6);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // Тёмно-сливовая сфера лица
    c.fillStyle = "#331a22";
    c.strokeStyle = "#190a10";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 1.4, 11.4, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Ровный симметричный купол и острый пик готической шляпы строго над обручем
    c.fillStyle = "#541422";
    c.strokeStyle = "#26070f";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(-11.4, -3.6);
    c.quadraticCurveTo(-11.0, -11.4, -4.6, -13.2);
    c.lineTo(0, -19.8);
    c.lineTo(4.6, -13.2);
    c.quadraticCurveTo(11.0, -11.4, 11.4, -3.6);
    c.quadraticCurveTo(0, -1.2, -11.4, -3.6);
    c.closePath();
    c.fill();
    c.stroke();

    // Золотой обруч с розово-алым ромбом по линии кромки шляпы
    c.strokeStyle = "#d9a145";
    c.lineWidth = 2.1;
    c.beginPath();
    c.moveTo(-11.4, -3.6);
    c.quadraticCurveTo(0, -1.2, 11.4, -3.6);
    c.stroke();
    drawDiamond(0, -2.8, 2.3, 3.2, "#ff9eb8", "#d9a145", 0.8);

    // Скошенные розово-алые глаза и возвращённая готическая морда (ромб-оскал с железным гребнем + парные щёчные клыки)
    drawSlantEye(-4.7, 1.8, 3.3, 1.55, 0.24, "#ff8fab", "#ffffff");
    drawSlantEye(4.7, 1.8, 3.3, 1.55, -0.24, "#ff8fab", "#ffffff");
    drawDiamond(0, 7.2, 4.0, 2.2, "#eadfd5", "#2b1218", 0.9);
    c.fillStyle = "#1f1b24";
    c.fillRect(-1.1, 4.4, 2.2, 5.8);
    drawDiamond(-7.2, 5.4, 1.5, 0.95, "#eadfd5");
    drawDiamond(7.2, 5.4, 1.5, 0.95, "#eadfd5");
  } else if (charId === "rune_golem") {
    // Монолит — золотой рунический нимб, парящие каменные наплечники в золотых ободах, купольный каменный шлем и скошенные янтарные глаза
    c.strokeStyle = "#ffd166";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(0, 0.4, 18.4, 0, Math.PI * 2);
    c.stroke();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      drawDiamond(Math.cos(a) * 18.4, 0.4 + Math.sin(a) * 18.4, 1.8, 2.5, "#e6b84c");
    }
    for (const s of [-1, 1]) {
      drawDiamond(s * 17.2, 2.2, 3.8, 5.2, "#505863", "#e6b84c", 1.3);
      drawDiamond(s * 17.2, 2.2, 1.6, 2.2, "#ffd166");
    }
    c.fillStyle = "#2c313a";
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(0, 13.8, 12.6, 4.6, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    drawDiamond(0, 14.6, 3.0, 3.6, "#ffd166", "#b58656", 0.9);

    // Купольно-гранёный рунный шлем с бронзовым обручем на лбу
    c.fillStyle = "#505863";
    c.strokeStyle = "#1d2026";
    c.lineWidth = 1.9;
    c.beginPath();
    c.arc(0, -1.8, 13.2, Math.PI, 0);
    c.lineTo(13.2, 9.6);
    c.quadraticCurveTo(0, 13.4, -13.2, 9.6);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = "#b58656";
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-13.0, -5.0);
    c.quadraticCurveTo(0, -7.2, 13.0, -5.0);
    c.stroke();
    c.fillStyle = "#e6b84c";
    drawRoundRect(c, -1.6, -12.6, 3.2, 8.6, 1.2);
    c.fill();
    c.fillStyle = "#151920";
    drawRoundRect(c, -10.2, -1.6, 20.4, 5.6, 2.0);
    c.fill();
    drawSlantEye(-4.8, 1.2, 3.2, 1.7, 0.16, "#ffd166", "#ffffff");
    drawSlantEye(4.8, 1.2, 3.2, 1.7, -0.16, "#ffd166", "#ffffff");
  } else if (charId === "void_harbinger") {
    // Нуль — 1-в-1 с 3D: чёрный портал Бездны в двойном сияющем кольце, фиолетовые плечи, золотой горжет, узкий рваный капюшон плотно у лица и рога с золотыми кольцами
    c.fillStyle = "#080310";
    c.beginPath();
    c.arc(0, -2.0, 14.6, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#e888b8";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, -2.0, 18.8, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#dec4f8";
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(0, -2.0, 15.6, 0, Math.PI * 2);
    c.stroke();

    // Фиолетовые острые плечи и золотой горжет с нагрудным кристаллом
    for (const s of [-1, 1]) {
      c.fillStyle = "#6c18a8";
      c.strokeStyle = "#220638";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(s * 8.4, 10.2);
      c.lineTo(s * 18.0, 8.6);
      c.lineTo(s * 14.0, 15.8);
      c.closePath();
      c.fill();
      c.stroke();

      // Фиолетовые рога с золотыми кольцами, выходящие из боков капюшона
      c.fillStyle = "#5c1296";
      c.strokeStyle = "#1f0733";
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(s * 5.2, -9.8);
      c.lineTo(s * 11.4, -18.2);
      c.lineTo(s * 8.8, -4.8);
      c.closePath();
      c.fill();
      c.stroke();
      c.strokeStyle = "#d9a145";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(s * 6.5, -12.0);
      c.lineTo(s * 10.0, -10.2);
      c.stroke();
    }
    c.fillStyle = "#6c18a8";
    c.strokeStyle = "#c9963b";
    c.lineWidth = 1.9;
    c.beginPath();
    c.ellipse(0, 13.0, 11.6, 4.0, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    drawDiamond(0, 15.4, 2.7, 3.5, "#f3b6d4", "#a84488", 0.8);

    // Плотно облегающий остроконечный рваный капюшон (как в 3D, без неоновой обводки по краю)
    drawConicalHood("#261038", "#10051a", "#06020b");
    drawDiamond(0, -0.6, 2.2, 3.6, "#f5b8d4", "#ff6b94", 0.7);
    drawSlantEye(-4.0, 4.2, 3.0, 1.5, 0.22, "#e8d8ff", "#ffffff");
    drawSlantEye(4.0, 4.2, 3.0, 1.5, -0.22, "#e8d8ff", "#ffffff");
  } else {
    // Сольвер (alchemist) — алембик за спиной, фирменная зелёная КАСКА с отогнутыми полями и латунным кантом, респиратор и 3D-очки
    c.fillStyle = "#80ed99";
    c.strokeStyle = "#243329";
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(-12.6, -11.4, 4.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#e6b84c";
    c.fillRect(-14.2, -17.6, 3.2, 4.4);
    c.fillStyle = "#b7f7c6";
    c.beginPath();
    c.arc(-12.8, -20.4, 1.6, 0, Math.PI * 2);
    c.arc(-9.6, -21.8, 1.1, 0, Math.PI * 2);
    c.fill();

    // Кожаный воротник с латунным кантом
    c.fillStyle = "#4b301d";
    c.strokeStyle = "#1b110a";
    c.lineWidth = 1.4;
    c.beginPath();
    c.ellipse(0, 14.0, 12.6, 4.5, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 12.8, 11.8, 0.25, Math.PI - 0.25);
    c.stroke();

    // Тёмное подкасочное пространство + фирменная алхимическая КАСКА с отогнутыми полями и латунным кантом
    c.fillStyle = "#101712";
    c.strokeStyle = "#1b110a";
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 2.2, 11.8, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Купол каски (гладкий, скруглённый) + характерные отогнутые поля с боков
    c.fillStyle = "#283b2f";
    c.strokeStyle = "#131c16";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-16.2, -2.0);
    c.quadraticCurveTo(-14.2, -4.4, -13.4, -6.2);
    c.arc(0, -3.0, 13.6, Math.PI * 1.07, -Math.PI * 0.07);
    c.quadraticCurveTo(14.2, -4.4, 16.2, -2.0);
    c.quadraticCurveTo(0, -6.6, -16.2, -2.0);
    c.closePath();
    c.fill();
    c.stroke();
    // Блик на куполе и латунный обод кромки каски + клёпка-ромб на лбу
    c.fillStyle = "rgba(255, 255, 255, 0.14)";
    c.beginPath();
    c.ellipse(-4.4, -10.8, 4.5, 2.2, -0.35, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#e6b84c";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-15.8, -2.1);
    c.quadraticCurveTo(0, -6.4, 15.8, -2.1);
    c.stroke();
    drawDiamond(0, -9.4, 1.8, 2.2, "#e6b84c");

    // Маска-респиратор с двумя боковыми латунными фильтрами
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 7.6, 7.6);
      c.rotate(s * 0.45);
      c.fillStyle = "#e6b84c";
      c.strokeStyle = "#2b1c0e";
      c.lineWidth = 1.2;
      drawRoundRect(c, -2.5, -2.1, 5.0, 4.2, 1.3);
      c.fill();
      c.stroke();
      c.restore();
    }
    drawDiamond(0, 6.8, 7.4, 5.6, "#4b301d", "#1d2228", 1.2);
    c.fillStyle = "#1d2228";
    drawRoundRect(c, -3.0, 4.6, 6.0, 5.0, 1.4);
    c.fill();

    // Кожаный ремешок и объёмные латунные очки с изумрудными линзами
    c.fillStyle = "#4b301d";
    c.fillRect(-12.8, -4.4, 25.6, 5.2);
    c.fillStyle = "#e6b84c";
    c.fillRect(-2.4, -2.6, 4.8, 2.0);
    for (const s of [-1, 1]) {
      c.fillStyle = "#38b000";
      c.strokeStyle = "#e6b84c";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(s * 5.4, -1.6, 4.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#80ed99";
      c.beginPath();
      c.arc(s * 5.4, -1.6, 3.0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#eaffef";
      c.beginPath();
      c.arc(s * 5.4 - 1.2, -2.8, 1.1, 0, Math.PI * 2);
      c.fill();
    }
  }

  c.restore();
}

function drawItemIcon(context, icon, color, x, y, size) {
  context.save();
  context.translate(x, y);
  const s = size / 24;
  context.scale(s, s);
  context.lineWidth = 2;
  context.strokeStyle = "#1b1116";

  if (icon === "onion") {
    context.fillStyle = "#f4d35e";
    context.beginPath();
    context.ellipse(0, 3, 10, 9, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#52b788";
    context.beginPath();
    context.moveTo(-3, -6);
    context.lineTo(0, -13);
    context.lineTo(3, -6);
    context.closePath();
    context.fill();
  } else if (icon === "star") {
    // Алхимическая 8-гранная печать с ромбом в центре
    context.fillStyle = color;
    context.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? 11 : 6.2;
      const px = Math.cos(a) * r,
        py = Math.sin(a) * r;
      i === 0 ? context.moveTo(px, py) : context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#ffe066";
    context.beginPath();
    context.moveTo(0, -4.5);
    context.lineTo(4.5, 0);
    context.lineTo(0, 4.5);
    context.lineTo(-4.5, 0);
    context.closePath();
    context.fill();
  } else if (icon === "eye" || icon === "megaeye") {
    context.fillStyle = "#fff";
    context.beginPath();
    context.ellipse(0, 0, 12, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 0, icon === "megaeye" ? 6 : 4.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#111";
    context.beginPath();
    context.arc(0, 0, 2.2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "bounce") {
    context.fillStyle = "#f8f9fa";
    context.fillRect(-7, -4, 14, 15);
    context.strokeRect(-7, -4, 14, 15);
    context.fillStyle = color;
    context.fillRect(-7, 2, 14, 6);
    context.fillStyle = "#e63946";
    context.fillRect(-4, -10, 8, 6);
    context.strokeRect(-4, -10, 8, 6);
  } else if (icon === "spoon") {
    context.strokeStyle = color;
    context.lineWidth = 3.2;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(-6, 11);
    context.quadraticCurveTo(5, 2, -2, -5);
    context.stroke();
    context.fillStyle = "#e0aaff";
    context.strokeStyle = "#1b1116";
    context.lineWidth = 1.8;
    context.beginPath();
    context.ellipse(-3, -8, 6, 4.2, -0.35, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  } else if (icon === "arrow") {
    context.strokeStyle = "#ffd166";
    context.lineWidth = 2.8;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(-10, 10);
    context.lineTo(7, -7);
    context.stroke();
    context.strokeStyle = "#fff";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-10, 10);
    context.lineTo(-11, 5);
    context.moveTo(-10, 10);
    context.lineTo(-5, 11);
    context.stroke();
    context.fillStyle = color;
    context.strokeStyle = "#1b1116";
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(11, -11);
    context.lineTo(3, -9);
    context.lineTo(6, -6);
    context.lineTo(9, -3);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (icon === "brimstone") {
    // Алхимический знак термолуча
    context.strokeStyle = "#ff2a5f";
    context.lineWidth = 2.8;
    context.lineCap = "round";
    context.beginPath();
    context.arc(-5, 5, 4.5, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.arc(5, 5, 4.5, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(0, 5);
    context.lineTo(0, -11);
    context.moveTo(-6, -3);
    context.lineTo(6, -3);
    context.moveTo(-5, -8);
    context.lineTo(5, -8);
    context.stroke();
  } else if (icon === "fang") {
    context.fillStyle = "#f8f9fa";
    context.strokeStyle = "#1b1116";
    context.lineWidth = 1.8;
    context.beginPath();
    context.moveTo(-8, -10);
    context.lineTo(-2, -10);
    context.lineTo(-5, 9);
    context.closePath();
    context.moveTo(2, -10);
    context.lineTo(8, -10);
    context.lineTo(5, 9);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.beginPath();
    context.arc(-5, 9, 2.4, 0, Math.PI * 2);
    context.arc(5, 9, 2.4, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "crossbow") {
    context.strokeStyle = "#ffb703";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 2, 10, Math.PI * 1.1, Math.PI * 1.9);
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, 11);
    context.lineTo(0, -10);
    context.stroke();
    context.fillStyle = "#fff";
    context.beginPath();
    context.moveTo(0, -13);
    context.lineTo(-4, -7);
    context.lineTo(4, -7);
    context.closePath();
    context.fill();
  } else if (icon === "bolt") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(2, -12);
    context.lineTo(-7, 1);
    context.lineTo(0, 1);
    context.lineTo(-3, 12);
    context.lineTo(8, -2);
    context.lineTo(1, -2);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (icon === "scythe") {
    context.strokeStyle = "#343a40";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-8, 11);
    context.lineTo(5, -9);
    context.stroke();
    context.fillStyle = color;
    context.strokeStyle = "#1b1116";
    context.lineWidth = 1.8;
    context.beginPath();
    context.moveTo(5, -9);
    context.quadraticCurveTo(-8, -14, -10, -2);
    context.quadraticCurveTo(-2, -6, 4, -5);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (icon === "sword") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-8, 8);
    context.lineTo(9, -11);
    context.lineTo(12, -8);
    context.lineTo(-5, 11);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = "#ffd166";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-9, 3);
    context.lineTo(-2, 10);
    context.stroke();
  } else if (icon === "ice") {
    context.fillStyle = color;
    context.strokeStyle = "#1b1116";
    context.lineWidth = 1.8;
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#03045e";
    context.beginPath();
    context.ellipse(0, 0, 3, 6.5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(-3, -3, 2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "orb") {
    context.fillStyle = color;
    context.strokeStyle = "#f3d5ff";
    context.lineWidth = 2;
    context.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * 10.5,
        py = Math.sin(a) * 10.5;
      i === 0 ? context.moveTo(px, py) : context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(0, 0, 3.2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "ring") {
    context.strokeStyle = color;
    context.lineWidth = 4;
    context.beginPath();
    context.arc(0, 1, 8, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#d8f3dc";
    context.beginPath();
    context.arc(0, -7, 3.5, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "flask") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-4, -10);
    context.lineTo(4, -10);
    context.lineTo(4, -5);
    context.lineTo(9, 4);
    context.lineTo(6, 10);
    context.lineTo(-6, 10);
    context.lineTo(-9, 4);
    context.lineTo(-4, -5);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (icon === "aegis") {
    context.fillStyle = color;
    context.strokeStyle = "#7a4b00";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -12);
    context.lineTo(10, -7);
    context.lineTo(8, 5);
    context.lineTo(0, 12);
    context.lineTo(-8, 5);
    context.lineTo(-10, -7);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#fff8d6";
    context.beginPath();
    context.arc(0, -1, 4, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "shield") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, -11);
    context.lineTo(10, -6);
    context.lineTo(8, 5);
    context.lineTo(0, 12);
    context.lineTo(-8, 5);
    context.lineTo(-10, -6);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = "#495057";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -9);
    context.lineTo(0, 9);
    context.stroke();
  } else if (icon === "butterfly") {
    context.fillStyle = color;
    context.strokeStyle = "#1b4332";
    context.lineWidth = 1.6;
    context.beginPath();
    context.ellipse(-6, -3, 6.5, 4.5, -0.4, 0, Math.PI * 2);
    context.ellipse(6, -3, 6.5, 4.5, 0.4, 0, Math.PI * 2);
    context.ellipse(-5, 5, 5, 3.5, 0.4, 0, Math.PI * 2);
    context.ellipse(5, 5, 5, 3.5, -0.4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  } else if (icon === "wings") {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(-6, -2, 6, 9, -0.4, 0, Math.PI * 2);
    context.ellipse(6, -2, 6, 9, 0.4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  } else if (icon === "flame") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, -12);
    context.quadraticCurveTo(10, -1, 6, 9);
    context.quadraticCurveTo(0, 13, -6, 9);
    context.quadraticCurveTo(-10, -1, 0, -12);
    context.fill();
    context.stroke();
  } else if (icon === "crown") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-10, 7);
    context.lineTo(-10, -6);
    context.lineTo(-4, 0);
    context.lineTo(0, -9);
    context.lineTo(4, 0);
    context.lineTo(10, -6);
    context.lineTo(10, 7);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (icon === "tarrasque") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, 10);
    context.bezierCurveTo(-12, 2, -12, -10, 0, -4);
    context.bezierCurveTo(12, -10, 12, 2, 0, 10);
    context.fill();
    context.stroke();
    context.strokeStyle = "#ffd166";
    context.lineWidth = 2.2;
    context.beginPath();
    context.moveTo(-5, -1);
    context.lineTo(5, -1);
    context.moveTo(0, -6);
    context.lineTo(0, 5);
    context.stroke();
  } else if (icon === "heart") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, 10);
    context.bezierCurveTo(-12, 2, -12, -10, 0, -4);
    context.bezierCurveTo(12, -10, 12, 2, 0, 10);
    context.fill();
    context.stroke();
  } else if (icon === "spider") {
    context.strokeStyle = "#1b1116";
    context.lineWidth = 2;
    for (const s of [-1, 1]) {
      for (const ly of [-4, 0, 4]) {
        context.beginPath();
        context.moveTo(s * 5, ly);
        context.lineTo(s * 12, ly - 3);
        context.stroke();
      }
    }
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 2, 7.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#e63946";
    for (const ex of [-4, -1.4, 1.4, 4]) {
      context.beginPath();
      context.arc(ex, -1, 1.4, 0, Math.PI * 2);
      context.fill();
    }
  } else if (icon === "milk") {
    context.fillStyle = "#f8f9fa";
    context.fillRect(-6, -4, 12, 15);
    context.strokeRect(-6, -4, 12, 15);
    context.fillStyle = "#adb5bd";
    context.beginPath();
    context.moveTo(-6, -4);
    context.lineTo(-3, -10);
    context.lineTo(3, -10);
    context.lineTo(6, -4);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#74c7ff";
    context.fillRect(-5, 2, 10, 5);
  } else if (icon === "parasite") {
    context.fillStyle = color;
    context.beginPath();
    context.arc(-3, 2, 6, 0, Math.PI * 2);
    context.arc(5, -2, 4.5, 0, Math.PI * 2);
    context.arc(3, 6, 4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(-3, 1, 2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "ipecac") {
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 3, 8.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#d9ed92";
    context.beginPath();
    context.arc(-3, 0, 2.5, 0, Math.PI * 2);
    context.arc(3, 5, 1.8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#5c3b23";
    context.fillRect(-3.5, -10, 7, 5);
    context.strokeRect(-3.5, -10, 7, 5);
  } else if (icon === "venom") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, -12);
    context.quadraticCurveTo(10, 0, 6, 8);
    context.quadraticCurveTo(0, 12, -6, 8);
    context.quadraticCurveTo(-10, 0, 0, -12);
    context.fill();
    context.stroke();
    context.fillStyle = "#d9ed92";
    context.beginPath();
    context.arc(-2, 3, 2.3, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "mantle") {
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#fff";
    context.fillRect(-2, -6, 4, 12);
    context.fillRect(-6, -2, 12, 4);
  } else if (icon === "orbit") {
    context.strokeStyle = "#ffd166";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, 9.5, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = color;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      context.beginPath();
      context.arc(Math.cos(a) * 9.5, Math.sin(a) * 9.5, 3, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
  } else if (icon === "mask") {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(0, 0, 9, 11, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#140c12";
    context.beginPath();
    context.ellipse(-3.5, -2, 2.2, 3, 0, 0, Math.PI * 2);
    context.ellipse(3.5, -2, 2.2, 3, 0, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "chalice") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-8, -9);
    context.lineTo(8, -9);
    context.quadraticCurveTo(8, 2, 0, 3);
    context.quadraticCurveTo(-8, 2, -8, -9);
    context.fill();
    context.stroke();
    context.strokeStyle = "#ffd166";
    context.lineWidth = 2.6;
    context.beginPath();
    context.moveTo(0, 3);
    context.lineTo(0, 10);
    context.moveTo(-5, 10);
    context.lineTo(5, 10);
    context.stroke();
  } else if (icon === "hourglass") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-7, -10);
    context.lineTo(7, -10);
    context.lineTo(1, 0);
    context.lineTo(7, 10);
    context.lineTo(-7, 10);
    context.lineTo(-1, 0);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (icon === "magnet") {
    context.strokeStyle = color;
    context.lineWidth = 4.5;
    context.beginPath();
    context.arc(0, -1, 7.5, Math.PI, 0);
    context.lineTo(7.5, 8);
    context.moveTo(-7.5, -1);
    context.lineTo(-7.5, 8);
    context.stroke();
    context.fillStyle = "#e5e5e5";
    context.fillRect(-10, 6, 5, 4);
    context.fillRect(5, 6, 5, 4);
  } else if (icon === "prism") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, -11);
    context.lineTo(10, 8);
    context.lineTo(-10, 8);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = "#fff";
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(0, -6);
    context.lineTo(4, 5);
    context.stroke();
  } else if (icon === "frostcore") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, -11);
    context.lineTo(9, 0);
    context.lineTo(0, 11);
    context.lineTo(-9, 0);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(0, 0, 3, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "lantern") {
    context.fillStyle = "#2b2d42";
    context.fillRect(-6, -9, 12, 3);
    context.fillRect(-6, 7, 12, 3);
    context.fillStyle = color;
    context.fillRect(-5, -6, 10, 13);
    context.strokeRect(-5, -6, 10, 13);
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(0, 0.5, 2.8, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "kilncore") {
    context.fillStyle = "#24191e";
    context.beginPath();
    context.arc(0, 0, 10.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#ff6b00";
    context.beginPath();
    context.moveTo(0, -8.5);
    context.lineTo(7, 0);
    context.lineTo(0, 8.5);
    context.lineTo(-7, 0);
    context.closePath();
    context.fill();
    context.fillStyle = "#ffe066";
    context.beginPath();
    context.arc(0, 0, 3.2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "amber") {
    context.fillStyle = "#f4a261";
    context.beginPath();
    context.moveTo(0, -11);
    context.lineTo(8.5, -2);
    context.lineTo(6.5, 9.5);
    context.lineTo(-6.5, 9.5);
    context.lineTo(-8.5, -2);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#fff3b0";
    context.beginPath();
    context.arc(-2.5, -2, 2.8, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "spring") {
    context.strokeStyle = color;
    context.lineWidth = 2.8;
    context.beginPath();
    context.arc(0, 0, 9.5, 0, Math.PI * 1.65);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, 5.2, 0.4, Math.PI * 1.9);
    context.stroke();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(0, 0, 2.2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "scales") {
    context.strokeStyle = color;
    context.lineWidth = 2.4;
    context.beginPath();
    context.moveTo(0, -10);
    context.lineTo(0, 9);
    context.moveTo(-10, -5);
    context.lineTo(10, -5);
    context.moveTo(-6, 9);
    context.lineTo(6, 9);
    context.stroke();
    context.fillStyle = color;
    context.beginPath();
    context.arc(-8, 1, 4, 0, Math.PI);
    context.arc(8, 1, 4, 0, Math.PI);
    context.fill();
  } else if (icon === "fan") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, 9);
    context.arc(0, 9, 15, -Math.PI * 0.82, -Math.PI * 0.18);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = "#fff3b0";
    context.lineWidth = 1.4;
    for (const ang of [-2.2, -1.88, -1.57, -1.26, -0.94]) {
      context.beginPath();
      context.moveTo(0, 9);
      context.lineTo(Math.cos(ang) * 14, 9 + Math.sin(ang) * 14);
      context.stroke();
    }
  } else if (icon === "dice") {
    context.fillStyle = "#fff3e6";
    context.fillRect(-9, -9, 18, 18);
    context.strokeRect(-9, -9, 18, 18);
    context.fillStyle = color;
    for (const [dx, dy] of [[-4, -4], [4, -4], [0, 0], [-4, 4], [4, 4]]) {
      context.beginPath();
      context.arc(dx, dy, 1.9, 0, Math.PI * 2);
      context.fill();
    }
  } else if (icon === "anchor") {
    context.strokeStyle = color;
    context.lineWidth = 2.8;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(0, -8);
    context.lineTo(0, 9);
    context.moveTo(-6, -3);
    context.lineTo(6, -3);
    context.stroke();
    context.beginPath();
    context.arc(0, 2, 8, 0.25, Math.PI - 0.25);
    context.stroke();
    context.beginPath();
    context.arc(0, -9.5, 2.2, 0, Math.PI * 2);
    context.stroke();
  } else if (icon === "potion") {
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 4, 7.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#cbd5e1";
    context.fillRect(-3.5, -10, 7, 6);
    context.strokeRect(-3.5, -10, 7, 6);
  } else if (icon === "maul") {
    context.strokeStyle = "#8d6e63";
    context.lineWidth = 3.2;
    context.beginPath();
    context.moveTo(-7, 10);
    context.lineTo(4, -3);
    context.stroke();
    context.fillStyle = color;
    context.fillRect(-3, -11, 13, 8);
    context.strokeRect(-3, -11, 13, 8);
  } else if (icon === "reactor") {
    context.fillStyle = "#1e293b";
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 0, 5.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#fff";
    context.beginPath();
    context.arc(0, 0, 2.2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "leech") {
    context.strokeStyle = color;
    context.lineWidth = 5;
    context.lineCap = "round";
    context.beginPath();
    context.arc(0, 0, 7.5, 0.4, Math.PI * 1.7);
    context.stroke();
    context.fillStyle = "#ffccd5";
    context.beginPath();
    context.arc(6.5, -3, 2, 0, Math.PI * 2);
    context.fill();
  } else if (icon === "sickle") {
    context.strokeStyle = "#8d6e63";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-7, 10);
    context.lineTo(-2, 3);
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = 3.2;
    context.beginPath();
    context.arc(1, -2, 8.5, -Math.PI * 0.85, Math.PI * 0.35);
    context.stroke();
  } else if (icon === "guillotine") {
    context.strokeStyle = "#94a3b8";
    context.lineWidth = 2.4;
    context.strokeRect(-8, -10, 16, 20);
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-6.5, -8);
    context.lineTo(6.5, -8);
    context.lineTo(6.5, 2);
    context.lineTo(-6.5, -3);
    context.closePath();
    context.fill();
  } else if (icon === "flywheel") {
    context.strokeStyle = color;
    context.lineWidth = 3.2;
    context.beginPath();
    context.arc(0, 0, 8.5, 0, Math.PI * 2);
    context.stroke();
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-8, 0);
    context.lineTo(8, 0);
    context.moveTo(0, -8);
    context.lineTo(0, 8);
    context.stroke();
  } else if (icon === "thorns") {
    context.strokeStyle = "#2d6a4f";
    context.lineWidth = 3.2;
    context.beginPath();
    context.arc(0, 1, 8, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = color;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      context.beginPath();
      context.arc(Math.cos(a) * 9.5, 1 + Math.sin(a) * 9.5, 2.2, 0, Math.PI * 2);
      context.fill();
    }
  } else if (icon === "boots") {
    context.fillStyle = "#1e3a5f";
    context.beginPath();
    context.moveTo(-6, -9);
    context.lineTo(2, -9);
    context.lineTo(2, 2);
    context.lineTo(9, 4);
    context.lineTo(9, 9);
    context.lineTo(-6, 9);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.fillRect(-4, -5, 5, 3);
  } else if (icon === "bellows") {
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 3, 8.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#7a4b00";
    context.fillRect(-4, -9, 8, 4);
    context.fillStyle = "#fff3b0";
    context.font = "800 10px Rubik, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("$", 0, 3.5);
  } else if (icon === "filter") {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-9, -9);
    context.lineTo(9, -9);
    context.lineTo(2.5, 2);
    context.lineTo(2.5, 10);
    context.lineTo(-2.5, 10);
    context.lineTo(-2.5, 2);
    context.closePath();
    context.fill();
    context.stroke();
  } else {
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 0, 9.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "rgba(255,255,255,0.45)";
    context.beginPath();
    context.arc(-3, -3, 3, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

"use strict";

// ====================================================================
// 3. БАЗЫ ДАННЫХ: СПОСОБНОСТИ, КАРМАННЫЕ ПРЕДМЕТЫ, ГЕРОИ, ЭТАЖИ, ПРЕДМЕТЫ
// ====================================================================
const ABILITIES_DB = {
  // --- 1. СОЛЬВЕР (АЛХИМИК) ---
  acid_flask: {
    id: "acid_flask",
    name: "Кислота",
    fullName: "Кислотная колба",
    mana: 30,
    cd: 7.0,
    color: "#80ed99",
    svg: '<path d="M9 3h6v4l4 8a4 4 0 0 1-3.6 6H8.6A4 4 0 0 1 5 15l4-8V3z" fill="#38b000" stroke="#ccff33" stroke-width="1.6"/><circle cx="11" cy="14" r="1.6" fill="#ccff33"/><circle cx="14.5" cy="16.5" r="1.2" fill="#ccff33"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Бросает колбу в ближайшего врага: взрыв по области, сильный яд и разъедание брони."
        : lvl === 2
          ? "Урон и радиус +45%, дольше отравление всех задетых врагов."
          : "Урон +90% и разлёт 4 кислотных брызг вокруг места взрыва!",
  },
  mercury_dash: {
    id: "mercury_dash",
    name: "Ртуть",
    fullName: "Ртутный сдвиг",
    mana: 26,
    cd: 6.5,
    color: "#a8dadc",
    svg: '<path d="M4 12h12m-4-5l6 5-6 5" fill="none" stroke="#a8dadc" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="12" r="2.2" fill="#80ed99"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Мгновенный рывок вперёд сквозь снаряды; оставляет ядовитую вспышку позади."
        : lvl === 2
          ? "Дальше рывок, шире ядовитый взрыв и ускорение шага на 3с."
          : "Стирает снаряды на старте и финише, травит врагов и даёт +0.5с неуязвимости!",
  },
  philosopher_transmute: {
    id: "philosopher_transmute",
    name: "Алембик",
    fullName: "Трансмутация",
    mana: 36,
    cd: 10.5,
    color: "#ffd166",
    svg: '<circle cx="12" cy="12" r="8" fill="none" stroke="#ffd166" stroke-width="2"/><polygon points="12,5 18,16 6,16" fill="rgba(255,209,102,0.35)" stroke="#fff3b0" stroke-width="1.5"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Превращает вражеские снаряды вокруг в монеты (+1$) и ману, раня ближайших врагов."
        : lvl === 2
          ? "Огромный радиус, +50% урона и двойная выгода маны за снаряды."
          : "Если поглощено 4+ снаряда — восстанавливает +0.5 сердца (или души)!",
  },

  // --- 2. БАСТИОН (СТРАЖ КОЛОКОЛА) ---
  bell_aegis: {
    id: "bell_aegis",
    name: "Набат",
    fullName: "Покров Набата",
    mana: 34,
    cd: 12.0,
    color: "#e9c46a",
    svg: '<path d="M12 3a6 6 0 0 1 6 6v5l2 2H4l2-2V9a6 6 0 0 1 6-6z" fill="#e9c46a" stroke="#fff3b0" stroke-width="1.5"/><circle cx="12" cy="19" r="2" fill="#f4a261"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Бронзовый барьер на 3.8с: сносит вражеские снаряды и защищает от шипов."
        : lvl === 2
          ? "Барьер на 5.0с и +20% скорости движения под куполом."
          : "Барьер на 6.2с, +30% скорости и отбрасывающая ударная волна!",
  },
  iron_toll: {
    id: "iron_toll",
    name: "Звон",
    fullName: "Погребальный звон",
    mana: 32,
    cd: 8.0,
    color: "#f4a261",
    svg: '<circle cx="12" cy="12" r="4" fill="#f4a261"/><circle cx="12" cy="12" r="8" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="4 3"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Тяжёлая звуковая волна вокруг героя: урон, отброс и замедление врагов."
        : lvl === 2
          ? "Больше радиус (260), урон +50% и снос всех снарядов в зоне."
          : "Сокрушительный звон (320): пробивает броню и сбивает снаряды по всей арене!",
  },
  bastion_oath: {
    id: "bastion_oath",
    name: "Бастион",
    fullName: "Удар Твердыни",
    mana: 28,
    cd: 6.0,
    color: "#adb5bd",
    svg: '<polygon points="12,3 20,8 17,20 7,20 4,8" fill="#8d99ae" stroke="#e9c46a" stroke-width="1.8"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Запускает 3 тяжёлых резонансных валуна веером с сильным отбрасыванием."
        : lvl === 2
          ? "5 пробивающих валунов с повышенным уроном и разрушением брони."
          : "7 тяжёлых валунов и мгновенный заряд Контратаки!",
  },

  // --- 3. ХРОНАР (ЧАСОВЩИК) ---
  time_snare: {
    id: "time_snare",
    name: "Стазис",
    fullName: "Хроностазис",
    mana: 38,
    cd: 11.5,
    color: "#72efdd",
    svg: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="#72efdd" stroke-width="2"/><path d="M12 7v5l3.5 2.5" fill="none" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Останавливает время для всех врагов на 2.2с и замедляет их после выхода."
        : lvl === 2
          ? "Заморозка на 3.1с и уничтожение всех вражеских снарядов в комнате."
          : "Заморозка на 4.0с, снос снарядов и временной урон по всем врагам!",
  },
  pendulum_ray: {
    id: "pendulum_ray",
    name: "Маятник",
    fullName: "Луч Маятника",
    mana: 34,
    cd: 7.5,
    color: "#ffd166",
    svg: '<path d="M12 3v12" stroke="#ffd166" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17" r="4" fill="#4cc9f0" stroke="#ffd166" stroke-width="1.6"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Золотой часовой луч через всю комнату в сторону прицела."
        : lvl === 2
          ? "Более широкий луч с пробитием брони и +45% урона."
          : "Тройной веер золотых лучей, разрезающий всю комнату!",
  },
  clock_rewind: {
    id: "clock_rewind",
    name: "Откат",
    fullName: "Перемотка времени",
    mana: 28,
    cd: 9.0,
    color: "#90e0ef",
    svg: '<path d="M7 8a7 7 0 1 1-1.5 7.5" fill="none" stroke="#90e0ef" stroke-width="2.2" stroke-linecap="round"/><path d="M4 5v5h5" fill="none" stroke="#ffd166" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Возвращает героя на позицию 2с назад, восполняя выносливость и взрывая точку старта."
        : lvl === 2
          ? "Сильнее временной взрыв, снос снарядов и сброс КД переката."
          : "Сбрасывает КД переката, сносит снаряды и даёт 0.7с неуязвимости +25 маны!",
  },

  // --- 4. ПИРИЯ (СТЕКЛОДУВ ПЕПЛА) ---
  molten_lance: {
    id: "molten_lance",
    name: "Стекло",
    fullName: "Копьё Расплава",
    mana: 28,
    cd: 5.8,
    color: "#ff7b00",
    svg: '<path d="M4 20L20 4m-7 0h7v7" fill="none" stroke="#ff7b00" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15" cy="9" r="2.2" fill="#ffe066"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Пробивающее копьё жидкого стекла: поджигает врагов и взрывается у стены."
        : lvl === 2
          ? "Запускает 3 раскалённых копья веером с поджогом."
          : "5 огненных копий с гарантированным критом и взрывами!",
  },
  cinder_ring: {
    id: "cinder_ring",
    name: "Горн",
    fullName: "Кольцо Горна",
    mana: 34,
    cd: 8.5,
    color: "#ff595e",
    svg: '<circle cx="12" cy="12" r="5" fill="#ff595e"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3" stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Разбрасывает 8 раскалённых осколков стекла вокруг и поджигает ближайших врагов."
        : lvl === 2
          ? "12 рикошетящих осколков и уничтожение вражеских снарядов рядом."
          : "16 огненных осколков с двойным рикошетом и взрывной волной!",
  },
  kiln_overdrive: {
    id: "kiln_overdrive",
    name: "Закалка",
    fullName: "Перекал Горнила",
    mana: 42,
    cd: 13.0,
    color: "#ffb703",
    svg: '<path d="M12 2c3.5 4.2 6.5 7 6.5 11.5a6.5 6.5 0 1 1-13 0c0-3 1.5-5.5 3-7.5 0 2 1 3 2.5 3.5-.5-2.5 0-5 1-7.5z" fill="#ff7b00" stroke="#ffe066" stroke-width="1.4"/>',
    desc: (lvl) =>
      lvl === 1
        ? "На 4.5с даёт двойной урон и вспышку жара вокруг героя."
        : lvl === 2
          ? "Двойной урон на 6.0с, ускорение шага и поджог врагов рядом."
          : "Двойной урон и ускорение на 7.5с + мощный взрыв пепла вокруг!",
  },

  // --- 5. ВЕРЕСК (ТКАЧ ТЕРНИЙ) ---
  briar_volley: {
    id: "briar_volley",
    name: "Тернии",
    fullName: "Залп Терний",
    mana: 26,
    cd: 5.5,
    color: "#70e000",
    svg: '<path d="M4 18L19 5M8 10l4 1M13 6l4 1M10 15l4 1" stroke="#70e000" stroke-width="2.2" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Выпускает веер из 5 колючих шипов, отравляющих врагов."
        : lvl === 2
          ? "7 пробивающих шипов с повышенным уроном и долгим ядом."
          : "9 самонаводящихся пробивающих шипов с разъеданием брони!",
  },
  spore_bloom: {
    id: "spore_bloom",
    name: "Споры",
    fullName: "Цветение Спор",
    mana: 34,
    cd: 8.5,
    color: "#b5e48c",
    svg: '<circle cx="12" cy="12" r="4" fill="#70e000"/><circle cx="7" cy="7" r="2.2" fill="#d9ed92"/><circle cx="17" cy="8" r="2" fill="#d9ed92"/><circle cx="8" cy="17" r="2" fill="#d9ed92"/><circle cx="17" cy="16" r="2.2" fill="#d9ed92"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Взрывает споровый бутон под ближайшим врагом: яд и замедление по области."
        : lvl === 2
          ? "Взрывает 2 бутона под разными врагами с +40% урона."
          : "Взрывает 3 бутона, разрушает броню и замедляет всю группу!",
  },
  root_carapace: {
    id: "root_carapace",
    name: "Кора",
    fullName: "Панцирь Корней",
    mana: 38,
    cd: 12.5,
    color: "#52b788",
    svg: '<path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7l7-4z" fill="#2d6a4f" stroke="#95d5b2" stroke-width="1.8"/><path d="M12 7v9M9 11l3-2 3 2" stroke="#d8f3dc" stroke-width="1.6" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Окружает героя щитом Святой мантии на 1 удар и ускоряет регенерацию на 5с."
        : lvl === 2
          ? "Щит мантии, регенерация 7с и кольцевой выброс 6 шипов."
          : "Щит мантии, регенерация 9с, снос снарядов и 10 ядовитых шипов!",
  },

  // --- 6. МИРАЖ (ЗЕРКАЛЬЩИК) ---
  prism_blink: {
    id: "prism_blink",
    name: "Блик",
    fullName: "Зеркальный блик",
    mana: 26,
    cd: 6.0,
    color: "#34d399",
    svg: '<polygon points="12,3 20,12 12,21 4,12" fill="rgba(52,211,153,0.28)" stroke="#34d399" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="#fff"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Телепорт вперёд с зарядом Контратаки (суперкрит) и взрывом на старте."
        : lvl === 2
          ? "Дальше телепорт, 4 хрустальных осколка и 0.45с неуязвимости."
          : "6 самонаводящихся осколков, 0.7с неуязвимости и заряд Контратаки!",
  },
  shard_fan: {
    id: "shard_fan",
    name: "Осколки",
    fullName: "Веер Зеркал",
    mana: 30,
    cd: 6.5,
    color: "#6ee7b7",
    svg: '<path d="M12 19L5 5l5 7 2-8 2 8 5-7-7 14z" fill="#6ee7b7" stroke="#065f46" stroke-width="1.2"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Выпускает 6 рикошетящих зеркальных клинков с высоким шансом крита."
        : lvl === 2
          ? "9 клинков с двойным рикошетом и повышенным уроном."
          : "12 пробивающих зеркальных клинков с гарантированным критом!",
  },
  refraction: {
    id: "refraction",
    name: "Сдвиг",
    fullName: "Преломление света",
    mana: 34,
    cd: 11.0,
    color: "#a7f3d0",
    svg: '<circle cx="9" cy="12" r="5.5" fill="none" stroke="#6ee7b7" stroke-width="2"/><circle cx="15" cy="12" r="5.5" fill="none" stroke="#f5c451" stroke-width="2"/>',
    desc: (lvl) =>
      lvl === 1
        ? "На 4.5с даёт +40% уклонения, ускорение и сносит снаряды рядом."
        : lvl === 2
          ? "Действует 6.0с, заряжает Контратаку и отбрасывает врагов."
          : "Действует 7.5с, сносит снаряды, заряжает Контратаку и восполняет 50% выносл.!",
  },

  // --- 7. ГРОМОБОЙ (МЕХАНИК ИСКР) ---
  arc_pylon: {
    id: "arc_pylon",
    name: "Разряд",
    fullName: "Дуговой разряд",
    mana: 34,
    cd: 7.5,
    color: "#38bdf8",
    svg: '<path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.3"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Бьёт цепной молнией по 3 ближайшим врагам с высоким уроном."
        : lvl === 2
          ? "Поражает до 5 врагов, урон +45% и короткое замедление."
          : "Поражает до 7 врагов, урон +90%, пробивает броню и оглушает!",
  },
  magnetic_pulse: {
    id: "magnetic_pulse",
    name: "Магнит",
    fullName: "Магнитный импульс",
    mana: 32,
    cd: 8.5,
    color: "#60a5fa",
    svg: '<path d="M6 5v7a6 6 0 0 0 12 0V5" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/><path d="M4 5h4M16 5h4" stroke="#f5c451" stroke-width="2.4" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Стягивает врагов к центру разряда и бьёт током по области."
        : lvl === 2
          ? "Сильнее стяжка, шире радиус и снос вражеских снарядов."
          : "Мощная стяжка всей комнаты, двойной разряд и пробитие брони!",
  },
  overcharge_coil: {
    id: "overcharge_coil",
    name: "Катушка",
    fullName: "Шаровые молнии",
    mana: 36,
    cd: 9.0,
    color: "#7dd3fc",
    svg: '<circle cx="12" cy="12" r="5" fill="#0284c7" stroke="#bae6fd" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Выпускает 4 пробивающие шаровые молнии вокруг героя."
        : lvl === 2
          ? "6 самонаводящихся шаровых молний с замедлением."
          : "8 самонаводящихся шаровых молний и +40% выносливости!",
  },

  // --- 8. АСТРА (ЗВЕЗДОЧЁТ) ---
  gravity_well: {
    id: "gravity_well",
    name: "Воронка",
    fullName: "Гравитационная воронка",
    mana: 36,
    cd: 9.0,
    color: "#c77dff",
    svg: '<circle cx="12" cy="12" r="3.5" fill="#1b0d26" stroke="#e0aaff" stroke-width="2"/><circle cx="12" cy="12" r="8" fill="none" stroke="#c77dff" stroke-width="1.8" stroke-dasharray="5 3"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Открывает воронку у ближайшего врага, стягивая и раня всех вокруг."
        : lvl === 2
          ? "Радиус +45%, урон +50% и уничтожение снарядов в воронке."
          : "Схлопывание с критом, разрушением брони и огромной стяжкой!",
  },
  comet_rain: {
    id: "comet_rain",
    name: "Кометы",
    fullName: "Звездопад",
    mana: 38,
    cd: 9.5,
    color: "#f5c451",
    svg: '<polygon points="15,4 17,9 22,9.5 18,13 19.5,18 15,15 10.5,18 12,13 8,9.5 13,9" fill="#f5c451"/><path d="M9 15l-5 5M6 12l-3 3" stroke="#e0aaff" stroke-width="1.8" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Обрушивает 3 падающие кометы на врагов в комнате."
        : lvl === 2
          ? "5 комет с расширенным радиусом взрыва и поджогом."
          : "7 звёздных комет с критическим уроном и ударными волнами!",
  },
  eclipse_nova: {
    id: "eclipse_nova",
    name: "Затмение",
    fullName: "Нова Затмения",
    mana: 34,
    cd: 8.5,
    color: "#e0aaff",
    svg: '<circle cx="12" cy="12" r="7" fill="#3c096c" stroke="#f5c451" stroke-width="2"/><circle cx="14.5" cy="10.5" r="5" fill="#14171f"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Стирает снаряды вокруг и выпускает кольцо из 10 самонаводящихся звёзд."
        : lvl === 2
          ? "14 самонаводящихся звёзд и ускорение на 3.5с."
          : "18 пробивающих звёзд, снос снарядов и +25 маны!",
  },
  // --- 9. ВЬЮГА (ЛЕДЯНОЙ РЫЦАРЬ) ---
  glacier_lance: {
    id: "glacier_lance",
    name: "Хребет",
    fullName: "Ледяной хребет",
    mana: 28,
    cd: 5.8,
    color: "#72efdd",
    svg: '<polygon points="4,19 8,9 11,19" fill="#4cc9f0" stroke="#caf0f8" stroke-width="1.2"/><polygon points="9,19 13,5 17,19" fill="#72efdd" stroke="#e0fbfc" stroke-width="1.3"/><polygon points="15,19 18,10 21,19" fill="#90e0ef" stroke="#caf0f8" stroke-width="1.2"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Волна-домино из 5 ледяных шипов по линии: вырастают по очереди, замедляют врагов и сбивают пули."
        : lvl === 2
          ? "7 крупных ледяных шипов дальше по линии с +40% урона и пробитием брони."
          : "9 гигантских шипов + морозный взрыв на кончике хребта с критом!",
  },
  blizzard_ward: {
    id: "blizzard_ward",
    name: "Буран",
    fullName: "Вихрь Бурана",
    mana: 34,
    cd: 11.0,
    color: "#4cc9f0",
    svg: '<path d="M4 12a8 8 0 0 1 13.5-5.7M20 12a8 8 0 0 1-13.5 5.7" fill="none" stroke="#72efdd" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="12" r="3" fill="#e0fbfc"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Окружает героя живым снежным бураном на 3.2с: режет врагов рядом, замедляет и гасит пули."
        : lvl === 2
          ? "Буран 4.2с, шире радиус, сильнее тики и даёт щит Святой мантии."
          : "Буран 5.2с + щит мантии, а в финале разлетается 8 ледяными клинками!",
  },
  permafrost_fall: {
    id: "permafrost_fall",
    name: "Тюрьма",
    fullName: "Ледяная тюрьма",
    mana: 38,
    cd: 9.5,
    color: "#90e0ef",
    svg: '<polygon points="6,19 7,6 10,19" fill="#72efdd"/><polygon points="10.5,19 12,4 13.5,19" fill="#caf0f8"/><polygon points="14,19 17,6 18,19" fill="#4cc9f0"/><path d="M4 19h16" stroke="#90e0ef" stroke-width="2" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Запирает ближайшего врага в клетке из ледяных колонн (стазис), затем раскалывает её с уроном."
        : lvl === 2
          ? "Запирает 2 врагов сразу, +45% урона при расколе и разрушение брони."
          : "Запирает 3 врагов на 2.2с, а финальный раскол бьёт гарантированным критом!",
  },

  // --- 10. САНГВИН (ЖНЕЦ КРОВИ) ---
  crimson_scythe: {
    id: "crimson_scythe",
    name: "Жатва",
    fullName: "Жатва Косы",
    mana: 26,
    cd: 5.0,
    color: "#ff2a5f",
    svg: '<path d="M5 17C5 9 11 4 19 6c-4 2-6 5-6 9" fill="none" stroke="#ff2a5f" stroke-width="2.6" stroke-linecap="round"/><path d="M7 19L16 8" stroke="#e9d8a6" stroke-width="1.8" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Широкий ближний круговой взмах косой (210°): сносит пули и критует по врагам ниже 40% HP."
        : lvl === 2
          ? "Взмах 300° с увеличенным радиусом, +45% урона и пробитием брони."
          : "Полный круг 360° + бросок огромной алой косы-бумеранга вперёд и обратно!",
  },
  sanguine_call: {
    id: "sanguine_call",
    name: "Узы",
    fullName: "Кровавые узы",
    mana: 36,
    cd: 11.0,
    color: "#e63946",
    svg: '<circle cx="6" cy="12" r="2.8" fill="#ff2a5f"/><circle cx="18" cy="7" r="2.2" fill="#ff758f"/><circle cx="18" cy="17" r="2.2" fill="#ff758f"/><path d="M8.5 11L16 8M8.5 13L16 16" stroke="#ff4d6d" stroke-width="2" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Протягивает кровавые цепи к 3 врагам: наносит урон, замедляет и лечит +0.5♥ (от 2+ целей)."
        : lvl === 2
          ? "Цепи к 5 врагам, +45% урона, пробитие брони и притяжка к герою."
          : "Цепи к 7 врагам с критом, сносом пуль и лечением +1♥ (или душа)!",
  },
  bat_swarm: {
    id: "bat_swarm",
    name: "Рой",
    fullName: "Кровавый рой",
    mana: 30,
    cd: 7.0,
    color: "#ff4d6d",
    svg: '<path d="M3 12c3-5 6-2 9 1 3-3 6-6 9-1-3 2-5 5-9 3-4 2-6-1-9-3z" fill="#ff4d6d" stroke="#ffd166" stroke-width="1.2"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Выпускает стаю из 5 самонаводящихся нетопырей: каждый укус возвращает +4 маны и ускоряет шаг."
        : lvl === 2
          ? "7 быстрых нетопырей (+4 маны за укус) и продлённое ускорение."
          : "10 пробивающих ядовитых нетопырей с возвратом маны и сносом пуль!",
  },

  // --- 11. МОНОЛИТ (РУННЫЙ ГОЛЕМ) ---
  seismic_slam: {
    id: "seismic_slam",
    name: "Разлом",
    fullName: "Тектонический разлом",
    mana: 30,
    cd: 6.8,
    color: "#f4a261",
    svg: '<path d="M12 19L5 6M12 19V4M12 19l7-13" stroke="#f4a261" stroke-width="2.4" stroke-linecap="round"/><path d="M9 12l3-4 3 4" fill="none" stroke="#ffd166" stroke-width="1.6"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Удар кулаками пускает 3 расходящиеся трещины по полу, подбрасывая врагов вдоль линий."
        : lvl === 2
          ? "4 длинные трещины с +45% урона, расколом брони и сносом пуль."
          : "5 огненно-рунных трещин с критическим уроном и сильным отбросом!",
  },
  rune_bastion: {
    id: "rune_bastion",
    name: "Обелиск",
    fullName: "Рунный обелиск",
    mana: 34,
    cd: 10.5,
    color: "#ffd166",
    svg: '<polygon points="12,3 17,9 15.5,20 8.5,20 7,9" fill="#4b525c" stroke="#ffd166" stroke-width="1.8"/><polygon points="12,8 14,12 12,16 10,12" fill="#ffd166"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Призывает живой обелиск на 4.5с: сам бьёт рунными импульсами по врагам и гасит пули рядом."
        : lvl === 2
          ? "Обелиск стоит 6.0с, стреляет быстрее, пробивает врагов и замедляет их."
          : "Обелиск 7.5с: мощные рикошетящие импульсы и широкая защита от снарядов!",
  },
  titan_shell: {
    id: "titan_shell",
    name: "Таран",
    fullName: "Каменный таран",
    mana: 32,
    cd: 8.5,
    color: "#e9c46a",
    svg: '<path d="M4 12h11M11 6l8 6-8 6" fill="none" stroke="#ffd166" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><rect x="3" y="8" width="4" height="8" rx="1.5" fill="#6c757d"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Бронированный рывок вперёд как валун: неуязвимость, снос пуль, урон и оглушение на пути."
        : lvl === 2
          ? "Дальше таран, шире ударная полоса, пробитие брони и заряд Контратаки."
          : "Сокрушительный таран с финишным каменным взрывом и +30% выносливости!",
  },

  // --- 12. НУЛЬ (ВЕСТНИК БЕЗДНЫ) ---
  void_rift: {
    id: "void_rift",
    name: "Разрез",
    fullName: "Разрез Реальности",
    mana: 32,
    cd: 8.5,
    color: "#9d4edd",
    svg: '<path d="M12 2L15 12L12 22L9 12Z" fill="#ffffff" stroke="#c77dff" stroke-width="1.8"/><path d="M5 12h3M16 12h3" stroke="#ff4d6d" stroke-width="2" stroke-linecap="round"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Рассекает пространство вертикальной трещиной на 2.4с: режет врагов рядом и ломает броню."
        : lvl === 2
          ? "Трещина живёт 3.2с, шире зона, +45% урона и стирает вражеские снаряды."
          : "Трещина 4.0с: в финале схлопывается с критом и разлётом пустотных осколков!",
  },
  null_step: {
    id: "null_step",
    name: "Инверсия",
    fullName: "Инверсия Бездны",
    mana: 28,
    cd: 6.5,
    color: "#e0aaff",
    svg: '<path d="M4 12a8 8 0 0 1 13-6M20 12a8 8 0 0 1-13 6" fill="none" stroke="#e0aaff" stroke-width="2" stroke-linecap="round"/><polygon points="16,4 19,7 15,8" fill="#ff4d6d"/><polygon points="8,20 5,17 9,16" fill="#c77dff"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Фазовый скачок вперёд + отражает вражеские пули рядом обратно во врагов!"
        : lvl === 2
          ? "Дальше скачок, шире зона отражения пуль и 0.55с неуязвимости."
          : "Отражает пули с двойным уроном + оставляет на старте мину Бездны!",
  },
  oblivion_ray: {
    id: "oblivion_ray",
    name: "Коллапс",
    fullName: "Коллапс Небытия",
    mana: 38,
    cd: 8.5,
    color: "#c77dff",
    svg: '<path d="M4 4l16 16M20 4L4 20" stroke="#c77dff" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="12" r="3.5" fill="#10002b" stroke="#ff4d6d" stroke-width="1.8"/>',
    desc: (lvl) =>
      lvl === 1
        ? "Запускает вращающийся крест из 2 лезвий пустоты: летит сквозь камни и многократно режет врагов."
        : lvl === 2
          ? "3 лезвия пустоты, шире размах, сжигание вражеских пуль и пробитие брони."
          : "Гигантский крест из 4 лезвий с критическими ударами через всю комнату!",
  },
};

// Единый справочник всех баффов, дебаффов и эффектов чемпионов с понятными векторными иконками
const STATUS_EFFECTS_DB = {
  // --- Отрицательные эффекты (дебаффы) ---
  burn: {
    id: "burn",
    name: "Ожог",
    short: "Ожог",
    kind: "debuff",
    color: "#ff8c1a",
    desc: "Врагам: урон со временем. Герою: выжигает выносливость (−14/с) и −15% скоростр. (тушится перекатом или Нектаром).",
    svg: '<path d="M12 2c3 3.6 6 6.5 6 11a6 6 0 1 1-12 0c0-2.6 1.2-4.8 2.8-6.6 0 1.8.8 2.9 2.1 3.4-.4-2.4-.1-5 1.1-7.8z" fill="#ff8c1a"/><path d="M12 10.5c1.5 1.8 2.6 3.2 2.6 5.1a2.6 2.6 0 1 1-5.2 0c0-1.9 1.1-3.3 2.6-5.1z" fill="#ffe066"/>',
  },
  poison: {
    id: "poison",
    name: "Яд",
    short: "Яд",
    kind: "debuff",
    color: "#80ed40",
    desc: "Врагам: урон со временем. Герою: −20% урона и вдвое слабее реген маны/выносл. (снимается Нектаром).",
    svg: '<path d="M12 2.5C12 2.5 5.5 9.8 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 9.8 12 2.5 12 2.5z" fill="#70e000"/><circle cx="10" cy="14.5" r="1.6" fill="#e9ffdb"/><circle cx="14" cy="16.5" r="1.1" fill="#e9ffdb"/>',
  },
  slow: {
    id: "slow",
    name: "Замедление",
    short: "Замедл.",
    kind: "debuff",
    color: "#4cc9f0",
    desc: "Скорость передвижения снижена (у врагов на 45%, у героев на 24%).",
    svg: '<path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1" stroke="#4cc9f0" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="12" r="2.6" fill="#caf0f8"/>',
  },
  freeze: {
    id: "freeze",
    name: "Стазис",
    short: "Стазис",
    kind: "debuff",
    color: "#72efdd",
    desc: "Время полностью остановлено: цель не может двигаться и атаковать.",
    svg: '<path d="M6 3h12v3l-4.5 6L18 18v3H6v-3l4.5-6L6 6V3z" fill="none" stroke="#72efdd" stroke-width="2" stroke-linejoin="round"/><polygon points="9,6 15,6 12,10.5" fill="#caf0f8"/><polygon points="9,18 15,18 12,13.5" fill="#72efdd"/>',
  },
  armor: {
    id: "armor",
    name: "Пробитая броня",
    short: "Броня −30%",
    kind: "debuff",
    color: "#f59e0b",
    desc: "Защита расколота: цель получает на 30% больше урона от любых атак.",
    svg: '<path d="M12 2.5L4.5 6v6c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 2.5z" fill="rgba(245,158,11,0.22)" stroke="#f59e0b" stroke-width="1.9"/><path d="M13 4.5l-3.2 5.2 3.4 2.2-2.8 6.4" fill="none" stroke="#fef08a" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  curse_fragile: {
    id: "curse_fragile",
    name: "Хрупкость ×2",
    short: "Урон ×2",
    kind: "curse",
    color: "#fb7185",
    desc: "Проклятие Хрустальной Короны: получаемый героем урон удвоен.",
    svg: '<path d="M12 20.5S4 15.2 4 9.5a4.8 4.8 0 0 1 8-3.5 4.8 4.8 0 0 1 8 3.5c0 5.7-8 11-8 11z" fill="rgba(244,63,94,0.28)" stroke="#fb7185" stroke-width="1.8"/><path d="M12.5 6.5l-2.2 4.5 2.8 2-2.2 4.8" fill="none" stroke="#ffe4e6" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  curse_dud: {
    id: "curse_dud",
    name: "Пустышки 18%",
    short: "Пустышки",
    kind: "curse",
    color: "#f43f5e",
    desc: "Шулерская Кость: 18% выстрелов срываются и наносят половину урона.",
    svg: '<rect x="4" y="4" width="16" height="16" rx="3.5" fill="rgba(244,63,94,0.2)" stroke="#f43f5e" stroke-width="1.8"/><circle cx="9" cy="9" r="1.4" fill="#fda4af"/><circle cx="15" cy="15" r="1.4" fill="#fda4af"/><path d="M6 18L18 6" stroke="#fda4af" stroke-width="1.8" stroke-linecap="round"/>',
  },
  curse_coin: {
    id: "curse_coin",
    name: "Утечка −3$",
    short: "−3$ при ударе",
    kind: "curse",
    color: "#f59e0b",
    desc: "Весы Менялы: каждое получение урона сжигает 3 монеты.",
    svg: '<circle cx="12" cy="12" r="8" fill="rgba(245,158,11,0.2)" stroke="#f59e0b" stroke-width="1.9"/><path d="M12 7v10M9.5 10c0-1.2 1.1-2 2.5-2s2.5.8 2.5 2-1.1 1.7-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.8 2.5-2" fill="none" stroke="#fde68a" stroke-width="1.5" stroke-linecap="round"/><path d="M5 19L19 5" stroke="#f43f5e" stroke-width="2" stroke-linecap="round"/>',
  },

  // --- Положительные эффекты (баффы героев и гостей) ---
  bkb: {
    id: "bkb",
    name: "Защитный купол",
    short: "Купол",
    kind: "buff",
    color: "#ffd166",
    desc: "Неуязвимость к вражеским снарядам и шипам, сносит пули при касании.",
    svg: '<path d="M12 2.5L4.5 6v6c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 2.5z" fill="rgba(255,209,102,0.28)" stroke="#ffd166" stroke-width="2"/><path d="M12 7v10M8.5 11.5h7" stroke="#fff3b0" stroke-width="2" stroke-linecap="round"/>',
  },
  dd: {
    id: "dd",
    name: "Двойной урон ×2",
    short: "Урон ×2",
    kind: "buff",
    color: "#ff4d6d",
    desc: "Все атаки и способности наносят двойной урон.",
    svg: '<path d="M5 19L18 6M14 5h5v5M19 19L6 6M10 5H5v5" fill="none" stroke="#ff4d6d" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  haste: {
    id: "haste",
    name: "Ускорение",
    short: "Скорость+",
    kind: "buff",
    color: "#38bdf8",
    desc: "Скорость передвижения повышена на +45%.",
    svg: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  regen: {
    id: "regen",
    name: "Регенерация",
    short: "Реген",
    kind: "buff",
    color: "#4ade80",
    desc: "Постепенно восстанавливает здоровье, ману и выносливость.",
    svg: '<path d="M12 20.5S4 15.2 4 9.5a4.8 4.8 0 0 1 8-3.5 4.8 4.8 0 0 1 8 3.5c0 5.7-8 11-8 11z" fill="rgba(74,222,128,0.25)" stroke="#4ade80" stroke-width="1.8"/><path d="M12 9v6M9 12h6" stroke="#dcfce7" stroke-width="2" stroke-linecap="round"/>',
  },
  refract: {
    id: "refract",
    name: "Преломление",
    short: "Уклон. +40%",
    kind: "buff",
    color: "#6ee7b7",
    desc: "Повышает шанс уклонения от любых ударов на +40%.",
    svg: '<polygon points="12,3 20,12 12,21 4,12" fill="rgba(110,231,183,0.25)" stroke="#6ee7b7" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="#ffffff"/>',
  },
  counter: {
    id: "counter",
    name: "Контратака",
    short: "Крит ×2.5",
    kind: "buff",
    color: "#f5c451",
    desc: "Следующий выстрел после идеального переката наносит гарантированный суперкрит!",
    svg: '<polygon points="12,2 14.8,9.2 22,12 14.8,14.8 12,22 9.2,14.8 2,12 9.2,9.2" fill="#f5c451" stroke="#fff3b0" stroke-width="1.2"/>',
  },
  mantle: {
    id: "mantle",
    name: "Эфирный щит",
    short: "Щит (1 удар)",
    kind: "buff",
    color: "#90e0ef",
    desc: "Полностью поглощает следующий полученный удар в комнате.",
    svg: '<circle cx="12" cy="12" r="8.5" fill="rgba(144,224,239,0.2)" stroke="#90e0ef" stroke-width="2"/><path d="M12 7.5l4.2 2v3c0 2.6-1.7 4.4-4.2 5.3-2.5-.9-4.2-2.7-4.2-5.3v-3l4.2-2z" fill="#e0fbfc"/>',
  },
  aegis: {
    id: "aegis",
    name: "Печать Феникса",
    short: "Феникс",
    kind: "buff",
    color: "#fde047",
    desc: "Один раз за забег воскрешает героя после смертельного удара.",
    svg: '<path d="M12 3l7.5 3.5V12c0 4.5-3.2 7.8-7.5 9.2C7.7 19.8 4.5 16.5 4.5 12V6.5L12 3z" fill="rgba(253,224,71,0.22)" stroke="#fde047" stroke-width="1.8"/><circle cx="12" cy="11.5" r="3" fill="#fef08a"/>',
  },
  combo: {
    id: "combo",
    name: "Комбо-поток",
    short: "Комбо",
    kind: "buff",
    color: "#fb923c",
    desc: "Серия убийств без урона ускоряет шаг и усиливает атаки.",
    svg: '<path d="M13 2L4.5 13.5H11L10 22l9.5-11.5H13L13 2z" fill="#fb923c" stroke="#fed7aa" stroke-width="1.1"/>',
  },

  // --- Эффекты чемпионов и врагов ---
  champ_shield: {
    id: "champ_shield",
    name: "Броня чемпиона",
    short: "Щит",
    kind: "champ",
    color: "#cbd5e1",
    desc: "Чемпион [Броня] поднял энергощит и снижает входящий урон — разбейте серией попаданий.",
    svg: '<polygon points="12,2.5 20,7 20,17 12,21.5 4,17 4,7" fill="rgba(203,213,225,0.22)" stroke="#cbd5e1" stroke-width="2"/><polygon points="12,7 16,9.5 16,14.5 12,17 8,14.5 8,9.5" fill="#e2e8f0"/>',
  },
  champ_rage: {
    id: "champ_rage",
    name: "Ярость чемпиона",
    short: "Ярость",
    kind: "champ",
    color: "#ff2a5f",
    desc: "Алый чемпион впал в ярость при низком HP: движется и атакует быстрее.",
    svg: '<path d="M5 17c1.5-5 4-9 7-13 3 4 5.5 8 7 13-2.4-1.6-4.5-2.2-7-2.2S7.4 15.4 5 17z" fill="#ff2a5f"/><circle cx="12" cy="12" r="2.2" fill="#ffe4e6"/>',
  },
  rally: {
    id: "rally",
    name: "Боевой клич",
    short: "Клич",
    kind: "champ",
    color: "#fb923c",
    desc: "Соседний чемпион воодушевил этого врага (+18% к скорости).",
    svg: '<path d="M6 15l6-6 6 6M6 19l6-6 6 6" fill="none" stroke="#fb923c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  },
};

// Чёткая векторная отрисовка иконки эффекта на 2D-холсте (над головами врагов/героев и на учебном стенде)
function drawStatusGlyph(c, id, cx, cy, r, color) {
  c.save();
  c.translate(cx, cy);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineCap = "round";
  c.lineJoin = "round";

  if (id === "armor") {
    // Расколотый щит (сразу понятно: броня пробита!)
    c.lineWidth = 1.35;
    c.beginPath();
    c.moveTo(0, -r * 0.92);
    c.lineTo(r * 0.82, -r * 0.45);
    c.lineTo(r * 0.72, r * 0.25);
    c.lineTo(0, r * 0.95);
    c.lineTo(-r * 0.72, r * 0.25);
    c.lineTo(-r * 0.82, -r * 0.45);
    c.closePath();
    c.stroke();
    c.strokeStyle = "#fef08a";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(r * 0.16, -r * 0.65);
    c.lineTo(-r * 0.22, -r * 0.04);
    c.lineTo(r * 0.22, r * 0.16);
    c.lineTo(-r * 0.14, r * 0.72);
    c.stroke();
  } else if (id === "burn") {
    c.beginPath();
    c.moveTo(0, -r * 0.95);
    c.quadraticCurveTo(r * 0.88, -r * 0.1, r * 0.56, r * 0.68);
    c.quadraticCurveTo(0, r * 1.02, -r * 0.56, r * 0.68);
    c.quadraticCurveTo(-r * 0.88, -r * 0.1, 0, -r * 0.95);
    c.fill();
    c.fillStyle = "#ffe066";
    c.beginPath();
    c.arc(0, r * 0.34, r * 0.34, 0, Math.PI * 2);
    c.fill();
  } else if (id === "poison") {
    c.beginPath();
    c.moveTo(0, -r * 0.95);
    c.quadraticCurveTo(r * 0.85, r * 0.1, r * 0.55, r * 0.7);
    c.quadraticCurveTo(0, r * 1.0, -r * 0.55, r * 0.7);
    c.quadraticCurveTo(-r * 0.85, r * 0.1, 0, -r * 0.95);
    c.fill();
    c.fillStyle = "#ecfccb";
    c.beginPath();
    c.arc(-r * 0.22, r * 0.32, r * 0.22, 0, Math.PI * 2);
    c.fill();
  } else if (id === "slow") {
    c.lineWidth = 1.45;
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3;
      c.beginPath();
      c.moveTo(-Math.cos(a) * r * 0.85, -Math.sin(a) * r * 0.85);
      c.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
      c.stroke();
    }
    c.fillStyle = "#e0f2fe";
    c.beginPath();
    c.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    c.fill();
  } else if (id === "freeze") {
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(-r * 0.68, -r * 0.85);
    c.lineTo(r * 0.68, -r * 0.85);
    c.lineTo(0, 0);
    c.lineTo(r * 0.68, r * 0.85);
    c.lineTo(-r * 0.68, r * 0.85);
    c.lineTo(0, 0);
    c.closePath();
    c.stroke();
  } else if (id === "bkb" || id === "mantle" || id === "champ_shield") {
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, -r * 0.9);
    c.lineTo(r * 0.8, -r * 0.42);
    c.lineTo(r * 0.68, r * 0.28);
    c.lineTo(0, r * 0.92);
    c.lineTo(-r * 0.68, r * 0.28);
    c.lineTo(-r * 0.8, -r * 0.42);
    c.closePath();
    c.fillStyle = color + "44";
    c.fill();
    c.stroke();
  } else if (id === "dd") {
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-r * 0.72, r * 0.72);
    c.lineTo(r * 0.72, -r * 0.72);
    c.moveTo(r * 0.72, r * 0.72);
    c.lineTo(-r * 0.72, -r * 0.72);
    c.stroke();
  } else if (id === "haste" || id === "rally") {
    c.lineWidth = 1.65;
    if (id === "rally") {
      c.beginPath();
      c.moveTo(-r * 0.65, r * 0.22);
      c.lineTo(0, -r * 0.48);
      c.lineTo(r * 0.65, r * 0.22);
      c.moveTo(-r * 0.65, r * 0.75);
      c.lineTo(0, r * 0.05);
      c.lineTo(r * 0.65, r * 0.75);
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(-r * 0.55, -r * 0.62);
      c.lineTo(r * 0.08, 0);
      c.lineTo(-r * 0.55, r * 0.62);
      c.moveTo(r * 0.05, -r * 0.62);
      c.lineTo(r * 0.68, 0);
      c.lineTo(r * 0.05, r * 0.62);
      c.stroke();
    }
  } else if (id === "refract" || id === "counter") {
    c.beginPath();
    c.moveTo(0, -r * 0.92);
    c.lineTo(r * 0.3, -r * 0.3);
    c.lineTo(r * 0.92, 0);
    c.lineTo(r * 0.3, r * 0.3);
    c.lineTo(0, r * 0.92);
    c.lineTo(-r * 0.3, r * 0.3);
    c.lineTo(-r * 0.92, 0);
    c.lineTo(-r * 0.3, -r * 0.3);
    c.closePath();
    c.fill();
  } else if (id === "champ_rage") {
    c.beginPath();
    c.moveTo(-r * 0.72, r * 0.78);
    c.lineTo(0, -r * 0.92);
    c.lineTo(r * 0.72, r * 0.78);
    c.lineTo(0, r * 0.32);
    c.closePath();
    c.fill();
  } else {
    c.beginPath();
    c.arc(0, 0, r * 0.65, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function renderStatusPillHtml(id, timerSec = null, customLabel = null, extraTip = null) {
  const def = STATUS_EFFECTS_DB[id];
  if (!def) return "";
  const txt = customLabel || def.short;
  const tm =
    timerSec !== null && timerSec !== undefined && timerSec > 0
      ? ` <span class="se-time">${timerSec < 10 ? timerSec.toFixed(1) : Math.ceil(timerSec)}с</span>`
      : "";
  const tipText = extraTip || def.desc;
  const kindCls =
    def.kind === "buff"
      ? "se-buff"
      : def.kind === "curse"
        ? "se-curse"
        : def.kind === "champ"
          ? "se-champ"
          : "se-debuff";
  return (
    `<span class="status-pill ${kindCls}" style="--se-col:${def.color}" data-tip-title="${escapeTipText(def.name)}" data-tip="${escapeTipText(tipText)}" data-tip-tap="1">` +
    `<svg class="se-ic" viewBox="0 0 24 24">${def.svg}</svg>` +
    `<span class="se-lbl">${escapeTipText(txt)}</span>${tm}` +
    `</span>`
  );
}

function getActorStatusList(pl, isLocal = false, gameRef = null) {
  if (!pl) return [];
  const list = [];
  // Положительные эффекты
  if (isLocal && gameRef && (gameRef.combo || 0) >= 3) {
    const cTag = gameRef.combo >= 10 ? "Шторм" : gameRef.combo >= 6 ? "Пламя" : "Поток";
    list.push({ id: "combo", label: `${cTag} ×${gameRef.combo}`, timer: null });
  }
  if ((pl.bkbTimer || 0) > 0.05) list.push({ id: "bkb", timer: pl.bkbTimer });
  if ((pl.ddTimer || 0) > 0.05) list.push({ id: "dd", timer: pl.ddTimer });
  if ((pl.hasteTimer || 0) > 0.05) list.push({ id: "haste", timer: pl.hasteTimer });
  if ((pl.regenTimer || 0) > 0.05) list.push({ id: "regen", timer: pl.regenTimer });
  if ((pl.refractTimer || 0) > 0.05) list.push({ id: "refract", timer: pl.refractTimer });
  if ((pl.counterTimer || 0) > 0.05) list.push({ id: "counter", timer: pl.counterTimer });
  if (pl.mantleActive) list.push({ id: "mantle", timer: null });
  if (pl.aegis && isLocal) list.push({ id: "aegis", timer: null });

  // Отрицательные эффекты
  if ((pl.slowTimer || 0) > 0.05) list.push({ id: "slow", timer: pl.slowTimer });
  if ((pl.burnTimer || 0) > 0.05) list.push({ id: "burn", timer: pl.burnTimer });
  if ((pl.poisonTimer || 0) > 0.05) list.push({ id: "poison", timer: pl.poisonTimer });
  if (pl.doubleDmgTaken && !(pl.synergies && pl.synergies.has("unbreakable_bastion"))) {
    list.push({ id: "curse_fragile", timer: null });
  }
  if ((pl.dudChance || 0) > 0 && !(pl.synergies && pl.synergies.has("fate_dice"))) {
    list.push({ id: "curse_dud", timer: null });
  }
  if (pl.coinDamage && !(pl.synergies && pl.synergies.has("golden_fever"))) {
    list.push({ id: "curse_coin", timer: null });
  }
  return list;
}

// Точная спецификация радиусов всех 36 способностей (1-в-1 с логикой castAbilityFor)
function getAbilityRangeSpec(abId, level = 1) {
  const lvl = clamp(Number(level) || 1, 1, 3);
  const def = ABILITIES_DB[abId];
  const color = (def && def.color) || "#ffd166";
  switch (abId) {
    // 1. Сольвер
    case "acid_flask":
      return { kind: "aoe_cast", fallbackDist: 180, radius: 110 + (lvl - 1) * 35, color };
    case "mercury_dash":
      return {
        kind: "dash",
        range: 155 + (lvl - 1) * 42,
        startRadius: 95 + (lvl - 1) * 28,
        endRadius: lvl >= 3 ? 110 : 0,
        color,
      };
    case "philosopher_transmute":
      return { kind: "circle", radius: 220 + (lvl - 1) * 75, color };

    // 2. Бастион
    case "bell_aegis":
      return { kind: "circle", radius: lvl >= 3 ? 165 : 62, color };
    case "iron_toll":
      return { kind: "circle", radius: 195 + (lvl - 1) * 65, color };
    case "bastion_oath":
      return {
        kind: "cone",
        range: 490,
        toWall: true,
        spread: lvl === 1 ? 0.17 : lvl === 2 ? 0.34 : 0.51,
        rays: lvl === 1 ? 3 : lvl === 2 ? 5 : 7,
        color,
      };

    // 3. Хронар
    case "time_snare":
      return { kind: "room", label: "Вся комната", color };
    case "pendulum_ray":
      return {
        kind: "line",
        range: 1100,
        toWall: true,
        width: lvl >= 2 ? 32 : 24,
        spread: lvl >= 3 ? 0.24 : 0,
        rays: lvl >= 3 ? 3 : 1,
        color,
      };
    case "clock_rewind":
      return {
        kind: "rewind",
        radius: 115 + (lvl - 1) * 35,
        endRadius: lvl >= 2 ? 130 : 0,
        color,
      };

    // 4. Пирия
    case "molten_lance":
      return {
        kind: "line",
        range: 820,
        toWall: true,
        width: 20,
        spread: lvl === 1 ? 0 : lvl === 2 ? 0.2 : 0.32,
        rays: lvl === 1 ? 1 : lvl === 2 ? 3 : 5,
        color,
      };
    case "cinder_ring":
      return { kind: "circle", radius: 130 + lvl * 25, color };
    case "kiln_overdrive":
      return { kind: "circle", radius: 140 + lvl * 35, color };

    // 5. Вереск
    case "briar_volley":
      return {
        kind: "cone",
        range: 535,
        toWall: true,
        spread: lvl === 1 ? 0.28 : lvl === 2 ? 0.42 : 0.56,
        rays: lvl === 1 ? 5 : lvl === 2 ? 7 : 9,
        color,
      };
    case "spore_bloom":
      return { kind: "aoe_cast", multiTargets: lvl, radius: 105 + (lvl - 1) * 28, color };
    case "root_carapace":
      return { kind: "circle", radius: lvl === 1 ? 58 : lvl === 2 ? 175 : 210, color };

    // 6. Мираж
    case "prism_blink":
      return {
        kind: "dash",
        range: 175 + (lvl - 1) * 45,
        startRadius: 95 + lvl * 22,
        endRadius: 0,
        color,
      };
    case "shard_fan":
      return {
        kind: "cone",
        range: 600,
        toWall: true,
        spread: lvl === 1 ? 0.3 : lvl === 2 ? 0.48 : 0.66,
        rays: lvl === 1 ? 6 : lvl === 2 ? 9 : 12,
        color,
      };
    case "refraction":
      return { kind: "circle", radius: 175 + lvl * 35, color };

    // 7. Громобой
    case "arc_pylon":
      return { kind: "room", label: "Вся комната", color };
    case "magnetic_pulse":
      return { kind: "aoe_cast", fallbackDist: 180, radius: 220 + (lvl - 1) * 80, color };
    case "overcharge_coil":
      return { kind: "circle", radius: 260 + (lvl - 1) * 35, color };

    // 8. Астра
    case "gravity_well":
      return { kind: "aoe_cast", fallbackDist: 190, radius: 165 + (lvl - 1) * 55, color };
    case "comet_rain":
      return { kind: "room", radius: 82 + (lvl - 1) * 20, label: "Вся комната", color };
    case "eclipse_nova":
      return { kind: "circle", radius: 260 + lvl * 45, color };

    // 9. Вьюга
    case "glacier_lance":
      return {
        kind: "line",
        range: 320 + (lvl - 1) * 75,
        toWall: false,
        width: 80,
        endRadius: lvl >= 3 ? 105 : 0,
        spread: 0,
        rays: 1,
        color,
      };
    case "blizzard_ward":
      return { kind: "circle", radius: 145 + (lvl - 1) * 32, color };
    case "permafrost_fall":
      return { kind: "aoe_cast", multiTargets: lvl, radius: 100 + (lvl - 1) * 18, color };

    // 10. Сангвин
    case "crimson_scythe":
      return {
        kind: "arc",
        radius: 138 + (lvl - 1) * 24,
        halfArc: lvl === 1 ? Math.PI * 0.6 : lvl === 2 ? Math.PI * 0.85 : Math.PI,
        color,
      };
    case "sanguine_call":
      return { kind: "circle", radius: 250 + (lvl - 1) * 55, color };
    case "bat_swarm":
      return { kind: "circle", radius: 280 + (lvl - 1) * 30, color };

    // 11. Монолит
    case "seismic_slam":
      return {
        kind: "cone",
        range: 295 + (lvl - 1) * 45,
        toWall: false,
        spread: 0.48 + (lvl - 1) * 0.12,
        rays: lvl === 1 ? 3 : lvl === 2 ? 4 : 5,
        rayWidth: 44,
        color,
      };
    case "rune_bastion":
      return { kind: "place", placeDist: 95, radius: 125 + (lvl - 1) * 28, color };
    case "titan_shell":
      return {
        kind: "dash",
        range: 215 + (lvl - 1) * 45,
        laneWidth: (54 + (lvl - 1) * 12) * 2,
        startRadius: 0,
        endRadius: lvl >= 3 ? 155 : 54 + (lvl - 1) * 12,
        color,
      };

    // 12. Нуль
    case "void_rift":
      return { kind: "aoe_cast", fallbackDist: 185, radius: 92 + (lvl - 1) * 22, color };
    case "null_step":
      return {
        kind: "dash",
        range: 210 + (lvl - 1) * 40,
        startRadius: 155 + (lvl - 1) * 30,
        endRadius: 155 + (lvl - 1) * 30,
        color,
      };
    case "oblivion_ray":
      return {
        kind: "line",
        range: Math.round(215 * (2.15 + lvl * 0.25)),
        toWall: true,
        width: (82 + (lvl - 1) * 18) * 2,
        spread: 0,
        rays: 1,
        color,
      };

    default:
      return { kind: "circle", radius: 180, color };
  }
}

let hoveredAbilityPreview = null;

const USABLE_ITEMS_DB = [
  {
    id: "reset_seal",
    name: "Обнуление",
    fullName: "Печать Обнуления",
    price: 9,
    color: "#52b788",
    desc: "Сбрасывает перезарядку всех способностей и восполняет +60% маны",
    svg: '<circle cx="12" cy="12" r="8" fill="#2d6a4f" stroke="#80ed99" stroke-width="2"/><path d="M9 12a3 3 0 1 1 1 2.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    id: "ash_grimoire",
    name: "Гримуар",
    fullName: "Гримуар Пепла",
    price: 11,
    color: "#ffd166",
    desc: "Даёт +45% прогресса душ до следующего уровня",
    svg: '<rect x="5" y="4" width="14" height="16" rx="2" fill="#d97706" stroke="#ffe066" stroke-width="1.6"/><path d="M9 9h6M9 13h6" stroke="#fff" stroke-width="1.6"/>',
  },
  {
    id: "amber_balm",
    name: "Бальзам",
    fullName: "Янтарный Бальзам",
    price: 7,
    color: "#80ed99",
    desc: "Восстанавливает +2 красных сердца (или +1 душу) и +1 заряд фляги",
    svg: '<path d="M9 4h6v3l3 4v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7l3-4V4z" fill="#38b000" stroke="#ccff33" stroke-width="1.5"/>',
  },
  {
    id: "gold_stamp",
    name: "Штамп",
    fullName: "Золотой Штамп",
    price: 7,
    color: "#f4b400",
    desc: "Обращает ближайшего врага в золото (+5$ и +30 душ) или даёт +4$",
    svg: '<path d="M7 13V7a1.5 1.5 0 0 1 3 0v3m0-4a1.5 1.5 0 0 1 3 0v4m0-3a1.5 1.5 0 0 1 3 0v6a5 5 0 0 1-5 5H9a4 4 0 0 1-4-4v-2a1.5 1.5 0 0 1 2-1z" fill="#ffd166" stroke="#7a4b00" stroke-width="1.4"/>',
  },
  {
    id: "rift_scroll",
    name: "Разлом",
    fullName: "Свиток Разлома",
    price: 8,
    color: "#c77dff",
    desc: "Наносит 45 урона всем врагам в комнате и стирает вражеские снаряды",
    svg: '<rect x="6" y="4" width="12" height="16" rx="2" fill="#7b2cbf" stroke="#e0aaff" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="#ffd166"/>',
  },
  {
    id: "prism_ward",
    name: "Барьер",
    fullName: "Призменный Барьер",
    price: 7,
    color: "#4cc9f0",
    desc: "Даёт 6 секунд полной неуязвимости и ускорения шага",
    svg: '<path d="M12 3l7 3.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6.5L12 3z" fill="#4cc9f0" stroke="#caf0f8" stroke-width="1.5"/>',
  },
  {
    id: "stasis_flask",
    name: "Стазис",
    fullName: "Колба Стазиса",
    price: 9,
    color: "#90e0ef",
    desc: "Замораживает всех врагов на 4 сек и очищает комнату от снарядов",
    svg: '<path d="M7 3h10v3l-4 6 4 6v3H7v-3l4-6-4-6V3z" fill="#90e0ef" stroke="#023e8a" stroke-width="1.5"/>',
  },
  {
    id: "crimson_chalice",
    name: "Сосуд",
    fullName: "Багровый Сосуд",
    price: 8,
    color: "#e63946",
    desc: "Даёт +1 сердце души и двойной урон на 10 секунд",
    svg: '<path d="M6 4h12v4a6 6 0 0 1-12 0V4zM12 14v5M8 20h8" fill="#e63946" stroke="#ffd166" stroke-width="1.6" stroke-linecap="round"/>',
  },
];

const CHARACTERS = [
  {
    id: "alchemist",
    name: "Сольвер",
    roleClass: "Универсал",
    tag: "Алхимия",
    desc: "Сбалансированный боец с запасом бомб и бонусом к золоту.",
    tags: [
      ["+18% монет", "p"],
      ["+3 бомбы", "p"],
      ["−Нет душ", "n"],
    ],
    hp: 6,
    maxHp: 6,
    soulHearts: 0,
    damage: 3.6,
    fireRate: 3.4,
    speed: 236,
    stamina: 105,
    mana: 105,
    estus: 3,
    bombs: 3,
    coins: 4,
    flying: false,
    startItem: null,
    startAbility: "acid_flask",
    kit: ["acid_flask", "mercury_dash", "philosopher_transmute"],
    coinBonus: 0.18,
  },
  {
    id: "warden",
    name: "Бастион",
    roleClass: "Танк",
    tag: "Страж Колокола",
    desc: "Живучий воин с тяжёлыми ударами и защитным барьером.",
    tags: [
      ["+4 сердца", "p"],
      ["+Высокий урон", "p"],
      ["−Медленный", "n"],
    ],
    hp: 8,
    maxHp: 8,
    soulHearts: 0,
    damage: 4.25,
    fireRate: 2.9,
    speed: 218,
    stamina: 130,
    mana: 95,
    estus: 3,
    bombs: 1,
    coins: 2,
    flying: false,
    startItem: null,
    startAbility: "bell_aegis",
    kit: ["bell_aegis", "iron_toll", "bastion_oath"],
    coinBonus: 0,
  },
  {
    id: "chronomancer",
    name: "Хронар",
    roleClass: "Контроль",
    tag: "Часовщик",
    desc: "Повелитель времени с частыми навыками и заморозкой врагов.",
    tags: [
      ["+145 маны", "p"],
      ["+−18% КД", "p"],
      ["−Мало выносл.", "n"],
    ],
    hp: 5,
    maxHp: 6,
    soulHearts: 2,
    damage: 3.55,
    fireRate: 3.3,
    speed: 232,
    stamina: 95,
    mana: 145,
    estus: 3,
    bombs: 1,
    coins: 4,
    flying: false,
    startItem: null,
    startAbility: "time_snare",
    kit: ["time_snare", "pendulum_ray", "clock_rewind"],
    cdMult: 0.82,
    coinBonus: 0,
  },
  {
    id: "pyro_glass",
    name: "Пирия",
    roleClass: "Пиромант",
    tag: "Стеклодув",
    desc: "Парит над ямами и выжигает врагов лучом расплавленного стекла.",
    tags: [
      ["+Полёт", "p"],
      ["+Термолуч", "p"],
      ["−Нет красных ♥", "n"],
      ["−Медл. огонь", "n"],
    ],
    hp: 0,
    maxHp: 0,
    soulHearts: 8,
    damage: 3.9,
    fireRate: 2.6,
    speed: 244,
    stamina: 110,
    mana: 110,
    estus: 2,
    bombs: 2,
    coins: 2,
    flying: true,
    spectral: true,
    brimstone: "short",
    startItem: null,
    startAbility: "molten_lance",
    kit: ["molten_lance", "cinder_ring", "kiln_overdrive"],
    coinBonus: 0,
  },
  {
    id: "thornweaver",
    name: "Вереск",
    roleClass: "Отравитель",
    tag: "Ткач Терний",
    desc: "Изматывает комнаты ядом, спорами и защитным панцирем.",
    tags: [
      ["+Яд со старта", "p"],
      ["+Хороший запас HP", "p"],
      ["−Ниже урон", "n"],
    ],
    hp: 6,
    maxHp: 6,
    soulHearts: 2,
    damage: 3.25,
    fireRate: 3.25,
    speed: 240,
    stamina: 110,
    mana: 115,
    estus: 3,
    bombs: 2,
    coins: 3,
    poison: true,
    flying: false,
    startItem: null,
    startAbility: "briar_volley",
    kit: ["briar_volley", "spore_bloom", "root_carapace"],
    coinBonus: 0,
  },
  {
    id: "mirage",
    name: "Мираж",
    roleClass: "Ассасин",
    tag: "Зеркальщик",
    desc: "Сверхбыстрый боец, играющий от критов и телепортов.",
    unlockHint: "Убейте любого босса без урона или 150 врагов за все забеги.",
    tags: [
      ["+25% крит", "p"],
      ["+Макс. скорость", "p"],
      ["−Всего 2 сердца", "n"],
      ["−Низкий урон", "n"],
    ],
    hp: 4,
    maxHp: 4,
    soulHearts: 2,
    damage: 3.0,
    fireRate: 3.65,
    speed: 262,
    stamina: 125,
    mana: 100,
    estus: 2,
    bombs: 2,
    coins: 3,
    critChance: 0.25,
    flying: false,
    startItem: null,
    startAbility: "prism_blink",
    kit: ["prism_blink", "shard_fan", "refraction"],
    coinBonus: 0.1,
  },
  {
    id: "volt_smith",
    name: "Громобой",
    roleClass: "Маг / АоЕ",
    tag: "Механик Искр",
    desc: "Зачищает толпы цепными молниями и магнитной стяжкой.",
    unlockHint: "Дойдите до 5-го этажа или откройте любую концовку.",
    tags: [
      ["+Цепная молния", "p"],
      ["+140 маны", "p"],
      ["−Нет красных ♥", "n"],
      ["−Медленный шаг", "n"],
    ],
    hp: 0,
    maxHp: 0,
    soulHearts: 7,
    damage: 3.55,
    fireRate: 3.25,
    speed: 215,
    stamina: 100,
    mana: 140,
    estus: 2,
    bombs: 2,
    coins: 3,
    flying: false,
    startItem: "spark_coil",
    startAbility: "arc_pylon",
    kit: ["arc_pylon", "magnetic_pulse", "overcharge_coil"],
    cdMult: 0.88,
    coinBonus: 0,
  },
  {
    id: "stargazer",
    name: "Астра",
    roleClass: "Стрелок / Маг",
    tag: "Звездочёт",
    desc: "Дальний боец с самонаводящимися звёздными зарядами и кометами.",
    unlockHint: "Зачистите Склеп Элиты или активируйте любую синергию предметов.",
    tags: [
      ["+Самонаведение", "p"],
      ["+135 маны", "p"],
      ["−1 бомба", "n"],
    ],
    hp: 4,
    maxHp: 4,
    soulHearts: 4,
    damage: 3.55,
    fireRate: 3.15,
    speed: 230,
    stamina: 105,
    mana: 135,
    estus: 2,
    bombs: 1,
    coins: 3,
    homing: true,
    flying: false,
    startItem: null,
    startAbility: "gravity_well",
    kit: ["gravity_well", "comet_rain", "eclipse_nova"],
    coinBonus: 0,
  },
  {
    id: "frost_knight",
    name: "Вьюга",
    roleClass: "Контроль / Танк",
    tag: "Ледяной Рыцарь",
    desc: "Замораживает врагов каждым выстрелом и прикрывается щитом метели.",
    unlockHint: "Доберитесь до 8-го этажа (Бездна VIII) или откройте 5 секретных комнат.",
    tags: [
      ["+Ледяные атаки", "p"],
      ["+3♥ и 1 душа", "p"],
      ["−Медленный шаг", "n"],
    ],
    hp: 6,
    maxHp: 6,
    soulHearts: 2,
    damage: 3.7,
    fireRate: 3.05,
    speed: 222,
    stamina: 115,
    mana: 120,
    estus: 3,
    bombs: 2,
    coins: 3,
    skadi: true,
    flying: false,
    startItem: null,
    startAbility: "glacier_lance",
    kit: ["glacier_lance", "blizzard_ward", "permafrost_fall"],
    coinBonus: 0,
  },
  {
    id: "blood_reaper",
    name: "Сангвин",
    roleClass: "Дуэлянт",
    tag: "Жнец Крови",
    desc: "Агрессивный воин с пробивающими ударами и вампиризмом, но малым запасом HP.",
    unlockHint: "Откройте 2 разные концовки или победите 2 боссов без урона.",
    tags: [
      ["+Вампиризм", "p"],
      ["+Пробивание", "p"],
      ["+4.3 урон", "p"],
      ["−2♥ и 1 фляга", "n"],
    ],
    hp: 4,
    maxHp: 4,
    soulHearts: 0,
    damage: 4.35,
    fireRate: 3.25,
    speed: 252,
    stamina: 125,
    mana: 110,
    estus: 1,
    bombs: 2,
    coins: 2,
    vampire: true,
    piercing: true,
    flying: false,
    startItem: null,
    startAbility: "crimson_scythe",
    kit: ["crimson_scythe", "sanguine_call", "bat_swarm"],
    coinBonus: 0,
  },
  {
    id: "rune_golem",
    name: "Монолит",
    roleClass: "Джаггернаут",
    tag: "Рунный Голем",
    desc: "Тяжёлый каменный страж с рикошетящими глыбами, огромным уроном и бронёй душ.",
    unlockHint: "Победите финального босса с уровнем Печатей Тьмы 3+.",
    tags: [
      ["+5 душ (10)", "p"],
      ["+Рикошет и отброс", "p"],
      ["+4.5 урон", "p"],
      ["−Низкая скорость", "n"],
    ],
    hp: 0,
    maxHp: 0,
    soulHearts: 10,
    damage: 4.5,
    fireRate: 2.65,
    speed: 206,
    stamina: 135,
    mana: 105,
    estus: 2,
    bombs: 3,
    coins: 2,
    bouncing: true,
    heavyKnockback: true,
    flying: false,
    startItem: null,
    startAbility: "seismic_slam",
    kit: ["seismic_slam", "rune_bastion", "titan_shell"],
    coinBonus: 0,
  },
  {
    id: "void_harbinger",
    name: "Нуль",
    roleClass: "Маг Бездны",
    tag: "Вестник Бездны",
    desc: "Парит над преградами, стреляет сквозь камни и стирает врагов лучами Небытия.",
    unlockHint: "Откройте все 4 концовки или победите финального босса с Печатями 5+.",
    tags: [
      ["+Полёт и сквозь камни", "p"],
      ["+160 маны · −22% КД", "p"],
      ["−Всего 3 души", "n"],
    ],
    hp: 0,
    maxHp: 0,
    soulHearts: 6,
    damage: 3.9,
    fireRate: 3.15,
    speed: 244,
    stamina: 110,
    mana: 160,
    estus: 2,
    bombs: 1,
    coins: 3,
    flying: true,
    spectral: true,
    cdMult: 0.78,
    startItem: null,
    startAbility: "void_rift",
    kit: ["void_rift", "null_step", "oblivion_ray"],
    coinBonus: 0,
  },
];

const HERO_BOLT_COLORS = {
  alchemist: "#80ed99",
  warden: "#ffd166",
  chronomancer: "#72efdd",
  pyro_glass: "#ff8c24",
  thornweaver: "#9ef01a",
  mirage: "#5eead4",
  volt_smith: "#38bdf8",
  stargazer: "#c77dff",
  frost_knight: "#72efdd",
  blood_reaper: "#ff2a5f",
  rune_golem: "#f4a261",
  void_harbinger: "#c77dff",
};

const HERO_BEAM_PALETTES = {
  alchemist: { outer: "#1b4332", mid: "#52b788", core: "#d8f3dc" },
  warden: { outer: "#7a4b00", mid: "#e9c46a", core: "#fff8d6" },
  chronomancer: { outer: "#1d3557", mid: "#72efdd", core: "#e0fbfc" },
  pyro_glass: { outer: "#9d0208", mid: "#ff6b00", core: "#fff3b0" },
  thornweaver: { outer: "#2b5919", mid: "#70e000", core: "#e9ffdb" },
  mirage: { outer: "#0f766e", mid: "#34d399", core: "#d1fae5" },
  volt_smith: { outer: "#075985", mid: "#38bdf8", core: "#e0f2fe" },
  stargazer: { outer: "#3c096c", mid: "#c77dff", core: "#f3e8ff" },
  frost_knight: { outer: "#023e8a", mid: "#4cc9f0", core: "#e0fbfc" },
  blood_reaper: { outer: "#590d22", mid: "#ff2a5f", core: "#ffd6e0" },
  rune_golem: { outer: "#7c2d12", mid: "#f4a261", core: "#fef3c7" },
  void_harbinger: { outer: "#240046", mid: "#9d4edd", core: "#f3d5ff" },
};

function getActorCharId(actor, gameRef = null) {
  if (!actor) return (gameRef && gameRef.charConfig && gameRef.charConfig.id) || "warden";
  if (actor.slot === 0 && gameRef && gameRef.charConfig) return gameRef.charConfig.id;
  return actor.charId || (gameRef && gameRef.charConfig && gameRef.charConfig.id) || "warden";
}

function getActorBoltColor(actor, gameRef = null) {
  const cid = getActorCharId(actor, gameRef);
  if (!actor) return HERO_BOLT_COLORS[cid] || "#7dd3fc";
  if (actor.explosive) return "#80b918";
  if (actor.poison && cid !== "thornweaver") return "#70e000";
  if (actor.pyro && cid !== "pyro_glass") return "#ff7b00";
  if (actor.skadi && cid !== "frost_knight") return "#72efdd";
  if (actor.homing && cid !== "stargazer") return "#c77dff";
  return HERO_BOLT_COLORS[cid] || "#7dd3fc";
}

function getActorBeamPalette(actor, style = null, gameRef = null) {
  if (style === "pendulum") return { outer: "#8c6626", mid: "#f5c451", core: "#dff9ff" };
  if (style === "void") return { outer: "#240046", mid: "#9d4edd", core: "#ffd6ff" };
  const cid = getActorCharId(actor, gameRef);
  if (actor) {
    if (actor.homing && cid !== "stargazer") return { outer: "#3c096c", mid: "#9d4edd", core: "#f3d5ff" };
    if (actor.skadi && cid !== "frost_knight") return { outer: "#023e8a", mid: "#00b4d8", core: "#e0fbfc" };
    if (actor.pyro && cid !== "pyro_glass") return { outer: "#9d0208", mid: "#ff6b00", core: "#fff3b0" };
  }
  return HERO_BEAM_PALETTES[cid] || { outer: "#9d0208", mid: "#ff6b00", core: "#fff3b0" };
}

const FLOOR_THEMES = [
  {
    name: "Подвал I",
    wall: "#4a352a",
    wallDark: "#2d1f18",
    floorA: "#7a5c47",
    floorB: "#715440",
    rock: "#59483e",
    pit: "#191214",
    bossName: "Матка Ржавчины",
  },
  {
    name: "Пещеры II",
    wall: "#37424c",
    wallDark: "#21282f",
    floorA: "#5b6872",
    floorB: "#525f69",
    rock: "#3e4a52",
    pit: "#11161c",
    bossName: "Обсидиановый Бурильщик",
  },
  {
    name: "Катакомбы III",
    wall: "#39443a",
    wallDark: "#1f2620",
    floorA: "#5a6657",
    floorB: "#505c4d",
    rock: "#414c3f",
    pit: "#101611",
    bossName: "Плакальщик Склепа",
  },
  {
    name: "Глубины IV",
    wall: "#3e2c3b",
    wallDark: "#251923",
    floorA: "#5f4659",
    floorB: "#553e50",
    rock: "#402f3d",
    pit: "#120c14",
    bossName: "Часовщик Бездны",
  },
  {
    name: "Ледяной Чертог V",
    wall: "#253d54",
    wallDark: "#132231",
    floorA: "#42637d",
    floorB: "#39576f",
    rock: "#2d4a61",
    pit: "#0a131c",
    bossName: "Хрустальная Вдова",
  },
  {
    name: "Багровое Горнило VI",
    wall: "#52251d",
    wallDark: "#2e120d",
    floorA: "#733a2c",
    floorB: "#673225",
    rock: "#4d231b",
    pit: "#170907",
    bossName: "Кузнец Шлака",
  },
  {
    name: "Собор Теней VII",
    wall: "#2f2347",
    wallDark: "#191229",
    floorA: "#4a3869",
    floorB: "#41305e",
    rock: "#34274f",
    pit: "#0d0917",
    bossName: "Инквизитор Затмения",
  },
  {
    name: "Бездна VIII",
    wall: "#2a1d28",
    wallDark: "#160d16",
    floorA: "#3d2838",
    floorB: "#352231",
    rock: "#2b1b29",
    pit: "#08050a",
    bossName: "Левиафан Пустоты",
  },
];

const FLOOR_MODIFIERS = [
  {
    id: "blood_moon",
    name: "Кровавая луна",
    short: "ЛУНА",
    color: "#ff4d6d",
    desc: "Враги быстрее (+14%) и чаще атакуют, но +1$ за зачистку комнат",
  },
  {
    id: "abyss_fog",
    name: "Туман бездны",
    short: "ТУМАН",
    color: "#94a3b8",
    desc: "Непосещённые комнаты скрыты на карте, но враги дают +18% душ",
  },
  {
    id: "gold_rush",
    name: "Золотая лихорадка",
    short: "ЗОЛОТО",
    color: "#ffd166",
    desc: "Чаще выпадают монеты, а цены в магазине снижены на 15%",
  },
  {
    id: "champion_call",
    name: "Зов чемпионов",
    short: "ЧЕМПИОНЫ",
    color: "#fb923c",
    desc: "Вдвое больше чемпионов на этаже, выше шанс сундуков",
  },
  {
    id: "dark_pact",
    name: "Кровавый пакт",
    short: "ПАКТ",
    color: "#f43f5e",
    desc: "Высокий темп: +20% урона героям, но враги стреляют на 22% чаще",
  },
  {
    id: "labyrinth",
    name: "Лабиринт",
    short: "ЛАБИРИНТ",
    color: "#c77dff",
    desc: "+3 комнаты на этаже и повышенный шанс секретной комнаты",
  },
];

const FLOOR_MODIFIERS_BY_ID = new Map(
  FLOOR_MODIFIERS.map((m) => [m.id, m]),
);

// Печати Тьмы: суровые модификаторы хардкора (ощутимо меняют каждый бой)
const PACTS_DB = [
  {
    id: "fury",
    name: "Печать Ярости",
    heat: 1,
    desc: "Враги +45% HP, +22% скорости, их снаряды на 22% быстрее; +1 враг в каждой комнате",
  },
  {
    id: "blood",
    name: "Печать Крови",
    heat: 1,
    desc: "Утроенный шанс чемпионов (минимум 1 в комнате), враги бьют на 38% чаще и сжигают по 15 маны и выносл. при ударе",
  },
  {
    id: "greed",
    name: "Печать Алчности",
    heat: 1,
    desc: "Цены в магазине +65%, реролл +4$, вдвое меньше монет с врагов, при ударе теряете 2$",
  },
  {
    id: "titan",
    name: "Печать Титана",
    heat: 2,
    desc: "Боссы +65% HP, +15% скорости, на 25% чаще атакуют, Фаза II с 70% HP и двойной урон боссов (1 целое сердце)",
  },
  {
    id: "fragile",
    name: "Печать Хрупкости",
    heat: 2,
    desc: "−1 макс. сердце (или душа) со старта, Нектар не восполняется между этажами, неуязвимость после удара 0.6с",
  },
];

const FEATS_DB = [
  {
    id: "floor_3",
    title: "Первое погружение",
    desc: "Доберитесь до 3-го этажа (Катакомбы III)",
    unlocks: null,
  },
  {
    id: "floor_5",
    title: "Хрустальная Вдова",
    desc: "Доберитесь до 5-го этажа — открывает героя «Громобой»",
    unlocks: "Герой: Громобой",
  },
  {
    id: "floor_8",
    title: "Покоритель Бездны",
    desc: "Доберитесь до 8-го этажа (Бездна VIII) — открывает героя «Вьюга»",
    unlocks: "Герой: Вьюга",
  },
  {
    id: "flawless_boss",
    title: "Неприкасаемый",
    desc: "Победите любого босса без урона — открывает героя «Мираж»",
    unlocks: "Герой: Мираж",
  },
  {
    id: "slayer_150",
    title: "Жнец подземелья",
    desc: "Убейте 150 врагов за все забеги — открывает героя «Мираж»",
    unlocks: "Герой: Мираж",
  },
  {
    id: "synergy_1",
    title: "Слияние стихий",
    desc: "Активируйте любую синергию — открывает героя «Астра»",
    unlocks: "Герой: Астра",
  },
  {
    id: "secrets_5",
    title: "Следопыт",
    desc: "Откройте 5 секретных комнат за все забеги — открывает героя «Вьюга»",
    unlocks: "Герой: Вьюга",
  },
  {
    id: "crypt_1",
    title: "Гроза Склепа",
    desc: "Одолейте обе волны в Склепе Элиты — открывает героя «Астра»",
    unlocks: "Герой: Астра",
  },
  {
    id: "victory_1",
    title: "Свет в конце",
    desc: "Победите финального босса — открывает героя «Громобой»",
    unlocks: "Герой: Громобой",
  },
  {
    id: "heat_3_win",
    title: "Носитель Печатей",
    desc: "Победите финального босса с уровнем Печатей 3+ — открывает героя «Монолит»",
    unlocks: "Герой: Монолит",
  },
  {
    id: "endings_2",
    title: "Два исхода",
    desc: "Откройте 2 разные концовки — открывает героя «Сангвин»",
    unlocks: "Герой: Сангвин",
  },
  {
    id: "heat_5_win",
    title: "Владыка Печатей",
    desc: "Победите финального босса с уровнем Печатей 5+ — открывает героя «Нуль»",
    unlocks: "Герой: Нуль",
  },
];

function loadTrialsProfile() {
  const def = {
    pacts: [],
    feats: [],
    discoveredItems: [],
    discoveredSynergies: [],
    bestFloor: 1,
    bestHeatWin: 0,
    totalKills: 0,
    totalSecrets: 0,
    cryptsCleared: 0,
    flawlessBosses: 0,
    runs: 0,
    wins: 0,
  };
  try {
    const raw = JSON.parse(
      localStorage.getItem("tears_dungeon_trials_v1") || "{}",
    );
    return {
      ...def,
      ...raw,
      pacts: Array.isArray(raw.pacts) ? raw.pacts : [],
      feats: Array.isArray(raw.feats) ? raw.feats : [],
      discoveredItems: Array.isArray(raw.discoveredItems)
        ? raw.discoveredItems
        : [],
      discoveredSynergies: Array.isArray(raw.discoveredSynergies)
        ? raw.discoveredSynergies
        : [],
    };
  } catch (e) {
    return def;
  }
}

const trialsProfile = loadTrialsProfile();

function saveTrialsProfile() {
  try {
    localStorage.setItem(
      "tears_dungeon_trials_v1",
      JSON.stringify(trialsProfile),
    );
  } catch (e) {}
}

function getActivePactSet() {
  return new Set(trialsProfile.pacts || []);
}

function getHeatLevel(pactsIterable = trialsProfile.pacts) {
  const set =
    pactsIterable instanceof Set
      ? pactsIterable
      : new Set(pactsIterable || []);
  let sum = 0;
  for (const p of PACTS_DB) {
    if (set.has(p.id)) sum += p.heat;
  }
  return sum;
}

function isCharUnlocked(charId) {
  if (charId === "mirage") {
    return (
      trialsProfile.feats.includes("flawless_boss") ||
      trialsProfile.feats.includes("slayer_150") ||
      trialsProfile.flawlessBosses > 0 ||
      trialsProfile.totalKills >= 150
    );
  }
  if (charId === "volt_smith") {
    return (
      trialsProfile.feats.includes("floor_5") ||
      trialsProfile.feats.includes("victory_1") ||
      trialsProfile.bestFloor >= 5 ||
      trialsProfile.wins > 0 ||
      getUnlockedEndings().length > 0
    );
  }
  if (charId === "stargazer") {
    return (
      trialsProfile.feats.includes("crypt_1") ||
      trialsProfile.feats.includes("synergy_1") ||
      trialsProfile.cryptsCleared > 0 ||
      (trialsProfile.discoveredSynergies &&
        trialsProfile.discoveredSynergies.length > 0)
    );
  }
  if (charId === "frost_knight") {
    return (
      trialsProfile.feats.includes("floor_8") ||
      trialsProfile.feats.includes("secrets_5") ||
      (trialsProfile.bestFloor || 1) >= 8 ||
      (trialsProfile.totalSecrets || 0) >= 5
    );
  }
  if (charId === "blood_reaper") {
    return (
      trialsProfile.feats.includes("endings_2") ||
      getUnlockedEndings().length >= 2 ||
      (trialsProfile.flawlessBosses || 0) >= 2
    );
  }
  if (charId === "rune_golem") {
    return (
      trialsProfile.feats.includes("heat_3_win") ||
      (trialsProfile.bestHeatWin || 0) >= 3
    );
  }
  if (charId === "void_harbinger") {
    return (
      trialsProfile.feats.includes("heat_5_win") ||
      getUnlockedEndings().length >= 4 ||
      (trialsProfile.bestHeatWin || 0) >= 5
    );
  }
  return true;
}

function unlockFeat(id, runUnlocksArr = null) {
  if (trialsProfile.feats.includes(id)) return false;
  trialsProfile.feats.push(id);
  saveTrialsProfile();
  const def = FEATS_DB.find((f) => f.id === id);
  if (def && runUnlocksArr) {
    runUnlocksArr.push(
      def.unlocks ? `${def.title} (${def.unlocks})` : def.title,
    );
  }
  return true;
}

function recordDiscovery(itemId = null, synIds = []) {
  let changed = false;
  if (itemId && !trialsProfile.discoveredItems.includes(itemId)) {
    trialsProfile.discoveredItems.push(itemId);
    changed = true;
  }
  for (const sid of synIds || []) {
    if (sid && !trialsProfile.discoveredSynergies.includes(sid)) {
      trialsProfile.discoveredSynergies.push(sid);
      changed = true;
    }
  }
  if (changed) saveTrialsProfile();
}

// ====================================================================
// СИСТЕМА СОХРАНЕНИЙ ЗАБЕГОВ (КЛАССИЧЕСКИЙ ROGUELIKE: СОЛО + ОНЛАЙН КООП)
// ====================================================================
const TUTORIAL_SAVE_KEY = "tears_dungeon_tutorial_v1";

function loadTutorialState() {
  try {
    const raw = JSON.parse(localStorage.getItem(TUTORIAL_SAVE_KEY) || "{}");
    return {
      seen: !!raw.seen,
      completed: !!raw.completed,
    };
  } catch (e) {
    return { seen: false, completed: false };
  }
}

let tutorialProfile = loadTutorialState();

function saveTutorialState() {
  try {
    localStorage.setItem(TUTORIAL_SAVE_KEY, JSON.stringify(tutorialProfile));
  } catch (e) {}
}

const RUN_SAVE_KEYS = {
  solo: "tears_dungeon_run_save_solo_v1",
  coop: "tears_dungeon_run_save_coop_v1",
};

function loadRunSave(mode = "solo") {
  const key = RUN_SAVE_KEYS[mode === "coop" ? "coop" : "solo"];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (
      !data ||
      data.v !== 1 ||
      !data.player ||
      !Array.isArray(data.rooms) ||
      data.rooms.length === 0 ||
      !data.currentRoomKey
    ) {
      return null;
    }
    return data;
  } catch (e) {
    return null;
  }
}

function clearRunSave(mode = "solo") {
  const key = RUN_SAVE_KEYS[mode === "coop" ? "coop" : "solo"];
  try {
    localStorage.removeItem(key);
  } catch (e) {}
  if (typeof syncRunSaveUI === "function") syncRunSaveUI();
}

function saveRunSnapshot(game, reason = "auto") {
  if (!game || game.netRole === "client" || game.isTutorial) return false;
  if (gameState !== STATE.PLAYING && gameState !== STATE.PAUSED) return false;
  if (!game.rooms || game.rooms.size === 0 || !game.currentRoom) return false;
  if (game.getLivingPlayers().length === 0) return false;

  const mode = game.netRole === "host" ? "coop" : "solo";
  const key = RUN_SAVE_KEYS[mode];
  try {
    const snap = game.serializeRunSave(mode);
    if (!snap) return false;
    localStorage.setItem(key, JSON.stringify(snap));
    game._lastSaveTs = performance.now();
    return true;
  } catch (e) {
    return false;
  }
}

function formatSaveSummary(save) {
  if (!save) return "";
  const floor = save.floorTitle || `Этаж ${(save.floorIndex || 0) + 1}`;
  const lvl = save.player?.level || 1;
  const items = save.itemsCount ?? (save.player?.ownedItems?.length || 0);
  if (save.mode === "coop") {
    const pCount = 1 + (save.remotePlayers ? save.remotePlayers.length : 0);
    const pWord = pCount === 1 ? "игрок" : pCount < 5 ? "игрока" : "игроков";
    return `${floor} · ${pCount} ${pWord} · Ур. ${lvl} · ${items} предм.`;
  }
  const ch = CHARACTERS.find((c) => c.id === save.charId);
  const hero = ch ? ch.name : "Герой";
  return `${hero} · ${floor} · Ур. ${lvl} · ${items} предм.`;
}

const ENDINGS = {
  mother: {
    id: "mother",
    short: "I. Матриарх Кокона",
    badge: "КОНЦОВКА I",
    bossName: "Матриарх Кокона",
    portalColor: "#ff4d6d",
    portalLabel: "Матриарх Кокона",
    title: "Разорванный Кокон",
    desc: "Матриарх Кокона повержена. Нити Улья рассыпались, и подземелье перестало порождать чудовищ.",
    arena: {
      wall: "#52222c",
      wallDark: "#2c1016",
      floorA: "#7d3b49",
      floorB: "#723341",
    },
  },
  gwyn: {
    id: "gwyn",
    short: "II. Солярис Пепла",
    badge: "КОНЦОВКА II",
    bossName: "Солярис, Король Пепла",
    portalColor: "#ff9f1c",
    portalLabel: "Солярис Пепла",
    title: "Рассвет над Пеплом",
    desc: "Солярис сложил клинок зари. Холодный пепел вспыхнул чистым светом нового утра.",
    arena: {
      wall: "#45281c",
      wallDark: "#24120c",
      floorA: "#52443e",
      floorB: "#493c36",
    },
  },
  ancient: {
    id: "ancient",
    short: "III. Архитектор Монолита",
    badge: "КОНЦОВКА III",
    bossName: "Архитектор Монолита",
    portalColor: "#4cc9f0",
    portalLabel: "Архитектор Монолита",
    title: "Крушение Монолита",
    desc: "Ядро Архитектора раскололось. Вечная обсерватория обрушилась, освободив пленённые этажи.",
    arena: {
      wall: "#1d3247",
      wallDark: "#0e1b29",
      floorA: "#2c465e",
      floorB: "#263d52",
    },
  },
  delirium: {
    id: "delirium",
    short: "IV. Архив Безумия",
    badge: "КОНЦОВКА IV",
    bossName: "Архив Безумия",
    portalColor: "#c77dff",
    portalLabel: "Архив Безумия",
    title: "Тишина за Гранью",
    desc: "Архив Безумия стёрт из реальности. Искажения пространства схлопнулись навсегда.",
    arena: {
      wall: "#3a224a",
      wallDark: "#1b0d26",
      floorA: "#4d325e",
      floorB: "#442b54",
    },
  },
};

// 54 оригинальных пассивных артефакта (36 боевых/универсальных + 18 рисковых с + и −)
const ITEMS_DB = [
  // === ОСНОВНЫЕ И СТИХИЙНЫЕ АРТЕФАКТЫ (36) ===
  {
    id: "clock_spring",
    name: "Заводная Пружина",
    desc: "+1.0 к скорострельности",
    icon: "spring",
    color: "#ffd166",
    apply: (p) => {
      p.fireRate += 1.0;
    },
  },
  {
    id: "ash_seal",
    name: "Печать Пепла",
    desc: "+1.6 к урону",
    icon: "star",
    color: "#e63946",
    apply: (p) => {
      p.damage += 1.6;
    },
  },
  {
    id: "triple_lens",
    name: "Тройная Линза",
    desc: "Тройной веер выстрелов (или 3 луча Горнила), −15% скорострельности",
    icon: "eye",
    color: "#90e0ef",
    apply: (p) => {
      p.multiShot = Math.min(5, Math.max(3, (p.multiShot || 1) + 2));
      p.fireRate = Math.max(1.5, p.fireRate * 0.85);
    },
  },
  {
    id: "amber_glue",
    name: "Янтарный Клей",
    desc: "Вязкий рикошет до 3 раз: каждый отскок +22% урона и замедление смолой (−10% скор. снарядов)",
    icon: "amber",
    color: "#f4a261",
    apply: (p) => {
      p.bouncing = true;
      p.glueRicochet = true;
      p.tearSpeed = Math.max(260, p.tearSpeed * 0.9);
    },
  },
  {
    id: "compass_star",
    name: "Магнитный Компас",
    desc: "Сильная автонаводка снарядов и искривление луча к целям",
    icon: "spoon",
    color: "#c77dff",
    apply: (p) => {
      p.homing = true;
    },
  },
  {
    id: "crystal_needle",
    name: "Хрустальная Игла",
    desc: "Снаряды пробивают врагов насквозь, +0.4 к урону",
    icon: "arrow",
    color: "#ff758f",
    apply: (p) => {
      p.piercing = true;
      p.damage += 0.4;
    },
  },
  {
    id: "kiln_heart",
    name: "Сердце Горнила",
    desc: "Заряжаемый термолуч сквозь стены: поджигает врагов и создаёт плазменную вспышку (+1.6 урона, −12% заряд)",
    icon: "kilncore",
    color: "#ff6b00",
    apply: (p) => {
      p.brimstone = "full";
      p.spectral = true;
      p.pyro = true;
      p.beamBurst = true;
      p.chargeMult = (p.chargeMult || 1) * 1.12;
      p.damage += 1.6;
    },
  },
  {
    id: "wind_wings",
    name: "Крылья Ветра",
    desc: "Полёт над ямами и шипами, +25 к скорости",
    icon: "wings",
    color: "#e0fbfc",
    apply: (p) => {
      p.flying = true;
      p.speed += 25;
    },
  },
  {
    id: "oak_core",
    name: "Сердцевина Дуба",
    desc: "+1 сердце и +0.8 к урону",
    icon: "heart",
    color: "#e63946",
    apply: (p) => {
      p.maxHp = Math.min(MAX_RED_HP, (p.maxHp || 0) + 2);
      p.hp = Math.min(p.maxHp, (p.hp || 0) + 2);
      p.damage += 0.8;
    },
  },
  {
    id: "sun_diadem",
    name: "Солнечная Диадема",
    desc: "Урон ×1.35 и ещё +0.8 к урону",
    icon: "crown",
    color: "#ffb703",
    apply: (p) => {
      p.damage = p.damage * 1.35 + 0.8;
    },
  },
  {
    id: "ember_hearth",
    name: "Угольный Очаг",
    desc: "Атаки поджигают врагов, +0.7 урона и +1 бомба",
    icon: "flame",
    color: "#ff7b00",
    apply: (p) => {
      p.pyro = true;
      p.damage += 0.7;
      addBombs(p, 1);
    },
  },
  {
    id: "breath_ring",
    name: "Кольцо Выдоха",
    desc: "+65% регенерации выносливости и +25 к её запасу",
    icon: "ring",
    color: "#52b788",
    apply: (p) => {
      p.staminaRegen *= 1.65;
      p.maxStamina += 25;
    },
  },
  {
    id: "flame_vessel",
    name: "Сосуд Пламени",
    desc: "+1 заряд фляги (до 4) и полное восстановление здоровья",
    icon: "flask",
    color: "#ff9f1c",
    apply: (p) => {
      p.maxEstus = Math.min(MAX_ESTUS, (p.maxEstus || 2) + 1);
      p.estus = p.maxEstus;
      if (p.maxHp > 0) p.hp = p.maxHp;
      else addSoulHearts(p, 2);
    },
  },
  {
    id: "iron_shell",
    name: "Железный Панцирь",
    desc: "+1 сердце души и +18 к скорости",
    icon: "shield",
    color: "#adb5bd",
    apply: (p) => {
      addSoulHearts(p, 2);
      p.speed += 18;
    },
  },
  {
    id: "obsidian_fang",
    name: "Обсидиановый Клык",
    desc: "+22% шанс критического удара (×2.5) и +1.0 к урону",
    icon: "crossbow",
    color: "#e63946",
    apply: (p) => {
      p.critChance = Math.min(0.8, p.critChance + 0.22);
      p.damage += 1.0;
    },
  },
  {
    id: "spark_coil",
    name: "Катушка Искр",
    desc: "Попадания вызывают цепную молнию по соседним врагам",
    icon: "bolt",
    color: "#4cc9f0",
    apply: (p) => {
      p.lightning = true;
    },
  },
  {
    id: "rust_monolith",
    name: "Ржавый Монолит",
    desc: "Раскалывает броню врагов (+30% входящего урона) и +1.2 к урону",
    icon: "scythe",
    color: "#ff4d6d",
    apply: (p) => {
      p.desolator = true;
      p.damage += 1.2;
    },
  },
  {
    id: "glacier_eye",
    name: "Око Ледника",
    desc: "Ледяные атаки замедляют врагов и дают +30 маны",
    icon: "ice",
    color: "#72efdd",
    apply: (p) => {
      p.skadi = true;
      p.maxMana += 30;
      p.mana = p.maxMana;
    },
  },
  {
    id: "phoenix_seal",
    name: "Печать Феникса",
    desc: "Один раз за забег воскрешает героя после смертельного удара",
    icon: "aegis",
    color: "#ffd166",
    apply: (p) => {
      p.aegis = true;
    },
  },
  {
    id: "moth_cloak",
    name: "Плащ Мотылька",
    desc: "+25% уклонения, +35 скорости и +0.8 к скорострельности",
    icon: "butterfly",
    color: "#80ed99",
    apply: (p) => {
      p.evasion = Math.min(0.65, p.evasion + 0.25);
      p.speed += 35;
      p.fireRate += 0.8;
    },
  },
  {
    id: "chrono_core",
    name: "Хроно-Ядро",
    desc: "−30% к перезарядке способностей и +40 маны",
    icon: "orb",
    color: "#c77dff",
    apply: (p) => {
      p.cdMult *= 0.7;
      p.maxMana += 40;
      p.mana = p.maxMana;
    },
  },
  {
    id: "living_heart",
    name: "Живое Сердце",
    desc: "+1 сердце и восстановление +0.5 сердца в каждой новой комнате",
    icon: "tarrasque",
    color: "#ff006e",
    apply: (p) => {
      p.maxHp = Math.min(MAX_RED_HP, (p.maxHp || 0) + 2);
      p.hp = Math.min(p.maxHp, (p.hp || 0) + 2);
      p.tarrasque = true;
    },
  },
  {
    id: "split_seed",
    name: "Семя Раскола",
    desc: "Снаряды раскалываются на 2 боковых осколка при попадании",
    icon: "parasite",
    color: "#e07a5f",
    apply: (p) => {
      p.splitShot = true;
    },
  },
  {
    id: "nightshade_thorn",
    name: "Шип Паслёна",
    desc: "Все атаки отравляют врагов сильным периодическим ядом",
    icon: "venom",
    color: "#70e000",
    apply: (p) => {
      p.poison = true;
    },
  },
  {
    id: "ether_cloak",
    name: "Эфирный Плащ",
    desc: "Поглощает первый полученный удар в каждой комнате",
    icon: "mantle",
    color: "#90e0ef",
    apply: (p) => {
      p.holyMantle = true;
      p.mantleActive = true;
    },
  },
  {
    id: "orbit_blade",
    name: "Орбитальный Клинок",
    desc: "Вращающийся клинок рубит врагов и сбивает вражеские снаряды",
    icon: "orbit",
    color: "#e5e5e5",
    apply: (p) => {
      p.orbitals = (p.orbitals || 0) + 1;
    },
  },
  {
    id: "phantom_mask",
    name: "Маска Фантома",
    desc: "Снаряды летят сквозь камни, +1 сердце души и +0.5 скорострельности",
    icon: "mask",
    color: "#caf0f8",
    apply: (p) => {
      p.spectral = true;
      addSoulHearts(p, 2);
      p.fireRate += 0.5;
    },
  },
  {
    id: "sand_glass",
    name: "Песочные Часы",
    desc: "Снаряды врагов на 25% медленнее, −15% КД способностей",
    icon: "hourglass",
    color: "#e9c46a",
    apply: (p) => {
      p.slowShots = true;
      p.cdMult *= 0.85;
    },
  },
  {
    id: "abyss_magnet",
    name: "Магнит Бездны",
    desc: "Притягивает монеты, сердца и бомбы, +15 к скорости",
    icon: "magnet",
    color: "#ff6b6b",
    apply: (p) => {
      p.magnet = true;
      p.speed += 15;
    },
  },
  {
    id: "prism_lens",
    name: "Призма",
    desc: "Снаряды растут в полёте и набирают до +50% урона, +45 скор. снарядов",
    icon: "prism",
    color: "#48cae4",
    apply: (p) => {
      p.growingTears = true;
      p.tearSpeed += 45;
    },
  },
  {
    id: "frost_core",
    name: "Ледяное Ядро",
    desc: "+1 душа; получение урона замораживает врагов и сносит снаряды",
    icon: "frostcore",
    color: "#4cc9f0",
    apply: (p) => {
      addSoulHearts(p, 2);
      p.frostNovaOnHit = true;
    },
  },
  {
    id: "soul_lantern",
    name: "Фонарь Душ",
    desc: "+20% душ с врагов и +60% к регенерации маны",
    icon: "lantern",
    color: "#c77dff",
    apply: (p) => {
      p.soulMult = (p.soulMult || 1) + 0.2;
      p.manaRegen *= 1.6;
    },
  },
  {
    id: "dynamo_boots",
    name: "Динамо-Сапоги",
    desc: "+18 к скорости; бег накапливает заряд гарантированного электро-крита",
    icon: "boots",
    color: "#38bdf8",
    apply: (p) => {
      p.dynamoBoots = (p.dynamoBoots || 0) + 1;
      p.speed += 18;
    },
  },
  {
    id: "mirror_charm",
    name: "Зеркальный Оберег",
    desc: "+1 сердце души и +15% уклонения от атак",
    icon: "ring",
    color: "#a7f3d0",
    apply: (p) => {
      addSoulHearts(p, 2);
      p.evasion = Math.min(0.65, p.evasion + 0.15);
    },
  },
  {
    id: "coin_bellows",
    name: "Монетный Мех",
    desc: "+5 монет сразу и +10% шанс выпадения золота с врагов",
    icon: "bellows",
    color: "#f5c451",
    apply: (p) => {
      p.coinBonus = (p.coinBonus || 0) + 0.1;
      addCoins(p, 5);
    },
  },
  {
    id: "sapphire_filter",
    name: "Сапфировый Фильтр",
    desc: "+45 к запасу маны и +45% скорости её восстановления",
    icon: "filter",
    color: "#60a5fa",
    apply: (p) => {
      p.maxMana += 45;
      p.mana = Math.min(p.maxMana, p.mana + 45);
      p.manaRegen *= 1.45;
    },
  },

  // === 18 РИСКОВЫХ (ДВУЛИКИХ) АРТЕФАКТОВ: ВЫБОР «БРАТЬ ИЛИ ОБОЙТИ» ===
  {
    id: "crystal_crown",
    name: "Хрустальная Корона",
    risky: true,
    desc: "+4.5 урона и +20% крит, НО получаемый урон удваивается (×2)",
    icon: "crown",
    color: "#e0fbfc",
    apply: (p) => {
      p.damage += 4.5;
      p.critChance = Math.min(0.85, p.critChance + 0.2);
      p.doubleDmgTaken = true;
    },
  },
  {
    id: "changer_scales",
    name: "Весы Менялы",
    risky: true,
    desc: "+0.16 урона за каждую монету (до +5.6), НО при ударе теряете 3$",
    icon: "scales",
    color: "#f4b400",
    apply: (p) => {
      p.coinDamage = true;
    },
  },
  {
    id: "flint_fan",
    name: "Кремнёвый Веер",
    risky: true,
    desc: "Залп из 5 снарядов веером и +1.2 урона, НО дальность выстрела −48%",
    icon: "fan",
    color: "#fb923c",
    apply: (p) => {
      p.multiShot = Math.max(5, p.multiShot || 1);
      p.damage += 1.2;
      p.shortRange = true;
    },
  },
  {
    id: "rigged_die",
    name: "Шулерская Кость",
    risky: true,
    desc: "+35% крит и +0.6 к множителю крита, НО 18% выстрелов — пустышки (×0.5 урона)",
    icon: "dice",
    color: "#f43f5e",
    apply: (p) => {
      p.critChance = Math.min(0.85, p.critChance + 0.35);
      p.critBonusMult = (p.critBonusMult || 0) + 0.6;
      p.dudChance = 0.18;
    },
  },
  {
    id: "bastion_anchor",
    name: "Якорь Бастиона",
    risky: true,
    desc: "Стоя на месте: +55% урона и +35% скоростр., НО скорость шага −28",
    icon: "anchor",
    color: "#94a3b8",
    apply: (p) => {
      p.anchorStance = true;
      p.speed = Math.max(155, p.speed - 28);
    },
  },
  {
    id: "shrink_draught",
    name: "Зелье Уменьшения",
    risky: true,
    desc: "Хитбокс 11px, +38 скорости и +20% уклонения, НО базовый урон −22%",
    icon: "potion",
    color: "#34d399",
    apply: (p) => {
      p.r = 11;
      p.speed += 38;
      p.evasion = Math.min(0.7, p.evasion + 0.2);
      p.shrinkDmgPenalty = true;
    },
  },
  {
    id: "mercury_vial",
    name: "Склянка Ртути",
    risky: true,
    desc: "Скорострельность ×2.4, НО урон ×0.48 (идеально для синергий эффектов)",
    icon: "milk",
    color: "#cbd5e1",
    apply: (p) => {
      p.soyMilk = true;
      p.fireRate *= 2.4;
      p.damage = Math.max(1.1, p.damage * 0.48);
    },
  },
  {
    id: "golem_maul",
    name: "Кувалда Голема",
    risky: true,
    desc: "+3.4 урона, гигантские снаряды и отброс, НО −30% скоростр. и −22 скорости",
    icon: "maul",
    color: "#ff595e",
    apply: (p) => {
      p.damage += 3.4;
      p.tearSize += 4.5;
      p.heavyKnockback = true;
      p.fireRate = Math.max(1.3, p.fireRate * 0.7);
      p.speed = Math.max(160, p.speed - 22);
    },
  },
  {
    id: "alch_mortar",
    name: "Алхимическая Мортира",
    risky: true,
    desc: "Взрывные снаряды по области и +2.5 урона, НО −20% скорострельности",
    icon: "ipecac",
    color: "#80b918",
    apply: (p) => {
      p.explosive = true;
      p.damage += 2.5;
      p.fireRate = Math.max(1.2, p.fireRate * 0.8);
    },
  },
  {
    id: "mana_reactor",
    name: "Реактор Маны",
    risky: true,
    desc: "При мане выше 70%: +45% урона, НО навыки расходуют на 25% больше маны",
    icon: "reactor",
    color: "#38bdf8",
    apply: (p) => {
      p.manaOvercharge = true;
      p.manaCostMult = (p.manaCostMult || 1) * 1.25;
    },
  },
  {
    id: "abyss_leech",
    name: "Пиявка Бездны",
    risky: true,
    desc: "Лечение за каждые 6 убийств и +1.8 урона, НО −1 макс. сердце (или −1 фляга)",
    icon: "leech",
    color: "#d00000",
    apply: (p) => {
      p.vampire = true;
      p.leechEnhanced = true;
      p.damage += 1.8;
      if (p.maxHp >= 4) {
        p.maxHp -= 2;
        p.hp = Math.min(p.hp, p.maxHp);
      } else {
        p.maxEstus = Math.max(1, (p.maxEstus || 2) - 1);
        p.estus = Math.min(p.estus, p.maxEstus);
      }
    },
  },
  {
    id: "boomerang_sickle",
    name: "Серп Бумеранга",
    risky: true,
    desc: "Снаряды пробивают врагов и возвращаются обратно (двойной удар!), НО −20% скоростр.",
    icon: "sickle",
    color: "#f5c451",
    apply: (p) => {
      p.boomerang = true;
      p.piercing = true;
      p.fireRate = Math.max(1.4, p.fireRate * 0.8);
    },
  },
  {
    id: "ash_guillotine",
    name: "Гильотина Пепла",
    risky: true,
    desc: "Мгновенная казнь врагов ниже 22% HP (боссов ниже 12%), НО скорость −18",
    icon: "guillotine",
    color: "#ff2a5f",
    apply: (p) => {
      p.executeThresh = 0.22;
      p.speed = Math.max(165, p.speed - 18);
    },
  },
  {
    id: "rage_flywheel",
    name: "Маховик Ярости",
    risky: true,
    desc: "Непрерывный огонь разгоняет скорострельность до +65%, НО −20 макс. маны",
    icon: "flywheel",
    color: "#ff9f1c",
    apply: (p) => {
      p.flywheel = true;
      p.maxMana = Math.max(50, p.maxMana - 20);
      p.mana = Math.min(p.mana, p.maxMana);
    },
  },
  {
    id: "thorn_crown",
    name: "Терновый Венец",
    risky: true,
    desc: "+1.5 сердца души и выброс 8 ядовитых шипов при ударе, НО скорость −16",
    icon: "thorns",
    color: "#80ed99",
    apply: (p) => {
      addSoulHearts(p, 3);
      p.thornBurstOnHit = true;
      p.speed = Math.max(165, p.speed - 16);
    },
  },
  {
    id: "oath_blade",
    name: "Клинок Клятвы",
    risky: true,
    desc: "+5.2 к урону, НО −15% скорострельности и −1 макс. сердце (или душа)",
    icon: "sword",
    color: "#ffe066",
    apply: (p) => {
      p.damage += 5.2;
      p.fireRate = Math.max(1.4, p.fireRate * 0.85);
      if (p.maxHp >= 4) {
        p.maxHp -= 2;
        p.hp = Math.min(p.hp, p.maxHp);
      } else if (p.soulHearts >= 4) {
        p.soulHearts -= 2;
      }
    },
  },
  {
    id: "crimson_vessel",
    name: "Багровый Сосуд",
    risky: true,
    desc: "+1.4 урона и ещё +3.0 урона при низком здоровье, НО −1 заряд фляги",
    icon: "chalice",
    color: "#e63946",
    apply: (p) => {
      p.bloodOath = true;
      p.damage += 1.4;
      p.maxEstus = Math.max(1, (p.maxEstus || 2) - 1);
      p.estus = Math.min(p.estus, p.maxEstus);
    },
  },
  {
    id: "quad_lens",
    name: "Четырёхгранная Линза",
    risky: true,
    desc: "Четверной выстрел (или 4 луча Горнила), НО −22% скорострельности",
    icon: "spider",
    color: "#a8dadc",
    apply: (p) => {
      p.multiShot = Math.min(5, Math.max(4, (p.multiShot || 1) + 3));
      p.fireRate = Math.max(1.3, p.fireRate * 0.78);
    },
  },
];

const ITEM_RARITIES = {
  common: { id: "common", label: "Обычный", color: "#cbd5e1", price: 12 },
  rare: { id: "rare", label: "Редкий", color: "#38bdf8", price: 16 },
  epic: { id: "epic", label: "Эпический", color: "#c084fc", price: 21 },
  legendary: { id: "legendary", label: "Легендарный", color: "#fbbf24", price: 28 },
};

const ITEM_RARITY_MAP = {
  // Обычные (18)
  clock_spring: "common",
  ash_seal: "common",
  crystal_needle: "common",
  oak_core: "common",
  ember_hearth: "common",
  breath_ring: "common",
  flame_vessel: "common",
  iron_shell: "common",
  sand_glass: "common",
  abyss_magnet: "common",
  soul_lantern: "common",
  mirror_charm: "common",
  coin_bellows: "common",
  sapphire_filter: "common",
  nightshade_thorn: "common",
  prism_lens: "common",
  dynamo_boots: "common",
  rage_flywheel: "common",
  // Редкие (24)
  amber_glue: "rare",
  compass_star: "rare",
  wind_wings: "rare",
  obsidian_fang: "rare",
  spark_coil: "rare",
  rust_monolith: "rare",
  glacier_eye: "rare",
  moth_cloak: "rare",
  split_seed: "rare",
  orbit_blade: "rare",
  phantom_mask: "rare",
  frost_core: "rare",
  changer_scales: "rare",
  rigged_die: "rare",
  bastion_anchor: "rare",
  shrink_draught: "rare",
  mercury_vial: "rare",
  alch_mortar: "rare",
  mana_reactor: "rare",
  abyss_leech: "rare",
  boomerang_sickle: "rare",
  ash_guillotine: "rare",
  thorn_crown: "rare",
  crimson_vessel: "rare",
  // Эпические (8)
  triple_lens: "epic",
  quad_lens: "epic",
  crystal_crown: "epic",
  living_heart: "epic",
  oath_blade: "epic",
  ether_cloak: "epic",
  golem_maul: "epic",
  flint_fan: "epic",
  // Легендарные (4)
  kiln_heart: "legendary",
  sun_diadem: "legendary",
  phoenix_seal: "legendary",
  chrono_core: "legendary",
};

// Предметы, которые могут стакаться (повторное выпадение усиливает характеристики)
const STACKABLE_ITEMS = {
  clock_spring: 4,
  ash_seal: 4,
  oak_core: 3,
  breath_ring: 3,
  iron_shell: 3,
  sapphire_filter: 3,
  mirror_charm: 3,
  coin_bellows: 3,
  flame_vessel: 2,
  ember_hearth: 3,
  orbit_blade: 3,
  dynamo_boots: 2,
  rust_monolith: 2,
  obsidian_fang: 2,
};

for (const it of ITEMS_DB) {
  it.rarity = ITEM_RARITY_MAP[it.id] || "common";
  it.maxStacks = STACKABLE_ITEMS[it.id] || 1;
}

const ITEMS_BY_ID = new Map(ITEMS_DB.map((it) => [it.id, it]));

const SYNERGIES_DB = [
  {
    id: "amber_prism",
    name: "Янтарная Призма",
    requires: ["kiln_heart", "amber_glue"],
    color: "#f4a261",
    desc: "Термолуч отражается от стен до 2 раз, а точки отскока разбрызгивают янтарь",
  },
  {
    id: "thermal_shock",
    name: "Термошок",
    anyPairs: [
      ["ember_hearth", "glacier_eye"],
      ["kiln_heart", "glacier_eye"],
    ],
    color: "#72efdd",
    desc: "Огонь + лёд вызывают паровой взрыв по области (+65% урона)",
  },
  {
    id: "storm_beam",
    name: "Грозовой Шторм",
    anyPairs: [
      ["spark_coil", "glacier_eye"],
      ["kiln_heart", "spark_coil"],
    ],
    color: "#4cc9f0",
    desc: "Цепная молния бьёт до 3 целей и срабатывает вдвое чаще",
  },
  {
    id: "cluster_salvo",
    name: "Кассетный Залп",
    anyPairs: [
      ["alch_mortar", "split_seed"],
      ["alch_mortar", "triple_lens"],
      ["alch_mortar", "quad_lens"],
      ["alch_mortar", "flint_fan"],
    ],
    color: "#9ef01a",
    desc: "+35% к радиусу взрывов и разлёт осколков при детонации",
  },
  {
    id: "barrage_calib",
    name: "Калибровка Шквала",
    anyPairs: [
      ["mercury_vial", "spark_coil"],
      ["mercury_vial", "alch_mortar"],
      ["mercury_vial", "nightshade_thorn"],
    ],
    color: "#ffd166",
    desc: "Компенсирует штраф Склянки Ртути (+40% к урону)",
  },
  {
    id: "plague_swarm",
    name: "Чумной Рой",
    requires: ["nightshade_thorn", "split_seed"],
    color: "#70e000",
    desc: "Отравленные враги взрываются ядовитым облаком при гибели",
  },
  {
    id: "crimson_reaper",
    name: "Алый Жнец",
    requires: ["obsidian_fang", "rust_monolith"],
    color: "#ff2a5f",
    desc: "Критический множитель усилен до ×3.2",
  },
  {
    id: "unbreakable_bastion",
    name: "Несокрушимый Бастион",
    anyPairs: [
      ["ether_cloak", "iron_shell"],
      ["ether_cloak", "frost_core"],
      ["ether_cloak", "crystal_crown"],
    ],
    color: "#90e0ef",
    desc: "Щит выпускает ледяную волну и снимает хрупкость ×2 с Хрустальной Короны!",
  },
  {
    id: "ash_titan",
    name: "Титан Пепла",
    anyPairs: [
      ["golem_maul", "kiln_heart"],
      ["golem_maul", "sun_diadem"],
    ],
    color: "#ff595e",
    desc: "+40% к размеру атак и +25% к урону",
  },
  {
    id: "blade_ring",
    name: "Кольцо Клинков",
    anyPairs: [
      ["orbit_blade", "wind_wings"],
      ["orbit_blade", "moth_cloak"],
    ],
    color: "#80ed99",
    desc: "Удваивает число орбитальных клинков и ускоряет вращение",
  },
  {
    id: "golden_fever",
    name: "Золотая Лихорадка",
    anyPairs: [
      ["changer_scales", "abyss_magnet"],
      ["changer_scales", "coin_bellows"],
    ],
    color: "#f5c451",
    desc: "Монеты больше не теряются при ударе, а шанс золота +25%",
  },
  {
    id: "prism_volley",
    name: "Залп Призмы",
    anyPairs: [
      ["flint_fan", "prism_lens"],
      ["flint_fan", "amber_glue"],
    ],
    color: "#48cae4",
    desc: "Снимает штраф дальности Кремнёвого Веера и даёт +25% урона",
  },
  {
    id: "fate_dice",
    name: "Кость Судьбы",
    requires: ["rigged_die", "ash_guillotine"],
    color: "#f43f5e",
    desc: "Убирает пустышки Кости и поднимает порог казни до 30% (16% босс)",
  },
  {
    id: "thunder_fortress",
    name: "Крепость Грома",
    anyPairs: [
      ["bastion_anchor", "rage_flywheel"],
      ["bastion_anchor", "mana_reactor"],
    ],
    color: "#38bdf8",
    desc: "Стоя на месте получаете +30% уклонения и −15% КД способностей",
  },
  {
    id: "running_storm",
    name: "Бегущая Буря",
    requires: ["shrink_draught", "dynamo_boots"],
    color: "#34d399",
    desc: "Снимает штраф урона Уменьшения и удваивает заряд Динамо-Сапог",
  },
  {
    id: "blood_whirl",
    name: "Кровавый Вихрь",
    requires: ["abyss_leech", "boomerang_sickle"],
    color: "#e63946",
    desc: "Ускоряет возврат Бумеранга и удваивает лечение Пиявки",
  },
];

const ITEM_STAT_TAGS = {
  clock_spring: [["+1.0 скоростр.", "p"]],
  ash_seal: [["+1.6 урон", "p"]],
  triple_lens: [["×3 выстрел", "p"], ["−15% скоростр.", "n"]],
  amber_glue: [["3 рикошета +22%", "p"], ["Замедление", "p"], ["−10% скор. снарядов", "n"]],
  compass_star: [["Автонаводка", "p"]],
  crystal_needle: [["Пробивание", "p"], ["+0.4 урон", "p"]],
  kiln_heart: [["Термолуч", "p"], ["Вспышка + Поджог", "p"], ["+1.6 урон", "p"], ["−12% заряд", "n"]],
  wind_wings: [["Полёт", "p"], ["+25 скор.", "p"]],
  oak_core: [["+1 ♥", "p"], ["+0.8 урон", "p"]],
  sun_diadem: [["×1.35 урон", "p"], ["+0.8 урон", "p"]],
  ember_hearth: [["Поджог", "p"], ["+0.7 урон", "p"], ["+1 бомба", "p"]],
  breath_ring: [["+65% рег. вын.", "p"], ["+25 вын.", "p"]],
  flame_vessel: [["+1 фляга", "p"], ["Полное лечение", "p"]],
  iron_shell: [["+1 душа", "p"], ["+18 скор.", "p"]],
  obsidian_fang: [["+22% крит", "p"], ["+1.0 урон", "p"]],
  spark_coil: [["Цепная молния", "p"]],
  rust_monolith: [["+30% по цели", "p"], ["+1.2 урон", "p"]],
  glacier_eye: [["Замедление", "p"], ["+30 маны", "p"]],
  phoenix_seal: [["Воскрешение", "p"]],
  moth_cloak: [["+25% укл.", "p"], ["+35 скор.", "p"], ["+0.8 скоростр.", "p"]],
  chrono_core: [["−30% КД", "p"], ["+40 маны", "p"]],
  living_heart: [["+1 ♥", "p"], ["Реген HP", "p"]],
  split_seed: [["Раскол ×2", "p"]],
  nightshade_thorn: [["Яд", "p"]],
  ether_cloak: [["Щит на комнату", "p"]],
  orbit_blade: [["+1 клинок", "p"]],
  phantom_mask: [["Сквозь камни", "p"], ["+1 душа", "p"], ["+0.5 скоростр.", "p"]],
  sand_glass: [["−25% скор. врагов", "p"], ["−15% КД", "p"]],
  abyss_magnet: [["Магнит", "p"], ["+15 скор.", "p"]],
  prism_lens: [["до +50% урона", "p"], ["+45 скор. снарядов", "p"]],
  frost_core: [["+1 душа", "p"], ["Лёд при ударе", "p"]],
  soul_lantern: [["+20% душ", "p"], ["+60% рег. маны", "p"]],
  dynamo_boots: [["Электро-крит от бега", "p"], ["+18 скор.", "p"]],
  mirror_charm: [["+1 душа", "p"], ["+15% укл.", "p"]],
  coin_bellows: [["+5$", "p"], ["+10% дроп золота", "p"]],
  sapphire_filter: [["+45 маны", "p"], ["+45% рег. маны", "p"]],

  crystal_crown: [["+4.5 урон", "p"], ["+20% крит", "p"], ["Урон по вам ×2", "n"]],
  changer_scales: [["+0.16 урон/$", "p"], ["−3$ при ударе", "n"]],
  flint_fan: [["×5 веер", "p"], ["+1.2 урон", "p"], ["−48% дальность", "n"]],
  rigged_die: [["+35% крит", "p"], ["+0.6 множ.", "p"], ["18% пустышек", "n"]],
  bastion_anchor: [["Стоя: +55% урон", "p"], ["Стоя: +35% скоростр.", "p"], ["−28 скор.", "n"]],
  shrink_draught: [["Хитбокс 11px", "p"], ["+38 скор.", "p"], ["+20% укл.", "p"], ["−22% урон", "n"]],
  mercury_vial: [["×2.4 скоростр.", "p"], ["×0.48 урон", "n"]],
  golem_maul: [["+3.4 урон", "p"], ["Отброс + разм.", "p"], ["−30% скоростр.", "n"], ["−22 скор.", "n"]],
  alch_mortar: [["Взрывы", "p"], ["+2.5 урон", "p"], ["−20% скоростр.", "n"]],
  mana_reactor: [["Мана>70%: +45% урон", "p"], ["+25% цена навыков", "n"]],
  abyss_leech: [["Вампиризм (6)", "p"], ["+1.8 урон", "p"], ["−1 макс. ♥", "n"]],
  boomerang_sickle: [["Бумеранг ×2", "p"], ["Пробивание", "p"], ["−20% скоростр.", "n"]],
  ash_guillotine: [["Казнь ≤22% HP", "p"], ["−18 скор.", "n"]],
  rage_flywheel: [["Разгон до +65%", "p"], ["−20 макс. маны", "n"]],
  thorn_crown: [["+1.5 души", "p"], ["8 шипов при ударе", "p"], ["−16 скор.", "n"]],
  oath_blade: [["+5.2 урон", "p"], ["−15% скоростр.", "n"], ["−1 макс. ♥", "n"]],
  crimson_vessel: [["+1.4 урон", "p"], ["+3.0 низк. HP", "p"], ["−1 фляга", "n"]],
  quad_lens: [["×4 выстрел", "p"], ["−22% скоростр.", "n"]],
};

const SYNERGY_STAT_TAGS = {
  amber_prism: "2× рикошет луча",
  thermal_shock: "+65% пар. взрыв",
  storm_beam: "Молния ×3",
  cluster_salvo: "+35% взрыв + осколки",
  barrage_calib: "+40% урон",
  plague_swarm: "Яд. облако",
  crimson_reaper: "Крит ×3.2",
  unbreakable_bastion: "Лёд + без хрупкости",
  ash_titan: "+40% разм. · +25% урон",
  blade_ring: "Клинки ×2",
  golden_fever: "Без потерь $ · +25%",
  prism_volley: "Полн. дальность +25%",
  fate_dice: "Без пустышек · Казнь 30%",
  thunder_fortress: "Стоя: +30% укл. · −15% КД",
  running_storm: "Без штрафа · Заряд ×2",
  blood_whirl: "Бумеранг+ · Хилка ×2",
};

function getSynergyPairLabel(syn, ownedSet) {
  if (!syn || !ownedSet) return "";
  const pair = syn.requires
    ? syn.requires
    : (syn.anyPairs || []).find((pr) => pr.every((id) => ownedSet.has(id)));
  if (!pair) return "";
  return pair
    .map((id) => ITEMS_BY_ID.get(id)?.name || id)
    .join(" + ");
}

function getActiveSynergies(ownedSet) {
  if (!ownedSet || ownedSet.size < 2) return [];
  const active = [];
  for (const syn of SYNERGIES_DB) {
    const matched = syn.requires
      ? syn.requires.every((id) => ownedSet.has(id))
      : (syn.anyPairs || []).some((pair) =>
          pair.every((id) => ownedSet.has(id)),
        );
    if (matched) active.push(syn);
  }
  return active;
}

function getPotentialSynergies(ownedSet, candidateId) {
  if (!ownedSet || !candidateId || ownedSet.has(candidateId)) return [];
  const before = new Set(getActiveSynergies(ownedSet).map((s) => s.id));
  const next = new Set(ownedSet);
  next.add(candidateId);
  return getActiveSynergies(next).filter((s) => !before.has(s.id));
}

function getShotAngles(multiShot) {
  const n = Math.max(1, multiShot || 1);
  if (n === 1) return [0];
  if (n === 2) return [-0.1, 0.1];
  if (n === 3) return [-0.2, 0, 0.2];
  if (n === 4) return [-0.27, -0.09, 0.09, 0.27];
  return [-0.32, -0.16, 0, 0.16, 0.32];
}

function getUnlockedEndings() {
  try {
    const raw = localStorage.getItem("tears_dungeon_endings");
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function unlockEnding(id) {
  const list = getUnlockedEndings();
  if (!list.includes(id)) {
    list.push(id);
    try {
      localStorage.setItem(
        "tears_dungeon_endings",
        JSON.stringify(list),
      );
    } catch (e) {}
  }
  renderMenuEndings();
  return list;
}

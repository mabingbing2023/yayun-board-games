/**
 * 雅韵五子棋 V2 - 高清 Retina 四境棋盘、14 款多色水晶/云子、杀棋预警与 2 倍放大瞄准镜渲染引擎
 */
(function (global) {
  'use strict';

  const { BOARD_SIZE, EMPTY, BLACK, WHITE } = global.GomokuRules;
  const COORD_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
  const STAR_POINTS = [
    [3, 3], [3, 11],
    [7, 7],
    [11, 3], [11, 11]
  ];

  /**
   * 四款国风棋盘案几材质预设
   */
  const BOARD_THEMES = {
    kaya_wood: {
      id: 'kaya_wood',
      name: '金丝榧木',
      subtitle: '经典暖木',
      swatchBg: 'linear-gradient(135deg, #e2b878, #be8e4e)',
      frameStops: ['#462a19', '#311c10', '#1f1109'],
      gridColor: 'rgba(46, 26, 12, 0.86)',
      outerGridColor: 'rgba(38, 20, 8, 0.94)',
      bevelColor: 'rgba(255, 236, 196, 0.34)',
      starColor: '#2b170a',
      coordColor: 'rgba(58, 34, 16, 0.78)',
      coordHighlight: 'rgba(255, 238, 205, 0.35)',
      isDark: false
    },
    zitan_ebony: {
      id: 'zitan_ebony',
      name: '紫檀乌木',
      subtitle: '沉香嵌金',
      swatchBg: 'linear-gradient(135deg, #3c261e, #1d120e)',
      frameStops: ['#22140f', '#160c09', '#0d0705'],
      gridColor: 'rgba(218, 182, 120, 0.56)',
      outerGridColor: 'rgba(232, 196, 134, 0.78)',
      bevelColor: 'rgba(0, 0, 0, 0.48)',
      starColor: '#dfc084',
      coordColor: 'rgba(218, 184, 126, 0.74)',
      coordHighlight: 'rgba(0, 0, 0, 0.45)',
      isDark: true
    },
    celadon_jade: {
      id: 'celadon_jade',
      name: '青玉石案',
      subtitle: '宋韵汝窑',
      swatchBg: 'linear-gradient(135deg, #c2d4ca, #93aba0)',
      frameStops: ['#23362f', '#182621', '#101a16'],
      gridColor: 'rgba(28, 50, 42, 0.74)',
      outerGridColor: 'rgba(20, 38, 31, 0.88)',
      bevelColor: 'rgba(242, 252, 246, 0.38)',
      starColor: '#1b3028',
      coordColor: 'rgba(30, 54, 45, 0.76)',
      coordHighlight: 'rgba(240, 250, 244, 0.36)',
      isDark: false
    },
    xuan_ink: {
      id: 'xuan_ink',
      name: '水墨宣纸',
      subtitle: '文人书案',
      swatchBg: 'linear-gradient(135deg, #efe8da, #cfc3ad)',
      frameStops: ['#332d28', '#231f1b', '#171412'],
      gridColor: 'rgba(42, 38, 34, 0.76)',
      outerGridColor: 'rgba(28, 25, 22, 0.90)',
      bevelColor: 'rgba(255, 255, 255, 0.42)',
      starColor: '#221e1b',
      coordColor: 'rgba(54, 48, 42, 0.76)',
      coordHighlight: 'rgba(255, 255, 255, 0.45)',
      isDark: false
    }
  };

  const BOARD_THEME_ORDER = ['kaya_wood', 'zitan_ebony', 'celadon_jade', 'xuan_ink'];

  /**
   * 14 款全自由晶石与非遗云子材质库（双方均可自由选用，自动防撞色）
   */
  const STONE_STYLES = {
    green_crystal: {
      id: 'green_crystal',
      name: '浅绿水晶',
      subtitle: '翠萤清透',
      isCrystal: true,
      coreLight: 'rgba(162, 242, 202, 0.74)',
      midBody: 'rgba(72, 192, 138, 0.80)',
      deepRim: 'rgba(22, 124, 82, 0.90)',
      edgeRing: 'rgba(14, 88, 58, 0.95)',
      innerCaustic: 'rgba(205, 255, 226, 0.86)',
      veinColor: 'rgba(230, 255, 242, 0.28)',
      causticShadow: 'rgba(92, 236, 168, 0.46)',
      rimStroke: 'rgba(18, 96, 64, 0.72)',
      rippleColor: '92, 220, 160',
      dotColor: '#d63627',
      dotHalo: 'rgba(255, 252, 240, 0.72)',
      numColor: '#ffffff',
      numShadow: 'rgba(10, 62, 40, 0.82)'
    },
    purple_crystal: {
      id: 'purple_crystal',
      name: '浅紫水晶',
      subtitle: '薰衣紫晶',
      isCrystal: true,
      coreLight: 'rgba(214, 184, 252, 0.75)',
      midBody: 'rgba(150, 104, 222, 0.81)',
      deepRim: 'rgba(92, 48, 164, 0.91)',
      edgeRing: 'rgba(64, 28, 122, 0.95)',
      innerCaustic: 'rgba(242, 216, 255, 0.88)',
      veinColor: 'rgba(246, 232, 255, 0.30)',
      causticShadow: 'rgba(186, 136, 255, 0.46)',
      rimStroke: 'rgba(72, 34, 134, 0.74)',
      rippleColor: '176, 132, 245',
      dotColor: '#fff3b8',
      dotHalo: 'rgba(58, 22, 108, 0.65)',
      numColor: '#ffffff',
      numShadow: 'rgba(48, 18, 94, 0.85)'
    },
    red_crystal: {
      id: 'red_crystal',
      name: '红色水晶',
      subtitle: '绯红石榴',
      isCrystal: true,
      coreLight: 'rgba(255, 146, 156, 0.76)',
      midBody: 'rgba(218, 52, 70, 0.83)',
      deepRim: 'rgba(146, 16, 32, 0.92)',
      edgeRing: 'rgba(104, 8, 22, 0.96)',
      innerCaustic: 'rgba(255, 198, 190, 0.86)',
      veinColor: 'rgba(255, 224, 224, 0.28)',
      causticShadow: 'rgba(255, 86, 102, 0.46)',
      rimStroke: 'rgba(116, 12, 26, 0.76)',
      rippleColor: '238, 78, 92',
      dotColor: '#fff5bf',
      dotHalo: 'rgba(82, 8, 18, 0.68)',
      numColor: '#fffdf5',
      numShadow: 'rgba(88, 8, 18, 0.88)'
    },
    sakura_pink_crystal: {
      id: 'sakura_pink_crystal',
      name: '樱花粉晶',
      subtitle: '落樱缤纷',
      isCrystal: true,
      coreLight: 'rgba(255, 198, 218, 0.78)',
      midBody: 'rgba(238, 122, 164, 0.82)',
      deepRim: 'rgba(182, 62, 108, 0.91)',
      edgeRing: 'rgba(138, 36, 78, 0.95)',
      innerCaustic: 'rgba(255, 228, 238, 0.90)',
      veinColor: 'rgba(255, 240, 246, 0.34)',
      causticShadow: 'rgba(255, 146, 188, 0.48)',
      rimStroke: 'rgba(152, 46, 88, 0.74)',
      rippleColor: '246, 138, 178',
      dotColor: '#fff7c2',
      dotHalo: 'rgba(102, 22, 54, 0.62)',
      numColor: '#ffffff',
      numShadow: 'rgba(98, 20, 52, 0.84)'
    },
    blue_crystal: {
      id: 'blue_crystal',
      name: '浅蓝水晶',
      subtitle: '海蓝宝晶',
      isCrystal: true,
      coreLight: 'rgba(168, 226, 255, 0.75)',
      midBody: 'rgba(68, 158, 224, 0.81)',
      deepRim: 'rgba(22, 92, 160, 0.91)',
      edgeRing: 'rgba(14, 62, 118, 0.95)',
      innerCaustic: 'rgba(208, 246, 255, 0.88)',
      veinColor: 'rgba(232, 250, 255, 0.30)',
      causticShadow: 'rgba(92, 198, 255, 0.46)',
      rimStroke: 'rgba(18, 72, 132, 0.74)',
      rippleColor: '92, 188, 246',
      dotColor: '#ff4d3a',
      dotHalo: 'rgba(255, 252, 242, 0.72)',
      numColor: '#ffffff',
      numShadow: 'rgba(12, 52, 98, 0.85)'
    },
    amber_crystal: {
      id: 'amber_crystal',
      name: '金珀水晶',
      subtitle: '蜜糖黄晶',
      isCrystal: true,
      coreLight: 'rgba(255, 212, 118, 0.76)',
      midBody: 'rgba(218, 132, 22, 0.83)',
      deepRim: 'rgba(142, 66, 6, 0.92)',
      edgeRing: 'rgba(98, 42, 4, 0.96)',
      innerCaustic: 'rgba(255, 242, 172, 0.90)',
      veinColor: 'rgba(255, 246, 204, 0.30)',
      causticShadow: 'rgba(255, 190, 56, 0.48)',
      rimStroke: 'rgba(112, 48, 4, 0.76)',
      rippleColor: '245, 176, 56',
      dotColor: '#c9281d',
      dotHalo: 'rgba(255, 250, 230, 0.78)',
      numColor: '#fffdf6',
      numShadow: 'rgba(86, 36, 4, 0.88)'
    },
    white_crystal: {
      id: 'white_crystal',
      name: '白色水晶',
      subtitle: '冰透白晶',
      isCrystal: true,
      coreLight: 'rgba(255, 255, 255, 0.82)',
      midBody: 'rgba(236, 244, 252, 0.74)',
      deepRim: 'rgba(192, 208, 224, 0.88)',
      edgeRing: 'rgba(148, 168, 188, 0.94)',
      innerCaustic: 'rgba(255, 255, 255, 0.95)',
      veinColor: 'rgba(255, 255, 255, 0.44)',
      causticShadow: 'rgba(255, 252, 238, 0.60)',
      rimStroke: 'rgba(128, 148, 168, 0.66)',
      rippleColor: '255, 252, 244',
      dotColor: '#d13b2c',
      dotHalo: 'rgba(60, 20, 14, 0.18)',
      numColor: '#241a12',
      numShadow: 'rgba(255, 255, 255, 0.75)'
    },
    moon_crystal: {
      id: 'moon_crystal',
      name: '月光白晶',
      subtitle: '冰蓝月晕',
      isCrystal: true,
      coreLight: 'rgba(248, 253, 255, 0.83)',
      midBody: 'rgba(216, 236, 252, 0.76)',
      deepRim: 'rgba(162, 196, 228, 0.89)',
      edgeRing: 'rgba(122, 160, 198, 0.94)',
      innerCaustic: 'rgba(232, 250, 255, 0.95)',
      veinColor: 'rgba(255, 255, 255, 0.42)',
      causticShadow: 'rgba(214, 242, 255, 0.56)',
      rimStroke: 'rgba(112, 150, 188, 0.68)',
      rippleColor: '226, 244, 255',
      dotColor: '#d13b2c',
      dotHalo: 'rgba(60, 20, 14, 0.18)',
      numColor: '#1b2836',
      numShadow: 'rgba(255, 255, 255, 0.78)'
    },
    rose_white_crystal: {
      id: 'rose_white_crystal',
      name: '芙蓉白晶',
      subtitle: '冰透粉白',
      isCrystal: true,
      coreLight: 'rgba(255, 248, 250, 0.83)',
      midBody: 'rgba(248, 224, 232, 0.77)',
      deepRim: 'rgba(216, 174, 190, 0.89)',
      edgeRing: 'rgba(182, 134, 152, 0.94)',
      innerCaustic: 'rgba(255, 242, 246, 0.95)',
      veinColor: 'rgba(255, 255, 255, 0.42)',
      causticShadow: 'rgba(255, 228, 236, 0.56)',
      rimStroke: 'rgba(168, 120, 138, 0.66)',
      rippleColor: '255, 234, 240',
      dotColor: '#c62f22',
      dotHalo: 'rgba(60, 20, 14, 0.18)',
      numColor: '#361a22',
      numShadow: 'rgba(255, 255, 255, 0.78)'
    },
    obsidian_crystal: {
      id: 'obsidian_crystal',
      name: '冰曜墨晶',
      subtitle: '茶曜黑晶',
      isCrystal: true,
      coreLight: 'rgba(108, 116, 124, 0.80)',
      midBody: 'rgba(42, 48, 54, 0.87)',
      deepRim: 'rgba(14, 18, 22, 0.95)',
      edgeRing: 'rgba(6, 8, 10, 0.98)',
      innerCaustic: 'rgba(186, 204, 216, 0.62)',
      veinColor: 'rgba(215, 228, 238, 0.20)',
      causticShadow: 'rgba(148, 168, 184, 0.28)',
      rimStroke: 'rgba(12, 16, 20, 0.84)',
      rippleColor: '60, 68, 76',
      dotColor: '#e24434',
      dotHalo: 'rgba(255, 240, 224, 0.36)',
      numColor: '#f6efe2',
      numShadow: 'rgba(0, 0, 0, 0.85)'
    },
    galaxy_crystal: {
      id: 'galaxy_crystal',
      name: '星河紫曜',
      subtitle: '六品限定',
      requiredXp: 150,
      unlockHint: '晋升至「六品」段位解锁（150积分）',
      isCrystal: true,
      hasStarDust: true,
      coreLight: 'rgba(136, 112, 246, 0.82)',
      midBody: 'rgba(66, 44, 168, 0.88)',
      deepRim: 'rgba(24, 16, 84, 0.95)',
      edgeRing: 'rgba(12, 8, 48, 0.98)',
      innerCaustic: 'rgba(196, 172, 255, 0.86)',
      veinColor: 'rgba(255, 232, 162, 0.35)',
      causticShadow: 'rgba(138, 104, 255, 0.48)',
      rimStroke: 'rgba(196, 162, 92, 0.78)',
      rippleColor: '142, 112, 255',
      dotColor: '#ffe885',
      dotHalo: 'rgba(24, 12, 68, 0.72)',
      numColor: '#fff6d6',
      numShadow: 'rgba(14, 6, 48, 0.92)'
    },
    imperial_jade: {
      id: 'imperial_jade',
      name: '帝王翡翠',
      subtitle: '三品限定',
      requiredXp: 500,
      unlockHint: '晋升至「三品」段位解锁（500积分）',
      isCrystal: true,
      hasStarDust: true,
      coreLight: 'rgba(86, 238, 162, 0.82)',
      midBody: 'rgba(16, 158, 92, 0.88)',
      deepRim: 'rgba(4, 88, 48, 0.95)',
      edgeRing: 'rgba(2, 54, 28, 0.98)',
      innerCaustic: 'rgba(182, 255, 212, 0.92)',
      veinColor: 'rgba(255, 232, 148, 0.38)',
      causticShadow: 'rgba(46, 235, 138, 0.52)',
      rimStroke: 'rgba(218, 184, 102, 0.80)',
      rippleColor: '52, 224, 138',
      dotColor: '#ffe885',
      dotHalo: 'rgba(4, 52, 28, 0.72)',
      numColor: '#fff9e2',
      numShadow: 'rgba(2, 46, 24, 0.92)'
    },
    classic_black: {
      id: 'classic_black',
      classicSide: 'black',
      name: '传统黑云子',
      subtitle: '乌黑透碧',
      isCrystal: false,
      rippleColor: '38, 24, 12',
      dotColor: '#d13b2c',
      dotHalo: 'rgba(255, 235, 215, 0.24)',
      numColor: 'rgba(244, 236, 222, 0.92)',
      numShadow: 'rgba(0, 0, 0, 0.6)'
    },
    classic_white: {
      id: 'classic_white',
      classicSide: 'white',
      name: '传统白云子',
      subtitle: '羊脂白玉',
      isCrystal: false,
      rippleColor: '255, 248, 232',
      dotColor: '#d13b2c',
      dotHalo: 'rgba(60, 20, 14, 0.16)',
      numColor: 'rgba(38, 26, 16, 0.88)',
      numShadow: 'rgba(255, 255, 255, 0.5)'
    }
  };

  const UNIVERSAL_STYLE_ORDER = [
    'green_crystal',
    'purple_crystal',
    'red_crystal',
    'sakura_pink_crystal',
    'blue_crystal',
    'amber_crystal',
    'white_crystal',
    'moon_crystal',
    'rose_white_crystal',
    'obsidian_crystal',
    'classic_black',
    'classic_white',
    'galaxy_crystal',
    'imperial_jade'
  ];

  const STYLE_PRESET_PAIRS = [
    { name: '翠晶映雪', black: 'green_crystal', white: 'white_crystal', board: 'kaya_wood' },
    { name: '紫檀凝冰', black: 'purple_crystal', white: 'white_crystal', board: 'zitan_ebony' },
    { name: '樱紫梦幻', black: 'purple_crystal', white: 'sakura_pink_crystal', board: 'zitan_ebony' },
    { name: '红翡青玉', black: 'red_crystal', white: 'white_crystal', board: 'celadon_jade' },
    { name: '碧海月光', black: 'blue_crystal', white: 'moon_crystal', board: 'xuan_ink' },
    { name: '经典云子', black: 'classic_black', white: 'classic_white', board: 'kaya_wood' }
  ];

  function paintStoneToContext(ctx, cx, cy, r, dpr, styleCfg, variantIdx) {
    const angleJitter = ((variantIdx || 0) - 1.5) * 0.035;

    if (!styleCfg.isCrystal) {
      if (styleCfg.classicSide === 'white') {
        _paintClassicWhiteYunzi(ctx, cx, cy, r, dpr, angleJitter);
      } else {
        _paintClassicBlackYunzi(ctx, cx, cy, r, dpr, angleJitter);
      }
      return;
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // 1. 半透明晶石球体折射基底
    const bodyGrad = ctx.createRadialGradient(
      cx - r * (0.28 + angleJitter),
      cy - r * (0.30 - angleJitter),
      r * 0.04,
      cx,
      cy,
      r * 1.02
    );
    bodyGrad.addColorStop(0, styleCfg.coreLight);
    bodyGrad.addColorStop(0.46, styleCfg.midBody);
    bodyGrad.addColorStop(0.84, styleCfg.deepRim);
    bodyGrad.addColorStop(1, styleCfg.edgeRing);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // 2. 右下内部月牙焦散聚光弧
    ctx.save();
    ctx.translate(cx + r * (0.27 - angleJitter * 0.4), cy + r * (0.29 + angleJitter * 0.4));
    ctx.rotate(-Math.PI / 4 + angleJitter);
    ctx.scale(1.18, 0.78);
    const causticGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.62);
    causticGrad.addColorStop(0, styleCfg.innerCaustic);
    causticGrad.addColorStop(0.52, styleCfg.coreLight);
    causticGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = causticGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. 天然微冰裂纹理
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((variantIdx || 0) * 1.15 + 0.4);
    ctx.strokeStyle = styleCfg.veinColor;
    ctx.lineWidth = Math.max(0.7, 0.85 * dpr);
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.12);
    ctx.quadraticCurveTo(-r * 0.05, r * 0.08, r * 0.36, -r * 0.22);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-r * 0.16, r * 0.38);
    ctx.quadraticCurveTo(r * 0.12, r * 0.10, r * 0.44, r * 0.18);
    ctx.stroke();

    // 段位限定晶石内部星芒金砂点缀
    if (styleCfg.hasStarDust) {
      const dustCoords = [[-0.22, 0.15], [0.18, -0.14], [0.05, 0.28], [-0.12, -0.25], [0.28, 0.12]];
      ctx.fillStyle = 'rgba(255, 232, 148, 0.78)';
      dustCoords.forEach(([dx, dy], di) => {
        ctx.beginPath();
        ctx.arc(dx * r, dy * r, (di % 2 === 0 ? 1.2 : 0.85) * dpr, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();

    // 4. 底缘菲涅尔内反射细亮弧
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.88, Math.PI * 0.06, Math.PI * 0.44);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = Math.max(1, 1.35 * dpr);
    ctx.lineCap = 'round';
    ctx.stroke();

    // 5. 左上高折射率弧面玻璃窗式主高光 + 星点钻芒
    ctx.save();
    ctx.translate(cx - r * (0.34 + angleJitter * 0.3), cy - r * (0.34 - angleJitter * 0.3));
    ctx.rotate(-Math.PI / 4 + angleJitter * 0.5);
    ctx.scale(1.24, 0.62);
    const glassSpec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.36);
    glassSpec.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    glassSpec.addColorStop(0.54, 'rgba(255, 255, 255, 0.58)');
    glassSpec.addColorStop(0.86, 'rgba(255, 255, 255, 0.12)');
    glassSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glassSpec;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const glintX = cx - r * 0.44;
    const glintY = cy - r * 0.42;
    const glintGrad = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, r * 0.13);
    glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    glintGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.45)');
    glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glintGrad;
    ctx.beginPath();
    ctx.arc(glintX, glintY, r * 0.13, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    const rimGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    rimGrad.addColorStop(0.45, styleCfg.rimStroke);
    rimGrad.addColorStop(1, styleCfg.rimStroke);

    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.45 * dpr, 0, Math.PI * 2);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(0.9, 1.05 * dpr);
    ctx.stroke();
  }

  function _paintClassicBlackYunzi(bctx, cx, cy, r, dpr, angleJitter) {
    bctx.save();
    bctx.beginPath();
    bctx.arc(cx, cy, r, 0, Math.PI * 2);
    bctx.clip();

    const bGrad = bctx.createRadialGradient(
      cx - r * (0.32 + angleJitter),
      cy - r * (0.34 - angleJitter),
      r * 0.06,
      cx,
      cy,
      r * 1.04
    );
    bGrad.addColorStop(0, '#3e4745');
    bGrad.addColorStop(0.26, '#1c2221');
    bGrad.addColorStop(0.68, '#0c1010');
    bGrad.addColorStop(0.89, '#080c0b');
    bGrad.addColorStop(1, '#153a2e');
    bctx.fillStyle = bGrad;
    bctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    const jadeRim = bctx.createRadialGradient(
      cx + r * 0.28, cy + r * 0.30, r * 0.3,
      cx + r * 0.12, cy + r * 0.15, r * 0.98
    );
    jadeRim.addColorStop(0, 'rgba(28, 118, 86, 0)');
    jadeRim.addColorStop(0.72, 'rgba(28, 118, 86, 0.10)');
    jadeRim.addColorStop(0.94, 'rgba(40, 146, 106, 0.32)');
    jadeRim.addColorStop(1, 'rgba(22, 92, 66, 0.15)');
    bctx.fillStyle = jadeRim;
    bctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    bctx.save();
    bctx.translate(cx - r * (0.33 + angleJitter * 0.5), cy - r * 0.33);
    bctx.rotate(-Math.PI / 4 + angleJitter);
    const specGrad = bctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42);
    specGrad.addColorStop(0, 'rgba(255, 250, 240, 0.36)');
    specGrad.addColorStop(0.45, 'rgba(230, 238, 235, 0.14)');
    specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    bctx.scale(1.15, 0.72);
    bctx.fillStyle = specGrad;
    bctx.beginPath();
    bctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();

    bctx.restore();

    bctx.beginPath();
    bctx.arc(cx, cy, r - 0.4 * dpr, 0, Math.PI * 2);
    bctx.strokeStyle = 'rgba(10, 16, 15, 0.65)';
    bctx.lineWidth = 0.8 * dpr;
    bctx.stroke();
  }

  function _paintClassicWhiteYunzi(wctx, cx, cy, r, dpr, angleJitter) {
    wctx.save();
    wctx.beginPath();
    wctx.arc(cx, cy, r, 0, Math.PI * 2);
    wctx.clip();

    const wGrad = wctx.createRadialGradient(
      cx - r * (0.30 - angleJitter),
      cy - r * (0.32 + angleJitter),
      r * 0.05,
      cx + r * 0.06,
      cy + r * 0.08,
      r * 1.05
    );
    wGrad.addColorStop(0, '#ffffff');
    wGrad.addColorStop(0.32, '#fbf7ee');
    wGrad.addColorStop(0.68, '#ebe2d0');
    wGrad.addColorStop(0.90, '#d5c9b2');
    wGrad.addColorStop(1, '#bfb197');
    wctx.fillStyle = wGrad;
    wctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    const warmBounce = wctx.createRadialGradient(
      cx + r * 0.35, cy + r * 0.35, r * 0.1,
      cx + r * 0.2, cy + r * 0.2, r * 0.95
    );
    warmBounce.addColorStop(0, 'rgba(225, 182, 118, 0.22)');
    warmBounce.addColorStop(0.7, 'rgba(210, 170, 110, 0.08)');
    warmBounce.addColorStop(1, 'rgba(210, 170, 110, 0)');
    wctx.fillStyle = warmBounce;
    wctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    wctx.save();
    wctx.translate(cx - r * 0.32, cy - r * (0.33 - angleJitter * 0.5));
    wctx.rotate(-Math.PI / 4);
    const wSpec = wctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.38);
    wSpec.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    wSpec.addColorStop(0.5, 'rgba(255, 253, 248, 0.32)');
    wSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    wctx.scale(1.18, 0.74);
    wctx.fillStyle = wSpec;
    wctx.beginPath();
    wctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    wctx.fill();
    wctx.restore();

    wctx.restore();

    wctx.beginPath();
    wctx.arc(cx, cy, r - 0.4 * dpr, 0, Math.PI * 2);
    wctx.strokeStyle = 'rgba(150, 132, 104, 0.42)';
    wctx.lineWidth = 0.8 * dpr;
    wctx.stroke();
  }

  const previewDataUrlCache = new Map();

  function getStonePreviewDataURL(styleId, sizeCss = 48) {
    const key = `${styleId}_${sizeCss}`;
    if (previewDataUrlCache.has(key)) return previewDataUrlCache.get(key);

    const styleCfg = STONE_STYLES[styleId] || STONE_STYLES.classic_black;
    const dpr = 2;
    const px = sizeCss * dpr;
    const c = document.createElement('canvas');
    c.width = px;
    c.height = px;
    const ctx = c.getContext('2d');
    const cx = px * 0.48;
    const cy = px * 0.47;
    const r = px * 0.41;

    const offX = r * 0.14;
    const offY = r * 0.18;
    const shGrad = ctx.createRadialGradient(
      cx + offX, cy + offY, r * 0.15,
      cx + offX, cy + offY, r * 1.18
    );
    shGrad.addColorStop(0, 'rgba(18, 10, 4, 0.48)');
    shGrad.addColorStop(0.7, 'rgba(18, 10, 4, 0.22)');
    shGrad.addColorStop(1, 'rgba(18, 10, 4, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(cx + offX, cy + offY, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    if (styleCfg.isCrystal && styleCfg.causticShadow) {
      const caust = ctx.createRadialGradient(
        cx + offX * 1.35, cy + offY * 1.35, 0,
        cx + offX * 1.35, cy + offY * 1.35, r * 0.65
      );
      caust.addColorStop(0, styleCfg.causticShadow);
      caust.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caust;
      ctx.beginPath();
      ctx.arc(cx + offX * 1.35, cy + offY * 1.35, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    paintStoneToContext(ctx, cx, cy, r, dpr, styleCfg, 1);
    const url = c.toDataURL('image/png');
    previewDataUrlCache.set(key, url);
    return url;
  }

  class BoardRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: true });

      this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.cssSize = 0;
      this.pixelSize = 0;

      this.frameWidth = 0;
      this.margin = 0;
      this.cellSize = 0;
      this.stoneRadius = 0;

      this.boardCache = document.createElement('canvas');
      this.blackSprites = [];
      this.whiteSprites = [];

      this.boardThemeId = 'kaya_wood';
      this.blackStyleId = 'green_crystal';
      this.whiteStyleId = 'white_crystal';

      this.showCoordinates = true;
      this.showMoveNumbers = false;
      this.showMagnifier = true;
      this.board = new Int8Array(BOARD_SIZE * BOARD_SIZE);
      this.moves = [];
      this.lastMove = null;
      this.hoverCell = null;
      this.loupePoint = null; // {x, y, cell, color} 指尖悬浮放大镜锚点
      this.hintMove = null;
      this.winCells = null;
      this.winStartTime = 0;
      this.forbiddenCells = [];
      this.threatWarnings = []; // [{r, c, level, label}] 杀棋预警点

      this.dropAnims = new Map();
      this.ripples = [];
      this.particles = [];
      this.rafId = null;
      this.needsRedraw = true;

      this._loop = this._loop.bind(this);
      this.startLoop();
    }

    getBoardTheme() {
      return BOARD_THEMES[this.boardThemeId] || BOARD_THEMES.kaya_wood;
    }

    setBoardTheme(themeId) {
      if (BOARD_THEMES[themeId] && themeId !== this.boardThemeId) {
        this.boardThemeId = themeId;
        if (this.cssSize > 0) {
          this._buildBoardCache();
          this.requestDraw();
        }
      }
    }

    getBlackStyle() {
      return STONE_STYLES[this.blackStyleId] || STONE_STYLES.green_crystal;
    }

    getWhiteStyle() {
      return STONE_STYLES[this.whiteStyleId] || STONE_STYLES.white_crystal;
    }

    getStyleForColor(color) {
      return color === BLACK ? this.getBlackStyle() : this.getWhiteStyle();
    }

    setStoneStyles(blackStyleId, whiteStyleId) {
      let changed = false;
      if (blackStyleId && STONE_STYLES[blackStyleId] && blackStyleId !== this.blackStyleId) {
        this.blackStyleId = blackStyleId;
        changed = true;
      }
      if (whiteStyleId && STONE_STYLES[whiteStyleId] && whiteStyleId !== this.whiteStyleId) {
        this.whiteStyleId = whiteStyleId;
        changed = true;
      }
      if (changed && this.cssSize > 0) {
        this._buildStoneSprites();
        this.requestDraw();
      }
    }

    startLoop() {
      if (!this.rafId) {
        this.rafId = requestAnimationFrame(this._loop);
      }
    }

    resize(cssSize) {
      const size = Math.max(240, Math.floor(cssSize));
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (size === this.cssSize && dpr === this.dpr) return;

      this.cssSize = size;
      this.dpr = dpr;
      this.pixelSize = Math.round(size * dpr);

      this.canvas.width = this.pixelSize;
      this.canvas.height = this.pixelSize;
      this.canvas.style.width = size + 'px';
      this.canvas.style.height = size + 'px';

      this.frameWidth = Math.max(10, Math.round(size * 0.028));
      this.margin = Math.round(size * 0.072);
      this.cellSize = (size - this.margin * 2) / (BOARD_SIZE - 1);
      this.stoneRadius = this.cellSize * 0.458;

      this._buildBoardCache();
      this._buildStoneSprites();
      this.requestDraw();
    }

    setOptions(opts) {
      let rebuildBoard = false;
      if (typeof opts.showCoordinates === 'boolean' && opts.showCoordinates !== this.showCoordinates) {
        this.showCoordinates = opts.showCoordinates;
        rebuildBoard = true;
      }
      if (typeof opts.showMoveNumbers === 'boolean') {
        this.showMoveNumbers = opts.showMoveNumbers;
      }
      if (typeof opts.showMagnifier === 'boolean') {
        this.showMagnifier = opts.showMagnifier;
      }
      if (rebuildBoard && this.cssSize > 0) {
        this._buildBoardCache();
      }
      this.requestDraw();
    }

    syncState(state) {
      this.board = state.board;
      this.moves = state.moves || [];
      this.lastMove = state.lastMove || null;
      this.forbiddenCells = state.forbiddenCells || [];
      this.threatWarnings = state.threatWarnings || [];

      if (state.winCells && !this.winCells) {
        this.winCells = state.winCells;
        this.winStartTime = performance.now();
        this._spawnWinParticles(state.winCells);
      } else if (!state.winCells) {
        this.winCells = null;
        this.particles = [];
      }

      if (state.hintMove !== undefined) {
        this.hintMove = state.hintMove;
      }
      this.requestDraw();
    }

    triggerStoneDrop(r, c, color) {
      const now = performance.now();
      this.dropAnims.set(`${r},${c}`, { startTime: now, duration: 175 });
      this.ripples.push({ r, c, color, startTime: now, duration: 460 });
      this.requestDraw();
    }

    setHoverCell(hover, loupePoint) {
      this.hoverCell = hover || null;
      this.loupePoint = loupePoint || null;
      this.requestDraw();
    }

    setHint(hint) {
      this.hintMove = hint;
      this.requestDraw();
    }

    requestDraw() {
      this.needsRedraw = true;
    }

    pointToCell(x, y) {
      if (this.cellSize <= 0) return null;
      const colFloat = (x - this.margin) / this.cellSize;
      const rowFloat = (y - this.margin) / this.cellSize;

      const c = Math.round(colFloat);
      const r = Math.round(rowFloat);

      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
        return null;
      }

      const cx = this.margin + c * this.cellSize;
      const cy = this.margin + r * this.cellSize;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > this.cellSize * 0.68) {
        return null;
      }
      return { r, c, x: cx, y: cy, dist };
    }

    cellToPoint(r, c) {
      return {
        x: this.margin + c * this.cellSize,
        y: this.margin + r * this.cellSize
      };
    }

    /**
     * 程序化渲染四款国风棋盘案几（金丝榧木 / 紫檀乌木 / 青玉石案 / 水墨宣纸）
     */
    _buildBoardCache() {
      const w = this.pixelSize;
      const dpr = this.dpr;
      const theme = this.getBoardTheme();

      this.boardCache.width = w;
      this.boardCache.height = w;
      const bctx = this.boardCache.getContext('2d');

      const fw = Math.round(this.frameWidth * dpr);
      const radius = Math.round(14 * dpr);

      bctx.save();
      this._roundRectPath(bctx, 0, 0, w, w, radius);
      bctx.clip();

      const frameGrad = bctx.createLinearGradient(0, 0, w, w);
      frameGrad.addColorStop(0, theme.frameStops[0]);
      frameGrad.addColorStop(0.5, theme.frameStops[1]);
      frameGrad.addColorStop(1, theme.frameStops[2]);
      bctx.fillStyle = frameGrad;
      bctx.fillRect(0, 0, w, w);

      // 四角 45° 榫卯拼接线
      bctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
      bctx.lineWidth = Math.max(1, 1.2 * dpr);
      [
        [0, 0, fw, fw],
        [w, 0, w - fw, fw],
        [0, w, fw, w - fw],
        [w, w, w - fw, w - fw]
      ].forEach(([x1, y1, x2, y2]) => {
        bctx.beginPath();
        bctx.moveTo(x1, y1);
        bctx.lineTo(x2, y2);
        bctx.stroke();
      });

      this._roundRectPath(bctx, 0.75 * dpr, 0.75 * dpr, w - 1.5 * dpr, w - 1.5 * dpr, radius);
      bctx.strokeStyle = 'rgba(235, 198, 140, 0.22)';
      bctx.lineWidth = 1.2 * dpr;
      bctx.stroke();

      const innerX = fw;
      const innerY = fw;
      const innerW = w - fw * 2;
      if (innerW > 0) {
        const surfImg = bctx.createImageData(innerW, innerW);
        const data = surfImg.data;
        const tid = theme.id;

        for (let py = 0; py < innerW; py++) {
          const ny = py / innerW;
          const yDrift = Math.sin(ny * 3.6) * 0.0045 + Math.sin(ny * 9.2) * 0.0016;

          for (let px = 0; px < innerW; px++) {
            const nx = px / innerW;
            const light = 1.045 - (nx * 0.08 + ny * 0.10);
            const microNoise = (((px * 73856093) ^ (py * 19349663)) & 255) / 255.0 - 0.5;

            let r, g, b;

            if (tid === 'zitan_ebony') {
              // 紫檀乌木：深邃紫褐牛毛纹与沉香光泽
              const u = nx + yDrift * 1.4;
              const phase = u * 48.0 + Math.sin(u * 11.0 + ny * 3.0) * 1.2;
              const ring = Math.pow(Math.sin(phase * Math.PI * 2) * 0.5 + 0.5, 3.8);
              const pore = Math.sin(u * 320.0 + ny * 42.0) * 0.5 + 0.5;
              r = (56 - ring * 14 + pore * 4.5 + microNoise * 2.5) * light;
              g = (36 - ring * 10 + pore * 2.8 + microNoise * 2.0) * light;
              b = (30 - ring * 8 + pore * 2.2 + microNoise * 1.8) * light;
            } else if (tid === 'celadon_jade') {
              // 青玉石案：温润汝窑天青玉色与云絮暗纹
              const cloud1 = Math.sin(nx * 5.2 + Math.sin(ny * 4.4) * 1.3) * 0.5 + 0.5;
              const cloud2 = Math.sin(ny * 6.8 + Math.cos(nx * 5.8) * 1.1) * 0.5 + 0.5;
              const crackle = Math.abs(Math.sin((nx * 11.0 + ny * 9.5) + Math.sin(nx * 6.0 - ny * 7.0) * 1.8));
              const iceLine = crackle < 0.022 ? 6.5 : 0;
              r = (176 + cloud1 * 12 + cloud2 * 7 + iceLine + microNoise * 2.4) * light;
              g = (198 + cloud1 * 13 + cloud2 * 8 + iceLine + microNoise * 2.6) * light;
              b = (186 + cloud1 * 11 + cloud2 * 7 + iceLine + microNoise * 2.4) * light;
            } else if (tid === 'xuan_ink') {
              // 水墨宣纸：手工宣纸帘纹纤维与远山淡墨水印
              const fiberH = Math.sin(ny * 420.0 + Math.sin(nx * 30.0) * 1.5) * 0.5 + 0.5;
              const fiberV = Math.sin(nx * 90.0 + ny * 12.0) * 0.5 + 0.5;
              // 底部淡雅水墨远山晕染
              const mtnHeight = 0.76 + Math.sin(nx * 4.8) * 0.07 + Math.sin(nx * 11.5) * 0.03;
              const inkWash = ny > mtnHeight ? Math.min(14, (ny - mtnHeight) * 58) : 0;
              r = (232 - inkWash - fiberH * 3.5 - fiberV * 2.2 + microNoise * 3.4) * light;
              g = (223 - inkWash - fiberH * 3.3 - fiberV * 2.0 + microNoise * 3.2) * light;
              b = (205 - inkWash * 0.85 - fiberH * 3.0 - fiberV * 1.8 + microNoise * 3.0) * light;
            } else {
              // 默认：金丝榧木（天地柾目）
              const u = nx + yDrift;
              const grainPhase = u * 54.0 + Math.sin(u * 13.0) * 1.35 + Math.sin(ny * 4.2 + u * 21.0) * 0.18;
              const ring = Math.sin(grainPhase * Math.PI * 2) * 0.5 + 0.5;
              const lateWood = Math.pow(ring, 4.5);
              const softBand = Math.sin(u * 17.0 + Math.sin(ny * 2.5) * 0.25) * 0.5 + 0.5;
              const fineSilk = Math.sin(u * 380.0 + ny * 18.0) * 0.5 + 0.5;

              r = (223 - lateWood * 13.5 - softBand * 4.5 + fineSilk * 4.2 + microNoise * 3.2) * light;
              g = (175 - lateWood * 13.0 - softBand * 4.2 + fineSilk * 3.4 + microNoise * 2.6) * light;
              b = (109 - lateWood * 10.5 - softBand * 3.4 + fineSilk * 2.0 + microNoise * 2.0) * light;
            }

            const p = (py * innerW + px) * 4;
            data[p] = r < 0 ? 0 : r > 255 ? 255 : r;
            data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
            data[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
            data[p + 3] = 255;
          }
        }
        bctx.putImageData(surfImg, innerX, innerY);

        bctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        bctx.lineWidth = 2.2 * dpr;
        bctx.strokeRect(innerX + dpr, innerY + dpr, innerW - 2 * dpr, innerW - 2 * dpr);

        bctx.strokeStyle = 'rgba(232, 196, 134, 0.46)';
        bctx.lineWidth = 1 * dpr;
        bctx.strokeRect(innerX, innerY, innerW, innerW);
      }

      const m = this.margin * dpr;
      const cell = this.cellSize * dpr;
      const end = m + (BOARD_SIZE - 1) * cell;

      bctx.strokeStyle = theme.bevelColor;
      bctx.lineWidth = 1.05 * dpr;
      const bevelOffset = 0.75 * dpr;
      bctx.beginPath();
      for (let i = 0; i < BOARD_SIZE; i++) {
        const pos = Math.round(m + i * cell) + bevelOffset;
        bctx.moveTo(m + bevelOffset, pos);
        bctx.lineTo(end + bevelOffset, pos);
        bctx.moveTo(pos, m + bevelOffset);
        bctx.lineTo(pos, end + bevelOffset);
      }
      bctx.stroke();

      bctx.strokeStyle = theme.gridColor;
      bctx.lineWidth = Math.max(1, 1.15 * dpr);
      bctx.beginPath();
      for (let i = 1; i < BOARD_SIZE - 1; i++) {
        const pos = Math.round(m + i * cell) + 0.5;
        bctx.moveTo(m, pos);
        bctx.lineTo(end, pos);
        bctx.moveTo(pos, m);
        bctx.lineTo(pos, end);
      }
      bctx.stroke();

      bctx.strokeStyle = theme.outerGridColor;
      bctx.lineWidth = Math.max(1.6, 2.0 * dpr);
      bctx.strokeRect(
        Math.round(m) + 0.5,
        Math.round(m) + 0.5,
        Math.round(end - m),
        Math.round(end - m)
      );

      const starR = Math.max(2.6 * dpr, cell * 0.088);
      STAR_POINTS.forEach(([sr, sc]) => {
        const sx = Math.round(m + sc * cell) + 0.5;
        const sy = Math.round(m + sr * cell) + 0.5;

        bctx.beginPath();
        bctx.arc(sx + 0.5 * dpr, sy + 0.6 * dpr, starR, 0, Math.PI * 2);
        bctx.fillStyle = theme.bevelColor;
        bctx.fill();

        bctx.beginPath();
        bctx.arc(sx, sy, starR, 0, Math.PI * 2);
        bctx.fillStyle = theme.starColor;
        bctx.fill();
      });

      if (this.showCoordinates) {
        const fontSize = Math.max(9 * dpr, Math.round(this.cellSize * 0.27 * dpr));
        bctx.font = `600 ${fontSize}px "Songti SC", "STSong", "Noto Serif CJK SC", Georgia, serif`;
        bctx.textAlign = 'center';
        bctx.textBaseline = 'middle';

        const coordGap = (m - fw) * 0.52;
        for (let i = 0; i < BOARD_SIZE; i++) {
          const x = Math.round(m + i * cell);
          const y = Math.round(m + i * cell);
          const letter = COORD_LETTERS[i];
          const num = String(BOARD_SIZE - i);

          bctx.fillStyle = theme.coordHighlight;
          bctx.fillText(letter, x + 0.5 * dpr, end + coordGap + 0.6 * dpr);
          bctx.fillText(num, m - coordGap + 0.5 * dpr, y + 0.6 * dpr);

          bctx.fillStyle = theme.coordColor;
          bctx.fillText(letter, x, end + coordGap);
          bctx.fillText(num, m - coordGap, y);
        }
      }

      bctx.restore();
    }

    _buildStoneSprites() {
      const dpr = this.dpr;
      const r = this.stoneRadius * dpr;
      const pad = Math.ceil(r * 0.45);
      const spriteSize = Math.ceil((r + pad) * 2);
      const cx = spriteSize / 2;
      const cy = spriteSize / 2;

      this.blackSprites = [];
      this.whiteSprites = [];
      this.spriteSize = spriteSize;

      const blackCfg = this.getBlackStyle();
      const whiteCfg = this.getWhiteStyle();

      for (let v = 0; v < 4; v++) {
        const bc = document.createElement('canvas');
        bc.width = spriteSize;
        bc.height = spriteSize;
        paintStoneToContext(bc.getContext('2d'), cx, cy, r, dpr, blackCfg, v);
        this.blackSprites.push(bc);

        const wc = document.createElement('canvas');
        wc.width = spriteSize;
        wc.height = spriteSize;
        paintStoneToContext(wc.getContext('2d'), cx, cy, r, dpr, whiteCfg, v);
        this.whiteSprites.push(wc);
      }
    }

    _spawnWinParticles(winCells) {
      this.particles = [];
      if (!winCells || winCells.length === 0) return;
      for (let i = 0; i < 32; i++) {
        const cell = winCells[i % winCells.length];
        const pt = this.cellToPoint(cell[0], cell[1]);
        const angle = Math.random() * Math.PI * 2;
        const speed = 10 + Math.random() * 28;
        this.particles.push({
          x: pt.x + (Math.random() - 0.5) * this.cellSize * 0.5,
          y: pt.y + (Math.random() - 0.5) * this.cellSize * 0.5,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 12,
          size: 1.6 + Math.random() * 2.8,
          alpha: 0.75 + Math.random() * 0.25,
          life: 0,
          maxLife: 1.1 + Math.random() * 1.1
        });
      }
    }

    _loop(now) {
      const hasActiveAnims =
        this.dropAnims.size > 0 ||
        this.ripples.length > 0 ||
        this.particles.length > 0 ||
        this.threatWarnings.length > 0 ||
        Boolean(this.hintMove) ||
        Boolean(this.winCells) ||
        Boolean(this.loupePoint) ||
        Boolean(this.hoverCell && this.hoverCell.confirmedPending);

      if (this.needsRedraw || hasActiveAnims) {
        this.needsRedraw = false;
        this._draw(now);
      }

      this.rafId = requestAnimationFrame(this._loop);
    }

    _draw(now) {
      if (this.cssSize <= 0) return;
      const ctx = this.ctx;
      const dpr = this.dpr;

      ctx.save();
      ctx.clearRect(0, 0, this.pixelSize, this.pixelSize);

      ctx.drawImage(this.boardCache, 0, 0);
      ctx.scale(dpr, dpr);

      if (this.forbiddenCells && this.forbiddenCells.length > 0 && !this.winCells) {
        this._drawForbiddenMarkers(ctx);
      }

      if (this.threatWarnings && this.threatWarnings.length > 0 && !this.winCells) {
        this._drawThreatWarnings(ctx, now);
      }

      if (this.hoverCell && !this.winCells) {
        this._drawHoverReticle(ctx, now);
      }

      if (this.hintMove && !this.winCells) {
        this._drawHintMarker(ctx, now);
      }

      this._drawRipples(ctx, now);
      this._drawStones(ctx, now);
      this._drawMoveIndicators(ctx, now);

      if (this.winCells && this.winCells.length >= 2) {
        this._drawWinHighlight(ctx, now);
      }

      // 9. 指尖悬浮 2 倍放大瞄准镜（位于最顶层，绝不遮挡手指视线）
      if (this.showMagnifier && this.loupePoint && !this.winCells) {
        this._drawMagnifierLoupe(ctx, now);
      }

      ctx.restore();
    }

    _drawForbiddenMarkers(ctx) {
      const s = this.cellSize * 0.17;
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 42, 30, 0.78)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const item of this.forbiddenCells) {
        const { x, y } = this.cellToPoint(item.r, item.c);
        ctx.beginPath();
        ctx.moveTo(x - s, y - s);
        ctx.lineTo(x + s, y + s);
        ctx.moveTo(x + s, y - s);
        ctx.lineTo(x - s, y + s);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, s * 1.45, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(186, 42, 30, 0.35)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(186, 42, 30, 0.78)';
        ctx.lineWidth = 2;
      }
      ctx.restore();
    }

    /**
     * 绘制新手杀棋预警（冲四急警 / 活三防守提示环）
     */
    _drawThreatWarnings(ctx, now) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0075);
      ctx.save();
      for (const w of this.threatWarnings) {
        if (this.board[w.r * BOARD_SIZE + w.c] !== EMPTY) continue;
        const { x, y } = this.cellToPoint(w.r, w.c);
        const isUrgent = w.level === 'urgent';

        const rad = this.stoneRadius * (isUrgent ? (0.72 + pulse * 0.18) : (0.68 + pulse * 0.10));
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);

        if (isUrgent) {
          ctx.fillStyle = `rgba(224, 62, 42, ${0.16 + pulse * 0.14})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(235, 74, 52, ${0.78 + pulse * 0.22})`;
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x, y, 4.0, 0, Math.PI * 2);
          ctx.fillStyle = '#eb4a34';
          ctx.fill();
        } else {
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = `rgba(232, 164, 48, ${0.65 + pulse * 0.25})`;
          ctx.lineWidth = 2.0;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    _drawHoverReticle(ctx, now) {
      const { r, c, color, confirmedPending, forbiddenReason } = this.hoverCell;
      const { x, y } = this.cellToPoint(r, c);
      const start = this.margin;
      const end = this.margin + (BOARD_SIZE - 1) * this.cellSize;
      const isDarkBoard = this.getBoardTheme().isDark;

      ctx.save();

      const defaultLine = isDarkBoard ? 'rgba(235, 198, 134, 0.34)' : 'rgba(92, 54, 20, 0.28)';
      const lineColor = forbiddenReason
        ? 'rgba(220, 58, 44, 0.48)'
        : (confirmedPending ? 'rgba(214, 72, 52, 0.52)' : defaultLine);
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(start, y);
      ctx.lineTo(end, y);
      ctx.moveTo(x, start);
      ctx.lineTo(x, end);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!forbiddenReason) {
        const spriteList = color === BLACK ? this.blackSprites : this.whiteSprites;
        const sprite = spriteList[(r * BOARD_SIZE + c) % spriteList.length];
        if (sprite) {
          const drawSize = this.spriteSize / this.dpr;
          ctx.globalAlpha = confirmedPending ? 0.78 : 0.60;
          ctx.drawImage(sprite, x - drawSize / 2, y - drawSize / 2, drawSize, drawSize);
          ctx.globalAlpha = 1;
        }
      }

      const pulse = confirmedPending ? (1 + Math.sin(now * 0.009) * 0.08) : 1;
      const box = this.stoneRadius * 1.12 * pulse;
      const arm = box * 0.42;

      ctx.strokeStyle = forbiddenReason
        ? '#e04234'
        : (confirmedPending ? '#d44634' : (isDarkBoard ? 'rgba(236, 202, 140, 0.88)' : 'rgba(64, 38, 16, 0.82)'));
      ctx.lineWidth = confirmedPending ? 2.4 : 1.8;
      ctx.lineCap = 'round';

      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(x + sx * box, y + sy * (box - arm));
        ctx.lineTo(x + sx * box, y + sy * box);
        ctx.lineTo(x + sx * (box - arm), y + sy * box);
        ctx.stroke();
      });

      if (confirmedPending || forbiddenReason) {
        const text = forbiddenReason ? `禁手 · ${forbiddenReason}` : '再点落子';
        const labelY = r <= 1 ? y + this.cellSize * 0.92 : y - this.cellSize * 0.88;
        this._drawFloatingTag(ctx, x, labelY, text, forbiddenReason ? '#9e261b' : '#2a1c12');
      }

      ctx.restore();
    }

    /**
     * 绘制指尖悬浮古铜镶金 2 倍放大瞄准镜
     */
    _drawMagnifierLoupe(ctx) {
      const lp = this.loupePoint;
      if (!lp) return;

      const zoom = 1.95;
      const lensR = Math.max(56, Math.min(74, this.cellSize * 1.72));
      const focusX = lp.cell ? lp.cell.x : lp.x;
      const focusY = lp.cell ? lp.cell.y : lp.y;

      // 默认悬浮在手指正上方；靠近棋盘上沿时自动翻转至下方
      let loupeX = focusX;
      let loupeY = focusY - lensR - this.cellSize * 1.25;
      if (loupeY - lensR < 8) {
        loupeY = focusY + lensR + this.cellSize * 1.25;
      }
      loupeX = Math.max(lensR + 10, Math.min(this.cssSize - lensR - 10, loupeX));

      ctx.save();

      // 镜框外投影
      ctx.beginPath();
      ctx.arc(loupeX, loupeY + 4, lensR + 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.shadowBlur = 0;

      // 圆形镜片裁剪区
      ctx.save();
      ctx.beginPath();
      ctx.arc(loupeX, loupeY, lensR, 0, Math.PI * 2);
      ctx.clip();

      // 背景填充防边缘透空
      ctx.fillStyle = '#1b130d';
      ctx.fillRect(loupeX - lensR, loupeY - lensR, lensR * 2, lensR * 2);

      // 变换至以 focus 点为中心的 2 倍放大坐标系
      ctx.translate(loupeX, loupeY);
      ctx.scale(zoom, zoom);
      ctx.translate(-focusX, -focusY);

      // 绘制棋盘底图与附近已落棋子
      ctx.drawImage(this.boardCache, 0, 0, this.cssSize, this.cssSize);

      const baseDrawSize = this.spriteSize / this.dpr;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const cellVal = this.board[r * BOARD_SIZE + c];
          if (cellVal === EMPTY) continue;
          const pt = this.cellToPoint(r, c);
          if (Math.abs(pt.x - focusX) > lensR || Math.abs(pt.y - focusY) > lensR) continue;
          const sprites = cellVal === BLACK ? this.blackSprites : this.whiteSprites;
          const sp = sprites[(r * BOARD_SIZE + c) % sprites.length];
          ctx.drawImage(sp, pt.x - baseDrawSize / 2, pt.y - baseDrawSize / 2, baseDrawSize, baseDrawSize);
        }
      }

      // 绘制放大镜内的瞄准预览子与精准十字星
      if (lp.cell && this.board[lp.cell.r * BOARD_SIZE + lp.cell.c] === EMPTY) {
        const { r, c, x, y } = lp.cell;
        const sprites = lp.color === BLACK ? this.blackSprites : this.whiteSprites;
        const sp = sprites[(r * BOARD_SIZE + c) % sprites.length];
        if (sp && !lp.forbiddenReason) {
          ctx.globalAlpha = 0.68;
          ctx.drawImage(sp, x - baseDrawSize / 2, y - baseDrawSize / 2, baseDrawSize, baseDrawSize);
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = lp.forbiddenReason ? '#e03e2d' : '#d13b2c';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x - this.stoneRadius * 0.65, y);
        ctx.lineTo(x + this.stoneRadius * 0.65, y);
        ctx.moveTo(x, y - this.stoneRadius * 0.65);
        ctx.lineTo(x, y + this.stoneRadius * 0.65);
        ctx.stroke();
      }

      ctx.restore();

      // 玻璃镜面微反光弧与古铜鎏金双层镜圈
      const glassSheen = ctx.createLinearGradient(loupeX - lensR, loupeY - lensR, loupeX + lensR, loupeY + lensR);
      glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      glassSheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.02)');
      glassSheen.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
      ctx.beginPath();
      ctx.arc(loupeX, loupeY, lensR, 0, Math.PI * 2);
      ctx.fillStyle = glassSheen;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(loupeX, loupeY, lensR, 0, Math.PI * 2);
      ctx.strokeStyle = '#3a2414';
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(loupeX, loupeY, lensR - 1, 0, Math.PI * 2);
      ctx.strokeStyle = '#e5c17e';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 底部坐标铭牌 (如 H8)
      if (lp.cell) {
        const coordLabel = lp.forbiddenReason
          ? `${lp.forbiddenReason}`
          : `${COORD_LETTERS[lp.cell.c]}${BOARD_SIZE - lp.cell.r}`;
        this._drawFloatingTag(
          ctx,
          loupeX,
          loupeY + lensR - 2,
          coordLabel,
          lp.forbiddenReason ? '#9e261b' : '#261910'
        );
      }

      ctx.restore();
    }

    _drawHintMarker(ctx, now) {
      const { r, c, label } = this.hintMove;
      if (this.board[r * BOARD_SIZE + c] !== EMPTY) return;
      const { x, y } = this.cellToPoint(r, c);
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

      ctx.save();
      const rad = this.stoneRadius * (0.78 + pulse * 0.16);
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(202, 58, 40, ${0.14 + pulse * 0.10})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(184, 53, 39, ${0.72 + pulse * 0.25})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#b83527';
      ctx.fill();

      if (label) {
        const labelY = r <= 1 ? y + this.cellSize * 0.88 : y - this.cellSize * 0.84;
        this._drawFloatingTag(ctx, x, labelY, label, '#8c291e');
      }
      ctx.restore();
    }

    _drawFloatingTag(ctx, x, y, text, bgColor) {
      ctx.save();
      ctx.font = '600 12px "PingFang SC", "Songti SC", sans-serif';
      const padX = 9;
      const h = 23;
      const textW = ctx.measureText(text).width;
      const w = textW + padX * 2;
      const clampedX = Math.max(w / 2 + 8, Math.min(this.cssSize - w / 2 - 8, x));

      this._roundRectPath(ctx, clampedX - w / 2, y - h / 2, w, h, 11.5);
      ctx.fillStyle = bgColor || '#2a1c12';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(240, 212, 162, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f8f0e0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, clampedX, y + 0.5);
      ctx.restore();
    }

    _drawRipples(ctx, now) {
      if (this.ripples.length === 0) return;
      const active = [];
      ctx.save();
      for (const rip of this.ripples) {
        const t = (now - rip.startTime) / rip.duration;
        if (t >= 1) continue;
        active.push(rip);
        const ease = 1 - Math.pow(1 - t, 3);
        const { x, y } = this.cellToPoint(rip.r, rip.c);
        const radius = this.stoneRadius * (0.85 + ease * 0.88);
        const alpha = (1 - t) * 0.55;
        const styleCfg = this.getStyleForColor(rip.color);

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${styleCfg.rippleColor}, ${alpha})`;
        ctx.lineWidth = 2.1 * (1 - t * 0.55);
        ctx.stroke();
      }
      ctx.restore();
      this.ripples = active;
    }

    _drawStones(ctx, now) {
      if (this.blackSprites.length === 0) return;
      const baseDrawSize = this.spriteSize / this.dpr;
      const sr = this.stoneRadius;
      const blackCfg = this.getBlackStyle();
      const whiteCfg = this.getWhiteStyle();
      const isDarkBoard = this.getBoardTheme().isDark;

      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const cell = this.board[r * BOARD_SIZE + c];
          if (cell === EMPTY) continue;

          const styleCfg = cell === BLACK ? blackCfg : whiteCfg;
          const { x, y } = this.cellToPoint(r, c);
          const anim = this.dropAnims.get(`${r},${c}`);
          let lift = 0;
          if (anim) {
            const t = Math.min(1, (now - anim.startTime) / anim.duration);
            if (t >= 1) {
              this.dropAnims.delete(`${r},${c}`);
            } else {
              lift = Math.pow(1 - t, 3);
            }
          }

          const offX = sr * (0.14 + lift * 0.16);
          const offY = sr * (0.19 + lift * 0.22);
          const shR = sr * (1.04 + lift * 0.12);
          const shadowBaseAlpha = isDarkBoard ? 0.58 : 0.36;

          if (styleCfg.isCrystal) {
            const shGrad = ctx.createRadialGradient(
              x + offX, y + offY, sr * 0.12,
              x + offX, y + offY, shR * 1.24
            );
            shGrad.addColorStop(0, `rgba(12, 6, 2, ${shadowBaseAlpha * 0.65 - lift * 0.08})`);
            shGrad.addColorStop(0.58, `rgba(14, 7, 2, ${shadowBaseAlpha - lift * 0.12})`);
            shGrad.addColorStop(0.84, `rgba(18, 9, 3, ${shadowBaseAlpha * 0.5 - lift * 0.06})`);
            shGrad.addColorStop(1, 'rgba(18, 9, 3, 0)');

            ctx.fillStyle = shGrad;
            ctx.beginPath();
            ctx.arc(x + offX, y + offY, shR * 1.24, 0, Math.PI * 2);
            ctx.fill();

            if (styleCfg.causticShadow) {
              const cxSpot = x + offX * 1.42;
              const cySpot = y + offY * 1.42;
              const caustGrad = ctx.createRadialGradient(
                cxSpot, cySpot, 0,
                cxSpot, cySpot, sr * 0.64
              );
              caustGrad.addColorStop(0, styleCfg.causticShadow);
              caustGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
              ctx.fillStyle = caustGrad;
              ctx.beginPath();
              ctx.arc(cxSpot, cySpot, sr * 0.64, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            const shGrad = ctx.createRadialGradient(
              x + offX, y + offY, sr * 0.25,
              x + offX, y + offY, shR * 1.22
            );
            shGrad.addColorStop(0, `rgba(16, 8, 2, ${(isDarkBoard ? 0.64 : 0.42) - lift * 0.14})`);
            shGrad.addColorStop(0.68, `rgba(20, 10, 3, ${0.24 - lift * 0.08})`);
            shGrad.addColorStop(1, 'rgba(20, 10, 3, 0)');

            ctx.fillStyle = shGrad;
            ctx.beginPath();
            ctx.arc(x + offX, y + offY, shR * 1.22, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const cell = this.board[r * BOARD_SIZE + c];
          if (cell === EMPTY) continue;

          const { x, y } = this.cellToPoint(r, c);
          const anim = this.dropAnims.get(`${r},${c}`);
          let scale = 1;
          let liftOffset = 0;
          if (anim) {
            const t = Math.min(1, (now - anim.startTime) / anim.duration);
            const ease = 1 - Math.pow(1 - t, 3);
            scale = 1.16 - 0.16 * ease;
            liftOffset = (1 - ease) * sr * 0.18;
          }

          const sprites = cell === BLACK ? this.blackSprites : this.whiteSprites;
          const sprite = sprites[(r * BOARD_SIZE + c) % sprites.length];
          const sz = baseDrawSize * scale;

          ctx.drawImage(
            sprite,
            x - sz / 2 - liftOffset * 0.5,
            y - sz / 2 - liftOffset,
            sz,
            sz
          );
        }
      }
    }

    _drawMoveIndicators(ctx) {
      if (this.moves.length === 0) return;

      if (this.showMoveNumbers) {
        ctx.save();
        const fontSize = Math.max(10, Math.round(this.stoneRadius * 0.78));
        ctx.font = `700 ${fontSize}px "PingFang SC", "Helvetica Neue", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < this.moves.length; i++) {
          const mv = this.moves[i];
          if (this.board[mv.r * BOARD_SIZE + mv.c] !== mv.color) continue;
          const { x, y } = this.cellToPoint(mv.r, mv.c);
          const styleCfg = this.getStyleForColor(mv.color);
          const isLast = this.lastMove && this.lastMove.r === mv.r && this.lastMove.c === mv.c;

          ctx.shadowColor = styleCfg.numShadow || 'transparent';
          ctx.shadowBlur = 3;
          ctx.fillStyle = isLast ? styleCfg.dotColor : styleCfg.numColor;
          ctx.fillText(String(i + 1), x, y + 0.5);
        }
        ctx.restore();
      } else if (this.lastMove) {
        const { r, c } = this.lastMove;
        const cell = this.board[r * BOARD_SIZE + c];
        if (cell !== EMPTY) {
          const styleCfg = this.getStyleForColor(cell);
          const { x, y } = this.cellToPoint(r, c);
          const dotR = Math.max(3.2, this.stoneRadius * 0.21);

          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, dotR + 1.6, 0, Math.PI * 2);
          ctx.fillStyle = styleCfg.dotHalo;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(x, y, dotR, 0, Math.PI * 2);
          ctx.fillStyle = styleCfg.dotColor;
          ctx.fill();
          ctx.restore();
        }
      }
    }

    _drawWinHighlight(ctx, now) {
      const cells = this.winCells;
      const elapsed = (now - this.winStartTime) / 1000;
      const lineProgress = Math.min(1, elapsed / 0.45);
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);

      ctx.save();

      cells.forEach(([r, c], i) => {
        const appear = Math.max(0, Math.min(1, (elapsed - i * 0.06) / 0.25));
        if (appear <= 0) return;
        const { x, y } = this.cellToPoint(r, c);
        ctx.beginPath();
        ctx.arc(x, y, this.stoneRadius * (1.05 + pulse * 0.08), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(242, 194, 102, ${(0.72 + pulse * 0.25) * appear})`;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = 'rgba(242, 180, 72, 0.65)';
        ctx.shadowBlur = 10;
        ctx.stroke();
      });

      if (cells.length >= 2) {
        const first = this.cellToPoint(cells[0][0], cells[0][1]);
        const last = this.cellToPoint(cells[cells.length - 1][0], cells[cells.length - 1][1]);
        const curX = first.x + (last.x - first.x) * lineProgress;
        const curY = first.y + (last.y - first.y) * lineProgress;

        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        ctx.lineTo(curX, curY);
        ctx.strokeStyle = 'rgba(209, 59, 44, 0.88)';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(245, 195, 96, 0.8)';
        ctx.shadowBlur = 12;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        ctx.lineTo(curX, curY);
        ctx.strokeStyle = 'rgba(255, 232, 168, 0.92)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      if (this.particles.length > 0) {
        const dt = 1 / 60;
        const alive = [];
        ctx.shadowBlur = 0;
        for (const p of this.particles) {
          p.life += dt;
          if (p.life >= p.maxLife) continue;
          alive.push(p);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy -= 4 * dt;
          const fade = 1 - p.life / p.maxLife;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * fade, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(248, 214, 134, ${p.alpha * fade})`;
          ctx.fill();
        }
        this.particles = alive;
      }

      ctx.restore();
    }

    _roundRectPath(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }
  }

  BoardRenderer.BOARD_THEMES = BOARD_THEMES;
  BoardRenderer.BOARD_THEME_ORDER = BOARD_THEME_ORDER;
  BoardRenderer.STONE_STYLES = STONE_STYLES;
  BoardRenderer.UNIVERSAL_STYLE_ORDER = UNIVERSAL_STYLE_ORDER;
  BoardRenderer.STYLE_PRESET_PAIRS = STYLE_PRESET_PAIRS;
  BoardRenderer.getStonePreviewDataURL = getStonePreviewDataURL;

  global.BoardRenderer = BoardRenderer;
})(window);

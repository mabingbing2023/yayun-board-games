/**
 * 雅韵中国象棋 - Retina 高清国风棋盘与水晶/玉石/阴刻棋子渲染引擎（对标五子棋工艺升级版）
 * 支持：4 款程序化像素级案几材质（金丝榧木/紫檀乌木/青玉石案/水墨宣纸）与 45° 榫卯实木边框、
 *       13 款棋子材质（3 款立体雕刻 + 10 款半透明高折射彩晶/焦散/冰裂/星尘特效）、
 *       红黑双色独立搭配、一键雅致套装、预览缩略图生成、楚河汉界题字、将军预警、滑行动画与落子涟漪
 */
(function (global) {
  'use strict';

  const { ROWS, COLS, EMPTY, RED, BLACK, getPieceLabel } = global.XiangqiRules;

  const BOARD_THEMES = {
    kaya_wood: {
      id: 'kaya_wood',
      name: '金丝榧木',
      swatch: 'linear-gradient(135deg, #e7c68d, #c69250)',
      frameStops: ['#4a2c19', '#321c10', '#1f1109'],
      line: 'rgba(46, 26, 12, 0.88)',
      outerLine: 'rgba(36, 19, 8, 0.94)',
      bevel: 'rgba(255, 238, 198, 0.36)',
      riverText: 'rgba(64, 36, 16, 0.82)',
      riverBevel: 'rgba(255, 238, 200, 0.38)',
      coord: 'rgba(62, 36, 18, 0.82)',
      coordHighlight: 'rgba(255, 238, 205, 0.36)',
      isDark: false
    },
    zitan_ebony: {
      id: 'zitan_ebony',
      name: '紫檀乌木',
      swatch: 'linear-gradient(135deg, #4b2b20, #21120e)',
      frameStops: ['#241510', '#170d0a', '#0d0705'],
      line: 'rgba(224, 188, 128, 0.62)',
      outerLine: 'rgba(238, 204, 144, 0.84)',
      bevel: 'rgba(0, 0, 0, 0.50)',
      riverText: 'rgba(235, 202, 145, 0.80)',
      riverBevel: 'rgba(0, 0, 0, 0.55)',
      coord: 'rgba(224, 190, 134, 0.78)',
      coordHighlight: 'rgba(0, 0, 0, 0.48)',
      isDark: true
    },
    celadon_jade: {
      id: 'celadon_jade',
      name: '青玉石案',
      swatch: 'linear-gradient(135deg, #c6d8ce, #96aea2)',
      frameStops: ['#243830', '#182621', '#101a16'],
      line: 'rgba(28, 50, 42, 0.78)',
      outerLine: 'rgba(20, 38, 31, 0.90)',
      bevel: 'rgba(242, 252, 246, 0.40)',
      riverText: 'rgba(30, 54, 44, 0.82)',
      riverBevel: 'rgba(244, 254, 248, 0.42)',
      coord: 'rgba(30, 54, 45, 0.80)',
      coordHighlight: 'rgba(240, 250, 244, 0.38)',
      isDark: false
    },
    xuan_ink: {
      id: 'xuan_ink',
      name: '水墨宣纸',
      swatch: 'linear-gradient(135deg, #efe8da, #cfc3ad)',
      frameStops: ['#332d28', '#231f1b', '#171412'],
      line: 'rgba(42, 38, 34, 0.80)',
      outerLine: 'rgba(28, 25, 22, 0.92)',
      bevel: 'rgba(255, 255, 255, 0.44)',
      riverText: 'rgba(46, 40, 34, 0.82)',
      riverBevel: 'rgba(255, 255, 255, 0.48)',
      coord: 'rgba(54, 48, 42, 0.80)',
      coordHighlight: 'rgba(255, 255, 255, 0.46)',
      isDark: false
    }
  };

  const BOARD_THEME_ALIASES = {
    rosewood: 'zitan_ebony',
    celadon: 'celadon_jade'
  };

  const BOARD_THEME_ORDER = ['kaya_wood', 'zitan_ebony', 'celadon_jade', 'xuan_ink'];

  /**
   * 13 款棋子材质库（3 款立体经典雕刻 + 10 款对标五子棋半透明折射彩晶）
   */
  const PIECE_THEMES = {
    ivory_carved: {
      name: '象牙阴刻',
      category: 'classic',
      isCrystal: false,
      rimOuter: '#6e4e28',
      rimHighlight: '#cbb082',
      faceStops: ['#fffcf4', '#f7ebd4', '#e3c898', '#c8a66e'],
      warmBounce: 'rgba(225, 182, 118, 0.24)',
      redRing: '#b83226',
      blkRing: '#4d3a24',
      redText: '#ab1d16',
      blkText: '#1a1e1e',
      textHalo: 'rgba(255, 252, 242, 0.65)',
      rippleColor: '235, 214, 174'
    },
    rosewood_gold: {
      name: '檀木鎏金',
      category: 'classic',
      isCrystal: false,
      rimOuter: '#1a0c08',
      rimHighlight: '#7c4c34',
      faceStops: ['#6d402c', '#4c291b', '#2f170f', '#1c0d08'],
      warmBounce: 'rgba(220, 168, 102, 0.16)',
      redRing: '#eb8b6c',
      blkRing: '#dfc084',
      redText: '#ff8a6b',
      blkText: '#f5e4c2',
      textHalo: 'rgba(18, 8, 4, 0.72)',
      rippleColor: '218, 178, 114'
    },
    jade_stone: {
      name: '温润翠玉',
      category: 'classic',
      isCrystal: false,
      rimOuter: '#254a40',
      rimHighlight: '#8fbba8',
      faceStops: ['#f6fcf9', '#dff0e7', '#b4d3c5', '#88b3a1'],
      warmBounce: 'rgba(134, 218, 180, 0.22)',
      redRing: '#b83c32',
      blkRing: '#2d5c4c',
      redText: '#b01e1a',
      blkText: '#122e26',
      textHalo: 'rgba(248, 255, 252, 0.66)',
      rippleColor: '148, 212, 186'
    },
    amber_crystal: {
      name: '金珀水晶',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(255, 222, 134, 0.78)',
      midBody: 'rgba(224, 144, 34, 0.84)',
      deepRim: 'rgba(148, 72, 10, 0.92)',
      edgeRing: 'rgba(102, 44, 4, 0.96)',
      innerCaustic: 'rgba(255, 246, 184, 0.90)',
      veinColor: 'rgba(255, 248, 212, 0.30)',
      causticShadow: 'rgba(255, 192, 62, 0.48)',
      rimStroke: 'rgba(122, 56, 8, 0.76)',
      rippleColor: '245, 178, 62',
      redRing: 'rgba(164, 26, 16, 0.72)',
      blkRing: 'rgba(54, 28, 8, 0.72)',
      redText: '#96120c',
      blkText: '#1e1005',
      textHalo: 'rgba(255, 246, 212, 0.76)'
    },
    green_crystal: {
      name: '浅绿翡翠晶',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(174, 248, 210, 0.76)',
      midBody: 'rgba(72, 194, 140, 0.82)',
      deepRim: 'rgba(22, 124, 82, 0.91)',
      edgeRing: 'rgba(12, 84, 54, 0.96)',
      innerCaustic: 'rgba(212, 255, 232, 0.88)',
      veinColor: 'rgba(236, 255, 245, 0.30)',
      causticShadow: 'rgba(92, 236, 168, 0.46)',
      rimStroke: 'rgba(18, 96, 64, 0.74)',
      rippleColor: '92, 220, 160',
      redRing: 'rgba(176, 30, 26, 0.72)',
      blkRing: 'rgba(14, 54, 38, 0.72)',
      redText: '#9c1412',
      blkText: '#0c261c',
      textHalo: 'rgba(232, 255, 242, 0.76)'
    },
    blue_crystal: {
      name: '海蓝宝晶',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(176, 232, 255, 0.77)',
      midBody: 'rgba(68, 158, 224, 0.82)',
      deepRim: 'rgba(22, 92, 160, 0.91)',
      edgeRing: 'rgba(12, 60, 116, 0.96)',
      innerCaustic: 'rgba(214, 248, 255, 0.88)',
      veinColor: 'rgba(234, 250, 255, 0.30)',
      causticShadow: 'rgba(92, 198, 255, 0.46)',
      rimStroke: 'rgba(18, 72, 132, 0.74)',
      rippleColor: '92, 188, 246',
      redRing: 'rgba(184, 34, 30, 0.72)',
      blkRing: 'rgba(14, 42, 74, 0.74)',
      redText: '#a31416',
      blkText: '#0a1e34',
      textHalo: 'rgba(234, 248, 255, 0.78)'
    },
    purple_crystal: {
      name: '薰衣紫晶',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(222, 194, 255, 0.77)',
      midBody: 'rgba(150, 104, 222, 0.82)',
      deepRim: 'rgba(90, 46, 162, 0.92)',
      edgeRing: 'rgba(60, 26, 118, 0.96)',
      innerCaustic: 'rgba(244, 220, 255, 0.88)',
      veinColor: 'rgba(248, 236, 255, 0.30)',
      causticShadow: 'rgba(186, 136, 255, 0.46)',
      rimStroke: 'rgba(72, 34, 134, 0.74)',
      rippleColor: '176, 132, 245',
      redRing: 'rgba(178, 30, 48, 0.72)',
      blkRing: 'rgba(38, 16, 70, 0.74)',
      redText: '#9c1024',
      blkText: '#1a0c30',
      textHalo: 'rgba(248, 238, 255, 0.78)'
    },
    sakura_crystal: {
      name: '樱花粉晶',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(255, 206, 224, 0.79)',
      midBody: 'rgba(238, 124, 166, 0.83)',
      deepRim: 'rgba(180, 60, 106, 0.91)',
      edgeRing: 'rgba(136, 34, 76, 0.96)',
      innerCaustic: 'rgba(255, 232, 242, 0.90)',
      veinColor: 'rgba(255, 242, 248, 0.34)',
      causticShadow: 'rgba(255, 146, 188, 0.48)',
      rimStroke: 'rgba(152, 46, 88, 0.74)',
      rippleColor: '246, 138, 178',
      redRing: 'rgba(164, 22, 38, 0.72)',
      blkRing: 'rgba(64, 20, 40, 0.72)',
      redText: '#8e0e20',
      blkText: '#280e1c',
      textHalo: 'rgba(255, 244, 250, 0.80)'
    },
    white_crystal: {
      name: '冰透白晶',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(255, 255, 255, 0.84)',
      midBody: 'rgba(236, 244, 252, 0.76)',
      deepRim: 'rgba(188, 204, 222, 0.89)',
      edgeRing: 'rgba(144, 164, 186, 0.95)',
      innerCaustic: 'rgba(255, 255, 255, 0.95)',
      veinColor: 'rgba(255, 255, 255, 0.44)',
      causticShadow: 'rgba(255, 252, 238, 0.58)',
      rimStroke: 'rgba(124, 144, 166, 0.68)',
      rippleColor: '255, 252, 244',
      redRing: 'rgba(186, 36, 28, 0.72)',
      blkRing: 'rgba(38, 48, 60, 0.70)',
      redText: '#b21c16',
      blkText: '#161d26',
      textHalo: 'rgba(255, 255, 255, 0.82)'
    },
    red_crystal: {
      name: '南红玛瑙',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(255, 152, 160, 0.78)',
      midBody: 'rgba(216, 52, 68, 0.84)',
      deepRim: 'rgba(144, 16, 30, 0.92)',
      edgeRing: 'rgba(100, 8, 20, 0.96)',
      innerCaustic: 'rgba(255, 204, 194, 0.88)',
      veinColor: 'rgba(255, 226, 224, 0.28)',
      causticShadow: 'rgba(255, 86, 102, 0.48)',
      rimStroke: 'rgba(116, 12, 26, 0.76)',
      rippleColor: '238, 78, 92',
      redRing: 'rgba(255, 234, 186, 0.82)',
      blkRing: 'rgba(34, 12, 12, 0.76)',
      redText: '#fff6da',
      blkText: '#1c0a0a',
      textHalo: 'rgba(84, 8, 14, 0.68)'
    },
    obsidian_gold: {
      name: '黑曜描金',
      category: 'crystal',
      isCrystal: true,
      coreLight: 'rgba(112, 122, 134, 0.82)',
      midBody: 'rgba(42, 48, 56, 0.88)',
      deepRim: 'rgba(14, 18, 24, 0.95)',
      edgeRing: 'rgba(6, 8, 12, 0.98)',
      innerCaustic: 'rgba(190, 210, 228, 0.58)',
      veinColor: 'rgba(220, 232, 246, 0.22)',
      causticShadow: 'rgba(148, 168, 190, 0.28)',
      rimStroke: 'rgba(212, 176, 112, 0.76)',
      rippleColor: '188, 158, 104',
      redRing: 'rgba(244, 118, 96, 0.82)',
      blkRing: 'rgba(226, 194, 136, 0.82)',
      redText: '#ff8a70',
      blkText: '#f4e2bc',
      textHalo: 'rgba(6, 8, 12, 0.82)'
    },
    galaxy_crystal: {
      name: '星河紫曜',
      category: 'crystal',
      isCrystal: true,
      hasStarDust: true,
      coreLight: 'rgba(142, 118, 248, 0.82)',
      midBody: 'rgba(68, 46, 170, 0.88)',
      deepRim: 'rgba(24, 16, 86, 0.95)',
      edgeRing: 'rgba(12, 8, 48, 0.98)',
      innerCaustic: 'rgba(200, 178, 255, 0.86)',
      veinColor: 'rgba(255, 234, 166, 0.34)',
      causticShadow: 'rgba(138, 104, 255, 0.48)',
      rimStroke: 'rgba(202, 168, 98, 0.80)',
      rippleColor: '142, 112, 255',
      redRing: 'rgba(255, 152, 142, 0.82)',
      blkRing: 'rgba(234, 218, 255, 0.80)',
      redText: '#ffa296',
      blkText: '#f6eeff',
      textHalo: 'rgba(14, 6, 48, 0.85)'
    },
    imperial_jade: {
      name: '帝王翡翠',
      category: 'crystal',
      isCrystal: true,
      hasStarDust: true,
      coreLight: 'rgba(92, 240, 166, 0.82)',
      midBody: 'rgba(18, 160, 94, 0.88)',
      deepRim: 'rgba(4, 88, 48, 0.95)',
      edgeRing: 'rgba(2, 54, 28, 0.98)',
      innerCaustic: 'rgba(186, 255, 216, 0.92)',
      veinColor: 'rgba(255, 234, 152, 0.36)',
      causticShadow: 'rgba(46, 235, 138, 0.52)',
      rimStroke: 'rgba(222, 188, 108, 0.82)',
      rippleColor: '52, 224, 138',
      redRing: 'rgba(255, 218, 148, 0.84)',
      blkRing: 'rgba(218, 255, 236, 0.78)',
      redText: '#ffe8a4',
      blkText: '#082214',
      textHalo: 'rgba(4, 46, 24, 0.76)'
    }
  };

  const PIECE_THEME_ORDER = [
    'ivory_carved', 'rosewood_gold', 'jade_stone',
    'amber_crystal', 'green_crystal', 'blue_crystal',
    'purple_crystal', 'sakura_crystal', 'white_crystal',
    'red_crystal', 'obsidian_gold', 'galaxy_crystal', 'imperial_jade'
  ];

  const STYLE_PRESETS = [
    { id: 'classic_ivory', name: '榧木象牙', board: 'kaya_wood', red: 'ivory_carved', black: 'ivory_carved' },
    { id: 'sakura_ocean', name: '樱粉海蓝晶', board: 'kaya_wood', red: 'sakura_crystal', black: 'blue_crystal' },
    { id: 'amber_jade', name: '金珀翡翠晶', board: 'zitan_ebony', red: 'amber_crystal', black: 'green_crystal' },
    { id: 'agate_ice', name: '南红冰白晶', board: 'xuan_ink', red: 'red_crystal', black: 'white_crystal' },
    { id: 'rosewood_obsidian', name: '紫檀黑曜金', board: 'zitan_ebony', red: 'rosewood_gold', black: 'obsidian_gold' },
    { id: 'galaxy_imperial', name: '星河帝王玉', board: 'celadon_jade', red: 'galaxy_crystal', black: 'imperial_jade' }
  ];

  function resolveBoardTheme(id) {
    const key = BOARD_THEME_ALIASES[id] || id;
    return BOARD_THEMES[key] ? key : 'kaya_wood';
  }

  function resolvePieceTheme(id) {
    return PIECE_THEMES[id] ? id : 'ivory_carved';
  }

  /**
   * 绘制单枚象棋棋子（全面对标五子棋半透明晶石光学模型与立体阴刻工艺）
   */
  function drawPieceCore(ctx, x, y, r, piece, themeId, isSelected, liftY) {
    const theme = PIECE_THEMES[resolvePieceTheme(themeId)] || PIECE_THEMES.ivory_carved;
    const isRed = piece > 0;
    const cy = y + (liftY || 0);
    const liftAbs = Math.abs(liftY || 0);

    ctx.save();

    // 1. 双层地面投影（柔光环境影 + 彩晶透光焦散光斑）
    const offX = r * (0.12 + liftAbs * 0.018);
    const offY = r * (0.16 + liftAbs * 0.032);
    const shR = r * (isSelected ? 1.18 : 1.10);
    const shGrad = ctx.createRadialGradient(
      x + offX, y + offY, r * 0.14,
      x + offX, y + offY, shR
    );
    shGrad.addColorStop(0, isSelected ? 'rgba(14, 8, 3, 0.56)' : 'rgba(16, 9, 4, 0.46)');
    shGrad.addColorStop(0.68, isSelected ? 'rgba(14, 8, 3, 0.26)' : 'rgba(16, 9, 4, 0.20)');
    shGrad.addColorStop(1, 'rgba(16, 9, 4, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(x + offX, y + offY, shR, 0, Math.PI * 2);
    ctx.fill();

    if (theme.isCrystal && theme.causticShadow) {
      const cxOff = x + offX * 1.32;
      const cyOff = y + offY * 1.32;
      const caust = ctx.createRadialGradient(cxOff, cyOff, 0, cxOff, cyOff, r * 0.68);
      caust.addColorStop(0, theme.causticShadow);
      caust.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caust;
      ctx.beginPath();
      ctx.arc(cxOff, cyOff, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }

    if (theme.isCrystal) {
      // 2. 半透明晶石球体折射基底
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(
        x - r * 0.28, cy - r * 0.30, r * 0.04,
        x, cy, r * 1.02
      );
      bodyGrad.addColorStop(0.0, theme.coreLight);
      bodyGrad.addColorStop(0.46, theme.midBody);
      bodyGrad.addColorStop(0.84, theme.deepRim);
      bodyGrad.addColorStop(1.0, theme.edgeRing);
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(x - r, cy - r, r * 2, r * 2);

      // 3. 右下内部月牙焦散聚光弧
      ctx.save();
      ctx.translate(x + r * 0.27, cy + r * 0.29);
      ctx.rotate(-Math.PI / 4);
      ctx.scale(1.18, 0.78);
      const caustGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.62);
      caustGrad.addColorStop(0, theme.innerCaustic);
      caustGrad.addColorStop(0.52, theme.coreLight);
      caustGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caustGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4. 天然微冰裂纹理
      ctx.save();
      ctx.translate(x, cy);
      ctx.strokeStyle = theme.veinColor;
      ctx.lineWidth = Math.max(0.7, r * 0.042);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.14);
      ctx.quadraticCurveTo(-r * 0.06, r * 0.08, r * 0.40, -r * 0.24);
      ctx.moveTo(-r * 0.18, r * 0.42);
      ctx.quadraticCurveTo(r * 0.12, r * 0.12, r * 0.46, r * 0.20);
      ctx.stroke();

      // 5. 星河碎金点缀（星河紫曜 / 帝王翡翠）
      if (theme.hasStarDust) {
        const stars = [
          [-0.44, -0.30, 0.065], [0.46, -0.26, 0.055], [-0.48, 0.26, 0.05],
          [0.38, 0.42, 0.065], [0.06, -0.56, 0.048], [-0.14, 0.54, 0.06],
          [0.54, 0.10, 0.05]
        ];
        ctx.fillStyle = 'rgba(255, 236, 162, 0.82)';
        for (const [sx, sy, sr] of stars) {
          ctx.beginPath();
          ctx.arc(sx * r, sy * r, Math.max(0.85, sr * r), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 6. 底缘菲涅尔内反射细亮弧
      ctx.beginPath();
      ctx.arc(x, cy, r * 0.89, Math.PI * 0.06, Math.PI * 0.44);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
      ctx.lineWidth = Math.max(1.0, r * 0.065);
      ctx.lineCap = 'round';
      ctx.stroke();

      // 7. 左上高折射率弧面玻璃窗主高光 + 钻芒星点
      ctx.save();
      ctx.translate(x - r * 0.34, cy - r * 0.34);
      ctx.rotate(-Math.PI / 4);
      ctx.scale(1.22, 0.60);
      const glassSpec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.36);
      glassSpec.addColorStop(0, 'rgba(255, 255, 255, 0.90)');
      glassSpec.addColorStop(0.54, 'rgba(255, 255, 255, 0.46)');
      glassSpec.addColorStop(0.86, 'rgba(255, 255, 255, 0.10)');
      glassSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glassSpec;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const glintX = x - r * 0.44;
      const glintY = cy - r * 0.42;
      const glintGrad = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, r * 0.13);
      glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      glintGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.42)');
      glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glintGrad;
      ctx.beginPath();
      ctx.arc(glintX, glintY, r * 0.13, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // 8. 渐变晶莹包边
      const rimGrad = ctx.createLinearGradient(x - r, cy - r, x + r, cy + r);
      rimGrad.addColorStop(0, isSelected ? '#fff2b2' : 'rgba(255, 255, 255, 0.78)');
      rimGrad.addColorStop(0.48, isSelected ? '#ffe08a' : theme.rimStroke);
      rimGrad.addColorStop(1, isSelected ? '#f2ba54' : theme.rimStroke);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = isSelected ? 2.2 : Math.max(1.0, r * 0.055);
      ctx.beginPath();
      ctx.arc(x, cy, r - 0.4, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // 经典立体车制木/玉/象牙实体质感
      const edgeGrad = ctx.createLinearGradient(x - r, cy - r, x + r, cy + r);
      edgeGrad.addColorStop(0, theme.rimHighlight);
      edgeGrad.addColorStop(0.55, theme.rimOuter);
      edgeGrad.addColorStop(1, '#120a05');
      ctx.fillStyle = edgeGrad;
      ctx.beginPath();
      ctx.arc(x, cy + r * 0.05, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(x, cy, r * 0.95, 0, Math.PI * 2);
      ctx.clip();

      const faceGrad = ctx.createRadialGradient(
        x - r * 0.30, cy - r * 0.32, r * 0.06,
        x + r * 0.06, cy + r * 0.08, r * 1.02
      );
      faceGrad.addColorStop(0.0, theme.faceStops[0]);
      faceGrad.addColorStop(0.36, theme.faceStops[1]);
      faceGrad.addColorStop(0.76, theme.faceStops[2]);
      faceGrad.addColorStop(1.0, theme.faceStops[3]);
      ctx.fillStyle = faceGrad;
      ctx.fillRect(x - r, cy - r, r * 2, r * 2);

      // 底部环境暖光漫反射
      if (theme.warmBounce) {
        const bounce = ctx.createRadialGradient(
          x + r * 0.34, cy + r * 0.34, r * 0.08,
          x + r * 0.2, cy + r * 0.2, r * 0.92
        );
        bounce.addColorStop(0, theme.warmBounce);
        bounce.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = bounce;
        ctx.fillRect(x - r, cy - r, r * 2, r * 2);
      }

      // 温润抛光面柔和高光
      ctx.save();
      ctx.translate(x - r * 0.30, cy - r * 0.32);
      ctx.rotate(-Math.PI / 4);
      ctx.scale(1.18, 0.72);
      const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42);
      spec.addColorStop(0, 'rgba(255, 255, 255, 0.50)');
      spec.addColorStop(0.55, 'rgba(255, 252, 245, 0.16)');
      spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = spec;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();

      // 车制斜边高光圈
      ctx.strokeStyle = isSelected ? '#ffe08a' : 'rgba(255, 248, 232, 0.34)';
      ctx.lineWidth = isSelected ? 2.1 : 1.0;
      ctx.beginPath();
      ctx.arc(x, cy, r * 0.94, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 9. 内刻双线同心圆环（外细内粗，红黑阵营差异化色环）
    const ringColor = isSelected ? '#f7d278' : (isRed ? theme.redRing : theme.blkRing);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = isSelected ? 2.1 : Math.max(1.3, r * 0.068);
    ctx.beginPath();
    ctx.arc(x, cy, r * 0.80, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = ringColor;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = Math.max(0.75, r * 0.032);
    ctx.beginPath();
    ctx.arc(x, cy, r * 0.71, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 10. 高对比度汉字阴刻（带柔光衬影与微浮雕层次）
    const label = getPieceLabel(piece);
    ctx.font = `700 ${Math.round(r * 1.10)}px "Songti SC", "STSong", "KaiTi", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (theme.textHalo) {
      ctx.lineWidth = Math.max(1.8, r * 0.11);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = theme.textHalo;
      ctx.strokeText(label, x, cy + r * 0.04);
    }
    ctx.fillStyle = isRed ? theme.redText : theme.blkText;
    ctx.fillText(label, x, cy + r * 0.04);

    ctx.restore();
  }

  class XiangqiBoardRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);

      this.boardTheme = 'kaya_wood';
      this.redPieceTheme = 'ivory_carved';
      this.blackPieceTheme = 'ivory_carved';
      this.showCoords = true;
      this.flipped = false;

      this.width = 450;
      this.height = 500;
      this.cell = 44;
      this.originX = 40;
      this.originY = 40;
      this.framePad = 12;
      this.boardTex = null;

      this.state = {
        board: new Int8Array(90),
        selected: null,
        legalMoves: [],
        lastMove: null,
        checkKingPos: -1,
        hintMove: null
      };

      this.anim = null;
      this.ripples = [];
      this._rafId = null;
      this._startLoop();
    }

    setTheme(boardTheme, redPieceTheme, blackPieceTheme) {
      if (boardTheme) this.boardTheme = resolveBoardTheme(boardTheme);
      if (redPieceTheme) this.redPieceTheme = resolvePieceTheme(redPieceTheme);
      if (blackPieceTheme) this.blackPieceTheme = resolvePieceTheme(blackPieceTheme);
      else if (redPieceTheme) this.blackPieceTheme = resolvePieceTheme(redPieceTheme);
      this._rebuildBoardTexture();
    }

    setOptions(opts) {
      let rebuild = false;
      if (typeof opts.showCoords === 'boolean' && opts.showCoords !== this.showCoords) {
        this.showCoords = opts.showCoords;
        rebuild = true;
      }
      if (typeof opts.flipped === 'boolean') this.flipped = opts.flipped;
      if (rebuild) this._rebuildBoardTexture();
    }

    syncState(next) {
      this.state = Object.assign({}, this.state, next);
    }

    triggerMoveAnim(fromR, fromC, toR, toC, piece) {
      const now = performance.now();
      this.anim = {
        fromR,
        fromC,
        toR,
        toC,
        piece,
        start: now,
        duration: 185
      };
      const themeId = piece > 0 ? this.redPieceTheme : this.blackPieceTheme;
      const theme = PIECE_THEMES[resolvePieceTheme(themeId)] || PIECE_THEMES.ivory_carved;
      this.ripples.push({
        r: toR,
        c: toC,
        color: theme.rippleColor || '223, 192, 138',
        start: now + 150,
        duration: 420
      });
    }

    resize(availW, availH) {
      const targetRatio = 9.2 / 10.2;
      let w = availW;
      let h = w / targetRatio;
      if (h > availH) {
        h = availH;
        w = h * targetRatio;
      }
      w = Math.max(260, Math.floor(w));
      h = Math.max(290, Math.floor(h));
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);

      this.width = w;
      this.height = h;
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';

      this.framePad = Math.max(10, Math.round(Math.min(w, h) * 0.028));
      const padX = w * 0.095;
      const padY = h * 0.088;
      this.cell = Math.min((w - padX * 2) / 8, (h - padY * 2) / 9);
      this.originX = (w - this.cell * 8) / 2;
      this.originY = (h - this.cell * 9) / 2;
      this._rebuildBoardTexture();
    }

    _toScreen(r, c) {
      const dr = this.flipped ? (9 - r) : r;
      const dc = this.flipped ? (8 - c) : c;
      return {
        x: this.originX + dc * this.cell,
        y: this.originY + dr * this.cell
      };
    }

    pointToCell(px, py) {
      const dc = Math.round((px - this.originX) / this.cell);
      const dr = Math.round((py - this.originY) / this.cell);
      if (dr < 0 || dr >= ROWS || dc < 0 || dc >= COLS) return null;
      const r = this.flipped ? (9 - dr) : dr;
      const c = this.flipped ? (8 - dc) : dc;
      const pt = this._toScreen(r, c);
      if (Math.hypot(px - pt.x, py - pt.y) > this.cell * 0.54) return null;
      return { r, c };
    }

    /**
     * 对标五子棋：程序化像素级渲染四款国风案几纹理 + 45° 榫卯实木框 + 立体阴刻线
     */
    _rebuildBoardTexture() {
      const dpr = this.dpr;
      const pw = Math.round(this.width * dpr);
      const ph = Math.round(this.height * dpr);
      if (pw <= 0 || ph <= 0) return;

      const off = document.createElement('canvas');
      off.width = pw;
      off.height = ph;
      const bctx = off.getContext('2d');

      const theme = BOARD_THEMES[this.boardTheme] || BOARD_THEMES.kaya_wood;
      const fw = Math.round(this.framePad * dpr);
      const radius = Math.round(14 * dpr);

      bctx.save();
      this._roundRect(bctx, 0, 0, pw, ph, radius);
      bctx.clip();

      // 1. 实木外框渐变与四角 45° 榫卯拼接线
      const frameGrad = bctx.createLinearGradient(0, 0, pw, ph);
      frameGrad.addColorStop(0, theme.frameStops[0]);
      frameGrad.addColorStop(0.5, theme.frameStops[1]);
      frameGrad.addColorStop(1, theme.frameStops[2]);
      bctx.fillStyle = frameGrad;
      bctx.fillRect(0, 0, pw, ph);

      bctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
      bctx.lineWidth = Math.max(1, 1.2 * dpr);
      [
        [0, 0, fw, fw],
        [pw, 0, pw - fw, fw],
        [0, ph, fw, ph - fw],
        [pw, ph, pw - fw, ph - fw]
      ].forEach(([x1, y1, x2, y2]) => {
        bctx.beginPath();
        bctx.moveTo(x1, y1);
        bctx.lineTo(x2, y2);
        bctx.stroke();
      });

      this._roundRect(bctx, 0.75 * dpr, 0.75 * dpr, pw - 1.5 * dpr, ph - 1.5 * dpr, radius);
      bctx.strokeStyle = 'rgba(235, 198, 140, 0.24)';
      bctx.lineWidth = 1.2 * dpr;
      bctx.stroke();

      // 2. 像素级程序化案几材质（与五子棋四境同源算法）
      const innerX = fw;
      const innerY = fw;
      const innerW = pw - fw * 2;
      const innerH = ph - fw * 2;
      if (innerW > 0 && innerH > 0) {
        const surfImg = bctx.createImageData(innerW, innerH);
        const data = surfImg.data;
        const tid = theme.id;

        for (let py = 0; py < innerH; py++) {
          const ny = py / innerH;
          const yDrift = Math.sin(ny * 3.6) * 0.0045 + Math.sin(ny * 9.2) * 0.0016;

          for (let px = 0; px < innerW; px++) {
            const nx = px / innerW;
            const light = 1.045 - (nx * 0.08 + ny * 0.10);
            const microNoise = (((px * 73856093) ^ (py * 19349663)) & 255) / 255.0 - 0.5;

            let r, g, b;
            if (tid === 'zitan_ebony') {
              const u = nx + yDrift * 1.4;
              const phase = u * 48.0 + Math.sin(u * 11.0 + ny * 3.0) * 1.2;
              const ring = Math.pow(Math.sin(phase * Math.PI * 2) * 0.5 + 0.5, 3.8);
              const pore = Math.sin(u * 320.0 + ny * 42.0) * 0.5 + 0.5;
              r = (64 - ring * 15 + pore * 4.5 + microNoise * 2.5) * light;
              g = (40 - ring * 11 + pore * 2.8 + microNoise * 2.0) * light;
              b = (32 - ring * 8 + pore * 2.2 + microNoise * 1.8) * light;
            } else if (tid === 'celadon_jade') {
              const cloud1 = Math.sin(nx * 5.2 + Math.sin(ny * 4.4) * 1.3) * 0.5 + 0.5;
              const cloud2 = Math.sin(ny * 6.8 + Math.cos(nx * 5.8) * 1.1) * 0.5 + 0.5;
              const crackle = Math.abs(Math.sin((nx * 11.0 + ny * 9.5) + Math.sin(nx * 6.0 - ny * 7.0) * 1.8));
              const iceLine = crackle < 0.022 ? 6.5 : 0;
              r = (178 + cloud1 * 12 + cloud2 * 7 + iceLine + microNoise * 2.4) * light;
              g = (200 + cloud1 * 13 + cloud2 * 8 + iceLine + microNoise * 2.6) * light;
              b = (188 + cloud1 * 11 + cloud2 * 7 + iceLine + microNoise * 2.4) * light;
            } else if (tid === 'xuan_ink') {
              const fiberH = Math.sin(ny * 420.0 + Math.sin(nx * 30.0) * 1.5) * 0.5 + 0.5;
              const fiberV = Math.sin(nx * 90.0 + ny * 12.0) * 0.5 + 0.5;
              const mtnHeight = 0.78 + Math.sin(nx * 4.8) * 0.065 + Math.sin(nx * 11.5) * 0.028;
              const inkWash = ny > mtnHeight ? Math.min(14, (ny - mtnHeight) * 58) : 0;
              r = (233 - inkWash - fiberH * 3.5 - fiberV * 2.2 + microNoise * 3.4) * light;
              g = (224 - inkWash - fiberH * 3.3 - fiberV * 2.0 + microNoise * 3.2) * light;
              b = (206 - inkWash * 0.85 - fiberH * 3.0 - fiberV * 1.8 + microNoise * 3.0) * light;
            } else {
              // 金丝榧木（天地柾目）
              const u = nx + yDrift;
              const grainPhase = u * 54.0 + Math.sin(u * 13.0) * 1.35 + Math.sin(ny * 4.2 + u * 21.0) * 0.18;
              const ring = Math.sin(grainPhase * Math.PI * 2) * 0.5 + 0.5;
              const lateWood = Math.pow(ring, 4.5);
              const softBand = Math.sin(u * 17.0 + Math.sin(ny * 2.5) * 0.25) * 0.5 + 0.5;
              const fineSilk = Math.sin(u * 380.0 + ny * 18.0) * 0.5 + 0.5;
              r = (224 - lateWood * 13.5 - softBand * 4.5 + fineSilk * 4.2 + microNoise * 3.2) * light;
              g = (176 - lateWood * 13.0 - softBand * 4.2 + fineSilk * 3.4 + microNoise * 2.6) * light;
              b = (110 - lateWood * 10.5 - softBand * 3.4 + fineSilk * 2.0 + microNoise * 2.0) * light;
            }

            const p = (py * innerW + px) * 4;
            data[p] = r < 0 ? 0 : r > 255 ? 255 : r;
            data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
            data[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
            data[p + 3] = 255;
          }
        }
        bctx.putImageData(surfImg, innerX, innerY);

        // 内嵌暗影凹槽与鎏金细边
        bctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        bctx.lineWidth = 2.2 * dpr;
        bctx.strokeRect(innerX + dpr, innerY + dpr, innerW - 2 * dpr, innerH - 2 * dpr);

        bctx.strokeStyle = 'rgba(232, 196, 134, 0.48)';
        bctx.lineWidth = 1.0 * dpr;
        bctx.strokeRect(innerX, innerY, innerW, innerH);
      }

      // 3. 棋盘阴刻线条（先绘受光倒角，再绘主墨线）
      bctx.scale(dpr, dpr);
      const x0 = this.originX;
      const y0 = this.originY;
      const gw = this.cell * 8;
      const gh = this.cell * 9;

      const strokeGridLines = (offset, color, lineWidth, outerWidth) => {
        bctx.save();
        bctx.translate(offset, offset);

        // 外双框
        bctx.strokeStyle = color;
        bctx.lineWidth = outerWidth;
        bctx.strokeRect(x0 - 4.5, y0 - 4.5, gw + 9, gh + 9);

        bctx.lineWidth = lineWidth;
        bctx.strokeRect(x0, y0, gw, gh);

        // 横线
        bctx.beginPath();
        for (let r = 1; r < 9; r++) {
          const y = y0 + r * this.cell;
          bctx.moveTo(x0, y);
          bctx.lineTo(x0 + gw, y);
        }
        // 竖线（楚河汉界断开）
        for (let c = 1; c < 8; c++) {
          const x = x0 + c * this.cell;
          bctx.moveTo(x, y0);
          bctx.lineTo(x, y0 + 4 * this.cell);
          bctx.moveTo(x, y0 + 5 * this.cell);
          bctx.lineTo(x, y0 + gh);
        }
        // 九宫斜线
        const drawPalace = (startR) => {
          bctx.moveTo(x0 + 3 * this.cell, y0 + startR * this.cell);
          bctx.lineTo(x0 + 5 * this.cell, y0 + (startR + 2) * this.cell);
          bctx.moveTo(x0 + 5 * this.cell, y0 + startR * this.cell);
          bctx.lineTo(x0 + 3 * this.cell, y0 + (startR + 2) * this.cell);
        };
        drawPalace(0);
        drawPalace(7);

        // 炮位 / 兵位十字花角标
        const marks = [
          [2, 1], [2, 7], [7, 1], [7, 7],
          [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
          [6, 0], [6, 2], [6, 4], [6, 6], [6, 8]
        ];
        const gap = Math.max(3, this.cell * 0.085);
        const len = Math.max(5, this.cell * 0.165);
        marks.forEach(([r, c]) => {
          const cx = x0 + c * this.cell;
          const cy = y0 + r * this.cell;
          const drawCorner = (sx, sy) => {
            bctx.moveTo(cx + sx * gap, cy + sy * (gap + len));
            bctx.lineTo(cx + sx * gap, cy + sy * gap);
            bctx.lineTo(cx + sx * (gap + len), cy + sy * gap);
          };
          if (c > 0) { drawCorner(-1, -1); drawCorner(-1, 1); }
          if (c < 8) { drawCorner(1, -1); drawCorner(1, 1); }
        });
        bctx.stroke();
        bctx.restore();
      };

      strokeGridLines(0.75, theme.bevel, 1.1, 2.0);
      strokeGridLines(0, theme.line, 1.2, 2.1);

      // 4. 楚河汉界阴刻书法题字
      const riverY = y0 + 4.5 * this.cell;
      bctx.font = `700 ${Math.round(this.cell * 0.50)}px "Songti SC", "STSong", "KaiTi", serif`;
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';

      bctx.fillStyle = theme.riverBevel;
      bctx.fillText('楚 河', x0 + 2 * this.cell + 0.7, riverY + 0.8);
      bctx.fillText('漢 界', x0 + 6 * this.cell + 0.7, riverY + 0.8);

      bctx.fillStyle = theme.riverText;
      bctx.fillText('楚 河', x0 + 2 * this.cell, riverY);
      bctx.fillText('漢 界', x0 + 6 * this.cell, riverY);

      // 5. 路数坐标（带微倒角高光）
      if (this.showCoords) {
        const fontSize = Math.max(9.5, Math.round(this.cell * 0.24));
        bctx.font = `600 ${fontSize}px "Songti SC", "STSong", Georgia, serif`;
        const topNums = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
        const botNums = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
        const topY = (y0 + this.framePad) * 0.5;
        const botY = y0 + gh + (this.height - this.framePad - (y0 + gh)) * 0.52;
        for (let c = 0; c < 9; c++) {
          const x = x0 + c * this.cell;
          bctx.fillStyle = theme.coordHighlight;
          bctx.fillText(topNums[c], x + 0.5, topY + 0.6);
          bctx.fillText(botNums[c], x + 0.5, botY + 0.6);
          bctx.fillStyle = theme.coord;
          bctx.fillText(topNums[c], x, topY);
          bctx.fillText(botNums[c], x, botY);
        }
      }

      bctx.restore();
      this.boardTex = off;
    }

    _roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    _startLoop() {
      const render = (now) => {
        this._drawFrame(now);
        this._rafId = requestAnimationFrame(render);
      };
      this._rafId = requestAnimationFrame(render);
    }

    _drawFrame(now) {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      if (this.boardTex) {
        ctx.drawImage(this.boardTex, 0, 0, this.width, this.height);
      }

      const { board, selected, legalMoves, lastMove, checkKingPos, hintMove } = this.state;

      if (lastMove) {
        this._drawCornerBracket(ctx, lastMove.fromR, lastMove.fromC, 'rgba(223, 192, 138, 0.72)');
        this._drawCornerBracket(ctx, lastMove.toR, lastMove.toC, 'rgba(255, 214, 130, 0.94)');
      }

      // 落子扩散涟漪
      if (this.ripples.length > 0) {
        const nextRipples = [];
        for (const rp of this.ripples) {
          if (now < rp.start) {
            nextRipples.push(rp);
            continue;
          }
          const t = (now - rp.start) / rp.duration;
          if (t >= 1) continue;
          nextRipples.push(rp);
          const pt = this._toScreen(rp.r, rp.c);
          const ease = 1 - Math.pow(1 - t, 2.2);
          ctx.save();
          ctx.strokeStyle = `rgba(${rp.color}, ${(1 - t) * 0.58})`;
          ctx.lineWidth = Math.max(1.2, (1 - t) * 2.6);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, this.cell * (0.38 + ease * 0.34), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        this.ripples = nextRipples;
      }

      if (checkKingPos >= 0) {
        const kr = (checkKingPos / 9) | 0;
        const kc = checkKingPos % 9;
        const pt = this._toScreen(kr, kc);
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
        const grad = ctx.createRadialGradient(pt.x, pt.y, this.cell * 0.2, pt.x, pt.y, this.cell * 0.74);
        grad.addColorStop(0, `rgba(235, 58, 42, ${0.44 + pulse * 0.28})`);
        grad.addColorStop(1, 'rgba(235, 58, 42, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, this.cell * 0.74, 0, Math.PI * 2);
        ctx.fill();
      }

      let animData = null;
      if (this.anim) {
        const t = Math.min(1, (now - this.anim.start) / this.anim.duration);
        if (t >= 1) {
          this.anim = null;
        } else {
          const ease = 1 - Math.pow(1 - t, 3);
          animData = { t: ease, rawT: t, ...this.anim };
        }
      }

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const p = board[r * 9 + c];
          if (p === EMPTY) continue;
          if (animData && r === animData.toR && c === animData.toC) continue;
          const pt = this._toScreen(r, c);
          const isSel = selected && selected.r === r && selected.c === c;
          this._drawPiece(ctx, pt.x, pt.y, p, isSel, isSel ? -3.5 : 0);
        }
      }

      if (legalMoves && legalMoves.length > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.007);
        legalMoves.forEach((mv) => {
          const pt = this._toScreen(mv.toR, mv.toC);
          if (mv.captured !== EMPTY) {
            ctx.strokeStyle = `rgba(232, 68, 50, ${0.72 + pulse * 0.24})`;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, this.cell * (0.45 + pulse * 0.03), 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = 'rgba(56, 174, 118, 0.82)';
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, Math.max(4.5, this.cell * 0.13), 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 252, 240, 0.68)';
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        });
      }

      if (hintMove) {
        const p1 = this._toScreen(hintMove.fromR, hintMove.fromC);
        const p2 = this._toScreen(hintMove.toR, hintMove.toC);
        const pulse = 0.65 + 0.35 * Math.sin(now * 0.007);
        ctx.save();
        ctx.strokeStyle = `rgba(68, 212, 160, ${pulse})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(68, 212, 160, ${pulse})`;
        ctx.beginPath();
        ctx.arc(p2.x, p2.y, this.cell * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (animData) {
        const fPt = this._toScreen(animData.fromR, animData.fromC);
        const tPt = this._toScreen(animData.toR, animData.toC);
        const ax = fPt.x + (tPt.x - fPt.x) * animData.t;
        const ay = fPt.y + (tPt.y - fPt.y) * animData.t;
        const lift = -Math.sin(animData.rawT * Math.PI) * 6.5 - 2;
        this._drawPiece(ctx, ax, ay, animData.piece, true, lift);
      }

      ctx.restore();
    }

    _drawCornerBracket(ctx, r, c, color) {
      const pt = this._toScreen(r, c);
      const half = this.cell * 0.46;
      const len = this.cell * 0.18;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
      corners.forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(pt.x + sx * half, pt.y + sy * (half - len));
        ctx.lineTo(pt.x + sx * half, pt.y + sy * half);
        ctx.lineTo(pt.x + sx * (half - len), pt.y + sy * half);
        ctx.stroke();
      });
      ctx.restore();
    }

    _drawPiece(ctx, x, y, piece, isSelected, liftY) {
      const themeId = piece > 0 ? this.redPieceTheme : this.blackPieceTheme;
      const r = this.cell * 0.435;
      drawPieceCore(ctx, x, y, r, piece, themeId, isSelected, liftY || 0);
    }
  }

  const _previewCache = new Map();
  function getPiecePreviewDataURL(themeId, isRed = true, sizeCss = 44) {
    const key = `${resolvePieceTheme(themeId)}_${isRed ? 'R' : 'B'}_${sizeCss}`;
    if (_previewCache.has(key)) return _previewCache.get(key);
    const dpr = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sizeCss * dpr);
    canvas.height = Math.round(sizeCss * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const pieceCode = isRed ? 1 : -1; // 帥 / 將
    drawPieceCore(ctx, sizeCss * 0.48, sizeCss * 0.47, sizeCss * 0.40, pieceCode, themeId, false, 0);
    const url = canvas.toDataURL('image/png');
    _previewCache.set(key, url);
    return url;
  }

  XiangqiBoardRenderer.BOARD_THEMES = BOARD_THEMES;
  XiangqiBoardRenderer.BOARD_THEME_ORDER = BOARD_THEME_ORDER;
  XiangqiBoardRenderer.PIECE_THEMES = PIECE_THEMES;
  XiangqiBoardRenderer.PIECE_THEME_ORDER = PIECE_THEME_ORDER;
  XiangqiBoardRenderer.STYLE_PRESETS = STYLE_PRESETS;
  XiangqiBoardRenderer.resolveBoardTheme = resolveBoardTheme;
  XiangqiBoardRenderer.resolvePieceTheme = resolvePieceTheme;
  XiangqiBoardRenderer.getPiecePreviewDataURL = getPiecePreviewDataURL;
  global.XiangqiBoardRenderer = XiangqiBoardRenderer;
})(window);

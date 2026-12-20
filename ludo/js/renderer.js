/**
 * 雅韵飞行棋 - Retina 高清国风棋盘与 10 款多材质棋子渲染引擎（对标五子棋工艺升级版）
 * 支持：程序化金丝榧木案几 + 45° 榫卯实木框、立体珐琅航道与凹槽停机坪、
 *       10 款高折射水晶/星河/琉璃/玉雕/漆金棋子与浮雕造型图标、
 *       彩色焦散投影、可移动脉冲金环与抛物线起降动画
 */
(function (global) {
  'use strict';

  const {
    GRID_SIZE, FINISH_STEP, SUPER_FLY_START_STEP, SUPER_FLY_END_STEP,
    PLAYERS, OUTER_PATH, getRingIndex, getTileColor, getCoordForStep
  } = global.LudoRules;

  const PIECE_STYLES = {
    glaze_plane: {
      name: '琉璃战机',
      material: 'glaze',
      icon: 'plane',
      tag: '经典'
    },
    crystal_plane: {
      name: '彩晶战机',
      material: 'crystal',
      icon: 'plane',
      tag: '水晶'
    },
    stardust_plane: {
      name: '星河战机',
      material: 'stardust',
      icon: 'plane',
      tag: '星尘'
    },
    paper_kite: {
      name: '国风纸鸢',
      material: 'enamel',
      icon: 'kite',
      tag: '国风'
    },
    cloud_crane: {
      name: '祥云仙鹤',
      material: 'jade_gold',
      icon: 'crane',
      tag: '玉雕'
    },
    dragon_boat: {
      name: '龙舟竞渡',
      material: 'lacquer_gold',
      icon: 'boat',
      tag: '漆金'
    },
    rocket_star: {
      name: '星际火箭',
      material: 'crystal',
      icon: 'rocket',
      tag: '科幻'
    },
    chess_crown: {
      name: '御赐皇冠',
      material: 'stardust',
      icon: 'crown',
      tag: '尊享'
    },
    lotus_petal: {
      name: '青莲花灯',
      material: 'crystal',
      icon: 'lotus',
      tag: '雅致'
    },
    cute_cat: {
      name: '萌趣猫咪',
      material: 'candy',
      icon: 'cat',
      tag: '亲子'
    }
  };

  const PIECE_STYLE_ORDER = [
    'glaze_plane', 'crystal_plane', 'stardust_plane', 'paper_kite', 'cloud_crane',
    'dragon_boat', 'rocket_star', 'chess_crown', 'lotus_petal', 'cute_cat'
  ];

  const PIECE_PRESETS = [
    { id: 'classic_glaze', name: '经典琉璃', styles: ['glaze_plane', 'glaze_plane', 'glaze_plane', 'glaze_plane'] },
    { id: 'crystal_star', name: '彩晶星河', styles: ['crystal_plane', 'stardust_plane', 'crystal_plane', 'stardust_plane'] },
    { id: 'guofeng_set', name: '国风雅集', styles: ['paper_kite', 'cloud_crane', 'dragon_boat', 'lotus_petal'] },
    { id: 'family_fun', name: '亲子萌趣', styles: ['cute_cat', 'rocket_star', 'chess_crown', 'paper_kite'] }
  ];

  function resolvePieceStyle(id) {
    return PIECE_STYLES[id] ? id : 'glaze_plane';
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#ffffff').replace('#', '');
    const n = parseInt(clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function drawTokenIconShape(ctx, icon, x, y, s, accentColor) {
    if (icon === 'plane') {
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.28, y - s * 0.16);
      ctx.lineTo(x + s * 0.92, y + s * 0.16);
      ctx.lineTo(x + s * 0.26, y + s * 0.28);
      ctx.lineTo(x + s * 0.18, y + s * 0.84);
      ctx.lineTo(x, y + s * 0.56);
      ctx.lineTo(x - s * 0.18, y + s * 0.84);
      ctx.lineTo(x - s * 0.26, y + s * 0.28);
      ctx.lineTo(x - s * 0.92, y + s * 0.16);
      ctx.lineTo(x - s * 0.28, y - s * 0.16);
      ctx.closePath();
      ctx.fill();
    } else if (icon === 'kite') {
      ctx.beginPath();
      ctx.moveTo(x, y - s * 0.96);
      ctx.lineTo(x + s * 0.78, y - s * 0.08);
      ctx.lineTo(x, y + s * 0.62);
      ctx.lineTo(x - s * 0.78, y - s * 0.08);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.1, s * 0.11);
      ctx.beginPath();
      ctx.moveTo(x, y - s * 0.9);
      ctx.lineTo(x, y + s * 0.58);
      ctx.moveTo(x - s * 0.68, y - s * 0.08);
      ctx.lineTo(x + s * 0.68, y - s * 0.08);
      ctx.stroke();

      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = Math.max(1.2, s * 0.13);
      ctx.beginPath();
      ctx.moveTo(x, y + s * 0.56);
      ctx.quadraticCurveTo(x + s * 0.28, y + s * 0.76, x - s * 0.12, y + s * 0.98);
      ctx.stroke();
    } else if (icon === 'crane') {
      ctx.beginPath();
      ctx.moveTo(x, y - s * 0.88);
      ctx.quadraticCurveTo(x + s * 0.18, y - s * 0.45, x + s * 0.16, y - s * 0.12);
      ctx.quadraticCurveTo(x + s * 0.62, y - s * 0.44, x + s * 0.96, y - s * 0.18);
      ctx.quadraticCurveTo(x + s * 0.64, y + s * 0.22, x + s * 0.16, y + s * 0.24);
      ctx.lineTo(x + s * 0.24, y + s * 0.82);
      ctx.lineTo(x, y + s * 0.58);
      ctx.lineTo(x - s * 0.24, y + s * 0.82);
      ctx.lineTo(x - s * 0.16, y + s * 0.24);
      ctx.quadraticCurveTo(x - s * 0.64, y + s * 0.22, x - s * 0.96, y - s * 0.18);
      ctx.quadraticCurveTo(x - s * 0.62, y - s * 0.44, x - s * 0.16, y - s * 0.12);
      ctx.quadraticCurveTo(x - s * 0.18, y - s * 0.45, x, y - s * 0.88);
      ctx.closePath();
      ctx.fill();
    } else if (icon === 'boat') {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.84, y + s * 0.22);
      ctx.quadraticCurveTo(x, y + s * 0.92, x + s * 0.84, y + s * 0.22);
      ctx.lineTo(x + s * 0.58, y + s * 0.22);
      ctx.quadraticCurveTo(x, y + s * 0.52, x - s * 0.58, y + s * 0.22);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x - s * 0.04, y - s * 0.86);
      ctx.quadraticCurveTo(x + s * 0.54, y - s * 0.34, x + s * 0.48, y + s * 0.16);
      ctx.lineTo(x - s * 0.04, y + s * 0.16);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x - s * 0.14, y - s * 0.64);
      ctx.lineTo(x - s * 0.52, y + s * 0.16);
      ctx.lineTo(x - s * 0.14, y + s * 0.16);
      ctx.closePath();
      ctx.fill();
    } else if (icon === 'rocket') {
      ctx.beginPath();
      ctx.moveTo(x, y - s * 0.96);
      ctx.quadraticCurveTo(x + s * 0.48, y - s * 0.35, x + s * 0.36, y + s * 0.44);
      ctx.lineTo(x + s * 0.66, y + s * 0.72);
      ctx.lineTo(x + s * 0.26, y + s * 0.64);
      ctx.lineTo(x, y + s * 0.92);
      ctx.lineTo(x - s * 0.26, y + s * 0.64);
      ctx.lineTo(x - s * 0.66, y + s * 0.72);
      ctx.lineTo(x - s * 0.36, y + s * 0.44);
      ctx.quadraticCurveTo(x - s * 0.48, y - s * 0.35, x, y - s * 0.96);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(x, y - s * 0.16, s * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (icon === 'crown') {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.78, y + s * 0.54);
      ctx.lineTo(x - s * 0.86, y - s * 0.32);
      ctx.lineTo(x - s * 0.36, y + s * 0.08);
      ctx.lineTo(x, y - s * 0.72);
      ctx.lineTo(x + s * 0.36, y + s * 0.08);
      ctx.lineTo(x + s * 0.86, y - s * 0.32);
      ctx.lineTo(x + s * 0.78, y + s * 0.54);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x - s * 0.74, y + s * 0.62, s * 1.48, s * 0.18);
    } else if (icon === 'lotus') {
      const petals = [
        [0, -0.1, 0.28, 0.82, 0],
        [-0.38, 0.06, 0.24, 0.72, -0.48],
        [0.38, 0.06, 0.24, 0.72, 0.48],
        [-0.62, 0.28, 0.22, 0.6, -0.92],
        [0.62, 0.28, 0.22, 0.6, 0.92]
      ];
      petals.forEach(([ox, oy, rx, ry, rot]) => {
        ctx.save();
        ctx.translate(x + ox * s, y + oy * s);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * s, ry * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    } else if (icon === 'cat') {
      ctx.beginPath();
      ctx.arc(x, y + s * 0.14, s * 0.66, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - s * 0.58, y - s * 0.12);
      ctx.lineTo(x - s * 0.64, y - s * 0.84);
      ctx.lineTo(x - s * 0.1, y - s * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + s * 0.58, y - s * 0.12);
      ctx.lineTo(x + s * 0.64, y - s * 0.84);
      ctx.lineTo(x + s * 0.1, y - s * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(x - s * 0.24, y + s * 0.06, s * 0.1, 0, Math.PI * 2);
      ctx.arc(x + s * 0.24, y + s * 0.06, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.1, s * 0.1);
      ctx.beginPath();
      ctx.arc(x, y + s * 0.26, s * 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }

  /**
   * 浮雕立体造型图标绘制（带微投影增强层次感）
   */
  function drawTokenIcon(ctx, icon, x, y, s, fillColor, accentColor) {
    ctx.save();
    ctx.shadowColor = 'rgba(12, 6, 2, 0.42)';
    ctx.shadowBlur = Math.max(1.5, s * 0.24);
    ctx.shadowOffsetX = s * 0.06;
    ctx.shadowOffsetY = s * 0.10;
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = accentColor || fillColor;
    drawTokenIconShape(ctx, icon, x, y, s, accentColor);
    ctx.restore();
  }

  /**
   * 绘制单枚飞行棋棋子（全面对标五子棋高折射光学晶球与立体工艺）
   */
  function drawStyledTokenCore(ctx, x, y, r, playerId, styleId, isMovable, pulse) {
    const pl = PLAYERS[playerId] || PLAYERS[0];
    const st = PIECE_STYLES[resolvePieceStyle(styleId)] || PIECE_STYLES.glaze_plane;

    ctx.save();

    // 可移动脉冲金环
    if (isMovable) {
      const ringR = r * (1.20 + pulse * 0.22);
      ctx.strokeStyle = `rgba(255, 224, 130, ${0.58 + pulse * 0.40})`;
      ctx.lineWidth = Math.max(2.0, r * 0.18);
      ctx.beginPath();
      ctx.arc(x, y, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 1. 双层地面投影（柔光暗影 + 彩色透光焦散影）
    const offX = r * 0.14;
    const offY = r * 0.20;
    const shGrad = ctx.createRadialGradient(
      x + offX, y + offY, r * 0.15,
      x + offX, y + offY, r * 1.18
    );
    shGrad.addColorStop(0, 'rgba(14, 8, 3, 0.50)');
    shGrad.addColorStop(0.68, 'rgba(14, 8, 3, 0.22)');
    shGrad.addColorStop(1, 'rgba(14, 8, 3, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(x + offX, y + offY, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    if (st.material === 'crystal' || st.material === 'stardust' || st.material === 'glaze' || st.material === 'candy') {
      const caust = ctx.createRadialGradient(
        x + offX * 1.35, y + offY * 1.35, 0,
        x + offX * 1.35, y + offY * 1.35, r * 0.68
      );
      caust.addColorStop(0, hexToRgba(pl.light, 0.48));
      caust.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caust;
      ctx.beginPath();
      ctx.arc(x + offX * 1.35, y + offY * 1.35, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }

    let iconFill = '#fffaf0';
    let iconAccent = pl.dark;

    if (st.material === 'crystal' || st.material === 'stardust' || st.material === 'glaze' || st.material === 'candy') {
      const isStar = st.material === 'stardust';
      const isCrystal = st.material === 'crystal' || isStar;

      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();

      // 2. 半透明晶石/琉璃折射球体基底
      const bodyGrad = ctx.createRadialGradient(
        x - r * 0.28, y - r * 0.30, r * 0.04,
        x, y, r * 1.02
      );
      if (isStar) {
        bodyGrad.addColorStop(0.0, hexToRgba(pl.light, 0.82));
        bodyGrad.addColorStop(0.42, hexToRgba(pl.color, 0.88));
        bodyGrad.addColorStop(0.80, hexToRgba(pl.dark, 0.95));
        bodyGrad.addColorStop(1.0, 'rgba(14, 10, 24, 0.98)');
      } else if (st.material === 'candy') {
        bodyGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.88)');
        bodyGrad.addColorStop(0.28, hexToRgba(pl.light, 0.86));
        bodyGrad.addColorStop(0.76, hexToRgba(pl.color, 0.92));
        bodyGrad.addColorStop(1.0, hexToRgba(pl.dark, 0.96));
      } else {
        bodyGrad.addColorStop(0.0, hexToRgba(pl.light, 0.78));
        bodyGrad.addColorStop(0.46, hexToRgba(pl.color, 0.84));
        bodyGrad.addColorStop(0.84, hexToRgba(pl.dark, 0.93));
        bodyGrad.addColorStop(1.0, hexToRgba(pl.dark, 0.98));
      }
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);

      // 3. 右下内部月牙焦散聚光弧
      ctx.save();
      ctx.translate(x + r * 0.27, y + r * 0.29);
      ctx.rotate(-Math.PI / 4);
      ctx.scale(1.18, 0.78);
      const caustGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.62);
      caustGrad.addColorStop(0, hexToRgba(pl.light, 0.86));
      caustGrad.addColorStop(0.55, hexToRgba(pl.light, 0.34));
      caustGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caustGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4. 天然微冰裂纹（彩晶 / 星河）
      if (isCrystal) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
        ctx.lineWidth = Math.max(0.7, r * 0.048);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - r * 0.48, y - r * 0.12);
        ctx.quadraticCurveTo(x - r * 0.05, y + r * 0.08, x + r * 0.38, y - r * 0.22);
        ctx.moveTo(x - r * 0.16, y + r * 0.40);
        ctx.quadraticCurveTo(x + r * 0.12, y + r * 0.12, x + r * 0.44, y + r * 0.18);
        ctx.stroke();
      }

      // 5. 星河碎金点缀
      if (isStar) {
        const stars = [[-0.44, -0.32], [0.46, -0.24], [-0.48, 0.28], [0.38, 0.44], [0.06, -0.54], [0.52, 0.08]];
        ctx.fillStyle = 'rgba(255, 236, 162, 0.86)';
        stars.forEach(([sx, sy], idx) => {
          ctx.beginPath();
          ctx.arc(x + sx * r, y + sy * r, Math.max(0.8, r * (idx % 2 === 0 ? 0.07 : 0.05)), 0, Math.PI * 2);
          ctx.fill();
        });
        iconFill = '#ffebad';
        iconAccent = '#24140a';
      }

      // 6. 底缘菲涅尔内反射亮弧
      ctx.beginPath();
      ctx.arc(x, y, r * 0.88, Math.PI * 0.06, Math.PI * 0.44);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
      ctx.lineWidth = Math.max(1.0, r * 0.075);
      ctx.lineCap = 'round';
      ctx.stroke();

      // 7. 左上弧面玻璃窗主高光 + 钻芒星点
      ctx.save();
      ctx.translate(x - r * 0.34, y - r * 0.34);
      ctx.rotate(-Math.PI / 4);
      ctx.scale(1.22, 0.60);
      const glassSpec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.38);
      glassSpec.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
      glassSpec.addColorStop(0.54, 'rgba(255, 255, 255, 0.50)');
      glassSpec.addColorStop(0.86, 'rgba(255, 255, 255, 0.12)');
      glassSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glassSpec;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const glintX = x - r * 0.44;
      const glintY = y - r * 0.42;
      const glintGrad = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, r * 0.14);
      glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      glintGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.45)');
      glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glintGrad;
      ctx.beginPath();
      ctx.arc(glintX, glintY, r * 0.14, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // 8. 渐变晶莹包边
      const rimGrad = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      rimGrad.addColorStop(0, isMovable ? '#fff3be' : (isStar ? '#f7d98e' : 'rgba(255, 255, 255, 0.82)'));
      rimGrad.addColorStop(0.5, isMovable ? '#f5cf74' : hexToRgba(pl.dark, 0.78));
      rimGrad.addColorStop(1, hexToRgba(pl.dark, 0.90));
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = isMovable ? 2.1 : Math.max(1.1, r * 0.075);
      ctx.beginPath();
      ctx.arc(x, y, r - 0.4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (st.material === 'enamel' || st.material === 'jade_gold') {
      // 立体暖白珐琅 / 温润玉雕 + 阵营彩釉外环 + 鎏金细圈
      const outerGrad = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      outerGrad.addColorStop(0, pl.light);
      outerGrad.addColorStop(0.45, pl.color);
      outerGrad.addColorStop(1, pl.dark);
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      const innerGrad = ctx.createRadialGradient(x - r * 0.25, y - r * 0.28, r * 0.05, x, y, r * 0.82);
      if (st.material === 'jade_gold') {
        innerGrad.addColorStop(0, '#f8fdfa');
        innerGrad.addColorStop(0.6, '#dff0e7');
        innerGrad.addColorStop(1, '#b6d5c6');
      } else {
        innerGrad.addColorStop(0, '#fffdf7');
        innerGrad.addColorStop(0.6, '#f6ebd6');
        innerGrad.addColorStop(1, '#dfc8a0');
      }
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.79, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#dfb972';
      ctx.lineWidth = Math.max(1.1, r * 0.08);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.95, 0, Math.PI * 2);
      ctx.stroke();

      iconFill = pl.color;
      iconAccent = '#fffaf0';
    } else if (st.material === 'lacquer_gold') {
      // 黑金大漆 + 阵营彩环 + 描金丝边
      const outerGrad = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      outerGrad.addColorStop(0, pl.light);
      outerGrad.addColorStop(0.5, pl.color);
      outerGrad.addColorStop(1, pl.dark);
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      const darkGrad = ctx.createRadialGradient(x - r * 0.26, y - r * 0.28, r * 0.06, x, y, r * 0.80);
      darkGrad.addColorStop(0, '#543c2c');
      darkGrad.addColorStop(0.55, '#2a1b12');
      darkGrad.addColorStop(1, '#120b07');
      ctx.fillStyle = darkGrad;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.78, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e7c57c';
      ctx.lineWidth = Math.max(1.1, r * 0.08);
      ctx.stroke();

      iconFill = '#f7d992';
      iconAccent = '#1e120a';
    }

    // 绘制立体浮雕造型图案
    drawTokenIcon(ctx, st.icon, x, y, r * 0.58, iconFill, iconAccent);

    ctx.restore();
  }

  class LudoBoardRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);

      this.size = 520;
      this.pad = 16;
      this.cell = 32;
      this.frameWidth = 12;
      this.boardTex = null;

      this.pieceStyles = ['glaze_plane', 'glaze_plane', 'glaze_plane', 'glaze_plane'];
      this.state = null;
      this.movablePlanes = [];
      this.activePlayer = 0;
      this.anim = null;

      this._rafId = null;
      this._startLoop();
    }

    setPieceStyles(styles) {
      if (Array.isArray(styles) && styles.length === 4) {
        this.pieceStyles = styles.map(resolvePieceStyle);
      }
    }

    syncState(state, movablePlanes) {
      this.state = state;
      this.movablePlanes = movablePlanes || [];
      this.activePlayer = state ? state.currentPlayer : 0;
    }

    setAnim(anim) {
      this.anim = anim;
    }

    resize(availW, availH) {
      const s = Math.max(280, Math.floor(Math.min(availW, availH)));
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.size = s;
      this.canvas.width = Math.round(s * this.dpr);
      this.canvas.height = Math.round(s * this.dpr);
      this.canvas.style.width = s + 'px';
      this.canvas.style.height = s + 'px';

      this.frameWidth = Math.max(9, Math.round(s * 0.024));
      this.pad = Math.max(14, Math.round(s * 0.038));
      this.cell = (s - this.pad * 2) / GRID_SIZE;
      this._rebuildBoardTexture();
    }

    _cellCenter(r, c) {
      return {
        x: this.pad + (c + 0.5) * this.cell,
        y: this.pad + (r + 0.5) * this.cell
      };
    }

    hitTestMovablePlane(px, py) {
      if (!this.state || !this.movablePlanes.length) return -1;
      const pid = this.state.currentPlayer;
      const seat = this.state.seats[pid];
      let bestPlane = -1;
      let bestDist = this.cell * 0.92;

      for (const pIdx of this.movablePlanes) {
        const st = seat.planes[pIdx];
        const [r, c] = getCoordForStep(pid, pIdx, st);
        const pt = this._cellCenter(r, c);
        const d = Math.hypot(px - pt.x, py - pt.y);
        if (d < bestDist) {
          bestDist = d;
          bestPlane = pIdx;
        }
      }
      return bestPlane;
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

    /**
     * 对标五子棋：程序化金丝榧木底板 + 45° 榫卯实木框 + 立体珐琅航道与雕花机库
     */
    _rebuildBoardTexture() {
      const dpr = this.dpr;
      const ps = Math.round(this.size * dpr);
      if (ps <= 0) return;

      const off = document.createElement('canvas');
      off.width = ps;
      off.height = ps;
      const bctx = off.getContext('2d');

      const fw = Math.round(this.frameWidth * dpr);
      const radius = Math.round(16 * dpr);

      bctx.save();
      this._roundRect(bctx, 0, 0, ps, ps, radius);
      bctx.clip();

      // 1. 紫檀实木榫卯外框
      const frameGrad = bctx.createLinearGradient(0, 0, ps, ps);
      frameGrad.addColorStop(0, '#4a2c19');
      frameGrad.addColorStop(0.5, '#311c10');
      frameGrad.addColorStop(1, '#1d1008');
      bctx.fillStyle = frameGrad;
      bctx.fillRect(0, 0, ps, ps);

      bctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
      bctx.lineWidth = Math.max(1, 1.2 * dpr);
      [
        [0, 0, fw, fw],
        [ps, 0, ps - fw, fw],
        [0, ps, fw, ps - fw],
        [ps, ps, ps - fw, ps - fw]
      ].forEach(([x1, y1, x2, y2]) => {
        bctx.beginPath();
        bctx.moveTo(x1, y1);
        bctx.lineTo(x2, y2);
        bctx.stroke();
      });

      this._roundRect(bctx, 0.75 * dpr, 0.75 * dpr, ps - 1.5 * dpr, ps - 1.5 * dpr, radius);
      bctx.strokeStyle = 'rgba(235, 198, 140, 0.25)';
      bctx.lineWidth = 1.2 * dpr;
      bctx.stroke();

      // 2. 像素级温润宣木/金丝榧木底板纹理
      const innerW = ps - fw * 2;
      if (innerW > 0) {
        const surfImg = bctx.createImageData(innerW, innerW);
        const data = surfImg.data;
        for (let py = 0; py < innerW; py++) {
          const ny = py / innerW;
          const yDrift = Math.sin(ny * 3.6) * 0.004 + Math.sin(ny * 9.0) * 0.0014;
          for (let px = 0; px < innerW; px++) {
            const nx = px / innerW;
            const light = 1.04 - (nx * 0.07 + ny * 0.09);
            const microNoise = (((px * 73856093) ^ (py * 19349663)) & 255) / 255.0 - 0.5;
            const u = nx + yDrift;
            const grainPhase = u * 44.0 + Math.sin(u * 12.0) * 1.15 + Math.sin(ny * 4.0 + u * 18.0) * 0.16;
            const lateWood = Math.pow(Math.sin(grainPhase * Math.PI * 2) * 0.5 + 0.5, 4.5);
            const fineSilk = Math.sin(u * 340.0 + ny * 16.0) * 0.5 + 0.5;

            const r = (232 - lateWood * 10.5 + fineSilk * 3.2 + microNoise * 2.8) * light;
            const g = (206 - lateWood * 10.0 + fineSilk * 2.8 + microNoise * 2.4) * light;
            const b = (162 - lateWood * 8.5 + fineSilk * 2.0 + microNoise * 2.0) * light;

            const p = (py * innerW + px) * 4;
            data[p] = r < 0 ? 0 : r > 255 ? 255 : r;
            data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
            data[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
            data[p + 3] = 255;
          }
        }
        bctx.putImageData(surfImg, fw, fw);

        bctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
        bctx.lineWidth = 2.0 * dpr;
        bctx.strokeRect(fw + dpr, fw + dpr, innerW - 2 * dpr, innerW - 2 * dpr);

        bctx.strokeStyle = 'rgba(232, 196, 134, 0.50)';
        bctx.lineWidth = 1.0 * dpr;
        bctx.strokeRect(fw, fw, innerW, innerW);
      }

      bctx.scale(dpr, dpr);
      const ctx = bctx;
      const cs = this.cell;

      // 3. 四角停机坪（雕花漆金珐琅机库 + 3D 凹槽停机位）
      const hangars = [
        { pid: 0, r: 0, c: 0 },
        { pid: 1, r: 0, c: 11 },
        { pid: 2, r: 11, c: 11 },
        { pid: 3, r: 11, c: 0 }
      ];
      hangars.forEach(({ pid, r, c }) => {
        const pl = PLAYERS[pid];
        const fx = c === 11 ? (this.pad + 11.45 * cs) : (this.pad + 0.15 * cs);
        const fy = r === 11 ? (this.pad + 11.45 * cs) : (this.pad + 0.15 * cs);
        const fwCss = cs * 3.4;

        // 外框阴影与渐变珐琅底
        ctx.save();
        ctx.shadowColor = 'rgba(24, 14, 6, 0.28)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
        const hGrad = ctx.createLinearGradient(fx, fy, fx + fwCss, fy + fwCss);
        hGrad.addColorStop(0, pl.color);
        hGrad.addColorStop(1, pl.dark);
        ctx.fillStyle = hGrad;
        this._roundRect(ctx, fx, fy, fwCss, fwCss, 12);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = 'rgba(242, 214, 152, 0.65)';
        ctx.lineWidth = 1.4;
        this._roundRect(ctx, fx + 0.7, fy + 0.7, fwCss - 1.4, fwCss - 1.4, 11.5);
        ctx.stroke();

        // 温润宣白内庭
        const inset = cs * 0.25;
        const innerGrad = ctx.createLinearGradient(fx + inset, fy + inset, fx + fwCss - inset, fy + fwCss - inset);
        innerGrad.addColorStop(0, '#fcf7eb');
        innerGrad.addColorStop(1, '#eadbc0');
        ctx.fillStyle = innerGrad;
        this._roundRect(ctx, fx + inset, fy + inset, fwCss - inset * 2, fwCss - inset * 2, 9);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(pl.dark, 0.26);
        ctx.lineWidth = 1;
        ctx.stroke();

        // 中央淡雅篆韵水印字
        ctx.fillStyle = hexToRgba(pl.color, 0.13);
        ctx.font = `700 ${Math.round(cs * 1.05)}px "Songti SC", "STSong", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pl.short, fx + fwCss / 2, fy + fwCss / 2 + 1);

        // 4 个 3D 凹槽停机位
        pl.hangarSlots.forEach(([sr, sc]) => {
          const pt = this._cellCenter(sr, sc);
          const srR = cs * 0.37;
          const slotGrad = ctx.createRadialGradient(
            pt.x + srR * 0.22, pt.y + srR * 0.24, srR * 0.08,
            pt.x, pt.y, srR
          );
          slotGrad.addColorStop(0, '#fffcf4');
          slotGrad.addColorStop(0.65, hexToRgba(pl.light, 0.72));
          slotGrad.addColorStop(1, hexToRgba(pl.color, 0.42));
          ctx.fillStyle = slotGrad;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, srR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = hexToRgba(pl.dark, 0.48);
          ctx.lineWidth = 1.25;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, srR * 0.88, Math.PI * 0.12, Math.PI * 0.46);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        });
      });

      // 4. 超级飞跃虚线航道（带柔和发光底）
      PLAYERS.forEach((pl) => {
        const startIdx = getRingIndex(pl.id, SUPER_FLY_START_STEP);
        const endIdx = getRingIndex(pl.id, SUPER_FLY_END_STEP);
        const [sr, sc] = OUTER_PATH[startIdx];
        const [er, ec] = OUTER_PATH[endIdx];
        const p1 = this._cellCenter(sr, sc);
        const p2 = this._cellCenter(er, ec);

        ctx.save();
        ctx.strokeStyle = hexToRgba(pl.light, 0.48);
        ctx.lineWidth = Math.max(4.5, cs * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.strokeStyle = pl.color;
        ctx.lineWidth = Math.max(2.2, cs * 0.085);
        ctx.setLineDash([cs * 0.22, cs * 0.15]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.fillStyle = pl.color;
        ctx.strokeStyle = '#fff9eb';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cs * 0.28, 0);
        ctx.lineTo(-cs * 0.16, -cs * 0.18);
        ctx.lineTo(-cs * 0.08, 0);
        ctx.lineTo(-cs * 0.16, cs * 0.18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // 5. 52 格外环立体珐琅格
      OUTER_PATH.forEach(([r, c], ringIdx) => {
        const colorIdx = getTileColor(ringIdx);
        const pl = PLAYERS[colorIdx];
        const x = this.pad + c * cs + 1.4;
        const y = this.pad + r * cs + 1.4;
        const w = cs - 2.8;
        const rad = Math.max(4.5, cs * 0.18);

        const tGrad = ctx.createLinearGradient(x, y, x + w, y + w);
        tGrad.addColorStop(0, hexToRgba(pl.light, 0.92));
        tGrad.addColorStop(0.24, pl.color);
        tGrad.addColorStop(1, pl.dark);
        ctx.fillStyle = tGrad;
        this._roundRect(ctx, x, y, w, w, rad);
        ctx.fill();

        // 顶部玻璃釉光倒角
        const gloss = ctx.createLinearGradient(x, y, x, y + w * 0.55);
        gloss.addColorStop(0, 'rgba(255, 253, 246, 0.36)');
        gloss.addColorStop(1, 'rgba(255, 253, 246, 0.02)');
        ctx.fillStyle = gloss;
        this._roundRect(ctx, x + 1.2, y + 1.2, w - 2.4, (w - 2.4) * 0.48, Math.max(3, rad - 1));
        ctx.fill();

        ctx.strokeStyle = 'rgba(30, 18, 10, 0.42)';
        ctx.lineWidth = 1;
        this._roundRect(ctx, x, y, w, w, rad);
        ctx.stroke();

        const isSuperStart = PLAYERS.some((p) => getRingIndex(p.id, SUPER_FLY_START_STEP) === ringIdx);
        if (isSuperStart) {
          const pt = this._cellCenter(r, c);
          ctx.fillStyle = 'rgba(255, 244, 200, 0.94)';
          ctx.font = `700 ${Math.round(cs * 0.44)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', pt.x, pt.y + 0.5);
        }
      });

      // 6. 四方起飞格（立体玉碟印记）
      PLAYERS.forEach((pl) => {
        const [r, c] = pl.launchpad;
        const pt = this._cellCenter(r, c);
        const rad = cs * 0.42;
        const lpGrad = ctx.createRadialGradient(pt.x - rad * 0.25, pt.y - rad * 0.28, rad * 0.1, pt.x, pt.y, rad);
        lpGrad.addColorStop(0, '#fffdf6');
        lpGrad.addColorStop(0.7, pl.light);
        lpGrad.addColorStop(1, pl.color);
        ctx.fillStyle = lpGrad;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pl.dark;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = pl.dark;
        ctx.font = `700 ${Math.max(9.5, Math.round(cs * 0.34))}px "Songti SC", "STSong", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('起', pt.x, pt.y + 0.6);
      });

      // 7. 终点专属航道（温润玉釉格 + 鎏金终格）
      PLAYERS.forEach((pl) => {
        pl.homeLane.forEach(([r, c], idx) => {
          const x = this.pad + c * cs + 1.8;
          const y = this.pad + r * cs + 1.8;
          const w = cs - 3.6;
          const rad = Math.max(4, cs * 0.18);
          const isFinish = idx === pl.homeLane.length - 1;

          const laneGrad = ctx.createLinearGradient(x, y, x + w, y + w);
          if (isFinish) {
            laneGrad.addColorStop(0, pl.color);
            laneGrad.addColorStop(1, pl.dark);
          } else {
            laneGrad.addColorStop(0, '#fffbf2');
            laneGrad.addColorStop(1, pl.light);
          }
          ctx.fillStyle = laneGrad;
          this._roundRect(ctx, x, y, w, w, rad);
          ctx.fill();
          ctx.strokeStyle = isFinish ? '#f2cf84' : pl.color;
          ctx.lineWidth = isFinish ? 1.8 : 1.2;
          ctx.stroke();

          if (isFinish) {
            const pt = this._cellCenter(r, c);
            ctx.fillStyle = '#fff5d6';
            ctx.font = `700 ${Math.round(cs * 0.38)}px "Songti SC", "STSong", serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('终', pt.x, pt.y + 0.6);
          }
        });
      });

      // 8. 中央「雅」字鎏金罗盘徽章
      const cx = this.pad + 7.5 * cs;
      const cy = this.pad + 7.5 * cs;
      const medR = cs * 0.66;
      const medGrad = ctx.createRadialGradient(cx - medR * 0.25, cy - medR * 0.28, medR * 0.1, cx, cy, medR);
      medGrad.addColorStop(0, '#4a3322');
      medGrad.addColorStop(0.65, '#26180f');
      medGrad.addColorStop(1, '#140c07');
      ctx.fillStyle = medGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, medR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e7c57c';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(231, 197, 124, 0.42)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(cx, cy, medR * 0.80, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#f5d896';
      ctx.font = `700 ${Math.round(cs * 0.46)}px "Songti SC", "STSong", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('雅', cx, cy + 1);

      bctx.restore();
      this.boardTex = off;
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
        ctx.drawImage(this.boardTex, 0, 0, this.size, this.size);
      }

      if (!this.state) {
        ctx.restore();
        return;
      }

      const stacks = new Map();
      for (let pid = 0; pid < 4; pid++) {
        const seat = this.state.seats[pid];
        if (seat.type === 'off') continue;
        for (let i = 0; i < 4; i++) {
          if (this.anim && this.anim.playerId === pid && this.anim.planeIdx === i) continue;
          const st = seat.planes[i];
          const [r, c] = getCoordForStep(pid, i, st);
          const key = `${pid}_${r.toFixed(2)}_${c.toFixed(2)}`;
          if (!stacks.has(key)) stacks.set(key, { pid, r, c, planes: [] });
          stacks.get(key).planes.push(i);
        }
      }

      const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);

      stacks.forEach((group) => {
        const pt = this._cellCenter(group.r, group.c);
        const isMovable = group.pid === this.activePlayer &&
          group.planes.some((idx) => this.movablePlanes.includes(idx));
        const isFinished = this.state.seats[group.pid].planes[group.planes[0]] >= FINISH_STEP;
        this._drawPlaneToken(ctx, pt.x, pt.y, group.pid, group.planes.length, isMovable, isFinished, pulse, 1);
      });

      if (this.anim) {
        const t = Math.min(1, (now - this.anim.start) / this.anim.duration);
        const ease = 1 - Math.pow(1 - t, 2.6);
        const p1 = this._cellCenter(this.anim.fromCoord[0], this.anim.fromCoord[1]);
        const p2 = this._cellCenter(this.anim.toCoord[0], this.anim.toCoord[1]);
        const ax = p1.x + (p2.x - p1.x) * ease;
        const ay = p1.y + (p2.y - p1.y) * ease;
        const arcHeight = this.anim.mode === 'fly' ? this.cell * 1.4 : (this.anim.mode === 'jump' ? this.cell * 0.75 : this.cell * 0.35);
        const lift = Math.sin(t * Math.PI) * arcHeight;
        const scale = 1 + Math.sin(t * Math.PI) * (this.anim.mode === 'fly' ? 0.35 : 0.16);
        this._drawPlaneToken(ctx, ax, ay - lift, this.anim.playerId, 1, false, false, 0, scale);
      }

      ctx.restore();
    }

    _drawPlaneToken(ctx, x, y, playerId, stackCount, isMovable, isFinished, pulse, scale) {
      const r = this.cell * 0.40 * (scale || 1);
      const styleId = this.pieceStyles[playerId] || 'glaze_plane';
      drawStyledTokenCore(ctx, x, y, r, playerId, styleId, isMovable, pulse);

      ctx.save();
      if (stackCount > 1) {
        const bx = x + r * 0.72;
        const by = y - r * 0.72;
        const badgeGrad = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, r * 0.46);
        badgeGrad.addColorStop(0, '#3d2a1c');
        badgeGrad.addColorStop(1, '#140d08');
        ctx.fillStyle = badgeGrad;
        ctx.beginPath();
        ctx.arc(bx, by, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ecc982';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.fillStyle = '#fff6e0';
        ctx.font = `700 ${Math.max(9, Math.round(r * 0.62))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`×${stackCount}`, bx, by + 0.5);
      } else if (isFinished) {
        ctx.fillStyle = '#ffe58f';
        ctx.font = `700 ${Math.max(9, Math.round(r * 0.62))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', x + r * 0.7, y - r * 0.7);
      }
      ctx.restore();
    }
  }

  const _previewCache = new Map();
  function getPiecePreviewDataURL(styleId, playerId = 0, sizeCss = 44) {
    const key = `${resolvePieceStyle(styleId)}_${playerId}_${sizeCss}`;
    if (_previewCache.has(key)) return _previewCache.get(key);
    const dpr = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sizeCss * dpr);
    canvas.height = Math.round(sizeCss * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    drawStyledTokenCore(ctx, sizeCss * 0.48, sizeCss * 0.47, sizeCss * 0.39, playerId, styleId, false, 0);
    const url = canvas.toDataURL('image/png');
    _previewCache.set(key, url);
    return url;
  }

  LudoBoardRenderer.PIECE_STYLES = PIECE_STYLES;
  LudoBoardRenderer.PIECE_STYLE_ORDER = PIECE_STYLE_ORDER;
  LudoBoardRenderer.PIECE_PRESETS = PIECE_PRESETS;
  LudoBoardRenderer.resolvePieceStyle = resolvePieceStyle;
  LudoBoardRenderer.getPiecePreviewDataURL = getPiecePreviewDataURL;
  global.LudoBoardRenderer = LudoBoardRenderer;
})(window);

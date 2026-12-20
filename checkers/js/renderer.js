/**
 * 雅韵跳棋 - 六角星盘与 8 款国风琉璃弹珠渲染引擎（对标五子棋工艺升级版）
 * 支持：离屏缓存程序化紫檀木纹 + 45° 榫卯实木框、金丝暖木镶嵌六芒星、121 个 3D 木雕凹槽棋孔、
 *       8 款高折射玻璃/水晶/玉石/青花/鎏金/明珠/黑曜/宫灯弹珠、彩色焦散投影与多段连跳弧线动画
 */
(function (global) {
  'use strict';

  const { PLAYERS, DIRS, BOARD_CELLS, CELL_MAP, cellKey } = global.CheckersRules;

  const MARBLE_STYLES = {
    cat_eye:     { name: '猫眼琉璃', tag: '经典' },
    jade_bead:   { name: '翡翠宝珠', tag: '温润' },
    crystal_gem: { name: '多面晶钻', tag: '璀璨' },
    porcelain:   { name: '青花瓷珠', tag: '雅器' },
    gold_inlay:  { name: '鎏金祥云', tag: '华贵' },
    pearl:       { name: '南海明珠', tag: '柔光' },
    obsidian:    { name: '星耀黑曜', tag: '深邃' },
    lantern:     { name: '宫灯花球', tag: '喜庆' }
  };

  const MARBLE_STYLE_ORDER = [
    'cat_eye', 'jade_bead', 'crystal_gem', 'porcelain',
    'gold_inlay', 'pearl', 'obsidian', 'lantern'
  ];

  const MARBLE_PRESETS = [
    { name: '经典猫眼', styles: ['cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye'] },
    { name: '温润玉珠', styles: ['jade_bead', 'jade_bead', 'jade_bead', 'jade_bead', 'jade_bead', 'jade_bead'] },
    { name: '璀璨晶钻', styles: ['crystal_gem', 'crystal_gem', 'crystal_gem', 'crystal_gem', 'crystal_gem', 'crystal_gem'] },
    { name: '百宝混搭', styles: ['cat_eye', 'gold_inlay', 'crystal_gem', 'porcelain', 'jade_bead', 'lantern'] }
  ];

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

  /**
   * 绘制单枚跳棋弹珠（全面对标五子棋高折射玻璃/晶石球光学渲染模型）
   */
  function drawMarbleToken(ctx, x, y, radius, styleId, playerId, scale) {
    const pl = PLAYERS[playerId] || PLAYERS[0];
    const r = radius * (scale || 1);
    const st = MARBLE_STYLES[styleId] ? styleId : 'cat_eye';

    ctx.save();
    ctx.translate(x, y);

    // 1. 双层地面投影（柔光暗影 + 彩色透光焦散光斑）
    const offX = r * 0.16;
    const offY = r * 0.22;
    const shGrad = ctx.createRadialGradient(offX, offY, r * 0.14, offX, offY, r * 1.22);
    shGrad.addColorStop(0, 'rgba(6, 3, 1, 0.58)');
    shGrad.addColorStop(0.66, 'rgba(6, 3, 1, 0.26)');
    shGrad.addColorStop(1, 'rgba(6, 3, 1, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(offX, offY, r * 1.22, 0, Math.PI * 2);
    ctx.fill();

    if (st !== 'porcelain' && st !== 'pearl') {
      const caust = ctx.createRadialGradient(offX * 1.35, offY * 1.35, 0, offX * 1.35, offY * 1.35, r * 0.72);
      caust.addColorStop(0, hexToRgba(pl.light, st === 'obsidian' ? 0.34 : 0.52));
      caust.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caust;
      ctx.beginPath();
      ctx.arc(offX * 1.35, offY * 1.35, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 裁剪至球体内部，绘制半透明折射球体与内部工艺
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(-r * 0.30, -r * 0.32, r * 0.04, 0, 0, r * 1.03);
    if (st === 'obsidian') {
      grad.addColorStop(0.0, 'rgba(116, 122, 134, 0.88)');
      grad.addColorStop(0.42, 'rgba(34, 36, 44, 0.94)');
      grad.addColorStop(0.80, hexToRgba(pl.dark, 0.96));
      grad.addColorStop(1.0, hexToRgba(pl.color, 0.98));
    } else if (st === 'porcelain') {
      grad.addColorStop(0.0, '#ffffff');
      grad.addColorStop(0.45, '#f7f1e3');
      grad.addColorStop(0.82, '#e2d5bc');
      grad.addColorStop(1.0, hexToRgba(pl.color, 0.92));
    } else if (st === 'pearl') {
      grad.addColorStop(0.0, '#ffffff');
      grad.addColorStop(0.32, hexToRgba(pl.light, 0.95));
      grad.addColorStop(0.74, hexToRgba(pl.color, 0.90));
      grad.addColorStop(1.0, hexToRgba(pl.dark, 0.95));
    } else if (st === 'jade_bead') {
      grad.addColorStop(0.0, hexToRgba(pl.light, 0.80));
      grad.addColorStop(0.48, hexToRgba(pl.color, 0.84));
      grad.addColorStop(0.85, hexToRgba(pl.dark, 0.92));
      grad.addColorStop(1.0, hexToRgba(pl.dark, 0.98));
    } else {
      grad.addColorStop(0.0, hexToRgba(pl.light, 0.78));
      grad.addColorStop(0.46, hexToRgba(pl.color, 0.85));
      grad.addColorStop(0.84, hexToRgba(pl.dark, 0.93));
      grad.addColorStop(1.0, hexToRgba(pl.dark, 0.98));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    // 3. 右下内部月牙焦散聚光弧（玻璃/晶石球灵魂光学特征）
    if (st !== 'porcelain') {
      ctx.save();
      ctx.translate(r * 0.27, r * 0.29);
      ctx.rotate(-Math.PI / 4);
      ctx.scale(1.18, 0.78);
      const caustGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.64);
      caustGrad.addColorStop(0, st === 'pearl' ? 'rgba(255, 248, 232, 0.72)' : hexToRgba(pl.light, 0.88));
      caustGrad.addColorStop(0.55, hexToRgba(pl.light, 0.34));
      caustGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = caustGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. 8 款弹珠专属内部工艺细节
    if (st === 'cat_eye') {
      // 丝绸猫眼折射光带
      ctx.save();
      ctx.rotate(-0.46);
      const ribbon = ctx.createLinearGradient(0, -r * 0.5, 0, r * 0.5);
      ribbon.addColorStop(0, 'rgba(255,255,255,0)');
      ribbon.addColorStop(0.36, hexToRgba(pl.light, 0.45));
      ribbon.addColorStop(0.50, 'rgba(255,255,255,0.88)');
      ribbon.addColorStop(0.64, hexToRgba(pl.light, 0.45));
      ribbon.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.94, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fillStyle = ribbon;
      ctx.fill();
      ctx.restore();
    } else if (st === 'jade_bead') {
      // 翡翠冰裂暗纹 + 温润玉晕
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = Math.max(0.75, r * 0.055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.46, -r * 0.10);
      ctx.quadraticCurveTo(-r * 0.04, r * 0.10, r * 0.38, -r * 0.22);
      ctx.moveTo(-r * 0.16, r * 0.40);
      ctx.quadraticCurveTo(r * 0.12, r * 0.10, r * 0.44, r * 0.18);
      ctx.stroke();
    } else if (st === 'crystal_gem') {
      // 多面宝石切面与明暗折射
      const sides = 6;
      for (let i = 0; i < sides; i++) {
        const a1 = (i * Math.PI * 2) / sides - Math.PI / 6;
        const a2 = ((i + 1) * Math.PI * 2) / sides - Math.PI / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a1) * r * 0.50, Math.sin(a1) * r * 0.50);
        ctx.lineTo(Math.cos(a2) * r * 0.50, Math.sin(a2) * r * 0.50);
        ctx.lineTo(Math.cos(a2) * r * 0.98, Math.sin(a2) * r * 0.98);
        ctx.lineTo(Math.cos(a1) * r * 0.98, Math.sin(a1) * r * 0.98);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.10)';
        ctx.fill();
      }
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides - Math.PI / 6;
        const px = Math.cos(a) * r * 0.50;
        const py = Math.sin(a) * r * 0.50;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = Math.max(0.8, r * 0.06);
      ctx.stroke();
    } else if (st === 'porcelain') {
      // 青花双环纹 + 中心花点
      ctx.strokeStyle = pl.color;
      ctx.lineWidth = Math.max(1.2, r * 0.12);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = hexToRgba(pl.color, 0.45);
      ctx.lineWidth = Math.max(0.7, r * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pl.dark;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.20, 0, Math.PI * 2);
      ctx.fill();
    } else if (st === 'gold_inlay') {
      // 鎏金双圈 + 金砂星点
      ctx.strokeStyle = '#f5d487';
      ctx.lineWidth = Math.max(1.2, r * 0.11);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 232, 168, 0.55)';
      ctx.lineWidth = Math.max(0.7, r * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffebad';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (st === 'pearl') {
      // 珍珠虹彩晕光
      const nacre = ctx.createRadialGradient(-r * 0.1, r * 0.18, r * 0.05, 0, 0, r * 0.85);
      nacre.addColorStop(0, 'rgba(255, 236, 246, 0.36)');
      nacre.addColorStop(0.5, 'rgba(218, 246, 255, 0.24)');
      nacre.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = nacre;
      ctx.fillRect(-r, -r, r * 2, r * 2);
    } else if (st === 'obsidian') {
      // 黑曜星尘碎金
      const stars = [[0.24, -0.20, 0.10], [-0.22, 0.26, 0.08], [0.32, 0.22, 0.07], [-0.36, -0.14, 0.06], [0.04, 0.38, 0.07]];
      ctx.fillStyle = 'rgba(255, 238, 182, 0.88)';
      for (const [sx, sy, sr] of stars) {
        ctx.beginPath();
        ctx.arc(sx * r, sy * r, Math.max(0.8, sr * r), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (st === 'lantern') {
      // 宫灯金丝花瓣纹
      ctx.strokeStyle = 'rgba(255, 234, 172, 0.82)';
      ctx.lineWidth = Math.max(1.0, r * 0.085);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, r * 0.32, r * 0.13, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffefba';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. 底缘菲涅尔内反射细亮弧
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.87, Math.PI * 0.06, Math.PI * 0.44);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.46)';
    ctx.lineWidth = Math.max(1.0, r * 0.085);
    ctx.lineCap = 'round';
    ctx.stroke();

    // 6. 左上高折射率弧面玻璃窗主高光 + 钻芒星点
    ctx.save();
    ctx.translate(-r * 0.34, -r * 0.34);
    ctx.rotate(-Math.PI / 4);
    ctx.scale(1.22, 0.60);
    const glassSpec = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.38);
    glassSpec.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    glassSpec.addColorStop(0.54, 'rgba(255, 255, 255, 0.56)');
    glassSpec.addColorStop(0.86, 'rgba(255, 255, 255, 0.12)');
    glassSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glassSpec;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const glintX = -r * 0.44;
    const glintY = -r * 0.42;
    const glintGrad = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, r * 0.15);
    glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    glintGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.48)');
    glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glintGrad;
    ctx.beginPath();
    ctx.arc(glintX, glintY, r * 0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 7. 渐变晶莹包边
    const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
    const goldEdge = st === 'porcelain' || st === 'gold_inlay' || st === 'lantern';
    rimGrad.addColorStop(0, goldEdge ? '#f7dfa2' : 'rgba(255, 255, 255, 0.78)');
    rimGrad.addColorStop(0.48, goldEdge ? '#cfa65c' : (st === 'obsidian' ? hexToRgba(pl.light, 0.78) : hexToRgba(pl.dark, 0.75)));
    rimGrad.addColorStop(1, hexToRgba(pl.dark, 0.88));
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.35, 0, Math.PI * 2);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(0.95, r * 0.085);
    ctx.stroke();

    ctx.restore();
  }

  const previewCache = new Map();
  function getMarblePreviewDataURL(styleId, playerId, size) {
    const sz = size || 44;
    const key = `${styleId}_${playerId}_${sz}`;
    if (previewCache.has(key)) return previewCache.get(key);
    const c = document.createElement('canvas');
    c.width = sz * 2;
    c.height = sz * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    drawMarbleToken(ctx, sz * 0.48, sz * 0.47, sz * 0.37, styleId, playerId, 1);
    const url = c.toDataURL('image/png');
    previewCache.set(key, url);
    return url;
  }

  class CheckersBoardRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 480;
      this.height = 480;
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.boardCache = null;

      this.state = null;
      this.selectedKey = null;
      this.validMoves = {};
      this.anim = null;
      this.marbleStyles = ['cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye'];
      this.pulsePhase = 0;

      this._startLoop();
    }

    setMarbleStyles(styles) {
      if (Array.isArray(styles) && styles.length === 6) {
        this.marbleStyles = styles.slice();
      }
    }

    resize(w, h) {
      const side = Math.max(260, Math.floor(Math.min(w, h)));
      this.width = side;
      this.height = side;
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.canvas.width = Math.round(side * this.dpr);
      this.canvas.height = Math.round(side * this.dpr);
      this.canvas.style.width = `${side}px`;
      this.canvas.style.height = `${side}px`;
      this._rebuildBoardCache();
      this.render();
    }

    syncState(state, selectedKey, validMoves) {
      this.state = state;
      this.selectedKey = selectedKey || null;
      this.validMoves = validMoves || {};
    }

    setAnim(anim) {
      this.anim = anim;
    }

    _getMetrics() {
      const cx = this.width / 2;
      const cy = this.height / 2;
      const unit = Math.min(this.width / 14.6, this.height / 15.8);
      const holeR = unit * 0.34;
      const marbleR = unit * 0.425;
      return { cx, cy, unit, holeR, marbleR };
    }

    _cellToPx(cell, m) {
      return {
        x: m.cx + cell.x * m.unit,
        y: m.cy + cell.y * m.unit
      };
    }

    hitTestCell(px, py) {
      const m = this._getMetrics();
      const maxDist = m.unit * 0.56;
      let bestKey = null;
      let bestD = maxDist;
      for (const cell of BOARD_CELLS) {
        const pos = this._cellToPx(cell, m);
        const d = Math.hypot(px - pos.x, py - pos.y);
        if (d < bestD) {
          bestD = d;
          bestKey = cell.key;
        }
      }
      return bestKey;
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
     * 对标五子棋：离屏缓存程序化紫檀木纹 + 45° 榫卯实木框 + 暖木镶嵌六芒星 + 3D 木雕凹槽棋孔
     */
    _rebuildBoardCache() {
      const dpr = this.dpr;
      const ps = Math.round(this.width * dpr);
      if (ps <= 0) return;

      const off = document.createElement('canvas');
      off.width = ps;
      off.height = ps;
      const bctx = off.getContext('2d');
      const fw = Math.round(Math.max(9, this.width * 0.026) * dpr);
      const radius = Math.round(20 * dpr);

      bctx.save();
      this._roundRect(bctx, 0, 0, ps, ps, radius);
      bctx.clip();

      // 1. 紫檀实木榫卯外框
      const frameGrad = bctx.createLinearGradient(0, 0, ps, ps);
      frameGrad.addColorStop(0, '#362118');
      frameGrad.addColorStop(0.5, '#22140e');
      frameGrad.addColorStop(1, '#130b08');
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
      bctx.strokeStyle = 'rgba(235, 198, 140, 0.24)';
      bctx.lineWidth = 1.2 * dpr;
      bctx.stroke();

      // 2. 像素级程序化紫檀沉香木纹底板
      const innerW = ps - fw * 2;
      if (innerW > 0) {
        const surfImg = bctx.createImageData(innerW, innerW);
        const data = surfImg.data;
        for (let py = 0; py < innerW; py++) {
          const ny = py / innerW;
          const yDrift = Math.sin(ny * 3.6) * 0.005 + Math.sin(ny * 9.2) * 0.0018;
          for (let px = 0; px < innerW; px++) {
            const nx = px / innerW;
            const light = 1.06 - (nx * 0.09 + ny * 0.11);
            const microNoise = (((px * 73856093) ^ (py * 19349663)) & 255) / 255.0 - 0.5;
            const u = nx + yDrift * 1.4;
            const phase = u * 44.0 + Math.sin(u * 10.5 + ny * 3.0) * 1.2;
            const ring = Math.pow(Math.sin(phase * Math.PI * 2) * 0.5 + 0.5, 3.6);
            const pore = Math.sin(u * 300.0 + ny * 38.0) * 0.5 + 0.5;

            const r = (62 - ring * 15 + pore * 4.5 + microNoise * 2.6) * light;
            const g = (41 - ring * 11 + pore * 2.8 + microNoise * 2.1) * light;
            const b = (30 - ring * 8 + pore * 2.2 + microNoise * 1.8) * light;

            const p = (py * innerW + px) * 4;
            data[p] = r < 0 ? 0 : r > 255 ? 255 : r;
            data[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
            data[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
            data[p + 3] = 255;
          }
        }
        bctx.putImageData(surfImg, fw, fw);

        bctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        bctx.lineWidth = 2.0 * dpr;
        bctx.strokeRect(fw + dpr, fw + dpr, innerW - 2 * dpr, innerW - 2 * dpr);

        bctx.strokeStyle = 'rgba(232, 196, 134, 0.46)';
        bctx.lineWidth = 1.0 * dpr;
        bctx.strokeRect(fw, fw, innerW, innerW);
      }

      bctx.scale(dpr, dpr);
      const ctx = bctx;
      const m = this._getMetrics();

      // 3. 外围鎏金双圈圆盘底座
      const outerR = Math.min(this.width, this.height) * 0.462;
      const discGrad = ctx.createRadialGradient(m.cx - outerR * 0.25, m.cy - outerR * 0.28, outerR * 0.08, m.cx, m.cy, outerR);
      discGrad.addColorStop(0, 'rgba(56, 38, 26, 0.64)');
      discGrad.addColorStop(0.75, 'rgba(28, 18, 12, 0.72)');
      discGrad.addColorStop(1, 'rgba(16, 10, 6, 0.86)');
      ctx.beginPath();
      ctx.arc(m.cx, m.cy, outerR, 0, Math.PI * 2);
      ctx.fillStyle = discGrad;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(232, 196, 134, 0.48)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(m.cx, m.cy, outerR - 4.5, 0, Math.PI * 2);
      ctx.lineWidth = 0.85;
      ctx.strokeStyle = 'rgba(232, 196, 134, 0.22)';
      ctx.stroke();

      // 4. 金丝暖木镶嵌六芒星底盘与 6 个阵营角营
      this._drawStarBase(ctx, m);

      // 5. 立体阴刻连接网格线（先绘微暗凹槽，再绘淡金线）
      const drawGridLines = (dx, dy, color, lw) => {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.lineWidth = lw;
        ctx.strokeStyle = color;
        ctx.beginPath();
        for (const cell of BOARD_CELLS) {
          const p1 = this._cellToPx(cell, m);
          for (let i = 0; i < 3; i++) {
            const d = DIRS[i * 2];
            const nb = CELL_MAP.get(cellKey(cell.q + d.dq, cell.r + d.dr));
            if (nb) {
              const p2 = this._cellToPx(nb, m);
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
            }
          }
        }
        ctx.stroke();
        ctx.restore();
      };
      drawGridLines(0.6, 0.7, 'rgba(0, 0, 0, 0.45)', Math.max(0.9, m.unit * 0.048));
      drawGridLines(0, 0, 'rgba(232, 198, 140, 0.24)', Math.max(0.85, m.unit * 0.042));

      // 6. 121 个真实 3D 木雕凹槽圆孔（左上内影 + 右下暖木受光高光弧）
      for (const cell of BOARD_CELLS) {
        const pos = this._cellToPx(cell, m);
        const hr = m.holeR;

        const holeGrad = ctx.createRadialGradient(
          pos.x + hr * 0.28, pos.y + hr * 0.30, hr * 0.08,
          pos.x, pos.y, hr
        );
        holeGrad.addColorStop(0, 'rgba(54, 38, 25, 0.85)');
        holeGrad.addColorStop(0.58, 'rgba(20, 12, 7, 0.92)');
        holeGrad.addColorStop(1, 'rgba(8, 4, 2, 0.96)');
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, hr, 0, Math.PI * 2);
        ctx.fillStyle = holeGrad;
        ctx.fill();

        // 右下凹槽边缘受光弧
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, hr + 0.4, Math.PI * 0.05, Math.PI * 0.55);
        ctx.strokeStyle = cell.corner >= 0
          ? hexToRgba(PLAYERS[cell.corner].light, 0.55)
          : 'rgba(236, 202, 148, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // 外缘细环（角营带淡彩镶圈）
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, hr, 0, Math.PI * 2);
        ctx.lineWidth = 0.95;
        ctx.strokeStyle = cell.corner >= 0
          ? hexToRgba(PLAYERS[cell.corner].color, 0.62)
          : 'rgba(223, 192, 138, 0.22)';
        ctx.stroke();
      }

      bctx.restore();
      this.boardCache = off;
    }

    _drawStarBase(ctx, m) {
      const tips = [
        CELL_MAP.get('-4,8'),
        CELL_MAP.get('-8,4'),
        CELL_MAP.get('-4,-4'),
        CELL_MAP.get('4,-8'),
        CELL_MAP.get('8,-4'),
        CELL_MAP.get('4,4')
      ];
      const inners = [
        CELL_MAP.get('-4,4'),
        CELL_MAP.get('-4,0'),
        CELL_MAP.get('0,-4'),
        CELL_MAP.get('4,-4'),
        CELL_MAP.get('4,0'),
        CELL_MAP.get('0,4')
      ];

      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const tp = this._cellToPx(tips[i], m);
        const ip = this._cellToPx(inners[i], m);
        const tx = m.cx + (tp.x - m.cx) * 1.075;
        const ty = m.cy + (tp.y - m.cy) * 1.075;
        const ix = m.cx + (ip.x - m.cx) * 1.075;
        const iy = m.cy + (ip.y - m.cy) * 1.075;
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();

      // 暖胡桃/金丝木镶嵌渐变底
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
      const starGrad = ctx.createLinearGradient(m.cx - m.unit * 6, m.cy - m.unit * 7, m.cx + m.unit * 6, m.cy + m.unit * 7);
      starGrad.addColorStop(0, '#6a4b32');
      starGrad.addColorStop(0.5, '#4e3522');
      starGrad.addColorStop(1, '#362315');
      ctx.fillStyle = starGrad;
      ctx.fill();
      ctx.restore();

      // 6 个角营淡雅彩釉晕染
      for (let i = 0; i < 6; i++) {
        const tp = this._cellToPx(tips[i], m);
        const ipPrev = this._cellToPx(inners[(i + 5) % 6], m);
        const ipNext = this._cellToPx(inners[i], m);
        const tx = m.cx + (tp.x - m.cx) * 1.055;
        const ty = m.cy + (tp.y - m.cy) * 1.055;
        const p1x = m.cx + (ipPrev.x - m.cx) * 1.02;
        const p1y = m.cy + (ipPrev.y - m.cy) * 1.02;
        const p2x = m.cx + (ipNext.x - m.cx) * 1.02;
        const p2y = m.cy + (ipNext.y - m.cy) * 1.02;

        const cGrad = ctx.createLinearGradient(tx, ty, (p1x + p2x) / 2, (p1y + p2y) / 2);
        cGrad.addColorStop(0, hexToRgba(PLAYERS[i].color, 0.36));
        cGrad.addColorStop(1, hexToRgba(PLAYERS[i].color, 0.08));

        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.closePath();
        ctx.fillStyle = cGrad;
        ctx.fill();
      }

      // 六芒星鎏金描边
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const tp = this._cellToPx(tips[i], m);
        const ip = this._cellToPx(inners[i], m);
        const tx = m.cx + (tp.x - m.cx) * 1.075;
        const ty = m.cy + (tp.y - m.cy) * 1.075;
        const ix = m.cx + (ip.x - m.cx) * 1.075;
        const iy = m.cy + (ip.y - m.cy) * 1.075;
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(232, 196, 134, 0.56)';
      ctx.stroke();

      ctx.restore();
    }

    _startLoop() {
      const frame = () => {
        this.pulsePhase = (this.pulsePhase + 0.055) % (Math.PI * 2);
        this.render();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }

    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const m = this._getMetrics();

      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.clearRect(0, 0, w, h);

      // 1. 绘制离屏缓存的六角星木盘
      if (this.boardCache) {
        ctx.drawImage(this.boardCache, 0, 0, w, h);
      }

      // 2. 上一步连跳轨迹金线
      if (this.state && this.state.lastMove && Array.isArray(this.state.lastMove.path) && this.state.lastMove.path.length >= 2) {
        const path = this.state.lastMove.path;
        ctx.save();
        ctx.strokeStyle = 'rgba(246, 214, 138, 0.78)';
        ctx.lineWidth = Math.max(2.2, m.unit * 0.095);
        ctx.setLineDash([m.unit * 0.18, m.unit * 0.12]);
        ctx.lineCap = 'round';
        ctx.beginPath();
        path.forEach((k, idx) => {
          const c = CELL_MAP.get(k);
          if (!c) return;
          const p = this._cellToPx(c, m);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.restore();
      }

      // 3. 高亮所有可落点（含脉冲呼吸环）
      const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
      for (const destKey of Object.keys(this.validMoves)) {
        const cell = CELL_MAP.get(destKey);
        if (!cell) continue;
        const pos = this._cellToPx(cell, m);
        const pathLen = this.validMoves[destKey].length;
        const selCell = this.selectedKey ? CELL_MAP.get(this.selectedKey) : null;
        const isJump = pathLen >= 2 && (
          !selCell ||
          Math.abs(cell.q - selCell.q) > 1 ||
          Math.abs(cell.r - selCell.r) > 1 ||
          pathLen > 2
        );

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, m.holeR * (1.06 + pulse * 0.24), 0, Math.PI * 2);
        ctx.fillStyle = isJump ? 'rgba(247, 212, 122, 0.34)' : 'rgba(130, 232, 178, 0.28)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = isJump ? '#f7d47a' : '#82e8b2';
        ctx.stroke();
      }

      // 4. 绘制静止弹珠
      if (this.state && this.state.board) {
        const animHideKey = this.anim ? this.anim.hideKey : null;
        for (const [k, pid] of Object.entries(this.state.board)) {
          if (k === animHideKey) continue;
          const cell = CELL_MAP.get(k);
          if (!cell) continue;
          const pos = this._cellToPx(cell, m);
          const isSelected = k === this.selectedKey;
          const scale = isSelected ? 1.14 + pulse * 0.05 : 1;

          if (isSelected) {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, m.marbleR * 1.34, 0, Math.PI * 2);
            ctx.strokeStyle = '#fbe09b';
            ctx.lineWidth = 2.4;
            ctx.stroke();
          }

          drawMarbleToken(ctx, pos.x, pos.y, m.marbleR, this.marbleStyles[pid], pid, scale);
        }
      }

      // 5. 绘制跳跃动画中的弹珠（抛物线起落）
      if (this.anim) {
        const now = performance.now();
        const t = Math.max(0, Math.min(1, (now - this.anim.start) / this.anim.duration));
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const c1 = CELL_MAP.get(this.anim.fromKey);
        const c2 = CELL_MAP.get(this.anim.toKey);
        if (c1 && c2) {
          const p1 = this._cellToPx(c1, m);
          const p2 = this._cellToPx(c2, m);
          const arcLift = Math.sin(t * Math.PI) * m.unit * (this.anim.isJump ? 0.65 : 0.25);
          const curX = p1.x + (p2.x - p1.x) * ease;
          const curY = p1.y + (p2.y - p1.y) * ease - arcLift;
          const scale = 1 + Math.sin(t * Math.PI) * 0.22;
          drawMarbleToken(ctx, curX, curY, m.marbleR, this.marbleStyles[this.anim.playerId], this.anim.playerId, scale);
        }
      }

      ctx.restore();
    }
  }

  CheckersBoardRenderer.MARBLE_STYLES = MARBLE_STYLES;
  CheckersBoardRenderer.MARBLE_STYLE_ORDER = MARBLE_STYLE_ORDER;
  CheckersBoardRenderer.MARBLE_PRESETS = MARBLE_PRESETS;
  CheckersBoardRenderer.getMarblePreviewDataURL = getMarblePreviewDataURL;

  global.CheckersBoardRenderer = CheckersBoardRenderer;
})(window);

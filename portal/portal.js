/**
 * 雅韵博弈馆 - 家庭多游戏大厅逻辑
 * 对接 /api/family 与 /api/rooms，支持跨游戏段位榜、活跃房间直达与历史棋谱回放
 */
(function () {
  'use strict';

  const RANKS = [
    { level: 1, title: '九品', subtitle: '初窥门径', minXp: 0 },
    { level: 2, title: '八品', subtitle: '略知一二', minXp: 30 },
    { level: 3, title: '七品', subtitle: '渐入佳境', minXp: 80 },
    { level: 4, title: '六品', subtitle: '登堂入室', minXp: 150 },
    { level: 5, title: '五品', subtitle: '游刃有余', minXp: 240 },
    { level: 6, title: '四品', subtitle: '炉火纯青', minXp: 360 },
    { level: 7, title: '三品', subtitle: '出神入化', minXp: 500 },
    { level: 8, title: '二品', subtitle: '登峰造极', minXp: 680 },
    { level: 9, title: '一品', subtitle: '国手无双', minXp: 900 }
  ];

  const LOCAL_FAMILY_KEY = 'yayun_gomoku_family_fallback_v2';

  function getRank(xp) {
    const val = Math.max(0, Number(xp) || 0);
    let current = RANKS[0];
    let next = null;
    for (let i = 0; i < RANKS.length; i++) {
      if (val >= RANKS[i].minXp) {
        current = RANKS[i];
        next = RANKS[i + 1] || null;
      }
    }
    const progress = next
      ? Math.min(100, Math.round(((val - current.minXp) / (next.minXp - current.minXp)) * 100))
      : 100;
    return { current, next, xp: val, progress };
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function formatDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${mo}-${da} ${hh}:${mm}`;
  }

  const dom = {
    serverDot: document.getElementById('serverDot'),
    serverStatusText: document.getElementById('serverStatusText'),
    gomokuStatText: document.getElementById('gomokuStatText'),
    xiangqiStatText: document.getElementById('xiangqiStatText'),
    leaderboardList: document.getElementById('leaderboardList'),
    roomsList: document.getElementById('roomsList'),
    replaysList: document.getElementById('replaysList'),
    btnRefreshRooms: document.getElementById('btnRefreshRooms'),
    inpNewName: document.getElementById('inpNewName'),
    btnAddMember: document.getElementById('btnAddMember'),
    toastMsg: document.getElementById('toastMsg')
  };

  let familyData = { profiles: [], replays: [] };
  let toastTimer = null;

  function showToast(msg) {
    dom.toastMsg.textContent = msg;
    dom.toastMsg.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toastMsg.classList.remove('visible'), 2400);
  }

  function loadLocalFallback() {
    try {
      const raw = localStorage.getItem(LOCAL_FAMILY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.profiles)) return parsed;
      }
    } catch (_) {}
    return {
      profiles: [
        { id: 'p_host', name: '雅弈主人', xp: 0, pveWins: 0, pvpWins: 0, puzzlesSolved: [], xqPveWins: 0, xqPvpWins: 0, xqPuzzlesSolved: [] },
        { id: 'p_family', name: '家人棋友', xp: 0, pveWins: 0, pvpWins: 0, puzzlesSolved: [], xqPveWins: 0, xqPvpWins: 0, xqPuzzlesSolved: [] }
      ],
      replays: []
    };
  }

  function renderFamily() {
    const profiles = (familyData.profiles || []).slice().sort((a, b) => (b.xp || 0) - (a.xp || 0));
    const replays = familyData.replays || [];

    const gmCount = replays.filter((r) => !r.gameType || r.gameType === 'gomoku').length;
    const xqCount = replays.filter((r) => r.gameType === 'xiangqi').length;
    dom.gomokuStatText.textContent = `已收录 ${gmCount} 局棋谱 · 20 关残局`;
    dom.xiangqiStatText.textContent = `已收录 ${xqCount} 局棋谱 · 12 关杀法`;

    if (profiles.length === 0) {
      dom.leaderboardList.innerHTML = '<div class="empty-hint">暂无家庭成员档案，在上方输入称呼即可建立。</div>';
    } else {
      dom.leaderboardList.innerHTML = '';
      profiles.forEach((p, i) => {
        const rk = getRank(p.xp || 0);
        const gmWins = (p.pveWins || 0) + (p.pvpWins || 0);
        const xqWins = (p.xqPveWins || 0) + (p.xqPvpWins || 0);
        const ludoWins = p.ludoWins || 0;
        const ckWins = p.checkersWins || 0;
        const gmPz = Array.isArray(p.puzzlesSolved) ? p.puzzlesSolved.length : 0;
        const xqPz = Array.isArray(p.xqPuzzlesSolved) ? p.xqPuzzlesSolved.length : 0;

        const row = document.createElement('div');
        row.className = 'row-item';
        row.innerHTML = `
          <div class="row-main">
            <div class="row-title">
              <span>#${i + 1} ${escapeHtml(p.name)}</span>
              <span class="rank-tag">${rk.current.title} · ${rk.current.subtitle}</span>
            </div>
            <div class="row-sub">
              积分 ${rk.xp}${rk.next ? ` / ${rk.next.minXp}` : '（满品）'} · 五子棋 ${gmWins}胜(${gmPz}/20) · 象棋 ${xqWins}胜(${xqPz}/12) · 飞行棋 ${ludoWins}胜 · 跳棋 ${ckWins}胜
            </div>
            <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${rk.progress}%"></div></div>
          </div>
        `;
        dom.leaderboardList.appendChild(row);
      });
    }

    if (replays.length === 0) {
      dom.replaysList.innerHTML = '<div class="empty-hint">暂无历史棋谱，在五子棋或象棋中完成对局后将自动归档于此。</div>';
    } else {
      dom.replaysList.innerHTML = '';
      replays.slice(0, 12).forEach((rep) => {
        const isXq = rep.gameType === 'xiangqi';
        const gameUrl = isXq
          ? `xiangqi/?replay=${encodeURIComponent(rep.id)}`
          : `gomoku/`;
        const gameLabel = isXq ? '象棋' : '五子棋';
        const row = document.createElement('div');
        row.className = 'row-item';
        row.innerHTML = `
          <div class="row-main">
            <div class="row-title">
              <span class="game-pill ${isXq ? 'xiangqi' : ''}">${gameLabel}</span>
              <span>${escapeHtml(rep.blackName)} vs ${escapeHtml(rep.whiteName)}</span>
            </div>
            <div class="row-sub">${escapeHtml(rep.modeLabel || '对局')} · ${escapeHtml(rep.winText || '')} · 共 ${(rep.moves || []).length} 手 · ${formatDate(rep.ts)}</div>
          </div>
          <a class="mini-btn" href="${gameUrl}">${isXq ? '复盘' : '前往'}</a>
        `;
        dom.replaysList.appendChild(row);
      });
    }
  }

  async function fetchFamily() {
    if (location.protocol === 'file:') {
      dom.serverDot.classList.add('offline');
      dom.serverStatusText.textContent = '本地离线模式';
      familyData = loadLocalFallback();
      renderFamily();
      return;
    }

    try {
      const res = await fetch('api/family', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      familyData = data;
      try { localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(data)); } catch (_) {}
      dom.serverDot.classList.remove('offline');
      dom.serverStatusText.textContent = 'NAS 联机就绪';
      renderFamily();
    } catch (_) {
      dom.serverDot.classList.add('offline');
      dom.serverStatusText.textContent = '本地缓存模式';
      familyData = loadLocalFallback();
      renderFamily();
    }
  }

  async function fetchRooms() {
    if (location.protocol === 'file:') {
      dom.roomsList.innerHTML = '<div class="empty-hint">请通过 NAS 局域网地址访问以开启跨设备房间联机。</div>';
      return;
    }
    try {
      const res = await fetch('api/rooms', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const rooms = (data && data.rooms) || [];
      if (rooms.length === 0) {
        dom.roomsList.innerHTML = '<div class="empty-hint">当前局域网暂无活跃房间，进入任意游戏后选择「局域网联机」即可开桌邀请家人。</div>';
        return;
      }
      dom.roomsList.innerHTML = '';
      rooms.forEach((rm) => {
        const isXq = rm.gameType === 'xiangqi';
        const isLudo = rm.gameType === 'ludo';
        const isCk = rm.gameType === 'checkers';
        const pillClass = isXq ? 'xiangqi' : (isLudo ? 'ludo' : (isCk ? 'checkers' : ''));
        const gameLabel = isXq ? '中国象棋' : (isLudo ? '飞行棋' : (isCk ? '中国跳棋' : '五子棋'));
        const maxP = rm.maxPlayers || (isLudo ? 4 : 2);
        const statusText = rm.status === 'waiting'
          ? `等待入席 (${rm.playerCount || 1}/${maxP})`
          : (rm.status === 'playing'
            ? (isLudo ? `竞渡中 · 第 ${rm.moveCount} 次掷骰` : (isCk ? `对弈中 · 第 ${rm.moveCount} 步` : `对弈中 · 第 ${rm.moveCount} 手`))
            : '已终局');
        const dir = isXq ? 'xiangqi' : (isLudo ? 'ludo' : (isCk ? 'checkers' : 'gomoku'));
        const joinHref = `${dir}/?room=${encodeURIComponent(rm.code)}`;
        const row = document.createElement('div');
        row.className = 'row-item';
        row.innerHTML = `
          <div class="row-main">
            <div class="row-title">
              <span class="game-pill ${pillClass}">${gameLabel}</span>
              <span>房间 #${escapeHtml(rm.code)} · ${escapeHtml(rm.hostName)}</span>
            </div>
            <div class="row-sub">${statusText}</div>
          </div>
          <a class="mini-btn" href="${joinHref}">${rm.status === 'waiting' ? '一键入席' : '观战'}</a>
        `;
        dom.roomsList.appendChild(row);
      });
    } catch (_) {
      dom.roomsList.innerHTML = '<div class="empty-hint">暂未连接到房间联机服务。</div>';
    }
  }

  async function addMember() {
    const name = dom.inpNewName.value.trim().slice(0, 12);
    if (!name) {
      showToast('请输入家庭成员称呼');
      return;
    }
    const stones = ['green_crystal', 'purple_crystal', 'sakura_pink_crystal', 'blue_crystal', 'amber_crystal', 'red_crystal'];
    const stone = stones[(familyData.profiles || []).length % stones.length];

    if (location.protocol !== 'file:') {
      try {
        const res = await fetch('api/family/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, stone })
        });
        const data = await res.json();
        if (res.ok && data.profiles) {
          familyData.profiles = data.profiles;
          try { localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(familyData)); } catch (_) {}
          dom.inpNewName.value = '';
          renderFamily();
          showToast(`已新增成员「${name}」`);
          return;
        }
      } catch (_) {}
    }

    familyData.profiles = familyData.profiles || [];
    familyData.profiles.push({
      id: 'p_' + Date.now().toString(36),
      name,
      stone,
      xp: 0,
      pveWins: 0,
      pvpWins: 0,
      puzzlesSolved: [],
      xqPveWins: 0,
      xqPvpWins: 0,
      xqPuzzlesSolved: []
    });
    try { localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(familyData)); } catch (_) {}
    dom.inpNewName.value = '';
    renderFamily();
    showToast(`已在本地新增「${name}」`);
  }

  dom.btnRefreshRooms.addEventListener('click', () => {
    fetchRooms();
    showToast('已刷新联机房间');
  });
  dom.btnAddMember.addEventListener('click', addMember);
  dom.inpNewName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addMember();
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  fetchFamily();
  fetchRooms();
  setInterval(fetchRooms, 15000);
})();

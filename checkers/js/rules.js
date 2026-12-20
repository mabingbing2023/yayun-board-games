/**
 * 雅韵跳棋 (中国跳棋 / Chinese Checkers) - 核心规则与智能 AI 引擎
 * 支持 121 孔标准六角星盘、2/3/4/6 人自由设席、标准短跳与中式长跳（对称空跳）、
 * BFS 连续跨跳路径计算、终局判定与前瞻智能 AI。
 */
(function (global) {
  'use strict';

  const SQRT3_2 = Math.sqrt(3) / 2;

  // 6 方阵营（按顺时针排列：0下、1左下、2左上、3上、4右上、5右下；对家为 (id + 3) % 6）
  const PLAYERS = [
    { id: 0, name: '朱砂红', short: '红', color: '#d84437', light: '#ff9b8e', dark: '#7b1a13', tip: { q: -4, r: 8 } },
    { id: 1, name: '琥珀黄', short: '黄', color: '#e2a42b', light: '#ffe799', dark: '#805309', tip: { q: -8, r: 4 } },
    { id: 2, name: '紫晶罗', short: '紫', color: '#9455d1', light: '#dfb8ff', dark: '#461b73', tip: { q: -4, r: -4 } },
    { id: 3, name: '琉璃蓝', short: '蓝', color: '#3384d6', light: '#99d4ff', dark: '#143c6e', tip: { q: 4, r: -8 } },
    { id: 4, name: '碧玉绿', short: '绿', color: '#2ba668', light: '#96f0be', dark: '#0f5230', tip: { q: 8, r: -4 } },
    { id: 5, name: '绯霞粉', short: '粉', color: '#df6498', light: '#ffc0dc', dark: '#731e44', tip: { q: 4, r: 4 } }
  ];

  // 六个轴向相邻方向
  const DIRS = [
    { dq: 1, dr: 0 },
    { dq: -1, dr: 0 },
    { dq: 0, dr: 1 },
    { dq: 0, dr: -1 },
    { dq: 1, dr: -1 },
    { dq: -1, dr: 1 }
  ];

  function cellKey(q, r) {
    return `${q},${r}`;
  }

  function hexDist(q1, r1, q2, r2) {
    const dq = q1 - q2;
    const dr = r1 - r2;
    const ds = (-q1 - r1) - (-q2 - r2);
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
  }

  function getCornerId(q, r) {
    const s = -q - r;
    if (r > 4 && q >= -4 && s >= -4) return 0; // 下
    if (q < -4 && r <= 4 && s <= 4) return 1;  // 左下
    if (s > 4 && q >= -4 && r >= -4) return 2; // 左上
    if (r < -4 && q <= 4 && s <= 4) return 3;  // 上
    if (q > 4 && r >= -4 && s >= -4) return 4; // 右上
    if (s < -4 && q <= 4 && r <= 4) return 5;  // 右下
    return -1;
  }

  function isValidCell(q, r) {
    const s = -q - r;
    const inCenter = Math.abs(q) <= 4 && Math.abs(r) <= 4 && Math.abs(s) <= 4;
    if (inCenter) return true;
    return getCornerId(q, r) >= 0;
  }

  // 构建 121 个棋位与 6 个初始大本营集合
  const BOARD_CELLS = [];
  const CELL_MAP = new Map();
  const CORNER_CELLS = [[], [], [], [], [], []];

  for (let r = -8; r <= 8; r++) {
    for (let q = -8; q <= 8; q++) {
      if (!isValidCell(q, r)) continue;
      const key = cellKey(q, r);
      const corner = getCornerId(q, r);
      const x = q + r * 0.5;
      const y = r * SQRT3_2;
      const cell = { key, q, r, s: -q - r, corner, x, y };
      BOARD_CELLS.push(cell);
      CELL_MAP.set(key, cell);
      if (corner >= 0) CORNER_CELLS[corner].push(key);
    }
  }

  function getTargetCorner(seatId) {
    return (seatId + 3) % 6;
  }

  function getPresetActiveSeats(preset) {
    if (preset === '2p') return [0, 3];
    if (preset === '3p') return [0, 2, 4];
    if (preset === '4p') return [0, 1, 3, 4];
    return [0, 1, 2, 3, 4, 5];
  }

  /**
   * 创建初始对局状态
   * @param {Array<{type:'human'|'ai'|'off', name?:string, profileId?:string|null}>} seatConfigs
   */
  function createInitialState(seatConfigs) {
    const board = {};
    const seats = PLAYERS.map((pl, idx) => {
      const cfg = (seatConfigs && seatConfigs[idx]) || { type: 'off' };
      const type = cfg.type || 'off';
      if (type !== 'off') {
        CORNER_CELLS[idx].forEach((k) => {
          board[k] = idx;
        });
      }
      return {
        id: idx,
        type,
        name: cfg.name || pl.name,
        profileId: cfg.profileId || null,
        finishedRank: 0
      };
    });

    const activeOrder = seats.filter((s) => s.type !== 'off').map((s) => s.id);
    return {
      board,
      seats,
      activeOrder,
      currentPlayer: activeOrder[0] !== undefined ? activeOrder[0] : 0,
      turnCount: 0,
      winner: -1,
      gameOver: false,
      lastMove: null // { playerId, from, to, path }
    };
  }

  /**
   * 计算从某孔出发的所有合法落点与最短跳步路径
   * 返回 { [destKey]: [fromKey, hop1, ..., destKey] }
   */
  function getValidMoves(board, fromKey, longJump) {
    const startCell = CELL_MAP.get(fromKey);
    if (!startCell || board[fromKey] === undefined) return {};

    const moves = {};

    // 1. 相邻走一步（不可再接跳）
    for (const d of DIRS) {
      const nk = cellKey(startCell.q + d.dq, startCell.r + d.dr);
      if (CELL_MAP.has(nk) && board[nk] === undefined) {
        moves[nk] = [fromKey, nk];
      }
    }

    // 2. BFS 连续跨跳
    const visited = new Set([fromKey]);
    const queue = [{ key: fromKey, path: [fromKey] }];

    while (queue.length > 0) {
      const cur = queue.shift();
      const c = CELL_MAP.get(cur.key);

      for (const d of DIRS) {
        if (!longJump) {
          // 标准短跳：紧邻一子，后一格为空
          const midKey = cellKey(c.q + d.dq, c.r + d.dr);
          const landKey = cellKey(c.q + d.dq * 2, c.r + d.dr * 2);
          if (CELL_MAP.has(landKey) && board[midKey] !== undefined && board[landKey] === undefined) {
            if (!visited.has(landKey)) {
              visited.add(landKey);
              const nextPath = cur.path.concat(landKey);
              moves[landKey] = nextPath;
              queue.push({ key: landKey, path: nextPath });
            }
          }
        } else {
          // 中式长跳：沿轴线找第一颗支点棋子，再对称跨越等距空位
          let dist = 1;
          while (true) {
            const pk = cellKey(c.q + d.dq * dist, c.r + d.dr * dist);
            if (!CELL_MAP.has(pk)) break;
            if (board[pk] !== undefined) {
              // 找到支点，检查后方 dist 格内不能有阻挡，且落点必须为空
              const landKey = cellKey(c.q + d.dq * dist * 2, c.r + d.dr * dist * 2);
              if (CELL_MAP.has(landKey) && board[landKey] === undefined) {
                let clear = true;
                for (let step = 1; step < dist; step++) {
                  const betweenKey = cellKey(c.q + d.dq * (dist + step), c.r + d.dr * (dist + step));
                  if (!CELL_MAP.has(betweenKey) || board[betweenKey] !== undefined) {
                    clear = false;
                    break;
                  }
                }
                if (clear && !visited.has(landKey)) {
                  visited.add(landKey);
                  const nextPath = cur.path.concat(landKey);
                  moves[landKey] = nextPath;
                  queue.push({ key: landKey, path: nextPath });
                }
              }
              break;
            }
            dist++;
          }
        }
      }
    }

    return moves;
  }

  function countInTarget(board, seatId) {
    const targetCorner = getTargetCorner(seatId);
    let count = 0;
    for (const k of CORNER_CELLS[targetCorner]) {
      if (board[k] === seatId) count++;
    }
    return count;
  }

  function hasPlayerWon(board, seatId) {
    return countInTarget(board, seatId) === 10;
  }

  function getNextActivePlayer(state, fromPid) {
    const order = state.activeOrder;
    if (!order || order.length === 0) return fromPid;
    const idx = order.indexOf(fromPid);
    return order[(idx + 1) % order.length];
  }

  function applyMove(state, fromKey, toKey, path) {
    const pid = state.board[fromKey];
    if (pid === undefined || pid !== state.currentPlayer) return null;
    delete state.board[fromKey];
    state.board[toKey] = pid;
    state.turnCount++;
    state.lastMove = {
      playerId: pid,
      from: fromKey,
      to: toKey,
      path: Array.isArray(path) && path.length >= 2 ? path.slice() : [fromKey, toKey]
    };

    if (hasPlayerWon(state.board, pid)) {
      state.winner = pid;
      state.gameOver = true;
      return { gameOver: true, winner: pid };
    }

    state.currentPlayer = getNextActivePlayer(state, pid);
    return { gameOver: false, winner: -1 };
  }

  /**
   * 智能 AI 选步：综合推进距离、进入目标大本营、消除掉队棋子与中轴搭桥优势
   */
  function chooseBestAIMove(state, pid, longJump) {
    const targetCorner = getTargetCorner(pid);
    const targetTip = PLAYERS[targetCorner].tip;
    const targetSet = new Set(CORNER_CELLS[targetCorner]);

    // 找到目标大本营中尚未被己方占领的最深空位，防止残局在门口打转
    const emptyTargets = CORNER_CELLS[targetCorner]
      .filter((k) => state.board[k] !== pid)
      .map((k) => CELL_MAP.get(k))
      .sort((a, b) => hexDist(a.q, a.r, targetTip.q, targetTip.r) - hexDist(b.q, b.r, targetTip.q, targetTip.r));
    const deepGoal = emptyTargets[0] || CELL_MAP.get(cellKey(targetTip.q, targetTip.r));

    // 收集己方所有棋子
    const myKeys = [];
    let maxDist = 0;
    for (const [k, owner] of Object.entries(state.board)) {
      if (owner === pid) {
        myKeys.push(k);
        const c = CELL_MAP.get(k);
        const d = hexDist(c.q, c.r, targetTip.q, targetTip.r);
        if (d > maxDist) maxDist = d;
      }
    }

    let bestMove = null;
    let bestScore = -1e9;

    // 方向轴线向量（用于衡量中轴居中程度）
    const homeTip = PLAYERS[pid].tip;
    const hCell = CELL_MAP.get(cellKey(homeTip.q, homeTip.r));
    const tCell = CELL_MAP.get(cellKey(targetTip.q, targetTip.r));
    const ax = tCell.x - hCell.x;
    const ay = tCell.y - hCell.y;
    const aLen = Math.hypot(ax, ay) || 1;

    for (const fromKey of myKeys) {
      const fromCell = CELL_MAP.get(fromKey);
      const fromInTarget = targetSet.has(fromKey);
      const fromDistTip = hexDist(fromCell.q, fromCell.r, targetTip.q, targetTip.r);
      const fromDistGoal = hexDist(fromCell.q, fromCell.r, deepGoal.q, deepGoal.r);
      const moves = getValidMoves(state.board, fromKey, longJump);

      for (const [toKey, path] of Object.entries(moves)) {
        const toCell = CELL_MAP.get(toKey);
        const toInTarget = targetSet.has(toKey);
        const toDistTip = hexDist(toCell.q, toCell.r, targetTip.q, targetTip.r);
        const toDistGoal = hexDist(toCell.q, toCell.r, deepGoal.q, deepGoal.r);

        // 1. 立即获胜最高分
        if (!fromInTarget && toInTarget && emptyTargets.length === 1 && state.board[toKey] === undefined) {
          return { from: fromKey, to: toKey, path };
        }

        // 2. 向目标推进的净收益
        const progressTip = fromDistTip - toDistTip;
        const progressGoal = fromDistGoal - toDistGoal;
        let score = progressTip * 18 + progressGoal * 10;

        // 3. 鼓励带出落后棋子，避免孤军掉队
        if (fromDistTip >= maxDist - 1 && progressTip > 0) {
          score += 9 + (fromDistTip - 8) * 1.1;
        }

        // 4. 进入目标大本营奖励，离开目标大本营重罚
        if (!fromInTarget && toInTarget) score += 24;
        if (fromInTarget && !toInTarget) score -= 42;
        if (fromInTarget && toInTarget && toDistTip < fromDistTip) score += 10;

        // 5. 鼓励往中轴靠拢便于搭桥连跳
        const lateral = Math.abs((toCell.x - hCell.x) * ay - (toCell.y - hCell.y) * ax) / aLen;
        const fromLateral = Math.abs((fromCell.x - hCell.x) * ay - (fromCell.y - hCell.y) * ax) / aLen;
        score += (fromLateral - lateral) * 2.2;

        // 6. 多连跳轻微奖励（更流畅）
        if (path.length >= 3 && progressTip > 0) {
          score += (path.length - 2) * 1.8;
        }

        // 微小随机扰动避免僵化
        score += Math.random() * 0.6;

        if (score > bestScore) {
          bestScore = score;
          bestMove = { from: fromKey, to: toKey, path };
        }
      }
    }

    return bestMove;
  }

  const exported = {
    PLAYERS,
    DIRS,
    BOARD_CELLS,
    CELL_MAP,
    CORNER_CELLS,
    cellKey,
    hexDist,
    getCornerId,
    getTargetCorner,
    getPresetActiveSeats,
    createInitialState,
    getValidMoves,
    countInTarget,
    hasPlayerWon,
    getNextActivePlayer,
    applyMove,
    chooseBestAIMove
  };

  global.CheckersRules = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);

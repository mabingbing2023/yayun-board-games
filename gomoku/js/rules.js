/**
 * 雅韵五子棋 - 核心棋规与禁手判定引擎
 * 支持：15x15 标准无禁手规则 & 专业连珠黑方禁手规则（三三、四四、长连）
 */
(function (global) {
  'use strict';

  const BOARD_SIZE = 15;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;

  const DIRECTIONS = [
    [0, 1],   // 横
    [1, 0],   // 竖
    [1, 1],   // 主对角线 \
    [1, -1]   // 副对角线 /
  ];

  function inBounds(r, c) {
    return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
  }

  function idx(r, c) {
    return r * BOARD_SIZE + c;
  }

  /**
   * 统计在 (r, c) 落子后某方向上的连续同色棋子坐标（假设 (r,c) 已放置 color）
   */
  function getContiguousLine(board, r, c, color, dr, dc) {
    const cells = [[r, c]];

    let nr = r - dr;
    let nc = c - dc;
    while (inBounds(nr, nc) && board[idx(nr, nc)] === color) {
      cells.unshift([nr, nc]);
      nr -= dr;
      nc -= dc;
    }

    nr = r + dr;
    nc = c + dc;
    while (inBounds(nr, nc) && board[idx(nr, nc)] === color) {
      cells.push([nr, nc]);
      nr += dr;
      nc += dc;
    }

    return cells;
  }

  /**
   * 检查落子在 (r, c) 后的胜负状态
   * @param {Int8Array|Array} board 长度为 225 的棋盘数组（(r,c) 已设为 color）
   * @param {number} r
   * @param {number} c
   * @param {number} color BLACK(1) 或 WHITE(2)
   * @param {boolean} forbiddenRules 是否开启黑方禁手
   * @returns {{ winner: number, winCells: Array, forbidden: string|null }}
   */
  function evaluateMoveOutcome(board, r, c, color, forbiddenRules) {
    let exactFiveCells = null;
    let overlineCells = null;

    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIRECTIONS[d];
      const line = getContiguousLine(board, r, c, color, dr, dc);
      if (line.length === 5 && !exactFiveCells) {
        exactFiveCells = line;
      } else if (line.length > 5 && !overlineCells) {
        overlineCells = line;
      }
    }

    // 无禁手模式：五子及以上连线即胜
    if (!forbiddenRules || color === WHITE) {
      const winLine = exactFiveCells || overlineCells;
      if (winLine) {
        return {
          winner: color,
          winCells: winLine,
          forbidden: null
        };
      }
      return { winner: EMPTY, winCells: null, forbidden: null };
    }

    // 有禁手模式下的黑棋：精确五连优先于一切禁手（五连成局即胜）
    if (exactFiveCells) {
      return {
        winner: BLACK,
        winCells: exactFiveCells,
        forbidden: null
      };
    }

    // 长连禁手（六子及以上且无精确五连）
    if (overlineCells) {
      return {
        winner: WHITE,
        winCells: overlineCells,
        forbidden: '长连禁手'
      };
    }

    // 检查四四禁手与三三禁手
    const forbiddenType = checkBlackForbiddenAtPlaced(board, r, c, 0);
    if (forbiddenType) {
      return {
        winner: WHITE,
        winCells: [[r, c]],
        forbidden: forbiddenType
      };
    }

    return { winner: EMPTY, winCells: null, forbidden: null };
  }

  /**
   * 在黑子未落下前检测 (r, c) 是否为黑方禁手点（用于棋盘禁手提示与 AI 避禁）
   * @returns {string|null} '长连禁手' | '四四禁手' | '三三禁手' | null
   */
  function getBlackForbiddenReason(board, r, c, depth) {
    if (!inBounds(r, c) || board[idx(r, c)] !== EMPTY) return null;
    const curDepth = depth || 0;
    if (curDepth > 3) return null;

    board[idx(r, c)] = BLACK;

    // 1. 若形成精确五连，则不是禁手
    let hasExactFive = false;
    let hasOverline = false;
    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIRECTIONS[d];
      const len = getContiguousLine(board, r, c, BLACK, dr, dc).length;
      if (len === 5) {
        hasExactFive = true;
        break;
      }
      if (len > 5) {
        hasOverline = true;
      }
    }

    if (hasExactFive) {
      board[idx(r, c)] = EMPTY;
      return null;
    }
    if (hasOverline) {
      board[idx(r, c)] = EMPTY;
      return '长连禁手';
    }

    const reason = checkBlackForbiddenAtPlaced(board, r, c, curDepth);
    board[idx(r, c)] = EMPTY;
    return reason;
  }

  /**
   * 内部辅助：假设 board[idx(r,c)] 已经是 BLACK，且未成五连/长连，判定是否四四或三三
   */
  function checkBlackForbiddenAtPlaced(board, r, c, depth) {
    let totalFours = 0;
    let totalLiveThrees = 0;

    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIRECTIONS[d];
      const foursInDir = analyzeBlackFoursInDirection(board, r, c, dr, dc);
      totalFours += foursInDir.count;
      if (totalFours >= 2) {
        return '四四禁手';
      }
    }

    for (let d = 0; d < 4; d++) {
      const [dr, dc] = DIRECTIONS[d];
      if (hasBlackLiveThreeInDirection(board, r, c, dr, dc, depth)) {
        totalLiveThrees++;
        if (totalLiveThrees >= 2) {
          return '三三禁手';
        }
      }
    }

    return null;
  }

  /**
   * 分析黑棋在某方向通过 (r, c) 形成的「四」（活四或冲四）
   * 通过 5 格滑动窗口中的 4 个黑子集合去重：
   * - _XXXX_ 的左右两个五连窗口共享同一组 4 黑子 -> 计为 1 个四（且拥有 2 个成五点，即活四）
   * - X_XXX_X 的左右两个五连窗口拥有不同 4 黑子集合 -> 计为 2 个四（一线双冲四 = 四四禁手）
   */
  function analyzeBlackFoursInDirection(board, r, c, dr, dc) {
    const groups = new Map(); // key: 4黑子坐标签名 -> Set(成五空点索引)

    // 包含 (r, c) 的所有长度为 5 的窗口起点偏移 s ∈ [-4, 0]
    for (let s = -4; s <= 0; s++) {
      const startR = r + s * dr;
      const startC = c + s * dc;
      const endR = startR + 4 * dr;
      const endC = startC + 4 * dc;
      if (!inBounds(startR, startC) || !inBounds(endR, endC)) continue;

      // 窗口两端外侧不能是黑子，否则补齐该空点会变成六连（长连并非成五）
      const beforeR = startR - dr;
      const beforeC = startC - dc;
      if (inBounds(beforeR, beforeC) && board[idx(beforeR, beforeC)] === BLACK) continue;

      const afterR = endR + dr;
      const afterC = endC + dc;
      if (inBounds(afterR, afterC) && board[idx(afterR, afterC)] === BLACK) continue;

      let blackCount = 0;
      let emptyPos = -1;
      const blackIndices = [];

      for (let k = 0; k < 5; k++) {
        const cr = startR + k * dr;
        const cc = startC + k * dc;
        const cell = board[idx(cr, cc)];
        if (cell === BLACK) {
          blackCount++;
          blackIndices.push(idx(cr, cc));
        } else if (cell === EMPTY) {
          emptyPos = idx(cr, cc);
        } else {
          blackCount = -1;
          break;
        }
      }

      if (blackCount === 4 && emptyPos !== -1) {
        const key = blackIndices.join(',');
        if (!groups.has(key)) {
          groups.set(key, new Set());
        }
        groups.get(key).add(emptyPos);
      }
    }

    let liveFourCount = 0;
    groups.forEach((emptySet) => {
      if (emptySet.size >= 2) liveFourCount++;
    });

    return {
      count: groups.size,
      liveFourCount: liveFourCount
    };
  }

  /**
   * 检测黑棋在某方向通过 (r, c) 是否形成活三（能够一步落入非禁手点形成包含原子的活四）
   */
  function hasBlackLiveThreeInDirection(board, r, c, dr, dc, depth) {
    // 若该方向本身已经是四，则不计为三
    if (analyzeBlackFoursInDirection(board, r, c, dr, dc).count > 0) {
      return false;
    }

    // 检查距离 (r, c) 4 格以内的空位，假若下一手补在该空位能否形成活四
    for (let step = -4; step <= 4; step++) {
      if (step === 0) continue;
      const er = r + step * dr;
      const ec = c + step * dc;
      if (!inBounds(er, ec) || board[idx(er, ec)] !== EMPTY) continue;

      // 该升级成活四的点自身不能是黑方禁手点
      if (depth < 2 && getBlackForbiddenReason(board, er, ec, depth + 1)) {
        continue;
      }

      board[idx(er, ec)] = BLACK;
      // 确认补子后不会直接连五或长连，且在该方向通过 (r, c) 形成了活四
      const lineLen = getContiguousLine(board, r, c, BLACK, dr, dc).length;
      let formsLiveFour = false;
      if (lineLen === 4) {
        // 检查两端是否均为空且外侧不构成长连（通过 analyzeBlackFoursInDirection 验证 liveFourCount > 0）
        const info = analyzeBlackFoursInDirection(board, r, c, dr, dc);
        if (info.liveFourCount > 0) {
          formsLiveFour = true;
        }
      }
      board[idx(er, ec)] = EMPTY;

      if (formsLiveFour) return true;
    }

    return false;
  }

  /**
   * 获取当前盘面所有黑方禁手坐标（用于界面辅助标记）
   */
  function getAllForbiddenCells(board) {
    const list = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[idx(r, c)] !== EMPTY) continue;
        if (!hasNeighborWithin(board, r, c, 2)) continue;
        const reason = getBlackForbiddenReason(board, r, c, 0);
        if (reason) {
          list.push({ r, c, reason });
        }
      }
    }
    return list;
  }

  function hasNeighborWithin(board, r, c, dist) {
    const rMin = Math.max(0, r - dist);
    const rMax = Math.min(BOARD_SIZE - 1, r + dist);
    const cMin = Math.max(0, c - dist);
    const cMax = Math.min(BOARD_SIZE - 1, c + dist);
    for (let nr = rMin; nr <= rMax; nr++) {
      for (let nc = cMin; nc <= cMax; nc++) {
        if (board[idx(nr, nc)] !== EMPTY) return true;
      }
    }
    return false;
  }

  function isBoardFull(board) {
    for (let i = 0; i < board.length; i++) {
      if (board[i] === EMPTY) return false;
    }
    return true;
  }

  /**
   * 杀棋预警扫描（针对当前执子方 defenderColor，检测对手 attacker 是否已构成冲四/活四或活三威胁）
   * @returns {Array<{r: number, c: number, level: 'urgent'|'caution', label: string}>}
   */
  function scanThreatWarnings(board, defenderColor, forbiddenRules) {
    const attacker = defenderColor === BLACK ? WHITE : BLACK;
    const warnings = [];
    const work = new Int8Array(board);

    // 1. 扫描迫在眉睫的一步连五点（对方已成活四或冲四，下一手落此即赢）
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = idx(r, c);
        if (work[p] !== EMPTY) continue;
        if (!hasNeighborWithin(work, r, c, 1)) continue;

        if (forbiddenRules && attacker === BLACK && getBlackForbiddenReason(work, r, c, 0)) {
          continue;
        }

        work[p] = attacker;
        const out = evaluateMoveOutcome(work, r, c, attacker, forbiddenRules);
        work[p] = EMPTY;

        if (out.winner === attacker) {
          warnings.push({ r, c, level: 'urgent', label: '危 · 必挡' });
        }
      }
    }

    if (warnings.length > 0) {
      return warnings;
    }

    // 2. 若无直接冲四，扫描对方的「活三」关键升级点（对方下一手落此即可形成双成五点的活四/双四）
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = idx(r, c);
        if (work[p] !== EMPTY) continue;
        if (!hasNeighborWithin(work, r, c, 2)) continue;

        if (forbiddenRules && attacker === BLACK && getBlackForbiddenReason(work, r, c, 0)) {
          continue;
        }

        work[p] = attacker;
        // 统计落子 (r,c) 后 attacker 拥有多少个一步连五点
        let winSpotCount = 0;
        const r0 = Math.max(0, r - 4);
        const r1 = Math.min(BOARD_SIZE - 1, r + 4);
        const c0 = Math.max(0, c - 4);
        const c1 = Math.min(BOARD_SIZE - 1, c + 4);

        for (let nr = r0; nr <= r1 && winSpotCount < 2; nr++) {
          for (let nc = c0; nc <= c1 && winSpotCount < 2; nc++) {
            const np = idx(nr, nc);
            if (work[np] !== EMPTY) continue;
            // 仅看与 (r,c) 共线的格点，聚焦单线活四或双冲四交汇点
            const dr = Math.abs(nr - r);
            const dc = Math.abs(nc - c);
            if (dr !== 0 && dc !== 0 && dr !== dc) continue;

            if (forbiddenRules && attacker === BLACK && getBlackForbiddenReason(work, nr, nc, 0)) {
              continue;
            }
            work[np] = attacker;
            const out2 = evaluateMoveOutcome(work, nr, nc, attacker, forbiddenRules);
            work[np] = EMPTY;
            if (out2.winner === attacker) {
              winSpotCount++;
            }
          }
        }
        work[p] = EMPTY;

        if (winSpotCount >= 2) {
          warnings.push({ r, c, level: 'caution', label: '警 · 防三' });
        }
      }
    }

    return warnings;
  }

  global.GomokuRules = {
    BOARD_SIZE,
    EMPTY,
    BLACK,
    WHITE,
    DIRECTIONS,
    inBounds,
    idx,
    getContiguousLine,
    evaluateMoveOutcome,
    getBlackForbiddenReason,
    getAllForbiddenCells,
    isBoardFull,
    scanThreatWarnings
  };
})(typeof self !== 'undefined' ? self : window);

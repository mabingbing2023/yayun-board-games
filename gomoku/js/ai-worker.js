/**
 * 雅韵五子棋 - 多线程智能对弈与支招引擎 (Web Worker + Blob 无缝跨协议支持)
 * 特性：
 * - 3^8 (6561) 预计算九格棋型查找表，O(1) 精准识别跳四、活三、眠三、一线双冲四等全棋型
 * - Zobrist 64位哈希置换表 + 迭代加深 Alpha-Beta (PVS) + VCF 连续冲四算杀
 * - 四档难度（入门 / 进阶 / 高手 / 大师）+ 局势汉语支招解说 + 黑方禁手规避
 */
(function (global) {
  'use strict';

  function aiWorkerKernel() {
    const SIZE = 15;
    const CELLS = 225;
    const EMPTY = 0;
    const BLACK = 1;
    const WHITE = 2;

    const DIRS = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1]
    ];

    // 棋型枚举
    const PAT_NONE = 0;
    const PAT_SLEEP_TWO = 1;
    const PAT_LIVE_TWO = 2;
    const PAT_SLEEP_THREE = 3;
    const PAT_LIVE_THREE = 4;
    const PAT_RUSH_FOUR = 5;
    const PAT_LIVE_FOUR = 6;
    const PAT_DOUBLE_FOUR = 7;
    const PAT_FIVE = 8;
    const PAT_OVERLINE = 9;

    const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187];
    const LUT_STD = new Uint8Array(6561);
    const LUT_RENJU_BLACK = new Uint8Array(6561);

    // 预计算中心位置权重（越靠近天元越优）
    const POS_WEIGHT = new Int16Array(CELLS);
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const dr = Math.abs(r - 7);
        const dc = Math.abs(c - 7);
        POS_WEIGHT[r * SIZE + c] = Math.max(0, 14 - (dr + dc)) * 6;
      }
    }

    // Zobrist 随机数表 (高低 32 位组合)
    const ZOBRIST_LO = new Uint32Array(CELLS * 3);
    const ZOBRIST_HI = new Uint32Array(CELLS * 3);
    let seed = 0x9e3779b9;
    function nextRand32() {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return seed >>> 0;
    }
    for (let i = 0; i < CELLS * 3; i++) {
      ZOBRIST_LO[i] = nextRand32();
      ZOBRIST_HI[i] = nextRand32();
    }

    // 置换表 (64K 桶)
    const TT_SIZE = 1 << 16;
    const TT_MASK = TT_SIZE - 1;
    const ttKeyHi = new Uint32Array(TT_SIZE);
    const ttKeyLo = new Uint32Array(TT_SIZE);
    const ttScore = new Int32Array(TT_SIZE);
    const ttDepth = new Int8Array(TT_SIZE);
    const ttFlag = new Uint8Array(TT_SIZE); // 1: EXACT, 2: LOWER, 3: UPPER
    const ttMove = new Int16Array(TT_SIZE);

    const TT_EXACT = 1;
    const TT_LOWER = 2;
    const TT_UPPER = 3;

    // 预计算 9 格棋型表 [0..8], 中心 index=4 固定为己方棋子(1)
    function classifyLine9(arr, exactFiveOnly) {
      // 1. 中心连续同色长度
      let left = 4;
      while (left > 0 && arr[left - 1] === 1) left--;
      let right = 4;
      while (right < 8 && arr[right + 1] === 1) right++;
      const runLen = right - left + 1;

      if (runLen === 5) return PAT_FIVE;
      if (runLen > 5) return exactFiveOnly ? PAT_OVERLINE : PAT_FIVE;

      // 2. 扫描包含中心(4)的所有 5 格窗口 [s..s+4], s ∈ [0..4]
      // 按 4 颗同色棋子坐标签名去重
      const fourGroups = new Map();
      for (let s = 0; s <= 4; s++) {
        if (exactFiveOnly) {
          if (s > 0 && arr[s - 1] === 1) continue;
          if (s + 5 <= 8 && arr[s + 5] === 1) continue;
        }
        let ones = 0;
        let emptyIdx = -1;
        let blocked = false;
        let mask = 0;
        for (let k = s; k < s + 5; k++) {
          const v = arr[k];
          if (v === 1) {
            ones++;
            mask |= (1 << k);
          } else if (v === 0) {
            emptyIdx = k;
          } else {
            blocked = true;
            break;
          }
        }
        if (!blocked && ones === 4 && emptyIdx !== -1) {
          if (!fourGroups.has(mask)) {
            fourGroups.set(mask, new Set());
          }
          fourGroups.get(mask).add(emptyIdx);
        }
      }

      if (fourGroups.size >= 2) return PAT_DOUBLE_FOUR;
      if (fourGroups.size === 1) {
        const completions = fourGroups.values().next().value;
        return completions.size >= 2 ? PAT_LIVE_FOUR : PAT_RUSH_FOUR;
      }

      return PAT_NONE;
    }

    function initLUTForMode(lut, exactFiveOnly) {
      const line = new Uint8Array(9);
      line[4] = 1;

      // 第一轮：标记 FIVE / OVERLINE / DOUBLE_FOUR / LIVE_FOUR / RUSH_FOUR
      for (let code = 0; code < 6561; code++) {
        let tmp = code;
        for (let i = 0; i < 8; i++) {
          const pos = i < 4 ? i : i + 1;
          line[pos] = tmp % 3;
          tmp = (tmp / 3) | 0;
        }
        lut[code] = classifyLine9(line, exactFiveOnly);
      }

      // 辅助编码函数
      function encodeLine(arr) {
        let c = 0;
        for (let i = 0; i < 8; i++) {
          const pos = i < 4 ? i : i + 1;
          c += arr[pos] * POW3[i];
        }
        return c;
      }

      // 第二轮：标记 LIVE_THREE 与 SLEEP_THREE（一步补子能变 LIVE_FOUR 或 RUSH_FOUR）
      const tier3 = new Uint8Array(6561);
      for (let code = 0; code < 6561; code++) {
        if (lut[code] !== PAT_NONE) continue;
        let tmp = code;
        for (let i = 0; i < 8; i++) {
          const pos = i < 4 ? i : i + 1;
          line[pos] = tmp % 3;
          tmp = (tmp / 3) | 0;
        }
        let canLiveFour = false;
        let canRushFour = false;
        for (let p = 0; p < 9; p++) {
          if (p === 4 || line[p] !== 0) continue;
          line[p] = 1;
          const nextPat = lut[encodeLine(line)];
          line[p] = 0;
          if (nextPat === PAT_LIVE_FOUR || nextPat === PAT_DOUBLE_FOUR) {
            canLiveFour = true;
            break;
          } else if (nextPat === PAT_RUSH_FOUR) {
            canRushFour = true;
          }
        }
        if (canLiveFour) tier3[code] = PAT_LIVE_THREE;
        else if (canRushFour) tier3[code] = PAT_SLEEP_THREE;
      }
      for (let code = 0; code < 6561; code++) {
        if (tier3[code]) lut[code] = tier3[code];
      }

      // 第三轮：标记 LIVE_TWO 与 SLEEP_TWO（一步补子能变 LIVE_THREE 或 SLEEP_THREE）
      for (let code = 0; code < 6561; code++) {
        if (lut[code] !== PAT_NONE) continue;
        let tmp = code;
        for (let i = 0; i < 8; i++) {
          const pos = i < 4 ? i : i + 1;
          line[pos] = tmp % 3;
          tmp = (tmp / 3) | 0;
        }
        let canLiveThree = false;
        let canSleepThree = false;
        for (let p = 1; p < 8; p++) {
          if (p === 4 || line[p] !== 0) continue;
          line[p] = 1;
          const nextPat = lut[encodeLine(line)];
          line[p] = 0;
          if (nextPat === PAT_LIVE_THREE) {
            canLiveThree = true;
            break;
          } else if (nextPat === PAT_SLEEP_THREE) {
            canSleepThree = true;
          }
        }
        if (canLiveThree) lut[code] = PAT_LIVE_TWO;
        else if (canSleepThree) lut[code] = PAT_SLEEP_TWO;
      }
    }

    initLUTForMode(LUT_STD, false);
    initLUTForMode(LUT_RENJU_BLACK, true);

    /**
     * 获取在 (r, c) 处颜色为 color 的棋子在单个方向上的棋型
     */
    function getDirPattern(board, r, c, dr, dc, color, forbiddenRules) {
      let code = 0;
      let bit = 0;
      for (let step = -4; step <= 4; step++) {
        if (step === 0) continue;
        const nr = r + step * dr;
        const nc = c + step * dc;
        let v = 2; // 边界视作阻挡
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
          const cell = board[nr * SIZE + nc];
          if (cell === EMPTY) v = 0;
          else if (cell === color) v = 1;
          else v = 2;
        }
        code += v * POW3[bit++];
      }
      const lut = (forbiddenRules && color === BLACK) ? LUT_RENJU_BLACK : LUT_STD;
      return lut[code];
    }

    /**
     * 评估在空位 pos=(r,c) 落子 color 的单点进攻/防守战术价值与复合杀型
     * 返回整数分值（若为黑方禁手点返回 -1）
     */
    function evaluatePointScore(board, pos, color, forbiddenRules) {
      const r = (pos / SIZE) | 0;
      const c = pos % SIZE;

      let fives = 0;
      let overlines = 0;
      let liveFours = 0;
      let rushFours = 0;
      let liveThrees = 0;
      let sleepThrees = 0;
      let liveTwos = 0;
      let sleepTwos = 0;

      for (let d = 0; d < 4; d++) {
        const pat = getDirPattern(board, r, c, DIRS[d][0], DIRS[d][1], color, forbiddenRules);
        switch (pat) {
          case PAT_FIVE: fives++; break;
          case PAT_OVERLINE: overlines++; break;
          case PAT_DOUBLE_FOUR: rushFours += 2; break;
          case PAT_LIVE_FOUR: liveFours++; break;
          case PAT_RUSH_FOUR: rushFours++; break;
          case PAT_LIVE_THREE: liveThrees++; break;
          case PAT_SLEEP_THREE: sleepThrees++; break;
          case PAT_LIVE_TWO: liveTwos++; break;
          case PAT_SLEEP_TWO: sleepTwos++; break;
        }
      }

      if (fives > 0) return 50000000;

      if (forbiddenRules && color === BLACK) {
        if (overlines > 0) return -1;
        if (liveFours + rushFours >= 2) return -1;
        if (liveThrees >= 2) return -1;
      }

      if (liveFours > 0 || rushFours >= 2) return 5000000;
      if (rushFours >= 1 && liveThrees >= 1) return 3600000;
      if (liveThrees >= 2) return 1800000;

      let score = POS_WEIGHT[pos];
      score += rushFours * 110000;
      score += liveThrees * 95000;
      score += sleepThrees * 7200;
      score += liveTwos * 2800;
      score += sleepTwos * 360;
      if (liveThrees === 1 && liveTwos >= 1) score += 28000;
      if (rushFours === 1 && liveTwos >= 1) score += 32000;

      return score;
    }

    /**
     * 快速盘面整体估值（站在 rootColor 视角，结合双方所有已落棋子的四向棋型）
     */
    function evaluateBoard(board, turnColor, forbiddenRules) {
      let blackScore = 0;
      let whiteScore = 0;
      let bRush4 = 0, bLive3 = 0;
      let wRush4 = 0, wLive3 = 0;

      for (let pos = 0; pos < CELLS; pos++) {
        const cell = board[pos];
        if (cell === EMPTY) continue;
        const r = (pos / SIZE) | 0;
        const c = pos % SIZE;

        let s = POS_WEIGHT[pos];
        for (let d = 0; d < 4; d++) {
          const pat = getDirPattern(board, r, c, DIRS[d][0], DIRS[d][1], cell, forbiddenRules);
          switch (pat) {
            case PAT_FIVE: s += 25000000; break;
            case PAT_LIVE_FOUR:
            case PAT_DOUBLE_FOUR:
              s += 1200000;
              if (cell === BLACK) bRush4 += 2; else wRush4 += 2;
              break;
            case PAT_RUSH_FOUR:
              s += 90000;
              if (cell === BLACK) bRush4++; else wRush4++;
              break;
            case PAT_LIVE_THREE:
              s += 65000;
              if (cell === BLACK) bLive3++; else wLive3++;
              break;
            case PAT_SLEEP_THREE: s += 5000; break;
            case PAT_LIVE_TWO: s += 1600; break;
            case PAT_SLEEP_TWO: s += 220; break;
          }
        }
        if (cell === BLACK) blackScore += s;
        else whiteScore += s;
      }

      // 轮到行动的一方享有先手威胁加成
      if (turnColor === BLACK) {
        if (bRush4 >= 4) blackScore += 2800000; // 存在冲四点（4颗子贡献约4次计数）
        else if (bLive3 >= 3) blackScore += 420000;
      } else {
        if (wRush4 >= 4) whiteScore += 2800000;
        else if (wLive3 >= 3) whiteScore += 420000;
      }

      return turnColor === BLACK ? (blackScore - whiteScore) : (whiteScore - blackScore);
    }

    /**
     * 生成并按攻防综合评分排序候选落子点（仅搜索距离已有棋子 Chebyshev 距离 <= 2 的邻域）
     */
    function generateOrderedMoves(board, color, forbiddenRules, maxCandidates, ttBestMove) {
      const opp = color === BLACK ? WHITE : BLACK;
      const hasNeighbor = new Uint8Array(CELLS);
      let stoneCount = 0;

      for (let pos = 0; pos < CELLS; pos++) {
        if (board[pos] === EMPTY) continue;
        stoneCount++;
        const r = (pos / SIZE) | 0;
        const c = pos % SIZE;
        const r0 = r > 2 ? r - 2 : 0;
        const r1 = r < SIZE - 3 ? r + 2 : SIZE - 1;
        const c0 = c > 2 ? c - 2 : 0;
        const c1 = c < SIZE - 3 ? c + 2 : SIZE - 1;
        for (let nr = r0; nr <= r1; nr++) {
          const rowOff = nr * SIZE;
          for (let nc = c0; nc <= c1; nc++) {
            if (board[rowOff + nc] === EMPTY) {
              hasNeighbor[rowOff + nc] = 1;
            }
          }
        }
      }

      if (stoneCount === 0) {
        return [{ pos: 7 * SIZE + 7, score: 100000, atk: 50000, def: 50000 }];
      }

      const list = [];
      for (let pos = 0; pos < CELLS; pos++) {
        if (!hasNeighbor[pos]) continue;

        const atk = evaluatePointScore(board, pos, color, forbiddenRules);
        if (atk < 0) continue; // 黑方禁手跳过

        let def = evaluatePointScore(board, pos, opp, forbiddenRules);
        if (def < 0) def = 0; // 对手禁手点无需防守

        // 进攻略高于同级防守（先手优势）
        let combined = atk * 1.12 + def;
        if (pos === ttBestMove) combined += 90000000;

        list.push({ pos, score: combined, atk, def });
      }

      list.sort((a, b) => b.score - a.score);

      // 若存在必胜（成五）或必防（对手成五），直接截断无意义分支以极大加速搜索
      if (list.length > 0) {
        if (list[0].atk >= 50000000) {
          return [list[0]];
        }
        const urgentBlocks = list.filter((m) => m.def >= 50000000 || m.atk >= 5000000);
        if (urgentBlocks.length > 0) {
          return urgentBlocks.slice(0, 6);
        }
      }

      return maxCandidates && list.length > maxCandidates ? list.slice(0, maxCandidates) : list;
    }

    /**
     * VCF 连续冲四算杀搜索（大师难度与支招专用：快速找出强制冲四连胜杀棋）
     */
    function searchVCF(board, attacker, forbiddenRules, depthLeft, deadline) {
      if (depthLeft <= 0 || Date.now() > deadline) return -1;
      const defender = attacker === BLACK ? WHITE : BLACK;

      const candidates = generateOrderedMoves(board, attacker, forbiddenRules, 14, -1);
      for (let i = 0; i < candidates.length; i++) {
        const mv = candidates[i];
        if (mv.atk >= 50000000) return mv.pos; // 一步成五
        if (mv.atk >= 5000000) return mv.pos;  // 活四或双冲四必胜

        // 仅展开冲四手（atk >= 110000 且存在四型）
        if (mv.atk < 105000) break;

        const r = (mv.pos / SIZE) | 0;
        const c = mv.pos % SIZE;
        let hasFour = false;
        for (let d = 0; d < 4; d++) {
          const pat = getDirPattern(board, r, c, DIRS[d][0], DIRS[d][1], attacker, forbiddenRules);
          if (pat === PAT_RUSH_FOUR || pat === PAT_LIVE_FOUR || pat === PAT_DOUBLE_FOUR) {
            hasFour = true;
            break;
          }
        }
        if (!hasFour) continue;

        // 模拟攻方冲四
        board[mv.pos] = attacker;

        // 找出守方唯一的挡四点（对手成五威胁点）
        let blockPos = -1;
        let multiThreats = false;
        for (let p = 0; p < CELLS; p++) {
          if (board[p] !== EMPTY) continue;
          // 仅需检查与 mv.pos 同线距离 <= 4 的格点
          const pr = (p / SIZE) | 0;
          const pc = p % SIZE;
          if (Math.abs(pr - r) > 4 || Math.abs(pc - c) > 4) continue;
          const threat = evaluatePointScore(board, p, attacker, forbiddenRules);
          if (threat >= 50000000) {
            if (blockPos !== -1) {
              multiThreats = true;
              break;
            }
            blockPos = p;
          }
        }

        if (multiThreats) {
          board[mv.pos] = EMPTY;
          return mv.pos;
        }

        if (blockPos !== -1) {
          // 若守方挡点恰为黑方禁手，则黑方无法防守，攻方直接胜
          if (forbiddenRules && defender === BLACK && evaluatePointScore(board, blockPos, BLACK, true) < 0) {
            board[mv.pos] = EMPTY;
            return mv.pos;
          }

          // 若守方挡四的同时反成五连，则此冲四不成立
          const counterScore = evaluatePointScore(board, blockPos, defender, forbiddenRules);
          if (counterScore >= 50000000) {
            board[mv.pos] = EMPTY;
            continue;
          }

          board[blockPos] = defender;
          const nextWin = searchVCF(board, attacker, forbiddenRules, depthLeft - 2, deadline);
          board[blockPos] = EMPTY;
          board[mv.pos] = EMPTY;

          if (nextWin !== -1) {
            return mv.pos;
          }
        } else {
          board[mv.pos] = EMPTY;
        }
      }
      return -1;
    }

    /**
     * 计算当前盘面 Zobrist Hash
     */
    function computeHash(board, turnColor) {
      let lo = turnColor === BLACK ? 0x12345678 : 0x87654321;
      let hi = turnColor === BLACK ? 0xabcdef01 : 0x10fedcba;
      for (let i = 0; i < CELLS; i++) {
        const v = board[i];
        if (v !== EMPTY) {
          const k = i * 3 + v;
          lo = (lo ^ ZOBRIST_LO[k]) >>> 0;
          hi = (hi ^ ZOBRIST_HI[k]) >>> 0;
        }
      }
      return { lo, hi };
    }

    /**
     * Negamax + Alpha-Beta + PVS + Zobrist 置换表搜索
     */
    let searchAborted = false;
    let nodeCounter = 0;

    function negamax(board, depth, alpha, beta, color, forbiddenRules, hashLo, hashHi, deadline, maxBreadth) {
      nodeCounter++;
      if ((nodeCounter & 511) === 0 && Date.now() > deadline) {
        searchAborted = true;
        return 0;
      }

      const alphaOrig = alpha;
      const idx = hashLo & TT_MASK;
      let ttBest = -1;

      if (ttKeyLo[idx] === hashLo && ttKeyHi[idx] === hashHi) {
        ttBest = ttMove[idx];
        if (ttDepth[idx] >= depth) {
          const sc = ttScore[idx];
          const fl = ttFlag[idx];
          if (fl === TT_EXACT) return sc;
          if (fl === TT_LOWER && sc > alpha) alpha = sc;
          else if (fl === TT_UPPER && sc < beta) beta = sc;
          if (alpha >= beta) return sc;
        }
      }

      if (depth <= 0) {
        return evaluateBoard(board, color, forbiddenRules);
      }

      const moves = generateOrderedMoves(board, color, forbiddenRules, maxBreadth, ttBest);
      if (moves.length === 0) return 0;

      // 若一步直接连五，立即返回高分（越早连五分越高）
      if (moves[0].atk >= 50000000) {
        return 40000000 + depth * 10000;
      }

      const opp = color === BLACK ? WHITE : BLACK;
      let bestScore = -999999999;
      let bestPos = moves[0].pos;

      for (let i = 0; i < moves.length; i++) {
        const pos = moves[i].pos;
        board[pos] = color;

        const zIdx = pos * 3 + color;
        const nextLo = (hashLo ^ ZOBRIST_LO[zIdx] ^ 0x957131f9) >>> 0;
        const nextHi = (hashHi ^ ZOBRIST_HI[zIdx] ^ 0xba57c9e1) >>> 0;

        let score;
        if (i === 0) {
          score = -negamax(board, depth - 1, -beta, -alpha, opp, forbiddenRules, nextLo, nextHi, deadline, maxBreadth);
        } else {
          // PVS 零窗口探测
          score = -negamax(board, depth - 1, -alpha - 1, -alpha, opp, forbiddenRules, nextLo, nextHi, deadline, maxBreadth);
          if (score > alpha && score < beta && !searchAborted) {
            score = -negamax(board, depth - 1, -beta, -alpha, opp, forbiddenRules, nextLo, nextHi, deadline, maxBreadth);
          }
        }

        board[pos] = EMPTY;

        if (searchAborted) return 0;

        if (score > bestScore) {
          bestScore = score;
          bestPos = pos;
        }
        if (score > alpha) {
          alpha = score;
        }
        if (alpha >= beta) {
          break;
        }
      }

      // 存入置换表
      ttKeyLo[idx] = hashLo;
      ttKeyHi[idx] = hashHi;
      ttScore[idx] = bestScore;
      ttDepth[idx] = depth;
      ttMove[idx] = bestPos;
      if (bestScore <= alphaOrig) ttFlag[idx] = TT_UPPER;
      else if (bestScore >= beta) ttFlag[idx] = TT_LOWER;
      else ttFlag[idx] = TT_EXACT;

      return bestScore;
    }

    /**
     * 开局定式微调（前两手增加国风古典均衡开局丰富度）
     */
    function pickOpeningMove(board, color) {
      let stones = 0;
      let firstPos = -1;
      for (let i = 0; i < CELLS; i++) {
        if (board[i] !== EMPTY) {
          stones++;
          firstPos = i;
        }
      }
      if (stones === 0) {
        return { pos: 7 * SIZE + 7, label: '天元起势' };
      }
      if (stones === 1 && color === WHITE) {
        const r = (firstPos / SIZE) | 0;
        const c = firstPos % SIZE;
        // 若黑首手在棋盘中腹，白棋随机应以斜邻（花月/浦月系）或直邻（寒星/溪月系）
        if (r >= 4 && r <= 10 && c >= 4 && c <= 10) {
          const offsets = [
            [-1, -1], [-1, 1], [1, -1], [1, 1],
            [-1, 0], [1, 0], [0, -1], [0, 1]
          ];
          const pick = offsets[(Math.random() * offsets.length) | 0];
          return { pos: (r + pick[0]) * SIZE + (c + pick[1]), label: '贴身应势' };
        }
      }
      return null;
    }

    /**
     * 为选定的最佳落点生成地道国风战术解说标签
     */
    function describeTacticalReason(board, pos, color, forbiddenRules, isVCF) {
      const opp = color === BLACK ? WHITE : BLACK;
      const atk = evaluatePointScore(board, pos, color, forbiddenRules);
      const def = evaluatePointScore(board, pos, opp, forbiddenRules);

      if (atk >= 50000000) return '连五制胜';
      if (def >= 50000000) return '急防连五';
      if (atk >= 5000000) return '活四必胜';
      if (isVCF) return '连冲杀局';
      if (def >= 5000000) return '急封四杀';
      if (atk >= 3600000) return '四三胜势';
      if (def >= 3600000) return '化解四三';
      if (atk >= 1800000) return '双三妙手';
      if (def >= 1800000) return '封堵双三';
      if (atk >= 95000 && def >= 95000) return '攻守兼备';
      if (atk >= 110000) return '冲四争先';
      if (atk >= 95000) return '活三催杀';
      if (def >= 95000) return '牵制敌势';
      return '占势拓局';
    }

    /**
     * 核心最佳落点求解入口
     */
    function computeBestMove(boardArr, color, difficulty, forbiddenRules, forHint) {
      const board = new Int8Array(boardArr);

      // 开局快速响应
      if (!forHint) {
        const opening = pickOpeningMove(board, color);
        if (opening) {
          return {
            r: (opening.pos / SIZE) | 0,
            c: opening.pos % SIZE,
            label: opening.label
          };
        }
      } else {
        let count = 0;
        for (let i = 0; i < CELLS; i++) if (board[i] !== EMPTY) count++;
        if (count === 0) return { r: 7, c: 7, label: '天元起势' };
      }

      // 难度参数配置
      const level = forHint ? 'master' : (difficulty || 'hard');
      const configMap = {
        easy:   { maxDepth: 1, timeMs: 120, breadth: 10, vcfDepth: 0, jitter: 0.28 },
        medium: { maxDepth: 3, timeMs: 240, breadth: 12, vcfDepth: 0, jitter: 0.06 },
        hard:   { maxDepth: 6, timeMs: 420, breadth: 14, vcfDepth: 6, jitter: 0 },
        master: { maxDepth: 8, timeMs: forHint ? 420 : 820, breadth: 16, vcfDepth: 10, jitter: 0 }
      };
      const cfg = configMap[level] || configMap.hard;

      const rootMoves = generateOrderedMoves(board, color, forbiddenRules, cfg.breadth, -1);
      if (rootMoves.length === 0) {
        // 极端情况：所有邻近点均禁手或棋盘将满，寻找任意合法空位
        for (let p = 0; p < CELLS; p++) {
          if (board[p] === EMPTY && evaluatePointScore(board, p, color, forbiddenRules) >= 0) {
            return { r: (p / SIZE) | 0, c: p % SIZE, label: '随缘落子' };
          }
        }
        return null;
      }

      // 1. 唯一必应手或直接成五
      if (rootMoves.length === 1 || rootMoves[0].atk >= 50000000) {
        const bestPos = rootMoves[0].pos;
        return {
          r: (bestPos / SIZE) | 0,
          c: bestPos % SIZE,
          label: describeTacticalReason(board, bestPos, color, forbiddenRules, false)
        };
      }

      // 入门难度：带有适度人性化随机性，让初学者有赢棋乐趣（但仍大概率堵直接五连）
      if (level === 'easy') {
        if (rootMoves[0].def >= 50000000 && Math.random() < 0.82) {
          const p = rootMoves[0].pos;
          return { r: (p / SIZE) | 0, c: p % SIZE, label: '急防连五' };
        }
        const poolSize = Math.min(4, rootMoves.length);
        const topScore = rootMoves[0].score;
        const viable = rootMoves.slice(0, poolSize).filter((m) => m.score >= topScore * 0.42);
        const chosen = viable[(Math.random() * viable.length) | 0] || rootMoves[0];
        return {
          r: (chosen.pos / SIZE) | 0,
          c: chosen.pos % SIZE,
          label: describeTacticalReason(board, chosen.pos, color, forbiddenRules, false)
        };
      }

      const startTime = Date.now();
      const deadline = startTime + cfg.timeMs;

      // 2. 高手/大师难度：当对手无迫在眉睫的成五威胁时，优先尝试 VCF 连续冲四算杀
      if (cfg.vcfDepth > 0 && rootMoves[0].def < 5000000) {
        const vcfDeadline = startTime + Math.min(220, cfg.timeMs * 0.32);
        const vcfMove = searchVCF(board, color, forbiddenRules, cfg.vcfDepth, vcfDeadline);
        if (vcfMove !== -1) {
          return {
            r: (vcfMove / SIZE) | 0,
            c: vcfMove % SIZE,
            label: describeTacticalReason(board, vcfMove, color, forbiddenRules, true)
          };
        }
      }

      // 3. 迭代加深 Negamax Alpha-Beta 搜索
      const { lo: rootLo, hi: rootHi } = computeHash(board, color);
      const opp = color === BLACK ? WHITE : BLACK;
      let bestMovePos = rootMoves[0].pos;
      searchAborted = false;
      nodeCounter = 0;

      for (let depth = 2; depth <= cfg.maxDepth; depth += 2) {
        let iterBestPos = bestMovePos;
        let iterBestScore = -999999999;
        let alpha = -999999999;
        const beta = 999999999;

        // 将上一轮最佳着法排到首位以最大化剪枝效率
        rootMoves.sort((a, b) => {
          if (a.pos === bestMovePos) return -1;
          if (b.pos === bestMovePos) return 1;
          return b.score - a.score;
        });

        for (let i = 0; i < rootMoves.length; i++) {
          const pos = rootMoves[i].pos;
          board[pos] = color;

          const zIdx = pos * 3 + color;
          const nextLo = (rootLo ^ ZOBRIST_LO[zIdx] ^ 0x957131f9) >>> 0;
          const nextHi = (rootHi ^ ZOBRIST_HI[zIdx] ^ 0xba57c9e1) >>> 0;

          let sc;
          if (i === 0) {
            sc = -negamax(board, depth - 1, -beta, -alpha, opp, forbiddenRules, nextLo, nextHi, deadline, cfg.breadth);
          } else {
            sc = -negamax(board, depth - 1, -alpha - 1, -alpha, opp, forbiddenRules, nextLo, nextHi, deadline, cfg.breadth);
            if (sc > alpha && !searchAborted) {
              sc = -negamax(board, depth - 1, -beta, -alpha, opp, forbiddenRules, nextLo, nextHi, deadline, cfg.breadth);
            }
          }

          board[pos] = EMPTY;

          if (searchAborted) break;

          // 进阶难度加入极轻微同分扰动让棋路不死板
          if (cfg.jitter > 0) {
            sc += (Math.random() - 0.5) * Math.abs(sc) * cfg.jitter;
          }

          if (sc > iterBestScore) {
            iterBestScore = sc;
            iterBestPos = pos;
          }
          if (sc > alpha) {
            alpha = sc;
          }
        }

        if (!searchAborted) {
          bestMovePos = iterBestPos;
          // 已找到必胜杀棋则提前结束加深
          if (iterBestScore >= 35000000) break;
        } else {
          break;
        }

        if (Date.now() > startTime + cfg.timeMs * 0.65) break;
      }

      return {
        r: (bestMovePos / SIZE) | 0,
        c: bestMovePos % SIZE,
        label: describeTacticalReason(board, bestMovePos, color, forbiddenRules, false)
      };
    }

    return { computeBestMove };
  }

  // 若当前处于 Worker 线程中直接监听消息
  if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    const engine = aiWorkerKernel();
    self.onmessage = function (e) {
      const { reqId, board, color, difficulty, forbiddenRules, forHint } = e.data;
      const result = engine.computeBestMove(board, color, difficulty, forbiddenRules, forHint);
      self.postMessage({ reqId, result });
    };
    return;
  }

  // 主线程封装：创建 Blob Web Worker（兼容 http:// NAS、https:// 与本地 file:// 双击预览）
  class GomokuAIClient {
    constructor() {
      this.worker = null;
      this.fallbackEngine = null;
      this.seq = 0;
      this.pending = new Map();
      this._initWorker();
    }

    _initWorker() {
      try {
        const workerSrc = `
          const kernelFactory = ${aiWorkerKernel.toString()};
          const engine = kernelFactory();
          self.onmessage = function(e) {
            const { reqId, board, color, difficulty, forbiddenRules, forHint } = e.data;
            const result = engine.computeBestMove(board, color, difficulty, forbiddenRules, forHint);
            self.postMessage({ reqId, result });
          };
        `;
        const blob = new Blob([workerSrc], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        this.worker = new Worker(url);
        this.worker.onmessage = (e) => {
          const { reqId, result } = e.data;
          const entry = this.pending.get(reqId);
          if (entry) {
            this.pending.delete(reqId);
            entry.resolve(result);
          }
        };
        this.worker.onerror = () => {
          this.worker = null;
        };
      } catch (_) {
        this.worker = null;
      }
    }

    requestMove(params) {
      const reqId = ++this.seq;
      if (this.worker) {
        return new Promise((resolve) => {
          this.pending.set(reqId, { resolve });
          this.worker.postMessage({
            reqId,
            board: Array.from(params.board),
            color: params.color,
            difficulty: params.difficulty,
            forbiddenRules: Boolean(params.forbiddenRules),
            forHint: Boolean(params.forHint)
          });
        });
      }

      // 降级：异步宏任务执行，确保 UI 不卡顿
      return new Promise((resolve) => {
        setTimeout(() => {
          if (!this.fallbackEngine) {
            this.fallbackEngine = aiWorkerKernel();
          }
          const res = this.fallbackEngine.computeBestMove(
            params.board,
            params.color,
            params.difficulty,
            Boolean(params.forbiddenRules),
            Boolean(params.forHint)
          );
          resolve(res);
        }, 24);
      });
    }

    cancelAll() {
      this.pending.forEach((entry) => entry.resolve(null));
      this.pending.clear();
    }
  }

  global.GomokuAIClient = GomokuAIClient;
})(typeof self !== 'undefined' ? self : window);

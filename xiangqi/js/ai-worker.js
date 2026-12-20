/**
 * 雅韵中国象棋 - 多线程智能对弈与支招引擎 (Web Worker + Blob 跨协议支持)
 * 特性：
 * - 经典开中残子力与 90 格子力位置价值表 (PST)
 * - Zobrist 64位哈希置换表 + MVV-LVA 吃子启发 + Killer 杀手启发
 * - 静态延伸搜索 (Quiescence Search) 消除兑子水平线效应
 * - 迭代加深 PVS Alpha-Beta 搜索（入门 / 进阶 / 高手 / 大师 四档棋力）
 * - 古谱开局库（中炮、屏风马、飞相、仙人指路）与汉语战术支招评注
 */
(function (global) {
  'use strict';

  function xiangqiAIKernel() {
    const ROWS = 10;
    const COLS = 9;
    const CELLS = 90;
    const EMPTY = 0;
    const RED = 1;
    const BLACK = 2;

    const KING = 1;
    const ADVISOR = 2;
    const ELEPHANT = 3;
    const HORSE = 4;
    const ROOK = 5;
    const CANNON = 6;
    const PAWN = 7;

    const ORTH_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const DIAG_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const HORSE_STEPS = [
      [-2, -1, -1, 0], [-2, 1, -1, 0],
      [2, -1, 1, 0],   [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1],
      [-1, 2, 0, 1],   [1, 2, 0, 1]
    ];
    const HORSE_CHECKS = [
      [-2, -1, -1, -1], [-2, 1, -1, 1],
      [2, -1, 1, -1],   [2, 1, 1, 1],
      [-1, -2, -1, -1], [1, -2, 1, -1],
      [-1, 2, -1, 1],   [1, 2, 1, 1]
    ];

    // 基础子力分值
    const BASE_VAL = [0, 10000, 210, 210, 435, 940, 465, 110];

    // 红方视角 (row 0 为敌底线，row 9 为己底线) 位置价值加成表 (PST)
    const PST_KING = [
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0,  0,  0,  0,  0,  0,  0,
      0,  0,  0, -8, -8, -8,  0,  0,  0,
      0,  0,  0,  2,  6,  2,  0,  0,  0,
      0,  0,  0, 10, 18, 10,  0,  0,  0
    ];

    const PST_ADVISOR = [
      0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,
      0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,
      0,0,0,0,0,0,0,0,0,
      0,0,0,  0, 0,  0, 0,0,0,
      0,0,0,  0,22,  0, 0,0,0,
      0,0,0,  6, 0,  6, 0,0,0
    ];

    const PST_ELEPHANT = [
      0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,
      0,0,0,0,0,0,0,0,0,  0,0,0,0,0,0,0,0,0,
      0, 0,10, 0, 0, 0,10, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      8, 0, 0, 0,24, 0, 0, 0, 8,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0,12, 0, 0, 0,12, 0, 0
    ];

    const PST_HORSE = [
       4,  8, 16, 12,  4, 12, 16,  8,  4,
       8, 22, 36, 28, 16, 28, 36, 22,  8,
      14, 28, 42, 48, 36, 48, 42, 28, 14,
      12, 26, 34, 42, 38, 42, 34, 26, 12,
      10, 20, 28, 34, 32, 34, 28, 20, 10,
       8, 16, 26, 30, 28, 30, 26, 16,  8,
       4, 12, 20, 22, 20, 22, 20, 12,  4,
       4,  8, 18, 14, 12, 14, 18,  8,  4,
       0,  4, 10, 10, -8, 10, 10,  4,  0,
      -4, -6,  4,  4, -6,  4,  4, -6, -4
    ];

    const PST_ROOK = [
      18, 26, 22, 34, 32, 34, 22, 26, 18,
      20, 32, 28, 42, 40, 42, 28, 32, 20,
      16, 28, 22, 34, 32, 34, 22, 28, 16,
      16, 26, 22, 32, 30, 32, 22, 26, 16,
      14, 26, 20, 30, 28, 30, 20, 26, 14,
      12, 24, 18, 28, 26, 28, 18, 24, 12,
       8, 20, 14, 24, 20, 24, 14, 20,  8,
       8, 18, 12, 22, 18, 22, 12, 18,  8,
      10, 20, 14, 22, 12, 22, 14, 20, 10,
      -4, 12,  6, 18,  4, 18,  6, 12, -4
    ];

    const PST_CANNON = [
      16, 18, 14, 10,  8, 10, 14, 18, 16,
      12, 16, 14, 14, 16, 14, 14, 16, 12,
      12, 14, 16, 20, 26, 20, 16, 14, 12,
      10, 12, 14, 20, 28, 20, 14, 12, 10,
       8, 10, 14, 18, 26, 18, 14, 10,  8,
       6,  8, 12, 16, 24, 16, 12,  8,  6,
       4,  8, 10, 12, 18, 12, 10,  8,  4,
       6, 12, 12, 14, 26, 14, 12, 12,  6,
       2,  4,  4,  6,  8,  6,  4,  4,  2,
       0,  2,  4,  6,  6,  6,  4,  2,  0
    ];

    const PST_PAWN = [
       6, 12, 18, 28, 34, 28, 18, 12,  6,
      26, 38, 52, 72, 84, 72, 52, 38, 26,
      26, 38, 50, 68, 78, 68, 50, 38, 26,
      20, 32, 42, 56, 62, 56, 42, 32, 20,
      14, 22, 30, 38, 42, 38, 30, 22, 14,
       4,  0, 10,  0, 14,  0, 10,  0,  4,
      -2,  0,  4,  0,  8,  0,  4,  0, -2,
       0,  0,  0,  0,  0,  0,  0,  0,  0,
       0,  0,  0,  0,  0,  0,  0,  0,  0,
       0,  0,  0,  0,  0,  0,  0,  0,  0
    ];

    const PST_TABLE = [null, PST_KING, PST_ADVISOR, PST_ELEPHANT, PST_HORSE, PST_ROOK, PST_CANNON, PST_PAWN];

    // Zobrist 64-bit 哈希表 (90 格 x 15 状态)
    const Z_LO = new Uint32Array(CELLS * 16);
    const Z_HI = new Uint32Array(CELLS * 16);
    let seed = 0x517cc1b7;
    function rand32() {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return seed >>> 0;
    }
    for (let i = 0; i < Z_LO.length; i++) {
      Z_LO[i] = rand32();
      Z_HI[i] = rand32();
    }

    const TT_SIZE = 1 << 16;
    const TT_MASK = TT_SIZE - 1;
    const ttLo = new Uint32Array(TT_SIZE);
    const ttHi = new Uint32Array(TT_SIZE);
    const ttScore = new Int32Array(TT_SIZE);
    const ttDepth = new Int8Array(TT_SIZE);
    const ttFlag = new Uint8Array(TT_SIZE);
    const ttMove = new Uint16Array(TT_SIZE); // (fromIdx << 7) | toIdx

    const TT_EXACT = 1;
    const TT_LOWER = 2;
    const TT_UPPER = 3;

    const killers = new Uint16Array(32 * 2);

    function encodeMove(fromIdx, toIdx) {
      return (fromIdx << 7) | toIdx;
    }

    function inPalace(r, c, side) {
      if (c < 3 || c > 5) return false;
      return side === RED ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
    }

    function inOwnHalf(r, side) {
      return side === RED ? r >= 5 : r <= 4;
    }

    function findKingPos(board, side) {
      const target = side === RED ? KING : -KING;
      if (side === RED) {
        for (let r = 7; r <= 9; r++) {
          for (let c = 3; c <= 5; c++) {
            if (board[r * 9 + c] === target) return r * 9 + c;
          }
        }
      } else {
        for (let r = 0; r <= 2; r++) {
          for (let c = 3; c <= 5; c++) {
            if (board[r * 9 + c] === target) return r * 9 + c;
          }
        }
      }
      for (let i = 0; i < CELLS; i++) {
        if (board[i] === target) return i;
      }
      return -1;
    }

    function isInCheck(board, side) {
      const kPos = findKingPos(board, side);
      if (kPos === -1) return true;
      const kr = (kPos / 9) | 0;
      const kc = kPos % 9;
      const sign = side === RED ? 1 : -1;
      const enemySign = -sign;

      for (let d = 0; d < 4; d++) {
        const dr = ORTH_DIRS[d][0];
        const dc = ORTH_DIRS[d][1];
        let nr = kr + dr;
        let nc = kc + dc;
        let jumped = 0;
        while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
          const p = board[nr * 9 + nc];
          if (p !== EMPTY) {
            if (jumped === 0) {
              if (p === enemySign * ROOK || p === enemySign * KING) return true;
              jumped = 1;
            } else {
              if (p === enemySign * CANNON) return true;
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }

      const enemyHorse = enemySign * HORSE;
      for (let i = 0; i < 8; i++) {
        const hc = HORSE_CHECKS[i];
        const mr = kr + hc[0];
        const mc = kc + hc[1];
        if (mr >= 0 && mr < 10 && mc >= 0 && mc < 9 && board[mr * 9 + mc] === enemyHorse) {
          if (board[(kr + hc[2]) * 9 + (kc + hc[3])] === EMPTY) return true;
        }
      }

      const enemyPawn = enemySign * PAWN;
      const pRow = side === RED ? kr - 1 : kr + 1;
      if (pRow >= 0 && pRow < 10 && board[pRow * 9 + kc] === enemyPawn) return true;
      if (kc > 0 && board[kr * 9 + kc - 1] === enemyPawn) return true;
      if (kc < 8 && board[kr * 9 + kc + 1] === enemyPawn) return true;

      return false;
    }

    function generateMoves(board, side, capturesOnly) {
      const pseudo = [];
      const isRed = side === RED;

      for (let pos = 0; pos < CELLS; pos++) {
        const piece = board[pos];
        if (piece === EMPTY) continue;
        if (isRed ? piece < 0 : piece > 0) continue;

        const r = (pos / 9) | 0;
        const c = pos % 9;
        const type = piece > 0 ? piece : -piece;

        const tryAdd = (tr, tc) => {
          const toPos = tr * 9 + tc;
          const cap = board[toPos];
          if (cap === EMPTY) {
            if (!capturesOnly) pseudo.push({ from: pos, to: toPos, piece, cap: 0, order: 0 });
          } else if (isRed ? cap < 0 : cap > 0) {
            const vicType = cap > 0 ? cap : -cap;
            // MVV-LVA 吃子优先权
            pseudo.push({ from: pos, to: toPos, piece, cap, order: 100000 + BASE_VAL[vicType] * 12 - BASE_VAL[type] });
          }
        };

        if (type === KING) {
          for (let d = 0; d < 4; d++) {
            const tr = r + ORTH_DIRS[d][0];
            const tc = c + ORTH_DIRS[d][1];
            if (inPalace(tr, tc, side)) tryAdd(tr, tc);
          }
        } else if (type === ADVISOR) {
          for (let d = 0; d < 4; d++) {
            const tr = r + DIAG_DIRS[d][0];
            const tc = c + DIAG_DIRS[d][1];
            if (inPalace(tr, tc, side)) tryAdd(tr, tc);
          }
        } else if (type === ELEPHANT) {
          for (let d = 0; d < 4; d++) {
            const dr = DIAG_DIRS[d][0];
            const dc = DIAG_DIRS[d][1];
            const tr = r + dr * 2;
            const tc = c + dc * 2;
            if (tr >= 0 && tr < 10 && tc >= 0 && tc < 9 && inOwnHalf(tr, side)) {
              if (board[(r + dr) * 9 + (c + dc)] === EMPTY) tryAdd(tr, tc);
            }
          }
        } else if (type === HORSE) {
          for (let i = 0; i < 8; i++) {
            const hs = HORSE_STEPS[i];
            const tr = r + hs[0];
            const tc = c + hs[1];
            if (tr >= 0 && tr < 10 && tc >= 0 && tc < 9 && board[(r + hs[2]) * 9 + (c + hs[3])] === EMPTY) {
              tryAdd(tr, tc);
            }
          }
        } else if (type === ROOK) {
          for (let d = 0; d < 4; d++) {
            const dr = ORTH_DIRS[d][0];
            const dc = ORTH_DIRS[d][1];
            let tr = r + dr;
            let tc = c + dc;
            while (tr >= 0 && tr < 10 && tc >= 0 && tc < 9) {
              const toPos = tr * 9 + tc;
              const cap = board[toPos];
              if (cap === EMPTY) {
                if (!capturesOnly) pseudo.push({ from: pos, to: toPos, piece, cap: 0, order: 0 });
              } else {
                if (isRed ? cap < 0 : cap > 0) {
                  const vicType = cap > 0 ? cap : -cap;
                  pseudo.push({ from: pos, to: toPos, piece, cap, order: 100000 + BASE_VAL[vicType] * 12 - BASE_VAL[ROOK] });
                }
                break;
              }
              tr += dr;
              tc += dc;
            }
          }
        } else if (type === CANNON) {
          for (let d = 0; d < 4; d++) {
            const dr = ORTH_DIRS[d][0];
            const dc = ORTH_DIRS[d][1];
            let tr = r + dr;
            let tc = c + dc;
            let screen = false;
            while (tr >= 0 && tr < 10 && tc >= 0 && tc < 9) {
              const toPos = tr * 9 + tc;
              const cap = board[toPos];
              if (!screen) {
                if (cap === EMPTY) {
                  if (!capturesOnly) pseudo.push({ from: pos, to: toPos, piece, cap: 0, order: 0 });
                } else {
                  screen = true;
                }
              } else if (cap !== EMPTY) {
                if (isRed ? cap < 0 : cap > 0) {
                  const vicType = cap > 0 ? cap : -cap;
                  pseudo.push({ from: pos, to: toPos, piece, cap, order: 100000 + BASE_VAL[vicType] * 12 - BASE_VAL[CANNON] });
                }
                break;
              }
              tr += dr;
              tc += dc;
            }
          }
        } else if (type === PAWN) {
          const fwd = isRed ? -1 : 1;
          const tr = r + fwd;
          if (tr >= 0 && tr < 10) tryAdd(tr, c);
          if (!inOwnHalf(r, side)) {
            if (c > 0) tryAdd(r, c - 1);
            if (c < 8) tryAdd(r, c + 1);
          }
        }
      }

      const legal = [];
      for (let i = 0; i < pseudo.length; i++) {
        const mv = pseudo[i];
        board[mv.to] = mv.piece;
        board[mv.from] = EMPTY;
        if (!isInCheck(board, side)) {
          // 为静默着法添加 PST 位置改善启发分
          if (mv.cap === 0) {
            const t = mv.piece > 0 ? mv.piece : -mv.piece;
            const pst = PST_TABLE[t];
            const fIdx = isRed ? mv.from : (89 - mv.from);
            const tIdx = isRed ? mv.to : (89 - mv.to);
            mv.order = (pst[tIdx] - pst[fIdx]) * 10;
          }
          legal.push(mv);
        }
        board[mv.from] = mv.piece;
        board[mv.to] = mv.cap;
      }
      return legal;
    }

    function evaluate(board, side) {
      let redScore = 0;
      let blkScore = 0;
      for (let pos = 0; pos < CELLS; pos++) {
        const p = board[pos];
        if (p === EMPTY) continue;
        if (p > 0) {
          redScore += BASE_VAL[p] + PST_TABLE[p][pos];
        } else {
          const t = -p;
          blkScore += BASE_VAL[t] + PST_TABLE[t][89 - pos];
        }
      }
      return side === RED ? (redScore - blkScore) : (blkScore - redScore);
    }

    function computeHash(board, side) {
      let lo = side === RED ? 0x2468ace0 : 0x13579bdf;
      let hi = side === RED ? 0xfdb97531 : 0x0eca8642;
      for (let i = 0; i < CELLS; i++) {
        const p = board[i];
        if (p !== EMPTY) {
          const k = i * 16 + (p + 8);
          lo = (lo ^ Z_LO[k]) >>> 0;
          hi = (hi ^ Z_HI[k]) >>> 0;
        }
      }
      return { lo, hi };
    }

    let aborted = false;
    let nodes = 0;

    /**
     * 静态延伸搜索 (Quiescence Search)：解决吃子兑子在搜索边界的水平线错觉
     */
    function quiesce(board, alpha, beta, side, qDepth, deadline) {
      nodes++;
      if ((nodes & 1023) === 0 && Date.now() > deadline) {
        aborted = true;
        return 0;
      }

      const inChk = isInCheck(board, side);
      if (!inChk) {
        const standPat = evaluate(board, side);
        if (standPat >= beta) return beta;
        if (standPat > alpha) alpha = standPat;
        if (qDepth <= 0) return standPat;
      } else if (qDepth <= -2) {
        return evaluate(board, side);
      }

      // 若被将军则必须展开全部解将着法，否则仅搜索吃子着法
      const moves = generateMoves(board, side, !inChk);
      if (moves.length === 0) {
        return inChk ? (-29000 + (6 - qDepth) * 10) : -28000;
      }

      moves.sort((a, b) => b.order - a.order);
      const opp = side === RED ? BLACK : RED;

      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        board[mv.to] = mv.piece;
        board[mv.from] = EMPTY;

        const sc = -quiesce(board, -beta, -alpha, opp, qDepth - 1, deadline);

        board[mv.from] = mv.piece;
        board[mv.to] = mv.cap;

        if (aborted) return 0;
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    }

    function negamax(board, depth, ply, alpha, beta, side, hashLo, hashHi, deadline) {
      nodes++;
      if ((nodes & 1023) === 0 && Date.now() > deadline) {
        aborted = true;
        return 0;
      }

      const alphaOrig = alpha;
      const idx = hashLo & TT_MASK;
      let ttBest = 0;

      if (ttLo[idx] === hashLo && ttHi[idx] === hashHi) {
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

      const inChk = isInCheck(board, side);
      // 将军延伸 1 层，精准识破连杀
      const extDepth = (inChk && ply < 10) ? depth + 1 : depth;

      if (extDepth <= 0) {
        return quiesce(board, alpha, beta, side, 4, deadline);
      }

      const moves = generateMoves(board, side, false);
      if (moves.length === 0) {
        // 中国象棋绝杀与困毙均判负
        return -30000 + ply * 20;
      }

      const k1 = killers[ply * 2];
      const k2 = killers[ply * 2 + 1];
      for (let i = 0; i < moves.length; i++) {
        const code = encodeMove(moves[i].from, moves[i].to);
        if (code === ttBest) moves[i].order += 2000000;
        else if (code === k1) moves[i].order += 85000;
        else if (code === k2) moves[i].order += 75000;
      }
      moves.sort((a, b) => b.order - a.order);

      const opp = side === RED ? BLACK : RED;
      let bestScore = -999999;
      let bestCode = encodeMove(moves[0].from, moves[0].to);

      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        const code = encodeMove(mv.from, mv.to);

        const kFrom = mv.from * 16 + (mv.piece + 8);
        const kToNew = mv.to * 16 + (mv.piece + 8);
        let nextLo = (hashLo ^ Z_LO[kFrom] ^ Z_LO[kToNew] ^ 0x37f9a1c5) >>> 0;
        let nextHi = (hashHi ^ Z_HI[kFrom] ^ Z_HI[kToNew] ^ 0x91e2b4d8) >>> 0;
        if (mv.cap !== EMPTY) {
          const kCap = mv.to * 16 + (mv.cap + 8);
          nextLo = (nextLo ^ Z_LO[kCap]) >>> 0;
          nextHi = (nextHi ^ Z_HI[kCap]) >>> 0;
        }

        board[mv.to] = mv.piece;
        board[mv.from] = EMPTY;

        let sc;
        if (i === 0) {
          sc = -negamax(board, extDepth - 1, ply + 1, -beta, -alpha, opp, nextLo, nextHi, deadline);
        } else {
          sc = -negamax(board, extDepth - 1, ply + 1, -alpha - 1, -alpha, opp, nextLo, nextHi, deadline);
          if (sc > alpha && sc < beta && !aborted) {
            sc = -negamax(board, extDepth - 1, ply + 1, -beta, -alpha, opp, nextLo, nextHi, deadline);
          }
        }

        board[mv.from] = mv.piece;
        board[mv.to] = mv.cap;

        if (aborted) return 0;

        if (sc > bestScore) {
          bestScore = sc;
          bestCode = code;
        }
        if (sc > alpha) {
          alpha = sc;
        }
        if (alpha >= beta) {
          if (mv.cap === EMPTY && ply < 30) {
            killers[ply * 2 + 1] = killers[ply * 2];
            killers[ply * 2] = code;
          }
          break;
        }
      }

      ttLo[idx] = hashLo;
      ttHi[idx] = hashHi;
      ttScore[idx] = bestScore;
      ttDepth[idx] = extDepth;
      ttMove[idx] = bestCode;
      if (bestScore <= alphaOrig) ttFlag[idx] = TT_UPPER;
      else if (bestScore >= beta) ttFlag[idx] = TT_LOWER;
      else ttFlag[idx] = TT_EXACT;

      return bestScore;
    }

    /**
     * 古谱开局定式随机抽样（中炮、飞相、仙人指路、屏风马）
     */
    function pickOpeningBookMove(board, side, moveCount) {
      if (moveCount === 0 && side === RED) {
        const redOpenings = [
          { fromR: 7, fromC: 7, toR: 7, toC: 4, label: '当头炮起势' },
          { fromR: 7, fromC: 1, toR: 7, toC: 4, label: '中炮镇中宫' },
          { fromR: 9, fromC: 7, toR: 7, toC: 6, label: '跃马开局' },
          { fromR: 6, fromC: 6, toR: 5, toC: 6, label: '仙人指路' },
          { fromR: 9, fromC: 6, toR: 7, toC: 4, label: '飞相稳阵' }
        ];
        return redOpenings[(Math.random() * redOpenings.length) | 0];
      }
      if (moveCount === 1 && side === BLACK) {
        // 屏风马稳健应手
        if (board[0 * 9 + 7] === -HORSE && board[2 * 9 + 6] === EMPTY) {
          return { fromR: 0, fromC: 7, toR: 2, toC: 6, label: '屏风马应势' };
        }
      }
      return null;
    }

    function describeMoveReason(board, mv, side, bestScore) {
      const opp = side === RED ? BLACK : RED;
      board[mv.to] = mv.piece;
      board[mv.from] = EMPTY;
      const givesCheck = isInCheck(board, opp);
      const oppReplies = givesCheck ? generateMoves(board, opp, false).length : 1;
      board[mv.from] = mv.piece;
      board[mv.to] = mv.cap;

      if (givesCheck && oppReplies === 0) return '一击绝杀';
      if (bestScore >= 25000) return '连环绝杀';
      if (isInCheck(board, side)) return '解将护帅';
      if (givesCheck) return '将军催杀';

      const capType = mv.cap < 0 ? -mv.cap : mv.cap;
      if (capType === ROOK) return '夺车重创';
      if (capType === CANNON || capType === HORSE) return '得子争先';
      if (capType > 0) return '吃子扩势';

      const pType = mv.piece < 0 ? -mv.piece : mv.piece;
      if (pType === ROOK) return '出车占要道';
      if (pType === HORSE) return '跃马争先';
      if (pType === CANNON) return '运炮布阵';
      if (pType === PAWN) return '挺兵拓势';
      return '固防修阵';
    }

    function computeBestMove(boardArr, side, difficulty, moveCount, forHint) {
      const board = new Int8Array(boardArr);
      const level = forHint ? 'master' : (difficulty || 'hard');

      if (!forHint && (level === 'hard' || level === 'master') && (moveCount === 0 || moveCount === 1)) {
        const book = pickOpeningBookMove(board, side, moveCount);
        if (book && board[book.fromR * 9 + book.fromC] !== EMPTY) {
          return book;
        }
      }

      const rootMoves = generateMoves(board, side, false);
      if (rootMoves.length === 0) return null;
      if (rootMoves.length === 1) {
        const only = rootMoves[0];
        return {
          fromR: (only.from / 9) | 0,
          fromC: only.from % 9,
          toR: (only.to / 9) | 0,
          toC: only.to % 9,
          label: describeMoveReason(board, only, side, 0)
        };
      }

      const cfgMap = {
        easy:   { maxDepth: 2, timeMs: 160, noise: 110 },
        medium: { maxDepth: 3, timeMs: 280, noise: 25 },
        hard:   { maxDepth: 5, timeMs: 460, noise: 0 },
        master: { maxDepth: 7, timeMs: forHint ? 480 : 880, noise: 0 }
      };
      const cfg = cfgMap[level] || cfgMap.hard;

      const startTime = Date.now();
      const deadline = startTime + cfg.timeMs;
      const { lo: rootLo, hi: rootHi } = computeHash(board, side);
      const opp = side === RED ? BLACK : RED;

      rootMoves.sort((a, b) => b.order - a.order);
      let bestMv = rootMoves[0];
      let bestSc = -999999;
      aborted = false;
      nodes = 0;

      for (let d = 1; d <= cfg.maxDepth; d++) {
        let iterBestMv = bestMv;
        let iterBestSc = -999999;
        let alpha = -999999;
        const beta = 999999;

        rootMoves.sort((a, b) => {
          if (a === bestMv) return -1;
          if (b === bestMv) return 1;
          return b.order - a.order;
        });

        for (let i = 0; i < rootMoves.length; i++) {
          const mv = rootMoves[i];
          const kFrom = mv.from * 16 + (mv.piece + 8);
          const kToNew = mv.to * 16 + (mv.piece + 8);
          let nextLo = (rootLo ^ Z_LO[kFrom] ^ Z_LO[kToNew] ^ 0x37f9a1c5) >>> 0;
          let nextHi = (rootHi ^ Z_HI[kFrom] ^ Z_HI[kToNew] ^ 0x91e2b4d8) >>> 0;
          if (mv.cap !== EMPTY) {
            const kCap = mv.to * 16 + (mv.cap + 8);
            nextLo = (nextLo ^ Z_LO[kCap]) >>> 0;
            nextHi = (nextHi ^ Z_HI[kCap]) >>> 0;
          }

          board[mv.to] = mv.piece;
          board[mv.from] = EMPTY;

          let sc;
          if (i === 0) {
            sc = -negamax(board, d - 1, 1, -beta, -alpha, opp, nextLo, nextHi, deadline);
          } else {
            sc = -negamax(board, d - 1, 1, -alpha - 1, -alpha, opp, nextLo, nextHi, deadline);
            if (sc > alpha && !aborted) {
              sc = -negamax(board, d - 1, 1, -beta, -alpha, opp, nextLo, nextHi, deadline);
            }
          }

          board[mv.from] = mv.piece;
          board[mv.to] = mv.cap;

          if (aborted) break;

          if (cfg.noise > 0) {
            sc += ((Math.random() - 0.5) * cfg.noise) | 0;
          }

          if (sc > iterBestSc) {
            iterBestSc = sc;
            iterBestMv = mv;
          }
          if (sc > alpha) alpha = sc;
        }

        if (!aborted) {
          bestMv = iterBestMv;
          bestSc = iterBestSc;
          if (bestSc >= 28500) break; // 已找到必杀序列
        } else {
          break;
        }

        if (Date.now() > startTime + cfg.timeMs * 0.65) break;
      }

      return {
        fromR: (bestMv.from / 9) | 0,
        fromC: bestMv.from % 9,
        toR: (bestMv.to / 9) | 0,
        toC: bestMv.to % 9,
        label: describeMoveReason(board, bestMv, side, bestSc)
      };
    }

    return { computeBestMove };
  }

  if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    const engine = xiangqiAIKernel();
    self.onmessage = function (e) {
      const { reqId, board, side, difficulty, moveCount, forHint } = e.data;
      const result = engine.computeBestMove(board, side, difficulty, moveCount, forHint);
      self.postMessage({ reqId, result });
    };
    return;
  }

  class XiangqiAIClient {
    constructor() {
      this.worker = null;
      this.fallbackEngine = null;
      this.seq = 0;
      this.pending = new Map();
      this._initWorker();
    }

    _initWorker() {
      try {
        const src = `
          const factory = ${xiangqiAIKernel.toString()};
          const engine = factory();
          self.onmessage = function(e) {
            const { reqId, board, side, difficulty, moveCount, forHint } = e.data;
            const result = engine.computeBestMove(board, side, difficulty, moveCount, forHint);
            self.postMessage({ reqId, result });
          };
        `;
        const blob = new Blob([src], { type: 'application/javascript' });
        this.worker = new Worker(URL.createObjectURL(blob));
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
            side: params.side,
            difficulty: params.difficulty,
            moveCount: params.moveCount || 0,
            forHint: Boolean(params.forHint)
          });
        });
      }

      return new Promise((resolve) => {
        setTimeout(() => {
          if (!this.fallbackEngine) this.fallbackEngine = xiangqiAIKernel();
          resolve(this.fallbackEngine.computeBestMove(
            params.board,
            params.side,
            params.difficulty,
            params.moveCount || 0,
            Boolean(params.forHint)
          ));
        }, 24);
      });
    }

    cancelAll() {
      this.pending.forEach((entry) => entry.resolve(null));
      this.pending.clear();
    }
  }

  global.XiangqiAIClient = XiangqiAIClient;
})(typeof self !== 'undefined' ? self : window);

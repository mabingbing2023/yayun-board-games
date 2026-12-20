/**
 * 雅韵五子棋 V2 - 全功能主控引擎
 * 包含：人机段位挑战 / 同屏对坐 / 局域网跨设备房间联机 / 20关残局闯关 /
 *       未完棋局自动断点续玩 / NAS 家庭成员荣耀榜与历史棋谱匣 / 自由水晶选配 / 2倍悬浮放大镜 / 杀棋预警
 */
(function () {
  'use strict';

  const {
    BOARD_SIZE,
    EMPTY,
    BLACK,
    WHITE,
    idx,
    evaluateMoveOutcome,
    getBlackForbiddenReason,
    getAllForbiddenCells,
    isBoardFull,
    scanThreatWarnings
  } = window.GomokuRules;

  const {
    PUZZLES,
    PVE_WIN_XP,
    PUZZLE_FIRST_CLEAR_XP,
    getRankByXp
  } = window.GomokuPuzzles;

  const COORD_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
  const DIFF_NAMES = {
    easy: '初窥门径',
    medium: '登堂入室',
    hard: '炉火纯青',
    master: '国手无双'
  };

  const PREFS_KEY = 'yayun_gomoku_prefs_v2';
  const ACTIVE_MATCH_KEY = 'yayun_gomoku_active_match_v2';
  const LOCAL_FAMILY_KEY = 'yayun_gomoku_family_fallback_v2';
  const CLIENT_TOKEN_KEY = 'yayun_gomoku_client_token_v2';

  class GomokuApp {
    constructor() {
      this.clientToken = this._initClientToken();

      this.prefs = {
        mode: 'pve',                  // 'pve' | 'pvp' | 'online' | 'puzzle'
        difficulty: 'hard',
        playerColorPref: '1',
        forbiddenRules: false,
        faceToFace: false,
        sfxEnabled: true,
        sfxVolume: 0.90,
        bgmEnabled: false,
        bgmVolume: 0.50,
        bgmTrack: 'guzheng_garden',
        showMagnifier: true,
        threatWarning: true,
        confirmTouch: false,
        showMoveNumbers: false,
        showCoordinates: true,
        boardTheme: 'kaya_wood',
        blackStoneStyle: 'green_crystal',
        whiteStoneStyle: 'white_crystal',
        activeProfileId: 'p_host',
        pvpBlackProfileId: 'p_host',
        pvpWhiteProfileId: 'p_family',
        currentPuzzleIdx: 0
      };
      this._loadPrefs();

      // 家庭档案与历史棋谱（与 NAS /api/family 实时同步，同时本地兜底）
      this.familyData = this._loadLocalFamilyFallback();

      // 棋局状态
      this.board = new Int8Array(BOARD_SIZE * BOARD_SIZE);
      this.moves = [];
      this.currentTurn = BLACK;
      this.humanColor = BLACK;
      this.aiColor = WHITE;
      this.gameOver = false;
      this.winner = EMPTY;
      this.winCells = null;
      this.aiThinking = false;
      this.hintLoading = false;

      // 残局闯关专属状态
      this.activePuzzle = null;
      this.puzzlePlayerMoves = 0;

      // 局域网联机专属状态
      this.onlineRoom = null;
      this.onlineEventSource = null;

      // 选材弹窗当前正在编辑哪一方 ('black' | 'white')
      this.editingStoneSide = 'black';

      // 触控状态
      this.activePointerId = null;
      this.isPointerDown = false;
      this.pendingConfirmCell = null;

      // 复盘状态
      this.inReplay = false;
      this.replayArchiveMoves = [];
      this.replayArchiveWinCells = null;
      this.replayCursor = 0;
      this.savedStylesBeforeReplay = null;

      this.clocks = { [BLACK]: 0, [WHITE]: 0 };
      this.clockTimer = null;
      this.toastTimer = null;

      this.canvas = document.getElementById('gomokuCanvas');
      this.renderer = new window.BoardRenderer(this.canvas);
      this.sound = new window.SoundEngine();
      this.aiClient = new window.GomokuAIClient();

      this._cacheDom();
      this._applyInitialPrefsToUI();
      this._bindEvents();
      this._observeBoardResize();

      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('../sw.js').catch(() => {});
      }

      this._bootstrapSession();
      this._startClockTicker();
    }

    _initClientToken() {
      try {
        let tk = localStorage.getItem(CLIENT_TOKEN_KEY);
        if (!tk) {
          tk = 'tk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
          localStorage.setItem(CLIENT_TOKEN_KEY, tk);
        }
        return tk;
      } catch (_) {
        return 'tk_' + Math.random().toString(36).slice(2);
      }
    }

    _loadPrefs() {
      try {
        const raw = localStorage.getItem(PREFS_KEY) || localStorage.getItem('yayun_gomoku_state_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          this.prefs = Object.assign({}, this.prefs, parsed);
        }
      } catch (_) {}
      // 防撞色校验
      if (this.prefs.blackStoneStyle === this.prefs.whiteStoneStyle) {
        this.prefs.whiteStoneStyle = this.prefs.blackStoneStyle === 'white_crystal' ? 'green_crystal' : 'white_crystal';
      }
    }

    _savePrefs() {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
      } catch (_) {}
    }

    _loadLocalFamilyFallback() {
      const def = {
        profiles: [
          { id: 'p_host', name: '雅弈主人', stone: 'green_crystal', xp: 0, pveWins: 0, pveLosses: 0, pvpWins: 0, pvpLosses: 0, puzzlesSolved: [] },
          { id: 'p_family', name: '家人棋友', stone: 'purple_crystal', xp: 0, pveWins: 0, pveLosses: 0, pvpWins: 0, pvpLosses: 0, puzzlesSolved: [] }
        ],
        replays: []
      };
      try {
        const raw = localStorage.getItem(LOCAL_FAMILY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
            return {
              profiles: parsed.profiles,
              replays: Array.isArray(parsed.replays) ? parsed.replays : []
            };
          }
        }
      } catch (_) {}
      return def;
    }

    _saveLocalFamilyFallback() {
      try {
        localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(this.familyData));
      } catch (_) {}
    }

    async _syncFamilyFromServer() {
      if (location.protocol === 'file:') return;
      try {
        const res = await fetch('../api/family', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.profiles) && data.profiles.length > 0) {
            this.familyData = data;
            this._saveLocalFamilyFallback();
            this._ensureValidProfileIds();
            this._refreshProfileSelectors();
            this._syncStoneStyleVisuals();
            this._updateHud();
          }
        }
      } catch (_) {}
    }

    _ensureValidProfileIds() {
      const list = this.familyData.profiles;
      if (!list.length) return;
      const firstId = list[0].id;
      const secondId = (list[1] || list[0]).id;
      if (!list.some((p) => p.id === this.prefs.activeProfileId)) this.prefs.activeProfileId = firstId;
      if (!list.some((p) => p.id === this.prefs.pvpBlackProfileId)) this.prefs.pvpBlackProfileId = firstId;
      if (!list.some((p) => p.id === this.prefs.pvpWhiteProfileId)) this.prefs.pvpWhiteProfileId = secondId;
    }

    _getProfileById(id) {
      return this.familyData.profiles.find((p) => p.id === id) || this.familyData.profiles[0];
    }

    _getMaxUnlockedXp() {
      let max = 0;
      for (const p of this.familyData.profiles) {
        if ((p.xp || 0) > max) max = p.xp || 0;
      }
      return max;
    }

    async _bootstrapSession() {
      await this._syncFamilyFromServer();

      // 1. 检查 URL 是否带有局域网联机房间邀请参数 (?room=8264)
      const params = new URLSearchParams(location.search);
      const urlRoom = params.get('room');
      if (urlRoom && /^\d{4}$/.test(urlRoom.trim())) {
        try {
          history.replaceState(null, '', location.pathname);
        } catch (_) {}
        await this._joinOnlineRoom(urlRoom.trim());
        return;
      }

      // 2. 检查是否有未完棋局可自动断点续玩
      if (this._tryRestoreActiveMatch()) {
        return;
      }

      // 3. 否则开启默认对局
      if (this.prefs.mode === 'online') {
        this.prefs.mode = 'pve';
      }
      this.startNewGame(false);
    }

    _saveActiveMatchSnapshot() {
      try {
        if (this.gameOver || this.inReplay || this.prefs.mode === 'online') {
          localStorage.removeItem(ACTIVE_MATCH_KEY);
          return;
        }
        const totalMoves = this.prefs.mode === 'puzzle' ? this.puzzlePlayerMoves : this.moves.length;
        if (totalMoves === 0) {
          localStorage.removeItem(ACTIVE_MATCH_KEY);
          return;
        }
        const snap = {
          ts: Date.now(),
          mode: this.prefs.mode,
          difficulty: this.prefs.difficulty,
          forbiddenRules: this.prefs.forbiddenRules,
          faceToFace: this.prefs.faceToFace,
          humanColor: this.humanColor,
          aiColor: this.aiColor,
          currentTurn: this.currentTurn,
          moves: this.moves,
          clocks: this.clocks,
          puzzleIdx: this.prefs.currentPuzzleIdx,
          puzzlePlayerMoves: this.puzzlePlayerMoves
        };
        localStorage.setItem(ACTIVE_MATCH_KEY, JSON.stringify(snap));
      } catch (_) {}
    }

    _tryRestoreActiveMatch() {
      try {
        const raw = localStorage.getItem(ACTIVE_MATCH_KEY);
        if (!raw) return false;
        const snap = JSON.parse(raw);
        if (!snap || !Array.isArray(snap.moves)) return false;

        this.prefs.mode = snap.mode || 'pve';
        this.prefs.difficulty = snap.difficulty || this.prefs.difficulty;
        this.prefs.forbiddenRules = Boolean(snap.forbiddenRules);
        this.prefs.faceToFace = Boolean(snap.faceToFace);

        this.board.fill(EMPTY);
        this.gameOver = false;
        this.winner = EMPTY;
        this.winCells = null;
        this.aiThinking = false;
        this.pendingConfirmCell = null;

        if (this.prefs.mode === 'puzzle') {
          const pIdx = Number(snap.puzzleIdx) || 0;
          this.prefs.currentPuzzleIdx = Math.max(0, Math.min(PUZZLES.length - 1, pIdx));
          this.activePuzzle = PUZZLES[this.prefs.currentPuzzleIdx];
          for (const [r, c] of this.activePuzzle.black) this.board[idx(r, c)] = BLACK;
          for (const [r, c] of this.activePuzzle.white) this.board[idx(r, c)] = WHITE;
          this.puzzlePlayerMoves = Number(snap.puzzlePlayerMoves) || 0;
          this.humanColor = BLACK;
          this.aiColor = WHITE;
        } else {
          this.activePuzzle = null;
          this.humanColor = snap.humanColor || BLACK;
          this.aiColor = snap.aiColor || (this.prefs.mode === 'pve' ? WHITE : EMPTY);
        }

        this.moves = [];
        for (const mv of snap.moves) {
          this.board[idx(mv.r, mv.c)] = mv.color;
          this.moves.push({ r: mv.r, c: mv.c, color: mv.color });
        }
        this.currentTurn = snap.currentTurn || BLACK;
        this.clocks = snap.clocks || { [BLACK]: 0, [WHITE]: 0 };

        this._syncSettingControls();
        this._syncRendererState(null, false);
        this._updateHud();
        this.showToast(`已自动恢复上次未完棋局（第 ${this.moves.length} 手）`);

        if ((this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') && this.currentTurn === this.aiColor) {
          this._triggerAiMove();
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    _cacheDom() {
      this.dom = {
        appRoot: document.getElementById('appRoot'),
        boardStage: document.querySelector('.board-stage'),
        modeSummaryText: document.getElementById('modeSummaryText'),
        toastBanner: document.getElementById('toastBanner'),

        btnOpenFamily: document.getElementById('btnOpenFamily'),
        btnToggleSfx: document.getElementById('btnToggleSfx'),
        btnToggleBgm: document.getElementById('btnToggleBgm'),
        btnOpenSettings: document.getElementById('btnOpenSettings'),

        cardTopPlayer: document.getElementById('cardTopPlayer'),
        topStoneBadge: document.getElementById('topStoneBadge'),
        topPlayerName: document.getElementById('topPlayerName'),
        topScoreBadge: document.getElementById('topScoreBadge'),
        topStatusText: document.getElementById('topStatusText'),
        topClock: document.getElementById('topClock'),
        btnPuzzlePrev: document.getElementById('btnPuzzlePrev'),
        btnPuzzleNext: document.getElementById('btnPuzzleNext'),
        btnCopyRoomCode: document.getElementById('btnCopyRoomCode'),
        btnTopUndo: document.getElementById('btnTopUndo'),

        cardBottomPlayer: document.getElementById('cardBottomPlayer'),
        bottomStoneBadge: document.getElementById('bottomStoneBadge'),
        bottomPlayerName: document.getElementById('bottomPlayerName'),
        bottomRankBadge: document.getElementById('bottomRankBadge'),
        bottomScoreBadge: document.getElementById('bottomScoreBadge'),
        bottomStatusText: document.getElementById('bottomStatusText'),
        bottomClock: document.getElementById('bottomClock'),
        moveCountBadge: document.getElementById('moveCountBadge'),

        liveControls: document.getElementById('liveControls'),
        btnNewGameModal: document.getElementById('btnNewGameModal'),
        btnQuickRestart: document.getElementById('btnQuickRestart'),
        quickRestartLabel: document.getElementById('quickRestartLabel'),
        btnUndo: document.getElementById('btnUndo'),
        btnHint: document.getElementById('btnHint'),
        btnStoneStyle: document.getElementById('btnStoneStyle'),
        btnConfirmMode: document.getElementById('btnConfirmMode'),
        btnFaceToFace: document.getElementById('btnFaceToFace'),

        replayControls: document.getElementById('replayControls'),
        btnReplayFirst: document.getElementById('btnReplayFirst'),
        btnReplayPrev: document.getElementById('btnReplayPrev'),
        replayStepLabel: document.getElementById('replayStepLabel'),
        btnReplayNext: document.getElementById('btnReplayNext'),
        btnReplayLast: document.getElementById('btnReplayLast'),
        btnReplayExit: document.getElementById('btnReplayExit'),

        modalNewGame: document.getElementById('modalNewGame'),
        btnCloseNewGame: document.getElementById('btnCloseNewGame'),
        segMode: document.getElementById('segMode'),
        segDifficulty: document.getElementById('segDifficulty'),
        segPlayerColor: document.getElementById('segPlayerColor'),
        segTabletop: document.getElementById('segTabletop'),
        segForbidden: document.getElementById('segForbidden'),
        pveOptionsWrap: document.getElementById('pveOptionsWrap'),
        pvpOptionsWrap: document.getElementById('pvpOptionsWrap'),
        onlineOptionsWrap: document.getElementById('onlineOptionsWrap'),
        puzzleOptionsWrap: document.getElementById('puzzleOptionsWrap'),
        commonRulesWrap: document.getElementById('commonRulesWrap'),
        newGameFooter: document.getElementById('newGameFooter'),
        selPveProfile: document.getElementById('selPveProfile'),
        btnManageProfilesFromNew: document.getElementById('btnManageProfilesFromNew'),
        selPvpBlackProfile: document.getElementById('selPvpBlackProfile'),
        selPvpWhiteProfile: document.getElementById('selPvpWhiteProfile'),
        selOnlineProfile: document.getElementById('selOnlineProfile'),
        btnRefreshRooms: document.getElementById('btnRefreshRooms'),
        activeRoomsList: document.getElementById('activeRoomsList'),
        inpRoomCode: document.getElementById('inpRoomCode'),
        btnJoinRoomByCode: document.getElementById('btnJoinRoomByCode'),
        puzzleProgressSummary: document.getElementById('puzzleProgressSummary'),
        puzzleGridContainer: document.getElementById('puzzleGridContainer'),
        btnNewGamePickStones: document.getElementById('btnNewGamePickStones'),
        summaryBlackPreview: document.getElementById('summaryBlackPreview'),
        summaryWhitePreview: document.getElementById('summaryWhitePreview'),
        summaryStoneText: document.getElementById('summaryStoneText'),
        btnStartConfiguredGame: document.getElementById('btnStartConfiguredGame'),

        modalStones: document.getElementById('modalStones'),
        btnCloseStones: document.getElementById('btnCloseStones'),
        btnDoneStones: document.getElementById('btnDoneStones'),
        boardThemesGrid: document.getElementById('boardThemesGrid'),
        presetPairsGrid: document.getElementById('presetPairsGrid'),
        tabPickBlackSide: document.getElementById('tabPickBlackSide'),
        tabPickWhiteSide: document.getElementById('tabPickWhiteSide'),
        tabBlackIcon: document.getElementById('tabBlackIcon'),
        tabWhiteIcon: document.getElementById('tabWhiteIcon'),
        tabBlackName: document.getElementById('tabBlackName'),
        tabWhiteName: document.getElementById('tabWhiteName'),
        universalStonesGrid: document.getElementById('universalStonesGrid'),

        modalFamily: document.getElementById('modalFamily'),
        btnCloseFamily: document.getElementById('btnCloseFamily'),
        btnDoneFamily: document.getElementById('btnDoneFamily'),
        segFamilyTab: document.getElementById('segFamilyTab'),
        familyRanksPanel: document.getElementById('familyRanksPanel'),
        familyReplaysPanel: document.getElementById('familyReplaysPanel'),
        inpNewProfileName: document.getElementById('inpNewProfileName'),
        btnAddProfile: document.getElementById('btnAddProfile'),
        familyLeaderboardList: document.getElementById('familyLeaderboardList'),
        savedReplaysList: document.getElementById('savedReplaysList'),

        modalSettings: document.getElementById('modalSettings'),
        btnCloseSettings: document.getElementById('btnCloseSettings'),
        btnDoneSettings: document.getElementById('btnDoneSettings'),
        chkSfx: document.getElementById('chkSfx'),
        rngSfxVolume: document.getElementById('rngSfxVolume'),
        lblSfxVolume: document.getElementById('lblSfxVolume'),
        chkBgm: document.getElementById('chkBgm'),
        bgmTracksSelector: document.getElementById('bgmTracksSelector'),
        rngBgmVolume: document.getElementById('rngBgmVolume'),
        lblBgmVolume: document.getElementById('lblBgmVolume'),
        chkMagnifier: document.getElementById('chkMagnifier'),
        chkThreatWarn: document.getElementById('chkThreatWarn'),
        chkConfirmTouch: document.getElementById('chkConfirmTouch'),
        chkMoveNumbers: document.getElementById('chkMoveNumbers'),
        chkCoordinates: document.getElementById('chkCoordinates'),

        modalResult: document.getElementById('modalResult'),
        resultWinnerStone: document.getElementById('resultWinnerStone'),
        resultSealStamp: document.getElementById('resultSealStamp'),
        resultTitle: document.getElementById('resultTitle'),
        resultSubtitle: document.getElementById('resultSubtitle'),
        resultXpReward: document.getElementById('resultXpReward'),
        btnResultRematch: document.getElementById('btnResultRematch'),
        btnResultNextPuzzle: document.getElementById('btnResultNextPuzzle'),
        btnResultReplay: document.getElementById('btnResultReplay'),
        btnResultChangeMode: document.getElementById('btnResultChangeMode')
      };
    }

    _applyInitialPrefsToUI() {
      const BR = window.BoardRenderer;
      if (!BR.STONE_STYLES[this.prefs.blackStoneStyle]) this.prefs.blackStoneStyle = 'green_crystal';
      if (!BR.STONE_STYLES[this.prefs.whiteStoneStyle]) this.prefs.whiteStoneStyle = 'white_crystal';
      if (!BR.BOARD_THEMES[this.prefs.boardTheme]) this.prefs.boardTheme = 'kaya_wood';

      this.sound.setSfxEnabled(this.prefs.sfxEnabled);
      this.sound.setSfxVolume(this.prefs.sfxVolume);
      this.sound.setBgmVolume(this.prefs.bgmVolume);
      this.sound.setBgmTrack(this.prefs.bgmTrack);
      this.sound.setBgmEnabled(this.prefs.bgmEnabled);

      this.renderer.setOptions({
        showCoordinates: this.prefs.showCoordinates,
        showMoveNumbers: this.prefs.showMoveNumbers,
        showMagnifier: this.prefs.showMagnifier
      });
      this.renderer.setBoardTheme(this.prefs.boardTheme);
      this.renderer.setStoneStyles(this.prefs.blackStoneStyle, this.prefs.whiteStoneStyle);

      this._ensureValidProfileIds();
      this._refreshProfileSelectors();
      this._initStonePickerUI();
      this._syncStoneStyleVisuals();
      this._syncSettingControls();
    }

    _refreshProfileSelectors() {
      const profiles = this.familyData.profiles;
      const selects = [
        [this.dom.selPveProfile, this.prefs.activeProfileId],
        [this.dom.selPvpBlackProfile, this.prefs.pvpBlackProfileId],
        [this.dom.selPvpWhiteProfile, this.prefs.pvpWhiteProfileId],
        [this.dom.selOnlineProfile, this.prefs.activeProfileId]
      ];

      selects.forEach(([sel, activeVal]) => {
        if (!sel) return;
        sel.innerHTML = '';
        profiles.forEach((p) => {
          const rank = getRankByXp(p.xp || 0).current;
          const opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = `${p.name}（${rank.title} · ${p.xp || 0}分）`;
          if (p.id === activeVal) opt.selected = true;
          sel.appendChild(opt);
        });
      });
    }

    /**
     * 初始化四款棋盘案几材质 + 推荐套组 + 14款全自由双边选子网格
     */
    _initStonePickerUI() {
      const BR = window.BoardRenderer;

      // 1. 四款棋盘材质
      this.dom.boardThemesGrid.innerHTML = '';
      BR.BOARD_THEME_ORDER.forEach((tid) => {
        const theme = BR.BOARD_THEMES[tid];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'board-theme-btn';
        btn.dataset.themeId = tid;
        btn.innerHTML = `
          <span class="board-theme-swatch" style="background:${theme.swatchBg}"></span>
          <span class="stone-swatch-name">${theme.name}</span>
          <span class="stone-swatch-sub">${theme.subtitle}</span>
        `;
        btn.addEventListener('click', () => {
          this.prefs.boardTheme = tid;
          this.renderer.setBoardTheme(tid);
          this.sound.playUiTap();
          this._syncStoneStyleVisuals();
          this._savePrefs();
          this._notifyOnlineStyleIfNeeded();
          this.showToast(`棋盘案几已切换为「${theme.name}」`);
        });
        this.dom.boardThemesGrid.appendChild(btn);
      });

      // 2. 推荐主题套组
      this.dom.presetPairsGrid.innerHTML = '';
      BR.STYLE_PRESET_PAIRS.forEach((pair) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-pair-btn';
        btn.dataset.black = pair.black;
        btn.dataset.white = pair.white;
        btn.dataset.board = pair.board;

        const bUrl = BR.getStonePreviewDataURL(pair.black, 36);
        const wUrl = BR.getStonePreviewDataURL(pair.white, 36);
        btn.innerHTML = `
          <span class="pair-icons">
            <span class="pair-dot" style="background-image:url('${bUrl}')"></span>
            <span class="pair-dot second" style="background-image:url('${wUrl}')"></span>
          </span>
          <span>${pair.name}</span>
        `;
        btn.addEventListener('click', () => {
          if (this.prefs.mode === 'online') {
            this.showToast('联机对局中请在下方单独选择您的出战晶石');
            return;
          }
          this.prefs.blackStoneStyle = pair.black;
          this.prefs.whiteStoneStyle = pair.white;
          if (pair.board) {
            this.prefs.boardTheme = pair.board;
            this.renderer.setBoardTheme(pair.board);
          }
          this._onStoneStyleChanged(`已应用「${pair.name}」雅韵套组`);
        });
        this.dom.presetPairsGrid.appendChild(btn);
      });

      // 3. 双边页签切换
      this.dom.tabPickBlackSide.addEventListener('click', () => {
        this.editingStoneSide = 'black';
        this.sound.playUiTap();
        this._syncStoneStyleVisuals();
      });
      this.dom.tabPickWhiteSide.addEventListener('click', () => {
        this.editingStoneSide = 'white';
        this.sound.playUiTap();
        this._syncStoneStyleVisuals();
      });

      // 4. 14 款全自由晶石与云子选材网格
      this._rebuildUniversalStonesGrid();
    }

    _rebuildUniversalStonesGrid() {
      const BR = window.BoardRenderer;
      const maxXp = this._getMaxUnlockedXp();
      this.dom.universalStonesGrid.innerHTML = '';

      BR.UNIVERSAL_STYLE_ORDER.forEach((id) => {
        const cfg = BR.STONE_STYLES[id];
        if (!cfg) return;
        const locked = Boolean(cfg.requiredXp && maxXp < cfg.requiredXp);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `stone-swatch-btn${locked ? ' locked' : ''}`;
        btn.dataset.styleId = id;

        const url = BR.getStonePreviewDataURL(id, 52);
        btn.innerHTML = `
          <span class="swatch-badge hidden"></span>
          <span class="stone-swatch-preview" style="background-image:url('${url}')"></span>
          <span class="stone-swatch-name">${cfg.name}</span>
          <span class="stone-swatch-sub">${locked ? `需${cfg.requiredXp}积分` : cfg.subtitle}</span>
        `;

        btn.addEventListener('click', () => {
          const curMaxXp = this._getMaxUnlockedXp();
          if (cfg.requiredXp && curMaxXp < cfg.requiredXp) {
            this.sound.playForbidden();
            this.showToast(`${cfg.unlockHint}（当前家庭最高 ${curMaxXp} 分）`);
            return;
          }

          // 局域网联机中仅允许修改自己执子那一侧
          if (this.prefs.mode === 'online' && this.onlineRoom) {
            const role = this.onlineRoom.yourRole;
            if (role !== 'black' && role !== 'white') {
              this.showToast('旁观者无法修改对局棋子');
              return;
            }
            this.editingStoneSide = role;
          }

          if (this.editingStoneSide === 'black') {
            if (this.prefs.whiteStoneStyle === id) {
              if (this.prefs.mode === 'online') {
                this.sound.playForbidden();
                this.showToast('对家已选用该晶石，请挑选其他颜色');
                return;
              }
              // 自动互换防撞色
              this.prefs.whiteStoneStyle = this.prefs.blackStoneStyle;
              this.prefs.blackStoneStyle = id;
              this._onStoneStyleChanged(`已互换双方晶石：先手「${cfg.name}」`);
              return;
            }
            this.prefs.blackStoneStyle = id;
            this._onStoneStyleChanged(`先手棋子已换为「${cfg.name}」`);
          } else {
            if (this.prefs.blackStoneStyle === id) {
              if (this.prefs.mode === 'online') {
                this.sound.playForbidden();
                this.showToast('对家已选用该晶石，请挑选其他颜色');
                return;
              }
              this.prefs.blackStoneStyle = this.prefs.whiteStoneStyle;
              this.prefs.whiteStoneStyle = id;
              this._onStoneStyleChanged(`已互换双方晶石：后手「${cfg.name}」`);
              return;
            }
            this.prefs.whiteStoneStyle = id;
            this._onStoneStyleChanged(`后手棋子已换为「${cfg.name}」`);
          }
        });

        this.dom.universalStonesGrid.appendChild(btn);
      });
    }

    _onStoneStyleChanged(toastText) {
      this.renderer.setStoneStyles(this.prefs.blackStoneStyle, this.prefs.whiteStoneStyle);
      const editedId = this.editingStoneSide === 'black' ? this.prefs.blackStoneStyle : this.prefs.whiteStoneStyle;
      const cfg = window.BoardRenderer.STONE_STYLES[editedId];

      if (cfg && cfg.isCrystal) this.sound.playCrystalChime();
      else this.sound.playStoneClack(BLACK, false);

      this._syncStoneStyleVisuals();
      this._updateHud();
      this._savePrefs();
      this._notifyOnlineStyleIfNeeded();
      if (toastText) this.showToast(toastText);
    }

    async _notifyOnlineStyleIfNeeded() {
      if (this.prefs.mode !== 'online' || !this.onlineRoom) return;
      const role = this.onlineRoom.yourRole;
      if (role !== 'black' && role !== 'white') return;
      const myStyle = role === 'black' ? this.prefs.blackStoneStyle : this.prefs.whiteStoneStyle;
      try {
        await fetch('../api/rooms/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: this.onlineRoom.code,
            token: this.clientToken,
            action: 'style',
            stoneStyle: myStyle,
            boardTheme: this.prefs.boardTheme
          })
        });
      } catch (_) {}
    }

    _syncStoneStyleVisuals() {
      const BR = window.BoardRenderer;
      const bId = this.prefs.blackStoneStyle;
      const wId = this.prefs.whiteStoneStyle;
      const tId = this.prefs.boardTheme;
      const bCfg = BR.STONE_STYLES[bId] || BR.STONE_STYLES.green_crystal;
      const wCfg = BR.STONE_STYLES[wId] || BR.STONE_STYLES.white_crystal;
      const themeCfg = BR.BOARD_THEMES[tId] || BR.BOARD_THEMES.kaya_wood;
      const maxXp = this._getMaxUnlockedXp();

      this.dom.boardThemesGrid.querySelectorAll('.board-theme-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.themeId === tId);
      });

      this.dom.presetPairsGrid.querySelectorAll('.preset-pair-btn').forEach((btn) => {
        btn.classList.toggle(
          'active',
          btn.dataset.black === bId && btn.dataset.white === wId && btn.dataset.board === tId
        );
      });

      // 更新双边页签图标与名称
      this.dom.tabPickBlackSide.classList.toggle('active', this.editingStoneSide === 'black');
      this.dom.tabPickWhiteSide.classList.toggle('active', this.editingStoneSide === 'white');
      this.dom.tabBlackIcon.style.backgroundImage = `url('${BR.getStonePreviewDataURL(bId, 36)}')`;
      this.dom.tabWhiteIcon.style.backgroundImage = `url('${BR.getStonePreviewDataURL(wId, 36)}')`;
      this.dom.tabBlackName.textContent = bCfg.name;
      this.dom.tabWhiteName.textContent = wCfg.name;
      this.dom.tabPickBlackSide.querySelector('small').textContent =
        this.editingStoneSide === 'black' ? '正在选配 · 先手方' : '点击切换 · 先手方';
      this.dom.tabPickWhiteSide.querySelector('small').textContent =
        this.editingStoneSide === 'white' ? '正在选配 · 后手方' : '点击切换 · 后手方';

      const currentSideStyle = this.editingStoneSide === 'black' ? bId : wId;
      const otherSideStyle = this.editingStoneSide === 'black' ? wId : bId;

      this.dom.universalStonesGrid.querySelectorAll('.stone-swatch-btn').forEach((btn) => {
        const sid = btn.dataset.styleId;
        const cfg = BR.STONE_STYLES[sid];
        const locked = Boolean(cfg && cfg.requiredXp && maxXp < cfg.requiredXp);
        btn.classList.toggle('locked', locked);
        btn.classList.toggle('active', sid === currentSideStyle);

        const badge = btn.querySelector('.swatch-badge');
        const sub = btn.querySelector('.stone-swatch-sub');
        if (sub && cfg) {
          sub.textContent = locked ? `需${cfg.requiredXp}分` : cfg.subtitle;
        }
        if (badge) {
          if (locked) {
            badge.textContent = '未解锁';
            badge.classList.remove('hidden');
          } else if (sid === otherSideStyle) {
            badge.textContent = '对家在用';
            badge.classList.remove('hidden');
          } else {
            badge.classList.add('hidden');
          }
        }
      });

      if (this.dom.summaryBlackPreview) {
        this.dom.summaryBlackPreview.style.backgroundImage = `url('${BR.getStonePreviewDataURL(bId, 36)}')`;
        this.dom.summaryWhitePreview.style.backgroundImage = `url('${BR.getStonePreviewDataURL(wId, 36)}')`;
        this.dom.summaryStoneText.textContent = `${themeCfg.name} · ${bCfg.name} vs ${wCfg.name}`;
      }
    }

    _applyBadgeStoneSprite(el, color) {
      const styleId = color === BLACK ? this.prefs.blackStoneStyle : this.prefs.whiteStoneStyle;
      const url = window.BoardRenderer.getStonePreviewDataURL(styleId, 56);
      el.classList.add('custom-sprite');
      el.style.backgroundImage = `url('${url}')`;
    }

    _syncSettingControls() {
      const p = this.prefs;
      this.dom.btnToggleSfx.classList.toggle('active', p.sfxEnabled);
      this.dom.btnToggleBgm.classList.toggle('active', p.bgmEnabled);
      this.dom.btnConfirmMode.classList.toggle('active', p.confirmTouch);
      this.dom.btnFaceToFace.classList.toggle('active', p.faceToFace);

      this.dom.chkSfx.checked = p.sfxEnabled;
      this.dom.rngSfxVolume.value = Math.round(p.sfxVolume * 100);
      this.dom.lblSfxVolume.textContent = `${Math.round(p.sfxVolume * 100)}%`;

      this.dom.chkBgm.checked = p.bgmEnabled;
      this.dom.rngBgmVolume.value = Math.round(p.bgmVolume * 100);
      this.dom.lblBgmVolume.textContent = `${Math.round(p.bgmVolume * 100)}%`;
      this._setSegmentedVal(this.dom.bgmTracksSelector, p.bgmTrack);

      this.dom.chkMagnifier.checked = p.showMagnifier;
      this.dom.chkThreatWarn.checked = p.threatWarning;
      this.dom.chkConfirmTouch.checked = p.confirmTouch;
      this.dom.chkMoveNumbers.checked = p.showMoveNumbers;
      this.dom.chkCoordinates.checked = p.showCoordinates;

      const isPvp = p.mode === 'pvp';
      const isPuzzle = p.mode === 'puzzle';
      const isOnline = p.mode === 'online';
      const enableFaceRotation = isPvp && p.faceToFace;

      this.dom.appRoot.classList.toggle('face-to-face', enableFaceRotation);
      this.dom.btnFaceToFace.classList.toggle('hidden', !isPvp);
      this.dom.btnTopUndo.classList.toggle('hidden', !enableFaceRotation);
      this.dom.btnPuzzlePrev.classList.toggle('hidden', !isPuzzle);
      this.dom.btnPuzzleNext.classList.toggle('hidden', !isPuzzle);
      this.dom.btnCopyRoomCode.classList.toggle('hidden', !isOnline);
      this.dom.quickRestartLabel.textContent = isPuzzle ? '重试' : '重开';
    }

    _observeBoardResize() {
      const updateSize = () => {
        const rect = this.dom.boardStage.getBoundingClientRect();
        const avail = Math.min(rect.width, rect.height) - 6;
        if (avail > 120) {
          this.renderer.resize(avail);
        }
      };

      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateSize);
        ro.observe(this.dom.boardStage);
      }
      window.addEventListener('resize', updateSize);
      window.addEventListener('orientationchange', () => setTimeout(updateSize, 120));
      updateSize();
    }

    _bindEvents() {
      this.canvas.addEventListener('pointerdown', (e) => this._onBoardPointerDown(e));
      this.canvas.addEventListener('pointermove', (e) => this._onBoardPointerMove(e));
      this.canvas.addEventListener('pointerup', (e) => this._onBoardPointerUp(e));
      this.canvas.addEventListener('pointercancel', () => this._onBoardPointerCancel());
      this.canvas.addEventListener('pointerleave', () => {
        if (!this.isPointerDown && !this.pendingConfirmCell) {
          this.renderer.setHoverCell(null, null);
        }
      });

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

      // 顶部工具栏
      this.dom.btnOpenFamily.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openFamilyModal('ranks');
      });
      this.dom.bottomPlayerName.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openFamilyModal('ranks');
      });

      this.dom.btnToggleSfx.addEventListener('click', () => {
        this.prefs.sfxEnabled = !this.prefs.sfxEnabled;
        this.sound.setSfxEnabled(this.prefs.sfxEnabled);
        if (this.prefs.sfxEnabled) this.sound.playUiTap();
        this._syncSettingControls();
        this._savePrefs();
        this.showToast(this.prefs.sfxEnabled ? '已开启落子音效' : '已静音落子音效');
      });

      this.dom.btnToggleBgm.addEventListener('click', () => {
        this.prefs.bgmEnabled = !this.prefs.bgmEnabled;
        this.sound.playUiTap();
        this.sound.setBgmEnabled(this.prefs.bgmEnabled);
        this._syncSettingControls();
        this._savePrefs();
        const trackObj = window.SoundEngine.BGM_TRACKS.find((t) => t.id === this.prefs.bgmTrack);
        this.showToast(this.prefs.bgmEnabled ? `雅乐已开启：${trackObj ? trackObj.name : ''}` : '古风雅乐已关闭');
      });

      this.dom.btnOpenSettings.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalSettings.classList.remove('hidden');
      });

      // 底部操控栏
      this.dom.btnNewGameModal.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openNewGameModal();
      });

      this.dom.btnQuickRestart.addEventListener('click', () => {
        this.sound.playUiTap();
        if (this.prefs.mode === 'online') {
          this._sendOnlineAction('rematch');
        } else {
          this.startNewGame(true);
        }
      });

      this.dom.btnUndo.addEventListener('click', () => this.undoMove());
      this.dom.btnTopUndo.addEventListener('click', () => this.undoMove());
      this.dom.btnHint.addEventListener('click', () => this.requestHint());

      // 残局上下关与联机邀请码复制
      this.dom.btnPuzzlePrev.addEventListener('click', () => {
        if (this.prefs.currentPuzzleIdx > 0) {
          this.prefs.currentPuzzleIdx--;
          this._savePrefs();
          this.startNewGame(true);
        }
      });
      this.dom.btnPuzzleNext.addEventListener('click', () => {
        if (this.prefs.currentPuzzleIdx < PUZZLES.length - 1) {
          this.prefs.currentPuzzleIdx++;
          this._savePrefs();
          this.startNewGame(true);
        }
      });
      this.dom.btnCopyRoomCode.addEventListener('click', () => {
        if (!this.onlineRoom) return;
        const shareUrl = `${location.origin}${location.pathname}?room=${this.onlineRoom.code}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(() => {
            this.showToast(`房间 #${this.onlineRoom.code} 链接已复制，发给家人即可入席`);
          }).catch(() => {
            this.showToast(`局域网房间号：${this.onlineRoom.code}`);
          });
        } else {
          this.showToast(`局域网房间号：${this.onlineRoom.code}（另一设备打开页面即可直接点击加入）`);
        }
      });

      // 棋具选材弹窗
      const openStoneModal = (defaultSide) => {
        this.sound.playUiTap();
        if (defaultSide === 'black' || defaultSide === 'white') {
          this.editingStoneSide = defaultSide;
        }
        this._syncStoneStyleVisuals();
        this.dom.modalStones.classList.remove('hidden');
      };
      this.dom.btnStoneStyle.addEventListener('click', () => openStoneModal());
      this.dom.topStoneBadge.addEventListener('click', () => {
        const topColor = this.prefs.mode === 'pve' ? this.aiColor : WHITE;
        openStoneModal(topColor === BLACK ? 'black' : 'white');
      });
      this.dom.bottomStoneBadge.addEventListener('click', () => {
        const botColor = this.prefs.mode === 'pve' ? this.humanColor : BLACK;
        openStoneModal(botColor === BLACK ? 'black' : 'white');
      });
      this.dom.btnNewGamePickStones.addEventListener('click', () => openStoneModal());

      const closeStoneModal = () => {
        this.sound.playUiTap();
        this.dom.modalStones.classList.add('hidden');
      };
      this.dom.btnCloseStones.addEventListener('click', closeStoneModal);
      this.dom.btnDoneStones.addEventListener('click', closeStoneModal);

      this.dom.btnConfirmMode.addEventListener('click', () => {
        this.prefs.confirmTouch = !this.prefs.confirmTouch;
        this.pendingConfirmCell = null;
        this.renderer.setHoverCell(null, null);
        this.sound.playUiTap();
        this._syncSettingControls();
        this._savePrefs();
        this.showToast(this.prefs.confirmTouch ? '防误触已开启：首次点选瞄准，再点落子' : '已切换为滑动准星松手即落');
      });

      this.dom.btnFaceToFace.addEventListener('click', () => {
        this.prefs.faceToFace = !this.prefs.faceToFace;
        this.sound.playUiTap();
        this._syncSettingControls();
        this._savePrefs();
        this.showToast(this.prefs.faceToFace ? '已切换至茶案面对面对坐视角' : '已切换至常规并坐视角');
      });

      // 模式设席弹窗交互
      this._bindSegmented(this.dom.segMode, (val) => this._switchNewGameModePanel(val));
      this._bindSegmented(this.dom.segDifficulty);
      this._bindSegmented(this.dom.segPlayerColor);
      this._bindSegmented(this.dom.segTabletop);
      this._bindSegmented(this.dom.segForbidden);

      this.dom.btnManageProfilesFromNew.addEventListener('click', () => {
        this.dom.modalNewGame.classList.add('hidden');
        this._openFamilyModal('ranks');
      });

      this.dom.btnRefreshRooms.addEventListener('click', () => {
        this.sound.playUiTap();
        this._refreshActiveOnlineRooms();
      });

      this.dom.btnJoinRoomByCode.addEventListener('click', () => {
        const code = this.dom.inpRoomCode.value.trim();
        if (!/^\d{4}$/.test(code)) {
          this.showToast('请输入 4 位数字房间号');
          return;
        }
        this.prefs.activeProfileId = this.dom.selOnlineProfile.value || this.prefs.activeProfileId;
        this._savePrefs();
        this.dom.modalNewGame.classList.add('hidden');
        this._joinOnlineRoom(code);
      });

      this.dom.btnCloseNewGame.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalNewGame.classList.add('hidden');
      });

      this.dom.btnStartConfiguredGame.addEventListener('click', () => {
        const chosenMode = this._getSegmentedVal(this.dom.segMode);
        this.prefs.difficulty = this._getSegmentedVal(this.dom.segDifficulty);
        this.prefs.playerColorPref = this._getSegmentedVal(this.dom.segPlayerColor);
        this.prefs.faceToFace = this._getSegmentedVal(this.dom.segTabletop) === 'face';
        this.prefs.forbiddenRules = this._getSegmentedVal(this.dom.segForbidden) === 'true';

        if (chosenMode === 'pve') {
          this.prefs.activeProfileId = this.dom.selPveProfile.value || this.prefs.activeProfileId;
        } else if (chosenMode === 'pvp') {
          this.prefs.pvpBlackProfileId = this.dom.selPvpBlackProfile.value || this.prefs.pvpBlackProfileId;
          this.prefs.pvpWhiteProfileId = this.dom.selPvpWhiteProfile.value || this.prefs.pvpWhiteProfileId;
        } else if (chosenMode === 'online') {
          this.prefs.activeProfileId = this.dom.selOnlineProfile.value || this.prefs.activeProfileId;
          this._savePrefs();
          this.dom.modalNewGame.classList.add('hidden');
          this._createOnlineRoom();
          return;
        }

        this._leaveOnlineRoomIfAny();
        this.prefs.mode = chosenMode;
        this._syncSettingControls();
        this._savePrefs();
        this.dom.modalNewGame.classList.add('hidden');
        this.startNewGame(true);
      });

      // 家庭荣耀榜与棋谱匣弹窗事件
      this._bindSegmented(this.dom.segFamilyTab, (tab) => {
        this.dom.familyRanksPanel.classList.toggle('hidden', tab !== 'ranks');
        this.dom.familyReplaysPanel.classList.toggle('hidden', tab !== 'replays');
      });

      this.dom.btnAddProfile.addEventListener('click', () => {
        const name = this.dom.inpNewProfileName.value.trim();
        if (!name) {
          this.showToast('请先输入成员昵称');
          return;
        }
        this.dom.inpNewProfileName.value = '';
        this._createFamilyProfile(name);
      });

      document.querySelectorAll('[data-quick-name]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._createFamilyProfile(btn.dataset.quickName);
        });
      });

      const closeFamily = () => {
        this.sound.playUiTap();
        this.dom.modalFamily.classList.add('hidden');
      };
      this.dom.btnCloseFamily.addEventListener('click', closeFamily);
      this.dom.btnDoneFamily.addEventListener('click', closeFamily);

      // 偏好设置事件
      this.dom.chkSfx.addEventListener('change', (e) => {
        this.prefs.sfxEnabled = e.target.checked;
        this.sound.setSfxEnabled(this.prefs.sfxEnabled);
        this._syncSettingControls();
        this._savePrefs();
      });

      this.dom.rngSfxVolume.addEventListener('input', (e) => {
        const val = Number(e.target.value) / 100;
        this.prefs.sfxVolume = val;
        this.dom.lblSfxVolume.textContent = `${e.target.value}%`;
        this.sound.setSfxVolume(val);
        this._savePrefs();
      });

      this.dom.chkBgm.addEventListener('change', (e) => {
        this.prefs.bgmEnabled = e.target.checked;
        this.sound.setBgmEnabled(this.prefs.bgmEnabled);
        this._syncSettingControls();
        this._savePrefs();
      });

      this._bindSegmented(this.dom.bgmTracksSelector, (trackId) => {
        this.prefs.bgmTrack = trackId;
        this.sound.setBgmTrack(trackId);
        if (!this.prefs.bgmEnabled) {
          this.prefs.bgmEnabled = true;
          this.sound.setBgmEnabled(true);
          this._syncSettingControls();
        }
        this._savePrefs();
      });

      this.dom.rngBgmVolume.addEventListener('input', (e) => {
        const val = Number(e.target.value) / 100;
        this.prefs.bgmVolume = val;
        this.dom.lblBgmVolume.textContent = `${e.target.value}%`;
        this.sound.setBgmVolume(val);
        this._savePrefs();
      });

      this.dom.chkMagnifier.addEventListener('change', (e) => {
        this.prefs.showMagnifier = e.target.checked;
        this.renderer.setOptions({ showMagnifier: this.prefs.showMagnifier });
        this._savePrefs();
      });

      this.dom.chkThreatWarn.addEventListener('change', (e) => {
        this.prefs.threatWarning = e.target.checked;
        this._syncRendererState(null, false);
        this._savePrefs();
      });

      this.dom.chkConfirmTouch.addEventListener('change', (e) => {
        this.prefs.confirmTouch = e.target.checked;
        this.pendingConfirmCell = null;
        this.renderer.setHoverCell(null, null);
        this._syncSettingControls();
        this._savePrefs();
      });

      this.dom.chkMoveNumbers.addEventListener('change', (e) => {
        this.prefs.showMoveNumbers = e.target.checked;
        if (!this.inReplay) {
          this.renderer.setOptions({ showMoveNumbers: this.prefs.showMoveNumbers });
        }
        this._savePrefs();
      });

      this.dom.chkCoordinates.addEventListener('change', (e) => {
        this.prefs.showCoordinates = e.target.checked;
        this.renderer.setOptions({ showCoordinates: this.prefs.showCoordinates });
        this._savePrefs();
      });

      const closeSettings = () => {
        this.sound.playUiTap();
        this.dom.modalSettings.classList.add('hidden');
      };
      this.dom.btnCloseSettings.addEventListener('click', closeSettings);
      this.dom.btnDoneSettings.addEventListener('click', closeSettings);

      // 终局结算雅卷操作
      this.dom.btnResultRematch.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        if (this.prefs.mode === 'online') {
          this._sendOnlineAction('rematch');
        } else {
          this.startNewGame(true);
        }
      });

      this.dom.btnResultNextPuzzle.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        if (this.prefs.currentPuzzleIdx < PUZZLES.length - 1) {
          this.prefs.currentPuzzleIdx++;
          this._savePrefs();
        }
        this.startNewGame(true);
      });

      this.dom.btnResultReplay.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalResult.classList.add('hidden');
        this._enterReplayMode(this.moves, this.winCells);
      });

      this.dom.btnResultChangeMode.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalResult.classList.add('hidden');
        this._openNewGameModal();
      });

      [this.dom.modalNewGame, this.dom.modalSettings, this.dom.modalResult, this.dom.modalStones, this.dom.modalFamily].forEach((modal) => {
        modal.addEventListener('click', (e) => {
          if (e.target === modal) modal.classList.add('hidden');
        });
      });

      // 复盘控制栏
      this.dom.btnReplayFirst.addEventListener('click', () => this._stepReplayTo(0));
      this.dom.btnReplayPrev.addEventListener('click', () => this._stepReplayTo(this.replayCursor - 1));
      this.dom.btnReplayNext.addEventListener('click', () => this._stepReplayTo(this.replayCursor + 1, true));
      this.dom.btnReplayLast.addEventListener('click', () => this._stepReplayTo(this.replayArchiveMoves.length));
      this.dom.btnReplayExit.addEventListener('click', () => {
        this._exitReplayMode();
        if (this.prefs.mode !== 'online') {
          this.startNewGame(true);
        }
      });
    }

    _bindSegmented(container, onChange) {
      if (!container) return;
      const btns = container.querySelectorAll('.seg-option');
      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          btns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (onChange) onChange(btn.dataset.value);
        });
      });
    }

    _setSegmentedVal(container, val) {
      if (!container) return;
      const strVal = String(val);
      container.querySelectorAll('.seg-option').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.value === strVal);
      });
    }

    _getSegmentedVal(container) {
      const active = container ? container.querySelector('.seg-option.active') : null;
      return active ? active.dataset.value : '';
    }

    _switchNewGameModePanel(mode) {
      this.dom.pveOptionsWrap.classList.toggle('hidden', mode !== 'pve');
      this.dom.pvpOptionsWrap.classList.toggle('hidden', mode !== 'pvp');
      this.dom.onlineOptionsWrap.classList.toggle('hidden', mode !== 'online');
      this.dom.puzzleOptionsWrap.classList.toggle('hidden', mode !== 'puzzle');
      this.dom.commonRulesWrap.classList.toggle('hidden', mode === 'puzzle');
      this.dom.newGameFooter.classList.toggle('hidden', mode === 'puzzle');

      if (mode === 'online') {
        this.dom.btnStartConfiguredGame.textContent = '创建新联机房间';
        this._refreshActiveOnlineRooms();
      } else {
        this.dom.btnStartConfiguredGame.textContent = '执子开局';
      }

      if (mode === 'puzzle') {
        this._renderPuzzleSelectGrid();
      }
    }

    _openNewGameModal() {
      this._refreshProfileSelectors();
      this._setSegmentedVal(this.dom.segMode, this.prefs.mode);
      this._setSegmentedVal(this.dom.segDifficulty, this.prefs.difficulty);
      this._setSegmentedVal(this.dom.segPlayerColor, this.prefs.playerColorPref);
      this._setSegmentedVal(this.dom.segTabletop, this.prefs.faceToFace ? 'face' : 'normal');
      this._setSegmentedVal(this.dom.segForbidden, String(this.prefs.forbiddenRules));

      this._switchNewGameModePanel(this.prefs.mode);
      this._syncStoneStyleVisuals();
      this.dom.modalNewGame.classList.remove('hidden');
    }

    _renderPuzzleSelectGrid() {
      const profile = this._getProfileById(this.prefs.activeProfileId);
      const solvedSet = new Set((profile && profile.puzzlesSolved) || []);
      this.dom.puzzleProgressSummary.textContent = `已破 ${solvedSet.size} / ${PUZZLES.length} 关`;
      this.dom.puzzleGridContainer.innerHTML = '';

      PUZZLES.forEach((pz, i) => {
        const isSolved = solvedSet.has(pz.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `puzzle-card-btn${isSolved ? ' solved' : ''}`;
        btn.innerHTML = `
          <div class="puzzle-card-top">
            <span>第 ${pz.index} 关 · ${pz.tier}</span>
            <span class="puzzle-solved-mark">${isSolved ? '✓ 已破' : ''}</span>
          </div>
          <div class="puzzle-card-title">${pz.title}</div>
        `;
        btn.addEventListener('click', () => {
          this._leaveOnlineRoomIfAny();
          this.prefs.mode = 'puzzle';
          this.prefs.currentPuzzleIdx = i;
          this._savePrefs();
          this.dom.modalNewGame.classList.add('hidden');
          this.startNewGame(true);
        });
        this.dom.puzzleGridContainer.appendChild(btn);
      });
    }

    // ===================== 家庭成员荣耀榜与历史棋谱匣 =====================
    async _openFamilyModal(defaultTab) {
      await this._syncFamilyFromServer();
      const tab = defaultTab || 'ranks';
      this._setSegmentedVal(this.dom.segFamilyTab, tab);
      this.dom.familyRanksPanel.classList.toggle('hidden', tab !== 'ranks');
      this.dom.familyReplaysPanel.classList.toggle('hidden', tab !== 'replays');
      this._renderFamilyLeaderboard();
      this._renderSavedReplays();
      this.dom.modalFamily.classList.remove('hidden');
    }

    async _createFamilyProfile(name) {
      const clean = String(name || '').trim().slice(0, 12);
      if (!clean) return;
      if (this.familyData.profiles.some((p) => p.name === clean)) {
        const exist = this.familyData.profiles.find((p) => p.name === clean);
        this.prefs.activeProfileId = exist.id;
        this._savePrefs();
        this._renderFamilyLeaderboard();
        this._updateHud();
        this.showToast(`已切换当前棋手为「${clean}」`);
        return;
      }

      const stonesPool = ['green_crystal', 'purple_crystal', 'sakura_pink_crystal', 'blue_crystal', 'amber_crystal', 'red_crystal'];
      const pickStone = stonesPool[this.familyData.profiles.length % stonesPool.length];

      let created = null;
      if (location.protocol !== 'file:') {
        try {
          const res = await fetch('../api/family/profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: clean, stone: pickStone })
          });
          if (res.ok) {
            const data = await res.json();
            if (data.profiles) this.familyData.profiles = data.profiles;
            created = data.profile;
          }
        } catch (_) {}
      }

      if (!created) {
        created = {
          id: 'p_' + Date.now().toString(36),
          name: clean,
          stone: pickStone,
          xp: 0,
          pveWins: 0,
          pveLosses: 0,
          pvpWins: 0,
          pvpLosses: 0,
          puzzlesSolved: []
        };
        this.familyData.profiles.push(created);
      }

      this.prefs.activeProfileId = created.id;
      this._saveLocalFamilyFallback();
      this._savePrefs();
      this._refreshProfileSelectors();
      this._renderFamilyLeaderboard();
      this._updateHud();
      this.sound.playCrystalChime();
      this.showToast(`已添加家庭成员「${clean}」并设为当前出战`);
    }

    _renderFamilyLeaderboard() {
      const BR = window.BoardRenderer;
      const sorted = this.familyData.profiles.slice().sort((a, b) => (b.xp || 0) - (a.xp || 0));
      this.dom.familyLeaderboardList.innerHTML = '';

      sorted.forEach((p, rankIdx) => {
        const rk = getRankByXp(p.xp || 0);
        const isCurrent = p.id === this.prefs.activeProfileId;
        const avatarUrl = BR.getStonePreviewDataURL(p.stone || 'green_crystal', 44);
        const pzCount = Array.isArray(p.puzzlesSolved) ? p.puzzlesSolved.length : 0;

        const row = document.createElement('div');
        row.className = `leader-row${isCurrent ? ' current-user' : ''}`;
        row.innerHTML = `
          <div class="leader-left">
            <span class="mini-stone-icon" style="width:36px;height:36px;background-image:url('${avatarUrl}')"></span>
            <div class="leader-info">
              <div class="leader-title-line">
                <span class="leader-name">#${rankIdx + 1} ${this._escapeHtml(p.name)}</span>
                <span class="rank-seal-tag">${rk.current.title} · ${rk.current.subtitle}</span>
              </div>
              <div class="leader-stats">
                积分 ${rk.xp}${rk.next ? ` / ${rk.next.minXp}` : ' (满品)'} · 人机 ${p.pveWins || 0}胜 · 对战 ${p.pvpWins || 0}胜 · 残局 ${pzCount}/20
              </div>
              <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${rk.progress}%"></div></div>
            </div>
          </div>
          <button type="button" class="mini-seat-btn">${isCurrent ? '当前出战' : '设为出战'}</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          this.prefs.activeProfileId = p.id;
          this._savePrefs();
          this._refreshProfileSelectors();
          this._renderFamilyLeaderboard();
          this._updateHud();
          this.sound.playUiTap();
          this.showToast(`当前出战成员已切换为「${p.name}」`);
        });
        this.dom.familyLeaderboardList.appendChild(row);
      });
    }

    _renderSavedReplays() {
      const BR = window.BoardRenderer;
      const list = (this.familyData.replays || []).filter((r) => !r.gameType || r.gameType === 'gomoku');
      this.dom.savedReplaysList.innerHTML = '';

      if (list.length === 0) {
        this.dom.savedReplaysList.innerHTML = '<div class="empty-hint">暂无历史对局棋谱，完成一局对弈后将自动收录于此。</div>';
        return;
      }

      list.forEach((rep) => {
        const bUrl = BR.getStonePreviewDataURL(rep.blackStyle || 'green_crystal', 32);
        const wUrl = BR.getStonePreviewDataURL(rep.whiteStyle || 'white_crystal', 32);
        const dateStr = this._formatDateShort(rep.ts);

        const row = document.createElement('div');
        row.className = 'replay-row';
        row.innerHTML = `
          <div class="leader-left">
            <span class="stone-pair-preview">
              <span class="mini-stone-icon" style="width:24px;height:24px;background-image:url('${bUrl}')"></span>
              <span class="mini-stone-icon overlap" style="width:24px;height:24px;background-image:url('${wUrl}')"></span>
            </span>
            <div class="leader-info">
              <div class="leader-title-line">
                <strong style="font-size:13.5px;color:#f6ecdc;">${this._escapeHtml(rep.blackName)} vs ${this._escapeHtml(rep.whiteName)}</strong>
                <span class="score-tag">${this._escapeHtml(rep.modeLabel)}</span>
              </div>
              <div class="leader-stats">${this._escapeHtml(rep.winText || '')} · 共 ${rep.moves.length} 手 · ${dateStr}</div>
            </div>
          </div>
          <button type="button" class="mini-seat-btn">复盘</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          this.sound.playUiTap();
          this.dom.modalFamily.classList.add('hidden');
          this._loadHistoricalReplay(rep);
        });
        this.dom.savedReplaysList.appendChild(row);
      });
    }

    _loadHistoricalReplay(rep) {
      this._leaveOnlineRoomIfAny();
      this.savedStylesBeforeReplay = {
        boardTheme: this.prefs.boardTheme,
        blackStoneStyle: this.prefs.blackStoneStyle,
        whiteStoneStyle: this.prefs.whiteStoneStyle
      };
      if (rep.boardTheme) this.renderer.setBoardTheme(rep.boardTheme);
      this.renderer.setStoneStyles(rep.blackStyle || 'green_crystal', rep.whiteStyle || 'white_crystal');

      // 计算最后一手成五连线以便在末手显示金线
      const tempBoard = new Int8Array(BOARD_SIZE * BOARD_SIZE);
      let winCells = null;
      for (const mv of rep.moves) {
        tempBoard[idx(mv.r, mv.c)] = mv.color;
      }
      if (rep.moves.length > 0) {
        const last = rep.moves[rep.moves.length - 1];
        const out = evaluateMoveOutcome(tempBoard, last.r, last.c, last.color, false);
        winCells = out.winCells;
      }

      this.gameOver = true;
      this._enterReplayMode(rep.moves, winCells, []);
      this.showToast(`正在回放：${rep.blackName} vs ${rep.whiteName}`);
    }

    // ===================== 局域网跨设备房间联机 =====================
    async _refreshActiveOnlineRooms() {
      if (location.protocol === 'file:') {
        this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">请通过 NAS 局域网地址访问以使用跨设备联机</div>';
        return;
      }
      try {
        const res = await fetch('../api/rooms?game=gomoku', { cache: 'no-store' });
        const data = await res.json();
        const rooms = (data && data.rooms) || [];
        if (rooms.length === 0) {
          this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">当前暂无开放房间，点击下方「创建新联机房间」发起对局吧！</div>';
          return;
        }
        this.dom.activeRoomsList.innerHTML = '';
        rooms.forEach((rm) => {
          const statusLabel = rm.status === 'waiting' ? '等待入席 (1/2)' : (rm.status === 'playing' ? `对弈中 · 可旁观 (第${rm.moveCount}手)` : '已终局');
          const btnLabel = rm.status === 'waiting' ? '一键入席' : '进入旁观';
          const div = document.createElement('div');
          div.className = 'room-item-row';
          div.innerHTML = `
            <div>
              <div class="room-item-title">房间 #${this._escapeHtml(rm.code)} · ${this._escapeHtml(rm.hostName)}</div>
              <div class="room-item-meta">${statusLabel}${rm.forbiddenRules ? ' · 先手禁手' : ''}</div>
            </div>
            <button type="button" class="mini-seat-btn">${btnLabel}</button>
          `;
          div.querySelector('button').addEventListener('click', () => {
            this.prefs.activeProfileId = this.dom.selOnlineProfile.value || this.prefs.activeProfileId;
            this._savePrefs();
            this.dom.modalNewGame.classList.add('hidden');
            this._joinOnlineRoom(rm.code);
          });
          this.dom.activeRoomsList.appendChild(div);
        });
      } catch (_) {
        this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">无法连接局域网房间服务</div>';
      }
    }

    async _createOnlineRoom() {
      const profile = this._getProfileById(this.prefs.activeProfileId);
      try {
        const res = await fetch('../api/rooms/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'gomoku',
            token: this.clientToken,
            name: profile ? profile.name : '房主',
            profileId: profile ? profile.id : null,
            stoneStyle: this.prefs.blackStoneStyle,
            boardTheme: this.prefs.boardTheme,
            forbiddenRules: this.prefs.forbiddenRules
          })
        });
        const data = await res.json();
        if (!res.ok || !data.room) {
          this.showToast(data.error || '创建房间失败');
          return;
        }
        this._enterOnlineRoomSession(data.room);
        this.showToast(`已创建房间 #${data.room.code}，家人在另一台设备打开网页即可一键加入！`);
      } catch (_) {
        this.showToast('创建联机房间失败，请检查 NAS 网络连接');
      }
    }

    async _joinOnlineRoom(code) {
      const profile = this._getProfileById(this.prefs.activeProfileId);
      try {
        const res = await fetch('../api/rooms/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'gomoku',
            code,
            token: this.clientToken,
            name: profile ? profile.name : '家人',
            profileId: profile ? profile.id : null,
            stoneStyle: this.prefs.whiteStoneStyle
          })
        });
        const data = await res.json();
        if (!res.ok || !data.room) {
          this.showToast(data.error || '房间不存在');
          this.prefs.mode = 'pve';
          this.startNewGame(false);
          return;
        }
        this._enterOnlineRoomSession(data.room);
      } catch (_) {
        this.showToast('加入联机房间失败');
      }
    }

    _enterOnlineRoomSession(roomSnap) {
      this._leaveOnlineRoomIfAny();
      this.aiClient.cancelAll();
      if (this.inReplay) this._exitReplayMode();

      this.prefs.mode = 'online';
      this.onlineRoom = null;
      this.dom.modalResult.classList.add('hidden');
      localStorage.removeItem(ACTIVE_MATCH_KEY);

      this._applyOnlineRoomSnapshot(roomSnap, true);
      this._syncSettingControls();

      // 建立 SSE 实时事件流
      const esUrl = `../api/rooms/stream?code=${encodeURIComponent(roomSnap.code)}&token=${encodeURIComponent(this.clientToken)}`;
      const es = new EventSource(esUrl);
      es.onmessage = (evt) => {
        try {
          const rm = JSON.parse(evt.data);
          this._applyOnlineRoomSnapshot(rm, false);
        } catch (_) {}
      };
      this.onlineEventSource = es;
    }

    _leaveOnlineRoomIfAny() {
      if (this.onlineEventSource) {
        this.onlineEventSource.close();
        this.onlineEventSource = null;
      }
      this.onlineRoom = null;
    }

    _applyOnlineRoomSnapshot(rm, isInitial) {
      const prevMovesLen = this.onlineRoom ? this.onlineRoom.moves.length : 0;
      const wasGameOver = this.onlineRoom ? this.onlineRoom.gameOver : false;
      this.onlineRoom = rm;

      this.prefs.forbiddenRules = Boolean(rm.forbiddenRules);
      if (rm.boardTheme && window.BoardRenderer.BOARD_THEMES[rm.boardTheme]) {
        this.prefs.boardTheme = rm.boardTheme;
        this.renderer.setBoardTheme(rm.boardTheme);
      }
      const bStyle = (rm.seats.black && rm.seats.black.stoneStyle) || this.prefs.blackStoneStyle;
      const wStyle = (rm.seats.white && rm.seats.white.stoneStyle) || this.prefs.whiteStoneStyle;
      this.prefs.blackStoneStyle = bStyle;
      this.prefs.whiteStoneStyle = wStyle;
      this.renderer.setStoneStyles(bStyle, wStyle);

      this.board.fill(EMPTY);
      this.moves = [];
      for (const m of rm.moves) {
        this.board[idx(m.r, m.c)] = m.color;
        this.moves.push({ r: m.r, c: m.c, color: m.color });
      }
      this.currentTurn = rm.currentTurn;

      // 落子音效与动画同步
      if (!isInitial && rm.moves.length === prevMovesLen + 1) {
        const last = rm.moves[rm.moves.length - 1];
        const st = this.renderer.getStyleForColor(last.color);
        this.sound.playStoneClack(last.color, st.isCrystal);
        this.renderer.triggerStoneDrop(last.r, last.c, last.color);
      } else if (!isInitial && rm.moves.length < prevMovesLen) {
        if (rm.moves.length === 0 && wasGameOver) {
          this.dom.modalResult.classList.add('hidden');
          this.sound.playGameStart();
        } else {
          this.sound.playUndo();
        }
        this.showToast(rm.lastAction || '棋局已更新');
      }

      if (rm.gameOver) {
        this.gameOver = true;
        this.winner = rm.winner;
        if (rm.moves.length > 0) {
          const last = rm.moves[rm.moves.length - 1];
          const out = evaluateMoveOutcome(this.board, last.r, last.c, last.color, rm.forbiddenRules);
          this.winCells = out.winCells;
          if (!wasGameOver) {
            this._presentGameOver({ winner: rm.winner, winCells: out.winCells, forbidden: rm.winReason || out.forbidden }, null);
          }
        }
      } else {
        this.gameOver = false;
        this.winner = EMPTY;
        this.winCells = null;
      }

      this.dom.btnCopyRoomCode.textContent = `房号 #${rm.code}`;
      this._syncRendererState(null, !isInitial && rm.moves.length > prevMovesLen);
      this._updateHud();
    }

    async _sendOnlineAction(action, extra) {
      if (!this.onlineRoom) return;
      try {
        const res = await fetch('../api/rooms/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            code: this.onlineRoom.code,
            token: this.clientToken,
            action
          }, extra || {}))
        });
        const data = await res.json();
        if (!res.ok) {
          this.showToast(data.error || '操作未生效');
        }
      } catch (_) {
        this.showToast('网络请求失败');
      }
    }

    // ===================== 开启本地新局 (PvE / PvP / 残局闯关) =====================
    startNewGame(playAudio = true) {
      this.aiClient.cancelAll();
      if (this.inReplay) this._exitReplayMode();
      if (this.prefs.mode !== 'online') this._leaveOnlineRoomIfAny();

      this.board.fill(EMPTY);
      this.moves = [];
      this.currentTurn = BLACK;
      this.gameOver = false;
      this.winner = EMPTY;
      this.winCells = null;
      this.aiThinking = false;
      this.hintLoading = false;
      this.pendingConfirmCell = null;
      this.clocks = { [BLACK]: 0, [WHITE]: 0 };
      this.puzzlePlayerMoves = 0;

      if (this.prefs.mode === 'puzzle') {
        const pIdx = Math.max(0, Math.min(PUZZLES.length - 1, Number(this.prefs.currentPuzzleIdx) || 0));
        this.prefs.currentPuzzleIdx = pIdx;
        this.activePuzzle = PUZZLES[pIdx];
        for (const [r, c] of this.activePuzzle.black) this.board[idx(r, c)] = BLACK;
        for (const [r, c] of this.activePuzzle.white) this.board[idx(r, c)] = WHITE;
        this.humanColor = BLACK;
        this.aiColor = WHITE;
      } else if (this.prefs.mode === 'pve') {
        this.activePuzzle = null;
        if (this.prefs.playerColorPref === 'random') {
          this.humanColor = Math.random() < 0.5 ? BLACK : WHITE;
        } else {
          this.humanColor = Number(this.prefs.playerColorPref) === WHITE ? WHITE : BLACK;
        }
        this.aiColor = this.humanColor === BLACK ? WHITE : BLACK;
      } else {
        this.activePuzzle = null;
        this.humanColor = BLACK;
        this.aiColor = EMPTY;
      }

      localStorage.removeItem(ACTIVE_MATCH_KEY);
      this.dom.modalResult.classList.add('hidden');
      this._syncSettingControls();
      this._syncRendererState(null, false);
      this.renderer.setHoverCell(null, null);
      this._updateHud();

      if (playAudio) {
        this.sound.playGameStart();
      }

      if (this.prefs.mode === 'puzzle' && this.activePuzzle) {
        this.showToast(`第 ${this.activePuzzle.index} 关「${this.activePuzzle.title}」：${this.activePuzzle.goal}`);
      }

      if (this.prefs.mode === 'pve' && this.aiColor === BLACK) {
        this._triggerAiMove();
      }
    }

    _canHumanInteract() {
      if (this.gameOver || this.inReplay || this.aiThinking) return false;
      if (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') {
        return this.currentTurn === this.humanColor;
      }
      if (this.prefs.mode === 'online') {
        if (!this.onlineRoom) return false;
        const role = this.onlineRoom.yourRole;
        if (role !== 'black' && role !== 'white') return false;
        const myColor = role === 'black' ? BLACK : WHITE;
        return this.currentTurn === myColor;
      }
      return true;
    }

    _isForbiddenActive() {
      if (this.prefs.mode === 'puzzle') return false;
      return Boolean(this.prefs.forbiddenRules);
    }

    _getCanvasLocalCoords(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }

    _buildHoverState(cell, confirmedPending) {
      if (!cell) return null;
      if (this.board[idx(cell.r, cell.c)] !== EMPTY) return null;
      let forbiddenReason = null;
      if (this._isForbiddenActive() && this.currentTurn === BLACK) {
        forbiddenReason = getBlackForbiddenReason(this.board, cell.r, cell.c, 0);
      }
      return {
        r: cell.r,
        c: cell.c,
        color: this.currentTurn,
        confirmedPending: Boolean(confirmedPending),
        forbiddenReason
      };
    }

    _onBoardPointerDown(e) {
      if (!this._canHumanInteract()) return;
      if (e.button !== undefined && e.button !== 0) return;

      this.activePointerId = e.pointerId;
      this.isPointerDown = true;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {}

      const pt = this._getCanvasLocalCoords(e);
      const cell = this.renderer.pointToCell(pt.x, pt.y);
      const hover = this._buildHoverState(cell, false);
      const loupe = {
        x: pt.x,
        y: pt.y,
        cell,
        color: this.currentTurn,
        forbiddenReason: hover ? hover.forbiddenReason : null
      };

      if (!this.prefs.confirmTouch) {
        if (hover) this.sound.playAimTick();
        this.renderer.setHoverCell(hover, loupe);
      } else {
        this.renderer.setHoverCell(hover || (this.pendingConfirmCell ? this._buildHoverState(this.pendingConfirmCell, true) : null), loupe);
      }
    }

    _onBoardPointerMove(e) {
      if (!this._canHumanInteract()) return;
      if (this.isPointerDown && e.pointerId !== this.activePointerId) return;

      if (this.prefs.confirmTouch && !this.isPointerDown && this.pendingConfirmCell) {
        return;
      }

      const pt = this._getCanvasLocalCoords(e);
      const cell = this.renderer.pointToCell(pt.x, pt.y);
      const prev = this.renderer.hoverCell;
      const hover = this._buildHoverState(cell, false);

      if (this.isPointerDown && hover && (!prev || prev.r !== hover.r || prev.c !== hover.c)) {
        this.sound.playAimTick();
      }

      const loupe = this.isPointerDown
        ? { x: pt.x, y: pt.y, cell, color: this.currentTurn, forbiddenReason: hover ? hover.forbiddenReason : null }
        : null;
      this.renderer.setHoverCell(hover, loupe);
    }

    _onBoardPointerUp(e) {
      if (!this.isPointerDown || e.pointerId !== this.activePointerId) return;
      this.isPointerDown = false;
      this.activePointerId = null;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch (_) {}

      if (!this._canHumanInteract()) {
        this.renderer.setHoverCell(null, null);
        return;
      }

      const pt = this._getCanvasLocalCoords(e);
      const cell = this.renderer.pointToCell(pt.x, pt.y);

      if (!cell || this.board[idx(cell.r, cell.c)] !== EMPTY) {
        if (!this.prefs.confirmTouch) {
          this.renderer.setHoverCell(null, null);
        } else if (this.pendingConfirmCell) {
          this.renderer.setHoverCell(this._buildHoverState(this.pendingConfirmCell, true), null);
        } else {
          this.renderer.setHoverCell(null, null);
        }
        return;
      }

      if (this.prefs.confirmTouch) {
        if (
          this.pendingConfirmCell &&
          this.pendingConfirmCell.r === cell.r &&
          this.pendingConfirmCell.c === cell.c
        ) {
          this.pendingConfirmCell = null;
          this.renderer.setHoverCell(null, null);
          this._attemptHumanMove(cell.r, cell.c);
        } else {
          this.pendingConfirmCell = { r: cell.r, c: cell.c };
          const hover = this._buildHoverState(cell, true);
          this.renderer.setHoverCell(hover, null);
          if (hover && hover.forbiddenReason) this.sound.playForbidden();
          else this.sound.playAimTick();
        }
        return;
      }

      this.renderer.setHoverCell(null, null);
      this._attemptHumanMove(cell.r, cell.c);
    }

    _onBoardPointerCancel() {
      this.isPointerDown = false;
      this.activePointerId = null;
      if (!this.pendingConfirmCell) {
        this.renderer.setHoverCell(null, null);
      } else {
        this.renderer.setHoverCell(this._buildHoverState(this.pendingConfirmCell, true), null);
      }
    }

    _attemptHumanMove(r, c) {
      if (!this._canHumanInteract()) return;
      if (this.board[idx(r, c)] !== EMPTY) return;

      if (this._isForbiddenActive() && this.currentTurn === BLACK) {
        const forbidden = getBlackForbiddenReason(this.board, r, c, 0);
        if (forbidden) {
          this.sound.playForbidden();
          this.showToast(`此处为先手【${forbidden}】，不可落子`);
          return;
        }
      }

      // 局域网联机落子走服务端同步广播
      if (this.prefs.mode === 'online' && this.onlineRoom) {
        if (!this.onlineRoom.seats.black || !this.onlineRoom.seats.white) {
          this.showToast('请等待家人在另一台设备入席后再落子');
          return;
        }
        this.board[idx(r, c)] = this.currentTurn;
        const out = evaluateMoveOutcome(this.board, r, c, this.currentTurn, this._isForbiddenActive());
        this.board[idx(r, c)] = EMPTY;
        this._sendOnlineAction('move', {
          r,
          c,
          winner: out.winner || 0,
          winReason: out.forbidden || ''
        });
        return;
      }

      if (this.prefs.mode === 'puzzle') {
        this.puzzlePlayerMoves++;
      }

      this._commitMove(r, c, this.currentTurn);

      // 残局模式检查手数耗尽
      if (!this.gameOver && this.prefs.mode === 'puzzle' && this.activePuzzle) {
        if (this.puzzlePlayerMoves >= this.activePuzzle.maxMoves) {
          this.gameOver = true;
          this.winner = WHITE;
          localStorage.removeItem(ACTIVE_MATCH_KEY);
          this._updateHud();
          this._presentPuzzleFailed('已达限定手数仍未成五，请重新推演杀招');
          return;
        }
      }

      if (!this.gameOver && (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') && this.currentTurn === this.aiColor) {
        this._triggerAiMove();
      }
    }

    _commitMove(r, c, color) {
      this.board[idx(r, c)] = color;
      this.moves.push({ r, c, color });
      this.pendingConfirmCell = null;

      const styleCfg = this.renderer.getStyleForColor(color);
      this.sound.playStoneClack(color, styleCfg.isCrystal);
      this.renderer.triggerStoneDrop(r, c, color);

      const outcome = evaluateMoveOutcome(this.board, r, c, color, this._isForbiddenActive());

      if (outcome.winner !== EMPTY) {
        this.gameOver = true;
        this.winner = outcome.winner;
        this.winCells = outcome.winCells;
        localStorage.removeItem(ACTIVE_MATCH_KEY);

        const xpRewardInfo = this._recordMatchAndSync(outcome);
        this._syncRendererState(null, false);
        this._updateHud();
        this._presentGameOver(outcome, xpRewardInfo);
        return;
      }

      if (isBoardFull(this.board)) {
        this.gameOver = true;
        this.winner = EMPTY;
        this.winCells = null;
        localStorage.removeItem(ACTIVE_MATCH_KEY);
        this._syncRendererState(null, false);
        this._updateHud();
        this._presentGameOver({ winner: EMPTY, winCells: null, forbidden: null }, null);
        return;
      }

      this.currentTurn = color === BLACK ? WHITE : BLACK;
      const shouldAlertThreat = (this.prefs.mode === 'pve' && color === this.aiColor) || this.prefs.mode === 'pvp';
      this._syncRendererState(null, shouldAlertThreat);
      this._updateHud();
      this._saveActiveMatchSnapshot();
    }

    async _triggerAiMove() {
      if (this.gameOver) return;
      this.aiThinking = true;
      this._updateHud();

      const t0 = performance.now();
      const boardSnapshot = new Int8Array(this.board);
      const aiTurnColor = this.aiColor;
      const diff = this.prefs.mode === 'puzzle' ? 'master' : this.prefs.difficulty;

      const res = await this.aiClient.requestMove({
        board: boardSnapshot,
        color: aiTurnColor,
        difficulty: diff,
        forbiddenRules: this._isForbiddenActive(),
        forHint: false
      });

      if (!res || !this.aiThinking || this.gameOver || this.currentTurn !== aiTurnColor) {
        return;
      }

      const elapsed = performance.now() - t0;
      const waitMs = Math.max(0, 340 - elapsed);
      setTimeout(() => {
        if (!this.aiThinking || this.gameOver || this.currentTurn !== aiTurnColor) return;
        this.aiThinking = false;
        this._commitMove(res.r, res.c, aiTurnColor);
      }, waitMs);
    }

    undoMove() {
      if (this.inReplay || this.gameOver || this.moves.length === 0) return;

      if (this.prefs.mode === 'online') {
        this._sendOnlineAction('undo');
        return;
      }

      if (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') {
        if (this.aiThinking) {
          this.aiClient.cancelAll();
          this.aiThinking = false;
          const last = this.moves.pop();
          if (last) {
            this.board[idx(last.r, last.c)] = EMPTY;
            this.currentTurn = this.humanColor;
            if (this.prefs.mode === 'puzzle' && this.puzzlePlayerMoves > 0) this.puzzlePlayerMoves--;
          }
        } else {
          if (this.moves.length < 2) return;
          const m1 = this.moves.pop();
          const m2 = this.moves.pop();
          this.board[idx(m1.r, m1.c)] = EMPTY;
          this.board[idx(m2.r, m2.c)] = EMPTY;
          this.currentTurn = this.humanColor;
          if (this.prefs.mode === 'puzzle' && this.puzzlePlayerMoves > 0) this.puzzlePlayerMoves--;
        }
      } else {
        const last = this.moves.pop();
        if (last) {
          this.board[idx(last.r, last.c)] = EMPTY;
          this.currentTurn = last.color;
        }
      }

      this.pendingConfirmCell = null;
      this.sound.playUndo();
      this.renderer.setHoverCell(null, null);
      this._syncRendererState(null, false);
      this._updateHud();
      this._saveActiveMatchSnapshot();
      this.showToast('已悔棋');
    }

    async requestHint() {
      if (!this._canHumanInteract() || this.hintLoading) return;

      // 残局首手直接使用题库精校破阵点
      if (this.prefs.mode === 'puzzle' && this.activePuzzle && this.moves.length === 0 && this.activePuzzle.hintCoord) {
        const [hr, hc] = this.activePuzzle.hintCoord;
        this.sound.playHint();
        const coordText = `${COORD_LETTERS[hc]}${BOARD_SIZE - hr}`;
        this.renderer.setHint({ r: hr, c: hc, label: '妙手 · 破阵第一手' });
        this.showToast(`破阵点拨：先落 ${coordText}`);
        return;
      }

      this.hintLoading = true;
      this.dom.btnHint.disabled = true;
      this.sound.playHint();

      const targetColor = this.currentTurn;
      const moveCountSnap = this.moves.length;

      const res = await this.aiClient.requestMove({
        board: new Int8Array(this.board),
        color: targetColor,
        difficulty: 'master',
        forbiddenRules: this._isForbiddenActive(),
        forHint: true
      });

      this.hintLoading = false;
      this._updateHud();

      if (!res || this.gameOver || this.moves.length !== moveCountSnap) return;

      const coordText = `${COORD_LETTERS[res.c]}${BOARD_SIZE - res.r}`;
      const hintLabel = `妙手 · ${res.label || '占势'}`;
      this.renderer.setHint({ r: res.r, c: res.c, label: hintLabel });
      this.showToast(`支招建议：${coordText}（${res.label || '攻守要津'}）`);
    }

    _syncRendererState(hintMove, playThreatSound) {
      let forbiddenCells = [];
      if (!this.gameOver && this._isForbiddenActive() && this.currentTurn === BLACK) {
        if (this._canHumanInteract()) {
          forbiddenCells = getAllForbiddenCells(this.board);
        }
      }

      let threatWarnings = [];
      if (!this.gameOver && this.prefs.threatWarning && this._canHumanInteract()) {
        threatWarnings = scanThreatWarnings(this.board, this.currentTurn, this._isForbiddenActive());
        if (playThreatSound && threatWarnings.some((w) => w.level === 'urgent')) {
          this.sound.playThreatAlert();
          this.showToast('警报：对家已成四连杀势，请留意红色闪烁防守点！');
        }
      }

      this.renderer.syncState({
        board: this.board,
        moves: this.moves,
        lastMove: this.moves.length > 0 ? this.moves[this.moves.length - 1] : null,
        winCells: this.winCells,
        forbiddenCells,
        threatWarnings,
        hintMove
      });
    }

    /**
     * 记录胜负、段位积分与完整棋谱至本地与 NAS 服务端
     */
    _recordMatchAndSync(outcome) {
      if (outcome.winner === EMPTY) return null;

      const profileUpdates = [];
      let xpText = null;
      let rankedUpTo = null;
      let replayPayload = null;

      if (this.prefs.mode === 'puzzle' && this.activePuzzle) {
        const p = this._getProfileById(this.prefs.activeProfileId);
        if (p && outcome.winner === BLACK) {
          if (!Array.isArray(p.puzzlesSolved)) p.puzzlesSolved = [];
          const firstClear = !p.puzzlesSolved.includes(this.activePuzzle.id);
          const prevRank = getRankByXp(p.xp || 0).current;
          const xpGain = firstClear ? PUZZLE_FIRST_CLEAR_XP : 5;
          p.xp = (p.xp || 0) + xpGain;
          if (firstClear) p.puzzlesSolved.push(this.activePuzzle.id);
          const newRank = getRankByXp(p.xp).current;
          if (newRank.level > prevRank.level) rankedUpTo = newRank;

          xpText = firstClear ? `首破残局 +${xpGain} 段位积分` : `重温破阵 +${xpGain} 积分`;
          profileUpdates.push({ id: p.id, xpDelta: xpGain, puzzleId: this.activePuzzle.id });
        }
      } else if (this.prefs.mode === 'pve') {
        const p = this._getProfileById(this.prefs.activeProfileId);
        const humanWon = outcome.winner === this.humanColor;
        const diffLabel = DIFF_NAMES[this.prefs.difficulty] || '高手';
        if (p) {
          const prevRank = getRankByXp(p.xp || 0).current;
          const xpGain = humanWon ? (PVE_WIN_XP[this.prefs.difficulty] || 35) : 5;
          p.xp = (p.xp || 0) + xpGain;
          if (humanWon) p.pveWins = (p.pveWins || 0) + 1;
          else p.pveLosses = (p.pveLosses || 0) + 1;

          const newRank = getRankByXp(p.xp).current;
          if (newRank.level > prevRank.level) rankedUpTo = newRank;

          xpText = humanWon ? `击败${diffLabel}电脑 +${xpGain} 段位积分` : `潜心切磋 +${xpGain} 积分`;
          profileUpdates.push({
            id: p.id,
            xpDelta: xpGain,
            pveWin: humanWon,
            pveLoss: !humanWon
          });
        }

        const blackName = this.humanColor === BLACK ? (p ? p.name : '玩家') : `电脑(${diffLabel})`;
        const whiteName = this.humanColor === WHITE ? (p ? p.name : '玩家') : `电脑(${diffLabel})`;
        replayPayload = {
          modeLabel: `人机·${diffLabel}`,
          blackName,
          whiteName,
          blackStyle: this.prefs.blackStoneStyle,
          whiteStyle: this.prefs.whiteStoneStyle,
          boardTheme: this.prefs.boardTheme,
          winner: outcome.winner,
          winText: `${outcome.winner === BLACK ? blackName : whiteName} 获胜`,
          moves: this.moves.slice()
        };
      } else if (this.prefs.mode === 'pvp') {
        const bp = this._getProfileById(this.prefs.pvpBlackProfileId);
        const wp = this._getProfileById(this.prefs.pvpWhiteProfileId);
        const blackWon = outcome.winner === BLACK;

        if (bp && wp && bp.id !== wp.id) {
          const winnerProf = blackWon ? bp : wp;
          const loserProf = blackWon ? wp : bp;
          const prevRank = getRankByXp(winnerProf.xp || 0).current;
          winnerProf.xp = (winnerProf.xp || 0) + 20;
          winnerProf.pvpWins = (winnerProf.pvpWins || 0) + 1;
          loserProf.pvpLosses = (loserProf.pvpLosses || 0) + 1;
          const newRank = getRankByXp(winnerProf.xp).current;
          if (newRank.level > prevRank.level) rankedUpTo = newRank;

          xpText = `${winnerProf.name} +20 段位积分`;
          profileUpdates.push({ id: winnerProf.id, xpDelta: 20, pvpWin: true });
          profileUpdates.push({ id: loserProf.id, xpDelta: 5, pvpLoss: true });
        }

        const bName = bp ? bp.name : '先手';
        const wName = wp ? wp.name : '后手';
        replayPayload = {
          modeLabel: '家庭对战',
          blackName: bName,
          whiteName: wName,
          blackStyle: this.prefs.blackStoneStyle,
          whiteStyle: this.prefs.whiteStoneStyle,
          boardTheme: this.prefs.boardTheme,
          winner: outcome.winner,
          winText: `${blackWon ? bName : wName} 获胜`,
          moves: this.moves.slice()
        };
      }

      if (replayPayload && replayPayload.moves.length >= 3) {
        this.familyData.replays.unshift(Object.assign({ id: 'local_' + Date.now(), ts: Date.now() }, replayPayload));
        if (this.familyData.replays.length > 30) this.familyData.replays.length = 30;
      }

      this._saveLocalFamilyFallback();
      this._rebuildUniversalStonesGrid();
      this._syncStoneStyleVisuals();

      if (location.protocol !== 'file:' && (profileUpdates.length > 0 || replayPayload)) {
        fetch('../api/family/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameType: 'gomoku', profileUpdates, replay: replayPayload })
        }).then((r) => r.ok ? r.json() : null).then((d) => {
          if (d && d.familyData) {
            this.familyData = d.familyData;
            this._saveLocalFamilyFallback();
          }
        }).catch(() => {});
      }

      if (rankedUpTo) {
        const unlockMsg = rankedUpTo.unlockName ? ` · 解锁【${rankedUpTo.unlockName}】` : '';
        xpText = `${xpText} · 晋升【${rankedUpTo.title}·${rankedUpTo.subtitle}】${unlockMsg}！`;
      }
      return { xpText, rankedUpTo };
    }

    _presentPuzzleFailed(reasonText) {
      this.dom.resultWinnerStone.className = 'result-stone white custom-sprite';
      this.dom.resultWinnerStone.style.backgroundImage =
        `url('${window.BoardRenderer.getStonePreviewDataURL(this.prefs.whiteStoneStyle, 64)}')`;
      this.dom.resultSealStamp.textContent = '功亏一篑';
      this.dom.resultTitle.textContent = '闯关未成';
      this.dom.resultSubtitle.textContent = reasonText;
      this.dom.resultXpReward.classList.add('hidden');
      this.dom.btnResultRematch.textContent = '重挑战本关';
      this.dom.btnResultNextPuzzle.classList.add('hidden');
      this.sound.playGameOver(false);
      setTimeout(() => {
        if (this.gameOver && !this.inReplay) this.dom.modalResult.classList.remove('hidden');
      }, 450);
    }

    _presentGameOver(outcome, xpRewardInfo) {
      const totalSteps = this.moves.length;
      let celebratory = true;
      const isPuzzle = this.prefs.mode === 'puzzle';

      this.dom.btnResultRematch.textContent = isPuzzle ? '重玩本关' : '再来一局';
      this.dom.btnResultNextPuzzle.classList.toggle(
        'hidden',
        !(isPuzzle && outcome.winner === BLACK && this.prefs.currentPuzzleIdx < PUZZLES.length - 1)
      );

      if (xpRewardInfo && xpRewardInfo.xpText) {
        this.dom.resultXpReward.textContent = xpRewardInfo.xpText;
        this.dom.resultXpReward.classList.remove('hidden');
      } else {
        this.dom.resultXpReward.classList.add('hidden');
      }

      if (outcome.winner === EMPTY) {
        this.dom.resultWinnerStone.className = 'result-stone draw';
        this.dom.resultWinnerStone.style.backgroundImage = '';
        this.dom.resultSealStamp.textContent = '平分秋色';
        this.dom.resultTitle.textContent = '满盘和局';
        this.dom.resultSubtitle.textContent = `鏖战 ${totalSteps} 手，棋逢对手，不分伯仲`;
      } else {
        const isBlackWin = outcome.winner === BLACK;
        this.dom.resultWinnerStone.className = `result-stone ${isBlackWin ? 'black' : 'white'} custom-sprite`;
        const winStyleId = isBlackWin ? this.prefs.blackStoneStyle : this.prefs.whiteStoneStyle;
        const winStyleCfg = this.renderer.getStyleForColor(outcome.winner);
        this.dom.resultWinnerStone.style.backgroundImage =
          `url('${window.BoardRenderer.getStonePreviewDataURL(winStyleId, 64)}')`;

        if (isPuzzle && this.activePuzzle) {
          celebratory = isBlackWin;
          this.dom.resultSealStamp.textContent = isBlackWin ? '破阵成功' : '功亏一篑';
          this.dom.resultTitle.textContent = isBlackWin ? `第 ${this.activePuzzle.index} 关已破` : '被白棋反杀';
          this.dom.resultSubtitle.textContent = isBlackWin
            ? `仅用 ${this.puzzlePlayerMoves} 手妙解「${this.activePuzzle.title}」`
            : '白棋抢先连五，请调整进攻次序再试';
        } else if (this.prefs.mode === 'pve') {
          const humanWon = outcome.winner === this.humanColor;
          celebratory = humanWon;
          this.dom.resultSealStamp.textContent = humanWon ? '棋高一着' : '胜败兵家';
          this.dom.resultTitle.textContent = humanWon ? '恭喜胜出' : '电脑获胜';
          this.dom.resultSubtitle.textContent = outcome.forbidden
            ? `第 ${totalSteps} 手先手触犯【${outcome.forbidden}】`
            : `第 ${totalSteps} 手（${winStyleCfg.name}）五子连珠定乾坤`;
        } else if (this.prefs.mode === 'online' && this.onlineRoom) {
          const winSeat = isBlackWin ? this.onlineRoom.seats.black : this.onlineRoom.seats.white;
          const winName = winSeat ? winSeat.name : (isBlackWin ? '先手' : '后手');
          this.dom.resultSealStamp.textContent = '联机妙局';
          this.dom.resultTitle.textContent = `${winName} 胜出`;
          this.dom.resultSubtitle.textContent = `第 ${totalSteps} 手（${winStyleCfg.name}）五子连珠`;
        } else {
          const bp = this._getProfileById(this.prefs.pvpBlackProfileId);
          const wp = this._getProfileById(this.prefs.pvpWhiteProfileId);
          const winName = isBlackWin ? (bp ? bp.name : '先手') : (wp ? wp.name : '后手');
          this.dom.resultSealStamp.textContent = '妙手连珠';
          this.dom.resultTitle.textContent = `${winName} 胜出`;
          this.dom.resultSubtitle.textContent = outcome.forbidden
            ? `第 ${totalSteps} 手先手触犯【${outcome.forbidden}】`
            : `第 ${totalSteps} 手（${winStyleCfg.name}）五子连珠定乾坤`;
        }
      }

      if (xpRewardInfo && xpRewardInfo.rankedUpTo) {
        this.sound.playRankUp();
      } else {
        this.sound.playGameOver(celebratory);
      }

      setTimeout(() => {
        if (this.gameOver && !this.inReplay) {
          this.dom.modalResult.classList.remove('hidden');
        }
      }, 720);
    }

    // ===================== 终局与历史棋谱复盘赏析 =====================
    _enterReplayMode(movesList, winCells, baseStones) {
      this.inReplay = true;
      this.replayArchiveMoves = (movesList || this.moves).slice();
      this.replayArchiveWinCells = winCells ? winCells.slice() : null;

      // 若是残局复盘，保留初始残局底子
      if (baseStones !== undefined) {
        this.replayBasePuzzle = null;
      } else if (this.prefs.mode === 'puzzle' && this.activePuzzle) {
        this.replayBasePuzzle = this.activePuzzle;
      } else {
        this.replayBasePuzzle = null;
      }

      this.replayCursor = this.replayArchiveMoves.length;

      this.dom.liveControls.classList.add('hidden');
      this.dom.replayControls.classList.remove('hidden');

      this.renderer.setOptions({ showMoveNumbers: true });
      this._stepReplayTo(this.replayCursor, false);
    }

    _exitReplayMode() {
      this.inReplay = false;
      this.dom.replayControls.classList.add('hidden');
      this.dom.liveControls.classList.remove('hidden');
      this.renderer.setOptions({ showMoveNumbers: this.prefs.showMoveNumbers });

      if (this.savedStylesBeforeReplay) {
        this.renderer.setBoardTheme(this.savedStylesBeforeReplay.boardTheme);
        this.renderer.setStoneStyles(
          this.savedStylesBeforeReplay.blackStoneStyle,
          this.savedStylesBeforeReplay.whiteStoneStyle
        );
        this.savedStylesBeforeReplay = null;
      }
    }

    _stepReplayTo(step, playClack = false) {
      const max = this.replayArchiveMoves.length;
      const target = Math.max(0, Math.min(max, step));
      this.replayCursor = target;

      this.board.fill(EMPTY);
      if (this.replayBasePuzzle) {
        for (const [r, c] of this.replayBasePuzzle.black) this.board[idx(r, c)] = BLACK;
        for (const [r, c] of this.replayBasePuzzle.white) this.board[idx(r, c)] = WHITE;
      }

      const subMoves = this.replayArchiveMoves.slice(0, target);
      for (const mv of subMoves) {
        this.board[idx(mv.r, mv.c)] = mv.color;
      }

      const lastMv = subMoves.length > 0 ? subMoves[subMoves.length - 1] : null;
      if (playClack && lastMv) {
        const st = this.renderer.getStyleForColor(lastMv.color);
        this.sound.playStoneClack(lastMv.color, st.isCrystal);
        this.renderer.triggerStoneDrop(lastMv.r, lastMv.c, lastMv.color);
      }

      this.renderer.syncState({
        board: this.board,
        moves: subMoves,
        lastMove: lastMv,
        winCells: target === max ? this.replayArchiveWinCells : null,
        forbiddenCells: [],
        threatWarnings: [],
        hintMove: null
      });

      this.dom.replayStepLabel.textContent = `${target} / ${max}`;
      this.dom.btnReplayFirst.disabled = target === 0;
      this.dom.btnReplayPrev.disabled = target === 0;
      this.dom.btnReplayNext.disabled = target === max;
      this.dom.btnReplayLast.disabled = target === max;
      this.dom.moveCountBadge.textContent = `复盘 ${target}/${max}`;
    }

    // ===================== HUD 状态更新 =====================
    _updateHud() {
      const mode = this.prefs.mode;
      const ruleTag = this._isForbiddenActive() ? ' · 先手禁手' : '';
      const activeProf = this._getProfileById(this.prefs.activeProfileId);
      const activeRank = getRankByXp(activeProf ? activeProf.xp : 0).current;

      this.dom.topClock.classList.toggle('hidden', mode === 'puzzle');

      if (mode === 'puzzle' && this.activePuzzle) {
        const pz = this.activePuzzle;
        this.dom.modeSummaryText.textContent = `残局闯关 · 第 ${pz.index}/20 关（${pz.tier}）`;

        this._applyBadgeStoneSprite(this.dom.topStoneBadge, WHITE);
        this._applyBadgeStoneSprite(this.dom.bottomStoneBadge, BLACK);

        this.dom.topPlayerName.textContent = `第 ${pz.index} 关 · ${pz.title}`;
        this.dom.topScoreBadge.textContent = `限 ${pz.maxMoves} 手`;
        this.dom.topStatusText.textContent = pz.goal;

        this.dom.bottomPlayerName.textContent = activeProf ? activeProf.name : '闯关棋手';
        this.dom.bottomRankBadge.textContent = activeRank.title;
        this.dom.bottomRankBadge.classList.remove('hidden');
        const solvedCnt = activeProf && Array.isArray(activeProf.puzzlesSolved) ? activeProf.puzzlesSolved.length : 0;
        this.dom.bottomScoreBadge.textContent = `已破 ${solvedCnt} 关`;

        const leftMoves = Math.max(0, pz.maxMoves - this.puzzlePlayerMoves);
        this.dom.bottomStatusText.textContent = this.gameOver
          ? (this.winner === BLACK ? '破阵成功！' : '闯关未成')
          : (this.currentTurn === BLACK ? `请落子破阵（剩余 ${leftMoves} 手）` : '守方应对中...');

        this.dom.cardTopPlayer.classList.toggle('active-turn', !this.gameOver && this.currentTurn === WHITE);
        this.dom.cardBottomPlayer.classList.toggle('active-turn', !this.gameOver && this.currentTurn === BLACK);

        this.dom.btnPuzzlePrev.disabled = this.prefs.currentPuzzleIdx <= 0;
        this.dom.btnPuzzleNext.disabled = this.prefs.currentPuzzleIdx >= PUZZLES.length - 1;
      } else if (mode === 'online' && this.onlineRoom) {
        const rm = this.onlineRoom;
        const roleMap = { black: '执先', white: '执后', spectator: '旁观' };
        this.dom.modeSummaryText.textContent = `局域网房间 #${rm.code} · ${roleMap[rm.yourRole] || '联机'}${ruleTag}`;

        const myColor = rm.yourRole === 'white' ? WHITE : BLACK;
        const oppColor = myColor === BLACK ? WHITE : BLACK;
        const mySeat = myColor === BLACK ? rm.seats.black : rm.seats.white;
        const oppSeat = oppColor === BLACK ? rm.seats.black : rm.seats.white;

        this._applyBadgeStoneSprite(this.dom.topStoneBadge, oppColor);
        this._applyBadgeStoneSprite(this.dom.bottomStoneBadge, myColor);

        this.dom.topPlayerName.textContent = oppSeat ? oppSeat.name : '等待家人加入...';
        this.dom.topScoreBadge.textContent = oppSeat ? (oppSeat.online ? '在线' : '暂离') : `房号 ${rm.code}`;
        this.dom.topStatusText.textContent = !oppSeat
          ? '另一台设备打开本网页即可一键入席'
          : (this.currentTurn === oppColor && !this.gameOver ? '对方思考中...' : '静候落子');

        this.dom.bottomPlayerName.textContent = mySeat ? mySeat.name : '旁观席';
        this.dom.bottomRankBadge.textContent = rm.yourRole === 'spectator' ? '观棋' : activeRank.title;
        this.dom.bottomRankBadge.classList.remove('hidden');
        this.dom.bottomScoreBadge.textContent = rm.spectatorCount > 0 ? `${rm.spectatorCount}人旁观` : '局域网';
        this.dom.bottomStatusText.textContent = this.gameOver
          ? '对局已结束'
          : (this.currentTurn === myColor ? '轮到您落子' : '等待对方落子');

        this.dom.cardTopPlayer.classList.toggle('active-turn', !this.gameOver && this.currentTurn === oppColor);
        this.dom.cardBottomPlayer.classList.toggle('active-turn', !this.gameOver && this.currentTurn === myColor);
      } else if (mode === 'pve') {
        const diffLabel = DIFF_NAMES[this.prefs.difficulty] || '炉火纯青';
        this.dom.modeSummaryText.textContent = `人机博弈 · ${diffLabel}${ruleTag}`;

        const topColor = this.aiColor;
        const botColor = this.humanColor;

        this._applyBadgeStoneSprite(this.dom.topStoneBadge, topColor);
        this._applyBadgeStoneSprite(this.dom.bottomStoneBadge, botColor);

        this.dom.topPlayerName.textContent = `电脑 · ${diffLabel}`;
        this.dom.topScoreBadge.textContent = `${activeProf ? (activeProf.pveLosses || 0) : 0} 胜`;

        this.dom.bottomPlayerName.textContent = activeProf ? activeProf.name : '玩家';
        this.dom.bottomRankBadge.textContent = activeRank.title;
        this.dom.bottomRankBadge.classList.remove('hidden');
        this.dom.bottomScoreBadge.textContent = `${activeProf ? (activeProf.pveWins || 0) : 0} 胜`;

        if (this.gameOver) {
          const humanWon = this.winner === botColor;
          this.dom.topStatusText.textContent = this.winner === EMPTY ? '平局收官' : (humanWon ? '甘拜下风' : '连珠胜出');
          this.dom.bottomStatusText.textContent = this.winner === EMPTY ? '平局收官' : (humanWon ? '妙手获胜' : '惜败一局');
          this.dom.cardTopPlayer.classList.remove('active-turn');
          this.dom.cardBottomPlayer.classList.remove('active-turn');
        } else {
          const isAiTurn = this.currentTurn === topColor;
          this.dom.cardTopPlayer.classList.toggle('active-turn', isAiTurn);
          this.dom.cardBottomPlayer.classList.toggle('active-turn', !isAiTurn);
          this.dom.topStatusText.textContent = isAiTurn ? '凝神思索中...' : '静候落子';
          this.dom.bottomStatusText.textContent = !isAiTurn ? '轮到您落子' : '等待电脑应手';
        }
      } else {
        // 同屏双人
        const viewLabel = this.prefs.faceToFace ? '茶案对坐' : '同屏对战';
        this.dom.modeSummaryText.textContent = `${viewLabel}${ruleTag}`;

        this._applyBadgeStoneSprite(this.dom.topStoneBadge, WHITE);
        this._applyBadgeStoneSprite(this.dom.bottomStoneBadge, BLACK);

        const bp = this._getProfileById(this.prefs.pvpBlackProfileId);
        const wp = this._getProfileById(this.prefs.pvpWhiteProfileId);
        const bRank = getRankByXp(bp ? bp.xp : 0).current;

        this.dom.topPlayerName.textContent = wp ? wp.name : '后手棋手';
        this.dom.topScoreBadge.textContent = `${wp ? (wp.pvpWins || 0) : 0} 胜`;

        this.dom.bottomPlayerName.textContent = bp ? bp.name : '先手棋手';
        this.dom.bottomRankBadge.textContent = bRank.title;
        this.dom.bottomRankBadge.classList.remove('hidden');
        this.dom.bottomScoreBadge.textContent = `${bp ? (bp.pvpWins || 0) : 0} 胜`;

        if (this.gameOver) {
          this.dom.topStatusText.textContent = this.winner === WHITE ? '五子连珠获胜' : '对局结束';
          this.dom.bottomStatusText.textContent = this.winner === BLACK ? '五子连珠获胜' : '对局结束';
          this.dom.cardTopPlayer.classList.remove('active-turn');
          this.dom.cardBottomPlayer.classList.remove('active-turn');
        } else {
          const isWhiteTurn = this.currentTurn === WHITE;
          this.dom.cardTopPlayer.classList.toggle('active-turn', isWhiteTurn);
          this.dom.cardBottomPlayer.classList.toggle('active-turn', !isWhiteTurn);
          this.dom.topStatusText.textContent = isWhiteTurn ? `请 ${wp ? wp.name : '后手'} 落子` : '静候对家';
          this.dom.bottomStatusText.textContent = !isWhiteTurn ? `请 ${bp ? bp.name : '先手'} 落子` : '静候对家';
        }
      }

      this.dom.moveCountBadge.textContent = `第 ${this.moves.length} 手`;
      this._renderClocks();

      let canUndo = false;
      if (!this.gameOver && !this.inReplay) {
        if (mode === 'pve' || mode === 'puzzle') {
          canUndo = this.aiThinking ? this.moves.length >= 1 : this.moves.length >= 2;
        } else if (mode === 'online') {
          canUndo = Boolean(this.onlineRoom && this.onlineRoom.yourRole !== 'spectator' && this.moves.length >= 1);
        } else {
          canUndo = this.moves.length >= 1;
        }
      }
      this.dom.btnUndo.disabled = !canUndo;
      this.dom.btnTopUndo.disabled = !canUndo;
      this.dom.btnHint.disabled = !this._canHumanInteract() || this.hintLoading || mode === 'online';
    }

    _startClockTicker() {
      this.clockTimer = setInterval(() => {
        if (this.gameOver || this.inReplay || this.moves.length === 0) return;
        this.clocks[this.currentTurn]++;
        this._renderClocks();
      }, 1000);
    }

    _renderClocks() {
      const topColor = (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') ? this.aiColor : WHITE;
      const botColor = (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') ? this.humanColor : BLACK;
      this.dom.topClock.textContent = this._formatTime(this.clocks[topColor] || 0);
      this.dom.bottomClock.textContent = this._formatTime(this.clocks[botColor] || 0);
    }

    _formatTime(sec) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    _formatDateShort(ts) {
      if (!ts) return '';
      const d = new Date(ts);
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const da = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${mo}-${da} ${hh}:${mm}`;
    }

    _escapeHtml(str) {
      return String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[ch]));
    }

    showToast(msg) {
      const el = this.dom.toastBanner;
      el.textContent = msg;
      el.classList.add('visible');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        el.classList.remove('visible');
      }, 2500);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.gomokuApp = new GomokuApp();
  });
})();

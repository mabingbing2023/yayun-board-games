/**
 * 雅韵跳棋 - 主控引擎
 * 支持 2/3/4/6 人本地自由设席、标准短跳与中式长跳、智能 AI、8 款琉璃弹珠与局域网跨设备实时联机
 */
(function () {
  'use strict';

  const {
    PLAYERS, getPresetActiveSeats, createInitialState,
    getValidMoves, countInTarget, applyMove, chooseBestAIMove
  } = window.CheckersRules;

  const PREFS_KEY = 'yayun_checkers_prefs_v1';
  const TOKEN_KEY = 'yayun_checkers_token_v1';
  const LOCAL_FAMILY_KEY = 'yayun_gomoku_family_fallback_v2';

  class CheckersApp {
    constructor() {
      this.prefs = {
        longJump: false, // false: 标准短跳, true: 中式长跳
        speed: 'normal',
        sfxEnabled: true,
        bgmEnabled: false,
        onlineProfileId: '',
        onlinePreset: '2p',
        marbleStyles: ['cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye'],
        seats: [
          { type: 'human', profileId: 'p_host' },
          { type: 'off', profileId: '' },
          { type: 'off', profileId: '' },
          { type: 'ai', profileId: '' },
          { type: 'off', profileId: '' },
          { type: 'off', profileId: '' }
        ]
      };
      this._loadPrefs();

      this.onlineToken = this._loadOrCreateToken();
      this.mode = 'local'; // 'local' | 'online'
      this.setupMode = 'local';
      this.onlineRoom = null;
      this.eventSource = null;
      this.onlineQueue = Promise.resolve();
      this.lastHandledMoveSeq = 0;
      this.lastHandledAction = '';
      this.lastRecordedVictorySeq = 0;

      this.familyData = this._loadLocalFamilyFallback();
      this.state = null;
      this.history = []; // 本地悔棋快照
      this.selectedKey = null;
      this.validMoves = {};
      this.busy = false;
      this.toastTimer = null;
      this.aiTimer = null;

      this.canvas = document.getElementById('checkersCanvas');
      this.renderer = new window.CheckersBoardRenderer(this.canvas);
      this.sound = new window.CheckersSoundEngine();

      this._cacheDom();
      this._bindEvents();
      this._observeResize();

      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('../sw.js').catch(() => {});
      }

      this._bootstrap();
    }

    _loadOrCreateToken() {
      try {
        let tk = localStorage.getItem(TOKEN_KEY);
        if (!tk) {
          tk = 'tk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
          localStorage.setItem(TOKEN_KEY, tk);
        }
        return tk;
      } catch (_) {
        return 'tk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      }
    }

    _loadPrefs() {
      try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.prefs = Object.assign({}, this.prefs, parsed);
          if (!Array.isArray(this.prefs.marbleStyles) || this.prefs.marbleStyles.length !== 6) {
            this.prefs.marbleStyles = ['cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye', 'cat_eye'];
          }
          if (!Array.isArray(this.prefs.seats) || this.prefs.seats.length !== 6) {
            this.prefs.seats = [
              { type: 'human', profileId: 'p_host' },
              { type: 'off', profileId: '' },
              { type: 'off', profileId: '' },
              { type: 'ai', profileId: '' },
              { type: 'off', profileId: '' },
              { type: 'off', profileId: '' }
            ];
          }
        }
      } catch (_) {}
    }

    _savePrefs() {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch (_) {}
    }

    _loadLocalFamilyFallback() {
      try {
        const raw = localStorage.getItem(LOCAL_FAMILY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) return parsed;
        }
      } catch (_) {}
      return {
        profiles: [
          { id: 'p_host', name: '雅弈主人', xp: 0, checkersWins: 0, checkersGames: 0 },
          { id: 'p_family', name: '家人棋友', xp: 0, checkersWins: 0, checkersGames: 0 }
        ],
        replays: []
      };
    }

    async _syncFamilyFromServer() {
      if (location.protocol === 'file:') return;
      try {
        const res = await fetch('../api/family', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.profiles) && data.profiles.length > 0) {
            this.familyData = data;
            try { localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(data)); } catch (_) {}
          }
        }
      } catch (_) {}
    }

    _getProfile(id) {
      return (this.familyData.profiles || []).find((p) => p.id === id) || null;
    }

    async _bootstrap() {
      await this._syncFamilyFromServer();
      this.piecePickerTarget = 'all';
      this.renderer.setMarbleStyles(this.prefs.marbleStyles);
      this.sound.setSfxEnabled(this.prefs.sfxEnabled);
      this.sound.setBgmEnabled(this.prefs.bgmEnabled);
      this.dom.btnToggleSfx.classList.toggle('active', this.prefs.sfxEnabled);
      this.dom.btnToggleBgm.classList.toggle('active', this.prefs.bgmEnabled);

      const urlRoom = new URLSearchParams(location.search).get('room');
      if (urlRoom && /^\d{4}$/.test(urlRoom.trim()) && location.protocol !== 'file:') {
        const joined = await this._joinOnlineRoom(urlRoom.trim(), true);
        if (joined) return;
      }
      this.startNewGame();
    }

    _cacheDom() {
      const id = (s) => document.getElementById(s);
      this.dom = {
        boardStage: document.querySelector('.board-stage'),
        modeSummaryText: id('modeSummaryText'),
        toastBanner: id('toastBanner'),
        onlineRoomBar: id('onlineRoomBar'),
        onlineRoomBadge: id('onlineRoomBadge'),
        onlineRoleText: id('onlineRoleText'),
        btnCopyRoomCode: id('btnCopyRoomCode'),
        btnHostStartHuman: id('btnHostStartHuman'),
        btnHostStartAi: id('btnHostStartAi'),
        btnLeaveRoom: id('btnLeaveRoom'),
        playersHudGrid: id('playersHudGrid'),
        turnColorDot: id('turnColorDot'),
        turnPlayerLabel: id('turnPlayerLabel'),
        turnStepCount: id('turnStepCount'),
        turnPromptText: id('turnPromptText'),
        btnUndo: id('btnUndo'),
        btnOpenSetup: id('btnOpenSetup'),
        btnQuickRestart: id('btnQuickRestart'),
        btnOpenPieces: id('btnOpenPieces'),
        btnRules: id('btnRules'),
        btnToggleSfx: id('btnToggleSfx'),
        btnToggleBgm: id('btnToggleBgm'),

        modalPieces: id('modalPieces'),
        btnClosePieces: id('btnClosePieces'),
        btnDonePieces: id('btnDonePieces'),
        marblePresetsGrid: id('marblePresetsGrid'),
        segPieceTarget: id('segPieceTarget'),
        marbleStyleGrid: id('marbleStyleGrid'),

        modalSetup: id('modalSetup'),
        btnCloseSetup: id('btnCloseSetup'),
        segGameMode: id('segGameMode'),
        localSetupWrap: id('localSetupWrap'),
        onlineSetupWrap: id('onlineSetupWrap'),
        selOnlineProfile: id('selOnlineProfile'),
        segOnlinePreset: id('segOnlinePreset'),
        btnRefreshRooms: id('btnRefreshRooms'),
        activeRoomsList: id('activeRoomsList'),
        inpRoomCode: id('inpRoomCode'),
        btnJoinRoom: id('btnJoinRoom'),
        segPresetMode: id('segPresetMode'),
        seatConfigList: id('seatConfigList'),
        segJumpRule: id('segJumpRule'),
        segSpeed: id('segSpeed'),
        btnStartMatch: id('btnStartMatch'),

        modalRules: id('modalRules'),
        btnCloseRules: id('btnCloseRules'),
        btnDoneRules: id('btnDoneRules'),

        modalResult: id('modalResult'),
        resultTitle: id('resultTitle'),
        resultSubtitle: id('resultSubtitle'),
        resultXpReward: id('resultXpReward'),
        btnResultRematch: id('btnResultRematch'),
        btnResultSetup: id('btnResultSetup')
      };
    }

    _observeResize() {
      const update = () => {
        const rect = this.dom.boardStage.getBoundingClientRect();
        if (rect.width > 120 && rect.height > 120) {
          this.renderer.resize(rect.width - 8, rect.height - 8);
        }
      };
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(update).observe(this.dom.boardStage);
      }
      window.addEventListener('resize', update);
      window.addEventListener('orientationchange', () => setTimeout(update, 120));
      update();
    }

    _bindEvents() {
      this.canvas.addEventListener('pointerdown', (e) => this._onCanvasTap(e));

      this.dom.btnUndo.addEventListener('click', () => {
        this.sound.playUiTap();
        this._undoLocalMove();
      });
      this.dom.btnOpenSetup.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openSetupModal();
      });
      this.dom.btnQuickRestart.addEventListener('click', () => {
        this.sound.playUiTap();
        if (this.mode === 'online') this._requestOnlineRematch();
        else this.startNewGame();
      });
      this.dom.btnOpenPieces.addEventListener('click', () => {
        this.sound.playUiTap();
        const defTarget = (this.mode === 'online' && this.onlineRoom && this.onlineRoom.yourSeat >= 0)
          ? String(this.onlineRoom.yourSeat)
          : 'all';
        this._openPiecesModal(defTarget);
      });
      this._bindSeg(this.dom.segPieceTarget, (v) => {
        this.piecePickerTarget = v;
        this._renderPiecesModal();
      });
      const closePieces = () => this.dom.modalPieces.classList.add('hidden');
      this.dom.btnClosePieces.addEventListener('click', closePieces);
      this.dom.btnDonePieces.addEventListener('click', closePieces);

      this.dom.btnRules.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalRules.classList.remove('hidden');
      });
      const closeRules = () => this.dom.modalRules.classList.add('hidden');
      this.dom.btnCloseRules.addEventListener('click', closeRules);
      this.dom.btnDoneRules.addEventListener('click', closeRules);

      this.dom.btnToggleSfx.addEventListener('click', () => {
        this.prefs.sfxEnabled = !this.prefs.sfxEnabled;
        this.sound.setSfxEnabled(this.prefs.sfxEnabled);
        this.dom.btnToggleSfx.classList.toggle('active', this.prefs.sfxEnabled);
        this._savePrefs();
      });
      this.dom.btnToggleBgm.addEventListener('click', () => {
        this.prefs.bgmEnabled = !this.prefs.bgmEnabled;
        this.sound.setBgmEnabled(this.prefs.bgmEnabled);
        this.dom.btnToggleBgm.classList.toggle('active', this.prefs.bgmEnabled);
        this._savePrefs();
      });

      // 联机房间条按钮
      this.dom.btnCopyRoomCode.addEventListener('click', () => {
        if (!this.onlineRoom) return;
        const code = this.onlineRoom.code;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code)
            .then(() => this.showToast(`已复制房号 ${code}，发给家人即可入席`))
            .catch(() => this.showToast(`房间号：${code}`));
        } else {
          this.showToast(`房间号：${code}`);
        }
      });
      this.dom.btnHostStartHuman.addEventListener('click', () => {
        this.sound.playUiTap();
        this._sendOnlineAction({ action: 'start', fillAi: false });
      });
      this.dom.btnHostStartAi.addEventListener('click', () => {
        this.sound.playUiTap();
        this._sendOnlineAction({ action: 'start', fillAi: true });
      });
      this.dom.btnLeaveRoom.addEventListener('click', () => {
        this.sound.playUiTap();
        this._leaveOnlineRoom(true);
        this.showToast('已退出联机房间，回到本地对局');
      });

      // 设席弹窗
      this._bindSeg(this.dom.segGameMode, (v) => this._switchSetupMode(v));
      this._bindSeg(this.dom.segPresetMode, (v) => this._applyPresetSeats(v));
      this._bindSeg(this.dom.segOnlinePreset);
      this._bindSeg(this.dom.segJumpRule);
      this._bindSeg(this.dom.segSpeed);

      this.dom.btnRefreshRooms.addEventListener('click', () => {
        this.sound.playUiTap();
        this._refreshOnlineRooms();
      });
      this.dom.btnJoinRoom.addEventListener('click', () => {
        this.sound.playUiTap();
        const code = (this.dom.inpRoomCode.value || '').trim();
        if (!/^\d{4}$/.test(code)) return this.showToast('请输入 4 位数字房间号');
        this._joinOnlineRoom(code, false);
      });
      this.dom.inpRoomCode.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.dom.btnJoinRoom.click();
      });

      this.dom.btnCloseSetup.addEventListener('click', () => this.dom.modalSetup.classList.add('hidden'));
      this.dom.btnStartMatch.addEventListener('click', () => {
        this.prefs.longJump = this._getSeg(this.dom.segJumpRule) === 'long';
        this.prefs.speed = this._getSeg(this.dom.segSpeed) || 'normal';

        if (this.setupMode === 'online') {
          this.prefs.onlineProfileId = this.dom.selOnlineProfile.value || '';
          this.prefs.onlinePreset = this._getSeg(this.dom.segOnlinePreset) || '2p';
          this._savePrefs();
          this._createOnlineRoom();
          return;
        }

        const activeCount = this.draftSeats.filter((s) => s.type !== 'off').length;
        if (activeCount < 2) return this.showToast('请至少开启 2 个阵营');
        this.prefs.seats = this.draftSeats.map((s) => Object.assign({}, s));
        this._savePrefs();
        this.dom.modalSetup.classList.add('hidden');
        if (this.mode === 'online') this._leaveOnlineRoom(false);
        this.startNewGame();
      });

      this.dom.btnResultRematch.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        if (this.mode === 'online') this._requestOnlineRematch();
        else this.startNewGame();
      });
      this.dom.btnResultSetup.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        this._openSetupModal();
      });

      [this.dom.modalSetup, this.dom.modalRules, this.dom.modalPieces, this.dom.modalResult].forEach((m) => {
        m.addEventListener('click', (e) => {
          if (e.target === m) m.classList.add('hidden');
        });
      });
    }

    _bindSeg(el, cb) {
      if (!el) return;
      el.querySelectorAll('.seg-option').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          el.querySelectorAll('.seg-option').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (cb) cb(btn.dataset.value);
        });
      });
    }

    _setSeg(el, val) {
      if (!el) return;
      el.querySelectorAll('.seg-option').forEach((b) => b.classList.toggle('active', b.dataset.value === String(val)));
    }

    _getSeg(el) {
      const a = el ? el.querySelector('.seg-option.active') : null;
      return a ? a.dataset.value : '';
    }

    _getCurrentMarbleStyles() {
      if (this.mode === 'online' && this.onlineRoom) {
        return this.onlineRoom.seats.map((s) => s.marbleStyle || 'cat_eye');
      }
      return this.prefs.marbleStyles;
    }

    _openPiecesModal(target) {
      this.piecePickerTarget = target || 'all';
      this._setSeg(this.dom.segPieceTarget, this.piecePickerTarget);
      this._renderPiecesModal();
      this.dom.modalPieces.classList.remove('hidden');
    }

    _renderPiecesModal() {
      const R = window.CheckersBoardRenderer;
      const target = this.piecePickerTarget || 'all';
      const previewPid = target === 'all' ? 0 : Number(target);
      const curStyles = this._getCurrentMarbleStyles();

      this.dom.marblePresetsGrid.innerHTML = '';
      R.MARBLE_PRESETS.forEach((ps) => {
        const active = ps.styles.every((s, idx) => curStyles[idx] === s);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `preset-chip-btn${active ? ' active' : ''}`;
        btn.textContent = ps.name;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          this.prefs.marbleStyles = ps.styles.slice();
          this._savePrefs();
          if (this.mode === 'online' && this.onlineRoom && this.onlineRoom.yourSeat >= 0) {
            const mySeat = this.onlineRoom.yourSeat;
            this._sendOnlineAction({ action: 'style', marbleStyle: ps.styles[mySeat] });
            this.showToast(`已将己方弹珠换为「${ps.name}」风格`);
          } else {
            this.renderer.setMarbleStyles(this.prefs.marbleStyles);
            this._renderPiecesModal();
            this._updateHud();
            this.showToast(`已切换「${ps.name}」弹珠套装`);
          }
        });
        this.dom.marblePresetsGrid.appendChild(btn);
      });

      this.dom.marbleStyleGrid.innerHTML = '';
      R.MARBLE_STYLE_ORDER.forEach((id) => {
        const st = R.MARBLE_STYLES[id];
        const isActive = target === 'all'
          ? curStyles.every((s) => s === id)
          : curStyles[previewPid] === id;
        const imgUrl = R.getMarblePreviewDataURL(id, previewPid, 44);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `piece-style-btn${isActive ? ' active' : ''}`;
        btn.innerHTML = `<span class="piece-style-tag">${st.tag}</span><img src="${imgUrl}" alt="${st.name}" /><span>${st.name}</span>`;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          if (this.mode === 'online' && this.onlineRoom && this.onlineRoom.yourSeat >= 0) {
            const mySeat = this.onlineRoom.yourSeat;
            this.prefs.marbleStyles[mySeat] = id;
            this._savePrefs();
            this._sendOnlineAction({ action: 'style', marbleStyle: id });
          } else {
            if (target === 'all') {
              this.prefs.marbleStyles = [id, id, id, id, id, id];
            } else {
              this.prefs.marbleStyles[previewPid] = id;
            }
            this.renderer.setMarbleStyles(this.prefs.marbleStyles);
            this._savePrefs();
            this._renderPiecesModal();
            this._updateHud();
          }
        });
        this.dom.marbleStyleGrid.appendChild(btn);
      });
    }

    _openSetupModal() {
      this.draftSeats = this.prefs.seats.map((s) => Object.assign({}, s));
      this._setSeg(this.dom.segJumpRule, this.prefs.longJump ? 'long' : 'standard');
      this._setSeg(this.dom.segSpeed, this.prefs.speed);
      this._setSeg(this.dom.segOnlinePreset, this.prefs.onlinePreset || '2p');
      this._renderSeatConfigList();
      this._renderOnlineProfileSelect();

      const initialMode = this.mode === 'online' ? 'online' : 'local';
      this._setSeg(this.dom.segGameMode, initialMode);
      this._switchSetupMode(initialMode);
      this.dom.modalSetup.classList.remove('hidden');
    }

    _switchSetupMode(mode) {
      this.setupMode = mode === 'online' ? 'online' : 'local';
      const isOnline = this.setupMode === 'online';
      this.dom.localSetupWrap.classList.toggle('hidden', isOnline);
      this.dom.onlineSetupWrap.classList.toggle('hidden', !isOnline);
      this.dom.btnStartMatch.textContent = isOnline ? '创建联机房间' : '开局跳棋';
      if (isOnline) this._refreshOnlineRooms();
    }

    _applyPresetSeats(preset) {
      const profiles = this.familyData.profiles || [];
      const p0 = profiles[0] ? profiles[0].id : '';
      const p1 = profiles[1] ? profiles[1].id : p0;
      const active = new Set(getPresetActiveSeats(preset));
      this.draftSeats = PLAYERS.map((_, idx) => {
        if (!active.has(idx)) return { type: 'off', profileId: '' };
        if (idx === 0) return { type: 'human', profileId: p0 };
        if (preset === '4p' && idx === 3) return { type: 'human', profileId: p1 };
        return { type: 'ai', profileId: '' };
      });
      this._renderSeatConfigList();
    }

    _renderSeatConfigList() {
      const profiles = this.familyData.profiles || [];
      this.dom.seatConfigList.innerHTML = '';
      PLAYERS.forEach((pl, i) => {
        const cfg = this.draftSeats[i];
        const row = document.createElement('div');
        row.className = 'seat-cfg-row';
        const profileOpts = `<option value="">默认阵营名</option>` +
          profiles.map((p) => `<option value="${p.id}"${cfg.profileId === p.id ? ' selected' : ''}>${this._esc(p.name)}</option>`).join('');

        row.innerHTML = `
          <div class="seat-cfg-color"><span class="color-dot" style="background:${pl.color};"></span>${pl.name}</div>
          <select class="wood-select seat-type-sel">
            <option value="human"${cfg.type === 'human' ? ' selected' : ''}>真人</option>
            <option value="ai"${cfg.type === 'ai' ? ' selected' : ''}>电脑 AI</option>
            <option value="off"${cfg.type === 'off' ? ' selected' : ''}>关闭</option>
          </select>
          <select class="wood-select seat-prof-sel"${cfg.type !== 'human' ? ' disabled' : ''}>${profileOpts}</select>
        `;
        const typeSel = row.querySelector('.seat-type-sel');
        const profSel = row.querySelector('.seat-prof-sel');
        typeSel.addEventListener('change', () => {
          cfg.type = typeSel.value;
          profSel.disabled = cfg.type !== 'human';
        });
        profSel.addEventListener('change', () => {
          cfg.profileId = profSel.value;
        });
        this.dom.seatConfigList.appendChild(row);
      });
    }

    _renderOnlineProfileSelect() {
      const profiles = this.familyData.profiles || [];
      const curId = this.prefs.onlineProfileId || (profiles[0] ? profiles[0].id : '');
      this.dom.selOnlineProfile.innerHTML = profiles.map((p) =>
        `<option value="${p.id}"${p.id === curId ? ' selected' : ''}>${this._esc(p.name)}</option>`
      ).join('') || '<option value="">雅弈主人</option>';
    }

    _getOnlineIdentity() {
      const profiles = this.familyData.profiles || [];
      const selectedId = (this.dom.selOnlineProfile && this.dom.selOnlineProfile.value)
        || this.prefs.onlineProfileId
        || (profiles[0] ? profiles[0].id : '');
      const prof = this._getProfile(selectedId) || profiles[0] || null;
      return {
        profileId: prof ? prof.id : null,
        name: prof ? prof.name : '雅弈主人',
        marbleStyle: this.prefs.marbleStyles[0] || 'cat_eye'
      };
    }

    async _refreshOnlineRooms() {
      if (location.protocol === 'file:') {
        this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">请通过 NAS 或局域网地址访问以使用联机功能</div>';
        return;
      }
      this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">正在搜索局域网跳棋房间...</div>';
      try {
        const res = await fetch('../api/rooms?game=checkers', { cache: 'no-store' });
        if (!res.ok) throw new Error('failed');
        const data = await res.json();
        const rooms = data.rooms || [];
        if (rooms.length === 0) {
          this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">暂无活跃房间，点击下方「创建联机房间」开一局吧</div>';
          return;
        }
        this.dom.activeRoomsList.innerHTML = '';
        rooms.forEach((rm) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'room-item-btn';
          const statusText = rm.status === 'waiting'
            ? `等待入席 (${rm.playerCount}/${rm.maxPlayers})`
            : (rm.status === 'finished' ? '已收官' : `对弈中 · 第 ${rm.moveCount} 步`);
          btn.innerHTML = `
            <div><strong>#${this._esc(rm.code)}</strong> · ${this._esc(rm.hostName)}</div>
            <div class="room-item-meta">${statusText}</div>
          `;
          btn.addEventListener('click', () => {
            this.sound.playUiTap();
            this._joinOnlineRoom(rm.code, false);
          });
          this.dom.activeRoomsList.appendChild(btn);
        });
      } catch (_) {
        this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">无法连接联机服务，请确认服务已启动</div>';
      }
    }

    async _createOnlineRoom() {
      if (location.protocol === 'file:') {
        return this.showToast('本地文件模式不支持局域网联机，请访问局域网服务地址');
      }
      const ident = this._getOnlineIdentity();
      try {
        const res = await fetch('../api/rooms/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'checkers',
            token: this.onlineToken,
            name: ident.name,
            profileId: ident.profileId,
            marbleStyle: ident.marbleStyle,
            preset: this.prefs.onlinePreset || '2p',
            longJump: this.prefs.longJump
          })
        });
        const data = await res.json();
        if (!res.ok || !data.room) return this.showToast(data.error || '创建房间失败');
        this.dom.modalSetup.classList.add('hidden');
        this._enterOnlineRoom(data.room);
        this.showToast(`已创建跳棋房间 #${data.room.code}，等待家人入席`);
      } catch (_) {
        this.showToast('网络异常，无法创建房间');
      }
    }

    async _joinOnlineRoom(code, silentFail) {
      if (location.protocol === 'file:') {
        if (!silentFail) this.showToast('本地文件模式不支持局域网联机');
        return false;
      }
      const ident = this._getOnlineIdentity();
      try {
        const res = await fetch('../api/rooms/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'checkers',
            code,
            token: this.onlineToken,
            name: ident.name,
            profileId: ident.profileId,
            marbleStyle: ident.marbleStyle
          })
        });
        const data = await res.json();
        if (!res.ok || !data.room) {
          if (!silentFail) this.showToast(data.error || '加入房间失败');
          return false;
        }
        this.dom.modalSetup.classList.add('hidden');
        this._enterOnlineRoom(data.room);
        this.showToast(data.room.yourSeat >= 0
          ? `已入席房间 #${data.room.code}（${PLAYERS[data.room.yourSeat].name}）`
          : `已进入房间 #${data.room.code} 旁观`);
        return true;
      } catch (_) {
        if (!silentFail) this.showToast('网络异常，无法加入房间');
        return false;
      }
    }

    _enterOnlineRoom(room) {
      if (this.eventSource) {
        try { this.eventSource.close(); } catch (_) {}
        this.eventSource = null;
      }
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.busy = false;
      this.selectedKey = null;
      this.validMoves = {};
      this.history = [];
      this.mode = 'online';
      this.onlineRoom = room;
      this.lastHandledMoveSeq = room.lastMove && room.lastMove.seq ? room.lastMove.seq : 0;
      this.lastHandledAction = room.lastAction || '';
      this.lastRecordedVictorySeq = room.gameOver ? room.seq : 0;
      this.onlineQueue = Promise.resolve();

      try {
        const u = new URL(location.href);
        u.searchParams.set('room', room.code);
        history.replaceState(null, '', u.toString());
      } catch (_) {}

      this._applyOnlineSnapshot(room);

      const streamUrl = `../api/rooms/stream?code=${encodeURIComponent(room.code)}&token=${encodeURIComponent(this.onlineToken)}`;
      this.eventSource = new EventSource(streamUrl);
      this.eventSource.onmessage = (ev) => {
        try {
          const nextRoom = JSON.parse(ev.data);
          this.onlineQueue = this.onlineQueue.then(() => this._handleOnlineUpdate(nextRoom)).catch(() => {});
        } catch (_) {}
      };
      this.eventSource.onerror = () => {
        if (this.mode === 'online') {
          this.dom.onlineRoleText.textContent = '联机重连中...';
        }
      };
    }

    _leaveOnlineRoom(restartLocal) {
      if (this.eventSource) {
        try { this.eventSource.close(); } catch (_) {}
        this.eventSource = null;
      }
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.mode = 'local';
      this.onlineRoom = null;
      this.busy = false;
      this.dom.onlineRoomBar.classList.add('hidden');
      this.renderer.setMarbleStyles(this.prefs.marbleStyles);

      try {
        const u = new URL(location.href);
        u.searchParams.delete('room');
        history.replaceState(null, '', u.toString());
      } catch (_) {}

      if (restartLocal) this.startNewGame();
    }

    async _sendOnlineAction(payload) {
      if (!this.onlineRoom) return null;
      try {
        const res = await fetch('../api/rooms/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            code: this.onlineRoom.code,
            token: this.onlineToken
          }, payload))
        });
        const data = await res.json();
        if (!res.ok) {
          this.showToast(data.error || '操作失败');
          return null;
        }
        return data;
      } catch (_) {
        this.showToast('网络波动，请稍后再试');
        return null;
      }
    }

    _requestOnlineRematch() {
      if (!this.onlineRoom) return;
      if (this.onlineRoom.yourSeat < 0 && !this.onlineRoom.isHost) {
        return this.showToast('旁观模式不可重开');
      }
      this._sendOnlineAction({ action: 'rematch' });
    }

    async _animatePath(pid, path) {
      if (!Array.isArray(path) || path.length < 2) return;
      const fast = this.prefs.speed === 'fast';
      const isJump = path.length > 2 || window.CheckersRules.hexDist(
        window.CheckersRules.CELL_MAP.get(path[0]).q,
        window.CheckersRules.CELL_MAP.get(path[0]).r,
        window.CheckersRules.CELL_MAP.get(path[1]).q,
        window.CheckersRules.CELL_MAP.get(path[1]).r
      ) > 1;

      for (let i = 0; i < path.length - 1; i++) {
        const fromKey = path[i];
        const toKey = path[i + 1];
        const dur = isJump ? (fast ? 150 : 240) : (fast ? 110 : 170);
        if (isJump) this.sound.playHop(i);
        else this.sound.playStep();

        this.renderer.setAnim({
          playerId: pid,
          fromKey,
          toKey,
          hideKey: path[0],
          isJump,
          start: performance.now(),
          duration: dur
        });
        await new Promise((r) => setTimeout(r, dur));
      }
      this.renderer.setAnim(null);
    }

    async _handleOnlineUpdate(room) {
      if (this.mode !== 'online' || !this.onlineRoom || room.code !== this.onlineRoom.code) return;
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }

      if (room.lastMove && room.lastMove.seq > this.lastHandledMoveSeq) {
        this.lastHandledMoveSeq = room.lastMove.seq;
        const mv = room.lastMove;
        if (this.state && Array.isArray(mv.path) && mv.path.length >= 2) {
          this.busy = true;
          this.selectedKey = null;
          this.validMoves = {};
          // 在动画期间保证起点在旧状态里可见（被 hideKey 隐藏）
          this.state.board[mv.from] = mv.playerId;
          delete this.state.board[mv.to];
          this.renderer.syncState(this.state, null, {});
          await this._animatePath(mv.playerId, mv.path);
        }
      }

      if (room.lastAction && room.lastAction !== this.lastHandledAction) {
        this.showToast(room.lastAction);
      }
      this.lastHandledAction = room.lastAction || '';
      this.busy = false;
      this._applyOnlineSnapshot(room);

      if (room.gameOver && room.winner >= 0 && this.lastRecordedVictorySeq !== room.seq) {
        this.lastRecordedVictorySeq = room.seq;
        this._handleVictory(room.winner, true);
        return;
      }

      if (!room.gameOver) {
        this.dom.modalResult.classList.add('hidden');
      }

      this._scheduleOnlineHostAi();
    }

    _applyOnlineSnapshot(room) {
      this.onlineRoom = room;
      const styles = room.seats.map((s) => s.marbleStyle || 'cat_eye');
      this.renderer.setMarbleStyles(styles);

      this.state = {
        board: Object.assign({}, room.board),
        seats: room.seats.map((s) => Object.assign({}, s)),
        activeOrder: room.activeOrder.slice(),
        currentPlayer: room.currentPlayer,
        turnCount: room.turnCount,
        winner: room.winner,
        gameOver: room.gameOver,
        lastMove: room.lastMove
      };

      this.selectedKey = null;
      this.validMoves = {};
      this.renderer.syncState(this.state, null, {});
      this._updateOnlineRoomBar();
      this._updateHud();
      if (!this.dom.modalPieces.classList.contains('hidden')) {
        this._renderPiecesModal();
      }
    }

    _updateOnlineRoomBar() {
      if (this.mode !== 'online' || !this.onlineRoom) {
        this.dom.onlineRoomBar.classList.add('hidden');
        return;
      }
      const rm = this.onlineRoom;
      const humanCount = rm.seats.filter((s) => s.type === 'human').length;
      const maxSlots = rm.slotCount || 2;
      this.dom.onlineRoomBar.classList.remove('hidden');
      this.dom.onlineRoomBadge.textContent = `房间 #${rm.code}`;

      let roleText = rm.yourSeat >= 0
        ? `你是 ${PLAYERS[rm.yourSeat].name}${rm.isHost ? ' · 房主' : ''}`
        : '旁观模式';
      if (!rm.started) roleText += ` · 已入席 ${humanCount}/${maxSlots}`;
      if (rm.spectatorCount > 0) roleText += ` · ${rm.spectatorCount}人观战`;
      this.dom.onlineRoleText.textContent = roleText;

      const showHostStart = rm.isHost && !rm.started;
      this.dom.btnHostStartHuman.classList.toggle('hidden', !(showHostStart && humanCount >= 2));
      this.dom.btnHostStartAi.classList.toggle('hidden', !showHostStart);
    }

    _scheduleOnlineHostAi() {
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      if (this.mode !== 'online' || !this.onlineRoom || !this.onlineRoom.started || !this.onlineRoom.isHost) return;
      if (this.onlineRoom.gameOver || this.busy) return;
      const curSeat = this.state.seats[this.state.currentPlayer];
      if (!curSeat || curSeat.type !== 'ai') return;

      const delay = this.prefs.speed === 'fast' ? 280 : 480;
      const snapSeq = this.onlineRoom.seq;
      this.aiTimer = setTimeout(() => {
        if (this.mode !== 'online' || !this.onlineRoom || this.onlineRoom.seq !== snapSeq || this.busy) return;
        const mv = chooseBestAIMove(this.state, this.state.currentPlayer, this.onlineRoom.longJump);
        if (mv) {
          this._sendOnlineAction({ action: 'move', from: mv.from, to: mv.to });
        }
      }, delay);
    }

    startNewGame() {
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.busy = false;
      this.selectedKey = null;
      this.validMoves = {};
      this.history = [];
      this.renderer.setAnim(null);
      this.renderer.setMarbleStyles(this.prefs.marbleStyles);
      this.dom.modalResult.classList.add('hidden');
      this.dom.onlineRoomBar.classList.add('hidden');

      const configs = this.prefs.seats.map((s, i) => {
        const pl = PLAYERS[i];
        let name = pl.name;
        if (s.type === 'human' && s.profileId) {
          const prof = this._getProfile(s.profileId);
          if (prof) name = `${prof.name}(${pl.short})`;
        } else if (s.type === 'ai') {
          name = `${pl.name}·AI`;
        }
        return { type: s.type, name, profileId: s.type === 'human' ? s.profileId : null };
      });

      this.state = createInitialState(configs);
      this.renderer.syncState(this.state, null, {});
      this._updateHud();
      this._scheduleAiIfNeeded();
    }

    _scheduleAiIfNeeded() {
      if (this.mode === 'online') return;
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      if (!this.state || this.state.gameOver || this.busy) return;
      const seat = this.state.seats[this.state.currentPlayer];
      if (!seat || seat.type !== 'ai') return;

      const delay = this.prefs.speed === 'fast' ? 260 : 460;
      this.aiTimer = setTimeout(() => {
        if (!this.state || this.state.gameOver || this.busy || this.mode === 'online') return;
        const mv = chooseBestAIMove(this.state, this.state.currentPlayer, this.prefs.longJump);
        if (mv) {
          this._executeLocalMove(mv.from, mv.to, mv.path);
        }
      }, delay);
    }

    _onCanvasTap(e) {
      if (this.busy || !this.state || this.state.gameOver) return;

      const isOnline = this.mode === 'online';
      if (isOnline) {
        if (!this.onlineRoom || !this.onlineRoom.started || this.onlineRoom.yourSeat !== this.state.currentPlayer) return;
      } else {
        const curSeat = this.state.seats[this.state.currentPlayer];
        if (!curSeat || curSeat.type !== 'human') return;
      }

      const rect = this.canvas.getBoundingClientRect();
      const key = this.renderer.hitTestCell(e.clientX - rect.left, e.clientY - rect.top);
      if (!key) return;

      // 1. 点击已高亮的可落点 -> 执行跳跃
      if (this.selectedKey && this.validMoves[key]) {
        const fromKey = this.selectedKey;
        const path = this.validMoves[key];
        if (isOnline) {
          this._executeOnlineMove(fromKey, key);
        } else {
          this._executeLocalMove(fromKey, key, path);
        }
        return;
      }

      // 2. 点击己方弹珠 -> 选中并展示全部可达落点
      if (this.state.board[key] === this.state.currentPlayer) {
        if (this.selectedKey === key) {
          this.selectedKey = null;
          this.validMoves = {};
        } else {
          this.selectedKey = key;
          const longJump = isOnline ? this.onlineRoom.longJump : this.prefs.longJump;
          this.validMoves = getValidMoves(this.state.board, key, longJump);
          this.sound.playSelect();
        }
        this.renderer.syncState(this.state, this.selectedKey, this.validMoves);
        this._updateHud();
      }
    }

    async _executeOnlineMove(fromKey, toKey) {
      if (this.busy || !this.onlineRoom) return;
      this.busy = true;
      this.selectedKey = null;
      this.validMoves = {};
      this.renderer.syncState(this.state, null, {});
      const res = await this._sendOnlineAction({ action: 'move', from: fromKey, to: toKey });
      if (!res) {
        this.busy = false;
        this._applyOnlineSnapshot(this.onlineRoom);
      }
    }

    async _executeLocalMove(fromKey, toKey, path) {
      if (this.busy || !this.state || this.state.gameOver) return;
      this.busy = true;

      // 保存悔棋快照（仅在真人出手前记录，便于一键退回上次真人操作）
      if (this.state.seats[this.state.currentPlayer].type === 'human') {
        this.history.push({
          board: Object.assign({}, this.state.board),
          currentPlayer: this.state.currentPlayer,
          turnCount: this.state.turnCount,
          lastMove: this.state.lastMove
        });
        if (this.history.length > 30) this.history.shift();
      }

      const pid = this.state.currentPlayer;
      this.selectedKey = null;
      this.validMoves = {};
      this.renderer.syncState(this.state, null, {});

      await this._animatePath(pid, path);

      const outcome = applyMove(this.state, fromKey, toKey, path);
      this.renderer.syncState(this.state, null, {});
      this.busy = false;

      if (path.length >= 4) {
        this.showToast(`${this.state.seats[pid].name} 精彩 ${path.length - 1} 连跳！`);
      }

      if (outcome && outcome.gameOver) {
        this._handleVictory(outcome.winner, false);
        return;
      }

      this._updateHud();
      this._scheduleAiIfNeeded();
    }

    _undoLocalMove() {
      if (this.mode === 'online') {
        return this.showToast('局域网联机暂不支持悔棋');
      }
      if (this.busy || this.history.length === 0) return;
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      const snap = this.history.pop();
      this.state.board = snap.board;
      this.state.currentPlayer = snap.currentPlayer;
      this.state.turnCount = snap.turnCount;
      this.state.lastMove = snap.lastMove;
      this.state.gameOver = false;
      this.state.winner = -1;
      this.selectedKey = null;
      this.validMoves = {};
      this.renderer.syncState(this.state, null, {});
      this._updateHud();
      this.showToast('已悔棋退回至上一回合');
    }

    _handleVictory(winnerId, isOnline) {
      const winSeat = this.state.seats[winnerId];
      this.sound.playVictory();
      this.dom.resultTitle.textContent = `${winSeat.name} 夺魁！`;
      this.dom.resultSubtitle.textContent = `历经 ${this.state.turnCount} 步，十颗琉璃珠率先归巢`;

      const updates = [];
      let xpText = '';
      if (isOnline && this.onlineRoom) {
        const mySeatIdx = this.onlineRoom.yourSeat;
        if (mySeatIdx >= 0) {
          const mySeat = this.state.seats[mySeatIdx];
          if (mySeat && mySeat.profileId) {
            const isWin = mySeatIdx === winnerId;
            const delta = isWin ? 35 : 10;
            updates.push({ id: mySeat.profileId, xpDelta: delta, checkersWin: isWin, checkersGame: true });
            xpText = `${mySeat.name} +${delta} 段位积分`;
          }
        }
      } else {
        this.state.seats.forEach((seat) => {
          if (seat.type === 'human' && seat.profileId) {
            const isWin = seat.id === winnerId;
            const delta = isWin ? 35 : 10;
            updates.push({ id: seat.profileId, xpDelta: delta, checkersWin: isWin, checkersGame: true });
            if (isWin) xpText = `${winSeat.name} +${delta} 段位积分`;
          }
        });
      }

      if (xpText) {
        this.dom.resultXpReward.textContent = xpText;
        this.dom.resultXpReward.classList.remove('hidden');
      } else {
        this.dom.resultXpReward.classList.add('hidden');
      }

      if (updates.length > 0 && location.protocol !== 'file:') {
        fetch('../api/family/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameType: 'checkers', profileUpdates: updates })
        }).catch(() => {});
      }

      this._updateHud();
      setTimeout(() => this.dom.modalResult.classList.remove('hidden'), 460);
    }

    _updateHud() {
      if (!this.state) return;
      const isOnline = this.mode === 'online' && Boolean(this.onlineRoom);
      const curStyles = this._getCurrentMarbleStyles();

      if (isOnline) {
        const rm = this.onlineRoom;
        const ruleTxt = rm.longJump ? '中式长跳' : '标准短跳';
        this.dom.modeSummaryText.textContent = `局域网联机 #${rm.code} · ${ruleTxt}`;
      } else {
        const activeCount = this.state.activeOrder.length;
        this.dom.modeSummaryText.textContent = `${activeCount} 方对弈 · ${this.prefs.longJump ? '中式长跳' : '标准短跳'}`;
      }

      // 仅展示已启用（或联机待入席）的阵营卡，保持简洁
      const visibleSeats = this.state.seats.filter((s) => s.type !== 'off');
      this.dom.playersHudGrid.innerHTML = '';
      visibleSeats.forEach((seat) => {
        const i = seat.id;
        const pl = PLAYERS[i];
        const doneCount = seat.type === 'empty' ? 0 : countInTarget(this.state.board, i);
        const isCurrent = this.state.currentPlayer === i && !this.state.gameOver && (!isOnline || this.onlineRoom.started);
        const card = document.createElement('div');
        card.className = `ck-player-card${seat.type === 'empty' ? ' off' : ''}${isCurrent ? ' active' : ''}`;
        card.title = isOnline ? '点击更换己方弹珠样式' : '点击自定义弹珠样式';

        let statusTxt = `进营 ${doneCount}/10`;
        if (seat.type === 'empty') statusTxt = '空位待入席';
        else if (isOnline && seat.type === 'human' && !seat.online) statusTxt = '离线中';

        const selfTag = (isOnline && this.onlineRoom.yourSeat === i) ? ' · 我' : '';
        const iconUrl = window.CheckersBoardRenderer.getMarblePreviewDataURL(curStyles[i], i, 24);
        card.innerHTML = `
          <div class="ck-head">
            <img class="ck-token-preview" src="${iconUrl}" alt="${pl.name}" />
            <span class="ck-name">${this._esc(seat.name)}${selfTag}</span>
          </div>
          <div class="ck-meta">
            <span>${statusTxt}</span>
            <div class="ck-bar-track"><div class="ck-bar-fill" style="width:${doneCount * 10}%;"></div></div>
          </div>
        `;
        card.addEventListener('click', () => {
          this.sound.playUiTap();
          const target = (isOnline && this.onlineRoom.yourSeat >= 0) ? String(this.onlineRoom.yourSeat) : String(i);
          this._openPiecesModal(target);
        });
        this.dom.playersHudGrid.appendChild(card);
      });

      const curSeat = this.state.seats[this.state.currentPlayer] || this.state.seats[0];
      const curPl = PLAYERS[this.state.currentPlayer] || PLAYERS[0];
      this.dom.turnColorDot.style.background = curPl.color;
      this.dom.turnPlayerLabel.textContent = curSeat.name;
      this.dom.turnStepCount.textContent = `第 ${this.state.turnCount} 步`;

      this.dom.btnUndo.disabled = isOnline || this.busy || this.history.length === 0;

      if (isOnline && !this.onlineRoom.started) {
        const humanCount = this.onlineRoom.seats.filter((s) => s.type === 'human').length;
        this.dom.turnPromptText.textContent = this.onlineRoom.isHost
          ? (humanCount >= 2 ? '可点上方「直接开局」或「补位AI开局」' : '等待家人加入，或点上方「补位AI开局」')
          : '已入席，等待房主开局...';
        return;
      }

      if (this.state.gameOver) {
        this.dom.turnPromptText.textContent = '本局已收官，点击重开再来一局';
        return;
      }

      const isMyTurn = isOnline
        ? (this.onlineRoom.yourSeat === this.state.currentPlayer)
        : (curSeat.type === 'human');

      if (!isMyTurn) {
        this.dom.turnPromptText.textContent = curSeat.type === 'ai'
          ? `${curSeat.name} 正在思考路线...`
          : `等待 ${curSeat.name} 行棋...`;
      } else if (this.selectedKey) {
        const moveCount = Object.keys(this.validMoves).length;
        this.dom.turnPromptText.textContent = moveCount > 0
          ? `已选中弹珠 · 可落于 ${moveCount} 处高亮孔位`
          : '该弹珠暂无可走孔位，请换一颗';
      } else {
        this.dom.turnPromptText.textContent = '轮到你了！点击己方弹珠查看可跳路线';
      }
    }

    _esc(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    showToast(msg) {
      this.dom.toastBanner.textContent = msg;
      this.dom.toastBanner.classList.add('visible');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.dom.toastBanner.classList.remove('visible'), 2200);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.checkersApp = new CheckersApp();
  });
})();

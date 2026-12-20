/**
 * 雅韵中国象棋 - Web Audio 实时声学合成音效引擎
 * 支持：选中轻叩、木棋落子、吃子闷响、将军警锣、胜负古筝礼乐、背景古风雅乐
 */
(function (global) {
  'use strict';

  class XiangqiSoundEngine {
    constructor() {
      this.ctx = null;
      this.sfxGain = null;
      this.bgmGain = null;
      this.noiseBuffer = null;

      this.sfxEnabled = true;
      this.bgmEnabled = false;
      this.sfxVolume = 0.9;
      this.bgmVolume = 0.45;
      this._bgmTimer = null;

      const unlock = () => this.ensureContext();
      ['pointerdown', 'touchstart', 'click'].forEach((evt) => {
        window.addEventListener(evt, unlock, { passive: true, capture: true });
      });
    }

    ensureContext() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.ctx.destination);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmVolume * 0.35;
        this.bgmGain.connect(this.ctx.destination);

        const len = Math.floor(this.ctx.sampleRate * 0.15);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buf;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setSfxEnabled(on) { this.sfxEnabled = Boolean(on); }
    setBgmEnabled(on) {
      this.bgmEnabled = Boolean(on);
      if (this.bgmEnabled) {
        this.ensureContext();
        this._startBgm();
      } else {
        this._stopBgm();
      }
    }

    playSelect() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.025);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.035);
    }

    playMove(isCapture) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const pitch = isCapture ? 0.88 : 1.0 + (Math.random() - 0.5) * 0.06;

      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = (isCapture ? 1500 : 1950) * pitch;
        bp.Q.value = 2.6;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.001, now);
        ng.gain.linearRampToValueAtTime(isCapture ? 0.85 : 0.55, now + 0.002);
        ng.gain.exponentialRampToValueAtTime(0.001, now + (isCapture ? 0.045 : 0.024));
        src.connect(bp);
        bp.connect(ng);
        ng.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.05);
      }

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime((isCapture ? 340 : 420) * pitch, now);
      body.frequency.exponentialRampToValueAtTime((isCapture ? 110 : 165) * pitch, now + (isCapture ? 0.09 : 0.055));
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.001, now);
      bg.gain.linearRampToValueAtTime(isCapture ? 0.65 : 0.42, now + 0.002);
      bg.gain.exponentialRampToValueAtTime(0.001, now + (isCapture ? 0.1 : 0.065));
      body.connect(bg);
      bg.connect(this.sfxGain);
      body.start(now);
      body.stop(now + 0.11);
    }

    playCheck() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [330, 495].forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + i * 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now + i * 0.07);
        g.gain.linearRampToValueAtTime(0.28, now + i * 0.07 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.42);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.45);
      });
    }

    playUndo() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playHint() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this._pluck(587.33, now, 0.18, 0.85, this.sfxGain);
      this._pluck(880.0, now + 0.09, 0.16, 1.0, this.sfxGain);
    }

    playUiTap() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(840, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.025);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.035);
    }

    playGameStart() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [293.66, 440.0, 587.33].forEach((f, i) => {
        this._pluck(f, now + i * 0.09, 0.18, 1.1, this.sfxGain);
      });
    }

    playGameOver(won) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = won
        ? [293.66, 329.63, 369.99, 440.0, 587.33, 739.99, 880.0]
        : [440.0, 369.99, 329.63, 293.66];
      notes.forEach((f, i) => {
        this._pluck(f, now + i * (won ? 0.07 : 0.18), 0.18, won ? 1.6 : 1.4, this.sfxGain);
      });
    }

    _pluck(freq, startTime, vol, dur, dest) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, startTime);
      g.gain.linearRampToValueAtTime(vol, startTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.03);
    }

    _startBgm() {
      this._stopBgm();
      const scale = [196.0, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
      const seq = [0, 3, 4, -1, 5, 4, 3, 1, -1, 2, 4, 6, 5, -1, 3, 0];
      let idx = 0;
      const tick = () => {
        if (!this.bgmEnabled) return;
        if (this.ctx && this.ctx.state === 'running') {
          const deg = seq[idx % seq.length];
          if (deg >= 0) this._pluck(scale[deg], this.ctx.currentTime + 0.02, 0.25, 2.5, this.bgmGain);
          idx++;
        }
        this._bgmTimer = setTimeout(tick, 950 + Math.random() * 280);
      };
      tick();
    }

    _stopBgm() {
      if (this._bgmTimer) {
        clearTimeout(this._bgmTimer);
        this._bgmTimer = null;
      }
    }
  }

  global.XiangqiSoundEngine = XiangqiSoundEngine;
})(window);

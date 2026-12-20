/**
 * 雅韵跳棋 - 零依赖 Web Audio 琉璃弹珠音效与国风雅乐引擎
 */
(function (global) {
  'use strict';

  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  class CheckersSoundEngine {
    constructor() {
      this.ctx = null;
      this.sfxEnabled = true;
      this.bgmEnabled = false;
      this.bgmTimer = null;
      this.bgmStep = 0;
    }

    _ensureCtx() {
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setSfxEnabled(on) { this.sfxEnabled = Boolean(on); }

    setBgmEnabled(on) {
      this.bgmEnabled = Boolean(on);
      if (this.bgmEnabled) this._startBgm();
      else this._stopBgm();
    }

    _tone(freq, dur, type, vol, delay) {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    playUiTap() {
      this._tone(680, 0.06, 'triangle', 0.07);
    }

    playSelect() {
      this._tone(740, 0.09, 'sine', 0.11);
      this._tone(1110, 0.07, 'triangle', 0.06, 0.02);
    }

    playStep() {
      // 清脆玻璃珠落入木孔声
      this._tone(540, 0.11, 'sine', 0.14);
      this._tone(1080, 0.06, 'triangle', 0.06, 0.01);
    }

    playHop(hopIdx) {
      // 连续跨跳时音阶层层升高，充满爽感
      const f = PENTA[Math.min(PENTA.length - 1, hopIdx || 0)];
      this._tone(f, 0.14, 'sine', 0.15);
      this._tone(f * 2, 0.08, 'triangle', 0.05, 0.015);
    }

    playVictory() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        this._tone(f, 0.34, 'triangle', 0.14, i * 0.09);
      });
    }

    _startBgm() {
      if (this.bgmTimer) return;
      const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0];
      const tick = () => {
        if (!this.bgmEnabled) return;
        const ctx = this._ensureCtx();
        if (ctx) {
          const f = notes[this.bgmStep % notes.length];
          this.bgmStep++;
          const t0 = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, t0);
          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.exponentialRampToValueAtTime(0.032, t0 + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.15);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t0);
          osc.stop(t0 + 1.2);
        }
        this.bgmTimer = setTimeout(tick, 1350);
      };
      tick();
    }

    _stopBgm() {
      if (this.bgmTimer) {
        clearTimeout(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
  }

  global.CheckersSoundEngine = CheckersSoundEngine;
})(window);

// 簡易 Web Audio 音效與白噪音引擎（可無縫替換為真實錄音 MP3）
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.activeNoise = null;
    this.noiseGain = null;
    this.noiseType = null;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  playChime(freq = 660, duration = 0.22) {
    try {
      const ctx = this.ensureCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.25, ctx.currentTime + duration);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (_) {}
  }

  toggleWhiteNoise(type) {
    if (this.noiseType === type) {
      this.stopWhiteNoise();
      return null;
    }
    this.stopWhiteNoise();
    try {
      const ctx = this.ensureCtx();
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // 根據不同白噪音調整濾波質感
        if (type === 'ocean') {
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.8;
        } else if (type === 'fire') {
          data[i] = (lastOut + 0.06 * white) / 1.06 + (Math.random() > 0.997 ? 0.35 : 0);
          lastOut = data[i];
        } else {
          data[i] = white * 0.25;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = type === 'rain' ? 1400 : type === 'ocean' ? 420 : 680;

      const gain = ctx.createGain();
      gain.gain.value = 0.16;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.activeNoise = src;
      this.noiseGain = gain;
      this.noiseType = type;
      return type;
    } catch (_) {
      return null;
    }
  }

  stopWhiteNoise() {
    if (this.activeNoise) {
      try { this.activeNoise.stop(); } catch (_) {}
      this.activeNoise = null;
    }
    this.noiseType = null;
  }

  // 預錄語音播放（若有真實音檔可傳入 url，否則使用溫柔語音提示）
  speakFallback(text) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW';
      u.rate = 0.98;
      u.pitch = 1.15;
      window.speechSynthesis.speak(u);
    }
  }
}

export const soundEngine = new SoundEngine();

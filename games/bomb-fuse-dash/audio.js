// Web Audio API を使ったプロシージャル効果音
class SoundFX {
  constructor() {
    this.ctx = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  playTone(freq, type, duration, gainVal = 0.15, slideTo = null) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  grab() {
    this.playTone(300, "sine", 0.05, 0.08, 460);
  }

  snap(combo = 1) {
    const base = 440 * Math.pow(1.09, Math.min(combo, 12));
    this.playTone(base, "triangle", 0.07, 0.18, base * 1.45);
    setTimeout(() => this.playTone(base * 1.5, "sine", 0.06, 0.12), 20);
  }

  // 導火線が最後まで繋がった瞬間の「キラーン」
  ready() {
    this.playTone(660, "sine", 0.08, 0.14);
    setTimeout(() => this.playTone(990, "triangle", 0.12, 0.16), 35);
  }

  // 爆弾を上へ投げる「シュッ！」
  throwBomb() {
    this.playTone(260, "sine", 0.14, 0.16, 760);
  }

  // ドカーン！という爆発音（ホワイトノイズ + サブベース）
  explode(big = false) {
    if (!this.ctx) return;
    const dur = big ? 0.42 : 0.28;
    const now = this.ctx.currentTime;

    // 低音ドン！
    this.playTone(big ? 130 : 110, "sawtooth", dur, big ? 0.28 : 0.2, 28);

    // ノイズバースト
    const bufSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.8);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(big ? 1600 : 1100, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.35 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  fail() {
    this.playTone(135, "sawtooth", 0.26, 0.22, 35);
    this.playTone(90, "square", 0.22, 0.16, 28);
  }

  tick() {
    this.playTone(980, "sine", 0.05, 0.09);
  }

  finish() {
    this.playTone(660, "triangle", 0.12, 0.15);
    setTimeout(() => this.playTone(880, "triangle", 0.28, 0.18), 110);
  }
}

window.sfx = new SoundFX();

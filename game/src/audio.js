// Synthesized sound only — no audio files. A tiny WebAudio helper builds every
// effect from oscillators and filtered noise, and a slow scheduler plays a
// pentatonic pluck by day and a low drone at night. M toggles mute.

const PLUCK_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

export function createAudio() {
  const audio = {
    ctx: null,
    muted: false,
    master: null,
    crackleTimer: null,
    musicTimer: null,
    step: 0,
  };

  /** Create the context on the first user gesture; browsers block audio before one. */
  audio.ensure = function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return true;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    audio.ctx = new Ctor();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);
    audio.startMusic();
    return true;
  };

  audio.setMuted = function setMuted(muted) {
    audio.muted = muted;
    if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
  };

  function tone(freq, seconds, type, volume, when = 0, slideTo = null) {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime + when;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + seconds);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  function noise(seconds, volume, filterFreq, when = 0) {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime + when;
    const length = Math.max(1, Math.floor(audio.ctx.sampleRate * seconds));
    const buffer = audio.ctx.createBuffer(1, length, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = audio.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    source.start(t0);
  }

  audio.chop = function chop() {
    noise(0.09, 0.5, 900);
    tone(140, 0.08, 'triangle', 0.35, 0, 70);
  };

  audio.pickup = function pickup() {
    tone(660, 0.09, 'sine', 0.3);
    tone(990, 0.12, 'sine', 0.25, 0.06);
  };

  audio.eat = function eat() {
    tone(320, 0.1, 'sine', 0.35, 0, 210);
    tone(420, 0.12, 'sine', 0.3, 0.1, 300);
  };

  audio.hurt = function hurt() {
    tone(220, 0.22, 'sawtooth', 0.4, 0, 90);
    noise(0.15, 0.3, 500);
  };

  audio.wolfDie = function wolfDie() {
    tone(300, 0.35, 'sawtooth', 0.3, 0, 60);
  };

  audio.craft = function craft() {
    tone(523.25, 0.12, 'triangle', 0.3);
    tone(659.25, 0.12, 'triangle', 0.3, 0.09);
    tone(783.99, 0.2, 'triangle', 0.3, 0.18);
  };

  audio.deny = function deny() {
    tone(160, 0.16, 'square', 0.18, 0, 120);
  };

  audio.howl = function howl() {
    tone(520, 0.9, 'sine', 0.16, 0, 760);
    tone(540, 0.9, 'sine', 0.1, 0.15, 700);
  };

  audio.win = function win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.35, 'triangle', 0.3, i * 0.14));
  };

  audio.lose = function lose() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.28, i * 0.18));
  };

  /** A soft fire crackle while a campfire burns nearby; called once a second. */
  audio.crackle = function crackle() {
    if (!audio.ctx || audio.muted) return;
    noise(0.05 + Math.random() * 0.06, 0.12, 2400);
  };

  /** Day plucks a pentatonic line; night holds a low drone. Runs on a timer. */
  audio.startMusic = function startMusic() {
    if (audio.musicTimer !== null || !audio.ctx) return;
    audio.musicTimer = window.setInterval(() => {
      if (audio.muted || !audio.ctx) return;
      const night = audio.isNight ? audio.isNight() : false;
      if (night) {
        tone(55, 3.2, 'sine', 0.1);
        tone(82.4, 3.2, 'sine', 0.06, 0.4);
      } else {
        audio.step += 1;
        if (audio.step % 2 === 0) return;
        const note = PLUCK_NOTES[Math.floor(Math.random() * PLUCK_NOTES.length)];
        tone(note, 0.9, 'triangle', 0.12);
        if (Math.random() < 0.3) tone(note / 2, 1.4, 'sine', 0.07, 0.2);
      }
    }, 900);
  };

  return audio;
}

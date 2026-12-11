// Every sound is synthesised with Web Audio; there are no audio files.
// Browsers only allow sound after a touch, so nothing exists until unlock().

const MUTE_KEY = 'xmas-muted';

export function createAudio(effect) {
  let ac = null, master = null, noise = null, voice = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private mode */ }

  function noiseBuffer() {
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** A looping noise source through a filter, silent until its gain is raised. */
  function bed(type, freq, q = 1) {
    const src = ac.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(master);
    src.start(0, Math.random());
    return { filter, gain };
  }

  /** A short filtered burst of noise: a click, a pop, a crack. */
  function burst(freq, seconds, level, type = 'bandpass', q = 2, when = 0) {
    if (!ac) return;
    const t = ac.currentTime + when;
    const src = ac.createBufferSource();
    src.buffer = noise;
    const filter = ac.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(filter).connect(gain).connect(master);
    src.start(t, Math.random() * 1.5, seconds + 0.05);
  }

  function bell(freq, when, level = 0.16, seconds = 1.6) {
    const t = ac.currentTime + when;
    for (const [mult, amp] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
      const osc = ac.createOscillator();
      osc.frequency.value = freq * mult;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level * amp, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds / mult ** 0.5);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + seconds);
    }
  }

  const voices = {
    // Wet rub, plus a rubbery squeak that comes and goes with speed.
    steam() {
      const rub = bed('bandpass', 1500, 0.9);
      const osc = ac.createOscillator();
      osc.type = 'sawtooth';
      const tone = ac.createBiquadFilter();
      tone.type = 'bandpass'; tone.Q.value = 9;
      const squeak = ac.createGain();
      squeak.gain.value = 0;
      osc.connect(tone).connect(squeak).connect(master);
      osc.start();
      let grip = 0;
      return (level, dt) => {
        const t = ac.currentTime;
        rub.gain.gain.setTargetAtTime(level * 0.11, t, 0.04);
        rub.filter.frequency.setTargetAtTime(900 + level * 1600, t, 0.05);
        // Stick-slip: the squeak catches in fits.
        if (Math.random() < dt * 5) grip = Math.random();
        const f = 780 + level * 1500 + Math.sin(t * 38) * 45;
        osc.frequency.setTargetAtTime(f, t, 0.02);
        tone.frequency.setTargetAtTime(f * 2, t, 0.02);
        squeak.gain.setTargetAtTime(level > 0.3 && grip > 0.45 ? (level - 0.3) * 0.07 : 0, t, 0.03);
      };
    },
    // Meltwater hiss and the ticks of ice giving way.
    frost() {
      const hiss = bed('highpass', 4200, 0.5);
      return (level, dt) => {
        hiss.gain.gain.setTargetAtTime(level * 0.035, ac.currentTime, 0.08);
        if (level > 0 && Math.random() < dt * (3 + level * 22)) {
          burst(2200 + Math.random() * 5000, 0.012 + Math.random() * 0.03, 0.05 + Math.random() * 0.16, 'bandpass', 6);
        }
      };
    },
    // Coin on foil: gritty, bright, grainy.
    scratch() {
      const grit = bed('bandpass', 3400, 0.7);
      const body = bed('bandpass', 900, 1.4);
      return (level) => {
        const t = ac.currentTime, grain = 0.55 + Math.random() * 0.45;
        grit.gain.gain.setTargetAtTime(level * 0.2 * grain, t, 0.012);
        grit.filter.frequency.setTargetAtTime(2600 + level * 2200 + Math.random() * 500, t, 0.02);
        body.gain.gain.setTargetAtTime(level * 0.07 * grain, t, 0.015);
      };
    },
    // A flame's low flutter, with pops while the paper is over it.
    candle() {
      const roar = bed('lowpass', 320, 0.6);
      return (level, dt) => {
        const t = ac.currentTime;
        roar.gain.gain.setTargetAtTime(level * 0.3 * (0.75 + 0.25 * Math.sin(t * 13) * Math.sin(t * 5.1)), t, 0.06);
        if (Math.random() < dt * (0.6 + level * 7)) {
          burst(700 + Math.random() * 2600, 0.01 + Math.random() * 0.025, 0.04 + level * Math.random() * 0.22, 'bandpass', 3);
        }
      };
    },
  };

  const flourish = {
    steam() { // water letting go
      const sweep = bed('lowpass', 2400, 0.7);
      const t = ac.currentTime;
      sweep.gain.gain.setValueAtTime(0.16, t);
      sweep.gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      sweep.filter.frequency.exponentialRampToValueAtTime(260, t + 1.3);
    },
    frost() { // crack, then the pane shatters
      burst(1800, 0.09, 0.5, 'bandpass', 1.5);
      for (let i = 0; i < 26; i++) burst(2500 + Math.random() * 7000, 0.03 + Math.random() * 0.12, 0.1 + Math.random() * 0.2, 'bandpass', 8, 0.3 + Math.random() * 0.8);
      burst(5000, 0.7, 0.14, 'highpass', 0.5, 0.32);
    },
    scratch() { // foil chips raining off
      for (let i = 0; i < 40; i++) burst(3000 + Math.random() * 5000, 0.01 + Math.random() * 0.02, 0.05 + Math.random() * 0.1, 'bandpass', 5, Math.random() * 1.0);
    },
    candle() { // the sheet catches
      const whoosh = bed('lowpass', 500, 0.5);
      const t = ac.currentTime;
      whoosh.gain.gain.setValueAtTime(0.0001, t);
      whoosh.gain.gain.exponentialRampToValueAtTime(0.45, t + 0.5);
      whoosh.gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
      whoosh.filter.frequency.exponentialRampToValueAtTime(1800, t + 1.2);
      for (let i = 0; i < 18; i++) burst(900 + Math.random() * 3000, 0.02, 0.1 + Math.random() * 0.2, 'bandpass', 3, Math.random() * 1.6);
    },
  };

  return {
    get muted() { return muted; },
    /** Call from a touch handler. */
    unlock() {
      if (ac) { ac.resume?.(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        ac = new AC();
        master = ac.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(ac.destination);
        noise = noiseBuffer();
        voice = voices[effect]?.();
        ac.resume?.();
      } catch { ac = null; }
    },
    /** Once per frame: `level` 0..1 is how hard the cover is being worked. */
    frame(level, dt) {
      if (ac && voice && !this.finished) voice(level, dt);
    },
    finish() {
      if (!ac) return;
      this.finished = true;
      voice?.(0, 0);
      flourish[effect]?.();
    },
    chime() {
      if (!ac) return;
      [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => bell(f, i * 0.085, i === 4 ? 0.11 : 0.15));
    },
    setMuted(value) {
      muted = value;
      try { localStorage.setItem(MUTE_KEY, value ? '1' : '0'); } catch { /* ignore */ }
      if (master) master.gain.setTargetAtTime(value ? 0 : 1, ac.currentTime, 0.02);
    },
  };
}

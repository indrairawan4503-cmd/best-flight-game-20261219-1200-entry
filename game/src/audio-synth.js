// audio-synth.js — every sound is synthesised; there are no audio files.
//
// A puttering piston engine (sawtooth + filtered noise, pitch follows the
// throttle), wind that rises with airspeed, and short cues for rings,
// warnings, touchdowns and the debrief fanfare. The context only starts
// after a user gesture, as browsers require, and everything is wrapped so
// a silent browser never breaks the game.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();

      // Engine: two detuned saws through a lowpass, gain by throttle.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 62;
      const engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 31;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 520;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      engineOsc._partner = engineOsc2;

      // Wind: looped noise buffer through a bandpass that opens with speed.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.72 + white * 0.28; // brownish, less hiss
        data[i] = last * 1.6;
      }
      const windSource = ctx.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      windSource.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  // Called every frame while flying; cheap parameter ramps only.
  function update(plane, flying) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const rpm = plane.engineOut ? 0 : 0.25 + plane.throttle * 0.95;
    engineOsc.frequency.setTargetAtTime(48 + rpm * 74, t, 0.08);
    engineOsc._partner.frequency.setTargetAtTime(24 + rpm * 37, t, 0.08);
    engineGain.gain.setTargetAtTime(flying && !plane.engineOut ? 0.028 + plane.throttle * 0.05 : 0, t, 0.1);
    const wind = flying ? Math.min(0.11, Math.max(0, (plane.speed - 26) * 0.0016)) : 0;
    windGain.gain.setTargetAtTime(wind, t, 0.15);
    windFilter.frequency.setTargetAtTime(340 + plane.speed * 9, t, 0.2);
  }

  function tone(freq, dur, type = 'sine', gain = 0.09, when = 0, slideTo = null) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const start = ctx.currentTime + when;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(gain, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.05);
    } catch { /* a failed cue is not a failed game */ }
  }

  function noiseBurst(dur, gain, filterFreq) {
    if (!ctx || muted) return;
    try {
      const len = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      const g = ctx.createGain();
      g.gain.value = gain;
      source.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      source.start();
    } catch { /* ignore */ }
  }

  const cues = {
    chime() { tone(880, 0.22, 'sine', 0.08); tone(1318, 0.34, 'sine', 0.07, 0.09); },
    warning() { tone(196, 0.16, 'square', 0.045); tone(196, 0.16, 'square', 0.045, 0.2); },
    thump() { noiseBurst(0.28, 0.22, 240); tone(58, 0.3, 'sine', 0.16, 0, 38); },
    crash() { noiseBurst(0.9, 0.32, 900); tone(90, 0.8, 'sawtooth', 0.1, 0, 30); },
    gear() { tone(240, 0.1, 'triangle', 0.06, 0, 170); noiseBurst(0.08, 0.05, 1200); },
    flap() { tone(330, 0.12, 'triangle', 0.05, 0, 260); },
    drop() { tone(520, 0.3, 'sine', 0.06, 0, 190); },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.08, i * 0.13));
    },
    click() { tone(660, 0.07, 'triangle', 0.05); },
  };

  return {
    ensure,
    update,
    cue(name) { if (cues[name]) cues[name](); },
    toggleMute() {
      muted = !muted;
      if (ctx && engineGain) {
        engineGain.gain.value = 0;
        windGain.gain.value = 0;
      }
      return muted;
    },
    get muted() { return muted; },
  };
}

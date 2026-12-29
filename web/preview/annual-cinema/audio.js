// Pure Web Audio API 108 BPM Hextech Spider-Verse Lo-Fi Synth Groove + Tactile Comic SFX (zero external files, 100% CSP-safe).
const CinemaAudio = (() => {
  let ctx = null;
  let master = null;
  let delayNode = null;
  let delayFeedback = null;
  let delayWet = null;
  let noiseBuf = null;
  let stepTimer = 0;
  let enabled = false;
  let unlocked = false;
  let stepIdx = 0;

  // 108 BPM -> 16th-note step = 138.89ms, 4-bar loop (64 steps)
  const STEP_MS = 138.89;
  const STEP_SEC = STEP_MS / 1000;

  // Stylish upbeat jazz-electronic progression (Spider-Verse / Persona chill-groove feel):
  // Bar 0: Em9  | Bar 1: Cmaj9 | Bar 2: Am9  | Bar 3: B7#5 -> Em9
  const bars = [
    { root: 82.41,  bass: [82.41, 123.47, 164.81], chord: [164.81, 196.00, 246.94, 293.66, 369.99], hook: [587.33, 659.25, 739.99, 659.25] },
    { root: 65.41,  bass: [65.41, 98.00,  130.81], chord: [130.81, 164.81, 196.00, 246.94, 293.66], hook: [493.88, 587.33, 659.25, 493.88] },
    { root: 55.00,  bass: [55.00, 82.41,  110.00], chord: [110.00, 164.81, 196.00, 246.94, 329.63], hook: [523.25, 587.33, 659.25, 783.99] },
    { root: 61.74,  bass: [61.74, 92.50,  123.47], chord: [123.47, 155.56, 196.00, 220.00, 311.13], hook: [739.99, 659.25, 587.33, 493.88] },
  ];

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);

    // Subtle warm tape-style echo bus for Rhodes chords & melody
    delayNode = ctx.createDelay(0.6);
    delayNode.delayTime.value = STEP_SEC * 3; // dotted-eighth groove echo
    delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.26;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1700;
    delayWet = ctx.createGain();
    delayWet.gain.value = 0.28;
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(master);

    // Reusable short white-noise buffer for crisp snare/hi-hat & comic tape rip
    const len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function playKick(t, accent = 1) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.085);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.26 * accent, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  function playSnare(t, vol = 0.11) {
    // Crisp bandpass noise snap
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.13);

    // Subtle rim body
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(135, t + 0.045);
    og.gain.setValueAtTime(vol * 0.55, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(og);
    og.connect(master);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  function playHat(t, vol = 0.032, open = false) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7800;
    const g = ctx.createGain();
    const dur = open ? 0.11 : 0.032;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function playBass(t, freq, dur = 0.24) {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    sub.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.02);
    sub.stop(t + dur + 0.02);
  }

  function playRhodesStab(t, notes, dur = 0.72, vol = 0.032) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2100, t);
    lp.frequency.exponentialRampToValueAtTime(780, t + dur);
    lp.connect(master);
    lp.connect(delayNode);

    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.detune.setValueAtTime((idx - 2) * 3, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }

  function playPluck(t, freq, vol = 0.042) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(650, t + 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    g.connect(delayNode);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  function tickStep() {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const barNum = Math.floor(stepIdx / 16) % bars.length;
    const s = stepIdx % 16;
    const bar = bars[barNum];
    // Slight hip-hop swing on odd 16th steps
    const swing = (s % 2 === 1) ? 0.014 : 0;
    const t = ctx.currentTime + 0.025 + swing;

    // Drum groove: warm boom-bap / lo-fi funk pocket
    if (s === 0 || s === 10 || (barNum % 2 === 1 && s === 7)) playKick(t, s === 0 ? 1 : 0.78);
    if (s === 4 || s === 12) playSnare(t, 0.095);
    if (s % 2 === 0) playHat(t, s % 4 === 2 ? 0.036 : 0.022, s === 14);
    else if (s === 3 || s === 11) playHat(t, 0.014, false);

    // Syncopated warm bassline
    if (s === 0) playBass(t, bar.bass[0], 0.34);
    else if (s === 6) playBass(t, bar.bass[1], 0.2);
    else if (s === 10) playBass(t, bar.bass[2], 0.24);
    else if (s === 14 && barNum === 3) playBass(t, bar.bass[1] * 1.12, 0.18);

    // Warm Rhodes chord stabs (offbeat bounce!)
    if (s === 0) playRhodesStab(t, bar.chord, 0.85, 0.032);
    else if (s === 6) playRhodesStab(t, bar.chord.slice(1), 0.36, 0.022);
    else if (s === 12) playRhodesStab(t, bar.chord.slice(1), 0.45, 0.02);

    // Catchy subtle pentatonic pluck hook on alternating bars
    if (s === 2) playPluck(t, bar.hook[0], 0.034);
    else if (s === 8) playPluck(t, bar.hook[1], 0.038);
    else if (s === 11 && barNum % 2 === 0) playPluck(t, bar.hook[2], 0.032);
    else if (s === 14 && barNum % 2 === 1) playPluck(t, bar.hook[3], 0.036);

    stepIdx = (stepIdx + 1) % (bars.length * 16);
  }

  function startLoop() {
    clearInterval(stepTimer);
    tickStep();
    stepTimer = setInterval(tickStep, STEP_MS);
  }

  function start() {
    const c = ensure();
    if (!c) return false;
    unlocked = true;
    enabled = true;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const now = c.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.linearRampToValueAtTime(0.68, now + 0.35);
    startLoop();
    chime('start');
    return true;
  }

  function setEnabled(next) {
    if (next) return start();
    enabled = false;
    clearInterval(stepTimer);
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    }
    return false;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  function tone(freq, dur, vol, type = 'sine', delay = 0, slideTo = 0) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function chime(kind) {
    if (!enabled || !unlocked || !ctx || ctx.state !== 'running') return;
    if (kind === 'start') {
      tone(329.63, 0.22, 0.07, 'triangle', 0);
      tone(493.88, 0.26, 0.07, 'triangle', 0.055);
      tone(659.25, 0.38, 0.08, 'sine', 0.11);
      tone(987.77, 0.5, 0.06, 'sine', 0.165);
    } else if (kind === 'step') {
      tone(360, 0.09, 0.032, 'triangle', 0, 520);
    } else if (kind === 'tick') {
      tone(820, 0.04, 0.03, 'triangle', 0);
    } else if (kind === 'reveal') {
      tone(392.0, 0.32, 0.075, 'triangle', 0);
      tone(587.33, 0.36, 0.075, 'triangle', 0.05);
      tone(783.99, 0.48, 0.08, 'sine', 0.1);
      tone(1174.66, 0.6, 0.06, 'sine', 0.15);
    } else if (kind === 'flip') {
      tone(480, 0.14, 0.05, 'triangle', 0, 860);
      tone(860, 0.18, 0.04, 'sine', 0.05);
    } else if (kind === 'peel') {
      // Crisp tape-tear noise sweep + bright reveal chime
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, ctx.currentTime);
        bp.frequency.exponentialRampToValueAtTime(3400, ctx.currentTime + 0.18);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start(ctx.currentTime);
        src.stop(ctx.currentTime + 0.22);
      }
      tone(659.25, 0.32, 0.065, 'triangle', 0.1);
      tone(987.77, 0.42, 0.06, 'sine', 0.16);
    }
  }

  return { start, toggle, setEnabled, chime, isEnabled: () => enabled };
})();

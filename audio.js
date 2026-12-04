// Call Home - sound. Everything here is synthesized live; there are no audio files.

const Sound = (() => {
  let ctx = null, master, sfxBus, musicBus, revIn, comp;
  let noiseBuf = null;
  let musicVol = 0.7, sfxVol = 0.9;
  let musicTimer = 0, chordIdx = 0, melodyTimer = 2, dripTimer = 3;
  let mood = "cave"; // cave | home
  let drone = null, tension = 0;

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = sfxVol; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = musicLevel(); musicBus.connect(master);

    // cave reverb: a long, dark, slightly uneven tail
    const len = Math.floor(ctx.sampleRate * 3.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const flutter = 1 + 0.25 * Math.sin(t * 37 + ch);
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) * flutter * (t < 0.012 ? t / 0.012 : 1);
      }
    }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    const revLP = ctx.createBiquadFilter(); revLP.type = "lowpass"; revLP.frequency.value = 3800;
    revIn = ctx.createGain(); revIn.gain.value = 0.55;
    revIn.connect(conv); conv.connect(revLP); revLP.connect(sfxBus);
    // music gets its own send so the volume slider still works
    const musicRev = ctx.createGain(); musicRev.gain.value = 0.5;
    musicBus._rev = musicRev;
    const conv2 = ctx.createConvolver(); conv2.buffer = ir;
    musicRev.connect(conv2); conv2.connect(musicBus);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // the low drone that creeps in when something is hunting you
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 260; lp.Q.value = 2;
    const trem = ctx.createGain(); trem.gain.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 3.1;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.3;
    lfo.connect(lfoAmt); lfoAmt.connect(trem.gain);
    for (const [f, type] of [[36.71, "sawtooth"], [55, "sawtooth"], [73.42, "triangle"]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 12;
      o.connect(lp); o.start();
    }
    lp.connect(trem); trem.connect(g); g.connect(sfxBus);
    const wet = ctx.createGain(); wet.gain.value = 0.3; g.connect(wet); wet.connect(revIn);
    lfo.start();
    drone = g;
  }

  const ready = () => ctx && ctx.state === "running";
  const now = () => ctx.currentTime;
  const musicLevel = () => musicVol * 0.55 * (1 - 0.55 * tension);

  function out(node, pan, wet) {
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    node.connect(p); p.connect(sfxBus);
    if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; p.connect(w); w.connect(revIn); }
  }

  function chirp(t, f0, f1, dur, vol, pan, lp, wet) {
    if (vol < 0.002) return;
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = Math.max(400, lp);
    o.connect(g); g.connect(f); out(f, pan, wet);
    o.start(t); o.stop(t + dur + 0.08);
  }

  function noise(t, dur, vol, type, freq, q, pan, wet, attack) {
    if (vol < 0.002) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7;
    const g = ctx.createGain();
    const a = attack || 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
    s.connect(f); f.connect(g); out(g, pan, wet);
    s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
  }

  function tone(t, freq, type, vol, attack, decay, pan, wet, lp) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    let node = g;
    if (lp) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; g.connect(f); node = f; }
    o.connect(g); out(node, pan, wet);
    o.start(t); o.stop(t + attack + decay + 0.05);
    return o;
  }

  // ---- game sounds ----

  // The call, and the echoes that come back from each direction.
  // sectors: [{angle, dist}] nearest wall per direction
  function call(strength, range, sectors) {
    if (!ready()) return;
    const t = now();
    const v = 0.16 + 0.22 * strength;
    chirp(t, 3600, 1700, 0.05 + 0.03 * strength, v, 0, 9000, 0.18);
    chirp(t + 0.012, 5200, 2600, 0.03, v * 0.35, 0, 9000, 0.1);
    for (const s of sectors) {
      if (!isFinite(s.dist)) continue;
      const k = 1 - s.dist / range;
      if (k <= 0) continue;
      const delay = 0.05 + s.dist / 620;
      const pan = Math.cos(s.angle) * 0.9;
      chirp(t + delay, 3300, 1600, 0.05, v * 0.55 * Math.pow(k, 1.3), pan, 7000 - s.dist * 11, 0.45);
      // second, softer reflection
      chirp(t + delay * 1.9 + 0.02, 3000, 1500, 0.045, v * 0.2 * Math.pow(k, 2), -pan * 0.6, 4200 - s.dist * 8, 0.6);
    }
  }

  function mother(dx, dy, louder) {
    if (!ready()) return;
    const t = now();
    const d = Math.hypot(dx, dy);
    const k = Math.max(0, 1 - d / 1400);
    const vol = (0.04 + 0.16 * k * k) * (louder ? 2 : 1);
    const pan = Math.max(-1, Math.min(1, dx / 500)) * 0.85;
    const lp = 1300 + 5200 * k;
    const note = (t0, a, b, dur) => {
      const o = ctx.createOscillator(); o.type = "sine";
      const lfo = ctx.createOscillator(); lfo.frequency.value = 11;
      const lg = ctx.createGain(); lg.gain.value = 55;
      lfo.connect(lg); lg.connect(o.frequency);
      o.frequency.setValueAtTime(a, t0); o.frequency.exponentialRampToValueAtTime(b, t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.08);
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp;
      o.connect(g); g.connect(f); out(f, pan, 0.85);
      o.start(t0); lfo.start(t0); o.stop(t0 + dur + 0.1); lfo.stop(t0 + dur + 0.1);
    };
    note(t, 1850, 2350, 0.17);
    note(t + 0.26, 2200, 1750, 0.24);
    if (louder) note(t + 0.62, 1900, 2500, 0.3);
  }

  function bump(vol, pan) {
    if (!ready()) return;
    const t = now();
    noise(t, 0.07, 0.35 * vol, "lowpass", 380, 1, pan, 0.4);
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); out(g, pan, 0.3); o.start(t); o.stop(t + 0.2);
    // a few grains of grit falling
    for (let i = 0; i < 3; i++) noise(t + 0.08 + Math.random() * 0.3, 0.015, 0.05 * vol, "highpass", 3000, 1, pan + (Math.random() - 0.5) * 0.3, 0.6);
  }

  function wing(vol) {
    if (!ready() || vol < 0.05) return;
    noise(now(), 0.05, 0.028 * vol, "bandpass", 650 + Math.random() * 250, 0.9, (Math.random() - 0.5) * 0.2, 0.15, 0.012);
  }

  function growl(vol, pan) {
    if (!ready() || vol < 0.01) return;
    const t = now();
    const o = ctx.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(42, t); o.frequency.linearRampToValueAtTime(66, t + 0.5); o.frequency.linearRampToValueAtTime(50, t + 1.1);
    const o2 = ctx.createOscillator(); o2.type = "sawtooth"; o2.frequency.value = 44.6;
    const f = ctx.createBiquadFilter(); f.type = "lowpass";
    f.frequency.setValueAtTime(180, t); f.frequency.linearRampToValueAtTime(720, t + 0.45); f.frequency.linearRampToValueAtTime(240, t + 1.2);
    f.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    o.connect(f); o2.connect(f); f.connect(g); out(g, pan, 0.55);
    o.start(t); o2.start(t); o.stop(t + 1.4); o2.stop(t + 1.4);
    noise(t + 0.05, 0.9, 0.12 * vol, "bandpass", 260, 3, pan, 0.5, 0.3);
  }

  function click(vol, pan) {
    if (!ready() || vol < 0.01) return;
    const t = now();
    noise(t, 0.008, 0.25 * vol, "highpass", 2400, 2, pan, 0.35);
    noise(t + 0.045, 0.008, 0.18 * vol, "highpass", 2800, 2, pan, 0.35);
  }

  function breath(vol, pan) {
    if (!ready() || vol < 0.008) return;
    const t = now();
    noise(t, 1.0, 0.07 * vol, "bandpass", 340, 1.2, pan, 0.4, 0.9);
    noise(t + 1.5, 1.2, 0.05 * vol, "bandpass", 280, 1.2, pan, 0.4, 0.2);
  }

  // your own heart, when something is close. The click on top is so laptop speakers can carry it.
  function heart(vol) {
    if (!ready() || vol < 0.02) return;
    const t = now();
    for (const [dt, v] of [[0, 1], [0.17, 0.65]]) {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(70, t + dt); o.frequency.exponentialRampToValueAtTime(42, t + dt + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.42 * vol * v, t + dt + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.2);
      o.connect(g); out(g, 0, 0.08); o.start(t + dt); o.stop(t + dt + 0.25);
      noise(t + dt, 0.03, 0.09 * vol * v, "lowpass", 900, 0.8, 0, 0.05);
    }
  }

  // what the memories sound like from far away: two notes she used to hum
  function hum(vol, pan) {
    if (!ready() || vol < 0.01) return;
    const t = now();
    const v = 0.09 * vol;
    const sing = (t0, m, dur) => {
      const o = tone(t0, mtof(m), "sine", v, 0.18, dur, pan, 0.65, 1800);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
      const la = ctx.createGain(); la.gain.value = 4;
      lfo.connect(la); la.connect(o.frequency); lfo.start(t0); lfo.stop(t0 + dur + 0.3);
      tone(t0, mtof(m) * 2, "triangle", v * 0.12, 0.2, dur * 0.8, pan, 0.65, 2400);
    };
    sing(t, 67, 0.55);
    sing(t + 0.62, 64, 0.9);
  }

  // one, two, three, four. The tune she counted you with.
  function lullaby(delay) {
    if (!ready()) return;
    const t = now() + (delay || 0);
    [74, 78, 81, 86].forEach((m, i) => {
      const s = t + i * 0.48;
      tone(s, mtof(m), "sine", 0.08, 0.008, 2.2, (i - 1.5) * 0.15, 0.7);
      tone(s, mtof(m) * 3.01, "sine", 0.012, 0.004, 0.6, (i - 1.5) * 0.15, 0.7);
    });
  }

  // a sibling, somewhere out in the open, answering
  function kid(vol, pan) {
    if (!ready() || vol < 0.01) return;
    const t = now(), v = 0.05 + 0.12 * Math.min(1, vol);
    chirp(t, 3000, 3700, 0.07, v, pan, 8000, 0.6);
    chirp(t + 0.12, 3500, 2900, 0.08, v * 0.8, pan, 8000, 0.6);
  }

  function chime() {
    if (!ready()) return;
    const t = now();
    [[76, 0.12], [83, 0.08], [88, 0.05]].forEach(([m, v], i) => tone(t + i * 0.07, mtof(m), "sine", v, 0.01, 2.2, 0, 0.7));
  }

  function caught() {
    if (!ready()) return;
    const t = now();
    growl(1.3, 0);
    noise(t, 0.6, 0.3, "lowpass", 500, 2, 0, 0.6, 0.02);
    [50, 51].forEach(m => tone(t, mtof(m), "triangle", 0.1, 0.1, 1.7, 0, 0.6));
  }

  function arrive() {
    if (!ready()) return;
    const t = now();
    [62, 66, 69, 74, 78].forEach((m, i) => tone(t + i * 0.11, mtof(m), "triangle", 0.07, 0.02, 2.4, (i - 2) * 0.2, 0.7));
  }

  function drip() {
    if (!ready()) return;
    const f = 1500 + Math.random() * 1600;
    chirp(now(), f, f * 0.55, 0.04, 0.03 + Math.random() * 0.05, (Math.random() - 0.5) * 1.6, 8000, 1.0);
  }

  // ---- music: slow pad, sparse notes ----
  const CHORDS = {
    cave: [[50, 53, 57, 64], [46, 50, 53, 57], [41, 48, 53, 57], [48, 52, 55, 62]],
    home: [[50, 54, 57, 64], [47, 50, 54, 59], [43, 50, 55, 59], [45, 52, 57, 61]]
  };
  const SCALE = { cave: [62, 65, 67, 69, 72, 74, 77], home: [62, 64, 66, 69, 71, 74, 78] };

  function padChord(notes, dur) {
    const t = now();
    for (const m of notes) {
      for (const det of [-5, 6]) {
        const o = ctx.createOscillator(); o.type = "triangle";
        o.frequency.value = mtof(m - 12); o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.035, t + 2.8);
        g.gain.setValueAtTime(0.035, t + dur - 1.5);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 2.5);
        const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 720;
        o.connect(g); g.connect(f); f.connect(musicBus); f.connect(musicBus._rev);
        o.start(t); o.stop(t + dur + 2.6);
      }
    }
  }

  function melodyNote() {
    const sc = SCALE[mood];
    const m = sc[Math.floor(Math.random() * sc.length)];
    const t = now();
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = mtof(m);
    const o2 = ctx.createOscillator(); o2.type = "sine"; o2.frequency.value = mtof(m) * 3.01;
    const g = ctx.createGain(); const g2 = ctx.createGain(); g2.gain.value = 0.12;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    o.connect(g); o2.connect(g2); g2.connect(g);
    g.connect(musicBus); g.connect(musicBus._rev);
    o.start(t); o2.start(t); o.stop(t + 3); o2.stop(t + 3);
  }

  function tick(dt, playing) {
    if (!ready()) return;
    musicTimer -= dt;
    if (musicTimer <= 0) {
      const ch = CHORDS[mood];
      padChord(ch[chordIdx % ch.length], 9);
      chordIdx++;
      musicTimer = 9;
    }
    melodyTimer -= dt;
    if (melodyTimer <= 0) {
      // the melody goes quiet when you're being hunted
      if (Math.random() < 0.7 * (1 - tension)) melodyNote();
      melodyTimer = 1.4 + Math.random() * 3.2;
    }
    if (playing) {
      dripTimer -= dt;
      if (dripTimer <= 0) { drip(); dripTimer = 1.2 + Math.random() * 4; }
    }
  }

  function setTension(x) {
    tension = Math.max(0, Math.min(1, x));
    if (!ctx) return;
    const t = now();
    drone.gain.setTargetAtTime(0.075 * tension, t, 0.35);
    musicBus.gain.setTargetAtTime(musicLevel(), t, 0.5);
  }
  function setMood(m) { if (m !== mood) { mood = m; chordIdx = 0; musicTimer = 0.5; } }
  function setMusic(v) { musicVol = v; if (musicBus) musicBus.gain.setTargetAtTime(musicLevel(), now(), 0.05); }
  function setSfx(v) { sfxVol = v; if (sfxBus) sfxBus.gain.value = v; }

  return {
    init, call, mother, bump, wing, growl, click, breath, heart, hum, lullaby, kid, chime, caught, arrive, drip,
    tick, setMood, setTension, setMusic, setSfx,
    get music() { return musicVol; }, get sfx() { return sfxVol; }, get running() { return ready(); }
  };
})();

// Web Audio API procedural SFX (100% offline, instant on iOS Safari & Desktop)
let ctx = null;
let sfxEnabled = (() => {
  const saved = localStorage.getItem("spy_sound_enabled");
  return saved === null ? true : saved === "true";
})();

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

// Auto-unlock audio on first user gesture (required by iOS Safari)
function unlockOnce() {
  const c = getCtx();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}
["pointerdown", "touchstart", "click"].forEach((ev) => {
  window.addEventListener(ev, unlockOnce, { passive: true });
});

export function isSoundEnabled() {
  return sfxEnabled;
}

export function setSoundEnabled(val) {
  sfxEnabled = Boolean(val);
  localStorage.setItem("spy_sound_enabled", String(sfxEnabled));
}

function playRichNote(ac, startAt, freq, dur, gainPeak, darker = false) {
  const master = ac.createGain();
  master.gain.setValueAtTime(0.0001, startAt);
  master.gain.linearRampToValueAtTime(gainPeak, startAt + 0.012);
  master.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
  master.connect(ac.destination);

  const partials = darker
    ? [
        [1.0, 0.72, "triangle"],
        [2.0, 0.18, "sine"],
        [1.5, 0.08, "sine"],
      ]
    : [
        [1.0, 0.65, "triangle"],
        [2.0, 0.24, "sine"],
        [3.0, 0.08, "sine"],
      ];

  partials.forEach(([mult, amp, type]) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * mult, startAt);
    g.gain.setValueAtTime(amp, startAt);
    osc.connect(g);
    g.connect(master);
    osc.start(startAt);
    osc.stop(startAt + dur + 0.02);
  });
}

export function playCardFlip() {
  if (!sfxEnabled) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    // Soft paper whoosh (bandpass noise)
    const len = Math.floor(ac.sampleRate * 0.14);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(Math.sin((Math.PI * i) / len), 1.4);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(2100, now + 0.13);
    filter.Q.value = 1.1;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.32, now);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(now);

    // Soft snap click
    const snap = ac.createOscillator();
    const sg = ac.createGain();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(520, now + 0.035);
    snap.frequency.exponentialRampToValueAtTime(190, now + 0.095);
    sg.gain.setValueAtTime(0.0001, now + 0.035);
    sg.gain.linearRampToValueAtTime(0.16, now + 0.042);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    snap.connect(sg);
    sg.connect(ac.destination);
    snap.start(now + 0.035);
    snap.stop(now + 0.11);
  } catch {}
}

export function playCardToDeck() {
  if (!sfxEnabled) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    // 1) Soft paper slide onto card stack
    const len = Math.floor(ac.sampleRate * 0.14);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(Math.sin((Math.PI * i) / len), 1.2);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1100, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.13);
    bp.Q.value = 1.4;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.38, now);
    src.connect(bp);
    bp.connect(g);
    g.connect(ac.destination);
    src.start(now);

    // 2) Muted deck stack thud at 88ms
    const thud = ac.createOscillator();
    const tg = ac.createGain();
    thud.type = "sine";
    thud.frequency.setValueAtTime(165, now + 0.088);
    thud.frequency.exponentialRampToValueAtTime(85, now + 0.18);
    tg.gain.setValueAtTime(0.0001, now + 0.088);
    tg.gain.linearRampToValueAtTime(0.28, now + 0.095);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    thud.connect(tg);
    tg.connect(ac.destination);
    thud.start(now + 0.088);
    thud.stop(now + 0.20);

    // 3) Subtle crisp card-edge alignment tap at 112ms
    const edge = ac.createOscillator();
    const eg = ac.createGain();
    edge.type = "triangle";
    edge.frequency.setValueAtTime(880, now + 0.112);
    eg.gain.setValueAtTime(0.0001, now + 0.112);
    eg.gain.linearRampToValueAtTime(0.07, now + 0.116);
    eg.gain.exponentialRampToValueAtTime(0.0001, now + 0.155);
    edge.connect(eg);
    eg.connect(ac.destination);
    edge.start(now + 0.112);
    edge.stop(now + 0.16);
  } catch {}
}

export function playGameStart() {
  if (!sfxEnabled) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    playRichNote(ac, t + 0.0, 293.66, 0.55, 0.22); // D4
    playRichNote(ac, t + 0.09, 440.0, 0.50, 0.24); // A4
    playRichNote(ac, t + 0.18, 587.33, 0.44, 0.28); // D5
    playRichNote(ac, t + 0.28, 739.99, 0.38, 0.26); // F#5
  } catch {}
}

export function playVictory() {
  if (!sfxEnabled) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    playRichNote(ac, t + 0.0, 523.25, 0.42, 0.22); // C5
    playRichNote(ac, t + 0.10, 659.25, 0.42, 0.24); // E5
    playRichNote(ac, t + 0.20, 783.99, 0.46, 0.26); // G5
    playRichNote(ac, t + 0.32, 1046.5, 0.62, 0.30); // C6
    playRichNote(ac, t + 0.32, 523.25, 0.62, 0.15);
    playRichNote(ac, t + 0.32, 659.25, 0.62, 0.13);
    playRichNote(ac, t + 0.32, 783.99, 0.62, 0.14);
  } catch {}
}

export function playDefeat() {
  if (!sfxEnabled) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    playRichNote(ac, t + 0.0, 311.13, 0.28, 0.24, true); // Eb4
    playRichNote(ac, t + 0.18, 293.66, 0.28, 0.23, true); // D4
    playRichNote(ac, t + 0.36, 261.63, 0.32, 0.22, true); // C4
    playRichNote(ac, t + 0.54, 196.0, 0.45, 0.28, true); // G3
    playRichNote(ac, t + 0.54, 155.56, 0.45, 0.18, true); // Eb3
  } catch {}
}

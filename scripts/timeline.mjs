// Timeline: when each scene starts and how long it lasts, from the voice data.
// Pure and import-free on purpose: render.mjs inlines this file into the tour page (it strips the
// `export ` keywords), so the page, render and export all share one source of truth.

// Words per second used when a scene has no (fresh) voice. Matches the 2.3 wps in the story limits.
const WORDS_PER_SECOND = 2.3;

// Spread a narration's words over a duration, weighted by letter count. Used by voice.mjs for
// voice.json and by the page when a scene has no recorded voice.
export function wordTimings(text, durationSec) {
  const ws = String(text).trim().split(/\s+/).filter(Boolean);
  if (!ws.length) return [];
  const weight = ws.map((w) => (w.match(/\p{L}/gu) || []).length + 2);
  const total = weight.reduce((a, b) => a + b, 0);
  const first = 0.15;
  const span = Math.max(0, durationSec - 0.2 - first); // last word starts no later than duration - 0.2
  let acc = 0;
  return ws.map((w, i) => {
    const t = first + (acc / total) * span;
    acc += weight[i];
    return { w, t: Math.round(t * 1000) / 1000 };
  });
}

// The word that marks a part's moment in the parts scene: the longest word of its label,
// lower-cased, letters and digits only. The page lights the part when a narration word starts with it.
export function partKey(label) {
  return String(label || '').split(/\s+/).map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
    .sort((a, b) => b.length - a.length)[0] || '';
}

export function wordCount(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

// Same value as voice.mjs narrationHash (sha256 of "voice\ntext", first 16 hex chars), written
// without node:crypto so this file has no imports.
export function hashNarration(voiceId, text) {
  const bytes = new TextEncoder().encode(`${voiceId}\n${text}`);
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(padded.length - 4, bits >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('').slice(0, 16);
}

// Is this scene's recorded voice still for the narration as written now?
export function voiceIsFresh(scene, voice) {
  const v = voice && voice.scenes && voice.scenes[scene.id];
  return !!(v && Number.isFinite(v.duration) && v.duration > 0 && v.hash === hashNarration(voice.voice, scene.narration));
}

// [{ id, start, duration, audio }] — duration is the voiced length when the voice is fresh,
// otherwise words / 2.3; each scene starts after the previous one plus `pause` seconds.
export function timeline(scenes, voice, pause = 0.8) {
  let at = 0;
  return scenes.map((s) => {
    const audio = voiceIsFresh(s, voice);
    const duration = audio ? voice.scenes[s.id].duration : Math.round((wordCount(s.narration) / WORDS_PER_SECOND) * 1000) / 1000;
    const item = { id: s.id, start: Math.round(at * 1000) / 1000, duration, audio };
    at += duration + pause;
    return item;
  });
}

// Total length in seconds: the end of the last scene (pauses between scenes included).
export function timelineLength(tl) {
  if (!tl.length) return 0;
  const last = tl[tl.length - 1];
  return Math.round((last.start + last.duration) * 1000) / 1000;
}

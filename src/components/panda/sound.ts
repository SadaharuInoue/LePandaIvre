// まんぷくパンダ坂 — 効果音
// 音声ファイルは使わず、Web Audio API でその場で合成する。
// ブラウザの自動再生制限があるため、AudioContext は最初のユーザー操作時に作る。

import type { Sfx } from "./engine";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;
const lastPlayed: Partial<Record<Sfx | "start", number>> = {};

export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.35;
}

// ユーザー操作（クリック・キー入力）の中で呼ぶ
export function unlockAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.35;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
}

function tone(
  type: OscillatorType,
  f0: number,
  f1: number,
  start: number,
  dur: number,
  vol: number,
) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(start: number, dur: number, vol: number, freq: number, q = 1) {
  if (!ctx || !master || !noiseBuf) return;
  const t = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.2), t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
}

const NOTE = (semi: number) => 523.25 * Math.pow(2, semi / 12); // C5 基準

// combo: 連続成功数（すり抜け・岩砕きの音程が上がっていく）
export function playSfx(name: Sfx | "start", combo = 0) {
  if (!ctx || muted) return;
  // 同じ音が同時に大量に鳴らないよう間引く
  const now = ctx.currentTime;
  if (now - (lastPlayed[name] ?? -1) < 0.04) return;
  lastPlayed[name] = now;

  const up = Math.min(12, combo); // コンボで最大1オクターブ上がる
  switch (name) {
    case "eat": {
      // もぐっ：短いポップ音
      const f = 620 + Math.random() * 120;
      tone("triangle", f, f * 1.8, 0, 0.08, 0.5);
      break;
    }
    case "gold":
      // キラキラのアルペジオ
      [0, 4, 7, 12, 16].forEach((s, i) => tone("square", NOTE(s), NOTE(s), i * 0.06, 0.14, 0.18));
      tone("sine", NOTE(24), NOTE(24), 0.3, 0.3, 0.2);
      break;
    case "chili":
      // シュワッと縮む下降音
      tone("sawtooth", 900, 120, 0, 0.35, 0.2);
      noise(0, 0.3, 0.25, 4000, 0.7);
      break;
    case "smash":
      // ドカン：低いドスン＋砕ける雑音
      tone("sine", 160, 45, 0, 0.25, 0.8);
      noise(0, 0.28, 0.6, 2500 + up * 150);
      tone("square", NOTE(up), NOTE(up), 0.02, 0.07, 0.08);
      break;
    case "hurt":
      // ボヨン：ぶつかって跳ね返る音
      tone("square", 420, 90, 0, 0.3, 0.25);
      tone("sine", 220, 60, 0.05, 0.3, 0.4);
      break;
    case "pass":
      // すり抜け：コンボで上がる2音チャイム
      tone("triangle", NOTE(up), NOTE(up), 0, 0.1, 0.35);
      tone("triangle", NOTE(up + 7), NOTE(up + 7), 0.07, 0.16, 0.35);
      break;
    case "over":
      // ごちそうさま：ゆっくり下がるメロディ
      [7, 4, 0, -5].forEach((s, i) => tone("triangle", NOTE(s), NOTE(s), 0.25 + i * 0.18, 0.22, 0.3));
      break;
    case "start":
      // ころころ転がりだす上昇音
      [0, 2, 4, 7].forEach((s, i) => tone("triangle", NOTE(s - 12), NOTE(s - 12), i * 0.05, 0.1, 0.3));
      break;
  }
}

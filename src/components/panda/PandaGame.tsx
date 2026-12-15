"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createGame, draw, step, H, W, type GameState, type Input } from "./engine";
import { playSfx, setMuted, unlockAudio } from "./sound";

type Screen = "title" | "playing" | "paused" | "over";

const BEST_KEY = "manpuku-panda-best";
const MUTE_KEY = "manpuku-panda-muted";

export default function PandaGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameState>(createGame());
  const inputRef = useRef<Input>({ left: false, right: false });
  const screenRef = useRef<Screen>("title");
  const [screen, setScreenState] = useState<Screen>("title");
  const [result, setResult] = useState({ score: 0, smashed: 0, eaten: 0, best: 0, newBest: false });
  const [best, setBest] = useState(0);
  const [muted, setMutedState] = useState(false);

  const toggleMute = useCallback(() => {
    setMutedState((m) => {
      const next = !m;
      setMuted(next);
      localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      if (!next) {
        unlockAudio();
        playSfx("eat");
      }
      return next;
    });
  }, []);

  const setScreen = useCallback((s: Screen) => {
    screenRef.current = s;
    setScreenState(s);
  }, []);

  useEffect(() => {
    setBest(Number(localStorage.getItem(BEST_KEY) ?? 0));
    const m = localStorage.getItem(MUTE_KEY) === "1";
    setMutedState(m);
    setMuted(m);
  }, []);

  const start = useCallback(() => {
    gameRef.current = createGame();
    unlockAudio();
    playSfx("start");
    setScreen("playing");
  }, [setScreen]);

  // ゲームループ
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      if (screenRef.current === "playing") {
        step(g, dt, inputRef.current);
        for (const s of g.sfx) playSfx(s, g.combo);
        g.sfx.length = 0;
        if (g.over) {
          const prev = Number(localStorage.getItem(BEST_KEY) ?? 0);
          const newBest = g.score > prev;
          if (newBest) localStorage.setItem(BEST_KEY, String(g.score));
          setBest(Math.max(prev, g.score));
          setResult({
            score: g.score,
            smashed: g.smashed,
            eaten: g.eaten,
            best: Math.max(prev, g.score),
            newBest,
          });
          setScreen("over");
        }
      }
      draw(ctx, g);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [setScreen]);

  // キーボード
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key;
      unlockAudio();
      if (k === "m" || k === "M") {
        toggleMute();
        return;
      }
      if (k === "ArrowLeft" || k === "a" || k === "A") {
        inputRef.current.left = true;
        gameRef.current.targetX = null;
        e.preventDefault();
      } else if (k === "ArrowRight" || k === "d" || k === "D") {
        inputRef.current.right = true;
        gameRef.current.targetX = null;
        e.preventDefault();
      } else if (k === " " || k === "Enter") {
        e.preventDefault();
        const s = screenRef.current;
        if (s === "title" || s === "over") start();
        else if (s === "playing") setScreen("paused");
        else if (s === "paused") setScreen("playing");
      } else if (k === "Escape" || k === "p" || k === "P") {
        if (screenRef.current === "playing") setScreen("paused");
        else if (screenRef.current === "paused") setScreen("playing");
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "ArrowLeft" || k === "a" || k === "A") inputRef.current.left = false;
      if (k === "ArrowRight" || k === "d" || k === "D") inputRef.current.right = false;
    };
    const blur = () => {
      inputRef.current = { left: false, right: false };
      if (screenRef.current === "playing") setScreen("paused");
    };
    const vis = () => {
      if (document.hidden) blur();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [start, setScreen, toggleMute]);

  // タッチ／マウス：指の位置にパンダが寄っていく
  function pointerX(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - rect.left) / rect.width) * W;
  }
  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (screenRef.current !== "playing") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gameRef.current.targetX = pointerX(e);
  }
  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (screenRef.current !== "playing") return;
    if (e.pointerType === "mouse" || e.buttons > 0) gameRef.current.targetX = pointerX(e);
  }
  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType !== "mouse") gameRef.current.targetX = null;
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-8">
      <div className="mb-5 text-center">
        <h1 className="text-2xl font-bold sm:text-3xl">🐼 まんぷくパンダ坂</h1>
        <p className="mt-2 text-sm text-muted">
          食べれば強い。でも太れば通れない。
        </p>
      </div>

      <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-start lg:justify-center">
        <div
          className="relative w-full max-w-[360px] overflow-hidden rounded-2xl border border-line shadow-lg"
          style={{ aspectRatio: `${W} / ${H}` }}
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full touch-none select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-label="まんぷくパンダ坂のゲーム画面"
          />

          <button
            onClick={toggleMute}
            className="absolute left-2 top-12 z-10 rounded-full bg-black/40 px-3 py-1 text-xs font-bold text-white"
            aria-label={muted ? "効果音をオンにする" : "効果音をオフにする"}
            aria-pressed={!muted}
          >
            {muted ? "🔇" : "🔊"}
          </button>

          {screen === "playing" && (
            <button
              onClick={() => setScreen("paused")}
              className="absolute right-2 top-12 rounded-full bg-black/40 px-3 py-1 text-xs font-bold text-white"
              aria-label="一時停止"
            >
              ❚❚
            </button>
          )}

          {screen === "title" && (
            <Overlay>
              <div className="text-6xl">🐼</div>
              <h2 className="mt-3 text-2xl font-bold">まんぷくパンダ坂</h2>
              <p className="mt-3 text-sm leading-relaxed">
                笹を食べて大きくなれば岩を砕ける。
                <br />
                でも太りすぎると生け垣のすき間を通れない！
              </p>
              <StartButton onClick={start}>転がりはじめる</StartButton>
              {best > 0 && <p className="mt-3 text-xs opacity-80">ベスト {best.toLocaleString()}</p>}
            </Overlay>
          )}

          {screen === "paused" && (
            <Overlay>
              <h2 className="text-2xl font-bold">ひとやすみ</h2>
              <StartButton onClick={() => setScreen("playing")}>つづける</StartButton>
              <button onClick={start} className="mt-3 text-sm underline opacity-80">
                はじめから
              </button>
            </Overlay>
          )}

          {screen === "over" && (
            <Overlay>
              <div className="text-5xl">😵</div>
              <h2 className="mt-2 text-2xl font-bold">ごちそうさま</h2>
              <p className="mt-4 text-4xl font-black tabular-nums">{result.score.toLocaleString()}</p>
              {result.newBest ? (
                <p className="mt-1 text-sm font-bold text-yellow-300">ベスト更新！</p>
              ) : (
                <p className="mt-1 text-xs opacity-80">ベスト {result.best.toLocaleString()}</p>
              )}
              <p className="mt-3 text-sm">
                笹 {result.eaten} 本 ／ 砕いた岩 {result.smashed} 個
              </p>
              <p className="mt-1 text-xs opacity-80">{rank(result.score)}</p>
              <StartButton onClick={start}>もう一回</StartButton>
            </Overlay>
          )}
        </div>

        <aside className="w-full max-w-[360px] rounded-2xl border border-line bg-card p-5 text-sm leading-relaxed">
          <h2 className="font-bold">あそびかた</h2>
          <ul className="mt-3 space-y-2">
            <li>
              <b>操作：</b>スマホは画面をなぞる、PCは ← → キー（またはマウス）。スペースで一時停止、M で効果音のオン／オフ。
            </li>
            <li>
              🎋 <b>笹</b>：食べると大きくなる。パンダは時間がたつと消化して少しずつ縮む。
            </li>
            <li>
              🪨 <b>岩</b>：自分より小さければ砕いてポイント。大きい岩（✕印）にぶつかるとダメージ。
            </li>
            <li>
              🌳 <b>生け垣</b>：すき間を抜けるとボーナス。点線が<span className="font-bold text-red-500">赤</span>
              なら今のサイズでは通れない。
            </li>
            <li>
              🌶️ <b>唐辛子</b>：ぐっと縮む。太りすぎたときの非常食。
            </li>
            <li>
              ✨ <b>金の笹</b>：大きくなって、ハートも1つ回復。
            </li>
          </ul>
          <p className="mt-4 text-xs text-muted">
            岩を砕く・すき間を抜けるを続けるとコンボで得点が倍増。大きいほど曲がりにくいのにも注意。
          </p>
        </aside>
      </div>
    </section>
  );
}

function rank(score: number) {
  if (score >= 20000) return "称号：坂の主（ぬし）";
  if (score >= 10000) return "称号：転がりの達人";
  if (score >= 5000) return "称号：まんぷく上級者";
  if (score >= 2000) return "称号：食べざかり";
  return "称号：こパンダ";
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 px-6 text-center text-white backdrop-blur-[2px]">
      {children}
    </div>
  );
}

function StartButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      autoFocus
      className="mt-6 rounded-full bg-accent px-8 py-3 text-base font-bold text-accent-contrast shadow transition hover:scale-105"
    >
      {children}
    </button>
  );
}

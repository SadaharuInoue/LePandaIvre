// まんぷくパンダ坂 — ゲームロジックと描画
// 坂を転がり落ちるパンダを左右に操作する。
// 笹を食べると大きくなり、自分より小さい岩は砕ける。
// ただし大きくなりすぎると、生け垣のすき間を通れない。
// パンダは時間とともに消化して少しずつ小さくなる。

export const W = 360;
export const H = 640;

const PANDA_Y = H * 0.72;
const R_MIN = 12;
const R_MAX = 44;
const R_START = 18;
const DIGEST_PER_SEC = 0.55;
const SPEED_START = 170;
const SPEED_MAX = 520;
const SPEED_GAIN = 5.5; // px/s を毎秒
const INVULN_SEC = 1.6;

type Kind = "bamboo" | "gold" | "chili" | "rock" | "hedge";

type Obj = {
  kind: Kind;
  x: number;
  y: number;
  r: number; // bamboo/chili/rock の半径
  gapL?: number; // hedge のすき間（左端）
  gapR?: number; // hedge のすき間（右端）
  done?: boolean;
  spin?: number;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
};

export type Sfx = "eat" | "gold" | "chili" | "smash" | "hurt" | "pass" | "over";

type Popup = { x: number; y: number; text: string; life: number; color: string };

export type GameState = {
  x: number;
  vx: number;
  r: number;
  targetX: number | null;
  roll: number;
  speed: number;
  dist: number;
  nextSpawn: number;
  objs: Obj[];
  particles: Particle[];
  popups: Popup[];
  score: number;
  bonus: number;
  combo: number;
  lives: number;
  invuln: number;
  shake: number;
  time: number;
  over: boolean;
  smashed: number;
  sfx: Sfx[]; // このフレームで鳴らす効果音（呼び出し側が取り出して空にする）
  eaten: number;
};

export type Input = { left: boolean; right: boolean };

export function createGame(): GameState {
  return {
    x: W / 2,
    vx: 0,
    r: R_START,
    targetX: null,
    roll: 0,
    speed: SPEED_START,
    dist: 0,
    nextSpawn: 260,
    objs: [],
    particles: [],
    popups: [],
    score: 0,
    bonus: 0,
    combo: 0,
    lives: 3,
    invuln: 0,
    shake: 0,
    time: 0,
    over: false,
    smashed: 0,
    sfx: [],
    eaten: 0,
  };
}

function rand(a: number, b: number) {
  return a + Math.random() * (b - a);
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

// ---- 出現パターン ----
function spawnRow(g: GameState) {
  const y = -60;
  const level = Math.min(1, g.dist / 30000); // 0→1 で難しくなる
  const roll = Math.random();

  if (roll < 0.22 + level * 0.1 && g.dist > 1200) {
    // 生け垣：すき間の幅はパンダのサイズ管理を試す
    const gap = rand(46, 120 - level * 30);
    const cx = rand(gap / 2 + 10, W - gap / 2 - 10);
    g.objs.push({ kind: "hedge", x: 0, y, r: 14, gapL: cx - gap / 2, gapR: cx + gap / 2 });
    // すき間の先にごほうびの笹
    if (Math.random() < 0.6) g.objs.push({ kind: "bamboo", x: cx, y: y - 70, r: 11 });
    return;
  }

  if (roll < 0.55) {
    // 岩：小〜大
    const count = Math.random() < 0.35 + level * 0.3 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      g.objs.push({
        kind: "rock",
        x: rand(30, W - 30),
        y: y - i * rand(40, 90),
        r: rand(12, 26 + level * 14),
        spin: rand(0, Math.PI * 2),
      });
    }
    if (Math.random() < 0.5) g.objs.push({ kind: "bamboo", x: rand(24, W - 24), y: y - 40, r: 11 });
    return;
  }

  if (roll < 0.9) {
    // 笹の列（ななめに並ぶ）
    const n = 3 + Math.floor(Math.random() * 3);
    const x0 = rand(40, W - 40);
    const dx = rand(-28, 28);
    for (let i = 0; i < n; i++) {
      const x = clamp(x0 + dx * i, 20, W - 20);
      g.objs.push({ kind: "bamboo", x, y: y - i * 34, r: 11 });
    }
    return;
  }

  if (roll < 0.96) {
    g.objs.push({ kind: "chili", x: rand(30, W - 30), y, r: 11 });
    return;
  }

  g.objs.push({ kind: "gold", x: rand(30, W - 30), y, r: 13 });
}

// ---- 演出 ----
function burst(g: GameState, x: number, y: number, color: string, n: number, power = 160) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = rand(power * 0.3, power);
    g.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: rand(0.35, 0.8),
      color,
      size: rand(2, 5),
    });
  }
}

function popup(g: GameState, x: number, y: number, text: string, color: string) {
  g.popups.push({ x, y, text, life: 0.9, color });
}

function hurt(g: GameState, why: string) {
  if (g.invuln > 0) return;
  g.lives -= 1;
  g.combo = 0;
  g.invuln = INVULN_SEC;
  g.shake = 14;
  g.speed = Math.max(SPEED_START, g.speed * 0.8);
  burst(g, g.x, PANDA_Y, "#ffffff", 18, 220);
  popup(g, g.x, PANDA_Y - g.r - 16, why, "#ff6b6b");
  g.sfx.push("hurt");
  if (g.lives <= 0) {
    g.over = true;
    g.sfx.push("over");
  }
}

// ---- 1フレーム更新 ----
export function step(g: GameState, dt: number, input: Input) {
  if (g.over) return;
  g.time += dt;

  // 操作：キーボードは加速度、ポインタは目標位置へ吸い寄せ
  // 大きいパンダほど重くて曲がりにくい
  const agility = 1.25 - (g.r - R_MIN) / (R_MAX - R_MIN) * 0.55;
  if (g.targetX !== null) {
    const want = (g.targetX - g.x) * 9 * agility;
    g.vx += (want - g.vx) * Math.min(1, dt * 10);
  } else {
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    g.vx += dir * 2200 * agility * dt;
    g.vx *= Math.pow(0.0025, dt); // 摩擦
  }
  g.vx = clamp(g.vx, -560, 560);
  g.x += g.vx * dt;
  if (g.x < g.r) {
    g.x = g.r;
    g.vx = 0;
  } else if (g.x > W - g.r) {
    g.x = W - g.r;
    g.vx = 0;
  }

  // 速度・距離
  g.speed = Math.min(SPEED_MAX, g.speed + SPEED_GAIN * dt);
  const dy = g.speed * dt;
  g.dist += dy;
  g.roll += dy / g.r;

  // 消化
  g.r = Math.max(R_MIN, g.r - DIGEST_PER_SEC * dt);

  // 出現
  g.nextSpawn -= dy;
  while (g.nextSpawn <= 0) {
    spawnRow(g);
    g.nextSpawn += rand(150, 230) - Math.min(60, g.dist / 600);
  }

  // オブジェクト移動・当たり判定
  for (const o of g.objs) {
    o.y += dy;
    if (o.spin !== undefined) o.spin += dt;
    if (o.done) continue;

    if (o.kind === "hedge") {
      const top = o.y - o.r;
      const bottom = o.y + o.r;
      if (PANDA_Y + g.r * 0.8 > top && PANDA_Y - g.r * 0.8 < bottom) {
        if (g.x - g.r < o.gapL! || g.x + g.r > o.gapR!) {
          o.done = true;
          hurt(g, g.r * 2 > o.gapR! - o.gapL! ? "太りすぎ！" : "ガサッ！");
        }
      } else if (PANDA_Y - g.r > bottom) {
        o.done = true;
        g.combo += 1;
        const pts = 100 * g.combo;
        g.bonus += pts;
        g.sfx.push("pass");
        popup(g, g.x, PANDA_Y - g.r - 12, `すり抜け +${pts}`, "#8fe3ff");
      }
      continue;
    }

    const dx = o.x - g.x;
    const dyy = o.y - PANDA_Y;
    const hit = dx * dx + dyy * dyy < (o.r + g.r * 0.9) ** 2;
    if (!hit) continue;
    o.done = true;

    switch (o.kind) {
      case "bamboo":
        g.sfx.push("eat");
        g.r = Math.min(R_MAX, g.r + 1.6);
        g.eaten += 1;
        g.bonus += 10;
        burst(g, o.x, o.y, "#7bd389", 6, 90);
        break;
      case "gold":
        g.sfx.push("gold");
        g.r = Math.min(R_MAX, g.r + 6);
        g.eaten += 1;
        g.bonus += 500;
        g.lives = Math.min(3, g.lives + 1);
        burst(g, o.x, o.y, "#ffd34d", 24, 200);
        popup(g, o.x, o.y - 20, "金の笹 +500", "#ffd34d");
        break;
      case "chili":
        g.sfx.push("chili");
        g.r = Math.max(R_MIN, g.r - 9);
        burst(g, o.x, o.y, "#ff5a3c", 14, 160);
        popup(g, o.x, o.y - 20, "からい！ちぢむ", "#ff8a6b");
        break;
      case "rock":
        if (g.r >= o.r * 1.05) {
          g.combo += 1;
          g.smashed += 1;
          g.sfx.push("smash");
          const pts = Math.round(o.r * 5) * g.combo;
          g.bonus += pts;
          g.r = Math.max(R_MIN, g.r - 0.8);
          g.shake = Math.max(g.shake, 6);
          burst(g, o.x, o.y, "#9a948a", 16, 220);
          popup(g, o.x, o.y - 18, `ドカン +${pts}`, "#ffffff");
        } else {
          hurt(g, "かたい！");
        }
        break;
    }
  }
  g.objs = g.objs.filter((o) => o.y < H + 80);

  // 演出
  for (const p of g.particles) {
    p.x += p.vx * dt;
    p.y += (p.vy + g.speed * 0.6) * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
    p.life -= dt;
  }
  g.particles = g.particles.filter((p) => p.life > 0);
  for (const p of g.popups) {
    p.y -= 40 * dt;
    p.life -= dt;
  }
  g.popups = g.popups.filter((p) => p.life > 0);
  g.invuln = Math.max(0, g.invuln - dt);
  g.shake = Math.max(0, g.shake - 40 * dt);

  g.score = Math.floor(g.dist / 10) + g.bonus;
}

// ---- 描画 ----
export function draw(ctx: CanvasRenderingContext2D, g: GameState) {
  ctx.save();
  if (g.shake > 0) {
    ctx.translate(rand(-g.shake, g.shake) * 0.5, rand(-g.shake, g.shake) * 0.5);
  }

  // 坂（スクロールする草のしま）
  ctx.fillStyle = "#6fbf5f";
  ctx.fillRect(-20, -20, W + 40, H + 40);
  const stripe = 80;
  const off = g.dist % (stripe * 2);
  ctx.fillStyle = "#66b556";
  for (let y = -stripe * 2 + off; y < H + stripe; y += stripe * 2) {
    ctx.fillRect(-20, y, W + 40, stripe);
  }
  // 草のつぶ
  ctx.fillStyle = "#5aa84b";
  for (let i = 0; i < 26; i++) {
    const gx = (i * 137) % W;
    const gy = ((i * 241 + g.dist) % (H + 40)) - 20;
    ctx.fillRect(gx, gy, 3, 7);
    ctx.fillRect(gx + 4, gy + 2, 3, 5);
  }

  for (const o of g.objs) {
    if (o.done && o.kind !== "hedge") continue;
    switch (o.kind) {
      case "bamboo":
        drawBamboo(ctx, o.x, o.y, false);
        break;
      case "gold":
        drawBamboo(ctx, o.x, o.y, true);
        break;
      case "chili":
        drawChili(ctx, o.x, o.y);
        break;
      case "rock":
        drawRock(ctx, o, g.r >= o.r * 1.05);
        break;
      case "hedge":
        drawHedge(ctx, o, g.r * 2 <= o.gapR! - o.gapL!);
        break;
    }
  }

  // 影＋パンダ
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(g.x + 4, PANDA_Y + g.r * 0.85, g.r * 0.95, g.r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  const blink = g.invuln > 0 && Math.floor(g.invuln * 12) % 2 === 0;
  if (!blink) drawPanda(ctx, g.x, PANDA_Y, g.r, g.roll, g.over);

  for (const p of g.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.font = "bold 15px system-ui, sans-serif";
  for (const p of g.popups) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawHud(ctx, g);
}

function drawPanda(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  roll: number,
  dizzy: boolean,
) {
  // 転がっている感じ：体のぶち模様が回る、顔は前向きのまま
  ctx.save();
  ctx.translate(x, y);

  // 耳
  ctx.fillStyle = "#222";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.68, -r * 0.72, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 体
  ctx.fillStyle = "#fbfbf7";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  // 回転する黒いぶち（手足）
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#222";
  for (let i = 0; i < 4; i++) {
    const a = roll + (i * Math.PI) / 2;
    const py = Math.sin(a) * r * 0.95;
    const visible = Math.cos(a);
    if (visible < -0.2) continue;
    ctx.beginPath();
    ctx.ellipse((i % 2 ? 1 : -1) * r * 0.62, py, r * 0.32, r * 0.22 * (0.4 + visible * 0.6), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // 目のまわり
  ctx.fillStyle = "#222";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 0.36, -r * 0.12, r * 0.2, r * 0.26, s * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // 目
  ctx.fillStyle = "#fff";
  if (dizzy) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = Math.max(1.5, r * 0.07);
    for (const s of [-1, 1]) {
      const ex = s * r * 0.36;
      const ey = -r * 0.12;
      const k = r * 0.09;
      ctx.beginPath();
      ctx.moveTo(ex - k, ey - k);
      ctx.lineTo(ex + k, ey + k);
      ctx.moveTo(ex + k, ey - k);
      ctx.lineTo(ex - k, ey + k);
      ctx.stroke();
    }
  } else {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * r * 0.34, -r * 0.15, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 鼻と口
  ctx.fillStyle = "#222";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.18, r * 0.11, r * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#222";
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  ctx.arc(-r * 0.08, r * 0.27, r * 0.08, 0, Math.PI);
  ctx.arc(r * 0.08, r * 0.27, r * 0.08, 0, Math.PI);
  ctx.stroke();
  // ほっぺ
  ctx.fillStyle = "rgba(255,140,160,0.45)";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.6, r * 0.2, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBamboo(ctx: CanvasRenderingContext2D, x: number, y: number, gold: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.4);
  ctx.fillStyle = gold ? "#f2c230" : "#3f9a4a";
  ctx.fillRect(-3, -14, 6, 28);
  ctx.fillStyle = gold ? "#c99a12" : "#2c7535";
  ctx.fillRect(-4, -5, 8, 2.5);
  ctx.fillRect(-4, 6, 8, 2.5);
  ctx.fillStyle = gold ? "#ffe27a" : "#8fd65b";
  ctx.beginPath();
  ctx.ellipse(8, -8, 9, 3.5, -0.5, 0, Math.PI * 2);
  ctx.ellipse(-8, 2, 9, 3.5, 0.5, 0, Math.PI * 2);
  ctx.fill();
  if (gold) {
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 18 + Math.sin(performance.now() / 120) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChili(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.6);
  ctx.fillStyle = "#e23b2e";
  ctx.beginPath();
  ctx.moveTo(-4, -10);
  ctx.quadraticCurveTo(10, -6, 2, 14);
  ctx.quadraticCurveTo(-8, 2, -4, -10);
  ctx.fill();
  ctx.fillStyle = "#3d8b3d";
  ctx.fillRect(-6, -14, 6, 5);
  ctx.restore();
}

function drawRock(ctx: CanvasRenderingContext2D, o: Obj, breakable: boolean) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  ctx.beginPath();
  ctx.ellipse(3, o.r * 0.7, o.r, o.r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate((o.spin ?? 0) * 0.1);
  ctx.fillStyle = breakable ? "#a9a397" : "#6d6860";
  ctx.beginPath();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = o.r * (0.85 + ((i * 37) % 7) / 40);
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.arc(-o.r * 0.3, -o.r * 0.3, o.r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // 砕けない岩には ✕ の目印（回転させない）
  ctx.rotate(-(o.spin ?? 0) * 0.1);
  if (!breakable) {
    ctx.strokeStyle = "rgba(255,90,90,0.85)";
    ctx.lineWidth = 3;
    const k = o.r * 0.3;
    ctx.beginPath();
    ctx.moveTo(-k, -k);
    ctx.lineTo(k, k);
    ctx.moveTo(k, -k);
    ctx.lineTo(-k, k);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHedge(ctx: CanvasRenderingContext2D, o: Obj, fits: boolean) {
  const top = o.y - o.r;
  const h = o.r * 2;
  for (const [a, b] of [
    [-10, o.gapL!],
    [o.gapR!, W + 10],
  ]) {
    ctx.fillStyle = "#2f6e35";
    ctx.fillRect(a, top, b - a, h);
    ctx.fillStyle = "#3d8443";
    for (let x = a; x < b; x += 14) {
      ctx.beginPath();
      ctx.arc(x + 7, top + 4, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // すき間の幅の目安（通れるなら水色、無理なら赤）
  if (!o.done) {
    ctx.strokeStyle = fits ? "rgba(143,227,255,0.9)" : "rgba(255,90,90,0.9)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(o.gapL! + 2, o.y);
    ctx.lineTo(o.gapR! - 2, o.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawHud(ctx: CanvasRenderingContext2D, g: GameState) {
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(0, 0, W, 44);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 18px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${g.score.toLocaleString()}`, 12, 28);
  ctx.textAlign = "right";
  ctx.font = "18px system-ui, sans-serif";
  ctx.fillText("❤".repeat(Math.max(0, g.lives)) + "♡".repeat(Math.max(0, 3 - g.lives)), W - 12, 28);

  // まんぷく度メーター
  const mx = 120;
  const mw = 120;
  const ratio = (g.r - R_MIN) / (R_MAX - R_MIN);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(mx, 17, mw, 12);
  ctx.fillStyle = ratio > 0.75 ? "#ff8a6b" : ratio > 0.35 ? "#ffd34d" : "#8fe3ff";
  ctx.fillRect(mx, 17, mw * ratio, 12);
  ctx.fillStyle = "#fff";
  ctx.font = "10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("まんぷく度", mx + mw / 2, 13);
  if (g.combo >= 2) {
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillStyle = "#ffd34d";
    ctx.fillText(`${g.combo} コンボ`, mx + mw / 2, 41);
  }
  ctx.restore();
}

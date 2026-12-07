// Жесты SVG-персонажа по ключевым кадрам и «речь» ртом. Основано на работе moti4k
// (github.com/moti4k/Rublics, web/js/character-motion.js), переписано на TypeScript.
// Только клиент и только по событию: requestAnimationFrame идёт, пока играет жест или реплика, потом
// останавливается. При prefers-reduced-motion жесты и движение рта не играются (реплики показывает companion).
// Части рисунка ищутся по data-part (src/components/character/avatar.tsx).

export const GESTURES = [
  "welcome",
  "buy",
  "sell",
  "correct",
  "think",
  "pose",
  "hair",
  "shuffle",
  "watch",
  "groove",
  "victory",
  "careful",
  "relief",
  "bump",
  "jump",
  "coin",
  "point",
  "tap",
  "explain",
  "peek",
  "proud",
  "count",
  "pull",
] as const;
export type Gesture = (typeof GESTURES)[number];

export type Pose = {
  x: number;
  y: number;
  turn: number;
  sx: number;
  sy: number;
  head: number;
  left: number;
  right: number;
  footLeft: number;
  footRight: number;
  blink: number;
  coin: number;
  coinX: number;
  coinY: number;
  receipt: number;
  receiptY: number;
  sweat: number;
  sweatY: number;
  stars: number;
};

export const NEUTRAL: Pose = {
  x: 0, y: 0, turn: 0, sx: 1, sy: 1, head: 0, left: 0, right: 0, footLeft: 0, footRight: 0, blink: 1,
  coin: 0, coinX: 0, coinY: 0, receipt: 0, receiptY: 0, sweat: 0, sweatY: 0, stars: 0,
};

type Key = [at: number, pose: Partial<Pose>];

/** Ключевые кадры: доля длительности → отличие от нейтральной позы. */
const KEYS: Record<Gesture, Key[]> = {
  welcome: [[0, {}], [0.18, { y: 3, sy: 0.98, right: 12 }], [0.4, { right: -145, head: -5 }], [0.55, { right: -118, head: -3 }], [0.7, { right: -153 }], [0.85, { right: -120 }], [1, {}]],
  buy: [[0, {}], [0.2, { right: -30, head: -6 }], [0.4, { right: -40, coin: 1, coinY: -30 }], [0.65, { right: 48, head: 8, coin: 1, coinX: -55, coinY: 27 }], [0.82, { right: 35, coinX: -55, coinY: 32, y: 3, sy: 0.98 }], [1, {}]],
  sell: [[0, {}], [0.2, { right: 45, head: 8 }], [0.5, { right: -40, receipt: 1, receiptY: -15, turn: -3 }], [0.7, { right: -25, receipt: 1, receiptY: -24, head: -5 }], [0.85, { receiptY: -40 }], [1, {}]],
  correct: [[0, {}], [0.15, { y: 4, sy: 0.97 }], [0.38, { y: -14, sx: 0.98, sy: 1.03, right: -145, head: -6 }], [0.62, { y: 3, sx: 1.03, sy: 0.97, right: -130 }], [0.8, { head: 7, blink: 0.1 }], [1, {}]],
  think: [[0, {}], [0.25, { head: 11, right: -150, turn: -2 }], [0.43, { head: 8, right: -158 }], [0.6, { head: 11, right: -146, blink: 0.15 }], [0.78, { head: 5, right: -153 }], [1, {}]],
  pose: [[0, {}], [0.2, { y: 3, sy: 0.98 }], [0.45, { turn: -6, left: 35, right: -30, footRight: -12, head: 8 }], [0.7, { turn: 5, left: 15, right: -45, footLeft: 12, head: -7 }], [1, {}]],
  hair: [[0, {}], [0.25, { right: -157, head: 8 }], [0.5, { right: -145, head: -6, blink: 0.15 }], [0.7, { right: -155, head: 6 }], [1, {}]],
  shuffle: [[0, {}], [0.22, { x: -5, turn: -4, footLeft: 20, left: 25, head: 10 }], [0.45, { x: 5, turn: 4, footRight: -20, right: -25, head: 8 }], [0.68, { x: -3, footLeft: 14, head: 6 }], [1, {}]],
  watch: [[0, {}], [0.25, { head: 14, left: -48, right: 25 }], [0.55, { head: 18, left: -52, blink: 0.1 }], [0.75, { head: -5, left: -40 }], [1, {}]],
  groove: [[0, {}], [0.2, { head: 10, turn: -4, y: 3, left: 20, footRight: -10 }], [0.4, { head: -8, turn: 4, right: -20, footLeft: 10 }], [0.6, { head: 10, turn: -4, y: 3, left: 20 }], [0.8, { head: -6, turn: 3, right: -20 }], [1, {}]],
  victory: [[0, {}], [0.15, { y: 6, sx: 1.04, sy: 0.96 }], [0.33, { y: -27, left: 145, right: -145, sx: 0.97, sy: 1.03, stars: 1 }], [0.5, { y: 4, sx: 1.04, sy: 0.96, left: 120, right: -130, stars: 0.7 }], [0.68, { y: -17, turn: -5, left: 150, right: -150, stars: 1 }], [0.84, { y: 3, sy: 0.98, head: 6 }], [1, {}]],
  careful: [[0, {}], [0.25, { left: 35, right: -38, head: -9, sy: 0.98 }], [0.5, { left: 43, right: -43, head: 9 }], [0.75, { head: -4, blink: 0.2 }], [1, {}]],
  relief: [[0, {}], [0.24, { head: 8, right: -155, sweat: 1 }], [0.5, { head: -7, right: -140, sweat: 1, sweatY: 18 }], [0.75, { y: 4, sy: 0.98, sweatY: 35 }], [1, {}]],
  bump: [[0, {}], [0.2, { x: -5, turn: -10, head: 15, left: 40, right: -50, stars: 1 }], [0.45, { turn: 5, head: -8, stars: 0.6 }], [0.7, { head: 4 }], [1, {}]],
  jump: [[0, {}], [0.2, { left: 65, right: -65, head: -8, footLeft: 12, footRight: -12 }], [0.65, { left: 30, right: -30, head: 3 }], [1, {}]],
  coin: [[0, {}], [0.2, { right: -35, coin: 1, coinY: -25, head: -4 }], [0.55, { right: 40, coin: 1, coinX: -50, coinY: 22 }], [0.8, { coinX: -50, coinY: 30 }], [1, {}]],
  point: [[0, {}], [0.2, { turn: -3, head: -5 }], [0.45, { right: -65, head: 4, left: 12 }], [0.7, { right: -58, head: -3 }], [1, {}]],
  tap: [[0, {}], [0.2, { x: -3, right: 15 }], [0.45, { x: 7, turn: -4, right: -70, head: -4 }], [0.6, { x: 3, right: -52 }], [0.8, { right: -65, head: 3 }], [1, {}]],
  explain: [[0, {}], [0.25, { right: -50, head: 5 }], [0.5, { right: -35, left: 22, head: -4 }], [0.75, { right: -50, head: 5 }], [1, {}]],
  peek: [[0, {}], [0.25, { x: 8, turn: 7, head: -10 }], [0.55, { x: 10, turn: 8, head: -5, blink: 0.2 }], [0.8, { x: 4, head: -7 }], [1, {}]],
  proud: [[0, {}], [0.25, { left: -25, right: 28, sy: 1.02, head: -7 }], [0.55, { left: -20, right: 22, head: 4 }], [0.8, { head: -4 }], [1, {}]],
  count: [[0, {}], [0.2, { right: -110, head: -4 }], [0.4, { right: -95, head: 4 }], [0.6, { right: -110, head: -4 }], [0.8, { right: -95, head: 4 }], [1, {}]],
  pull: [[0, {}], [0.2, { x: -5, left: 55, turn: -5, head: 5 }], [0.45, { x: 6, left: 75, right: -20, turn: 6 }], [0.7, { x: 3, left: 35, head: -4 }], [1, {}]],
};

/** Длительность жеста, мс. */
export const DURATION: Record<Gesture, number> = {
  welcome: 1350, buy: 1300, sell: 1300, correct: 1050, think: 1450, pose: 1200, hair: 1150, shuffle: 1200,
  watch: 1300, groove: 1350, victory: 1550, careful: 1200, relief: 1400, bump: 650, jump: 650, coin: 600,
  point: 1200, tap: 1000, explain: 1450, peek: 1300, proud: 1400, count: 1300, pull: 1500,
};

/** Поза жеста в момент progress ∈ [0, 1]: плавный переход между соседними ключами (smoothstep). */
export function poseAt(gesture: Gesture, progress: number): Pose {
  const keys = KEYS[gesture];
  const p = Math.max(0, Math.min(1, progress));
  let i = 1;
  while (i < keys.length - 1 && p > keys[i][0]) i++;
  const [fromAt, from] = keys[i - 1];
  const [toAt, to] = keys[i];
  let t = Math.max(0, Math.min(1, (p - fromAt) / (toAt - fromAt)));
  t = t * t * (3 - 2 * t);
  const out = { ...NEUTRAL };
  for (const k of Object.keys(NEUTRAL) as (keyof Pose)[]) {
    const a = from[k] ?? NEUTRAL[k];
    const b = to[k] ?? NEUTRAL[k];
    out[k] = a + (b - a) * t;
  }
  return out;
}

/** Открыт ли рот на букве (для «речи»): на паузах и губных согласных закрыт. */
export function mouthFor(char: string): { open: boolean; round: boolean } {
  const c = char.toLowerCase();
  return { open: !/[\s.,!?;:—мбп]/.test(c), round: /[оуёю]/.test(c) };
}

export const speechDuration = (text: string) => Math.min(3300, Math.max(850, Array.from(text.trim()).length * 22));

// ── DOM: только браузер ──

type Parts = Partial<Record<string, SVGElement>>;
const PART_NAMES = ["actor", "head", "arm-left", "arm-right", "foot-left", "foot-right", "eyes", "coin", "receipt", "sweat", "stars", "mouth-rest", "mouth-talk", "mouth-opening", "mouth-teeth"];

function rig(root: Element): Parts | null {
  const svg = root.matches("[data-character]") ? root : root.querySelector("[data-character]");
  if (!svg) return null;
  const parts: Parts = {};
  for (const name of PART_NAMES) parts[name] = svg.querySelector<SVGElement>(`[data-part="${name}"]`) ?? undefined;
  return parts;
}

const set = (node: SVGElement | undefined, attr: string, value: string | number) => node?.setAttribute(attr, String(value));

function apply(parts: Parts, p: Pose) {
  // Явные центры поворота одинаково верны и для портрета, и для полного роста
  set(parts.actor, "transform", `translate(${p.x} ${p.y}) translate(140 340) rotate(${p.turn}) scale(${p.sx} ${p.sy}) translate(-140 -340)`);
  set(parts.head, "transform", `rotate(${p.head} 139 157)`);
  set(parts["arm-left"], "transform", `rotate(${p.left} 110 171)`);
  set(parts["arm-right"], "transform", `rotate(${p.right} 171 172)`);
  set(parts["foot-left"], "transform", `rotate(${p.footLeft} 125 322)`);
  set(parts["foot-right"], "transform", `rotate(${p.footRight} 160 322)`);
  set(parts.eyes, "transform", `translate(139 106) scale(1 ${p.blink}) translate(-139 -106)`);
  set(parts.coin, "opacity", p.coin);
  set(parts.coin, "transform", `translate(${p.coinX} ${p.coinY})`);
  set(parts.receipt, "opacity", p.receipt);
  set(parts.receipt, "transform", `rotate(${p.right} 171 172) translate(0 ${p.receiptY})`);
  set(parts.sweat, "opacity", p.sweat);
  set(parts.sweat, "transform", `translate(0 ${p.sweatY})`);
  set(parts.stars, "opacity", p.stars);
  set(parts.stars, "transform", `translate(0 ${-p.y * 0.25})`);
}

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const gestures = new WeakMap<Element, number>();
const speeches = new WeakMap<Element, number>();

/** Остановить жест и вернуть нейтральную позу. */
export function stopGesture(root: Element) {
  const raf = gestures.get(root);
  if (raf != null) cancelAnimationFrame(raf);
  gestures.delete(root);
  const parts = rig(root);
  if (parts) apply(parts, NEUTRAL);
}

/** Сыграть жест один раз. Ничего не делает при «уменьшить движение» и на скрытой вкладке. */
export function playGesture(root: Element | null, gesture: Gesture) {
  if (!root) return;
  stopGesture(root);
  if (reducedMotion() || document.hidden) return;
  const parts = rig(root);
  if (!parts) return;
  const start = performance.now();
  const tick = (now: number) => {
    if (!root.isConnected || reducedMotion()) return stopGesture(root);
    const progress = Math.min(1, (now - start) / DURATION[gesture]);
    apply(parts, poseAt(gesture, progress));
    if (progress < 1) gestures.set(root, requestAnimationFrame(tick));
    else stopGesture(root);
  };
  gestures.set(root, requestAnimationFrame(tick));
}

export function stopSpeech(root: Element) {
  const raf = speeches.get(root);
  if (raf != null) cancelAnimationFrame(raf);
  speeches.delete(root);
  const parts = rig(root);
  set(parts?.["mouth-rest"], "opacity", 1);
  set(parts?.["mouth-talk"], "opacity", 0);
}

/** Рот «говорит» реплику: по буквам, примерно 22 мс на букву (не дольше 3,3 с). */
export function speak(root: Element | null, text: string) {
  if (!root) return;
  stopSpeech(root);
  const letters = Array.from(text.trim());
  const parts = rig(root);
  if (!parts || !letters.length || reducedMotion() || document.hidden) return;
  const start = performance.now();
  const duration = speechDuration(text);
  const tick = (now: number) => {
    if (!root.isConnected || reducedMotion()) return stopSpeech(root);
    const t = Math.min(1, (now - start) / duration);
    const { open, round } = mouthFor(letters[Math.min(letters.length - 1, Math.floor(t * letters.length))]);
    const beat = 0.45 + 0.55 * Math.abs(Math.sin((now - start) / 95));
    set(parts["mouth-rest"], "opacity", open ? 0 : 1);
    set(parts["mouth-talk"], "opacity", open ? 1 : 0);
    set(parts["mouth-opening"], "rx", round ? 3.5 : 5 + beat * 3);
    set(parts["mouth-opening"], "ry", round ? 3 + beat * 3 : 1.5 + beat * 3);
    set(parts["mouth-teeth"], "opacity", round ? 0 : 1);
    if (t < 1) speeches.set(root, requestAnimationFrame(tick));
    else stopSpeech(root);
  };
  speeches.set(root, requestAnimationFrame(tick));
}

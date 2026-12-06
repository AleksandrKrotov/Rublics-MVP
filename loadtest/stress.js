// Поиск предела: ступени 50 → 100 → 200 → 300 → 500 → 800 игроков по 2 мин.
// Остановка, если ошибок > 5% или p95 > 3 с. Запуск — loadtest/README.md.
import { journey, preflight } from "./lib.js";

const STEPS = (__ENV.STEPS || "50,100,200,300,500,800").split(",").map(Number);
const RAMP = "20s"; // переход на ступень
const HOLD = "100s"; // ступень целиком — 2 мин вместе с переходом

const stages = [];
for (const target of STEPS) stages.push({ duration: RAMP, target }, { duration: HOLD, target });
stages.push({ duration: "30s", target: 0 });

export const options = {
  scenarios: {
    stress: { executor: "ramping-vus", startVUs: 0, stages, gracefulRampDown: "10s" },
  },
  thresholds: {
    // delayAbortEval: не останавливаться на шуме первых секунд
    http_req_failed: [{ threshold: "rate<0.05", abortOnFail: true, delayAbortEval: "1m" }],
    http_req_duration: [{ threshold: "p(95)<3000", abortOnFail: true, delayAbortEval: "1m" }],
    page_duration: [{ threshold: "p(95)<3000", abortOnFail: false }],
    api_portfolio_duration: [{ threshold: "p(95)<3000", abortOnFail: false }],
    orders_duration: [{ threshold: "p(95)<3000", abortOnFail: false }],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

export function setup() {
  preflight(Math.max(...STEPS));
}

export default function () {
  journey();
}

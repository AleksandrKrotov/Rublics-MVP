// Реалистичная нагрузка: разгон до 300 игроков за 2 мин, 5 мин на 300, спад. Запуск — loadtest/README.md.
import { journey, preflight } from "./lib.js";

const PEAK = Number(__ENV.PEAK || 300);

export const options = {
  scenarios: {
    players: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "2m", target: PEAK },
        { duration: "5m", target: PEAK },
        { duration: "1m", target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<1000"],
    http_req_failed: ["rate<0.01"],
    // По типам — для отчёта (не валят прогон, но видны в итогах)
    page_duration: [{ threshold: "p(95)<1000", abortOnFail: false }],
    api_portfolio_duration: [{ threshold: "p(95)<1000", abortOnFail: false }],
    orders_duration: [{ threshold: "p(95)<1000", abortOnFail: false }],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

export function setup() {
  preflight(PEAK);
}

export default function () {
  journey();
}

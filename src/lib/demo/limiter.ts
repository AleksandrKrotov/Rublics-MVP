import "server-only";
import { demo } from "@/config/economy";
import { createDemoRateLimiter } from "@/lib/demo/rate-limit";

/** Один лимит на процесс app-demo (в памяти; после перезапуска — заново). */
export const demoLimiter = createDemoRateLimiter({ perIp: demo.playersPerIpPerHour, total: demo.playersPerHour });

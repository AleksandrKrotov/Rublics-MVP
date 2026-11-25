import { z } from "zod";
import { learningHandler } from "@/lib/learning/api";
import { startAttempt } from "@/lib/learning/service";

const body = z.object({
  kind: z.enum(["TEST", "EXAM"]),
  slug: z.string().min(1).max(64),
});

/** Начать тест урока или экзамен блока: вопросы без верных ответов. */
export async function POST(request: Request) {
  return learningHandler(request, body, (userId, b) => startAttempt(userId, b));
}

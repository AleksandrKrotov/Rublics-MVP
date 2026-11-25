import { z } from "zod";
import { learningHandler, param } from "@/lib/learning/api";
import { answerQuestion } from "@/lib/learning/service";

const body = z.object({ questionId: z.string().min(1).max(160), optionId: z.string().min(1).max(170) });

/** Ответ на вопрос: фиксируется с первого раза, в ответ — верный вариант и объяснение. */
export async function POST(request: Request, ctx: RouteContext<"/api/learning/attempts/[id]/answers">) {
  const { id } = await ctx.params;
  return learningHandler(request, body, (userId, b) => answerQuestion(userId, param(id), b.questionId, b.optionId));
}

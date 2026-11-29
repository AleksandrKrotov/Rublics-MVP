// Удаление аккаунта — чистые функции (сервер, экраны, тесты). Срок — profile.accountDeletionGraceDays.
import { profile } from "@/config/economy";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Когда аккаунт будет удалён окончательно. */
export const deletionDueAt = (requestedAt: Date) =>
  new Date(requestedAt.getTime() + profile.accountDeletionGraceDays * DAY_MS);

/** Запросы, сделанные раньше этого момента, пора исполнять. */
export const deletionCutoff = (now: Date) => new Date(now.getTime() - profile.accountDeletionGraceDays * DAY_MS);

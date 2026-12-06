/**
 * Игроки для нагрузочного теста (loadtest/README.md). Только стейджинг.
 *
 *   LOADTEST_ALLOW=1 pnpm exec tsx scripts/loadtest-seed.ts --count 800 [--out loadtest/tokens.json]
 *   LOADTEST_ALLOW=1 pnpm exec tsx scripts/loadtest-seed.ts --cleanup
 *
 * Создаёт игроков lt_0001…lt_NNNN (почта lt_NNNN@loadtest.invalid) с закрытым онбордингом (согласие, 14+,
 * опрос, персонаж, ник) и стартовым капиталом через журнал (как при регистрации), выдаёт каждому новую
 * сессию прямо в БД — так же, как Better Auth: случайный токен в `sessions`, cookie `<токен>.<HMAC-SHA256>`
 * с секретом BETTER_AUTH_SECRET — и пишет cookie в tokens.json для k6. Повторный запуск не дублирует
 * игроков, старые сессии `lt_*` заменяет новыми.
 * --cleanup удаляет всех `lt_*@loadtest.invalid` со всеми данными (каскад от users) и tokens.json.
 *
 * Отказывается работать без LOADTEST_ALLOW=1 и на продакшене (src/lib/loadtest-guard.ts).
 */
import { createHmac, randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { auth as authConfig, housing } from "@/config/economy";
import { createPrismaClient, type Db } from "@/lib/db-client";
import { checkLoadtestAllowed } from "@/lib/loadtest-guard";
import { initPlayerState } from "@/lib/player-init";
import { pickUniquePublicId } from "@/lib/public-id";

const EMAIL_DOMAIN = "loadtest.invalid";
const NICK_PREFIX = "lt_";
const MAX_COUNT = 2000;
/** Как у Better Auth по умолчанию (session.expiresIn): 7 дней. */
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PARALLEL = 8;
const LOOK = { skin: "beige", hair: "brown", top: "gray" };

type Args = { count: number; cleanup: boolean; out: string };

function parseArgs(argv: string[]): Args {
  const args: Args = { count: 300, cleanup: false, out: "loadtest/tokens.json" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--cleanup") args.cleanup = true;
    else if (a === "--count") args.count = Number(argv[++i]);
    else if (a === "--out") args.out = argv[++i] ?? "";
    else throw new Error(`Неизвестный аргумент: ${a}`);
  }
  if (!Number.isInteger(args.count) || args.count < 1 || args.count > MAX_COUNT) {
    throw new Error(`--count — целое от 1 до ${MAX_COUNT}`);
  }
  if (!args.out) throw new Error("--out — путь к файлу");
  return args;
}

/** Секрет подписи cookie — тот же выбор, что у Better Auth: первый из BETTER_AUTH_SECRETS, иначе BETTER_AUTH_SECRET / AUTH_SECRET. */
function authSecret(): string {
  const list = process.env.BETTER_AUTH_SECRETS?.trim();
  if (list) {
    const first = list.split(",")[0]?.trim() ?? "";
    const value = first.slice(first.indexOf(":") + 1).trim();
    if (value) return value;
  }
  const secret = process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET не задан: cookie не подписать");
  return secret;
}

/** Имя cookie сессии: на https Better Auth добавляет префикс __Secure-. */
function sessionCookieName(): string {
  const baseUrl = process.env.BETTER_AUTH_URL?.trim();
  const secure = baseUrl ? baseUrl.startsWith("https://") : process.env.NODE_ENV === "production";
  return `${secure ? "__Secure-" : ""}better-auth.session_token`;
}

/** Подписанное значение cookie, как better-call signCookieValue: encodeURIComponent(`${token}.${base64(HMAC-SHA256)}`). */
function signSessionToken(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

/** Токен сессии: 32 буквы и цифры, как generateId(32) у Better Auth. */
function newSessionToken(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(32);
  let token = "";
  for (const b of bytes) token += alphabet[b % alphabet.length];
  return token;
}

const nicknameOf = (i: number) => `${NICK_PREFIX}${String(i).padStart(4, "0")}`;
const emailOf = (nickname: string) => `${nickname}@${EMAIL_DOMAIN}`;
const LT_USERS = { email: { startsWith: NICK_PREFIX, endsWith: `@${EMAIL_DOMAIN}` } };

async function seedPlayer(db: Db, i: number, secret: string, now: Date) {
  const nickname = nicknameOf(i);
  const email = emailOf(nickname);

  let user = await db.user.findUnique({ where: { email }, select: { id: true, publicId: true } });
  if (!user) {
    const publicId = await pickUniquePublicId(
      async (id) => Boolean(await db.user.findUnique({ where: { publicId: id }, select: { id: true } })),
    );
    user = await db.user.create({
      data: { email, emailVerified: true, name: "", image: null, publicId },
      select: { id: true, publicId: true },
    });
  }
  // Профиль, кошелёк, стрик, портфель и стартовый капитал через журнал — как при регистрации
  await initPlayerState(db, user.id, user.publicId);

  const nicknameLower = nickname.toLowerCase();
  await db.profile.update({
    where: { userId: user.id },
    data: {
      nickname,
      nicknameLower,
      nicknameKey: nicknameLower,
      nicknameStatus: "APPROVED",
      nicknameChangedAt: now,
      ageConfirmedAt: now,
      consentAcceptedAt: now,
      consentVersion: authConfig.consentVersion,
      onboardingDoneAt: now,
      baseLook: LOOK,
      deletionRequestedAt: null,
      // Окно «Новое жильё» не нужно: уровень может вырасти от достижений за сделки
      housingStage: housing.stages.length,
    },
  });

  const token = newSessionToken();
  await db.$transaction([
    db.session.deleteMany({ where: { userId: user.id } }),
    db.session.create({
      data: {
        token,
        userId: user.id,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        userAgent: "k6-loadtest",
      },
    }),
  ]);
  return { nickname, cookie: signSessionToken(token, secret) };
}

async function seed(db: Db, args: Args) {
  const secret = authSecret();
  const cookieName = sessionCookieName();
  const now = new Date();
  const users: { nickname: string; cookie: string }[] = new Array(args.count);

  let next = 1;
  const workers = Array.from({ length: Math.min(PARALLEL, args.count) }, async () => {
    while (next <= args.count) {
      const i = next++;
      users[i - 1] = await seedPlayer(db, i, secret, now);
      if (i % 100 === 0) console.log(`  …${i}`);
    }
  });
  await Promise.all(workers);

  const out = path.resolve(args.out);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(
    out,
    JSON.stringify(
      {
        baseUrl: process.env.BETTER_AUTH_URL ?? null,
        cookieName,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
        users,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  console.log(`✔ Игроков: ${args.count}, cookie: ${cookieName}, файл: ${out}`);
}

async function cleanup(db: Db, args: Args) {
  // Все таблицы игрока ссылаются на users с ON DELETE CASCADE (как при удалении аккаунта)
  const { count } = await db.user.deleteMany({ where: LT_USERS });
  await db.verification.deleteMany({ where: { identifier: { endsWith: `@${EMAIL_DOMAIN}` } } });
  await db.otpCooldown.deleteMany({ where: { key: { endsWith: `@${EMAIL_DOMAIN}` } } });
  await db.otpSendCounter.deleteMany({ where: { key: { startsWith: `email:${NICK_PREFIX}`, contains: `@${EMAIL_DOMAIN}` } } });
  await rm(path.resolve(args.out), { force: true });
  console.log(`✔ Удалено игроков lt_*: ${count}`);
}

async function main() {
  const guard = checkLoadtestAllowed();
  if (!guard.ok) {
    console.error(`✖ ${guard.error}`);
    process.exit(1);
  }
  const args = parseArgs(process.argv.slice(2));
  const db = createPrismaClient();
  try {
    await (args.cleanup ? cleanup(db, args) : seed(db, args));
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error("✖", e instanceof Error ? e.message : e);
  process.exit(1);
});

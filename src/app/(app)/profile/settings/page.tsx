// Настройки профиля (макет «15»): ник, мой маршрут, часовой пояс, удаление аккаунта. Остальные разделы — «Скоро».
import { Suspense } from "react";
import Link from "next/link";
import { Soon } from "@/components/profile/profile-header";
import { profile as cfg } from "@/config/economy";
import { levelTexts, styleTexts } from "@/content/onboarding-survey";
import { MY_ROUTE_HREF } from "@/lib/onboarding/links";
import { db } from "@/lib/db";
import { isDemoMode } from "@/lib/demo/guard";
import { canChangeNickname, formatDayMonth, nicknameChangeAvailableAt } from "@/lib/nickname/rules";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";
import { CompanionModePicker } from "./companion-mode";
import { BackHeader, Chevron, row, RowIcon, rowSep } from "./ui";

const ICON_USER = "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 3.6-6 8-6s8 2 8 6";
const ICON_GLOBE = "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z";
const ICON_TRASH = "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3";
const ICON_BELL = "M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4";
const ICON_COPY = "M8 8h11v13H8zM5 16V3h11";
const ICON_EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z";
const ICON_SHIELD = "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z";
const ICON_ROUTE = "M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM6 15V9a4 4 0 014-4h6M18 9v6a4 4 0 01-4 4H8";
const ICON_PARENT = "M9 7a3 3 0 100 6 3 3 0 000-6zM17 9a2 2 0 100 4 2 2 0 000-4zM3 20c0-3 2.7-5 6-5s6 2 6 5M15 15.5c3 0 6 1.5 6 4.5";

const h2 = "px-1 text-[17px] font-bold";
const card = "overflow-hidden rounded-[20px] bg-white";

function SoonRow({ title, sub, d, sep }: { title: string; sub: string; d: string; sep?: boolean }) {
  return (
    <div className={cn(row, sep && rowSep)} aria-disabled>
      <RowIcon d={d} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 opacity-60">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] leading-[1.35] text-t2">{sub}</span>
      </div>
      <Soon />
    </div>
  );
}

async function Settings() {
  const user = await requireReadyPlayer();
  const p = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { nickname: true, nicknameStatus: true, nicknameChangedAt: true, surveyStyle: true, knowledgeLevel: true },
  });
  const canChange = canChangeNickname(p);
  const availableAt = nicknameChangeAvailableAt(p);

  return (
    <div className="flex flex-col gap-5">
      <BackHeader title="Настройки" href="/profile" />

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Ник</h2>
        <div className={card}>
          {canChange ? (
            <Link href="/profile/settings/nickname" className={row} data-testid="nickname-row">
              <RowIcon d={ICON_USER} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-semibold">{p.nickname}</span>
                <span className="text-[13px] leading-[1.35] text-t2">
                  Сменить можно раз в {cfg.nickname.changeCooldownDays} дней. Сейчас доступно
                </span>
              </div>
              <Chevron />
            </Link>
          ) : (
            <div className={row} data-testid="nickname-row">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-semibold">{p.nickname}</span>
                <span className="text-[13px] text-t2">Ник можно сменить {formatDayMonth(availableAt!)}</span>
              </div>
              <span aria-disabled className="flex h-11 items-center rounded-2xl bg-hair px-4 text-[15px] font-semibold text-t2">
                Сменить
              </span>
            </div>
          )}
        </div>
        <span className="px-1 text-[13px] leading-[1.4] text-t2">
          {cfg.nickname.minLength}–{cfg.nickname.maxLength} символов: буквы, цифры и «_». Не пиши настоящее имя, телефон и ссылки.
        </span>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Приватность</h2>
        <div className={card}>
          <SoonRow d={ICON_EYE} title="Что видят другие" sub="Структура портфеля, названия бумаг, витрина достижений" />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Безопасность</h2>
        <div className={card}>
          <SoonRow d={ICON_SHIELD} title="Жалобы и блокировка" sub="Пожаловаться на игрока или заблокировать его" />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Мой маршрут</h2>
        <div className={card}>
          <Link href={MY_ROUTE_HREF} className={row} data-testid="route-row">
            <RowIcon d={ICON_ROUTE} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">
                {p.surveyStyle ? styleTexts[p.surveyStyle].name : "Опрос не пройден"}
              </span>
              <span className="text-[13px] leading-[1.35] text-t2">
                {p.surveyStyle && p.knowledgeLevel
                  ? `Уровень знаний: ${levelTexts[p.knowledgeLevel].name}`
                  : "Пройди короткий опрос, чтобы узнать свой стиль"}
              </span>
            </div>
            <Chevron />
          </Link>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Родитель</h2>
        <div className={card}>
          <SoonRow d={ICON_PARENT} title="Подключить родителя" sub="Родитель сможет следить за твоим прогрессом" />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Персонаж</h2>
        <div className={card}>
          <CompanionModePicker />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={h2}>Аккаунт</h2>
        <div className={card}>
          <div className={row}>
            <RowIcon d={ICON_GLOBE} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">Часовой пояс</span>
              <span className="text-[13px] leading-[1.35] text-t2">Москва, UTC+3</span>
            </div>
          </div>
          <SoonRow sep d={ICON_BELL} title="Уведомления" sub={`Не больше ${cfg.notifications.maxPerDay} в день и не с ${cfg.notifications.quietFrom} до ${cfg.notifications.quietTo}`} />
          <SoonRow sep d={ICON_COPY} title="Копия моих данных" sub="Появится после проверки юристом" />
          {/* Демо-стенд: аккаунт удаляется сам через сутки — удаления нет */}
          {!isDemoMode() && (
          <Link href="/profile/settings/delete" className={cn(row, rowSep, "text-brand")}>
            <RowIcon d={ICON_TRASH} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">Удалить аккаунт</span>
              <span className="text-[13px] leading-[1.35] text-t2">
                Будет {cfg.accountDeletionGraceDays} дней, чтобы передумать
              </span>
            </div>
            <Chevron />
          </Link>
          )}
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-muted" />}>
      <Settings />
    </Suspense>
  );
}

// Смена ника (макет «15.1»). Ник проверяется сразу (без ручной проверки), уникален без учёта регистра.
import { Suspense } from "react";
import { CharacterAvatar } from "@/components/character/avatar";
import { defaultLook, parseLook } from "@/content/character";
import { profile as cfg } from "@/config/economy";
import { db } from "@/lib/db";
import { canChangeNickname, formatDayMonth, nicknameChangeAvailableAt } from "@/lib/nickname/rules";
import { requireReadyPlayer } from "@/lib/player";
import { getPlayerOutfit } from "@/lib/wardrobe/service";
import { BackHeader } from "../ui";
import { NicknameForm } from "./nickname-form";

async function NicknameChange() {
  const user = await requireReadyPlayer();
  const [p, outfit] = await Promise.all([
    db.profile.findUniqueOrThrow({
      where: { userId: user.id },
      select: { nickname: true, nicknameStatus: true, nicknameChangedAt: true, baseLook: true },
    }),
    getPlayerOutfit(db, user.id),
  ]);
  const canChange = canChangeNickname(p);

  return (
    <div className="flex flex-col gap-4">
      <BackHeader title="Смена ника" href="/profile/settings" />
      <div className="flex items-center gap-3 rounded-[20px] bg-white px-4 py-3.5">
        <span className="flex size-12 flex-none rounded-full bg-violet p-1">
          <span className="flex size-10 items-end justify-center overflow-hidden rounded-full bg-violet-soft">
            <CharacterAvatar variant="portrait" look={parseLook(p.baseLook) ?? defaultLook} worn={outfit} size={40} />
          </span>
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-t2">Сейчас</span>
          <span className="truncate text-[17px] font-bold" data-testid="current-nickname">{p.nickname}</span>
        </div>
      </div>

      {canChange ? (
        <NicknameForm current={p.nickname} />
      ) : (
        <p className="rounded-[20px] bg-white px-4 py-3.5 text-[15px]" role="status">
          Ник можно сменить {formatDayMonth(nicknameChangeAvailableAt(p)!)}.
        </p>
      )}

      <div className="flex flex-col gap-2 rounded-[20px] bg-white px-4 py-3.5">
        <span className="text-sm font-bold">Правила ника</span>
        <span className="text-[13px] leading-[1.45] text-t2">
          От {cfg.nickname.minLength} до {cfg.nickname.maxLength} символов: буквы, цифры и «_». Ник должен быть свободен. Не пиши
          настоящее имя, телефон и ссылки.
        </span>
        <span className="text-[13px] leading-[1.45] text-t2">
          Ник можно менять не чаще раза в {cfg.nickname.changeCooldownDays} дней.
        </span>
      </div>
    </div>
  );
}

export default function NicknamePage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-muted" />}>
      <NicknameChange />
    </Suspense>
  );
}

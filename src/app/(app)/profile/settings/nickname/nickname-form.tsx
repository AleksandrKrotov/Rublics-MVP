"use client";

import { useState, useTransition } from "react";
import { profile } from "@/config/economy";
import { checkChosenNickname } from "@/lib/nickname/rules";
import { cn } from "@/lib/utils";
import { saveNickname } from "../actions";
import { btn } from "../ui";

export function NicknameForm({ current }: { current: string }) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { maxLength } = profile.nickname;

  const check = checkChosenNickname(value);
  const same = value.trim() === current;
  const ok = check.ok && !same;
  const hint = error ?? (!check.ok ? check.message : same ? "Это твой текущий ник" : "Подходит");
  const tone = error || !check.ok ? "text-brand" : same ? "text-t2" : "text-[#15803d]";

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        setError(null);
        startTransition(async () => {
          const res = await saveNickname(value);
          if (res && !res.ok) setError(res.error);
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="nickname" className="px-1 text-[13px] text-t2">
          Новый ник
        </label>
        <div
          className={cn(
            "flex h-14 items-center gap-2 rounded-2xl border-[1.5px] bg-white px-4",
            error || !check.ok ? "border-brand" : "border-violet",
          )}
        >
          <input
            id="nickname"
            value={value}
            maxLength={maxLength + 8}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(error) || !check.ok}
            aria-describedby="nickname-hint"
            className="h-full min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none"
          />
          <span className="text-[13px] text-t2">
            {value.trim().length} / {maxLength}
          </span>
        </div>
        <span id="nickname-hint" role={error ? "alert" : undefined} className={cn("px-1 text-[13px] font-medium", tone)}>
          {hint}
        </span>
      </div>
      <button type="submit" className={cn(btn("k"), !ok && "bg-[#d4d4cf] text-t2")} disabled={!ok || pending}>
        {pending ? "Сохраняем…" : "Сохранить ник"}
      </button>
    </form>
  );
}

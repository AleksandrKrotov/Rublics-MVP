"use client";

import { useState, useTransition } from "react";
import { Dices } from "lucide-react";
import { profile } from "@/config/economy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generateNickname } from "@/lib/nickname/generate";
import { setNickname } from "./actions";

export function NicknameForm({ initialSuggestion }: { initialSuggestion: string }) {
  const [value, setValue] = useState(initialSuggestion);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { minLength, maxLength } = profile.nickname;

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await setNickname(value);
          if (result && !result.ok) setError(result.error);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="nickname">Ник</Label>
        <div className="flex gap-2">
          <Input
            id="nickname"
            value={value}
            maxLength={maxLength}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            className="h-11 text-base"
            aria-invalid={Boolean(error)}
            aria-describedby="nickname-hint"
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 px-3"
            onClick={() => {
              setValue(generateNickname());
              setError(null);
            }}
            aria-label="Придумать случайный ник"
          >
            <Dices className="size-5" />
          </Button>
        </div>
        <p id="nickname-hint" className="text-sm text-muted-foreground">
          {minLength}–{maxLength} символов: буквы, цифры и «_». Сменить можно раз в{" "}
          {profile.nickname.changeCooldownDays} дней.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        className="h-11 w-full text-base"
        disabled={pending || value.trim().length < minLength}
      >
        {pending ? "Проверяем…" : "Готово"}
      </Button>
    </form>
  );
}

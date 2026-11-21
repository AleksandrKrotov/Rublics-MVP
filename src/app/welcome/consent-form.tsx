"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { acceptConsent } from "./actions";

type Props = { needAge: boolean; needConsent: boolean };

export function ConsentForm({ needAge, needConsent }: Props) {
  const [age, setAge] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const canSubmit = (!needAge || age) && (!needConsent || consent) && !pending;

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSubmit) return;
        setError(null);
        startTransition(async () => {
          const result = await acceptConsent({ ageConfirmed: age, consentAccepted: consent });
          if (result && !result.ok) setError(result.error);
        });
      }}
    >
      <div className="space-y-4">
        {needAge && (
          <Label className="flex items-start gap-3 text-base font-normal leading-snug">
            <Checkbox checked={age} onCheckedChange={(v) => setAge(v === true)} className="mt-1" />
            <span>Мне есть 14 лет</span>
          </Label>
        )}
        {needConsent && (
          <Label className="flex items-start gap-3 text-base font-normal leading-snug">
            <Checkbox
              checked={consent}
              onCheckedChange={(v) => setConsent(v === true)}
              className="mt-1"
            />
            <span>Согласен(на) на обработку моих данных: почты и прогресса в игре</span>
          </Label>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={!canSubmit}>
        {pending ? "Сохраняем…" : "Продолжить"}
      </Button>
    </form>
  );
}

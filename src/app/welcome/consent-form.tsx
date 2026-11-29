"use client";

import { useState, useTransition } from "react";
import { CheckBox, LegalConsent } from "@/components/legal-consent";
import { cn } from "@/lib/utils";
import { acceptConsent } from "./actions";

type Props = { needAge: boolean; needConsent: boolean };

export function ConsentForm({ needAge, needConsent }: Props) {
  const [age, setAge] = useState(false);
  const [consent, setConsent] = useState({ terms: false, personalData: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const canSubmit = (!needAge || age) && (!needConsent || (consent.terms && consent.personalData)) && !pending;

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSubmit) return;
        setError(null);
        startTransition(async () => {
          const result = await acceptConsent({
            ageConfirmed: age,
            termsAccepted: consent.terms,
            personalDataAccepted: consent.personalData,
            next: new URLSearchParams(window.location.search).get("next"),
          });
          if (result && !result.ok) setError(result.error);
        });
      }}
    >
      <div className="flex flex-col gap-3">
        {needAge && (
          <CheckBox checked={age} onChange={setAge}>
            Мне исполнилось 14 лет
          </CheckBox>
        )}
        {needConsent && <LegalConsent value={consent} onChange={setConsent} />}
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className={cn(
          "flex h-[58px] w-full items-center justify-center rounded-[20px] text-[17px] font-bold",
          canSubmit ? "bg-brand text-white" : "bg-hair text-t2",
        )}
      >
        {pending ? "Сохраняем…" : "Продолжить"}
      </button>
    </form>
  );
}

"use client";

// Галочки согласия по макету «0 · Вход по почте»: квадрат 24×24, радиус 8, чёрный при отметке.
// Нажатие на текст тоже отмечает (не <label>: в WebKit кнопка внутри label переключалась дважды),
// ссылки на документы открываются в новой вкладке и галочку не трогают.

import { useId } from "react";
import Link from "next/link";
import { legalHref } from "@/content/legal";
import { cn } from "@/lib/utils";

export function CheckBox({
  checked,
  onChange,
  invalid,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  invalid?: boolean;
  /** Видимая подпись — она же доступное имя галочки (aria-labelledby). */
  children: React.ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-invalid={invalid || undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          "mt-px flex size-6 flex-none items-center justify-center rounded-lg border-2 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          checked ? "border-ink bg-ink" : invalid ? "border-brand bg-white" : "border-[#bdbdb8] bg-white",
        )}
      >
        {checked && (
          <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-none stroke-white stroke-[3] [stroke-linecap:round] [stroke-linejoin:round]">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </button>
      <span
        id={labelId}
        className="cursor-pointer text-[13px] leading-[1.45] text-[#3d3d3d]"
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest("a")) onChange(!checked);
        }}
      >
        {children}
      </span>
    </div>
  );
}

const lk = "underline decoration-1 underline-offset-2";

function DocLink({ id, children }: { id: Parameters<typeof legalHref>[0]; children: React.ReactNode }) {
  return (
    <Link href={legalHref(id)} target="_blank" className={lk}>
      {children}
    </Link>
  );
}

export type LegalConsentValue = { terms: boolean; personalData: boolean };

/** Две обязательные галочки: соглашение + политика и согласие на обработку персональных данных. */
export function LegalConsent({
  value,
  onChange,
  showErrors,
}: {
  value: LegalConsentValue;
  onChange: (v: LegalConsentValue) => void;
  showErrors?: boolean;
}) {
  return (
    <>
      <CheckBox
        checked={value.terms}
        onChange={(terms) => onChange({ ...value, terms })}
        invalid={showErrors && !value.terms}
      >
        Принимаю <DocLink id="TERMS">Пользовательское соглашение</DocLink> и{" "}
        <DocLink id="PRIVACY">Политику конфиденциальности</DocLink>
      </CheckBox>
      <CheckBox
        checked={value.personalData}
        onChange={(personalData) => onChange({ ...value, personalData })}
        invalid={showErrors && !value.personalData}
      >
        Даю <DocLink id="PERSONAL_DATA">согласие на обработку персональных данных</DocLink>
      </CheckBox>
    </>
  );
}

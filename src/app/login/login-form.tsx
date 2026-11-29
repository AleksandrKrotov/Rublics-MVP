"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { auth as authConfig } from "@/config/economy";
import { CheckBox, LegalConsent, type LegalConsentValue } from "@/components/legal-consent";
import { authClient } from "@/lib/auth-client";
import { LOGIN_CONSENT } from "@/lib/login-consent";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";
import { formatCountdown, maskEmail } from "@/lib/login-format";
import { secondsFromNow, useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { acceptLoginConsent } from "./actions";

type Step = "email" | "code";

const ERROR_TEXT: Record<string, string> = {
  INVALID_OTP: "Код не подошёл. Проверь цифры и попробуй ещё раз.",
  OTP_EXPIRED: "Срок действия кода истёк. Запроси новый.",
  TOO_MANY_ATTEMPTS: "Слишком много попыток. Запроси новый код.",
  INVALID_EMAIL: "Похоже, в адресе почты ошибка.",
};

function errorText(error: { code?: string; message?: string; status?: number } | null) {
  if (!error) return "Что-то пошло не так. Попробуй ещё раз.";
  // Тексты лимитов — с сервера: одинаковые для любой почты, не выдают, есть ли аккаунт
  if ((error.code === "RESEND_COOLDOWN" || error.code === "SEND_LIMIT") && error.message) return error.message;
  if (error.code && ERROR_TEXT[error.code]) return ERROR_TEXT[error.code];
  if (error.status === 429) return "Слишком много запросов. Подожди минуту.";
  return "Что-то пошло не так. Попробуй ещё раз.";
}

/** Куда вернуться после входа: только внутренние пути. */
function nextPath() {
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Сколько секунд осталось до момента `until` (мс); тикает раз в секунду. */
function useSecondsLeft(until: number) {
  const now = useNow(1000);
  return now == null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

const MailIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={cn("flex-none fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]", className)}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M4 7l8 6 8-6" />
  </svg>
);

const primaryBtn = "flex h-[58px] w-full items-center justify-center rounded-[20px] text-[17px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Шапка экрана почты: красный блок с карточкой портфеля и монетами (декор, скрыт от чтения с экрана). */
function Hero() {
  return (
    <div className="relative h-[292px] flex-none overflow-hidden rounded-b-[36px] bg-brand" aria-hidden>
      <svg viewBox="0 0 393 292" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <circle cx="196" cy="168" r="120" fill="none" stroke="#fff" strokeOpacity=".14" strokeWidth="2" />
        <circle cx="196" cy="168" r="176" fill="none" stroke="#fff" strokeOpacity=".10" strokeWidth="2" />
        <circle cx="196" cy="168" r="236" fill="none" stroke="#fff" strokeOpacity=".07" strokeWidth="2" />
        <rect x="52" y="86" width="10" height="10" rx="3" fill="#fff" transform="rotate(20 57 91)" />
        <rect x="332" y="104" width="12" height="12" rx="3" fill="#fff" fillOpacity=".85" transform="rotate(-15 338 110)" />
        <rect x="300" y="236" width="9" height="9" rx="2.5" fill="#522c80" transform="rotate(30 304 240)" />
        <rect x="70" y="232" width="9" height="9" rx="2.5" fill="#522c80" transform="rotate(-25 74 236)" />
        <rect x="346" y="176" width="7" height="7" rx="2" fill="#fff" fillOpacity=".7" transform="rotate(25 349 179)" />
      </svg>
      <div className="absolute top-[78px] left-[calc(50%-124.5px)] flex w-[210px] -rotate-5 flex-col gap-2.5 rounded-3xl bg-white p-4 shadow-[0_14px_32px_rgba(0,0,0,.18)]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-t2">Мой портфель</span>
          <span className="flex h-[22px] items-center rounded-[11px] bg-[#dcfce7] px-2 text-xs font-bold text-pos">+12,4%</span>
        </div>
        <svg viewBox="0 0 178 64" width="178" height="64">
          <path d="M2 54 C 20 52, 28 40, 44 42 S 70 54, 88 36 S 120 28, 138 20 S 164 8, 176 6" fill="none" stroke="#22c55e" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="176" cy="6" r="5" fill="#22c55e" stroke="#fff" strokeWidth="2.5" />
        </svg>
        <div className="flex gap-1.5">
          <span className="flex h-[22px] items-center rounded-[11px] bg-violet-soft px-2 text-[11px] font-bold text-violet">Уровень 1</span>
          <span className="flex h-[22px] items-center rounded-[11px] bg-page px-2 text-[11px] font-semibold text-t2">Квест дня</span>
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- локальная картинка, декор */}
      <img src="/brand/coin.png" alt="" width={84} height={84} className="absolute top-[150px] left-[calc(50%+29.5px)] size-[84px] rotate-12 drop-shadow-[0_10px_14px_rgba(0,0,0,.22)]" />
      {/* eslint-disable-next-line @next/next/no-img-element -- локальная картинка, декор */}
      <img src="/brand/coin.png" alt="" width={44} height={44} className="absolute top-[188px] left-[calc(50%-144.5px)] size-11 -rotate-[14deg] drop-shadow-[0_6px_10px_rgba(0,0,0,.2)]" />
    </div>
  );
}

/**
 * Вход по коду на почту (макет «0 · Вход по почте»).
 * Три галочки обязательны (документы, персональные данные, «Мне исполнилось 14 лет»):
 * без них код не отправляется ни здесь, ни на сервере. После входа отметки пишутся в БД (acceptLoginConsent).
 */
export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState<LegalConsentValue>({ terms: false, personalData: false });
  const [age, setAge] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Повторная отправка — по настоящей паузе сервера (auth.otpResendCooldownSeconds или retryAfter из ответа)
  const [resendAt, setResendAt] = useState(0);
  const secondsLeft = useSecondsLeft(resendAt);

  const trimmed = email.trim();
  const emailValid = EMAIL_RE.test(trimmed);
  const consentOk = consent.terms && consent.personalData && age;
  const ready = emailValid && consentOk;

  async function sendCode() {
    setPending(true);
    setError(null);
    // Галочки уходят вместе с запросом: сервер без всех трёх код не отправит
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: trimmed,
      type: "sign-in",
      ...LOGIN_CONSENT,
    } as { email: string; type: "sign-in" });
    setPending(false);
    if (error) {
      setError(errorText(error));
      const retryAfter = (error as { retryAfter?: number }).retryAfter;
      if (error.code === "RESEND_COOLDOWN" && retryAfter) setResendAt(secondsFromNow(retryAfter));
      return;
    }
    setStep("code");
    setCode("");
    setResendAt(secondsFromNow(authConfig.otpResendCooldownSeconds));
  }

  async function verify(otp: string) {
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.emailOtp({ email: trimmed, otp });
    if (error) {
      setPending(false);
      setError(errorText(error));
      setCode("");
      return;
    }
    // Галочки со страницы входа → журнал согласий и отметка 14+. Не вышло — /welcome спросит ещё раз.
    const consent = await acceptLoginConsent(LOGIN_CONSENT).catch(() => null);
    // Новому игроку ещё нужны опрос и персонаж: ссылку, открытую до входа, несём через них
    const step = consent && consent.ok ? consent.step : null;
    router.replace(step ? stepWithNext(step, nextPath()) : nextPath());
    router.refresh();
  }

  if (step === "email") {
    const showEmailErr = attempted && !emailValid;
    return (
      <form
        className="flex flex-1 flex-col"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          if (!ready) {
            setAttempted(true);
            return;
          }
          void sendCode();
        }}
      >
        <Hero />
        <div className="flex flex-1 flex-col gap-5 px-4 pt-7 pb-8">
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[30px] leading-[1.1] font-bold">Вход в приложение</h1>
            <span className="text-base leading-[1.4] text-t2">Отправим код на почту. Пароль придумывать не нужно</span>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="email" className="px-1 text-[13px] font-semibold">
              Электронная почта
            </label>
            <div
              className={cn(
                "flex h-[58px] items-center gap-3 rounded-[18px] border-2 bg-white px-4",
                showEmailErr ? "border-brand" : email.length > 0 ? "border-ink" : "border-transparent",
              )}
            >
              <MailIcon className="size-[22px] text-t2" />
              <input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="name@mail.ru"
                maxLength={320}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={showEmailErr}
                aria-describedby={showEmailErr ? "email-error" : undefined}
                className="min-w-0 flex-1 border-0 bg-transparent text-[17px] font-medium outline-none placeholder:text-t3"
              />
            </div>
            {showEmailErr && (
              <span id="email-error" role="alert" className="px-1 text-[13px] font-medium text-[#b91c1c]">
                {email.length === 0 ? "Введи адрес почты" : "Проверь адрес: похоже, в нём опечатка"}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <LegalConsent value={consent} onChange={setConsent} showErrors={attempted} />
            <CheckBox checked={age} onChange={setAge} invalid={attempted && !age}>
              Мне исполнилось 14 лет
            </CheckBox>
            {attempted && !consentOk && (
              <span role="alert" className="px-1 text-[13px] font-medium text-[#b91c1c]">
                Отметь все три пункта, чтобы получить код
              </span>
            )}
          </div>

          {error && (
            <p role="alert" className="m-0 px-1 text-[13px] font-medium text-[#b91c1c]">
              {error}
            </p>
          )}

          <div className="mt-auto flex flex-col gap-3">
            <button
              type="submit"
              aria-disabled={!ready || pending}
              className={cn(primaryBtn, ready && !pending ? "bg-brand text-white" : "bg-hair text-t2")}
            >
              {pending ? "Отправляем…" : "Получить код"}
            </button>
            <span className="px-2 text-center text-xs leading-[1.45] text-t2">
              Сервис для подростков от 14 лет. Письмо с кодом может прийти в «Спам»
            </span>
          </div>
        </div>
      </form>
    );
  }

  const len = authConfig.otpLength;
  const back = () => {
    setStep("email");
    setError(null);
  };
  return (
    <form
      className="flex flex-1 flex-col gap-6 px-4 pt-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === len && !pending) void verify(code);
      }}
    >
      <button type="button" onClick={back} aria-label="Назад" className="flex size-11 items-center justify-center rounded-full bg-white">
        <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>

      <div className="flex flex-col gap-3">
        <span className="flex size-16 items-center justify-center rounded-[22px] bg-[#fce2e1] text-brand">
          <MailIcon className="size-8" />
        </span>
        <h1 className="m-0 mt-1 text-[30px] leading-[1.1] font-bold">Введи код из письма</h1>
        <span className="text-base leading-[1.4] text-t2">
          Отправили {len} цифр на <b className="font-semibold text-ink">{maskEmail(trimmed)}</b>
        </span>
        <button type="button" onClick={back} className="min-h-8 self-start text-[15px] font-semibold underline underline-offset-[3px]">
          Изменить почту
        </button>
      </div>

      <div className="relative">
        <div className="grid grid-cols-6 gap-2" aria-hidden>
          {Array.from({ length: len }, (_, i) => (
            <div
              key={i}
              className={cn(
                "flex h-[60px] items-center justify-center rounded-2xl border-2 bg-white text-[26px] font-bold",
                i === Math.min(code.length, len - 1) && code.length < len ? "border-ink" : "border-transparent",
              )}
            >
              {code[i] ?? ""}
            </div>
          ))}
        </div>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={len}
          aria-label="Код из письма"
          autoFocus
          disabled={pending}
          value={code}
          onChange={(e) => {
            const value = e.target.value.replace(/\D/g, "").slice(0, len);
            setCode(value);
            if (value.length === len) void verify(value);
          }}
          className="absolute inset-0 size-full border-0 bg-transparent text-base opacity-0 outline-none"
        />
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm font-medium text-[#b91c1c]">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {secondsLeft > 0 ? (
          <span className="text-sm text-t2" data-testid="resend-timer">
            Отправить ещё раз можно через {formatCountdown(secondsLeft)}
          </span>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => void sendCode()}
            className="min-h-8 self-start text-[15px] font-semibold underline underline-offset-[3px] disabled:text-t2"
          >
            Отправить ещё раз
          </button>
        )}
        <span className="text-sm text-t2">Письма нет? Проверь папку «Спам».</span>
      </div>

      <div className="mt-auto">
        <button
          type="submit"
          disabled={code.length < len || pending}
          className={cn(primaryBtn, code.length === len && !pending ? "bg-brand text-white" : "bg-hair text-t2")}
        >
          {pending ? "Входим…" : "Войти"}
        </button>
      </div>
    </form>
  );
}

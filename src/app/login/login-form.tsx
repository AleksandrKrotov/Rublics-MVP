"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { auth as authConfig } from "@/config/economy";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/lib/safe-redirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";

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

/**
 * Вход по коду на почту. Галочек здесь нет: возраст и согласие
 * спрашиваем после входа на /welcome — только новым игрокам и при смене текста согласия.
 */
export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Пауза перед повторной отправкой: без обратного отсчёта, кнопка просто недоступна
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => setCooldownSeconds(0), cooldownSeconds * 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  async function sendCode() {
    setPending(true);
    setError(null);
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: "sign-in",
    });
    setPending(false);
    if (error) {
      setError(errorText(error));
      const retryAfter = (error as { retryAfter?: number }).retryAfter;
      if (error.code === "RESEND_COOLDOWN" && retryAfter) setCooldownSeconds(retryAfter);
      return;
    }
    setStep("code");
    setCode("");
    setCooldownSeconds(authConfig.otpResendCooldownSeconds);
  }

  async function verify(otp: string) {
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.emailOtp({ email: email.trim(), otp });
    if (error) {
      setPending(false);
      setError(errorText(error));
      setCode("");
      return;
    }
    router.replace(nextPath());
    router.refresh();
  }

  if (step === "email") {
    const canSubmit = email.includes("@") && !pending;
    return (
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) void sendCode();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="email">Почта</Label>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.ru"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 text-base"
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={!canSubmit}>
          {pending ? "Отправляем…" : "Получить код"}
        </Button>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="font-medium">Введи код из письма</p>
        <p className="text-sm text-muted-foreground">
          Отправили на <span className="font-medium text-foreground">{email.trim()}</span>
        </p>
        <p className="text-sm text-muted-foreground">Письма нет? Проверьте папку „Спам“.</p>
      </div>

      <InputOTP
        maxLength={authConfig.otpLength}
        inputMode="numeric"
        pattern="^[0-9]+$"
        autoFocus
        value={code}
        disabled={pending}
        onChange={(value) => {
          setCode(value);
          if (value.length === authConfig.otpLength) void verify(value);
        }}
        aria-label="Код из письма"
      >
        <InputOTPGroup>
          {Array.from({ length: authConfig.otpLength }, (_, i) => (
            <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
          ))}
        </InputOTPGroup>
      </InputOTP>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Button
          variant="outline"
          className="h-11"
          disabled={pending || cooldownSeconds > 0}
          onClick={() => void sendCode()}
        >
          Отправить ещё раз
        </Button>
        {cooldownSeconds > 0 && (
          <p className="text-center text-sm text-muted-foreground">Можно запросить новый код через минуту</p>
        )}
        <Button
          variant="ghost"
          className="h-11"
          disabled={pending}
          onClick={() => {
            setStep("email");
            setError(null);
          }}
        >
          Изменить почту
        </Button>
      </div>
    </div>
  );
}

import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-8 space-y-2">
        <p className="text-sm font-semibold tracking-wide text-primary">Рубликс</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">Вход</h1>
        <p className="text-muted-foreground">
          Учебная биржа с виртуальными деньгами. Пришлём код на почту — пароль не нужен.
        </p>
      </div>
      <LoginForm />
    </main>
  );
}

import { LoginForm } from "./login-form";

/** Вход по почте — макет «0 · Вход по почте». */
export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col overflow-hidden bg-page">
      <LoginForm />
    </main>
  );
}

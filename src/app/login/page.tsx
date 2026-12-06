import { CountVisit } from "@/components/metrics/count-visit";
import { LoginForm } from "./login-form";

/** Вход по почте — макет «0 · Вход по почте». */
export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-app max-w-md flex-col overflow-hidden bg-page">
      <CountVisit event="login_open" />
      <LoginForm />
    </main>
  );
}

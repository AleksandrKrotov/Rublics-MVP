import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SplashScreen } from "@/components/splash/splash-screen";
import { checkTestHooks } from "@/lib/login-code-logging";

// Тестовая страница для автотестов: экран загрузки без ожидания сервера.
// Только с E2E_TEST_HOOKS=true на localhost (на сервере с этим флагом приложение не стартует); иначе 404.
async function SplashForTests() {
  await connection(); // флаг читаем при запросе, а не при сборке
  const hooks = checkTestHooks();
  if (!hooks.enabled || !hooks.ok) notFound();
  return <SplashScreen />;
}

export default function SplashTestPage() {
  return (
    <Suspense>
      <SplashForTests />
    </Suspense>
  );
}

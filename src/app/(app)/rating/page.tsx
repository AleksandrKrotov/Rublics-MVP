import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ScreenPlaceholder } from "@/components/screen-placeholder";
import { isDemoMode } from "@/lib/demo/guard";

export default async function RatingPage() {
  // Образ один для прода и демо: проверка — при запросе, а не при сборке
  await connection();
  // Демо-стенд: рейтинга нет и в меню, адрес — 404
  if (isDemoMode()) notFound();
  return <ScreenPlaceholder title="Рейтинг" description="Откроется на 5-м уровне." />;
}

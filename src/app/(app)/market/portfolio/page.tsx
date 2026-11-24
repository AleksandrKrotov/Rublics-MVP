import { redirect } from "next/navigation";

// Старый адрес: портфель теперь — главный экран раздела.
export default function OldPortfolioPage() {
  redirect("/market");
}

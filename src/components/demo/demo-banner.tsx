// Плашка демо-стенда вверху разделов: срок жизни данных и «Начать заново» (новый демо-игрок, POST /api/demo/restart).
import { demo } from "@/config/economy";
import { plural } from "@/lib/format";

export function DemoBanner() {
  const hours = demo.playerTtlHours;
  return (
    <div className="sticky top-0 z-40 bg-[#1d1d1f] pt-[env(safe-area-inset-top)] text-white" data-testid="demo-banner">
      <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-2">
        <p className="min-w-0 flex-1 text-[13px] leading-[1.35]">
          Демо-версия · данные удаляются через {hours} {plural(hours, ["час", "часа", "часов"])}
        </p>
        <form action="/api/demo/restart" method="post">
          <button type="submit" className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/25">
            Начать заново
          </button>
        </form>
      </div>
    </div>
  );
}

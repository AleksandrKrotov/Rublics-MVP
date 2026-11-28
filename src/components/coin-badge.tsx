// Баланс монет (макеты «7», «13»: фиолетовая плашка с монетой). «Рубликсы» из макетов у нас — «монеты».
// Иконка — локальный файл public/brand/coin.png.
import { formatInt, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

export function CoinIcon({ size = 24 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- маленькая локальная иконка, оптимизация не нужна
  return <img src="/brand/coin.png" alt="" width={size} height={size} className="block flex-none" style={{ width: size, height: size }} />;
}

export function CoinBadge({ coins, className }: { coins: number; className?: string }) {
  return (
    <span
      className={cn("flex h-11 items-center gap-1.5 rounded-[22px] bg-violet pr-3.5 pl-2.5 text-sm font-semibold text-white", className)}
      aria-label={`Монеты: ${formatInt(coins)} ${plural(coins, ["монета", "монеты", "монет"])}`}
      data-testid="coin-balance"
    >
      <CoinIcon />
      <span aria-hidden>{formatInt(coins)}</span>
    </span>
  );
}

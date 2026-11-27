import Link from "next/link";
import { BottomBar, CloseLink, Disclaimer, XpChip, primaryBtn } from "@/components/learning/ui";

/** Обложка теста блока и финального теста: что проверяем, порог, награда, «Начать». */
export function TestCover({
  badge,
  title,
  text,
  chips,
  note,
  startHref,
  best,
}: {
  badge: string;
  title: string;
  text: string;
  chips: string[];
  note: string;
  startHref: string;
  best?: string | null;
}) {
  return (
    <div className="-mt-2 flex flex-col gap-5">
      <CloseLink />
      <div className="relative h-[180px] overflow-hidden rounded-[28px] bg-ink text-white">
        <svg viewBox="0 0 361 180" width="100%" height="180" aria-hidden className="absolute inset-0">
          <polyline points="20,140 70,120 110,128 160,90 210,98 260,58 340,30" fill="none" stroke="#a58bc7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="340" cy="30" r="6" fill="#a58bc7" />
          <circle cx="260" cy="58" r="4" fill="#e9110b" />
          <circle cx="110" cy="128" r="4" fill="#3b82f6" />
        </svg>
        <span className="absolute bottom-[18px] left-5 flex h-7 items-center rounded-[14px] bg-violet px-3 text-[13px] font-bold">{badge}</span>
      </div>
      <div className="flex flex-col gap-2.5">
        <h1 className="m-0 text-[32px] leading-[1.1] font-bold">{title}</h1>
        <p className="m-0 text-[17px] leading-normal">{text}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <XpChip key={c}>{c}</XpChip>
        ))}
      </div>
      <span className="-mt-2 text-[12px] leading-snug text-t2">{note}</span>
      {best && <span className="rounded-2xl bg-white px-4 py-3 text-[14px] font-semibold">{best}</span>}
      <Disclaimer />
      <BottomBar>
        <Link href={startHref} className={primaryBtn}>
          Начать
        </Link>
      </BottomBar>
    </div>
  );
}

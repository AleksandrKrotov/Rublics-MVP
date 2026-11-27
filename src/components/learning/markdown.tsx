// Markdown урока — ограниченный набор (описан в src/content/learning/README.md):
// ## и ### заголовки, абзацы, **жирный**, *курсив*, списки «- » и «1. », врезка «> », картинка ![подпись](/learning/файл),
// таблица «| a | b |», карточка «::: card Заголовок … :::» и рисунок «::visual N» (данные — visuals/<урок>.json).
// Рендерим React-элементами (без dangerouslySetInnerHTML): разметка из контента не может выполнить код.

import { LessonVisual } from "@/components/learning/visual";
import type { Visual } from "@/lib/learning/content";

/** Строчное: **жирный** и *курсив*; \_ и \* — просто символы. */
function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const src = text.replace(/\\([_*])/g, "$1");
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    out.push(m[1] != null ? <strong key={m.index} className="font-semibold">{m[1]}</strong> : <em key={m.index}>{m[2]}</em>);
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

export type Block =
  | { t: "h2" | "h3" | "p" | "quote"; text: string }
  | { t: "ul" | "ol"; items: string[] }
  | { t: "img"; alt: string; src: string }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "card"; title: string; blocks: Block[] }
  | { t: "visual"; n: string };

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: "p", text: para.join(" ") });
    para = [];
  };
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      flush();
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^:::\s*card\s+(.+)$/))) {
      flush();
      const inner: string[] = [];
      while (i + 1 < lines.length && lines[i + 1].trim() !== ":::") inner.push(lines[++i]);
      i++; // закрывающее :::
      blocks.push({ t: "card", title: m[1].trim(), blocks: parseMarkdown(inner.join("\n")) });
    } else if ((m = line.match(/^::visual\s+(\d+)$/))) {
      flush();
      blocks.push({ t: "visual", n: m[1] });
    } else if (/^\|.*\|$/.test(line)) {
      flush();
      const rows = [cells(line)];
      while (i + 1 < lines.length && /^\|.*\|$/.test(lines[i + 1].trim())) rows.push(cells(lines[++i]));
      const body = rows.filter((r, k) => !(k === 1 && r.every((c) => /^:?-{2,}:?$/.test(c))));
      blocks.push({ t: "table", head: body[0], rows: body.slice(1) });
    } else if ((m = line.match(/^(#{2,3})\s+(.+)$/))) {
      flush();
      blocks.push({ t: m[1].length === 2 ? "h2" : "h3", text: m[2] });
    } else if ((m = line.match(/^!\[([^\]]*)\]\((\/learning\/[\w./-]+)\)$/))) {
      flush();
      blocks.push({ t: "img", alt: m[1], src: m[2] });
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flush();
      const prev = blocks.at(-1);
      if (prev?.t === "quote") prev.text += ` ${m[1]}`;
      else blocks.push({ t: "quote", text: m[1] });
    } else if ((m = line.match(/^(?:[-*]|(\d+)\.)\s+(.+)$/))) {
      flush();
      const t = m[1] ? "ol" : "ul";
      const prev = blocks.at(-1);
      if (prev && prev.t === t) prev.items.push(m[2]);
      else blocks.push({ t, items: [m[2]] });
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}

type Variant = "lesson" | "article";

function Blocks({ blocks, variant, visuals, inCard }: { blocks: Block[]; variant: Variant; visuals: Record<string, Visual>; inCard?: boolean }) {
  const article = variant === "article";
  return blocks.map((b, i) => {
    switch (b.t) {
      case "h2":
        return <h2 key={i} className={article ? "m-0 mt-2 text-xl leading-[1.25] font-bold" : "m-0 mt-2 text-[22px] leading-[1.2] font-bold"}>{inline(b.text)}</h2>;
      case "h3":
        return <h3 key={i} className="m-0 pt-1 text-[17px] font-bold">{inline(b.text)}</h3>;
      case "quote":
        return (
          <div key={i} className={article || inCard ? "rounded-[20px] bg-white p-4 text-[15px] leading-[1.45] text-ink" : "rounded-2xl bg-violet-soft px-4 py-3 text-[15px] text-ink"}>
            {inline(b.text)}
          </div>
        );
      case "ul":
      case "ol": {
        const List = b.t;
        return (
          <List key={i} className={`m-0 flex flex-col gap-1.5 pl-5 ${b.t === "ul" ? "list-disc" : "list-decimal"}`}>
            {b.items.map((it, j) => (
              <li key={j}>{inline(it)}</li>
            ))}
          </List>
        );
      }
      case "img":
        return (
          <figure key={i} className="m-0 flex flex-col gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- локальная картинка урока из public/learning */}
            <img src={b.src} alt={b.alt} className="w-full rounded-2xl" loading="lazy" />
            {b.alt && <figcaption className="text-[13px] text-t2">{b.alt}</figcaption>}
          </figure>
        );
      case "table":
        return (
          <div key={i} className="-mx-1 overflow-x-auto rounded-2xl bg-white" tabIndex={0} role="region" aria-label="Таблица">
            <table className="w-full min-w-[480px] border-collapse text-left text-[13px] leading-snug">
              <thead>
                <tr>
                  {b.head.map((h, j) => (
                    <th key={j} scope="col" className="border-b border-hair px-3 py-2.5 align-bottom font-semibold text-t2">
                      {inline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, j) => (
                  <tr key={j} className={j > 0 ? "border-t border-line" : undefined}>
                    {r.map((c, k) => (
                      <td key={k} className={`px-3 py-2.5 align-top ${k === 0 ? "font-medium" : ""}`}>
                        {inline(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "card":
        return (
          <section key={i} className="flex flex-col gap-2 rounded-[20px] bg-white p-4 text-base leading-[1.45]" aria-label={b.title}>
            <span className="text-[13px] font-bold text-brand">{b.title}</span>
            <Blocks blocks={b.blocks} variant={variant} visuals={visuals} inCard />
          </section>
        );
      case "visual": {
        const v = visuals[b.n];
        return v ? <LessonVisual key={i} visual={v} /> : null;
      }
      default:
        return <p key={i} className="m-0">{inline(b.text)}</p>;
    }
  });
}

/** variant="article" — статья новости (макет «7.2»): текст 16/1.55, врезка — белая карточка. */
export function Markdown({ source, variant = "lesson", visuals = {} }: { source: string; variant?: Variant; visuals?: Record<string, Visual> }) {
  const article = variant === "article";
  return (
    <div className={article ? "flex flex-col gap-4 text-base leading-[1.55]" : "flex flex-col gap-[18px] text-[17px] leading-[1.55]"}>
      <Blocks blocks={parseMarkdown(source)} variant={variant} visuals={visuals} />
    </div>
  );
}

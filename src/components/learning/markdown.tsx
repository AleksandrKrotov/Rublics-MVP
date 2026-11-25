// Markdown урока — ограниченный набор (описан в src/content/learning/README.md):
// ## и ### заголовки, абзацы, **жирный**, *курсив*, списки «- » и «1. », врезка «> », картинка ![подпись](/learning/файл).
// Рендерим React-элементами (без dangerouslySetInnerHTML): разметка из контента не может выполнить код.


/** Строчное: **жирный** и *курсив*. */
function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] != null ? <strong key={m.index} className="font-semibold">{m[1]}</strong> : <em key={m.index}>{m[2]}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { t: "h2" | "h3" | "p" | "quote"; text: string }
  | { t: "ul" | "ol"; items: string[] }
  | { t: "img"; alt: string; src: string };

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{2,3})\s+(.+)$/))) {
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

export function Markdown({ source }: { source: string }) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-[1.5]">
      {parseMarkdown(source).map((b, i) => {
        switch (b.t) {
          case "h2":
            return <h2 key={i} className="m-0 pt-2 text-xl font-bold">{inline(b.text)}</h2>;
          case "h3":
            return <h3 key={i} className="m-0 pt-1 text-[17px] font-bold">{inline(b.text)}</h3>;
          case "quote":
            return (
              <div key={i} className="rounded-2xl bg-violet-soft px-4 py-3 text-[15px] text-ink">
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
          default:
            return <p key={i} className="m-0">{inline(b.text)}</p>;
        }
      })}
    </div>
  );
}


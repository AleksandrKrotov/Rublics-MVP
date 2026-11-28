"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// Горизонтальная лента (сторис, секторы). На телефоне — обычная прокрутка пальцем, ничего не меняем.
// На устройствах с мышью (hover + точный указатель) добавляем: колесо → прокрутка вбок, перетаскивание мышью
// и стрелки «‹ ›» по краям (видны только там — стили .hscroll-* в globals.css).

type Props = React.HTMLAttributes<HTMLDivElement> & { children: React.ReactNode };

const DRAG_THRESHOLD = 5;

function hasMouse() {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function HScroller({ className, children, ...rest }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges({ start: el.scrollLeft <= 1, end: el.scrollLeft >= max - 1 });
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener("scroll", update, { passive: true });

    // Колесо мыши: вертикальную прокрутку превращаем в горизонтальную, пока ленте есть куда ехать —
    // на краю колесо снова прокручивает страницу. Горизонтальный жест тачпада работает и так.
    const onWheel = (e: WheelEvent) => {
      if (!hasMouse() || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if ((delta < 0 && el.scrollLeft <= 0) || (delta > 0 && el.scrollLeft >= max - 1)) return;
      e.preventDefault();
      el.scrollLeft += delta;
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    // Перетаскивание мышью (только мышь: касания и перо прокручиваются браузером)
    let drag: { x: number; left: number; moved: boolean; id: number } | null = null;
    let suppressClick = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || el.scrollWidth <= el.clientWidth) return;
      drag = { x: e.clientX, left: el.scrollLeft, moved: false, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
      if (!drag.moved) {
        drag.moved = true;
        el.setPointerCapture(e.pointerId);
        el.dataset.dragging = "true";
      }
      el.scrollLeft = drag.left - dx;
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved) {
        suppressClick = true; // отпустили после перетаскивания — это не нажатие на карточку
        el.releasePointerCapture(e.pointerId);
        delete el.dataset.dragging;
      }
      drag = null;
    };
    const onClick = (e: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onDragStart = (e: DragEvent) => e.preventDefault(); // ссылки и картинки не «утаскиваются» браузером
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("dragstart", onDragStart);

    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", update);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("dragstart", onDragStart);
    };
  }, []);

  const scrollBy = (dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="relative">
      <div ref={ref} className={cn("hscroll", className)} {...rest}>
        {children}
      </div>
      <button type="button" className="hscroll-arrow hscroll-arrow-prev" aria-label="Прокрутить назад" disabled={edges.start} onClick={() => scrollBy(-1)} tabIndex={-1}>
        ‹
      </button>
      <button type="button" className="hscroll-arrow hscroll-arrow-next" aria-label="Прокрутить вперёд" disabled={edges.end} onClick={() => scrollBy(1)} tabIndex={-1}>
        ›
      </button>
    </div>
  );
}

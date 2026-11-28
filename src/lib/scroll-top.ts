/**
 * Прокрутить экран приложения наверх. На компьютере приложение прокручивается внутри рамки телефона
 * (`[data-app-scroll]`, src/components/device-frame.tsx), на телефоне — окно.
 */
export function scrollAppToTop() {
  document.querySelector<HTMLElement>("[data-app-scroll]")?.scrollTo({ top: 0 });
  window.scrollTo({ top: 0 });
}

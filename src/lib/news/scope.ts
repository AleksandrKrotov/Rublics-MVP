/** ?secid=SBER — листаем только новости бумаги, «Закрыть» ведёт обратно на её вкладку «Новости». */
export function storyScope(secidRaw: string | string[] | undefined) {
  const secid = typeof secidRaw === "string" && /^[A-Z0-9-]{1,20}$/.test(secidRaw) ? secidRaw : undefined;
  return {
    secid,
    query: secid ? `?secid=${secid}` : "",
    closeHref: secid ? `/market/${secid}/news` : "/",
  };
}

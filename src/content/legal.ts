// Юридические документы: адреса страниц и названия. Тексты пока готовятся (версия — auth.consentVersion).
// Порядок и ключи совпадают с enum LegalDocument в схеме.

export const LEGAL_DOCS = {
  TERMS: { slug: "terms", title: "Пользовательское соглашение" },
  PRIVACY: { slug: "privacy", title: "Политика конфиденциальности" },
  PERSONAL_DATA: { slug: "consent", title: "Согласие на обработку персональных данных" },
} as const;

export type LegalDocId = keyof typeof LEGAL_DOCS;
export const LEGAL_DOC_IDS = Object.keys(LEGAL_DOCS) as LegalDocId[];

export function legalHref(id: LegalDocId) {
  return `/legal/${LEGAL_DOCS[id].slug}`;
}

export function legalDocBySlug(slug: string) {
  return LEGAL_DOC_IDS.find((id) => LEGAL_DOCS[id].slug === slug) ?? null;
}

/** Текст-заглушка, пока документ не готов. */
export const LEGAL_DRAFT_TEXT = "Документ готовится и появится здесь до начала пилота";

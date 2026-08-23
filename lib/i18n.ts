"use client";

import { useCallback } from "react";
import { en, it, type Dict, type DictKey } from "./locales/base";
import { de, es, fr, pt } from "./locales/europe";
import { ar, ja, ru, zh } from "./locales/world";
import { languageMeta } from "./languages";
import { useSettings } from "./store";

const DICTIONARIES: Record<string, Dict> = {
  it,
  en,
  es,
  fr,
  de,
  pt,
  ru,
  zh,
  ja,
  ar,
};

export type { DictKey };

export function dictionaryFor(code: string): Dict {
  return DICTIONARIES[code] ?? en;
}

export function translate(code: string, key: DictKey): string {
  return dictionaryFor(code)[key] ?? en[key] ?? key;
}

export function useI18n() {
  const [settings] = useSettings();
  const lang = settings.language;
  const meta = languageMeta(lang);

  const t = useCallback((key: DictKey) => translate(lang, key), [lang]);

  return {
    t,
    lang,
    meta,
    dir: meta.dir ?? "ltr",
    /** Locale completo per date e numeri. */
    locale: lang,
  };
}

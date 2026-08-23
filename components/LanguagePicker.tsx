"use client";

import { LANGUAGES } from "../lib/languages";
import { useI18n } from "../lib/i18n";
import { useSettings } from "../lib/store";

type Props = {
  id?: string;
  compact?: boolean;
};

export default function LanguagePicker({ id, compact = false }: Props) {
  const { t } = useI18n();
  const [settings, setSettings] = useSettings();

  const translated = LANGUAGES.filter((l) => l.ui);
  const others = LANGUAGES.filter((l) => !l.ui);

  return (
    <div className="select">
      <select
        id={id}
        value={settings.language}
        aria-label={t("account.language")}
        onChange={(event) =>
          setSettings({ ...settings, language: event.target.value })
        }
      >
        <optgroup label={t("account.uiTranslated")}>
          {translated.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.native}
              {compact ? "" : ` — ${lang.english}`}
            </option>
          ))}
        </optgroup>

        <optgroup label={t("account.uiEnglish")}>
          {others.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.native}
              {compact ? "" : ` — ${lang.english}`}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

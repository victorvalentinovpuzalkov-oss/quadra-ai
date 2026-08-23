export type LanguageMeta = {
  /** Codice BCP 47, usato anche dal riconoscimento vocale. */
  code: string;
  /** Nome della lingua nella lingua stessa. */
  native: string;
  english: string;
  dir?: "rtl";
  /** true quando l'interfaccia è tradotta; le altre usano l'inglese. */
  ui?: boolean;
};

/**
 * Ogni lingua di questo elenco può essere scelta dall'utente: determina la
 * lingua in cui risponde il modello, la formattazione di date e numeri e la
 * lingua del riconoscimento vocale. Quelle con `ui: true` hanno anche
 * l'interfaccia tradotta.
 */
export const LANGUAGES: LanguageMeta[] = [
  { code: "it", native: "Italiano", english: "Italian", ui: true },
  { code: "en", native: "English", english: "English", ui: true },
  { code: "es", native: "Español", english: "Spanish", ui: true },
  { code: "fr", native: "Français", english: "French", ui: true },
  { code: "de", native: "Deutsch", english: "German", ui: true },
  { code: "pt", native: "Português", english: "Portuguese", ui: true },
  { code: "ru", native: "Русский", english: "Russian", ui: true },
  { code: "zh", native: "中文", english: "Chinese", ui: true },
  { code: "ja", native: "日本語", english: "Japanese", ui: true },
  { code: "ar", native: "العربية", english: "Arabic", dir: "rtl", ui: true },

  { code: "af", native: "Afrikaans", english: "Afrikaans" },
  { code: "sq", native: "Shqip", english: "Albanian" },
  { code: "am", native: "አማርኛ", english: "Amharic" },
  { code: "hy", native: "Հայերեն", english: "Armenian" },
  { code: "az", native: "Azərbaycanca", english: "Azerbaijani" },
  { code: "eu", native: "Euskara", english: "Basque" },
  { code: "be", native: "Беларуская", english: "Belarusian" },
  { code: "bn", native: "বাংলা", english: "Bengali" },
  { code: "bs", native: "Bosanski", english: "Bosnian" },
  { code: "bg", native: "Български", english: "Bulgarian" },
  { code: "my", native: "မြန်မာ", english: "Burmese" },
  { code: "ca", native: "Català", english: "Catalan" },
  { code: "ceb", native: "Cebuano", english: "Cebuano" },
  { code: "hr", native: "Hrvatski", english: "Croatian" },
  { code: "cs", native: "Čeština", english: "Czech" },
  { code: "da", native: "Dansk", english: "Danish" },
  { code: "nl", native: "Nederlands", english: "Dutch" },
  { code: "et", native: "Eesti", english: "Estonian" },
  { code: "fil", native: "Filipino", english: "Filipino" },
  { code: "fi", native: "Suomi", english: "Finnish" },
  { code: "gl", native: "Galego", english: "Galician" },
  { code: "ka", native: "ქართული", english: "Georgian" },
  { code: "el", native: "Ελληνικά", english: "Greek" },
  { code: "gu", native: "ગુજરાતી", english: "Gujarati" },
  { code: "ha", native: "Hausa", english: "Hausa" },
  { code: "he", native: "עברית", english: "Hebrew", dir: "rtl" },
  { code: "hi", native: "हिन्दी", english: "Hindi" },
  { code: "hu", native: "Magyar", english: "Hungarian" },
  { code: "is", native: "Íslenska", english: "Icelandic" },
  { code: "ig", native: "Igbo", english: "Igbo" },
  { code: "id", native: "Bahasa Indonesia", english: "Indonesian" },
  { code: "ga", native: "Gaeilge", english: "Irish" },
  { code: "jv", native: "Basa Jawa", english: "Javanese" },
  { code: "kn", native: "ಕನ್ನಡ", english: "Kannada" },
  { code: "kk", native: "Қазақша", english: "Kazakh" },
  { code: "km", native: "ភាសាខ្មែរ", english: "Khmer" },
  { code: "rw", native: "Kinyarwanda", english: "Kinyarwanda" },
  { code: "ko", native: "한국어", english: "Korean" },
  { code: "ku", native: "Kurdî", english: "Kurdish" },
  { code: "ky", native: "Кыргызча", english: "Kyrgyz" },
  { code: "lo", native: "ລາວ", english: "Lao" },
  { code: "lv", native: "Latviešu", english: "Latvian" },
  { code: "lt", native: "Lietuvių", english: "Lithuanian" },
  { code: "lb", native: "Lëtzebuergesch", english: "Luxembourgish" },
  { code: "mk", native: "Македонски", english: "Macedonian" },
  { code: "mg", native: "Malagasy", english: "Malagasy" },
  { code: "ms", native: "Bahasa Melayu", english: "Malay" },
  { code: "ml", native: "മലയാളം", english: "Malayalam" },
  { code: "mt", native: "Malti", english: "Maltese" },
  { code: "mi", native: "Te Reo Māori", english: "Maori" },
  { code: "mr", native: "मराठी", english: "Marathi" },
  { code: "mn", native: "Монгол", english: "Mongolian" },
  { code: "ne", native: "नेपाली", english: "Nepali" },
  { code: "no", native: "Norsk", english: "Norwegian" },
  { code: "ny", native: "Chichewa", english: "Nyanja" },
  { code: "or", native: "ଓଡ଼ିଆ", english: "Odia" },
  { code: "ps", native: "پښتو", english: "Pashto", dir: "rtl" },
  { code: "fa", native: "فارسی", english: "Persian", dir: "rtl" },
  { code: "pl", native: "Polski", english: "Polish" },
  { code: "pa", native: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { code: "ro", native: "Română", english: "Romanian" },
  { code: "sr", native: "Српски", english: "Serbian" },
  { code: "sn", native: "ChiShona", english: "Shona" },
  { code: "sd", native: "سنڌي", english: "Sindhi", dir: "rtl" },
  { code: "si", native: "සිංහල", english: "Sinhala" },
  { code: "sk", native: "Slovenčina", english: "Slovak" },
  { code: "sl", native: "Slovenščina", english: "Slovenian" },
  { code: "so", native: "Soomaali", english: "Somali" },
  { code: "st", native: "Sesotho", english: "Sotho" },
  { code: "su", native: "Basa Sunda", english: "Sundanese" },
  { code: "sw", native: "Kiswahili", english: "Swahili" },
  { code: "sv", native: "Svenska", english: "Swedish" },
  { code: "tg", native: "Тоҷикӣ", english: "Tajik" },
  { code: "ta", native: "தமிழ்", english: "Tamil" },
  { code: "tt", native: "Татарча", english: "Tatar" },
  { code: "te", native: "తెలుగు", english: "Telugu" },
  { code: "th", native: "ไทย", english: "Thai" },
  { code: "tr", native: "Türkçe", english: "Turkish" },
  { code: "tk", native: "Türkmençe", english: "Turkmen" },
  { code: "uk", native: "Українська", english: "Ukrainian" },
  { code: "ur", native: "اردو", english: "Urdu", dir: "rtl" },
  { code: "ug", native: "ئۇيغۇرچە", english: "Uyghur", dir: "rtl" },
  { code: "uz", native: "Oʻzbekcha", english: "Uzbek" },
  { code: "vi", native: "Tiếng Việt", english: "Vietnamese" },
  { code: "cy", native: "Cymraeg", english: "Welsh" },
  { code: "xh", native: "isiXhosa", english: "Xhosa" },
  { code: "yi", native: "ייִדיש", english: "Yiddish", dir: "rtl" },
  { code: "yo", native: "Yorùbá", english: "Yoruba" },
  { code: "zu", native: "isiZulu", english: "Zulu" },
];

export const UI_LANGUAGES = LANGUAGES.filter((l) => l.ui);

export function languageMeta(code: string): LanguageMeta {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

export function isRtl(code: string): boolean {
  return languageMeta(code).dir === "rtl";
}

/** Istruzione aggiunta al prompt di sistema per fissare la lingua di risposta. */
export function languageInstruction(code: string): string {
  const meta = languageMeta(code);
  return `Reply exclusively in ${meta.english} (${meta.native}), regardless of the language of the question, unless the user explicitly asks for another language.`;
}

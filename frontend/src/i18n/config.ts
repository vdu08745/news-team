export const LOCALES = ["vi", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "vi";

/** Cookie read by the server (src/i18n/request.ts) to render the chosen language. */
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** Language names are shown in their own language, never translated. */
export const LOCALE_OPTIONS: readonly { value: Locale; label: string; short: string }[] = [
  { value: "vi", label: "Tiếng Việt", short: "VI" },
  { value: "en", label: "English", short: "EN" },
];

/** BCP 47 tags used for Intl date/number formatting. */
export const INTL_LOCALE: Record<Locale, string> = { vi: "vi-VN", en: "en-US" };

/** Newsroom is based in Vietnam; next-intl uses this for its own date formatting. */
export const TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Intl locale tag for helpers that run outside React (see formatDateTime). */
export function currentIntlLocale(): string {
  const lang = typeof document === "undefined" ? undefined : document.documentElement.lang;
  return isLocale(lang) ? INTL_LOCALE[lang] : INTL_LOCALE[DEFAULT_LOCALE];
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

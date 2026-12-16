import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";

import { LOCALE_COOKIE, type Locale } from "@/i18n/config";

import type messages from "../../../messages/en.json";
import type { LeafPaths } from "./define";

export { DEFAULT_LOCALE, INTL_LOCALE, LOCALE_OPTIONS, type Locale } from "@/i18n/config";

/** Every translatable key, e.g. for constants that store keys and translate at render time. */
export type MessageKey = LeafPaths<typeof messages>;

export type MessageValues = Record<string, string | number | Date>;

export type TFunction = (key: MessageKey, values?: MessageValues) => string;

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Project helpers on top of next-intl's `useTranslations()`:
 * - `tx(key, fallback)` for keys built at runtime from API enum values
 *   (e.g. `common.accessStatus.${status}`); returns `fallback` when missing.
 * - `setLocale(locale)` stores the cookie and re-renders the server tree.
 */
export function useI18n() {
  const translate = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [isSwitching, startTransition] = useTransition();

  const t = translate as unknown as TFunction;

  const tx = useCallback(
    (key: string, fallback: string, values?: MessageValues) =>
      translate.has(key as MessageKey)
        ? (translate as unknown as (k: string, v?: MessageValues) => string)(key, values)
        : fallback,
    [translate]
  );

  const setLocale = useCallback(
    (next: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
      // Set before the refresh so date helpers already format in the new language.
      document.documentElement.lang = next;
      startTransition(() => router.refresh());
    },
    [router]
  );

  return { locale, setLocale, isSwitching, t, tx };
}

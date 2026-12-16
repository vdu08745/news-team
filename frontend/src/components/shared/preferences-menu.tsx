"use client";

import { Check, Languages, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LOCALE_OPTIONS, useI18n } from "@/lib/i18n";

const THEMES = [
  { value: "light", icon: Sun, key: "common.preferences.light" },
  { value: "dark", icon: Moon, key: "common.preferences.dark" },
  { value: "system", icon: Monitor, key: "common.preferences.system" },
] as const;

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { t } = useI18n();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("common.preferences.toggleTheme")}>
          {/* Icons switch via the .dark class so server and client markup match. */}
          <Sun className="scale-100 rotate-0 transition-transform dark:scale-0 dark:-rotate-90" />
          <Moon className="absolute scale-0 rotate-90 transition-transform dark:scale-100 dark:rotate-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {THEMES.map(({ value, icon: Icon, key }) => (
          <DropdownMenuItem key={value} onSelect={() => setTheme(value)}>
            <Icon />
            <span className="flex-1">{t(key)}</span>
            {theme === value ? <Check className="size-4" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LanguageToggle() {
  const { locale, setLocale, t } = useI18n();
  const current = LOCALE_OPTIONS.find((option) => option.value === locale) ?? LOCALE_OPTIONS[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={t("common.preferences.toggleLanguage")}>
          <Languages />
          <span className="text-xs font-semibold">{current.short}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LOCALE_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            lang={option.value}
            onSelect={() => setLocale(option.value)}
          >
            <span className="w-6 text-xs font-semibold text-muted-foreground">{option.short}</span>
            <span className="flex-1">{option.label}</span>
            {option.value === locale ? <Check className="size-4" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PreferencesToolbar() {
  return (
    <div className="flex items-center gap-0.5">
      <LanguageToggle />
      <ThemeToggle />
    </div>
  );
}

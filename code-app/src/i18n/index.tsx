import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { setDateLocale } from "../lib/format";
import { MESSAGES, translateFlowText, type Messages } from "./messages";
import { edition } from "../../../shared/edition";

export type Language = keyof typeof MESSAGES;

/** Saved language of a communication: "en-US" -> "en"; anything else than Italian or English -> undefined. */
export function toLanguage(value?: string | null): Language | undefined {
  const code = value?.trim().toLowerCase().slice(0, 2);
  return code === "it" || code === "en" ? code : undefined;
}

// The app speaks the language of the installed solution edition.
export function text(): Messages {
  return MESSAGES[edition().language];
}

/** The flows answer in Italian: English for the texts they are known to return. */
export function flowText(message: string): string {
  return translateFlowText(message, edition().language);
}

interface I18n {
  language: Language;
  t: Messages;
  flowText: (text: string) => string;
}

const I18nContext = createContext<I18n | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { language } = edition();
  setDateLocale(language);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<I18n>(
    () => ({ language, t: MESSAGES[language], flowText }),
    [language],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n outside I18nProvider");
  return value;
}

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { setDateLocale } from "../lib/format";
import { MESSAGES, type Messages } from "./messages";
import { edition } from "../../../shared/edition";

export type Language = keyof typeof MESSAGES;

// The app speaks the language of the installed solution edition.
export function text(): Messages {
  return MESSAGES[edition().language];
}

interface I18n {
  language: Language;
  t: Messages;
}

const I18nContext = createContext<I18n | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { language } = edition();
  setDateLocale(language);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<I18n>(() => ({ language, t: MESSAGES[language] }), [language]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n outside I18nProvider");
  return value;
}

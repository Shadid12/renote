import { themePreferenceSchema, type ThemePreference } from "@renote/contracts";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const STORAGE_KEY = "renote.theme";

function readStored(): ThemePreference {
  const stored = localStorage.getItem(STORAGE_KEY);
  const parsed = themePreferenceSchema.safeParse(stored);
  return parsed.success ? parsed.data : "system";
}

function apply(theme: ThemePreference) {
  const dark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

const ThemeContext = createContext<{
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
} | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(readStored);
  useEffect(() => {
    apply(theme);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply(theme);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme: (next) => {
          localStorage.setItem(STORAGE_KEY, next);
          setThemeState(next);
        },
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used within ThemeProvider");
  return value;
}

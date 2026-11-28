import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface ToastItem {
  id: number;
  message: string;
  leaving: boolean;
}

const VISIBLE_MS = 4200;
const EXIT_MS = 220;

const ToastContext = createContext<{
  push: (message: string) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, message, leaving: false }]);
    window.setTimeout(() => {
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, leaving: true } : item)),
      );
    }, VISIBLE_MS - EXIT_MS);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, VISIBLE_MS);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
        {items.map((item) => (
          <div
            key={item.id}
            className="rn-toast pointer-events-auto rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-[var(--shadow-overlay)]"
            data-leaving={item.leaving || undefined}
            style={{ "--rn-toast-duration": `${VISIBLE_MS - EXIT_MS}ms` } as React.CSSProperties}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}

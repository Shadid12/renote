import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function AuthLayout({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(18rem,28rem)_1fr]">
      <section className="flex flex-col justify-between border-b border-line bg-surface px-6 py-8 lg:border-r lg:border-b-0 lg:px-10">
        <Link to="/" className="font-serif text-2xl tracking-tight">
          Renote
        </Link>
        <div className="hidden lg:block">
          <p className="max-w-xs font-serif text-3xl leading-tight">A quiet place for notes you can share.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <h1 className="font-serif text-3xl">{title}</h1>
          <p className="mt-2 mb-6 text-sm text-ink-muted">{lede}</p>
          {children}
        </div>
      </section>
    </main>
  );
}

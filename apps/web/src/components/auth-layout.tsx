import type { ReactNode } from "react";
import { Brand, Vent } from "./brand";
import { NoteInstrument } from "../features/landing/page";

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
    <main className="auth-layout">
      <section className="auth-story">
        <Brand />
        <div className="auth-story-content">
          <p className="eyebrow">YOUR EVERYDAY THINKING COMPANION</p>
          <h2>
            A little space.
            <br />A lot of possibility.
          </h2>
          <NoteInstrument />
        </div>
        <div className="auth-story-footer">
          <span className="technical-label">LESS NOISE. MORE ROOM.</span>
          <Vent />
        </div>
      </section>
      <section className="auth-form-section">
        <div className="auth-form-panel">
          <div className="auth-panel-top">
            <span className="technical-label">RENOTE / YOUR PERSONAL SPACE</span>
            <span className="status-led" />
          </div>
          <h1>{title}</h1>
          <p className="mt-2 mb-6 text-sm text-ink-muted">{lede}</p>
          {children}
          <div className="auth-panel-bottom">
            <span className="technical-label">A HOME FOR YOUR THOUGHTS</span>
            <span aria-hidden>↵</span>
          </div>
        </div>
      </section>
    </main>
  );
}

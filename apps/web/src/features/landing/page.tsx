import { Button } from "@renote/ui";
import {
  ArrowDown,
  ArrowRight,
  CornerDownLeft,
  FileText,
  Layers,
  LockKeyhole,
  Plus,
  Star,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Brand, Vent } from "../../components/brand";

export function NoteInstrument() {
  return (
    <div className="note-instrument" aria-label="Illustration of a Renote notebook">
      <div className="instrument-top">
        <span className="technical-label">RN—01 / PERSONAL WORKSPACE</span>
        <Vent />
      </div>
      <div className="instrument-display">
        <span className="status-led" /> A LITTLE SPACE TO THINK <span>001</span>
      </div>
      <div className="instrument-paper">
        <div className="paper-meta">
          <span>FIELD NOTES</span>
          <span>NO. 001</span>
        </div>
        <div className="paper-heading">
          Good things start
          <br />
          with a little note<span>.</span>
        </div>
        <p>
          A passing thought. A new obsession.
          <br />
          An idea you don’t want to lose.
        </p>
        <div className="paper-rule" />
        <div className="paper-task">
          <span className="paper-checkbox checked">✓</span> Make room for a new idea
        </div>
        <div className="paper-task">
          <span className="paper-checkbox" /> See where it takes you
        </div>
        <div className="paper-sticker">
          <Star size={15} /> Worth keeping
        </div>
      </div>
      <div className="instrument-controls" aria-hidden>
        <div className="instrument-dial">
          <span />
        </div>
        <div className="instrument-key">
          <FileText size={19} />
          <span>NOTE</span>
        </div>
        <div className="instrument-key olive">
          <Layers size={19} />
          <span>COLLECT</span>
        </div>
        <div className="instrument-key orange">
          <CornerDownLeft size={24} />
          <span>MAKE SPACE</span>
        </div>
      </div>
      <div className="instrument-bottom">
        <span>DESIGNED FOR YOUR TRAIN OF THOUGHT</span>
        <span>● ● ●</span>
      </div>
    </div>
  );
}

export function LandingPage() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Brand />
        <a className="landing-nav-link" href="#a-place-for-everything">
          A place for your thoughts
        </a>
        <div className="flex items-center gap-3">
          <Link className="sign-in-link" to="/login">
            Sign in
          </Link>
          <Button asChild variant="primary">
            <Link to="/signup">
              Get started <ArrowRight size={15} />
            </Link>
          </Button>
        </div>
      </header>
      <main>
        <section className="landing-hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="status-led" /> LESS NOISE. MORE ROOM.
            </div>
            <h1>
              A home for
              <br />
              your thoughts<span className="hero-dot">.</span>
            </h1>
            <p className="hero-description">
              For the ideas, plans, and little things worth keeping. A personal workspace with a
              little more soul.
            </p>
            <Button asChild variant="primary" className="hero-cta">
              <Link to="/signup">
                Make yourself at home <ArrowRight size={18} />
              </Link>
            </Button>
            <p className="hero-footnote">
              <LockKeyhole size={12} /> Your space. Your pace. Your ideas.
            </p>
            <a href="#a-place-for-everything" className="hero-explore">
              <span>
                <ArrowDown size={16} />
              </span>{" "}
              A little order for a busy mind
            </a>
          </div>
          <div className="hero-object">
            <div className="object-caption">
              <span>ANALOG FEELING.</span>
              <span>DIGITAL POSSIBILITIES.</span>
            </div>
            <NoteInstrument />
            <div className="object-baseline">
              <span>THE EVERYDAY THINKING COMPANION</span>
              <span>EST. 2026</span>
            </div>
          </div>
        </section>
        <section
          className="landing-features"
          id="a-place-for-everything"
          aria-label="A place for everything"
        >
          <div className="feature-intro">
            <span className="technical-label">A PLACE FOR EVERYTHING</span>
            <h2>
              Less scattered.
              <br />
              More collected.
            </h2>
          </div>
          <div className="feature">
            <span className="feature-number">01 / CAPTURE</span>
            <FileText />
            <h3>Start with a page.</h3>
            <p>
              Give your next idea a place to land. Keep your notes together, one page at a time.
            </p>
          </div>
          <div className="feature">
            <span className="feature-number">02 / COLLECT</span>
            <Layers />
            <h3>Find your own order.</h3>
            <p>
              Nest pages, save your favorites, and build a little corner that makes sense to you.
            </p>
          </div>
          <div className="feature">
            <span className="feature-number">03 / CONNECT</span>
            <Plus />
            <h3>Good ideas travel.</h3>
            <p>A dedicated place for the pages shared with you. Keep the conversation close.</p>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <Brand />
        <span>A LITTLE SPACE GOES A LONG WAY.</span>
        <span>Made for a more thoughtful everyday.</span>
      </footer>
    </div>
  );
}

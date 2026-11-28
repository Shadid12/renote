const SUN_CX = 200;
const SUN_CY = 210;
const SUN_BANDS = [
  { r: 186, color: "#d55330" },
  { r: 152, color: "#e6a743" },
  { r: 118, color: "#e6c86c" },
  { r: 84, color: "#788261" },
];

function arc(r: number) {
  return `M ${SUN_CX - r} ${SUN_CY} A ${r} ${r} 0 0 1 ${SUN_CX + r} ${SUN_CY}`;
}

/** A 70s-style rainbow sun that rises behind the notebook instrument. */
export function RetroSun() {
  const rays = Array.from({ length: 36 }, (_, i) => (i * 360) / 36);
  return (
    <svg className="hero-sun" viewBox="0 0 400 220" aria-hidden>
      <defs>
        <clipPath id="sun-horizon">
          <rect x={-200} y={-200} width={800} height={SUN_CY + 200} />
        </clipPath>
      </defs>
      <g clipPath="url(#sun-horizon)">
        <g className="sun-rays">
          {rays.map((angle) => (
            <line
              key={angle}
              x1={SUN_CX}
              y1={SUN_CY - 60}
              x2={SUN_CX}
              y2={SUN_CY - 215}
              transform={`rotate(${angle} ${SUN_CX} ${SUN_CY})`}
            />
          ))}
        </g>
      </g>
      {SUN_BANDS.map((band) => (
        <path
          key={band.r}
          className="sun-band"
          d={arc(band.r)}
          stroke={band.color}
          strokeWidth={26}
          fill="none"
        />
      ))}
      <circle className="sun-core" cx={SUN_CX} cy={SUN_CY} r={48} />
    </svg>
  );
}

/** Floating Bauhaus-era shapes; the outer span handles parallax, the svg handles drift. */
export function BauhausShapes() {
  return (
    <div className="bauhaus-shapes" aria-hidden>
      <span className="bauhaus-shape shape-circle" data-depth="0.6">
        <svg viewBox="0 0 40 40">
          <circle cx="20" cy="20" r="19" />
        </svg>
      </span>
      <span className="bauhaus-shape shape-triangle" data-depth="1">
        <svg viewBox="0 0 40 36">
          <path d="M20 1 39 35H1Z" />
        </svg>
      </span>
      <span className="bauhaus-shape shape-half" data-depth="0.8">
        <svg viewBox="0 0 60 30">
          <path d="M0 30a30 30 0 0 1 60 0Z" />
        </svg>
      </span>
      <span className="bauhaus-shape shape-ring" data-depth="1.3">
        <svg viewBox="0 0 40 40">
          <circle cx="20" cy="20" r="15" />
        </svg>
      </span>
      <span className="bauhaus-shape shape-squiggle" data-depth="0.4">
        <svg viewBox="0 0 80 20">
          <path d="M2 10 12 2l10 16 10-16 10 16 10-16 10 16 10-16 6 8" />
        </svg>
      </span>
      <span className="bauhaus-shape shape-halftone" data-depth="0.3">
        <svg viewBox="0 0 48 48">
          <defs>
            <pattern id="bauhaus-dots" width="8" height="8" patternUnits="userSpaceOnUse">
              <circle cx="4" cy="4" r="1.6" />
            </pattern>
          </defs>
          <rect width="48" height="48" fill="url(#bauhaus-dots)" />
        </svg>
      </span>
    </div>
  );
}

export function wavePath(phase: number, amplitude = 1) {
  const points: string[] = [];
  for (let x = 0; x <= 60; x += 2) {
    const y =
      7 +
      Math.sin(x * 0.32 + phase) * 3.4 * amplitude +
      Math.sin(x * 0.9 - phase * 1.7) * 1.2 * amplitude;
    points.push(`${x === 0 ? "M" : "L"}${x} ${y.toFixed(2)}`);
  }
  return points.join(" ");
}

/** A tiny oscilloscope trace for the instrument display. */
export function DisplayWave() {
  return (
    <svg className="display-wave" viewBox="0 0 60 14" aria-hidden>
      <path d={wavePath(0)} />
    </svg>
  );
}

const TICKER_ITEMS = [
  "CAPTURE",
  "COLLECT",
  "CONNECT",
  "LESS NOISE",
  "MORE ROOM",
  "A LITTLE SPACE TO THINK",
];
const TICKER_GLYPHS = ["glyph-circle", "glyph-triangle", "glyph-square"];

function TickerRun() {
  return (
    <div className="retro-ticker-run">
      {TICKER_ITEMS.map((item, i) => (
        <span key={item} className="retro-ticker-item">
          <i className={TICKER_GLYPHS[i % TICKER_GLYPHS.length]} />
          {item}
        </span>
      ))}
    </div>
  );
}

/** A looping marquee band with 70s racing stripes. */
export function RetroTicker() {
  return (
    <div className="retro-ticker" aria-hidden>
      <div className="retro-stripes">
        <i />
        <i />
        <i />
      </div>
      <div className="retro-ticker-window">
        <div className="retro-ticker-track">
          <TickerRun />
          <TickerRun />
        </div>
      </div>
    </div>
  );
}

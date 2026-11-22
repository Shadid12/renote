import { Link } from "react-router-dom";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="brand" aria-label="Renote home">
      <span className="brand-mark" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {!compact && (
        <span>
          renote<span className="brand-period">.</span>
        </span>
      )}
    </Link>
  );
}

export function Vent({ className = "" }: { className?: string }) {
  return <div className={`hardware-vent ${className}`} aria-hidden />;
}

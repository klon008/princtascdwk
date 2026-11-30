import type { CSSProperties } from "react";
import { srng } from "./utils";

const FLAKE_COUNT = 14;
const flakes = Array.from({ length: FLAKE_COUNT }, (_, i) => {
  const seed = i * 6;
  const duration = 18 + srng(seed + 2) * 13;

  return {
    left: `${((i + srng(seed)) / FLAKE_COUNT) * 100}%`,
    width: 2 + srng(seed + 1) * 2,
    opacity: 0.3 + srng(seed + 3) * 0.45,
    animationDuration: `${duration}s`,
    animationDelay: `-${srng(seed + 4) * duration}s`,
    "--snow-drift": `${(srng(seed + 5) - 0.5) * 56}px`,
  } as CSSProperties;
});

export function FallingSnow() {
  return (
    <div className="falling-snow" aria-hidden>
      {flakes.map((style, i) => (
        <span key={i} className="falling-snowflake" style={style} />
      ))}
    </div>
  );
}

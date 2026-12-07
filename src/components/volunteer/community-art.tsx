/**
 * The /volunteer hero art: rows of people holding hands, a community at work,
 * in place of the archive's diamond field. Plain SVG (no WebGL), drawn in the
 * page's navy with a few figures in the accent red. Each figure bobs gently, a
 * moment after its neighbour, so the rows read as a wave of hands; under
 * reduced motion they stand still (see .community-bob in index.css).
 */
const ROWS = [
  { y: 150, x0: 30, step: 62, count: 6, scale: 0.8, opacity: 0.16 },
  { y: 260, x0: 0, step: 70, count: 6, scale: 1, opacity: 0.24 },
  { y: 380, x0: 22, step: 80, count: 5, scale: 1.2, opacity: 0.32 },
] as const;

// Figures in the accent colour, by [row, index]: a few hands, not a pattern.
const ACCENT = new Set(["1-2", "2-3", "0-4"]);
// Figures with a raised free arm, waving.
const WAVING = new Set(["0-1", "1-4", "2-1"]);

function Person({ x, y, s, accent, waving }: { x: number; y: number; s: number; accent: boolean; waving: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className={accent ? "text-accent" : "text-primary"}>
      <circle cx={0} cy={-52} r={11} fill="currentColor" />
      <rect x={-13} y={-38} width={26} height={38} rx={13} fill="currentColor" />
      {waving ? (
        <path d="M 9 -32 L 20 -56" stroke="currentColor" strokeWidth={6} strokeLinecap="round" fill="none" />
      ) : null}
    </g>
  );
}

export function CommunityArt() {
  return (
    <svg viewBox="0 0 440 420" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      {ROWS.map((row, r) => {
        const xs = Array.from({ length: row.count }, (_, i) => row.x0 + i * row.step + row.step / 2);
        return (
          <g key={r} opacity={row.opacity}>
            {/* Joined hands: one line through every shoulder pair in the row. */}
            <path
              d={xs
                .slice(0, -1)
                .map((x, i) => `M ${x + 11 * row.scale} ${row.y - 26 * row.scale} Q ${(x + xs[i + 1]) / 2} ${row.y - 14 * row.scale} ${xs[i + 1] - 11 * row.scale} ${row.y - 26 * row.scale}`)
                .join(" ")}
              className="text-primary"
              stroke="currentColor"
              strokeWidth={5 * row.scale}
              strokeLinecap="round"
              fill="none"
            />
            {xs.map((x, i) => (
              <g key={i} className="community-bob" style={{ animationDelay: `${(r * row.count + i) * 0.35}s` }}>
                <Person x={x} y={row.y} s={row.scale} accent={ACCENT.has(`${r}-${i}`)} waving={WAVING.has(`${r}-${i}`)} />
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

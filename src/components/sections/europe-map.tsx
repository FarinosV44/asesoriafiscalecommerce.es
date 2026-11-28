import { cn } from "@/lib/cn";

/** Adaptado del mapa de Work European Mobility (mismo titular). Origen: Valencia. */
const countryIso = { DE: "DE", FR: "FR", IT: "IT", NL: "NL", BE: "BE", PL: "PL", PT: "PT", GB: "UK" } as const;
type CountrySlug = keyof typeof countryIso;

/**
 * Signature illustration: a dot-grid Europe (simplified coastlines, lon/lat) with coral routes
 * from Valencia to each market. Pure SVG computed on the server: no assets, no JS.
 * Decorative — the same information is always present as text next to it.
 */

type LonLat = readonly [number, number];

const landmasses: LonLat[][] = [
  // Continental Europe (Iberia → France → Benelux → Germany → Poland → Balkans → Italy → back)
  [
    [-5.6, 36.0],
    [-6.3, 36.8],
    [-8.9, 37.0],
    [-9.5, 38.8],
    [-8.9, 41.2],
    [-9.3, 43.0],
    [-7.7, 43.8],
    [-3.8, 43.5],
    [-1.8, 43.4],
    [-1.2, 45.8],
    [-4.7, 48.4],
    [-1.6, 48.7],
    [0.2, 49.7],
    [1.8, 50.9],
    [3.2, 51.4],
    [4.6, 52.4],
    [5.0, 53.4],
    [7.0, 53.6],
    [8.6, 54.9],
    [8.1, 56.8],
    [10.6, 57.7],
    [10.3, 56.1],
    [10.9, 54.4],
    [12.5, 54.4],
    [14.3, 53.9],
    [18.6, 54.7],
    [21.0, 55.3],
    [21.1, 57.2],
    [24.0, 59.4],
    [28.0, 59.5],
    [30.0, 56.0],
    [32.0, 50.0],
    [30.0, 46.5],
    [29.6, 45.2],
    [28.0, 43.0],
    [28.9, 41.0],
    [26.0, 40.8],
    [24.0, 40.1],
    [23.0, 37.5],
    [21.7, 36.8],
    [21.1, 38.4],
    [19.4, 40.4],
    [19.0, 42.0],
    [16.0, 43.5],
    [13.7, 45.1],
    [13.6, 45.7],
    [12.3, 45.4],
    [12.4, 44.2],
    [13.6, 43.5],
    [15.9, 41.9],
    [18.5, 40.1],
    [18.4, 39.8],
    [16.6, 38.9],
    [15.6, 38.0],
    [15.8, 39.6],
    [14.3, 40.8],
    [12.4, 41.7],
    [10.5, 43.0],
    [8.8, 44.4],
    [7.5, 43.8],
    [6.0, 43.1],
    [4.8, 43.4],
    [3.0, 43.2],
    [3.2, 41.9],
    [0.8, 41.0],
    [-0.3, 39.4],
    [0.2, 38.7],
    [-0.7, 37.6],
    [-2.0, 36.7],
    [-4.4, 36.7],
  ],
  // Great Britain
  [
    [-5.7, 50.0],
    [1.4, 51.1],
    [1.7, 52.7],
    [0.1, 53.5],
    [-1.6, 55.6],
    [-2.0, 57.6],
    [-3.0, 58.6],
    [-5.0, 58.6],
    [-6.2, 56.6],
    [-4.9, 55.0],
    [-3.0, 54.0],
    [-4.6, 53.3],
    [-4.2, 52.0],
    [-5.3, 51.7],
    [-3.0, 51.2],
  ],
  // Ireland
  [
    [-6.0, 52.2],
    [-6.2, 54.0],
    [-7.3, 55.3],
    [-8.5, 54.3],
    [-10.0, 53.4],
    [-9.9, 51.6],
    [-8.0, 51.6],
  ],
  // Scandinavia + Finland
  [
    [5.6, 58.0],
    [8.0, 58.1],
    [10.6, 59.0],
    [11.2, 59.0],
    [12.0, 57.6],
    [12.8, 55.4],
    [14.3, 55.6],
    [16.4, 56.6],
    [18.9, 59.6],
    [17.5, 62.0],
    [21.5, 65.0],
    [25.0, 65.6],
    [25.0, 60.2],
    [28.5, 60.6],
    [30.0, 62.0],
    [29.0, 69.5],
    [25.0, 70.9],
    [18.0, 69.8],
    [14.0, 67.5],
    [11.5, 64.5],
    [8.0, 63.0],
    [5.0, 62.0],
    [5.0, 60.0],
  ],
  // Sicily, Sardinia, Corsica
  [
    [12.4, 38.0],
    [15.6, 38.3],
    [15.1, 36.7],
    [12.6, 37.6],
  ],
  [
    [8.4, 39.0],
    [9.8, 39.2],
    [9.6, 41.1],
    [8.2, 40.9],
  ],
  [
    [8.6, 41.4],
    [9.5, 42.0],
    [9.4, 43.0],
    [8.6, 42.4],
  ],
];

const cities: Record<"origin" | CountrySlug, LonLat> = {
  origin: [-0.38, 39.47],
  FR: [2.35, 48.85],
  DE: [13.4, 52.5],
  NL: [4.9, 52.37],
  BE: [4.35, 50.85],
  IT: [12.5, 41.9],
  PT: [-9.14, 38.7],
  PL: [21.0, 52.23],
  GB: [-0.13, 51.5],
};

const LON0 = -10.5;
const LAT0 = 58.5;
const SCALE = 11;
const project = ([lon, lat]: LonLat): [number, number] => [
  (lon - LON0) * SCALE,
  (LAT0 - lat) * SCALE * 1.32,
];

function inside([x, y]: [number, number], poly: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const WIDTH = 420;
const HEIGHT = 336;
const STEP = 6.5;
const projected = landmasses.map((poly) => poly.map(project));

/**
 * The land dots as one path of horizontal runs, drawn dotted by the dash pattern below (#186): about
 * a thousand <circle> nodes weighed some 300 KB per page between the HTML and the React payload.
 */
let dotRuns = "";
for (let y = STEP / 2; y < HEIGHT; y += STEP) {
  let runStart: number | null = null;
  for (let x = STEP / 2; x < WIDTH + STEP; x += STEP) {
    const land = x < WIDTH && projected.some((poly) => inside([x, y], poly));
    if (land && runStart === null) runStart = x;
    if (!land && runStart !== null) {
      // The extra hundredth makes the last dash fall inside the run.
      dotRuns += `M${runStart} ${y}h${(x - STEP - runStart + 0.01).toFixed(2)}`;
      runStart = null;
    }
  }
}

function arc(from: [number, number], to: [number, number]): string {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lift = Math.min(70, Math.hypot(dx, dy) * 0.35);
  // Control point offset perpendicular to the segment, bowing "up".
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (dy / len) * lift * (dx >= 0 ? 1 : -1);
  const cy = my - Math.abs(dx / len) * lift;
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

type Props = { highlight?: CountrySlug; className?: string };

export function EuropeMap({ highlight, className }: Props) {
  const origin = project(cities.origin);
  const destinations = (Object.keys(countryIso) as CountrySlug[]).map((slug) => ({
    slug,
    point: project(cities[slug]),
  }));

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={cn("h-auto w-full", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={dotRuns}
        fill="none"
        className="stroke-sand-500/45"
        strokeWidth={2.7}
        strokeLinecap="round"
        strokeDasharray={`0 ${STEP}`}
      />

      <g fill="none" strokeLinecap="round">
        {destinations.map(({ slug, point }, i) => {
          const active = !highlight || highlight === slug;
          return (
            <path
              key={slug}
              d={arc(origin, point)}
              pathLength={1}
              className={cn("route-draw", active ? "stroke-coral-500" : "stroke-coral-500/25")}
              strokeWidth={active ? 2.25 : 1.5}
              style={{ animationDelay: `${150 + i * 110}ms` }}
            />
          );
        })}
      </g>

      {destinations.map(({ slug, point: [x, y] }) => {
        const active = !highlight || highlight === slug;
        return (
          <g key={slug} className={active ? "" : "opacity-50"}>
            <circle
              cx={x}
              cy={y}
              r={5.5}
              className="fill-cream-50 stroke-ink-900"
              strokeWidth={2}
            />
            <text x={x + 9} y={y - 7} className="fill-ink-900 font-sans text-[11px] font-semibold">
              {countryIso[slug]}
            </text>
          </g>
        );
      })}

      <g>
        <circle cx={origin[0]} cy={origin[1]} r={14} className="fill-coral-500/15" />
        <circle
          cx={origin[0]}
          cy={origin[1]}
          r={7}
          className="fill-coral-500 stroke-ink-900"
          strokeWidth={2}
        />
        <text
          x={origin[0] + 12}
          y={origin[1] + 18}
          className="fill-ink-900 font-sans text-[11px] font-bold"
        >
          ES
        </text>
      </g>
    </svg>
  );
}

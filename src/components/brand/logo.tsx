import { cn } from "@/lib/cn";

/**
 * Logotipo aprobado de European Commerce Compliance, redibujado en vectorial a partir de
 * docs/brand/logo-approved-reference.svg. Monograma ECC en cursiva con banda coral ascendente,
 * separador vertical coral y nombre completo.
 *
 * El texto usa Helvetica Neue / Helvetica. Para el arte final de imprenta los textos deben
 * convertirse a trazados con una licencia válida de la fuente (docs/DESIGN.md).
 */

type Tone = "default" | "negative" | "mono" | "mono-negative";

const palette: Record<Tone, { ink: string; coral: string; bg: string }> = {
  default: { ink: "#1B1512", coral: "#F2462E", bg: "#FBF5EC" },
  negative: { ink: "#FFFBF5", coral: "#F2462E", bg: "#1B1512" },
  mono: { ink: "#1B1512", coral: "#1B1512", bg: "#FFFFFF" },
  "mono-negative": { ink: "#FFFFFF", coral: "#FFFFFF", bg: "#1B1512" },
};

const C1 = "M512.6 76A113 113 0 1 0 512.6 244";
const C2 = "M675.6 76A113 113 0 1 0 675.6 244";
const BAND = "M100 244H285C350 244 352 152 430 150H642";

export function Mark({ ink, coral, bg }: { ink: string; coral: string; bg: string }) {
  return (
    <>
      <path fill={ink} transform="translate(12 15) skewX(-15) translate(76 0)" d="M0 0H250V62H90V112H215V172H90V223H230V285H0Z" />
      <g fill="none">
        <path d={C1} stroke={bg} strokeWidth={92} />
        <path d={C1} stroke={ink} strokeWidth={72} />
        <path d={C2} stroke={bg} strokeWidth={92} />
        <path d={C2} stroke={ink} strokeWidth={72} />
        <path d={BAND} stroke={bg} strokeWidth={44} />
        <path d={BAND} stroke={coral} strokeWidth={26} />
      </g>
    </>
  );
}

export function Logo({
  tone = "default",
  variant = "full",
  className,
  title = "European Commerce Compliance",
}: {
  tone?: Tone;
  variant?: "full" | "mark";
  className?: string;
  title?: string;
}) {
  const c = palette[tone];
  if (variant === "mark") {
    return (
      <svg viewBox="0 0 760 325" className={cn("w-auto", className ?? "h-10")} role="img" aria-label={title}>
        <Mark {...c} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 1650 325" className={cn("w-auto", className ?? "h-10")} role="img" aria-label={title}>
      <Mark {...c} />
      <rect x="770" y="10" width="13" height="292" fill={c.coral} />
      <g fill={c.ink} fontFamily="'Helvetica Neue', Helvetica, Arial, sans-serif">
        <text x="833" y="66" fontSize="64" fontWeight="400" letterSpacing="30">
          EUROPEAN
        </text>
        <text x="828" y="200" fontSize="122" fontWeight="700" letterSpacing="9">
          COMMERCE
        </text>
        <text x="833" y="285" fontSize="64" fontWeight="400" letterSpacing="30">
          COMPLIANCE
        </text>
      </g>
    </svg>
  );
}

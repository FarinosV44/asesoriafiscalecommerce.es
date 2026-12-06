import type { ReportId } from "@/content/platform/reports-copy";
import type { Cell } from "@/lib/reports/csv";
import type { PlatformLang } from "@/lib/platform-lang";
import type { CalendarItem } from "@/server/calendar/items";
import type { RegistrationDisplay, StatusView } from "@/server/app/status-core";
import type { EprView } from "@/server/epr/page-data";
import type { ProductsView } from "@/server/products/page-data";
import type { VatView } from "@/server/vat/page-data";

/** Un informe ya armado: la misma tabla alimenta la pantalla, la ficha imprimible y el CSV. */
export interface Report {
  id: ReportId;
  title: string;
  description: string;
  /** Segunda línea del título (el año de la estimación, por ejemplo). */
  subtitle?: string;
  columns: readonly string[];
  /** Índices de las columnas numéricas (se alinean a la derecha). */
  numeric: readonly number[];
  rows: Cell[][];
  /** La última fila es un total (se pinta en negrita y no cuenta como dato). */
  totalRow?: boolean;
  /** Avisos que acompañan a la tabla (estimación, no es una declaración, versiones). */
  notes: readonly string[];
}

/** Filas de datos de un informe (sin la de totales). */
export const dataRowCount = (r: Pick<Report, "rows" | "totalRow">): number => r.rows.length - (r.totalRow ? 1 : 0);

/** Lo que se ha leído de la empresa; cada fuente solo está si el informe que la usa se pidió y el plan lo incluye. */
export interface ReportsInput {
  lang: PlatformLang;
  today: string;
  year: number;
  status?: StatusView;
  registrations?: readonly RegistrationDisplay[];
  deadlines?: readonly CalendarItem[];
  vat?: VatView;
  epr?: EprView;
  products?: ProductsView;
}

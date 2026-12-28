import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Area } from "@/lib/rbac-shared";
import type { Removal } from "@/lib/removal";
import { STATUS, type StatusKind, type Tone } from "@/lib/status";

export interface Row {
  id: string;
}

export type Cell = string | number | null | undefined;

export interface Column<T> {
  key: string;
  label: string;
  kind?: "text" | "money" | "number" | "date" | "status";
  /** Raw value: used for sorting, totals, and the Excel file. */
  value: (row: T) => Cell;
  /** Cell content when plain text is not enough. */
  show?: (row: T) => ReactNode;
  sum?: boolean;
  /** Takes the leftover width and cuts long text. */
  grow?: boolean;
  muted?: boolean;
  /** Hidden on screens narrower than this. */
  from?: "lg" | "xl";
  /** Said after the number on a card, where there is no heading: "837 PCS". */
  unit?: (row: T) => string;
}

export interface Option {
  key: string;
  label: string;
  tone: Tone;
}

export interface StatusSource<T> {
  of: (row: T) => string;
  options: Option[];
  /** Shows a board column for every option, also when it holds nothing. */
  fixed?: boolean;
  /** Badge text when a row needs more detail than the option label. */
  text?: (row: T) => string | null | undefined;
}

export interface FilterOption<T> {
  key: string;
  label: string;
  test: (row: T) => boolean;
}

export interface FilterSection<T> {
  label: string;
  options: FilterOption<T>[];
}

export interface GroupBy<T> {
  key: string;
  label: string;
  of: (row: T) => string;
  /** Order of the groups; alphabetical when absent. */
  rank?: (row: T) => number;
  tone?: (row: T) => Tone;
}

export interface Kpi {
  label: string;
  value: string;
  hint?: string;
  /** Key of the filter this figure switches on. */
  filter?: string;
}

/** Either goes to an address or does something on the spot. */
export interface RowAction {
  label: string;
  icon: LucideIcon;
  href?: string;
  external?: boolean;
  onSelect?: () => void;
}

export interface DataViewProps<T extends Row> {
  title: string;
  /** Plural noun in running text: "62 penawaran". */
  noun: string;
  url: string;
  /** Takes the rows out of an answer that holds more than the list. */
  rows?: (answer: never) => T[];
  columns: Column<T>[];
  href?: (row: T) => string;
  /** Opens a row in place, for lists whose rows have no page of their own. */
  onOpen?: (row: T) => void;
  search: (row: T) => Cell[];
  searchHint: string;
  status?: StatusSource<T>;
  date?: { label: string; of: (row: T) => string | null | undefined };
  filters?: FilterSection<T>[];
  groups?: GroupBy<T>[];
  /** False hides the board; "first" opens the page with it. */
  board?: boolean | "first";
  /** Content of a board card, when the columns do not say enough. */
  card?: (row: T) => ReactNode;
  kpis?: (rows: T[]) => Kpi[];
  create?: { label: string; href: string; area: Area[] };
  actions?: (row: T) => RowAction[];
  tools?: ReactNode;
  /** Line under the control bar about something the list leaves out. */
  notice?: ReactNode;
  remove?: Removal;
  /** Column key the list opens with; "-key" sorts from high to low. */
  defaultSort?: string;
  empty: string;
  /** Translates older links such as ?status=active into filter keys. */
  alias?: (params: URLSearchParams) => string[];
}

export function statusOf<T extends { status: string }>(kind: StatusKind): StatusSource<T> {
  return {
    of: (row) => row.status,
    options: Object.entries(STATUS[kind]).map(([key, info]) => ({ key, ...(info as { label: string; tone: Tone }) })),
  };
}

export function activeStatus<T extends { isActive: boolean }>(): StatusSource<T> {
  return {
    of: (row) => (row.isActive ? "aktif" : "nonaktif"),
    options: [
      { key: "aktif", label: "Active", tone: "success" },
      { key: "nonaktif", label: "Inactive", tone: "neutral" },
    ],
  };
}

export const pick = <T,>(map: Record<string, string>, of: (row: T) => string | null | undefined): FilterOption<T>[] =>
  Object.entries(map).map(([key, label]) => ({ key, label, test: (row: T) => of(row) === key }));

import { isoDate } from "@/lib/format";
import { heading } from "./prepare";
import type { Column } from "./types";

/** Saves the rows on screen, with the filters applied, as an Excel file. */
export async function downloadRows<T>(title: string, columns: Column<T>[], rows: T[]) {
  const XLSX = await import("xlsx");
  const body = rows.map((row) => columns.map((column) => {
    const v = column.value(row);
    if (v === null || v === undefined || v === "") return "";
    // The cell keeps the exact amount and only shows whole rupiah.
    if (column.kind === "money") return { v: Number(v), t: "n", z: "#,##0" };
    if (column.kind === "number") return Number(v);
    if (column.kind === "date") return new Date(String(v));
    return String(v);
  }));
  const sheet = XLSX.utils.aoa_to_sheet([columns.map(heading), ...body], { cellDates: true, dateNF: "dd/mm/yyyy" });
  sheet["!cols"] = columns.map((column) => ({ wch: column.grow ? 40 : 18 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  XLSX.writeFile(book, `${title} ${isoDate()}.xlsx`);
}

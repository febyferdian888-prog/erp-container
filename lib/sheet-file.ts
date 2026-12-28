export type Sheets = Record<string, unknown[][]>;

/** Reads an Excel or CSV file inside the browser; nothing has been sent to the server yet. */
export async function readSheets(file: File): Promise<Sheets> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  return Object.fromEntries(book.SheetNames.map((name) => [name, XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, raw: true, defval: "" })]));
}

export async function saveTemplate(fileName: string, sheet: string, rows: (string | number)[][]) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), sheet);
  XLSX.writeFile(book, fileName);
}

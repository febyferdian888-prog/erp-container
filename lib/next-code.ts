/** Next free code in a numbered series: CUST027 after CUST026, WH-02 after WH-01. */
export function nextCode(rows: { code: string }[] | undefined, prefix: string) {
  let top = 0;
  let width = 3;
  let dash = "";
  for (const { code } of rows ?? []) {
    const found = code.match(new RegExp(`^${prefix}(-?)(\\d+)$`, "i"));
    if (!found || Number(found[2]) < top) continue;
    top = Number(found[2]);
    width = found[2].length;
    dash = found[1];
  }
  return `${prefix}${dash}${String(top + 1).padStart(width, "0")}`;
}

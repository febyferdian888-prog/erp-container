interface Typed {
  id?: string;
  partNumber?: string | null;
  description?: string;
  quantity?: unknown;
  unit?: string | null;
  notes?: string | null;
}

/**
 * Lines of a customer RFQ. A line that was already saved keeps its id, because vendor
 * prices point at it.
 */
export function rfqLines(typed: Typed[], known: string[] = []) {
  return typed
    .filter((i) => i.description?.trim() && Number(i.quantity) > 0)
    .map((i, index) => ({
      ...(i.id && known.includes(i.id) ? { id: i.id } : {}),
      lineNumber: index + 1,
      partNumber: i.partNumber?.trim() || null,
      description: i.description!.trim(),
      quantity: Number(i.quantity),
      unit: i.unit?.trim() || null,
      notes: i.notes?.trim() || null,
    }));
}

import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

/** Brings one item of a sideways-scrolling row to its middle, without moving the page. */
export function centreIn(row: HTMLElement | null, item?: Element | null) {
  if (!row || !item) return;
  const from = row.getBoundingClientRect();
  const to = item.getBoundingClientRect();
  row.scrollLeft += to.left - from.left - (from.width - to.width) / 2;
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

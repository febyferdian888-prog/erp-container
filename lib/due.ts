const DAY = 86_400_000;
const jakarta = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });

/** Today as "2026-12-28" in Jakarta; the server's own clock runs on UTC, seven hours behind. */
export const todayInJakarta = (now: Date = new Date()) => jakarta.format(now);

export const thisYear = (now?: Date) => Number(todayInJakarta(now).slice(0, 4));

/** Whole days since a date on Jakarta's calendar; negative while it is still ahead. */
export function daysPast(date: Date | string | null | undefined, now: Date = new Date()) {
  const at = date ? new Date(date) : null;
  if (!at || Number.isNaN(at.getTime())) return NaN;
  return Math.round((Date.parse(jakarta.format(now)) - Date.parse(jakarta.format(at))) / DAY);
}

/** A due date is missed from the day after it, not on the day itself. */
export const isPast = (date: Date | string | null | undefined, now?: Date) => daysPast(date, now) > 0;

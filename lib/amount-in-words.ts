const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES: [number, string][] = [[1e12, "Trillion"], [1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"], [1, ""]];

function belowThousand(n: number): string {
  if (n >= 100) return [`${ONES[Math.floor(n / 100)]} Hundred`, belowThousand(n % 100)].filter(Boolean).join(" ");
  return n < 20 ? ONES[n] : [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join("-");
}

/** Spells out a rupiah amount for printed documents, e.g. "Twenty-Two Million Two Hundred Thousand Rupiah". */
export function rupiahInWords(amount: number): string {
  let left = Math.floor(Math.abs(amount));
  const parts: string[] = [];
  for (const [size, name] of SCALES) {
    const count = Math.floor(left / size);
    left %= size;
    if (count) parts.push(`${belowThousand(count)} ${name}`.trim());
  }
  return `${parts.join(" ") || "Zero"} Rupiah`;
}

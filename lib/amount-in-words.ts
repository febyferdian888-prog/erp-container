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

const SATUAN = ["", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"];

function bilangan(n: number): string {
  const lanjut = (kepala: string, sisa: number) => [kepala, bilangan(sisa)].filter(Boolean).join(" ");
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${SATUAN[n - 10]} Belas`;
  if (n < 100) return lanjut(`${SATUAN[Math.floor(n / 10)]} Puluh`, n % 10);
  if (n < 200) return lanjut("Seratus", n - 100);
  if (n < 1e3) return lanjut(`${SATUAN[Math.floor(n / 100)]} Ratus`, n % 100);
  if (n < 2e3) return lanjut("Seribu", n - 1e3);
  if (n < 1e6) return lanjut(`${bilangan(Math.floor(n / 1e3))} Ribu`, n % 1e3);
  if (n < 1e9) return lanjut(`${bilangan(Math.floor(n / 1e6))} Juta`, n % 1e6);
  if (n < 1e12) return lanjut(`${bilangan(Math.floor(n / 1e9))} Miliar`, n % 1e9);
  return lanjut(`${bilangan(Math.floor(n / 1e12))} Triliun`, n % 1e12);
}

/** The same in Indonesian, for the kwitansi: "Dua Puluh Dua Juta Dua Ratus Ribu Rupiah". */
export function terbilang(amount: number): string {
  return `${bilangan(Math.round(Math.abs(amount))) || "Nol"} Rupiah`;
}

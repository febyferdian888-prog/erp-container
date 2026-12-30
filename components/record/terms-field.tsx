"use client";

import { Picker } from "@/components/ui/picker";
import { counted } from "@/lib/format";

const TERMS = [
  { value: "Cash", label: "Cash", note: "2 days after invoice" },
  { value: "CBD", label: "CBD", note: "Cash before delivery" },
  { value: "DP 30%", label: "DP 30%", note: "Balance after delivery" },
  ...[7, 14, 30, 45, 60].map((d) => ({ value: `N${d}`, label: `N${d}`, note: `${counted(d, "day")} after invoice` })),
];

interface Props {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  "aria-describedby"?: string;
}

/** Payment terms: the usual ones, or any wording the customer asked for. */
export function TermsField(props: Props) {
  return <Picker free {...props} choices={TERMS} placeholder="N30, Cash, or type your own" />;
}

import type { Tone } from "@/lib/status";

export interface SearchHit {
  id: string;
  kind: string;
  label: string;
  sub: string;
  href: string;
  status?: { label: string; tone: Tone };
}

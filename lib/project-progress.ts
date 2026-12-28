import { percentOf } from "@/lib/format";

interface Stage {
  status: string;
  progressWeight: number;
}

/** Share of the work that is finished, in whole percent; each stage counts by its weight. */
export function stageProgress(stages: Stage[]) {
  const weigh = (some: Stage[]) => some.reduce((sum, s) => sum + Number(s.progressWeight), 0);
  return percentOf(weigh(stages.filter((s) => s.status === "completed")), weigh(stages));
}

/** The step after each status of a work order, and the button that takes it. */
export const NEXT_STEP: Record<string, { to: string; label: string }> = {
  draft: { to: "released", label: "Release to workshop" },
  released: { to: "in_progress", label: "Start work" },
  in_progress: { to: "completed", label: "Mark as complete" },
};

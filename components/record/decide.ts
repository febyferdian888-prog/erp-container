import { approvalsChanged } from "@/components/shell/pending-approvals";
import { askText } from "@/lib/dialog";
import { rupiah } from "@/lib/format";
import { change } from "@/lib/records";

/** Asks for a note, then approves or rejects one request. Resolves once it is saved or called off. */
export async function decide(request: { id: string; amount: number | null; label?: string | null }, decision: "approved" | "rejected") {
  const yes = decision === "approved";
  const notes = await askText({
    title: `${yes ? "Approve" : "Reject"} ${request.label ?? "this document"}?`,
    text: !yes ? "The author sees this reason on the document, and can then edit it and request approval again." : request.amount === null ? undefined : `Its value is ${rupiah(request.amount)}.`,
    input: yes ? { label: "Note (optional)", optional: true } : { label: "Reason for rejection" },
    confirm: yes ? "Approve" : "Reject",
    tone: yes ? "default" : "danger",
  });
  if (notes === null) return;
  const done = `${request.label ?? "Document"} ${yes ? "approved" : "rejected"}`;
  if (await change(`/api/approvals/${request.id}`, "PUT", { decision, notes }, done)) approvalsChanged();
}

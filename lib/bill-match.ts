import { ask, askText } from "@/lib/dialog";
import { send } from "@/lib/records";
import { toast } from "@/lib/toast";

interface MatchedBill {
  id: string;
  billNumber: string;
  matchNote?: string | null;
}

const save = async (bill: MatchedBill, body: { action: string; note?: string }, done: string) => {
  try {
    await send(`/api/bills/${bill.id}/match-override`, "POST", body);
    toast.success(done);
  } catch (reason) {
    toast.error((reason as Error).message);
  }
};

/** Finance accepts a vendor bill that differs from the PO or the goods received, and writes down why. */
export async function approveMismatch(bill: MatchedBill) {
  const note = await askText({
    title: `Approve the difference on ${bill.billNumber}?`,
    text: `${bill.matchNote ? `${bill.matchNote}. ` : ""}Once approved, this bill may be paid. Your name and reason are saved.`,
    confirm: "Approve exception",
    input: { label: "Reason", placeholder: "Price increase agreed with the vendor by email" },
  });
  if (note !== null) await save(bill, { action: "approve", note }, "Exception approved, the bill may be paid");
}

export async function revokeMismatch(bill: MatchedBill) {
  const yes = await ask({ title: `Revoke the approval of ${bill.billNumber}?`, text: "This bill is held again until it matches the PO or is approved again.", confirm: "Revoke approval" });
  if (yes) await save(bill, { action: "revoke" }, "Approval revoked");
}

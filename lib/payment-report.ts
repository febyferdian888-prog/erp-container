import { ask, askText } from "@/lib/dialog";
import { rupiah } from "@/lib/format";
import { send } from "@/lib/records";
import { toast } from "@/lib/toast";

/** Payment that sales says a customer has made, waiting for finance to find the money. */
export interface PaymentReport {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  paidDate: string;
  method: string;
  notes: string | null;
  status: "pending" | "approved" | "rejected";
  reviewNotes: string | null;
  reportedByName: string | null;
  reviewedByName: string | null;
  createdAt: string;
}

export const REPORT_STATE = {
  pending: { label: "Awaiting verification", tone: "warning" },
  approved: { label: "Verified", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
} as const;

/** Finance accepts or rejects a report; accepting is what records the payment. */
export async function decideReport(report: PaymentReport, decision: "approved" | "rejected") {
  let reviewNotes: string | null = null;
  if (decision === "approved") {
    const yes = await ask({
      title: `Has ${rupiah(report.amount)} arrived?`,
      text: `A receipt for invoice ${report.invoiceNumber} is created right away and its balance goes down.`,
      confirm: "Yes, it has arrived",
    });
    if (!yes) return;
  } else {
    reviewNotes = await askText({
      title: "Reject this payment report?",
      text: "The reporter can see the reason on the invoice.",
      confirm: "Reject report",
      tone: "danger",
      input: { label: "Reason", placeholder: "The money is not on the bank statement yet" },
    });
    if (reviewNotes === null) return;
  }
  try {
    await send(`/api/payment-reports/${report.id}`, "PUT", { decision, reviewNotes });
    toast.success(decision === "approved" ? "Payment recorded" : "Report rejected");
  } catch (reason) {
    toast.error((reason as Error).message);
  }
}

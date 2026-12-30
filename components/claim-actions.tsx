"use client";

import { useCanEdit } from "@/components/permissions";
import { ActButton } from "@/components/work";
import { askText } from "@/lib/dialog";
import { change } from "@/lib/records";

/** What Purchasing can do with a vendor claim that is still open. */
export function ClaimActions({ claim }: { claim: { id: string; claimNumber: string; status: string } }) {
  const mayEdit = useCanEdit(["purchasing"]);
  if (!mayEdit || !["open", "returned"].includes(claim.status)) return null;

  const run = async (action: string, question: Parameters<typeof askText>[0], done: string) => {
    const note = await askText(question);
    if (note !== null) await change(`/api/supplier-claims/${claim.id}`, "PUT", { action, note }, done);
  };

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {claim.status === "open" && (
        <ActButton act={() => run("return", { title: `Send back the goods of ${claim.claimNumber}?`, text: "The vendor sends a replacement, which Warehouse receives on the next goods receipt. The claim is settled by itself after that.", input: { label: "Return note number (optional)", optional: true }, confirm: "Goods sent back" }, "Goods sent back to the vendor")}>Goods sent back</ActButton>
      )}
      <ActButton variant="outline" act={() => run("credit", { title: `Vendor credits ${claim.claimNumber}?`, text: "No replacement comes. The PO closes with the goods that were accepted.", input: { label: "What was agreed", placeholder: "Vendor deducts 2 pcs from the bill" }, confirm: "Record credit" }, "Claim settled with a credit")}>Vendor credits it</ActButton>
      <ActButton variant="ghost" act={() => run("refuse", { title: `Vendor refuses ${claim.claimNumber}?`, text: "The claim is closed without a replacement or credit.", input: { label: "Vendor's reason" }, confirm: "Close claim", tone: "danger" }, "Claim closed")}>Vendor refuses</ActButton>
    </div>
  );
}

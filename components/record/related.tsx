"use client";

import Link from "next/link";
import { ArrowRight, BookOpenText, Boxes, ClipboardList, FileText, FolderKanban, PackageCheck, Receipt, ShoppingCart, Truck, UserRound, type LucideIcon } from "lucide-react";
import { Menu, MenuContent, MenuLabel, MenuLine, MenuLink, MenuTrigger } from "@/components/ui/menu";
import { useRecords } from "@/lib/records";
import type { RelatedGroup } from "@/lib/related";

const ICON: Record<string, LucideIcon> = {
  RFQs: ClipboardList, Quotations: FileText, "Sales Orders": ClipboardList, "Delivery orders": Truck, Invoices: FileText, Receipts: Receipt, Payments: Receipt,
  "Vendor POs": ShoppingCart, "Purchase Requests": ClipboardList, "Goods receipts": PackageCheck, "Vendor bills": FileText, "Price inquiries": ClipboardList,
  Projects: FolderKanban, "Work orders": ClipboardList, BOMs: Boxes, Journals: BookOpenText, Employees: UserRound, Leave: ClipboardList, Reimbursements: Receipt,
};

/** Buttons to the documents connected to this one: one goes straight there, several open a short list. */
export function Related({ type, id }: { type: string; id?: string }) {
  const { data } = useRecords<RelatedGroup[]>(id ? `/api/related?type=${type}&id=${id}` : null);
  if (!data?.length) return null;

  return (
    <nav className="smart" aria-label="Related documents">
      {data.map((group) => {
        const Icon = ICON[group.label] ?? FileText;
        const only = group.docs.length === 1 && !group.all ? group.docs[0] : undefined;
        const to = only?.href ?? (group.docs.length ? undefined : group.all);
        const face = <><Icon aria-hidden="true" /><span><strong>{only ? only.label : group.figure}</strong><small>{group.label}</small></span></>;
        if (to) return <Link key={group.label} href={to} className="smart-btn">{face}</Link>;
        return (
          <Menu key={group.label} modal={false}>
            <MenuTrigger className="smart-btn">{face}</MenuTrigger>
            <MenuContent align="end">
              <MenuLabel>{group.label}</MenuLabel>
              {group.docs.map((doc) => (
                <MenuLink key={doc.href} href={doc.href}>
                  <span className="min-w-0 flex-1 truncate font-medium">{doc.label}</span>
                  {doc.note && <span className="max-w-36 truncate text-[12.5px] text-ink-2">{doc.note}</span>}
                </MenuLink>
              ))}
              {group.all && <><MenuLine /><MenuLink href={group.all}><ArrowRight aria-hidden="true" />View all {group.figure}</MenuLink></>}
            </MenuContent>
          </Menu>
        );
      })}
    </nav>
  );
}

"use client";

import { Building2, DatabaseBackup, FileSpreadsheet, History, KeyRound, ReceiptText, Users } from "lucide-react";
import { LinkList, type Destination } from "@/components/link-list";
import { usePermissions } from "@/components/permissions";
import { WorkPage } from "@/components/work";
import { pageAllowed } from "@/lib/rbac-shared";

const GROUPS: { title: string; items: Destination[] }[] = [
  {
    title: "Your account",
    items: [{ href: "/settings/account", name: "My account", text: "Your name, role, and password.", icon: KeyRound }],
  },
  {
    title: "Company",
    items: [
      { href: "/settings/company", name: "Company profile", text: "Address, NPWP, bank account, and signatory printed on documents.", icon: Building2 },
      { href: "/settings/team", name: "Team & roles", text: "Who can sign in, and what they may see or change.", icon: Users },
    ],
  },
  {
    title: "Data",
    items: [
      { href: "/settings/import", name: "Import data", text: "Bring in products, customers, and opening stock from Excel.", icon: FileSpreadsheet },
      { href: "/supply-chain/import", name: "Import purchase summary", text: "Bring in past vendor bills from Excel, with their payments.", icon: ReceiptText },
      { href: "/settings/backup", name: "Download data", text: "Save a backup of all data to Excel, or just one data type.", icon: DatabaseBackup },
      { href: "/settings/audit-log", name: "Audit log", text: "Who changed what, and when.", icon: History },
    ],
  },
];

export default function SettingsPage() {
  const { me } = usePermissions();
  return (
    <WorkPage title="Settings" size="narrow">
      {GROUPS.map(({ title, items }) => {
        const open = items.filter((i) => !me || pageAllowed(i.href, me.perms));
        return open.length > 0 && <LinkList key={title} title={title} items={open} />;
      })}
    </WorkPage>
  );
}

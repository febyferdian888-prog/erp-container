"use client";

import { Field, Loaded, RecordPage, Section, Value } from "@/components/record";
import { Input, Textarea } from "@/components/ui/input";
import { companyDetailLines } from "@/lib/company-pdf";
import { useCompany, useRecords } from "@/lib/records";
import { useRecordForm } from "@/lib/use-record-form";

const TEXT = ["name", "description", "address", "city", "province", "country", "postalCode", "npwp", "phone", "email", "bankName", "bankAccount", "signatoryName", "signatoryTitle"] as const;
type Draft = Record<(typeof TEXT)[number], string>;

interface Profile extends Omit<Record<(typeof TEXT)[number], string | null>, "name"> {
  id: string;
  name: string;
  code: string;
  logo: string | null;
}

export default function CompanyPage() {
  const mine = useCompany();
  const profile = useRecords<Profile>(mine.company ? `/api/companies/${mine.company.id}` : null);
  return <Loaded of={[mine, profile]}>{() => profile.data && <Sheet record={profile.data} />}</Loaded>;
}

function Sheet({ record }: { record: Profile }) {
  const form = useRecordForm({
    api: "/api/companies",
    list: "/settings",
    noun: "Company profile",
    record,
    scoped: false,
    make: (c) => Object.fromEntries(TEXT.map((key) => [key, c?.[key] ?? ""])) as Draft,
    body: (d) => ({ ...d }),
  });
  const { bind, draft } = form;

  return (
    <RecordPage form={form} title={record.name} kind="Company profile" listLabel="Settings" area={["admin"]}>
      <Section fields>
        <Field label="Company name" required><Input {...bind("name")} /></Field>
        <Field label="Line of business" hint="Printed large at the top of documents."><Input {...bind("description")} /></Field>
        <Field label="Phone"><Input {...bind("phone")} type="tel" autoComplete="off" /></Field>
        <Field label="Email"><Input {...bind("email")} type="email" autoComplete="off" /></Field>
        <Field label="NPWP"><Input {...bind("npwp")} /></Field>
        <Value label="Code">{record.code}</Value>
      </Section>
      <Section title="Address" fields>
        <Field label="Street" wide><Textarea {...bind("address")} rows={2} /></Field>
        <Field label="City"><Input {...bind("city")} /></Field>
        <Field label="Province"><Input {...bind("province")} /></Field>
        <Field label="Postal code"><Input {...bind("postalCode")} inputMode="numeric" /></Field>
        <Field label="Country"><Input {...bind("country")} /></Field>
      </Section>
      <Section title="Bank account and signature" note="The bank account is printed on invoices and receipts. The signature also appears on quotations." fields>
        <Field label="Bank"><Input {...bind("bankName")} /></Field>
        <Field label="Account number"><Input {...bind("bankAccount")} inputMode="numeric" /></Field>
        <Field label="Signatory"><Input {...bind("signatoryName")} /></Field>
        <Field label="Position"><Input {...bind("signatoryTitle")} /></Field>
      </Section>
      <Section title="Document preview" note="Follows the fields above before you save.">
        <Letterhead of={draft} logo={record.logo} />
      </Section>
    </RecordPage>
  );
}

/** Head and foot of a printed document, built from the same lines as the PDF. */
function Letterhead({ of: c, logo }: { of: Draft; logo: string | null }) {
  return (
    <div className="letter">
      <div className="letter-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo && <img src={logo} alt="Company logo" className="letter-logo" />}
        <div className="min-w-0">
          <p className="letter-name">{c.description || c.name}</p>
          {companyDetailLines(c).map((line) => <p key={line}>{line}</p>)}
        </div>
      </div>
      <div className="letter-foot">
        <div>{c.bankName && c.bankAccount ? <><p>Bank {c.bankName}</p><p className="font-bold">{c.bankAccount}</p></> : <p className="text-ink-3">Bank account not filled in</p>}</div>
        <div className="letter-sign">{c.signatoryName ? <><p className="font-bold">{c.signatoryName}</p><p>{c.signatoryTitle}</p></> : <p className="text-ink-3">Signatory not filled in</p>}</div>
      </div>
    </div>
  );
}

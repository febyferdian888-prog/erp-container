"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleAlert, FileDown, MoreVertical, Trash2, type LucideIcon } from "lucide-react";
import { useCanEdit } from "@/components/permissions";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLink, MenuTrigger } from "@/components/ui/menu";
import { SheetSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import type { StatusKind } from "@/lib/status";
import { ask } from "@/lib/dialog";
import { readTrail, type Trail } from "@/lib/list-memory";
import { expireRecords, request, warm } from "@/lib/records";
import { describe, type Removal } from "@/lib/removal";
import type { Area } from "@/lib/rbac-shared";
import { toast } from "@/lib/toast";
import { usePageTitle } from "@/lib/use-page-title";
import { cn } from "@/lib/utils";
import type { RecordFormState } from "@/lib/use-record-form";
import { Chatter } from "./chatter";
import { Related } from "./related";
import { Steps } from "./steps";

export { Approval } from "./approval";
export { Field, Section, Totals, Value } from "./fields";
export { Lines, type LineColumn } from "./lines";
export { OrderSteps, PurchaseSteps } from "./steps";
export { Files } from "./chatter";

interface Query {
  data: unknown;
  error?: string;
  loading: boolean;
  reload: () => void;
}

/** Waits for everything the sheet needs before drawing it. */
export function Loaded({ of, children }: { of: Query[]; children: () => React.ReactNode }) {
  const failed = of.find((q) => q.error && q.data === undefined);
  if (failed) return <ErrorState text={failed.error!} onRetry={failed.reload} />;
  if (of.some((q) => q.loading)) return <SheetSkeleton />;
  return <>{children()}</>;
}

interface Props {
  form: RecordFormState;
  /** Heading of the sheet: a document number or a name. */
  title: string;
  /** Kind of record, above the heading. */
  kind: string;
  /** Name of the list in the breadcrumb. */
  listLabel: string;
  /** Endpoint of the collection, used to fetch the previous and next record ahead. */
  api?: string;
  area: Area[];
  /** Reason the sheet cannot be edited, even by someone with edit rights. */
  locked?: string;
  /** Stage arrows; with `onMove` the user may jump to any stage, or only to those in `moves`. */
  status?: { kind: StatusKind; value: string; onMove?: (status: string) => void; moves?: string[] };
  /** Arrows of a document whose stage is not simply its status. */
  stages?: React.ReactNode;
  /** Buttons that move the document to its next stage. */
  actions?: React.ReactNode;
  /** Links to the document that follows. Shown on a locked sheet and to other roles too, so each checks its own permission. */
  follow?: React.ReactNode;
  /** Entity name in the database; turns on connected documents, history, and files. */
  type?: string;
  /** When connected documents are looked up under another name. */
  relatedType?: string;
  files?: boolean;
  history?: boolean;
  /** Messages above the sheet. */
  notices?: React.ReactNode;
  pdf?: string;
  menu?: { label: string; icon: LucideIcon; href?: string; external?: boolean; onSelect?: () => void; /** Shown only to people who may edit. */ edits?: boolean }[];
  remove?: { rule: Removal; row: { id: string } };
  /** Gives the sheet the whole width, with files and history below it. */
  broad?: boolean;
  /** Sections that hold their own forms and must stay outside this one. */
  after?: React.ReactNode;
  children: React.ReactNode;
}

/** One record on screen: control panel, stage arrows, sheet, and its files and history. */
export function RecordPage({ form, title, kind, listLabel, api, area, locked, status, stages, actions, follow, type, relatedType = type, files, history = !!type, notices, pdf, menu = [], remove, broad, after, children }: Props) {
  const router = useRouter();
  const allowed = useCanEdit(area);
  const removable = useCanEdit(remove?.rule.area ?? []) && !!remove;
  const editable = allowed && !locked;
  const { id, isNew, dirty, busy, error, save, element, list } = form;
  const aside = !!type && !!id && (files || history);
  const [trail, setTrail] = useState<Trail | null>(null);
  usePageTitle(title);

  useEffect(() => { setTrail(readTrail()); }, []);

  const back = trail?.path === list ? trail.url : list;
  const [before, next, place] = useMemo(() => {
    if (isNew || trail?.path !== list) return [undefined, undefined, 0];
    const at = trail.hrefs.indexOf(window.location.pathname);
    return at < 0 ? [undefined, undefined, 0] : [trail.hrefs[at - 1], trail.hrefs[at + 1], at + 1];
  }, [trail, list, isNew]);

  useEffect(() => {
    for (const href of [before, next]) {
      if (!href) continue;
      router.prefetch(href);
      if (api) warm(`${api}/${href.split("/").pop()}`);
    }
  }, [before, next, api, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      if (editable && (dirty || isNew)) save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (error) document.getElementById("record-error")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [error]);

  const drop = async () => {
    if (!remove) return;
    const { name, warn } = describe(remove.rule, remove.row);
    if (!(await ask({ title: `Delete ${name}?`, text: warn, confirm: "Delete", tone: "danger" }))) return;
    try {
      await request(`${remove.rule.api}/${remove.row.id}`, { method: "DELETE" });
      expireRecords();
      toast.success(`${name.charAt(0).toUpperCase()}${name.slice(1)} deleted`);
      router.push(back);
    } catch (reason) {
      form.setError((reason as Error).message);
    }
  };

  // Enter would save a half-filled document by accident; Ctrl+S and the button save on purpose.
  const holdEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "submit") e.preventDefault();
  };

  const saving = editable && (dirty || isNew);
  const extras = menu.filter((m) => !m.edits || editable);

  return (
    <div className="rc" data-dirty={saving ? "" : undefined}>
      <div className="rcp">
        <nav className="crumbs" aria-label="Location">
          <Link href={back} className="crumb-back">{listLabel}</Link>
          <h1 className="crumb-now">{title}</h1>
        </nav>
        <div className="rcp-tools">
          {place > 0 && (
            <div className="pager">
              <span>{place} / {trail?.hrefs.length}</span>
              <PagerLink href={before} label="Previous" icon={ChevronLeft} />
              <PagerLink href={next} label="Next step" icon={ChevronRight} />
            </div>
          )}
          {pdf && <Button asChild variant="outline"><a href={pdf} target="_blank" rel="noopener noreferrer"><FileDown aria-hidden="true" />PDF</a></Button>}
          {(extras.length > 0 || removable) && (
            <Menu modal={false}>
              <MenuTrigger className="btn btn-secondary btn-icon" aria-label={`More actions for ${title}`}><MoreVertical aria-hidden="true" /></MenuTrigger>
              <MenuContent align="end">
                {extras.map((m) => m.href
                  ? <MenuLink key={m.label} href={m.href} external={m.external}><m.icon aria-hidden="true" />{m.label}</MenuLink>
                  : <MenuItem key={m.label} onSelect={m.onSelect}><m.icon aria-hidden="true" />{m.label}</MenuItem>)}
                {removable && <MenuItem tone="danger" onSelect={drop}><Trash2 aria-hidden="true" />Delete</MenuItem>}
              </MenuContent>
            </Menu>
          )}
        </div>
        {saving && (
          <div className="rcp-save">
            {dirty && <span className="unsaved">Not saved</span>}
            {isNew
              ? <Button asChild variant="outline"><Link href={back}>Cancel</Link></Button>
              : <Button type="button" variant="outline" disabled={!!busy} onClick={form.reset}>Discard changes</Button>}
            <Button type="button" disabled={!!busy} title="Ctrl + S" onClick={save}>{busy === "save" ? "Saving…" : "Save"}</Button>
          </div>
        )}
      </div>

      <div className={cn("rc-body", broad ? "rc-broad" : aside && "rc-aside")}>
        <div className="rc-main">
          {error && <div id="record-error" className="note" data-tone="danger" role="alert"><CircleAlert aria-hidden="true" /><p className="whitespace-pre-line">{error}</p></div>}
          {locked && allowed && <div className="note" data-tone="info"><CircleAlert aria-hidden="true" /><p>{locked}</p></div>}
          {notices}
          <form ref={element} className="sheet" noValidate={false} onKeyDown={holdEnter} onSubmit={(e) => { e.preventDefault(); if (saving) save(); }}>
            {(status || stages || follow || (actions && editable)) && (
              <div className="sheet-bar">
                <div className="sheet-actions">{editable && actions}{follow}</div>
                {stages ?? (status && <Steps kind={status.kind} status={status.value} onMove={editable && !busy ? status.onMove : undefined} moves={status.moves} />)}
              </div>
            )}
            <div className="sheet-head">
              <div className="min-w-0">
                <p className="sheet-kind">{kind}</p>
                <p className="sheet-title">{title}</p>
              </div>
              {relatedType && <Related type={relatedType} id={id} />}
            </div>
            <fieldset disabled={!editable || !!busy} data-reading={editable ? undefined : ""} className="contents">{children}</fieldset>
          </form>
          {after}
        </div>
        {aside && <Chatter type={type} id={id} files={files} history={history} canEdit={allowed} />}
      </div>
    </div>
  );
}

function PagerLink({ href, label, icon: Icon }: { href?: string; label: string; icon: LucideIcon }) {
  if (!href) return <button type="button" className="nav-btn" disabled aria-label={label}><Icon size={18} aria-hidden="true" /></button>;
  return <Link href={href} prefetch={false} className="nav-btn" aria-label={label} title={label}><Icon size={18} aria-hidden="true" /></Link>;
}

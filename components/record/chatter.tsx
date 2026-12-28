"use client";

import { useRef, useState } from "react";
import { Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ActivityItem } from "@/lib/activity";
import { ask } from "@/lib/dialog";
import { counted, tanggal, tanggalJam } from "@/lib/format";
import { request, useRecords } from "@/lib/records";
import { toast } from "@/lib/toast";

interface FileItem {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
  uploadedByName: string | null;
}

const MAX_MB = 4;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip";
const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ending = (name: string) => (name.includes(".") ? name.split(".").pop()! : "file").slice(0, 4).toUpperCase();

/** Files attached to a document. */
export function Files({ type, id, canEdit }: { type: string; id: string; canEdit: boolean }) {
  const { data, error, loading, reload } = useRecords<FileItem[]>(`/api/attachments?referenceType=${type}&referenceId=${id}`);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setBusy(true);
    let done = 0;
    for (const file of list) {
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.error(`${file.name} is larger than ${MAX_MB} MB. Make it smaller, then attach it again.`);
        continue;
      }
      const form = new FormData();
      form.append("referenceType", type);
      form.append("referenceId", id);
      form.append("file", file);
      try {
        await request("/api/attachments", { method: "POST", body: form });
        done += 1;
      } catch (reason) {
        toast.error(`${file.name}: ${(reason as Error).message}`);
      }
    }
    if (done) toast.success(done === 1 ? "1 file attached" : `${counted(done, "file")} attached`);
    setBusy(false);
    if (input.current) input.current.value = "";
    reload();
  };

  const remove = async (file: FileItem) => {
    if (!(await ask({ title: `Delete attachment ${file.fileName}?`, text: "This file can no longer be opened from the document.", confirm: "Delete", tone: "danger" }))) return;
    try {
      await request(`/api/attachments/${file.id}`, { method: "DELETE" });
      toast.success("Attachment deleted");
      reload();
    } catch (reason) {
      toast.error((reason as Error).message);
    }
  };

  return (
    <section
      className="chatter-body"
      data-over={over ? "" : undefined}
      onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (!canEdit) return; e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }}
    >
      <div className="sec-head">
        <h2 className="sec-title">Attachments{data?.length ? ` (${data.length})` : ""}</h2>
        {canEdit && (
          <>
            <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void upload(e.target.files)} />
            <Button type="button" variant="soft" size="sm" disabled={busy} onClick={() => input.current?.click()}><Paperclip aria-hidden="true" />{busy ? "Uploading…" : "Attach"}</Button>
          </>
        )}
      </div>
      {loading && <Skeleton className="h-10 w-full" />}
      {error && !data && <p className="sec-note">{error} <button type="button" className="btn btn-link" onClick={reload}>Try again</button></p>}
      {data?.length === 0 && <p className="sec-note">{canEdit ? `No attachments yet. Choose a file or drag it here; PDF, image, Word, Excel, or ZIP up to ${MAX_MB} MB.` : "No attachments yet."}</p>}
      {!!data?.length && (
        <ul className="files">
          {data.map((file) => (
            <li key={file.id} className="file">
              <span className="file-type" aria-hidden="true">{ending(file.fileName)}</span>
              <span className="min-w-0">
                <a href={`/api/attachments/${file.id}`} target="_blank" rel="noopener noreferrer" className="file-name" title={file.fileName}>{file.fileName}</a>
                <span className="file-meta">{size(file.fileSize)}, {tanggal(file.uploadedAt)}{file.uploadedByName ? `, ${file.uploadedByName}` : ""}</span>
              </span>
              {canEdit && <Button type="button" variant="ghost" size="icon" aria-label={`Delete attachment ${file.fileName}`} onClick={() => void remove(file)}><Trash2 aria-hidden="true" /></Button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const FIRST = 6;

/** Who changed what, newest first. */
function History({ type, id }: { type: string; id: string }) {
  const { data, error, loading, reload } = useRecords<ActivityItem[]>(`/api/activity?type=${type}&id=${id}`);
  const [all, setAll] = useState(false);
  const shown = all ? data : data?.slice(0, FIRST);

  return (
    <section className="chatter-body">
      <div className="sec-head"><h2 className="sec-title">History</h2></div>
      {loading && <div className="grid gap-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>}
      {error && !data && <p className="sec-note">{error} <button type="button" className="btn btn-link" onClick={reload}>Try again</button></p>}
      {data?.length === 0 && <p className="sec-note">No changes recorded since this data entered the system.</p>}
      {!!shown?.length && (
        <ol className="log">
          {shown.map((item) => (
            <li key={item.id} className="log-item">
              <span className="avatar avatar-round" aria-hidden="true">{item.who.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
                <p><span className="log-who">{item.who}</span> {item.text}</p>
                <p className="log-when">{tanggalJam(item.at)}</p>
                {item.changes.map((c) => <p key={c.label} className="log-change">{c.label}: {c.from} <span aria-label="changed to">→</span> <strong className="font-semibold text-ink">{c.to}</strong></p>)}
              </div>
            </li>
          ))}
        </ol>
      )}
      {data && data.length > FIRST && !all && <button type="button" className="btn btn-link mt-3" onClick={() => setAll(true)}>Show {data.length - FIRST} other changes</button>}
    </section>
  );
}

/** Files and history beside a document. */
export function Chatter({ type, id, files, history, canEdit }: { type: string; id: string; files?: boolean; history?: boolean; canEdit: boolean }) {
  return (
    <aside className="chatter" aria-label={files && history ? "Attachments and history" : files ? "Attachments" : "History"}>
      {files && <Files type={type} id={id} canEdit={canEdit} />}
      {history && <History type={type} id={id} />}
    </aside>
  );
}

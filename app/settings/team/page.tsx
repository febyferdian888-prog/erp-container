"use client";

import { useState } from "react";
import { Ban, CircleCheck, Dices, KeyRound, Pencil, UserPlus } from "lucide-react";
import type { RowAction } from "@/components/data-view";
import { RowMenu } from "@/components/data-view/row-menu";
import { useCanEdit, usePermissions } from "@/components/permissions";
import { Field } from "@/components/record/fields";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Popup } from "@/components/ui/popup";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { Badge } from "@/components/ui/status-badge";
import { WorkPage } from "@/components/work";
import { ask } from "@/lib/dialog";
import { tanggalJam } from "@/lib/format";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { AREAS, type Level, type Permissions } from "@/lib/rbac-shared";
import { change, useRecords } from "@/lib/records";
import { cn } from "@/lib/utils";

interface Member {
  id: string;
  isActive: boolean;
  user: { id: string; name: string | null; email: string; isActive: boolean; lastLogin: string | null };
  role: { id: string; name: string };
}

interface Role {
  id: string;
  name: string;
  description: string;
  perms: Permissions;
}

type Task = { do: "add" } | { do: "edit" | "password"; member: Member };

const nameOf = (m: Member) => m.user.name || m.user.email;

export default function TeamPage() {
  const { me, renew } = usePermissions();
  const mayEdit = useCanEdit(["admin"]);
  const members = useRecords<Member[]>("/api/memberships");
  const roles = useRecords<Role[]>("/api/roles");
  const [task, setTask] = useState<Task | null>(null);

  const toggle = async (m: Member) => {
    if (m.isActive && !(await ask({ title: `Deactivate ${nameOf(m)}?`, text: "This person cannot open any data until reactivated. Documents and history they created are kept.", confirm: "Deactivate", tone: "danger" }))) return;
    await change(`/api/memberships/${m.id}`, "PUT", { isActive: !m.isActive }, m.isActive ? `${nameOf(m)} deactivated` : `${nameOf(m)} active again`);
  };

  const remove = async (m: Member) => {
    if (!(await ask({ title: `Remove ${nameOf(m)} from the team?`, text: "The account is deleted. The change history is kept, but without the name. If the person has only stopped working here, deactivating is safer.", confirm: "Delete", tone: "danger" }))) return;
    await change(`/api/memberships/${m.id}`, "DELETE", undefined, `${nameOf(m)} removed from the team`);
  };

  const actionsOf = (m: Member): RowAction[] => [
    { label: m.user.id === me?.id ? "Edit name" : "Edit details and roles", icon: Pencil, onSelect: () => setTask({ do: "edit", member: m }) },
    ...(m.user.id === me?.id
      ? [{ label: "Change my password", icon: KeyRound, href: "/settings/account" }]
      : [
          { label: "Reset password", icon: KeyRound, onSelect: () => setTask({ do: "password", member: m }) },
          { label: m.isActive ? "Deactivate" : "Activate", icon: m.isActive ? Ban : CircleCheck, onSelect: () => void toggle(m) },
        ]),
  ];

  const failed = members.error ?? roles.error;

  return (
    <WorkPage
      title="Team & roles"
      sub="Who can sign in, and what they may see or change."
      tools={mayEdit && roles.data && <Button onClick={() => setTask({ do: "add" })}><UserPlus aria-hidden="true" />Add user</Button>}
    >
      <section className="panel" aria-label="Users">
        <div className="panel-head"><h2 className="panel-title">Users{members.data ? ` (${members.data.length})` : ""}</h2></div>
        {!members.data ? (failed ? <ErrorState text={failed} onRetry={() => { members.reload(); roles.reload(); }} /> : <TableSkeleton rows={5} cols={4} />) : (
          <div className="lines-wrap flush">
            <table className="lines lines-read">
              <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Last sign-in</th><th scope="col">Status</th>{mayEdit && <th scope="col" className="lines-del"><span className="sr-only">Action</span></th>}</tr></thead>
              <tbody>
                {members.data.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div className="cell person">
                        <span className="avatar avatar-round" aria-hidden="true">{nameOf(m).charAt(0).toUpperCase()}</span>
                        <span className="min-w-0"><span className="strong">{nameOf(m)}</span>{m.user.id === me?.id && <span className="text-ink-3"> (you)</span>}<span className="under">{m.user.email}</span></span>
                      </div>
                    </td>
                    <td data-label="Role"><div className="cell">{m.role.name}</div></td>
                    <td data-label="Last sign-in"><div className="cell">{tanggalJam(m.user.lastLogin) || <span className="text-ink-3">Never</span>}</div></td>
                    <td data-label="Status"><div className="cell"><Badge tone={m.isActive && m.user.isActive ? "success" : "neutral"}>{m.isActive && m.user.isActive ? "Active" : "Inactive"}</Badge></div></td>
                    {mayEdit && <td className="lines-del"><RowMenu name={nameOf(m)} actions={actionsOf(m)} onRemove={m.user.id === me?.id ? undefined : () => void remove(m)} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {roles.data && <Access roles={roles.data} />}

      {task?.do === "add" && roles.data && <AddMember roles={roles.data} onClose={() => setTask(null)} />}
      {task?.do === "edit" && roles.data && <EditMember member={task.member} own={task.member.user.id === me?.id} roles={roles.data} onClose={() => setTask(null)} onOwn={renew} />}
      {task?.do === "password" && <NewPassword member={task.member} onClose={() => setTask(null)} />}
    </WorkPage>
  );
}

const LEVEL: Record<Level, { text: string; tone: "info" | "neutral" }> = {
  edit: { text: "Edit", tone: "info" },
  view: { text: "View", tone: "neutral" },
  none: { text: "None", tone: "neutral" },
};

/** What each role may open; an empty cell means the menu does not even appear. */
function Access({ roles }: { roles: Role[] }) {
  return (
    <section className="panel" aria-label="Access rights by role">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Access rights by role</h2>
          <p className="panel-note">Edit means being allowed to create, change, and delete. Empty areas do not appear in that person&apos;s menu.</p>
        </div>
      </div>
      <div className="lines-wrap flush">
        <table className="lines lines-read">
          <thead><tr><th scope="col">Role</th>{AREAS.map((a) => <th key={a.key} scope="col">{a.label}</th>)}</tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td><div className="cell"><span className="strong">{r.name}</span><span className="under">{r.description}</span></div></td>
                {AREAS.map((a) => {
                  const level = r.perms[a.key];
                  return (
                    <td key={a.key} data-label={a.label} className={cn(level === "none" && "blank")}>
                      <div className="cell">{level === "none" ? <span className="sr-only">{LEVEL.none.text}</span> : <Badge tone={LEVEL[level].tone}>{LEVEL[level].text}</Badge>}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const LETTERS = "abcdefghijkmnpqrstuvwxyz";
const DIGITS = "23456789";

/** Easy to read out loud: no letters that look like digits. */
function madeUp() {
  const n = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(n, (v, i) => (i % 4 === 3 ? DIGITS[v % DIGITS.length] : LETTERS[v % LETTERS.length])).join("");
}

function PasswordBox({ id, value, onChange, ...rest }: { id?: string; value: string; onChange: (value: string) => void } & React.AriaAttributes & { required?: boolean }) {
  return (
    <div className="field-row">
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} autoCapitalize="none" {...rest} />
      <Button type="button" variant="soft" onClick={() => onChange(madeUp())}><Dices aria-hidden="true" />Generate</Button>
    </div>
  );
}

function RoleField({ roles, value, onChange }: { roles: Role[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label="Role" required hint={roles.find((r) => r.id === value)?.description}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>Choose a role</option>
        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select>
    </Field>
  );
}

function AddMember({ roles, onClose }: { roles: Role[]; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  return (
    <Popup
      title="Add user"
      text="Give the email and initial password to the person directly; the ERP does not send email."
      confirm="Add"
      onSave={() => change("/api/memberships", "POST", { name, email, password, roleId }, `${name || email} added to the team`)}
      onClose={onClose}
    >
      <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <Field label="Email" required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></Field>
      <RoleField roles={roles} value={roleId} onChange={setRoleId} />
      <Field label="Initial password" hint={`At least ${MIN_PASSWORD_LENGTH} characters, with letters and numbers. Leave empty if this email already has an account.`}><PasswordBox value={password} onChange={setPassword} /></Field>
    </Popup>
  );
}

function EditMember({ member, own, roles, onClose, onOwn }: { member: Member; own: boolean; roles: Role[]; onClose: () => void; onOwn: () => void }) {
  const [name, setName] = useState(member.user.name ?? "");
  const [email, setEmail] = useState(member.user.email);
  const [roleId, setRoleId] = useState(member.role.id);
  const save = async () => {
    const done = await change(`/api/memberships/${member.id}`, "PUT", own ? { name } : { name, email, roleId }, "User details saved");
    if (done && own) onOwn();
    return done;
  };
  return (
    <Popup
      title={`Edit ${nameOf(member)}`}
      text={own ? "Your own email and role can only be changed by another Owner or Admin." : "If the email changes, this person must sign in again with the new one."}
      confirm="Save"
      onSave={save}
      onClose={onClose}
    >
      <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      {!own && <Field label="Email" required><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></Field>}
      {!own && <RoleField roles={roles} value={roleId} onChange={setRoleId} />}
    </Popup>
  );
}

function NewPassword({ member, onClose }: { member: Member; onClose: () => void }) {
  const [password, setPassword] = useState("");
  return (
    <Popup
      title={`New password for ${nameOf(member)}`}
      text="Give it to the person directly, then ask them to change it on the My account page."
      confirm="Save password"
      onSave={() => change(`/api/memberships/${member.id}/password`, "POST", { newPassword: password }, `Password for ${nameOf(member)} changed`)}
      onClose={onClose}
    >
      <Field label="New password" required hint={`At least ${MIN_PASSWORD_LENGTH} characters, with letters and numbers.`}><PasswordBox value={password} onChange={setPassword} /></Field>
    </Popup>
  );
}

"use client";
import { useState } from "react";
import Image from "next/image";
import {
  Save,
  ShieldCheck,
  KeyRound,
  Plus,
  Pencil,
  Copy,
  Check,
  LoaderCircle,
  UsersRound,
} from "lucide-react";
import {
  type Snapshot,
  type User,
  type Action,
  roles,
  modules,
  moduleKeys,
  can,
} from "@/lib/config";
import { Modal, Avatar, Badge, api } from "./ui";
import { InstallAppPanel } from "./pwa-provider";

export function Settings({
  snapshot,
  onChanged,
  toast,
}: {
  snapshot: Snapshot;
  onChanged: () => Promise<void>;
  toast: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [enrollment, setEnrollment] = useState<{
      qr: string;
      secret: string;
    } | null>(null),
    [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  async function save(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      data = Object.fromEntries(form);
    setBusy(true);
    setError("");
    try {
      await api("/api/system", {
        action: "settings",
        workspace: {
          ...data,
          allowSelfApproval: form.get("allowSelfApproval") === "on",
          requireMfa: form.get("requireMfa") === "on",
        },
      });
      await onChanged();
      toast("Workspace settings saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function password(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      await api("/api/system", {
        ...Object.fromEntries(new FormData(form)),
        action: "password",
      });
      form.reset();
      await onChanged();
      toast("Password updated. Other sessions have been signed out.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings-layout">
      <InstallAppPanel />
      {snapshot.user.role === "Admin" && (
        <form
          className="panel settings-panel"
          onSubmit={save}
          onInvalidCapture={(event) => {
            let details = (event.target as HTMLElement).closest("details");
            while (details) {
              details.open = true;
              details = details.parentElement?.closest("details") || null;
            }
          }}
        >
          <div className="panel-heading">
            <div>
              <h2>Company & project</h2>
              <p>The foundation of this workspace.</p>
            </div>
          </div>
          <div className="form-grid">
            {[
              ["company", "Company name"],
              ["project", "Project name"],
              ["location", "Project location"],
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  name={key}
                  defaultValue={String(
                    snapshot.workspace[key as keyof typeof snapshot.workspace],
                  )}
                  type={
                    key === "budget"
                      ? "number"
                      : key.endsWith("Date")
                        ? "date"
                        : "text"
                  }
                  required={[
                    "company",
                    "project",
                    "reference",
                    "startDate",
                    "endDate",
                  ].includes(key)}
                  min={0}
                />
              </label>
            ))}
          </div>
          <details className="simple-details">
            <summary>
              Project details <span>Dates, budget and reference</span>
            </summary>
            <div className="form-grid">
              {[
                ["reference", "Project reference"],
                ["client", "Client / employer"],
                ["budget", "Project budget (₦)"],
                ["startDate", "Project start"],
                ["endDate", "Project finish"],
              ].map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    name={key}
                    defaultValue={String(
                      snapshot.workspace[
                        key as keyof typeof snapshot.workspace
                      ],
                    )}
                    type={
                      key === "budget"
                        ? "number"
                        : key.endsWith("Date")
                          ? "date"
                          : "text"
                    }
                    required={[
                      "company",
                      "project",
                      "reference",
                      "startDate",
                      "endDate",
                    ].includes(key)}
                    min={0}
                  />
                </label>
              ))}
            </div>
          </details>
          <details className="simple-details">
            <summary>
              Approval settings <span>Administrator options</span>
            </summary>
            <h3 className="section-label">Approval controls</h3>
            <div className="form-grid">
              <label>
                Standard approval limit (₦)
                <input
                  name="approvalThreshold"
                  type="number"
                  min={0}
                  defaultValue={snapshot.workspace.approvalThreshold}
                  required
                />
              </label>
              <label>
                Two-person director review above (₦)
                <input
                  name="directorThreshold"
                  type="number"
                  min={0}
                  defaultValue={snapshot.workspace.directorThreshold}
                  required
                />
              </label>
            </div>
            <label className="check-label">
              <input
                name="requireMfa"
                type="checkbox"
                defaultChecked={snapshot.workspace.requireMfa}
              />
              <span>
                Require MFA for approval actions
                <small>
                  Approvers must enroll an authenticator before approving.
                </small>
              </span>
            </label>
            <label className="check-label">
              <input
                name="allowSelfApproval"
                type="checkbox"
                defaultChecked={snapshot.workspace.allowSelfApproval}
              />
              <span>
                Allow self-approval for this small team
                <small>
                  This exception and its reason are recorded in the audit log.
                </small>
              </span>
            </label>
            <label>
              Reason for self-approval exception
              <textarea
                name="selfApprovalReason"
                defaultValue={snapshot.workspace.selfApprovalReason}
                rows={2}
              />
            </label>
          </details>
          <div className="settings-save">
            <button className="button primary" disabled={busy}>
              <Save size={15} />
              Save changes
            </button>
          </div>
        </form>
      )}
      <div className="settings-security">
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <ShieldCheck size={17} />
                Two-factor authentication
              </h2>
              <p>An extra layer of protection for your account.</p>
            </div>
          </div>
          {snapshot.user.mfa ? (
            <div className="security-enabled">
              <Check size={20} />
              <div>
                <strong>Authenticator enabled</strong>
                <p>You’ll use a 6-digit code at sign-in.</p>
              </div>
            </div>
          ) : enrollment ? (
            <div className="mfa-enrollment">
              <Image
                src={enrollment.qr}
                alt="Scan in your authenticator app"
                width={190}
                height={190}
                unoptimized
              />
              <p>
                Scan with your authenticator app, then enter the current code.
              </p>
              <code>{enrollment.secret}</code>
              <label>
                6-digit code
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  maxLength={6}
                />
              </label>
              <button
                className="button primary"
                onClick={async () => {
                  try {
                    const result = await api("/api/system", {
                      action: "mfa-confirm",
                      code,
                    });
                    setRecoveryCodes(result.recoveryCodes || []);
                    await onChanged();
                    setEnrollment(null);
                    toast("Two-factor authentication enabled.");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Verify & enable
              </button>
            </div>
          ) : (
            <>
              <p className="settings-copy">
                Connect an authenticator app to secure sign-ins and sensitive
                approvals.
              </p>
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    setEnrollment(
                      await api("/api/system", { action: "mfa-start" }),
                    );
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <KeyRound size={15} />
                Set up authenticator
              </button>
            </>
          )}
          {recoveryCodes.length > 0 && (
            <div className="info-note">
              <p>
                Save these one-use recovery codes privately. They are shown once
                and can replace an authenticator code at sign-in.
              </p>
              <pre>{recoveryCodes.join("\n")}</pre>
              <button
                className="button secondary"
                onClick={() =>
                  navigator.clipboard.writeText(recoveryCodes.join("\n"))
                }
              >
                Copy recovery codes
              </button>
            </div>
          )}
        </section>
        <form className="panel settings-panel" onSubmit={password}>
          <div className="panel-heading">
            <div>
              <h2>Change password</h2>
              <p>Use at least 12 characters.</p>
            </div>
          </div>
          {snapshot.user.mustChangePassword && (
            <p className="info-note">
              Replace your temporary password to unlock workspace actions.
            </p>
          )}
          <label>
            Current password
            <input
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <label>
            New password
            <input
              name="password"
              type="password"
              minLength={12}
              maxLength={128}
              required
              autoComplete="new-password"
            />
          </label>
          <button className="button secondary" disabled={busy}>
            Update password
          </button>
        </form>
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div>
              <h2>Email updates</h2>
              <p>Optional daily digest at 08:00 Africa/Lagos.</p>
            </div>
          </div>
          <p className="settings-copy">
            Enable delivery to your account email when the company’s email
            provider is configured. Sensitive payroll values are never included.
          </p>
          <div className="inline-actions">
            <button
              className="button secondary"
              onClick={async () => {
                await api("/api/system", {
                  action: "notification-preferences",
                  email: false,
                });
                toast("Email updates disabled.");
              }}
            >
              Disable
            </button>
            <button
              className="button secondary"
              onClick={async () => {
                await api("/api/system", {
                  action: "notification-preferences",
                  email: true,
                });
                toast("Email updates enabled when the provider is configured.");
              }}
            >
              Enable email updates
            </button>
          </div>
        </section>
        <div className="settings-note">
          <ShieldCheck size={18} />
          <p>
            Sessions expire after 12 hours. Password changes revoke all other
            sessions. Your role and site permissions are checked on every
            request.
          </p>
        </div>
      </div>
      {error && (
        <p className="form-error span-two" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export function Team({
  snapshot,
  onChanged,
  toast,
}: {
  snapshot: Snapshot;
  onChanged: () => Promise<void>;
  toast: (message: string) => void;
}) {
  const [member, setMember] = useState<User | null | "new">(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [credential, setCredential] = useState<{
      email: string;
      password: string;
    } | null>(null);
  const [permissions, setPermissions] = useState<User["permissions"]>({});
  const sites = snapshot.records.filter((r) => r.module === "sites");
  if (snapshot.user.role !== "Admin")
    return (
      <div className="panel">
        <div className="empty-state">
          <UsersRound />
          <h3>Administrator access required</h3>
          <p>
            Member accounts and permission templates are managed by your company
            administrator.
          </p>
        </div>
      </div>
    );
  function edit(user: User | "new") {
    setPermissions(user === "new" ? {} : user.permissions);
    setMember(user);
    setError("");
  }
  async function save(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      data = Object.fromEntries(form);
    setBusy(true);
    setError("");
    try {
      const response = await api("/api/system", {
        ...data,
        action: member === "new" ? "user-create" : "user-update",
        id: member !== "new" ? member?.id : undefined,
        active: form.get("active") === "on",
        sites: form.getAll("sites"),
        permissions,
      });
      if (response.temporaryPassword)
        setCredential({
          email: String(data.email),
          password: response.temporaryPassword,
        });
      setMember(null);
      await onChanged();
      toast("Member access saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              Workspace members{" "}
              <span className="subtle-tag">{snapshot.users.length}</span>
            </h2>
            <p>Give each person the access they need to do their best work.</p>
          </div>
          <button className="button primary" onClick={() => edit("new")}>
            <Plus size={15} />
            Add member
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Role</th>
                <th>Site access</th>
                <th>Security</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {snapshot.users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="cell-person">
                      <Avatar name={u.name} />
                      <div>
                        <strong>
                          {u.name}
                          {u.id === snapshot.user.id ? " (you)" : ""}
                        </strong>
                        <small>{u.email}</small>
                      </div>
                    </div>
                  </td>
                  <td>{u.role}</td>
                  <td>
                    {u.sites.length
                      ? u.sites
                          .map((id) =>
                            String(
                              sites.find((s) => s.id === id)?.data.name ||
                                "Removed site",
                            ),
                          )
                          .join(", ")
                      : "All sites"}
                  </td>
                  <td>{u.mfa ? "MFA enabled" : "Password"}</td>
                  <td>
                    <Badge status={u.active ? "Active" : "Inactive"} />
                  </td>
                  <td>
                    <button
                      className="icon-button"
                      aria-label={`Edit ${u.name}`}
                      onClick={() => edit(u)}
                    >
                      <Pencil size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {member && (
        <Modal
          wide
          title={
            member === "new" ? "Add workspace member" : "Manage member access"
          }
          description="Changes take effect immediately and revoke existing sessions."
          onClose={() => setMember(null)}
        >
          <form onSubmit={save}>
            <div className="modal-body">
              <div className="form-grid">
                {member === "new" ? (
                  <>
                    <label>
                      Full name
                      <input name="name" required />
                    </label>
                    <label>
                      Email address
                      <input name="email" type="email" required />
                    </label>
                  </>
                ) : (
                  <div className="form-context span-two">
                    <Avatar name={member.name} />
                    {member.name}
                    <span>{member.email}</span>
                  </div>
                )}
                <label>
                  Role
                  <select
                    name="role"
                    defaultValue={
                      member === "new" ? "Site engineer" : member.role
                    }
                  >
                    {roles.map((role) => (
                      <option key={role}>{role}</option>
                    ))}
                  </select>
                </label>
                <details className="simple-details span-two">
                  <summary>
                    Approval limit <span>Optional override</span>
                  </summary>
                  <label>
                    Approval amount limit (₦)
                    <input
                      name="approvalLimit"
                      type="number"
                      min={0}
                      defaultValue={member === "new" ? 0 : member.approvalLimit}
                    />
                    <small>0 uses the workspace’s role limit.</small>
                  </label>
                </details>
              </div>
              <h3 className="section-label">
                Site access{" "}
                <span className="optional">
                  Leave all unchecked for all sites
                </span>
              </h3>
              <div className="site-checkboxes">
                {sites.map((s) => (
                  <label className="check-label" key={s.id}>
                    <input
                      name="sites"
                      value={s.id}
                      type="checkbox"
                      defaultChecked={
                        member !== "new" && member.sites.includes(s.id)
                      }
                    />
                    {String(s.data.name)}
                  </label>
                ))}
              </div>
              {member !== "new" && (
                <>
                  <label className="check-label">
                    <input
                      name="active"
                      type="checkbox"
                      defaultChecked={member.active}
                    />
                    Account active
                  </label>
                  <details className="simple-details">
                    <summary>
                      Custom permissions <span>Optional overrides</span>
                    </summary>
                    <h3 className="section-label">
                      Granular module permissions
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => setPermissions({})}
                      >
                        Reset to role defaults
                      </button>
                    </h3>
                    <p className="settings-copy">
                      Unchecked modules use the role template. Customize a
                      module to override its permissions.
                    </p>
                    <div className="permission-matrix table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Module</th>
                            {[
                              "view",
                              "create",
                              "edit",
                              "submit",
                              "approve",
                              "pay",
                              "export",
                              "delete",
                            ].map((a) => (
                              <th key={a}>{a}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {moduleKeys.map((m) => (
                            <tr key={m}>
                              <td>{modules[m].title}</td>
                              {(
                                [
                                  "view",
                                  "create",
                                  "edit",
                                  "submit",
                                  "approve",
                                  "pay",
                                  "export",
                                  "delete",
                                ] as Action[]
                              ).map((a) => (
                                <td key={a}>
                                  <input
                                    aria-label={`${modules[m].title}: ${a}`}
                                    type="checkbox"
                                    checked={
                                      permissions[m]
                                        ? permissions[m]!.includes(a)
                                        : can(member, m, a)
                                    }
                                    onChange={(e) => {
                                      const current =
                                        permissions[m] ||
                                        (
                                          [
                                            "view",
                                            "create",
                                            "edit",
                                            "submit",
                                            "approve",
                                            "pay",
                                            "export",
                                            "delete",
                                          ] as Action[]
                                        ).filter((v) => can(member, m, v));
                                      setPermissions({
                                        ...permissions,
                                        [m]: e.target.checked
                                          ? [...current, a]
                                          : current.filter((v) => v !== a),
                                      });
                                    }}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={async () => {
                        try {
                          const response = await api("/api/system", {
                            action: "user-reset",
                            id: member.id,
                          });
                          setCredential({
                            email: member.email,
                            password: response.temporaryPassword,
                          });
                          setMember(null);
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      Issue temporary password
                    </button>
                  </details>
                </>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <div className="modal-footer">
              <span>
                {member === "new"
                  ? "A temporary password will be generated."
                  : "Permission changes are audited."}
              </span>
              <button
                className="button secondary"
                type="button"
                onClick={() => setMember(null)}
              >
                Cancel
              </button>
              <button className="button primary" disabled={busy}>
                {busy && <LoaderCircle className="spin" size={14} />}Save member
              </button>
            </div>
          </form>
        </Modal>
      )}
      {credential && (
        <Modal
          title="Temporary sign-in details"
          description="Share these privately with your team member. They must change the password at first sign-in."
          onClose={() => setCredential(null)}
        >
          <div className="modal-body">
            <label>
              Email
              <input readOnly value={credential.email} />
            </label>
            <label>
              Temporary password
              <input readOnly value={credential.password} />
            </label>
            <button
              className="button secondary"
              onClick={() => {
                navigator.clipboard.writeText(
                  `${credential.email}\n${credential.password}`,
                );
                toast("Sign-in details copied.");
              }}
            >
              <Copy size={14} />
              Copy sign-in details
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  Plus,
  Trash2,
  Edit2,
  Pencil,
  Save,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import {
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Tabs,
  Textarea,
  Badge,
} from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/format";

const RBAC_MODULES = [
  "leads",
  "customers",
  "sales",
  "expenses",
  "contracts",
  "projects",
  "tasks",
  "tickets",
  "kb",
  "reports",
  "setup",
];

interface StaffRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  jobTitle: string | null;
  language: string;
  active: boolean;
  isAdmin: boolean;
  roleId: string | null;
  role?: { id: string; name: string } | null;
}

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  permissions: Record<string, Record<string, boolean>>;
}

interface TaxRateRow {
  id: string;
  name: string;
  rate: number;
  isDefault: boolean;
}

interface CurrencyRow {
  id: string;
  code: string;
  symbol: string;
  name: string;
  rate: number;
  isDefault: boolean;
}

interface PaymentModeRow {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
}

interface CustomFieldRow {
  id: string;
  entityType: string;
  name: string;
  label: string;
  fieldType: string;
  options: string | null;
  required: boolean;
  sortOrder: number;
}

interface EmailTemplateRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  subject: string;
  body: string;
  active: boolean;
}

interface SecurityData {
  totalLogs: number;
  loginCount: number;
  failedLoginCount: number;
  adminCount: number;
  inactiveCount: number;
  recentLogs: Array<{
    id: string;
    action: string;
    module: string;
    userEmail: string | null;
    ipAddress: string | null;
    description: string;
    createdAt: string;
  }>;
  cronLogs: Array<{
    id: string;
    jobName: string;
    status: string;
    message: string | null;
    ranAt: string;
  }>;
}

export default function SetupPage() {
  const toast = useToast();
  const [tab, setTab] = useState("general");
  const [staffSubTab, setStaffSubTab] = useState<"staff" | "roles">("staff");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<Record<string, string>>({});
  const [aiKeySet, setAiKeySet] = useState(false);
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRateRow[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyRow[]>([]);
  const [paymentModes, setPaymentModes] = useState<PaymentModeRow[]>([]);
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplateRow[]>([]);
  const [security, setSecurity] = useState<SecurityData | null>(null);

  // Modals
  const [staffModal, setStaffModal] = useState<{ open: boolean; editing: StaffRow | null }>({ open: false, editing: null });
  const [staffForm, setStaffForm] = useState({ name: "", email: "", password: "", phone: "", jobTitle: "", roleId: "", isAdmin: false, active: true });

  const [roleModal, setRoleModal] = useState<{ open: boolean; editing: RoleRow | null }>({ open: false, editing: null });
  const [roleForm, setRoleForm] = useState<{ name: string; description: string; permissions: Record<string, Record<string, boolean>> }>({ name: "", description: "", permissions: {} });

  const [taxForm, setTaxForm] = useState({ name: "", rate: "18", isDefault: false });
  const [currForm, setCurrForm] = useState({ code: "", symbol: "", name: "", rate: "1", isDefault: false });
  const [pmForm, setPmForm] = useState({ name: "", description: "" });

  const [cfModal, setCfModal] = useState<{ open: boolean; editing: CustomFieldRow | null }>({ open: false, editing: null });
  const [cfForm, setCfForm] = useState({ entityType: "lead", label: "", name: "", fieldType: "text", options: "", required: false });

  const [tplModal, setTplModal] = useState<{ open: boolean; editing: EmailTemplateRow | null }>({ open: false, editing: null });
  const [tplForm, setTplForm] = useState({ slug: "", name: "", category: "general", subject: "", body: "", active: true });

  const showNotice = (msg: string) => {
    setNotice(msg);
    toast.success(msg);
    setTimeout(() => setNotice(null), 2500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/setup?section=all");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load setup.");
      setSettings(data.settings || {});
      setAiKeySet(Boolean(data.ai_api_key_set));
      setStaff(data.staff || []);
      setRoles(data.roles || []);
      setTaxRates(data.taxRates || []);
      setCurrencies(data.currencies || []);
      setPaymentModes(data.paymentModes || []);
      setCustomFields(data.customFields || []);
      setEmailTemplates(data.emailTemplates || []);
      setSecurity(data.security || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load setup.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveSettings(group: string, keys: Record<string, string>) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/setup", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: "settings", group, settings: keys }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings.");
      setAiKeyInput("");
      await loadAll();
      showNotice("Settings saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function saveStaff(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/setup", {
        method: staffModal.editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: "staff",
          ...(staffModal.editing ? { id: staffModal.editing.id } : {}),
          ...staffForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save staff.");
      setStaffModal({ open: false, editing: null });
      await loadAll();
      showNotice("Staff updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save staff.");
    } finally {
      setSaving(false);
    }
  }

  async function saveRole(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/setup", {
        method: roleModal.editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: "roles",
          ...(roleModal.editing ? { id: roleModal.editing.id } : {}),
          ...roleForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save role.");
      setRoleModal({ open: false, editing: null });
      await loadAll();
      showNotice("Role saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save role.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteRecord(section: string, id: string) {
    if (!confirm("Delete this record?")) return;
    const res = await fetch(`/api/setup?section=${encodeURIComponent(section)}&id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.error || "Delete failed.";
      setError(msg);
      toast.error(msg);
      return;
    }
    await loadAll();
    showNotice("Deleted.");
  }

  async function saveCustomField(e: React.FormEvent) {
    e.preventDefault();
    const options = cfForm.fieldType === "select"
      ? cfForm.options.split(",").map((s) => s.trim()).filter(Boolean)
      : null;
    const res = await fetch("/api/setup", {
      method: cfModal.editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        section: "custom_fields",
        ...(cfModal.editing ? { id: cfModal.editing.id } : {}),
        entityType: cfForm.entityType,
        label: cfForm.label,
        name: cfForm.name,
        fieldType: cfForm.fieldType,
        options,
        required: cfForm.required,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to save custom field.");
      return;
    }
    setCfModal({ open: false, editing: null });
    await loadAll();
    showNotice("Custom field saved.");
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/setup", {
      method: tplModal.editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        section: "email_templates",
        ...(tplModal.editing ? { id: tplModal.editing.id } : {}),
        ...tplForm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to save email template.");
      return;
    }
    setTplModal({ open: false, editing: null });
    await loadAll();
    showNotice("Email template saved.");
  }

  const updateSetting = (key: string, val: string) =>
    setSettings((prev) => ({ ...prev, [key]: val }));

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const t = p.get("tab");
    if (t) setTab(t);
  }, []);

  return (
    <div className="min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Setup"
        subtitle="Workspace configuration, RBAC, finance, templates, GDPR, AI & security"
      />

      <div className="px-6 py-5 space-y-4">
        <div className="overflow-x-auto pb-1">
          <Tabs
            active={tab}
            onChange={setTab}
            tabs={[
              { key: "general", label: "General" },
              { key: "staff", label: "Staff & Roles" },
              { key: "finance", label: "Finance" },
              { key: "custom_fields", label: "Custom Fields" },
              { key: "email_templates", label: "Email Templates" },
              { key: "gdpr", label: "GDPR" },
              { key: "ai", label: "AI Settings" },
              { key: "security", label: "Security" },
            ]}
          />
        </div>

        {notice && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs text-[#15803D]">
            <CheckCircle2 className="h-3.5 w-3.5" /> {notice}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {loading ? (
          <Card className="overflow-hidden">
            <TableSkeleton rows={6} cols={5} />
          </Card>
        ) : (
          <>
            {/* 1. GENERAL SETTINGS */}
            {tab === "general" && (
              <Card className="p-5 max-w-2xl space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Company Name">
                    <Input
                      value={settings.company_name || "Logimetrix"}
                      onChange={(e) => updateSetting("company_name", e.target.value)}
                    />
                  </Field>
                  <Field label="Timezone">
                    <Select
                      value={settings.timezone || "Asia/Kolkata"}
                      onChange={(e) => updateSetting("timezone", e.target.value)}
                    >
                      <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                      <option value="UTC">UTC</option>
                      <option value="America/New_York">America/New_York</option>
                      <option value="Europe/London">Europe/London</option>
                      <option value="Asia/Singapore">Asia/Singapore</option>
                    </Select>
                  </Field>
                  <Field label="Date Format">
                    <Select
                      value={settings.date_format || "YYYY-MM-DD"}
                      onChange={(e) => updateSetting("date_format", e.target.value)}
                    >
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                      <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                    </Select>
                  </Field>
                  <Field label="Time Format">
                    <Select
                      value={settings.time_format || "24h"}
                      onChange={(e) => updateSetting("time_format", e.target.value)}
                    >
                      <option value="24h">24-hour</option>
                      <option value="12h">12-hour (AM/PM)</option>
                    </Select>
                  </Field>
                  <Field label="Pagination Limit">
                    <Input
                      type="number"
                      min={10}
                      max={200}
                      value={settings.pagination_limit || "25"}
                      onChange={(e) => updateSetting("pagination_limit", e.target.value)}
                    />
                  </Field>
                  <Field label="Max Upload Size (MB)">
                    <Input
                      type="number"
                      min={1}
                      max={256}
                      value={settings.max_upload_mb || "64"}
                      onChange={(e) => updateSetting("max_upload_mb", e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Allowed Upload Extensions">
                  <Input
                    value={
                      settings.allowed_extensions ||
                      ".png,.jpg,.jpeg,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.csv,.zip,.rar,.txt"
                    }
                    onChange={(e) => updateSetting("allowed_extensions", e.target.value)}
                  />
                </Field>
                <div className="pt-2">
                  <Button
                    variant="primary"
                    loading={saving}
                    onClick={() =>
                      saveSettings("general", {
                        company_name: settings.company_name || "Logimetrix",
                        timezone: settings.timezone || "Asia/Kolkata",
                        date_format: settings.date_format || "YYYY-MM-DD",
                        time_format: settings.time_format || "24h",
                        pagination_limit: settings.pagination_limit || "25",
                        max_upload_mb: settings.max_upload_mb || "64",
                        allowed_extensions:
                          settings.allowed_extensions ||
                          ".png,.jpg,.jpeg,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.csv,.zip,.rar,.txt",
                      })
                    }
                  >
                    <Save className="h-3.5 w-3.5" /> Save General Settings
                  </Button>
                </div>
              </Card>
            )}

            {/* 2. STAFF & ROLES */}
            {tab === "staff" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Tabs
                    active={staffSubTab}
                    onChange={(k) => setStaffSubTab(k as "staff" | "roles")}
                    tabs={[
                      { key: "staff", label: "Staff", count: staff.length },
                      { key: "roles", label: "Roles & RBAC", count: roles.length },
                    ]}
                  />
                  {staffSubTab === "staff" ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setStaffModal({ open: true, editing: null });
                        setStaffForm({ name: "", email: "", password: "", phone: "", jobTitle: "", roleId: roles[0]?.id || "", isAdmin: false, active: true });
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Staff
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setRoleModal({ open: true, editing: null });
                        setRoleForm({ name: "", description: "", permissions: {} });
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Role
                    </Button>
                  )}
                </div>

                {staffSubTab === "staff" ? (
                  <Card className="overflow-hidden">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2.5">Name</th>
                          <th className="px-4 py-2.5">Email</th>
                          <th className="px-4 py-2.5">Role</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {staff.map((u) => (
                          <tr key={u.id}>
                            <td className="px-4 py-2.5 font-medium text-[#171717]">
                              {u.name}
                              {u.jobTitle && <div className="text-[11px] font-normal text-[#6E6E77]">{u.jobTitle}</div>}
                            </td>
                            <td className="px-4 py-2.5 text-[#525252]">{u.email}</td>
                            <td className="px-4 py-2.5">
                              {u.isAdmin ? <Badge tone="purple">Admin</Badge> : <Badge tone="neutral">{u.role?.name || "Staff"}</Badge>}
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge tone={u.active ? "green" : "red"}>{u.active ? "Active" : "Inactive"}</Badge>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => {
                                  setStaffModal({ open: true, editing: u });
                                  setStaffForm({
                                    name: u.name,
                                    email: u.email,
                                    password: "",
                                    phone: u.phone || "",
                                    jobTitle: u.jobTitle || "",
                                    roleId: u.roleId || "",
                                    isAdmin: u.isAdmin,
                                    active: u.active,
                                  });
                                }}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="xs" onClick={() => deleteRecord("staff", u.id)}>
                                <Trash2 className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#DC2626]" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {roles.map((r) => (
                      <Card key={r.id} className="p-4 flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-medium text-[#171717]">{r.name}</h3>
                          <p className="text-xs text-[#6E6E77]">{r.description || "Custom RBAC role"}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              setRoleModal({ open: true, editing: r });
                              setRoleForm({
                                name: r.name,
                                description: r.description || "",
                                permissions: r.permissions || {},
                              });
                            }}
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="xs" onClick={() => deleteRecord("roles", r.id)}>
                            <Trash2 className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#DC2626]" />
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. FINANCE */}
            {tab === "finance" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Tax Rates */}
                <Card className="p-4 space-y-3">
                  <h3 className="text-sm font-medium text-[#171717]">Tax Rates</h3>
                  <div className="space-y-1.5">
                    {taxRates.map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded-md border border-[#E8E8EC] px-2.5 py-1.5 text-xs">
                        <span>
                          {t.name} <strong className="tabular-nums">({t.rate}%)</strong>{" "}
                          {t.isDefault && <Badge tone="green">Default</Badge>}
                        </span>
                        <button onClick={() => deleteRecord("tax_rates", t.id)} className="text-[#A3A3A3] hover:text-[#DC2626]">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form
                    className="space-y-2 border-t border-[#F0F0F0] pt-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const res = await fetch("/api/setup", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ section: "tax_rates", name: taxForm.name, rate: Number(taxForm.rate), isDefault: taxForm.isDefault }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || "Failed to add tax rate.");
                        setTaxForm({ name: "", rate: "18", isDefault: false });
                        toast.success("Tax rate added.");
                        await loadAll();
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : "Failed to add tax rate.";
                        setError(msg);
                        toast.error(msg);
                      }
                    }}
                  >
                    <Input placeholder="Name (e.g. GST 18%)" required value={taxForm.name} onChange={(e) => setTaxForm((f) => ({ ...f, name: e.target.value }))} />
                    <div className="flex gap-2">
                      <Input type="number" step="0.01" placeholder="Rate %" required value={taxForm.rate} onChange={(e) => setTaxForm((f) => ({ ...f, rate: e.target.value }))} />
                      <Button type="submit" variant="primary" size="sm">Add</Button>
                    </div>
                  </form>
                </Card>

                {/* Currencies */}
                <Card className="p-4 space-y-3">
                  <h3 className="text-sm font-medium text-[#171717]">Currencies</h3>
                  <div className="space-y-1.5">
                    {currencies.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded-md border border-[#E8E8EC] px-2.5 py-1.5 text-xs">
                        <span>
                          {c.symbol} <strong>{c.code}</strong> · {c.name}{" "}
                          {c.isDefault && <Badge tone="green">Default</Badge>}
                        </span>
                        <button onClick={() => deleteRecord("currencies", c.id)} className="text-[#A3A3A3] hover:text-[#DC2626]">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form
                    className="space-y-2 border-t border-[#F0F0F0] pt-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const res = await fetch("/api/setup", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ section: "currencies", ...currForm, rate: Number(currForm.rate) || 1 }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || "Failed to add currency.");
                        setCurrForm({ code: "", symbol: "", name: "", rate: "1", isDefault: false });
                        toast.success("Currency added.");
                        await loadAll();
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : "Failed to add currency.";
                        setError(msg);
                        toast.error(msg);
                      }
                    }}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <Input placeholder="Code (USD)" required value={currForm.code} onChange={(e) => setCurrForm((f) => ({ ...f, code: e.target.value }))} />
                      <Input placeholder="Symbol ($)" required value={currForm.symbol} onChange={(e) => setCurrForm((f) => ({ ...f, symbol: e.target.value }))} />
                    </div>
                    <div className="flex gap-2">
                      <Input placeholder="Name" required value={currForm.name} onChange={(e) => setCurrForm((f) => ({ ...f, name: e.target.value }))} />
                      <Button type="submit" variant="primary" size="sm">Add</Button>
                    </div>
                  </form>
                </Card>

                {/* Payment Modes */}
                <Card className="p-4 space-y-3">
                  <h3 className="text-sm font-medium text-[#171717]">Payment Modes</h3>
                  <div className="space-y-1.5">
                    {paymentModes.map((p) => (
                      <div key={p.id} className="flex items-center justify-between rounded-md border border-[#E8E8EC] px-2.5 py-1.5 text-xs">
                        <span>{p.name}</span>
                        <button onClick={() => deleteRecord("payment_modes", p.id)} className="text-[#A3A3A3] hover:text-[#DC2626]">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form
                    className="space-y-2 border-t border-[#F0F0F0] pt-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const res = await fetch("/api/setup", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ section: "payment_modes", ...pmForm }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || "Failed to add payment mode.");
                        setPmForm({ name: "", description: "" });
                        toast.success("Payment mode added.");
                        await loadAll();
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : "Failed to add payment mode.";
                        setError(msg);
                        toast.error(msg);
                      }
                    }}
                  >
                    <Input placeholder="Mode (e.g. UPI)" required value={pmForm.name} onChange={(e) => setPmForm((f) => ({ ...f, name: e.target.value }))} />
                    <div className="flex gap-2">
                      <Input placeholder="Description" value={pmForm.description} onChange={(e) => setPmForm((f) => ({ ...f, description: e.target.value }))} />
                      <Button type="submit" variant="primary" size="sm">Add</Button>
                    </div>
                  </form>
                </Card>
              </div>
            )}

            {/* 4. CUSTOM FIELDS */}
            {tab === "custom_fields" && (
              <div className="space-y-4">
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setCfModal({ open: true, editing: null });
                      setCfForm({ entityType: "lead", label: "", name: "", fieldType: "text", options: "", required: false });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> New Custom Field
                  </Button>
                </div>
                <Card className="overflow-hidden">
                  <table className="w-full text-left text-[12px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                      <tr>
                        <th className="px-4 py-2.5">Entity</th>
                        <th className="px-4 py-2.5">Label</th>
                        <th className="px-4 py-2.5">Field Name</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F0F0]">
                      {customFields.length === 0 ? (
                        <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-[#6E6E77]">No custom fields configured.</td></tr>
                      ) : (
                        customFields.map((cf) => (
                          <tr key={cf.id}>
                            <td className="px-4 py-2"><Badge tone="blue">{cf.entityType}</Badge></td>
                            <td className="px-4 py-2 font-medium text-[#171717]">{cf.label}</td>
                            <td className="px-4 py-2 font-mono text-[#6E6E77]">{cf.name}</td>
                            <td className="px-4 py-2 text-[#525252]">{cf.fieldType}</td>
                            <td className="px-4 py-2 text-right">
                              <Button
                                variant="ghost"
                                size="xs"
                                aria-label={`Edit ${cf.label}`}
                                onClick={() => {
                                  let opts = "";
                                  if (cf.options) {
                                    try {
                                      const parsed = JSON.parse(cf.options);
                                      opts = Array.isArray(parsed) ? parsed.join(", ") : String(cf.options);
                                    } catch {
                                      opts = cf.options;
                                    }
                                  }
                                  setCfModal({ open: true, editing: cf });
                                  setCfForm({
                                    entityType: cf.entityType,
                                    label: cf.label,
                                    name: cf.name,
                                    fieldType: cf.fieldType,
                                    options: opts,
                                    required: cf.required,
                                  });
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#171717]" />
                              </Button>
                              <Button variant="ghost" size="xs" aria-label={`Delete ${cf.label}`} onClick={() => deleteRecord("custom_fields", cf.id)}>
                                <Trash2 className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#DC2626]" />
                              </Button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </Card>
              </div>
            )}

            {/* 5. EMAIL TEMPLATES */}
            {tab === "email_templates" && (
              <div className="space-y-4">
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setTplModal({ open: true, editing: null });
                      setTplForm({ slug: "", name: "", category: "general", subject: "", body: "", active: true });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> New Template
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {emailTemplates.map((t) => (
                    <Card key={t.id} className="p-4 flex flex-col justify-between gap-2">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-medium text-[#171717]">{t.name}</h3>
                          <Badge tone={t.active ? "green" : "neutral"}>{t.category}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-[#525252] truncate">Subject: {t.subject}</p>
                        <p className="text-[11px] font-mono text-[#6E6E77]">{t.slug}</p>
                      </div>
                      <div className="flex justify-end gap-1 border-t border-[#F0F0F0] pt-2">
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setTplModal({ open: true, editing: t });
                            setTplForm({ slug: t.slug, name: t.name, category: t.category, subject: t.subject, body: t.body, active: t.active });
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button variant="ghost" size="xs" onClick={() => deleteRecord("email_templates", t.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-[#6E6E77] hover:text-[#DC2626]" />
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* 6. GDPR */}
            {tab === "gdpr" && (
              <Card className="p-5 max-w-2xl space-y-4">
                <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#171717]">
                  <input
                    type="checkbox"
                    checked={settings.gdpr_enabled === "true"}
                    onChange={(e) => updateSetting("gdpr_enabled", String(e.target.checked))}
                  />
                  Enable GDPR Consent & Privacy Controls
                </label>
                <Field label="Consent Notice Text">
                  <Textarea
                    rows={3}
                    value={settings.gdpr_consent_text || "I agree to the processing of my personal data per the privacy policy."}
                    onChange={(e) => updateSetting("gdpr_consent_text", e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Data Retention (days)">
                    <Input
                      type="number"
                      value={settings.gdpr_retention_days || "365"}
                      onChange={(e) => updateSetting("gdpr_retention_days", e.target.value)}
                    />
                  </Field>
                  <Field label="Privacy Policy URL">
                    <Input
                      value={settings.gdpr_privacy_url || ""}
                      onChange={(e) => updateSetting("gdpr_privacy_url", e.target.value)}
                      placeholder="https://..."
                    />
                  </Field>
                </div>
                <Button
                  variant="primary"
                  loading={saving}
                  onClick={() =>
                    saveSettings("gdpr", {
                      gdpr_enabled: settings.gdpr_enabled || "false",
                      gdpr_consent_text: settings.gdpr_consent_text || "",
                      gdpr_retention_days: settings.gdpr_retention_days || "365",
                      gdpr_privacy_url: settings.gdpr_privacy_url || "",
                    })
                  }
                >
                  <Save className="h-3.5 w-3.5" /> Save GDPR Settings
                </Button>
              </Card>
            )}

            {/* 7. AI SETTINGS */}
            {tab === "ai" && (
              <Card className="p-5 max-w-2xl space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Provider">
                    <Select
                      value={settings.ai_provider || "compatible"}
                      onChange={(e) => updateSetting("ai_provider", e.target.value)}
                    >
                      <option value="openai">OpenAI</option>
                      <option value="ollama">Ollama (Local)</option>
                      <option value="compatible">OpenAI-Compatible</option>
                    </Select>
                  </Field>
                  <Field label="Model">
                    <Input
                      value={settings.ai_model || "gemini-3.5-flash-lite"}
                      onChange={(e) => updateSetting("ai_model", e.target.value)}
                      placeholder="gemini-3.5-flash-lite / gemini-3.8-flash"
                    />
                  </Field>
                </div>
                <Field label="Base URL">
                  <Input
                    value={settings.ai_base_url || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"}
                    onChange={(e) => updateSetting("ai_base_url", e.target.value)}
                    placeholder="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
                  />
                </Field>
                <Field label={`API Key ${aiKeySet ? "(saved — leave blank to keep)" : "(not set)"}`}>
                  <Input
                    type="password"
                    value={aiKeyInput}
                    onChange={(e) => setAiKeyInput(e.target.value)}
                    placeholder={settings.ai_api_key || "AIza..."}
                  />
                </Field>
                <div className="flex items-center gap-2 pt-2">
                  <Button
                    variant="primary"
                    loading={saving}
                    onClick={() =>
                      saveSettings("ai", {
                        ai_provider: settings.ai_provider || "compatible",
                        ai_model: settings.ai_model || "gemini-3.5-flash-lite",
                        ai_base_url: settings.ai_base_url || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                        ...(aiKeyInput.trim() ? { ai_api_key: aiKeyInput.trim() } : {}),
                      })
                    }
                  >
                    <Save className="h-3.5 w-3.5" /> Save AI Settings
                  </Button>
                  {aiKeySet && (
                    <Button
                      variant="danger"
                      onClick={() => saveSettings("ai", { ai_api_key: "__CLEAR__" })}
                    >
                      Clear Key
                    </Button>
                  )}
                </div>
              </Card>
            )}

            {/* 8. SECURITY */}
            {tab === "security" && security && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Total Audit Logs</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{security.totalLogs}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Logins</p>
                    <p className="mt-1 text-xl font-semibold text-[#15803D] tabular-nums">{security.loginCount}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Failed Logins</p>
                    <p className="mt-1 text-xl font-semibold text-[#DC2626] tabular-nums">{security.failedLoginCount}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Admins</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{security.adminCount}</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[#6E6E77]">Inactive Staff</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{security.inactiveCount}</p>
                  </Card>
                </div>

                <Card className="overflow-hidden">
                  <div className="border-b border-[#E8E8EC] px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-[#171717]">
                    <ShieldCheck className="h-4 w-4 text-[#525252]" /> Recent Security Events
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium text-[#6E6E77]">
                        <tr>
                          <th className="px-4 py-2">Time</th>
                          <th className="px-4 py-2">Action</th>
                          <th className="px-4 py-2">User</th>
                          <th className="px-4 py-2">IP</th>
                          <th className="px-4 py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {security.recentLogs.map((l) => (
                          <tr key={l.id}>
                            <td className="px-4 py-2 text-[#6E6E77] tabular-nums whitespace-nowrap">{formatDate(l.createdAt, true)}</td>
                            <td className="px-4 py-2">
                              <Badge tone={l.action === "login" ? "green" : "red"}>{l.action}</Badge>
                            </td>
                            <td className="px-4 py-2">{l.userEmail || "—"}</td>
                            <td className="px-4 py-2 font-mono text-[#6E6E77]">{l.ipAddress || "—"}</td>
                            <td className="px-4 py-2 text-[#525252]">{l.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}
          </>
        )}
      </div>

      {/* Staff Modal */}
      <Modal
        open={staffModal.open}
        onClose={() => setStaffModal({ open: false, editing: null })}
        title={staffModal.editing ? "Edit Staff Member" : "Add Staff Member"}
      >
        <form onSubmit={saveStaff} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Name" required>
              <Input required value={staffForm.name} onChange={(e) => setStaffForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label="Email" required>
              <Input type="email" required value={staffForm.email} onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))} />
            </Field>
            <Field label={staffModal.editing ? "New Password (optional)" : "Password"} required={!staffModal.editing}>
              <Input type="password" required={!staffModal.editing} value={staffForm.password} onChange={(e) => setStaffForm((f) => ({ ...f, password: e.target.value }))} />
            </Field>
            <Field label="Job Title">
              <Input value={staffForm.jobTitle} onChange={(e) => setStaffForm((f) => ({ ...f, jobTitle: e.target.value }))} />
            </Field>
            <Field label="Role">
              <Select value={staffForm.roleId} onChange={(e) => setStaffForm((f) => ({ ...f, roleId: e.target.value }))}>
                <option value="">None</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Phone">
              <Input value={staffForm.phone} onChange={(e) => setStaffForm((f) => ({ ...f, phone: e.target.value }))} />
            </Field>
          </div>
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs"><input type="checkbox" checked={staffForm.active} onChange={(e) => setStaffForm((f) => ({ ...f, active: e.target.checked }))} /> Active</label>
            <label className="inline-flex items-center gap-2 text-xs"><input type="checkbox" checked={staffForm.isAdmin} onChange={(e) => setStaffForm((f) => ({ ...f, isAdmin: e.target.checked }))} /> Administrator</label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F0F0F0]">
            <Button type="button" variant="secondary" onClick={() => setStaffModal({ open: false, editing: null })}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save</Button>
          </div>
        </form>
      </Modal>

      {/* Role Modal */}
      <Modal
        open={roleModal.open}
        onClose={() => setRoleModal({ open: false, editing: null })}
        title={roleModal.editing ? "Edit Role & Permissions" : "Create Role"}
        size="lg"
      >
        <form onSubmit={saveRole} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Role Name" required>
              <Input required value={roleForm.name} onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label="Description">
              <Input value={roleForm.description} onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))} />
            </Field>
          </div>
          <div className="rounded-lg border border-[#E8E8EC] overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F8] border-b border-[#E8E8EC] text-[#6E6E77]">
                <tr>
                  <th className="px-3 py-2">Module</th>
                  {["view", "create", "edit", "delete"].map((a) => (
                    <th key={a} className="px-3 py-2 text-center capitalize">{a}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {RBAC_MODULES.map((mod) => (
                  <tr key={mod}>
                    <td className="px-3 py-1.5 font-medium capitalize">{mod}</td>
                    {["view", "create", "edit", "delete"].map((act) => (
                      <td key={act} className="px-3 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(roleForm.permissions[mod]?.[act])}
                          onChange={(e) =>
                            setRoleForm((f) => ({
                              ...f,
                              permissions: {
                                ...f.permissions,
                                [mod]: {
                                  ...(f.permissions[mod] || {}),
                                  [act]: e.target.checked,
                                },
                              },
                            }))
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRoleModal({ open: false, editing: null })}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save Role</Button>
          </div>
        </form>
      </Modal>

      {/* Custom Field Modal */}
      <Modal open={cfModal.open} onClose={() => setCfModal({ open: false, editing: null })} title={cfModal.editing ? "Edit Custom Field" : "New Custom Field"}>
        <form onSubmit={saveCustomField} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Entity">
              <Select value={cfForm.entityType} onChange={(e) => setCfForm((f) => ({ ...f, entityType: e.target.value }))}>
                {["lead", "customer", "project", "task", "invoice", "contract", "ticket"].map((e) => (
                  <option key={e} value={e}>{e}</option>
                ))}
              </Select>
            </Field>
            <Field label="Field Type">
              <Select value={cfForm.fieldType} onChange={(e) => setCfForm((f) => ({ ...f, fieldType: e.target.value }))}>
                {["text", "number", "date", "select", "checkbox", "hyperlink"].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Label" required>
            <Input required value={cfForm.label} onChange={(e) => setCfForm((f) => ({ ...f, label: e.target.value }))} />
          </Field>
          {cfForm.fieldType === "select" && (
            <Field label="Options (comma-separated)">
              <Input value={cfForm.options} onChange={(e) => setCfForm((f) => ({ ...f, options: e.target.value }))} />
            </Field>
          )}
          <label className="inline-flex items-center gap-2 text-xs">
            <input type="checkbox" checked={cfForm.required} onChange={(e) => setCfForm((f) => ({ ...f, required: e.target.checked }))} /> Required
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCfModal({ open: false, editing: null })}>Cancel</Button>
            <Button type="submit" variant="primary">Save</Button>
          </div>
        </form>
      </Modal>

      {/* Email Template Modal */}
      <Modal open={tplModal.open} onClose={() => setTplModal({ open: false, editing: null })} title={tplModal.editing ? "Edit Email Template" : "New Email Template"} size="lg">
        <form onSubmit={saveTemplate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Slug" required>
              <Input required disabled={Boolean(tplModal.editing)} value={tplForm.slug} onChange={(e) => setTplForm((f) => ({ ...f, slug: e.target.value }))} />
            </Field>
            <Field label="Name" required>
              <Input required value={tplForm.name} onChange={(e) => setTplForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label="Category">
              <Select value={tplForm.category} onChange={(e) => setTplForm((f) => ({ ...f, category: e.target.value }))}>
                {["general", "invoice", "estimate", "proposal", "lead", "ticket"].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Subject" required>
            <Input required value={tplForm.subject} onChange={(e) => setTplForm((f) => ({ ...f, subject: e.target.value }))} />
          </Field>
          <Field label="Body">
            <Textarea rows={6} value={tplForm.body} onChange={(e) => setTplForm((f) => ({ ...f, body: e.target.value }))} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTplModal({ open: false, editing: null })}>Cancel</Button>
            <Button type="submit" variant="primary">Save Template</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

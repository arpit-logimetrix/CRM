"use client";

import React, { useEffect, useState, useCallback } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  Plus,
  Search,
  ChevronDown,
  ChevronRight,
  Building2,
  UserPlus,
  Edit3,
  Trash2,
  ShieldCheck,
  Copy,
  FolderPlus,
  Download,
} from "lucide-react";
import {
  Button,
  Input,
  Select,
  Field,
  Card,
  Badge,
  Modal,
  EmptyState,
  PageHeader,
} from "@/components/ui";
import { formatDate, downloadCsv } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";

interface CustomerGroup {
  id: string;
  name: string;
  description: string | null;
  _count?: { customers: number };
}
interface Contact {
  id: string;
  customerId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  title: string | null;
  isPrimary: boolean;
  active: boolean;
  gdprConsent: boolean;
  gdprDate: string | null;
}
interface Customer {
  id: string;
  company: string;
  vatNumber: string | null;
  phone: string | null;
  website: string | null;
  currency: string;
  active: boolean;
  groupId: string | null;
  group: CustomerGroup | null;
  billingStreet: string | null;
  billingCity: string | null;
  billingState: string | null;
  billingZip: string | null;
  billingCountry: string | null;
  shippingStreet: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingZip: string | null;
  shippingCountry: string | null;
  tags: string | null;
  contacts: Contact[];
  _count: { invoices: number; projects: number; contracts: number; tickets: number };
}

const emptyCustomer = {
  id: "",
  company: "",
  vatNumber: "",
  phone: "",
  website: "",
  currency: "INR",
  active: true,
  groupId: "",
  billingStreet: "",
  billingCity: "",
  billingState: "",
  billingZip: "",
  billingCountry: "India",
  shippingStreet: "",
  shippingCity: "",
  shippingState: "",
  shippingZip: "",
  shippingCountry: "India",
  tags: "",
  contactFirstName: "",
  contactLastName: "",
  contactEmail: "",
  contactPhone: "",
  contactTitle: "",
  contactGdprConsent: false,
};

const emptyContact = {
  id: "",
  customerId: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  title: "",
  isPrimary: false,
  active: true,
  gdprConsent: false,
};

export default function CustomersPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [groups, setGroups] = useState<CustomerGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const [customerModal, setCustomerModal] = useState(false);
  const [custForm, setCustForm] = useState(emptyCustomer);
  const [contactModal, setContactModal] = useState(false);
  const [contactForm, setContactForm] = useState(emptyContact);
  const [groupModal, setGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (groupFilter !== "all") params.set("groupId", groupFilter);
      const res = await fetch(`/api/customers?${params.toString()}`);
      if (!res.ok) return;
      const json = await res.json();
      setCustomers(json.customers ?? []);
      setGroups(json.groups ?? []);
    } finally {
      setLoading(false);
    }
  }, [search, groupFilter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [search, groupFilter]);

  const openNewCustomer = () => {
    setError("");
    setCustForm(emptyCustomer);
    setCustomerModal(true);
  };

  const openEditCustomer = (c: Customer) => {
    setError("");
    setCustForm({
      ...emptyCustomer,
      id: c.id,
      company: c.company,
      vatNumber: c.vatNumber ?? "",
      phone: c.phone ?? "",
      website: c.website ?? "",
      currency: c.currency || "INR",
      active: c.active,
      groupId: c.groupId ?? "",
      billingStreet: c.billingStreet ?? "",
      billingCity: c.billingCity ?? "",
      billingState: c.billingState ?? "",
      billingZip: c.billingZip ?? "",
      billingCountry: c.billingCountry ?? "India",
      shippingStreet: c.shippingStreet ?? "",
      shippingCity: c.shippingCity ?? "",
      shippingState: c.shippingState ?? "",
      shippingZip: c.shippingZip ?? "",
      shippingCountry: c.shippingCountry ?? "India",
      tags: c.tags ?? "",
    });
    setCustomerModal(true);
  };

  const copyBillingToShipping = () => {
    setCustForm((prev) => ({
      ...prev,
      shippingStreet: prev.billingStreet,
      shippingCity: prev.billingCity,
      shippingState: prev.billingState,
      shippingZip: prev.billingZip,
      shippingCountry: prev.billingCountry,
    }));
  };

  const saveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const method = custForm.id ? "PATCH" : "POST";
      const res = await fetch("/api/customers", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(custForm),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || "Failed to save customer";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(custForm.id ? "Customer updated" : "Customer created");
      setCustomerModal(false);
      await load();
    } catch {
      setError("Failed to save customer");
      toast.error("Failed to save customer");
    } finally {
      setSaving(false);
    }
  };

  const deleteCustomer = async (id: string) => {
    if (!confirm("Delete this customer and all its contacts?")) return;
    try {
      const res = await fetch(`/api/customers?entity=customer&id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Failed to delete customer");
        return;
      }
      if (expandedId === id) setExpandedId(null);
      toast.success("Customer deleted");
      await load();
    } catch {
      toast.error("Failed to delete customer");
    }
  };

  const openNewContact = (customerId: string) => {
    setError("");
    setContactForm({ ...emptyContact, customerId });
    setContactModal(true);
  };

  const openEditContact = (ct: Contact) => {
    setError("");
    setContactForm({
      id: ct.id,
      customerId: ct.customerId,
      firstName: ct.firstName,
      lastName: ct.lastName,
      email: ct.email,
      phone: ct.phone ?? "",
      title: ct.title ?? "",
      isPrimary: ct.isPrimary,
      active: ct.active,
      gdprConsent: ct.gdprConsent,
    });
    setContactModal(true);
  };

  const saveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const method = contactForm.id ? "PATCH" : "POST";
      const res = await fetch("/api/customers", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "contact", ...contactForm }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || "Failed to save contact";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(contactForm.id ? "Contact updated" : "Contact added");
      setContactModal(false);
      await load();
    } catch {
      setError("Failed to save contact");
      toast.error("Failed to save contact");
    } finally {
      setSaving(false);
    }
  };

  const deleteContact = async (id: string) => {
    if (!confirm("Delete this contact?")) return;
    try {
      const res = await fetch(`/api/customers?entity=contact&id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast.error("Failed to delete contact");
        return;
      }
      toast.success("Contact deleted");
      await load();
    } catch {
      toast.error("Failed to delete contact");
    }
  };

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "group", name: newGroupName, description: newGroupDesc }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || "Failed to create group";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Customer group created");
      setNewGroupName("");
      setNewGroupDesc("");
      await load();
    } catch {
      setError("Failed to create group");
      toast.error("Failed to create group");
    }
  };

  const exportCsv = () => {
    downloadCsv(
      "customers-export.csv",
      ["Company", "Group", "Primary Contact", "Email", "Phone", "GST/VAT", "City", "Active"],
      customers.map((c) => {
        const primary = c.contacts.find((ct) => ct.isPrimary) ?? c.contacts[0];
        return [
          c.company,
          c.group?.name ?? "",
          primary ? `${primary.firstName} ${primary.lastName}` : "",
          primary?.email ?? "",
          c.phone ?? "",
          c.vatNumber ?? "",
          c.billingCity ?? "",
          c.active ? "Yes" : "No",
        ];
      })
    );
  };

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    if (p.get("new") === "1") openNewCustomer();
    const qVal = p.get("q") || p.get("open");
    if (qVal !== null) setSearch(qVal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageSize = 25;
  const pagedCustomers = customers.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="min-h-screen bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Customers"
        subtitle={`${customers.length} customer${customers.length === 1 ? "" : "s"} · Manage accounts, contacts, and GDPR consent`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setGroupModal(true)}>
              <FolderPlus className="h-3.5 w-3.5" />
              Groups
            </Button>
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={openNewCustomer}>
              <Plus className="h-3.5 w-3.5" />
              New Customer
            </Button>
          </>
        }
      />

      <main className="px-6 py-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-[#A3A3A3] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, contact, email…"
              className="pl-8"
            />
          </div>
          <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="w-44">
            <option value="all">All Groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <Card>
            <TableSkeleton rows={8} cols={7} />
          </Card>
        ) : customers.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Building2 className="h-5 w-5" />}
              title="No customers found"
              description="Add your first customer account or convert a qualified lead."
              action={
                <Button variant="primary" size="sm" onClick={openNewCustomer}>
                  <Plus className="h-3.5 w-3.5" />
                  New Customer
                </Button>
              }
            />
          </Card>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E8E8EC] bg-[#F7F7F8] text-[11px] font-medium uppercase tracking-wide text-[#6E6E77]">
                <tr>
                  <th className="py-2.5 px-3 w-8" />
                  <th className="py-2.5 px-3">Company</th>
                  <th className="py-2.5 px-3">Primary Contact</th>
                  <th className="py-2.5 px-3">Group</th>
                  <th className="py-2.5 px-3">Contacts</th>
                  <th className="py-2.5 px-3">Activity</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E8EC]">
                {pagedCustomers.map((c) => {
                  const primary = c.contacts.find((ct) => ct.isPrimary) ?? c.contacts[0];
                  const isOpen = expandedId === c.id;
                  return (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-[#F7F7F8]">
                        <td className="py-2.5 px-3">
                          <button
                            onClick={() => setExpandedId(isOpen ? null : c.id)}
                            aria-label={isOpen ? "Collapse customer details" : "Expand customer details"}
                            className="p-0.5 text-[#6E6E77] hover:text-[#171717]"
                          >
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 max-w-[240px]">
                          <p className="font-medium text-[#171717] truncate" title={c.company}>{c.company}</p>
                          <p
                            className="text-xs text-[#6E6E77] truncate"
                            title={[c.billingCity, c.vatNumber].filter(Boolean).join(" · ") || undefined}
                          >
                            {[c.billingCity, c.vatNumber].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-xs max-w-[240px]">
                          {primary ? (
                            <div>
                              <p className="text-[#171717] font-medium truncate" title={`${primary.firstName} ${primary.lastName}`}>
                                {primary.firstName} {primary.lastName}
                              </p>
                              <p className="text-[#6E6E77] truncate" title={primary.email}>{primary.email}</p>
                            </div>
                          ) : (
                            <span className="text-[#A3A3A3]">No contacts</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {c.group ? (
                            <Badge tone="neutral">{c.group.name}</Badge>
                          ) : (
                            <span className="text-[#A3A3A3]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs tabular-nums text-[#525252]">
                          {c.contacts.length}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] tabular-nums text-[#6E6E77]">
                          {c._count.invoices} inv · {c._count.projects} proj · {c._count.tickets} tkt
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge tone={c.active ? "green" : "neutral"}>
                            {c.active ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              title="Add Contact"
                              aria-label="Add Contact"
                              onClick={() => openNewContact(c.id)}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              title="Edit Customer"
                              aria-label="Edit Customer"
                              onClick={() => openEditCustomer(c)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              title="Delete Customer"
                              aria-label="Delete Customer"
                              onClick={() => deleteCustomer(c.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                            </Button>
                          </div>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-[#FAFAFA]">
                          <td colSpan={8} className="px-6 py-4 space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div className="rounded-md border border-[#E8E8EC] bg-white p-3">
                                <p className="font-semibold text-[#171717] mb-1">Billing Address</p>
                                <p className="text-[#525252]">
                                  {[c.billingStreet, c.billingCity, c.billingState, c.billingZip, c.billingCountry]
                                    .filter(Boolean)
                                    .join(", ") || "—"}
                                </p>
                              </div>
                              <div className="rounded-md border border-[#E8E8EC] bg-white p-3">
                                <p className="font-semibold text-[#171717] mb-1">Shipping Address</p>
                                <p className="text-[#525252]">
                                  {[c.shippingStreet, c.shippingCity, c.shippingState, c.shippingZip, c.shippingCountry]
                                    .filter(Boolean)
                                    .join(", ") || "—"}
                                </p>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <p className="text-xs font-semibold text-[#171717]">
                                  Contacts ({c.contacts.length})
                                </p>
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => openNewContact(c.id)}
                                >
                                  <UserPlus className="h-3 w-3" />
                                  Add Contact
                                </Button>
                              </div>
                              {c.contacts.length === 0 ? (
                                <p className="text-xs text-[#A3A3A3]">No contacts added yet.</p>
                              ) : (
                                <div className="rounded-md border border-[#E8E8EC] bg-white divide-y divide-[#F0F0F0]">
                                  {c.contacts.map((ct) => (
                                    <div
                                      key={ct.id}
                                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                                    >
                                      <div>
                                        <span className="font-medium text-[#171717]">
                                          {ct.firstName} {ct.lastName}
                                        </span>
                                        {ct.isPrimary && (
                                          <Badge tone="blue" className="ml-1.5">
                                            Primary
                                          </Badge>
                                        )}
                                        {ct.gdprConsent && (
                                          <Badge tone="green" className="ml-1.5">
                                            <ShieldCheck className="h-3 w-3 mr-0.5" />
                                            GDPR {formatDate(ct.gdprDate)}
                                          </Badge>
                                        )}
                                        <p className="text-[#6E6E77]">
                                          {[ct.title, ct.email, ct.phone].filter(Boolean).join(" · ")}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <Button
                                          variant="ghost"
                                          size="xs"
                                          aria-label="Edit contact"
                                          onClick={() => openEditContact(ct)}
                                        >
                                          <Edit3 className="h-3 w-3" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="xs"
                                          aria-label="Delete contact"
                                          onClick={() => deleteContact(ct.id)}
                                        >
                                          <Trash2 className="h-3 w-3 text-[#DC2626]" />
                                        </Button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
            <Pagination page={page} pageSize={pageSize} total={customers.length} onChange={setPage} />
          </Card>
        )}
      </main>

      {/* Customer Modal */}
      <Modal
        open={customerModal}
        onClose={() => setCustomerModal(false)}
        title={custForm.id ? "Edit Customer" : "New Customer"}
        size="xl"
      >
        <form onSubmit={saveCustomer} className="space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Company Name" required className="sm:col-span-2">
              <Input
                required
                value={custForm.company}
                onChange={(e) => setCustForm({ ...custForm, company: e.target.value })}
              />
            </Field>
            <Field label="Customer Group">
              <Select
                value={custForm.groupId}
                onChange={(e) => setCustForm({ ...custForm, groupId: e.target.value })}
              >
                <option value="">None</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="GST / VAT Number">
              <Input
                value={custForm.vatNumber}
                onChange={(e) => setCustForm({ ...custForm, vatNumber: e.target.value })}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
              />
            </Field>
            <Field label="Website">
              <Input
                value={custForm.website}
                onChange={(e) => setCustForm({ ...custForm, website: e.target.value })}
              />
            </Field>
            <Field label="Currency">
              <Select
                value={custForm.currency}
                onChange={(e) => setCustForm({ ...custForm, currency: e.target.value })}
              >
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </Select>
            </Field>
            <Field label="Tags">
              <Input
                value={custForm.tags}
                onChange={(e) => setCustForm({ ...custForm, tags: e.target.value })}
              />
            </Field>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-[#525252] cursor-pointer">
                <input
                  type="checkbox"
                  checked={custForm.active}
                  onChange={(e) => setCustForm({ ...custForm, active: e.target.checked })}
                />
                Active customer
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E8E8EC]">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#171717]">Billing Address</p>
              <Input
                placeholder="Street"
                value={custForm.billingStreet}
                onChange={(e) => setCustForm({ ...custForm, billingStreet: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="City"
                  value={custForm.billingCity}
                  onChange={(e) => setCustForm({ ...custForm, billingCity: e.target.value })}
                />
                <Input
                  placeholder="State"
                  value={custForm.billingState}
                  onChange={(e) => setCustForm({ ...custForm, billingState: e.target.value })}
                />
                <Input
                  placeholder="ZIP / PIN"
                  value={custForm.billingZip}
                  onChange={(e) => setCustForm({ ...custForm, billingZip: e.target.value })}
                />
                <Input
                  placeholder="Country"
                  value={custForm.billingCountry}
                  onChange={(e) => setCustForm({ ...custForm, billingCountry: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#171717]">Shipping Address</p>
                <Button type="button" variant="ghost" size="xs" onClick={copyBillingToShipping}>
                  <Copy className="h-3 w-3" />
                  Copy billing to shipping
                </Button>
              </div>
              <Input
                placeholder="Street"
                value={custForm.shippingStreet}
                onChange={(e) => setCustForm({ ...custForm, shippingStreet: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="City"
                  value={custForm.shippingCity}
                  onChange={(e) => setCustForm({ ...custForm, shippingCity: e.target.value })}
                />
                <Input
                  placeholder="State"
                  value={custForm.shippingState}
                  onChange={(e) => setCustForm({ ...custForm, shippingState: e.target.value })}
                />
                <Input
                  placeholder="ZIP / PIN"
                  value={custForm.shippingZip}
                  onChange={(e) => setCustForm({ ...custForm, shippingZip: e.target.value })}
                />
                <Input
                  placeholder="Country"
                  value={custForm.shippingCountry}
                  onChange={(e) => setCustForm({ ...custForm, shippingCountry: e.target.value })}
                />
              </div>
            </div>
          </div>

          {!custForm.id && (
            <div className="pt-2 border-t border-[#E8E8EC] space-y-2.5">
              <p className="text-xs font-semibold text-[#171717]">Primary Contact (optional)</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  placeholder="First Name"
                  value={custForm.contactFirstName}
                  onChange={(e) => setCustForm({ ...custForm, contactFirstName: e.target.value })}
                />
                <Input
                  placeholder="Last Name"
                  value={custForm.contactLastName}
                  onChange={(e) => setCustForm({ ...custForm, contactLastName: e.target.value })}
                />
                <Input
                  type="email"
                  placeholder="Email"
                  value={custForm.contactEmail}
                  onChange={(e) => setCustForm({ ...custForm, contactEmail: e.target.value })}
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#525252] cursor-pointer">
                <input
                  type="checkbox"
                  checked={custForm.contactGdprConsent}
                  onChange={(e) =>
                    setCustForm({ ...custForm, contactGdprConsent: e.target.checked })
                  }
                />
                GDPR consent recorded for primary contact
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" variant="secondary" onClick={() => setCustomerModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {custForm.id ? "Save Changes" : "Create Customer"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Contact Modal */}
      <Modal
        open={contactModal}
        onClose={() => setContactModal(false)}
        title={contactForm.id ? "Edit Contact" : "Add Contact"}
        size="md"
      >
        <form onSubmit={saveContact} className="space-y-3">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="First Name" required>
              <Input
                required
                value={contactForm.firstName}
                onChange={(e) => setContactForm({ ...contactForm, firstName: e.target.value })}
              />
            </Field>
            <Field label="Last Name">
              <Input
                value={contactForm.lastName}
                onChange={(e) => setContactForm({ ...contactForm, lastName: e.target.value })}
              />
            </Field>
            <Field label="Email (unique)" required>
              <Input
                type="email"
                required
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Job Title">
            <Input
              value={contactForm.title}
              onChange={(e) => setContactForm({ ...contactForm, title: e.target.value })}
            />
          </Field>
          <div className="flex flex-wrap gap-4 text-xs text-[#525252]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={contactForm.isPrimary}
                onChange={(e) => setContactForm({ ...contactForm, isPrimary: e.target.checked })}
              />
              Primary contact
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={contactForm.gdprConsent}
                onChange={(e) => setContactForm({ ...contactForm, gdprConsent: e.target.checked })}
              />
              GDPR consent obtained
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E8EC]">
            <Button type="button" variant="secondary" onClick={() => setContactModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {contactForm.id ? "Save Contact" : "Add Contact"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer Groups Modal */}
      <Modal
        open={groupModal}
        onClose={() => setGroupModal(false)}
        title="Customer Groups"
        size="md"
      >
        <div className="space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          <form onSubmit={createGroup} className="space-y-2">
            <div className="flex gap-2">
              <Input
                required
                placeholder="Group name (e.g. Enterprise)"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
              />
              <Button type="submit" variant="primary" size="sm">
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
            <Input
              placeholder="Description (optional)"
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
            />
          </form>
          <div className="divide-y divide-[#E8E8EC] rounded-lg border border-[#E8E8EC]">
            {groups.length === 0 ? (
              <p className="p-4 text-center text-xs text-[#A3A3A3]">No customer groups yet.</p>
            ) : (
              groups.map((g) => (
                <div key={g.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <div>
                    <p className="font-medium text-[#171717]">{g.name}</p>
                    <p className="text-[#6E6E77]">
                      {g.description || "—"} · {g._count?.customers ?? 0} customers
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    aria-label="Delete group"
                    onClick={async () => {
                      try {
                        const res = await fetch(`/api/customers?entity=group&id=${encodeURIComponent(g.id)}`, {
                          method: "DELETE",
                        });
                        if (!res.ok) {
                          toast.error("Failed to delete group");
                          return;
                        }
                        toast.success("Customer group deleted");
                        await load();
                      } catch {
                        toast.error("Failed to delete group");
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

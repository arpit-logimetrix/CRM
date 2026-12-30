"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  Plus,
  Search,
  Download,
  Trash2,
  Pencil,
  CreditCard,
  Printer,
  LayoutList,
  Kanban,
  FileText,
  Receipt,
  Package,
  BadgeIndianRupee,
  FileMinus2,
  FileCheck2,
  X,
} from "lucide-react";
import {
  Button,
  Input,
  Textarea,
  Select,
  Field,
  Card,
  Badge,
  statusTone,
  Modal,
  EmptyState,
  PageHeader,
  Tabs,
} from "@/components/ui";
import { formatCurrency, formatDate, downloadCsv, cn } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton, CardGridSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";

type TabKey = "proposals" | "estimates" | "invoices" | "payments" | "credit_notes" | "items";

interface LineItem {
  description: string;
  qty: number;
  rate: number;
  taxRate: number;
}

interface LookupCustomer {
  id: string;
  company: string;
  currency?: string;
}

interface LookupTax {
  id: string;
  name: string;
  rate: number;
  isDefault?: boolean;
}

interface LookupPaymentMode {
  id: string;
  name: string;
}

interface CatalogItem {
  id: string;
  name: string;
  description?: string | null;
  rate: number;
  unit?: string | null;
  taxRate: number;
  taxName?: string | null;
  groupName?: string | null;
}

interface ProposalRecord {
  id: string;
  number: string;
  subject: string;
  customerId?: string | null;
  customer?: LookupCustomer | null;
  toName?: string | null;
  toEmail?: string | null;
  status: string;
  currency: string;
  subtotal: number;
  taxTotal: number;
  discount: number;
  total: number;
  content?: string | null;
  itemsJson: string;
  validUntil?: string | null;
  isTemplate: boolean;
  createdAt: string;
}

interface EstimateRecord {
  id: string;
  number: string;
  prefix: string;
  customerId?: string | null;
  customer?: LookupCustomer | null;
  status: string;
  currency: string;
  issueDate: string;
  expiryDate?: string | null;
  subtotal: number;
  taxTotal: number;
  discount: number;
  total: number;
  itemsJson: string;
  notes?: string | null;
  terms?: string | null;
}

interface InvoicePayment {
  id: string;
  amount: number;
  paymentMode: string;
  reference?: string | null;
  note?: string | null;
  paidAt: string;
}

interface InvoiceRecord {
  id: string;
  number: string;
  prefix: string;
  customerId?: string | null;
  customer?: (LookupCustomer & {
    billingStreet?: string | null;
    billingCity?: string | null;
    billingState?: string | null;
    billingZip?: string | null;
    billingCountry?: string | null;
    vatNumber?: string | null;
    phone?: string | null;
  }) | null;
  status: string;
  currency: string;
  issueDate: string;
  dueDate?: string | null;
  subtotal: number;
  taxTotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  balanceDue?: number;
  itemsJson: string;
  notes?: string | null;
  terms?: string | null;
  payments?: InvoicePayment[];
}

interface PaymentRecord {
  id: string;
  invoiceId: string;
  amount: number;
  paymentMode: string;
  reference?: string | null;
  note?: string | null;
  paidAt: string;
  invoice: {
    id: string;
    number: string;
    total: number;
    amountPaid: number;
    currency: string;
    status: string;
    customer?: LookupCustomer | null;
  };
}

interface CreditNoteRecord {
  id: string;
  number: string;
  customerId?: string | null;
  customer?: LookupCustomer | null;
  invoiceId?: string | null;
  invoice?: { id: string; number: string; total: number; amountPaid: number; status: string } | null;
  status: string;
  currency: string;
  total: number;
  remainingCredit: number;
  itemsJson: string;
  reason?: string | null;
  issueDate: string;
}

interface Lookups {
  customers: LookupCustomer[];
  taxRates: LookupTax[];
  paymentModes: LookupPaymentMode[];
  items: CatalogItem[];
  invoices: {
    id: string;
    number: string;
    customerId?: string | null;
    total: number;
    amountPaid: number;
    status: string;
    currency: string;
  }[];
}

const PROPOSAL_STATUSES = ["Draft", "Sent", "Open", "Revised", "Declined", "Accepted"];
const ESTIMATE_STATUSES = ["Draft", "Not Sent", "Sent", "Expired", "Declined", "Accepted"];
const INVOICE_STATUSES = ["Draft", "Not Sent", "Unpaid", "Partially Paid", "Overdue", "Paid"];
const CREDIT_NOTE_STATUSES = ["Open", "Closed", "Void"];
const PAGE_SIZE = 25;

function parseItems(jsonStr?: string): LineItem[] {
  if (!jsonStr) return [{ description: "", qty: 1, rate: 0, taxRate: 18 }];
  try {
    const arr = JSON.parse(jsonStr);
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.map((x) => ({
        description: String(x?.description ?? ""),
        qty: Number(x?.qty) || 1,
        rate: Number(x?.rate) || 0,
        taxRate: Number(x?.taxRate) || 0,
      }));
    }
  } catch {
    // ignore
  }
  return [{ description: "", qty: 1, rate: 0, taxRate: 18 }];
}

function calcTotals(items: LineItem[], discount: number) {
  let subtotal = 0;
  let taxTotal = 0;
  for (const it of items) {
    const lineSub = (Number(it.qty) || 0) * (Number(it.rate) || 0);
    const lineTax = lineSub * ((Number(it.taxRate) || 0) / 100);
    subtotal += lineSub;
    taxTotal += lineTax;
  }
  const disc = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal + taxTotal - disc);
  return { subtotal, taxTotal, discount: disc, total };
}

function LineItemsBuilder({
  items,
  onChange,
  catalogItems,
  taxRates,
  discount,
  onDiscountChange,
  currency,
}: {
  items: LineItem[];
  onChange: (next: LineItem[]) => void;
  catalogItems: CatalogItem[];
  taxRates: LookupTax[];
  discount: number;
  onDiscountChange: (d: number) => void;
  currency: string;
}) {
  const totals = useMemo(() => calcTotals(items, discount), [items, discount]);

  const updateRow = (idx: number, patch: Partial<LineItem>) => {
    const next = items.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    onChange(next);
  };

  const addFromCatalog = (itemId: string) => {
    const found = catalogItems.find((c) => c.id === itemId);
    if (!found) return;
    onChange([
      ...items.filter((r) => r.description.trim() !== "" || r.rate > 0),
      {
        description: found.name,
        qty: 1,
        rate: found.rate,
        taxRate: found.taxRate,
      },
    ]);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#525252]">Line Items</span>
        <div className="flex items-center gap-2">
          {catalogItems.length > 0 && (
            <Select
              className="h-7 w-48 text-xs"
              value=""
              onChange={(e) => {
                if (e.target.value) addFromCatalog(e.target.value);
              }}
            >
              <option value="">+ Add from catalog...</option>
              {catalogItems.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatCurrency(c.rate, currency)})
                </option>
              ))}
            </Select>
          )}
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => onChange([...items, { description: "", qty: 1, rate: 0, taxRate: taxRates[0]?.rate ?? 18 }])}
          >
            <Plus className="h-3 w-3" /> Add Row
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-[#E8E8EC] overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-[#FAFAFA] border-b border-[#E8E8EC] text-[#6E6E77]">
            <tr>
              <th className="px-2.5 py-2 text-left font-medium">Description</th>
              <th className="px-2 py-2 text-right font-medium w-20">Qty</th>
              <th className="px-2 py-2 text-right font-medium w-28">Rate</th>
              <th className="px-2 py-2 text-right font-medium w-24">Tax %</th>
              <th className="px-2.5 py-2 text-right font-medium w-28">Amount</th>
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E8EC]">
            {items.map((row, idx) => {
              const lineAmount = (Number(row.qty) || 0) * (Number(row.rate) || 0) * (1 + (Number(row.taxRate) || 0) / 100);
              return (
                <tr key={idx}>
                  <td className="p-1.5">
                    <Input
                      className="h-7 text-xs"
                      placeholder="Item or service description"
                      value={row.description}
                      onChange={(e) => updateRow(idx, { description: e.target.value })}
                    />
                  </td>
                  <td className="p-1.5">
                    <Input
                      className="h-7 text-xs text-right tabular-nums"
                      type="number"
                      min="0"
                      step="any"
                      value={row.qty}
                      onChange={(e) => updateRow(idx, { qty: Number(e.target.value) })}
                    />
                  </td>
                  <td className="p-1.5">
                    <Input
                      className="h-7 text-xs text-right tabular-nums"
                      type="number"
                      min="0"
                      step="any"
                      value={row.rate}
                      onChange={(e) => updateRow(idx, { rate: Number(e.target.value) })}
                    />
                  </td>
                  <td className="p-1.5">
                    <Input
                      className="h-7 text-xs text-right tabular-nums"
                      type="number"
                      min="0"
                      step="any"
                      value={row.taxRate}
                      onChange={(e) => updateRow(idx, { taxRate: Number(e.target.value) })}
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-medium text-[#171717] tabular-nums">
                    {formatCurrency(lineAmount, currency)}
                  </td>
                  <td className="p-1.5 text-center">
                    {items.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remove line item"
                        onClick={() => onChange(items.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-[#A3A3A3] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end">
        <div className="w-64 space-y-1.5 rounded-lg border border-[#E8E8EC] bg-[#FAFAFA] p-3 text-xs">
          <div className="flex justify-between text-[#6E6E77]">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium text-[#171717]">{formatCurrency(totals.subtotal, currency)}</span>
          </div>
          <div className="flex justify-between text-[#6E6E77]">
            <span>Tax Total</span>
            <span className="tabular-nums font-medium text-[#171717]">{formatCurrency(totals.taxTotal, currency)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[#6E6E77]">
            <span>Discount</span>
            <Input
              type="number"
              min="0"
              step="any"
              className="h-6 w-24 text-right text-xs tabular-nums"
              value={discount}
              onChange={(e) => onDiscountChange(Number(e.target.value) || 0)}
            />
          </div>
          <div className="flex justify-between border-t border-[#E8E8EC] pt-1.5 text-[13px] font-semibold text-[#171717]">
            <span>Total</span>
            <span className="tabular-nums">{formatCurrency(totals.total, currency)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SalesPage() {
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>("invoices");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [showTemplates, setShowTemplates] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pendingNew, setPendingNew] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [records, setRecords] = useState<unknown[]>([]);
  const [lookups, setLookups] = useState<Lookups>({
    customers: [],
    taxRates: [],
    paymentModes: [],
    items: [],
    invoices: [],
  });

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Payment modal
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<InvoiceRecord | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    paymentMode: "Bank Transfer",
    reference: "",
    note: "",
    paidAt: new Date().toISOString().slice(0, 10),
  });

  // Apply credit modal
  const [applyCreditNote, setApplyCreditNote] = useState<CreditNoteRecord | null>(null);
  const [applyCreditForm, setApplyCreditForm] = useState({ invoiceId: "", amount: "" });

  // Printable invoice modal
  const [printInvoice, setPrintInvoice] = useState<InvoiceRecord | null>(null);

  // Generic form states
  const [docForm, setDocForm] = useState({
    number: "",
    subject: "",
    customerId: "",
    toName: "",
    toEmail: "",
    status: "Draft",
    currency: "INR",
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    validUntil: "",
    expiryDate: "",
    discount: 0,
    content: "",
    notes: "",
    terms: "",
    isTemplate: false,
    invoiceId: "",
    reason: "",
    total: "",
    applyToInvoice: false,
  });
  const [lineItems, setLineItems] = useState<LineItem[]>([{ description: "", qty: 1, rate: 0, taxRate: 18 }]);
  const [itemForm, setItemForm] = useState({
    name: "",
    description: "",
    rate: "",
    unit: "unit",
    taxRate: "18",
    taxName: "GST 18%",
    groupName: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ type: tab });
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (tab === "proposals") {
        params.set("isTemplate", showTemplates ? "true" : "false");
      }
      const res = await fetch(`/api/sales?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load sales records.");
      setRecords(json.data || []);
      if (json.lookups) setLookups(json.lookups);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, [tab, search, statusFilter, showTemplates]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setPage(1);
  }, [tab, search, statusFilter, showTemplates]);

  const pagedRecords = useMemo(
    () => records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [records, page]
  );

  const switchTab = (next: string) => {
    setTab(next as TabKey);
    setStatusFilter("");
    setViewMode("list");
  };

  const openCreate = () => {
    setEditingId(null);
    setFormError(null);
    const today = new Date().toISOString().slice(0, 10);
    setDocForm({
      number: "",
      subject: "",
      customerId: lookups.customers[0]?.id || "",
      toName: "",
      toEmail: "",
      status: tab === "invoices" ? "Unpaid" : tab === "credit_notes" ? "Open" : "Draft",
      currency: "INR",
      issueDate: today,
      dueDate: "",
      validUntil: "",
      expiryDate: "",
      discount: 0,
      content: "",
      notes: "",
      terms: "",
      isTemplate: tab === "proposals" && showTemplates,
      invoiceId: "",
      reason: "",
      total: "",
      applyToInvoice: false,
    });
    setLineItems([{ description: "", qty: 1, rate: 0, taxRate: lookups.taxRates[0]?.rate ?? 18 }]);
    setItemForm({
      name: "",
      description: "",
      rate: "",
      unit: "unit",
      taxRate: "18",
      taxName: "GST 18%",
      groupName: "",
    });
    setEditorOpen(true);
  };

  const openEditProposal = (r: ProposalRecord) => {
    setEditingId(r.id);
    setFormError(null);
    setDocForm({
      ...docForm,
      number: r.number,
      subject: r.subject,
      customerId: r.customerId || "",
      toName: r.toName || "",
      toEmail: r.toEmail || "",
      status: r.status,
      currency: r.currency || "INR",
      validUntil: r.validUntil ? formatDate(r.validUntil) : "",
      discount: r.discount || 0,
      content: r.content || "",
      isTemplate: r.isTemplate,
    });
    setLineItems(parseItems(r.itemsJson));
    setEditorOpen(true);
  };

  const openEditEstimate = (r: EstimateRecord) => {
    setEditingId(r.id);
    setFormError(null);
    setDocForm({
      ...docForm,
      number: r.number,
      customerId: r.customerId || "",
      status: r.status,
      currency: r.currency || "INR",
      issueDate: formatDate(r.issueDate),
      expiryDate: r.expiryDate ? formatDate(r.expiryDate) : "",
      discount: r.discount || 0,
      notes: r.notes || "",
      terms: r.terms || "",
    });
    setLineItems(parseItems(r.itemsJson));
    setEditorOpen(true);
  };

  const openEditInvoice = (r: InvoiceRecord) => {
    setEditingId(r.id);
    setFormError(null);
    setDocForm({
      ...docForm,
      number: r.number,
      customerId: r.customerId || "",
      status: r.status,
      currency: r.currency || "INR",
      issueDate: formatDate(r.issueDate),
      dueDate: r.dueDate ? formatDate(r.dueDate) : "",
      discount: r.discount || 0,
      notes: r.notes || "",
      terms: r.terms || "",
    });
    setLineItems(parseItems(r.itemsJson));
    setEditorOpen(true);
  };

  const openEditItem = (r: CatalogItem) => {
    setEditingId(r.id);
    setFormError(null);
    setItemForm({
      name: r.name,
      description: r.description || "",
      rate: String(r.rate),
      unit: r.unit || "unit",
      taxRate: String(r.taxRate),
      taxName: r.taxName || `GST ${r.taxRate}%`,
      groupName: r.groupName || "",
    });
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const singularType =
        tab === "proposals"
          ? "proposal"
          : tab === "estimates"
          ? "estimate"
          : tab === "invoices"
          ? "invoice"
          : tab === "credit_notes"
          ? "credit_note"
          : "item";

      let payload: Record<string, unknown> = { type: singularType };
      if (editingId) payload.id = editingId;

      if (tab === "items") {
        payload = {
          ...payload,
          name: itemForm.name,
          description: itemForm.description,
          rate: Number(itemForm.rate) || 0,
          unit: itemForm.unit,
          taxRate: Number(itemForm.taxRate) || 0,
          taxName: itemForm.taxName,
          groupName: itemForm.groupName,
        };
      } else if (tab === "proposals") {
        payload = {
          ...payload,
          number: docForm.number,
          subject: docForm.subject,
          customerId: docForm.customerId || null,
          toName: docForm.toName,
          toEmail: docForm.toEmail,
          status: docForm.status,
          currency: docForm.currency,
          validUntil: docForm.validUntil || null,
          discount: docForm.discount,
          content: docForm.content,
          isTemplate: docForm.isTemplate,
          itemsJson: lineItems,
        };
      } else if (tab === "estimates") {
        payload = {
          ...payload,
          number: docForm.number,
          customerId: docForm.customerId || null,
          status: docForm.status,
          currency: docForm.currency,
          issueDate: docForm.issueDate || null,
          expiryDate: docForm.expiryDate || null,
          discount: docForm.discount,
          notes: docForm.notes,
          terms: docForm.terms,
          itemsJson: lineItems,
        };
      } else if (tab === "invoices") {
        payload = {
          ...payload,
          number: docForm.number,
          customerId: docForm.customerId || null,
          status: docForm.status,
          currency: docForm.currency,
          issueDate: docForm.issueDate || null,
          dueDate: docForm.dueDate || null,
          discount: docForm.discount,
          notes: docForm.notes,
          terms: docForm.terms,
          itemsJson: lineItems,
        };
      } else if (tab === "credit_notes") {
        payload = {
          ...payload,
          number: docForm.number,
          customerId: docForm.customerId || null,
          invoiceId: docForm.invoiceId || null,
          status: docForm.status,
          currency: docForm.currency,
          issueDate: docForm.issueDate || null,
          reason: docForm.reason,
          total: Number(docForm.total) || 0,
          applyToInvoice: docForm.applyToInvoice,
        };
      }

      const res = await fetch("/api/sales", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save record.");
      toast.success(
        `${
          tab === "proposals"
            ? "Proposal"
            : tab === "estimates"
            ? "Estimate"
            : tab === "invoices"
            ? "Invoice"
            : tab === "credit_notes"
            ? "Credit note"
            : "Item"
        } ${editingId ? "updated" : "created"}`
      );
      setEditorOpen(false);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Save failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (type: string, id: string, label: string) => {
    if (!confirm(`Delete ${label}? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/sales?type=${type}&id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || "Delete failed.");
      }
      toast.success(`Deleted ${label}`);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Delete failed.";
      setError(msg);
      toast.error(msg);
    }
  };

  const handleQuickStatus = async (type: string, id: string, status: string) => {
    try {
      const res = await fetch("/api/sales", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, id, status }),
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || "Failed to update status.");
      }
      toast.success(`Status updated to ${status}`);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Update failed.";
      setError(msg);
      toast.error(msg);
    }
  };

  const openRecordPayment = (inv: InvoiceRecord) => {
    const due = Math.max(0, inv.total - inv.amountPaid);
    setPaymentModalInvoice(inv);
    setFormError(null);
    setPaymentForm({
      amount: String(Math.round(due * 100) / 100),
      paymentMode: lookups.paymentModes[0]?.name || "Bank Transfer",
      reference: "",
      note: "",
      paidAt: new Date().toISOString().slice(0, 10),
    });
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "payment",
          invoiceId: paymentModalInvoice.id,
          amount: Number(paymentForm.amount),
          paymentMode: paymentForm.paymentMode,
          reference: paymentForm.reference,
          note: paymentForm.note,
          paidAt: paymentForm.paidAt,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to record payment.");
      toast.success("Payment recorded");
      setPaymentModalInvoice(null);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Payment failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const openApplyCredit = (cnRec: CreditNoteRecord) => {
    setApplyCreditNote(cnRec);
    setFormError(null);
    setApplyCreditForm({
      invoiceId: cnRec.invoiceId || "",
      amount: String(cnRec.remainingCredit),
    });
  };

  const submitApplyCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyCreditNote) return;
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/sales", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "credit_note",
          id: applyCreditNote.id,
          action: "apply",
          invoiceId: applyCreditForm.invoiceId,
          amount: Number(applyCreditForm.amount),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to apply credit note.");
      toast.success("Credit note applied");
      setApplyCreditNote(null);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Apply credit failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (tab === "proposals") {
      const rows = records as ProposalRecord[];
      downloadCsv(
        "proposals.csv",
        ["Number", "Subject", "Customer", "Status", "Subtotal", "Tax", "Discount", "Total", "Valid Until"],
        rows.map((r) => [r.number, r.subject, r.customer?.company || r.toName || "", r.status, r.subtotal, r.taxTotal, r.discount, r.total, formatDate(r.validUntil)])
      );
    } else if (tab === "estimates") {
      const rows = records as EstimateRecord[];
      downloadCsv(
        "estimates.csv",
        ["Number", "Customer", "Status", "Issue Date", "Expiry Date", "Subtotal", "Tax", "Discount", "Total"],
        rows.map((r) => [r.number, r.customer?.company || "", r.status, formatDate(r.issueDate), formatDate(r.expiryDate), r.subtotal, r.taxTotal, r.discount, r.total])
      );
    } else if (tab === "invoices") {
      const rows = records as InvoiceRecord[];
      downloadCsv(
        "invoices.csv",
        ["Number", "Customer", "Status", "Issue Date", "Due Date", "Total", "Paid", "Balance Due"],
        rows.map((r) => [r.number, r.customer?.company || "", r.status, formatDate(r.issueDate), formatDate(r.dueDate), r.total, r.amountPaid, Math.max(0, r.total - r.amountPaid)])
      );
    } else if (tab === "payments") {
      const rows = records as PaymentRecord[];
      downloadCsv(
        "payments.csv",
        ["Invoice", "Customer", "Amount", "Mode", "Reference", "Date"],
        rows.map((r) => [r.invoice?.number || "", r.invoice?.customer?.company || "", r.amount, r.paymentMode, r.reference || "", formatDate(r.paidAt)])
      );
    } else if (tab === "credit_notes") {
      const rows = records as CreditNoteRecord[];
      downloadCsv(
        "credit-notes.csv",
        ["Number", "Customer", "Invoice", "Status", "Total", "Remaining Credit", "Issue Date"],
        rows.map((r) => [r.number, r.customer?.company || "", r.invoice?.number || "", r.status, r.total, r.remainingCredit, formatDate(r.issueDate)])
      );
    } else if (tab === "items") {
      const rows = records as CatalogItem[];
      downloadCsv(
        "items-catalog.csv",
        ["Name", "Description", "Rate", "Unit", "Tax Rate %", "Group"],
        rows.map((r) => [r.name, r.description || "", r.rate, r.unit || "", r.taxRate, r.groupName || ""])
      );
    }
  };

  const statusOptions =
    tab === "proposals"
      ? PROPOSAL_STATUSES
      : tab === "estimates"
      ? ESTIMATE_STATUSES
      : tab === "invoices"
      ? INVOICE_STATUSES
      : tab === "credit_notes"
      ? CREDIT_NOTE_STATUSES
      : [];

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    const raw = (p.get("tab") || "").replace("-", "_");
    if (["proposals", "estimates", "invoices", "payments", "credit_notes", "items"].includes(raw)) {
      setTab(raw as TabKey);
    }
    if (p.get("new") === "1") {
      setPendingNew(true);
    }
  }, []);

  useEffect(() => {
    if (pendingNew && !loading) {
      setPendingNew(false);
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNew, tab, loading]);

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Sales & Billing"
        subtitle="Manage proposals, estimates, invoices, payments, credit notes, and catalog items"
        actions={
          <>
            <Button variant="secondary" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {tab !== "payments" && (
              <Button variant="primary" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> New{" "}
                {tab === "proposals"
                  ? "Proposal"
                  : tab === "estimates"
                  ? "Estimate"
                  : tab === "invoices"
                  ? "Invoice"
                  : tab === "credit_notes"
                  ? "Credit Note"
                  : "Item"}
              </Button>
            )}
          </>
        }
      />

      <div className="px-6 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            tabs={[
              { key: "proposals", label: "Proposals" },
              { key: "estimates", label: "Estimates" },
              { key: "invoices", label: "Invoices" },
              { key: "payments", label: "Payments" },
              { key: "credit_notes", label: "Credit Notes" },
              { key: "items", label: "Items" },
            ]}
            active={tab}
            onChange={switchTab}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
              <Input
                className="pl-8"
                placeholder={`Search ${tab.replace("_", " ")}...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {statusOptions.length > 0 && (
              <Select
                className="w-36"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                {statusOptions.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            )}

            {tab === "proposals" && (
              <Button
                variant={showTemplates ? "primary" : "secondary"}
                onClick={() => setShowTemplates((v) => !v)}
              >
                {showTemplates ? "Showing Templates" : "Templates"}
              </Button>
            )}

            {(tab === "proposals" || tab === "estimates") && (
              <div className="inline-flex rounded-md border border-[#E8E8EC] bg-white p-0.5">
                <button
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "rounded px-2 py-1 text-xs",
                    viewMode === "list" ? "bg-[#F4F4F5] text-[#171717]" : "text-[#6E6E77]"
                  )}
                  title="List view"
                  aria-label="List view"
                >
                  <LayoutList className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewMode("kanban")}
                  className={cn(
                    "rounded px-2 py-1 text-xs",
                    viewMode === "kanban" ? "bg-[#F4F4F5] text-[#171717]" : "text-[#6E6E77]"
                  )}
                  title="Kanban view"
                  aria-label="Kanban view"
                >
                  <Kanban className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* PROPOSALS */}
        {tab === "proposals" && (
          viewMode === "kanban" ? (
            loading ? (
              <CardGridSkeleton count={4} />
            ) : (
            <div className="flex gap-3 overflow-x-auto pb-4">
              {PROPOSAL_STATUSES.map((col) => {
                const items = (records as ProposalRecord[]).filter((r) => r.status === col);
                return (
                  <div key={col} className="w-72 shrink-0 rounded-lg border border-[#E8E8EC] bg-[#F7F7F8] p-2.5 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-medium text-[#171717]">{col}</span>
                      <span className="text-[11px] text-[#6E6E77] tabular-nums">{items.length}</span>
                    </div>
                    <div className="space-y-2">
                      {items.map((r) => (
                        <Card
                          key={r.id}
                          onClick={() => openEditProposal(r)}
                          className="p-2.5 space-y-1.5 hover:border-[#A3A3A3] cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="text-[11px] font-mono text-[#6E6E77]">{r.number}</span>
                            <button
                              type="button"
                              aria-label="Edit proposal"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditProposal(r);
                              }}
                              className="text-[#6E6E77] hover:text-[#171717]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                          <p className="text-xs font-medium text-[#171717] line-clamp-2" title={r.subject}>{r.subject}</p>
                          <p className="text-[11px] text-[#6E6E77] truncate" title={r.customer?.company || r.toName || undefined}>{r.customer?.company || r.toName || "—"}</p>
                          <p className="text-xs font-semibold tabular-nums text-[#171717]">
                            {formatCurrency(r.total, r.currency)}
                          </p>
                          <div onClick={(e) => e.stopPropagation()}>
                            <Select
                              className="h-6 text-[11px]"
                              value={r.status}
                              onChange={(e) => handleQuickStatus("proposal", r.id, e.target.value)}
                            >
                              {PROPOSAL_STATUSES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </Select>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            )
          ) : (
            <Card className="overflow-x-auto">
              {loading ? (
                <TableSkeleton rows={6} cols={7} />
              ) : (records as ProposalRecord[]).length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-5 w-5" />}
                  title={showTemplates ? "No proposal templates yet" : "No proposals yet"}
                  description="Create reusable templates or send structured proposals to leads and customers."
                  action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New Proposal</Button>}
                />
              ) : (
                <>
                  <table className="w-full text-[13px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-medium">Number</th>
                        <th className="px-4 py-2.5 text-left font-medium">Subject</th>
                        <th className="px-4 py-2.5 text-left font-medium">Customer / To</th>
                        <th className="px-4 py-2.5 text-left font-medium">Status</th>
                        <th className="px-4 py-2.5 text-left font-medium">Valid Until</th>
                        <th className="px-4 py-2.5 text-right font-medium">Total</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E8EC]">
                      {(pagedRecords as ProposalRecord[]).map((r) => (
                        <tr key={r.id} className="hover:bg-[#FAFAFA]">
                          <td className="px-4 py-2.5 font-mono text-xs text-[#6E6E77]">{r.number}</td>
                          <td className="px-4 py-2.5 font-medium text-[#171717] max-w-[240px]">
                            <div className="flex items-center gap-2">
                              <span className="truncate" title={r.subject}>{r.subject}</span>
                              {r.isTemplate && <Badge tone="purple">Template</Badge>}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-[#6E6E77] max-w-[240px] truncate" title={r.customer?.company || r.toName || undefined}>{r.customer?.company || r.toName || "—"}</td>
                          <td className="px-4 py-2.5"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                          <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.validUntil)}</td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.total, r.currency)}</td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <Button variant="ghost" size="xs" onClick={() => openEditProposal(r)} title="Edit proposal" aria-label="Edit proposal"><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="xs" onClick={() => handleDelete("proposal", r.id, r.number)} title="Delete proposal" aria-label="Delete proposal"><Trash2 className="h-3.5 w-3.5 text-[#DC2626]" /></Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onChange={setPage} />
                </>
              )}
            </Card>
          )
        )}

        {/* ESTIMATES */}
        {tab === "estimates" && (
          viewMode === "kanban" ? (
            loading ? (
              <CardGridSkeleton count={4} />
            ) : (
            <div className="flex gap-3 overflow-x-auto pb-4">
              {ESTIMATE_STATUSES.map((col) => {
                const items = (records as EstimateRecord[]).filter((r) => r.status === col);
                return (
                  <div key={col} className="w-72 shrink-0 rounded-lg border border-[#E8E8EC] bg-[#F7F7F8] p-2.5 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-medium text-[#171717]">{col}</span>
                      <span className="text-[11px] text-[#6E6E77] tabular-nums">{items.length}</span>
                    </div>
                    <div className="space-y-2">
                      {items.map((r) => (
                        <Card key={r.id} className="p-2.5 space-y-1.5">
                          <div className="flex items-start justify-between">
                            <span className="text-[11px] font-mono text-[#6E6E77]">{r.number}</span>
                            <button type="button" aria-label="Edit estimate" onClick={() => openEditEstimate(r)} className="text-[#6E6E77] hover:text-[#171717]">
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                          <p className="text-xs text-[#6E6E77] truncate" title={r.customer?.company || undefined}>{r.customer?.company || "No customer"}</p>
                          <p className="text-xs font-semibold tabular-nums text-[#171717]">{formatCurrency(r.total, r.currency)}</p>
                          <Select
                            className="h-6 text-[11px]"
                            value={r.status}
                            onChange={(e) => handleQuickStatus("estimate", r.id, e.target.value)}
                          >
                            {ESTIMATE_STATUSES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </Select>
                        </Card>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            )
          ) : (
            <Card className="overflow-x-auto">
              {loading ? (
                <TableSkeleton rows={6} cols={7} />
              ) : (records as EstimateRecord[]).length === 0 ? (
                <EmptyState
                  icon={<FileCheck2 className="h-5 w-5" />}
                  title="No estimates yet"
                  description="Prepare itemized estimates with taxes and discounts."
                  action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New Estimate</Button>}
                />
              ) : (
                <>
                  <table className="w-full text-[13px]">
                    <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-medium">Number</th>
                        <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                        <th className="px-4 py-2.5 text-left font-medium">Issue Date</th>
                        <th className="px-4 py-2.5 text-left font-medium">Expiry</th>
                        <th className="px-4 py-2.5 text-left font-medium">Status</th>
                        <th className="px-4 py-2.5 text-right font-medium">Total</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E8EC]">
                      {(pagedRecords as EstimateRecord[]).map((r) => (
                        <tr key={r.id} className="hover:bg-[#FAFAFA]">
                          <td className="px-4 py-2.5 font-mono text-xs text-[#6E6E77]">{r.number}</td>
                          <td className="px-4 py-2.5 font-medium text-[#171717] max-w-[240px] truncate" title={r.customer?.company || undefined}>{r.customer?.company || "—"}</td>
                          <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.issueDate)}</td>
                          <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.expiryDate)}</td>
                          <td className="px-4 py-2.5"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.total, r.currency)}</td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <Button variant="ghost" size="xs" onClick={() => openEditEstimate(r)} title="Edit estimate" aria-label="Edit estimate"><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="xs" onClick={() => handleDelete("estimate", r.id, r.number)} title="Delete estimate" aria-label="Delete estimate"><Trash2 className="h-3.5 w-3.5 text-[#DC2626]" /></Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onChange={setPage} />
                </>
              )}
            </Card>
          )
        )}

        {/* INVOICES */}
        {tab === "invoices" && (
          <Card className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={6} cols={9} />
            ) : (records as InvoiceRecord[]).length === 0 ? (
              <EmptyState
                icon={<Receipt className="h-5 w-5" />}
                title="No invoices yet"
                description="Generate GST-ready invoices, record partial or full payments, and print clean sheets."
                action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New Invoice</Button>}
              />
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Number</th>
                      <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                      <th className="px-4 py-2.5 text-left font-medium">Issue Date</th>
                      <th className="px-4 py-2.5 text-left font-medium">Due Date</th>
                      <th className="px-4 py-2.5 text-left font-medium">Status</th>
                      <th className="px-4 py-2.5 text-right font-medium">Total</th>
                      <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                      <th className="px-4 py-2.5 text-right font-medium">Balance</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {(pagedRecords as InvoiceRecord[]).map((r) => {
                      const due = Math.max(0, r.total - r.amountPaid);
                      return (
                        <tr key={r.id} className="hover:bg-[#FAFAFA]">
                          <td className="px-4 py-2.5 font-mono text-xs text-[#6E6E77]">{r.number}</td>
                          <td className="px-4 py-2.5 font-medium text-[#171717] max-w-[240px] truncate" title={r.customer?.company || undefined}>{r.customer?.company || "—"}</td>
                          <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.issueDate)}</td>
                          <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.dueDate)}</td>
                          <td className="px-4 py-2.5"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.total, r.currency)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#15803D]">{formatCurrency(r.amountPaid, r.currency)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-medium text-[#171717]">{formatCurrency(due, r.currency)}</td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {due > 0 && (
                              <Button variant="secondary" size="xs" className="mr-1" onClick={() => openRecordPayment(r)}>
                                <CreditCard className="h-3 w-3" /> Pay
                              </Button>
                            )}
                            <Button variant="ghost" size="xs" onClick={() => setPrintInvoice(r)} title="Print Invoice" aria-label="Print invoice">
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="xs" onClick={() => openEditInvoice(r)} title="Edit" aria-label="Edit invoice">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="xs" onClick={() => handleDelete("invoice", r.id, r.number)} title="Delete" aria-label="Delete invoice">
                              <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onChange={setPage} />
              </>
            )}
          </Card>
        )}

        {/* PAYMENTS */}
        {tab === "payments" && (
          <Card className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={6} cols={7} />
            ) : (records as PaymentRecord[]).length === 0 ? (
              <EmptyState
                icon={<BadgeIndianRupee className="h-5 w-5" />}
                title="No payments recorded"
                description="Record a payment from the Invoices tab to automatically update invoice status."
              />
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Date</th>
                      <th className="px-4 py-2.5 text-left font-medium">Invoice</th>
                      <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                      <th className="px-4 py-2.5 text-left font-medium">Mode</th>
                      <th className="px-4 py-2.5 text-left font-medium">Reference</th>
                      <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {(pagedRecords as PaymentRecord[]).map((r) => (
                      <tr key={r.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.paidAt)}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[#171717]">{r.invoice?.number || "—"}</td>
                        <td className="px-4 py-2.5 text-[#6E6E77] max-w-[240px] truncate" title={r.invoice?.customer?.company || undefined}>{r.invoice?.customer?.company || "—"}</td>
                        <td className="px-4 py-2.5"><Badge tone="blue">{r.paymentMode}</Badge></td>
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77] max-w-[180px] truncate" title={r.reference || undefined}>{r.reference || "—"}</td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#15803D]">{formatCurrency(r.amount, r.invoice?.currency)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Button variant="ghost" size="xs" onClick={() => handleDelete("payment", r.id, "payment")} title="Delete payment" aria-label="Delete payment">
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onChange={setPage} />
              </>
            )}
          </Card>
        )}

        {/* CREDIT NOTES */}
        {tab === "credit_notes" && (
          <Card className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={6} cols={8} />
            ) : (records as CreditNoteRecord[]).length === 0 ? (
              <EmptyState
                icon={<FileMinus2 className="h-5 w-5" />}
                title="No credit notes yet"
                description="Issue credit notes and apply remaining balances directly to customer invoices."
                action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New Credit Note</Button>}
              />
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Number</th>
                      <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                      <th className="px-4 py-2.5 text-left font-medium">Invoice</th>
                      <th className="px-4 py-2.5 text-left font-medium">Issue Date</th>
                      <th className="px-4 py-2.5 text-left font-medium">Status</th>
                      <th className="px-4 py-2.5 text-right font-medium">Total</th>
                      <th className="px-4 py-2.5 text-right font-medium">Remaining</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {(pagedRecords as CreditNoteRecord[]).map((r) => (
                      <tr key={r.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-2.5 font-mono text-xs text-[#6E6E77]">{r.number}</td>
                        <td className="px-4 py-2.5 font-medium text-[#171717] max-w-[240px] truncate" title={r.customer?.company || undefined}>{r.customer?.company || "—"}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[#6E6E77]">{r.invoice?.number || "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.issueDate)}</td>
                        <td className="px-4 py-2.5"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-[#171717]">{formatCurrency(r.total, r.currency)}</td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.remainingCredit, r.currency)}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {r.remainingCredit > 0 && r.status !== "Void" && (
                            <Button variant="secondary" size="xs" className="mr-1" onClick={() => openApplyCredit(r)}>
                              Apply
                            </Button>
                          )}
                          <Button variant="ghost" size="xs" onClick={() => handleDelete("credit_note", r.id, r.number)} title="Delete credit note" aria-label="Delete credit note">
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onChange={setPage} />
              </>
            )}
          </Card>
        )}

        {/* ITEMS CATALOG */}
        {tab === "items" && (
          <Card className="overflow-x-auto">
            {loading ? (
              <TableSkeleton rows={6} cols={6} />
            ) : (records as CatalogItem[]).length === 0 ? (
              <EmptyState
                icon={<Package className="h-5 w-5" />}
                title="No catalog items yet"
                description="Save reusable products and services with default rates and GST tax percentages."
                action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> New Item</Button>}
              />
            ) : (
              <>
                <table className="w-full text-[13px]">
                  <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Item Name</th>
                      <th className="px-4 py-2.5 text-left font-medium">Group</th>
                      <th className="px-4 py-2.5 text-left font-medium">Unit</th>
                      <th className="px-4 py-2.5 text-right font-medium">Tax Rate</th>
                      <th className="px-4 py-2.5 text-right font-medium">Rate</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E8EC]">
                    {(pagedRecords as CatalogItem[]).map((r) => (
                      <tr key={r.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-2.5 max-w-[240px]">
                          <p className="font-medium text-[#171717] truncate" title={r.name}>{r.name}</p>
                          {r.description && <p className="text-xs text-[#6E6E77] truncate" title={r.description}>{r.description}</p>}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77]">{r.groupName || "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77]">{r.unit || "unit"}</td>
                        <td className="px-4 py-2.5 text-right text-xs tabular-nums text-[#6E6E77]">{r.taxRate}% ({r.taxName || `GST ${r.taxRate}%`})</td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">{formatCurrency(r.rate, "INR")}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <Button variant="ghost" size="xs" onClick={() => openEditItem(r)} title="Edit item" aria-label="Edit item"><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="xs" onClick={() => handleDelete("item", r.id, r.name)} title="Delete item" aria-label="Delete item"><Trash2 className="h-3.5 w-3.5 text-[#DC2626]" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={records.length} onChange={setPage} />
              </>
            )}
          </Card>
        )}
      </div>

      {/* CREATE / EDIT MODAL */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={`${editingId ? "Edit" : "New"} ${
          tab === "proposals"
            ? "Proposal"
            : tab === "estimates"
            ? "Estimate"
            : tab === "invoices"
            ? "Invoice"
            : tab === "credit_notes"
            ? "Credit Note"
            : "Catalog Item"
        }`}
        size={tab === "items" || tab === "credit_notes" ? "md" : "xl"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {formError}
            </div>
          )}

          {tab === "items" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Item Name" required className="sm:col-span-2">
                <Input required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea rows={2} value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} />
              </Field>
              <Field label="Rate (INR)" required>
                <Input required type="number" step="any" min="0" value={itemForm.rate} onChange={(e) => setItemForm({ ...itemForm, rate: e.target.value })} />
              </Field>
              <Field label="Unit">
                <Input value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} />
              </Field>
              <Field label="Tax Rate (%)">
                <Input type="number" step="any" min="0" value={itemForm.taxRate} onChange={(e) => setItemForm({ ...itemForm, taxRate: e.target.value, taxName: `GST ${e.target.value}%` })} />
              </Field>
              <Field label="Tax Label">
                <Input value={itemForm.taxName} onChange={(e) => setItemForm({ ...itemForm, taxName: e.target.value })} />
              </Field>
              <Field label="Group" className="sm:col-span-2">
                <Input value={itemForm.groupName} onChange={(e) => setItemForm({ ...itemForm, groupName: e.target.value })} placeholder="e.g. Consulting, Software, Hosting" />
              </Field>
            </div>
          ) : tab === "credit_notes" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Credit Note # (optional)">
                <Input placeholder="Auto CN-YYYY-XXXX" value={docForm.number} onChange={(e) => setDocForm({ ...docForm, number: e.target.value })} />
              </Field>
              <Field label="Issue Date">
                <Input type="date" value={docForm.issueDate} onChange={(e) => setDocForm({ ...docForm, issueDate: e.target.value })} />
              </Field>
              <Field label="Customer">
                <Select value={docForm.customerId} onChange={(e) => setDocForm({ ...docForm, customerId: e.target.value })}>
                  <option value="">Select customer...</option>
                  {lookups.customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
                </Select>
              </Field>
              <Field label="Reference Invoice">
                <Select value={docForm.invoiceId} onChange={(e) => setDocForm({ ...docForm, invoiceId: e.target.value })}>
                  <option value="">None</option>
                  {lookups.invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.number} (Due: {formatCurrency(Math.max(0, inv.total - inv.amountPaid), inv.currency)})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Credit Total" required>
                <Input required type="number" step="any" min="0.01" value={docForm.total} onChange={(e) => setDocForm({ ...docForm, total: e.target.value })} />
              </Field>
              <Field label="Currency">
                <Select value={docForm.currency} onChange={(e) => setDocForm({ ...docForm, currency: e.target.value })}>
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </Select>
              </Field>
              <Field label="Reason" className="sm:col-span-2">
                <Textarea rows={2} value={docForm.reason} onChange={(e) => setDocForm({ ...docForm, reason: e.target.value })} />
              </Field>
              {docForm.invoiceId && (
                <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#171717]">
                  <input
                    type="checkbox"
                    checked={docForm.applyToInvoice}
                    onChange={(e) => setDocForm({ ...docForm, applyToInvoice: e.target.checked })}
                  />
                  Immediately apply credit to the selected invoice balance due
                </label>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label={`${tab === "proposals" ? "Proposal" : tab === "estimates" ? "Estimate" : "Invoice"} #`}>
                  <Input
                    placeholder={`Auto ${tab === "proposals" ? "PROP-" : tab === "estimates" ? "EST-" : "INV-"}YYYY-XXXX`}
                    value={docForm.number}
                    onChange={(e) => setDocForm({ ...docForm, number: e.target.value })}
                  />
                </Field>
                <Field label="Customer">
                  <Select value={docForm.customerId} onChange={(e) => setDocForm({ ...docForm, customerId: e.target.value })}>
                    <option value="">Select customer...</option>
                    {lookups.customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
                  </Select>
                </Field>
                <Field label="Status">
                  <Select value={docForm.status} onChange={(e) => setDocForm({ ...docForm, status: e.target.value })}>
                    {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </Field>
              </div>

              {tab === "proposals" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field label="Subject" required className="sm:col-span-2">
                    <Input required value={docForm.subject} onChange={(e) => setDocForm({ ...docForm, subject: e.target.value })} />
                  </Field>
                  <Field label="Valid Until">
                    <Input type="date" value={docForm.validUntil} onChange={(e) => setDocForm({ ...docForm, validUntil: e.target.value })} />
                  </Field>
                  <Field label="To Name">
                    <Input value={docForm.toName} onChange={(e) => setDocForm({ ...docForm, toName: e.target.value })} />
                  </Field>
                  <Field label="To Email">
                    <Input type="email" value={docForm.toEmail} onChange={(e) => setDocForm({ ...docForm, toEmail: e.target.value })} />
                  </Field>
                  <label className="flex items-center gap-2 pt-5 text-xs text-[#171717]">
                    <input
                      type="checkbox"
                      checked={docForm.isTemplate}
                      onChange={(e) => setDocForm({ ...docForm, isTemplate: e.target.checked })}
                    />
                    Save as reusable template
                  </label>
                </div>
              )}

              {(tab === "estimates" || tab === "invoices") && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field label="Issue Date">
                    <Input type="date" value={docForm.issueDate} onChange={(e) => setDocForm({ ...docForm, issueDate: e.target.value })} />
                  </Field>
                  <Field label={tab === "estimates" ? "Expiry Date" : "Due Date"}>
                    <Input
                      type="date"
                      value={tab === "estimates" ? docForm.expiryDate : docForm.dueDate}
                      onChange={(e) =>
                        tab === "estimates"
                          ? setDocForm({ ...docForm, expiryDate: e.target.value })
                          : setDocForm({ ...docForm, dueDate: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Currency">
                    <Select value={docForm.currency} onChange={(e) => setDocForm({ ...docForm, currency: e.target.value })}>
                      <option value="INR">INR</option>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                    </Select>
                  </Field>
                </div>
              )}

              <LineItemsBuilder
                items={lineItems}
                onChange={setLineItems}
                catalogItems={lookups.items}
                taxRates={lookups.taxRates}
                discount={docForm.discount}
                onDiscountChange={(d) => setDocForm({ ...docForm, discount: d })}
                currency={docForm.currency}
              />

              {tab === "proposals" ? (
                <Field label="Proposal Body / Scope">
                  <Textarea rows={3} value={docForm.content} onChange={(e) => setDocForm({ ...docForm, content: e.target.value })} />
                </Field>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Notes">
                    <Textarea rows={2} value={docForm.notes} onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })} />
                  </Field>
                  <Field label="Terms">
                    <Textarea rows={2} value={docForm.terms} onChange={(e) => setDocForm({ ...docForm, terms: e.target.value })} />
                  </Field>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E8E8EC] pt-3">
            <Button type="button" variant="secondary" onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save</Button>
          </div>
        </form>
      </Modal>

      {/* RECORD PAYMENT MODAL */}
      <Modal
        open={Boolean(paymentModalInvoice)}
        onClose={() => setPaymentModalInvoice(null)}
        title={`Record Payment — ${paymentModalInvoice?.number || ""}`}
        size="sm"
      >
        {paymentModalInvoice && (
          <form onSubmit={submitPayment} className="space-y-3">
            {formError && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                {formError}
              </div>
            )}
            <div className="rounded-lg bg-[#FAFAFA] border border-[#E8E8EC] p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#6E6E77]">Invoice Total</span>
                <span className="font-medium tabular-nums">{formatCurrency(paymentModalInvoice.total, paymentModalInvoice.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E6E77]">Already Paid</span>
                <span className="font-medium tabular-nums text-[#15803D]">{formatCurrency(paymentModalInvoice.amountPaid, paymentModalInvoice.currency)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E8E8EC] pt-1 font-semibold">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatCurrency(Math.max(0, paymentModalInvoice.total - paymentModalInvoice.amountPaid), paymentModalInvoice.currency)}</span>
              </div>
            </div>
            <Field label="Amount" required>
              <Input
                required
                type="number"
                step="any"
                min="0.01"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
              />
            </Field>
            <Field label="Payment Mode">
              <Select value={paymentForm.paymentMode} onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}>
                {lookups.paymentModes.length > 0
                  ? lookups.paymentModes.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)
                  : ["Bank Transfer", "UPI", "Card", "Cash", "Cheque"].map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            </Field>
            <Field label="Payment Date">
              <Input type="date" value={paymentForm.paidAt} onChange={(e) => setPaymentForm({ ...paymentForm, paidAt: e.target.value })} />
            </Field>
            <Field label="Reference / UTR">
              <Input value={paymentForm.reference} onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })} />
            </Field>
            <Field label="Note">
              <Textarea rows={2} value={paymentForm.note} onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPaymentModalInvoice(null)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Record Payment</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* APPLY CREDIT NOTE MODAL */}
      <Modal
        open={Boolean(applyCreditNote)}
        onClose={() => setApplyCreditNote(null)}
        title={`Apply Credit Note — ${applyCreditNote?.number || ""}`}
        size="sm"
      >
        {applyCreditNote && (
          <form onSubmit={submitApplyCredit} className="space-y-3">
            {formError && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                {formError}
              </div>
            )}
            <p className="text-xs text-[#525252]">
              Remaining Credit:{" "}
              <strong className="text-[#171717] tabular-nums">
                {formatCurrency(applyCreditNote.remainingCredit, applyCreditNote.currency)}
              </strong>
            </p>
            <Field label="Target Invoice" required>
              <Select
                required
                value={applyCreditForm.invoiceId}
                onChange={(e) => setApplyCreditForm({ ...applyCreditForm, invoiceId: e.target.value })}
              >
                <option value="">Select invoice...</option>
                {lookups.invoices
                  .filter((inv) => inv.total - inv.amountPaid > 0)
                  .map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.number} — Due {formatCurrency(Math.max(0, inv.total - inv.amountPaid), inv.currency)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Amount to Apply" required>
              <Input
                required
                type="number"
                step="any"
                min="0.01"
                max={applyCreditNote.remainingCredit}
                value={applyCreditForm.amount}
                onChange={(e) => setApplyCreditForm({ ...applyCreditForm, amount: e.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setApplyCreditNote(null)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Apply Credit</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* PRINTABLE INVOICE SHEET */}
      <Modal
        open={Boolean(printInvoice)}
        onClose={() => setPrintInvoice(null)}
        title={`Invoice Sheet — ${printInvoice?.number || ""}`}
        size="lg"
      >
        {printInvoice && (
          <div className="space-y-5">
            <div className="print:p-0 space-y-5 text-[13px]">
              <div className="flex items-start justify-between border-b border-[#E8E8EC] pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#171717]">Logimetrix CRM</h2>
                  <p className="text-xs text-[#6E6E77]">Tax Invoice</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-semibold text-[#171717]">{printInvoice.number}</p>
                  <p className="text-xs text-[#6E6E77]">Issued: {formatDate(printInvoice.issueDate)}</p>
                  {printInvoice.dueDate && <p className="text-xs text-[#6E6E77]">Due: {formatDate(printInvoice.dueDate)}</p>}
                  <div className="mt-1"><Badge tone={statusTone(printInvoice.status)}>{printInvoice.status}</Badge></div>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#6E6E77]">Bill To</p>
                <p className="font-medium text-[#171717]">{printInvoice.customer?.company || "—"}</p>
                {printInvoice.customer?.billingStreet && <p className="text-xs text-[#6E6E77]">{printInvoice.customer.billingStreet}</p>}
                {(printInvoice.customer?.billingCity || printInvoice.customer?.billingState) && (
                  <p className="text-xs text-[#6E6E77]">
                    {[printInvoice.customer.billingCity, printInvoice.customer.billingState, printInvoice.customer.billingZip].filter(Boolean).join(", ")}
                  </p>
                )}
                {printInvoice.customer?.vatNumber && <p className="text-xs text-[#6E6E77]">GST/VAT: {printInvoice.customer.vatNumber}</p>}
              </div>

              <table className="w-full text-xs border border-[#E8E8EC] rounded-lg overflow-hidden">
                <thead className="bg-[#FAFAFA] border-b border-[#E8E8EC] text-[#6E6E77]">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Description</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Rate</th>
                    <th className="px-3 py-2 text-right font-medium">Tax %</th>
                    <th className="px-3 py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E8EC]">
                  {parseItems(printInvoice.itemsJson).map((it, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 text-[#171717]">{it.description}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.qty}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(it.rate, printInvoice.currency)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.taxRate}%</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {formatCurrency(it.qty * it.rate * (1 + it.taxRate / 100), printInvoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-60 space-y-1 text-xs">
                  <div className="flex justify-between"><span className="text-[#6E6E77]">Subtotal</span><span className="tabular-nums">{formatCurrency(printInvoice.subtotal, printInvoice.currency)}</span></div>
                  <div className="flex justify-between"><span className="text-[#6E6E77]">Tax</span><span className="tabular-nums">{formatCurrency(printInvoice.taxTotal, printInvoice.currency)}</span></div>
                  {printInvoice.discount > 0 && (
                    <div className="flex justify-between"><span className="text-[#6E6E77]">Discount</span><span className="tabular-nums">-{formatCurrency(printInvoice.discount, printInvoice.currency)}</span></div>
                  )}
                  <div className="flex justify-between border-t border-[#E8E8EC] pt-1 font-semibold text-[#171717]">
                    <span>Total</span><span className="tabular-nums">{formatCurrency(printInvoice.total, printInvoice.currency)}</span>
                  </div>
                  <div className="flex justify-between text-[#15803D]">
                    <span>Paid</span><span className="tabular-nums">{formatCurrency(printInvoice.amountPaid, printInvoice.currency)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#171717]">
                    <span>Balance Due</span><span className="tabular-nums">{formatCurrency(Math.max(0, printInvoice.total - printInvoice.amountPaid), printInvoice.currency)}</span>
                  </div>
                </div>
              </div>

              {(printInvoice.notes || printInvoice.terms) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#E8E8EC] pt-3 text-xs text-[#6E6E77]">
                  {printInvoice.notes && <div><p className="font-medium text-[#171717]">Notes</p><p>{printInvoice.notes}</p></div>}
                  {printInvoice.terms && <div><p className="font-medium text-[#171717]">Terms</p><p>{printInvoice.terms}</p></div>}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E8E8EC] pt-3 print:hidden">
              <Button variant="secondary" onClick={() => setPrintInvoice(null)}>Close</Button>
              <Button variant="primary" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print Invoice
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

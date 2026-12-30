"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UrlParamSync } from "@/components/layout/UrlParamSync";
import {
  Plus,
  Search,
  Download,
  Wallet,
  Pencil,
  Trash2,
  Printer,
  ExternalLink,
  FolderPlus,
} from "lucide-react";
import {
  Button,
  Input,
  Textarea,
  Select,
  Field,
  Card,
  Badge,
  Modal,
  EmptyState,
  PageHeader,
} from "@/components/ui";
import { formatCurrency, formatDate, downloadCsv } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Pagination } from "@/components/ui/Pagination";

interface ExpenseCategory {
  id: string;
  name: string;
  description?: string | null;
}

interface ExpenseRecord {
  id: string;
  name: string;
  amount: number;
  currency: string;
  taxRate: number;
  expenseDate: string;
  paymentMode?: string | null;
  billable: boolean;
  note?: string | null;
  receiptUrl?: string | null;
  categoryId?: string | null;
  category?: ExpenseCategory | null;
  customerId?: string | null;
  customer?: { id: string; company: string } | null;
  user?: { id: string; name: string } | null;
}

interface CustomerOption {
  id: string;
  company: string;
}

interface PaymentModeOption {
  id: string;
  name: string;
}

const PAGE_SIZE = 25;

export default function ExpensesPage() {
  const toast = useToast();
  const [rows, setRows] = useState<ExpenseRecord[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [paymentModes, setPaymentModes] = useState<PaymentModeOption[]>([]);
  const [summary, setSummary] = useState({
    count: 0,
    totalAmount: 0,
    totalTax: 0,
    grandTotal: 0,
    billableTotal: 0,
  });

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [billableFilter, setBillableFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [printExpense, setPrintExpense] = useState<ExpenseRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    amount: "",
    currency: "INR",
    taxRate: "0",
    expenseDate: new Date().toISOString().slice(0, 10),
    paymentMode: "Bank Transfer",
    billable: false,
    note: "",
    receiptUrl: "",
    categoryId: "",
    customerId: "",
  });
  const [catForm, setCatForm] = useState({ name: "", description: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (categoryFilter) params.set("categoryId", categoryFilter);
      if (billableFilter) params.set("billable", billableFilter);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      const res = await fetch(`/api/expenses?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load expenses.");
      setRows(json.data || []);
      setCategories(json.categories || []);
      setCustomers(json.customers || []);
      setPaymentModes(json.paymentModes || []);
      if (json.summary) setSummary(json.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load expenses.");
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, billableFilter, fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, billableFilter, fromDate, toDate]);

  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openCreate = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      name: "",
      amount: "",
      currency: "INR",
      taxRate: "0",
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMode: paymentModes[0]?.name || "Bank Transfer",
      billable: false,
      note: "",
      receiptUrl: "",
      categoryId: categories[0]?.id || "",
      customerId: "",
    });
    setModalOpen(true);
  };

  const openEdit = (r: ExpenseRecord) => {
    setEditingId(r.id);
    setFormError(null);
    setForm({
      name: r.name,
      amount: String(r.amount),
      currency: r.currency || "INR",
      taxRate: String(r.taxRate || 0),
      expenseDate: formatDate(r.expenseDate),
      paymentMode: r.paymentMode || "Bank Transfer",
      billable: Boolean(r.billable),
      note: r.note || "",
      receiptUrl: r.receiptUrl || "",
      categoryId: r.categoryId || "",
      customerId: r.customerId || "",
    });
    setModalOpen(true);
  };

  const handleReceiptFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError("Receipt file must be under 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm((prev) => ({ ...prev, receiptUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/expenses", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          ...form,
          amount: Number(form.amount) || 0,
          taxRate: Number(form.taxRate) || 0,
          categoryId: form.categoryId || null,
          customerId: form.customerId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save expense.");
      toast.success(editingId ? "Expense updated" : "Expense recorded");
      setModalOpen(false);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Save failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "category", ...catForm }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create category.");
      toast.success("Expense category created");
      setCatForm({ name: "", description: "" });
      setCatModalOpen(false);
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Save failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: ExpenseRecord) => {
    if (!confirm(`Delete expense "${r.name}"?`)) return;
    try {
      const res = await fetch(`/api/expenses?id=${r.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed.");
      toast.success("Expense deleted");
      loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Delete failed.";
      setError(msg);
      toast.error(msg);
    }
  };

  const handleExport = () => {
    downloadCsv(
      "expenses.csv",
      ["Date", "Name", "Category", "Customer", "Payment Mode", "Amount", "Tax %", "Grand Total", "Billable", "Note"],
      rows.map((r) => [
        formatDate(r.expenseDate),
        r.name,
        r.category?.name || "",
        r.customer?.company || "",
        r.paymentMode || "",
        r.amount,
        r.taxRate,
        Math.round(r.amount * (1 + (r.taxRate || 0) / 100) * 100) / 100,
        r.billable ? "Yes" : "No",
        r.note || "",
      ])
    );
  };

  const handleUrlParam = useCallback((p: URLSearchParams) => {
    if (p.get("new") === "1") openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col min-h-full bg-[#F7F7F8]">
      <UrlParamSync onParam={handleUrlParam} />
      <PageHeader
        title="Expenses"
        subtitle="Track operational spend, billable customer expenses, categories, and receipts"
        actions={
          <>
            <Button variant="secondary" onClick={() => { setFormError(null); setCatModalOpen(true); }}>
              <FolderPlus className="h-3.5 w-3.5" /> New Category
            </Button>
            <Button variant="secondary" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button variant="primary" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" /> Record Expense
            </Button>
          </>
        }
      />

      <div className="px-6 py-4 space-y-4">
        {/* Filtered Totals Summary Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Records</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-[#171717]">{summary.count}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Total Before Tax</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-[#171717]">{formatCurrency(summary.totalAmount, "INR")}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Tax Total</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-[#6E6E77]">{formatCurrency(summary.totalTax, "INR")}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Grand Total</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-[#171717]">{formatCurrency(summary.grandTotal, "INR")}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-[#6E6E77]">Billable Total</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-[#15803D]">{formatCurrency(summary.billableTotal, "INR")}</p>
          </Card>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-[#A3A3A3]" />
            <Input className="pl-8" placeholder="Search expenses..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select className="w-40" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select className="w-36" value={billableFilter} onChange={(e) => setBillableFilter(e.target.value)}>
            <option value="">All Types</option>
            <option value="true">Billable</option>
            <option value="false">Non-billable</option>
          </Select>
          <Input type="date" className="w-36" value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From date" />
          <Input type="date" className="w-36" value={toDate} onChange={(e) => setToDate(e.target.value)} title="To date" />
        </div>

        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>
        )}

        <Card className="overflow-x-auto">
          {loading ? (
            <TableSkeleton rows={6} cols={8} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="No expenses recorded"
              description="Record team or project expenses with categories, tax rates, and receipt attachments."
              action={<Button variant="primary" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> Record Expense</Button>}
            />
          ) : (
            <>
              <table className="w-full text-[13px]">
                <thead className="border-b border-[#E8E8EC] bg-[#FAFAFA] text-xs text-[#6E6E77]">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Date</th>
                    <th className="px-4 py-2.5 text-left font-medium">Expense</th>
                    <th className="px-4 py-2.5 text-left font-medium">Category</th>
                    <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                    <th className="px-4 py-2.5 text-left font-medium">Mode</th>
                    <th className="px-4 py-2.5 text-left font-medium">Billable</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E8EC]">
                  {pagedRows.map((r) => {
                    const total = r.amount * (1 + (r.taxRate || 0) / 100);
                    return (
                      <tr key={r.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77] tabular-nums">{formatDate(r.expenseDate)}</td>
                        <td className="px-4 py-2.5 max-w-[240px]">
                          <p className="font-medium text-[#171717] truncate" title={r.name}>{r.name}</p>
                          {r.note && <p className="text-xs text-[#6E6E77] truncate" title={r.note}>{r.note}</p>}
                        </td>
                        <td className="px-4 py-2.5"><Badge tone="neutral">{r.category?.name || "Uncategorized"}</Badge></td>
                        <td className="px-4 py-2.5 text-[#6E6E77] max-w-[240px] truncate" title={r.customer?.company || undefined}>{r.customer?.company || "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-[#6E6E77]">{r.paymentMode || "—"}</td>
                        <td className="px-4 py-2.5">
                          {r.billable ? <Badge tone="green">Billable</Badge> : <Badge tone="neutral">Internal</Badge>}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-[#171717]">
                          {formatCurrency(total, r.currency)}
                          {r.taxRate > 0 && <span className="block text-[10px] text-[#6E6E77]">incl. {r.taxRate}% tax</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {r.receiptUrl && (
                            <a
                              href={r.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#6E6E77] hover:bg-[#F3F3F3]"
                              title="View Receipt"
                              aria-label="View Receipt"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <Button variant="ghost" size="xs" onClick={() => setPrintExpense(r)} title="Print" aria-label="Print expense voucher">
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="xs" onClick={() => openEdit(r)} title="Edit" aria-label="Edit expense">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="xs" onClick={() => handleDelete(r)} title="Delete" aria-label="Delete expense">
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
            </>
          )}
        </Card>
      </div>

      {/* EXPENSE MODAL */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit Expense" : "Record Expense"}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{formError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Expense Name" required className="sm:col-span-2">
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. AWS Monthly Hosting" />
            </Field>
            <Field label="Amount" required>
              <Input required type="number" step="any" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Tax Rate (%)">
              <Input type="number" step="any" min="0" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} />
            </Field>
            <Field label="Category">
              <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">Uncategorized</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Expense Date">
              <Input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} />
            </Field>
            <Field label="Payment Mode">
              <Select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>
                {paymentModes.length > 0
                  ? paymentModes.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)
                  : ["Bank Transfer", "UPI", "Card", "Cash"].map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            </Field>
            <Field label="Customer (optional)">
              <Select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
                <option value="">None</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
              </Select>
            </Field>
            <Field label="Receipt URL" className="sm:col-span-2">
              <Input value={form.receiptUrl} onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })} placeholder="https://... or upload file below" />
            </Field>
            <Field label="Upload Receipt (Image / PDF, max 2 MB)" className="sm:col-span-2">
              <Input type="file" accept="image/*,.pdf" className="pt-1 text-xs" onChange={handleReceiptFile} />
            </Field>
            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#171717]">
              <input type="checkbox" checked={form.billable} onChange={(e) => setForm({ ...form, billable: e.target.checked })} />
              Billable to customer
            </label>
            <Field label="Note" className="sm:col-span-2">
              <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E8E8EC] pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save Expense</Button>
          </div>
        </form>
      </Modal>

      {/* CATEGORY MODAL */}
      <Modal open={catModalOpen} onClose={() => setCatModalOpen(false)} title="New Expense Category" size="sm">
        <form onSubmit={handleSaveCategory} className="space-y-3">
          {formError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{formError}</div>
          )}
          <Field label="Category Name" required>
            <Input required value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="e.g. Cloud Infrastructure" />
          </Field>
          <Field label="Description">
            <Textarea rows={2} value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCatModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Create Category</Button>
          </div>
        </form>
      </Modal>

      {/* PRINTABLE EXPENSE VIEW */}
      <Modal open={Boolean(printExpense)} onClose={() => setPrintExpense(null)} title="Expense Voucher" size="md">
        {printExpense && (
          <div className="space-y-4">
            <div className="space-y-3 text-[13px] border border-[#E8E8EC] rounded-lg p-5">
              <div className="flex justify-between border-b border-[#E8E8EC] pb-3">
                <div>
                  <h2 className="text-base font-semibold text-[#171717]">Logimetrix CRM</h2>
                  <p className="text-xs text-[#6E6E77]">Expense Voucher</p>
                </div>
                <div className="text-right text-xs text-[#6E6E77]">
                  <p>Date: <span className="tabular-nums">{formatDate(printExpense.expenseDate)}</span></p>
                  <p>Mode: {printExpense.paymentMode || "—"}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><span className="text-[#6E6E77]">Expense:</span> <span className="font-medium text-[#171717]">{printExpense.name}</span></div>
                <div><span className="text-[#6E6E77]">Category:</span> <span className="font-medium text-[#171717]">{printExpense.category?.name || "Uncategorized"}</span></div>
                <div><span className="text-[#6E6E77]">Customer:</span> <span className="font-medium text-[#171717]">{printExpense.customer?.company || "—"}</span></div>
                <div><span className="text-[#6E6E77]">Billable:</span> <span className="font-medium text-[#171717]">{printExpense.billable ? "Yes" : "No"}</span></div>
              </div>
              <div className="border-t border-[#E8E8EC] pt-3 space-y-1 text-xs">
                <div className="flex justify-between"><span className="text-[#6E6E77]">Base Amount</span><span className="tabular-nums">{formatCurrency(printExpense.amount, printExpense.currency)}</span></div>
                <div className="flex justify-between"><span className="text-[#6E6E77]">Tax ({printExpense.taxRate}%)</span><span className="tabular-nums">{formatCurrency(printExpense.amount * (printExpense.taxRate / 100), printExpense.currency)}</span></div>
                <div className="flex justify-between font-semibold text-[13px] pt-1 border-t border-[#E8E8EC]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatCurrency(printExpense.amount * (1 + printExpense.taxRate / 100), printExpense.currency)}</span>
                </div>
              </div>
              {printExpense.note && <p className="text-xs text-[#6E6E77] border-t border-[#E8E8EC] pt-2">{printExpense.note}</p>}
            </div>
            <div className="flex justify-end gap-2 print:hidden">
              <Button variant="secondary" onClick={() => setPrintExpense(null)}>Close</Button>
              <Button variant="primary" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

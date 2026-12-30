"use client";

import React, { useEffect } from "react";
import { X, Loader2 } from "lucide-react";
import { cn } from "@/lib/format";

export function Button({
  variant = "secondary",
  size = "sm",
  loading,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "xs" | "sm" | "md";
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15",
        size === "xs" && "h-7 px-2 text-xs",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-9 px-4 text-[13.5px]",
        variant === "primary" && "bg-[#171717] text-white hover:bg-[#2a2a2a]",
        variant === "secondary" && "bg-white text-[#171717] border border-[#E4E4E7] hover:bg-[#F5F5F6]",
        variant === "ghost" && "text-[#4B4B50] hover:bg-[#F3F3F4] hover:text-[#171717]",
        variant === "danger" && "bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:bg-[#FEE2E2]",
        className
      )}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "h-8 w-full rounded-md border border-[#E4E4E7] bg-white px-2.5 text-[13px] text-[#171717] placeholder:text-[#9B9BA3] focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/10 transition-all",
        className
      )}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "w-full rounded-md border border-[#E4E4E7] bg-white px-2.5 py-2 text-[13px] text-[#171717] placeholder:text-[#9B9BA3] focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/10 transition-all",
        className
      )}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        "h-8 w-full rounded-md border border-[#E4E4E7] bg-white px-2.5 text-[13px] text-[#171717] focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/10 transition-all",
        className
      )}
    >
      {children}
    </select>
  );
}

export function Field({
  label,
  required,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="text-xs font-medium text-[#4B4B50]">
        {label}
        {required && <span className="text-[#DC2626] ml-0.5">*</span>}
      </span>
      {children}
    </label>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={cn("rounded-lg border border-[#E8E8EC] bg-white", className)}>
      {children}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "blue" | "green" | "amber" | "red" | "purple";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        tone === "neutral" && "bg-[#F3F3F4] text-[#4B4B50]",
        tone === "blue" && "bg-[#EFF6FF] text-[#1D4ED8]",
        tone === "green" && "bg-[#F0FDF4] text-[#15803D]",
        tone === "amber" && "bg-[#FFFBEB] text-[#B45309]",
        tone === "red" && "bg-[#FEF2F2] text-[#B91C1C]",
        tone === "purple" && "bg-[#F5F3FF] text-[#6D28D9]",
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(status: string): "neutral" | "blue" | "green" | "amber" | "red" | "purple" {
  const s = (status || "").toLowerCase();
  if (["paid", "accepted", "signed", "finished", "complete", "closed", "active", "customer", "success"].includes(s)) return "green";
  if (["overdue", "declined", "expired", "cancelled", "lost", "junk", "urgent", "high", "failed", "blocked (spam)"].includes(s)) return "red";
  if (["partially paid", "in progress", "revised", "on hold", "medium", "pending", "awaiting feedback", "warning"].includes(s)) return "amber";
  if (["sent", "open", "contacted", "testing", "new"].includes(s)) return "blue";
  if (["qualified", "proposal sent", "answered"].includes(s)) return "purple";
  return "neutral";
}

export function Modal({
  open,
  onClose,
  title,
  size = "md",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: "sm" | "md" | "lg" | "xl";
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 print:static print:inset-auto print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "w-full max-h-[90vh] flex flex-col rounded-xl border border-[#E8E8EC] bg-white shadow-xl print:max-h-none print:border-0 print:shadow-none print:rounded-none",
          size === "sm" && "max-w-md",
          size === "md" && "max-w-lg",
          size === "lg" && "max-w-2xl",
          size === "xl" && "max-w-4xl"
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E8E8EC] px-5 py-3.5 print:hidden">
          <h3 className="text-[15px] font-semibold text-[#171717]">{title}</h3>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-[#6E6E77] hover:bg-[#F3F3F4] hover:text-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 print:overflow-visible print:p-0">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F3F3F4] text-[#6E6E77]">
        {icon}
      </div>
      <p className="text-sm font-medium text-[#171717]">{title}</p>
      {description && <p className="mt-1 text-xs text-[#6E6E77] max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8EC] bg-white/95 backdrop-blur px-6 py-2.5 min-h-[48px]">
      <div>
        <h1 className="text-[15px] font-semibold tracking-tight text-[#171717] leading-tight">{title}</h1>
        {subtitle && <p className="text-[11.5px] text-[#6E6E77] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: string; label: string; count?: number }[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="max-w-full overflow-x-auto">
      <div className="inline-flex items-center gap-1 rounded-lg bg-[#F3F3F4] p-1 whitespace-nowrap">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onChange(t.key)}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/15",
              active === t.key
                ? "bg-white text-[#171717] shadow-sm"
                : "text-[#4B4B50] hover:text-[#171717]"
            )}
          >
            {t.label}
            {typeof t.count === "number" && (
              <span className="ml-1.5 text-[11px] text-[#6E6E77] tabular-nums">{t.count}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

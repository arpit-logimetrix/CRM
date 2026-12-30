"use client";

import React from "react";
import { Filter } from "lucide-react";

export function BrandMark({ label = "CRM", size = "sm" }: { label?: string; size?: "sm" | "md" }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span
        className={`flex shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#EC4899] to-[#DB2777] text-white ${
          size === "md" ? "h-8 w-8 rounded-lg" : "h-6 w-6"
        }`}
      >
        <Filter className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
      </span>
      <span
        className={`truncate font-semibold tracking-tight text-[#171717] ${
          size === "md" ? "text-[15px]" : "text-[13.5px]"
        }`}
      >
        {label}
      </span>
    </span>
  );
}

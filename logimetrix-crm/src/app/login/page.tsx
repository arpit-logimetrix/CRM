"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input } from "@/components/ui";
import { BrandMark } from "@/components/ui/BrandMark";

export default function LoginPage() {
  const router = useRouter();
  const isDev = process.env.NODE_ENV !== "production";
  const [email, setEmail] = useState(isDev ? "admin@logimetrix.in" : "");
  const [password, setPassword] = useState(isDev ? "admin123" : "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F7F8] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-xl border border-[#E8E8EC] bg-white p-7 shadow-sm">
        <div className="mb-6 space-y-1">
          <BrandMark label="Logimetrix CRM" size="md" />
          <p className="text-xs text-[#6E6E77] pl-10">Sign in to your workspace</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email" required>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </Field>
          <Field label="Password" required>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </Field>
          {error && (
            <p className="rounded-md bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" size="md" loading={loading} className="w-full">
            Sign in
          </Button>
        </form>

        {isDev && (
          <p className="mt-5 text-[11px] text-[#6E6E77] text-center">
            Demo Admin: <span className="font-medium text-[#4B4B50]">admin@logimetrix.in</span> /{" "}
            <span className="font-medium text-[#4B4B50]">admin123</span>
          </p>
        )}
      </div>
    </div>
  );
}

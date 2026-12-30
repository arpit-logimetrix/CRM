"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

function UrlParamSyncInner({
  onParam,
}: {
  onParam: (params: URLSearchParams) => void;
}) {
  const searchParams = useSearchParams();
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    const key = searchParams.toString();
    if (key === lastKey.current) return;
    lastKey.current = key;
    onParam(new URLSearchParams(key));
  }, [searchParams, onParam]);

  return null;
}

export function UrlParamSync({
  onParam,
}: {
  onParam: (params: URLSearchParams) => void;
}) {
  return (
    <Suspense fallback={null}>
      <UrlParamSyncInner onParam={onParam} />
    </Suspense>
  );
}

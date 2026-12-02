"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/apiClient";

// null = still loading (or couldn't be reached) — show nothing rather than guess.
export function useKitchenStatus(pollMs = 30000): boolean | null {
  const [isOpen, setIsOpen] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<{ isOpen: boolean }>("/kitchen/status")
        .then((s) => {
          if (!cancelled) setIsOpen(s.isOpen);
        })
        .catch(() => undefined);

    load();
    const id = window.setInterval(load, pollMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pollMs]);

  return isOpen;
}

// The Open / Closed sign. Drop it anywhere: <KitchenStatusSign isOpen={isOpen} />
export function KitchenStatusSign({ isOpen }: { isOpen: boolean | null }) {
  if (isOpen === null) return null;
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-[0.15em] ${
        isOpen ? "border-sukuma/40 bg-sukuma/10 text-sukuma" : "border-chili/40 bg-chili/10 text-chili"
      }`}
    >
      <span className="relative flex h-2 w-2">
        {isOpen && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sukuma opacity-60" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${isOpen ? "bg-sukuma" : "bg-chili"}`} />
      </span>
      {isOpen ? "We're open" : "We're closed"}
    </span>
  );
}

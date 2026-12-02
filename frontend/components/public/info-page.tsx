"use client";

import { useEffect, useState } from "react";
import { defaultPolicies, readPolicy, type PolicyKind } from "@/lib/policy";
import { PolicyContent } from "@/components/policy-content";

export function InfoPage({ kind }: { kind: PolicyKind }) {
  const [blocks, setBlocks] = useState(defaultPolicies[kind]);
  const [error, setError] = useState("");
  useEffect(() => {
    const load = () => {
      try { setBlocks(readPolicy(kind)); setError(""); }
      catch { setBlocks(defaultPolicies[kind]); setError("The saved policy could not be loaded. Showing the original version."); }
    };
    load();
    const onStorage = (event: StorageEvent) => { if (event.key === "chikari-policy:" + kind || event.key === null) load(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("chikari-policy", load);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("chikari-policy", load); };
  }, [kind]);
  return <main className="policy-page" id="main-content">{error && <p role="alert">{error}</p>}<PolicyContent blocks={blocks} /></main>;
}

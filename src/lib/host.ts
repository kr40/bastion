"use client";

import { useEffect, useState } from "react";

export interface HostInfo {
  hostname: string;
  platform: string;
}

let cached: HostInfo | null = null;
let inflight: Promise<HostInfo | null> | null = null;

function loadHostInfo(): Promise<HostInfo | null> {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = fetch("/api/host")
      .then((r) => (r.ok ? (r.json() as Promise<HostInfo>) : null))
      .then((info) => {
        if (info?.hostname) cached = info;
        return cached;
      })
      .catch(() => null);
  }
  return inflight;
}

/** Returns the hostname and OS of the machine running Bastion (e.g. `anon`, `Linux`). */
export function useHostInfo(): HostInfo | null {
  const [info, setInfo] = useState<HostInfo | null>(cached);
  useEffect(() => {
    if (cached) return;
    let active = true;
    void loadHostInfo().then((v) => {
      if (active && v) setInfo(v);
    });
    return () => {
      active = false;
    };
  }, []);
  return info;
}

/** Human-friendly label for the Bastion server machine (e.g. "anon" once loaded, or "the Bastion host"). */
export function hostLabel(info: HostInfo | null): string {
  return info?.hostname || "the Bastion host";
}

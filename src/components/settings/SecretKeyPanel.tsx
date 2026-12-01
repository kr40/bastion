"use client";

import { Check } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL } from "@/components/ui/Text";
import { putJson } from "@/lib/http";

export interface SecretField {
  key: string;
  label: string;
  type?: "text" | "password";
  placeholder?: string;
  mono?: boolean;
}

const INPUT_BASE = "mt-1.5 h-10 w-full max-w-md rounded-control border border-line-strong bg-paper px-3 text-small outline-none placeholder:text-ink-faint focus:border-brass";

/**
 * Shared settings panel for user-supplied API keys/tokens (Lichess, Twitch, YouTube).
 * Never echoes saved secrets back from the server; shows a quiet saved state with a Remove button.
 */
export function SecretKeyPanel({
  endpoint,
  fields,
  instructions,
  savedText,
  saveLabel,
  busyLabel,
  removeLabel,
  errorFallback,
  buttonVariant = "secondary",
}: {
  endpoint: string;
  fields: SecretField[];
  instructions: ReactNode;
  savedText: string;
  saveLabel: string;
  busyLabel: string;
  removeLabel: string;
  errorFallback: string;
  buttonVariant?: "primary" | "secondary";
}) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, ""])));
  const [state, setState] = useState<{ kind: "idle" | "busy" } | { kind: "error"; message: string }>({ kind: "idle" });

  useEffect(() => {
    let live = true;
    fetch(endpoint)
      .then((r) => r.json())
      .then((d: { saved: boolean }) => live && setSaved(d.saved))
      .catch(() => live && setSaved(false));
    return () => {
      live = false;
    };
  }, [endpoint]);

  const submit = async (payload: Record<string, string>) => {
    setState({ kind: "busy" });
    const res = await putJson(endpoint, payload).catch(() => null);
    const json = (await res?.json().catch(() => ({}))) as { saved?: boolean; error?: string };
    if (!res?.ok) return setState({ kind: "error", message: json.error ?? errorFallback });
    setSaved(!!json.saved);
    setValues(Object.fromEntries(fields.map((f) => [f.key, ""])));
    setState({ kind: "idle" });
  };

  if (saved === null) return <div className="skeleton h-16 w-full" aria-busy aria-label="Loading" />;

  if (saved) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface px-4 py-3">
        <p className="flex items-center gap-2 text-body">
          <Check aria-hidden className="size-4 text-good" />
          {savedText}
        </p>
        <Button
          variant="quiet"
          onClick={() => void submit(Object.fromEntries(fields.map((f) => [f.key, ""])))}
          disabled={state.kind === "busy"}
        >
          {removeLabel}
        </Button>
      </div>
    );
  }

  const ready = fields.every((f) => (values[f.key] ?? "").trim().length > 0);
  const single = fields.length === 1;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit(values);
      }}
    >
      {instructions}
      {single ? (
        <>
          <label htmlFor={`secret-${fields[0].key}`} className={`mt-4 block ${FIELD_LABEL}`}>
            {fields[0].label}
          </label>
          <div className="mt-1.5 flex max-w-lg gap-2">
            <input
              id={`secret-${fields[0].key}`}
              type={fields[0].type ?? "password"}
              autoComplete="off"
              spellCheck={false}
              value={values[fields[0].key] ?? ""}
              onChange={(e) => {
                setValues({ [fields[0].key]: e.target.value });
                setState({ kind: "idle" });
              }}
              placeholder={fields[0].placeholder}
              className={`h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-small outline-none placeholder:text-ink-faint focus:border-brass ${fields[0].mono ? "font-mono" : ""}`}
            />
            <Button type="submit" variant={buttonVariant} disabled={!ready || state.kind === "busy"}>
              {state.kind === "busy" ? busyLabel : saveLabel}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="mt-3 flex flex-col gap-2">
            {fields.map((f) => (
              <label key={f.key} className="block">
                <span className={`block ${FIELD_LABEL}`}>{f.label}</span>
                <input
                  type={f.type ?? "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={values[f.key] ?? ""}
                  onChange={(e) => {
                    setValues((cur) => ({ ...cur, [f.key]: e.target.value }));
                    setState({ kind: "idle" });
                  }}
                  placeholder={f.placeholder}
                  className={`${INPUT_BASE} ${f.mono ? "font-mono" : ""}`}
                />
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="submit" variant={buttonVariant} disabled={!ready || state.kind === "busy"}>
              {state.kind === "busy" ? busyLabel : saveLabel}
            </Button>
          </div>
        </>
      )}
      {state.kind === "error" && (
        <p role="alert" className="mt-2 text-small text-blunder">
          {state.message}
        </p>
      )}
    </form>
  );
}

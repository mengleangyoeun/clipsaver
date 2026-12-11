"use client";

import { useMemo, useRef } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Server,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { analyzeCookies } from "@/lib/cookies";

interface CookiesPanelProps {
  cookiesText: string;
  onChange: (text: string) => void;
  remember: boolean;
  onRememberChange: (remember: boolean) => void;
  serverCookies: boolean;
}

const EXPORT_STEPS = [
  "Open a private / incognito window and sign in to youtube.com.",
  "Use a “Get cookies.txt LOCALLY” extension (allow it in incognito) to export youtube.com cookies.",
  "Close the private window right away — otherwise YouTube rotates the cookies and they stop working.",
  "Upload the .txt file here.",
];

export function CookiesPanel({
  cookiesText,
  onChange,
  remember,
  onRememberChange,
  serverCookies,
}: CookiesPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const summary = useMemo(
    () => (cookiesText.trim() ? analyzeCookies(cookiesText) : null),
    [cookiesText]
  );

  return (
    <div className="space-y-3 rounded-xl border border-border/60 bg-muted/30 p-3.5 text-left">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-sm font-medium">YouTube cookies</p>
          <p className="text-xs text-muted-foreground">
            Only needed when YouTube blocks the server with a “not a bot”
            check. Sent only with your request, never stored on the server.
          </p>
        </div>
        {serverCookies && (
          <span className="inline-flex items-center gap-1 rounded-md bg-background/70 px-2 py-1 text-[11px] text-muted-foreground ring-1 ring-border">
            <Server className="size-3" />
            Server cookies configured
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept=".txt,text/plain"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void file.text().then(onChange);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fileRef.current?.click()}
          className="gap-1.5"
        >
          <FileUp className="size-3.5" />
          {cookiesText ? "Replace cookies.txt" : "Upload cookies.txt"}
        </Button>
        {cookiesText && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange("")}
            className="gap-1.5 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" />
            Remove
          </Button>
        )}
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => onRememberChange(e.target.checked)}
            className="size-3.5 accent-[var(--primary)]"
          />
          Remember on this device
        </label>
      </div>

      {summary && (
        <div
          className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
            summary.problem
              ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
              : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {summary.problem ? (
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
          )}
          <span>
            {summary.problem ??
              `Looks good — ${summary.youtube} YouTube cookies with a signed-in session.`}
            {summary.expired > 0 &&
              ` ${summary.expired} cookie${summary.expired === 1 ? " has" : "s have"} expired.`}
          </span>
        </div>
      )}

      <details className="group rounded-lg text-xs">
        <summary className="cursor-pointer list-none text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" />
            How do I get a cookies.txt that keeps working?
          </span>
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
          {EXPORT_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>

      <details className="text-xs">
        <summary className="cursor-pointer list-none text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          Paste cookie text instead
        </summary>
        <textarea
          aria-label="Cookies text"
          value={cookiesText}
          onChange={(e) => onChange(e.target.value)}
          rows={4}
          spellCheck={false}
          placeholder="# Netscape HTTP Cookie File"
          className="mt-2 w-full rounded-md border border-input bg-background/70 px-3 py-2 font-mono text-[11px] outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
        />
      </details>
    </div>
  );
}

"use client";

import { useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { analyzeCookies } from "@/lib/cookies";

interface CookiesPanelProps {
  cookiesText: string;
  onChange: (text: string) => void;
  remember: boolean;
  onRememberChange: (remember: boolean) => void;
  serverCookies: boolean;
  onClose: () => void;
  className?: string;
}

const EXPORT_STEPS = [
  "Open a private window and sign in to YouTube.",
  "In the same tab, go to youtube.com/robots.txt.",
  "Export cookies with the “Get cookies.txt LOCALLY” extension.",
  "Close the private window right away, then upload the file here.",
];

export function CookiesPanel({
  cookiesText,
  onChange,
  remember,
  onRememberChange,
  serverCookies,
  onClose,
  className = "",
}: CookiesPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const summary = useMemo(
    () => (cookiesText.trim() ? analyzeCookies(cookiesText) : null),
    [cookiesText]
  );

  return (
    <section
      aria-label="YouTube cookies"
      className={`${className} animate-in fade-in slide-in-from-top-1 space-y-4 rounded-2xl border bg-card p-4 text-left duration-200 sm:p-5`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium">YouTube cookies</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            Only needed if YouTube blocks a download. Sent with your request,
            never stored on the server.
            {serverCookies && " The server already has its own cookies set."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-[13px] text-muted-foreground hover:text-foreground"
        >
          Done
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
          variant="outline"
          onClick={() => fileRef.current?.click()}
          className="rounded-lg"
        >
          {cookiesText ? "Replace file" : "Upload cookies.txt"}
        </Button>
        {cookiesText && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[13px] text-muted-foreground hover:text-destructive"
          >
            Remove
          </button>
        )}
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-[13px] text-muted-foreground select-none">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => onRememberChange(e.target.checked)}
            className="size-3.5 accent-foreground"
          />
          Remember on this device
        </label>
      </div>

      {summary && (
        <p
          className={`text-[13px] ${
            summary.problem ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"
          }`}
        >
          {summary.problem ??
            `${summary.youtube} YouTube cookies loaded, signed in.`}
          {summary.expired > 0 &&
            ` ${summary.expired} ${summary.expired === 1 ? "has" : "have"} expired.`}
        </p>
      )}

      <details className="group text-[13px]">
        <summary className="cursor-pointer list-none text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          How to export cookies that keep working
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
          {EXPORT_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
    </section>
  );
}

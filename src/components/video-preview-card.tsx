"use client";

import { useMemo, useState } from "react";
import { ArrowDown, Check, ChevronRight, Film, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes, formatCount } from "@/lib/formatters";
import type {
  MediaFormat,
  MediaInfo,
  OutputContainer,
  QualityPreset,
  VideoContainer,
} from "@/lib/types";

interface VideoPreviewCardProps {
  info: MediaInfo;
  isStartingDownload: boolean;
  onDownloadPreset: (preset: QualityPreset, container: OutputContainer) => void;
  onDownloadFormat: (format: MediaFormat, container: OutputContainer) => void;
}

type Kind = "video" | "audio";

const RESOLUTION_NAMES: Record<string, string> = {
  "2160": "4K",
  "1440": "2K",
  "1080": "Full HD",
  "720": "HD",
  "480": "SD",
  "360": "Small",
};

function presetTitle(p: QualityPreset): string {
  if (p.id === "best") return "Best";
  if (p.id === "audio-mp3") return "MP3";
  if (p.id === "audio-m4a") return "M4A";
  return `${p.id}p`;
}

function presetDetail(p: QualityPreset): string {
  if (p.id === "best") return p.maxHeight ? `${p.maxHeight}p, original` : "Original";
  if (p.id === "audio-mp3") return "Plays everywhere";
  if (p.id === "audio-m4a") return "Original audio, smaller";
  const name = RESOLUTION_NAMES[p.id] ?? "";
  return p.fps && p.fps >= 50 ? `${name} · ${p.fps}fps` : name;
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
  stretch = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
  /** Fill the row on phones. */
  stretch?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`rounded-lg bg-muted p-0.5 ${
        stretch ? "flex w-full sm:inline-flex sm:w-auto" : "inline-flex self-start"
      }`}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`${stretch ? "flex-1 sm:flex-initial" : ""} rounded-md font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm sm:py-1.5"
            } ${
              active
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function VideoPreviewCard({
  info,
  isStartingDownload,
  onDownloadPreset,
  onDownloadFormat,
}: VideoPreviewCardProps) {
  const [kind, setKind] = useState<Kind>("video");
  const [container, setContainer] = useState<VideoContainer>("mp4");
  const [selected, setSelected] = useState<Record<Kind, string>>({
    video: "best",
    audio: "audio-mp3",
  });

  const presets = useMemo(
    () => info.presets.filter((p) => p.available && p.kind === kind),
    [info.presets, kind]
  );
  const active = presets.find((p) => p.id === selected[kind]) ?? presets[0];
  const targetContainer: OutputContainer =
    active?.kind === "audio" ? active.container : container;

  const meta = [
    info.uploader,
    info.isLive ? "Live" : info.durationString,
    info.viewCount != null ? `${formatCount(info.viewCount)} views` : null,
  ].filter(Boolean);

  const sizeLabel = active?.estimatedBytes ? formatBytes(active.estimatedBytes) : null;
  const download = () => active && onDownloadPreset(active, targetContainer);

  return (
    <>
      <section
        aria-label="Download options"
        className="animate-in fade-in slide-in-from-bottom-2 -mx-4 overflow-hidden border-y bg-card duration-300 sm:mx-0 sm:rounded-2xl sm:border lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
      >
        {/* Media: compact row on phones, large preview column on desktop */}
        <div className="flex gap-4 p-4 sm:p-5 lg:flex-col lg:gap-5 lg:border-r lg:p-6">
          <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-muted sm:w-44 lg:w-full lg:rounded-xl">
            {info.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={info.thumbnail}
                alt=""
                referrerPolicy="no-referrer"
                className="size-full object-cover"
              />
            ) : (
              <Film className="absolute inset-0 m-auto size-6 text-muted-foreground/50" />
            )}
            {info.durationString && !info.isLive && (
              <span className="absolute right-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums lg:right-2.5 lg:bottom-2.5 lg:text-xs">
                {info.durationString}
              </span>
            )}
          </div>
          <div className="min-w-0 py-0.5">
            <h2 className="line-clamp-3 text-[15px] leading-snug font-medium sm:text-base lg:line-clamp-2 lg:text-xl lg:leading-tight lg:tracking-tight">
              {info.title}
            </h2>
            <p className="mt-1.5 truncate text-[13px] text-muted-foreground lg:mt-2 lg:text-sm">
              {meta.filter((m) => m !== info.durationString).join(" · ")}
            </p>
            <a
              href={info.webpageUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 hidden text-sm text-muted-foreground hover:text-foreground hover:underline lg:inline-block"
            >
              Open original ↗
            </a>
          </div>
        </div>

        <div className="border-t lg:hidden" />

        {/* Options */}
        <div className="flex flex-col gap-4 p-4 sm:p-5 lg:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Segmented
              label="Download type"
              value={kind}
              onChange={setKind}
              stretch
              options={[
                { value: "video", label: "Video" },
                { value: "audio", label: "Audio" },
              ]}
            />
            {kind === "video" && (
              <Segmented
                label="File format"
                size="sm"
                value={container}
                onChange={setContainer}
                options={[
                  { value: "mp4", label: "MP4" },
                  { value: "mkv", label: "MKV" },
                  { value: "webm", label: "WebM" },
                ]}
              />
            )}
          </div>

          <div role="radiogroup" aria-label="Quality" className="-mx-1 space-y-0.5 sm:mx-0">
            {presets.map((p) => {
              const isActive = active?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => setSelected((s) => ({ ...s, [kind]: p.id }))}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-11 ${
                    isActive ? "bg-muted" : "hover:bg-muted/60 active:bg-muted/60"
                  }`}
                >
                  <span
                    className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border transition-colors sm:size-4 ${
                      isActive
                        ? "border-foreground bg-foreground text-background"
                        : "border-input"
                    }`}
                  >
                    {isActive && <Check className="size-2.5" strokeWidth={3.5} />}
                  </span>
                  <span className="w-14 text-[15px] font-medium tabular-nums sm:text-sm">
                    {presetTitle(p)}
                  </span>
                  <span className="flex-1 truncate text-[13px] text-muted-foreground">
                    {presetDetail(p)}
                  </span>
                  {p.estimatedBytes ? (
                    <span className="text-[13px] text-muted-foreground tabular-nums">
                      {formatBytes(p.estimatedBytes)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {active && (
            <Button
              size="lg"
              disabled={isStartingDownload}
              onClick={download}
              className="hidden h-11 w-full gap-2 rounded-xl text-sm md:flex"
            >
              {isStartingDownload ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ArrowDown className="size-4" />
              )}
              Download {presetTitle(active)} · {targetContainer.toUpperCase()}
              {sizeLabel && (
                <span className="font-normal opacity-60">· {sizeLabel}</span>
              )}
            </Button>
          )}

          <AllFormats
            formats={info.formats}
            container={container}
            disabled={isStartingDownload}
            onDownload={onDownloadFormat}
          />
        </div>
      </section>

      {/* Phones: download action pinned within thumb reach */}
      {active && (
        <>
          <div aria-hidden className="h-16 md:hidden" />
          <div className="animate-in slide-in-from-bottom-4 fixed inset-x-0 bottom-0 z-30 border-t bg-background/85 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl duration-300 md:hidden">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {presetTitle(active)} · {targetContainer.toUpperCase()}
                </p>
                <p className="truncate text-xs text-muted-foreground tabular-nums">
                  {sizeLabel ?? presetDetail(active)}
                </p>
              </div>
              <Button
                size="lg"
                disabled={isStartingDownload}
                onClick={download}
                className="h-11 gap-2 rounded-xl px-6 text-sm"
              >
                {isStartingDownload ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ArrowDown className="size-4" />
                )}
                Download
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function AllFormats({
  formats,
  container,
  disabled,
  onDownload,
}: {
  formats: MediaFormat[];
  container: VideoContainer;
  disabled: boolean;
  onDownload: (format: MediaFormat, container: OutputContainer) => void;
}) {
  if (formats.length === 0) return null;
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[13px] text-muted-foreground outline-none select-none hover:text-foreground focus-visible:underline [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
        All formats
        <span className="tabular-nums">({formats.length})</span>
      </summary>

      <ul className="mt-3 max-h-80 divide-y overflow-y-auto overscroll-contain rounded-xl border text-[13px]">
        {formats.map((f) => {
          const target: OutputContainer = f.hasVideo
            ? container
            : f.ext === "m4a" || f.ext === "opus" || f.ext === "mp3"
              ? (f.ext as OutputContainer)
              : "m4a";
          const quality = f.height
            ? `${f.height}p${f.fps && f.fps > 30 ? f.fps : ""}`
            : "Audio";
          const codecs = [f.vcodec, f.acodec].filter(Boolean).join(" + ");
          return (
            <li key={f.formatId} className="flex items-center gap-3 px-3 py-2">
              <span className="w-16 font-medium tabular-nums">{quality}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {f.ext.toUpperCase()}
                {codecs ? ` · ${codecs}` : ""}
                {f.hasVideo && !f.hasAudio ? " · adds audio" : ""}
              </span>
              <span className="hidden w-16 text-right text-muted-foreground tabular-nums sm:block">
                {formatBytes(f.filesize)}
              </span>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={disabled}
                aria-label={`Download ${quality} ${f.ext}`}
                onClick={() => onDownload(f, target)}
              >
                <ArrowDown className="size-3.5" />
              </Button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

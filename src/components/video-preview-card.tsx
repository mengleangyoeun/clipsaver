"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Film,
  Headphones,
  Loader2,
  Music,
  ListVideo,
  User,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatBytes,
  formatCount,
  formatUploadDate,
} from "@/lib/formatters";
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

export function VideoPreviewCard({
  info,
  isStartingDownload,
  onDownloadPreset,
  onDownloadFormat,
}: VideoPreviewCardProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    info.presets[0]?.id ?? "best"
  );
  const [videoContainer, setVideoContainer] = useState<VideoContainer>("mp4");
  const [formatFilter, setFormatFilter] = useState<
    "all" | "video" | "audio"
  >("all");

  const presets = useMemo(
    () => info.presets.filter((p) => p.available),
    [info.presets]
  );

  const activePreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) ?? presets[0],
    [presets, selectedPresetId]
  );

  const filteredFormats = useMemo(() => {
    if (formatFilter === "video") {
      return info.formats.filter((f) => f.hasVideo);
    }
    if (formatFilter === "audio") {
      return info.formats.filter((f) => f.hasAudio && !f.hasVideo);
    }
    return info.formats;
  }, [info.formats, formatFilter]);

  const uploadDateLabel = formatUploadDate(info.uploadDate);

  return (
    <Card className="overflow-hidden border-border/70 bg-card/70 shadow-xl backdrop-blur-sm">
      <div className="grid gap-0 lg:grid-cols-[360px_1fr]">
        {/* Left column: Thumbnail & metadata */}
        <div className="flex flex-col border-b border-border/60 bg-muted/20 lg:border-r lg:border-b-0">
          <div className="relative aspect-video w-full overflow-hidden bg-black/40">
            {info.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={info.thumbnail}
                alt={info.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                <Film className="size-10 opacity-40" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-8">
              <Badge
                variant="secondary"
                className="bg-black/75 text-white border-white/15 backdrop-blur-xs"
              >
                {info.extractor}
              </Badge>
              <Badge
                variant="secondary"
                className="gap-1 bg-black/75 font-mono text-white border-white/15 backdrop-blur-xs"
              >
                <Clock className="size-3" />
                {info.isLive ? "LIVE" : info.durationString}
              </Badge>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-4 p-5">
            <div className="space-y-2.5">
              <h2 className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight">
                {info.title}
              </h2>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {info.uploader && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
                    <User className="size-3.5 text-muted-foreground" />
                    {info.uploader}
                  </span>
                )}
                {info.viewCount != null && (
                  <span className="inline-flex items-center gap-1">
                    <Eye className="size-3.5" />
                    {formatCount(info.viewCount)} views
                  </span>
                )}
                {uploadDateLabel && <span>{uploadDateLabel}</span>}
              </div>

              {info.description && (
                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {info.description}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span className="font-mono">
                {info.formats.length} streams detected
              </span>
              <a
                href={info.webpageUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                Open source
                <ExternalLink className="size-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Right column: Quality & format selector */}
        <div className="flex flex-col">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div>
              <CardTitle className="text-base font-semibold">
                Choose quality
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Video and audio are merged automatically.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Format</span>
              <Select
                value={videoContainer}
                onValueChange={(value) => {
                  if (
                    value === "mp4" ||
                    value === "mkv" ||
                    value === "webm"
                  ) {
                    setVideoContainer(value);
                  }
                }}
              >
                <SelectTrigger className="w-[120px]" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mp4">MP4 (Best)</SelectItem>
                  <SelectItem value="mkv">MKV</SelectItem>
                  <SelectItem value="webm">WebM</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>

          <CardContent className="flex-1 p-5">
            <Tabs defaultValue="presets" className="space-y-4">
              <TabsList className="grid w-full max-w-[320px] grid-cols-2">
                <TabsTrigger value="presets" className="gap-1.5">
                  <ListVideo className="size-3.5" />
                  Quality
                </TabsTrigger>
                <TabsTrigger value="formats" className="gap-1.5">
                  <Film className="size-3.5" />
                  All streams ({info.formats.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="presets" className="space-y-4">
                <div
                  role="radiogroup"
                  aria-label="Download quality"
                  className="grid gap-2 sm:grid-cols-2"
                >
                  {presets.map((preset) => {
                    const isSelected = activePreset?.id === preset.id;
                    const targetContainer =
                      preset.kind === "audio"
                        ? preset.container
                        : videoContainer;

                    return (
                      <div key={preset.id} className="relative">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setSelectedPresetId(preset.id)}
                          className={`flex w-full min-w-0 flex-col gap-1 rounded-xl border p-3 pr-14 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
                            isSelected
                              ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                              : "border-border/70 bg-background/50 hover:border-border hover:bg-muted/40"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Badge
                              variant={isSelected ? "default" : "secondary"}
                              className="h-5 px-1.5 font-mono text-[10px]"
                            >
                              {preset.badge}
                            </Badge>
                            <span className="truncate text-sm font-medium">
                              {preset.label}
                            </span>
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1 uppercase">
                              {preset.kind === "audio" ? (
                                <Headphones className="size-3" />
                              ) : (
                                <Video className="size-3" />
                              )}
                              {targetContainer}
                            </span>
                            {preset.fps && preset.fps >= 50 && (
                              <span>{preset.fps}fps</span>
                            )}
                            {preset.estimatedBytes && (
                              <span className="font-mono text-foreground/75">
                                ~{formatBytes(preset.estimatedBytes)}
                              </span>
                            )}
                          </span>
                        </button>

                        <Button
                          size="icon"
                          variant={isSelected ? "default" : "secondary"}
                          disabled={isStartingDownload}
                          aria-label={`Download ${preset.label}`}
                          onClick={() => {
                            setSelectedPresetId(preset.id);
                            onDownloadPreset(preset, targetContainer);
                          }}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2"
                        >
                          {isStartingDownload && isSelected ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Download className="size-4" />
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </div>

                {activePreset && (
                  <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/95 p-3 shadow-lg backdrop-blur-md sm:static sm:bg-muted/30 sm:shadow-none">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <CheckCircle2 className="size-4 shrink-0 text-primary" />
                        <span className="truncate">{activePreset.label}</span>
                      </div>
                      <p className="hidden text-xs text-muted-foreground sm:block">
                        {activePreset.description}
                        {activePreset.codecSummary
                          ? ` · ${activePreset.codecSummary}`
                          : ""}
                      </p>
                      {activePreset.estimatedBytes ? (
                        <p className="font-mono text-[11px] text-muted-foreground sm:hidden">
                          ~{formatBytes(activePreset.estimatedBytes)} ·{" "}
                          {activePreset.kind === "audio"
                            ? activePreset.container
                            : videoContainer}
                        </p>
                      ) : null}
                    </div>

                    <Button
                      size="lg"
                      disabled={isStartingDownload}
                      className="h-10 shrink-0 gap-2 px-4 font-medium"
                      onClick={() =>
                        onDownloadPreset(
                          activePreset,
                          activePreset.kind === "audio"
                            ? activePreset.container
                            : videoContainer
                        )
                      }
                    >
                      {isStartingDownload ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Download className="size-4" />
                      )}
                      Download
                    </Button>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="formats" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(["all", "video", "audio"] as const).map((filter) => (
                      <Button
                        key={filter}
                        size="xs"
                        variant={formatFilter === filter ? "default" : "outline"}
                        onClick={() => setFormatFilter(filter)}
                        className="capitalize"
                      >
                        {filter === "all"
                          ? "All Streams"
                          : filter === "video"
                            ? "Video"
                            : "Audio Only"}
                      </Button>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Video-only streams auto-merge with best audio
                  </span>
                </div>

                <div className="max-h-[420px] space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                  {filteredFormats.map((fmt) => {
                    const targetContainer = fmt.hasVideo
                      ? videoContainer
                      : ((fmt.ext === "m4a" || fmt.ext === "opus" || fmt.ext === "mp3"
                          ? fmt.ext
                          : "m4a") as OutputContainer);

                    return (
                      <div
                        key={fmt.formatId}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-xs hover:bg-muted/40"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className="w-14 justify-center font-mono text-[10px]"
                          >
                            {fmt.formatId}
                          </Badge>
                          <span className="inline-flex items-center gap-1 font-medium">
                            {fmt.hasVideo ? (
                              <Video className="size-3.5 text-primary" />
                            ) : (
                              <Music className="size-3.5 text-emerald-400" />
                            )}
                            {fmt.height ? `${fmt.height}p` : fmt.resolution}
                            {fmt.fps && fmt.fps > 30 ? ` ${fmt.fps}fps` : ""}
                          </span>
                          <Badge variant="secondary" className="font-mono text-[10px] uppercase">
                            {fmt.ext}
                          </Badge>
                          <span className="text-muted-foreground">
                            {[fmt.vcodec, fmt.acodec].filter(Boolean).join(" / ") ||
                              fmt.formatNote ||
                              "Stream"}
                          </span>
                          {fmt.hasVideo && !fmt.hasAudio && (
                            <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-400">
                              +best audio
                            </span>
                          )}
                          {fmt.dynamicRange && fmt.dynamicRange !== "SDR" && (
                            <span className="rounded bg-purple-500/10 px-1.5 py-0.5 text-[10px] text-purple-300">
                              {fmt.dynamicRange}
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <span className="w-16 text-right font-mono text-muted-foreground">
                            {formatBytes(fmt.filesize)}
                          </span>
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={isStartingDownload}
                            onClick={() => onDownloadFormat(fmt, targetContainer)}
                            className="gap-1"
                          >
                            <Download className="size-3" />
                            Get
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </div>
      </div>
    </Card>
  );
}

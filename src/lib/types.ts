export type VideoContainer = "mp4" | "mkv" | "webm";
export type AudioContainer = "mp3" | "m4a" | "opus" | "wav";
export type OutputContainer = VideoContainer | AudioContainer;

export type QualityPresetId =
  | "best"
  | "2160"
  | "1440"
  | "1080"
  | "720"
  | "480"
  | "360"
  | "audio-mp3"
  | "audio-m4a";

export interface QualityPreset {
  id: QualityPresetId;
  label: string;
  badge: string;
  description: string;
  kind: "video" | "audio";
  maxHeight?: number;
  container: OutputContainer;
  estimatedBytes: number | null;
  available: boolean;
  fps?: number | null;
  codecSummary?: string;
}

export interface MediaFormat {
  formatId: string;
  ext: string;
  resolution: string;
  width: number | null;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  hasVideo: boolean;
  hasAudio: boolean;
  filesize: number | null;
  tbr: number | null;
  vbr: number | null;
  abr: number | null;
  formatNote: string | null;
  dynamicRange: string | null;
  protocol: string | null;
}

export interface MediaInfo {
  id: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  duration: number | null;
  durationString: string;
  uploader: string | null;
  channel: string | null;
  channelUrl: string | null;
  webpageUrl: string;
  originalUrl: string;
  extractor: string;
  viewCount: number | null;
  likeCount: number | null;
  uploadDate: string | null;
  isLive: boolean;
  presets: QualityPreset[];
  formats: MediaFormat[];
}

export type DownloadJobStatus =
  | "queued"
  | "starting"
  | "downloading"
  | "merging"
  | "completed"
  | "failed"
  | "cancelled";

export interface DownloadJob {
  id: string;
  url: string;
  title: string;
  thumbnail: string | null;
  extractor: string;
  qualityLabel: string;
  container: OutputContainer;
  status: DownloadJobStatus;
  stage: string;
  percent: number;
  speed: string | null;
  eta: string | null;
  downloadedBytes: number | null;
  totalBytes: number | null;
  filename: string | null;
  fileSize: number | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface StartDownloadRequest {
  url: string;
  title?: string;
  thumbnail?: string | null;
  extractor?: string;
  mode: "preset" | "format";
  presetId?: QualityPresetId;
  formatId?: string;
  container?: OutputContainer;
  qualityLabel?: string;
  cookiesText?: string;
}

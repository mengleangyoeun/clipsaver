import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { downloadManager } from "@/lib/download-manager";

const MIME_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".opus": "audio/opus",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
};

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await ctx.params;
  const info = downloadManager.getFileInfo(jobId);

  if (!info) {
    return new Response("File not ready or expired", { status: 404 });
  }

  try {
    const stat = await fsp.stat(info.filePath);
    const ext = path.extname(info.filename).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    const asciiFallback = info.filename.replace(/[^\x20-\x7E]/g, "_");
    const encodedName = encodeURIComponent(info.filename);

    const nodeStream = fs.createReadStream(info.filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(stat.size),
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("File is no longer available", { status: 404 });
  }
}

import { NextResponse } from "next/server";
import { downloadManager } from "@/lib/download-manager";
import type { StartDownloadRequest } from "@/lib/types";

export async function GET() {
  return NextResponse.json({ jobs: downloadManager.listJobs() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<StartDownloadRequest>;
    if (!body.url || typeof body.url !== "string") {
      return NextResponse.json(
        { error: "Video URL is required." },
        { status: 400 }
      );
    }

    const job = await downloadManager.startJob({
      url: body.url,
      title: body.title,
      thumbnail: body.thumbnail,
      extractor: body.extractor,
      mode: body.mode === "format" ? "format" : "preset",
      presetId: body.presetId ?? "best",
      formatId: body.formatId,
      container: body.container,
      qualityLabel: body.qualityLabel,
      cookiesText: body.cookiesText,
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unable to start download.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

import { NextResponse } from "next/server";
import { checkToolVersions } from "@/lib/ytdlp";

export const maxDuration = 30;

export async function GET() {
  const versions = await checkToolVersions();
  return NextResponse.json({
    ok: Boolean(versions.ytDlp && versions.ffmpeg),
    ...versions,
  });
}

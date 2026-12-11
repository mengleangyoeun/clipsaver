import { connection, NextResponse } from "next/server";
import { checkToolVersions } from "@/lib/ytdlp";

export const maxDuration = 30;

export async function GET() {
  // Read env/binaries per request, not once at build time.
  await connection();
  const versions = await checkToolVersions();
  return NextResponse.json({
    ok: Boolean(versions.ytDlp && versions.ffmpeg),
    ...versions,
  });
}

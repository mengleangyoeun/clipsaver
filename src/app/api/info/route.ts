import { NextResponse } from "next/server";
import { fetchMediaInfo } from "@/lib/ytdlp";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      url?: unknown;
      cookiesText?: unknown;
    };

    if (typeof body.url !== "string") {
      return NextResponse.json(
        { error: "Please provide a valid video URL." },
        { status: 400 }
      );
    }

    const cookiesText =
      typeof body.cookiesText === "string" ? body.cookiesText : undefined;

    const info = await fetchMediaInfo(body.url, cookiesText);
    return NextResponse.json(info);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to inspect video URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

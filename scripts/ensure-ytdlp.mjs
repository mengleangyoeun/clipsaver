import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const TARGET_PATH = path.join(process.cwd(), "bin", "yt-dlp");
const LINUX_BINARY_URL =
  "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux";

async function main() {
  if (process.platform !== "linux" || process.arch !== "x64") {
    console.log(
      `[ensure-ytdlp] Skipping Linux x64 binary download on ${process.platform}/${process.arch}`
    );
    return;
  }

  if (fs.existsSync(TARGET_PATH)) {
    const stat = await fsp.stat(TARGET_PATH);
    if (stat.size > 1_000_000) {
      await fsp.chmod(TARGET_PATH, 0o755);
      console.log(`[ensure-ytdlp] Found existing ${TARGET_PATH}`);
      return;
    }
  }

  console.log(`[ensure-ytdlp] Downloading yt-dlp_linux to ${TARGET_PATH}...`);
  await fsp.mkdir(path.dirname(TARGET_PATH), { recursive: true });
  const res = await fetch(LINUX_BINARY_URL, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Failed to download yt-dlp_linux: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await fsp.writeFile(TARGET_PATH, buf, { mode: 0o755 });
  await fsp.chmod(TARGET_PATH, 0o755);
  console.log(`[ensure-ytdlp] Downloaded ${(buf.length / 1024 / 1024).toFixed(1)} MB`);
}

main().catch((err) => {
  console.warn("[ensure-ytdlp] Warning:", err instanceof Error ? err.message : err);
});

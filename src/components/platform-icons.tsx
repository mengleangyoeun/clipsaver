import {
  siFacebook,
  siInstagram,
  siReddit,
  siSoundcloud,
  siTiktok,
  siVimeo,
  siX,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";

const PLATFORMS: SimpleIcon[] = [
  siYoutube,
  siTiktok,
  siInstagram,
  siFacebook,
  siX,
  siReddit,
  siVimeo,
  siSoundcloud,
];

/** Near-black brand colors (X, TikTok) would vanish in dark mode on hover. */
function hoverColor(hex: string): string | undefined {
  const n = parseInt(hex, 16);
  const luminance =
    (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) /
    255;
  return luminance < 0.2 ? undefined : `#${hex}`;
}

export function PlatformIcons({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3.5 sm:gap-5 ${className}`}>
      <ul aria-label="Supported sites" className="flex items-center gap-3.5 sm:gap-5">
        {PLATFORMS.map((icon) => {
          const brand = hoverColor(icon.hex);
          return (
            <li key={icon.slug}>
              <svg
                role="img"
                viewBox="0 0 24 24"
                aria-label={icon.title}
                className="size-[18px] fill-muted-foreground/70 transition-colors duration-200 hover:fill-(--brand)"
                style={{ "--brand": brand ?? "var(--foreground)" } as React.CSSProperties}
              >
                <title>{icon.title}</title>
                <path d={icon.path} />
              </svg>
            </li>
          );
        })}
      </ul>
      <span className="text-[13px] whitespace-nowrap text-muted-foreground">+1,000 more</span>
    </div>
  );
}

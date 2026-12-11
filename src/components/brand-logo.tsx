/** Monochrome mark: a frame with a downward arrow. Inherits text color. */
export function BrandLogo({ className = "size-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="6.5" fill="currentColor" />
      <path
        d="M12 6.75v8.5m0 0 3.5-3.5M12 15.25l-3.5-3.5M7.5 17.75h9"
        className="stroke-background"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

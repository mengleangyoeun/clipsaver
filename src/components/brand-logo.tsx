export function BrandLogo({ className = "size-8" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="clipsaver-logo-grad"
          x1="8"
          y1="6"
          x2="56"
          y2="58"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="50%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#ec4899" />
        </linearGradient>
      </defs>
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="16"
        fill="url(#clipsaver-logo-grad)"
      />
      <rect
        x="6"
        y="6"
        width="52"
        height="52"
        rx="14"
        stroke="white"
        strokeOpacity="0.2"
        strokeWidth="1.5"
      />
      <path
        d="M25.5 18.5C25.5 17.1 27.1 16.3 28.3 17.1L43.2 26.9C44.2 27.6 44.2 29.1 43.2 29.8L28.3 39.6C27.1 40.4 25.5 39.6 25.5 38.2V18.5Z"
        fill="white"
        fillOpacity="0.95"
      />
      <path
        d="M20 45.5H44M32 37.5V45.5M32 45.5L26.5 40.5M32 45.5L37.5 40.5"
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

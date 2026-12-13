/** The summoning mark as an icon: a star in a ring, drawn like the line icons beside it. */
export function PentagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10.25" />
      <path d="M12 2.5 17.58 19.69 2.96 9.06H21.04L6.42 19.69Z" />
    </svg>
  );
}

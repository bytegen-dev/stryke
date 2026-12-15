/** The summoning mark as an icon: a star in a ring, drawn like the line icons beside it. */
export function PentagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10.25" />
      <path d="M12 21.5 17.58 4.31 2.96 14.94H21.04L6.42 4.31Z" />
    </svg>
  );
}

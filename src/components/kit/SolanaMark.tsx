import { useId } from "react";

/** The Solana mark: three slanted bars in its green-to-purple gradient. */
export function SolanaMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 398 312" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="312" x2="398" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#9945FF" />
          <stop offset="0.5" stopColor="#5497D5" />
          <stop offset="1" stopColor="#19FB9B" />
        </linearGradient>
      </defs>
      <g fill={`url(#${id})`}>
        <path d="M65 238c2-2 6-4 9-4h317c6 0 9 7 5 11l-63 63c-2 2-6 4-9 4H7c-6 0-9-7-5-11l63-63z" />
        <path d="M65 4c2-3 6-4 9-4h317c6 0 9 7 5 11l-63 63c-2 2-6 4-9 4H7c-6 0-9-7-5-11L65 4z" />
        <path d="M333 120c-2-2-6-4-9-4H7c-6 0-9 7-5 11l63 63c2 2 6 4 9 4h317c6 0 9-7 5-11l-63-63z" />
      </g>
    </svg>
  );
}

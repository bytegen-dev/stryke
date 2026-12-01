"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Lets what is inside change height without the box around it jumping: the height follows the content and eases to each new one (and not at all with reduced motion). It is for the
 * inside of a dialog, so it takes back the dialog's own padding with a negative margin and puts it inside again, which keeps what is drawn just outside a button (its edge and glow)
 * from being cut off at the clip.
 */
export function SmoothHeight({ children }: { children: React.ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <div style={height === null ? undefined : { height }} className="-m-5 overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none sm:-m-6">
      <div ref={inner} className="flex flex-col gap-[inherit] p-5 sm:p-6">
        {children}
      </div>
    </div>
  );
}

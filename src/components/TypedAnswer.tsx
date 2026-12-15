"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MarkdownBlocks } from "@/components/AgentMarkdown";
import { blocksLength, parseMarkdown, truncateBlocks } from "@/lib/agent/markdown.ts";
import { motionReduced } from "@/lib/settings.ts";

/** About how long each character takes, and the longest an answer is typed for: a long answer types faster rather than making the person wait. */
const MS_PER_CHAR = 12;
const MAX_MS = 5_000;
const MIN_MS = 500;
/** An answer older than this when it first appears (the chat was closed, or the conversation was opened again) is shown whole, not typed. */
const FRESH_MS = 1_500;

/**
 * A box whose height follows its content, smoothly: as lines are added the box grows to hold them instead of jumping. `onGrow` is told each time the content changes size
 * (so a chat can keep the end in view).
 */
export function GrowBox({ children, onGrow }: { children: React.ReactNode; onGrow?: () => void }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const grow = useRef(onGrow);
  useEffect(() => {
    grow.current = onGrow;
  });
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      setHeight(el.offsetHeight);
      grow.current?.();
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div style={height === null ? undefined : { height }} className="overflow-hidden transition-[height] duration-200 ease-out motion-reduce:transition-none">
      <div ref={inner}>{children}</div>
    </div>
  );
}

/**
 * A CoTrader's answer that types itself in, counting the characters of the text and not its markup, so a bold phrase half typed is half of a bold phrase and no stray
 * asterisks show. How far it has got comes from the time since the answer arrived (`at`), so it carries on from the right place if the chat is closed and opened again, and an
 * answer that is already old, or reduced motion, shows whole. The box around it grows line by line as it types.
 */
export function TypedAnswer({ text, at, onGrow }: { text: string; at: number; onGrow?: () => void }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const total = useMemo(() => blocksLength(blocks), [blocks]);
  const duration = Math.min(MAX_MS, Math.max(MIN_MS, total * MS_PER_CHAR));
  // Whole at once if it is old when first seen, or motion is reduced.
  const [whole] = useState(() => motionReduced() || Date.now() - at > FRESH_MS);
  const [now, setNow] = useState(() => Date.now());
  const elapsed = now - at;
  const typing = !whole && elapsed < duration;

  useEffect(() => {
    if (!typing) return;
    let frame = 0;
    const tick = () => {
      setNow(Date.now());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [typing]);

  const shown = typing ? truncateBlocks(blocks, Math.floor((elapsed / duration) * total)) : blocks;
  return (
    <GrowBox onGrow={onGrow}>
      <MarkdownBlocks blocks={shown} />
    </GrowBox>
  );
}

/**
 * An answer still arriving, typed in as it comes: words land in clumps, and this lets them out a few characters a frame, faster the further behind it is, so it never
 * trails far. `onShown` is told how many characters are out, so the finished answer can wait for the typing to end. With motion reduced it shows as it arrives.
 */
export function LiveAnswer({ text, onShown, onGrow }: { text: string; onShown: (count: number) => void; onGrow?: () => void }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const total = useMemo(() => blocksLength(blocks), [blocks]);
  const [still] = useState(() => motionReduced());
  const [count, setCount] = useState(0);
  const at = useRef(0);
  useEffect(() => {
    if (still) {
      onShown(total);
      return;
    }
    let frame = 0;
    let before = performance.now();
    const tick = (time: number) => {
      const passed = Math.max(0, time - before);
      before = time;
      at.current = Math.min(total, at.current + Math.max(passed / MS_PER_CHAR, ((total - at.current) * passed) / 600));
      const out = Math.floor(at.current);
      onShown(out);
      setCount(out);
      if (at.current < total) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [total, still, onShown]);
  return (
    <GrowBox onGrow={onGrow}>
      <MarkdownBlocks blocks={still ? blocks : truncateBlocks(blocks, count)} />
    </GrowBox>
  );
}

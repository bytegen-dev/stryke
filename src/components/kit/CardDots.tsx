"use client";

import { useEffect, useRef } from "react";
import { motionReduced } from "@/lib/settings.ts";

/** Replay's figure-card texture: the site's dots, very faint and still, fading out from the top right corner so they never compete with the words. */
const MASK = "linear-gradient(205deg, #000 0%, rgb(0 0 0 / 0.35) 32%, transparent 62%)";
/** The light under the pointer: the same dots, brighter, in a soft circle centred on --sx / --sy. */
const SPOT = "radial-gradient(circle 180px at var(--sx, 50%) var(--sy, 50%), #000 0%, rgb(0 0 0 / 0.45) 45%, transparent 100%)";

/**
 * A card's dotted background, as Replay's figure cards wear it, that answers the pointer: while a mouse is over the card a pool of light on the same dots glides to the
 * pointer and follows it (as on Replay's landing page), and fades when it leaves. Both layers are clipped to the card's cut corners. The card needs `position: relative`
 * and its content above these layers. Touch screens and reduced motion keep the still texture only.
 */
export function CardDots() {
  const spot = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = spot.current;
    const card = el?.parentElement;
    if (!el || !card || motionReduced()) return;
    let hovering = false;
    let frame = 0;
    let cx = 0;
    let cy = 0;
    let tx = 0;
    let ty = 0;
    const place = () => {
      el.style.setProperty("--sx", `${cx.toFixed(1)}px`);
      el.style.setProperty("--sy", `${cy.toFixed(1)}px`);
    };
    const tick = () => {
      cx += (tx - cx) * 0.085;
      cy += (ty - cy) * 0.085;
      place();
      frame = hovering ? requestAnimationFrame(tick) : 0;
    };
    const local = (e: PointerEvent) => {
      const r = card.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const p = local(e);
      tx = p.x;
      ty = p.y;
      if (!hovering) {
        // Starts at the pointer, so it does not slide in from a corner.
        cx = p.x;
        cy = p.y;
        place();
        hovering = true;
        el.style.opacity = "0.25";
        if (!frame) frame = requestAnimationFrame(tick);
      }
    };
    const leave = () => {
      hovering = false;
      el.style.opacity = "0";
    };
    card.addEventListener("pointerenter", move);
    card.addEventListener("pointermove", move);
    card.addEventListener("pointerleave", leave);
    return () => {
      card.removeEventListener("pointerenter", move);
      card.removeEventListener("pointermove", move);
      card.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <span aria-hidden className="tex-layer" style={{ opacity: 0.13, animation: "none", maskImage: MASK, WebkitMaskImage: MASK }} />
      <span ref={spot} aria-hidden className="tex-layer" style={{ opacity: 0, animation: "none", transition: "opacity 0.6s ease", maskImage: SPOT, WebkitMaskImage: SPOT }} />
    </>
  );
}

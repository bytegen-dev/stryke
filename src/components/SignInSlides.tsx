"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mark3d } from "@/components/Mark3d";
import { FloorMorph } from "@/components/FloorMorph";

/** The further pictures of an accent that has more than one, shown in turn after the one in .signin-art. To add one, put it in public/signin and name it here. */
const MORE: Record<string, string[]> = {
  mint: ["/signin/mint-2.jpg"],
  amber: ["/signin/amber-2.jpg"],
  pink: ["/signin/pink.jpg"],
  red: ["/signin/red.jpg"],
  ice: ["/signin/ice-2.jpg"],
  sky: ["/signin/sky-2.jpg"],
};
const EVERY = 14_000;
/** How many times the pictures go round before the logo's turn (the pentagram, and Summon in the headline). */
const ROUNDS = 3;
/** How long the logo, the last turn, stays up. */
const LOGO = 10_000;
/** The flight from the small logo to the big one, and back. What is left of LOGO is one full turn (.mark-spin), so it is face on again when it leaves. */
const FLIGHT = 1_400;

/** The accent can be changed on this very screen; mint is the one with no attribute. */
const onAccent = (change: () => void) => {
  const watch = new MutationObserver(change);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] });
  return () => watch.disconnect();
};
const accentNow = () => document.documentElement.dataset.accent ?? "mint";

export function SignInSlides() {
  const accent = useSyncExternalStore(onAccent, accentNow, () => "mint");
  // Keyed, so a newly chosen accent starts from its own first picture.
  return <Slides key={accent} more={MORE[accent]} />;
}

/** Zooms and fades an accent's sign-in pictures into one another, and after a few rounds of them shows the turning logo, then starts over. A click on the panel goes to the next. With motion reduced, only a click changes it. */
function Slides({ more = [] }: { more?: string[] }) {
  const [at, setAt] = useState(0);
  const marker = useRef<HTMLSpanElement>(null);
  // The picture underneath and then the further ones, ROUNDS times over, then the logo.
  const pictures = more.length + 1;
  const turn = at % (pictures * ROUNDS + 1);
  const logo = turn === pictures * ROUNDS;
  // Which picture is up; none during the logo's turn.
  const shownPicture = logo ? -1 : turn % pictures;

  useEffect(() => {
    const panel = marker.current?.parentElement;
    if (!panel) return;
    const next = () => setAt((n) => n + 1);
    panel.style.cursor = "pointer";
    panel.addEventListener("click", next);
    return () => {
      panel.removeEventListener("click", next);
      panel.style.cursor = "";
    };
  }, []);
  // A timer for each turn, so a picture just chosen by a click gets its full time.
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    if (still) return;
    const timer = window.setTimeout(() => setAt((n) => n + 1), logo ? LOGO : EVERY);
    return () => window.clearTimeout(timer);
  }, [at, logo]);
  // The first picture leaves the same way the others do, so it zooms away as the next comes in.
  useEffect(() => {
    const first = marker.current?.parentElement?.querySelector(".signin-art");
    first?.toggleAttribute("data-off", shownPicture !== 0);
    marker.current?.parentElement?.toggleAttribute("data-logo", logo);
    return () => first?.removeAttribute("data-off");
  }, [shownPicture, logo]);

  // The small logo grows into the big one and flies to the middle, and goes back the same way.
  const big = useRef<HTMLSpanElement>(null);
  const shown = useRef(false);
  const plain = useRef<HTMLSpanElement>(null);
  const metal = useRef<HTMLSpanElement>(null);
  // Turning and bobbing wait until it has arrived: in flight it is face on and still, so it lines up with the small one at both ends.
  // Kept as the turn it landed on, so it is never true of a later one.
  const [landedAt, setLandedAt] = useState(-1);
  const landed = landedAt === at;
  useEffect(() => {
    const el = big.current;
    // On a narrow screen there is no mark by the title (it is not drawn), so it flies out of the one at the top of the page instead.
    const screen = marker.current?.parentElement?.parentElement;
    // Asked for one at a time: a single query would answer in page order, and the one at the top comes first.
    const small = [".signin-mark", ".signin-home"].map((name) => screen?.querySelector<HTMLElement | SVGElement>(name)).find((m) => m && m.getBoundingClientRect().width > 0);
    if (!el || logo === shown.current) return;
    shown.current = logo;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return;
    [el, plain.current, metal.current].forEach((x) => x?.getAnimations().forEach((a) => a.cancel()));
    const to = el.getBoundingClientRect();
    const from = small?.getBoundingClientRect();
    const away = from?.width ? `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${from.width / to.width})` : "scale(0.6)";
    const frames = [
      { transform: away, opacity: from?.width ? 1 : 0 },
      { transform: "none", opacity: 1 },
    ];
    // There is only ever one of the two on screen.
    if (small) small.style.visibility = "hidden";
    const timing = { duration: FLIGHT, easing: "cubic-bezier(0.65, 0, 0.25, 1)", fill: "forwards" as const };
    const flight = el.animate(logo ? frames : [...frames].reverse(), timing);
    // It leaves as the flat white mark it was and turns to metal on the way, so there is no swap at either end.
    plain.current?.animate({ opacity: logo ? [1, 0] : [0, 1] }, timing);
    metal.current?.animate({ opacity: logo ? [0, 1] : [1, 0] }, timing);
    flight.onfinish = () => {
      if (logo) return setLandedAt(at);
      if (small) small.style.visibility = "";
      flight.cancel();
    };
  }, [logo, at]);

  return (
    <>
      <span ref={marker} hidden />
      <FloorMorph on={logo} duration={FLIGHT} />
      {more.map((src, i) => <span key={src} aria-hidden data-on={shownPicture === i + 1 || undefined} className="signin-slide pointer-events-none" style={{ backgroundImage: `url(${src})` }} />)}
      {/* Above the shade and the blurs, in the middle of the panel, standing on a pentagram seen in perspective. The words step aside for it (globals.css). */}
      <span aria-hidden data-on={logo || undefined} className="signin-altar pointer-events-none">
        <span className="relative block size-44 -translate-y-[18%] lg:size-64">
          <span className="altar-stage absolute inset-0">
          <span className="pentagram-floor">
            {/* Points round the outer ring, for the edge's pulses to land on (PulseMorph). Clockwise from the far side. */}
            {Array.from({ length: 72 }, (_, i) => (
              <span key={i} className="pentagram-mark absolute size-0" style={{ left: `${(50 + 48 * Math.sin((i / 72) * 2 * Math.PI)).toFixed(3)}%`, top: `${(50 - 48 * Math.cos((i / 72) * 2 * Math.PI)).toFixed(3)}%` }} />
            ))}
            <span className="pentagram-turn">
              {["pentagram-ghost-a", "pentagram-ghost-b", "pentagram-line"].map((layer) => (
                <svg key={layer} viewBox="-50 -50 100 100" className={`absolute inset-0 size-full ${layer}`} fill="none" stroke="currentColor" strokeLinejoin="round">
                  <circle r="48" strokeWidth="0.55" />
                  <circle r="40.5" strokeWidth="0.3" />
                  {/* The five points joined every other one. */}
                  <path d="M0 -40.5 L23.8 32.8 L-38.5 -12.5 L38.5 -12.5 L-23.8 32.8 Z" strokeWidth="0.7" />
                  <circle r="12.5" strokeWidth="0.3" />
                </svg>
              ))}
            </span>
            {/* The address round the band between the two circles, going the other way, lettered as the landing page's ring is. */}
            <svg viewBox="-50 -50 100 100" className="pentagram-runes absolute inset-0 size-full font-mono">
              <path id="address-ring" d="M0 -43 A43 43 0 1 1 -0.1 -43" fill="none" />
              <text fontSize="4.2" fill="currentColor">
                <textPath href="#address-ring" textLength="270">
                  {"stryke.markets ✦ ".repeat(6)}
                </textPath>
              </text>
            </svg>
          </span>
          <span className="altar-pool" />
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className="altar-ember" style={{ left: `${8 + ((i * 37) % 84)}%`, animationDelay: `${-((i * 13) % 37) / 8}s`, animationDuration: `${3.2 + ((i * 7) % 11) / 5}s` }} />
          ))}
          </span>
          <span ref={big} className="altar-mark absolute inset-0">
            <span className={`absolute inset-0 ${logo && landed ? "altar-float" : ""}`}>
              <span ref={metal} className="absolute inset-0">
                <Mark3d className="size-full text-white" spin={logo && landed} solid />
              </span>
              <span ref={plain} className="absolute inset-0 opacity-0">
                <Mark3d className="size-full text-white max-lg:text-primary" />
              </span>
            </span>
          </span>
        </span>
      </span>
    </>
  );
}

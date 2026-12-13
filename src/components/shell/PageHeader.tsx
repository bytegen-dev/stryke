import { Info } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Hint } from "@/components/Hint";
import { ScrambleText } from "@/components/kit/ScrambleText";
import { SpotlightText } from "@/components/SpotlightText";

/** The top of a screen inside the app: its name, and one line saying what it is for. The name scrambles in when the screen opens (a name can also be a node, such as a title that swipes between two words), and the line brightens around the pointer, as Replay's headings and descriptions do. A line that has to wrap is balanced, so the second line is never left with a single word. */
export function PageHeader({ title, children, href, action, learnMore, guide, info }: { title: React.ReactNode; children?: string; /** Where an <a>…</a> in the line goes. */ href?: string; /** A "Learn more" link to the docs, after the line. */ learnMore?: string; /** Opens the screen's own guide, from a "How it works" link after the line. */ guide?: () => void; /** Small print for the screen, in a tooltip from an info icon after the line. */ info?: string; /** A button for the screen's main thing, at the right of the title (below it on a narrow screen). */ action?: React.ReactNode }) {
  const t = useTranslations("shell");
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">{typeof title === "string" ? <ScrambleText text={title} /> : title}</h1>
      {children && (
        <div className="flex max-w-3xl flex-col">
          {/* A line break in the text starts a new line. */}
          {children.split("\n").map((line, i, all) => (
            <div key={i} className="flex flex-wrap items-baseline gap-x-2">
              {href && line.includes("<a>") ? (
                <p className="text-sm leading-relaxed text-muted-foreground [text-wrap:balance]">
                  {line.split(/<a>|<\/a>/).map((part, k) => (k % 2 ? <Link key={k} href={href} className="text-foreground underline-offset-4 hover:underline">{part}</Link> : part))}
                </p>
              ) : <SpotlightText text={line} className="text-sm leading-relaxed text-muted-foreground [text-wrap:balance]" />}
              {i === all.length - 1 && info && (
                <Hint text={info} className="inline-flex self-center text-muted-foreground no-underline hover:text-foreground">
                  <Info className="size-4" aria-label={info} />
                </Hint>
              )}
              {i === all.length - 1 && learnMore && (
                <a href={learnMore} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-primary underline underline-offset-4 hover:opacity-80">
                  {t("learnMore")}<span className="sr-only"> {t("newTabSr")}</span>
                </a>
              )}
              {i === all.length - 1 && guide && (
                <button type="button" onClick={guide} className="text-sm font-bold text-primary underline underline-offset-4 hover:opacity-80">
                  {t("howItWorks")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
    {action}
    </div>
  );
}

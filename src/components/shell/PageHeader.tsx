import { ScrambleText } from "@/components/kit/ScrambleText";
import { SpotlightText } from "@/components/SpotlightText";

/** The top of a screen inside the app: its name, and one line saying what it is for. The name scrambles in when the screen opens (a name can also be a node, such as a title that swipes between two words), and the line brightens around the pointer, as Replay's headings and descriptions do. A line that has to wrap is balanced, so the second line is never left with a single word. */
export function PageHeader({ title, children }: { title: React.ReactNode; children?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">{typeof title === "string" ? <ScrambleText text={title} /> : title}</h1>
      {children && <SpotlightText text={children} className="max-w-2xl text-sm leading-relaxed text-muted-foreground [text-wrap:balance]" />}
    </div>
  );
}

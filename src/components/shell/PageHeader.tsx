import { SpotlightText } from "@/components/SpotlightText";

/** The top of a screen inside the app: its name, and one line saying what it is for. The line brightens around the pointer, as Replay's descriptions do. */
export function PageHeader({ title, children }: { title: string; children?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">{title}</h1>
      {children && <SpotlightText text={children} className="max-w-2xl text-sm leading-relaxed text-muted-foreground" />}
    </div>
  );
}

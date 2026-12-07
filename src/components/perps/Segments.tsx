import { cn } from "@/lib/utils";

/** A small segmented control: one outer border, thin dividers, the chosen one filled. */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; text: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex items-stretch divide-x divide-border border border-border">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)} className={cn("h-8 px-2.5 text-xs font-bold whitespace-nowrap transition-[color,background-color,transform] active:scale-95", value === o.id ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
          {o.text}
        </button>
      ))}
    </div>
  );
}

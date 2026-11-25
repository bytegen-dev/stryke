/** The top of a screen inside the app: its name, and one line on what it is for. */
export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">{title}</h1>
      {children && <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{children}</p>}
    </div>
  );
}

import { cn } from "@/lib/utils";

/** A grey block that pulses where something is about to appear. Replay's own, square and a little brighter so it can be seen on a dark card. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="skeleton" className={cn("animate-pulse rounded-none bg-foreground/10", className)} {...props} />;
}

export { Skeleton };

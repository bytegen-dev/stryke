import { BrandMark } from "@/components/BrandMark";
import { ConnectButton } from "@/components/ConnectButton";

/** What a visitor sees until they sign in: one centred panel with the name, one sentence, and the ways in. */
export function SignInScreen() {
  return (
    <main className="relative flex min-h-dvh w-full flex-1 items-center justify-center px-4 py-10 sm:px-6">
      <div className="pointer-events-none absolute inset-0" aria-hidden style={{ background: "radial-gradient(ellipse 60% 50% at 50% 40%, var(--glow-a), transparent 70%)" }} />
      <div className="cut-card pulse-ring relative flex w-full max-w-md flex-col gap-8 border border-border bg-card px-6 py-9 sm:px-9 sm:py-11">
        <div className="flex justify-center">
          <BrandMark size={56} priority className="size-12 object-contain" />
        </div>
        <div className="flex flex-col gap-2 text-center">
          <h1 className="font-heading text-3xl font-medium tracking-tight">Manage your co-trader</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">Sign in to set its rules, see what it is watching, and read what it has told you.</p>
        </div>
        <div className="flex justify-center">
          <ConnectButton variant="screen" align="start" className="items-center" />
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Secured by{" "}
          <a href="https://www.privy.io" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4 hover:text-primary">
            Privy
          </a>
        </p>
      </div>
    </main>
  );
}

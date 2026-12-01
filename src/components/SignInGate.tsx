import { ConnectButton } from "@/components/ConnectButton";

/** What a page shows in place of its content while nobody is signed in. */
export function SignInGate({ text = "Connect first, so your wallets, rules and alerts are kept for you." }: { text?: string }) {
  return (
    <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
      <h2 className="text-lg font-bold">Connect to continue</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
      <ConnectButton align="start" />
    </section>
  );
}

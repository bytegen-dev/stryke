import { BrandMark } from "@/components/BrandMark";
import { GithubIcon, XIcon } from "@/components/BrandIcons";
import { ConnectButton } from "@/components/ConnectButton";
import { BookOpen } from "lucide-react";
import { DOCS, DOC_PAGES, REPO_URL } from "@/lib/links.ts";

/** What a visitor sees until they sign in: one centred panel with the name, one sentence, and the ways in. */
export function SignInScreen() {
  return (
    <main className="relative flex min-h-dvh w-full flex-1 flex-col px-4 sm:px-6">
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 60% 50% at 50% 40%, var(--glow-a), transparent 70%)",
        }}
      />
      <section className="relative z-10 flex flex-1 items-center justify-center py-10">
        <div className="cut-card pulse-ring relative flex w-full max-w-md flex-col gap-8 border border-border bg-card px-6 py-9 sm:px-9 sm:py-11">
          <div className="flex items-center justify-center">
            <span className="group/logo inline-flex">
              <BrandMark size={56} priority className="size-12 object-contain transition-transform duration-300 group-hover/logo:-rotate-6" />
            </span>
          </div>
          <div className="flex flex-col gap-2 text-center">
            <h1 className="font-heading text-3xl font-medium tracking-tight">
              Sign in to Replay
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Manage your wallets and CoTraders, follow each signal, and act by
              your own rules.
            </p>
          </div>
          <div className="flex justify-center">
            <ConnectButton
              variant="screen"
              align="start"
              className="items-center"
            />
          </div>
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-muted-foreground">
            <a
              href={DOC_PAGES.safety}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold underline underline-offset-4 hover:text-primary"
            >
              Is this safe? Read the docs
            </a>
            <span aria-hidden>·</span>
            <span>
              Secured by{" "}
              <a
                href="https://www.privy.io"
                target="_blank"
                rel="noreferrer"
                className="font-bold underline underline-offset-4 hover:text-primary"
              >
                Privy
              </a>
            </span>
          </p>
        </div>
      </section>
      <footer className="relative z-10 mx-auto w-full max-w-5xl pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div
          aria-hidden
          className="h-px w-full bg-gradient-to-r from-transparent via-border/70 to-transparent"
        />
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 pt-3">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Replay
          </p>
          <nav
            aria-label="External links"
            className="flex items-center gap-2 sm:gap-4"
          >
            <a
              href={DOCS}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              aria-label="Docs (opens in a new tab)"
            >
              <BookOpen className="size-4" aria-hidden />{" "}
              <span className="hidden md:flex">Docs</span>
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              aria-label="GitHub (opens in a new tab)"
            >
              <GithubIcon className="size-4" />{" "}
              <span className="hidden md:flex">GitHub</span>
            </a>
            <a
              href="https://x.com/bytegen_dev"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              aria-label="X (opens in a new tab)"
            >
              <XIcon className="size-4" />{" "}
              <span className="hidden md:flex">X/Twitter</span>
            </a>
          </nav>
        </div>
      </footer>
    </main>
  );
}

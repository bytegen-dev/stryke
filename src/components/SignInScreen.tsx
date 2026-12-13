import { useTranslations } from "next-intl";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import { GithubIcon, XIcon } from "@/components/BrandIcons";
import { ConnectButton } from "@/components/ConnectButton";
import { LanguagePicker } from "@/components/LanguagePicker";
import { PentagramField } from "@/components/PentagramField";
import { BookOpen } from "lucide-react";
import { DOCS, REPO_URL } from "@/lib/links.ts";

/** What a visitor sees until they sign in: the ways in on the left, and on a wide screen a panel in the theme's colour on the right. */
export function SignInScreen() {
  const t = useTranslations("signin");
  return (
    <main className="grid min-h-dvh w-full flex-1 gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="relative isolate flex min-w-0 flex-col px-2 py-2 sm:px-6">
        <PentagramField />
        <div className="flex items-center justify-between gap-3">
          <span className="bolt-hover inline-flex items-center gap-2.5">
            <BrandMark size={36} priority className="size-8" />
            <Wordmark className="h-6" />
          </span>
          <LanguagePicker className="w-36" />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="flex w-full max-w-sm flex-col gap-7">
            <div className="flex flex-col gap-2 text-center">
              <h1 className="font-heading text-3xl font-medium tracking-tight">{t("title")}</h1>
              <p className="text-sm leading-relaxed text-muted-foreground">{t("text")}</p>
            </div>
            <ConnectButton variant="screen" align="start" className="items-center" />
            <p className="text-center text-xs text-muted-foreground">
              <span>
                {t("securedBy")}{" "}
                <a href="https://www.privy.io" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4 hover:text-primary">
                  Privy
                </a>
              </span>
            </p>
          </div>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 pb-[env(safe-area-inset-bottom)]">
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Stryke</p>
          <nav
            aria-label={t("externalLinks")}
            className="flex items-center gap-2 sm:gap-4"
          >
            <a
              href={DOCS}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              aria-label={t("newTab", { name: t("docs") })}
            >
              <BookOpen className="size-4" aria-hidden />{" "}
              <span className="hidden md:flex">{t("docs")}</span>
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              aria-label={t("newTab", { name: "GitHub" })}
            >
              <GithubIcon className="size-4" />{" "}
              <span className="hidden md:flex">GitHub</span>
            </a>
            <a
              href="https://x.com/bytegen_dev"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
              aria-label={t("newTab", { name: "X" })}
            >
              <XIcon className="size-4" />{" "}
              <span className="hidden md:flex">X/Twitter</span>
            </a>
          </nav>
        </footer>
      </section>
      {/* Waiting for its picture: for now, the theme's colour alone. */}
      <aside aria-hidden className="hidden bg-primary [clip-path:polygon(24px_0,100%_0,100%_calc(100%-24px),calc(100%-24px)_100%,0_100%,0_24px)] lg:block" />
    </main>
  );
}

import { useTranslations } from "next-intl";
import { Fragment } from "react";
import { ThemeMenu } from "@/components/ThemeSelector";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import { GithubIcon, XIcon } from "@/components/BrandIcons";
import { ConnectButton } from "@/components/ConnectButton";
import { LanguagePicker } from "@/components/LanguagePicker";
import { Mark3d } from "@/components/Mark3d";
import { BookOpen } from "lucide-react";
import { DOCS, REPO_URL } from "@/lib/links.ts";

/** What a visitor sees until they sign in: the ways in on the left, and on a wide screen a panel in the theme's colour on the right. */
export function SignInScreen() {
  const t = useTranslations("signin");
  const copyright = `© ${new Date().getFullYear()} Stryke`;
  const links = (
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
  );
  return (
    <main className="relative isolate z-10 grid bg-background min-h-dvh w-full flex-1 gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* The glow in the bottom-left corner, and on a phone, where there is no panel to hold them, the diagonal lines from the top right. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(65%_40%_at_0%_100%,color-mix(in_srgb,var(--primary)_16%,transparent),transparent)]" />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(135deg,var(--hatch)_0_1px,transparent_1px_18.385px)] [mask-image:linear-gradient(to_bottom_left,#000_0%,transparent_55%)] lg:hidden"
      />
      <section className="relative isolate flex min-w-0 flex-col px-2 py-2 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <span className="bolt-hover inline-flex items-center gap-2.5">
            <BrandMark size={36} priority className="size-8" />
            <Wordmark className="h-6" />
          </span>
          <p className="text-xs text-muted-foreground max-lg:hidden">{copyright}</p>
          <div className="lg:hidden">{links}</div>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="flex w-full max-w-sm flex-col gap-8">
            <div className="flex flex-col gap-3 text-center">
              <h1 className="font-heading text-4xl font-bold tracking-tight">
                {/* "Stryke" is drawn as the wordmark, with its lightning y, sat on the text's baseline at the height of its capitals. */}
                {t("title")
                  .split("Stryke")
                  .map((part, i) => (
                    <Fragment key={i}>
                      {i > 0 && (
                        <>
                          <Wordmark className="inline h-[1.03em] align-[-0.33em]" />
                          <span className="sr-only">Stryke</span>
                        </>
                      )}
                      {part}
                    </Fragment>
                  ))}
              </h1>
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
          <div className="flex items-center gap-2">
            <LanguagePicker className="w-36 border-muted-foreground/60 bg-background" />
            <ThemeMenu className="border-muted-foreground/60 bg-background text-foreground" />
          </div>
          <p className="text-xs text-muted-foreground lg:hidden">{copyright}</p>
          <div className="max-lg:hidden">{links}</div>
        </footer>
      </section>
      {/* Words above and below, the mark in the space between. */}
      <aside className="relative isolate hidden flex-col bg-primary p-10 text-primary-foreground [clip-path:polygon(24px_0,100%_0,100%_calc(100%-24px),calc(100%-24px)_100%,0_100%,0_24px)] lg:flex xl:p-12">
        {/* The picture for the chosen accent (see .signin-art in globals.css). */}
        <span aria-hidden className="signin-art pointer-events-none" />
        {/* The page's diagonal lines, here and only here on this screen. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--primary-foreground)_16%,transparent)_0_1px,transparent_1px_18.385px)] [mask-image:linear-gradient(to_bottom_left,#000_0%,transparent_70%)]"
        />
        <h2 className="max-w-[16ch] font-heading text-4xl font-bold leading-[1.1] tracking-tight xl:text-5xl">{t("panel.headline")}</h2>
        <div className="grid min-h-0 flex-1 place-items-center py-6">
          <Mark3d className="size-[min(16rem,32vh)]" />
        </div>
        <ul className="flex flex-col">
          {(["rules", "alerts", "drafts"] as const).map((row) => (
            <li key={row} className="border-t border-primary-foreground/25 py-3.5 text-sm last:border-b">
              {t(`panel.${row}`)}
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-[52ch] text-sm leading-relaxed text-primary-foreground/75">{t("panel.note")}</p>
      </aside>
    </main>
  );
}

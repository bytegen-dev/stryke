import { useTranslations } from "next-intl";
import { Fragment } from "react";
import { SignInSlides } from "@/components/SignInSlides";
import { ThemeMenu } from "@/components/ThemeSelector";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import { GithubIcon, XIcon } from "@/components/BrandIcons";
import { ConnectButton } from "@/components/ConnectButton";
import { LanguagePicker } from "@/components/LanguagePicker";
import { Mark3d } from "@/components/Mark3d";
import { MorphHeadline } from "@/components/MorphHeadline";
import { BellRing, BookOpen, FileCheck, Wallet } from "lucide-react";
import { DOCS, REPO_URL } from "@/lib/links.ts";

const PANEL_ROWS = [
  { row: "rules", Icon: Wallet },
  { row: "alerts", Icon: BellRing },
  { row: "drafts", Icon: FileCheck },
] as const;

/** What a visitor sees until they sign in: the ways in on the left, and a picture of the accent's CoTrader: a panel on the right on a wide screen, the top of the page, edge to edge, on a narrow one. */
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
    <main className="relative isolate z-10 grid bg-background min-h-dvh w-full flex-1 gap-4 p-3 max-lg:flex max-lg:flex-col max-lg:pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.5rem))] sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* The glow in the bottom-left corner, and the diagonal lines from the top right. They are the page's, outside the panel, never on its picture. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(65%_40%_at_0%_100%,color-mix(in_srgb,var(--primary)_16%,transparent),transparent)]" />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(135deg,var(--hatch)_0_1px,transparent_1px_18.385px)] [mask-image:linear-gradient(to_bottom_left,#000_0%,transparent_55%)] lg:[mask-image:linear-gradient(to_bottom_left,#000_0%,transparent_75%)]"
      />
      <section className="flex min-w-0 flex-col px-2 py-2 max-lg:pb-0 sm:px-6 lg:relative lg:isolate">
        {/* On a narrow screen this line lies over the top of the picture, in white. */}
        <div className="signin-bar flex items-center justify-between gap-3 max-lg:absolute max-lg:inset-x-4 max-lg:top-[calc(1rem+env(safe-area-inset-top))] max-lg:z-10 max-lg:text-white max-lg:[&_a]:text-white max-lg:[&_svg]:drop-shadow-[0_1px_4px_rgb(0_0_0/0.8)]">
          <span className="bolt-hover inline-flex items-center gap-2.5">
            <BrandMark size={36} priority className="signin-home size-8" />
            <Wordmark className="h-6 max-lg:text-white" />
          </span>
          <div className="lg:hidden">{links}</div>
        </div>
        <div className="flex flex-1 items-center justify-center py-10 max-lg:pt-3 max-lg:pb-[clamp(1.5rem,32svh_-_10.5rem,6rem)]">
          <div className="flex w-full max-w-sm flex-col gap-8">
            <div className="flex flex-col gap-3 text-center max-lg:sr-only">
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
        <footer className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <LanguagePicker className="w-36 border-muted-foreground/60 bg-background" />
            <ThemeMenu className="border-muted-foreground/60 bg-background text-foreground" />
          </div>
          <p className="text-xs text-muted-foreground lg:hidden">{copyright}</p>
          <div className="max-lg:hidden">{links}</div>
        </footer>
      </section>
      {/* The picture has the top of the panel to itself; the words stand straight on its foot, over a shade that keeps them readable on any picture. */}
      <aside className="relative isolate overflow-hidden flex flex-col justify-end p-5 max-lg:order-first max-lg:-mx-3 max-lg:-mt-3 max-lg:min-h-[46svh] max-lg:flex-1 max-lg:overflow-hidden max-lg:p-0 max-sm:-mx-3 sm:max-lg:-mx-4 sm:max-lg:-mt-4 lg:bg-primary lg:[clip-path:polygon(24px_0,100%_0,100%_calc(100%-24px),calc(100%-24px)_100%,0_100%,0_24px)] xl:p-6">
        {/* The picture for the chosen accent (see .signin-art in globals.css). */}
        <span aria-hidden className="signin-art pointer-events-none" />
        <SignInSlides />
        {/* On a narrow screen the picture covers the top of the page, so the diagonal lines are drawn over it as well. */}
        <span
          aria-hidden
          className="signin-shade pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--primary-foreground)_16%,transparent)_0_1px,transparent_1px_18.385px)] [mask-image:linear-gradient(to_bottom_left,#000_0%,transparent_70%)] lg:hidden"
        />
        {/* The picture softens toward its foot: three blurs, each stronger and shorter than the one before, faded in so no edge shows. */}
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-4/5 backdrop-blur-[2px] max-lg:h-2/5 [mask-image:linear-gradient(to_top,#000_45%,transparent)]" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-3/5 backdrop-blur-[6px] max-lg:h-1/4 [mask-image:linear-gradient(to_top,#000_45%,transparent)]" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-2/5 backdrop-blur-lg max-lg:hidden [mask-image:linear-gradient(to_top,#000_45%,transparent)]" />
        <span aria-hidden className="signin-shade pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-linear-to-t from-black/95 via-black/70 to-transparent max-lg:hidden" />
        <span aria-hidden className="signin-shade pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-linear-to-t from-background via-background/70 to-transparent lg:hidden" />
        {/* Behind the logo on a narrow screen: the same progressive blur, strongest at the top edge, with a light shade over it. */}
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(6rem+env(safe-area-inset-top))] backdrop-blur-[2px] [mask-image:linear-gradient(to_bottom,#000_45%,transparent)] lg:hidden" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(4.5rem+env(safe-area-inset-top))] backdrop-blur-[4px] [mask-image:linear-gradient(to_bottom,#000_45%,transparent)] lg:hidden" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(3.5rem+env(safe-area-inset-top))] backdrop-blur-[8px] [mask-image:linear-gradient(to_bottom,#000_45%,transparent)] lg:hidden" />
        <span aria-hidden className="signin-shade pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(7rem+env(safe-area-inset-top))] bg-linear-to-b from-black/75 via-black/40 to-transparent lg:hidden" />
        <span aria-hidden className="signin-pulse pointer-events-none max-lg:hidden" />
        <div className="signin-plate flex flex-col gap-5 p-4 max-lg:pb-1 max-lg:text-center lg:text-white xl:p-6">
          <div className="flex items-center justify-between gap-6 max-lg:justify-center">
            <h2 className="max-w-[18ch] font-heading text-3xl font-bold leading-[1.1] tracking-tight xl:text-4xl">
              <MorphHeadline from={t("panel.headline")} to={t("panel.summon")} />
            </h2>
            <Mark3d className="signin-mark size-16 shrink-0 text-white max-lg:hidden xl:size-20" />
          </div>
          <ul className="flex flex-col max-lg:hidden">
            {PANEL_ROWS.map(({ row, Icon }) => (
              <li key={row} className="flex items-center gap-3 border-t border-white/20 py-3 text-sm">
                <Icon className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
                {t(`panel.${row}`)}
              </li>
            ))}
          </ul>
          <p className="text-xs leading-relaxed text-white/70 max-lg:hidden">{t("panel.note")}</p>
        </div>
      </aside>
    </main>
  );
}

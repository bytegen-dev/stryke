import { useTranslations } from "next-intl";
import { Bot, KeyRound, type LucideIcon, Puzzle, Webhook } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Pill, Section } from "@/components/kit/kit";

interface Item {
  /** The service's own logo, when it has one; otherwise a plain icon. */
  logo?: string;
  Icon?: LucideIcon;
  name: string;
  /** The names of its texts in the language files ("connections"): its line, and its name when that is not a brand. */
  text: string;
  nameKey?: string;
}

/** Connections that work now come first, each a whole-card link to where it is set up. */
const LIVE: (Item & { href: string })[] = [
  { logo: "/logos/hermes.png", name: "Hermes", text: "hermes", href: "/agents?setup=chat" },
];

const AGENTS: Item[] = [
  { logo: "/logos/merrymen.svg", name: "Merrymen", text: "merrymen" },
  { logo: "/logos/claude.svg", name: "Claude", text: "claude" },
  { logo: "/logos/grok.svg", name: "Grokbot", text: "grok" },
  { Icon: Puzzle, name: "Your own agent", nameKey: "ownName", text: "own" },
];

const DEVELOPERS: Item[] = [
  { Icon: KeyRound, name: "Personal API keys", nameKey: "keysName", text: "keys" },
  { Icon: Webhook, name: "Webhooks", nameKey: "webhooksName", text: "webhooks" },
];

/** A connection that works: a whole-card link, with the same dotted hover as the other cards that go somewhere. */
function LiveCard({ logo, Icon, name, nameKey, text, href }: Item & { href: string }) {
  const t = useTranslations("connections");
  return (
    <li>
      <Link href={href} className="tex-hover flex h-full gap-3 border border-border bg-secondary p-4 transition-colors hover:border-primary/50">
        {logo ? (
          <div className="grid size-9 shrink-0 place-items-center border border-border bg-white">
            <Image src={logo} alt="" width={24} height={24} unoptimized className="size-6 object-contain" />
          </div>
        ) : (
          <div className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground">{Icon && <Icon className="size-4" strokeWidth={1.75} aria-hidden />}</div>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-sm font-bold">{nameKey ? t(nameKey) : name}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">{t(text)}</p>
        </div>
      </Link>
    </li>
  );
}

/** A connection that is not ready yet: plain, dimmed, and not a link. */
function SoonCard({ logo, Icon, name, nameKey, text }: Item) {
  const t = useTranslations("connections");
  return (
    <li className="flex gap-3 border border-border bg-secondary p-4 opacity-50">
      {/* A logo sits on a light tile, so a dark mark and a coloured one both read on the dark and the light theme. */}
      {logo ? (
        <div className="grid size-9 shrink-0 place-items-center border border-border bg-white">
          <Image src={logo} alt="" width={24} height={24} unoptimized className="size-6 object-contain" />
        </div>
      ) : (
        <div className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground">{Icon && <Icon className="size-4" strokeWidth={1.75} aria-hidden />}</div>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold">{nameKey ? t(nameKey) : name}</h3>
          <Pill>{t("soon")}</Pill>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t(text)}</p>
      </div>
    </li>
  );
}

/** The Connections screen: the agents and services the CoTrader will work with, and the keys and webhooks for your own tools. Hermes works now; the rest is not ready yet. */
export function ConnectionsPanel() {
  const t = useTranslations("connections");
  return (
    <div className="flex flex-col gap-6">
      <Section title={t("agents")} icon={Bot}>
        <ul className="grid gap-3 p-4 sm:grid-cols-2">
          {LIVE.map((a) => (
            <LiveCard key={a.name} {...a} />
          ))}
          {AGENTS.map((a) => (
            <SoonCard key={a.name} {...a} />
          ))}
        </ul>
      </Section>
      <Section title={t("tools")} icon={KeyRound}>
        <ul className="grid gap-3 p-4 sm:grid-cols-2">
          {DEVELOPERS.map((a) => (
            <SoonCard key={a.name} {...a} />
          ))}
        </ul>
      </Section>
    </div>
  );
}

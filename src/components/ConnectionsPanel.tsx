import { Bot, KeyRound, type LucideIcon, Puzzle, Webhook } from "lucide-react";
import Image from "next/image";
import { Pill, Section } from "@/components/kit/kit";

interface Item {
  /** The service's own logo, when it has one; otherwise a plain icon. */
  logo?: string;
  Icon?: LucideIcon;
  name: string;
  text: string;
}

const AGENTS: Item[] = [
  { logo: "/logos/merrymen.svg", name: "Merrymen", text: "Auto mode: an agent trades for you inside limits you sign." },
  { logo: "/logos/claude.svg", name: "Claude", text: "Ask Claude about your wallets, positions and alerts." },
  { logo: "/logos/grok.svg", name: "Grokbot", text: "Let a Grok bot read your positions and rules and answer for you." },
  { logo: "/logos/hermes.png", name: "Hermes", text: "Connect a Hermes agent to your wallets and alerts." },
  { Icon: Puzzle, name: "Your own agent", text: "Connect any agentic setup of your own, over an API." },
];

const DEVELOPERS: Item[] = [
  { Icon: KeyRound, name: "Personal API keys", text: "Create keys so your own scripts can read your wallets, positions and alerts." },
  { Icon: Webhook, name: "Webhooks", text: "Send an alert to a URL of yours the moment one of your rules is met." },
];

/** A connection that is not ready yet: plain, dimmed, and not a link. */
function SoonCard({ logo, Icon, name, text }: Item) {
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
          <h3 className="text-sm font-bold">{name}</h3>
          <Pill>Coming soon</Pill>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
      </div>
    </li>
  );
}

/** The Connections screen: the agents and services the co-trader will work with, and the keys and webhooks for your own tools. None of it is ready yet. */
export function ConnectionsPanel() {
  return (
    <div className="flex flex-col gap-6">
      <Section title="AI agents" icon={Bot}>
        <ul className="grid gap-3 p-4 sm:grid-cols-2">
          {AGENTS.map((a) => (
            <SoonCard key={a.name} {...a} />
          ))}
        </ul>
      </Section>
      <Section title="For your own tools" icon={KeyRound}>
        <ul className="grid gap-3 p-4 sm:grid-cols-2">
          {DEVELOPERS.map((a) => (
            <SoonCard key={a.name} {...a} />
          ))}
        </ul>
      </Section>
    </div>
  );
}

import { useTranslations } from "next-intl";
import { ConnectButton } from "@/components/ConnectButton";

/** What a page shows in place of its content while nobody is signed in. */
export function SignInGate({ text }: { text?: string }) {
  const t = useTranslations("signin");
  return (
    <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label={t("gateLabel")}>
      <h2 className="text-lg font-bold">{t("gateTitle")}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{text ?? t("gateText")}</p>
      <ConnectButton align="start" />
    </section>
  );
}

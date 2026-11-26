import { AgentLogo } from "@/components/AgentLogo";
import { WalletAvatar } from "@/components/kit/WalletAvatar";

/** The person's own picture: the one they chose (a generated avatar or an image they uploaded), or else the one made from their wallet. */
export function UserAvatar({ wallet, avatar, size = 32, className }: { wallet: string; avatar?: string; size?: number; className?: string }) {
  if (avatar) return <AgentLogo logo={avatar} size={size} className={className} />;
  return <WalletAvatar address={wallet} size={size} className={className} />;
}

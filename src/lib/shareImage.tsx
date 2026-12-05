import { ImageResponse } from "next/og";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };
export const SHARE_IMAGE_ALT = "Stryke CoTrader: an AI CoTrader that watches your trades with you.";

/** The picture shown when a link to the app is shared: the wordmark and one line on a dark teal ground, in the app's colours. */
export function shareImage(): ImageResponse {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#03090b", color: "#e8f5f1", border: "2px solid #12302f" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 28, height: 28, background: "#39d6a3" }} />
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: 1 }}>Stryke CoTrader</div>
        </div>
        <div style={{ marginTop: 40, fontSize: 68, fontWeight: 700, lineHeight: 1.1, maxWidth: 960 }}>Watches your trades with you, by your own rules</div>
        <div style={{ marginTop: 32, fontSize: 30, color: "#39d6a3" }}>Demo trading, perps and alerts for your wallets</div>
      </div>
    ),
    SHARE_IMAGE_SIZE,
  );
}

/**
 * What a person is told when the chat could not be answered, and what the page offers. On the shared model a failure is almost always on our side (the shared key used up,
 * rate limited, out of credit, or the model gone), and the way out for them is their own OpenRouter account, so every such failure says so. On their own account the cause is
 * theirs to fix, so it says what their provider said.
 */

export interface ChatFailure {
  error: string;
  /** What the page offers under the message: connect an account, reconnect it, or choose another model. */
  setup?: "connect" | "reconnect" | "model";
}

/** `own`: the chat was going through the person's own account. `status`: the provider's HTTP status, or 0 when it could not be reached. `canConnect`: whether this server can keep a connected account. */
export function chatFailure({ own, status, canConnect }: { own: boolean; status: number; canConnect: boolean }): ChatFailure {
  if (own) {
    if (status === 401 || status === 403) return { error: "Your provider didn't accept your key. Reconnect it on the Agents screen.", setup: "reconnect" };
    if (status === 404) return { error: "That model isn't available on your provider anymore. Choose another under Chat connection.", setup: "model" };
    if (status === 402) return { error: "Your provider says your account is out of credits. Add credits there and try again." };
    if (status === 429) return { error: "Your provider says you are sending too fast. Try again in a minute." };
    return { error: "Your CoTrader can't be reached right now. Try again in a moment." };
  }
  // The shared model, through our key.
  return canConnect
    ? { error: "The shared chat isn't available right now. Connect your OpenRouter account to keep chatting.", setup: "connect" }
    : { error: status === 429 ? "Your CoTrader is busy right now. Try again in a minute." : "Your CoTrader can't be reached right now. Try again in a moment." };
}

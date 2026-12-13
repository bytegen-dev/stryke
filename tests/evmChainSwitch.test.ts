import assert from "node:assert/strict";
import { test } from "node:test";
import { EvmCancelled, injectedSigner } from "../src/lib/wallet/evm.ts";

const TX = { chainId: 4663, to: "0x0000000000000000000000000000000000000001" as const };

/** A wallet that answers its first move to a chain with `refusal`, and records what it was asked. */
function wallet(refusal: object | null) {
  const asked: string[] = [];
  let refused = false;
  return {
    asked,
    async request({ method }: { method: string }) {
      asked.push(method);
      if (method === "wallet_switchEthereumChain" && refusal && !refused) {
        refused = true;
        throw refusal;
      }
      return method === "eth_sendTransaction" ? "0xabc" : null;
    },
  };
}

test("a wallet without Robinhood Chain is offered it, then moved there and sends", async () => {
  const w = wallet({ code: 4902, message: "Unrecognized chain ID" });
  assert.equal(await injectedSigner(w, "0x0000000000000000000000000000000000000002").sendTransaction(TX), "0xabc");
  assert.deepEqual(w.asked, ["wallet_switchEthereumChain", "wallet_addEthereumChain", "wallet_switchEthereumChain", "eth_sendTransaction"]);
});

test("turning the switch down sends nothing and adds nothing", async () => {
  const w = wallet({ code: 4001, message: "User rejected the request" });
  await assert.rejects(injectedSigner(w, "0x0000000000000000000000000000000000000002").sendTransaction(TX), EvmCancelled);
  assert.deepEqual(w.asked, ["wallet_switchEthereumChain"]);
});

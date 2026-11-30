// Makes the keys paper trading needs on the server, and prints what to do with each.
//   PAPER_PRICE_SIGNER_SEED: signs each trade's price and each claim's approval. Its address is what the program is given as its price signer.
//   PAPER_RELAYER_SEED: pays the network fee of each claim of test SOL (and the claim record's rent). Its address needs a little test SOL, about 0.2.
import { randomBytes } from "node:crypto";
import { priceSignerFromSeed } from "../src/lib/paper/signer.ts";

import { address, getProgramDerivedAddress } from "@solana/kit";
import { PAPER_PROGRAM_ID } from "../src/lib/paper/program.ts";

const seed = () => randomBytes(32).toString("base64");
const price = seed();
const relayer = seed();
console.log(`PAPER_PRICE_SIGNER_SEED=${price}`);
console.log(`Price signer address (give it to the program): ${priceSignerFromSeed(price)?.address}`);
console.log(`PAPER_RELAYER_SEED=${relayer}`);
console.log(`Relayer address (send it about 0.2 test SOL): ${priceSignerFromSeed(relayer)?.address}`);
const [vault] = await getProgramDerivedAddress({ programAddress: address(PAPER_PROGRAM_ID), seeds: [new TextEncoder().encode("vault")] });
console.log(`Vault address (send the test SOL to give out here; the admin can take it back): ${vault}`);

// Makes the key that signs paper trading prices. The seed goes in PAPER_PRICE_SIGNER_SEED on the server; the address is what the program is given as its price signer.
import { randomBytes } from "node:crypto";
import { priceSignerFromSeed } from "../src/lib/paper/signer.ts";

const seed = randomBytes(32).toString("base64");
const signer = priceSignerFromSeed(seed);
console.log(`PAPER_PRICE_SIGNER_SEED=${seed}`);
console.log(`Price signer address (give it to the program): ${signer?.address}`);

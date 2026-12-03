import { MAX_NAME } from "../agent/profile.ts";

const ADJECTIVES = [
  "Neon", "Velvet", "Quiet", "Feral", "Lunar", "Solar", "Crimson", "Cobalt", "Frosted", "Hollow", "Electric", "Silent", "Golden", "Rogue", "Phantom", "Atomic",
  "Midnight", "Wired", "Gilded", "Obsidian", "Static", "Molten", "Polar", "Savage", "Stellar", "Turbo", "Vapor", "Wild", "Zen", "Iron", "Cosmic", "Mystic",
  "Nimble", "Ashen", "Blazing", "Chrome", "Drifting", "Echo", "Glacial", "Hyper", "Jade", "Kinetic", "Lucky", "Onyx", "Prism", "Radiant", "Shadow", "Thunder",
] as const;

const NOUNS = [
  "Kestrel", "Basilisk", "Panther", "Otter", "Falcon", "Viper", "Lynx", "Raven", "Mantis", "Kraken", "Jackal", "Heron", "Wolf", "Orca", "Cobra", "Phoenix",
  "Comet", "Nebula", "Cipher", "Glitch", "Pixel", "Quasar", "Rocket", "Specter", "Tempest", "Vortex", "Wraith", "Yeti", "Zephyr", "Monk", "Ronin", "Samurai",
  "Nomad", "Pilot", "Oracle", "Wizard", "Bandit", "Drifter", "Gambit", "Hunter", "Maverick", "Outlaw", "Ranger", "Sphinx", "Titan", "Voyager", "Warden", "Golem",
] as const;

/** A whole number from 0 up to (not including) `n`, from the platform's secure random source, so names are not guessable or repeated in step. */
function pick(n: number): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

/**
 * A display name for someone who has just signed up: an adjective, a creature or thing, and a number, such as "Neon Kestrel 417". About 2.3 million of them, so two people
 * rarely share one, and always short enough for a display name. They can change it on the Account screen.
 */
export function randomDisplayName(): string {
  const name = `${ADJECTIVES[pick(ADJECTIVES.length)]} ${NOUNS[pick(NOUNS.length)]} ${100 + pick(900)}`;
  return name.slice(0, MAX_NAME);
}

export const NAME_PARTS = { ADJECTIVES, NOUNS };

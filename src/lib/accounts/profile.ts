import { cleanLogo, MAX_NAME } from "../agent/profile.ts";

/** How the person is known: the name they want to be called by (empty: none chosen) and their picture (empty: the one made from their wallet). */
export interface UserProfile {
  displayName: string;
  avatar: string;
}

export const NO_PROFILE: UserProfile = { displayName: "", avatar: "" };

/** A profile from whatever a form sent: the name has control characters and extra spaces taken out and is cut to length, and a picture that is not one of ours is dropped. */
export function cleanUserProfile(input: unknown): UserProfile {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const name = typeof r.displayName === "string" ? r.displayName.replace(/[\u0000-\u001f\u007f"]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME).trim() : "";
  return { displayName: name, avatar: cleanLogo(r.avatar) };
}

/**
 * Where a token's picture can come from: an address, or anything that carries one (a search hit, a token page's details, a brief from the batch lookup, which also lists other
 * places to try). The one way the app turns what it has into the list of addresses a picture is tried from.
 */
export type LogoSource = string | null | undefined | { logo?: string | null; altLogos?: readonly string[] | null };

/**
 * The addresses to try for a token's picture, in order: each source's own picture and then its other places, in the order the sources were given (most specific first, a page's
 * own details before the batch lookup's brief). Only https addresses are kept (nothing else is loaded into the page), and each address once.
 */
export function logoSources(...from: (LogoSource | readonly LogoSource[])[]): string[] {
  const out: string[] = [];
  const add = (s: LogoSource | readonly LogoSource[]): void => {
    if (!s) return;
    if (typeof s === "string") {
      if (/^https:\/\//i.test(s) && !out.includes(s)) out.push(s);
    } else if (Array.isArray(s)) {
      for (const x of s as readonly LogoSource[]) add(x);
    } else {
      const item = s as { logo?: string | null; altLogos?: readonly string[] | null };
      add(item.logo);
      for (const x of item.altLogos ?? []) add(x);
    }
  };
  for (const s of from) add(s);
  return out;
}

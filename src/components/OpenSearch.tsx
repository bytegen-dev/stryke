"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * What the address /search does: it opens the search window (with `?q=` already typed in it, if given) over the Overview, and takes itself out of the address bar, so
 * Back does not come here again. Search is a window, not a page; this is only so a link to /search works.
 */
export function OpenSearch({ q }: { q: string }) {
  const router = useRouter();
  useEffect(() => {
    // A moment's wait, so the shell has finished starting to listen when the news of it arrives.
    const id = setTimeout(() => {
      window.dispatchEvent(new CustomEvent("replay:search", { detail: { q } }));
      router.replace("/dashboard");
    }, 60);
    return () => clearTimeout(id);
  }, [q, router]);
  return null;
}

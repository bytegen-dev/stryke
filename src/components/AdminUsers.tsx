"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Toggle } from "@/components/kit/kit";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { UserRow } from "@/lib/accounts/store.ts";
import { shortMint } from "@/lib/format.ts";

/** The users, on the admin page: each with a switch that opens every fan favorite CoTrader to them. */
export function AdminUsers() {
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // A moment's wait, so each letter typed does not ask again.
    const id = setTimeout(() => {
      fetch(`/api/admin/users?q=${encodeURIComponent(search.trim())}`, { cache: "no-store" })
        .then(async (res) => {
          const j = (await res.json().catch(() => null)) as { users?: UserRow[] } | null;
          if (!alive) return;
          if (res.ok && j?.users) {
            setUsers(j.users);
            setError(null);
          } else setError(res.status === 401 ? "You're signed out. Sign in again." : "The users couldn't be read. Try again.");
        })
        .catch(() => alive && setError("The users couldn't be read. Try again."));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [search]);

  async function set(user: UserRow, on: boolean) {
    const show = (value: boolean) => setUsers((now) => now?.map((u) => (u.id === user.id ? { ...u, allFavorites: value } : u)) ?? now);
    show(on);
    setError(null);
    const res = await fetch("/api/admin/users", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: user.id, allFavorites: on }) }).catch(() => null);
    if (res?.ok) return;
    show(!on);
    setError("That didn't save. Try again.");
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <p className="text-xs leading-relaxed text-muted-foreground text-pretty">Switch a user on to open every fan favorite CoTrader to them.</p>
      <div className="flex h-11 items-center border border-border bg-background/40 focus-within:border-primary/60">
        <Search className="ml-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by wallet or name" aria-label="Search users" className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0" />
      </div>
      {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
      {!users ? (
        !error && <Skeleton className="h-24 w-full" />
      ) : users.length === 0 ? (
        <p className="text-sm text-muted-foreground">No user matches.</p>
      ) : (
        <ul className="max-h-96 overflow-y-auto border border-border [scrollbar-width:none]">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-b-0">
              <WalletAvatar address={u.wallet} size={32} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-bold">{u.name || shortMint(u.wallet)}</span>
                <span className="truncate text-xs text-muted-foreground" title={u.wallet}>{shortMint(u.wallet)}</span>
              </div>
              <Toggle on={u.allFavorites} onChange={(on) => void set(u, on)} label={`All fan favorites for ${u.name || u.wallet}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

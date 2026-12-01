import type { Metadata } from "next";
import { AdminPanel } from "@/components/AdminPanel";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

/** The page for whoever runs the app: keys and settings the whole app uses. Guarded by ADMIN_PASSWORD, outside the signed-in app. */
export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">Admin</h1>
      <AdminPanel />
    </main>
  );
}

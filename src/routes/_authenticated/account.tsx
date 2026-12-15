import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Trash2, UserCircle2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { DeleteMyAccount } from "@/components/delete-my-account";
import { Button } from "@/components/ui/button";
import { pickDisplayName } from "@/lib/user-name";

export const Route = createFileRoute("/_authenticated/account")({
  component: MyAccountPage,
  head: () => ({
    meta: [
      { title: "My Account — 3DPrintTune" },
      { name: "description", content: "View your 3DPrintTune account information and manage permanent account deletion." },
      { property: "og:title", content: "My Account — 3DPrintTune" },
      { property: "og:description", content: "Your 3DPrintTune account details and account deletion options." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
});

function MyAccountPage() {
  const { user } = Route.useRouteContext();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const name = pickDisplayName({ metadata: user.user_metadata }) ?? "Not provided";
  const joined = new Date(user.created_at);

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <UserCircle2 className="h-6 w-6 text-primary" />My Account
        </h1>
        <section className="mt-6" aria-labelledby="account-info-heading">
          <h2 id="account-info-heading" className="text-lg font-semibold text-foreground">Basic information</h2>
          <dl className="mt-4 divide-y divide-border border-y border-border text-sm">
            <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="min-w-0 break-words font-medium text-foreground">{name}</dd>
            </div>
            <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="min-w-0 break-all font-medium text-foreground">{user.email || "Not provided"}</dd>
            </div>
            <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">Joined</dt>
              <dd className="font-medium text-foreground">{Number.isNaN(joined.getTime()) ? "Not available" : joined.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</dd>
            </div>
          </dl>
        </section>
        <section className="mt-8" aria-labelledby="delete-account-heading">
          <h2 id="delete-account-heading" className="text-lg font-semibold text-foreground">Delete account</h2>
          <p className="mt-2 text-sm text-muted-foreground">Permanently remove your account and its stored data. This cannot be undone.</p>
          <Button variant="destructive" className="mt-4" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="mr-2 h-4 w-4" />Delete My Account
          </Button>
        </section>
        <DeleteMyAccount open={deleteOpen} onOpenChange={setDeleteOpen} />
      </div>
    </AppShell>
  );
}
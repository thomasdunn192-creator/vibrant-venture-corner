import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { listAdminAccounts, deleteAdminAccount } from "@/lib/accounts.functions";

type Account = Awaited<ReturnType<typeof listAdminAccounts>>["accounts"][number];

export function AdminAccounts() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Account | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const listAccounts = useServerFn(listAdminAccounts);
  const deleteAccount = useServerFn(deleteAdminAccount);
  const queryClient = useQueryClient();
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-accounts", page],
    queryFn: () => listAccounts({ data: { page } }),
  });

  async function removeSelected() {
    if (!selected || confirmation !== "DELETE" || pending) return;
    setPending(true);
    setDeleteError("");
    try {
      await deleteAccount({ data: { userId: selected.id, confirmation: "DELETE" } });
      setNotice(`Deleted ${selected.email || selected.name} and their stored account data.`);
      setSelected(null);
      setConfirmation("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-accounts"] }),
        queryClient.invalidateQueries({ queryKey: ["usage-metrics"] }),
      ]);
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : "Deletion did not finish. Retry deleting this account.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-8 border-t border-border pt-6" aria-labelledby="accounts-title">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="accounts-title" className="text-xl font-semibold text-foreground">User accounts</h2>
        <Button variant="ghost" size="icon" aria-label="Refresh accounts" disabled={isFetching} onClick={() => void refetch()}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
      <p role="status" className="mb-3 text-sm text-muted-foreground">{notice}</p>
      {isLoading && <p className="text-sm text-muted-foreground">Loading accounts…</p>}
      {error && <p role="alert" className="text-sm text-destructive">Could not load accounts. Try refreshing.</p>}
      {data && <>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-2 pr-4">Account</th><th className="py-2 pr-4">Created</th><th className="py-2 text-right">Delete</th>
            </tr></thead>
            <tbody>{data.accounts.map((account) => (
              <tr key={account.id} className="border-b border-border">
                <td className="py-3 pr-4"><span className="block break-all font-medium text-foreground">{account.name}{account.isSelf ? " (you)" : ""}</span>
                  {account.name !== account.email && <span className="block break-all text-muted-foreground">{account.email}</span>}</td>
                <td className="whitespace-nowrap py-3 pr-4 text-muted-foreground">{new Date(account.createdAt).toLocaleDateString()}</td>
                <td className="py-3 text-right"><Button variant="ghost" size="icon" className="text-destructive" disabled={account.isSelf}
                  aria-label={`Delete account ${account.email || account.name}`} title={account.isSelf ? "You cannot delete your own admin account" : "Delete account"}
                  onClick={() => { setSelected(account); setConfirmation(""); setDeleteError(""); }}><Trash2 className="h-4 w-4" /></Button></td>
              </tr>
            ))}</tbody>
          </table>
          {data.accounts.length === 0 && <p className="py-4 text-sm text-muted-foreground">No accounts on this page.</p>}
        </div>
        <div className="mt-4 flex items-center justify-end gap-3">
          <Button variant="outline" size="icon" aria-label="Previous accounts page" disabled={page === 1 || isFetching} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-sm text-muted-foreground">Page {page}</span>
          <Button variant="outline" size="icon" aria-label="Next accounts page" disabled={!data.hasMore || isFetching} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </>}
      <AlertDialog open={Boolean(selected)} onOpenChange={(open) => { if (!open && !pending) setSelected(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this account permanently?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {selected?.email || selected?.name}: this removes their account, saved printers and filament settings, troubleshooting history, uploaded chat photos, roles, and linked usage activity. This cannot be undone. If cleanup fails, the account stays blocked from signing in until deletion is retried.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm text-muted-foreground">Data saved on their devices and copies already sent to the AI provider cannot be erased here.</p>
          <div className="space-y-2"><Label htmlFor="delete-account-confirmation">Type DELETE to confirm</Label>
            <Input id="delete-account-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={pending} autoComplete="off" /></div>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
          <AlertDialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setSelected(null)}>Cancel</Button>
            <Button variant="destructive" disabled={confirmation !== "DELETE" || pending} onClick={() => void removeSelected()}><Trash2 className="mr-2 h-4 w-4" />{pending ? "Deleting…" : "Delete account and data"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
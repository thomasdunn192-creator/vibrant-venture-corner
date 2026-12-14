import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { deleteMyAccount } from "@/lib/accounts.functions";
import { supabase } from "@/integrations/supabase/client";

export function DeleteMyAccount({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const removeAccount = useServerFn(deleteMyAccount);

  async function handleDelete() {
    if (pending || confirmation !== "DELETE") return;
    setPending(true);
    setError("");
    try {
      await removeAccount({ data: { confirmation: "DELETE" } });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Deletion did not finish. Please try again.");
      setPending(false);
      return;
    }
    // Clear the known settings/history copies on this browser, not unrelated site preferences.
    try {
      localStorage.removeItem("printops-v1");
      localStorage.removeItem("printops-history-v1");
      sessionStorage.removeItem("printops-chat-session-v1");
    } catch { /* Browser storage may be disabled. Account deletion already succeeded. */ }
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* Deleted identities cannot sign in again. */ }
    // A full navigation discards mounted settings, chat state, and account query caches.
    window.location.replace("/auth");
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => {
      if (pending) return;
      setConfirmation("");
      setError("");
      onOpenChange(next);
    }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account permanently?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes your account, saved printers and filament settings, troubleshooting history, uploaded chat photos, and linked usage activity. This cannot be undone. You will be signed out.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <p className="text-sm text-muted-foreground">Your settings, history, and current chat will also be cleared from this browser where possible. Copies on other devices and content already sent to the AI provider cannot be erased here.</p>
        <div className="space-y-2">
          <Label htmlFor="delete-my-account-confirmation">Type DELETE to confirm</Label>
          <Input id="delete-my-account-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={pending} autoComplete="off" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => { setConfirmation(""); setError(""); onOpenChange(false); }}>Cancel</Button>
          <Button variant="destructive" disabled={pending || confirmation !== "DELETE"} onClick={() => void handleDelete()}>
            <Trash2 className="mr-2 h-4 w-4" />{pending ? "Deleting…" : "Delete my account"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
import { z } from "zod";

export const selfAccountDeletionInput = z.object({ confirmation: z.literal("DELETE") }).strict();

export const accountDeletionInput = z.object({ userId: z.string().uuid(), confirmation: z.literal("DELETE") });

/** Shared deletion rules and sequence; no account details are written to analytics. */
export function assertAccountDeletionAllowed(isAdmin: boolean, callerId: string, targetId: string) {
  if (!isAdmin) throw new Error("Forbidden");
  if (callerId === targetId) throw new Error("You cannot delete your own admin account.");
}

export interface AccountDeletionSteps {
  restrictSignIn: () => Promise<void>;
  removePhotos: () => Promise<void>;
  removeHistory: () => Promise<void>;
  removePrinters: () => Promise<void>;
  removeFilaments: () => Promise<void>;
  removeActivity: () => Promise<void>;
  removeRoles: () => Promise<void>;
  removeAccount: () => Promise<void>;
}

export async function deleteAccountData(steps: AccountDeletionSteps) {
  await steps.restrictSignIn();
  await steps.removePhotos();
  await steps.removeHistory();
  await steps.removePrinters();
  await steps.removeFilaments();
  await steps.removeActivity();
  await steps.removeRoles();
  await steps.removeAccount();
}
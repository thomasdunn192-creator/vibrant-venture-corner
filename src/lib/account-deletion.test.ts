// @ts-ignore -- bun provides this module at test time
import { expect, test } from "bun:test";
import { accountDeletionInput, selfAccountDeletionInput, assertAccountDeletionAllowed, deleteAccountData, type AccountDeletionSteps } from "./account-deletion";

test("deletion requires explicit DELETE confirmation and a valid account ID", () => {
  expect(accountDeletionInput.safeParse({ userId: "00000000-0000-4000-8000-000000000001", confirmation: "DELETE" }).success).toBe(true);
  expect(accountDeletionInput.safeParse({ userId: "00000000-0000-4000-8000-000000000001", confirmation: "delete" }).success).toBe(false);
  expect(accountDeletionInput.safeParse({ userId: "invalid", confirmation: "DELETE" }).success).toBe(false);
});

test("non-admin callers cannot delete accounts", () => {
  expect(() => assertAccountDeletionAllowed(false, "caller", "target")).toThrow("Forbidden");
});
test("admins cannot delete their own account", () => {
  expect(() => assertAccountDeletionAllowed(true, "admin", "admin")).toThrow("own admin account");
});
test("admins can delete another account", () => {
  expect(() => assertAccountDeletionAllowed(true, "admin", "target")).not.toThrow();
});

function steps(calls: string[], failure?: string): AccountDeletionSteps {
  const run = (name: string) => async () => {
    calls.push(name);
    if (failure === name) throw new Error("failed");
  };
  return {
    restrictSignIn: run("restrictSignIn"), removePhotos: run("removePhotos"),
    removeHistory: run("removeHistory"), removePrinters: run("removePrinters"),
    removeFilaments: run("removeFilaments"),
    removeActivity: run("removeActivity"), removeRoles: run("removeRoles"), removeAccount: run("removeAccount"),
  };
}
test("deletion removes photos, history, printers, filament settings, linked activity and roles before the identity", async () => {
  const calls: string[] = [];
  await deleteAccountData(steps(calls));
  expect(calls).toEqual(["restrictSignIn", "removePhotos", "removeHistory", "removePrinters", "removeFilaments", "removeActivity", "removeRoles", "removeAccount"]);
});
test("photo cleanup failure preserves account records for a retry", async () => {
  const calls: string[] = [];
  await expect(deleteAccountData(steps(calls, "removePhotos"))).rejects.toThrow("failed");
  expect(calls).toEqual(["restrictSignIn", "removePhotos"]);
});
test("row cleanup failure does not delete the account identity", async () => {
  const calls: string[] = [];
  await expect(deleteAccountData(steps(calls, "removeActivity"))).rejects.toThrow("failed");
  expect(calls).not.toContain("removeAccount");
});

test("self-service deletion requires explicit DELETE confirmation", () => {
  expect(selfAccountDeletionInput.safeParse({ confirmation: "DELETE" }).success).toBe(true);
  expect(selfAccountDeletionInput.safeParse({ confirmation: "delete" }).success).toBe(false);
  expect(selfAccountDeletionInput.safeParse({}).success).toBe(false);
});
test("self-service deletion cannot specify another account", () => {
  expect(selfAccountDeletionInput.safeParse({ confirmation: "DELETE", userId: "00000000-0000-4000-8000-000000000001" }).success).toBe(false);
});

// @ts-ignore -- bun provides this module at test time
import { expect, test } from "bun:test";
import { pickDisplayName } from "./user-name";

test("prefers the OAuth display name over the email", () => {
  expect(
    pickDisplayName({
      email: "thomas.dunn192@gmail.com",
      metadata: { full_name: "Thomas Dunn", name: "Thomas Dunn" },
    }),
  ).toBe("Thomas Dunn");
});

test("falls back through name keys to the email", () => {
  expect(pickDisplayName({ email: "a@b.com", metadata: { name: "  Ada  " } })).toBe("Ada");
  expect(pickDisplayName({ email: "a@b.com", metadata: { preferred_username: "ada" } })).toBe("ada");
  expect(pickDisplayName({ email: "a@b.com", metadata: { full_name: "   " } })).toBe("a@b.com");
  expect(pickDisplayName({ email: "a@b.com", metadata: null })).toBe("a@b.com");
});

test("returns null when there is nothing to show", () => {
  expect(pickDisplayName({ email: null, metadata: {} })).toBeNull();
  expect(pickDisplayName({ email: "   ", metadata: { full_name: 42 } })).toBeNull();
});

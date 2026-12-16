import assert from "node:assert/strict";
import test from "node:test";
import { getSessionCookieOptions } from "./replitAuth";

test("Replit preview sessions use secure partitioned cookies for iframe authentication", () => {
  assert.deepEqual(
    getSessionCookieOptions({ NODE_ENV: "development", REPL_ID: "preview" }),
    {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 7 * 24 * 60 * 60 * 1000,
      partitioned: true,
    },
  );
});

test("non-Replit sessions keep their existing same-site cookie policy", () => {
  assert.deepEqual(
    getSessionCookieOptions({ NODE_ENV: "production", REPL_ID: undefined }),
    {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  );
});

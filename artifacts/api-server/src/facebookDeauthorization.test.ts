import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  createMetaDeletionStatusToken,
  verifyMetaDeletionStatusToken,
  verifyMetaSignedRequest,
} from "./facebookDeauthorization";

const APP_SECRET = "test-facebook-app-secret";

function createSignedRequest(payload: Record<string, unknown>, secret = APP_SECRET): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  return `${signature}.${encodedPayload}`;
}

test("verifies valid Meta deauthorization signed requests", () => {
  const signedRequest = createSignedRequest({
    algorithm: "HMAC-SHA256",
    user_id: "123456789",
  });
  assert.deepEqual(verifyMetaSignedRequest(signedRequest, APP_SECRET), {
    algorithm: "HMAC-SHA256",
    user_id: "123456789",
  });
});

test("rejects altered, malformed, and unsupported Meta signed requests", () => {
  const valid = createSignedRequest({
    algorithm: "HMAC-SHA256",
    user_id: "123456789",
  });
  const [, payload] = valid.split(".");
  const alteredPayload = Buffer.from(JSON.stringify({
    algorithm: "HMAC-SHA256",
    user_id: "987654321",
  })).toString("base64url");

  assert.equal(verifyMetaSignedRequest(`${valid.split(".")[0]}.${alteredPayload}`, APP_SECRET), null);
  assert.equal(verifyMetaSignedRequest(valid, "wrong-secret"), null);
  assert.equal(verifyMetaSignedRequest(`not-base64!.${payload}`, APP_SECRET), null);
  assert.equal(verifyMetaSignedRequest(createSignedRequest({
    algorithm: "HMAC-SHA1",
    user_id: "123456789",
  }), APP_SECRET), null);
  assert.equal(verifyMetaSignedRequest(createSignedRequest({
    algorithm: "HMAC-SHA256",
    user_id: "not-a-numeric-id",
  }), APP_SECRET), null);
  assert.equal(verifyMetaSignedRequest("x".repeat(16_385), APP_SECRET), null);
});

test("deletion status tokens confirm only a token issued by the app", () => {
  const issued = createMetaDeletionStatusToken(APP_SECRET);
  assert.equal(
    verifyMetaDeletionStatusToken(issued.statusToken, APP_SECRET),
    issued.confirmationCode,
  );
  assert.equal(verifyMetaDeletionStatusToken(issued.statusToken, "wrong-secret"), null);
  assert.equal(
    verifyMetaDeletionStatusToken(`${issued.confirmationCode}.invalid`, APP_SECRET),
    null,
  );
});

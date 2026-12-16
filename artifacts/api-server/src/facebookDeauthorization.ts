import crypto from "node:crypto";

const MAX_SIGNED_REQUEST_LENGTH = 16_384;
const META_USER_ID_PATTERN = /^\d{1,32}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export type MetaDeauthorizationPayload = {
  algorithm: "HMAC-SHA256";
  user_id: string;
};

function safeEqual(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function verifyMetaSignedRequest(
  signedRequest: unknown,
  appSecret: string,
): MetaDeauthorizationPayload | null {
  if (
    typeof signedRequest !== "string" ||
    signedRequest.length === 0 ||
    signedRequest.length > MAX_SIGNED_REQUEST_LENGTH ||
    !appSecret
  ) {
    return null;
  }

  const separator = signedRequest.indexOf(".");
  if (separator < 1 || separator === signedRequest.length - 1) return null;

  const encodedSignature = signedRequest.slice(0, separator);
  const encodedPayload = signedRequest.slice(separator + 1);
  if (
    !BASE64URL_PATTERN.test(encodedSignature) ||
    !BASE64URL_PATTERN.test(encodedPayload)
  ) {
    return null;
  }

  const providedSignature = Buffer.from(encodedSignature, "base64url");
  const expectedSignature = crypto
    .createHmac("sha256", appSecret)
    .update(encodedPayload)
    .digest();
  if (!safeEqual(providedSignature, expectedSignature)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as {
      algorithm?: unknown;
      user_id?: unknown;
    };
    const userId =
      typeof parsed.user_id === "string"
        ? parsed.user_id
        : typeof parsed.user_id === "number"
          ? String(parsed.user_id)
          : "";

    if (
      parsed.algorithm !== "HMAC-SHA256" ||
      !META_USER_ID_PATTERN.test(userId)
    ) {
      return null;
    }

    return { algorithm: "HMAC-SHA256", user_id: userId };
  } catch {
    return null;
  }
}

export function createMetaDeletionStatusToken(appSecret: string): {
  confirmationCode: string;
  statusToken: string;
} {
  const confirmationCode = crypto.randomBytes(24).toString("base64url");
  const signature = crypto
    .createHmac("sha256", appSecret)
    .update(`facebook-deletion-status:${confirmationCode}`)
    .digest("base64url");
  return {
    confirmationCode,
    statusToken: `${confirmationCode}.${signature}`,
  };
}

export function verifyMetaDeletionStatusToken(
  statusToken: unknown,
  appSecret: string,
): string | null {
  if (
    typeof statusToken !== "string" ||
    statusToken.length > 256 ||
    !appSecret
  ) {
    return null;
  }
  const separator = statusToken.indexOf(".");
  if (separator < 1 || separator === statusToken.length - 1) return null;

  const confirmationCode = statusToken.slice(0, separator);
  const providedSignature = statusToken.slice(separator + 1);
  if (
    !BASE64URL_PATTERN.test(confirmationCode) ||
    !BASE64URL_PATTERN.test(providedSignature)
  ) {
    return null;
  }

  const expectedSignature = crypto
    .createHmac("sha256", appSecret)
    .update(`facebook-deletion-status:${confirmationCode}`)
    .digest();
  if (!safeEqual(Buffer.from(providedSignature, "base64url"), expectedSignature)) {
    return null;
  }
  return confirmationCode;
}

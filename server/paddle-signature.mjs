import { createHmac, timingSafeEqual } from "node:crypto";

/** Verify Paddle's signature over the exact request bytes, without parsing JSON.
 * This only authenticates delivery. It does not authorize an entitlement.
 */
export function verifyPaddleSignature({ header, body, secret, now = Date.now(), toleranceSeconds = 300 }) {
  if (typeof header !== "string" || header.length > 4096 || !Buffer.isBuffer(body) || typeof secret !== "string" || !secret || !Number.isFinite(now) || !Number.isFinite(toleranceSeconds) || toleranceSeconds < 0) return false;
  const parts = header.split(";").map((part) => part.trim());
  const timestamps = parts.filter((part) => part.startsWith("ts=")).map((part) => part.slice(3));
  if (timestamps.length !== 1 || !/^\d{1,15}$/.test(timestamps[0])) return false;
  const timestamp = timestamps[0];
  if (Math.abs(now / 1000 - Number(timestamp)) > toleranceSeconds) return false;
  const signatures = parts.filter((part) => part.startsWith("h1=")).map((part) => part.slice(3)).filter((value) => /^[0-9a-f]{64}$/i.test(value));
  if (!signatures.length) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}:`, "utf8").update(body).digest();
  return signatures.some((value) => timingSafeEqual(expected, Buffer.from(value, "hex")));
}

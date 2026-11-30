import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);

const KEY_BYTES = 32;
// From OWASP's password storage cheat sheet. Takes about 16 MB per hash. Not
// stored with the hash, so changing it locks out every account made before.
const COST = { N: 16384, r: 8, p: 5 };

// The salt is stored with the hash, as "salt:hash" in hex.
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, KEY_BYTES, COST);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function passwordMatches(password, stored) {
  const [salt, key] = stored.split(":").map((hex) => Buffer.from(hex, "hex"));
  const attempt = await derive(password, salt, KEY_BYTES, COST);
  return timingSafeEqual(attempt, key);
}

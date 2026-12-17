import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { X509Certificate } from "node:crypto";

/** Construct mysql2 options for a remote connection. Does not open a connection.
 * The CA must be provisioned and authenticated out-of-band. Do not log the result:
 * it contains a password. A socket transport intentionally is not supported here.
 */
export function mysqlConnectionOptions(env, readFile = readFileSync) {
  const host = env.DEVUTILS_MYSQL_HOST;
  const user = env.DEVUTILS_MYSQL_USER;
  const password = env.DEVUTILS_MYSQL_PASSWORD;
  const database = env.DEVUTILS_MYSQL_DATABASE;
  const caPath = env.DEVUTILS_MYSQL_CA_FILE;
  if (typeof host !== "string" || host.length > 253 || (isIP(host) || !/^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(host))) throw new Error("Invalid MySQL host.");
  if (typeof user !== "string" || !user.trim() || user.length > 128) throw new Error("Invalid MySQL user.");
  if (typeof password !== "string" || !password) throw new Error("Missing MySQL password.");
  if (typeof database !== "string" || !/^[A-Za-z0-9_]{1,64}$/.test(database)) throw new Error("Invalid MySQL database name.");
  if (typeof caPath !== "string" || !caPath.startsWith("/")) throw new Error("MySQL CA file must be an absolute path.");
  const port = env.DEVUTILS_MYSQL_PORT ?? "3306";
  if (!/^\d+$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535) throw new Error("Invalid MySQL port.");
  let ca;
  try {
    ca = readFile(caPath);
    if (!ca || ca.length > 100_000) throw new Error();
    const cert = new X509Certificate(ca);
    if (!cert.ca) throw new Error();
  } catch {
    throw new Error("MySQL CA certificate unavailable or invalid.");
  }
  return {
    host, port: Number(port), user, password, database,
    timezone: "Z", connectionLimit: 5,
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: true, minVersion: "TLSv1.2" },
  };
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mysqlConnectionOptions } from "../server/mysql/connection-config.mjs";

// Use the OS's first trusted CA certificate as a test fixture, not for connections.
const bundle = readFileSync("/etc/ssl/certs/ca-certificates.crt", "utf8");
const cert = bundle.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)[0];
const env = { DEVUTILS_MYSQL_HOST: "db.example.test", DEVUTILS_MYSQL_USER: "runtime", DEVUTILS_MYSQL_PASSWORD: "test-secret", DEVUTILS_MYSQL_DATABASE: "devutils_test", DEVUTILS_MYSQL_CA_FILE: "/test/ca.pem" };
const read = () => cert;
const options = mysqlConnectionOptions(env, read);
assert.equal(options.ssl.rejectUnauthorized, true);
assert.equal(options.ssl.minVersion, "TLSv1.2");
assert.equal(options.ssl.verifyIdentity, true);
assert.equal(options.timezone, "Z");
assert.equal(options.port, 3306);
assert.throws(() => mysqlConnectionOptions({ ...env, DEVUTILS_MYSQL_HOST: "192.0.2.1" }, read), /host/);
for (const patch of [
  { DEVUTILS_MYSQL_HOST: "localhost:3306" },
  { DEVUTILS_MYSQL_HOST: "bad host" },
  { DEVUTILS_MYSQL_USER: "" },
  { DEVUTILS_MYSQL_PASSWORD: "" },
  { DEVUTILS_MYSQL_DATABASE: "db; DROP DATABASE x" },
  { DEVUTILS_MYSQL_CA_FILE: "relative.pem" },
  { DEVUTILS_MYSQL_PORT: "0" },
  { DEVUTILS_MYSQL_PORT: "65536" },
]) assert.throws(() => mysqlConnectionOptions({ ...env, ...patch }, read));
assert.throws(() => mysqlConnectionOptions(env, () => "not a certificate"), /certificate/);
assert.throws(() => mysqlConnectionOptions(env, () => { throw new Error("test-secret"); }), (error) => !error.message.includes("test-secret"));
console.log("MySQL TLS configuration checks passed (no database connection made).");

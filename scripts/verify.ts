// DevUtils verification — critical functionality per spec §43 + acceptance scenarios.
import { createHash } from "node:crypto";
import { markdownToHtml } from "../src/lib/phase7-engine";
import { readFileSync } from "node:fs";
import {
  formatJson, minifyJson, sortJson, flattenJson, unflattenJson, queryJsonPath, queryJsonPointer, applyJsonPatch, applyJsonMergePatch,
  jsonToYaml, yamlToJson, jsonToCsv, csvToJson, jsonToToml, tomlToJson, jsonToSchema, formatSql, minifySql, genSqlSampleData, explainRegex, jsonToXml, formatXml,
  b64encode, b64decode, hexEncode, hexDecode, md5hex, sha1hex, sha3hex,
  decodeJwt, calcSubnet, splitSubnet, calcSupernet, numToSymbolic, symbolicToNum, umaskResult,
  parseTimestamp, describeCron, nextCronRuns, humanToCron, diffLines,
  CASES, textStats, parseCron, expandIpv6, compressIpv6, asciiEncode, asciiDecode, utf8BytesEncode, utf8BytesDecode, isoWeekNumber,
} from "../src/lib/engine";
import { cspBuild, robotsBuild, securityTxt, inspectPem, pemFormat } from "../src/lib/blueprints";
import { inspectCertificateDocument } from "../src/lib/certificates";
import { genPassword, genPassphrase, genToken, genUuid, genHex, passwordStrength, formatInZone, dateDiff, addToDate, businessDays, calcAge } from "../src/lib/engine";
import { searchTools, TOOLS, CATEGORIES, applyRegistryOverlays, resetRegistry } from "../src/lib/registry";
import { parseCurl, curlToPython, curlToJs, curlToGo, curlToPhp, buildCurl, effectiveHeaders, dockerRun, k8sDeployment, ERROR_DB, buildGrep } from "../src/lib/blueprints";
import { searchDiscovery, suggestFallback } from "../src/lib/search";
import { analyzeErrorText } from "../src/lib/error-explorer";
import { deduplicateLogs, detectLogFormat, extractLogErrors, logSummary, normalizeLogTimestamps } from "../src/lib/logs";
import { formatGraphql, openApiClientSkeleton, openApiToTypeScript, validateGraphql, validateOpenApi } from "../src/lib/api-schema";
import { executeWorkflow } from "../src/platform/workflows";
import { WORKFLOW_TEMPLATES } from "../src/data/workflows";
import { capabilities, isFeatureEnabled } from "../src/platform/features";
import { awsCliCommand, awsSecurityGroupRule, buildArn, buildIamPolicy, buildLogQl, buildPromQl, calculateMetric, calculateSlo, grafanaDashboard, grafanaTemplate, infrastructureName, parseArn, parseAzureResourceId, parseGcpResource, parseS3Url, percentile, prometheusRule, prometheusScrapeConfig, validateGrafanaDashboard, zabbixApiExample, zabbixExpression, zabbixItem, zabbixLinuxTemplate, zabbixTemplate, zabbixTrigger } from "../src/lib/devops-platform";
import { AnonymousAuthProvider } from "../src/platform/auth";
import { AdaptivePinnedToolsRepository } from "../src/platform/adaptive-repositories";
import { localPinnedTools, localCollections, localPresets } from "../src/platform/local-repositories";
import { operations } from "../src/platform/operations";
import { parsePresetExport } from "../src/lib/preset-io";
import { validateSteps, serializeWorkflowExport, parseWorkflowExport } from "../src/lib/workflow-io";
import { snapshotVersion, listVersions, clearVersions, clearAllVersions } from "../src/lib/workflow-versions";
import type { WorkflowRun } from "../src/platform/workflows";
import { recordRun, listRuns, clearRuns, clearAllRuns } from "../src/lib/workflow-history";
import { quotaStatus, quotaLabel } from "../src/lib/quota";
import { parseTraceparent, buildTraceparent, inspectSpan, buildCollectorConfig, buildPostmortem } from "../src/lib/otel";
import { buildCloudWatchQuery, buildCloudWatchAlarm, inspectTerraformPlan, buildRbacBinding, buildHelmValues } from "../src/lib/cloud-iac";
import { validateNginxConfig, validateApacheConfig, reviewIamPolicy, lintPromQl } from "../src/lib/config-validators";
import { validateOpenApi as validateOpenApiDoc, listOpenApiOperations, lintGraphQL, inspectHar, evaluateAssertions } from "../src/lib/api-testing";
import { interpolate, parseHeaderLines, buildRequestUrl, buildRequestHeaders, buildRequestBody, summarizeResponse, emptyRequest } from "../src/lib/api-client";
import { classifyRoute } from "../src/lib/routes";
import type { AuthProvider, PinnedToolsRepository } from "../src/platform/contracts";

let pass = 0, fail = 0;
function eq(name: string, a: unknown, b: unknown) {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x === y) { pass++; /* console.log(`ok  ${name}`); */ }
  else { fail++; console.log(`FAIL ${name}\n  got:    ${x}\n  expect: ${y}`); }
}
function throws(name: string, fn: () => void) {
  try { fn(); fail++; console.log(`FAIL ${name} — did not throw`); }
  catch { pass++; }
}

// Aurora operations shortcuts must point to registered, functional tools.
eq("aurora operations shortcuts registered", ["docker", "kubernetes", "terraform", "prometheus", "logs", "subnet"].every(id => TOOLS.some(tool => tool.id === id && Boolean(tool.route))), true);

// --- Markdown preview security ---
eq("markdown escapes quotes in link attributes", markdownToHtml('[click](https://a"onmouseover="alert(1)'), '<p><a href="https://a&quot;onmouseover=&quot;alert(1" rel="noopener noreferrer nofollow">click</a></p>');
eq("markdown escapes formatting markup in link attributes", markdownToHtml('[x](https://example.com/**bold**)'), '<p><a href="https://example.com/&lt;strong&gt;bold&lt;/strong&gt;" rel="noopener noreferrer nofollow">x</a></p>');
eq("markdown keeps URL query escaping", markdownToHtml('[x](https://example.com/?a=1&b=2)'), '<p><a href="https://example.com/?a=1&amp;b=2" rel="noopener noreferrer nofollow">x</a></p>');
eq("markdown blocks javascript links", markdownToHtml('[x](javascript:alert)'), '<p>x</p>');

// --- JSON ---
eq("json format", formatJson('{"b":2,"a":1}'), '{\n  "a": 1,\n  "b": 2\n}'.replace('"a": 1,\n  "b": 2', '"b": 2,\n  "a": 1'));
eq("json minify", minifyJson('{ "a" : [1, 2] }'), '{"a":[1,2]}');
eq("json sort", JSON.parse(sortJson('{"b":1,"a":2}')).a, 2);
eq("json flatten", flattenJson('{"a":{"b":[1,2]}}'), { "a.b.0": 1, "a.b.1": 2 });
eq("json unflatten", unflattenJson({ "a.b.0": 1, "a.b.1": 2 }), { a: { b: [1, 2] } });
eq("jsonpath", queryJsonPath('{"a":{"b":[10,20]}}', "$.a.b[1]"), 20);
eq("json pointer", queryJsonPointer('{"a/b":{"~key":42}}', "/a~1b/~0key"), 42);
// RFC 6902 replace = remove + add, so key order legitimately changes; compare semantically.
{
  const patched = JSON.parse(applyJsonPatch('{"a":1,"items":["a"]}', '[{"op":"replace","path":"/a","value":2},{"op":"add","path":"/items/-","value":"b"}]')) as Record<string, unknown>;
  eq("json patch", { a: patched.a, items: patched.items }, { a: 2, items: ["a", "b"] });
}
eq("json merge patch", JSON.parse(applyJsonMergePatch('{"a":1,"b":{"x":1,"y":2}}', '{"a":null,"b":{"y":3}}')), { b: { x: 1, y: 3 } });
throws("json invalid", () => formatJson("{bad}"));
eq("json->yaml", jsonToYaml('{"a":1,"b":[1,2]}'), "a: 1\nb:\n  - 1\n  - 2");
eq("yaml roundtrip", JSON.parse(yamlToJson(jsonToYaml('{"a":1,"s":"x","n":null,"arr":[1,"two",true]}'))), { a: 1, s: "x", n: null, arr: [1, "two", true] });
eq("json->csv", jsonToCsv('[{"a":1,"b":"x"},{"a":2,"b":"y"}]'), "a,b\n1,x\n2,y");
eq("csv->json", JSON.parse(csvToJson('a,b\n1,x\n2,y')), [{ a: 1, b: "x" }, { a: 2, b: "y" }]);
{
  const rt = JSON.parse(tomlToJson(jsonToToml('{"title":"t","owner":{"name":"n","n":1},"ports":[80,443]}')));
  eq("json->toml->json", [rt.title, rt.owner.name, rt.owner.n, rt.ports], ["t", "n", 1, [80, 443]]);
}
eq("json schema", JSON.parse(jsonToSchema('{"a":1}')).type, "object");

// --- encoding ---
eq("b64", b64decode(b64encode("Hello, 世界!")), "Hello, 世界!");
eq("b64 known", b64encode("Hello"), "SGVsbG8=");
throws("b64 invalid", () => b64decode("!!!"));
eq("hex", hexDecode(hexEncode("Hello")), "Hello");
throws("hex invalid", () => hexDecode("zz"));
eq("ascii", asciiDecode(asciiEncode("DevUtils")), "DevUtils");
eq("utf8 bytes", utf8BytesDecode(utf8BytesEncode("Hello 世界")), "Hello 世界");

// --- hash (compare against node:crypto reference) ---
for (const s of ["", "abc", "hello devutils"]) {
  eq(`md5(${s})`, md5hex(s), createHash("md5").update(s, "utf8").digest("hex"));
  eq(`sha1(${s})`, sha1hex(s), createHash("sha1").update(s, "utf8").digest("hex"));
  eq(`sha3-256(${s})`, sha3hex(s, 256), createHash("sha3-256").update(s, "utf8").digest("hex"));
  eq(`sha3-512(${s})`, sha3hex(s, 512), createHash("sha3-512").update(s, "utf8").digest("hex"));
}

// --- JWT ---
const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMiLCJleHAiOjIwMDAwMDAwMDB9.signature";
const dj = decodeJwt(jwt);
eq("jwt sub", dj.payload.sub, "123");
eq("jwt not expired", dj.expired, false);
throws("jwt malformed", () => decodeJwt("only.two"));

// --- subnet ---
const s24 = calcSubnet("192.168.1.0/24");
eq("subnet network", s24.network, "192.168.1.0");
eq("subnet broadcast", s24.broadcast, "192.168.1.255");
eq("subnet first", s24.first, "192.168.1.1");
eq("subnet last", s24.last, "192.168.1.254");
eq("subnet hosts", s24.hosts, 254);
eq("subnet mask", s24.mask, "255.255.255.0");
eq("subnet /32", calcSubnet("10.0.0.5/32").hosts, 1);
eq("subnet /8 hosts", calcSubnet("10.0.0.0/8").hosts, 16777214);
eq("subnet /16 broadcast", calcSubnet("172.16.0.0/16").broadcast, "172.16.255.255");
throws("subnet invalid", () => calcSubnet("999.1.1.0/24"));
eq("split /24->/26", splitSubnet("192.168.1.0/24", 26), ["192.168.1.0/26", "192.168.1.64/26", "192.168.1.128/26", "192.168.1.192/26"]);
eq("supernet two /24", calcSupernet(["192.168.0.0/24", "192.168.1.0/24"]).cidr, "192.168.0.0/23");
eq("ipv6 expand", expandIpv6("2001:db8::1"), "2001:0db8:0000:0000:0000:0000:0000:0001");
eq("ipv6 compress", compressIpv6("2001:0db8:0000:0000:0000:0000:0000:0001"), "2001:db8::1");

// --- chmod ---
eq("chmod 755", numToSymbolic("755"), "rwxr-xr-x");
eq("chmod 644", numToSymbolic("644"), "rw-r--r--");
eq("chmod 700", numToSymbolic("700"), "rwx------");
eq("sym->num", symbolicToNum("rwxr-xr-x"), "755");
eq("umask 022", umaskResult("022"), { file: "644", dir: "755" });
throws("chmod invalid", () => numToSymbolic("999"));

// --- timestamp ---
eq("ts epoch 0", parseTimestamp("0").iso, "1970-01-01T00:00:00.000Z");
eq("ts known", parseTimestamp("1704067200").iso, "2024-01-01T00:00:00.000Z");
eq("ts ms unit", parseTimestamp("1717785600123").unit, "milliseconds");
throws("ts invalid", () => parseTimestamp("not a date"));
eq("iso week", isoWeekNumber("2026-01-01"), { year: 2026, week: 1 });

// --- cron ---
eq("cron desc", describeCron("*/15 * * * *").startsWith("Runs every 15 minutes"), true);
eq("cron runs count", nextCronRuns("0 9 * * 1-5", 3).length, 3);
eq("human cron", humanToCron("every 15 minutes"), "*/15 * * * *");
throws("cron invalid", () => parseCron("*/x * * * *"));

// --- text ---
eq("snake", CASES.find((c) => c.id === "snake")!.fn("Hello World Test"), "hello_world_test");
eq("camel", CASES.find((c) => c.id === "camel")!.fn("hello world"), "helloWorld");
eq("word count", textStats("hello world\nfoo").words, 3);

// --- diff ---
const d = diffLines("a\nb\nc", "a\nB\nc");
eq("diff del", d.filter((o) => o.type === "del").map((o) => o.text), ["b"]);
eq("diff add", d.filter((o) => o.type === "add").map((o) => o.text), ["B"]);
eq("diff identical", diffLines("x", "x").every((o) => o.type === "same"), true);

// --- search intent (acceptance scenarios) ---
eq("search 755", searchTools("755")[0].tool.id, "chmod");
eq("search curl python", searchTools("curl to python")[0].tool.id, "curl");
eq("search every 15 min", searchTools("every 15 minutes")[0].tool.id, "cron");
eq("search decode jwt", searchTools("decode jwt")[0].tool.id, "jwt");
eq("search subnet", searchTools("192.168.1.0/24")[0].tool.id, "subnet");
eq("search crashloop top", searchTools("CrashLoopBackOff")[0].tool.id, "errors");
eq("search crashloop k8s nearby", searchTools("CrashLoopBackOff").slice(0, 3).some((h) => h.tool.id === "kubernetes"), true);
eq("search format json", searchTools("format json")[0].tool.id, "json");
eq("discovery oom", searchDiscovery("oom")[0].kind, "error");
eq("discovery workflow", searchDiscovery("json yaml workflow").some((hit) => hit.kind === "workflow"), true);
eq("discovery category", searchDiscovery("networking").some((hit) => hit.kind === "category"), true);

// --- devops ---
const curl = parseCurl('curl -X POST https://api.example.com/users -H "Content-Type: application/json" --data-raw \'{"a":1}\'');
eq("curl parse", [curl.method, curl.url, curl.body], ["POST", "https://api.example.com/users", '{"a":1}']);
eq("curl py has requests", curlToPython(curl).includes("requests.post"), true);
eq("docker run", dockerRun({ image: "nginx:alpine", name: "web", detach: true, rm: false, interactive: false, tty: false, ports: [{ host: "8080", container: "80", proto: "tcp" }], volumes: [], env: [], network: "", restart: "unless-stopped", extra: "" }),
  "docker run -d --name web --restart unless-stopped -p 8080:80 nginx:alpine");
eq("k8s deploy has apps/v1", k8sDeployment({ name: "api", namespace: "default", labels: "", image: "nginx", replicas: 2, port: 80, cpu: "", memory: "", env: "" }).includes("kind: Deployment"), true);
eq("grep build", buildGrep({ pattern: "TODO", path: ".", recursive: true, ignoreCase: false, lineNumbers: true, invert: false, count: false, fixed: false }), "grep -r -n TODO .");
eq("error db has crashloop", ERROR_DB.some((e) => e.title === "CrashLoopBackOff"), true);

// --- logs / error explorer ---
const logs = '{"timestamp":"2026-01-01T00:00:00Z","level":"info","message":"ready"}\n2026-01-01T00:00:02Z stderr F ERROR ECONNREFUSED db:5432\n2026-01-01T00:00:02Z stderr F ERROR ECONNREFUSED db:5432';
eq("log format detection", detectLogFormat(logs), "docker-kubernetes");
eq("log summary errors", logSummary(logs).levels.error, 2);
eq("log dedupe", deduplicateLogs(logs).removed, 1);
eq("log error extraction", extractLogErrors(logs).includes("ECONNREFUSED"), true);
eq("log timestamp normalize", normalizeLogTimestamps(logs).startsWith("2026-01-01T00:00:00.000Z"), true);
eq("error explorer", analyzeErrorText("Error: listen EADDRINUSE: address already in use :::8080").matches[0].doc.id, "eaddrinuse");
eq("kubectl facts", analyzeErrorText("Name: api-1\nNamespace: default\nStatus: Waiting\nReason: CrashLoopBackOff\nRestart Count: 12").facts["Restart Count"], "12");

// --- API schemas ---
const openapi = JSON.stringify({ openapi: "3.1.0", info: { title: "Test", version: "1" }, paths: { "/users": { get: { operationId: "listUsers", responses: { "200": { description: "OK" } } } } }, components: { schemas: { User: { type: "object", required: ["id"], properties: { id: { type: "string" } } } } } });
eq("openapi valid", validateOpenApi(openapi), []);
eq("openapi types", openApiToTypeScript(openapi).includes("export interface User"), true);
eq("openapi client", openApiClientSkeleton(openapi).includes("function listUsers"), true);
eq("graphql valid", validateGraphql("query Me { me { id } }").filter((issue) => issue.severity === "error"), []);
eq("graphql format", formatGraphql("query Me{me{id}}").includes("query Me {"), true);

// --- platform / workflows ---
eq("workflows flag", isFeatureEnabled("workflows"), true);
eq("anonymous basic tools", capabilities.hasFeature(null, "basic_tools"), true);
eq("anonymous no api", capabilities.hasFeature(null, "api_access"), false);
const workflowRun = await executeWorkflow(WORKFLOW_TEMPLATES[0], '{"name":"api","port":8080}');
eq("workflow step count", workflowRun.steps.length, 3);
eq("workflow yaml output", String(workflowRun.output).includes("name: api"), true);

// --- DevOps platform ---
eq("metric utilization", calculateMetric({ used: 7.2, total: 16 }).percent, 45);
eq("promql rate", buildPromQl({ metric: "http_requests_total", operation: "rate", window: "5m", labels: "job=api", groupBy: "job", without: false, quantile: 0.95 }), 'sum by (job) (rate(http_requests_total{job="api"}[5m]))');
eq("prom scrape", prometheusScrapeConfig({ jobName: "node", targets: ["localhost:9100"], interval: "15s" }).includes("localhost:9100"), true);
eq("prom alert", prometheusRule({ name: "HighErrors", expression: "rate(errors_total[5m]) > 1", duration: "5m", severity: "warning", summary: "errors", recording: false }).includes("alert: HighErrors"), true);
const dashboard = grafanaDashboard({ title: "Test", refresh: "30s", from: "now-1h", variables: ["instance"], tags: ["test"], panels: [{ title: "CPU", type: "timeseries", query: "up", legend: "{{instance}}", unit: "percent", warning: 70, critical: 90 }] });
eq("grafana dashboard valid", validateGrafanaDashboard(JSON.stringify(dashboard)), []);
eq("grafana template real", (grafanaTemplate("kubernetes").panels as unknown[]).length > 0, true);
eq("zabbix item", zabbixItem({ name: "CPU", key: "system.cpu.util", type: "ZABBIX_PASSIVE", interval: "1m", valueType: "FLOAT", units: "%", history: "7d", trends: "365d", tags: "component=cpu" }).key, "system.cpu.util");
const zExpression = zabbixExpression("cpu", { host: "Template Linux", threshold: 80, duration: "5m" });
eq("zabbix expression", zExpression, "avg(/Template Linux/system.cpu.util,5m)>80");
eq("zabbix trigger", zabbixTrigger({ name: "CPU", expression: zExpression, severity: "HIGH", recovery: "", tags: "" }).priority, "HIGH");
eq("zabbix template", Boolean(zabbixTemplate({ name: "Linux", group: "Templates", items: [{ name: "CPU", key: "system.cpu.util", type: "ZABBIX_PASSIVE", interval: "1m", valueType: "FLOAT", units: "%", history: "7d", trends: "365d", tags: "" }], triggers: [], macros: "CPU.WARN=80" }).zabbix_export), true);
eq("zabbix linux library", zabbixLinuxTemplate().zabbix_export.templates[0].items.length, 4);
eq("zabbix API no literal secret", zabbixApiExample({ url: "https://zabbix.example.com", method: "problem.get", params: "{}", language: "curl" }).includes("$ZABBIX_API_TOKEN"), true);
eq("logql", buildLogQl({ labels: "job=nginx", filter: "error", filterType: "contains", parser: "json", parserExpression: "", range: "5m", aggregation: "count_over_time" }), 'count_over_time({job="nginx"} |= "error" | json[5m])');
eq("slo budget", Math.round(calculateSlo({ target: 99.9, days: 30 }).budgetSeconds), 2592);
eq("p95", percentile([10, 20, 30, 40, 50], 95), 48);
eq("arn", parseArn("arn:aws:iam::123456789012:role/prod-api").service, "iam");
eq("iam broad warning", buildIamPolicy({ effect: "Allow", actions: ["*"], resources: ["*"] }).warnings.length, 1);
eq("infra name", infrastructureName({ provider: "aws", environment: "prod", service: "api", region: "eu-west-1", resource: "app", pattern: "{environment}-{service}-{region}-{resource}" }).name, "prod-api-eu-west-1-app");
eq("arn builder", buildArn({ partition: "aws", service: "iam", region: "", account: "123456789012", resource: "role/api" }), "arn:aws:iam::123456789012:role/api");
eq("aws cli", awsCliCommand({ service: "s3", operation: "ls s3://bucket", region: "us-east-1", profile: "" }), "aws s3 ls s3://bucket --region us-east-1");
eq("security group warning", awsSecurityGroupRule({ direction: "ingress", protocol: "tcp", fromPort: 22, toPort: 22, cidr: "0.0.0.0/0", description: "SSH" }).warnings.length, 1);
eq("s3 parse", parseS3Url("s3://example-bucket/path/file.txt").key, "path/file.txt");
eq("azure resource parse", parseAzureResourceId("/subscriptions/s/resourceGroups/rg/providers/Microsoft.Compute/virtualMachines/vm1").resourceName, "vm1");
eq("gcp resource parse", parseGcpResource("//compute.googleapis.com/projects/p/zones/us-central1-a/instances/vm1").project, "p");

// --- authentication contract ---
const anonymousAuth = new AnonymousAuthProvider();
eq("anonymous auth disabled", anonymousAuth.enabled, false);
eq("anonymous user", await anonymousAuth.getUser(), null);

// --- registry / direct routing ---
eq("tool routes unique", new Set(TOOLS.map((tool) => tool.route)).size, TOOLS.length);
eq("grafana search coverage", searchTools("grafana", 30).filter((hit) => hit.tool.name.startsWith("Grafana")).length >= 7, true);
eq("zabbix search coverage", searchTools("zabbix", 30).filter((hit) => hit.tool.name.startsWith("Zabbix")).length >= 8, true);
eq("promql search", searchTools("promql", 20).some((hit) => hit.tool.id === "prometheus"), true);
eq("standalone Grafana route", TOOLS.find((tool) => tool.id === "grafana-promql-helper")?.route, "/tools/grafana-promql-helper");
eq("cloud category tools", TOOLS.filter((tool) => tool.category === "cloud").length >= 20, true);
eq("AWS search", searchTools("aws arn", 20).some((hit) => hit.tool.id === "aws-arn-parser"), true);

// --- Tools Management: runtime registry overlays ---
{
  const baseCount = TOOLS.length;
  const jsonTool = TOOLS.find((t) => t.id === "json")!;
  applyRegistryOverlays([{ id: "json", name: "JSON Workbench", order: 0, visibility: "published", featured: true }, { id: "regex", order: 9 }], []);
  eq("overlay renames tool", TOOLS.find((t) => t.id === "json")?.name, "JSON Workbench");
  eq("overlay order controls relative position", TOOLS.findIndex((t) => t.id === "json") < TOOLS.findIndex((t) => t.id === "regex"), true);
  eq("overlay preserves implementation fields", TOOLS.find((t) => t.id === "json")?.clientSide, jsonTool.clientSide);
  eq("overlay keeps tool count", TOOLS.length, baseCount);

  applyRegistryOverlays([{ id: "json", visibility: "draft" }], []);
  eq("draft hidden from public registry", TOOLS.some((t) => t.id === "json"), false);
  eq("draft does not change count of others", TOOLS.length, baseCount - 1);

  applyRegistryOverlays([{ id: "json", slug: "json-toolkit-v2" }], []);
  eq("slug overlay rewrites route", TOOLS.find((t) => t.id === "json")?.route, "/tools/json-toolkit-v2");

  applyRegistryOverlays([{ id: "ghost-tool", name: "Ghost", visibility: "published" }], []);
  eq("unknown overlay id cannot invent a tool", TOOLS.some((t) => t.id === "ghost-tool"), false);

  const devopsCount = CATEGORIES.filter((c) => c.id === "devops").length;
  applyRegistryOverlays([], [{ id: "devops", name: "DevOps & Cloud", order: 0 }, { id: "development", order: 5 }]);
  eq("category overlay renames", CATEGORIES.find((c) => c.id === "devops")?.name, "DevOps & Cloud");
  eq("category overlay order controls position", CATEGORIES.findIndex((c) => c.id === "devops") < CATEGORIES.findIndex((c) => c.id === "development"), true);
  eq("category count preserved", CATEGORIES.filter((c) => c.id === "devops").length, devopsCount);

  resetRegistry();
  eq("registry reset restores base name", TOOLS.find((t) => t.id === "json")?.name, jsonTool.name);
  eq("registry reset restores base route", TOOLS.find((t) => t.id === "json")?.route, jsonTool.route);
  eq("registry reset restores all tools", TOOLS.length, baseCount);
  eq("registry reset restores category order", CATEGORIES.some((c) => c.id === "devops"), true);
}



// --- G1 (v2): dispatch coverage - every registry tool id must map to a component ---
{
  const DISPATCH_SWITCH = new Set([
    "json", "regex", "code-format", "code-minify", "diff", "generators", "jsonschema", "errors", "logs", "api-schema",
    "cloud", "infrastructure", "docker", "kubernetes", "terraform", "git", "cicd", "env", "cron",
    "chmod", "linux-cmd", "ssh", "systemd", "subnet", "ip", "dns", "http", "curl", "ports",
    "jwt", "hash", "secrets", "websec", "cert", "encode", "qr", "converter", "sql",
    "text", "timestamp", "timezone", "datecalc",
    "php-serialize", "html-to-jsx", "color", "markdown", "ulid", "base-convert",
  ]);
  const hasComponent = (id: string): boolean => {
    if (id.startsWith("aws-") || id.startsWith("azure-") || id.startsWith("gcp-") || id.startsWith("gcloud-") || id === "cloud-cidr-planner" || id === "cloud-cli-converter") return true;
    if (id === "grafana" || id.startsWith("grafana-")) return true;
    if (id === "zabbix" || id.startsWith("zabbix-")) return true;
    if (id === "prometheus" || id === "promql-formatter" || id.startsWith("prometheus-")) return true;
    if (id === "loki" || id.startsWith("logql-") || id.startsWith("loki-label")) return true;
    if (["monitoring", "resource-utilization-calculator", "availability-calculator", "observability", "error-budget-calculator", "percentile-helper"].includes(id)) return true;
    if (["json-log-formatter", "log-cleaner", "log-level-extractor", "log-timestamp-normalizer", "stack-trace-formatter", "log-diff", "docker-log-formatter", "kubernetes-log-cleaner", "nginx-log-parser", "apache-log-parser", "syslog-parser"].includes(id)) return true;
    return DISPATCH_SWITCH.has(id);
  };
  const unmapped = TOOLS.map((tool) => tool.id).filter((id) => !hasComponent(id));
  eq("G1: every registry tool id maps to a component (v2)", unmapped.length, 0);
  if (unmapped.length) console.log("  unmapped ids:", unmapped.join(", "));
  console.log(`G1 info: registry tool count = ${TOOLS.length}`);
  eq("G1: registry size within audit baseline (>=100)", TOOLS.length >= 100, true);
}

// --- G2: cURL converters header dedup (phase7 batch2) ---
{
  const r = parseCurl('curl -X POST https://api.example.com/users -H "Content-Type: application/json" -H "Authorization: Bearer TOKEN" --data-raw \'{"name":"maya"}\'');
  eq("curl php content-type once", curlToPhp(r).split("Content-Type").length - 1, 1);
  eq("curl python content-type once", curlToPython(r).split("Content-Type").length - 1, 1);
  eq("curl js content-type once", curlToJs(r).split("Content-Type").length - 1, 1);
  eq("curl go content-type once", curlToGo(r).split("Content-Type").length - 1, 1);
  eq("curl build content-type once", buildCurl(r).split("Content-Type").length - 1, 1);
  eq("curl php auth once", curlToPhp(r).split("Authorization").length - 1, 1);
  const r2 = parseCurl('curl https://example.com --json \'{"a":1}\'');
  eq("curl go keeps content-type from --json", curlToGo(r2).includes("Content-Type"), true);
  eq("curl php keeps content-type from --json", curlToPhp(r2).split("Content-Type").length - 1, 1);
  const eh = effectiveHeaders({ method: "POST", url: "https://x.dev", headers: [{ k: "content-type", v: "text/plain" }], auth: "", body: "", contentType: "text/plain" });
  eq("effectiveHeaders dedupes case-insensitively", eh.length, 1);
}

// --- G2: SQL sample data generator (phase7) ---
{
  const ddl = 'CREATE TABLE users (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  email TEXT NOT NULL UNIQUE,\n  is_admin BOOLEAN DEFAULT false,\n  balance NUMERIC(10,2),\n  bio TEXT,\n  created_at TIMESTAMPTZ DEFAULT now()\n);';
  const out = genSqlSampleData(ddl, "PostgreSQL", 12, "seed-a");
  const lines = out.split("\n").filter((l) => l.trim().startsWith("("));
  eq("sql sample row count", lines.length, 12);
  eq("sql sample header", out.startsWith('INSERT INTO users (id, name, email, is_admin, balance, bio, created_at) VALUES'), true);
  eq("sql sample unique emails", new Set(out.match(/[\w.]+@example\.com/g) ?? []).size, 12);
  eq("sql sample sequential ids", lines[0].trim().startsWith("(1, ") && lines[11].trim().startsWith("(12, "), true);
  eq("sql sample deterministic", genSqlSampleData(ddl, "PostgreSQL", 12, "seed-a") === out, true);
  eq("sql sample seed changes data", genSqlSampleData(ddl, "PostgreSQL", 12, "seed-b") !== out, true);
  const mssql = genSqlSampleData(ddl, "SQL Server", 8, "seed-a");
  eq("sql sample mssql booleans", /true|false/.test(mssql) === false, true);
  eq("sql sample not-null respected", lines.every((l) => /^\(\d+, '[^']+', '[^']+@example\.com', (true|false|NULL),/.test(l.trim())), true);
  const ddl2 = "CREATE TABLE orders (org_id INT NOT NULL, order_id INT NOT NULL, status TEXT, amount DECIMAL(8,2), PRIMARY KEY (org_id, order_id));";
  const out2 = genSqlSampleData(ddl2, "MySQL", 3, "seed-a");
  eq("sql sample skips table constraints", out2.startsWith("INSERT INTO orders (org_id, order_id, status, amount) VALUES"), true);
  let threw = false;
  try { genSqlSampleData("   ", "PostgreSQL", 5, "x"); } catch { threw = true; }
  eq("sql sample empty input throws", threw, true);
}

// --- G2: SQL format / minify ---
{
  const f = formatSql("select id from users where active = true");
  eq("sql format starts with SELECT", f.startsWith("SELECT"), true);
  eq("sql format majors on own lines", f.includes("\nFROM users") && f.includes("\nWHERE active = true"), true);
  eq("sql format appends semicolon", f.trim().endsWith(";"), true);
  eq("sql format preserves literal spacing", formatSql("select 'hello  world' as greeting").includes("'hello  world'"), true);
  throws("sql format rejects empty", () => formatSql("   "));
  eq("sql minify collapses whitespace", /\s{2,}/.test(minifySql("select    id\n  from     users")), false);
  eq("sql minify preserves literals", minifySql("select * from t where name = 'a  b'").includes("'a  b'"), true);
  eq("sql minify strips comments", minifySql("select 1 -- note").includes("--"), false);
}

// --- G2: secrets generators + strength ---
{
  const pw = genPassword(20);
  eq("password length respected", pw.length, 20);
  eq("password digits-only charset", /^[0-9]+$/.test(genPassword(12, { upper: false, lower: false, digits: true, symbols: false })), true);
  throws("password with no charsets rejected", () => genPassword(12, { upper: false, lower: false, digits: false, symbols: false }));
  eq("passphrase word count", genPassphrase(4).split("-").length, 4);
  const hex = genHex(32);
  eq("hex secret length", hex.length, 64);
  eq("hex secret charset", /^[0-9a-f]{64}$/.test(hex), true);
  eq("uuid shape", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(genUuid()), true);
  eq("token is base64url", /^[A-Za-z0-9_-]+$/.test(genToken(32)), true);
  const strong = passwordStrength(genPassword(24, { upper: true, lower: true, digits: true, symbols: true }));
  eq("strong password entropy >= 80 bits", strong.entropy >= 80, true);
  eq("weak password scores low", passwordStrength("1234").score, 1);
  eq("empty password scores low", passwordStrength("").score, 1);
}

// --- G2: CSP / robots / security.txt ---
{
  const csp = cspBuild({ defaultSrc: "'self'", script: "'self'", style: "'self'", img: "'self' data:", connect: "'self'", frame: "'none'", extra: "base-uri 'self'" });
  eq("csp contains default-src", csp.includes("default-src 'self'"), true);
  eq("csp ends with semicolon", csp.trim().endsWith(";"), true);
  const robots = robotsBuild({ allow: "/\n/public", disallow: "/admin\n*.json", sitemap: "https://example.com/sitemap.xml" });
  eq("robots user-agent first", robots.startsWith("User-agent: *"), true);
  eq("robots disallow lines", robots.split("\n").filter((l) => l.startsWith("Disallow:")).length, 2);
  eq("robots sitemap included", robots.includes("Sitemap: https://example.com/sitemap.xml"), true);
  const sectxt = securityTxt({ contact: "mailto:sec@example.com", expires: "2030-01-01T00:00:00.000Z", policy: "" });
  eq("security.txt contact", sectxt.startsWith("Contact: mailto:sec@example.com"), true);
  eq("security.txt expires", sectxt.includes("Expires: 2030-01-01"), true);
}

// --- G2: real openssl-generated certificate fixture (v4) ---
// Generated with: openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 -subj /CN=DevUtils Test
{
  const PEM = [
  "-----BEGIN CERTIFICATE-----",
  "MIIDETCCAfmgAwIBAgIUC7QqspcxI9Cm9I+DeHW8wuy/lyQwDQYJKoZIhvcNAQEL",
  "BQAwGDEWMBQGA1UEAwwNRGV2VXRpbHMgVGVzdDAeFw0yNjEwMjEyMDIzMzhaFw0z",
  "NjEwMTgyMDIzMzhaMBgxFjAUBgNVBAMMDURldlV0aWxzIFRlc3QwggEiMA0GCSqG",
  "SIb3DQEBAQUAA4IBDwAwggEKAoIBAQCrNDcFMkODlQ6qMJ4Fj+Sa/5MD6PMhLqyF",
  "9Q44+ZQKjk6x1FhObm8d2Rc7OxpxyVMyHS5mTJPlxctBr/K2u+5sOWemyyW1djPo",
  "xXJt28KHFya1FA/73wRAyByJKY+PwnGh4IKTV0hj03ewGPVaGOLeE2CVjMBcqGpw",
  "DMZbApRZt3S3z9ltsTCM8jmSr6ClqGKHaQCbbNzXi91ghFAbsjtR4gdiqzSdX4DD",
  "lc/ePI5rUQBPOhWEDHhxZ9ri0TAqzjImTJQDC4ee9cj/SRBpzwsQnWY4hCF44NPl",
  "XVX6jPzFJVDcfqiCOjPPnVWIFN3yKPvI5JbTF6mvag5xK7edaVl1AgMBAAGjUzBR",
  "MB0GA1UdDgQWBBR9unulqbTkXyUQlBRO4rCkNmKcrjAfBgNVHSMEGDAWgBR9unul",
  "qbTkXyUQlBRO4rCkNmKcrjAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUA",
  "A4IBAQChiLGxLVKxR3NnNIAcpEFDwTifw5+28mmBV1RsIK2J9r8DGN3PV8i9/9eV",
  "NDoYAAQ0PNqc8jx8SrM36t24KTVCZ3hVANTRbaaXYAjlCg6bceh3yWK6G7FEmwBj",
  "DBdCZoeQ0jTmHYVYCKvkJI+ZleDNpwgPuKUE2nopAiyofbEjEo7rW7xYfgruiaPK",
  "PSYazv49vGIuSP8uo9bVQspOJIVnkGTdVsYrvOJUZw/LSo9wG4SWn4Y18lnW3vK2",
  "yfNJ5npR9i8zdQELWx27b5VwRmfEL9zZASp7ZWcQBhsprCT6K5iyI92PxQG+wVS+",
  "Gmb/IOXG8pp7tQwwroRruhg+/cSH",
  "-----END CERTIFICATE-----",
  ].join("\n");
  throws("pem missing block rejected", () => inspectPem("not a pem"));
  eq("pemFormat rewraps 64 cols", pemFormat("-----BEGIN TEST-----\nYQ==\n-----END TEST-----").split("\n").length, 3);
  const basic = inspectPem(PEM);
  eq("cert fixture DER size", basic.derBytes > 400, true);
  const details = await inspectCertificateDocument(PEM);
  eq("cert subject parsed", details.subject.includes("DevUtils Test"), true);
  eq("cert issuer equals subject (self-signed)", details.issuer, details.subject);
  eq("cert signature algorithm", details.signatureAlgorithm, "SHA-256 with RSA");
  eq("cert public key algorithm", details.publicKeyAlgorithm, "RSA");
  eq("cert notAfter in future", (details.notAfter ? new Date(details.notAfter).getTime() : 0) > Date.now(), true);
  eq("cert fingerprint format", /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(details.fingerprintSha256), true);
  eq("truncated pem rejected", await inspectCertificateDocument(PEM.slice(0, PEM.length - 20)).then(() => false, () => true), true);
  eq("mislabeled pem rejected", await inspectCertificateDocument(PEM.replace("CERTIFICATE", "PUBLIC KEY")).then(() => false, () => true), true);
}

// --- G2: regex explain ---
{
  const lines = explainRegex("^\\d{3}-\\d{4}$");
  eq("regex explain start anchor", lines.some((l) => l.includes("start of string")), true);
  eq("regex explain digit class", lines.some((l) => l.includes("any digit")), true);
  eq("regex explain exact-count", lines.some((l) => l.includes("exact-count")), true);
  eq("regex explain produces tokens", lines.length >= 4, true);
}

// --- G2: JSON -> XML (pure string functions; xmlToJson needs DOMParser, browser-only) ---
{
  const xml = jsonToXml('{"name":"api","port":8080}');
  eq("json->xml starts with declaration", xml.startsWith("<?xml"), true);
  eq("json->xml root element present", xml.includes("<root>"), true);
  eq("json->xml nested values", xml.includes("<name>api</name>"), true);
  eq("json->xml escapes entities", jsonToXml('{"a":"<b&c>"}').includes("&lt;"), true);
  throws("json->xml rejects invalid json", () => jsonToXml("{bad}"));
  eq("xml format indents", formatXml("<a><b>x</b></a>").includes("\n"), true);
}

// --- G2: timezone + date helpers ---
{
  eq("timezone berlin formats", formatInZone(new Date("2026-01-15T12:00:00Z"), "Europe/Berlin").length > 0, true);
  throws("timezone invalid rejected", () => formatInZone(new Date(), "Mars/Olympus"));
  const dd = dateDiff("2026-01-01", "2026-01-11");
  eq("dateDiff days", dd.days, 10);
  throws("dateDiff invalid rejected", () => dateDiff("nope", "2026-01-01"));
  eq("addToDate adds month", addToDate("2026-01-15", 1, "months").getMonth(), 1);
  eq("businessDays skips weekend", businessDays("2026-01-05", "2026-01-11"), 5);
  eq("calcAge readable", /years/.test(calcAge("1990-06-15")), true);
}


// --- P4: route classification (404 regression) ---
{
  const c = (r: string, w = true) => classifyRoute(r, w);
  eq("routes: known tool route -> tool", c(TOOLS[0]!.route).kind, "tool");
  eq("routes: home -> home", c("/").kind, "home");
  eq("routes: tools index -> tools", c("/tools").kind, "tools");
  eq("routes: workflows enabled -> workflows", c("/workflows", true).kind, "workflows");
  eq("404: workflows disabled -> not-found", c("/workflows", false).kind, "not-found");
  eq("routes: login -> auth", c("/login").kind, "auth");
  const adminBillingC = c("/admin/billing");
  if (adminBillingC.kind !== "admin") throw new Error("expected admin classification for /admin/billing");
  eq("routes: /admin/billing -> billing section (p19)", adminBillingC.section, "billing");
  const adminC = c("/admin/nonsense");
  if (adminC.kind !== "admin") throw new Error("expected admin classification");
  eq("routes: admin invalid section falls back to overview", adminC.section, "overview");
  const accountC = c("/account/nonsense");
  if (accountC.kind !== "account") throw new Error("expected account classification");
  eq("routes: account invalid section falls back to dashboard", accountC.section, "dashboard");
  eq("routes: known category -> category", c(`/categories/${CATEGORIES[0]!.slug}`).kind, "category");
  eq("404: unknown category slug -> not-found", c("/categories/not-a-real-category").kind, "not-found");
  eq("404: bogus route -> not-found", c("/no-such-tool-xyz").kind, "not-found");
  eq("routes: about still resolves", c("/about").kind, "about");
}


// --- P4: search no-result suggestions ---
{
  eq("suggest: typo query returns suggestions", suggestFallback("jso").length > 0, true);
  eq("suggest: json typo still suggests json tools", suggestFallback("jsn").some((h) => h.title.toLowerCase().includes("json")), true);
  eq("suggest: pure gibberish returns none", suggestFallback("zzzzqqq").length, 0);
}


// --- P4: accessibility attributes (static source checks) ---
{
  const chromeSrc = readFileSync("src/components/chrome.tsx", "utf8");
  const uiSrc = readFileSync("src/components/ui.tsx", "utf8");
  eq("a11y: palette combobox + active descendant", chromeSrc.includes('role="combobox"') && chromeSrc.includes("aria-activedescendant"), true);
  eq("a11y: account disclosure exposes expanded state and controls", chromeSrc.includes("aria-expanded={accountMenu}") && chromeSrc.includes('aria-controls="account-menu"'), true);
  eq("a11y: palette dialog semantics", chromeSrc.includes('role="dialog"') && chromeSrc.includes('aria-modal="true"'), true);
  eq("a11y: shared switch/tablist/aria-pressed", uiSrc.includes('role="switch"') && uiSrc.includes('role="tablist"') && uiSrc.includes("aria-pressed"), true);
  eq("a11y: tabs roving tabIndex", uiSrc.includes("tabIndex={active === t.id ? 0 : -1}"), true);
}

// --- P5: pinned tools + collections (real local repos, two-user isolation) ---
{
  // Minimal in-memory localStorage so repository logic runs in Node.
  class MemoryStorage {
    map = new Map<string, string>();
    getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
    setItem(key: string, value: string) { this.map.set(key, value); }
    removeItem(key: string) { this.map.delete(key); }
  }
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();

// --- P8 B1: presets — full-spec UI helpers + repo behavior ---
{
  eq("p8b1: anonymous preset limit is 30", capabilities.getLimit(null, "saved_presets"), 30);
  const before = (await localPresets.list()).length;
  const now = new Date().toISOString();
  const mk = (toolId: string, name: string, extra: Record<string, boolean | number | string> = {}) => ({ id: `p8-${toolId}-${name}`, toolId, name, config: { dialect: "PostgreSQL", ...extra }, createdAt: now, updatedAt: now, version: 1 as const });
  await localPresets.save(mk("sql", "prod"));
  await localPresets.save(mk("sql", "prod copy", { seed: "abc" }));
  await localPresets.save(mk("json", "quick"));
  eq("p8b1: list per tool filters", (await localPresets.list("sql")).length, 2);
  eq("p8b1: save persists name and config", (await localPresets.list("sql")).find((x) => x.name === "prod")!.config.dialect, "PostgreSQL");
  await localPresets.save({ ...mk("sql", "renamed"), id: "p8-sql-prod", name: "renamed", updatedAt: now });
  eq("p8b1: rename keeps same id", (await localPresets.list("sql")).some((x) => x.id === "p8-sql-prod" && x.name === "renamed"), true);
  const sensitive = mk("cron", "leaky", { token: "s3cr3t", expression: "*/15 * * * *" });
  await localPresets.save(sensitive);
  const storedLeaky = (await localPresets.list("cron")).find((x) => x.id === sensitive.id);
  eq("p8b1: sanitization strips sensitive keys", "token" in (storedLeaky?.config ?? {}), false);
  let parseThrew = false;
  try { parsePresetExport('{"toolId":"json","name":"x","config":{"a":1}}', "sql"); } catch { parseThrew = true; }
  eq("p8b1: import rejects wrong toolId", parseThrew, true);
  let malformedThrew = false;
  try { parsePresetExport("{not json", "sql"); } catch { malformedThrew = true; }
  eq("p8b1: import rejects malformed JSON", malformedThrew, true);
  const good = parsePresetExport('{"toolId":"sql","name":"shared","config":{"dialect":"MySQL"}}', "sql");
  eq("p8b1: import parse keeps safe config", good.config.dialect, "MySQL");
  await localPresets.remove("p8-sql-prod copy");
  eq("p8b1: delete removes only the target", (await localPresets.list("sql")).some((x) => x.id === "p8-sql-prod copy"), false);
  for (const id of ["p8-sql-prod", "p8-sql-prod copy", "p8-json-quick", "p8-cron-leaky"]) await localPresets.remove(id);
  eq("p8b1: cleanup restores count", (await localPresets.list()).length, before);
}

// --- P8 B2: workflows — static validation, import/export, versioning ---
{
  const known = operations.list().map((op) => op.id);
  const step = (id: string, operationId: string, label: string, config?: Record<string, boolean | number | string>) => ({ id, operationId, label, ...(config ? { config } : {}) });
  eq("p8b2: empty steps rejected", validateSteps([], known).length > 0, true);
  eq("p8b2: unknown operation rejected", validateSteps([step("a", "nope.nope", "A")], known).some((i) => i.message.includes("Unknown operation")), true);
  eq("p8b2: over 20 steps rejected", validateSteps(Array.from({ length: 21 }, (_, i) => step(`s${i}`, "json.validate", `S${i}`)), known).length > 0, true);
  eq("p8b2: duplicate step ids rejected", validateSteps([step("a", "json.validate", "A"), step("a", "json.format", "B")], known).some((i) => i.message.includes("Duplicate")), true);
  eq("p8b2: bad config type rejected", validateSteps([step("a", "json.validate", "A", { bad: null as unknown as boolean })], known).some((i) => i.message.includes("must be a string")), true);
  eq("p8b2: over-long label rejected", validateSteps([step("a", "json.validate", "x".repeat(101))], known).some((i) => i.message.includes("100 characters")), true);
  eq("p8b2: valid chain passes", validateSteps([step("v", "json.validate", "Validate"), step("f", "json.format", "Format"), step("y", "json.to-yaml", "To YAML")], known), []);
  let threw = false;
  try { parseWorkflowExport("{bad json"); } catch { threw = true; }
  eq("p8b2: malformed import rejected", threw, true);
  threw = false;
  try { parseWorkflowExport('{"steps":[{"operationId":"json.validate","label":"V"}]}'); } catch { threw = true; }
  eq("p8b2: nameless import rejected", threw, true);
  threw = false;
  try { parseWorkflowExport('{"name":"x","steps":[]}'); } catch { threw = true; }
  eq("p8b2: steps-less import rejected", threw, true);
  const imported = parseWorkflowExport('{"name":"Imported","description":"d","steps":[{"operationId":"json.validate","label":"V"},{"operationId":"json.format","label":"F"}]}');
  eq("p8b2: import maps steps and source", [imported.source, imported.steps.map((st) => st.operationId)], ["custom", ["json.validate", "json.format"]]);
  const base = { id: "wf-rt", name: "RT", description: "roundtrip", steps: [step("v", "json.validate", "Validate"), step("f", "json.format", "Format")], source: "custom" as const, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1 as const };
  const rt = parseWorkflowExport(JSON.stringify(serializeWorkflowExport(base)));
  eq("p8b2: export round trip keeps steps", rt.steps.map((st) => st.operationId), ["json.validate", "json.format"]);
  clearAllVersions();
  const wf = { ...base, id: "wf-ver" };
  snapshotVersion(wf);
  eq("p8b2: snapshot creates version 1", listVersions("wf-ver")[0]!.version, 1);
  snapshotVersion({ ...wf, name: "Second" });
  eq("p8b2: second snapshot newest-first", listVersions("wf-ver").map((r) => r.version), [2, 1]);
  for (let i = 0; i < 7; i++) snapshotVersion({ ...wf, name: `N${i}` });
  eq("p8b2: history capped at 5", listVersions("wf-ver").length, 5);
  snapshotVersion({ ...base, id: "wf-other" });
  clearVersions("wf-ver");
  eq("p8b2: clearVersions removes only target", [listVersions("wf-ver").length, listVersions("wf-other").length], [0, 1]);
  clearAllVersions();
  eq("p8b2: clearAllVersions empties history", listVersions("wf-other").length, 0);
}

// --- P8 B3: workflow run history - privacy-safe, no payloads ---
{
  clearAllRuns();
  const run = {
    workflowId: "wf-h",
    startedAt: "2026-01-01T00:00:01.000Z",
    completedAt: "2026-01-01T00:00:02.000Z",
    steps: [
      { step: { id: "v", operationId: "json.validate", label: "Validate" }, output: "supersecret-output-value", durationMs: 5 },
      { step: { id: "f", operationId: "json.format", label: "Format" }, output: { nested: "data" }, durationMs: 7 },
    ],
    output: "final-secret-payload",
  } as unknown as WorkflowRun;
  recordRun({ workflowId: "wf-h", workflowName: "History test", run });
  recordRun({ workflowId: "wf-h", workflowName: "History test", failure: "Step 2 exploded" });
  const logs = listRuns("wf-h");
  eq("p8b3: failure recorded newest-first", [logs.length, logs[0]!.success, logs[1]!.success], [2, false, true]);
  eq("p8b3: step labels and durations kept", logs[1]!.steps.map((entry) => entry.label), ["Validate", "Format"]);
  eq("p8b3: total duration summed", logs[1]!.durationMs, 12);
  eq("p8b3: no output payload persisted", JSON.stringify(logs).includes("secret"), false);
  eq("p8b3: failure message persisted", logs[0]!.failure ?? "", "Step 2 exploded");
  recordRun({ workflowId: "wf-other", workflowName: "Other", failure: "x" });
  eq("p8b3: per-workflow filter", listRuns("wf-h").length, 2);
  for (let i = 0; i < 60; i++) recordRun({ workflowId: "wf-cap", workflowName: "Cap", failure: "x" });
  eq("p8b3: history capped at 50", listRuns("wf-cap").length, 50);
  clearRuns("wf-h");
  eq("p8b3: clear removes only target", [listRuns("wf-h").length, listRuns("wf-other").length], [0, 1]);
  clearAllRuns();
  eq("p8b3: clearAll empties history", listRuns("wf-other").length, 0);
}

// --- P8 B4: quota awareness formatting ---
{
  const counts = { savedWorkflows: 0, workflowRuns: 0, apiRequests: 0 };
  const anon = quotaStatus(counts, "anonymous");
  eq("p8b4: anonymous saved workflows limit is 12", anon.find((e) => e.metric === "workflows saved")!.limit, 12);
  eq("p8b4: anonymous api requests limit is 0 (api disabled)", anon.find((e) => e.metric === "API requests")!.limit, 0);
  eq("p8b4: workflow runs have no cap", anon.find((e) => e.metric === "workflow runs")!.limit, null);
  const free = quotaStatus({ ...counts, savedWorkflows: 10 }, "free");
  eq("p8b4: free saved workflows limit is 25", free.find((e) => e.metric === "workflows saved")!.limit, 25);
  eq("p8b4: 10/25 is ok", free.find((e) => e.metric === "workflows saved")!.kind, "ok");
  const near = quotaStatus({ ...counts, savedWorkflows: 21 }, "free");
  eq("p8b4: 21/25 crosses near threshold", near.find((e) => e.metric === "workflows saved")!.kind, "near");
  const over = quotaStatus({ ...counts, savedWorkflows: 25 }, "free");
  eq("p8b4: 25/25 is over", over.find((e) => e.metric === "workflows saved")!.kind, "over");
  const pro = quotaStatus({ ...counts, savedWorkflows: 900 }, "pro");
  eq("p8b4: pro saved workflows unlimited", pro.find((e) => e.metric === "workflows saved")!.limit, null);
  eq("p8b4: uncapped label formatting", quotaLabel({ metric: "workflow runs", used: 900, limit: null, kind: "ok" }).includes("no cap"), true);
}

// --- P9 B1: OpenTelemetry + incident tooling ---
{
  const tp = parseTraceparent("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");
  eq("p9b1: traceparent parses", [tp.version, tp.traceId.length, tp.parentId.length, tp.flags], ["00", 32, 16, "01"]);
  eq("p9b1: traceparent round-trips", buildTraceparent("4bf92f3577b34da6a3ce929d0e0e4736", "00f067aa0ba902b7", "01"), "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");
  throws("p9b1: traceparent rejects wrong field count", () => parseTraceparent("00-abc-01"));
  throws("p9b1: traceparent rejects all-zero trace id", () => parseTraceparent("00-00000000000000000000000000000000-00f067aa0ba902b7-01"));
  throws("p9b1: traceparent rejects uppercase hex", () => parseTraceparent("00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01"));
  throws("p9b1: traceparent rejects ff version", () => parseTraceparent("ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"));

  const span = { traceId: "4bf92f3577b34da6a3ce929d0e0e4736", spanId: "00f067aa0ba902b7", name: "GET /users", kind: "SPAN_KIND_SERVER", status: { code: "STATUS_CODE_OK" }, startTimeUnixNano: 1000000000, endTimeUnixNano: 2000000000, attributes: [{ key: "http.method", value: { stringValue: "GET" } }] };
  const summary = inspectSpan(span);
  eq("p9b1: span inspector summarizes", [summary.valid, summary.name, summary.kind, summary.status, summary.durationMs, summary.attributes], [true, "GET /users", "server", "OK", 1000, 1]);
  eq("p9b1: span inspector flags invalid ids", inspectSpan({ name: "x" }).valid, false);

  const config = buildCollectorConfig({ otlpGrpcPort: 4317, otlpHttpPort: 4318, prometheusExporter: true, prometheusPort: 8889, debugExporter: false });
  eq("p9b1: collector config grpc endpoint", config.includes("0.0.0.0:4317"), true);
  eq("p9b1: collector config prometheus exporter", config.includes("prometheus"), true);
  throws("p9b1: collector config rejects bad port", () => buildCollectorConfig({ otlpGrpcPort: 0, otlpHttpPort: 4318, prometheusExporter: true, prometheusPort: 8889, debugExporter: false }));
  throws("p9b1: collector config requires exporter", () => buildCollectorConfig({ otlpGrpcPort: 4317, otlpHttpPort: 4318, prometheusExporter: false, prometheusPort: 0, debugExporter: false }));

  const pm = buildPostmortem({ title: "API latency spike", severity: "sev2", timeline: [{ time: "09:12", event: "Latency crossed 2s p95" }, { time: "09:40", event: "Root cause found" }], impact: "Slow responses for 12% of users", rootCause: "Connection-pool exhaustion", resolution: "Raised pool size", actionItems: ["Add pool alerts", "Document playbook"] });
  eq("p9b1: postmortem has severity header", pm.includes("**Severity:** SEV2 - major"), true);
  eq("p9b1: postmortem renders timeline", [pm.includes("- **09:12** - Latency crossed 2s p95"), pm.includes("- **09:40** - Root cause found")], [true, true]);
  eq("p9b1: postmortem renders action items", [pm.includes("- [ ] Add pool alerts"), pm.includes("- [ ] Document playbook")], [true, true]);
  throws("p9b1: postmortem requires timeline", () => buildPostmortem({ title: "x", severity: "sev3", timeline: [], impact: "", rootCause: "", resolution: "", actionItems: [] }));
}

// --- P9 B2: CloudWatch / Terraform plan / RBAC / Helm ---
{
  const q = buildCloudWatchQuery({ namespace: "AWS/EC2", metricName: "CPUUtilization", statistic: "avg", dimensions: [{ name: "InstanceId", value: "i-123" }] });
  eq("p9b2: metrics insights select clause", q.includes('SELECT AVG(CPUUtilization) FROM "AWS/EC2"'), true);
  eq("p9b2: metrics insights where clause", q.includes("WHERE InstanceId = 'i-123'"), true);
  throws("p9b2: metrics insights rejects bad statistic", () => buildCloudWatchQuery({ namespace: "AWS/EC2", metricName: "CPUUtilization", statistic: "median", dimensions: [] }));
  throws("p9b2: metrics insights rejects bad metric name", () => buildCloudWatchQuery({ namespace: "AWS/EC2", metricName: "bad metric!", statistic: "AVG", dimensions: [] }));

  const alarm = buildCloudWatchAlarm({ alarmName: "high-cpu", namespace: "AWS/EC2", metricName: "CPUUtilization", statistic: "AVG", threshold: 80, comparisonOperator: "GreaterThanThreshold", periodSeconds: 300, evaluationPeriods: 2 });
  eq("p9b2: alarm fields", [alarm.AlarmName, alarm.Threshold, alarm.ComparisonOperator, alarm.Period, alarm.EvaluationPeriods], ["high-cpu", 80, "GreaterThanThreshold", 300, 2]);
  throws("p9b2: alarm rejects bad comparison", () => buildCloudWatchAlarm({ alarmName: "x", namespace: "AWS/EC2", metricName: "CPUUtilization", statistic: "AVG", threshold: 1, comparisonOperator: "equals", periodSeconds: 60, evaluationPeriods: 1 }));
  throws("p9b2: alarm rejects zero evaluation periods", () => buildCloudWatchAlarm({ alarmName: "x", namespace: "AWS/EC2", metricName: "CPUUtilization", statistic: "AVG", threshold: 1, comparisonOperator: "LessThanThreshold", periodSeconds: 60, evaluationPeriods: 0 }));

  const plan = inspectTerraformPlan({ resource_changes: [
    { address: "aws_instance.web", change: { actions: ["create"] } },
    { address: "aws_s3_bucket.logs", change: { actions: ["update"] } },
    { address: "aws_iam_user.old", change: { actions: ["delete"] } },
    { address: "aws_security_group.api", change: { actions: ["delete", "create"] } },
  ] });
  eq("p9b2: plan action summary", [plan.total, plan.create, plan.update, plan.delete, plan.replace, plan.noop], [4, 1, 1, 1, 1, 0]);
  eq("p9b2: plan flags destroys and replacements", [plan.destroys, plan.replacements], [["aws_iam_user.old"], ["aws_security_group.api"]]);
  throws("p9b2: plan inspector rejects non-plan input", () => inspectTerraformPlan({}));

  const rbac = buildRbacBinding({ kind: "Role", name: "pod-reader", subjects: [{ kind: "ServiceAccount", name: "api", namespace: "default" }], rules: [{ verbs: ["get", "list"], resources: ["pods"], apiGroups: [""] }] });
  eq("p9b2: rbac role and binding", [rbac.includes("kind: Role\n"), rbac.includes("kind: RoleBinding"), rbac.includes("name: pod-reader"), rbac.includes('verbs: ["get", "list"]')], [true, true, true, true]);
  throws("p9b2: rbac rejects empty rules", () => buildRbacBinding({ kind: "Role", name: "x", subjects: [{ kind: "User", name: "alice" }], rules: [] }));
  throws("p9b2: rbac rejects bad subject kind", () => buildRbacBinding({ kind: "Role", name: "x", subjects: [{ kind: "Robot" as never, name: "r2d2" }], rules: [{ verbs: ["get"], resources: ["pods"], apiGroups: [""] }] }));

  const values = buildHelmValues({ releaseName: "web", namespace: "apps", replicas: 3, imageRepository: "nginx", imageTag: "1.25", serviceType: "ClusterIP", servicePort: 8080 });
  eq("p9b2: helm values fields", [values.includes("replicaCount: 3"), values.includes("repository: nginx"), values.includes("tag: 1.25"), values.includes("type: ClusterIP"), values.includes("port: 8080")], [true, true, true, true, true]);
  throws("p9b2: helm rejects bad service type", () => buildHelmValues({ releaseName: "w", namespace: "apps", replicas: 1, imageRepository: "nginx", imageTag: "1", serviceType: "ExternalName" as never, servicePort: 80 }));
  throws("p9b2: helm rejects zero replicas", () => buildHelmValues({ releaseName: "w", namespace: "apps", replicas: 0, imageRepository: "nginx", imageTag: "1", serviceType: "ClusterIP", servicePort: 80 }));
}

// --- P9 B3: Nginx / Apache / IAM review / PromQL lint ---
{
  const nginxOk = validateNginxConfig("server {\n  listen 80;\n  server_name example.com;\n  location / {\n    proxy_pass http://app;\n  }\n}\n");
  eq("p9b3: nginx valid config passes", nginxOk.ok, true);
  const nginxBad = validateNginxConfig("server {\n  listen 80\n  server_name example.com\n}\n}\n");
  eq("p9b3: nginx catches missing semicolons and extra brace", [nginxBad.ok, nginxBad.issues.some((i) => i.message.includes("';'")), nginxBad.issues.some((i) => i.message.includes("Unbalanced"))], [false, true, true]);
  throws("p9b3: nginx rejects empty input", () => validateNginxConfig("   "));

  const apacheOk = validateApacheConfig("<VirtualHost *:80>\n  ServerName example.com\n</VirtualHost>\n");
  eq("p9b3: apache valid config passes", apacheOk.ok, true);
  const apacheBad = validateApacheConfig("<Directory /var/www>\n  AllowOverride None\n</Location>\n");
  eq("p9b3: apache catches mismatched tags", [apacheBad.ok, apacheBad.issues.some((i) => i.message.includes("does not match"))], [false, true]);
  eq("p9b3: apache catches unclosed tag", validateApacheConfig("<IfModule mod_rewrite.c>\n  RewriteEngine On\n").issues.some((i) => i.message.includes("Unclosed tag")), true);

  const review = reviewIamPolicy({ Statement: [
    { Effect: "Allow", Action: ["s3:GetObject"], Resource: "arn:aws:s3:::bucket/*" },
    { Effect: "Allow", Action: ["*"], Resource: "*" },
  ] });
  eq("p9b3: iam review counts statements and finds dangers", [review.statementCount, review.ok, review.findings.some((f) => f.severity === "danger" && f.statement === 2)], [2, false, true]);
  eq("p9b3: iam review leaves scoped statements clean", review.findings.some((f) => f.statement === 1 && f.severity === "danger"), false);
  throws("p9b3: iam review rejects non-policy input", () => reviewIamPolicy({}));

  eq("p9b3: promql lint passes valid expression", lintPromQl('sum(rate(http_requests_total{job="api"}[5m])) by (job)').ok, true);
  const promBad = lintPromQl('rate(http_requests_total{job="api"');
  eq("p9b3: promql lint catches unbalanced parens and braces", [promBad.ok, promBad.issues.some((i) => i.message.includes("parentheses")), promBad.issues.some((i) => i.message.includes("matchers"))], [false, true, true]);
  eq("p9b3: promql lint catches bad range unit", lintPromQl("rate(x[5mins])").issues.some((i) => i.message.includes("Unknown range unit")), true);
  eq("p9b3: promql lint catches quantile out of range", lintPromQl("histogram_quantile(1.5, sum by (le) (rate(x[5m])))").issues.some((i) => i.message.includes("between 0 and 1")), true);
  throws("p9b3: promql lint rejects empty input", () => lintPromQl(" "));
}

// --- P10 B1: OpenAPI / GraphQL / HAR / assertions ---
{
  const spec = { openapi: "3.0.0", info: { title: "Users", version: "1.0.0" }, paths: { "/users": { get: { operationId: "listUsers", responses: { "200": { description: "ok" } } }, post: { operationId: "createUser", responses: { "201": { description: "created" } } } } } };
  eq("p10b1: openapi valid spec passes", validateOpenApiDoc(spec).ok, true);
  eq("p10b1: openapi catches missing responses", validateOpenApiDoc({ openapi: "3.0.0", info: { title: "t", version: "1" }, paths: { "/users": { get: {} } } }).issues.some((i) => i.message.includes("responses")), true);
  eq("p10b1: openapi catches path without slash", validateOpenApiDoc({ openapi: "3.0.0", info: { title: "t", version: "1" }, paths: { "users": { get: { responses: { "200": { description: "ok" } } } } } }).issues.some((i) => i.message.includes("must start with '/'")), true);
  eq("p10b1: openapi rejects swagger 2.1", validateOpenApiDoc({ swagger: "2.1", info: { title: "t", version: "1" }, paths: {} }).issues.some((i) => i.message.includes("2.0")), true);
  const ops = listOpenApiOperations(spec);
  eq("p10b1: openapi lists operations", [ops.length, ops[0].method, ops[0].operationId, ops[1].method, ops[1].operationId], [2, "GET", "listUsers", "POST", "createUser"]);

  eq("p10b1: graphql lint passes valid query", lintGraphQL("query User($id: ID!) { user(id: $id) { name } }").ok, true);
  eq("p10b1: graphql lint catches undeclared variable", lintGraphQL("query { user(id: $id) { name } }").issues.some((i) => i.message.includes("never declared")), true);
  eq("p10b1: graphql lint catches unbalanced braces", lintGraphQL("query { user { name }").issues.some((i) => i.message.includes("braces")), true);

  const har = { log: { entries: [
    { request: { method: "GET", url: "https://api.example.com/users", headers: [{ name: "Accept", value: "application/json" }] } },
    { request: { method: "POST", url: "https://api.example.com/users", headers: [{ name: "Authorization", value: "Bearer SECRET" }] } },
  ] } };
  const harResult = inspectHar(har);
  eq("p10b1: har inspects requests", [harResult.requests.length, harResult.requests[0].method, harResult.requests[1].url], [2, "GET", "https://api.example.com/users"]);
  eq("p10b1: har flags credential headers with warning", [harResult.requests[1].hasCredentialHeaders, harResult.warning !== null], [true, true]);
  eq("p10b1: har summary never echoes header values", JSON.stringify(harResult).includes("SECRET"), false);

  const results = evaluateAssertions({ status: 200, body: { user: { id: 42, name: "maya" } }, assertions: [
    { kind: "statusEquals", expected: 200 },
    { kind: "bodyContains", expected: "maya" },
    { kind: "jsonPathEquals", expected: "user.id", actual: 42 },
    { kind: "jsonPathEquals", expected: "user.name", actual: "someone-else" },
  ] });
  eq("p10b1: assertions evaluate", [results.length, results[0].passed, results[1].passed, results[2].passed, results[3].passed], [4, true, true, true, false]);
  throws("p10b1: assertions require at least one", () => evaluateAssertions({ status: 200, assertions: [] }));
}
// --- P10 B2: request builder lib + routing ---
{
  const HB = "{" + "{host}" + "}";
  const TB = "{" + "{token}" + "}";
  eq("p10b2: interpolate substitutes known vars", interpolate("https://" + HB + "/x", { host: "api.example.com" }), "https://api.example.com/x");
  eq("p10b2: interpolate leaves unknown vars", interpolate("Bearer " + TB, {}), "Bearer " + TB);
  eq("p10b2: parseHeaderLines splits name and value", parseHeaderLines("Authorization: Bearer x\n# comment\n\nContent-Type: application/json"), [{ name: "Authorization", value: "Bearer x" }, { name: "Content-Type", value: "application/json" }]);
  throws("p10b2: parseHeaderLines rejects missing colon", () => parseHeaderLines("Authorization Bearer x"));
  eq("p10b2: buildRequestUrl appends query", buildRequestUrl({ ...emptyRequest(), url: "https://api.example.com/users", query: [{ name: "limit", value: "10" }] }, {}), "https://api.example.com/users?limit=10");
  throws("p10b2: buildRequestUrl rejects non-http schemes", () => buildRequestUrl({ ...emptyRequest(), url: "ftp://example.com" }, {}));
  throws("p10b2: buildRequestUrl rejects empty URL", () => buildRequestUrl({ ...emptyRequest(), url: "  " }, {}));
  eq("p10b2: bearer auth header built", buildRequestHeaders({ ...emptyRequest(), url: "https://api.example.com", auth: { type: "bearer", token: TB } }, { token: "abc" })[0], { name: "Authorization", value: "Bearer abc" });
  throws("p10b2: bearer without token fails", () => buildRequestHeaders({ ...emptyRequest(), url: "https://x.com", auth: { type: "bearer" } }, {}));
  eq("p10b2: basic auth header built", buildRequestHeaders({ ...emptyRequest(), url: "https://api.example.com", auth: { type: "basic", username: "u", password: "p" } }, {})[0].name, "Authorization");
  eq("p10b2: apikey auth uses custom header", buildRequestHeaders({ ...emptyRequest(), url: "https://x.com", auth: { type: "apikey", token: "k", headerName: "X-Api-Key-Custom" } }, {})[0].name, "X-Api-Key-Custom");
  throws("p10b2: GET with body rejected", () => buildRequestBody({ ...emptyRequest(), method: "GET", url: "https://x.com", body: "data" }, {}));
  throws("p10b2: bad JSON body rejected", () => buildRequestBody({ ...emptyRequest(), method: "POST", url: "https://x.com", body: "{bad" }, {}));
  const summary = summarizeResponse({ status: 200, statusText: "OK", ok: true, headers: { "content-type": "application/json" }, bodyText: '{"ok":true}', durationMs: 42 });
  eq("p10b2: response summary fields", [summary.status, summary.ok, summary.contentType, summary.bodyPreview], [200, true, "application/json", '{"ok":true}']);
  eq("p10b2: route classifier knows api-testing", classifyRoute("/api-testing", true, true).kind, "api_testing");
  eq("p10b2: route classifier 404s when disabled", classifyRoute("/api-testing", true, false).kind, "not-found");
}











const pinned = localPinnedTools;
  await pinned.pin("json");
  await pinned.pin("regex");
  eq("p5: pin order preserved", (await pinned.list()).map((x) => x.toolId), ["json", "regex"]);
  eq("p5: reorder applied", (await pinned.reorder(["regex", "json"])).map((x) => x.toolId), ["regex", "json"]);
  eq("p5: unpin removes only the target", (await pinned.unpin("json")).map((x) => x.toolId), ["regex"]);

const collections = localCollections;
  const created = await collections.create({ name: "Ops", description: "Daily" });
  eq("p5: collection created", (await collections.list()).map((c) => c.name), ["Ops"]);
  let duplicateRejected = false;
  await collections.create({ name: "Ops" }).then(() => { duplicateRejected = false; }, () => { duplicateRejected = true; });
  eq("p5: duplicate collection name rejected", duplicateRejected, true);
  await collections.addItem(created.id, "tool", "json");
  eq("p5: collection item added", (await collections.items(created.id)).map((i) => i.targetId), ["json"]);
  await collections.removeItem(created.id, "json");
  eq("p5: collection item removed", (await collections.items(created.id)).length, 0);
  await collections.update(created.id, { description: "Weekly" });
  eq("p5: collection update persists", (await collections.list())[0]!.description, "Weekly");
  await collections.remove(created.id);
  eq("p5: collection removed", (await collections.list()).length, 0);

// Two-user isolation through the real adaptive layer.
  const makeAuth = () => {
    let listener: ((user: { id: string } | null) => void) | null = null;
    const auth = {
      subscribe: (fn: (user: { id: string } | null) => void) => { listener = fn; return () => { listener = null; }; },
      emit: (user: { id: string } | null) => { listener?.(user); },
    };
    return auth as unknown as AuthProvider & { emit: (user: { id: string } | null) => void };
  };
  class StubRepo {
    calls: string[] = [];
    scope: string | null | undefined;
    items: { toolId: string; sortOrder: number; createdAt: string }[] = [];
    async list() { this.calls.push("list"); return this.items.slice(); }
    async pin(id: string) { this.calls.push("pin:" + id); return this.items.slice(); }
    async unpin(id: string) { this.calls.push("unpin:" + id); return this.items.slice(); }
    async reorder(ids: string[]) { this.calls.push("reorder:" + ids.join("+")); return this.items.slice(); }
    subscribe(listener: (items: { toolId: string; sortOrder: number; createdAt: string }[]) => void) { this.calls.push("subscribe"); listener(this.items.slice()); return () => {}; }
    setUserScope(id: string | null) { this.scope = id; this.calls.push("scope:" + String(id)); }
  }

const auth = makeAuth();
  const local = new StubRepo();
  const cloud = new StubRepo();
  local.items = [{ toolId: "local-only", sortOrder: 0, createdAt: "" }];
  const repo = new AdaptivePinnedToolsRepository(
    auth,
    local as unknown as PinnedToolsRepository,
    cloud as unknown as PinnedToolsRepository & { setUserScope?: (userId: string | null) => void },
  );
  await repo.list();
  eq("p5 isolation: anonymous routes to local", local.calls.includes("list") && cloud.calls.length === 0, true);

cloud.items = [{ toolId: "a-item", sortOrder: 0, createdAt: "" }];
  auth.emit({ id: "user-a" });
  const seen: string[] = [];
  const unsubscribe = repo.subscribe((items) => { seen.push(items.map((i) => i.toolId).join(",")); });
  eq("p5 isolation: sign-in hands cloud scope user-a", cloud.scope, "user-a");
  await repo.list();
  eq("p5 isolation: signed-in routes to cloud", cloud.calls.includes("list") && local.calls.filter((c) => c === "list").length === 1, true);

auth.emit(null);
  eq("p5 isolation: sign-out rescopes cloud to null", cloud.scope, null);
  cloud.items = [{ toolId: "b-item", sortOrder: 0, createdAt: "" }];
  auth.emit({ id: "user-b" });
  eq("p5 isolation: switch sequence is A, cleared, local, cleared, B", seen.join(" | "), "a-item |  | local-only |  | b-item");
  unsubscribe();
}

// --- P5: account routes for collections + consolidated settings ---
{
  const collectionsRoute = classifyRoute("/account/collections", false);
  if (collectionsRoute.kind !== "account") throw new Error("expected account classification");
  eq("routes: collections account section classifies", collectionsRoute.section, "collections");
  eq("routes: security account URL still classifies as account", classifyRoute("/account/security", false).kind, "account");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

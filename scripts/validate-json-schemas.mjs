import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { registerScheduledAnnotations } from "./scheduled-schema-source.mjs";
import { workflowValidators } from "./workflow-schema-validator.mjs";
import { loadMarketSelectionSource, marketSelectionSourcePath } from "./market-selection-source.mjs";
import { loadBrokerSource, brokerSourcePath } from "./market-broker-source.mjs";
import { loadMarketHostSource, loadMarketProviderSource } from "./market-host-source.mjs";
import { loadWebRetrievalSource, sourcePath as webRetrievalSourcePath } from "./web-retrieval-source.mjs";
import { loadBuiltinWebSource, family as builtinWebFamily } from "./builtin-web-source.mjs";
import { registerGovernanceAnnotations } from "./schema-governance-annotations.mjs";

async function findSchemas(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await findSchemas(fullPath)));
    else if (entry.name.endsWith(".json")) files.push(fullPath);
  }
  return files;
}

const ajv = new Ajv2020({ allErrors: true, strict: true });
ajv.addKeyword({keyword: "x-sensitive", schemaType: "boolean"});
addFormats(ajv);
ajv.addFormat("int64", { type: "number", validate: Number.isSafeInteger });
registerScheduledAnnotations(ajv);
registerGovernanceAnnotations(ajv);
for (const keyword of [
  "x-yijie-max-reasoning-items-per-turn",
  "x-yijie-max-reasoning-utf8-bytes-per-turn",
  "x-yijie-max-total-utf8-bytes",
  "x-yijie-max-utf8-bytes",
  "x-yijie-max-json-depth",
]) {
  ajv.addKeyword({ keyword, schemaType: "number" });
}
ajv.addKeyword({
  keyword: "x-yijie-max-sse-data-utf8-bytes",
  schemaType: "number",
  type: "object",
  errors: false,
  validate: (maximum, value) => Buffer.byteLength(JSON.stringify(value), "utf8") <= maximum,
});
ajv.addKeyword({ keyword: "x-yijie-content-index-rule", schemaType: "string" });
ajv.addKeyword({ keyword: "x-yijie-projection-limit-policy", schemaType: "object" });
ajv.addKeyword({ keyword: "x-yijie-command-tool-projection-policy", schemaType: "object" });
ajv.addKeyword({ keyword: "x-yijie-command-approval-policy", schemaType: "object" });
ajv.addKeyword({
  keyword: "x-yijie-approval-time-window",
  schemaType: "object",
  type: "object",
  errors: false,
  validate: (policy, value) => {
    const requestedAt = Date.parse(value[policy.requested_at_field]);
    const expiresAt = Date.parse(value[policy.expires_at_field]);
    if (!Number.isFinite(requestedAt) || !Number.isFinite(expiresAt)) return false;
    if (expiresAt - requestedAt !== policy.ttl_seconds * 1000) return false;
    if (!policy.resolved_at_field) return true;
    const resolvedAt = Date.parse(value[policy.resolved_at_field]);
    if (!Number.isFinite(resolvedAt) || resolvedAt < requestedAt) return false;
    const isDeadlineOutcome = value[policy.outcome_field] === policy.deadline_outcome;
    return isDeadlineOutcome ? resolvedAt >= expiresAt : resolvedAt < expiresAt;
  },
});
for (const keyword of ["x-event-schema-version", "x-resource-version"]) ajv.addKeyword({keyword,schemaType:"number"});
for (const keyword of ["x-media-types", "x-http"]) ajv.addKeyword({keyword,schemaType:"object"});
for (const keyword of ["x-tools", "x-mcp", "x-private-http", "x-provider"]) ajv.addKeyword({keyword,schemaType:"object"});
ajv.addKeyword({keyword:"x-expert-routes",schemaType:"array"});
ajv.addKeyword({keyword:"x-version",schemaType:"string"});
ajv.addKeyword({keyword:"x-artifact-status-authority",schemaType:"string"});
// Workspace publication describes its response header and reason vocabulary.
ajv.addKeyword({keyword: "x-reason-header", schemaType: "string", metaSchema: {type: "string", minLength: 1}});
ajv.addKeyword({keyword: "x-error-reasons", schemaType: "object", metaSchema: {type: "object", additionalProperties: {type: "string"}}});
const files = process.argv.includes('--document-runtime-only') ? ['jsonschema/document-runtime/v1.schema.json'] : (await findSchemas("jsonschema")).sort();
const documents = [];
for (const file of files) {
  if (file === "jsonschema/workflow-editor/bridge-v1.schema.json") {
    // Resolve OpenAPI-backed components through the digest-checked projection.
    workflowValidators();
    continue;
  }
  const schema = JSON.parse(await readFile(file, "utf8"));
  ajv.addSchema(schema);
  documents.push({ file, schema });
}

// The private IPC family intentionally lives outside the generic public-SDK
// schema scan. Register its authoritative same-source projection explicitly;
// validate the manifest and every wire definition without changing HTTP rules.
if (!process.argv.includes('--document-runtime-only')) {
const marketSelectionSchema = loadMarketSelectionSource().schema;
ajv.addSchema(marketSelectionSchema);
documents.push({ file: marketSelectionSourcePath, schema: marketSelectionSchema });
const brokerSchema = loadBrokerSource().schema;
ajv.addSchema(brokerSchema);
documents.push({ file: brokerSourcePath, schema: brokerSchema });
for (const family of [loadMarketHostSource(), loadMarketProviderSource()]) {
  ajv.addSchema(family.schema);
  documents.push({ file: family.manifest.wire_authority, schema: family.schema });
}
const webRetrievalSchema = loadWebRetrievalSource().schema;
ajv.addSchema(webRetrievalSchema);
documents.push({ file: webRetrievalSourcePath, schema: webRetrievalSchema });
const builtinWebSchema = loadBuiltinWebSource().schema;
ajv.addSchema(builtinWebSchema);
documents.push({file: builtinWebFamily + '/wire.schema.json', schema: builtinWebSchema});
}

// Register all canonical sources before compilation so directory order is not
// part of the contract. The workflow check above retains its existing authority.
for (const { file, schema } of documents) {
  ajv.compile(schema);
  if (file === 'jsonschema/document-runtime/v1.schema.json') {
    for (const name of Object.keys(schema.definitions)) ajv.compile({$ref:`${schema.$id}#/definitions/${name}`});
  }
  if (file.startsWith("jsonschema/scheduled-tasks/") || file === 'jsonschema/skills/market-v2.schema.json' || file.startsWith("compatibility/market-") || file === webRetrievalSourcePath || file.startsWith(builtinWebFamily + '/')) {
    for (const name of Object.keys(schema.$defs ?? {})) {
      ajv.compile({ $ref: `${schema.$id}#/$defs/${name}` });
    }
  }
}

console.log(process.argv.includes('--document-runtime-only') ? 'Validated document runtime schema and every definition.' : `Validated ${files.length} JSON Schema documents and the private market wire authorities.`);

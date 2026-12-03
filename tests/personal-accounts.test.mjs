import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";

function source(surface, name) {
  return parse(readFileSync(new URL("../openapi/" + surface + "/" + name + ".yaml", import.meta.url), "utf8"));
}
test("personal admission accepts bounded display labels independently of the local conversation", () => {
  const spec = source("public", "personal-accounts");
  const open = spec.paths["/v1/me/personal-workspace"].post;
  assert.deepEqual(spec.security, [{ userBearer: [] }]);
  assert.equal(open.requestBody, undefined);
  assert(open.responses["200"] && open.responses["201"]);
  const intent = spec.components.schemas.SendIntent;
  assert.equal(intent.additionalProperties, false);
  assert.deepEqual(Object.keys(intent.properties).sort(), ["conversation_ref","display","host_instance_id","intent_revision","task_id"]);
  assert(!intent.required.includes("display"));
  const display = spec.components.schemas.UsageDisplay;
  assert.equal(display.additionalProperties, false);
  assert.deepEqual(Object.keys(display.properties).sort(), ["model", "task_title"]);
  assert.equal(display.properties.task_title.maxLength, 255);
  const snapshot = spec.components.schemas.CreditSnapshot.properties;
  assert(snapshot.balance_hundredths.minimum < 0);
  assert.equal(snapshot.points_hundredths.nullable, true);
  for (const path of Object.values(spec.paths)) for (const operation of Object.values(path)) {
    for (const entry of Object.values(operation.responses)) {
      const response = entry.$ref ? spec.components.responses[entry.$ref.split("/").at(-1)] : entry;
      assert.deepEqual(response.headers["Cache-Control"].schema.enum, ["no-store"]);
    }
  }
});
test("personal usage exposes debit rows and optional presentation fields without a dispatch identifier", () => {
  const spec = source("public", "personal-accounts");
  const usage = spec.paths["/v1/me/credits/usage"].get;
  assert.deepEqual(usage.parameters.find(p => p.name === "page_size").schema.enum, [10, 50, 100]);
  assert.deepEqual(spec.components.schemas.PersonalCreditUsage.required, ["posting_id", "points_hundredths"]);
  assert(!("send_id" in spec.components.schemas.PersonalCreditUsage.properties));
  assert.equal(spec.components.schemas.PersonalCreditUsage.properties.points_hundredths.minimum, 1);
  assert.equal(spec.paths["/v1/me/credits/usage-labels"].put.requestBody.content["application/json"].schema.maxItems, 10);
});
test("credit grants use the caller's snapshot and a per-user lifetime allowance", () => {
  const spec = source("public", "personal-accounts");
  const claim = spec.paths["/v1/me/credits/claims"].post;
  assert(claim.parameters.some(p => p.name === "Idempotency-Key" && p.required));
  assert.deepEqual(claim.responses["200"], claim.responses["201"]);
  assert.deepEqual(spec.components.schemas.CreditClaimRequest.required, ["expected_revision"]);
  assert.equal(spec.components.schemas.CreditClaimRequest.additionalProperties, false);
  assert.equal(spec.components.schemas.CreditClaimAllowance.properties.lifetime_limit.maximum, 4);
  assert(spec.components.schemas.PersonalCreditOverview.required.includes("claim_allowance"));
  assert(spec.paths["/v1/me/credits/overview"].get.parameters.some(p => p.$ref === "#/components/parameters/PersonalTenant"));
});
test("imported ledger reads are private and settlement accepts only observed usage", () => {
  const accounts = source("public", "personal-accounts");
  assert(!Object.keys(accounts.paths).some(path => path.startsWith("/v1/me/conversation-history")));
  assert.equal(accounts.components.schemas.HistoricalTaskBinding, undefined);
  const history = Object.entries(accounts.paths).filter(([path]) => path.startsWith("/v1/me/credits/postings"));
  assert.equal(history.length, 2);
  for (const [, path] of history) {
    assert.deepEqual(Object.keys(path), ["get"]);
    assert(path.get.parameters.some(p => p.$ref === "#/components/parameters/PersonalTenant"));
    assert.equal(path.get.requestBody, undefined);
  }
  assert.equal(accounts.components.parameters.PageSize.schema.maximum, 100);
  assert.deepEqual(accounts.components.parameters.LedgerBook.schema.enum, ["account", "imported"]);
  assert(accounts.components.schemas.PersonalCreditPosting.properties.delta_hundredths.minimum < 0);
  const execution = source("internal", "personal-execution");
  const receipt = execution.paths["/internal/v1/imported-credit-operations/{binding_id}/receipts/{receipt}"].put;
  assert.deepEqual(receipt.security, [{settlementIdentity: []}]);
  assert.equal(execution.components.securitySchemes.settlementIdentity.type, "mutualTLS");
  assert.deepEqual(execution.security, [{hostIdentity: []}]);
  assert.equal(execution.components.schemas.ImportedReceipt.additionalProperties, false);
  assert.deepEqual(Object.keys(execution.components.schemas.ImportedReceipt.properties), ["lines"]);
  assert(receipt.responses["204"] && receipt.responses["409"]);
});
test("private verification and execution have independent service identities", () => {
  const execution = source("internal", "personal-execution");
  const sms = source("internal", "personal-sms");
  assert.equal(execution.components.securitySchemes.hostIdentity.type, "mutualTLS");
  assert.equal(sms.components.securitySchemes.idpIdentity.type, "mutualTLS");
  assert.equal(new URL(sms.servers[0].url).port, "19445");
  assert.equal(new URL(execution.servers[0].url).port, "19444");
  assert.deepEqual(Object.keys(sms.components.schemas.VerifiedPhone.properties), ["subject"]);
  assert.deepEqual(Object.keys(execution.components.schemas.ClaimResult.properties).sort(), ["allow_dispatch","state"]);
});

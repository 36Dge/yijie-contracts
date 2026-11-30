import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";

function source(surface, name) {
  return parse(readFileSync(new URL("../openapi/" + surface + "/" + name + ".yaml", import.meta.url), "utf8"));
}
test("new personal requests bind an authenticated account and carry no conversation content", () => {
  const spec = source("public", "personal-accounts");
  const open = spec.paths["/v1/me/personal-workspace"].post;
  assert.deepEqual(spec.security, [{ userBearer: [] }]);
  assert.equal(open.requestBody, undefined);
  assert(open.responses["200"] && open.responses["201"]);
  const intent = spec.components.schemas.SendIntent;
  assert.equal(intent.additionalProperties, false);
  assert.deepEqual(Object.keys(intent.properties).sort(), ["conversation_ref","host_instance_id","intent_revision","task_id"]);
  const snapshot = spec.components.schemas.CreditSnapshot.properties;
  assert(snapshot.balance_hundredths.minimum < 0);
  assert.equal(snapshot.points_hundredths.nullable, true);
  for (const path of Object.values(spec.paths)) for (const operation of Object.values(path)) {
    for (const response of Object.values(operation.responses)) {
      assert.deepEqual(response.headers["Cache-Control"].schema.enum, ["no-store"]);
    }
  }
});
test("private verification and execution have independent service identities", () => {
  const execution = source("internal", "personal-execution");
  const sms = source("internal", "personal-sms");
  assert.equal(execution.components.securitySchemes.hostIdentity.type, "mutualTLS");
  assert.equal(sms.components.securitySchemes.idpIdentity.type, "mutualTLS");
  assert.deepEqual(Object.keys(sms.components.schemas.VerifiedPhone.properties), ["subject"]);
  assert.deepEqual(Object.keys(execution.components.schemas.ClaimResult.properties).sort(), ["allow_dispatch","state"]);
});

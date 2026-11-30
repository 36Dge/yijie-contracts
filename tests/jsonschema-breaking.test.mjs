import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";

const exec = promisify(execFile);
const checker = path.resolve("scripts/check-jsonschema-breaking.mjs");

async function createFixture(t, schema, file = "jsonschema/example.schema.json") {
  const directory = await mkdtemp(path.join(tmpdir(), "yijie-jsonschema-breaking-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(path.join(directory, "scripts"), { recursive: true });
  await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
  await copyFile(checker, path.join(directory, "scripts/check-jsonschema-breaking.mjs"));
  await writeFile(
    path.join(directory, file),
    `${JSON.stringify(schema, null, 2)}\n`,
  );
  await exec("git", ["init", "--initial-branch=main"], { cwd: directory });
  await exec("git", ["config", "user.email", "contracts-test@example.invalid"], {
    cwd: directory,
  });
  await exec("git", ["config", "user.name", "Contracts Test"], { cwd: directory });
  await exec("git", ["add", "."], { cwd: directory });
  await exec("git", ["commit", "-m", "baseline"], { cwd: directory });
  return directory;
}

async function replaceSchema(directory, schema) {
  await writeFile(
    path.join(directory, "jsonschema/example.schema.json"),
    `${JSON.stringify(schema, null, 2)}\n`,
  );
}

async function check(directory) {
  return exec(process.execPath, ["scripts/check-jsonschema-breaking.mjs", "main"], {
    cwd: directory,
  });
}

function baselineSchema() {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://contracts.yijie.ai/example.schema.json",
    type: "object",
    properties: {
      id: { type: "string" },
      state: { type: "string", enum: ["draft", "running"] },
      values: { type: "array" },
      frozen_tuple: { const: ["alpha", "beta"] },
    },
  };
}

test("JSON Schema checker accepts additive and loosening changes", async (t) => {
  const baseline = baselineSchema();
  const directory = await createFixture(t, baseline);
  await replaceSchema(directory, {
    ...baseline,
    properties: {
      ...baseline.properties,
      id: { type: ["string", "null"] },
      optional_note: { type: "string" },
    },
  });
  const { stdout } = await check(directory);
  assert.match(stdout, /No breaking JSON Schema changes/);
});

test("object and array defaults are compared by JSON value", async (t) => {
  const base = { type: "object", default: { filters: ["active"], page: 1 } };
  const directory = await createFixture(t, base);
  await replaceSchema(directory, { type: "object", default: { page: 1, filters: ["active"] } });
  assert.match((await check(directory)).stdout, /No breaking JSON Schema changes/);
  await replaceSchema(directory, { type: "object", default: { filters: ["all"], page: 1 } });
  await assert.rejects(check(directory), error => error.stderr.includes("default changed"));
});

test("private wire optional property removal is detected by the existing schema checker", async (t) => {
  const file = "compatibility/ordinary/wire.schema.json";
  const baseline = { ...baselineSchema(), additionalProperties: false };
  const directory = await createFixture(t, baseline, file);
  const changed = structuredClone(baseline); delete changed.properties.state;
  await writeFile(path.join(directory, file), JSON.stringify(changed));
  await assert.rejects(check(directory), error => {
    assert.match(error.stderr, /compatibility\/ordinary\/wire.schema.json: property removed: state/);
    return true;
  });
});

test("private wire file deletion is detected and provenance metadata is not treated as schema", async (t) => {
  const file = "compatibility/ordinary/wire.schema.json";
  const directory = await createFixture(t, baselineSchema(), file);
  await writeFile(path.join(directory, "compatibility/ordinary/source.lock.json"), '{"commit":"local-test-only"}');
  assert.match((await check(directory)).stdout, /Checked 1 previous schemas/);
  await rm(path.join(directory, file));
  await assert.rejects(check(directory), error => {
    assert.match(error.stderr, /compatibility\/ordinary\/wire.schema.json: schema file was removed/);
    return true;
  });
});

test("JSON Schema checker rejects common object and scalar tightening", async (t) => {
  const baseline = baselineSchema();
  const directory = await createFixture(t, baseline);
  await replaceSchema(directory, {
    ...baseline,
    additionalProperties: { type: "string" },
    required: ["id"],
    properties: {
      ...baseline.properties,
      id: { type: "string", minLength: 1 },
      state: { type: "string", enum: ["running"] },
    },
  });
  await assert.rejects(check(directory), (error) => {
    assert.match(error.stderr, /new required property: id/);
    assert.match(error.stderr, /minLength became more restrictive/);
    assert.match(error.stderr, /enum value removed: "draft"/);
    assert.match(error.stderr, /additional properties are now schema-constrained/);
    return true;
  });
});

test("JSON Schema checker rejects reference, array, and dependency restrictions", async (t) => {
  const baseline = {
    ...baselineSchema(),
    properties: {
      record: { $ref: "#/$defs/Legacy" },
      values: { type: "array" },
    },
    $defs: {
      Legacy: { type: "object" },
      Replacement: { type: "object" },
    },
  };
  const directory = await createFixture(t, baseline);
  await replaceSchema(directory, {
    ...baseline,
    properties: {
      ...baseline.properties,
      record: { $ref: "#/$defs/Replacement" },
      values: { type: "array", items: { type: "string" } },
    },
    dependentRequired: { record: ["values"] },
  });
  await assert.rejects(check(directory), (error) => {
    assert.match(error.stderr, /\$ref changed/);
    assert.match(error.stderr, /items restriction was added/);
    assert.match(error.stderr, /dependentRequired\.record: new required property: values/);
    return true;
  });
});

test("JSON Schema checker rejects a removed schema file", async (t) => {
  const directory = await createFixture(t, baselineSchema());
  await rm(path.join(directory, "jsonschema/example.schema.json"));
  await assert.rejects(check(directory), (error) => {
    assert.match(error.stderr, /schema file was removed/);
    return true;
  });
});

test("JSON Schema checker accepts a new conditional kind excluded by the old required enum", async (t) => {
  const baseline = {
    ...baselineSchema(), required: ["state"],
    allOf: [{ if: { properties: { state: { const: "draft" } } }, then: { required: ["id"] } }],
  };
  const directory = await createFixture(t, baseline);
  await replaceSchema(directory, {
    ...baseline,
    properties: { ...baseline.properties, state: { type: "string", enum: ["draft", "running", "completed"] } },
    allOf: [...baseline.allOf, { if: { properties: { state: { const: "completed" } } }, then: { required: ["id"] } }],
  });
  assert.match((await check(directory)).stdout, /No breaking JSON Schema changes/);
});

test("JSON Schema checker still rejects conditions that can restrict old values or omit the discriminator", async (t) => {
  const baseline = {
    ...baselineSchema(), required: ["state"],
    allOf: [{ if: { properties: { state: { const: "draft" } } }, then: { required: ["id"] } }],
  };
  for (const mode of ["existing-value", "optional-discriminator", "else", "changed-existing-branch"]) {
    const original = mode === "optional-discriminator" ? { ...baseline, required: [] } : baseline;
    const directory = await createFixture(t, original);
    const condition = { if: { properties: { state: { const: mode === "existing-value" ? "running" : "completed" } } }, then: { required: ["id"] } };
    if (mode === "else") condition.else = false;
    const previous = structuredClone(original.allOf);
    if (mode === "changed-existing-branch") previous[0].then.required.push("values");
    await replaceSchema(directory, {
      ...original,
      properties: { ...original.properties, state: { type: "string", enum: ["draft", "running", "completed"] } },
      allOf: [...previous, condition],
    });
    await assert.rejects(check(directory), error => {
      assert.match(error.stderr, /allOf branch count changed/, mode);
      return true;
    });
  }
});

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const families = [
  ["personal-accounts", "personalaccounts", "public"],
  ["personal-execution", "personalexecution", "internal"],
  ["personal-sms", "personalsms", "internal"],
];
const temp = mkdtempSync(path.join(os.tmpdir(), "yijie-account-sdk-"));
function record(relative, content) {
  const target = path.join(root, relative);
  if (check) {
    if (!readFileSync(target).equals(content)) throw new Error("Stale SDK: " + relative);
  } else {
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}
try {
  for (const [name, pkg, surface] of families) {
    const source = path.join(root, "openapi", surface, name + ".yaml");
    const bundle = path.join(temp, name + ".yaml");
    execFileSync("pnpm", ["exec", "redocly", "bundle", source, "-o", bundle], { cwd: root });
    const go = execFileSync("go", ["tool", "oapi-codegen", "-generate", "types,skip-prune", "-package", pkg, bundle], { cwd: root });
    record("sdks/go/openapi/" + name + "/types.gen.go", go);
    const tsPath = path.join(temp, name + ".gen.ts");
    execFileSync("pnpm", ["exec", "openapi-typescript", bundle, "--redocly", "openapi-typescript.redocly.yaml", "-o", tsPath], { cwd: root });
    record("sdks/typescript/src/openapi/" + name + ".gen.ts", readFileSync(tsPath));
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

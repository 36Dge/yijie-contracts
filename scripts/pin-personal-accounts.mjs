import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [consumer, commit, action] = process.argv.slice(2);
const sources = {
  "personal-accounts": "openapi/public/personal-accounts.yaml",
  "personal-execution": "openapi/internal/personal-execution.yaml",
  "personal-sms": "openapi/internal/personal-sms.yaml",
};
const families = {
  "yijie-api": Object.keys(sources),
  "yijie-desktop": ["personal-accounts"],
  "yijie-agent-host": ["personal-execution"],
  "yijie-infra": ["personal-sms"],
};
assert(Object.hasOwn(families, consumer) && /^[0-9a-f]{40}$/.test(commit) && ["--write", "--check"].includes(action),
  "usage: node scripts/pin-personal-accounts.mjs <consumer> <full commit> --write|--check");
const dest = path.resolve(root, "..", consumer);
const gitBytes = file => execFileSync("git", ["show", commit + ":" + file], { cwd: root });
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const files = {};
function save(relative, bytes) {
  const target = path.join(dest, relative);
  if (action === "--check") assert(readFileSync(target).equals(bytes), "Stale " + relative);
  else {
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
}
for (const family of families[consumer]) {
  const source = sources[family];
  files[source] = sha(gitBytes(source));
  if (family === "personal-execution") {
    const dependency = "openapi/turn-credits/turn-credits.yaml";
    files[dependency] = sha(gitBytes(dependency));
  }
  let from, to;
  if (consumer === "yijie-desktop") {
    from = "sdks/typescript/src/openapi/" + family + ".gen.ts";
    to = "src/api/generated/" + family + ".gen.ts";
  } else if (consumer === "yijie-infra") {
    from = source;
    to = "config/feat-178/" + family + ".yaml";
  } else {
    from = "sdks/go/openapi/" + family + "/types.gen.go";
    to = "internal/contracts/" + family.replaceAll("-", "") + "/types.gen.go";
  }
  const bytes = gitBytes(from);
  save(to, bytes);
  files[to] = sha(bytes);
}
const version = parse(gitBytes(sources["personal-accounts"]).toString()).info.version;
const receipt = { version, repository: "yijie-contracts", commit, files };
save("contracts/personal-accounts.lock.json", Buffer.from(JSON.stringify(receipt, null, 2) + "\n"));
console.log(consumer + " " + action + " " + commit);

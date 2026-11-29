import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import openapiTS, {astToString} from 'openapi-typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = 'openapi/turn-credits/turn-credits.yaml';
const spec = JSON.parse(readFileSync(path.join(root, source)));
const check = process.argv.includes('--check');
const sync = process.argv.includes('--sync');
function emit(relative, data) {
  const file = path.join(root, relative);
  if (check) {
    if (readFileSync(file, 'utf8') !== data) throw Error('stale generated file: ' + relative);
    return;
  }
  mkdirSync(path.dirname(file), {recursive:true});
  writeFileSync(file, data);
}
const go = execFileSync('go', ['tool','oapi-codegen','-generate','types,skip-prune','-package','creditswire',source], {cwd:root,encoding:'utf8'});
const ts = astToString(await openapiTS(spec));
const schema = spec.components.schemas.CreditView;
const rust = '// Generated from turn-credits.yaml. DO NOT EDIT.\n#[derive(Clone,serde::Serialize,serde::Deserialize)]\n#[serde(deny_unknown_fields)]\npub struct CreditView {\n' + Object.entries(schema.properties).map(([name,field]) => '    pub ' + name + ': ' + (field.type==='string' ? 'CreditState' : field.nullable ? 'Option<i64>' : 'i64') + ',').join('\n') + '\n}\n#[derive(Clone,Copy,PartialEq,Eq,serde::Serialize,serde::Deserialize)]\n#[serde(rename_all="snake_case")]\npub enum CreditState { ' + schema.properties.state.enum.map(s=>s[0].toUpperCase()+s.slice(1)).join(', ') + ' }\n';
emit('sdks/go/openapi/turn-credits/types.gen.go',go);
emit('sdks/typescript/src/openapi/turn-credits.gen.ts',ts);
emit('sdks/rust/turn-credits/types.gen.rs',rust);
if (sync) {
  for (const repo of ['yijie-api','yijie-agent-host']) emit('../'+repo+'/internal/contracts/turncredits/types.gen.go',go);
  emit('../yijie-desktop/src/api/generated/turn-credits.gen.ts',ts);
  emit('../yijie-desktop/src-tauri/src/chat/credits_generated.rs',rust);
}

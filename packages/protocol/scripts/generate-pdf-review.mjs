import { spawnSync } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// Requires protoc 25.0 and ts-proto 2.23.8 on PATH, or the two executable overrides below.
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const protocolRoot = process.env.PROTOCOL_SOURCE_ROOT || resolve(packageRoot, '../../../protocol');
const outputRoot = resolve(packageRoot, 'src/ts');
const copyright = readFileSync(resolve(packageRoot, 'src/index.ts'), 'utf8').match(/^\/\*\*[\s\S]*?\*\//)[0];
const args = [
    '--proto_path=./third_party',
    '--proto_path=./',
    '--ts_proto_opt=onlyTypes=true',
    '--ts_proto_opt=typePrefix=I',
    '--ts_proto_opt=exportCommonSymbols=false',
    '--ts_proto_opt=Muniver/constants/errors.proto=../../univer/constants/errors',
    '--ts_proto_opt=Mtagger/tagger.proto=../../tagger/tagger',
    `--ts_proto_out=${outputRoot}`,
    'universer/v1/comment_review.proto',
    'universer/v1/pdf_review_export.proto',
];
if (process.env.PROTOC_GEN_TS_PROTO) {
    args.unshift(`--plugin=protoc-gen-ts_proto=${process.env.PROTOC_GEN_TS_PROTO}`);
}
const result = spawnSync(process.env.PROTOC || 'protoc', args, { cwd: protocolRoot, stdio: 'inherit' });
if (result.error) {
    throw result.error;
}
if (result.status !== 0) {
    process.exit(result.status ?? 1);
}
// Generated bodies retain their original .proto source headers.
for (const name of ['comment_review', 'pdf_review_export']) {
    const source = resolve(outputRoot, 'universer/v1', `${name}.ts`);
    writeFileSync(source, `${copyright}\n\n${readFileSync(source, 'utf8')}`);
    renameSync(source, resolve(outputRoot, 'universer/v1', `${name.replaceAll('_', '-')}.ts`));
}

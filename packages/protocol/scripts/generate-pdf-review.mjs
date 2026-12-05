import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

// Keep the established SDK aliases and optional fields outside these two messages.
const temporaryOutput = mkdtempSync(resolve(tmpdir(), 'univer-snapshot-proto-'));
try {
    const snapshotArgs = args.filter((arg) => !arg.startsWith('--ts_proto_out=') && !arg.endsWith('.proto'));
    snapshotArgs.push(`--ts_proto_out=${temporaryOutput}`, 'universer/v1/snapshot.proto');
    const snapshotResult = spawnSync(process.env.PROTOC || 'protoc', snapshotArgs, { cwd: protocolRoot, stdio: 'inherit' });
    if (snapshotResult.error) throw snapshotResult.error;
    if (snapshotResult.status !== 0) process.exit(snapshotResult.status ?? 1);
    const generated = readFileSync(resolve(temporaryOutput, 'universer/v1/snapshot.ts'), 'utf8');
    const destination = resolve(outputRoot, 'universer/v1/snapshot.ts');
    let existing = readFileSync(destination, 'utf8');
    for (const message of ['ISaveChangesetRequest', 'ISaveChangesetResponse']) {
        const declaration = new RegExp(`export interface ${message} \\{[\\s\\S]*?\\n\\}`, 'm');
        const match = generated.match(declaration);
        if (!match || !declaration.test(existing)) throw new Error(`Missing generated declaration: ${message}`);
        const formatted = match[0].replace(/^ {2}/gm, '    ').replaceAll('IUniverType', 'UniverType').replace(/(pdfSnapshot(?:Persisted|Digest)?):/g, '$1?:');
        existing = existing.replace(declaration, formatted);
    }
    writeFileSync(destination, existing);
} finally {
    rmSync(temporaryOutput, { recursive: true, force: true });
}

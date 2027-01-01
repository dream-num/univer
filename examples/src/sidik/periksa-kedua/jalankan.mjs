import process from 'node:process';
/**
 * Pembuka CLI pemeriksa kedua angka. Paket @univerjs/* di repo ini bukan modul ESM murni (tanpa "type": "module"),
 * jadi `tsx` gagal memuatnya; Vite SSR memuat TypeScript + dekorator sama seperti vitest, tanpa DOM dan tanpa layar.
 *
 *   cd examples && pnpm exec node src/sidik/periksa-kedua/jalankan.mjs [--keluar=laporan.json] [--maks=200] [berkas|folder ...]
 */
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const akar = fileURLToPath(new URL('../../../', import.meta.url));
async function jalankan() {
    const server = await createServer({
        root: akar,
        configFile: false,
        appType: 'custom',
        logLevel: 'error',
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true },
    });
    try {
        const modul = await server.ssrLoadModule('/src/sidik/periksa-kedua/cli.ts');
        await modul.utama(process.argv.slice(2));
    } finally {
        await server.close();
    }
}

jalankan().catch((galat) => {
    process.exitCode = 1;
    throw galat;
});

#!/usr/bin/env bash
# Builds Sidik Studio against the production API and deploys it to https://sidik-studio.web.app.
# Usage: scripts/rilis-studio.sh [--kering]
#   --kering  everything except the deploy (build and checks only).
# The deploy goes to the Firebase Hosting site `sidik-studio` only (see studio-hosting/firebase.json);
# the default site of the project belongs to the Lab app and is never touched.
set -euo pipefail

KERING=0
for arg in "$@"; do
    case "$arg" in
        --kering) KERING=1 ;;
        *) echo "Argumen tidak dikenal: $arg (pakai --kering)" >&2; exit 2 ;;
    esac
done

EXAMPLES="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ALAMAT_API="https://sidik-calibration-api.onrender.com"
PROYEK="sidik-kalibrasi"
SITUS="sidik-studio"

SHA="$(git -C "$EXAMPLES" rev-parse --short HEAD 2>/dev/null || echo nogit)"
export SIDIK_VERSI="${SHA}-$(date -u +%Y%m%d%H%M%S)"
export VITE_SIDIK_API="$ALAMAT_API"

echo "Versi: $SIDIK_VERSI"
echo "API:   $VITE_SIDIK_API"

cd "$EXAMPLES"
rm -rf dist
if command -v pnpm >/dev/null 2>&1; then pnpm exec vite build; else npx --no-install vite build; fi

[ -f dist/index.html ] || { echo "GAGAL: dist/index.html tidak ada" >&2; exit 1; }
[ -f dist/versi.json ] || { echo "GAGAL: dist/versi.json tidak ada" >&2; exit 1; }
grep -q "\"$SIDIK_VERSI\"" dist/versi.json || { echo "GAGAL: versi.json tidak berisi $SIDIK_VERSI" >&2; exit 1; }
grep -rqF "$SIDIK_VERSI" dist/assets || { echo "GAGAL: versi tidak tertanam di aplikasi" >&2; exit 1; }
echo "Build OK: $(cat dist/versi.json)"

if [ "$KERING" -eq 1 ]; then
    echo "--kering: deploy dilewati."
    exit 0
fi

cd "$EXAMPLES/studio-hosting"
# Firebase menolak folder publik di luar direktori proyek: salin dist ke sini.
rm -rf public
cp -r "$EXAMPLES/dist" public
firebase deploy --only "hosting:${SITUS}" --project "$PROYEK"
echo "Selesai: https://${SITUS}.web.app (versi $SIDIK_VERSI)"

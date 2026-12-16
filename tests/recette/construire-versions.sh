#!/usr/bin/env bash
# Construit les versions que la recette sert : a, b (racine), a-pages, b-pages (sous /mes-mots/),
# a-casse, b-casse, et ancienne si ANCIENNE_REF est posée. Rien n'est écrit dans dist/.
#
# B diffère de A par la date de construction, un pictogramme et un son : sans cela deux
# builds auraient le même précache et la mise à jour ne changerait rien d'observable.
set -euo pipefail
cd "$(dirname "$0")/../.."
sortie="$PWD/tests/recette/versions"
tmp=$(mktemp -d)
trap 'git worktree remove --force "$tmp/ancienne" 2>/dev/null || true; rm -rf "$tmp"' EXIT

rm -rf "$sortie"; mkdir -p "$sortie"

construire() { # dossier source, nom, version construite, base publique
  (cd "$1" && VERSION_CONSTRUITE="$3" BASE_PUBLIQUE="$4" ./node_modules/.bin/vite build \
    --outDir "$sortie/$2" --emptyOutDir >/dev/null)
}

# Copie de travail de B : mêmes sources, médias changés. node_modules est lié, pas copié.
mkdir "$tmp/b"
cp -r src public index.html package.json tsconfig.json vite.config.ts mise.toml "$tmp/b/"
ln -s "$PWD/node_modules" "$tmp/b/node_modules"
sed -i 's#</svg>#<circle cx="10" cy="10" r="3" fill="red"/></svg>#' "$tmp/b/public/images/pictos/boire.svg"
cp "$tmp/b/public/sons/chambre.mp3" "$tmp/b/public/sons/boire.mp3"

construire . a recette-a /
construire "$tmp/b" b recette-b /
construire . a-pages recette-a /mes-mots/
construire "$tmp/b" b-pages recette-b /mes-mots/

# Précache amputé d'un son : le service worker qui avale ses erreurs, version sans la protection
# que A1 et B7 vérifient.
for v in a b; do
  cp -r "$sortie/$v" "$sortie/$v-casse"
  sed -i -E 's#\{url:"sons/non\.mp3",revision:"[0-9a-f]+"\},##' "$sortie/$v-casse/sw.js"
  if cmp -s "$sortie/$v/sw.js" "$sortie/$v-casse/sw.js"; then echo "$v-casse identique à $v" >&2; exit 1; fi
done

if [ -n "${ANCIENNE_REF:-}" ]; then
  git worktree add --detach "$tmp/ancienne" "$ANCIENNE_REF" >/dev/null 2>&1
  ln -s "$PWD/node_modules" "$tmp/ancienne/caa-app/node_modules"
  construire "$tmp/ancienne/caa-app" ancienne recette-ancienne /
fi

ls "$sortie"

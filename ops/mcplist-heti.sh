#!/usr/bin/env bash
# Heti MCP mérés: mérés → export → levétel → jegyzék → kapu → PR a main-re.
# A homelabon az mcplist-heti.timer indítja (lásd ops/README.md). Nem publikál semmit.
set -euo pipefail
cd "$(dirname "$0")/.."

# Egyszerre csak egy futás dolgozhat a klónon.
if [ -z "${MCPLIST_FRISS:-}" ]; then
  mkdir -p data
  exec 9>data/heti.lock
  flock -w 3600 9 || { echo "Egy másik heti mérés még fut, nem indulok." >&2; exit 1; }
fi

today=$(date +%F)
branch="auto/mcplist-$today"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
body="$work/pr.md"
note() { echo "$*" | tee -a "$body"; }

if [ -n "$(git status --porcelain)" ]; then
  case "$(git branch --show-current)" in
    auto/mcplist-*)
      git reset -q --hard
      git clean -fdq -- snapshot web/src/data
      ;;
    *)
      echo "A munkakönyvtár nem tiszta, nem indulok." >&2
      exit 1
      ;;
  esac
fi
if [ -z "${MCPLIST_FRISS:-}" ]; then
  git fetch -q origin
  git switch -q -C "$branch" origin/main
  MCPLIST_FRISS=1 exec ops/mcplist-heti.sh "$@"
fi

# A User-Agentben hivatkozott oldalnak élnie kell, különben a mért szolgáltató nem tudja, kik vagyunk.
site=$(node -p "require('./web/site.json').url")
if ! curl -fsSL -o /dev/null --max-time 20 "$site/meres"; then
  echo "A $site/meres nem válaszol, a mérés kimarad."
  exit 0
fi

(cd web && npm ci --silent && npx playwright install chromium >/dev/null)

mkdir -p "$work/prev"
cp -R snapshot/. "$work/prev/"

note "## Mérés"
(cd prober && node bin/mcp-probe.js ../web/src/data/catalog.json && node bin/mcp-export.js)
(cd web && node scripts/apply-mcp-audit.mjs "$work/prev") | tee -a "$body"

note ""
note "## Új jelöltek a hivatalos MCP jegyzékből"
# Külső jegyzék: ha nem elérhető, a mérés attól még kimegy. Az időszak eleje ilyenkor nem lép tovább.
if ! (cd prober && timeout 900 node bin/mcp-registry.js) | tee -a "$body"; then
  note "⚠️ A jegyzéket nem sikerült lekérdezni, új jelölt most nincs. A következő futás ezt az időszakot is átnézi."
fi

(cd web && node scripts/refresh-webmcp.mjs) || note "⚠️ A webmcp.hu katalógusa nem jött le, a kereszthivatkozások a régi másolatból készülnek."

note ""
note "## Kapu"
if { (cd prober && npm test) && (cd web && npm run gate); } > "$work/gate.log" 2>&1; then
  draft=()
  note "✅ A kapu zöld (prober + web)."
else
  draft=(--draft)
  note "❌ A kapu elbukott (prober + web), a PR piszkozat. A napló vége:"
  note '```'
  tail -40 "$work/gate.log" >> "$body"
  note '```'
fi

git add -A snapshot web/src/data
if git diff --cached --quiet; then
  echo "Nincs változás, nem nyitok PR-t."
  exit 0
fi
git commit -q -m "Heti MCP mérés $today"
git push -q -f -u origin "$branch"
gh pr create --base main --head "$branch" --title "Heti MCP mérés $today" --body-file "$body" "${draft[@]}" \
  || gh pr edit "$branch" --body-file "$body"

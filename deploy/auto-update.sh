#!/usr/bin/env bash
# Bastion automated GitHub -> server updater.
# Polls origin/main safely with flock; only rebuilds and restarts bastion.service
# when a new commit lands on GitHub and the production build succeeds.
set -euo pipefail

REPO_DIR="${BASTION_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
BRANCH="${BASTION_BRANCH:-main}"
SERVICE="${BASTION_SERVICE:-bastion}"
LOCK_FILE="${BASTION_LOCK:-/tmp/bastion-auto-update.lock}"

export PATH="$HOME/.local/bin:$HOME/.cargo/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  exit 0
fi

cd "$REPO_DIR"

# Refuse to overwrite uncommitted local modifications.
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "[bastion-update] Working tree has local changes; skipping." >&2
  exit 1
fi

git fetch -q origin "$BRANCH"
LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_SHA="$(git rev-parse "origin/$BRANCH")"

if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
  exit 0
fi

echo "[bastion-update] Updating $LOCAL_SHA -> $REMOTE_SHA"
CHANGED_FILES="$(git diff --name-only "$LOCAL_SHA" "$REMOTE_SHA")"

git pull --ff-only origin "$BRANCH"

if echo "$CHANGED_FILES" | grep -qE '^package-lock\.json$'; then
  echo "[bastion-update] package-lock.json changed; running npm ci"
  npm ci
fi

if echo "$CHANGED_FILES" | grep -qE '^engine/'; then
  echo "[bastion-update] engine/ changed; rebuilding bastion-engine"
  npm run engine:build
fi

echo "[bastion-update] Running npm run build"
npm run build

echo "[bastion-update] Build succeeded; restarting ${SERVICE}.service"
if [ "$(id -u)" -eq 0 ]; then
  systemctl restart "$SERVICE"
else
  sudo -n /bin/systemctl restart "$SERVICE"
fi
echo "[bastion-update] Now running $(git rev-parse --short HEAD)"

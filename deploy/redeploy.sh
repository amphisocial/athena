#!/usr/bin/env bash
# Update the live Athena app on the server to the latest main and restart it.
#
# GitHub Actions runs this on the server over SSH after every merge to main
# (.github/workflows/deploy.yml). You can also run it by hand on the server:
#   bash /opt/apps/athena/deploy/redeploy.sh
#
# It keeps the app where it already lives (/opt/apps/athena, pm2 name
# "athenabot") and never touches .env, nginx or the database. Steps:
#   1. Check the app folder and the pm2 process are there.
#   2. Save a backup of the current code (no node_modules, no .env) in
#      ~/.athena-deploy/backups (the last 5 are kept).
#   3. Bring the code up to main:
#        - if /opt/apps/athena is a git checkout: fetch and reset to main,
#          but stop first if someone edited files there by hand;
#        - otherwise: copy main's files over it from ~/athena-deploy.
#   4. npm install (only when package.json / package-lock.json changed).
#   5. pm2 restart athenabot and wait for /api/health to say ok.
#      If it doesn't, put the previous code back and restart again.
#
# Settings (environment variables, all optional):
#   APP_DIR        default /opt/apps/athena
#   PM2_NAME       default athenabot
#   DEPLOY_BRANCH  default main
#   REPO_URL       default https://github.com/amphisocial/athena.git
#   HEALTH_URL     default http://127.0.0.1:<PORT>/api/health, PORT taken
#                  from the pm2 process, then .env, then 3004

main() {
  set -eo pipefail
  # This script may arrive on stdin (ssh ... bash -s); keep npm/pm2 off it.
  exec </dev/null

  # Non-interactive SSH skips login files; pick up node/npm/pm2 if they were
  # installed with nvm or into ~/.local.
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh" >/dev/null; fi
  # Appended, so a node from nvm stays ahead of any system one.
  export PATH="$PATH:$HOME/.local/bin:/usr/local/bin"
  set -u

  APP_DIR="${APP_DIR:-/opt/apps/athena}"
  PM2_NAME="${PM2_NAME:-athenabot}"
  BRANCH="${DEPLOY_BRANCH:-main}"
  REPO_URL="${REPO_URL:-https://github.com/amphisocial/athena.git}"
  STATE_DIR="$HOME/.athena-deploy"
  SRC_DIR="$HOME/athena-deploy"
  umask 077

  # ---- 1. checks --------------------------------------------------------
  for cmd in git node npm pm2 curl tar; do
    command -v "$cmd" >/dev/null 2>&1 || fail "'$cmd' isn't on the PATH for $(whoami)."
  done
  [ -d "$APP_DIR" ] || fail "$APP_DIR doesn't exist on this server."
  [ -w "$APP_DIR" ] || fail "$(whoami) can't write to $APP_DIR."
  pm2 describe "$PM2_NAME" >/dev/null 2>&1 \
    || fail "pm2 for $(whoami) has no process named '$PM2_NAME'. If the app runs under another user, deploy as that user (EC2_USER)."

  mkdir -p "$STATE_DIR/backups"
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$STATE_DIR/lock"
    flock -n 9 || fail "Another deploy is running on this server."
  fi

  # ---- 2. backup --------------------------------------------------------
  local ts backup
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  backup="$STATE_DIR/backups/athena-$ts-$$.tgz"
  # Editor swap files (vim leaves .env.swp/.swo while .env is open) and any
  # other file the deploy user can't read are skipped, not fatal.
  tar -czf "$backup" --ignore-failed-read --exclude=./node_modules --exclude=./.git --exclude=./.env \
    --exclude='./.*.sw[a-p]' -C "$APP_DIR" .
  ls -1t "$STATE_DIR"/backups/athena-*.tgz | tail -n +6 | xargs -r rm -f
  echo "Backed up the current code to $backup"

  # ---- 3. code ----------------------------------------------------------
  local mode prev new
  if [ -d "$APP_DIR/.git" ]; then
    mode=git
    cd "$APP_DIR"
    case "$(git remote get-url origin 2>/dev/null)" in
      *amphisocial/athena*) ;;
      *) fail "$APP_DIR is a git checkout of something other than amphisocial/athena; nothing was changed." ;;
    esac
    git fetch -q origin "$BRANCH"
    # Hand edits on the server would be lost by the reset, so stop instead.
    # An edit that main already has is no loss, and package-lock.json is left
    # out because npm install rewrites it.
    local edited ahead f
    edited=""
    while IFS= read -r f; do
      [ -n "$f" ] && [ "$f" != package-lock.json ] || continue
      git diff --quiet "origin/$BRANCH" -- "$f" || edited="$edited  $f
"
    done < <(git diff --name-only HEAD)
    if [ -n "$edited" ]; then
      fail "These files in $APP_DIR were changed on the server and aren't on GitHub:
$edited
Put the changes on GitHub (or undo them), then deploy again. Nothing was changed."
    fi
    ahead="$(git rev-list --count "origin/$BRANCH..HEAD")"
    if [ "$ahead" != 0 ]; then
      fail "$APP_DIR has $ahead commit(s) that aren't on GitHub's $BRANCH. Push them first. Nothing was changed."
    fi
    prev="$(git rev-parse HEAD)"
    git checkout -q -f -B "$BRANCH" "origin/$BRANCH"
    git reset -q --hard "origin/$BRANCH"
    new="$(git rev-parse HEAD)"
  else
    mode=copy
    if [ -e "$SRC_DIR" ] && [ ! -d "$SRC_DIR/.git" ]; then
      fail "$SRC_DIR exists but isn't a git checkout; move it and deploy again."
    fi
    [ -d "$SRC_DIR/.git" ] || git clone -q "$REPO_URL" "$SRC_DIR"
    git -C "$SRC_DIR" fetch -q origin "$BRANCH"
    prev="$(cat "$STATE_DIR/deployed-sha" 2>/dev/null || true)"
    new="$(git -C "$SRC_DIR" rev-parse "origin/$BRANCH")"
    # Overwrites the files that are in the repo and removes the ones main
    # deleted; leaves .env, node_modules and anything else that only exists
    # on the server alone.
    copy_version "$prev" "$new"
  fi
  cd "$APP_DIR"
  echo "Deploying $(git_line "$new") (was ${prev:-unknown}) by $mode"

  # ---- 4. dependencies ----------------------------------------------------
  if ! install_deps; then
    echo "npm install failed." >&2
    put_back_previous "npm install failed for main"
  fi

  # ---- 5. restart and health check ---------------------------------------
  pm2 restart "$PM2_NAME" >/dev/null
  if healthy; then
    echo "$new" > "$STATE_DIR/deployed-sha"
    echo "Live: $(git_line "$new") is running and /api/health says ok."
    return 0
  fi
  echo "The app didn't pass its health check after the restart. Last log lines:" >&2
  pm2 logs "$PM2_NAME" --lines 30 --nostream 2>&1 | tail -n 40 >&2 || true
  put_back_previous "main failed its health check"
}

# Put the code that was running before back, restart it, and stop with an
# error either way (the run must show as failed).
put_back_previous() {
  local why="$1"
  if [ -z "$prev" ] || [ "$prev" = "$new" ]; then
    pm2 restart "$PM2_NAME" >/dev/null || true
    fail "$why, and there's no earlier version to go back to. The code backup is $backup."
  fi
  echo "Putting back the previous version ($prev)..." >&2
  if [ "$mode" = git ]; then
    git reset -q --hard "$prev"
  else
    copy_version "$new" "$prev"
  fi
  install_deps || true
  pm2 restart "$PM2_NAME" >/dev/null || true
  if healthy; then
    fail "$why, so the previous version ($prev) is running again."
  fi
  fail "$why, and the previous version isn't healthy either. The code backup is $backup."
}

# Copy mode: put version $2 of the repo's files into APP_DIR, and remove the
# files that exist in version $1 but not in $2.
copy_version() {
  local from="$1" to="$2"
  if [ -n "$from" ] && git -C "$SRC_DIR" cat-file -e "$from^{commit}" 2>/dev/null; then
    git -C "$SRC_DIR" diff -z --name-only --no-renames --diff-filter=D "$from" "$to" \
      | (cd "$APP_DIR" && xargs -0 -r rm -f --)
  fi
  git -C "$SRC_DIR" archive "$to" | tar -x -C "$APP_DIR"
}

fail() { echo "DEPLOY FAILED: $*" >&2; exit 1; }

git_line() {
  if [ "${mode:-}" = git ]; then git -C "$APP_DIR" log -1 --format='%h %s' "$1"; else git -C "$SRC_DIR" log -1 --format='%h %s' "$1"; fi
}

install_deps() {
  local want have
  want="$(cat package.json package-lock.json 2>/dev/null | sha256sum | cut -d' ' -f1)"
  have="$(cat "$STATE_DIR/deps-hash" 2>/dev/null || true)"
  if [ -d node_modules ] && [ "$want" = "$have" ]; then
    echo "Dependencies unchanged."
    return 0
  fi
  echo "Installing dependencies..."
  # npm install, not npm ci: package-lock.json isn't fully in step with
  # package.json, and install keeps the running app's modules in place.
  npm install --omit=dev --no-audit --no-fund --loglevel=error || return 1
  if [ "${mode:-}" = git ]; then git checkout -q -- package-lock.json 2>/dev/null || true; fi
  echo "$want" > "$STATE_DIR/deps-hash"
}

healthy() {
  local url port i
  url="${HEALTH_URL:-}"
  if [ -z "$url" ]; then
    port="$(pm2 jlist 2>/dev/null | node -e '
      let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
        try {
          const list = JSON.parse(s.slice(s.indexOf("[")));
          const p = list.find(x => x.name === process.argv[1]);
          process.stdout.write(String((p && p.pm2_env && p.pm2_env.PORT) || ""));
        } catch (e) {}
      });' "$PM2_NAME" || true)"
    [ -n "$port" ] || port="$(grep -E '^[[:space:]]*PORT=' .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"' \r" || true)"
    url="http://127.0.0.1:${port:-3004}/api/health"
  fi
  for i in $(seq 1 30); do
    if curl -fsS --max-time 3 "$url" 2>/dev/null | grep -q '"status":"ok"'; then return 0; fi
    sleep 2
  done
  echo "No ok from $url after 60 seconds." >&2
  return 1
}

main "$@"

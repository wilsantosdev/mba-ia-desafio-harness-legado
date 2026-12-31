#!/usr/bin/env bash
set -euo pipefail

detect_runtime() {
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    echo "docker"
  elif command -v container >/dev/null 2>&1 && container system status >/dev/null 2>&1; then
    echo "apple-container"
  else
    echo "none"
  fi
}

compute_slug() {
  local root_dir="$1"
  node -e '
    const crypto = require("crypto");
    const path = require("path");
    const dir = process.argv[1];
    const hash = crypto.createHash("sha1").update(dir).digest("hex").slice(0, 8);
    const base = path.basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "copy";
    console.log(`balcao-${base}-${hash}`);
  ' "$root_dir"
}

compute_db_name() {
  local root_dir="$1"
  node -e '
    const crypto = require("crypto");
    const hash = crypto.createHash("sha1").update(process.argv[1]).digest("hex").slice(0, 8);
    console.log(`balcao_${hash}`);
  ' "$root_dir"
}

allocate_free_ports() {
  local count="${1:-3}"
  node -e '
    const net = require("net");
    const count = Number(process.argv[1] || 3);
    const servers = [];
    const ports = [];
    function openNext() {
      if (ports.length === count) {
        for (const s of servers) s.close();
        console.log(ports.join(" "));
        return;
      }
      const s = net.createServer();
      s.unref();
      s.listen(0, () => {
        const addr = s.address();
        servers.push(s);
        ports.push(addr.port);
        openNext();
      });
    }
    openNext();
  ' "$count"
}

spawn_detached() {
  local cwd="$1"
  local log_file="$2"
  local pid_file="$3"
  shift 3
  node -e '
    const fs = require("fs");
    const { spawn } = require("child_process");
    const [cwd, logFile, pidFile, cmd, ...args] = process.argv.slice(1);
    const out = fs.openSync(logFile, "a");
    const child = spawn(cmd, args, {
      cwd,
      detached: true,
      stdio: ["ignore", out, out],
    });
    fs.writeFileSync(pidFile, String(child.pid) + "\n");
    child.unref();
    fs.closeSync(out);
  ' -- "$cwd" "$log_file" "$pid_file" "$@"
}

write_if_changed() {
  local target="$1"
  local content="$2"
  if [ -f "$target" ] && [ "$(cat "$target")" = "$content" ]; then
    return 0
  fi
  printf '%s\n' "$content" >"$target"
}

wait_for_http() {
  local url="$1"
  local max_attempts="${2:-60}"
  local attempt=1
  while [ "$attempt" -le "$max_attempts" ]; do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
    attempt=$((attempt + 1))
  done
  return 1
}

wait_for_tcp() {
  local host="$1"
  local port="$2"
  local max_attempts="${3:-60}"
  node -e '
    const net = require("net");
    const host = process.argv[1];
    const port = Number(process.argv[2]);
    const maxAttempts = Number(process.argv[3]);
    let attempt = 0;
    function tryConnect() {
      attempt++;
      const socket = net.connect({ host, port });
      socket.once("connect", () => {
        socket.destroy();
        process.exit(0);
      });
      socket.once("error", () => {
        socket.destroy();
        if (attempt >= maxAttempts) process.exit(1);
        setTimeout(tryConnect, 500);
      });
    }
    tryConnect();
  ' "$host" "$port" "$max_attempts"
}

kill_tree() {
  local pid="$1"
  if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  local children
  children="$(pgrep -P "$pid" 2>/dev/null || true)"
  for child in $children; do
    kill_tree "$child"
  done
  kill -TERM "$pid" 2>/dev/null || true
}

force_kill_tree() {
  local pid="$1"
  if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  local children
  children="$(pgrep -P "$pid" 2>/dev/null || true)"
  for child in $children; do
    force_kill_tree "$child"
  done
  kill -KILL "$pid" 2>/dev/null || true
}

stop_pid_file() {
  local pid_file="$1"
  if [ ! -f "$pid_file" ]; then
    return 0
  fi
  local pid
  pid="$(cat "$pid_file" 2>/dev/null || true)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    # Encerra o grupo de processos criado via detached:true e eventuais filhos
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "-$pid" 2>/dev/null || true
    kill_tree "$pid"
    local i=0
    while [ "$i" -lt 20 ] && kill -0 "$pid" 2>/dev/null; do
      sleep 0.2
      i=$((i + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "-$pid" 2>/dev/null || true
      force_kill_tree "$pid"
    fi
  fi
  rm -f "$pid_file"
}

#!/usr/bin/env bash
set -u

printf 'KEY_AUTH_OK\n'
printf 'HOME=%s\n' "$HOME"
printf 'PWD='
pwd

printf '%s\n' '--- PM2 ---'
pm2 jlist 2>/dev/null | node -e "let s=''; process.stdin.on('data', d => s += d).on('end', () => { try { for (const p of JSON.parse(s)) console.log([p.name, p.pm2_env?.status, p.pm2_env?.pm_exec_path, p.pm2_env?.pm_cwd].join('|')); } catch (error) { console.error('PM2_JSON_ERROR'); } });"

printf '%s\n' '--- APP SERVER CANDIDATES ---'
find "$HOME" -maxdepth 5 -type f -name server.js -not -path '*/node_modules/*' -print 2>/dev/null

printf '%s\n' '--- PUBLIC ---'
ls -ld \
  "$HOME/domains/silingan.online/public_html" \
  "$HOME/domains/silingan.online/public_html/admin" \
  "$HOME/domains/silingan.online/public_html/pos" 2>/dev/null

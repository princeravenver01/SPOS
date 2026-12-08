#!/usr/bin/env bash
set -Eeuo pipefail

HOME_DIR=/home/u721094550
DOMAIN_ROOT="$HOME_DIR/domains/silingan.online"
PUBLIC_ROOT="$DOMAIN_ROOT/public_html"
BACKEND_ROOT="$DOMAIN_ROOT/backend"
ARCHIVE="$HOME_DIR/spos-remediation.zip"
NODE_BIN_DIR="$HOME_DIR/.nvm/versions/node/v20.20.2/bin"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE_ROOT="$HOME_DIR/.spos-releases/remediation-$STAMP"
BACKUP_ROOT="$HOME_DIR/.spos-backups/pre-remediation-$STAMP"
PREVIOUS_ADMIN="$PUBLIC_ROOT/.admin_pre_$STAMP"
PREVIOUS_POS="$PUBLIC_ROOT/.pos_pre_$STAMP"
FAILED_ADMIN="$PUBLIC_ROOT/.admin_failed_$STAMP"
FAILED_POS="$PUBLIC_ROOT/.pos_failed_$STAMP"
STAGED_ADMIN="$PUBLIC_ROOT/.admin_stage_$STAMP"
STAGED_POS="$PUBLIC_ROOT/.pos_stage_$STAMP"

BACKEND_FILES=(
  server.js
  routes/auth.js
  routes/branches.js
  routes/dashboard.js
  routes/dining_options.js
  routes/discounts.js
  routes/employees.js
  routes/inventory_counts.js
  routes/orders.js
  routes/payments.js
  routes/pos_devices.js
  routes/pos_pages.js
  routes/printers.js
  routes/productions.js
  routes/products.js
  routes/purchase_orders.js
  routes/receipts.js
  routes/reports.js
  routes/settings.js
  routes/shifts.js
  routes/stock_adjustments.js
  services/inventoryService.js
  services/printerService.js
  lib/authMiddleware.js
  lib/dashboardQueries.js
  lib/inventoryCount.js
  lib/kdsVoid.js
  lib/orderLock.js
  lib/orderMoney.js
  lib/reportFilters.js
  lib/reportLabels.js
  lib/reportOrders.js
  lib/shiftScope.js
  lib/taxReport.js
  lib/ticketTotals.js
  lib/voidItemService.js
)

export PATH="$NODE_BIN_DIR:$PATH"
admin_swapped=0
pos_swapped=0
backend_deployed=0
htaccess_deployed=0

rollback() {
  status=$?
  trap - ERR
  set +e
  printf 'DEPLOY_FAILED status=%s; rolling back\n' "$status" >&2

  if [[ "$backend_deployed" == 1 ]]; then
    if [[ -s "$BACKUP_ROOT/backend-existing.tar.gz" ]]; then
      tar -xzf "$BACKUP_ROOT/backend-existing.tar.gz" -C "$BACKEND_ROOT"
    fi
    if [[ -f "$BACKUP_ROOT/backend-new-files.txt" ]]; then
      while IFS= read -r relative_path; do
        [[ -n "$relative_path" ]] && rm -f -- "$BACKEND_ROOT/$relative_path"
      done < "$BACKUP_ROOT/backend-new-files.txt"
    fi
  fi

  if [[ "$htaccess_deployed" == 1 && -f "$BACKUP_ROOT/public_html/.htaccess" ]]; then
    cp -a "$BACKUP_ROOT/public_html/.htaccess" "$PUBLIC_ROOT/.htaccess"
  fi

  if [[ "$admin_swapped" == 1 && -d "$PREVIOUS_ADMIN" ]]; then
    [[ -d "$PUBLIC_ROOT/admin" ]] && mv "$PUBLIC_ROOT/admin" "$FAILED_ADMIN"
    mv "$PREVIOUS_ADMIN" "$PUBLIC_ROOT/admin"
  fi
  if [[ "$pos_swapped" == 1 && -d "$PREVIOUS_POS" ]]; then
    [[ -d "$PUBLIC_ROOT/pos" ]] && mv "$PUBLIC_ROOT/pos" "$FAILED_POS"
    mv "$PREVIOUS_POS" "$PUBLIC_ROOT/pos"
  fi

  pm2 restart spos-backend --update-env >/dev/null 2>&1 || true
  printf 'ROLLBACK_COMPLETE backup=%s\n' "$BACKUP_ROOT" >&2
  exit "$status"
}
trap rollback ERR

command -v unzip >/dev/null
command -v node >/dev/null
command -v pm2 >/dev/null
command -v curl >/dev/null
[[ -f "$ARCHIVE" ]]
[[ -d "$PUBLIC_ROOT/admin" ]]
[[ -d "$PUBLIC_ROOT/pos" ]]
[[ -f "$BACKEND_ROOT/server.js" ]]

mkdir -p "$RELEASE_ROOT" "$BACKUP_ROOT/public_html"
unzip -q "$ARCHIVE" -d "$RELEASE_ROOT"

[[ -f "$RELEASE_ROOT/public_html/admin/index.html" ]]
[[ -f "$RELEASE_ROOT/public_html/pos/index.html" ]]
for relative_path in "${BACKEND_FILES[@]}"; do
  [[ -f "$RELEASE_ROOT/backend_patch/$relative_path" ]]
done

cp -a "$PUBLIC_ROOT/admin" "$BACKUP_ROOT/public_html/admin"
cp -a "$PUBLIC_ROOT/pos" "$BACKUP_ROOT/public_html/pos"
[[ -f "$PUBLIC_ROOT/.htaccess" ]] && cp -a "$PUBLIC_ROOT/.htaccess" "$BACKUP_ROOT/public_html/.htaccess"

existing_backend_files=()
: > "$BACKUP_ROOT/backend-new-files.txt"
for relative_path in "${BACKEND_FILES[@]}"; do
  if [[ -f "$BACKEND_ROOT/$relative_path" ]]; then
    existing_backend_files+=("$relative_path")
  else
    printf '%s\n' "$relative_path" >> "$BACKUP_ROOT/backend-new-files.txt"
  fi
done
if (( ${#existing_backend_files[@]} > 0 )); then
  tar -czf "$BACKUP_ROOT/backend-existing.tar.gz" -C "$BACKEND_ROOT" "${existing_backend_files[@]}"
fi

cp -a "$RELEASE_ROOT/public_html/admin" "$STAGED_ADMIN"
cp -a "$RELEASE_ROOT/public_html/pos" "$STAGED_POS"

# Preserve Hostinger-specific routing and runtime data that are not build artifacts.
[[ -f "$PUBLIC_ROOT/admin/api_bridge.php" ]] && cp -a "$PUBLIC_ROOT/admin/api_bridge.php" "$STAGED_ADMIN/api_bridge.php"
[[ -f "$PUBLIC_ROOT/pos/api_bridge.php" ]] && cp -a "$PUBLIC_ROOT/pos/api_bridge.php" "$STAGED_POS/api_bridge.php"
[[ -d "$PUBLIC_ROOT/pos/uploads" ]] && cp -a "$PUBLIC_ROOT/pos/uploads" "$STAGED_POS/uploads"

mv "$PUBLIC_ROOT/admin" "$PREVIOUS_ADMIN"
mv "$STAGED_ADMIN" "$PUBLIC_ROOT/admin"
admin_swapped=1
mv "$PUBLIC_ROOT/pos" "$PREVIOUS_POS"
mv "$STAGED_POS" "$PUBLIC_ROOT/pos"
pos_swapped=1
cp -a "$RELEASE_ROOT/public_html/.htaccess" "$PUBLIC_ROOT/.htaccess"
htaccess_deployed=1

mkdir -p "$BACKEND_ROOT/lib" "$BACKEND_ROOT/services" "$BACKEND_ROOT/routes" "$BACKEND_ROOT/migrations"
cp -a "$RELEASE_ROOT/backend_patch/." "$BACKEND_ROOT/"
find "$BACKEND_ROOT/lib" "$BACKEND_ROOT/services" "$BACKEND_ROOT/routes" "$BACKEND_ROOT/migrations" -type f -name '*.js' -exec chmod 0644 {} +
backend_deployed=1

for js_file in "$BACKEND_ROOT/routes/"*.js "$BACKEND_ROOT/lib/"*.js "$BACKEND_ROOT/services/"*.js; do
  node --check "$js_file" >/dev/null
done

pm2 restart spos-backend --update-env >/dev/null

healthy=0
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
  products_code="$(curl --unix-socket "$BACKEND_ROOT/app.sock" -sS -o /dev/null -w '%{http_code}' --max-time 15 'http://localhost/api/products?branch_id=1' || true)"
  shifts_code="$(curl --unix-socket "$BACKEND_ROOT/app.sock" -sS -o /dev/null -w '%{http_code}' --max-time 15 'http://localhost/api/shifts/history?branch_id=1' || true)"
  pos_code="$(curl -sS -o /tmp/spos-pos-health.html -w '%{http_code}' --max-time 15 'https://pos.silingan.online/' || true)"
  admin_code="$(curl -sS -o /tmp/spos-admin-health.html -w '%{http_code}' --max-time 15 'https://admin.silingan.online/' || true)"
  printf 'HEALTH attempt=%s products=%s shifts=%s pos=%s admin=%s\n' \
    "$attempt" "$products_code" "$shifts_code" "$pos_code" "$admin_code"

  if [[ ( "$products_code" == 200 || "$products_code" == 401 ) && ( "$shifts_code" == 200 || "$shifts_code" == 401 ) && "$pos_code" == 200 && "$admin_code" == 200 ]] \
    && grep -q 'src="/assets/' /tmp/spos-pos-health.html \
    && grep -q 'src="/assets/' /tmp/spos-admin-health.html; then
    healthy=1
    break
  fi
  sleep 5
done
[[ "$healthy" == 1 ]]

trap - ERR
printf 'DEPLOY_OK stamp=%s backup=%s release=%s\n' "$STAMP" "$BACKUP_ROOT" "$RELEASE_ROOT"

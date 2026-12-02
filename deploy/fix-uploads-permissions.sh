#!/usr/bin/env bash
# Fixes nginx-can't-read-uploads permission errors (nginx serves $DATA_DIR/uploads directly via
# `alias`, as a different user than the one the app/systemd service writes files as — see
# nginx-instance.conf.template and setup-server.sh). Detects both users automatically and grants
# nginx's user traversal via group membership, without loosening file/dir perms beyond
# owner+group.
#
# Usage: sudo ./fix-uploads-permissions.sh <instance-name>
#   e.g. sudo ./fix-uploads-permissions.sh aated
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Must run as root (sudo)." >&2
  exit 1
fi

INSTANCE="${1:?Usage: sudo ./fix-uploads-permissions.sh <instance-name>  (e.g. aated)}"
if ! [[ "$INSTANCE" =~ ^[a-z0-9-]+$ ]]; then
  echo "Instance name must be lowercase letters/numbers/hyphens only." >&2
  exit 1
fi

DATA_DIR="/var/lib/alumni-portal-$INSTANCE"
UPLOADS_DIR="$DATA_DIR/uploads"
SERVICE_USER="alumni-portal-$INSTANCE"

[ -d "$UPLOADS_DIR" ] || { echo "not found: $UPLOADS_DIR"; exit 1; }
id -u "$SERVICE_USER" &>/dev/null || { echo "service user not found: $SERVICE_USER"; exit 1; }

# nginx worker user: prefer the running master's config, fall back to installed binary's config.
NGINX_USER=$(nginx -T 2>/dev/null | awk '/^user /{print $2}' | tr -d ';' | head -n1)
[ -n "$NGINX_USER" ] || NGINX_USER=$(grep -rh '^user ' /etc/nginx/nginx.conf 2>/dev/null | awk '{print $2}' | tr -d ';' | head -n1)
[ -n "$NGINX_USER" ] || NGINX_USER="www-data"
id -u "$NGINX_USER" &>/dev/null || { echo "nginx user not found: $NGINX_USER"; exit 1; }

echo "service user: $SERVICE_USER"
echo "nginx user:   $NGINX_USER"
echo "uploads dir:  $UPLOADS_DIR"

if [ "$SERVICE_USER" = "$NGINX_USER" ]; then
  echo "same user — nothing to bridge."
else
  usermod -aG "$SERVICE_USER" "$NGINX_USER"
  echo "added $NGINX_USER to group $SERVICE_USER"
fi

# Ownership: everything under uploads/ stays owned by the service user (it's the one writing
# new files as users upload avatars/attachments going forward).
chown -R "$SERVICE_USER:$SERVICE_USER" "$UPLOADS_DIR"

# Every directory from DATA_DIR down to the deepest file needs the execute bit for group so
# nginx (now a group member) can traverse it; files need group-read so it can serve them.
# 750/640 keeps "other" locked out — nginx reaches in via group membership only.
chmod 750 "$DATA_DIR"
find "$UPLOADS_DIR" -type d -exec chmod 750 {} \;
find "$UPLOADS_DIR" -type f -exec chmod 640 {} \;

echo "reloading nginx so the new group membership takes effect in its workers..."
systemctl reload nginx

echo "done. verify with: curl -I https://<domain>/files/<some-existing-path>"

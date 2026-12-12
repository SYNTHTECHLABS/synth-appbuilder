#!/data/data/com.termux/files/usr/bin/bash
# SYNTH.APPBUILDER — uninstall (program only; --purge also removes user data, NOT keystores).
set -Eeuo pipefail
SLUG="appbuilder"
ENVP="SYNTH_$(echo "$SLUG" | tr 'a-z-' 'A-Z_')"
APP_DIR="$(eval echo \${${ENVP}_APP_DIR:-$HOME/synth/apps/$SLUG})"
DATA_DIR="$(eval echo \${${ENVP}_DATA_DIR:-$HOME/.local/share/synth/$SLUG})"
CONFIG_DIR="$(eval echo \${${ENVP}_CONFIG_DIR:-$HOME/.config/synth/$SLUG})"
BIN="$HOME/.local/bin/synth-$SLUG"; PURGE=0; [ "${1:-}" = "--purge" ] && PURGE=1
[ -x "$APP_DIR/scripts/synth-$SLUG" ] && "$APP_DIR/scripts/synth-$SLUG" stop 2>/dev/null || true
rm -f "$BIN" "$HOME/.local/bin/appbuild"; rm -rf "$APP_DIR"; echo "Program removed: $APP_DIR"
if [ "$PURGE" = 1 ]; then
  rm -rf "$DATA_DIR" "$CONFIG_DIR"; echo "User data removed."
  echo "NOTE: signing keystores under ~/.synth/secrets/$SLUG are kept on purpose — delete them manually if you are sure."
else
  echo "User data kept: $DATA_DIR , $CONFIG_DIR (--purge removes them). Keystores under ~/.synth/secrets are always kept."
fi

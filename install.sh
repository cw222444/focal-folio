#!/bin/sh
set -eu

repo="cw222444/focal-folio"
release_base="https://github.com/$repo/releases/latest/download"

case "$(uname -s)" in
  Darwin) goos="darwin" ;;
  Linux) goos="linux" ;;
  *) printf '%s\n' "Focal Folio supports macOS and Linux from this installer." >&2; exit 1 ;;
esac

case "$(uname -m)" in
  arm64|aarch64) goarch="arm64" ;;
  x86_64|amd64) goarch="amd64" ;;
  *) printf '%s\n' "This processor architecture is not supported yet." >&2; exit 1 ;;
esac

if ! command -v curl >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
  printf '%s\n' "This installer needs curl and tar, which are available on standard macOS and Linux installs." >&2
  exit 1
fi

archive_name="focal-folio-$goos-$goarch.tar.gz"
temp_dir="$(mktemp -d)"
trap 'rm -rf "$temp_dir"' EXIT HUP INT TERM
archive="$temp_dir/$archive_name"
checksums="$temp_dir/checksums.txt"

printf 'Downloading Focal Folio for %s/%s\n' "$goos" "$goarch"
curl -fsSL "$release_base/$archive_name" -o "$archive"
curl -fsSL "$release_base/checksums.txt" -o "$checksums"

expected_hash="$(awk -v archive_name="$archive_name" '$2 == archive_name { print $1; exit }' "$checksums")"
if [ -z "$expected_hash" ]; then
  printf '%s\n' "The release checksum file does not list this download." >&2
  exit 1
fi
if command -v sha256sum >/dev/null 2>&1; then
  actual_hash="$(sha256sum "$archive" | awk '{ print $1 }')"
elif command -v shasum >/dev/null 2>&1; then
  actual_hash="$(shasum -a 256 "$archive" | awk '{ print $1 }')"
else
  printf '%s\n' "A SHA-256 checksum tool is required to verify this download." >&2
  exit 1
fi
if [ "$actual_hash" != "$expected_hash" ]; then
  printf '%s\n' "The download checksum did not match. Nothing was installed." >&2
  exit 1
fi

tar -xzf "$archive" -C "$temp_dir"
install_root="$HOME/.local/share/focal-folio"
bin_dir="$HOME/.local/bin"
mkdir -p "$bin_dir" "$HOME/.local/share"
if [ -d "$install_root" ]; then
  rm -rf "$install_root"
fi
mv "$temp_dir/focal-folio" "$install_root"
cat > "$bin_dir/focal-folio" <<'LAUNCHER'
#!/bin/sh
exec "$HOME/.local/share/focal-folio/bin/focal-folio" "$@"
LAUNCHER
chmod 755 "$bin_dir/focal-folio"

case ":$PATH:" in
  *":$bin_dir:"*) ;;
  *)
    case "$SHELL" in
      */zsh) startup_file="$HOME/.zprofile" ;;
      */bash)
        if [ -f "$HOME/.bash_profile" ]; then startup_file="$HOME/.bash_profile"; else startup_file="$HOME/.profile"; fi
        ;;
      */fish)
        fish_config_dir="$HOME/.config/fish/conf.d"
        mkdir -p "$fish_config_dir"
        startup_file="$fish_config_dir/focal-folio.fish"
        if [ ! -f "$startup_file" ]; then
          printf '%s\n' 'fish_add_path "$HOME/.local/bin"' > "$startup_file"
        fi
        ;;
      *) startup_file="$HOME/.profile" ;;
    esac
    case "$SHELL" in
      */fish) ;;
      *)
        if ! grep -Fq "# Focal Folio" "$startup_file" 2>/dev/null; then
          printf '\n%s\n%s\n' '# Focal Folio' 'export PATH="$HOME/.local/bin:$PATH"' >> "$startup_file"
        fi
        ;;
    esac
    ;;
esac

printf '%s\n' "Install complete. Opening the dashboard in your browser."
printf '%s\n' "The app is served only from this computer. Press Ctrl+C to stop it."
"$install_root/bin/focal-folio"

# ============================================================
# Replit Nix environment
# ============================================================
# Defines system-level packages for the Replit workspace.
# Node.js is installed via the .replit modules setting above,
# so here we keep the Nix layer minimal.
# ============================================================

{ pkgs }: {
  deps = [
    pkgs.nodejs_20
  ];
}

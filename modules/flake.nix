{ inputs, ... }:
{
  imports = [ inputs.flake-file.flakeModules.dendritic ];

  systems = [
    "x86_64-linux"
    "aarch64-linux"
  ];

  flake-file = {
    description = "Hyprland keybinds for Vicinae";
    inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };
}

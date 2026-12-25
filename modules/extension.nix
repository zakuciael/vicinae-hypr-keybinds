{ inputs, lib, ... }:
{
  flake-file.inputs.vicinae = {
    url = "github:vicinaehq/vicinae";
    inputs.nixpkgs.follows = "nixpkgs";
  };

  perInput =
    system: input:
    lib.optionalAttrs (input.outPath == inputs.vicinae.outPath) {
      lib = input.lib.${system};
    };

  perSystem =
    {
      inputs',
      pkgs,
      self',
      ...
    }:
    {
      packages.hypr-keybinds = pkgs.callPackage (
        { linuxHeaders }:
        inputs'.vicinae.lib.mkVicinaeExtension {
          pname = (pkgs.lib.importJSON ../package.json).name;
          version = "0";
          src = pkgs.lib.fileset.toSource {
            root = ../.;
            fileset = pkgs.lib.fileset.unions [
              ../assets/extension_icon.png
              ../package.json
              ../package-lock.json
              ../src
              ../tsconfig.json
            ];
          };

          postPatch = ''
            substituteInPlace src/utils/hyprland.ts \
              --replace-fail "/usr/include/linux/input-event-codes.h" \
                "${linuxHeaders}/include/linux/input-event-codes.h"
          '';

          # vici build checks whether tsc starts but ignores its exit status.
          doCheck = true;
          checkPhase = ''
            node_modules/.bin/tsc --noEmit
            node --test src/utils/lua.test.mjs
          '';
        }
      ) { };

      packages.default = self'.packages.hypr-keybinds;
      checks.hypr-keybinds = self'.packages.hypr-keybinds;
    };
}

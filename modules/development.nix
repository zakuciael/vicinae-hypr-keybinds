{ inputs, ... }:
{
  imports = [
    inputs.git-hooks.flakeModule
    inputs.treefmt-nix.flakeModule
  ];

  flake-file.inputs = {
    git-hooks = {
      url = "github:cachix/git-hooks.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    treefmt-nix = {
      url = "github:numtide/treefmt-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  perSystem =
    {
      config,
      lib,
      pkgs,
      system,
      ...
    }:
    {
      treefmt = {
        projectRootFile = "flake.nix";
        flakeCheck = false;
        flakeFormatter = true;
        programs = {
          nixfmt.enable = true;
          deadnix.enable = true;
          statix.enable = true;
          jsonfmt = {
            enable = true;
            excludes = [ "package-lock.json" ];
          };
          mdformat.enable = true;
          prettier = {
            enable = true;
            includes = [
              "*.js"
              "*.jsx"
              "*.cjs"
              "*.mjs"
              "*.ts"
              "*.tsx"
              "*.cts"
              "*.mts"
            ];
          };
        };
      };

      pre-commit.settings.hooks = {
        treefmt.enable = true;
        convco.enable = true;
        generated-flake = {
          enable = true;
          name = "Check generated flake.nix and flake.lock";
          entry = "nix build --no-link --no-update-lock-file .#checks.${system}.check-flake-file";
          files = "^(flake[.](nix|lock)|modules/.*[.]nix)$";
          pass_filenames = false;
        };
        npm-lock = {
          enable = true;
          name = "Check package-lock.json";
          entry = "${pkgs.nodejs}/bin/npm ci --dry-run --offline --ignore-scripts --no-audit --no-fund";
          files = "^package(-lock)?[.]json$";
          pass_filenames = false;
        };
      };

      # flake-file already runs this check outside the pre-commit sandbox.
      checks.pre-commit = lib.mkForce (
        config.pre-commit.settings.run.overrideAttrs {
          PREK_SKIP = "generated-flake";
        }
      );

      devShells.default = pkgs.mkShell {
        packages = [
          pkgs.nodejs
          config.treefmt.build.wrapper
        ];
        shellHook = config.pre-commit.installationScript;
      };
    };
}

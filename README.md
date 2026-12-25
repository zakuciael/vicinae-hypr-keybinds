<img src="assets/extension_icon.png" alt="" width="96" />

# Hyprland keybinds for Vicinae

Run **Search Hyprland Keybinds** in Vicinae to search your active keybinds.
Select **Show Details** to see the dispatcher, argument, and flags.

This is a standalone fork of [sovereign's hypr-keybinds extension](https://github.com/vicinaehq/extensions/tree/c27cc657ec6a16f24c8b202bfbd3d9c600fdf632/extensions/hypr-keybinds).

<img src="assets/preview.png" alt="Vicinae shows the Lua dispatcher hl.dsp.window.fullscreen and its arguments for SUPER + F" width="500" />

## Legacy and Lua configs

Legacy binds show the dispatcher and argument reported by Hyprland.
For Lua binds, the extension reads your config without executing it.
You can search for a command, a dispatcher such as `hl.dsp.window.close`,
or a function body.

The extension matches `hl.bind` calls by key, modifiers, and submap.
It follows local Lua modules and handles simple variables and numeric
workspace loops. If the file is missing, the syntax is unsupported, or
the number of actions for a shortcut differs, you may see Hyprland's
callback ID. Add a description to dynamic binds to make them searchable.

## Extension preferences

If you start Hyprland with `--config` or `-c`, open **Vicinae Settings**
and select **Hyprland Keybinds**. Enter the same Lua file in **Config File Path**.
Use an absolute path or a path starting with `~/`.

<img src="assets/settings.png" alt="Hyprland Keybinds preferences with Config File Path set to ~/.config/hypr/desktop.lua" width="500" />

Leave the field blank to use `$XDG_CONFIG_HOME/hypr/hyprland.lua`.
If `XDG_CONFIG_HOME` is unset, the extension uses `~/.config/hypr/hyprland.lua`.
Legacy binds ignore this setting.

## Build with Nix

```sh
nix build
nix flake check
```

The default package and `hypr-keybinds` both build the extension with
Vicinae's `mkVicinaeExtension`. The `result` directory contains the extension.
Building it leaves your Vicinae installation unchanged.

Start Vicinae in your Hyprland session. The extension uses `XDG_RUNTIME_DIR`
and `HYPRLAND_INSTANCE_SIGNATURE` to find the [Hyprland command socket](https://wiki.hypr.land/ipc/).
It requests the active keybinds directly when you open the command.

The Nix build uses `input-event-codes.h` from `pkgs.linuxHeaders`.
Plain npm builds read `/usr/include/linux/input-event-codes.h`.
Without the header, the extension displays numeric codes such as `code:24` instead of `Q`.

### Override the Linux headers

Both Nix packages accept a `linuxHeaders` override. You can use any package
that provides `include/linux/input-event-codes.h`.

For example, to use headers from your configured NixOS kernel, add this
expression to your Vicinae extensions list in a NixOS module. This example
assumes you named the flake input `vicinae-hypr-keybinds`.

```nix
(inputs.vicinae-hypr-keybinds.packages.${pkgs.stdenv.hostPlatform.system}.default.override {
  linuxHeaders = pkgs.makeLinuxHeaders {
    inherit (config.boot.kernelPackages.kernel) src version;
  };
})
```

## Development

```sh
nix develop
npm ci
npm run build -- --out="$(mktemp -d)"
```

Run `nix fmt` to format Nix, JSON, Markdown, JavaScript, and TypeScript.
The development shell installs Git hooks that check formatting, generated
flake files, the npm lockfile, and Conventional Commit messages.

Edit the files in [modules](modules) to change the flake. Run
`nix run .#write-flake` after changing inputs or the flake description.

## License

MIT

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fillLuaActions } from "./lua.ts";

test("match active Lua actions by shortcut and submap before formatting keys", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "hypr-binds-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = join(root, "desktop.lua");
  await writeFile(config, 'require("shortcuts")');
  await writeFile(
    join(root, "shortcuts.lua"),
    `
    local mod = "SUPER"
    hl.bind(mod .. "+code:24", hl.dsp.exec_cmd("kitty --title 'a, b'"))
    hl.define_submap("resize", function()
      hl.bind(mod .. "+code:24", function() hl.dispatch(hl.dsp.submap("reset")) end)
    end)
    for i = 1, 10 do
      hl.bind(mod .. "+" .. (i % 10), hl.dsp.focus({ workspace = i }))
    end
  `,
  );
  const bind = {
    dispatcher: "__lua",
    arg: "5",
    submap: "",
    modmask: 64,
    key: "",
    keycode: 24,
  };
  const binds = [
    { ...bind, submap: "resize" },
    { ...bind, key: "0", keycode: 0 },
    bind,
  ];
  await fillLuaActions(binds, config);
  assert.deepEqual(
    binds.map(({ dispatcher, arg }) => [dispatcher, arg]),
    [
      ["Lua function", 'function() hl.dispatch(hl.dsp.submap("reset")) end'],
      ["hl.dsp.focus", "{ workspace = 10 }"],
      ["hl.dsp.exec_cmd", "kitty --title 'a, b'"],
    ],
  );
});

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { parse, type Expression, type Node, type Statement } from "luaparse";

type Action = { dispatcher: string; arg: string };
type Binding = Action & {
  key: string;
  keycode: number;
  catch_all: boolean;
  modmask: number;
  submap: string;
};

const modifiers = new Map([
  ["SHIFT", 1],
  ["CAPS", 2],
  ["CTRL", 4],
  ["CONTROL", 4],
  ["ALT", 8],
  ["MOD1", 8],
  ["MOD2", 16],
  ["MOD3", 32],
  ["SUPER", 64],
  ["WIN", 64],
  ["LOGO", 64],
  ["MOD4", 64],
  ["META", 64],
  ["MOD5", 128],
]);

function bindingId(submap: string, mask: number, key: string) {
  return JSON.stringify([submap, mask, key]);
}

function chord(keys: string, submap: string) {
  const parts = keys.split("+").map((part) => part.trim());
  const key = parts.pop()!;
  let mask = 0;
  for (const part of parts) {
    const bit = modifiers.get(part);
    if (!bit) return;
    mask |= bit;
  }
  return bindingId(submap, mask, key);
}

type Scope = Map<string, string | number | Action>;

function literal(expr: Expression, scope: Scope): string | number | undefined {
  switch (expr.type) {
    case "StringLiteral":
      return Buffer.from(expr.value, "latin1").toString();
    case "NumericLiteral":
      return expr.value;
    case "Identifier": {
      const value = scope.get(expr.name);
      return typeof value === "object" ? undefined : value;
    }
    case "BinaryExpression": {
      const left = literal(expr.left, scope);
      const right = literal(expr.right, scope);
      if (left === undefined || right === undefined) return;
      if (expr.operator === "..") return String(left) + right;
      if (
        expr.operator === "%" &&
        typeof left === "number" &&
        typeof right === "number"
      )
        return left % right;
    }
  }
}

function parseConfig(source: Buffer) {
  // luaparse uses byte offsets in this mode. Decode only complete strings and source spans.
  const tree = parse(source.toString("latin1"), {
    luaVersion: "5.3",
    encodingMode: "pseudo-latin1",
    ranges: true,
    comments: false,
  });
  function range(node: Node) {
    return (node as Node & { range: [number, number] }).range;
  }

  function text(node: Node) {
    return source.subarray(...range(node)).toString();
  }

  function callParts(expr?: Expression) {
    switch (expr?.type) {
      case "CallExpression":
        return { name: text(expr.base), args: expr.arguments };
      case "StringCallExpression":
        return { name: text(expr.base), args: [expr.argument] };
      case "TableCallExpression":
        return { name: text(expr.base), args: [expr.arguments] };
    }
  }

  function argument(expr: Expression, scope: Scope) {
    if (expr.type !== "TableConstructorExpression")
      return literal(expr, scope) ?? text(expr);
    const fields = expr.fields.map((field) => {
      if (field.value.type !== "Identifier") return text(field);
      const value = literal(field.value, scope);
      if (value === undefined) return text(field);
      const [start, end] = range(field);
      const [from, to] = range(field.value);
      return (
        source.subarray(start, from).toString() +
        JSON.stringify(value) +
        source.subarray(to, end).toString()
      );
    });
    return `{ ${fields.join(", ")} }`;
  }

  function action(expr: Expression, scope: Scope): Action {
    if (expr.type === "Identifier") {
      const value = scope.get(expr.name);
      if (typeof value === "object") return value;
    }
    const call = callParts(expr);
    if (!call) return { dispatcher: "Lua function", arg: text(expr) };
    return {
      dispatcher: call.name,
      arg: call.args.map((value) => argument(value, scope)).join(", "),
    };
  }

  function assignment(expr: Expression, scope: Scope) {
    if (expr.type === "Identifier") return scope.get(expr.name);
    if (
      expr.type === "FunctionDeclaration" ||
      callParts(expr)?.name.startsWith("hl.dsp.")
    )
      return action(expr, scope);
    return literal(expr, scope);
  }

  return { tree, callParts, action, assignment };
}

function configPath(preference?: string) {
  const path = preference?.trim();
  if (path)
    return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  return join(
    process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
    "hypr",
    "hyprland.lua",
  );
}

async function readActions(filePath: string) {
  const root = dirname(filePath);
  const actions = new Map<string, Action[]>();
  const visited = new Set<string>();
  // Bound the work for nested loops. The default config generates workspace binds this way.
  let remainingIterations = 256;

  async function load(file: string) {
    if (visited.has(file)) return;
    visited.add(file);
    const source = await readFile(join(root, file));
    const { tree, callParts, action, assignment } = parseConfig(source);

    async function visit(body: Statement[], scope: Scope, submap: string) {
      for (const stmt of body) {
        if (stmt.type === "ForNumericStatement") {
          const start = literal(stmt.start, scope);
          const end = literal(stmt.end, scope);
          if (typeof start !== "number" || typeof end !== "number" || stmt.step)
            continue;
          for (let i = start; i <= end && remainingIterations-- > 0; i++) {
            await visit(
              stmt.body,
              new Map(scope).set(stmt.variable.name, i),
              submap,
            );
          }
          continue;
        }
        if (
          stmt.type === "FunctionDeclaration" &&
          stmt.identifier?.type === "Identifier"
        ) {
          scope.set(stmt.identifier.name, action(stmt, scope));
          continue;
        }
        let call: Expression | undefined;
        if (
          stmt.type === "LocalStatement" ||
          stmt.type === "AssignmentStatement"
        ) {
          const values = stmt.init.map((expr) => assignment(expr, scope));
          stmt.variables.forEach((variable, i) => {
            if (variable.type !== "Identifier") return;
            const value = values[i];
            if (value === undefined) scope.delete(variable.name);
            else scope.set(variable.name, value);
          });
          call = stmt.init[0];
        } else if (stmt.type === "CallStatement") call = stmt.expression;
        const parts = callParts(call);
        if (!parts?.args.length) continue;
        const { name, args } = parts;
        const first = literal(args[0], scope);
        if (typeof first !== "string") continue;
        if (name === "require" || name === "dofile") {
          const path = first.replace(/^\.\//, "").replace(/\.lua$/, "");
          if (!/^[\w-]+(?:[./][\w-]+)*$/.test(path)) continue;
          await load(path.replace(/\./g, "/") + ".lua").catch(() => undefined);
        } else if (name === "hl.define_submap") {
          const fn = args[args.length - 1];
          if (fn.type === "FunctionDeclaration")
            await visit(fn.body, new Map(scope), first);
        } else if (name === "hl.bind" && args[1]) {
          const id = chord(first, submap);
          if (!id) continue;
          const matches = actions.get(id) ?? [];
          matches.push(action(args[1], scope));
          actions.set(id, matches);
        } else if (name === "hl.unbind") {
          const id = chord(first, submap);
          if (id) actions.delete(id);
        }
      }
    }
    await visit(tree.body, new Map(), "");
  }
  await load(basename(filePath));
  return actions;
}

/**
 * Fill only groups that have the same number of active and configured actions.
 * Hyprland preserves registration order for multiple actions on one chord.
 */
export async function fillLuaActions(binds: Binding[], preference?: string) {
  const actions = await readActions(configPath(preference)).catch(
    () => undefined,
  );
  if (!actions) return;

  const groups = new Map<string, Binding[]>();
  for (const bind of binds) {
    const key = bind.catch_all
      ? "catchall"
      : bind.key || `code:${bind.keycode}`;
    const id = bindingId(bind.submap, bind.modmask, key);
    const group = groups.get(id) ?? [];
    group.push(bind);
    groups.set(id, group);
  }
  for (const [id, group] of groups) {
    const matches = actions.get(id);
    if (matches?.length !== group.length) continue;
    group.forEach((bind, index) => Object.assign(bind, matches[index]));
  }
}

#!/usr/bin/env node
/**
 * The only entry point the Claude desktop scheduled task may run:
 *
 *   node ../task.mjs poll | article <video_id> | check <video_id> | render-start
 *
 * Unlike `npm run …`, nothing here reads options from the command line (npm would accept
 * --script-shell or --node-options before `--`, which an injected article could abuse).
 * Arguments are checked strictly, then passed to src/cli.ts.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const COMMANDS = { poll: ["poll", false], article: ["article", true], check: ["storyboard-check", true], "render-start": ["render-start", false] };
const VIDEO_ID = /^[A-Za-z0-9._-]+$/;

/** Validates the task's arguments and returns the cli.ts arguments; throws on anything unexpected. */
export function parseTaskArgs(argv) {
  const [name, id, ...extra] = argv;
  const spec = Object.hasOwn(COMMANDS, name ?? "") ? COMMANDS[name] : null;
  if (!spec) throw new Error(`Unknown command ${JSON.stringify(name)}. Use: ${Object.keys(COMMANDS).join(" | ")}`);
  const [cliName, needsId] = spec;
  if (extra.length > 0 || (needsId ? id === undefined : id !== undefined)) throw new Error(`Usage: ${name}${needsId ? " <video_id>" : ""}`);
  if (needsId && (!VIDEO_ID.test(id) || id.includes(".."))) throw new Error(`Invalid video_id: ${JSON.stringify(id)}`);
  return needsId ? [cliName, id] : [cliName];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let args;
  try {
    args = parseTaskArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const res = spawnSync(process.execPath, ["--import", "tsx", path.join("src", "cli.ts"), ...args], { cwd: here, stdio: "inherit" });
  process.exit(res.status ?? 1);
}

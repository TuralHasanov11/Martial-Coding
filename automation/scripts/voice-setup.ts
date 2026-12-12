/**
 * One-time setup of the local voice: creates this project's Python virtual environment
 * (automation/.venv), installs voice/requirements.txt into it and downloads the models to
 * voice/models. Nothing is installed into the global Python. Safe to run again.
 *
 *   npm run voice:setup
 *   npm run test:py          (runs the Python tests with the same environment)
 *
 * Needs Python 3.10-3.13; set PYTHON to choose which one creates the environment.
 */
import "../src/util/env";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, VENV_DIR, VENV_PYTHON } from "../src/config";

const voiceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "voice");

function run(cmd: string, args: string[]): void {
  const res = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" } });
  if (res.error) throw new Error(`Could not start "${cmd}": ${res.error.message}`);
  if (res.status !== 0) process.exit(res.status ?? 1);
}

if (process.argv.includes("--test")) {
  if (!existsSync(VENV_PYTHON)) throw new Error('No Python environment yet. Run "npm run voice:setup" first.');
  run(VENV_PYTHON, ["-m", "unittest", "discover", "-s", voiceDir, "-p", "test_*.py"]);
} else {
  if (!existsSync(VENV_PYTHON)) run(process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"), ["-m", "venv", VENV_DIR]);
  run(VENV_PYTHON, ["-m", "pip", "install", "--disable-pip-version-check", "-r", path.join(voiceDir, "requirements.txt")]);
  run(VENV_PYTHON, [path.join(voiceDir, "narrate.py"), "--setup", "--whisper-model", loadConfig(process.env, []).WHISPER_MODEL]);
}

/**
 * Loads `automation/.env` into process.env when the file exists (local runs and the
 * Windows scheduled task). On GitHub Actions there is no .env: secrets arrive as env vars.
 * Variables that are already set win over the file.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENV_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".env");

if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * One-time: copies Tural's voice samples into a PRIVATE Drive folder
 * ("Martial Coding/Voice samples") so cloud runners can fetch them without the
 * files ever being committed to the public repository.
 *
 *   npm run voice:upload -- [samples-dir]      (default ../docs/my-voices)
 *
 * Needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN in the environment.
 * Prints the folder id to store as VOICE_SAMPLES_DRIVE_FOLDER_ID.
 */
import "../src/util/env";
import path from "node:path";
import { loadConfig } from "../src/config";
import { createGoogleAuth } from "../src/google/auth";
import { DriveGateway } from "../src/google/drive";
import { listSamples } from "../src/tts/narrator";

const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".flac": "audio/flac", ".ogg": "audio/ogg" };

async function main(): Promise<void> {
  const config = loadConfig(process.env, ["google"]);
  const dir = path.resolve(process.argv[2] ?? path.join("..", "docs", "my-voices"));
  const drive = new DriveGateway(createGoogleAuth(config));
  const root = await drive.parentOf(config.DRIVE_FOLDER_ID); // "Martial Coding"
  const folder = await drive.ensureFolder(root, "Voice samples");
  for (const file of await listSamples(dir)) {
    await drive.uploadPlain(folder, file, MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream");
    console.log(`uploaded ${path.basename(file)}`);
  }
  console.log(`\nDone. The folder stays private. Set:\n\n  VOICE_SAMPLES_DRIVE_FOLDER_ID=${folder}\n`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

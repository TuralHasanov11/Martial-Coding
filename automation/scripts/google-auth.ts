/**
 * One-time Google sign-in that prints a refresh token for unattended runs.
 *
 *   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run google:auth
 *
 * Use an OAuth client of type "Desktop app" and set the consent screen's
 * publishing status to "In production" first: in "Testing", Google expires
 * refresh tokens after 7 days and the scheduled job would stop working.
 */
import "../src/util/env";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { google } from "googleapis";
import { GOOGLE_SCOPES } from "../src/google/auth";

async function main(): Promise<void> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first");

  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const redirectUri = `http://127.0.0.1:${port}`;
  const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  const authUrl = client.generateAuthUrl({ access_type: "offline", prompt: "consent", scope: GOOGLE_SCOPES });

  console.log("\nOpen this URL in your browser and allow access with the Google account that owns the Sheet and Drive folder:\n");
  console.log(authUrl, "\n");

  const code = await new Promise<string>((resolve, reject) => {
    server.on("request", (req, res) => {
      const url = new URL(req.url ?? "/", redirectUri);
      const c = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(c ? "Martial Coding: signed in. You can close this tab." : `Sign-in failed: ${error ?? "no code"}`);
      if (c) resolve(c);
      else if (error) reject(new Error(error));
    });
  });
  server.close();

  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) {
    throw new Error("Google returned no refresh token. Remove the app's access at https://myaccount.google.com/permissions and run again.");
  }
  console.log("Success. Store this as the GOOGLE_REFRESH_TOKEN secret (keep it private):\n");
  console.log(tokens.refresh_token, "\n");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

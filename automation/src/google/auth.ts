import { google } from "googleapis";
import type { AppConfig } from "../config";

/**
 * Scopes:
 *  - drive: upload into the existing "Martial Coding/Videos" folder (the narrower
 *    drive.file scope cannot see folders the app did not create) and share files.
 *  - spreadsheets: read Resources, write Seen/Videos.
 */
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/spreadsheets",
];

export type GoogleAuth = InstanceType<typeof google.auth.OAuth2>;

/** OAuth2 client that refreshes access tokens on its own from the stored refresh token. */
export function createGoogleAuth(config: Pick<AppConfig, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "GOOGLE_REFRESH_TOKEN">): GoogleAuth {
  const client = new google.auth.OAuth2(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET);
  client.setCredentials({ refresh_token: config.GOOGLE_REFRESH_TOKEN });
  return client;
}

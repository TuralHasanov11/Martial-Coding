import { google } from "googleapis";
import type { AppConfig } from "../config";

/**
 * Scopes:
 *  - drive.file: only files and folders this app created. Google blocks sign-in to
 *    unverified apps that ask for the full "drive" scope, so the pipeline creates
 *    its own folders (see DriveGateway.ensureAppFolder) instead of using hand-made ones.
 *  - spreadsheets: read Resources, write Seen/Videos in the existing Sheet.
 */
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/spreadsheets",
];

export type GoogleAuth = InstanceType<typeof google.auth.OAuth2>;

/** OAuth2 client that refreshes access tokens on its own from the stored refresh token. */
export function createGoogleAuth(config: Pick<AppConfig, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "GOOGLE_REFRESH_TOKEN">): GoogleAuth {
  const client = new google.auth.OAuth2(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET);
  client.setCredentials({ refresh_token: config.GOOGLE_REFRESH_TOKEN });
  return client;
}

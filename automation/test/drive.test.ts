import { describe, expect, it } from "vitest";
import { GOOGLE_SCOPES } from "../src/google/auth";
import { APP_FOLDERS, appFolderQuery } from "../src/google/drive";

describe("Google scopes", () => {
  it("never asks for full Drive access, which Google blocks for unverified apps", () => {
    expect(GOOGLE_SCOPES).toContain("https://www.googleapis.com/auth/drive.file");
    expect(GOOGLE_SCOPES).not.toContain("https://www.googleapis.com/auth/drive");
  });
});

describe("appFolderQuery", () => {
  it("finds the app's folder by role in any parent, ignoring trashed folders", () => {
    const q = appFolderQuery("videos");
    expect(q).toContain("mimeType = 'application/vnd.google-apps.folder'");
    expect(q).toContain("trashed = false");
    expect(q).toContain("appProperties has { key='martial_role' and value='videos' }");
    expect(q).not.toContain("in parents");
  });

  it("has a distinct role per folder", () => {
    expect(appFolderQuery("voice-samples")).toContain("value='voice-samples'");
    expect(Object.values(APP_FOLDERS)).toEqual(["Videos", "Voice samples"]);
  });
});

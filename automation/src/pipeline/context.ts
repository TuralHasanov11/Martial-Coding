import type { AppConfig } from "../config";
import { createGoogleAuth } from "../google/auth";
import { DriveGateway } from "../google/drive";
import {
  RESOURCE_COLUMNS,
  type ResourceColumn,
  SEEN_COLUMNS,
  type SeenColumn,
  TABS,
  VIDEO_COLUMNS,
  type VideoColumn,
} from "../google/sheet-schema";
import { SheetTable, sheetsApi } from "../google/sheets";
import { TelegramNotifier } from "../notify/telegram";
import { StoryboardQueue } from "../storyboard/queue";

/** Composition root: every collaborator the pipeline needs, built once from config. */
export interface PipelineContext {
  config: AppConfig;
  resources: SheetTable<ResourceColumn>;
  seen: SheetTable<SeenColumn>;
  videos: SheetTable<VideoColumn>;
  drive: DriveGateway;
  queue: StoryboardQueue;
  telegram: TelegramNotifier | null;
  now: () => Date;
}

export function createContext(config: AppConfig, opts: { telegram: boolean }): PipelineContext {
  const auth = createGoogleAuth(config);
  const api = sheetsApi(auth);
  return {
    config,
    resources: new SheetTable(api, config.SPREADSHEET_ID, TABS.resources, RESOURCE_COLUMNS),
    seen: new SheetTable(api, config.SPREADSHEET_ID, TABS.seen, SEEN_COLUMNS),
    videos: new SheetTable(api, config.SPREADSHEET_ID, TABS.videos, VIDEO_COLUMNS),
    drive: new DriveGateway(auth),
    queue: new StoryboardQueue(config.STORYBOARD_QUEUE_DIR),
    telegram: opts.telegram ? new TelegramNotifier({ token: config.TELEGRAM_BOT_TOKEN, chatId: config.TELEGRAM_CHAT_ID }) : null,
    now: () => new Date(),
  };
}

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

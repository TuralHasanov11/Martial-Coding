import { Api, EntityBuilder, HTTP_STATUS_CONFLICT, InlineKeyboardBuilder, type InlineKeyboardMarkup, type MessageEntity, TelegramApiError, type Update } from "node-telegram-bot-api";
import { errorMessage, log } from "../util/log";
import type { ApprovalRequest, Notifier, VideoReadyMessage } from "./notifier";

export interface TelegramConfig {
  token: string;
  chatId: string;
  /** Tests pass a fake; the default is the global fetch. */
  fetch?: typeof fetch;
}

export interface FormattedMessage {
  text: string;
  entities: MessageEntity[];
  reply_markup?: InlineKeyboardMarkup;
}


export function formatAlert(title: string, details: string): FormattedMessage {
  return new EntityBuilder().plain("⚠️ ").bold(title).plain("\n\n").plain(details.slice(0, 3500)).build();
}

/** An answer given with the buttons of an approval message. */
export interface ApprovalTap {
  videoId: string;
  approved: boolean;
  messageId: number;
  /** Lets the listener confirm the tap with a popup. */
  queryId: string;
}

/** Button data is "a:<video_id>" (approve) or "s:<video_id>" (skip): Telegram allows at most 64 bytes. */
export function approvalKeyboard(videoId: string): InlineKeyboardMarkup {
  return { inline_keyboard: [[{ text: "✅ Approve", callback_data: `a:${videoId}` }, { text: "❌ Skip", callback_data: `s:${videoId}` }]] };
}

/** Reads the approval taps made in the configured chat; everything else is ignored. */
export function parseTaps(updates: Update[], chatId: string): ApprovalTap[] {
  return updates.flatMap((update) => {
    const q = "callback_query" in update ? update.callback_query : undefined;
    const match = /^([as]):(.+)$/.exec(q?.data ?? "");
    if (!q?.message || !match || String(q.message.chat.id) !== chatId) return [];
    return [{ videoId: match[2]!, approved: match[1] === "a", messageId: q.message.message_id, queryId: q.id }];
  });
}

export function formatApproval(m: ApprovalRequest): FormattedMessage {
  const { text, entities } = new EntityBuilder()
    .plain(m.reminder ? "🔔 Still waiting for your answer · " : "📰 New article · ").plain(m.sourceName).plain("\n")
    .bold(m.title.slice(0, 500)).plain("\n")
    .link("Read article", m.postUrl).plain("\n\n")
    .plain("Tap once: the buttons change when your answer is saved.")
    .build();
  return { text, entities, reply_markup: approvalKeyboard(m.videoId) };
}

/** How long one getUpdates call waits for a tap; the client timeout must be longer. */
const LONG_POLL_SECONDS = 50;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

export class TelegramNotifier implements Notifier {
  private readonly api: Api;
  private readonly longPollApi: Api;

  constructor(private readonly config: TelegramConfig) {
    this.api = new Api(config.token, { timeoutMs: 20_000, fetch: config.fetch });
    this.longPollApi = new Api(config.token, { timeoutMs: (LONG_POLL_SECONDS + 20) * 1000, fetch: config.fetch });
  }

  async alert(title: string, details: string): Promise<void> {
    await this.send(formatAlert(title, details));
  }

  async videoReceived(message: VideoReadyMessage): Promise<void> {
    const formatted = this.formatVideoReady(message);
    await this.send(formatted);
  }

  async askApproval(request: ApprovalRequest): Promise<void> {
    await this.send(formatApproval(request));
  }

  /**
   * Passes all waiting taps to `handle`. Asking for the next batch tells Telegram to forget the
   * previous one, so that only happens after `handle` has stored it.
   */
  async drainTaps(handle: (taps: ApprovalTap[]) => Promise<void>): Promise<void> {
    let offset: number | undefined;
    for (;;) {
      const updates = await this.api.getUpdates({ offset, limit: 100, timeout: 0, allowed_updates: ["callback_query"] });
      if (updates.length === 0) return;
      await handle(parseTaps(updates, this.config.chatId));
      offset = updates.at(-1)!.update_id + 1;
    }
  }

  /**
   * Waits for taps until `signal` aborts and hands each batch to `handle`, which returns the popup
   * text for each tap's query. A batch is only acknowledged to Telegram after `handle` succeeded;
   * otherwise it is retried after a pause. A 409 means `poll` is reading the same taps right now:
   * it records them too, so the listener just waits and carries on.
   */
  async listenTaps(handle: (taps: ApprovalTap[]) => Promise<Map<string, string>>, signal: AbortSignal, pauseMs = 5_000): Promise<void> {
    let offset: number | undefined;
    let failedQueries = new Set<string>();
    while (!signal.aborted) {
      let updates: Update[];
      try {
        updates = await this.longPollApi.getUpdates({ offset, limit: 100, timeout: LONG_POLL_SECONDS, allowed_updates: ["callback_query"] }, signal);
      } catch (err) {
        if (signal.aborted) return;
        if (!(err instanceof TelegramApiError && err.errorCode === HTTP_STATUS_CONFLICT)) throw err;
        await sleep(pauseMs, signal);
        continue;
      }
      if (updates.length === 0) continue;
      const taps = parseTaps(updates, this.config.chatId);
      try {
        const answers = await handle(taps);
        await Promise.all(taps.map((t) => this.answerTap(t.queryId, answers.get(t.queryId) ?? "")));
        failedQueries = new Set();
        offset = updates.at(-1)!.update_id + 1;
      } catch (err) {
        log.error("Could not save Telegram answers; retrying", { error: errorMessage(err) });
        // Tell the tapper once; the batch stays unacknowledged and is tried again.
        const fresh = taps.filter((t) => !failedQueries.has(t.queryId));
        await Promise.all(fresh.map((t) => this.answerTap(t.queryId, "⚠️ Could not save your answer yet. Retrying…")));
        for (const t of fresh) failedQueries.add(t.queryId);
        if (signal.aborted) return;
        await sleep(pauseMs, signal);
      }
    }
  }

  /** Shows a short popup to the tapper; a query that is too old to answer is ignored. */
  private async answerTap(queryId: string, text: string): Promise<void> {
    await this.api.answerCallbackQuery({ callback_query_id: queryId, text: text.slice(0, 200) }).catch(() => {});
  }

  /** Replaces the buttons with the recorded answer, linking to the article. */
  async markAnswered(messageId: number, approved: boolean, postUrl: string): Promise<void> {
    await this.api.editMessageReplyMarkup({
      chat_id: this.config.chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [[{ text: approved ? "✅ Approved" : "❌ Skipped", url: postUrl }]] },
    });
  }

  private async send(message: FormattedMessage): Promise<void> {
    await this.api.sendMessage({ chat_id: this.config.chatId, link_preview_options: { is_disabled: true }, ...message });
  }

  private formatVideoReady(m: VideoReadyMessage): FormattedMessage {
    const mins = Math.floor(m.durationSec / 60);
    const secs = Math.round(m.durationSec % 60);
    const { text, entities } = new EntityBuilder()
      .plain("🎬 ").bold("New video ready!").plain("\n\n")
      .bold(m.title).plain("\n")
      .plain(`Source: ${m.sourceName} · `).link("post", m.postUrl).plain("\n")
      .plain(`Length: ${mins}:${String(secs).padStart(2, "0")}\n`)
      .plain(m.labelsToCheck.length > 0 ? `👀 Check these names on the redrawn screens: ${m.labelsToCheck.join(", ").slice(0, 600)}\n\n` : "\n")
      .plain("▶️ ").link("Watch", m.viewUrl).plain("  ⬇️ ").link("Download", m.downloadUrl).plain("\n")
      .plain("📁 ").link("Video folder", m.folderUrl).plain("  🗂 ").link("Panel", m.panelUrl).plain("  📊 ").link("Sheet", m.sheetUrl)
      .build();
    const reply_markup = new InlineKeyboardBuilder()
      .url("▶️ Watch", m.viewUrl).url("⬇️ Download", m.downloadUrl).row()
      .url("📁 Folder", m.folderUrl).url("🗂 Panel", m.panelUrl)
      .build();
    return { text, entities, reply_markup };
  }
}

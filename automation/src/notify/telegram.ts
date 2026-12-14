import { Api, EntityBuilder, InlineKeyboardBuilder, type InlineKeyboardMarkup, type MessageEntity, type Update } from "node-telegram-bot-api";
import type { ApprovalRequest, Notifier, VideoReadyMessage } from "./notifier";

export interface TelegramConfig {
  token: string;
  chatId: string;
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
    return [{ videoId: match[2]!, approved: match[1] === "a", messageId: q.message.message_id }];
  });
}

export function formatApproval(m: ApprovalRequest): FormattedMessage {
  const { text, entities } = new EntityBuilder()
    .plain(m.reminder ? "🔔 Still waiting for your answer · " : "📰 New article · ").plain(m.sourceName).plain("\n")
    .bold(m.title.slice(0, 500)).plain("\n")
    .link("Read article", m.postUrl).plain("\n\n")
    .plain("Your answer is picked up at the next run.")
    .build();
  return { text, entities, reply_markup: approvalKeyboard(m.videoId) };
}

export class TelegramNotifier implements Notifier {
  private readonly api: Api;

  constructor(private readonly config: TelegramConfig) {
    this.api = new Api(config.token, { timeoutMs: 20_000 });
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

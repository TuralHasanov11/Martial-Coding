import { Api, EntityBuilder, InlineKeyboardBuilder, type InlineKeyboardMarkup, type MessageEntity } from "node-telegram-bot-api";
import { Notifier, VideoReadyMessage } from "./notifier";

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
      .plain(`Length: ${mins}:${String(secs).padStart(2, "0")}\n\n`)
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

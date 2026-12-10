import { HttpError, sleep } from "../util/http";

export interface TelegramConfig {
  token: string;
  chatId: string;
}

export interface VideoReadyMessage {
  title: string;
  sourceName: string;
  postUrl: string;
  durationSec: number;
  viewUrl: string;
  downloadUrl: string;
  folderUrl: string;
  panelUrl: string;
  sheetUrl: string;
}

/** Escapes text for Telegram's HTML parse mode. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function formatVideoReady(m: VideoReadyMessage): { text: string; buttons: Array<Array<{ text: string; url: string }>> } {
  const mins = Math.floor(m.durationSec / 60);
  const secs = Math.round(m.durationSec % 60);
  const text = [
    "🎬 <b>Yeni video hazır!</b>",
    "",
    `<b>${escapeHtml(m.title)}</b>`,
    `Kaynak: ${escapeHtml(m.sourceName)} · <a href="${escapeHtml(m.postUrl)}">yazı</a>`,
    `Süre: ${mins}:${String(secs).padStart(2, "0")}`,
    "",
    `▶️ <a href="${escapeHtml(m.viewUrl)}">İzle</a>  ⬇️ <a href="${escapeHtml(m.downloadUrl)}">İndir</a>`,
    `📁 <a href="${escapeHtml(m.folderUrl)}">Video klasörü</a>  🗂 <a href="${escapeHtml(m.panelUrl)}">Panel</a>  📊 <a href="${escapeHtml(m.sheetUrl)}">Tablo</a>`,
  ].join("\n");
  return {
    text,
    buttons: [
      [
        { text: "▶️ İzle", url: m.viewUrl },
        { text: "⬇️ İndir", url: m.downloadUrl },
      ],
      [
        { text: "📁 Klasör", url: m.folderUrl },
        { text: "🗂 Panel", url: m.panelUrl },
      ],
    ],
  };
}

export class TelegramNotifier {
  constructor(private readonly config: TelegramConfig) {}

  async videoReady(m: VideoReadyMessage): Promise<void> {
    const { text, buttons } = formatVideoReady(m);
    await this.send(text, buttons);
  }

  async alert(title: string, details: string): Promise<void> {
    await this.send(`⚠️ <b>${escapeHtml(title)}</b>\n\n${escapeHtml(details).slice(0, 3500)}`);
  }

  async send(text: string, buttons?: Array<Array<{ text: string; url: string }>>): Promise<void> {
    const body = {
      chat_id: this.config.chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`https://api.telegram.org/bot${this.config.token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return;
      const payload = (await res.json().catch(() => ({}))) as { description?: string; parameters?: { retry_after?: number } };
      if (res.status === 429 && attempt < 2) {
        await sleep((payload.parameters?.retry_after ?? 3) * 1000);
        continue;
      }
      // Never include the token in errors: the URL holds it.
      throw new HttpError(`Telegram sendMessage failed (HTTP ${res.status}): ${payload.description ?? "unknown error"}`, res.status, false);
    }
  }
}

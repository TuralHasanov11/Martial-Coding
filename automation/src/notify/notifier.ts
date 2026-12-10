export interface Notifier {
  videoReceived(m: VideoReadyMessage): Promise<void>;
  alert(title: string, details: string): Promise<void>;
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
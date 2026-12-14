export interface Notifier {
  videoReceived(m: VideoReadyMessage): Promise<void>;
  alert(title: string, details: string): Promise<void>;
}



export interface ApprovalRequest {
  videoId: string;
  title: string;
  sourceName: string;
  postUrl: string;
  reminder: boolean;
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
  /** Names on redrawn product screens that the post's text does not contain. */
  labelsToCheck: string[];
}
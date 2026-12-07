export type MarketplaceType =
  | "opensea"
  | "magiceden"
  | "zora"
  | "blur"
  | "mintfun"
  | "highlight"
  | "manifold"
  | "x"
  | "custom";

export type ChainType =
  | "ETH"
  | "SOL"
  | "BASE"
  | "POLYGON"
  | "ARB"
  | "BTC"
  | "MONAD"
  | "OTHER";

export type MintStage = "PUBLIC" | "WL" | "FCFS" | "GTD";

export type MintStatus = "UPCOMING" | "LIVE" | "MINTED" | "ARCHIVED";

export type ReminderStatus =
  | "PENDING"
  | "SENT"
  | "SNOOZED"
  | "FAILED"
  | "CANCELLED";

export interface ReminderDTO {
  id: string;
  mintId: string;
  offsetMinutes: number;
  label: string;
  triggerAt: number;
  isSnooze: boolean;
  status: ReminderStatus;
  sentAt: number | null;
  errorMessage: string | null;
  googleEventId?: string | null;
  createdAt: number;
}

export interface NftMintDTO {
  id: string;
  title: string;
  url: string;
  marketplace: MarketplaceType;
  imageUrl: string | null;
  chain: ChainType;
  mintPrice: string | null;
  mintStage: MintStage;
  mintAt: number;
  finalStretchSnooze: boolean;
  notes: string | null;
  status: MintStatus;
  googleEventId: string | null;
  createdAt: number;
  updatedAt: number;
  reminders: ReminderDTO[];
}

export interface SettingsDTO {
  whatsappEnabled: boolean;
  whatsappPhone: string;
  callmebotApiKey: string;
  telegramEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  webSoundEnabled: boolean;
  defaultOffsets: number[];
  defaultFinalStretch: boolean;
  calendarFeedToken: string;
  timezone: string;
  isEphemeralDb: boolean;
  cronProtected: boolean;
  // Google Calendar Direct Auto-Sync
  googleClientId: string;
  googleClientSecretConfigured: boolean;
  googleEnvConfigured: boolean;
  googleConnected: boolean;
  googleEmail: string;
  googleCalendarAutoSync: boolean;
}

export interface NotificationLogDTO {
  id: string;
  mintId: string | null;
  reminderId: string | null;
  channel: string;
  recipient: string;
  message: string;
  status: string;
  responseDetail: string | null;
  createdAt: number;
}

export interface ParsedNftMeta {
  url: string;
  title: string;
  marketplace: MarketplaceType;
  chain: ChainType;
  imageUrl: string | null;
  description: string | null;
  detectedMintAt: number | null;
  detectedNote: string | null;
  fetchWarning: string | null;
}

export interface DispatchSummary {
  checkedAt: number;
  dueCount: number;
  sentCount: number;
  failedCount: number;
  triggeredAlerts: Array<{
    reminderId: string;
    mintId: string;
    mintTitle: string;
    mintUrl: string;
    label: string;
    mintAt: number;
    whatsappStatus: string;
    telegramStatus: string;
  }>;
}

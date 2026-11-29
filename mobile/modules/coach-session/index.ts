import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type Kind = 'run' | 'walk' | 'warm' | 'cool';
export type SessionState = { active: boolean; running: boolean; key: string; elapsed: number };
export type Voice = { name: string; label: string };

type Native = {
  start(key: string, title: string, kinds: Kind[], secs: number[], at: number, voice: string, voiceOn: boolean): void;
  pause(): void;
  resume(): void;
  skip(): void;
  prev(): void;
  stop(): void;
  setVoice(voice: string, voiceOn: boolean): void;
  state(): SessionState;
  takeCompleted(): string[];
  voices(): Promise<Voice[]>;
  test(voice: string): void;
  canPromote(): boolean;
  supportsLiveUpdates(): boolean;
  build(): number;
  openNotificationSettings(): void;
};

/** Le service Android. Absent ailleurs (iPhone pas encore fait). */
export const CoachSession: Native | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<Native>('CoachSession') : null;

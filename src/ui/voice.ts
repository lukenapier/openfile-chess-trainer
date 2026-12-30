import { spoken } from '../core/notes';

/** Reads notes with the device's own voice. Nothing is sent anywhere by the app. */
const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
export const canSpeak = !!synth;

export function speak(note: string): void {
  if (!synth) return;
  synth.cancel();
  const text = spoken(note);
  // Some browsers go quiet partway through a long utterance, so read sentence by sentence.
  for (const part of text.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [])
    if (/[\p{L}\p{N}]/u.test(part)) synth.speak(new SpeechSynthesisUtterance(part.trim()));
}

export const hush = (): void => synth?.cancel();

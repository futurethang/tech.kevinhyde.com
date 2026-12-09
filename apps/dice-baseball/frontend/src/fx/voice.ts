/**
 * The booth: the announcer, voiced with the browser's speech synthesis as a
 * placeholder for recorded calls. Highlights only (GAME-FEEL R5), and only
 * when the sound mode is "all".
 *
 * Speech can't be routed through Web Audio, so instead of mixing it we duck
 * the crowd while it talks.
 */

import { audio } from './audio/engine';
import type { VoiceLine } from './types';

type Style = 'booth' | 'pa';

const PREFERRED = [
  /Google US English/i,
  /Microsoft (Guy|Davis|Andrew|Christopher|Eric)/i,
  /Microsoft David/i,
  /^Alex$/i,
  /^Daniel/i,
  /^Aaron/i,
  /^Tom$/i,
];

let voices: SpeechSynthesisVoice[] = [];

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

function loadVoices(): void {
  const s = synth();
  if (!s) return;
  voices = s.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
}

if (synth()) {
  loadVoices();
  synth()!.addEventListener?.('voiceschanged', loadVoices);
}

function pickVoice(style: Style): SpeechSynthesisVoice | null {
  if (!voices.length) loadVoices();
  if (!voices.length) return null;
  for (const pattern of PREFERRED) {
    const match = voices.find((v) => pattern.test(v.name));
    if (match) {
      // The PA announcer gets a different voice when there is one
      if (style === 'pa') return voices.find((v) => v !== match && v.lang.toLowerCase().startsWith('en-us')) ?? match;
      return match;
    }
  }
  return voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ?? voices[0];
}

/** Say a line now, cutting off whatever was being said */
export function speak(line: VoiceLine | string, style: Style = 'booth'): void {
  const s = synth();
  if (!s || audio.soundMode !== 'all') return;
  const { text, excitement } = typeof line === 'string' ? { text: line, excitement: 0 } : line;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(style);
  if (voice) u.voice = voice;
  if (style === 'pa') {
    u.rate = 0.86;
    u.pitch = 0.9;
  } else {
    u.rate = 1.08 + excitement * 0.1;
    u.pitch = 1 + excitement * 0.08;
  }
  u.volume = 1;
  u.onstart = () => audio.duck(excitement >= 2 ? 0.7 : 0.45);
  u.onend = () => audio.unduck();
  u.onerror = () => audio.unduck();
  s.speak(u);
}

export function hush(): void {
  synth()?.cancel();
  audio.unduck();
}

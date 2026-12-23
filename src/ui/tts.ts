import { announce } from '../app/dialogs';
import { h } from '../app/dom';
import { iconEl } from './icons';

let activeStop: (() => void) | null = null;

export type ReadAloudHandle = {
  button: HTMLButtonElement | null;
  destroy: () => void;
};

function pickKoreanVoice(): SpeechSynthesisVoice | null {
  try {
    const voices = window.speechSynthesis.getVoices();
    return voices.find((voice) => voice.lang.toLowerCase().startsWith('ko')) ?? null;
  } catch {
    return null;
  }
}

export function createReadAloudButton(getText: () => string): ReadAloudHandle {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  if (!supported) {
    return { button: null, destroy: () => undefined };
  }

  let speaking = false;
  const icon = h('span', { class: 'icon' });
  const label = h('span', { text: '읽어주기' });
  const button = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--ghost btn--small read-aloud-btn',
      'aria-pressed': 'false',
      title: '사건 내용과 질문을 소리 내어 읽어요',
      onClick: () => toggle(),
    },
    icon,
    label,
  );

  function paint(active: boolean): void {
    speaking = active;
    button.setAttribute('aria-pressed', String(active));
    icon.innerHTML = iconEl(active ? 'pause' : 'play', 18).innerHTML;
    label.textContent = active ? '읽기 멈춤' : '읽어주기';
  }

  function stop(silent = true): void {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech engine cancellation errors.
    }
    paint(false);
    if (activeStop === stop) activeStop = null;
    if (!silent) announce('읽어주기를 멈췄어요.');
  }

  function toggle(): void {
    if (speaking) {
      stop(false);
      return;
    }
    const text = getText().trim();
    if (!text) return;
    try {
      if (activeStop && activeStop !== stop) activeStop();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ko-KR';
      utterance.rate = 0.95;
      utterance.pitch = 1;
      const voice = pickKoreanVoice();
      if (voice) utterance.voice = voice;
      utterance.onend = () => {
        if (activeStop === stop) {
          paint(false);
          activeStop = null;
        }
      };
      utterance.onerror = () => {
        if (activeStop === stop) {
          stop(true);
          announce('읽어주기를 끝내지 못했어요.');
        }
      };
      activeStop = stop;
      paint(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      paint(false);
      announce('이 브라우저에서는 읽어주기를 사용할 수 없어요.');
    }
  }

  paint(false);

  return {
    button,
    destroy: () => {
      if (speaking || activeStop === stop) stop(true);
    },
  };
}

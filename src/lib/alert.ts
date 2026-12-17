'use client';

// 새 요청·메시지 알림: 소리, 탭 제목 깜빡임, 브라우저(윈도우) 알림

/** 짧은 알림음. 파일 없이 브라우저에서 만듭니다. */
export function chime(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {
    // 소리를 낼 수 없는 환경이면 화면 알림만 보여 줍니다.
  }
}

let flashTimer: ReturnType<typeof setInterval> | undefined;
let baseTitle = '';

/** 다른 창을 보고 있을 때 탭 제목을 깜빡여 알려 줍니다. 이 탭으로 돌아오면 멈춰요. */
export function flashTitle(message: string): void {
  if (typeof document === 'undefined' || !document.hidden) return;
  if (!flashTimer) baseTitle = document.title;
  clearInterval(flashTimer);
  let on = false;
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? `🔔 ${message}` : baseTitle;
  }, 1000);
  const stop = () => {
    if (document.hidden) return;
    clearInterval(flashTimer);
    flashTimer = undefined;
    document.title = baseTitle;
    document.removeEventListener('visibilitychange', stop);
  };
  document.addEventListener('visibilitychange', stop);
}

/**
 * 브라우저(윈도우) 알림을 쓸 수 있는지.
 * 브라우저 규칙상 https 주소(또는 localhost)에서만 쓸 수 있어요. 사내 http 주소에서는 'insecure'.
 */
export function desktopNotifyState(): 'unsupported' | 'insecure' | NotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  return Notification.permission;
}

export async function requestDesktopNotify(): Promise<NotificationPermission | null> {
  if (desktopNotifyState() !== 'default') return null;
  return Notification.requestPermission();
}

/** 브라우저 알림을 띄웁니다. 허용하지 않았거나 이 탭을 보고 있으면 띄우지 않아요. 누르면 이 탭으로 와요. */
export function desktopNotify(title: string, body: string, onClick?: () => void): void {
  if (desktopNotifyState() !== 'granted' || !document.hidden) return;
  try {
    const n = new Notification(title, { body, tag: 'itops' });
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
  } catch {
    // 알림을 만들 수 없는 브라우저면 소리와 제목 깜빡임만 씁니다.
  }
}

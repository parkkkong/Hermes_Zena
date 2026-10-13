/**
 * Windows 시스템 제어 (모니터 끄기, 디스플레이 절전 등) 유틸리티
 */

declare global {
  interface Window {
    electronAPI?: {
      mediaControl?: (action: string) => Promise<{ success: boolean; output?: string; error?: string }>;
      turnOffMonitor?: () => Promise<{ success: boolean; output?: string; error?: string }>;
      onFocusInput?: (callback: () => void) => () => void;
      [key: string]: any;
    };
  }
}

/**
 * 모니터(디스플레이) 화면만 즉시 끄는 함수
 * PC 전체를 절전모드로 보내는 것이 아니라, 화면만 절전 상태로 보냅니다.
 * 마우스 움직임이나 키보드 입력 시 즉시 화면이 다시 켜집니다.
 */
export async function triggerMonitorOff(): Promise<boolean> {
  console.log("[SystemControl] 모니터 끄기 트리거");

  // 1. Electron 환경인 경우 IPC 호출
  if (typeof window !== "undefined" && window.electronAPI?.turnOffMonitor) {
    try {
      const res = await window.electronAPI.turnOffMonitor();
      if (res && res.success) {
        console.log("[SystemControl] Electron IPC 모니터 끄기 성공:", res);
        return true;
      }
    } catch (err) {
      console.warn("[SystemControl] Electron IPC 호출 실패, HTTP API로 폴백:", err);
    }
  }

  // 2. Next.js API 엔드포인트(/api/system/monitor)로 호출
  try {
    const res = await fetch("/api/system/monitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });

    if (res.ok) {
      const data = await res.json();
      console.log("[SystemControl] HTTP API 모니터 끄기 성공:", data);
      return !!data.success;
    }
  } catch (err) {
    console.error("[SystemControl] HTTP API 모니터 끄기 에러:", err);
  }

  return false;
}

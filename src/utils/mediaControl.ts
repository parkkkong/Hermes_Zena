/**
 * Windows 미디어 제어 (재생, 일시정지, 다음 곡, 이전 곡, 볼륨 등) 유틸리티
 */

export type MediaActionType =
  | "play"
  | "pause"
  | "play_pause"
  | "toggle"
  | "next"
  | "prev"
  | "stop"
  | "vol_up"
  | "vol_down"
  | "mute";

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


export async function triggerMediaControl(action: string): Promise<boolean> {
  const normalizedAction = action.replace(/^media_/, "").toLowerCase().trim();
  console.log(`[MediaControl] 미디어 액션 트리거: ${normalizedAction}`);

  // 1. Electron IPC 사용 가능 시 Electron으로 호출
  if (typeof window !== "undefined" && window.electronAPI?.mediaControl) {
    try {
      const res = await window.electronAPI.mediaControl(normalizedAction);
      if (res && res.success) {
        console.log(`[MediaControl] Electron IPC 성공:`, res);
        return true;
      }
    } catch (err) {
      console.warn("[MediaControl] Electron IPC 호출 실패, HTTP API로 폴백:", err);
    }
  }

  // 2. Next.js API 엔드포인트(/api/media/control)로 호출
  try {
    const res = await fetch("/api/media/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: normalizedAction }),
    });

    if (res.ok) {
      const data = await res.json();
      console.log(`[MediaControl] HTTP API 성공:`, data);
      return !!data.success;
    }
  } catch (err) {
    console.error("[MediaControl] HTTP API 호출 에러:", err);
  }

  return false;
}

/**
 * 사용자 발화(명령어)에서 미디어 제어 의도를 정밀하게 추출
 */
export function detectMediaIntent(text: string): string | null {
  if (!text) return null;
  let t = text.trim().toLowerCase();

  // "제나야", "제나", "야", "zena" 등의 호칭 및 문장부호 제거
  t = t.replace(/^(제나야|제나|야|zena)\s*/i, "").replace(/[!?.,~]/g, "").trim();
  if (!t) return null;

  // 1. 다음 곡 / 다음 영상
  if (/(다음\s*(곡|영상|노래|트랙|곡으로)|(노래|음악|영상)\s*(넘겨|스킵|바꿔|다음)|스킵|skip|next)/i.test(t)) {
    return "next";
  }

  // 2. 이전 곡 / 이전 영상
  if (/(이전\s*(곡|영상|노래|트랙|곡으로)|전\s*(노래|곡)|방금\s*나온\s*(노래|곡)|(노래|음악|영상)\s*이전|뒤로\s*(가|돌려)|prev|previous)/i.test(t)) {
    return "prev";
  }

  // 3. 정지 / 일시정지 (음악 멈춰, 노래 꺼, 꺼줘, 스톱 등)
  if (/((음악|노래|영상|미디어|유튜브|소리|재생)\s*(멈춰|정지|꺼|끄|중지|그만|스톱|중단|잠깐)|잠깐\s*(멈춰|정지)|일시\s*정지|^정지$|^멈춰$|^스톱$|^pause$|^stop$|^끄기$|^꺼줘$)/i.test(t)) {
    return "pause";
  }

  // 4. 다시 재생 / 플레이 (다시 틀어, 음악 켜, 계속 재생 등)
  if (/((음악|노래|영상|미디어|유튜브)\s*(틀어|재생|켜|스타트|플레이|시작)|다시\s*(틀어|재생|시작|플레이)|계속\s*(틀어|재생|플레이)|^재생$|^플레이$|^play$|^켜줘$)/i.test(t)) {
    return "play";
  }

  // 5. 볼륨 업
  if (/((볼륨|소리)\s*(올려|키워|업|높여|크게)|볼륨업|vol\s*up)/i.test(t)) {
    return "vol_up";
  }

  // 6. 볼륨 다운
  if (/((볼륨|소리)\s*(내려|줄여|다운|낮춰|작게)|볼륨다운|vol\s*down)/i.test(t)) {
    return "vol_down";
  }

  // 7. 음소거
  if (/(음소거|소리\s*(꺼|끄|소거)|뮤트|mute)/i.test(t)) {
    return "mute";
  }


  return null;
}



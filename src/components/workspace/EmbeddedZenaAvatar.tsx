import React, { useEffect, useRef, useState } from "react";
import { DshAvatarRuntime } from "@/features/dshAvatar/DshAvatarRuntime";
import { VrmDb } from "@/utils/vrmDb";
import { buildUrl } from "@/utils/buildUrl";
import { SpeechStyle } from "@/utils/themeSettings";

// 모듈 레벨 메모리 캐시 URL (탭 간 이동 시 24MB 재로딩 0초 단축)
let cachedVrmUrl: string | null = null;
let cachedVrmIsObjectUrl = false;

function invalidateCachedVrmUrl() {
  if (cachedVrmIsObjectUrl && cachedVrmUrl) {
    try {
      window.URL.revokeObjectURL(cachedVrmUrl);
    } catch (_) {}
  }
  cachedVrmUrl = null;
  cachedVrmIsObjectUrl = false;
}

async function loadCurrentVrm(
  runtime: DshAvatarRuntime,
  forceReload = false,
  isCancelled?: () => boolean
) {
  if (!forceReload && cachedVrmUrl) {
    await runtime.loadVrm(cachedVrmUrl);
    return;
  }

  try {
    const savedVrm = await VrmDb.loadVrm();
    if (isCancelled?.()) return;

    if (savedVrm && savedVrm.size > 0) {
      invalidateCachedVrmUrl();
      const url = window.URL.createObjectURL(savedVrm);
      cachedVrmUrl = url;
      cachedVrmIsObjectUrl = true;
      await runtime.loadVrm(url);
      return;
    }
  } catch (e) {
    console.warn("[DshAvatar] IndexedDB VRM 로드 실패, custom.vrm 시도:", e);
  }

  if (isCancelled?.()) return;
  invalidateCachedVrmUrl();
  const defaultUrl = buildUrl("/custom.vrm");
  cachedVrmUrl = defaultUrl;
  cachedVrmIsObjectUrl = false;
  try {
    await runtime.loadVrm(defaultUrl);
  } catch (e) {
    console.warn("[DshAvatar] custom.vrm 로드 실패:", e);
  }
}

export type AvatarTaskNotice = {
  id: number;
  status: "running" | "done" | "error";
  text: string;
};

interface Props {
  speechStyle?: SpeechStyle;
  isCanvasOpen?: boolean;
  canvasWidth?: number;
  streamingText?: string;
  isStreaming?: boolean;
  isSpeaking?: boolean;
  isVisible?: boolean;
  taskNotice?: AvatarTaskNotice | null;
}

export const EmbeddedZenaAvatar: React.FC<Props> = ({
  speechStyle = "tsundere",
  isCanvasOpen = false,
  canvasWidth = 560,
  streamingText = "",
  isStreaming = false,
  isVisible = true,
  taskNotice = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<DshAvatarRuntime | null>(null);
  const codeNoticeActiveRef = useRef(false);
  const hasExternalNoticeRef = useRef(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // 1. DshAvatarRuntime 1:1 마운트 및 초고속 병렬 로드
  useEffect(() => {
    if (!containerRef.current || runtimeRef.current) return;

    let cancelled = false;
    const runtime = new DshAvatarRuntime(containerRef.current, speechStyle as any);
    runtime.setVisible(isVisible);
    runtimeRef.current = runtime;

    (async () => {
      try {
        await loadCurrentVrm(runtime, false, () => cancelled);
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
      runtime.dispose();
      runtimeRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. 성격 모드 변경 동기화
  useEffect(() => {
    if (runtimeRef.current) {
      runtimeRef.current.setSpeechStyle(speechStyle as any);
    }
  }, [speechStyle]);

  // 3. 일반 채팅 답변은 머리 위 말풍선에 띄우지 않고 스몰톡만 연기 + 코드/HTML 아티팩트 작성 시에만 진행 알림 표시
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;

    if (isStreaming) {
      runtime.delayIdleSpeech(30000);
      if (streamingText && !codeNoticeActiveRef.current) {
        const codeStartMatch = streamingText.match(/```([a-zA-Z0-9_-]*)\n/);
        if (codeStartMatch) {
          const lang = (codeStartMatch[1] || "").trim().toLowerCase();
          const noticeText =
            lang === "html"
              ? "HTML 아티팩트 작성 중…"
              : lang
              ? `${lang.toUpperCase()} 코드 작성 중…`
              : "코드 아티팩트 작성 중…";
          runtime.showTaskNotice(noticeText, "running");
          codeNoticeActiveRef.current = true;
        }
      }
    } else if (codeNoticeActiveRef.current) {
      codeNoticeActiveRef.current = false;
      if (!taskNotice || taskNotice.status === "running") {
        runtime.clearTaskNotice();
      }
    }
  }, [streamingText, isStreaming, taskNotice]);

  // 4. 외부 태스크/아티팩트 알림 말풍선 제어
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;

    if (taskNotice) {
      hasExternalNoticeRef.current = true;
      runtime.showTaskNotice(taskNotice.text, taskNotice.status);
    } else if (hasExternalNoticeRef.current) {
      hasExternalNoticeRef.current = false;
      runtime.clearTaskNotice();
    }
  }, [taskNotice]);

  // 5. 가시성 변경 시 런타임에 동기화 (숨김 시 혼잣말 스케줄러 자동 정지)
  useEffect(() => {
    if (runtimeRef.current) {
      runtimeRef.current.setVisible(isVisible);
    }
  }, [isVisible]);

  // 6. 설정 모달 / 3D 창에서 혼잣말 On/Off 및 빈도 변경 시 실시간 동기화
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "zena_smalltalk_enabled" || e.key === "zena_smalltalk_interval") {
        const enabled = localStorage.getItem("zena_smalltalk_enabled") !== "false";
        const interval =
          localStorage.getItem("zena_smalltalk_interval") === "rare" ? "rare" : "frequent";
        runtimeRef.current?.configureSmalltalk(enabled, interval);
      } else if (e.key === "zena_vrm_updated_at" && runtimeRef.current) {
        invalidateCachedVrmUrl();
        setIsLoaded(false);
        loadCurrentVrm(runtimeRef.current, true).finally(() => setIsLoaded(true));
      }
    };
    window.addEventListener("storage", handleStorage);

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("zena_agent_bus");
      channel.onmessage = (event) => {
        const data = event.data;
        if (data?.type === "SET_SMALLTALK") {
          runtimeRef.current?.configureSmalltalk(data.enabled, data.interval);
        } else if (data?.type === "VRM_UPDATED" && runtimeRef.current) {
          invalidateCachedVrmUrl();
          setIsLoaded(false);
          loadCurrentVrm(runtimeRef.current, true).finally(() => setIsLoaded(true));
        }
      };
    }

    return () => {
      window.removeEventListener("storage", handleStorage);
      channel?.close();
    };
  }, []);

  const rightOffset = isCanvasOpen ? canvasWidth + 4 : 0;

  return (
    /* DshAvatarRuntime 컨테이너 (DOM 언마운트 없이 가시성 토글로 0초 즉시 복구) */
    <div
      style={{
        right: `${rightOffset}px`,
        bottom: "58px",
        transition: "right 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease-out, transform 0.25s ease-out",
        transform: !isVisible ? "scale(0.85) translateY(24px)" : "scale(1) translateY(0)",
        opacity: !isVisible ? 0 : 1,
        pointerEvents: !isVisible ? "none" : "auto",
        visibility: !isVisible ? "hidden" : "visible",
      }}
      className="fixed z-40 select-none"
    >
      <div className="relative w-[320px] h-[320px] pointer-events-auto">
        {!isLoaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-30 transition-opacity duration-300">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-[var(--dsc-pink,#ff8fbd)]/30 border-t-[var(--dsc-pink,#ff8fbd)] animate-spin" />
              <div className="w-2 h-2 rounded-full bg-[var(--dsc-pink,#ff8fbd)] animate-ping" />
            </div>
            <div className="mt-3 px-2.5 py-1 rounded-full bg-black/60 border border-[var(--dsc-pink,#ff8fbd)]/40 text-[11px] font-semibold text-pink-200/90 shadow-lg backdrop-blur-sm">
              제나 불러오는 중...
            </div>
          </div>
        )}

        {/* DshAvatarRuntime 3D 캔버스 컨테이너 */}
        <div
          ref={containerRef}
          style={{ opacity: isLoaded ? 1 : 0, transition: "opacity 0.25s ease-out" }}
          className="w-full h-full relative"
        />

        {/* 바닥 은은한 그림자 */}
        <div className="absolute bottom-1 right-2 w-32 h-3.5 bg-black/35 rounded-full blur-sm pointer-events-none -z-10" />
      </div>
    </div>
  );
};

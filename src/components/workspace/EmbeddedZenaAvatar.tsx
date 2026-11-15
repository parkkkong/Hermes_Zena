import React, { useEffect, useRef, useState } from "react";
import { DshAvatarRuntime } from "@/features/dshAvatar/DshAvatarRuntime";
import { VrmDb } from "@/utils/vrmDb";
import { buildUrl } from "@/utils/buildUrl";
import { SpeechStyle } from "@/utils/themeSettings";
import { cleanDisplayMessage } from "@/utils/textSanitizer";

// 모듈 레벨 메모리 캐시 URL (탭 간 이동 시 24MB 재로딩 0초 단축)
let cachedVrmUrl: string | null = null;

interface Props {
  speechStyle?: SpeechStyle;
  isCanvasOpen?: boolean;
  canvasWidth?: number;
  streamingText?: string;
  isStreaming?: boolean;
  isSpeaking?: boolean;
  isVisible?: boolean;
}

export const EmbeddedZenaAvatar: React.FC<Props> = ({
  speechStyle = "tsundere",
  isCanvasOpen = false,
  canvasWidth = 560,
  streamingText = "",
  isStreaming = false,
  isVisible = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<DshAvatarRuntime | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // 1. DshAvatarRuntime 1:1 마운트 및 초고속 병렬 로드
  useEffect(() => {
    if (!containerRef.current || runtimeRef.current) return;

    const runtime = new DshAvatarRuntime(containerRef.current, speechStyle as any);
    runtimeRef.current = runtime;

    (async () => {
      try {
        // 캐시된 URL이 이미 있으면 즉시 로드
        if (cachedVrmUrl) {
          await runtime.loadVrm(cachedVrmUrl);
          setIsLoaded(true);
          return;
        }

        // IndexedDB 조회가 350ms 내에 안 끝나면 즉시 custom.vrm으로 직행 (15초 프리징 방지)
        const savedVrm = await Promise.race([
          VrmDb.loadVrm(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 350)),
        ]);

        if (savedVrm && savedVrm.size > 0) {
          const url = window.URL.createObjectURL(savedVrm);
          cachedVrmUrl = url;
          await runtime.loadVrm(url);
        } else {
          const defaultUrl = buildUrl("/custom.vrm");
          cachedVrmUrl = defaultUrl;
          await runtime.loadVrm(defaultUrl);
        }
      } catch (e) {
        console.warn("[DshAvatar] Custom VRM 로드 실패, custom.vrm 시도:", e);
        const fallbackUrl = buildUrl("/custom.vrm");
        cachedVrmUrl = fallbackUrl;
        await runtime.loadVrm(fallbackUrl);
      } finally {
        setIsLoaded(true);
      }
    })();

    return () => {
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

  // 3. 스트리밍 텍스트 반응 (DSH 한글 립싱크 & 말풍선 실시간 출력 및 스몰톡 연기)
  useEffect(() => {
    if (isStreaming && runtimeRef.current) {
      runtimeRef.current.delayIdleSpeech(30000);
    }
    if (isStreaming && streamingText && runtimeRef.current) {
      const clean = cleanDisplayMessage(streamingText, true);
      const sentences = clean.split(/(?<=[.?!])\s+/);
      const latest = sentences.slice(-2).join(" ").slice(0, 75);
      if (latest && latest.length > 2) {
        runtimeRef.current.say(latest, 3800);
      }
    }
  }, [streamingText, isStreaming]);

  // 4. 가시성 변경 시 런타임에 동기화 (숨김 시 혼잣말 스케줄러 자동 정지)
  useEffect(() => {
    if (runtimeRef.current) {
      runtimeRef.current.setVisible(isVisible);
    }
  }, [isVisible]);

  const rightOffset = isCanvasOpen ? canvasWidth + 4 : 0;

  return (
    /* DshAvatarRuntime 컨테이너 (상단 TopNavbar의 토글 버튼으로 제어, DOM 언마운트 없이 가시성 토글로 0초 즉시 복구) */
    <div
      style={{
        right: `${rightOffset}px`,
        bottom: "58px",
        transition: "right 0.3s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease-out, transform 0.25s ease-out",
        transform: !isVisible ? "scale(0.85) translateY(24px)" : "scale(1) translateY(0)",
        opacity: !isVisible ? 0 : isLoaded ? 1 : 0,
        pointerEvents: !isVisible ? "none" : "auto",
        visibility: !isVisible ? "hidden" : "visible",
      }}
      className="fixed z-40 select-none"
    >
      <div className="relative w-[320px] h-[320px] pointer-events-auto">
        {/* 로딩 인디케이터 (15초 멍때림 방지: 은은한 핑크 네온 링 & 배지) */}
          {!isLoaded && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-30 transition-opacity duration-300">
              <div className="relative w-12 h-12 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-2 border-[var(--dsc-pink,#ff8fbd)]/30 border-t-[var(--dsc-pink,#ff8fbd)] animate-spin" />
                <div className="w-2 h-2 rounded-full bg-[var(--dsc-pink,#ff8fbd)] animate-ping" />
              </div>
              <div className="mt-3 px-2.5 py-1 rounded-full bg-black/60 border border-[var(--dsc-pink,#ff8fbd)]/40 text-[11px] font-semibold text-pink-200/90 shadow-lg backdrop-blur-sm">
                ✨ 제나 동기화 중...
              </div>
            </div>
          )}

          {/* DshAvatarRuntime 3D 캔버스 컨테이너 */}
          <div ref={containerRef} className="w-full h-full relative" />

        {/* 바닥 은은한 그림자 (우측 밀착된 아바타 발 아래 정확히 정렬) */}
        <div className="absolute bottom-1 right-2 w-32 h-3.5 bg-black/35 rounded-full blur-sm pointer-events-none -z-10" />
      </div>
    </div>
  );
};

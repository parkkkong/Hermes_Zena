import React, { useEffect, useRef, useState } from "react";
import { DshAvatarRuntime } from "@/features/dshAvatar/DshAvatarRuntime";
import { VrmDb } from "@/utils/vrmDb";
import { buildUrl } from "@/utils/buildUrl";
import { SpeechStyle } from "@/utils/themeSettings";
import { cleanDisplayMessage } from "@/utils/textSanitizer";

interface Props {
  speechStyle?: SpeechStyle;
  isCanvasOpen?: boolean;
  canvasWidth?: number;
  streamingText?: string;
  isStreaming?: boolean;
  isSpeaking?: boolean;
}

export const EmbeddedZenaAvatar: React.FC<Props> = ({
  speechStyle = "tsundere",
  isCanvasOpen = false,
  canvasWidth = 560,
  streamingText = "",
  isStreaming = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<DshAvatarRuntime | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);

  // 1. DshAvatarRuntime 1:1 마운트
  useEffect(() => {
    if (!containerRef.current || runtimeRef.current) return;

    const runtime = new DshAvatarRuntime(containerRef.current, speechStyle as any);
    runtimeRef.current = runtime;

    (async () => {
      try {
        const savedVrm = await VrmDb.loadVrm();
        if (savedVrm && savedVrm.size > 0) {
          const url = window.URL.createObjectURL(savedVrm);
          await runtime.loadVrm(url);
        } else {
          await runtime.loadVrm(buildUrl("/custom.vrm"));
        }
      } catch (e) {
        console.warn("[DshAvatar] Custom VRM 로드 실패, custom.vrm 시도:", e);
        await runtime.loadVrm(buildUrl("/custom.vrm"));
      }
    })();

    return () => {
      runtime.dispose();
      runtimeRef.current = null;
    };
  }, []);

  // 2. 성격 모드 변경 동기화
  useEffect(() => {
    if (runtimeRef.current) {
      runtimeRef.current.setSpeechStyle(speechStyle as any);
    }
  }, [speechStyle]);

  // 3. 스트리밍 텍스트 반응 (DSH 한글 립싱크 & 말풍선 실시간 출력)
  useEffect(() => {
    if (isStreaming && streamingText && runtimeRef.current) {
      const clean = cleanDisplayMessage(streamingText, true);
      const sentences = clean.split(/(?<=[.?!])\s+/);
      const latest = sentences.slice(-2).join(" ").slice(0, 75);
      if (latest && latest.length > 2) {
        runtimeRef.current.say(latest, 3800);
      }
    }
  }, [streamingText, isStreaming]);

  const rightOffset = isCanvasOpen ? canvasWidth + 20 : 24;

  if (isMinimized) {
    return (
      <button
        type="button"
        onClick={() => setIsMinimized(false)}
        style={{
          right: `${rightOffset}px`,
          bottom: "84px",
          transition: "right 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
        className="fixed z-40 px-3 py-2 rounded-full border border-[var(--dsc-pink,#ff8fbd)]/60 bg-[var(--dsh-panel-bg,#161622)] text-white text-xs font-bold shadow-[0_0_16px_rgba(255,143,189,0.35)] flex items-center gap-2 hover:scale-105 active:scale-95 backdrop-blur-xl"
        title="제나 3D 아바타 다시 열기"
      >
        <span className="w-2 h-2 rounded-full bg-[var(--dsc-pink,#ff8fbd)] animate-ping" />
        <span>💎 ZENA 아바타 열기</span>
      </button>
    );
  }

  return (
    <div
      style={{
        right: `${rightOffset}px`,
        bottom: "80px",
        transition: "right 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
      }}
      className="fixed z-40 pointer-events-none select-none"
    >
      <div className="relative w-[280px] h-[280px] pointer-events-auto group">
        {/* 우측 상단 최소화 버튼 */}
        <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity z-40 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="w-6 h-6 rounded-full bg-black/60 hover:bg-black/90 text-white/80 hover:text-white flex items-center justify-center text-[10px] border border-white/20 backdrop-blur-md shadow-md"
            title="아바타 최소화"
          >
            ✕
          </button>
        </div>

        {/* DshAvatarRuntime이 마운트될 컨테이너 (#dsc-stage 캔버스 및 #dsc-bubble 말풍선 포함) */}
        <div ref={containerRef} className="w-full h-full relative" />

        {/* 바닥 은은한 그림자 */}
        <div className="absolute bottom-1 left-1/2 -translate-x-1/2 w-28 h-3 bg-black/35 rounded-full blur-sm pointer-events-none -z-10" />
      </div>
    </div>
  );
};

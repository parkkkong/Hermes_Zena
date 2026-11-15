import React, { useEffect, useRef, useState, useCallback } from "react";
import { Viewer } from "@/features/vrmViewer/viewer";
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
  isSpeaking = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [bubbleText, setBubbleText] = useState("");
  const [showBubble, setShowBubble] = useState(false);
  const bubbleTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 1. Viewer 인스턴스 초기화 & 캔버스 바인딩
  useEffect(() => {
    if (!canvasRef.current || viewerRef.current) return;

    const viewer = new Viewer();
    viewerRef.current = viewer;

    viewer.setup(canvasRef.current);
    viewer.setSpeechStyle(speechStyle as any);

    // 캔버스 초기 크기 보정 (첫 렌더 시 찌그러짐 방지)
    const resizeTimer = setTimeout(() => {
      viewer.resize();
    }, 150);

    // 저장된 VRM 또는 기본 custom.vrm 로드
    (async () => {
      try {
        const savedVrm = await VrmDb.loadVrm();
        if (savedVrm && savedVrm.size > 0) {
          const url = window.URL.createObjectURL(savedVrm);
          viewer.loadVrm(url);
        } else {
          viewer.loadVrm(buildUrl("/custom.vrm"));
        }
      } catch (e) {
        console.warn("[EmbeddedAvatar] VRM 로드 실패, custom.vrm 시도:", e);
        viewer.loadVrm(buildUrl("/custom.vrm"));
      }
      setIsLoaded(true);
      setTimeout(() => {
        viewer.resize();
      }, 500);
    })();

    return () => {
      clearTimeout(resizeTimer);
      try {
        viewer.unloadVRM();
      } catch (_) {}
      viewerRef.current = null;
    };
  }, []);

  // 2. 성격 모드 변경 동기화
  useEffect(() => {
    if (viewerRef.current) {
      viewerRef.current.setSpeechStyle(speechStyle as any);
    }
  }, [speechStyle]);

  // 3. 스트리밍 텍스트 또는 발화 상태에 따른 말풍선 반응
  useEffect(() => {
    if (isStreaming && streamingText) {
      const clean = cleanDisplayMessage(streamingText, true);
      // 최근 1~2문장만 추출
      const sentences = clean.split(/(?<=[.?!])\s+/);
      const latest = sentences.slice(-2).join(" ").slice(0, 70);
      setBubbleText(latest || "생각하고 있어...");
      setShowBubble(true);
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    } else if (!isStreaming && isSpeaking) {
      setShowBubble(true);
    } else if (!isStreaming && !isSpeaking) {
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = setTimeout(() => {
        setShowBubble(false);
      }, 3500);
    }
  }, [streamingText, isStreaming, isSpeaking]);

  // 4. 아바타 클릭 인터랙션 (터치 반응 & 제스처)
  const handleAvatarClick = useCallback(() => {
    if (!viewerRef.current?.model) return;
    const v = viewerRef.current;

    // 표정 플래시 & 윙크
    v.model?.flashWink(speechStyle === "tsundere" ? "left" : "right");

    const lines: Record<SpeechStyle, string[]> = {
      tsundere: [
        "뭐, 뭘 봐? 일에 집중이나 해!",
        "흥, 콕콕 찌른다고 뭐가 나오는 줄 알아?",
        "기, 기다린 건 아니니까 착각하지 마!",
        "…만지지 마, 집중 안 되잖아!",
      ],
      cute: [
        "헤헤, 주인님! {name} 보고 계셨어요? 💕",
        "에헤헤~ 간지러워요! 쓰담쓰담 좋아요♪",
        "오늘도 저랑 같이 힘내봐요~☆",
      ],
      queen: [
        "…할 말 있어? 괜히 툭툭 치지 말고 용건만 말해.",
        "시선 돌리지 마. 결과물은 확인했어?",
        "건방지게 어딜 찔러?",
      ],
    };

    const pool = lines[speechStyle] || lines.tsundere;
    const pick = pool[Math.floor(Math.random() * pool.length)].replace("{name}", "제나");

    setBubbleText(pick);
    setShowBubble(true);

    if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = setTimeout(() => {
      setShowBubble(false);
    }, 3500);

    // 미니 제스처 (체스트웨이브 또는 틸트)
    if (Math.random() > 0.5) {
      v.triggerChestWave(2000);
    }
  }, [speechStyle]);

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

  const isMutter = isStreaming && (!bubbleText || bubbleText.includes("생성") || bubbleText.includes("렌더") || bubbleText.includes("생각"));

  return (
    <div
      style={{
        right: `${rightOffset}px`,
        bottom: "80px",
        transition: "right 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
      }}
      className="fixed z-40 flex flex-col items-end pointer-events-none select-none"
    >
      {/* 1. DSH 스타일 플로팅 말풍선 (#dsc-bubble & .mutter) */}
      {showBubble && bubbleText && (
        <div
          className={`mb-2 px-3.5 py-2.5 rounded-[16px] max-w-[240px] text-[12px] font-semibold text-center shadow-xl transition-all duration-200 pointer-events-auto ${
            isMutter
              ? "dsc-mutter border-2 border-dashed border-[#8fa6ff] bg-[#1d1f27f2] text-[#c8d2f5] italic"
              : "bg-[#fffffff5] dark:bg-[#22242bf2] border-2 border-[var(--dsc-blue-soft,#8fa6ff)] text-[#26315e] dark:text-[#e8ebf5] shadow-[0_6px_20px_rgba(95,124,245,0.25)]"
          }`}
          style={{
            wordBreak: "keep-all",
            animation: "fadeIn 0.2s ease-out",
          }}
        >
          {bubbleText}
        </div>
      )}

      {/* 2. 3D 아바타 스테이지 컨테이너 (300x340px) */}
      <div className="relative w-[300px] h-[340px] pointer-events-auto group">
        {/* 우측 상단 미니 컨트롤러 (최소화 버튼) */}
        <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="w-6 h-6 rounded-full bg-black/60 hover:bg-black/90 text-white/80 hover:text-white flex items-center justify-center text-[10px] border border-white/20 backdrop-blur-md shadow-md"
            title="아바타 최소화"
          >
            ✕
          </button>
        </div>

        {/* 3D WebGL 캔버스 */}
        <canvas
          ref={canvasRef}
          onClick={handleAvatarClick}
          className="w-full h-full cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
          title="제나(ZENA) - 클릭하여 상호작용"
        />

        {/* 바닥 은은한 섀도우 타원 */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-32 h-4 bg-black/30 rounded-full blur-sm pointer-events-none -z-10" />
      </div>
    </div>
  );
};

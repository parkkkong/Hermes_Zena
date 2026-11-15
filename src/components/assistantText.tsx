import React, { useEffect, useRef } from "react";
import { cleanDisplayMessage } from "@/utils/textSanitizer";

export const AssistantText = ({ 
  message, 
  textColor, 
  isChatProcessing, 
  isSpeaking,
  textSpeed,
  chatBoxOpacity = 1.0,
  chatFadeTimeout = 5,
  onFadeOut
}: { 
  message: string, 
  textColor: string, 
  isChatProcessing: boolean, 
  isSpeaking?: boolean,
  textSpeed: number,
  chatBoxOpacity?: number,
  chatFadeTimeout?: number,
  onFadeOut?: () => void
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = React.useState(true);

  // 투명화 상태 감지 (챗 생성 중이거나 TTS 음성 재생 중에는 항상 대화창 표시)
  useEffect(() => {
    if (isChatProcessing || isSpeaking) {
      setIsVisible(true);
      return;
    }

    if (!message) return;

    // 대화창 꺼짐 시간이 0이면 대화가 끝나도 꺼지지 않고 상시 유지!
    if (chatFadeTimeout === 0) {
      setIsVisible(true);
      return;
    }

    // '모델 변경', '5090 생성 중' 등 비동기 작업 및 상태 안내문일 때도 대화창이 꺼지지 않고 항상 표시 유지!
    if (
      message.includes("모델 변경") ||
      message.includes("모델 준비") ||
      message.includes("모델 교체") ||
      message.includes("모델 전환") ||
      message.includes("생성 중") ||
      message.includes("렌더팜") ||
      message.includes("생성 완료") ||
      message.includes("렌더링")
    ) {
      setIsVisible(true);
      return;
    }

    // 사용자가 설정한 대화창 꺼짐 시간(초 단위) 후 페이드아웃
    const timeoutDuration = chatFadeTimeout * 1000;
    const timeout = setTimeout(() => {
      setIsVisible(false);
      onFadeOut?.();
    }, timeoutDuration);

    return () => clearTimeout(timeout);
  }, [isChatProcessing, isSpeaking, message, textSpeed, chatFadeTimeout, onFadeOut]);

  // 메시지가 업데이트될 때마다 자동으로 스크롤 제어
  useEffect(() => {
    if (scrollRef.current) {
      if (textSpeed > 0) {
        // 타이핑 효과가 있을 때는 최신 대화를 따라 하단 스크롤
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      } else {
        // 한꺼번에 출력될 때는 첫 문장을 볼 수 있게 상단 고정
        scrollRef.current.scrollTop = 0;
      }
    }
  }, [message, textSpeed]);

  // URL을 하이퍼링크로 변환하는 함수
  const renderMessageWithLinks = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const cleanText = cleanDisplayMessage(text);
    
    return cleanText.split(urlRegex).map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a 
            key={i} 
            href={part} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-blue-500 underline hover:text-blue-400 transition-colors"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  const isMutter = 
    message.includes("생성 중") ||
    message.includes("렌더팜") ||
    message.includes("연산 슬레이브") ||
    message.includes("생각하고") ||
    message.includes("추론 중") ||
    message.includes("준비 중");

  return (
    <div 
      className={`w-full transition-all duration-500 ease-in-out ${!isVisible ? 'opacity-0 hover:opacity-100' : 'opacity-100'}`} 
      style={{ 
        WebkitAppRegion: 'no-drag',
        pointerEvents: 'auto'
      } as React.CSSProperties}
    >
      <div 
        className="mx-auto max-w-4xl w-full px-16 group pb-4 transition-opacity duration-200"
        style={{ opacity: chatBoxOpacity }}
      >
        <div className={`backdrop-blur-xl rounded-[20px] shadow-2xl overflow-hidden transition-all duration-500 ${
          isMutter
            ? "dsc-mutter border-2 border-dashed border-[#8fa6ff] bg-[#1d1f27f2]"
            : "bg-[#FFEDF1]/75 border-2 border-[#FF617F]/40 shadow-[0_8px_32px_rgba(255,92,138,0.2)]"
        } ${!isVisible ? 'scale-95 blur-sm hover:scale-100 hover:blur-none' : 'scale-100 blur-none'}`}>
          {/* DSH 스타일 혼잣말 헤더 */}
          {isMutter && (
            <div className="px-4 py-1.5 bg-[#8fa6ff]/15 border-b border-[#8fa6ff]/20 flex items-center justify-between text-[11px] font-mono text-[#8fa6ff]">
              <span className="flex items-center gap-1.5 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#8fa6ff] animate-ping" />
                <span>⚡ 제나의 추론 혼잣말 (Thinking)</span>
              </span>
              <span className="text-[10px] opacity-70">5090 B-Node</span>
            </div>
          )}

          <div 
            ref={scrollRef}
            className={`px-24 ${isMutter ? 'pt-16 pb-16 h-[130px]' : 'pt-24 pb-20 h-[156px]'} overflow-y-scroll custom-scrollbar`}
            style={{ pointerEvents: 'auto' }}
          >
            <div 
              style={{ color: isMutter ? '#c8d2f5' : textColor, userSelect: 'text' }}
              className={`typography-16 font-bold whitespace-pre-wrap pr-8 text-left ${isMutter ? 'italic tracking-wide leading-relaxed' : ''}`}
            >
              {renderMessageWithLinks(message)}
            </div>
          </div>
        </div>
        {!isVisible && message && (
          <div className="text-center mt-8 text-[#FF617F]/50 typography-12 font-bold animate-pulse group-hover:hidden">
            마우스를 올리면 대화 내용을 다시 볼 수 있어요
          </div>
        )}
      </div>
      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.1);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(var(--secondary), 0.5);
          border-radius: 10px;
        }
        .custom-scrollbar {
          scrollbar-width: thin;
          scrollbar-color: rgba(0, 0, 0, 0.2) transparent;
        }
      `}</style>
    </div>
  );
};

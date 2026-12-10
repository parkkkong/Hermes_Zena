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
  onFadeOut,
  isSmalltalk = false,
}: { 
  message: string, 
  textColor: string, 
  isChatProcessing: boolean, 
  isSpeaking?: boolean,
  textSpeed: number,
  chatBoxOpacity?: number,
  chatFadeTimeout?: number,
  onFadeOut?: () => void,
  isSmalltalk?: boolean,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = React.useState(true);
  const prevMessageRef = useRef<string>("");

  const isMutter = 
    message.includes("생성 중") ||
    message.includes("렌더팜") ||
    message.includes("연산 슬레이브") ||
    message.includes("생각하고") ||
    message.includes("추론 중") ||
    message.includes("준비 중");

  const isHonjatmal = isMutter || isSmalltalk;

  // 투명화 상태 감지 및 대화창 활성화 제어
  useEffect(() => {
    // 1. 메시지가 없으면 비표시
    if (!message) {
      setIsVisible(false);
      prevMessageRef.current = "";
      return;
    }

    // 2. 새 메시지가 들어왔을 때만 즉시 대화창을 활성화 (이미 페이드아웃되었는데 props만 바뀐 경우 재점등 방지)
    if (prevMessageRef.current !== message) {
      setIsVisible(true);
      prevMessageRef.current = message;
    }

    // 3. 챗 생성 중이거나 TTS 음성 재생 중에는 발화가 끝날 때까지 대화창 계속 표시 유지
    if (isChatProcessing || isSpeaking) {
      return;
    }

    // 4. '모델 변경 중', '5090 생성 중' 등 진행 중 상태 안내문일 때만 작업 끝날 때까지 상시 유지
    if (
      message.includes("모델 변경 중") ||
      message.includes("모델 준비 중") ||
      message.includes("모델 교체 중") ||
      message.includes("모델 전환 중") ||
      message.includes("생성 중") ||
      message.includes("렌더팜") ||
      message.includes("렌더링")
    ) {
      return;
    }

    // 5. 대화창 유지 시간 결정:
    //    - 혼잣말(스몰톡 또는 추론 혼잣말)일 경우: 사용자 요청대로 딱 5초(5000ms) 동안만 노출 후 자동 숨김
    //    - 일반 대화일 경우: 사용자가 설정한 chatFadeTimeout (초 단위) 적용 (0이면 상시 유지)
    let timeoutDuration: number;
    if (isHonjatmal) {
      timeoutDuration = 5000; // 혼잣말은 5초 동안 컴팩트하게 활성화
    } else {
      if (chatFadeTimeout === 0) {
        return; // 0초 설정 시 대화 끝나도 상시 유지
      }
      timeoutDuration = chatFadeTimeout * 1000;
    }

    const timeout = setTimeout(() => {
      setIsVisible(false);
      onFadeOut?.();
    }, timeoutDuration);

    return () => clearTimeout(timeout);
  }, [isChatProcessing, isSpeaking, message, textSpeed, chatFadeTimeout, onFadeOut, isHonjatmal]);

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
    const cleanText = cleanDisplayMessage(text).replace(/\*\*([^*]+)\*\*/g, "$1");
    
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
        <div className={`backdrop-blur-xl rounded-[20px] shadow-2xl overflow-hidden transition-all duration-500 border-2 border-[#FF617F]/40 shadow-[0_8px_32px_rgba(255,92,138,0.2)] ${
          isMutter
            ? "bg-[#1d1f27f2]"
            : isSmalltalk
            ? "bg-[#1e1424ee]"
            : "bg-[#FFEDF1]/75"
        } ${!isVisible ? 'scale-95 blur-sm hover:scale-100 hover:blur-none' : 'scale-100 blur-none'}`}>
          <div 
            ref={scrollRef}
            className="px-24 pt-24 pb-20 overflow-y-auto custom-scrollbar"
            // 짧은 답은 기존 높이, 긴 답은 내용만큼 키우되 캐릭터 목 아래(화면 높이의 약 62% 지점)까지만
            style={{ pointerEvents: 'auto', minHeight: 156, maxHeight: 'max(156px, calc(62vh - 130px))' }}
          >
            <div 
              style={{ color: isMutter ? '#c8d2f5' : isSmalltalk ? '#ffe3ee' : textColor, userSelect: 'text' }}
              className={`typography-16 font-bold whitespace-pre-wrap pr-8 text-left ${isHonjatmal ? 'italic tracking-wide leading-relaxed' : ''}`}
            >
              {renderMessageWithLinks(message)}
            </div>
          </div>
        </div>
        {!isVisible && message && !isHonjatmal && (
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

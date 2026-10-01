import React from "react";
import { IconButton } from "./iconButton";
import { TextButton } from "./textButton";
import { Message } from "@/features/messages/messages";
import {
  KoeiroParam,
  PRESET_A,
  PRESET_B,
  PRESET_C,
  PRESET_D,
} from "@/features/constants/koeiroParam";
import { Link } from "./link";

type Props = {
  openAiKey: string;
  systemPrompt: string;
  chatLog: Message[];
  koeiroParam: KoeiroParam;
  koeiromapKey: string;
  chatTextColor: string;
  textSpeed: number;
  onClickClose: () => void;
  onChangeAiKey: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onChangeSystemPrompt: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onChangeChatLog: (index: number, text: string) => void;
  onChangeKoeiroParam: (x: number, y: number) => void;
  onClickOpenVrmFile: () => void;
  onClickResetVrm?: () => void;
  onClickResetChatLog: () => void;
  onClickResetSystemPrompt: () => void;
  onChangeKoeiromapKey: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onChangeChatTextColor: (color: string) => void;
  onChangeTextSpeed: (speed: number) => void;
  avatarZoom: number;
  onChangeAvatarZoom: (zoom: number) => void;
  isControlsLocked: boolean;
  onToggleControlsLocked: () => void;
  onClickResetCamera: () => void;
  voicePitch: number;
  onChangeVoicePitch: (pitch: number) => void;
  voiceRate: number;
  onChangeVoiceRate: (rate: number) => void;
  avatarOpacity: number;
  onChangeAvatarOpacity: (opacity: number) => void;
  chatBoxOpacity: number;
  onChangeChatBoxOpacity: (opacity: number) => void;
  selectedModel: string;
  onChangeSelectedModel: (model: string) => void;
  onSelectVrmModel?: (url: string) => Promise<void>;
  onClickOpenVrmFolder?: () => Promise<void>;
  onClickCompositionMode?: () => void;
};
export const Settings = ({
  openAiKey,
  chatLog,
  systemPrompt,
  koeiroParam,
  koeiromapKey,
  chatTextColor,
  textSpeed,
  onClickClose,
  onChangeSystemPrompt,
  onChangeAiKey,
  onChangeChatLog,
  onChangeKoeiroParam,
  onClickOpenVrmFile,
  onClickResetVrm,
  onClickResetChatLog,
  onClickResetSystemPrompt,
  onChangeKoeiromapKey,
  onChangeChatTextColor,
  onChangeTextSpeed,
  avatarZoom,
  onChangeAvatarZoom,
  isControlsLocked,
  onToggleControlsLocked,
  onClickResetCamera,
  voicePitch,
  onChangeVoicePitch,
  voiceRate,
  onChangeVoiceRate,
  avatarOpacity,
  onChangeAvatarOpacity,
  chatBoxOpacity,
  onChangeChatBoxOpacity,
  selectedModel = "zena",
  onChangeSelectedModel,
  onSelectVrmModel,
  onClickOpenVrmFolder,
  onClickCompositionMode,
}: Props) => {
  const [vrmList, setVrmList] = React.useState<Array<{ name: string; url: string; size: number; thumbnailUrl?: string }>>([]);
  const [isLoadingVrms, setIsLoadingVrms] = React.useState(false);
  const [modelList, setModelList] = React.useState<Array<{ id: string; name: string; root: string; description?: string }>>([]);
  const [isLoadingModels, setIsLoadingModels] = React.useState(false);
  const [hoveredVrm, setHoveredVrm] = React.useState<{ name: string; url: string; size: number; thumbnailUrl?: string } | null>(null);
  const [hoverPos, setHoverPos] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleMouseEnterVrm = (e: React.MouseEvent, model: { name: string; url: string; size: number; thumbnailUrl?: string }) => {
    setHoveredVrm(model);
    setHoverPos({ x: e.clientX, y: e.clientY });
  };

  const handleMouseMoveVrm = (e: React.MouseEvent) => {
    setHoverPos({ x: e.clientX, y: e.clientY });
  };

  const handleMouseLeaveVrm = () => {
    setHoveredVrm(null);
  };

  const fetchModelList = React.useCallback(async () => {
    setIsLoadingModels(true);
    try {
      const res = await fetch("/api/models");
      if (res.ok) {
        const data = await res.json();
        const list = data.models || [];
        setModelList(list);
        if (list.length > 0 && !list.some((m: any) => m.id === selectedModel)) {
          const match = list.find((m: any) => m.id === "qwen" || m.id.includes("qwen")) || list[0];
          onChangeSelectedModel(match.id);
        }
      }
    } catch (e) {
      console.error("모델 목록 로드 실패:", e);
    } finally {
      setIsLoadingModels(false);
    }
  }, []);

  const fetchVrmList = React.useCallback(async () => {
    setIsLoadingVrms(true);
    try {
      const res = await fetch("/api/vrms");
      if (res.ok) {
        const data = await res.json();
        setVrmList(data.models || []);
      }
    } catch (e) {
      console.error("VRM 목록 로드 실패:", e);
    } finally {
      setIsLoadingVrms(false);
    }
  }, []);

  React.useEffect(() => {
    fetchVrmList();
    fetchModelList();
  }, [fetchVrmList, fetchModelList]);

  return (
    <div className="absolute z-40 w-full h-full bg-white/80 backdrop-blur " style={{ WebkitAppRegion: 'no-drag' }}>
      {/* 마우스 호버 시 화면 어디서든 잘림 없이 선명하게 뜨는 2D 고화질 미리보기 팝오버 */}
      {hoveredVrm && (
        <div 
          className={`fixed pointer-events-none z-[100] transform -translate-x-1/2 ${
            hoverPos.y < 240 ? "translate-y-4" : "-translate-y-[calc(100%+16px)]"
          } bg-[#1E1E24]/95 backdrop-blur-md p-12 rounded-16 shadow-2xl border border-white/20 flex flex-col items-center min-w-[170px] select-none`}
          style={{ 
            left: typeof window !== "undefined" ? Math.max(100, Math.min(window.innerWidth - 100, hoverPos.x)) : hoverPos.x, 
            top: hoverPos.y 
          }}
        >
          <div className="w-[150px] h-[150px] rounded-12 overflow-hidden bg-black/50 flex items-center justify-center border border-white/10 shadow-inner">
            <img
              src={hoveredVrm.thumbnailUrl || `/api/vrms/thumbnail?name=${encodeURIComponent(hoveredVrm.name)}`}
              alt="VRM Thumbnail"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="mt-8 text-white/80 typography-12 font-medium text-center">
            {(hoveredVrm.size / (1024 * 1024)).toFixed(1)} MB
          </div>
          {/* 말풍선 꼬리 */}
          {hoverPos.y >= 240 ? (
            <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-[1px] border-solid border-t-[#1E1E24]/95 border-t-8 border-x-transparent border-x-8 border-b-0 w-0 h-0" />
          ) : (
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 -mb-[1px] border-solid border-b-[#1E1E24]/95 border-b-8 border-x-transparent border-x-8 border-t-0 w-0 h-0" />
          )}
        </div>
      )}

      <div className="absolute m-24">
        <IconButton
          iconName="24/Close"
          isProcessing={false}
          onClick={onClickClose}
        ></IconButton>
      </div>
      <div className="max-h-full overflow-auto">
        <div className="text-text1 max-w-3xl mx-auto px-24 py-64 ">
          <div className="my-24 typography-32 font-bold">설정</div>

          {/* 모델 변경 */}
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              모델 변경
            </div>
            <select
              value={selectedModel}
              onChange={(e) => {
                onChangeSelectedModel(e.target.value);
                onClickClose();
              }}
              className="w-full px-16 py-10 bg-surface1 hover:bg-surface1-hover border border-primary/30 rounded-8 font-bold typography-16 text-text1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {modelList.length > 0 ? (
                modelList.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))
              ) : (
                <option value={selectedModel}>로딩 중...</option>
              )}
            </select>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              대화창 글자 색상
            </div>
            <div className="flex items-center gap-16">
              <input
                type="color"
                value={chatTextColor}
                onChange={(e) => onChangeChatTextColor(e.target.value)}
                className="w-48 h-48 cursor-pointer rounded-8 border-none bg-transparent"
              />
              <span className="typography-16 font-bold">{chatTextColor}</span>
              <TextButton onClick={() => onChangeChatTextColor("#000000")}>
                초기화
              </TextButton>
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              텍스트 출력 속도
            </div>
            <div className="flex flex-col gap-8">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  {textSpeed === 0 ? "최대 속도 (스트리밍)" : `${textSpeed}ms`}
                </span>
                <TextButton onClick={() => onChangeTextSpeed(80)}>
                  초기화
                </TextButton>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={1}
                value={textSpeed}
                className="input-range"
                onChange={(e) => onChangeTextSpeed(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                0으로 설정하면 타이핑 효과 없이 즉시 출력됩니다.
              </div>
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              대화창 투명도
            </div>
            <div className="flex flex-col gap-8">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  불투명도: {Math.round(chatBoxOpacity * 100)}%
                </span>
                <TextButton onClick={() => onChangeChatBoxOpacity(1.0)}>
                  100%로 초기화
                </TextButton>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={chatBoxOpacity}
                className="input-range"
                onChange={(e) => onChangeChatBoxOpacity(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                대화창(자막 말풍선)의 투명도를 10% ~ 100%까지 조절할 수 있습니다.
              </div>
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              캐릭터 모델 보관함
            </div>

            {/* 보관함 VRM 목록 카드 그리드 */}
            <div className="mt-16 flex flex-col gap-8">
              <div className="typography-14 font-bold text-text1">
                보관된 모델 목록 ({vrmList.length}개):
              </div>
              {isLoadingVrms ? (
                <div className="typography-14 text-text2 py-8">목록을 불러오는 중...</div>
              ) : vrmList.length === 0 ? (
                <div className="typography-14 text-text2 py-8">보관 폴더에 .vrm 파일이 없습니다. &apos;VRM 보관 폴더 열기&apos;를 눌러 파일을 넣어보세요.</div>
              ) : (
                <div className="flex flex-wrap gap-12">
                  {vrmList.map((model) => (
                    <div 
                      key={model.name} 
                      className="p-8 bg-surface1 hover:bg-surface1-hover rounded-12 border border-black/5 flex items-center gap-[56px] transition-all hover:shadow-sm"
                    >
                      <div 
                        className="cursor-pointer select-none"
                        onMouseEnter={(e) => handleMouseEnterVrm(e, model)}
                        onMouseMove={handleMouseMoveVrm}
                        onMouseLeave={handleMouseLeaveVrm}
                      >
                        {/* 2D 미니 썸네일 */}
                        <div className="w-[52px] h-[52px] min-w-[52px] rounded-10 overflow-hidden bg-black/10 border border-black/10 flex items-center justify-center shrink-0 shadow-inner">
                          <img
                            src={model.thumbnailUrl || `/api/vrms/thumbnail?name=${encodeURIComponent(model.name)}`}
                            alt="VRM Thumbnail"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = "none";
                            }}
                          />
                        </div>
                      </div>

                      {onSelectVrmModel && (
                        <TextButton 
                          onClick={() => onSelectVrmModel(model.url)}
                          className="shrink-0 bg-[#FF617F] text-white hover:bg-[#FF4A6E] h-[52px] py-0 px-20 rounded-10 font-bold typography-15 flex items-center justify-center"
                        >
                          교체
                        </TextButton>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">
              아바타 크기 및 위치 조작
            </div>
            
            {/* 크기(줌) 조절 슬라이더 */}
            <div className="flex flex-col gap-8 my-16">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  크기: {Math.round(avatarZoom * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.5}
                step={0.05}
                value={avatarZoom}
                className="input-range"
                onChange={(e) => onChangeAvatarZoom(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                슬라이더로 아바타의 크기를 50% ~ 250%까지 조절할 수 있습니다.
              </div>
            </div>

            {/* 캐릭터 투명도 조절 슬라이더 */}
            <div className="flex flex-col gap-8 my-16">
              <div className="flex justify-between items-center">
                <span className="typography-16">
                  캐릭터 불투명도: {Math.round(avatarOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={avatarOpacity}
                className="input-range"
                onChange={(e) => onChangeAvatarOpacity(Number(e.target.value))}
              />
              <div className="typography-14 text-text2">
                3D 캐릭터의 투명도를 10% ~ 100%까지 조절할 수 있습니다.
              </div>
            </div>

            {/* 구도 설정하기 버튼 */}
            <div className="my-16">
              <button
                onClick={() => {
                  onClickCompositionMode?.();
                }}
                className="w-full py-12 px-20 bg-gradient-to-r from-[#FF617F] to-[#FF8C61] text-white font-bold typography-16 rounded-12 hover:opacity-90 active:scale-95 transition-all duration-150 shadow-md flex items-center justify-center gap-8"
              >
                🎮 구도 설정하기 (메인 화면에서 직접 조작)
              </button>
              <div className="mt-8 typography-13 text-text2">
                클릭하면 설정창이 닫히고 메인 화면에서 아바타를 직접 마우스로 조작할 수 있습니다.
              </div>
            </div>

            {/* 구도 재설정 버튼 */}
            <div className="my-8">
              {onClickResetCamera && (
                <TextButton onClick={onClickResetCamera}>
                  🔄 구도 재설정
                </TextButton>
              )}
            </div>
          </div>
          <div className="my-40">
            <div className="my-8">
              <div className="my-16 typography-20 font-bold">
                캐릭터 설정 (시스템 프롬프트)
              </div>
              <TextButton onClick={onClickResetSystemPrompt}>
                캐릭터 설정 초기화
              </TextButton>
            </div>

            <textarea
              value={systemPrompt}
              onChange={onChangeSystemPrompt}
              className="px-16 py-8  bg-surface1 hover:bg-surface1-hover h-168 rounded-8 w-full"
            ></textarea>
          </div>
          <div className="my-40">
            <div className="my-16 typography-20 font-bold">목소리 설정 (Edge-TTS)</div>
            <div className="typography-14 text-text2 mb-16">
              Microsoft 고품질 신경망 한국어 음성(SunHi)을 사용합니다. 목소리 톤(피치)과 말하기 속도를 취향에 맞게 조절하세요.
            </div>

            {/* 빠른 프리셋 버튼 */}
            <div className="mt-16 font-bold typography-14">톤 프리셋</div>
            <div className="my-8 grid grid-cols-3 gap-[8px]">
              <TextButton
                onClick={() => {
                  onChangeVoicePitch(0);
                  onChangeVoiceRate(0);
                }}
              >
                기본 표준톤 (0% / 0%)
              </TextButton>
              <TextButton
                onClick={() => {
                  onChangeVoicePitch(10);
                  onChangeVoiceRate(5);
                }}
              >
                밝고 귀여운톤 (+10% / +5%)
              </TextButton>
              <TextButton
                onClick={() => {
                  onChangeVoicePitch(-10);
                  onChangeVoiceRate(-5);
                }}
              >
                차분하고 성숙한톤 (-10% / -5%)
              </TextButton>
            </div>

            {/* 톤 (Pitch) 슬라이더 */}
            <div className="my-24">
              <div className="flex justify-between font-bold typography-14 mb-8">
                <span>목소리 톤 (Pitch - 높낮이)</span>
                <span className="text-[#FF617F] font-mono">
                  {voicePitch > 0 ? `+${voicePitch}%` : `${voicePitch}%`}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={2}
                value={voicePitch}
                className="mt-8 mb-8 input-range w-full"
                onChange={(e) => onChangeVoicePitch(Number(e.target.value))}
              />
              <div className="flex justify-between text-xs text-text2">
                <span>낮은 목소리 (-50%)</span>
                <span>기본 (0%)</span>
                <span>높은 목소리 (+50%)</span>
              </div>
            </div>

            {/* 속도 (Rate) 슬라이더 */}
            <div className="my-24">
              <div className="flex justify-between font-bold typography-14 mb-8">
                <span>말하기 속도 (Rate - 빠르기)</span>
                <span className="text-[#FF617F] font-mono">
                  {voiceRate > 0 ? `+${voiceRate}%` : `${voiceRate}%`}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                step={2}
                value={voiceRate}
                className="mt-8 mb-8 input-range w-full"
                onChange={(e) => onChangeVoiceRate(Number(e.target.value))}
              />
              <div className="flex justify-between text-xs text-text2">
                <span>느리게 (-50%)</span>
                <span>보통 (0%)</span>
                <span>빠르게 (+50%)</span>
              </div>
            </div>
          </div>
          {chatLog.length > 0 && (
            <div className="my-40">
              <div className="my-8 grid-cols-2">
                <div className="my-16 typography-20 font-bold">대화 기록</div>
                <TextButton onClick={onClickResetChatLog}>
                  대화 기록 초기화
                </TextButton>
              </div>
              <div className="my-8">
                {chatLog.map((value, index) => {
                  return (
                    <div
                      key={index}
                      className="my-8 grid grid-flow-col  grid-cols-[min-content_1fr] gap-x-fixed"
                    >
                      <div className="w-[64px] py-8">
                        {value.role === "assistant" ? "Character" : "You"}
                      </div>
                      <input
                        key={index}
                        className="bg-surface1 hover:bg-surface1-hover rounded-8 w-full px-16 py-8"
                        type="text"
                        value={value.content}
                        onChange={(event) => {
                          onChangeChatLog(index, event.target.value);
                        }}
                      ></input>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

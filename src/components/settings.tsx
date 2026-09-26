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
  onSelectVrmModel?: (url: string) => Promise<void>;
  onClickOpenVrmFolder?: () => Promise<void>;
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
  onSelectVrmModel,
  onClickOpenVrmFolder,
}: Props) => {
  const [vrmList, setVrmList] = React.useState<Array<{ name: string; url: string; size: number }>>([]);
  const [isLoadingVrms, setIsLoadingVrms] = React.useState(false);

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
  }, [fetchVrmList]);

  return (
    <div className="absolute z-40 w-full h-full bg-white/80 backdrop-blur " style={{ WebkitAppRegion: 'no-drag' }}>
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
          <div className="my-24">
            <div className="my-16 typography-20 font-bold">OpenAI API 키</div>
            <input
              className="text-ellipsis px-16 py-8 w-col-span-2 bg-surface1 hover:bg-surface1-hover rounded-8"
              type="text"
              placeholder="sk-..."
              value={openAiKey}
              onChange={onChangeAiKey}
            />
            <div>
              API 키는{" "}
              <Link
                url="https://platform.openai.com/account/api-keys"
                label="OpenAI 사이트"
              />
              에서 발급받을 수 있습니다.
            </div>
            <div className="my-16">
              ChatGPT API는 브라우저에서 직접 호출합니다. API 키나 대화 내용은 서버에 저장되지 않습니다.
              <br />
              ※ Hermes Zena 서버(http://localhost:8643/p/zena/v1)에 연결됩니다. (기본 키: <b>zena-local-api-key-2026</b>)
            </div>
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
            <div className="flex justify-between items-center my-16">
              <div className="typography-20 font-bold">
                캐릭터 모델 보관함
              </div>
              <TextButton onClick={fetchVrmList}>
                목록 새로고침 🔄
              </TextButton>
            </div>

            <div className="my-8 flex gap-8 flex-wrap">
              {onClickOpenVrmFolder && (
                <TextButton 
                  onClick={onClickOpenVrmFolder} 
                  className="bg-emerald-600 text-white hover:bg-emerald-500 font-bold"
                >
                  📂 VRM 보관 폴더 열기 (Explorer)
                </TextButton>
              )}
              <TextButton onClick={onClickOpenVrmFile}>
                📁 외부 VRM 파일 직접 열기
              </TextButton>
              {onClickResetVrm && (
                <TextButton onClick={onClickResetVrm}>
                  기본 모델로 복구
                </TextButton>
              )}
            </div>
            <div className="typography-14 text-text2 my-8">
              💡 <b>&apos;VRM 보관 폴더 열기&apos;</b>를 누르면 윈도우 파일 탐색기(public/models)가 열립니다. 원하는 .vrm 파일들을 거기로 복사하고 &apos;새로고침&apos;을 누르면 아래 목록에 바로 나타납니다.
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                  {vrmList.map((model) => (
                    <div 
                      key={model.name} 
                      className="p-12 bg-surface1 hover:bg-surface1-hover rounded-8 border border-black/5 flex justify-between items-center gap-8 transition-colors"
                    >
                      <div className="overflow-hidden">
                        <div className="typography-14 font-bold truncate" title={model.name}>
                          {model.name}
                        </div>
                        <div className="typography-12 text-text2">
                          {(model.size / (1024 * 1024)).toFixed(1)} MB
                        </div>
                      </div>
                      {onSelectVrmModel && (
                        <TextButton 
                          onClick={() => onSelectVrmModel(model.url)}
                          className="shrink-0 bg-[#FF617F] text-white hover:bg-[#FF4A6E]"
                        >
                          갈아끼우기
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
                <TextButton onClick={() => onChangeAvatarZoom(1.0)}>
                  100%로 초기화
                </TextButton>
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
                <TextButton onClick={() => onChangeAvatarOpacity(1.0)}>
                  100%로 초기화
                </TextButton>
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

            {/* 조작 잠금 / 해제 토글 버튼 */}
            <div className="my-16 flex flex-col gap-8">
              <div className="flex items-center gap-12">
                <TextButton 
                  onClick={onToggleControlsLocked}
                  className={!isControlsLocked ? "bg-[#FF617F] text-white" : ""}
                >
                  {isControlsLocked ? "🔓 마우스 직접 조작 풀기" : "🔒 위치/크기 고정하기 (창 이동 모드)"}
                </TextButton>
                {onClickResetCamera && (
                  <TextButton onClick={onClickResetCamera}>
                    기본 구도로 리셋
                  </TextButton>
                )}
              </div>
              <div className="typography-14 text-text2">
                {!isControlsLocked 
                  ? "💡 현재 조작 가능 상태입니다: 마우스 휠(확대/축소), 좌클릭 드래그(회전), 우클릭 드래그(이동). 원하는 구도를 맞춘 후 '위치/크기 고정하기'를 누르세요."
                  : "현재 고정 상태입니다: 캐릭터 크기/각도가 고정되어 있으며 창 전체를 마우스로 잡고 이동할 수 있습니다."}
              </div>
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

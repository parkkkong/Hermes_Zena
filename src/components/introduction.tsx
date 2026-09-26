import { useState, useCallback } from "react";
import { Link } from "./link";

type Props = {
  openAiKey: string;
  koeiroMapKey: string;
  onChangeAiKey: (openAiKey: string) => void;
  onChangeKoeiromapKey: (koeiromapKey: string) => void;
};
export const Introduction = ({
  openAiKey,
  koeiroMapKey,
  onChangeAiKey,
  onChangeKoeiromapKey,
}: Props) => {
  const [opened, setOpened] = useState(true);

  const handleAiKeyChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onChangeAiKey(event.target.value);
    },
    [onChangeAiKey]
  );

  const handleKoeiromapKeyChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onChangeKoeiromapKey(event.target.value);
    },
    [onChangeKoeiromapKey]
  );

  return opened ? (
    <div className="absolute z-40 w-full h-full px-24 py-40  bg-black/30 font-M_PLUS_2">
      <div className="mx-auto my-auto max-w-3xl max-h-full p-24 overflow-auto bg-white rounded-16">
        <div className="my-24">
          <div className="my-8 font-bold typography-20 text-secondary ">
            이 애플리케이션에 대하여
          </div>
          <div>
            웹 브라우저만으로 3D 캐릭터와의 대화를 마이크, 텍스트 입력, 음성 합성을 통해 즐길 수 있습니다. 캐릭터(VRM) 변경, 성격 설정, 음성 조절도 가능합니다.
          </div>
        </div>
        <div className="my-24">
          <div className="my-8 font-bold typography-20 text-secondary">
            기술 소개
          </div>
          <div>
            3D 모델 표시 및 조작에는
            <Link
              url={"https://github.com/pixiv/three-vrm"}
              label={"@pixiv/three-vrm"}
            />
            , 대화 생성에는
            <Link
              url={
                "https://openai.com/blog/introducing-chatgpt-and-whisper-apis"
              }
              label={"ChatGPT API"}
            />
            , 음성 합성에는
            <Link url={"https://koemotion.rinna.co.jp/"} label={"Koemotion"} />
            의
            <Link
              url={
                "https://developers.rinna.co.jp/product/#product=koeiromap-free"
              }
              label={"Koeiromap API"}
            />
            를 사용하고 있습니다. 자세한 내용은
            <Link
              url={"https://inside.pixiv.blog/2023/04/28/160000"}
              label={"기술 해설 기사(일본어)"}
            />
            를 참조하세요.
          </div>
          <div className="my-16">
            이 데모는 GitHub에서 소스 코드를 공개하고 있습니다. 자유롭게 수정하여 사용해 보세요!
            <br />
            저장소:
            <Link
              url={"https://github.com/pixiv/ChatVRM"}
              label={"https://github.com/pixiv/ChatVRM"}
            />
          </div>
        </div>

        <div className="my-24">
          <div className="my-8 font-bold typography-20 text-secondary">
            이용 시 주의사항
          </div>
          <div>
            차별적이거나 폭력적인 발언, 특정 인물을 비방하는 발언을 의도적으로 유도하지 마십시오. 또한 VRM 모델을 교체할 때는 모델의 이용 약관을 준수해 주십시오.
          </div>
        </div>

        <div className="my-24">
          <div className="my-8 font-bold typography-20 text-secondary">
            Koeiromap API 키
          </div>
          <input
            type="text"
            placeholder="XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
            value={koeiroMapKey}
            onChange={handleKoeiromapKeyChange}
            className="my-4 px-16 py-8 w-full h-40 bg-surface3 hover:bg-surface3-hover rounded-4 text-ellipsis"
          ></input>
          <div>
            API 키는 rinna Developers에서 발급받으세요.
            <Link
              url="https://developers.rinna.co.jp/product/#product=koeiromap-free"
              label="자세히 보기"
            />
          </div>
        </div>
        <div className="my-24">
          <div className="my-8 font-bold typography-20 text-secondary">
            OpenAI API 키
          </div>
          <input
            type="text"
            placeholder="sk-..."
            value={openAiKey}
            onChange={handleAiKeyChange}
            className="my-4 px-16 py-8 w-full h-40 bg-surface3 hover:bg-surface3-hover rounded-4 text-ellipsis"
          ></input>
          <div>
            API 키는
            <Link
              url="https://platform.openai.com/account/api-keys"
              label="OpenAI 사이트"
            />
            에서 발급받을 수 있습니다. 발급받은 키를 위 폼에 입력하세요.
          </div>
          <div className="my-16">
            ChatGPT API는 브라우저에서 직접 호출합니다. API 키나 대화 내용은 서버에 저장되지 않습니다.
            <br />
            ※ <b>lm-studio</b> 를 입력하면 로컬 LM Studio(http://localhost:1234/v1)에 연결됩니다.
          </div>
        </div>
        <div className="my-24">
          <button
            onClick={() => {
              setOpened(false);
            }}
            className="font-bold bg-secondary hover:bg-secondary-hover active:bg-secondary-press disabled:bg-secondary-disabled text-white px-24 py-8 rounded-oval"
          >
            API 키를 입력하고 시작하기
          </button>
        </div>
      </div>
    </div>
  ) : null;
};

/**
 * 텍스트 정제 유틸리티 (대화창 표시 및 TTS 음성 합성용)
 * 
 * - LLM의 행동 지문, 표정 묘사, 의태어(*미소*, (웃음), [happy] 등) 필터링
 * - 스트리밍 중 미완성 태그 유예 및 실시간 정제
 * - TTS 음성 합성 시 순수 대사만 추출 (코드블록, 마크다운 기호, 이모지, URL 등 배제)
 */

/**
 * 대화창(말풍선, 채팅 로그, 타임라인)에 표시할 텍스트 정제
 * @param text 원본 메시지
 * @param isStreaming 스트리밍 중인지 여부 (끝부분의 미완성 태그/지문 유예 여부)
 */
export function cleanDisplayMessage(text: string, isStreaming = false): string {
  if (!text) return "";

  let display = text;

  // 1. 코드 블록 및 인라인 코드 임시 보존 (괄호, 별표 파싱에서 보호)
  const codeBlocks: string[] = [];
  display = display.replace(/```[\s\S]*?```/g, (match) => {
    codeBlocks.push(match);
    return `__CODE_BLOCK_${codeBlocks.length - 1}__`;
  });

  const inlineCodes: string[] = [];
  display = display.replace(/`[^`]+`/g, (match) => {
    inlineCodes.push(match);
    return `__INLINE_CODE_${inlineCodes.length - 1}__`;
  });

  // 2. 마크다운 링크 임시 보존 [text](url)
  const links: { title: string; url: string }[] = [];
  display = display.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g,
    (_, title, url) => {
      links.push({ title, url });
      return `__MD_LINK_${links.length - 1}__`;
    }
  );

  // 3. 완성된 대괄호 태그 제거 ([neutral], [happy], [action:...], [웃음], [미소] 등)
  display = display.replace(/\[[^\]]*\]/g, "");

  // 4. 별표 지문/의태어/행동묘사 제거 (*미소*, *한숨을 쉬며*, *피식* 등)
  display = display.replace(/\*[^*]+\*/g, "");

  // 5. 괄호 지문/의태어/행동묘사 제거 ((웃음), (미소), （웃음）, 【...】 등)
  display = display.replace(/\([^\)]*\)/g, "");
  display = display.replace(/（[^）]*）/g, "");
  display = display.replace(/【[^】]*】/g, "");

  // 6. 스트리밍 중일 때 끝부분의 미완성 태그/지문 잘라내기
  if (isStreaming) {
    display = display.replace(/\[[^\]]*$/g, "");
    display = display.replace(/\*[^*]*$/g, "");
    display = display.replace(/\([^\)]*$/g, "");
    display = display.replace(/（[^）]*$/g, "");
  }

  // 7. 보존된 블록 복원
  display = display.replace(
    /__MD_LINK_(\d+)__/g,
    (_, idx) => `[${links[Number(idx)].title}](${links[Number(idx)].url})`
  );
  display = display.replace(
    /__INLINE_CODE_(\d+)__/g,
    (_, idx) => inlineCodes[Number(idx)]
  );
  display = display.replace(
    /__CODE_BLOCK_(\d+)__/g,
    (_, idx) => codeBlocks[Number(idx)]
  );

  return isStreaming ? display.trimStart() : display.replace(/\s+/g, " ").trim();
}

/**
 * 3D 아바타 Edge TTS 음성 합성용 순수 발화 대사 추출
 * - 대화창에 나오는 순수 대사만 읽도록 모든 지문, 의태어, 코드, 마크다운 기호, URL, 이모지 제거
 */
export function cleanTtsSpeech(text: string): string {
  if (!text) return "";

  let tts = text;

  // 1. 코드 블록 및 인라인 코드 완전 배제
  tts = tts.replace(/```[\s\S]*?```/g, "");
  tts = tts.replace(/`[^`]*`/g, "");

  // 2. 마크다운 링크 -> 링크 텍스트(제목)만 남김
  tts = tts.replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1");

  // 3. URL 제거
  tts = tts.replace(/https?:\/\/\S+/g, "");

  // 4. 모든 태그 및 지문 제거 ([...], *...*, (...), （...）, 【...】)
  tts = tts.replace(/\[[^\]]*\]/g, "");
  tts = tts.replace(/\*[^*]+\*/g, "");
  tts = tts.replace(/\([^\)]*\)/g, "");
  tts = tts.replace(/（[^）]*）/g, "");
  tts = tts.replace(/【[^】]*】/g, "");

  // 5. 마크다운 서식 기호 제거 (#, *, _, ~, >, |, \)
  tts = tts.replace(/[#*_~>|\\]/g, "");

  // 6. 이모지(유니코드 이모지들) 제거 (TTS가 이모지 이름을 소리내어 읽는 문제 방지)
  tts = tts.replace(
    /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu,
    ""
  );

  // 7. 다중 공백 및 불필요한 구두점 정리
  tts = tts.replace(/\s+/g, " ").trim();

  return tts;
}

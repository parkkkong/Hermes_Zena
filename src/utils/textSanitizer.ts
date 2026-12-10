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

  // 2.5. 원시 HTML 태그 껍데기 제거 (<span style="..."> 등)
  display = display.replace(/<[^>]+>/g, "");

  // 3. 완성된 대괄호 태그 제거 ([neutral], [happy], [action:...], [웃음], [미소] 등)
  display = display.replace(/\[[^\]]*\]/g, "");

  // 4. 별표 지문/의태어/행동묘사 제거 (*미소*, *한숨을 쉬며*, *피식* 등)
  // (**굵은 글씨**는 지문이 아니므로 남긴다)
  display = display.replace(/(?<!\*)\*(?!\*)[^*\n]+\*(?!\*)/g, "");

  // 5. 괄호 지문/의태어/행동묘사 제거 ((웃음), (미소), （웃음）, 【...】 등)
  display = display.replace(/\([^\)]*\)/g, "");
  display = display.replace(/（[^）]*）/g, "");
  display = display.replace(/【[^】]*】/g, "");

  // 5.5. 시스템 구분용 파이프(|) 및 불필요한 시스템 헤더 잔여물 정리
  display = display.replace(/[|｜]/g, " ");
  display = display.replace(/\bUTC\b/gi, "");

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

  const normalized = display
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n");

  return isStreaming ? normalized.trimStart() : normalized.trim();
}

/**
 * 3D 아바타 음성 합성(TTS)용 순수 발화 대사 추출 및 한국어 발음 교정
 * - 화살표·이모티콘·기호, 자음/모음 의성어(ㅋㅋㅋ, ㅎㅎㅎ, ㅠㅠ 등), 지문, 코드블록 배제
 * - 줄바꿈·화살표는 쉼으로 바꾸고, 말끝의 ! ? 는 억양을 위해 남긴다
 * - ZENA 등 영문 고유명사를 자연스러운 한글 발음('제나')으로 치환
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

  // 3.5. HTML 태그 껍데기 완전 제거 (LLM이 출력한 <span style="..."> 등 배제, 내부 텍스트는 보존)
  tts = tts.replace(/<[^>]+>/g, " ");

  // 4. 굵은 글씨는 글자만 남기고, 목록·제목 표시는 지운다
  tts = tts.replace(/\*\*([^*]+)\*\*/g, "$1");
  tts = tts.replace(/^[ \t]*(?:#{1,6}|[-*•]|\d{1,2}[.)])[ \t]+/gm, "");

  // 5. 모든 태그 및 지문 제거 ([...], *...*, (...), （...）, 【...】)
  tts = tts.replace(/\[[^\]]*\]/g, "");
  tts = tts.replace(/\*[^*\n]+\*/g, "");
  tts = tts.replace(/\([^\)]*\)/g, "");
  tts = tts.replace(/（[^）]*）/g, "");
  tts = tts.replace(/【[^】]*】/g, "");

  // 6. 이모지는 지우고, 화살표·도형·구분선은 읽지 않고 쉼표(짧게 끊기)로 바꾼다
  tts = tts.replace(/->|=>|<-|[\u2190-\u21FF\u27F0-\u27FF\u2900-\u297F\u2B05-\u2B07\u27A1\u2794-\u27BF]\uFE0F?/g, ", ");
  tts = tts.replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu, "");
  tts = tts.replace(/[\u2022\u2023\u00B7\u25A0-\u25FF|｜—–]| - /g, ", ");

  // 7. 줄이 바뀌는 곳에서 끊어 읽는다. 마지막 줄은 아직 쓰는 중일 수 있어 마침표를 붙이지 않는다
  const lines = tts.split("\n").map((line) => line.trim()).filter(Boolean);
  tts = lines.map((line, i) => (i < lines.length - 1 && !/[.!?,:…！？。]$/.test(line) ? `${line}.` : line)).join(" ");

  tts = tts.replace(/\bUTC\b/gi, "");

  // 12시간제 영문 AM/PM 시간 치환: 6:53 PM -> 오후 6시 53분, 03:25 AM -> 오전 3시 25분
  tts = tts.replace(/(\d{1,2}):(\d{1,2})\s*(AM|PM)/gi, (_, h, m, p) => {
    const period = p.toUpperCase() === "AM" ? "오전" : "오후";
    return `${period} ${parseInt(h, 10)}시 ${parseInt(m, 10)}분`;
  });

  // 한국어 오전/오후 뒤의 시:분 치환: 오후 6:53 -> 오후 6시 53분
  tts = tts.replace(/(오전|오후)\s*(\d{1,2}):(\d{1,2})/g, (_, p, h, m) => {
    return `${p} ${parseInt(h, 10)}시 ${parseInt(m, 10)}분`;
  });

  // 일반 콜론 표기 시:분 치환: 6:53 -> 6시 53분
  tts = tts.replace(/(\d{1,2}):(\d{1,2})/g, (_, h, m) => {
    return `${parseInt(h, 10)}시 ${parseInt(m, 10)}분`;
  });

  // 단독 AM / PM 치환
  tts = tts.replace(/\bAM\b/gi, "오전");
  tts = tts.replace(/\bPM\b/gi, "오후");

  // 8. 뜻이 있는 기호는 말로, 나머지 기호는 지운다 (콜론·세미콜론은 짧게 끊기)
  tts = tts.replace(/(\d)\s*%/g, "$1퍼센트");
  tts = tts.replace(/(\d)\s*[~～〜]\s*(?=\d)/g, "$1에서 ");
  tts = tts.replace(/[:;：]/g, ",");
  tts = tts.replace(/[#*_~～〜>\\@$%^&+="'<>/{}`]/g, " ");

  // 9. 한글 단독 자음/모음 의성어/의태어 제거 (ㅎㅎㅎ -> '히읏히읏', ㅋㅋㅋ -> '키읔키읔', ㅠㅠ, ㄷㄷ 등)
  tts = tts.replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, " ");

  // 10. 영문 고유명사 한글 발음 치환
  tts = tts.replace(/ZENA/gi, "제나");
  tts = tts.replace(/HERMES/gi, "헤르메스");

  // 11. 문장 부호 정리. 말끝의 . , ! ? 는 억양과 쉼에 쓰이므로 하나만 남기고, 홀로 떨어진 부호는 읽힐 수 있어 없앤다
  tts = tts.replace(/！/g, "!").replace(/？/g, "?");
  tts = tts.replace(/\s+/g, " ").trim();
  tts = tts.replace(/ (?=[.,!?])/g, "");
  tts = tts.replace(/[!?]{2,}/g, (m) => (m.includes("?") ? "?" : "!"));
  tts = tts.replace(/([.,!?])(?: ?[.,])+(?!\d)/g, "$1");
  tts = tts.replace(/,(?= ?[.!?])/g, "");
  tts = tts.replace(/^[.,!? ]+/, "").replace(/,$/, "").trim();

  return tts;
}

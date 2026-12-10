/**
 * promptOptimizer.ts: 자연어 프롬프트를 MiniMax H3 및 ComfyUI 노드 구조에 최적화하는 미들웨어
 */

export type OptimizedTask = {
  type: "video" | "image";
  visualPrompt: string;
  audioPrompt: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  resolution: "1080p" | "2K" | "4K";
  durationSec: number;
  rawPrompt: string;
};

// 1. 트리거 감지 함수
export function detectGenerationTrigger(text: string): { isTrigger: boolean; type?: "video" | "image"; cleanPrompt: string } {
  const trimmed = text.trim();

  // 슬래시 명령어 패턴 (공백 또는 콜론 허용)
  const videoMatch = trimmed.match(/^\/(영상|video|동영상|비디오)(\s*:?\s*|\s+)(.*)$/i);
  if (videoMatch) {
    return { isTrigger: true, type: "video", cleanPrompt: videoMatch[3].trim() };
  }

  // 이미지: "/이미지!"만 Fast-Path(엔진·LoRA 짧은 질문 후 바로 생성).
  // "/이미지 ..."와 자연어 이미지 요청은 트리거가 아님 → Hermes LLM + image 스킬(콘셉트 제안·엔진/LoRA 질문)로 간다.
  const imageMatch = trimmed.match(/^\/(이미지|image|그림|사진)!(?:\s*:?\s*)(.*)$/i);
  if (imageMatch) {
    return { isTrigger: true, type: "image", cleanPrompt: imageMatch[2].trim() };
  }

  // 슬래시 명령어 단독 입력 (/영상)
  if (/^\/(영상|video|동영상|비디오)$/i.test(trimmed)) {
    return { isTrigger: true, type: "video", cleanPrompt: "" };
  }

  // 자연어 패턴 (영상만 Fast-Path. 이미지는 LLM으로)
  if (/(영상|비디오|동영상|무비).*?(만들어|생성해|뽑아|그려|출력해)/i.test(trimmed)) {
    return { isTrigger: true, type: "video", cleanPrompt: trimmed };
  }

  return { isTrigger: false, cleanPrompt: trimmed };
}

/** 미디어 직통 생성 모드의 종류 판별. 음악은 Suno로 보낸다. */
export function detectDirectMediaType(text: string): "video" | "image" | "music" | null {
  // 다른 슬래시 명령은 생성 요청이 아니다
  if (/^\/(?!이미지|image|그림|사진|영상|video|동영상|비디오|음악|노래|music)/i.test(text.trim())) return null;
  if (/(영상|비디오|동영상|뮤직\s*비디오|무비|video)/i.test(text)) return "video";
  // "음악 듣는 소녀 사진"처럼 그림 요청에 음악 단어가 섞인 경우는 이미지 (음악은 크레딧이 든다)
  if (/(이미지|사진|그림|일러스트|포스터|초상화|image|듣는|부르는|연주하는|노래하는)/i.test(text)) return "image";
  if (/(음악|노래|작곡|bgm|사운드트랙|연주곡|music)/i.test(text)) return "music";
  return "image";
}

// 2. 자연어 파라미터 파싱
function parseParameters(text: string) {
  let aspectRatio: "16:9" | "9:16" | "1:1" = "16:9";
  if (/(세로|쇼츠|릴스|틱톡|9:16|숏폼)/i.test(text)) {
    aspectRatio = "9:16";
  } else if (/(정사각형|인스타|1:1)/i.test(text)) {
    aspectRatio = "1:1";
  }

  let resolution: "1080p" | "2K" | "4K" = "2K";
  if (/(4k|초고화질|uhd)/i.test(text)) {
    resolution = "4K";
  } else if (/(1080p|fhd)/i.test(text)) {
    resolution = "1080p";
  }

  let durationSec = 5;
  const durMatch = text.match(/(\d+)\s*(초|sec|s)/i);
  if (durMatch) {
    const sec = parseInt(durMatch[1], 10);
    if (sec >= 10) durationSec = 10;
  }

  return { aspectRatio, resolution, durationSec };
}

// 3. MiniMax H3 노드 특화 프롬프트 최적화 미들웨어
export function optimizePrompt(rawPrompt: string, taskType: "video" | "image"): OptimizedTask {
  const { aspectRatio, resolution, durationSec } = parseParameters(rawPrompt);
  const lower = rawPrompt.toLowerCase();

  const visualTokens: string[] = [];
  const audioTokens: string[] = [];

  // [스타일 맵핑]
  if (lower.includes("지브리") || lower.includes("미야자키")) {
    visualTokens.push(
      "Studio Ghibli aesthetic, anime scenery, Hayao Miyazaki style, lush painted background, warm nostalgic lighting, vibrant watercolor textures, gentle breeze, masterpiece"
    );
    audioTokens.push("gentle ambient nature breeze, soft nostalgic acoustic piano melody");
  } else if (lower.includes("사이버펑크") || lower.includes("네온")) {
    visualTokens.push(
      "cyberpunk neon aesthetic, futuristic city, rainy reflections on asphalt, glowing holographic screens, dark cinematic lighting, 8k resolution"
    );
    audioTokens.push("deep futuristic synthwave bass drone, low mechanical engine hum");
  } else if (lower.includes("신카이") || lower.includes("마코토")) {
    visualTokens.push(
      "Makoto Shinkai aesthetic, breathtaking sky with detailed clouds, sun rays breaking through, vibrant vivid colors, cinematic anime lighting"
    );
    audioTokens.push("emotional piano chords with soft violin, gentle ambient wind");
  } else if (lower.includes("실사") || lower.includes("영화") || lower.includes("시네마틱")) {
    visualTokens.push(
      "ultra-photorealistic, 8k raw photo, 35mm lens cinematography, cinematic color grading, hyper-detailed textures, masterpiece"
    );
    audioTokens.push("cinematic ambient soundscape, realistic foley, rich acoustic depth");
  } else {
    visualTokens.push("cinematic masterpiece, detailed rendering, professional lighting, 8k resolution");
  }

  // [주제 & 오브젝트 맵핑]
  if (lower.includes("소녀") || lower.includes("여자") || lower.includes("여성") || lower.includes("미인") || lower.includes("미녀") || lower.includes("아이돌")) {
    const isIdolOrBeauty = lower.includes("아이돌") || lower.includes("미인") || lower.includes("미녀");
    const isKorean = lower.includes("한국") || lower.includes("korean");
    
    let charDesc = "young woman";
    if (lower.includes("소녀")) charDesc = "young girl";
    if (isKorean) charDesc = `stunning beautiful Korean ${charDesc}, k-pop idol visual`;
    else if (isIdolOrBeauty) charDesc = `stunningly attractive ${charDesc}, idol visual`;

    visualTokens.push(`${charDesc}, flawless skin, captivating expressive eyes, detailed hair, elegant aesthetic`);
  }
  if (lower.includes("20대") || lower.includes("20년") || lower.includes("20세")) {
    visualTokens.push("in her early 20s, youthful and fresh look");
  }
  if (lower.includes("바람개비") || lower.includes("풍차")) {
    visualTokens.push("giant rustic windmill spinning in the background on rolling grassy hills");
  }
  if (lower.includes("언덕") || lower.includes("들판") || lower.includes("초원")) {
    visualTokens.push("lush rolling green hills covered with vibrant blooming wildflowers");
  }
  if (lower.includes("바람")) {
    visualTokens.push("visible gentle wind currents rustling through the tall grass");
  }
  if (lower.includes("비") || lower.includes("빗소리")) {
    visualTokens.push("pouring rain with puddle splashes, wet reflective ground, water droplets");
    audioTokens.push("heavy rain falling, water droplets splashing on leaves, low distant thunder");
  }
  if (lower.includes("피아노")) {
    audioTokens.push("gentle nostalgic acoustic solo piano melody with warm reverb");
  }

  // 기본 오디오 안전장치
  if (audioTokens.length === 0) {
    audioTokens.push("warm ambient nature sounds, gentle breeze, peaceful atmospheric texture");
  }

  // 원본 프롬프트의 의도를 살리면서 노드 최적화 토큰 결합
  const cleanRaw = rawPrompt.replace(/^\/(영상|video|동영상|비디오|이미지|image|그림|사진)\s*:?\s*/i, "").trim();
  const visualPrompt = cleanRaw ? `${cleanRaw}, ${visualTokens.join(", ")}` : visualTokens.join(", ");
  const audioPrompt = audioTokens.join(", ");

  return {
    type: taskType,
    visualPrompt,
    audioPrompt,
    aspectRatio,
    resolution,
    durationSec,
    rawPrompt,
  };
}


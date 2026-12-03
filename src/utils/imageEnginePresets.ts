/**
 * /이미지! (Fast-Path) 3090 엔진 프리셋 + 추가 LoRA 선택.
 * - 프리셋 번호·구성은 image 스킬(zenos_b_setting/.dsh/skills/image/SKILL.md "0-1")과 같게 유지한다.
 * - LoRA 보기는 /api/generate/loras (설치된 파일 + usage)로 만든다.
 * - 답 형식: "2", "2 ac", "2번 a,c", "6 없음".
 */

export type Engine3090 = "klein4b" | "dev" | "sdxl" | "illustrious";

export type EnginePreset = {
  id: number;
  label: string;
  engine: Engine3090;
  loras: string[]; // "sdxl/name:strength"
  prefix?: string;
  suffix?: string;
  aspectRatio?: string;
  negative?: string;
};

export type LoraInfo = { path: string; usage: string };

export type EngineChoice = { preset: EnginePreset; extra: LoraInfo[] };

const PHOTO_NEG =
  "lowres, blurry, worst quality, jpeg artifacts, watermark, text, signature, deformed, bad anatomy, extra fingers, child";

export const ENGINE_PRESETS: EnginePreset[] = [
  { id: 1, label: "⚡ 빠른 시안 — FLUX.2 klein 4B (약 5초, 범용·실사)", engine: "klein4b", loras: [] },
  {
    id: 2,
    label: "🎤 K-pop 상반신 화보 — SDXL + 한국 화보·아이돌 스타일링·디테일·피부",
    engine: "sdxl",
    loras: ["sdxl/korean-photo-studio-xl:0.6", "sdxl/kpop-aesthetics-xl:0.5", "sdxl/add-detail-xl:0.8", "sdxl/skin-texture-xl:0.4"],
    suffix: "chest-up portrait photo, looking at viewer, soft studio lighting, sharp focus, 85mm",
    aspectRatio: "3:4",
    negative: PHOTO_NEG,
  },
  {
    id: 3,
    label: "🧍 캐릭터 멀티뷰 시트 (애니) — Illustrious + charturn",
    engine: "illustrious",
    loras: ["sdxl/il-xl-charturn-merged-multi-view-turnaround-model-sheet-character-design:0.8"],
    prefix: "masterpiece, best quality, reference sheet, multiple views, (front view:1.3), (side view:1.2), back view",
    suffix: "full body, (white background:1.2), simple background",
    aspectRatio: "16:9",
    negative:
      "lowres, worst quality, bad quality, bad anatomy, bad hands, jpeg artifacts, signature, watermark, text, username, colored background",
  },
  { id: 4, label: "🎨 애니/일러스트 — Illustrious XL", engine: "illustrious", loras: [], prefix: "masterpiece, best quality" },
  { id: 5, label: "🎞️ FLUX.1 dev — 느리지만 다른 질감 (비상업 라이선스)", engine: "dev", loras: [] },
  {
    id: 6,
    label: "🧍‍♀️ 실사 멀티뷰 시트 — SDXL + MUJI Turn (인물 일관성 최고)",
    engine: "sdxl",
    loras: ["sdxl/muji-model-turn-xl:0.8", "sdxl/korean-photo-studio-xl:0.4", "sdxl/add-detail-xl:0.5"],
    prefix: "character turnaround, (front view:1.2), side view, back view",
    suffix: "full body, standing, plain white background, studio lighting, photo",
    aspectRatio: "16:9",
    negative: `${PHOTO_NEG}, cropped feet`,
  },
  {
    id: 7,
    label: "🧍‍♀️ 실사 멀티뷰 시트 B — SDXL + Multiple Views (의상 유지 정확)",
    engine: "sdxl",
    loras: ["sdxl/multiple-views-xl:0.8", "sdxl/korean-photo-studio-xl:0.4", "sdxl/add-detail-xl:0.5"],
    prefix: "(front view:1.2), side view, back view",
    suffix: "full body, standing, plain white background, studio lighting, photo",
    aspectRatio: "16:9",
    negative: `${PHOTO_NEG}, cropped feet`,
  },
];

const ENGINE_LABEL: Record<Engine3090, string> = {
  klein4b: "FLUX.2 klein 4B",
  dev: "FLUX.1 dev",
  sdxl: "SDXL base",
  illustrious: "Illustrious XL",
};

export function engineLabel(engine: Engine3090): string {
  return ENGINE_LABEL[engine];
}

const LORA_KO: Record<string, string> = {
  "add-detail-xl": "디테일 강화",
  "hands-xl": "손 보정",
  "perfection-style-xl": "손·얼굴·몸 보정",
  "skin-texture-xl": "실사 피부 질감",
  "korean-photo-studio-xl": "한국 프로필 스튜디오",
  "korean-instagram-xl": "한국 인스타 감성",
  "asianbeauties-sdxl-korean-instagram-dolls-beta": "K-뷰티 화보",
  "kbeauty-xl": "K-뷰티 얼굴",
  "kpop-aesthetics-xl": "K-pop 무대 스타일링",
  "kpop-idol-girl-xl": "K-pop 아이돌 걸",
  "angelface-xl": "부드러운 K-pop 얼굴",
  "idol-studio-xl": "아이돌 스튜디오 배경",
  "muji-model-turn-xl": "실사 턴어라운드 시트",
  "multiple-views-xl": "실사 멀티뷰 시트",
  "character-design-xl": "일러스트 캐릭터 디자인 시트",
  "il-xl-charturn-merged-multi-view-turnaround-model-sheet-character-design": "애니 턴어라운드 시트",
  charactersheet_flux: "캐릭터 시트",
  "f1-charturn-multi-view-turnaround-model-sheet-character-design": "턴어라운드 시트",
};

type LoraFamily = "klein-edit" | "klein4b" | "dev" | "base" | "illustrious" | "sdxl";

function stem(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop()!.replace(/\.safetensors$/i, "");
}

function family(l: LoraInfo): LoraFamily {
  const p = l.path.replace(/\\/g, "/");
  if (p.startsWith("klein4b/")) return /edit_image_klein/.test(l.usage) ? "klein-edit" : "klein4b";
  if (p.startsWith("flux1/")) return "dev";
  if (/checkpoint=illustrious/.test(l.usage)) return "illustrious";
  if (/checkpoint=base/.test(l.usage)) return "base";
  return "sdxl";
}

const FAMILY_TAG: Record<LoraFamily, string> = {
  "klein-edit": "klein 편집",
  klein4b: "klein",
  dev: "FLUX dev",
  base: "실사 SDXL",
  illustrious: "애니",
  sdxl: "SDXL 공통",
};

function compatible(l: LoraInfo, engine: Engine3090): boolean {
  const f = family(l);
  if (engine === "klein4b") return f === "klein4b";
  if (engine === "dev") return f === "dev";
  if (engine === "sdxl") return f === "base" || f === "sdxl";
  return f === "illustrious" || f === "sdxl";
}

/** usage 문자열의 권장 강도. "0.6-0.8" / "+0.5..+1.0" → 중간값, "0.5" → 그대로, 없으면 0.7. */
function recommendedStrength(usage: string): number {
  const range = usage.match(/\+?(\d\.\d+)\s*(?:-|\.\.)\s*\+?(\d\.\d+)/);
  if (range) return Math.round(((parseFloat(range[1]) + parseFloat(range[2])) / 2) * 20) / 20;
  const single = usage.match(/;\s*(\d\.\d+)\b/);
  return single ? parseFloat(single[1]) : 0.7;
}

function triggers(usage: string): string[] {
  return Array.from(usage.matchAll(/trigger '([^']+)'/g)).map((m) => m[1]);
}

export async function fetchLoras(): Promise<LoraInfo[] | null> {
  try {
    const r = await fetch("/api/generate/loras");
    if (!r.ok) return null;
    const d = await r.json();
    return Array.isArray(d.loras) ? (d.loras as LoraInfo[]) : null;
  } catch {
    return null;
  }
}

/** 질문에 보일 추가 LoRA 보기 (a, b, c ...). klein 편집 전용 LoRA는 뺀다. */
export function buildLoraLetters(loras: LoraInfo[]): Record<string, LoraInfo> {
  const map: Record<string, LoraInfo> = {};
  // 엔진 계열별로 묶어서 보여준다: SDXL 공통 → 실사 SDXL → 애니 → FLUX dev
  const order: LoraFamily[] = ["sdxl", "base", "illustrious", "dev", "klein4b"];
  const pickable = loras
    .filter((l) => family(l) !== "klein-edit")
    .sort((x, y) => order.indexOf(family(x)) - order.indexOf(family(y)) || x.path.localeCompare(y.path));
  pickable.slice(0, 26).forEach((l, i) => {
    map[String.fromCharCode(97 + i)] = l;
  });
  return map;
}

export function buildEngineQuestion(letters: Record<string, LoraInfo>): string {
  const presetLines = ENGINE_PRESETS.map((p) => `${p.id}. ${p.label}`).join("\n");
  const loraLines = Object.entries(letters)
    .map(([k, l]) => `${k}. ${LORA_KO[stem(l.path)] || stem(l.path)} · ${FAMILY_TAG[family(l)]}`)
    .join("\n");
  return (
    "🖥️ **3090에서 어떤 엔진으로 그릴까?** 번호로 골라줘.\n\n" +
    presetLines +
    (loraLines
      ? "\n\n➕ **추가할 LoRA가 있으면 글자도 같이** (고른 엔진에 안 맞는 건 자동으로 빠져)\n" + loraLines
      : "") +
    "\n\n예: `2` · `2 ab` · `6 없음`"
  );
}

/** "2", "2 ac", "2번 a,c", "6 없음" 해석. 선택 답이 아니면 null. */
export function parseEngineChoice(text: string, letters: Record<string, LoraInfo>): EngineChoice | null {
  const t = text.trim().toLowerCase();
  if (t.length > 40) return null;
  const m = t.match(/^(?:프리셋\s*)?([1-9])\s*번?\s*[,.]?\s*(.*)$/);
  if (!m) return null;
  const preset = ENGINE_PRESETS.find((p) => p.id === Number(m[1]));
  if (!preset) return null;
  const rest = m[2].trim();
  if (!rest || /^(없음|없어|no|none|x|-)$/.test(rest)) return { preset, extra: [] };
  if (!/^[a-z\s,·+&]+$/.test(rest)) return null;
  const extra: LoraInfo[] = [];
  for (const ch of rest.replace(/[^a-z]/g, "")) {
    const l = letters[ch];
    if (l && !extra.includes(l)) extra.push(l);
  }
  return { preset, extra };
}

/** 프롬프트에 엔진이 적혀 있으면 프리셋을 고른다 (질문 생략). */
export function detectExplicitPreset(prompt: string): EnginePreset | null {
  const t = prompt.toLowerCase();
  const byId = (id: number) => ENGINE_PRESETS.find((p) => p.id === id) || null;
  const preset = t.match(/(?:프리셋|preset)\s*([1-9])/);
  if (preset) return byId(Number(preset[1]));
  const multiView = /(멀티뷰|턴어라운드|turnaround|캐릭터\s*시트|character sheet|multi-?view)/.test(t);
  if (/(일러스트리어스|illustrious)/.test(t)) return byId(multiView ? 3 : 4);
  if (/(클라인|klein)/.test(t)) return byId(1);
  if (/(flux\.?1|flux1|플럭스\s*데브|\bdev\b)/.test(t)) return byId(5);
  if (/(muji|무지)/.test(t)) return byId(6);
  return null;
}

const ASPECT_WORDS = /(세로|쇼츠|릴스|틱톡|9:16|숏폼|정사각형|인스타|1:1|16:9|가로|와이드|3:4|4:3|2:3|3:2|21:9)/i;

export type ResolvedEngineRequest = {
  engine: Engine3090;
  loras: string;
  prompt: string;
  aspectRatio: string;
  negativePrompt?: string;
  summary: string; // 화면 표시용 "SDXL base + 한국 프로필 스튜디오 0.6, ..."
};

/** 프리셋 + 추가 LoRA를 direct API 요청 값으로 바꾼다. installed가 있으면 설치 안 된 LoRA는 뺀다. */
export function resolveEngineRequest(
  choice: EngineChoice,
  visualPrompt: string,
  rawPrompt: string,
  defaultAspect: string,
  installed: LoraInfo[] | null
): ResolvedEngineRequest {
  const { preset } = choice;
  const byStem = new Map((installed || []).map((l) => [stem(l.path), l]));
  const used: { path: string; strength: number; usage: string }[] = [];

  for (const spec of preset.loras) {
    const [path, s] = spec.split(":");
    const info = byStem.get(stem(path));
    if (installed && !info) continue;
    used.push({ path, strength: Number(s), usage: info?.usage || "" });
  }
  for (const l of choice.extra) {
    if (!compatible(l, preset.engine)) continue;
    if (used.some((u) => stem(u.path) === stem(l.path))) continue;
    used.push({ path: l.path.replace(/\.safetensors$/i, ""), strength: recommendedStrength(l.usage), usage: l.usage });
  }

  const lowerPrompt = visualPrompt.toLowerCase();
  const trig = Array.from(new Set(used.flatMap((u) => triggers(u.usage)))).filter(
    (w) => !lowerPrompt.includes(w.toLowerCase()) && !(preset.prefix || "").toLowerCase().includes(w.toLowerCase())
  );
  const prompt = [preset.prefix, ...trig, visualPrompt, preset.suffix].filter(Boolean).join(", ");
  const explicitRatio = rawPrompt.match(/(?<!\d)(16:9|9:16|1:1|4:3|3:4|3:2|2:3|21:9)(?!\d)/);
  const aspectRatio = explicitRatio
    ? explicitRatio[1]
    : ASPECT_WORDS.test(rawPrompt) || !preset.aspectRatio
    ? defaultAspect
    : preset.aspectRatio;
  const loras = used.map((u) => `${u.path}:${u.strength}`).join(", ");
  const summary =
    ENGINE_LABEL[preset.engine] +
    (used.length ? " + " + used.map((u) => `${LORA_KO[stem(u.path)] || stem(u.path)} ${u.strength}`).join(", ") : "");

  return { engine: preset.engine, loras, prompt, aspectRatio, negativePrompt: preset.negative, summary };
}

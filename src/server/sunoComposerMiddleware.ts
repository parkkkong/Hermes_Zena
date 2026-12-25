/**
 * SUNO 작곡 미들웨어 브릿지 (D:\GitHub\suno-workflow 연동).
 *
 * - 10개 보컬 장르 + 8개 한의원 BGM 장르 프리셋 로드
 * - PromptCompiler + LLM 감성 작사(v2.0 히트곡·사운드의 법칙 브리프) + SunoLinter 검증
 * - ReviseEngine Diff 기반 반복 수정
 * - Vault-Wiki-Private/70. RL Episodes/hermes_zena/YYYY-MM-DD.jsonl append-only 기록
 */

import { execFile } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { MV_PIPELINE_MODEL, callHermesJsonOrText, extractJsonObject } from "@/server/metaWorkflowRunner";

const execFileAsync = promisify(execFile);

export const SUNO_WORKFLOW_ROOT = process.env.SUNO_WORKFLOW_ROOT || "D:\\GitHub\\suno-workflow";
const SUNO_PYTHON = path.join(SUNO_WORKFLOW_ROOT, ".venv", "Scripts", "python.exe");
const SUNO_CLI = path.join(SUNO_WORKFLOW_ROOT, "scripts", "suno_compose_cli.py");
const DRAFTS_DIR = path.join(SUNO_WORKFLOW_ROOT, "work", "drafts");
const RL_EPISODES_DIR = "D:\\ZenOS\\Vaults\\Vault-Wiki-Private\\70. RL Episodes\\hermes_zena";
const API_KEY = process.env.API_SERVER_KEY || "zena-local-api-key-2026";

export type SunoDraftPayload = {
  draft_id: string;
  version: number;
  spec: Record<string, any>;
  preset_id: string;
  title: string;
  style_prompt: string;
  exclude_styles: string;
  lyrics_scaffold: string;
  lyrics: string;
  lyricist_brief: string;
  applied_techniques: string[];
  revision_history: Array<{
    version: number;
    timestamp: string;
    instruction: string;
    reason: string;
    changed_fields: string[];
    diff_summary: string;
  }>;
  clip_ids: string[];
};

export type SunoLintPayload = {
  ok: boolean;
  style_chars: number;
  contrast_score: number;
  contrast_breakdown: Record<string, boolean>;
  issues: Array<{ severity: string; code: string; message: string; location: string }>;
};

export type CreateDraftRequest = {
  genre: string;
  topic: string;
  mood: string;
  lang?: "en" | "ko";
  instrumental?: boolean;
  vocal?: string;
  bpm?: number;
  release?: "explosive_release" | "anti_drop" | "intimate_swell";
  phrasing?: "A_dense_to_open" | "B_sparse_to_dense";
  title?: string;
  autoWriteLyrics?: boolean;
};

async function runPythonJson<T = any>(args: string[], timeoutMs = 30000): Promise<T> {
  const { stdout } = await execFileAsync(SUNO_PYTHON, ["-X", "utf8", ...args], {
    cwd: SUNO_WORKFLOW_ROOT,
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
  });
  return JSON.parse(stdout) as T;
}

export function listAllGenres() {
  const vocalDoc = JSON.parse(
    fs.readFileSync(path.join(SUNO_WORKFLOW_ROOT, "knowledge", "genre_presets.json"), "utf-8")
  );
  const clinicDoc = JSON.parse(
    fs.readFileSync(path.join(SUNO_WORKFLOW_ROOT, "knowledge", "clinic_bgm_presets.json"), "utf-8")
  );
  const vocal = Object.entries(vocalDoc.presets || {}).map(([id, p]: [string, any]) => ({
    id,
    label: p.label,
    category: "vocal",
    defaultBpm: p.default_bpm,
    bpmRange: p.bpm_range,
    defaultRelease: p.default_release,
  }));
  const clinic = Object.entries(clinicDoc.presets || {}).map(([id, p]: [string, any]) => ({
    id,
    label: p.label,
    category: "clinic_bgm",
    defaultBpm: p.bpm,
    clinicZone: p.clinic_zone,
    instrumental: true,
  }));
  return { vocal, clinic };
}

export function loadDraft(draftId: string): SunoDraftPayload {
  const safeId = draftId.replace(/[^a-zA-Z0-9_-]/g, "");
  const filePath = path.join(DRAFTS_DIR, `${safeId}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`초안(draftId=${safeId})을 찾을 수 없습니다.`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as SunoDraftPayload;
}

export function saveDraft(draft: SunoDraftPayload): void {
  fs.mkdirSync(DRAFTS_DIR, { recursive: true });
  const safeId = draft.draft_id.replace(/[^a-zA-Z0-9_-]/g, "");
  fs.writeFileSync(path.join(DRAFTS_DIR, `${safeId}.json`), JSON.stringify(draft, null, 2) + "\n", "utf-8");
}

export async function lintDraft(stylePrompt: string, lyrics: string, title = ""): Promise<SunoLintPayload> {
  const pyCode = [
    "import json, sys",
    "from middleware import SunoLinter",
    "data = json.loads(sys.stdin.read())",
    "res = SunoLinter().lint(data['style'], data['lyrics'], title=data.get('title', ''))",
    "print(json.dumps(res.to_dict(), ensure_ascii=False))",
  ].join("; ");

  return new Promise((resolve, reject) => {
    const child = execFile(
      SUNO_PYTHON,
      ["-X", "utf8", "-c", pyCode],
      {
        cwd: SUNO_WORKFLOW_ROOT,
        timeout: 15000,
        env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
      },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        try {
          resolve(JSON.parse(stdout) as SunoLintPayload);
        } catch (e: any) {
          reject(new Error(`Linter JSON 파싱 실패: ${e?.message}`));
        }
      }
    );
    child.stdin?.write(JSON.stringify({ style: stylePrompt, lyrics, title }));
    child.stdin?.end();
  });
}

const FORBIDDEN_ARTIST_PHRASES_RE =
  /\b(?:in the style of|inspired by|reminiscent of|sounds like|channeling|evoking|similar to|style of|vibe of)\s+[A-Z][A-Za-z0-9&\.'-]*(?:\s+[A-Z][A-Za-z0-9&\.'-]*){0,3}\b/gi;

const KNOWN_ARTIST_NAMES_RE =
  /\b(?:Skank|skanking|IU|BTS|Blackpink|NewJeans|aespa|IVE|TWICE|EXO|SEVENTEEN|Stray Kids|LE SSERAFIM|Taeyeon|Day6|Jannabi|Zico|DEAN|Crush|Heize|AKMU|10CM|Yoonha|Lim Young Woong|Park Hyo Shin|Sung Si Kyung|Billie Eilish|Taylor Swift|The Weeknd|Bruno Mars|Adele|Ariana Grande|SZA|Frank Ocean|Lana Del Rey|Coldplay|Radiohead|Daft Punk|Drake|Kendrick Lamar|Post Malone|Ed Sheeran|Justin Bieber|Dua Lipa|Olivia Rodrigo|Sabrina Carpenter|Charlie Puth|John Mayer|Norah Jones|Lauv|Keshi|HONNE|Cigarettes After Sex|Tatsuro Yamashita|Mariya Takeuchi|Miki Matsubara|Anri|Official HIGE DANdism|YOASOBI|Kenshi Yonezu|Vaundy|Fujii Kaze|Aimer|Radwimps)\b/gi;

function sanitizeCompleteStyle(raw: string, maxLen = 980): string {
  const cleaned = raw
    .replace(FORBIDDEN_ARTIST_PHRASES_RE, "")
    .replace(KNOWN_ARTIST_NAMES_RE, "")
    .replace(/[\u2014\u2013]/g, ", ")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/,\s*,+/g, ",")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) {
    return /[.!?]$/.test(cleaned) ? cleaned : cleaned.replace(/[,;:\s]+$/, "") + ".";
  }
  const sliced = cleaned.slice(0, maxLen);
  const lastPeriod = sliced.lastIndexOf(".");
  if (lastPeriod >= Math.floor(maxLen * 0.65)) {
    return sliced.slice(0, lastPeriod + 1).trim();
  }
  return sliced.replace(/\s+\S*$/, "").replace(/[,;:\s]+$/, "") + ".";
}

export async function createSunoDraft(req: CreateDraftRequest): Promise<{
  draft: SunoDraftPayload;
  lint: SunoLintPayload;
}> {
  // Handle clinic_bgm presets directly
  const clinicDoc = JSON.parse(
    fs.readFileSync(path.join(SUNO_WORKFLOW_ROOT, "knowledge", "clinic_bgm_presets.json"), "utf-8")
  );
  if (clinicDoc.presets?.[req.genre]) {
    const p = clinicDoc.presets[req.genre];
    const draftId = `clinic_${Date.now()}`;
    const draft: SunoDraftPayload = {
      draft_id: draftId,
      version: 1,
      spec: { ...req, instrumental: true },
      preset_id: req.genre,
      title: req.title?.trim() || p.label,
      style_prompt: p.style_prompt,
      exclude_styles: p.exclude_styles,
      lyrics_scaffold: "",
      lyrics: "",
      lyricist_brief: "Instrumental Clinic BGM preset (no lyrics).",
      applied_techniques: [
        `Clinic BGM Preset: ${p.label}`,
        `Zone: ${p.clinic_zone}`,
        `BPM: ${p.bpm} (Instrumental 100% — zero vocals/sudden peaks)`,
      ],
      revision_history: [],
      clip_ids: [],
    };
    saveDraft(draft);
    return {
      draft,
      lint: {
        ok: draft.style_prompt.length <= 1000,
        style_chars: draft.style_prompt.length,
        contrast_score: 100,
        contrast_breakdown: { instrumental_clinic_safe: true },
        issues: [],
      },
    };
  }

  const cliArgs = [
    SUNO_CLI,
    "compile",
    "--genre",
    req.genre,
    "--topic",
    req.topic,
    "--mood",
    req.mood,
    "--lang",
    req.lang === "ko" ? "ko" : "en",
    "--json",
  ];
  if (req.vocal) cliArgs.push("--vocal", req.vocal);
  if (req.bpm) cliArgs.push("--bpm", String(req.bpm));
  if (req.release) cliArgs.push("--release", req.release);
  if (req.phrasing) cliArgs.push("--phrasing", req.phrasing);
  if (req.title) cliArgs.push("--title", req.title);

  const compiled = await runPythonJson<{ draft: SunoDraftPayload; lint: SunoLintPayload }>(cliArgs);
  const draft = compiled.draft;

  if (req.instrumental) {
    draft.lyrics = "";
    draft.spec.instrumental = true;
    saveDraft(draft);
    return { draft, lint: compiled.lint };
  }

  // Generate actual emotional lyrics AND bespoke style_prompt variation via Hermes LLM
  if (req.autoWriteLyrics !== false) {
    try {
      const llmRaw = await callHermesJsonOrText({
        model: MV_PIPELINE_MODEL,
        apiKey: API_KEY,
        timeoutMs: 90000,
        maxTokens: 2800,
        temperature: 0.82,
        messages: [
          {
            role: "system",
            content:
              "You are a chart-topping songwriter & producer following the SAZA PD x Michin-Gamseong x KZ Master Formula. " +
              "Write a FULL-DETAIL, 780-920 character single-paragraph English ASCII `style_prompt` (MUST end cleanly with a complete sentence and period, NEVER cut off mid-sentence!) modeled strictly on SAZA PD's complete 6-section production blueprint:\n" +
              "1. Vocal Gender Lock at the very start: 'Female voices only.' or 'Male voices only.' or 'Male and female duet vocals.'\n" +
              "2. Genre, exact BPM, and detailed lead vocal timbre/clarity.\n" +
              "3. Instrument Roles with Verse->Chorus contrast (e.g. 'Clean electric guitar plays light arpeggios in the verses and opens into strummed chords in the chorus. Electric bass supports the chord roots; live drums move from restrained verses to a full chorus backbeat.').\n" +
              "4. Verse 1 vocal register, room intimacy, and phrasing.\n" +
              "5. Pre-Chorus tension rise and instrumental gap/mute.\n" +
              "6. Chorus vocal register, harmonies, and rhythmic hook -> melodic answer (or Anti-Drop).\n" +
              "7. Verse 2 evolution (denser phrasing and short instrument replies).\n" +
              "8. Bridge contrast (removing bass, thinning drums under an intimate vocal or harmonic shift).\n" +
              "9. Final Chorus climax (full band restoration, wider stereo instruments, layered backing responses/ad-libs).\n" +
              "10. Closing vocal micro-direction (e.g. 'Use direct note entrances and restrained vibrato.' or 'Use airy breathy onsets and expressive sustained vowels.').\n" +
              "CRITICAL HARD BAN: NEVER include ANY real singer, band, rapper, producer, composer, or existing song title anywhere in `style_prompt` or `lyrics` (Suno blocks and errors out on artist names!). Even if the user asks for 'like <Artist>', translate that artist's sound purely into musical attributes (vocal timbre, instrumentation, BPM, production texture) and NEVER write the name itself. " +
              "Tailor EVERY detail uniquely to the user's topic, mood, and genre (strictly ASCII <= 980 chars). " +
              'Return ONLY a JSON object with keys: {"title": "<memorable non-cliche title>", "style_prompt": "<820-980 char full-spec English ASCII style prompt>", "lyrics": "<complete lyrics preserving all [Section: ...] English meta-tags>"}. ' +
              "Do not wrap in commentary.",
          },
          { role: "user", content: draft.lyricist_brief },
        ],
      });
      const parsed = extractJsonObject<{ title?: string; style_prompt?: string; lyrics?: string }>(llmRaw);
      if (parsed?.style_prompt && parsed.style_prompt.trim().length >= 120) {
        const cleanStyle = sanitizeCompleteStyle(parsed.style_prompt, 980);
        if (cleanStyle.length >= 120) {
          draft.style_prompt = cleanStyle;
        }
      }
      if (parsed?.lyrics && parsed.lyrics.trim().length > 40) {
        draft.lyrics = parsed.lyrics.trim();
        if (parsed.title && !req.title) {
          draft.title = parsed.title.trim();
        }
      }
      saveDraft(draft);
    } catch (err) {
      console.warn("[sunoComposerMiddleware] LLM 가사/스타일 자동 생성 실패 — 프리셋 유지:", err);
    }
  }

  const finalLint = await lintDraft(draft.style_prompt, draft.lyrics, draft.title);
  return { draft, lint: finalLint };
}

export async function reviseSunoDraft(params: {
  draftId: string;
  instruction?: string;
  styleOverride?: string;
  lyricsOverride?: string;
  titleOverride?: string;
}): Promise<{ draft: SunoDraftPayload; lint: SunoLintPayload; feedback: string }> {
  let draft = loadDraft(params.draftId);
  const inst = (params.instruction || "").trim();
  const feedbackParts: string[] = [];

  // 1) 규칙 기반 빠른 패치 (프리코러스 1마디 정적, 안티드롭, 전조 등)
  if (inst) {
    try {
      await execFileAsync(
        SUNO_PYTHON,
        ["-X", "utf8", SUNO_CLI, "revise", "--draft-id", draft.draft_id, "--instruction", inst],
        {
          cwd: SUNO_WORKFLOW_ROOT,
          timeout: 20000,
          env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
        }
      );
      draft = loadDraft(params.draftId);
    } catch (err) {
      console.warn("[sunoComposerMiddleware] 규칙 revise 스킵, LLM 정밀 수정으로 진행:", err);
    }

    // 2) LLM 기반 자연어 정밀 수정 (보컬 성별/톤, 가사 내용/언어, BPM, 제목, 분위기, 구간 수정 등 모든 자연어 지시 100% 반영)
    try {
      const llmRaw = await callHermesJsonOrText({
        model: MV_PIPELINE_MODEL,
        apiKey: API_KEY,
        timeoutMs: 90000,
        maxTokens: 2800,
        temperature: 0.4,
        messages: [
          {
            role: "system",
            content:
              "You are a precision SUNO music producer & lyric editor. " +
              "Apply the user's Korean/English revision instruction to the existing draft WITHOUT rewriting untouched parts. " +
              "Rules: (1) style_prompt MUST remain strictly English ASCII, FULL-DETAIL (820-980 chars covering Vocal Gender Lock, Instrument Roles, Verse 1, Pre-Chorus, Chorus, Verse 2, Bridge, Final Chorus, and closing vocal micro-direction), and <= 995 chars. " +
              "(2) All [Section: ...] meta-tags MUST remain strictly English. " +
              "(3) If the user asks to change vocal gender/timbre (e.g., 여성 보컬 / 남자 보컬 / 허스키), update the opening lock ('Female voices only.' / 'Male voices only.') AND every vocal reference in style_prompt and meta-tags consistently. " +
              "(4) CRITICAL HARD BAN: NEVER write ANY real singer, band, producer, or song name in style_prompt or lyrics (translate any artist reference purely into musical/vocal traits; Suno fails playback if an artist name appears!). " +
              "(5) If instrumental is true and user did not ask for lyrics, keep lyrics empty. " +
              'Return ONLY a JSON object: {"title": "...", "style_prompt": "...", "exclude_styles": "...", "lyrics": "...", "feedback": "<1-2 concise Korean sentences explaining exactly what was changed>"}.',
          },
          {
            role: "user",
            content: JSON.stringify(
              {
                instruction: inst,
                current_draft: {
                  title: draft.title,
                  style_prompt: draft.style_prompt,
                  exclude_styles: draft.exclude_styles,
                  lyrics: draft.lyrics,
                  instrumental: Boolean(draft.spec?.instrumental),
                },
              },
              null,
              2
            ),
          },
        ],
      });

      const parsed = extractJsonObject<{
        title?: string;
        style_prompt?: string;
        exclude_styles?: string;
        lyrics?: string;
        feedback?: string;
      }>(llmRaw);

      if (parsed) {
        const changedFields: string[] = [];
        if (typeof parsed.title === "string" && parsed.title.trim() && parsed.title.trim() !== draft.title) {
          draft.title = parsed.title.trim();
          changedFields.push("title");
        }
        if (
          typeof parsed.style_prompt === "string" &&
          parsed.style_prompt.trim() &&
          parsed.style_prompt.trim() !== draft.style_prompt
        ) {
          draft.style_prompt = sanitizeCompleteStyle(parsed.style_prompt, 980);
          changedFields.push("style_prompt");
        }
        if (
          typeof parsed.exclude_styles === "string" &&
          parsed.exclude_styles.trim() !== draft.exclude_styles
        ) {
          draft.exclude_styles = parsed.exclude_styles.trim();
          changedFields.push("exclude_styles");
        }
        if (typeof parsed.lyrics === "string" && parsed.lyrics.trim() !== draft.lyrics.trim()) {
          draft.lyrics = parsed.lyrics.trim();
          changedFields.push("lyrics");
        }
        const fb = (parsed.feedback || "").trim() || (changedFields.length ? `${changedFields.join(", ")} 항목을 수정 반영했어.` : "요청 사항을 반영해 초안을 다듬었어.");
        feedbackParts.push(fb);
        draft.version += 1;
        draft.revision_history.push({
          version: draft.version,
          timestamp: new Date().toISOString(),
          instruction: inst,
          reason: fb,
          changed_fields: changedFields.length ? changedFields : ["llm_refined"],
          diff_summary: changedFields.length ? `changed: ${changedFields.join(", ")}` : "(refined)",
        });
        saveDraft(draft);
      }
    } catch (err) {
      console.warn("[sunoComposerMiddleware] LLM 자연어 수정 실패:", err);
    }
  }

  let manualChanged = false;
  if (typeof params.titleOverride === "string" && params.titleOverride.trim()) {
    draft.title = params.titleOverride.trim();
    feedbackParts.push(`제목을 '${draft.title}'(으)로 변경했어.`);
    manualChanged = true;
  }
  if (typeof params.styleOverride === "string" && params.styleOverride.trim()) {
    draft.style_prompt = params.styleOverride.trim().slice(0, 1000);
    manualChanged = true;
  }
  if (typeof params.lyricsOverride === "string") {
    draft.lyrics = params.lyricsOverride;
    manualChanged = true;
  }
  if (manualChanged) {
    draft.version += 1;
    draft.revision_history.push({
      version: draft.version,
      timestamp: new Date().toISOString(),
      instruction: inst || "manual override",
      reason: "사용자 직접 편집 반영",
      changed_fields: ["manual"],
      diff_summary: "(manual edit)",
    });
    saveDraft(draft);
  }

  const finalFeedback =
    feedbackParts.filter(Boolean).join(" ") ||
    draft.revision_history[draft.revision_history.length - 1]?.reason ||
    "요청한 수정 사항을 반영했어.";

  const lint = draft.spec?.instrumental
    ? {
      ok: draft.style_prompt.length <= 1000,
      style_chars: draft.style_prompt.length,
      contrast_score: 100,
      contrast_breakdown: { instrumental: true },
      issues: [],
    }
    : await lintDraft(draft.style_prompt, draft.lyrics, draft.title);

  return { draft, lint, feedback: finalFeedback };
}

const CLINIC_GENRE_KEYWORDS: Array<{ id: string; keywords: string[] }> = [
  { id: "clinic_daegeum_korean", keywords: ["대금", "피리", "daegeum", "bamboo flute", "한국적 명상", "한옥"] },
  { id: "clinic_singing_bowl", keywords: ["싱잉볼", "씽잉볼", "singing bowl", "사운드 배스", "sound bath", "티베탄"] },
  { id: "clinic_gayageum_ambient", keywords: ["가야금", "gayageum", "거문고", "동양 앰비언트"] },
  { id: "clinic_nature_rain_forest", keywords: ["빗소리", "편백", "숲", "계곡", "자연음", "rain forest", "nature ambient"] },
  { id: "clinic_acoustic_guitar_cafe", keywords: ["나일론 기타", "클래식 기타", "어쿠스틱 라운지", "nylon guitar"] },
  { id: "clinic_deep_meditation_drone", keywords: ["부교감", "딥 명상", "수면 명상", "불면", "드론", "parasympathetic", "meditation drone"] },
  { id: "clinic_morning_vitality", keywords: ["아침 개원", "개원", "하프", "오전 대기실", "morning vitality"] },
  { id: "clinic_felt_piano", keywords: ["한의원", "대기실", "침구실", "치료실", "펠트 피아노", "명상 피아노", "힐링 피아노", "felt piano", "clinic"] },
];

const VOCAL_GENRE_KEYWORDS: Array<{ id: string; keywords: string[] }> = [
  { id: "kpop_dance_anthem", keywords: ["k-pop", "kpop", "케이팝", "아이돌", "걸그룹", "보이그룹", "댄스곡"] },
  { id: "dark_pop_cinematic", keywords: ["다크팝", "다크 팝", "dark pop", "치명적", "미스터리", "느와르"] },
  { id: "jazz_hop_groove", keywords: ["재즈힙합", "재즈홉", "jazz hop", "그루브", "붐뱁", "chillhop"] },
  { id: "retro_7080_blues_ballad", keywords: ["7080", "올드팝", "블루스", "blues", "트로트", "시니어", "성인가요"] },
  { id: "k_ballad_cinematic", keywords: ["발라드", "ballad", "이별", "피아노 발라드", "애절"] },
  { id: "city_pop_retro", keywords: ["시티팝", "city pop", "citypop", "레트로", "80s", "드라이브", "네온"] },
  { id: "neo_soul_rnb", keywords: ["알앤비", "r&b", "rnb", "네오소울", "neo-soul", "soul", "몽환"] },
  { id: "lofi_acoustic_folk", keywords: ["포크", "folk", "통기타", "어쿠스틱", "잔잔한"] },
  { id: "modern_synthpop", keywords: ["신스팝", "synthpop", "댄스팝", "일렉트로팝"] },
  { id: "alt_rock_anthem", keywords: ["록", "락", "rock", "밴드", "얼터너티브", "기타 솔로"] },
  { id: "future_bass_edm", keywords: ["edm", "퓨처베이스", "future bass", "일렉", "드롭"] },
  { id: "jazz_bossa_lounge", keywords: ["재즈", "jazz", "보사노바", "bossa", "카페", "라운지"] },
  { id: "acoustic_hiphop_rnb", keywords: ["힙합", "hiphop", "싱잉랩", "랩", "rap", "트랩"] },
  { id: "indie_band_pop", keywords: ["인디", "indie", "밴드팝", "청량", "퇴근"] },
];

/**
 * 사용자의 자유로운 자연어 음악 주문(description)에서
 * 최적 장르 프리셋(18종), 가사 언어(영어 기본 / 한국어 요청 시 ko), 연주곡 여부, 분위기, 해소 전략을 자동 추론한다.
 */
export function inferSpecFromPrompt(
  description: string,
  opts?: { instrumental?: boolean; genre?: string; lang?: "en" | "ko" }
): CreateDraftRequest {
  const text = (description || "").trim();
  const low = text.toLowerCase();

  let genre = opts?.genre?.trim() || "";
  let matchedClinic = false;

  if (!genre) {
    for (const entry of CLINIC_GENRE_KEYWORDS) {
      if (entry.keywords.some((kw) => low.includes(kw.toLowerCase()))) {
        genre = entry.id;
        matchedClinic = true;
        break;
      }
    }
  } else if (genre.startsWith("clinic_")) {
    matchedClinic = true;
  }

  if (!genre) {
    for (const entry of VOCAL_GENRE_KEYWORDS) {
      if (entry.keywords.some((kw) => low.includes(kw.toLowerCase()))) {
        genre = entry.id;
        break;
      }
    }
  }
  if (!genre) {
    genre = "indie_band_pop";
  }

  const wantsInstrumental =
    opts?.instrumental === true ||
    matchedClinic ||
    /(?:연주곡|가사\s*없|무가사|instrumental|bgm|배경음악|명상음악|수면음악)/i.test(text);

  // 가사 언어 정책: 기본 영어, 한국어 가사 명시적 요청 시에만 ko
  const wantsKoreanLyrics =
    opts?.lang === "ko" ||
    /(?:한국어\s*가사|한글\s*가사|가사[는은도]?\s*한국어|가사[는은도]?\s*한글|korean\s*lyrics|국문\s*가사)/i.test(text);

  let release: CreateDraftRequest["release"];
  if (/안티\s*드롭|anti[\s-]?drop/i.test(text)) release = "anti_drop";
  else if (/폭발|터지|explosive/i.test(text)) release = "explosive_release";
  else if (/잔잔|절제|intimate/i.test(text)) release = "intimate_swell";

  const bpmMatch = text.match(/(\d{2,3})\s*bpm/i);
  const bpm = bpmMatch ? Number(bpmMatch[1]) : undefined;

  let vocal: string | undefined;
  if (/듀엣|남녀|duet/i.test(text)) vocal = "expressive male and female vocal duet";
  else if (/허스키.*(?:여성|여자)|(?:여성|여자).*허스키/i.test(text)) vocal = "raspy husky emotional female lead";
  else if (/허스키.*(?:남성|남자)|(?:남성|남자).*허스키/i.test(text)) vocal = "raspy husky emotional male lead";
  else if (/여성|여자|female/i.test(text)) vocal = "expressive warm female lead";
  else if (/남성|남자|male/i.test(text)) vocal = "warm expressive male lead";

  return {
    genre,
    topic: text || "Emotional late-night story",
    mood: text || "감성적인",
    lang: wantsKoreanLyrics ? "ko" : "en",
    instrumental: wantsInstrumental,
    vocal,
    bpm,
    release,
    autoWriteLyrics: !wantsInstrumental,
  };
}

/**
 * 자연어 음악 주문을 최적 장르 프리셋 + 영문 Style + 구조화 Lyrics로 컴파일하고
 * Suno MCP `audio-create`에 바로 넘길 인자까지 한 번에 만들어 반환한다.
 */
export async function compileOrderForSuno(
  description: string,
  opts?: { instrumental?: boolean; genre?: string; lang?: "en" | "ko"; title?: string }
): Promise<{
  draft: SunoDraftPayload;
  lint: SunoLintPayload;
  sunoArgs: Record<string, unknown>;
}> {
  const spec = inferSpecFromPrompt(description, opts);
  if (opts?.title?.trim()) spec.title = opts.title.trim();

  const { draft, lint } = await createSunoDraft(spec);
  const isInstrumental = Boolean(draft.spec?.instrumental) || !draft.lyrics.trim();
  const sunoArgs: Record<string, unknown> = {
    title: draft.title,
    style: draft.style_prompt,
    instrumental: isInstrumental,
    idempotency_key: randomUUID(),
  };
  if (draft.exclude_styles) sunoArgs.negative_style = draft.exclude_styles;
  if (!isInstrumental && draft.lyrics.trim()) sunoArgs.lyrics = draft.lyrics.trim();

  return { draft, lint, sunoArgs };
}

export function appendSunoRlEpisode(params: {
  draft: SunoDraftPayload;
  clipIds: string[];
  artifactRefs: string[];
  createOnly: boolean;
}): void {
  try {
    fs.mkdirSync(RL_EPISODES_DIR, { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    const jsonlPath = path.join(RL_EPISODES_DIR, `${day}.jsonl`);
    const episode = {
      episode_id: randomUUID(),
      ts: new Date().toISOString(),
      source: "hermes_zena",
      project: "suno-workflow",
      workflow: {
        id: "suno_composer",
        runner: "sunoComposerMiddleware",
        params: {
          draft_id: params.draft.draft_id,
          version: params.draft.version,
          preset_id: params.draft.preset_id,
          title: params.draft.title,
          instrumental: Boolean(params.draft.spec?.instrumental),
          create_only: params.createOnly,
          style_chars: params.draft.style_prompt.length,
        },
      },
      agents_involved: [
        { agent_id: "suno-composer", role: "composer", model: MV_PIPELINE_MODEL, tool_pack: "suno" },
      ],
      output: {
        summary: `SUNO draft ${params.draft.draft_id} v${params.draft.version} -> clips=${params.clipIds.join(",")}`,
        artifact_refs: params.artifactRefs,
      },
      review: {
        verdict: "UNREVIEWED",
        reviewer: "none",
        notes: "",
      },
      reward_signal: {
        value: null,
        source: "pending-human-label",
        notes: "RL 학습 단계에서 채운다",
      },
    };
    fs.appendFileSync(jsonlPath, JSON.stringify(episode) + "\n", "utf-8");
  } catch (err) {
    console.warn("[sunoComposerMiddleware] RL Episode 기록 실패:", err);
  }
}

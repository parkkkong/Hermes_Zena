import { spawn } from "child_process";
import path from "path";

/**
 * Suno 공식 MCP(api.suno.com/mcp, OAuth) 연동 헬퍼.
 *
 * suno-workflow/scripts/suno_direct.py 가 Hermes와 같은 로그인 토큰으로 Suno MCP를 직접 호출한다(LLM 없음).
 * 호출 순서·폴링·검증·타이밍 계산은 이 모듈과 metaWorkflowRunner가 처리한다.
 */

export type SunoAlignedWord = { word: string; startSec: number; endSec: number };

export type SunoBeat = { timeSec: number; barPosition?: number };

export type SunoSection = { label: string; startSec: number; endSec?: number };

export type SunoAnalysis = {
  bpm?: number;
  timeSignature?: string;
  key?: string;
  beats: SunoBeat[];
  sections: SunoSection[];
};

export type ShotTiming = {
  shotIndex: number;
  /** 곡 기준 시각(초) */
  songStartSec: number;
  songEndSec: number;
  lyricExcerpt: string;
  /** 샷 기준 상대 시각(초) — 컷/동작 포인트 */
  downbeatsSec: number[];
  beatCount: number;
  sectionLabel?: string;
};

export class SunoRelayError extends Error {}

const SUNO_ROOT = process.env.SUNO_WORKFLOW_ROOT || "D:\\GitHub\\suno-workflow";
const PYTHON = process.env.SUNO_WORKFLOW_PYTHON || path.join(SUNO_ROOT, ".venv", "Scripts", "python.exe");
const SUNO_DIRECT = path.join(SUNO_ROOT, "scripts", "suno_direct.py");

/**
 * Suno MCP 도구 하나를 호출하고 원본 JSON 결과를 돌려받는다.
 * 중단(signal) 시 기다리기만 멈추고 프로세스는 죽이지 않는다. 로그인 토큰을 갱신하는 순간에 죽이면
 * 한 번만 쓸 수 있는 refresh token을 잃어 재로그인이 필요해진다. 시간 제한은 스크립트가 스스로 지킨다.
 */
export function callSunoTool(
  tool: string,
  args: Record<string, unknown>,
  options: { timeoutSec?: number; signal?: AbortSignal } = {}
): Promise<Record<string, any>> {
  const { timeoutSec = 240, signal } = options;
  return new Promise((resolve, reject) => {
    const abortError = () => Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => reject(abortError());
    signal?.addEventListener("abort", onAbort, { once: true });

    const child = spawn(PYTHON, [SUNO_DIRECT, tool, String(timeoutSec)], {
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: "1" },
    });
    const out: Buffer[] = [];
    const errOut: Buffer[] = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => errOut.push(d));
    child.on("error", (err) => {
      signal?.removeEventListener("abort", onAbort);
      reject(new SunoRelayError(`Suno ${tool} 실행 실패: ${err.message}`));
    });
    child.on("close", () => {
      signal?.removeEventListener("abort", onAbort);
      try {
        const res = JSON.parse(Buffer.concat(out).toString("utf-8"));
        if (res.ok) resolve(res.result);
        else reject(new SunoRelayError(`Suno ${tool} 호출 실패: ${String(res.error).slice(0, 300)}`));
      } catch {
        const detail = Buffer.concat(errOut).toString("utf-8").trim().slice(-300);
        reject(new SunoRelayError(`Suno ${tool} 스크립트 오류: ${detail}`));
      }
    });
    child.stdin.on("error", () => undefined); // 시작 실패는 위의 error/close에서 처리한다
    child.stdin.end(JSON.stringify(args));
  });
}

/** 객체 트리에서 이름이 일치하는 첫 키의 값을 찾는다 (응답 래핑 형태 차이 흡수) */
export function deepFind(obj: unknown, keys: string[], depth = 0): unknown {
  if (!obj || typeof obj !== "object" || depth > 6) return undefined;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    if (rec[k] !== undefined && rec[k] !== null) return rec[k];
  }
  for (const v of Object.values(rec)) {
    if (v && typeof v === "object") {
      const found = deepFind(v, keys, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSunoClipId(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/** audio-create 응답에서 생성된 clip id 목록 추출 (clip_ids / clips[].id / id) */
export function extractClipIds(res: Record<string, any>): string[] {
  const ids: unknown[] = [];
  if (Array.isArray(res.clip_ids)) ids.push(...res.clip_ids);
  if (Array.isArray(res.clips)) ids.push(...res.clips.map((c: any) => c?.id));
  if (res.id) ids.push(res.id);
  const nested = deepFind(res, ["clip_ids"]);
  if (Array.isArray(nested)) ids.push(...nested);
  return Array.from(new Set(ids.filter(isSunoClipId).map((s) => s.trim())));
}

export function readStatus(res: Record<string, any>): string {
  return String(res.status ?? deepFind(res, ["status"]) ?? "").toLowerCase();
}

function num(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

/** audio-lyrics-alignment 응답 → 정렬된 단어 목록 (시간 역행·비정상 값 제거) */
export function parseAlignedWords(res: Record<string, any>): SunoAlignedWord[] {
  const list = deepFind(res, ["words", "aligned_words", "alignment"]);
  if (!Array.isArray(list)) return [];
  const words: SunoAlignedWord[] = [];
  for (const w of list) {
    if (!w || typeof w !== "object") continue;
    const word = String(w.word ?? w.text ?? w.w ?? "").trim();
    const start = num(w.start_s ?? w.start ?? w.startS ?? w.start_time ?? w.s);
    const end = num(w.end_s ?? w.end ?? w.endS ?? w.end_time ?? w.e);
    if (!word || start === undefined || start < 0) continue;
    words.push({ word, startSec: start, endSec: end !== undefined && end >= start ? end : start + 0.3 });
  }
  words.sort((a, b) => a.startSec - b.startSec);
  return words;
}

/** audio-analysis 응답 → bpm / 박자 / 키 / 비트 / 섹션 */
export function parseAnalysis(res: Record<string, any>): SunoAnalysis {
  const bpm = num(deepFind(res, ["bpm", "tempo"]));
  const timeSignature = deepFind(res, ["time_signature", "meter"]);
  const key = deepFind(res, ["key"]);

  let beatList = deepFind(res, ["beats"]);
  if (beatList && !Array.isArray(beatList) && typeof beatList === "object") {
    beatList = deepFind(beatList, ["beats", "items", "list"]);
  }
  const beats: SunoBeat[] = Array.isArray(beatList)
    ? beatList
        .map((b: any) => {
          if (typeof b === "number") return { timeSec: b };
          const t = num(b?.time_s ?? b?.time ?? b?.start_s ?? b?.start ?? b?.t);
          if (t === undefined) return null;
          return { timeSec: t, barPosition: num(b?.bar_position ?? b?.position) };
        })
        .filter((b: SunoBeat | null): b is SunoBeat => Boolean(b))
        .sort((a: SunoBeat, b: SunoBeat) => a.timeSec - b.timeSec)
    : [];

  const sectionList = deepFind(res, ["sections", "structure"]);
  const sections: SunoSection[] = Array.isArray(sectionList)
    ? sectionList
        .map((s: any): SunoSection | null => {
          const start = num(s?.start_s ?? s?.start ?? s?.time_s);
          if (start === undefined) return null;
          const duration = num(s?.duration_s ?? s?.duration);
          const end = num(s?.end_s ?? s?.end) ?? (duration !== undefined ? start + duration : undefined);
          const section: SunoSection = { label: String(s?.label ?? s?.name ?? "section"), startSec: start };
          if (end !== undefined) section.endSec = end;
          return section;
        })
        .filter((s: SunoSection | null): s is SunoSection => Boolean(s))
        .sort((a: SunoSection, b: SunoSection) => a.startSec - b.startSec)
    : [];

  return {
    bpm,
    timeSignature: typeof timeSignature === "string" ? timeSignature : timeSignature ? String(timeSignature) : undefined,
    key: typeof key === "string" ? key : undefined,
    beats,
    sections,
  };
}

/**
 * MV 시작 지점(곡 기준 초)을 고른다: 첫 보컬 직전의 다운비트(없으면 첫 보컬 0.5초 전).
 * 앞쪽 무가사 인트로에 샷을 낭비하지 않고, 곡 길이를 넘지 않도록 보정한다.
 */
export function chooseSongStartSec(params: {
  words: SunoAlignedWord[];
  analysis?: SunoAnalysis;
  totalShotSec: number;
  songDurationSec?: number;
}): number {
  const { words, analysis, totalShotSec, songDurationSec } = params;
  const firstVocal = words.find((w) => w.word.replace(/[^\p{L}\p{N}]/gu, "").length > 0)?.startSec;
  let start = 0;
  if (firstVocal !== undefined && firstVocal > 1) {
    // 보컬은 보통 다운비트에 맞춰 들어오고 정렬 시각은 약간 늦게 찍히므로, 보컬 시작과 겹치는 다운비트도 허용
    const downbeats = (analysis?.beats || []).filter((b) => b.barPosition === 1 && b.timeSec <= firstVocal + 0.1);
    start = downbeats.length ? downbeats[downbeats.length - 1].timeSec : Math.max(0, firstVocal - 0.5);
  }
  if (songDurationSec && songDurationSec > 0 && start + totalShotSec > songDurationSec) {
    start = Math.max(0, songDurationSec - totalShotSec);
  }
  return Math.round(start * 100) / 100;
}

/** 샷마다 실제 곡 구간의 가사·다운비트·섹션을 계산 */
/**
 * 정렬 토큰을 원가사의 띄어쓰기로 복원한다. Suno는 한국어를 음절 단위로 정렬해 공백으로 이으면
 * "네 온 불빛"처럼 되므로, 공백을 뺀 토큰 문자열을 원가사에서 찾아 그 구간을 원문 그대로 잘라 쓴다.
 * 못 찾으면 공백 연결로 폴백.
 */
export function restoreLyricSpacing(tokens: string[], lyrics?: string): string {
  const spaced = tokens.join(" ").replace(/\s+([,.!?])/g, "$1").trim();
  if (!lyrics || !tokens.length) return spaced;
  const norm = (ch: string) => ch.toLowerCase();
  const isSkippable = (ch: string) => /[\s,.!?'"()\-\[\]]/.test(ch);
  const target = tokens.join("").split("").filter((c) => !isSkippable(c)).map(norm).join("");
  if (!target) return spaced;
  // 원가사(섹션 태그 제거)의 비공백 문자 → 원문 인덱스 매핑
  const text = lyrics.replace(/\[[^\]]*\]/g, " ");
  const chars: string[] = [];
  const idx: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (isSkippable(text[i])) continue;
    chars.push(norm(text[i]));
    idx.push(i);
  }
  const pos = chars.join("").indexOf(target);
  if (pos < 0) return spaced;
  const slice = text.slice(idx[pos], idx[pos + target.length - 1] + 1);
  return slice.replace(/\s*\n\s*/g, " / ").replace(/\s+/g, " ").trim();
}

export function computeShotTimings(params: {
  shotCount: number;
  shotDurationSec: number;
  songStartSec: number;
  words: SunoAlignedWord[];
  analysis?: SunoAnalysis;
  /** 원가사 — 있으면 발췌의 띄어쓰기를 원문 기준으로 복원 */
  lyrics?: string;
}): ShotTiming[] {
  const { shotCount, shotDurationSec, songStartSec, words, analysis, lyrics } = params;
  const timings: ShotTiming[] = [];
  for (let i = 0; i < shotCount; i++) {
    const s = songStartSec + i * shotDurationSec;
    const e = s + shotDurationSec;
    const lyricExcerpt = restoreLyricSpacing(
      words.filter((w) => w.startSec >= s && w.startSec < e).map((w) => w.word),
      lyrics
    );
    const beatsInShot = (analysis?.beats || []).filter((b) => b.timeSec >= s && b.timeSec < e);
    const downbeatsSec = beatsInShot
      .filter((b) => b.barPosition === 1)
      .map((b) => Math.round((b.timeSec - s) * 100) / 100);
    const section = [...(analysis?.sections || [])].reverse().find((sec) => sec.startSec <= s + 0.01);
    timings.push({
      shotIndex: i,
      songStartSec: Math.round(s * 100) / 100,
      songEndSec: Math.round(e * 100) / 100,
      lyricExcerpt,
      downbeatsSec,
      beatCount: beatsInShot.length,
      sectionLabel: section?.label,
    });
  }
  return timings;
}

export function formatShotTimingTable(timings: ShotTiming[]): string {
  return timings
    .map((t) => {
      const id = `shot_${String(t.shotIndex + 1).padStart(2, "0")}`;
      const parts = [
        `${id}: 곡 ${t.songStartSec.toFixed(2)}–${t.songEndSec.toFixed(2)}초`,
        t.sectionLabel ? `섹션 ${t.sectionLabel}` : "",
        `가사 "${t.lyricExcerpt || "(무가사/연주)"}"`,
        t.downbeatsSec.length ? `다운비트(샷 기준) ${t.downbeatsSec.map((d) => `${d}s`).join(", ")}` : "",
        t.beatCount ? `비트 ${t.beatCount}개` : "",
      ];
      return `- ${parts.filter(Boolean).join(" | ")}`;
    })
    .join("\n");
}

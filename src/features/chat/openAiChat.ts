import { Message } from "../messages/messages";
import { buildUrl } from "../../utils/buildUrl";
import { toModelMessages } from "./attachments";
import { HermesProfileId, HermesProfileOverride } from "@/types/workspace";

export type { HermesProfileId, HermesProfileOverride };

const FAST_LOCAL_EXACT_MODELS = new Set(["gemma", "qwen", "coder", "qfn_dq8", "qfn_dq3", "qfn_coder"]);
const FAST_LOCAL_KEYWORDS = ["lmstudio/", "gemma-4", "qwen3", "basalt", "strata"];

export function isFastLocalModel(model: string = ""): boolean {
  const normalized = model.trim().toLowerCase();
  if (!normalized) return false;
  if (FAST_LOCAL_EXACT_MODELS.has(normalized)) return true;
  return FAST_LOCAL_KEYWORDS.some((kw) => normalized.includes(kw));
}

export function getHermesProfileForModel(
  model: string = "",
  override: HermesProfileOverride = "auto"
): HermesProfileId {
  if (override === "zena" || override === "zena-fast") {
    return override;
  }
  return isFastLocalModel(model) ? "zena-fast" : "zena";
}

function isStrataModel(model: string = ""): boolean {
  const normalized = model.trim().toLowerCase();
  return (
    normalized === "qfn_dq3" ||
    normalized === "qfn_coder" ||
    normalized.includes("strata") ||
    normalized.includes("iq3_xxs") ||
    normalized.includes("iq1_m")
  );
}

function getDefaultTemperatureForModel(model: string = ""): number {
  const normalized = model.trim().toLowerCase();
  if (isStrataModel(normalized)) {
    return 0.6;
  }
  return isFastLocalModel(model) ? 0.25 : 0.4;
}

// Strata 로컬 MoE 모델에서:
// 1) 1~2글자 절단/초단답(예: "온", "무", "응")이나 연속 단답(<=6자)이 히스토리에 누적되면
//    모델이 few-shot 패턴으로 모방해 다음 턴도 1글자만 뱉는 "단답 전염(In-Context Length Collapse)"을 방지하기 위해
//    해당 (user, assistant) 쌍을 요청 컨텍스트에서 제외(마지막 현재 user 입력은 항상 보존).
// 2) 남은 정상 assistant 턴에 종결 구두점이 없으면 마침표를 보정해 조기 EOS 연쇄를 방지.
function sanitizeMessagesForStrata(modelMessages: any[], model: string): any[] {
  if (!isStrataModel(model)) return modelMessages;

  const lastUserIdx = (() => {
    for (let i = modelMessages.length - 1; i >= 0; i--) {
      if (modelMessages[i]?.role === "user") return i;
    }
    return -1;
  })();

  const dropIndices = new Set<number>();
  let consecutiveShortAssistants = 0;

  for (let i = 0; i < modelMessages.length; i++) {
    const m = modelMessages[i];
    if (m?.role !== "assistant" || typeof m.content !== "string") continue;
    // 마지막 user 메시지 이후의 메시지는 건드리지 않음
    if (lastUserIdx !== -1 && i >= lastUserIdx) continue;

    const trimmed = m.content.trim();
    const isUltraShort = trimmed.length <= 2;
    const isShort = trimmed.length <= 6;

    if (isShort) {
      consecutiveShortAssistants += 1;
    } else {
      consecutiveShortAssistants = 0;
    }

    if (isUltraShort || consecutiveShortAssistants >= 2) {
      dropIndices.add(i);
      // 직전이 user 턴이고 현재 질문(lastUserIdx)이 아니면 쌍으로 제거해 role 교대 유지
      if (i > 0 && i - 1 !== lastUserIdx && modelMessages[i - 1]?.role === "user") {
        dropIndices.add(i - 1);
      }
    }
  }

  return modelMessages
    .filter((_, idx) => !dropIndices.has(idx))
    .map((m) => {
      if (m?.role !== "assistant" || typeof m.content !== "string") return m;
      const trimmed = m.content.trimEnd();
      if (!trimmed || /[.!?…~"'”’)\]ㅋㅎ]$/.test(trimmed)) return m;
      return { ...m, content: `${trimmed}.` };
    });
}

export async function getChatResponse(
  messages: Message[],
  apiKey: string,
  model: string = "solar",
  profileOverride: HermesProfileOverride = "auto"
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);
  const profile = getHermesProfileForModel(model, profileOverride);
  const endpoint = buildUrl(`/hermes/${profile}/v1/chat/completions`);
  const temperature = getDefaultTemperatureForModel(model);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model,
        messages: sanitizeMessagesForStrata(await toModelMessages(messages), model),
        stream: false,
        temperature,
        max_tokens: 1024,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Hermes API 요청 실패 (상태 코드: ${res.status})`);
    }

    const data = await res.json();
    return { message: data.choices[0]?.message?.content || "응답을 받지 못했습니다." };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getChatResponseStream(
  messages: Message[],
  apiKey: string,
  model: string = "solar",
  signal?: AbortSignal,
  onMeta?: (meta: { usage?: any; stats?: any; timings?: any }) => void,
  onTpsUpdate?: (tps: number) => void,
  profileOverride: HermesProfileOverride = "auto"
) {
  const requestStartTime = performance.now();
  const profile = getHermesProfileForModel(model, profileOverride);
  const endpoint = buildUrl(`/hermes/${profile}/v1/chat/completions`);
  const temperature = getDefaultTemperatureForModel(model);
  const res = await fetch(endpoint, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    method: "POST",
    body: JSON.stringify({
      model: model,
      messages: sanitizeMessagesForStrata(await toModelMessages(messages), model),
      stream: true,
      stream_options: { include_usage: true },
      temperature,
      max_tokens: 1024,
    }),
    signal,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    console.error("LM Studio Error Detail:", errorData);
    throw new Error(`LM Studio 스트리밍 요청 실패 (상태 코드: ${res.status})`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("응답 바디를 읽을 수 없습니다.");
  }

  const stream = new ReadableStream({
    async start(controller) {
      const decoder = new TextDecoder("utf-8");
      let lineBuffer = "";
      let firstChunkTime = 0;
      let lastChunkTime = 0;
      let tokenChunkCount = 0;
      let lastUsage: any = null;
      let lastStats: any = null;
      let lastTimings: any = null;

      const onAbort = () => {
        try {
          reader.cancel().catch(() => {});
        } catch (_) {}
        try {
          controller.close();
        } catch (_) {}
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }

      try {
        while (true) {
          if (signal?.aborted) break;
          const { done, value } = await reader.read();
          if (done) break;

          lineBuffer += decoder.decode(value, { stream: true });
          const lines = lineBuffer.split("\n");
          // 마지막 조각은 아직 완전한 줄이 아닐 수 있으므로 버퍼에 보존
          lineBuffer = lines.pop() || "";

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine || trimmedLine === "data: [DONE]") continue;

            if (trimmedLine.startsWith("data: ")) {
              try {
                const data = JSON.parse(trimmedLine.slice(6));
                if (data.usage) lastUsage = data.usage;
                if (data.stats) lastStats = data.stats;
                if (data.timings) lastTimings = data.timings;
                if (data.model_extra?.stats) lastStats = data.model_extra.stats;

                if (data.usage || data.stats || data.timings) {
                  onMeta?.({ usage: data.usage, stats: data.stats, timings: data.timings });
                }

                const delta = data.choices?.[0]?.delta;
                const hasDelta = delta?.content || delta?.reasoning_content;

                if (hasDelta) {
                  tokenChunkCount++;
                  const now = performance.now();
                  if (firstChunkTime === 0) {
                    firstChunkTime = now;
                  }
                  lastChunkTime = now;

                  const elapsed = (now - firstChunkTime) / 1000;
                  if (elapsed >= 0.15 && tokenChunkCount >= 2) {
                    // 첫 토큰 도착 이후의 순수 실시간 전송 속도 산출
                    const liveTps = (tokenChunkCount - 1) / elapsed;
                    if (liveTps > 0 && liveTps < 500) {
                      onTpsUpdate?.(Number(liveTps.toFixed(1)));
                    }
                  }
                }

                if (delta?.content) {
                  controller.enqueue(delta.content);
                }
              } catch (e) {
                // 파싱 에러 무시
              }
            }
          }
        }

        // 스트림 완료 후 최종 정밀 TPS 산출
        // 1. LM Studio / llama.cpp / vLLM 등 백엔드가 직접 제공한 하드웨어 공인 TPS 0순위 채택
        const serverTps =
          lastStats?.tokens_per_second ??
          lastStats?.tokens_per_sec ??
          lastTimings?.predicted_per_second ??
          lastUsage?.tokens_per_second;

        if (typeof serverTps === "number" && serverTps > 0 && serverTps < 500) {
          onTpsUpdate?.(Number(serverTps.toFixed(1)));
        } else if (
          typeof lastStats?.generation_time === "number" &&
          lastStats.generation_time > 0 &&
          lastUsage?.completion_tokens > 0
        ) {
          // LM Studio: completion_tokens / generation_time (초)
          const calcTps = lastUsage.completion_tokens / lastStats.generation_time;
          if (calcTps > 0 && calcTps < 500) {
            onTpsUpdate?.(Number(calcTps.toFixed(1)));
          }
        } else if (
          typeof lastTimings?.predicted_ms === "number" &&
          lastTimings.predicted_ms > 0 &&
          lastUsage?.completion_tokens > 0
        ) {
          // llama.cpp / Ollama timings: predicted_ms (밀리초)
          const calcTps = lastUsage.completion_tokens / (lastTimings.predicted_ms / 1000);
          if (calcTps > 0 && calcTps < 500) {
            onTpsUpdate?.(Number(calcTps.toFixed(1)));
          }
        } else {
          // 2. OpenRouter 또는 Hermes Gateway를 경유하여 메타데이터가 축약된 경우:
          // 첫 번째 토큰 도착(T_first)부터 마지막 토큰 도착(T_last)까지의 순수 디코딩 구간으로 계산
          const totalTokens = lastUsage?.completion_tokens ?? tokenChunkCount;
          const now = performance.now();
          const effectiveLastTime = lastChunkTime > 0 ? lastChunkTime : now;

          let durationSec = firstChunkTime > 0 ? (effectiveLastTime - firstChunkTime) / 1000 : 0;

          // 만약 토큰이 네트워크 버퍼에 묶여 한꺼번에 버스트(0.2초 미만)로 쏟아져 들어온 경우,
          // 찰나의 전송 시간 대신 실제 백엔드 요청 처리 소요 시간으로 안전하게 보정
          if (durationSec < 0.2 && totalTokens > 10) {
            durationSec = (effectiveLastTime - requestStartTime) / 1000;
          }
          if (durationSec <= 0.05) {
            durationSec = (now - requestStartTime) / 1000;
          }

          if (totalTokens > 0 && durationSec > 0.01) {
            let computedTps = totalTokens / durationSec;
            // 비정상적인 버스트 왜곡 방어 (초당 300 토큰 초과 시 전체 요청 소요 시간으로 재계산)
            if (computedTps > 300) {
              const fullDuration = (now - requestStartTime) / 1000;
              if (fullDuration > 0) {
                computedTps = totalTokens / fullDuration;
              }
            }
            if (computedTps > 0) {
              console.log(`[ZENA/TPS] 완료 TPS 산출: ${computedTps.toFixed(1)} TPS (tokens: ${totalTokens}, duration: ${durationSec.toFixed(3)}s)`);
              onTpsUpdate?.(Number(computedTps.toFixed(1)));
            }
          }
        }
      } catch (error: any) {
        if (error?.name !== "AbortError" && !signal?.aborted) {
          controller.error(error);
        }
      } finally {
        signal?.removeEventListener("abort", onAbort);
        if (signal?.aborted) {
          try {
            await reader.cancel();
          } catch (_) {}
        }
        try {
          reader.releaseLock();
        } catch (_) {}
        try {
          controller.close();
        } catch (_) {}
      }
    },
    cancel() {
      try {
        reader.cancel().catch(() => {});
      } catch (_) {}
    },
  });

  return stream;
}
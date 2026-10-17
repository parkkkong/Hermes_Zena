import { Message } from "../messages/messages";
import { buildUrl } from "../../utils/buildUrl";

const HERMES_ZENA_URL = buildUrl("/hermes/zena/v1");

export async function getChatResponse(messages: Message[], apiKey: string, model: string = "solar") {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch(`${HERMES_ZENA_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model,
        messages: messages,
        stream: false,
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
  onMeta?: (meta: { usage?: any; stats?: any }) => void,
  onTpsUpdate?: (tps: number) => void
) {
  const requestStartTime = performance.now();
  const res = await fetch(`${HERMES_ZENA_URL}/chat/completions`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    method: "POST",
    body: JSON.stringify({
      model: model,
      messages: messages,
      stream: true,
      stream_options: { include_usage: true },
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
      let tokenChunkCount = 0;
      let lastUsage: any = null;
      let lastStats: any = null;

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
                if (data.usage || data.stats) {
                  onMeta?.({ usage: data.usage, stats: data.stats });
                }

                const delta = data.choices?.[0]?.delta;
                const hasDelta = delta?.content || delta?.reasoning_content;

                if (hasDelta) {
                  tokenChunkCount++;
                  const now = performance.now();
                  if (firstChunkTime === 0) {
                    firstChunkTime = now;
                  } else {
                    const elapsed = (now - firstChunkTime) / 1000;
                    if (elapsed >= 0.2 && tokenChunkCount >= 2) {
                      const liveTps = tokenChunkCount / elapsed;
                      if (liveTps < 500) {
                        onTpsUpdate?.(Number(liveTps.toFixed(1)));
                      }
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
        const endTime = performance.now();
        const serverTps = lastStats?.tokens_per_second ?? lastStats?.tokens_per_sec;
        if (typeof serverTps === "number" && serverTps > 0 && serverTps < 500) {
          onTpsUpdate?.(Number(serverTps.toFixed(1)));
        } else {
          const totalTokens = lastUsage?.completion_tokens ?? tokenChunkCount;
          // 첫 청크부터 계산하되, 만약 첫 청크가 너무 늦거나 짧으면 전체 요청 시간 기준으로 방어
          let durationSec = firstChunkTime > 0 ? (endTime - firstChunkTime) / 1000 : 0;
          if (durationSec <= 0.1) {
            durationSec = (endTime - requestStartTime) / 1000;
          }
          if (totalTokens > 0 && durationSec > 0.05) {
            const computedTps = totalTokens / durationSec;
            if (computedTps < 500) {
              onTpsUpdate?.(Number(computedTps.toFixed(1)));
            } else {
              // 여전히 비정상적인 경우 전체 요청 시간으로 보정
              const fallbackDuration = (endTime - requestStartTime) / 1000;
              if (fallbackDuration > 0) {
                onTpsUpdate?.(Number((totalTokens / fallbackDuration).toFixed(1)));
              }
            }
          }
        }
      } catch (error: any) {
        if (error?.name !== "AbortError" && !signal?.aborted) {
          controller.error(error);
        }
      } finally {
        try {
          reader.releaseLock();
        } catch (_) {}
        try {
          controller.close();
        } catch (_) {}
      }
    },
  });

  return stream;
}
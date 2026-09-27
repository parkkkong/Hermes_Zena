import { Message } from "../messages/messages";
import { buildUrl } from "../../utils/buildUrl";

const HERMES_ZENA_URL = buildUrl("/hermes/zena/v1");

export async function getChatResponse(messages: Message[], apiKey: string, model: string = "qwen-27b") {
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
  model: string = "qwen-27b",
  signal?: AbortSignal
) {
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
      try {
        while (true) {
          if (signal?.aborted) break;
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split("\n");

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine || trimmedLine === "data: [DONE]") continue;

            if (trimmedLine.startsWith("data: ")) {
              try {
                const data = JSON.parse(trimmedLine.slice(6));
                const content = data.choices[0]?.delta?.content;
                if (content) {
                  controller.enqueue(content);
                }
              } catch (e) {
                // 파싱 에러 무시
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
import { Message } from "../messages/messages";
import { buildUrl } from "../../utils/buildUrl";

const LOCAL_LM_SERVER = buildUrl("/local_v1");
const DEFAULT_MODEL_NAME = "zena";

/**
 * LM Studio에서 현재 로드된 모델명을 자동으로 가져옵니다.
 */
async function getActiveModelName(): Promise<string> {
  try {
    const res = await fetch(`${LOCAL_LM_SERVER}/models`, { method: "GET" });
    if (res.ok) {
      const data = await res.json();
      // 데이터가 있고 첫 번째 모델 ID가 존재하면 반환
      if (data.data && data.data.length > 0) {
        return data.data[0].id;
      }
    }
  } catch (e) {
    console.warn("모델 자동 감지 실패, 기본 설정값을 사용합니다.", e);
  }
  return DEFAULT_MODEL_NAME;
}

export async function getChatResponse(messages: Message[], apiKey: string) {
  const modelName = await getActiveModelName();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(`${LOCAL_LM_SERVER}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: messages,
        stream: false,
        max_tokens: 1024,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`LM Studio API 요청 실패 (상태 코드: ${res.status})`);
    }

    const data = await res.json();
    return { message: data.choices[0]?.message?.content || "응답을 받지 못했습니다." };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getChatResponseStream(messages: Message[], apiKey: string) {
  const modelName = await getActiveModelName();
  const res = await fetch(`${LOCAL_LM_SERVER}/chat/completions`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    method: "POST",
    body: JSON.stringify({
      model: modelName,
      messages: messages,
      stream: true,
      max_tokens: 1024,
    }),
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
      } catch (error) {
        controller.error(error);
      } finally {
        reader.releaseLock();
        controller.close();
      }
    },
  });

  return stream;
}
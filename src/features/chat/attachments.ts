import { Message } from "../messages/messages";
import { buildUrl } from "../../utils/buildUrl";

export const MAX_ATTACHMENTS = 4;
export const DEFAULT_IMAGE_PROMPT = "이 이미지를 설명해 줘";
const MAX_SIDE = 1568; // 모델에 보내기 충분한 크기 (원본이 크면 토큰·시간만 늘어난다)
const HISTORY_IMAGE_TURNS = 2; // 이전 대화의 이미지는 최근 2개 메시지까지만 다시 보낸다

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("이미지를 읽지 못했어요."));
    reader.readAsDataURL(blob);
  });
}

/** 이미지(또는 화면 캡처 프레임)를 줄여 JPEG로 저장하고 URL을 돌려준다. */
export async function uploadImage(source: CanvasImageSource, width: number, height: number): Promise<string> {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지를 처리할 수 없어요.");
  // 투명 배경이 JPEG에서 검게 나오지 않도록 흰색으로 채운다
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  const res = await fetch(buildUrl("/api/attachments"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl: canvas.toDataURL("image/jpeg", 0.85) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) throw new Error(data.error || "이미지 업로드에 실패했어요.");
  return data.url;
}

/** 대화 기록의 images(URL)를 모델이 읽는 형식(content 배열 + data URL)으로 바꾼다. */
export async function toModelMessages(messages: Message[]) {
  const keep = new Set(
    messages
      .map((m, i) => (m.images?.length ? i : -1))
      .filter((i) => i >= 0)
      .slice(-HISTORY_IMAGE_TURNS)
  );
  return Promise.all(
    messages.map(async ({ role, content, images }, i) => {
      if (!images?.length) return { role, content };
      if (!keep.has(i)) return { role, content: `${content}\n(이전에 첨부한 이미지 ${images.length}장은 생략)` };
      const parts: Array<Record<string, unknown>> = [{ type: "text", text: content }];
      for (const url of images) {
        const res = await fetch(buildUrl(url));
        if (!res.ok) continue; // 지워진 파일은 건너뛴다
        parts.push({ type: "image_url", image_url: { url: await blobToDataUrl(await res.blob()) } });
      }
      return { role, content: parts };
    })
  );
}

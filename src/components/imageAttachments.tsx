import React, { useCallback, useRef, useState } from "react";
import { MAX_ATTACHMENTS, uploadImage } from "@/features/chat/attachments";
import { buildUrl } from "@/utils/buildUrl";

// 두 채팅창(워크스페이스, VRM)이 함께 쓰는 이미지 첨부: 붙여넣기(Win+Shift+S 캡처 포함), 끌어다 놓기

/** 글만 받는 모델 (solar: 게이트웨이 시험, coder: LM Studio 모델 정보) */
const TEXT_ONLY_MODEL = /solar|coder/i;

export function useImageAttachments() {
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const imagesRef = useRef<string[]>([]);

  const update = useCallback((next: string[]) => {
    imagesRef.current = next;
    setImages(next);
  }, []);

  const add = useCallback(
    async (upload: () => Promise<string>) => {
      setError("");
      setBusy((n) => n + 1);
      try {
        const url = await upload();
        if (imagesRef.current.length >= MAX_ATTACHMENTS) setError(`이미지는 ${MAX_ATTACHMENTS}장까지 보낼 수 있어요.`);
        else update([...imagesRef.current, url]);
      } catch (err: any) {
        setError(err?.message || "이미지를 첨부하지 못했어요.");
      } finally {
        setBusy((n) => n - 1);
      }
    },
    [update]
  );

  const addFiles = useCallback(
    (files: File[]) => {
      for (const file of files.filter((f) => f.type.startsWith("image/"))) {
        void add(async () => {
          const bitmap = await createImageBitmap(file);
          try {
            return await uploadImage(bitmap, bitmap.width, bitmap.height);
          } finally {
            bitmap.close();
          }
        });
      }
    },
    [add]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      addFiles(files);
    },
    [addFiles]
  );

  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes("Files")) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      addFiles(Array.from(e.dataTransfer.files));
    },
  };

  const remove = (index: number) => update(imagesRef.current.filter((_, i) => i !== index));

  /** 보낼 이미지를 꺼내고 입력창을 비운다 */
  const take = useCallback(() => {
    const current = imagesRef.current;
    update([]);
    setError("");
    return current;
  }, [update]);

  return { images, uploading: busy > 0, error, addFiles, handlePaste, dropHandlers, remove, take };
}

type Attachments = ReturnType<typeof useImageAttachments>;

/** 보내기 전 미리보기 + 안내 */
export function AttachmentPreview({ att, model }: { att: Attachments; model?: string }) {
  if (!att.images.length && !att.uploading && !att.error) return null;
  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      {att.images.map((url, i) => (
        <div key={url} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={buildUrl(url)} alt={`첨부 ${i + 1}`} className="w-[56px] h-[56px] object-cover rounded-[8px]" />
          <button
            type="button"
            onClick={() => att.remove(i)}
            aria-label="첨부 삭제"
            title="첨부 삭제"
            className="absolute top-[-6px] right-[-6px] w-[18px] h-[18px] rounded-[9999px] border-0 bg-[#000000cc] text-[#ffffff] text-[11px] leading-[18px] cursor-pointer p-0"
          >
            ✕
          </button>
        </div>
      ))}
      {att.uploading && <span className="text-[11.5px] opacity-70">올리는 중…</span>}
      {att.error && <span className="text-[11.5px] text-[#f87171]">{att.error}</span>}
      {att.images.length > 0 && model && TEXT_ONLY_MODEL.test(model) && (
        <span className="text-[11.5px] text-[#fbbf24]">이 모델은 이미지를 못 읽어요. gemma, qwen, gemini로 바꿔주세요.</span>
      )}
    </div>
  );
}

/** 말풍선 안에 첨부 이미지 표시 */
export function MessageImages({ images }: { images?: string[] }) {
  if (!images?.length) return null;
  return (
    <div className="flex flex-wrap gap-[6px] mb-[6px]">
      {images.map((url) => (
        <a key={url} href={buildUrl(url)} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={buildUrl(url)} alt="첨부 이미지" className="max-w-[220px] max-h-[160px] object-cover rounded-[10px] block" />
        </a>
      ))}
    </div>
  );
}

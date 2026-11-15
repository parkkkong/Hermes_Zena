import type { NextApiRequest, NextApiResponse } from "next";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ message: "Method Not Allowed" });
  }

  const { target } = req.body || {};

  try {
    // 1. RTX 5090 (Basalt 워커 노드) 언로드 요청
    if (target === "5090") {
      try {
        const basaltRes = await fetch("http://192.168.0.26:8080/v1/unload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
          signal: AbortSignal.timeout(4000),
        });

        if (basaltRes.ok) {
          const basaltData = await basaltRes.json();
          return res.status(200).json({
            success: true,
            target: "5090",
            message: "RTX 5090(Basalt) VRAM이 성공적으로 언로드되었습니다.",
            data: basaltData,
          });
        } else {
          const errorText = await basaltRes.text();
          return res.status(basaltRes.status).json({
            success: false,
            target: "5090",
            message: `5090 언로드 응답 오류: ${errorText}`,
          });
        }
      } catch (e: any) {
        console.warn("[Unload API] 5090 Basalt 언로드 실패:", e.message);
        return res.status(502).json({
          success: false,
          target: "5090",
          message: `RTX 5090 연결/언로드 실패: ${e.message}`,
        });
      }
    }

    // 2. RTX 3090 Ti (로컬 LM Studio) 언로드 (기본값 또는 target === "3090ti")
    let unloaded = false;
    try {
      const getRes = await fetch("http://127.0.0.1:1234/api/v1/models", {
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(1500),
      });
      if (getRes.ok) {
        const data = await getRes.json();
        if (Array.isArray(data.models)) {
          for (const m of data.models) {
            if (Array.isArray(m.loaded_instances)) {
              for (const inst of m.loaded_instances) {
                await fetch("http://127.0.0.1:1234/api/v1/models/unload", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ instance_id: inst.id }),
                  signal: AbortSignal.timeout(3000),
                });
                unloaded = true;
              }
            }
          }
        }
      }
    } catch (e) {
      // REST API 실패 시 CLI로 진행
    }

    // lms CLI로 전체 언로드 보장
    try {
      await execAsync("lms unload --all", { timeout: 4000 });
      unloaded = true;
    } catch (e) {
      // CLI 에러 무시
    }

    return res.status(200).json({
      success: true,
      target: "3090ti",
      message: "RTX 3090 Ti(LM Studio) VRAM이 성공적으로 언로드되었습니다.",
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: `언로드 실패: ${error.message}`,
    });
  }
}

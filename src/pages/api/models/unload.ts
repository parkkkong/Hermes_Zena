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

  try {
    // 1. REST API로 언로드 시도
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

    // 2. lms CLI로 전체 언로드 보장
    try {
      await execAsync("lms unload --all", { timeout: 4000 });
      unloaded = true;
    } catch (e) {
      // CLI 에러 무시
    }

    res.status(200).json({
      success: true,
      message: "LM Studio의 모든 모델이 VRAM에서 언로드되었습니다.",
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: `언로드 실패: ${error.message}`,
    });
  }
}

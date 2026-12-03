import type { NextApiRequest, NextApiResponse } from "next";
import { execFile } from "child_process";
import fs from "fs";

/**
 * 3090에 설치된 LoRA 목록 + 사용법(트리거·맞는 엔진·권장 강도).
 * /이미지! 엔진·LoRA 선택 질문이 이 목록으로 보기를 만든다.
 * direct_runner.py loras3090 → zenos_comfy3090_mcp.manage_3090_comfy(action="loras").
 */
const PYTHON = "D:\\GitHub\\zenos_b_setting\\.venv\\Scripts\\python.exe";
const RUNNER = "D:\\GitHub\\zenos_b_setting\\mcp\\direct_runner.py";
const CACHE_MS = 60_000;

let cache: { at: number; body: unknown } | null = null;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return res.status(200).json(cache.body);
  }
  if (!fs.existsSync(PYTHON) || !fs.existsSync(RUNNER)) {
    return res.status(500).json({ error: "zenos_b_setting runner not found", loras: [] });
  }

  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        PYTHON,
        [RUNNER, "loras3090", "{}"],
        { timeout: 30000, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } },
        (error, out) => (error ? reject(error) : resolve(out))
      );
    });
    const parsed = JSON.parse(stdout.trim());
    if (parsed?.error) {
      return res.status(500).json({ error: String(parsed.error), loras: [] });
    }
    const body = { loras: Array.isArray(parsed.loras) ? parsed.loras : [] };
    cache = { at: Date.now(), body };
    return res.status(200).json(body);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err), loras: [] });
  }
}

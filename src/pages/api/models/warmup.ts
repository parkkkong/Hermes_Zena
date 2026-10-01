import type { NextApiRequest, NextApiResponse } from "next";
import {
  getModelTargetFromConfig,
  isLmStudioModel,
} from "../../../server/lmStudio";
import { SYSTEM_PROMPT } from "../../../features/constants/systemPromptConstants";

type WarmupResponse = {
  isLmStudio: boolean;
  success: boolean;
  modelId?: string;
  message: string;
};

const HERMES_GATEWAY_URL = "http://localhost:8643/p/zena/v1/chat/completions";
const HERMES_API_KEY = "zena-local-api-key-2026";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<WarmupResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      isLmStudio: false,
      success: false,
      message: "Method Not Allowed",
    });
  }

  const { modelId, systemPrompt } = req.body;
  if (!modelId) {
    return res.status(400).json({
      isLmStudio: false,
      success: false,
      message: "modelId is required",
    });
  }

  const { target, provider } = getModelTargetFromConfig(modelId);
  const isLm = isLmStudioModel(modelId, target, provider);

  if (!isLm) {
    return res.status(200).json({
      isLmStudio: false,
      success: true,
      modelId,
      message: "외부 API 모델은 사전 캐시 워밍업이 필요하지 않습니다.",
    });
  }

  const promptToWarmup = (systemPrompt && typeof systemPrompt === "string") ? systemPrompt : SYSTEM_PROMPT;

  try {
    console.log(`[Warmup] 모델(${modelId}) 시스템 프롬프트 캐시 프리필 워밍업 시작...`);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const gatewayRes = await fetch(HERMES_GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${HERMES_API_KEY}`,
      },
      body: JSON.stringify({
        model: modelId,
        messages: [
          { role: "system", content: promptToWarmup },
          { role: "user", content: "시작" },
        ],
        max_tokens: 1,
        stream: false,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (gatewayRes.ok) {
      console.log(`[Warmup] 모델(${modelId}) 시스템 프롬프트 캐시 적재 완료!`);
      return res.status(200).json({
        isLmStudio: true,
        success: true,
        modelId,
        message: "모델 교체 및 시스템 프롬프트 캐시 준비 완료",
      });
    } else {
      const errText = await gatewayRes.text();
      console.warn(`[Warmup] 게이트웨이 응답 에러 (${gatewayRes.status}):`, errText);
      return res.status(200).json({
        isLmStudio: true,
        success: false,
        modelId,
        message: `워밍업 요청 실패 (${gatewayRes.status})`,
      });
    }
  } catch (error: any) {
    console.warn(`[Warmup] 워밍업 중 예외 (무시 가능):`, error.message);
    return res.status(200).json({
      isLmStudio: true,
      success: false,
      modelId,
      message: `워밍업 실패: ${error.message}`,
    });
  }
}

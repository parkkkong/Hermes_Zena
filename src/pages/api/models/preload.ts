import type { NextApiRequest, NextApiResponse } from "next";
import {
  getModelTargetFromConfig,
  resolveLmStudioModelKey,
  isLmStudioModel,
  getLoadedLmStudioModels,
  unloadAllLmStudioModels,
  loadLmStudioModel,
} from "../../../server/lmStudio";
import { resolveStrataPack, ensureStrataPackLoaded } from "../../../server/strata";

type PreloadResponse = {
  isLmStudio: boolean;
  isStrata?: boolean;
  status: "already_loaded" | "loaded" | "error" | "skipped";
  modelKey?: string;
  message: string;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PreloadResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      isLmStudio: false,
      status: "error",
      message: "Method Not Allowed",
    });
  }

  const { modelId } = req.body;
  if (!modelId) {
    return res.status(400).json({
      isLmStudio: false,
      status: "error",
      message: "modelId is required",
    });
  }

  const { target, provider } = getModelTargetFromConfig(modelId);
  const strataPack = resolveStrataPack(modelId, target, provider);
  if (strataPack) {
    try {
      const result = await ensureStrataPackLoaded(strataPack);
      return res.status(result.ok ? 200 : 500).json({
        isLmStudio: false,
        isStrata: true,
        status: result.status,
        modelKey: result.model || strataPack,
        message: result.message,
      });
    } catch (error: any) {
      console.error("[Preload/Strata] 오류 발생:", error);
      return res.status(500).json({
        isLmStudio: false,
        isStrata: true,
        status: "error",
        modelKey: strataPack,
        message: `Strata 팩 전환 중 예외 발생: ${error.message}`,
      });
    }
  }

  const isLm = isLmStudioModel(modelId, target, provider);

  if (!isLm) {
    return res.status(200).json({
      isLmStudio: false,
      status: "skipped",
      message: "외부 API 모델(OpenRouter, Solar 등)은 사전 로드가 필요하지 않습니다.",
    });
  }

  const modelKey = resolveLmStudioModelKey(modelId, target);

  try {
    // 1. 현재 로드된 모델 목록 확인
    const loadedList = await getLoadedLmStudioModels();
    const lowerKey = modelKey.toLowerCase();
    const lowerId = modelId.toLowerCase();

    const isAlreadyLoaded = loadedList.some((lm) => {
      const lmId = lm.id.toLowerCase();
      const lmName = lm.name.toLowerCase();
      return (
        lmId === lowerKey ||
        lmId.includes(lowerKey) ||
        lowerKey.includes(lmId) ||
        lmName.includes(lowerId)
      );
    });

    if (isAlreadyLoaded) {
      return res.status(200).json({
        isLmStudio: true,
        status: "already_loaded",
        modelKey,
        message: `이미 대상 모델(${modelKey})이 VRAM에 로드되어 있습니다. 즉시 대화가 가능합니다.`,
      });
    }

    // 2. 다른 모델이 로드되어 있다면 충돌 방지를 위해 먼저 언로드
    if (loadedList.length > 0) {
      const unloadedNames = loadedList.map((m) => m.name).join(", ");
      console.log(`[Preload] 다른 모델 언로드 중: ${unloadedNames}`);
      await unloadAllLmStudioModels(loadedList);
      // VRAM 메모리 반환 대기 (1.5초)
      await new Promise((r) => setTimeout(r, 1500));
    }

    // 3. 대상 모델 VRAM 로드 실행
    const result = await loadLmStudioModel(modelKey);

    if (result.success) {
      return res.status(200).json({
        isLmStudio: true,
        status: "loaded",
        modelKey,
        message: `앱 시작 시 모델(${modelKey})을 VRAM에 사전 로드 완료했습니다.`,
      });
    } else {
      return res.status(200).json({
        isLmStudio: true,
        status: "error",
        modelKey,
        message: `사전 로드 실패: ${result.message}`,
      });
    }
  } catch (error: any) {
    console.error("[Preload] 오류 발생:", error);
    return res.status(500).json({
      isLmStudio: true,
      status: "error",
      modelKey,
      message: `사전 로드 중 예외 발생: ${error.message}`,
    });
  }
}

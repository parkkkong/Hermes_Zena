import type { NextApiRequest, NextApiResponse } from "next";
import {
  getModelTargetFromConfig,
  resolveLmStudioModelKey,
  isLmStudioModel,
  getLoadedLmStudioModels,
  unloadAllLmStudioModels,
} from "../../../server/lmStudio";

type PrepareResponse = {
  isLmStudio: boolean;
  needWait: boolean;
  waitSeconds: number;
  action: "none" | "already_loaded" | "unloaded" | "error";
  unloadedModels?: string[];
  message: string;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PrepareResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      isLmStudio: false,
      needWait: false,
      waitSeconds: 0,
      action: "error",
      message: "Method Not Allowed",
    });
  }

  const { modelId } = req.body;
  if (!modelId) {
    return res.status(400).json({
      isLmStudio: false,
      needWait: false,
      waitSeconds: 0,
      action: "error",
      message: "modelId is required",
    });
  }

  const { target, provider } = getModelTargetFromConfig(modelId);
  const isLm = isLmStudioModel(modelId, target, provider);

  if (!isLm) {
    return res.status(200).json({
      isLmStudio: false,
      needWait: false,
      waitSeconds: 0,
      action: "none",
      message: "외부 API 모델입니다. 대기 없이 즉시 호출합니다.",
    });
  }

  const modelKey = resolveLmStudioModelKey(modelId, target);
  const lowerKey = modelKey.toLowerCase();
  const lowerId = modelId.toLowerCase();

  try {
    // 1. 현재 LM Studio에 로드되어 있는 모델 인스턴스 확인
    const loadedModels = await getLoadedLmStudioModels();

    // 케이스 1: 현재 로딩된 모델이 없는 경우
    if (loadedModels.length === 0) {
      return res.status(200).json({
        isLmStudio: true,
        needWait: false,
        waitSeconds: 0,
        action: "none",
        message: "로딩된 기존 모델이 없습니다. 즉시 새 모델을 로드합니다.",
      });
    }

    // 케이스 2: 이미 로드된 모델이 이번에 요청하려는 모델과 동일한 경우
    const isTargetAlreadyLoaded = loadedModels.some((lm) => {
      const lmId = lm.id.toLowerCase();
      const lmName = lm.name.toLowerCase();
      return (
        lmId === lowerKey ||
        lmId.includes(lowerKey) ||
        lowerKey.includes(lmId) ||
        lmName.includes(lowerId)
      );
    });

    if (isTargetAlreadyLoaded) {
      return res.status(200).json({
        isLmStudio: true,
        needWait: false,
        waitSeconds: 0,
        action: "already_loaded",
        message: `이미 대상 모델(${loadedModels.map((m) => m.name).join(", ")})이 VRAM에 로드되어 있습니다.`,
      });
    }

    // 케이스 3: 다른 모델이 VRAM에 로드되어 있는 경우 -> 언로드 수행!
    const unloadedNames = loadedModels.map((m) => m.name);
    await unloadAllLmStudioModels(loadedModels);

    return res.status(200).json({
      isLmStudio: true,
      needWait: true,
      waitSeconds: 2,
      action: "unloaded",
      unloadedModels: unloadedNames,
      message: `기존 모델(${unloadedNames.join(", ")})을 VRAM에서 언로드했습니다. 안전한 메모리 정리를 위해 2초 후 호출합니다.`,
    });
  } catch (error: any) {
    console.error("LM Studio prepare error:", error);
    return res.status(200).json({
      isLmStudio: true,
      needWait: false,
      waitSeconds: 0,
      action: "error",
      message: "상태 확인 중 오류가 발생하여 즉시 호출을 시도합니다.",
    });
  }
}

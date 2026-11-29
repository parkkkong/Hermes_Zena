import { Configuration, OpenAIApi } from "openai";
import type { NextApiRequest, NextApiResponse } from "next";
import { getHermesProfileForModel, isFastLocalModel } from "@/features/chat/openAiChat";
import { HermesProfileOverride } from "@/types/workspace";

type Data = {
  message: string;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  const apiKey = req.body.apiKey || process.env.OPEN_AI_KEY;

  if (!apiKey) {
    res
      .status(400)
      .json({ message: "APIキー가 잘못되었거나 설정되지 않았습니다." });
    return;
  }

  // Hermes API 사용 여부 확인
  const isLmStudio = apiKey === "zena-local-api-key-2026" || apiKey === "zena-local-key" || apiKey === "lm-studio";

  const model = req.body.model || "solar";
  const profileOverride = req.body.profileOverride as HermesProfileOverride | undefined;
  const profile = getHermesProfileForModel(model, profileOverride || "auto");
  const LOCAL_LM_SERVER = `http://localhost:8643/p/${profile}/v1`;

  const configuration = new Configuration({
    apiKey: apiKey,
    basePath: isLmStudio ? LOCAL_LM_SERVER : undefined,
  });

  // OpenAI SDK 3.x 버전에서는 basePath가 configuration에 포함됨
  const openai = new OpenAIApi(configuration);

  try {
    const { data } = await openai.createChatCompletion({
      model: isLmStudio ? model : "gpt-3.5-turbo",
      messages: req.body.messages,
      temperature: isFastLocalModel(model) ? 0.25 : 0.4,
    });

    const [aiRes] = data.choices;
    const message = aiRes.message?.content || "응답을 생성하지 못했습니다.";

    res.status(200).json({ message: message });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "AI 응답 중 오류가 발생했습니다." });
  }
}

import type { NextApiRequest, NextApiResponse } from "next";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

type Data = {
  audio: string;
};

const RVC_SERVER_URL = process.env.RVC_SERVER_URL || "http://127.0.0.1:8002";
const RVC_ENABLED = process.env.RVC_ENABLED !== "false";
const RVC_INDEX_RATE = Number(process.env.RVC_INDEX_RATE) || 0.7;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data | { error: string }>
) {
  const message = req.body.message;
  const pitchVal = Number(req.body.pitch) || 0;
  const rateVal = Number(req.body.rate) || 0;

  if (!message || typeof message !== "string" || !message.trim()) {
    res.status(400).json({ error: "Message is required" });
    return;
  }

  try {
    const pitchStr = pitchVal >= 0 ? `+${pitchVal}%` : `${pitchVal}%`;
    const rateStr = rateVal >= 0 ? `+${rateVal}%` : `${rateVal}%`;

    // 1. Edge TTS로 베이스 음성 생성
    const tts = new MsEdgeTTS();
    await tts.setMetadata(
      "ko-KR-SunHiNeural",
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );

    const streamResult = tts.toStream(message, {
      pitch: pitchStr,
      rate: rateStr,
    });
    const audioStream = streamResult.audioStream;
    const chunks: Buffer[] = [];

    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });
      audioStream.on("end", () => {
        resolve();
      });
      audioStream.on("error", (err: any) => {
        console.error("[TTS] Edge-TTS stream error:", err);
        reject(err);
      });
    });

    const edgeAudioBuffer = Buffer.concat(chunks);

    // 2. RVC 변환 시도 (활성화된 경우)
    if (RVC_ENABLED) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000); // 10초 타임아웃

        const rvcRes = await fetch(
          `${RVC_SERVER_URL}/convert?pitch=${pitchVal}&index_rate=${RVC_INDEX_RATE}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "audio/mpeg",
            },
            body: edgeAudioBuffer,
            signal: controller.signal,
          }
        );
        clearTimeout(timeoutId);

        if (rvcRes.ok) {
          const rvcArrayBuffer = await rvcRes.arrayBuffer();
          const rvcBuffer = Buffer.from(rvcArrayBuffer);
          const base64Audio = rvcBuffer.toString("base64");
          const dataUrl = `data:audio/wav;base64,${base64Audio}`;
          console.log(
            `[TTS] RVC conversion successful (${edgeAudioBuffer.length}B -> ${rvcBuffer.length}B)`
          );
          res.status(200).json({ audio: dataUrl });
          return;
        } else {
          console.warn(
            `[TTS] RVC server returned status ${rvcRes.status}, falling back to Edge-TTS`
          );
        }
      } catch (rvcErr: any) {
        console.warn(
          "[TTS] RVC server unavailable or timed out, falling back to Edge-TTS:",
          rvcErr.message || rvcErr
        );
      }
    }

    // 3. Fallback: 순수 Edge-TTS 오디오 반환
    const base64Audio = edgeAudioBuffer.toString("base64");
    const dataUrl = `data:audio/mp3;base64,${base64Audio}`;

    res.status(200).json({ audio: dataUrl });
  } catch (error) {
    console.error("TTS Pipeline Error:", error);
    res.status(500).json({ error: "TTS Generation Failed" });
  }
}

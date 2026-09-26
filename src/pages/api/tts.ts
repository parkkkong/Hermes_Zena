import type { NextApiRequest, NextApiResponse } from "next";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

type Data = {
  audio: string;
};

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
    console.log("[TTS] audioStream obtained:", typeof audioStream, !!audioStream);
    const chunks: Buffer[] = [];

    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer) => {
        console.log("[TTS] received chunk:", chunk.length);
        chunks.push(chunk);
      });
      audioStream.on("end", () => {
        console.log("[TTS] audioStream end, chunks:", chunks.length);
        resolve();
      });
      audioStream.on("error", (err: any) => {
        console.error("[TTS] audioStream error:", err);
        reject(err);
      });
    });

    const audioBuffer = Buffer.concat(chunks);
    console.log("[TTS] final buffer length:", audioBuffer.length);
    const base64Audio = audioBuffer.toString("base64");
    const dataUrl = `data:audio/mp3;base64,${base64Audio}`;

    res.status(200).json({ audio: dataUrl });
  } catch (error) {
    console.error("Edge TTS Error:", error);
    res.status(500).json({ error: "TTS Generation Failed" });
  }
}

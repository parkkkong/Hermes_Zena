import type { NextApiRequest, NextApiResponse } from "next";
import { TextToSpeechClient } from "@google-cloud/text-to-speech";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { cleanTtsSpeech } from "@/utils/textSanitizer";
import path from "path";
import fs from "fs";
import { spawn } from "child_process";

type Data = {
  audio: string;
};

const RVC_SERVER_URL = process.env.RVC_SERVER_URL || "http://127.0.0.1:8002";
const RVC_ENABLED = process.env.RVC_ENABLED !== "false";
const RVC_INDEX_RATE = Number(process.env.RVC_INDEX_RATE) || 0.7;
const GCP_TTS_VOICE = process.env.GCP_TTS_VOICE || "ko-KR-Chirp3-HD-Aoede";
const STRATA_SERVER_URL = (process.env.STRATA3090_URL || "http://127.0.0.1:8081").replace(/\/$/, "");

let rvcStartPromise: Promise<boolean> | null = null;

async function isStrataLoaded(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${STRATA_SERVER_URL}/v1/status`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.loaded);
  } catch {
    return false;
  }
}

async function isRvcHealthy(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1000);
    const res = await fetch(`${RVC_SERVER_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureRvcServerRunning(): Promise<boolean> {
  if (await isRvcHealthy()) return true;
  if (rvcStartPromise) return rvcStartPromise;

  rvcStartPromise = (async () => {
    try {
      const rootDir = process.cwd();
      const pythonExe = path.resolve(rootDir, ".venv", "Scripts", "python.exe");
      const rvcScript = path.resolve(rootDir, "scripts", "rvc_server.py");
      if (!fs.existsSync(pythonExe) || !fs.existsSync(rvcScript)) {
        console.warn(`[TTS] Cannot auto-start RVC: missing ${pythonExe} or ${rvcScript}`);
        return false;
      }

      const rvcPort = new URL(RVC_SERVER_URL).port || "8002";
      console.log(`[TTS] Auto-starting RVC server on port ${rvcPort}...`);
      const child = spawn(pythonExe, [rvcScript, "--port", rvcPort], {
        cwd: rootDir,
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.unref();

      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 400));
        if (await isRvcHealthy()) {
          console.log(`[TTS] RVC server ready on port ${rvcPort}.`);
          return true;
        }
      }
      console.warn(`[TTS] RVC server auto-start timed out on port ${rvcPort}.`);
      return false;
    } catch (e: any) {
      console.warn("[TTS] RVC server auto-start failed:", e?.message || e);
      return false;
    } finally {
      rvcStartPromise = null;
    }
  })();

  return rvcStartPromise;
}

// Google Cloud Text-to-Speech 클라이언트 싱글톤 인스턴스
let gcpClient: TextToSpeechClient | null = null;

function getGoogleTTSClient(): TextToSpeechClient | null {
  if (gcpClient) return gcpClient;

  // 1. 환경변수 확인
  let keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyPath || !fs.existsSync(keyPath)) {
    // 2. 워크스페이스 루트의 google-tts-key.json 확인
    const candidatePath = path.resolve(process.cwd(), "google-tts-key.json");
    if (fs.existsSync(candidatePath)) {
      keyPath = candidatePath;
    }
  }

  if (keyPath && fs.existsSync(keyPath)) {
    try {
      gcpClient = new TextToSpeechClient({ keyFilename: keyPath });
      console.log(`[TTS] Google Cloud TTS initialized with key: ${keyPath}`);
    } catch (e: any) {
      console.error("[TTS] Failed to initialize Google TTS client:", e.message || e);
    }
  }

  return gcpClient;
}

// 1. Google Cloud Chirp 3 HD 기반 고품질 오디오 생성 (WAV LINEAR16, 24kHz)
async function generateGoogleTTS(message: string, speakingRate: number = 1.0): Promise<Buffer | null> {
  const client = getGoogleTTSClient();
  if (!client) return null;

  try {
    const [response] = await client.synthesizeSpeech({
      input: { text: message },
      voice: {
        languageCode: "ko-KR",
        name: GCP_TTS_VOICE,
      },
      audioConfig: {
        audioEncoding: "LINEAR16",
        sampleRateHertz: 24000,
        speakingRate: speakingRate,
      },
    });

    if (response.audioContent && response.audioContent.length > 0) {
      return Buffer.from(response.audioContent as Uint8Array);
    }
  } catch (error: any) {
    console.warn(`[TTS] Google TTS failed (${GCP_TTS_VOICE}):`, error.message || error);
  }
  return null;
}

// 2. 비상 Fallback용 Edge-TTS 오디오 생성 (MP3)
async function generateEdgeTTS(message: string, pitchVal: number, rateVal: number): Promise<Buffer> {
  const pitchStr = pitchVal >= 0 ? `+${pitchVal}%` : `${pitchVal}%`;
  const rateStr = rateVal >= 0 ? `+${rateVal}%` : `${rateVal}%`;

  const tts = new MsEdgeTTS();
  await tts.setMetadata("ko-KR-SunHiNeural", OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const streamResult = tts.toStream(message, {
    pitch: pitchStr,
    rate: rateStr,
  });
  const audioStream = streamResult.audioStream;
  const chunks: Buffer[] = [];

  return new Promise<Buffer>((resolve, reject) => {
    audioStream.on("data", (chunk: Buffer) => chunks.push(chunk));
    audioStream.on("end", () => resolve(Buffer.concat(chunks)));
    audioStream.on("error", (err: any) => {
      console.error("[TTS] Edge-TTS stream error:", err);
      reject(err);
    });
  });
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data | { error: string }>
) {
  const rawMessage = req.body.message;
  const pitchVal = Number(req.body.pitch) || 0;
  const rateVal = Number(req.body.rate) || 0;

  if (!rawMessage || typeof rawMessage !== "string" || !rawMessage.trim()) {
    res.status(400).json({ error: "Message is required" });
    return;
  }

  // TTS 발화용 텍스트 최종 정제 (물결표, 느낌표, ㅋㅋㅋ/ㅎㅎㅎ, 이모지 제거 및 ZENA -> '제나' 발음 치환)
  const message = cleanTtsSpeech(rawMessage);
  if (!message) {
    res.status(200).json({ audio: "" });
    return;
  }

  try {
    let sourceAudioBuffer: Buffer | null = null;
    let isWavFormat = false;

    // 1단계: Google Cloud TTS (Chirp 3: HD) 우선 시도
    // rateVal(-50 ~ +50)을 Google TTS speakingRate(0.25 ~ 4.0, 기본 1.0)로 정규화 매핑
    const speakingRate = Math.max(0.25, Math.min(4.0, 1.0 + rateVal / 100));
    sourceAudioBuffer = await generateGoogleTTS(message, speakingRate);
    if (sourceAudioBuffer) {
      isWavFormat = true;
      console.log(`[TTS] Google Chirp 3 HD audio generated (${sourceAudioBuffer.length} bytes, 24kHz WAV)`);
    } else {
      console.warn("[TTS] Google Cloud TTS unavailable, falling back to Edge-TTS");
      sourceAudioBuffer = await generateEdgeTTS(message, pitchVal, rateVal);
      isWavFormat = false;
    }

    // 2단계: 로컬 RVC 음색 변환 시도 (Strata 3090 로드 중이면 RAM/VRAM 보호를 위해 건너뛰고, 미로드 시 필요하면 자동 기동)
    if (RVC_ENABLED) {
      const strataActive = await isStrataLoaded();
      if (strataActive) {
        console.log("[TTS] Strata 3090 is loaded — skipping RVC to protect VRAM/RAM, using clean source audio.");
      } else if (await ensureRvcServerRunning()) {
        const maxRetries = 2;
        let lastErrorMsg = "";

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 25000); // 콜드스타트 lazy-load 고려 25초 타임아웃

            const contentType = isWavFormat ? "audio/wav" : "audio/mpeg";
            const rvcRes = await fetch(
              `${RVC_SERVER_URL}/convert?pitch=${pitchVal}&index_rate=${RVC_INDEX_RATE}`,
              {
                method: "POST",
                headers: {
                  "Content-Type": contentType,
                },
                body: sourceAudioBuffer,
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
                `[TTS] RVC conversion successful (${sourceAudioBuffer.length}B -> ${rvcBuffer.length}B, pitch: ${pitchVal}${attempt > 1 ? `, retry: ${attempt}` : ""})`
              );
              res.status(200).json({ audio: dataUrl });
              return;
            } else {
              lastErrorMsg = `status ${rvcRes.status}`;
              console.warn(`[TTS] RVC server returned status ${rvcRes.status} (attempt ${attempt}/${maxRetries})`);
            }
          } catch (rvcErr: any) {
            lastErrorMsg = rvcErr.message || String(rvcErr);
            console.warn(`[TTS] RVC attempt ${attempt}/${maxRetries} failed: ${lastErrorMsg}`);
          }

          // 1차 실패 시 서버 초기화 대기를 위해 700ms 딜레이 후 2회차 재시도
          if (attempt < maxRetries) {
            await new Promise((resolve) => setTimeout(resolve, 700));
          }
        }

        console.warn(`[TTS] RVC unavailable after ${maxRetries} attempts (${lastErrorMsg}), falling back to clean source audio`);
      }
    }

    // 3단계: RVC 미적용 또는 실패 시 고음질 소스 오디오(Google Chirp3 또는 Edge-TTS) 직접 반환
    const mimeType = isWavFormat ? "audio/wav" : "audio/mp3";
    const base64Audio = sourceAudioBuffer.toString("base64");
    const dataUrl = `data:${mimeType};base64,${base64Audio}`;

    res.status(200).json({ audio: dataUrl });
  } catch (error) {
    console.error("TTS Pipeline Error:", error);
    res.status(500).json({ error: "TTS Generation Failed" });
  }
}

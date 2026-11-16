import { LipSyncAnalyzeResult } from "./lipSyncAnalyzeResult";

const TIME_DOMAIN_DATA_LENGTH = 2048;

export class LipSync {
  public readonly audio: AudioContext;
  public readonly analyser: AnalyserNode;
  public readonly gainNode: GainNode;
  public readonly timeDomainData: Float32Array;
  private currentSource: AudioBufferSourceNode | null = null;

  public constructor(audio: AudioContext) {
    this.audio = audio;

    // 볼륨 조절용 GainNode 생성 및 Destination 바인딩
    this.gainNode = audio.createGain();
    const savedVol = typeof window !== "undefined" ? localStorage.getItem("zena_tts_volume") : null;
    const initialVol = savedVol !== null ? Number(savedVol) : 70;
    this.gainNode.gain.value = Math.max(0, Math.min(1, initialVol / 100));
    this.gainNode.connect(this.audio.destination);

    this.analyser = audio.createAnalyser();
    this.timeDomainData = new Float32Array(TIME_DOMAIN_DATA_LENGTH);
  }

  /**
   * TTS 재생 볼륨 조절 (0 ~ 100 %)
   */
  public setVolume(volumePercent: number): void {
    if (this.gainNode) {
      const normalized = Math.max(0, Math.min(1, volumePercent / 100));
      this.gainNode.gain.setValueAtTime(normalized, this.audio.currentTime);
    }
  }

  public update(): LipSyncAnalyzeResult {
    this.analyser.getFloatTimeDomainData(this.timeDomainData);

    let volume = 0.0;
    for (let i = 0; i < TIME_DOMAIN_DATA_LENGTH; i++) {
      volume = Math.max(volume, Math.abs(this.timeDomainData[i]));
    }

    // cook
    volume = 1 / (1 + Math.exp(-45 * volume + 5));
    if (volume < 0.1) volume = 0;

    return {
      volume,
    };
  }

  public async playFromArrayBuffer(buffer: ArrayBuffer, onEnded?: () => void) {
    this.stop();

    if (this.audio.state === "suspended") {
      try {
        await this.audio.resume();
      } catch (err) {
        console.warn("[LipSync] AudioContext resume failed:", err);
      }
    }

    const audioBuffer = await this.audio.decodeAudioData(buffer.slice(0));

    const bufferSource = this.audio.createBufferSource();
    bufferSource.buffer = audioBuffer;

    bufferSource.connect(this.gainNode);
    bufferSource.connect(this.analyser);
    this.currentSource = bufferSource;

    const handleEnded = () => {
      if (this.currentSource === bufferSource) {
        this.currentSource = null;
      }
      onEnded?.();
    };

    bufferSource.addEventListener("ended", handleEnded);
    bufferSource.start();
  }

  public stop(): void {
    if (this.currentSource) {
      try {
        this.currentSource.stop();
        this.currentSource.disconnect();
      } catch (_) {
        // 이미 중지되었거나 분리된 경우 예외 무시
      }
      this.currentSource = null;
    }
    this.timeDomainData.fill(0);
  }

  public async playFromURL(url: string, onEnded?: () => void) {
    const res = await fetch(url);
    const buffer = await res.arrayBuffer();
    this.playFromArrayBuffer(buffer, onEnded);
  }
}


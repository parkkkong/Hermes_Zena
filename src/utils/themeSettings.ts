// Global theme and identity settings for ZENA AI OS

export type ThemeMode = "dsh-dark" | "dsh-pastel" | "classic-dark";
export type SpeechStyle = "tsundere" | "cute" | "queen";

export interface GlobalSettings {
  themeColor: string; // Hex color (default: #ff5c8a)
  themeMode: ThemeMode; // DSH Dark, DSH Pastel, Classic Dark
  speechStyle: SpeechStyle; // 츤데레, 귀요미, 광녀(시크)
  agentName: string;  // Default: ZENA
  userName: string;   // Default: ZenAbyss
  gpuEndpoint: string; // Default: http://localhost:8000
  ttsVolume: number;  // Default: 70 (0 ~ 100 %)
  smalltalkEnabled?: boolean; // Default: true (혼잣말 모드 On/Off)
  smalltalkInterval?: "frequent" | "normal" | "rare"; // Default: "frequent" (자주: 2분 / 보통: 5분 / 드물게: 20분)
}

export const DEFAULT_SETTINGS: GlobalSettings = {
  themeColor: "#ff5c8a",
  themeMode: "dsh-dark",
  speechStyle: "tsundere",
  agentName: "ZENA",
  userName: "ZenAbyss",
  gpuEndpoint: "http://localhost:8000",
  ttsVolume: 70,
  smalltalkEnabled: true,
  smalltalkInterval: "frequent",
};

export const COLOR_PRESETS = [
  { name: "시그니처 핑크", hex: "#ff5c8a", sub: "#ffa3c0" },
  { name: "DSH 블루", hex: "#5f7cf5", sub: "#8fa6ff" },
  { name: "사이버 시안", hex: "#00f0ff", sub: "#7ceeff" },
  { name: "네온 민트", hex: "#3ddc97", sub: "#8ef7c7" },
  { name: "로열 바이올렛", hex: "#a855f7", sub: "#d8b4fe" },
  { name: "선셋 골드", hex: "#ffb703", sub: "#fed578" },
];

export const THEME_PRESETS: Array<{ id: ThemeMode; name: string; icon: string; desc: string }> = [
  { id: "dsh-dark", name: "다크 글래스", icon: "🌙", desc: "은은하게 비치는 반투명 유리 질감의 어두운 다크 테마" },
  { id: "dsh-pastel", name: "라이트 파스텔", icon: "🌸", desc: "메뉴와 대화창이 통일된 화사한 파스텔 라이트 테마" },
  { id: "classic-dark", name: "클래식 다크", icon: "🖤", desc: "군더더기 없이 깔끔하고 선명한 전형적 다크 모드" },
];

export const SPEECH_STYLE_PRESETS: Array<{ id: SpeechStyle; name: string; icon: string; desc: string }> = [
  { id: "tsundere", name: "츤데레 모드", icon: "💢", desc: "투덜거리지만 세심하게 챙겨주는 매력" },
  { id: "cute", name: "귀요미 모드", icon: "💕", desc: "애교 가득하고 심쿵 사랑스러운 말투" },
  { id: "queen", name: "광녀/시크 모드", icon: "👑", desc: "도도하고 쿨한 직설적 반말" },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleanHex = hex.replace("#", "");
  if (cleanHex.length === 3) {
    const r = parseInt(cleanHex[0] + cleanHex[0], 16);
    const g = parseInt(cleanHex[1] + cleanHex[1], 16);
    const b = parseInt(cleanHex[2] + cleanHex[2], 16);
    return { r, g, b };
  } else if (cleanHex.length === 6) {
    const r = parseInt(cleanHex.substring(0, 2), 16);
    const g = parseInt(cleanHex.substring(2, 4), 16);
    const b = parseInt(cleanHex.substring(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof window === "undefined" || !document?.documentElement) return;
  const root = document.documentElement;
  const body = document.body;

  root.setAttribute("data-theme", mode);

  if (mode === "dsh-dark") {
    body.setAttribute("data-ds-dark-theme", "true");
    body.removeAttribute("data-ds-pastel-theme");
  } else if (mode === "dsh-pastel") {
    body.removeAttribute("data-ds-dark-theme");
    body.setAttribute("data-ds-pastel-theme", "true");
  } else {
    // classic-dark
    body.removeAttribute("data-ds-dark-theme");
    body.removeAttribute("data-ds-pastel-theme");
  }
}

export function applyThemeColor(hex: string): void {
  if (typeof window === "undefined" || !document?.documentElement) return;

  const rgb = hexToRgb(hex);
  if (!rgb) return;

  const root = document.documentElement;
  root.style.setProperty("--zena-pink", hex);
  root.style.setProperty("--zena-pink-rgb", `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  root.style.setProperty("--zena-pink-glow", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.35)`);
  root.style.setProperty("--zena-pink-bg", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`);
  root.style.setProperty("--zena-pink-border", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.45)`);
  
  // Slightly lighter variant for sub accents
  const subR = Math.min(255, Math.round(rgb.r + (255 - rgb.r) * 0.4));
  const subG = Math.min(255, Math.round(rgb.g + (255 - rgb.g) * 0.4));
  const subB = Math.min(255, Math.round(rgb.b + (255 - rgb.b) * 0.4));
  const subHex = `#${subR.toString(16).padStart(2, "0")}${subG.toString(16).padStart(2, "0")}${subB.toString(16).padStart(2, "0")}`;
  root.style.setProperty("--zena-pink-sub", subHex);
}

export function loadGlobalSettings(): GlobalSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;

  try {
    const themeColor = localStorage.getItem("zena_theme_color") || DEFAULT_SETTINGS.themeColor;
    const themeMode = (localStorage.getItem("zena_theme_mode") as ThemeMode) || DEFAULT_SETTINGS.themeMode;
    const speechStyle = (localStorage.getItem("zena_speech_style") as SpeechStyle) || DEFAULT_SETTINGS.speechStyle;
    const agentName = localStorage.getItem("zena_agent_name") || DEFAULT_SETTINGS.agentName;
    const userName = localStorage.getItem("zena_user_name") || DEFAULT_SETTINGS.userName;
    const gpuEndpoint = localStorage.getItem("zena_gpu_endpoint") || DEFAULT_SETTINGS.gpuEndpoint;
    const rawVolume = localStorage.getItem("zena_tts_volume");
    const ttsVolume = rawVolume !== null ? Math.max(0, Math.min(100, Number(rawVolume))) : DEFAULT_SETTINGS.ttsVolume;
    const rawSmalltalkEnabled = localStorage.getItem("zena_smalltalk_enabled");
    const smalltalkEnabled = rawSmalltalkEnabled !== null ? rawSmalltalkEnabled === "true" : (DEFAULT_SETTINGS.smalltalkEnabled ?? true);
    const rawSmalltalkInterval = localStorage.getItem("zena_smalltalk_interval") as "frequent" | "normal" | "rare";
    const smalltalkInterval = (rawSmalltalkInterval === "frequent" || rawSmalltalkInterval === "normal" || rawSmalltalkInterval === "rare") ? rawSmalltalkInterval : (DEFAULT_SETTINGS.smalltalkInterval ?? "frequent");

    return { themeColor, themeMode, speechStyle, agentName, userName, gpuEndpoint, ttsVolume, smalltalkEnabled, smalltalkInterval };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveGlobalSettings(settings: Partial<GlobalSettings>): GlobalSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;

  try {
    const current = loadGlobalSettings();
    const updated: GlobalSettings = { ...current, ...settings };

    if (settings.themeColor) {
      localStorage.setItem("zena_theme_color", updated.themeColor);
      applyThemeColor(updated.themeColor);
    }
    if (settings.themeMode) {
      localStorage.setItem("zena_theme_mode", updated.themeMode);
      applyThemeMode(updated.themeMode);
    }
    if (settings.speechStyle) {
      localStorage.setItem("zena_speech_style", updated.speechStyle);
      try {
        (window as any).__zenaConfig = {
          ...(window as any).__zenaConfig,
          speechStyle: updated.speechStyle,
        };
      } catch (_) {}
    }
    if (settings.agentName) {
      localStorage.setItem("zena_agent_name", updated.agentName);
      try {
        (window as any).__zenaConfig = {
          ...(window as any).__zenaConfig,
          avatarName: updated.agentName,
        };
      } catch (_) {}
    }
    if (settings.userName) {
      localStorage.setItem("zena_user_name", updated.userName);
    }
    if (settings.gpuEndpoint) {
      localStorage.setItem("zena_gpu_endpoint", updated.gpuEndpoint);
    }
    if (settings.ttsVolume !== undefined) {
      localStorage.setItem("zena_tts_volume", String(updated.ttsVolume));
    }
    if (settings.smalltalkEnabled !== undefined) {
      localStorage.setItem("zena_smalltalk_enabled", String(updated.smalltalkEnabled));
    }
    if (settings.smalltalkInterval !== undefined) {
      localStorage.setItem("zena_smalltalk_interval", updated.smalltalkInterval ?? "frequent");
    }

    return updated;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

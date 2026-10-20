// Global theme and identity settings for ZENA AI OS

export interface GlobalSettings {
  themeColor: string; // Hex color (default: #ff5c8a)
  agentName: string;  // Default: ZENA
  userName: string;   // Default: ZenAbyss
  gpuEndpoint: string; // Default: http://localhost:8000
}

export const DEFAULT_SETTINGS: GlobalSettings = {
  themeColor: "#ff5c8a",
  agentName: "ZENA",
  userName: "ZenAbyss",
  gpuEndpoint: "http://localhost:8000",
};

export const COLOR_PRESETS = [
  { name: "시그니처 핑크", hex: "#ff5c8a", sub: "#ffa3c0" },
  { name: "사이버 시안", hex: "#00f0ff", sub: "#7ceeff" },
  { name: "네온 민트", hex: "#3ddc97", sub: "#8ef7c7" },
  { name: "로열 바이올렛", hex: "#a855f7", sub: "#d8b4fe" },
  { name: "선셋 골드", hex: "#ffb703", sub: "#fed578" },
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
    const agentName = localStorage.getItem("zena_agent_name") || DEFAULT_SETTINGS.agentName;
    const userName = localStorage.getItem("zena_user_name") || DEFAULT_SETTINGS.userName;
    const gpuEndpoint = localStorage.getItem("zena_gpu_endpoint") || DEFAULT_SETTINGS.gpuEndpoint;

    return { themeColor, agentName, userName, gpuEndpoint };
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
    if (settings.agentName) {
      localStorage.setItem("zena_agent_name", updated.agentName);
    }
    if (settings.userName) {
      localStorage.setItem("zena_user_name", updated.userName);
    }
    if (settings.gpuEndpoint) {
      localStorage.setItem("zena_gpu_endpoint", updated.gpuEndpoint);
    }

    return updated;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

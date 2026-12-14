import fs from "fs";
import path from "path";
import { execFile, spawn } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type StrataPack = "iq2_xs" | "iq3_xxs" | "coder";

export type StrataSwitchResult = {
  ok: boolean;
  status: "already_loaded" | "loaded" | "error";
  pack: StrataPack;
  model?: string;
  message: string;
};

const STRATA_URL = (process.env.STRATA3090_URL || "http://127.0.0.1:8081").replace(/\/+$/, "");
const STRATA_TERM_DIR = process.env.STRATA_TERMINAL_DIR || "D:\\GitHub\\Strata\\terminal";
const STRATA_PY = path.join(STRATA_TERM_DIR, ".venv", "Scripts", "python.exe");
const STRATA_SERVER_PY = path.join(STRATA_TERM_DIR, "serve", "server.py");
const EVACUATE_PY = path.join(STRATA_TERM_DIR, "evacuate_3090_for_strata.py");

const PACK_CONFIGS: Record<StrataPack, string[]> = {
  iq2_xs: ["strata-iq2_xs.json"],
  iq3_xxs: ["strata-iq3_xxs.json"],
  coder: ["strata-coder-iq1_m.json", "strata-iq1_m.json"],
};

let activeSwitchPack: StrataPack | null = null;
let activeSwitchPromise: Promise<StrataSwitchResult> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveStrataPack(
  modelId: string,
  target?: string,
  provider?: string
): StrataPack | null {
  const id = (modelId || "").trim().toLowerCase();
  const tgt = (target || "").trim().toLowerCase();
  const prov = (provider || "").trim().toLowerCase();

  if (id === "qfn_dq2" || tgt.includes("iq2_xs")) return "iq2_xs";
  if (id === "qfn_dq3" || tgt.includes("iq3_xxs")) return "iq3_xxs";
  if (id === "qfn_coder" || tgt.includes("iq1_m") || (prov === "strata" && tgt.includes("coder"))) {
    return "coder";
  }
  if (prov === "strata" || tgt.includes("strata")) {
    return "iq2_xs";
  }
  return null;
}

function detectPackFromModelName(modelName: string): StrataPack | "unknown" {
  const low = (modelName || "").toLowerCase();
  if (low.includes("iq1_m") || low.includes("coder")) return "coder";
  if (low.includes("iq2_xs")) return "iq2_xs";
  if (low.includes("iq3_xxs")) return "iq3_xxs";
  return "unknown";
}

function resolvePackConfigPath(pack: StrataPack): string | null {
  for (const filename of PACK_CONFIGS[pack]) {
    const full = path.join(STRATA_TERM_DIR, filename);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

async function fetchStrataStatus(timeoutMs = 2500): Promise<{
  up: boolean;
  loaded: boolean;
  pack: StrataPack | "unknown" | null;
  model: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${STRATA_URL}/v1/status`, {
      method: "GET",
      signal: controller.signal,
    });
    if (!res.ok) {
      return { up: false, loaded: false, pack: null, model: "" };
    }
    const data = await res.json();
    const model = String(data?.model || "");
    return {
      up: true,
      loaded: Boolean(data?.loaded),
      pack: detectPackFromModelName(model),
      model,
    };
  } catch {
    return { up: false, loaded: false, pack: null, model: "" };
  } finally {
    clearTimeout(timer);
  }
}

async function postStrataEndpoint(endpoint: "/v1/load" | "/v1/unload", timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${STRATA_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function stopExistingStrata(): Promise<void> {
  await postStrataEndpoint("/v1/unload", 15000);
  const ps = [
    "$conns = Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue;",
    "foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue };",
    "Get-Process -Name strata -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
  ].join(" ");
  try {
    await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      timeout: 15000,
      windowsHide: true,
    });
  } catch {
    // ignore cleanup failures
  }
  await sleep(1500);
}

async function evacuateCompetingGpus(): Promise<void> {
  if (!fs.existsSync(EVACUATE_PY) || !fs.existsSync(STRATA_PY)) return;
  try {
    await execFileAsync(STRATA_PY, [EVACUATE_PY], {
      cwd: STRATA_TERM_DIR,
      timeout: 20000,
      windowsHide: true,
    });
  } catch {
    // best-effort evacuation
  }
}

async function performStrataSwitch(targetPack: StrataPack): Promise<StrataSwitchResult> {
  const cfgPath = resolvePackConfigPath(targetPack);
  if (!cfgPath) {
    return {
      ok: false,
      status: "error",
      pack: targetPack,
      message: `Strata 팩(${targetPack}) 설정 파일이 아직 설치되지 않았습니다.`,
    };
  }

  const st = await fetchStrataStatus(2500);
  if (st.up && st.pack === targetPack) {
    if (st.loaded) {
      return {
        ok: true,
        status: "already_loaded",
        pack: targetPack,
        model: st.model,
        message: `이미 Strata ${targetPack} 모델(${st.model})이 3090 Ti에 로드되어 있습니다.`,
      };
    }
    console.log(`[Strata] 같은 팩(${targetPack}) 재로드 요청...`);
    await evacuateCompetingGpus();
    const ok = await postStrataEndpoint("/v1/load", 300000);
    const after = await fetchStrataStatus(3000);
    if (ok && after.loaded) {
      return {
        ok: true,
        status: "loaded",
        pack: targetPack,
        model: after.model,
        message: `Strata ${targetPack} 모델(${after.model}) 로드 완료.`,
      };
    }
    return {
      ok: false,
      status: "error",
      pack: targetPack,
      message: `Strata ${targetPack} 재로드에 실패했습니다.`,
    };
  }

  console.log(`[Strata] 팩 전환 시작: ${st.pack || "offline"} -> ${targetPack}`);
  await stopExistingStrata();
  await evacuateCompetingGpus();

  const child = spawn(
    STRATA_PY,
    [STRATA_SERVER_PY, "--engine", "strata", "--config", cfgPath, "--port", "8081"],
    {
      cwd: STRATA_TERM_DIR,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }
  );
  child.unref();

  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    await sleep(2000);
    const cur = await fetchStrataStatus(2500);
    if (cur.up && cur.loaded && cur.pack === targetPack) {
      console.log(`[Strata] 팩 전환 완료: ${targetPack} (${cur.model})`);
      return {
        ok: true,
        status: "loaded",
        pack: targetPack,
        model: cur.model,
        message: `Strata ${targetPack} 모델(${cur.model})로 교체 완료했습니다.`,
      };
    }
  }

  return {
    ok: false,
    status: "error",
    pack: targetPack,
    message: `Strata ${targetPack} 로드 대기 시간(300초)을 초과했습니다.`,
  };
}

export async function ensureStrataPackLoaded(targetPack: StrataPack): Promise<StrataSwitchResult> {
  // 동일한 팩으로 이미 전환 중이면 중복 실행하지 않고 기존 Promise를 공유
  if (activeSwitchPromise && activeSwitchPack === targetPack) {
    return activeSwitchPromise;
  }
  // 다른 팩으로 전환 중이면 완료될 때까지 대기 후 순차 진행
  if (activeSwitchPromise) {
    await activeSwitchPromise.catch(() => {});
  }

  activeSwitchPack = targetPack;
  const run = performStrataSwitch(targetPack).finally(() => {
    if (activeSwitchPromise === run) {
      activeSwitchPromise = null;
      activeSwitchPack = null;
    }
  });
  activeSwitchPromise = run;
  return run;
}

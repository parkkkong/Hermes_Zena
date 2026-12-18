import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

const FORWARD_DIR = "d:\\GitHub\\TradingDataServer\\data\\forward_live";
const INV_EQUITY_DIR = process.env.INVESTMENT_ARCHIVE_DIR
  ? path.join(process.env.INVESTMENT_ARCHIVE_DIR, "equity")
  : "Z:\\Investment\\equity";

const QUOTE_CACHE: Record<string, { px: number; ts: number }> = {};

async function fetchNaverLastPrice(code: string): Promise<number | null> {
  const now = Date.now();
  const cached = QUOTE_CACHE[code];
  if (cached && now - cached.ts < 5000) {
    return cached.px;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch(
      `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`,
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: ctrl.signal,
      }
    );
    clearTimeout(timer);
    if (!r.ok) return cached?.px ?? null;
    const j: any = await r.json();
    const d = j?.datas?.[0];
    const raw = d?.closePriceRaw ?? d?.closePrice ?? d?.nv;
    const px = Number(String(raw ?? "").replace(/,/g, ""));
    if (Number.isFinite(px) && px > 0) {
      QUOTE_CACHE[code] = { px, ts: now };
      return px;
    }
  } catch {
    // fallback to cache or entry_px
  }
  return cached?.px ?? null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const dateStr =
    typeof req.query.date === "string" && /^\d{8}$/.test(req.query.date)
      ? req.query.date
      : kst.toISOString().slice(0, 10).replace(/-/g, "");

  const statePath = path.join(FORWARD_DIR, "sessions", `${dateStr}_state.json`);
  const logPath = path.join(FORWARD_DIR, "sessions", `${dateStr}_sidecar.log`);
  const planPath = path.join(FORWARD_DIR, "plans", `${dateStr}_plan.json`);

  const todayPickCodes = new Set<string>();
  if (fs.existsSync(planPath)) {
    try {
      const plan = JSON.parse(fs.readFileSync(planPath, "utf-8"));
      for (const p of plan?.picks || []) {
        if (p?.code) todayPickCodes.add(String(p.code));
      }
    } catch {
      // ignore
    }
  }

  // 전일 이월 스윙 종목의 전일 종가(last_mtm_px) 로드
  const prevSwingCloses: Record<string, number> = {};
  try {
    const sessDir = path.join(FORWARD_DIR, "sessions");
    if (fs.existsSync(sessDir)) {
      const priorFiles = fs
        .readdirSync(sessDir)
        .filter((f) => f.endsWith("_dual_trades.json") && f.slice(0, 8) < dateStr)
        .sort();
      if (priorFiles.length > 0) {
        const prevObj = JSON.parse(
          fs.readFileSync(path.join(sessDir, priorFiles[priorFiles.length - 1]), "utf-8")
        );
        for (const [code, info] of Object.entries<any>(prevObj?.swing_open || {})) {
          const px = Number(info?.last_mtm_px || info?.entry_px || 0);
          if (px > 0) prevSwingCloses[String(code)] = px;
        }
      }
    }
  } catch {
    // ignore
  }

  const isCarriedSwing = (item: any): boolean => {
    const ed = String(item?.entry_date || "");
    if (ed && ed < dateStr) return true;
    if (ed === dateStr) return false;
    const code = String(item?.code || "");
    if (code && todayPickCodes.size > 0 && !todayPickCodes.has(code)) return true;
    const et = String(item?.entry_time || "");
    const xt = String(item?.exit_time || "");
    if (et && xt && et > xt) return true;
    return false;
  };

  let state: any = null;
  if (fs.existsSync(statePath)) {
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf-8"));
    } catch {
      state = null;
    }
  }

  let dayMtm = 100_000_000;
  let dayRet = 0;
  let swMtm = 100_000_000;
  let swRet = 0;
  let mtmTime = "";
  let lastTrade = "";

  if (fs.existsSync(logPath)) {
    try {
      const lines = fs.readFileSync(logPath, "utf-8").split(/\r?\n/).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!mtmTime) {
          const m = line.match(
            /\[MTM (\d{2}:\d{2})\] DAY=([\d,]+)\(([+-]?[\d.]+)%\) \| SWING=([\d,]+)\(([+-]?[\d.]+)%\)/
          );
          if (m) {
            mtmTime = m[1];
            dayMtm = Number(m[2].replace(/,/g, ""));
            dayRet = Number(m[3]);
            swMtm = Number(m[4].replace(/,/g, ""));
            swRet = Number(m[5]);
          }
        }
        if (!lastTrade && (line.includes("BUY]") || line.includes("SELL:"))) {
          lastTrade = line.replace(/^\[[^\]]+\]\s*/, "").slice(0, 90);
        }
        if (mtmTime && lastTrade) break;
      }
    } catch {
      // ignore
    }
  }

  const rawDayPos: any[] = state?.day_pos ? Object.values(state.day_pos) : [];
  const rawSwPos: any[] = state?.sw_pos ? Object.values(state.sw_pos) : [];
  const dayTrades = Array.isArray(state?.day_trades) ? state.day_trades : [];
  const swTrades = Array.isArray(state?.sw_trades) ? state.sw_trades : [];

  // 보유 종목 실시간 현재가 조회 (5초 캐시) → 종목별 수익률 & 실시간 듀얼북 MTM 계산
  const uniqueCodes = Array.from(
    new Set([...rawDayPos, ...rawSwPos].map((p: any) => String(p.code || "")).filter(Boolean))
  );
  const livePrices: Record<string, number> = {};
  if (uniqueCodes.length > 0) {
    await Promise.all(
      uniqueCodes.map(async (code) => {
        const px = await fetchNaverLastPrice(code);
        if (px !== null) livePrices[code] = px;
      })
    );
  }

  const enrichPos = (p: any) => {
    const entry = Number(p.entry_px || 0);
    const last = livePrices[p.code] ?? Number(p.last_mtm_px || entry);
    const retPct = entry > 0 ? Number((((last / entry) - 1) * 100).toFixed(2)) : 0;
    const unrealPnl = Math.round((last - entry) * Number(p.qty || 0));
    return {
      ...p,
      last_px: last,
      ret_pct: retPct,
      unreal_pnl: unrealPnl,
    };
  };

  const dayPos = rawDayPos.map(enrichPos);
  const swPos = rawSwPos.map((p) => ({
    ...enrichPos(p),
    origin: isCarriedSwing(p) ? "보유" : undefined,
  }));
  const enrichedSwTrades = swTrades.map((t: any) => {
    const carried = isCarriedSwing(t);
    let dayPnl = typeof t.day_pnl === "number" ? t.day_pnl : Number(t.net_pnl || 0);
    let dayRet = typeof t.day_ret_pct === "number" ? t.day_ret_pct : Number(t.ret_pct || 0);
    if (carried && typeof t.day_pnl !== "number") {
      const prevPx = Number(t.prev_close_px || prevSwingCloses[String(t.code || "")] || 0);
      const qty = Number(t.qty || 0);
      const exitPx = Number(t.exit_px || 0);
      if (prevPx > 0 && qty > 0 && exitPx > 0) {
        const sellAmt = Math.round(exitPx * qty);
        const sfee = Math.floor((sellAmt * 0.00015) / 10) * 10;
        const tax = typeof t.tax === "number" ? t.tax : Math.floor(sellAmt * 0.0018);
        dayPnl = sellAmt - sfee - tax - Math.round(prevPx * qty);
        dayRet = Number(((dayPnl / Math.max(1, prevPx * qty)) * 100).toFixed(2));
      }
    }
    return {
      ...t,
      origin: carried ? "보유" : undefined,
      day_pnl: dayPnl,
      day_ret_pct: dayRet,
    };
  });

  const hasLiveQuotes = Object.keys(livePrices).length > 0;
  if (state && typeof state.day_cash === "number" && (hasLiveQuotes || dayPos.length === 0)) {
    const dayVal = dayPos.reduce((acc, p) => acc + p.last_px * Number(p.qty || 0), 0);
    dayMtm = Math.round(state.day_cash + dayVal);
    dayRet = Number((((dayMtm / 100_000_000) - 1) * 100).toFixed(2));
  }
  if (state && typeof state.sw_cash === "number" && (hasLiveQuotes || swPos.length === 0)) {
    const swVal = swPos.reduce((acc, p) => acc + p.last_px * Number(p.qty || 0), 0);
    swMtm = Math.round(state.sw_cash + swVal);
    swRet = Number((((swMtm / 100_000_000) - 1) * 100).toFixed(2));
  }
  if (hasLiveQuotes) {
    mtmTime = kst.toISOString().slice(11, 19);
  }

  // 리포트 자동 선택: 16:00 결산 인포그래픽 생성 시 결산본 우선, 장중에는 07:00 QFN Top 3 인포그래픽
  const eodFile = `${dateStr}_QFN_LiveSidecar_DualBook_Infographic.html`;
  const morningFile = `${dateStr}_QFN5090_Overnight_Alpha_Top3_Infographic.html`;
  let reportFile = morningFile;
  let reportMode: "eod" | "morning" = "morning";
  let reportTitle = `${dateStr} QFN 아침 Top 3 인포그래픽`;
  const LOCAL_EQUITY_DIR = "d:\\GitHub\\TradingDataServer\\reports\\equity";
  const pickExisting = (fname: string): string | null => {
    const pZ = path.join(INV_EQUITY_DIR, fname);
    if (fs.existsSync(pZ)) return pZ;
    const pL = path.join(LOCAL_EQUITY_DIR, fname);
    if (fs.existsSync(pL)) return pL;
    return null;
  };
  const eodPath = pickExisting(eodFile);
  const morningPath = pickExisting(morningFile);
  if (eodPath) {
    reportFile = eodFile;
    reportMode = "eod";
    reportTitle = `${dateStr} 듀얼 북 장마감 결산 인포그래픽`;
  }
  let mtimeVer = 0;
  try {
    const activePath = reportMode === "eod" ? eodPath : morningPath;
    if (activePath && fs.existsSync(activePath)) {
      mtimeVer = Math.floor(fs.statSync(activePath).mtimeMs);
    }
  } catch {
    mtimeVer = 0;
  }
  const reportUrl = `/api/artifacts/stream?path=${encodeURIComponent(`equity/${reportFile}`)}&src=investment&v=${mtimeVer}`;

  return res.status(200).json({
    date: dateStr,
    mtmTime: mtmTime || kst.toISOString().slice(11, 16),
    day: {
      equity: dayMtm,
      retPct: dayRet,
      openNames: dayPos.map((p: any) => p.name),
      positions: dayPos,
      tradesCount: dayTrades.length,
    },
    swing: {
      equity: swMtm,
      retPct: swRet,
      openNames: swPos.map((p: any) => p.name),
      positions: swPos,
      tradesCount: swTrades.length,
    },
    trades: [...dayTrades, ...enrichedSwTrades],
    lastTrade,
    report: {
      mode: reportMode,
      title: reportTitle,
      url: reportUrl,
      filename: reportFile,
    },
  });
}

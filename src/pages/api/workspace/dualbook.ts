import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

const FORWARD_DIR = "d:\\GitHub\\TradingDataServer\\data\\forward_live";
const INV_EQUITY_DIR = process.env.INVESTMENT_ARCHIVE_DIR
  ? path.join(process.env.INVESTMENT_ARCHIVE_DIR, "equity")
  : "Z:\\Investment\\equity";
const INV_FUTURES_DIR = process.env.INVESTMENT_ARCHIVE_DIR
  ? path.join(process.env.INVESTMENT_ARCHIVE_DIR, "futures")
  : "Z:\\Investment\\futures";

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
  let dayStartEq = 100_000_000;
  let swStartEq = 100_000_000;
  if (fs.existsSync(planPath)) {
    try {
      const plan = JSON.parse(fs.readFileSync(planPath, "utf-8"));
      if (Number(plan?.day_starting_equity) > 0) dayStartEq = Number(plan.day_starting_equity);
      if (Number(plan?.swing_starting_equity) > 0) swStartEq = Number(plan.swing_starting_equity);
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
            dayRet = Number((((dayMtm / dayStartEq) - 1) * 100).toFixed(2));
            swMtm = Number(m[4].replace(/,/g, ""));
            swRet = Number((((swMtm / swStartEq) - 1) * 100).toFixed(2));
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
    dayRet = Number((((dayMtm / dayStartEq) - 1) * 100).toFixed(2));
  }
  if (state && typeof state.sw_cash === "number" && (hasLiveQuotes || swPos.length === 0)) {
    const swVal = swPos.reduce((acc, p) => acc + p.last_px * Number(p.qty || 0), 0);
    swMtm = Math.round(state.sw_cash + swVal);
    swRet = Number((((swMtm / swStartEq) - 1) * 100).toFixed(2));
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

  // SQX 코스피200 M30 선물 사이드카 상태 & 리포트 (장전/장마감) 로드
  const futStatePath = path.join(FORWARD_DIR, "sessions", `${dateStr}_futures_state.json`);
  const futLedgerPath = path.join(FORWARD_DIR, "futures_sqx_ledger.json");
  const futPosPath = path.join(FORWARD_DIR, "futures_sqx_position.json");
  let futState: any = null;
  if (fs.existsSync(futStatePath)) {
    try {
      futState = JSON.parse(fs.readFileSync(futStatePath, "utf-8"));
    } catch {
      futState = null;
    }
  } else if (fs.existsSync(futLedgerPath)) {
    try {
      const fl = JSON.parse(fs.readFileSync(futLedgerPath, "utf-8"));
      let fp: any = null;
      if (fs.existsSync(futPosPath)) {
        const rawFp = JSON.parse(fs.readFileSync(futPosPath, "utf-8"));
        if (rawFp && Object.keys(rawFp).length > 0) fp = rawFp;
      }
      const eq = Number(fl?.current_equity ?? 100_000_000);
      const init = Number(fl?.initial_capital ?? 100_000_000);
      futState = {
        strategy_id: fl?.strategy_id || "TPL02_M30_Strategy_2.13.190",
        strategy_label: "코스피200 M30 (2.13.190)",
        equity: Math.round(eq),
        ret_pct: Number((((eq / Math.max(1, init)) - 1) * 100).toFixed(2)),
        last_price: 0,
        position: fp,
        trades: [],
        indicator: null,
      };
    } catch {
      futState = null;
    }
  }

  const LOCAL_FUTURES_DIR = "d:\\GitHub\\TradingDataServer\\reports\\futures";
  const pickExistingFutures = (fname: string): string | null => {
    const pZ = path.join(INV_FUTURES_DIR, fname);
    if (fs.existsSync(pZ)) return pZ;
    const pL = path.join(LOCAL_FUTURES_DIR, fname);
    if (fs.existsSync(pL)) return pL;
    return null;
  };
  const futEodFile = `${dateStr}_SQX_KP200_Futures_EOD_Infographic.html`;
  const futPreFile = `${dateStr}_SQX_KP200_Futures_PreMarket_Infographic.html`;
  const futEodPath = pickExistingFutures(futEodFile);
  const futPrePath = pickExistingFutures(futPreFile);
  let futReport: { mode: "eod" | "premarket"; title: string; url: string; filename: string } | null = null;
  if (futEodPath || futPrePath) {
    const isEod = Boolean(futEodPath);
    const activeFPath = isEod ? futEodPath! : futPrePath!;
    const activeFName = isEod ? futEodFile : futPreFile;
    let fMtime = 0;
    try {
      fMtime = Math.floor(fs.statSync(activeFPath).mtimeMs);
    } catch {
      fMtime = 0;
    }
    futReport = {
      mode: isEod ? "eod" : "premarket",
      title: isEod ? `${dateStr} NSS 선물 장마감 보고서` : `${dateStr} NSS 선물 장전 보고서`,
      url: `/api/artifacts/stream?path=${encodeURIComponent(`futures/${activeFName}`)}&src=investment&v=${fMtime}`,
      filename: activeFName,
    };
  }

  const futTrades = Array.isArray(futState?.trades) ? futState.trades : [];

  // 당일 진입(ENTRY) + 청산(EXIT) 통합 타임라인 생성 (시간순 복기용)
  const entryMap = new Map<string, any>();
  const addEntry = (book: string, item: any, carried = false) => {
    if (carried) return;
    const code = String(item?.code || "");
    const entryTime = String(item?.entry_time || "");
    const entryPx = Number(item?.entry_px ?? item?.entry_price ?? 0);
    const qty = Number(item?.qty || 0);
    if (!code || !entryTime || entryPx <= 0 || qty <= 0) return;
    const key = `${book}|${code}|${entryTime}`;
    const prev = entryMap.get(key);
    if (prev) {
      prev.qty += qty;
      prev.amount = Math.round(prev.exec_px * prev.qty);
    } else {
      entryMap.set(key, {
        event_type: "ENTRY",
        book,
        code,
        name: item?.name || code,
        qty,
        exec_time: entryTime,
        exec_px: entryPx,
        entry_time: entryTime,
        entry_px: entryPx,
        amount: Math.round(entryPx * qty),
        reason: "ENTRY",
      });
    }
  };

  for (const p of rawDayPos) addEntry("DAY", p, false);
  for (const t of dayTrades) addEntry("DAY", t, false);
  for (const p of rawSwPos) addEntry("SWING", p, isCarriedSwing(p));
  for (const t of enrichedSwTrades) addEntry("SWING", t, t.origin === "보유");
  const futPositions = Array.isArray(futState?.positions)
    ? futState.positions
    : futState?.position
      ? [futState.position]
      : [];
  const futWaitingTfs: string[] = Array.isArray(futState?.waiting_tfs) ? futState.waiting_tfs : [];

  for (const fp of futPositions) {
    if (!fp?.entry_time) continue;
    const fTime = String(fp.entry_time).slice(-8);
    const fCode = String(fp.code || fp.strategy_id || fp.timeframe || "KP200");
    const sideKr = fp.side_label || (fp.side === 1 ? "매수" : "매도");
    const sLbl = fp.short_label || fp.name || fp.timeframe || "선물";
    const key = `FUTURES|${fCode}|${fTime}`;
    entryMap.set(key, {
      event_type: "ENTRY",
      book: "선물",
      code: fCode,
      name: `${sLbl} ${sideKr}`,
      qty: Number(fp.qty || 1),
      exec_time: fTime,
      exec_px: Number(fp.entry_price || 0),
      entry_time: fTime,
      entry_px: Number(fp.entry_price || 0),
      amount: 0,
      reason: fp.side === 1 ? "ENTRY_LONG" : "ENTRY_SHORT",
    });
  }
  for (const ft of futTrades) {
    if (!ft?.entry_time || !ft?.entry_px) continue;
    const fTime = String(ft.entry_time).slice(-8);
    const fCode = String(ft.code || ft.strategy_id || ft.timeframe || "KP200");
    const key = `FUTURES|${fCode}|${fTime}`;
    if (!entryMap.has(key)) {
      entryMap.set(key, {
        event_type: "ENTRY",
        book: "선물",
        code: fCode,
        name: ft.name || `${ft.timeframe || "선물"} ${ft.side_label || ""}`.trim(),
        qty: Number(ft.qty || 1),
        exec_time: fTime,
        exec_px: Number(ft.entry_px || 0),
        entry_time: fTime,
        entry_px: Number(ft.entry_px || 0),
        amount: 0,
        reason: ft.side === 1 ? "ENTRY_LONG" : "ENTRY_SHORT",
      });
    }
  }

  const exitEvents = [
    ...dayTrades.map((t: any) => ({
      ...t,
      event_type: "EXIT",
      exec_time: String(t.exit_time || ""),
      exec_px: Number(t.exit_px || 0),
    })),
    ...enrichedSwTrades.map((t: any) => ({
      ...t,
      event_type: "EXIT",
      exec_time: String(t.exit_time || ""),
      exec_px: Number(t.exit_px || 0),
    })),
    ...futTrades.map((t: any) => ({
      ...t,
      book: "선물",
      event_type: "EXIT",
      qty: Number(t.qty || 1),
      exec_time: String(t.exit_time || ""),
      exec_px: Number(t.exit_px ?? t.exit_price ?? 0),
      net_pnl: Number(t.net_pnl ?? t.net_pnl_krw ?? 0),
      ret_pct: Number(t.ret_pct ?? 0),
    })),
  ];

  const bookRank = (b: string) => (b === "DAY" ? 0 : b === "SWING" ? 1 : 2);
  const events = [...Array.from(entryMap.values()), ...exitEvents].sort((a: any, b: any) => {
    const tc = String(b.exec_time || "").localeCompare(String(a.exec_time || ""));
    if (tc !== 0) return tc;
    const ec = (b.event_type === "EXIT" ? 1 : 0) - (a.event_type === "EXIT" ? 1 : 0);
    if (ec !== 0) return ec;
    return bookRank(String(a.book || "")) - bookRank(String(b.book || ""));
  });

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
    futures: {
      strategyId: futState?.strategy_id || "TPL02_M30_Strategy_2.13.190",
      strategyLabel: futState?.strategy_label || "코스피200 M30 (2.13.190)",
      equity: Number(futState?.equity ?? 100_000_000),
      retPct: Number(futState?.ret_pct ?? 0),
      lastPrice: Number(futState?.last_price ?? 0),
      position: futState?.position || null,
      positions: futPositions,
      waitingTfs: futWaitingTfs,
      single: futState?.single || { positions: futPositions, waiting: futWaitingTfs },
      pair: futState?.pair || { positions: [], waiting: [] },
      indicator: futState?.indicator || null,
      tradesCount: futTrades.length,
      report: futReport,
    },
    trades: [...dayTrades, ...enrichedSwTrades, ...futTrades],
    events,
    lastTrade,
    report: {
      mode: reportMode,
      title: reportTitle,
      url: reportUrl,
      filename: reportFile,
    },
  });
}

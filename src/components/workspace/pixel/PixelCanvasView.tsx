import React, { useRef, useEffect, useState, useCallback } from "react";
import { WorkspaceConfig, WorkspaceAgent, WorkspaceStation, WorkspaceZone, AgentState } from "@/types/workspace";
import { pixelAssetManager } from "@/utils/pixelAssetLoader";

type Props = {
  config: WorkspaceConfig;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string) => void;
  isSimulating?: boolean;
  onToggleSimulate?: () => void;
};

export const PixelCanvasView = ({
  config,
  selectedAgentId,
  onSelectAgent,
  isSimulating = true,
  onToggleSimulate,
}: Props) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Kenney 픽셀 타일셋 프리로드
  useEffect(() => {
    pixelAssetManager.preload();
  }, []);

  // 로컬 애니메이션 및 에이전트 시각적 상태
  const [agentsVisualState, setAgentsVisualState] = useState<
    Array<{
      id: string;
      currentX: number;
      currentY: number;
      targetX: number;
      targetY: number;
      bobOffset: number;
      facing: "left" | "right";
      stepPhase: number;
    }>
  >([]);

  // 줌 및 팬 상태
  const [scale, setScale] = useState(0.95);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [hoveredAgentId, setHoveredAgentId] = useState<string | null>(null);
  const [dualBook, setDualBook] = useState<{
    mtmTime: string;
    day: {
      equity: number;
      retPct: number;
      openNames: string[];
      positions?: Array<{ code: string; name: string; ret_pct?: number; last_px?: number; entry_px?: number; unreal_pnl?: number; qty?: number; origin?: string }>;
      tradesCount: number;
    };
    swing: {
      equity: number;
      retPct: number;
      openNames: string[];
      positions?: Array<{ code: string; name: string; ret_pct?: number; last_px?: number; entry_px?: number; unreal_pnl?: number; qty?: number; origin?: string }>;
      tradesCount: number;
    };
    lastTrade: string;
  } | null>(null);

  useEffect(() => {
    if (config.workspace_id !== "nss_alpha_desk") {
      setDualBook(null);
      return;
    }
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/workspace/dualbook", { cache: "no-store" });
        if (!res.ok) return;
        const d = await res.json();
        if (alive) setDualBook(d);
      } catch {
        // ignore
      }
    };
    poll();
    const t = setInterval(poll, 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [config.workspace_id]);

  const prevAgentSignatureRef = useRef<string>("");

  // 초기 에이전트 위치 동기화 및 런타임 목표 좌표(target_coords) 부드러운 갱신
  useEffect(() => {
    const signature = `${config.workspace_id}::${config.agents.map((a) => a.agent_id).join(",")}`;
    const isNewWorkspaceOrRoster = prevAgentSignatureRef.current !== signature;
    prevAgentSignatureRef.current = signature;

    setAgentsVisualState((prev) => {
      if (isNewWorkspaceOrRoster || prev.length === 0) {
        return config.agents.map((ag) => ({
          id: ag.agent_id,
          currentX: ag.coords[0],
          currentY: ag.coords[1],
          targetX: ag.target_coords ? ag.target_coords[0] : ag.coords[0],
          targetY: ag.target_coords ? ag.target_coords[1] : ag.coords[1],
          bobOffset: 0,
          facing: ag.coords[0] < 10 ? "right" : "left",
          stepPhase: 0,
        }));
      }

      const prevMap = new Map(prev.map((p) => [p.id, p]));
      return config.agents.map((ag) => {
        const existing = prevMap.get(ag.agent_id);
        if (!existing) {
          return {
            id: ag.agent_id,
            currentX: ag.coords[0],
            currentY: ag.coords[1],
            targetX: ag.target_coords ? ag.target_coords[0] : ag.coords[0],
            targetY: ag.target_coords ? ag.target_coords[1] : ag.coords[1],
            bobOffset: 0,
            facing: ag.coords[0] < 10 ? "right" : "left",
            stepPhase: 0,
          };
        }

        if (ag.target_coords) {
          const nextTargetX = ag.target_coords[0];
          const nextTargetY = ag.target_coords[1];
          const facing =
            Math.abs(nextTargetX - existing.currentX) > 0.05
              ? nextTargetX < existing.currentX
                ? "left"
                : "right"
              : existing.facing;
          return {
            ...existing,
            targetX: nextTargetX,
            targetY: nextTargetY,
            facing,
          };
        }
        return existing;
      });
    });
  }, [config.workspace_id, config.agents]);

  // 주기적 시뮬레이션: 에이전트들이 4분할 분과에서 일하다가 중앙 원형 회의실로 모여서 보고하는 로직
  useEffect(() => {
    if (!isSimulating) return;

    const interval = setInterval(() => {
      setAgentsVisualState((prev) =>
        prev.map((av) => {
          const agentData = config.agents.find((a) => a.agent_id === av.id);
          if (!agentData) return av;

          // IDLE 상태 에이전트는 자기 데스크 자리에서 코 골며 휴식 (돌아다니지 않음)
          if (agentData.state === "IDLE") {
            const homeStation = config.stations.find((s) => s.id === agentData.station);
            const homeX = homeStation ? homeStation.coords[0] : agentData.coords[0];
            const homeY = homeStation ? homeStation.coords[1] : agentData.coords[1];
            return { ...av, targetX: homeX, targetY: homeY };
          }

          if (Math.random() < 0.4) {
            let newTargetX = av.currentX;
            let newTargetY = av.currentY;

            if (agentData.isLeader) {
              // CIO는 보고실 중앙 책상 위쪽 상석에 고정 착석
              newTargetX = 10;
              newTargetY = 5.9;
            } else {
              // 35% 확률로 보고실 책상 맞은편 좌석에 앉아 CIO에게 보고!
              const isReportingToRoundTable = Math.random() < 0.35;
              if (isReportingToRoundTable) {
                const seats: Array<[number, number]> = [
                  [9.0, 8.1],
                  [9.7, 8.2],
                  [10.3, 8.2],
                  [11.0, 8.1],
                ];
                const idx = Math.max(0, config.agents.findIndex((a) => a.agent_id === av.id)) % seats.length;
                newTargetX = seats[idx][0];
                newTargetY = seats[idx][1];
              } else {
                // 자기 분과 스테이션 주변 배회
                const homeStation = config.stations.find((s) => s.id === agentData.station);
                const baseX = homeStation ? homeStation.coords[0] : agentData.coords[0];
                const baseY = homeStation ? homeStation.coords[1] : agentData.coords[1];
                newTargetX = Math.max(1, Math.min(config.grid_size[0] - 2, baseX + (Math.random() - 0.5) * 3));
                newTargetY = Math.max(1, Math.min(config.grid_size[1] - 2, baseY + (Math.random() - 0.5) * 2.5));
              }
            }

            const facing = newTargetX < av.currentX ? "left" : "right";
            return {
              ...av,
              targetX: newTargetX,
              targetY: newTargetY,
              facing,
            };
          }
          return av;
        })
      );
    }, 3800);

    return () => clearInterval(interval);
  }, [isSimulating, config.stations, config.grid_size, config.agents]);

  // ==========================================
  // 도트 픽셀 가구 & 인테리어 오브젝트 드로잉 함수들
  // ==========================================

  // 1. 치료실 침대 (한방 침구 베드 2대 + 커튼 파티션 + 치료 트롤리 카트 + 적외선 램프 + 뜸 냄비 + 수건함)
  const drawPixelTherapyBed = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35; // 실제 미니룸 가구 스케일 1.35배 확장

    // 침대 사이 우드 프레임 패브릭 커튼 파티션
    ctx.fillStyle = "#475569";
    ctx.fillRect(x - 2 * s, y - 24 * s, 4 * s, 54 * s);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(x - 1 * s, y - 20 * s, 2 * s, 46 * s);

    // 베드 1 (좌측 침대)
    const hasBed1 = pixelAssetManager.drawTile(ctx, "indoor", 1, 8, x - 34 * s, y - 14 * s, 28 * s, 22 * s) &&
      pixelAssetManager.drawTile(ctx, "indoor", 1, 9, x - 34 * s, y + 8 * s, 28 * s, 22 * s);
    if (!hasBed1) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x - 34 * s, y - 14 * s, 28 * s, 44 * s);
      ctx.fillStyle = "#a7f3d0";
      ctx.fillRect(x - 32 * s, y - 12 * s, 24 * s, 40 * s);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - 30 * s, y - 10 * s, 18 * s, 10 * s);
      ctx.fillStyle = "#6ee7b7";
      ctx.fillRect(x - 32 * s, y + 4 * s, 24 * s, 24 * s);
    } else {
      ctx.fillStyle = "rgba(110, 231, 183, 0.45)";
      ctx.fillRect(x - 32 * s, y + 6 * s, 24 * s, 22 * s);
    }

    // 베드 2 (우측 침대)
    const hasBed2 = pixelAssetManager.drawTile(ctx, "indoor", 1, 8, x + 8 * s, y - 14 * s, 28 * s, 22 * s) &&
      pixelAssetManager.drawTile(ctx, "indoor", 1, 9, x + 8 * s, y + 8 * s, 28 * s, 22 * s);
    if (!hasBed2) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x + 8 * s, y - 14 * s, 28 * s, 44 * s);
      ctx.fillStyle = "#bae6fd";
      ctx.fillRect(x + 10 * s, y - 12 * s, 24 * s, 40 * s);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 12 * s, y - 10 * s, 18 * s, 10 * s);
      ctx.fillStyle = "#7dd3fc";
      ctx.fillRect(x + 10 * s, y + 4 * s, 24 * s, 24 * s);
    } else {
      ctx.fillStyle = "rgba(125, 211, 252, 0.45)";
      ctx.fillRect(x + 10 * s, y + 6 * s, 24 * s, 22 * s);
    }

    // 침대 아래 한방 슬리퍼 2켤레
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 26 * s, y + 34 * s, 5 * s, 4 * s);
    ctx.fillRect(x - 18 * s, y + 34 * s, 5 * s, 4 * s);
    ctx.fillRect(x + 16 * s, y + 34 * s, 5 * s, 4 * s);
    ctx.fillRect(x + 24 * s, y + 34 * s, 5 * s, 4 * s);

    // 침구 트롤리 카트 (침통, 쑥뜸통, 알코올 소독병, 부항기)
    const cartX = x + 40 * s;
    const cartY = y - 8 * s;
    ctx.fillStyle = "#64748b";
    ctx.fillRect(cartX, cartY, 16 * s, 28 * s);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(cartX + 2 * s, cartY + 2 * s, 12 * s, 8 * s);
    ctx.fillRect(cartX + 2 * s, cartY + 14 * s, 12 * s, 8 * s);
    // 침통(골드 튜브) & 솜통
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cartX + 4 * s, cartY - 4 * s, 4 * s, 7 * s);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cartX + 9 * s, cartY - 3 * s, 4 * s, 6 * s);

    // 온열 적외선 치료 램프 2기
    [-20, 22].forEach((lampX) => {
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(x + lampX * s, y - 26 * s, 4 * s, 18 * s);
      ctx.beginPath();
      ctx.arc(x + (lampX + 2) * s, y - 26 * s, 7 * s, 0, Math.PI * 2);
      ctx.fillStyle = "#fbbf24";
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // 벽걸이 침구 혈자리 차트 (좌측 벽면)
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(x - 52 * s, y - 16 * s, 14 * s, 22 * s);
    ctx.strokeStyle = "#78350f";
    ctx.strokeRect(x - 52 * s, y - 16 * s, 14 * s, 22 * s);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x - 46 * s, y - 8 * s, 2 * s, 2 * s);
  };

  // 2. 처방실 한약재 서랍장 & 증기 탕전기 3기 & 약재 채반 & 박스 탑
  const drawPixelHerbPharmacy = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    // 백초당 거대 약재 서랍장 (가로 7칸 x 세로 4칸)
    const cabW = 54 * s;
    const cabH = 40 * s;
    ctx.fillStyle = "#3e1c08";
    ctx.fillRect(x - cabW / 2 - 16 * s, y - 22 * s, cabW, cabH);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(x - cabW / 2 - 14 * s, y - 20 * s, cabW - 4 * s, cabH - 4 * s);

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        const dx = x - cabW / 2 - 12 * s + c * 8.5 * s;
        const dy = y - 18 * s + r * 9 * s;
        ctx.fillStyle = "#451a03";
        ctx.fillRect(dx, dy, 7.5 * s, 7.5 * s);
        // 황동 손잡이
        ctx.fillStyle = "#fbbf24";
        ctx.fillRect(dx + 3 * s, dy + 3 * s, 1.8 * s, 1.8 * s);
      }
    }

    // 전통 가마솥 약탕기 3기 + 풍성한 모락모락 김(Steam) 구름 파티클
    for (let i = 0; i < 3; i++) {
      const potX = x + 16 * s + i * 18 * s;
      const potY = y + 6 * s;

      // 탕전 받침대
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(potX - 8 * s, potY + 10 * s, 16 * s, 5 * s);

      // 무쇠 탕전 솥
      ctx.fillStyle = "#d97706";
      ctx.beginPath();
      ctx.arc(potX, potY + 3 * s, 9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b45309";
      ctx.fillRect(potX - 5 * s, potY - 6 * s, 10 * s, 4 * s);

      // 모락모락 피어오르는 한방 수증기 구름
      const steamY1 = (time * 0.035 + i * 14) % 24;
      const steamY2 = (time * 0.03 + i * 20) % 24;
      const wobble1 = Math.sin(time * 0.005 + i) * 4 * s;
      const wobble2 = Math.cos(time * 0.006 + i) * 4 * s;

      ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
      ctx.beginPath();
      ctx.arc(potX + wobble1, potY - 8 * s - steamY1 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
      ctx.beginPath();
      ctx.arc(potX + wobble2, potY - 8 * s - steamY2 * s, 5.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 한약 파우치 포장 상자 박스 탑 (배송 대기)
    const boxX = x + 20 * s;
    const boxY = y - 18 * s;
    ctx.fillStyle = "#b45309";
    ctx.fillRect(boxX, boxY, 18 * s, 12 * s);
    ctx.strokeStyle = "#78350f";
    ctx.strokeRect(boxX, boxY, 18 * s, 12 * s);
    ctx.fillStyle = "#d97706";
    ctx.fillRect(boxX + 3 * s, boxY - 10 * s, 14 * s, 10 * s);
    ctx.strokeStyle = "#78350f";
    ctx.strokeRect(boxX + 3 * s, boxY - 10 * s, 14 * s, 10 * s);

    // 약사발과 놋쇠 절구 (우측)
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.arc(x + 46 * s, y - 8 * s, 5 * s, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(x + 45 * s, y - 15 * s, 2.5 * s, 8 * s);
  };

  // 3. 진료실 원목 진료 책상 & 경락도 족자 & 4폭 병풍 & 대기 평상 & 다도 찻상
  const drawPixelDiagnosisDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35;

    // 데스크 뒤 전통 4폭 병풍 (Folding Screen)
    const screenW = 56 * s;
    ctx.fillStyle = "#78350f";
    ctx.fillRect(x - screenW / 2 - 10 * s, y - 28 * s, screenW, 24 * s);
    for (let f = 0; f < 4; f++) {
      const fx = x - screenW / 2 - 8 * s + f * 13.5 * s;
      ctx.fillStyle = "#fef3c7";
      ctx.fillRect(fx, y - 26 * s, 11.5 * s, 20 * s);
      // 수묵화 산수 매화 도트
      ctx.fillStyle = "#09090b";
      ctx.fillRect(fx + 2.5 * s, y - 16 * s, 5 * s, 8 * s);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(fx + 6 * s, y - 18 * s, 2.5 * s, 2.5 * s);
    }

    // 원목 진료 데스크
    ctx.fillStyle = "#451a03";
    ctx.fillRect(x - 30 * s, y - 4 * s, 54 * s, 22 * s);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(x - 28 * s, y - 2 * s, 50 * s, 18 * s);

    // 한의사 원목 체어 & 환자 스툴
    pixelAssetManager.drawTile(ctx, "indoor", 9, 8, x - 14 * s, y + 10 * s, 24 * s, 24 * s);
    pixelAssetManager.drawTile(ctx, "indoor", 8, 8, x + 20 * s, y + 6 * s, 20 * s, 20 * s);

    // 데스크 위 소품들: 진맥용 자수 쿠션 (맥침)
    ctx.fillStyle = "#facc15";
    ctx.fillRect(x + 6 * s, y, 12 * s, 6 * s);
    ctx.fillStyle = "#e11d48";
    ctx.fillRect(x + 8 * s, y + 2 * s, 8 * s, 2.5 * s);

    // 벼루와 붓통 & 환자 문진 차트철
    ctx.fillStyle = "#09090b";
    ctx.fillRect(x - 22 * s, y, 7.5 * s, 7.5 * s);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(x - 12 * s, y - 1 * s, 10 * s, 8 * s);
    ctx.strokeStyle = "#475569";
    ctx.strokeRect(x - 12 * s, y - 1 * s, 10 * s, 8 * s);

    // 3단 원목 서류 캐비닛 (좌측)
    ctx.fillStyle = "#451a03";
    ctx.fillRect(x - 48 * s, y - 8 * s, 14 * s, 28 * s);
    for (let dr = 0; dr < 3; dr++) {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(x - 46 * s, y - 6 * s + dr * 9 * s, 10 * s, 7 * s);
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(x - 43 * s, y - 3 * s + dr * 9 * s, 2.5 * s, 2 * s);
    }
  };

  // 4. 장서각 고서적 다단 서가 2동 & 다도 찻상 평상 & 등잔대
  const drawPixelArchiveShelves = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    // 대형 책장 타일들 2동
    const hasShelves = pixelAssetManager.drawTile(ctx, "indoor", 4, 0, x - 36 * s, y - 22 * s, 26 * s, 36 * s) &&
      pixelAssetManager.drawTile(ctx, "indoor", 4, 1, x - 10 * s, y - 22 * s, 26 * s, 36 * s);
    if (!hasShelves) {
      ctx.fillStyle = "#291307";
      ctx.fillRect(x - 36 * s, y - 22 * s, 52 * s, 36 * s);
      ctx.fillStyle = "#451a03";
      ctx.fillRect(x - 34 * s, y - 20 * s, 48 * s, 32 * s);

      const bookColors = ["#b91c1c", "#1d4ed8", "#047857", "#d97706", "#7c3aed", "#e11d48"];
      for (let row = 0; row < 3; row++) {
        const shelfY = y - 16 * s + row * 10 * s;
        ctx.fillStyle = "#1c0a02";
        ctx.fillRect(x - 34 * s, shelfY + 8 * s, 48 * s, 2.5 * s);
        for (let b = 0; b < 8; b++) {
          const bx = x - 32 * s + b * 5.8 * s;
          ctx.fillStyle = bookColors[(row * 8 + b) % bookColors.length];
          ctx.fillRect(bx, shelfY, 4.5 * s, 8 * s);
        }
      }
    }

    // 앤틱 원목 평상/벤치 (다도 좌식 쉼터)
    ctx.fillStyle = "#78350f";
    ctx.fillRect(x + 20 * s, y - 6 * s, 30 * s, 28 * s);
    ctx.fillStyle = "#b45309";
    ctx.fillRect(x + 22 * s, y - 4 * s, 26 * s, 24 * s);

    // 다도 찻상 & 다기 주전자 & 김 모락모락 찻잔
    ctx.fillStyle = "#451a03";
    ctx.fillRect(x + 26 * s, y + 2 * s, 16 * s, 12 * s);
    ctx.fillStyle = "#0284c7"; // 청자 다기
    ctx.beginPath();
    ctx.arc(x + 30 * s, y + 7 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f8fafc"; // 찻잔
    ctx.fillRect(x + 36 * s, y + 5 * s, 4 * s, 4 * s);

    // 차에서 올라오는 미세한 김
    const teaSteam = (time * 0.02) % 12;
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.fillRect(x + 37 * s, y - 1 * s - teaSteam * s, 2 * s, 2.5 * s);

    // 등잔불/호롱불 (따스한 깜빡임)
    const flicker = Math.sin(time * 0.01) * 2;
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x - 44 * s, y - 8 * s, 6 * s, 16 * s);
    ctx.beginPath();
    ctx.arc(x - 41 * s, y - 10 * s, 6 * s + flicker * s, 0, Math.PI * 2);
    ctx.fillStyle = "#fde047";
    ctx.shadowColor = "#f59e0b";
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  };

  // 5. 국내 주식 트레이더 셋업 (L자형 메인 데스크 + 쿼드 모니터 + 보조 애널리스트 데스크 + 복합기/서류함 + 화분)
  const drawPixelKrTraderDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35; // 1.35배 확장

    // L자형 오피스 데스크 베이스
    const deskTileW = 30 * s;
    const deskTileH = 28 * s;
    pixelAssetManager.drawTile(ctx, "city", 15, 12, x - deskTileW, y - 6 * s, deskTileW, deskTileH);
    pixelAssetManager.drawTile(ctx, "city", 15, 12, x, y - 6 * s, deskTileW, deskTileH);

    // L자 측면 보조 데스크
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x + 28 * s, y - 6 * s, 22 * s, 34 * s);

    // 트레이더 오피스 체어
    pixelAssetManager.drawTile(ctx, "city", 18, 12, x - 10 * s, y + 8 * s, 24 * s, 24 * s);

    // 쿼드 모니터 셋업 (2단 4개 화면)
    // 하단 좌: 호가창
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x - 26 * s, y - 18 * s, 16 * s, 13 * s);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(x - 24 * s, y - 15 * s, 11 * s, 3 * s);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x - 24 * s, y - 11 * s, 8 * s, 3 * s);

    // 하단 중앙: KOSPI 캔들스틱 차트
    ctx.fillStyle = "#020617";
    ctx.fillRect(x - 8 * s, y - 20 * s, 24 * s, 16 * s);
    ctx.strokeStyle = "#3b82f6";
    ctx.strokeRect(x - 8 * s, y - 20 * s, 24 * s, 16 * s);
    // 붉은색 양봉 / 푸른색 음봉 캔들 도트
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x - 4 * s, y - 15 * s, 3.5 * s, 6 * s);
    ctx.fillRect(x + 0.5 * s, y - 17 * s, 3.5 * s, 9 * s);
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(x + 5 * s, y - 13 * s, 3.5 * s, 5 * s);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 9.5 * s, y - 18 * s, 3.5 * s, 10 * s);

    // 하단 우: 외인/기관 수급 그래프
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 18 * s, y - 18 * s, 16 * s, 13 * s);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 20 * s, y - 14 * s, 6 * s, 3 * s);
    ctx.fillRect(x + 20 * s, y - 10 * s, 11 * s, 3 * s);

    // 상단 와이드 보조 모니터: 증시 속보
    ctx.fillStyle = "#09090b";
    ctx.fillRect(x - 22 * s, y - 32 * s, 46 * s, 11 * s);
    ctx.strokeStyle = "#38bdf8";
    ctx.strokeRect(x - 22 * s, y - 32 * s, 46 * s, 11 * s);
    ctx.fillStyle = "#38bdf8";
    ctx.font = `bold ${Math.floor(4.5 * s)}px monospace`;
    ctx.fillText("[NEWS] 반도체 HBM 수급 급증", x - 18 * s, y - 24 * s);

    // L자 보조 책상 위: 복합기/프린터 & A4 출력물
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(x + 32 * s, y - 2 * s, 15 * s, 13 * s);
    ctx.fillStyle = "#475569";
    ctx.fillRect(x + 34 * s, y + 2 * s, 11 * s, 3 * s); // 출력 슬롯
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + 35 * s, y + 5 * s, 9 * s, 5 * s); // 종이
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(x + 43 * s, y - 1 * s, 2.5 * s, 2.5 * s); // 전원 LED

    // 3단 철제 서류 캐비닛 & 휴지통 (좌측)
    ctx.fillStyle = "#334155";
    ctx.fillRect(x - 48 * s, y - 8 * s, 14 * s, 30 * s);
    for (let d = 0; d < 3; d++) {
      ctx.fillStyle = "#475569";
      ctx.fillRect(x - 46 * s, y - 6 * s + d * 9.5 * s, 10 * s, 7.5 * s);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(x - 43 * s, y - 3 * s + d * 9.5 * s, 3 * s, 2 * s);
    }
    // 휴지통 (구겨진 서류)
    ctx.fillStyle = "#64748b";
    ctx.fillRect(x - 32 * s, y + 16 * s, 8 * s, 10 * s);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 31 * s, y + 14 * s, 5 * s, 4 * s);
  };

  // 6. 해외 주식 블룸버그 터미널 데스크 & 탕비실 커피 바 풀세트
  const drawPixelUsTraderDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35;

    // Kenney City 데스크 타일 2장
    const deskTileW = 30 * s;
    const deskTileH = 28 * s;
    pixelAssetManager.drawTile(ctx, "city", 15, 12, x - deskTileW, y - 6 * s, deskTileW, deskTileH);
    pixelAssetManager.drawTile(ctx, "city", 15, 12, x, y - 6 * s, deskTileW, deskTileH);

    // 트레이더 오피스 체어
    pixelAssetManager.drawTile(ctx, "city", 18, 12, x - 10 * s, y + 8 * s, 24 * s, 24 * s);

    // 블룸버그 듀얼 와이드 터미널 (다크 엠버 테마)
    for (let i = 0; i < 2; i++) {
      const mx = x - 26 * s + i * 28 * s;
      ctx.fillStyle = "#000000";
      ctx.fillRect(mx, y - 20 * s, 24 * s, 15 * s);
      ctx.strokeStyle = "#f59e0b";
      ctx.strokeRect(mx, y - 20 * s, 24 * s, 15 * s);

      // 나스닥 오렌지 라인 차트
      ctx.strokeStyle = "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(mx + 3 * s, y - 9 * s);
      ctx.lineTo(mx + 8 * s, y - 13 * s);
      ctx.lineTo(mx + 15 * s, y - 10 * s);
      ctx.lineTo(mx + 21 * s, y - 16 * s);
      ctx.stroke();
    }

    // 탕비실 코너: 원두 커피머신 + 정수기 + 머그컵 선반 (우측)
    const pantryX = x + 34 * s;
    const pantryY = y - 16 * s;
    ctx.fillStyle = "#334155";
    ctx.fillRect(pantryX, pantryY, 24 * s, 40 * s);
    // 에스프레소 머신
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(pantryX + 3 * s, pantryY + 3 * s, 18 * s, 15 * s);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(pantryX + 5 * s, pantryY + 7 * s, 14 * s, 8 * s);
    // 커피잔
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(pantryX + 9 * s, pantryY + 11 * s, 5 * s, 4 * s);

    // 오피스 정수기
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(pantryX + 4 * s, pantryY + 20 * s, 16 * s, 18 * s);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(pantryX + 6 * s, pantryY + 22 * s, 12 * s, 7 * s); // 물통
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(pantryX + 7 * s, pantryY + 31 * s, 3 * s, 3 * s); // 냉수
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(pantryX + 12 * s, pantryY + 31 * s, 3 * s, 3 * s); // 온수
  };

  // 7. 선물옵션 1ms 파생 FIX 콘솔 & 수랭 워크스테이션 & 화이트보드
  const drawPixelDerivativesDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    // Kenney City 콘솔 데스크 타일
    const deskTileW = 30 * s;
    const deskTileH = 28 * s;
    pixelAssetManager.drawTile(ctx, "city", 16, 12, x - deskTileW, y - 6 * s, deskTileW, deskTileH);
    pixelAssetManager.drawTile(ctx, "city", 16, 12, x, y - 6 * s, deskTileW, deskTileH);

    // 게이밍/트레이딩 체어
    pixelAssetManager.drawTile(ctx, "city", 18, 12, x - 10 * s, y + 8 * s, 24 * s, 24 * s);

    // 4개 매트릭스 모니터 (2x2)
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        const mx = x - 24 * s + col * 25 * s;
        const my = y - 28 * s + row * 12 * s;
        ctx.fillStyle = "#052e16"; // 매트릭스 다크 그린
        ctx.fillRect(mx, my, 22 * s, 10 * s);
        ctx.strokeStyle = "#22c55e";
        ctx.strokeRect(mx, my, 22 * s, 10 * s);

        // 1ms 폭포수 틱 데이터 도트
        const tickOffset = (time * 0.05 + col * 5 + row * 3) % 9;
        ctx.fillStyle = "#4ade80";
        ctx.fillRect(mx + 2.5 * s, my + 1.5 * s + tickOffset * s, 17 * s, 2 * s);
      }
    }

    // 초고성능 수랭 쿨링 워크스테이션 타워 (투명 아크릴 & RGB 쿨러)
    const pcX = x - 44 * s;
    const pcY = y - 14 * s;
    ctx.fillStyle = "#09090b";
    ctx.fillRect(pcX, pcY, 16 * s, 32 * s);
    ctx.strokeStyle = "#3b82f6";
    ctx.strokeRect(pcX, pcY, 16 * s, 32 * s);
    // 수랭 쿨링 팬 회전
    const fanHue = (time * 0.15) % 360;
    ctx.fillStyle = `hsl(${fanHue}, 100%, 60%)`;
    ctx.beginPath();
    ctx.arc(pcX + 8 * s, pcY + 10 * s, 5 * s, 0, Math.PI * 2);
    ctx.fill();

    // 비상 빨간색 FIX 주문 버튼 & 텔렉스 직통 전화기
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(x + 24 * s, y + 6 * s, 5 * s, 0, Math.PI * 2);
    ctx.fill();
    // 텔렉스 전화기
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x + 16 * s, y - 3 * s, 8 * s, 7 * s);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 18 * s, y - 2 * s, 5 * s, 2 * s);

    // 화이트보드 (피보나치 수식 & 델타 헤지)
    const wbX = x + 34 * s;
    const wbY = y - 24 * s;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(wbX, wbY, 24 * s, 22 * s);
    ctx.strokeStyle = "#94a3b8";
    ctx.strokeRect(wbX, wbY, 24 * s, 22 * s);
    ctx.fillStyle = "#2563eb";
    ctx.font = `bold ${Math.floor(4.5 * s)}px sans-serif`;
    ctx.fillText("Δ=0.52", wbX + 3 * s, wbY + 8 * s);
    ctx.fillText("Γ=0.08", wbX + 3 * s, wbY + 16 * s);
  };

  // 8. 코인/크립토 네온 데스크 & 비트코인 홀로그램 & 하드웨어 월렛 금고
  const drawPixelCryptoDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    // Kenney City 데스크 베이스
    const deskTileW = 30 * s;
    const deskTileH = 28 * s;
    pixelAssetManager.drawTile(ctx, "city", 16, 12, x - deskTileW, y - 6 * s, deskTileW, deskTileH);
    pixelAssetManager.drawTile(ctx, "city", 16, 12, x, y - 6 * s, deskTileW, deskTileH);

    // 체어
    pixelAssetManager.drawTile(ctx, "city", 18, 12, x - 10 * s, y + 8 * s, 24 * s, 24 * s);

    // 사이버 네온 발광 프레임
    ctx.strokeStyle = "#818cf8";
    ctx.strokeRect(x - 30 * s, y - 6 * s, 60 * s, 24 * s);

    // 듀얼 커브드 모니터
    ctx.fillStyle = "#020617";
    ctx.fillRect(x - 26 * s, y - 22 * s, 52 * s, 16 * s);
    ctx.strokeStyle = "#6366f1";
    ctx.strokeRect(x - 26 * s, y - 22 * s, 52 * s, 16 * s);

    // 비트코인 황금 로고(₿) 홀로그램 회전
    const bob = Math.sin(time * 0.006) * 4 * s;
    ctx.save();
    ctx.font = `bold ${Math.floor(18 * s)}px sans-serif`;
    ctx.fillStyle = "#facc15";
    ctx.shadowColor = "#eab308";
    ctx.shadowBlur = 14;
    ctx.textAlign = "center";
    ctx.fillText("₿", x, y - 24 * s + bob);
    ctx.shadowBlur = 0;
    ctx.restore();

    // 김프 전광판
    ctx.fillStyle = "rgba(16, 185, 129, 0.25)";
    ctx.fillRect(x - 24 * s, y - 18 * s, 48 * s, 5 * s);
    ctx.fillStyle = "#34d399";
    ctx.font = `bold ${Math.floor(5.5 * s)}px monospace`;
    ctx.fillText("K-PREMIUM: +1.84% [ARB RUN]", x - 22 * s, y - 14 * s);

    // 하드웨어 월렛 금고 (Ledger Safe)
    const safeX = x + 34 * s;
    const safeY = y - 6 * s;
    ctx.fillStyle = "#1e1b4b";
    ctx.fillRect(safeX, safeY, 18 * s, 24 * s);
    ctx.strokeStyle = "#6366f1";
    ctx.strokeRect(safeX, safeY, 18 * s, 24 * s);
    // 금고 다이얼
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(safeX + 9 * s, safeY + 11 * s, 4.5 * s, 0, Math.PI * 2);
    ctx.fill();

    // 대형 몬스테라 화분
    pixelAssetManager.drawTile(ctx, "indoor", 1, 9, x - 48 * s, y - 8 * s, 24 * s, 30 * s);
  };


  // 9. 음악작업실 신디사이저 & 모니터 스피커 & 3단 기타 스탠드 & 보면대
  const drawPixelSynthDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35;

    // Kenney Indoor 긴 작업대 타일 2장 결합
    const deskW = 32 * s;
    const deskH = 26 * s;
    pixelAssetManager.drawTile(ctx, "indoor", 4, 8, x - deskW, y - 6 * s, deskW, deskH);
    pixelAssetManager.drawTile(ctx, "indoor", 4, 8, x, y - 6 * s, deskW, deskH);

    // 스튜디오 스툴 체어
    pixelAssetManager.drawTile(ctx, "indoor", 8, 8, x - 12 * s, y + 8 * s, 24 * s, 24 * s);

    // 88건반 아날로그 신디사이저 (흑백 건반)
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x - 26 * s, y - 10 * s, 52 * s, 13 * s);

    // 흰 건반
    for (let k = 0; k < 15; k++) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - 24 * s + k * 3.2 * s, y - 5 * s, 2.8 * s, 7 * s);
    }
    // 검은 건반
    for (let k = 0; k < 14; k++) {
      if (k % 7 !== 2 && k % 7 !== 6) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(x - 23 * s + k * 3.2 * s, y - 5 * s, 1.8 * s, 4.2 * s);
      }
    }

    // 모니터 스피커 스탠드 2조
    [-32, 24].forEach((spkX) => {
      ctx.fillStyle = "#18181b";
      ctx.fillRect(x + spkX * s, y - 24 * s, 10 * s, 16 * s);
      ctx.fillStyle = "#e4e4e7";
      ctx.beginPath();
      ctx.arc(x + (spkX + 5) * s, y - 15 * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
    });

    // 3단 기타 거치 스탠드 (우측)
    const gtX = x + 38 * s;
    const gtY = y - 18 * s;
    ctx.fillStyle = "#e11d48"; // 레드 썬버스트 바디
    ctx.fillRect(gtX + 3 * s, gtY + 10 * s, 10 * s, 16 * s);
    ctx.fillStyle = "#cbd5e1"; // 넥 & 헤드
    ctx.fillRect(gtX + 7 * s, gtY - 2 * s, 2.5 * s, 13 * s);

    // 악보 보면대 (좌측)
    const stX = x - 46 * s;
    const stY = y - 14 * s;
    ctx.fillStyle = "#64748b";
    ctx.fillRect(stX + 5 * s, stY + 8 * s, 2.5 * s, 18 * s);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(stX, stY, 13 * s, 10 * s);
  };

  // 10. 보컬 녹음 부스 & 마이크 팝필터 & ON AIR 조명 & 앰프 랙
  const drawPixelVocalBooth = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    // 독립 방음 부스 외벽 (유리창 포함)
    ctx.fillStyle = "#2e1065";
    ctx.fillRect(x - 32 * s, y - 28 * s, 64 * s, 46 * s);
    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 32 * s, y - 28 * s, 64 * s, 46 * s);

    // 방음 유리창 (투명 글래스)
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.fillRect(x - 26 * s, y - 22 * s, 52 * s, 22 * s);
    ctx.strokeStyle = "#38bdf8";
    ctx.strokeRect(x - 26 * s, y - 22 * s, 52 * s, 22 * s);

    // 내부 마이크 스탠드 & 콘덴서 마이크
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(x - 1.5 * s, y - 10 * s, 3 * s, 24 * s);
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(x - 4 * s, y - 18 * s, 8 * s, 8 * s);
    // 팝필터
    ctx.beginPath();
    ctx.arc(x - 6.5 * s, y - 14 * s, 4.5 * s, 0, Math.PI * 2);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 부스 상단 RECORDING ON AIR 빨간 네온 램프
    const onAirBlink = Math.sin(time * 0.008) > 0;
    ctx.fillStyle = onAirBlink ? "#ef4444" : "#7f1d1d";
    ctx.fillRect(x - 24 * s, y - 36 * s, 48 * s, 8 * s);
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${Math.floor(5 * s)}px sans-serif`;
    ctx.fillText("● RECORDING ON AIR", x - 20 * s, y - 30 * s);

    // 부스 우측 헤드폰 앰프 랙
    const ampX = x + 36 * s;
    const ampY = y - 12 * s;
    ctx.fillStyle = "#09090b";
    ctx.fillRect(ampX, ampY, 14 * s, 26 * s);
    ctx.strokeStyle = "#6366f1";
    ctx.strokeRect(ampX, ampY, 14 * s, 26 * s);
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(ampX + 3 * s, ampY + 5 * s, 8 * s, 2 * s);
  };

  // 11. 믹서 콘솔 & 바운스하는 VU 미터 & 19인치 아웃보드 랙
  const drawPixelMixerConsole = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    // Kenney City 콘솔 데스크 베이스
    const deskTileW = 30 * s;
    const deskTileH = 28 * s;
    pixelAssetManager.drawTile(ctx, "city", 16, 12, x - deskTileW, y - 6 * s, deskTileW, deskTileH);
    pixelAssetManager.drawTile(ctx, "city", 16, 12, x, y - 6 * s, deskTileW, deskTileH);

    // 믹싱 엔지니어 체어
    pixelAssetManager.drawTile(ctx, "city", 18, 12, x - 12 * s, y + 8 * s, 24 * s, 24 * s);

    // 32채널 대형 믹서 콘솔 표면
    ctx.fillStyle = "#18181b";
    ctx.fillRect(x - 28 * s, y - 14 * s, 56 * s, 26 * s);

    // 슬라이더 페이더 라인들
    for (let f = 0; f < 8; f++) {
      const fx = x - 24 * s + f * 6.5 * s;
      ctx.fillStyle = "#3f3f46";
      ctx.fillRect(fx, y - 6 * s, 2 * s, 15 * s);
      const knobY = Math.sin(time * 0.004 + f) * 5 * s;
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(fx - 2 * s, y + 2 * s + knobY, 6 * s, 4 * s);
    }

    // 아날로그 VU 미터 바늘 바운스
    const vuAngle = Math.sin(time * 0.008) * 0.6;
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(x + 10 * s, y - 12 * s, 13 * s, 7 * s);
    ctx.strokeStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(x + 16.5 * s, y - 7 * s);
    ctx.lineTo(x + 16.5 * s + Math.sin(vuAngle) * 6 * s, y - 11 * s);
    ctx.stroke();

    // 19인치 아날로그 아웃보드 랙 타워 (우측)
    const rackX = x + 32 * s;
    const rackY = y - 22 * s;
    ctx.fillStyle = "#09090b";
    ctx.fillRect(rackX, rackY, 18 * s, 36 * s);
    ctx.strokeStyle = "#6366f1";
    ctx.strokeRect(rackX, rackY, 18 * s, 36 * s);
    for (let u = 0; u < 4; u++) {
      ctx.fillStyle = u % 2 === 0 ? "#1e1b4b" : "#312e81";
      ctx.fillRect(rackX + 2 * s, rackY + 3 * s + u * 8 * s, 14 * s, 6.5 * s);
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(rackX + 4 * s, rackY + 5 * s + u * 8 * s, 2 * s, 2 * s);
    }
  };

  // 12. 5090 AI 렌더팜 (서버랙 캐비닛 2동 & 환풍 덕트 & 배기 팬)
  const drawPixelRenderFarm = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number, time: number) => {
    const s = rawS * 1.35;

    for (let r = 0; r < 2; r++) {
      const rx = x - 28 * s + r * 30 * s;
      pixelAssetManager.drawTile(ctx, "city", 18, 10, rx, y - 26 * s, 28 * s, 42 * s);

      // 서버 유닛 4단 LED & RGB 팬
      for (let u = 0; u < 4; u++) {
        const uy = y - 20 * s + u * 8.5 * s;
        const hue = (time * 0.1 + r * 60 + u * 40) % 360;
        ctx.fillStyle = `hsl(${hue}, 100%, 60%)`;
        ctx.beginPath();
        ctx.arc(rx + 8 * s, uy + 3.5 * s, 2.4 * s, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = Math.sin(time * 0.02 + u) > 0 ? "#22c55e" : "#15803d";
        ctx.fillRect(rx + 18 * s, uy + 2.5 * s, 3 * s, 2 * s);
      }
    }

    // 서버실 상단 환풍 덕트 & 배기 팬 회전
    const fanAngle = time * 0.01;
    ctx.fillStyle = "#334155";
    ctx.fillRect(x - 26 * s, y - 38 * s, 56 * s, 10 * s);
    ctx.strokeStyle = "#64748b";
    ctx.beginPath();
    ctx.arc(x + 2 * s, y - 33 * s, 5 * s, 0, Math.PI * 2);
    ctx.stroke();
  };

  // 13. 스토리보드 라이트박스 콘티 테이블 & 슬레이트 & 화이트보드
  const drawPixelStoryboardTable = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35;

    // Kenney Indoor 테이블 타일
    const deskW = 30 * s;
    const deskH = 28 * s;
    pixelAssetManager.drawTile(ctx, "indoor", 4, 8, x - deskW, y - 6 * s, deskW, deskH);
    pixelAssetManager.drawTile(ctx, "indoor", 4, 8, x, y - 6 * s, deskW, deskH);

    // 디렉터 체어
    pixelAssetManager.drawTile(ctx, "indoor", 9, 8, x - 12 * s, y + 8 * s, 24 * s, 24 * s);

    // 라이트박스 발광 표면
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 26 * s, y - 4 * s, 52 * s, 18 * s);
    ctx.strokeStyle = "#38bdf8";
    ctx.strokeRect(x - 26 * s, y - 4 * s, 52 * s, 18 * s);

    // 필름 컷 콘티 종이들
    for (let f = 0; f < 3; f++) {
      const fx = x - 21 * s + f * 15 * s;
      ctx.fillStyle = "#f4f4f5";
      ctx.fillRect(fx, y - 2 * s, 12 * s, 13 * s);
      ctx.strokeStyle = "#71717a";
      ctx.strokeRect(fx, y - 2 * s, 12 * s, 13 * s);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(fx + 3 * s, y + 2 * s, 6 * s, 4 * s);
    }

    // 영화 슬레이트 (Clapperboard)
    ctx.fillStyle = "#09090b";
    ctx.fillRect(x - 32 * s, y - 20 * s, 18 * s, 11 * s);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 30 * s, y - 18 * s, 14 * s, 2.5 * s);

    // 시나리오 각본 바인더 바스켓 (우측)
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x + 32 * s, y - 3 * s, 16 * s, 18 * s);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + 34 * s, y, 11 * s, 13 * s);
  };

  // 14. 컷편집실 울트라와이드 타임라인 모니터 & 3구 색보정 컨트롤러
  const drawPixelEditTimelineDesk = (ctx: CanvasRenderingContext2D, x: number, y: number, rawS: number) => {
    const s = rawS * 1.35;

    // Kenney City 데스크 타일
    const deskTileW = 30 * s;
    const deskTileH = 28 * s;
    pixelAssetManager.drawTile(ctx, "city", 15, 12, x - deskTileW, y - 6 * s, deskTileW, deskTileH);
    pixelAssetManager.drawTile(ctx, "city", 15, 12, x, y - 6 * s, deskTileW, deskTileH);

    // 편집자 체어
    pixelAssetManager.drawTile(ctx, "city", 18, 12, x - 12 * s, y + 8 * s, 24 * s, 24 * s);

    // 울트라와이드 커브드 모니터
    ctx.fillStyle = "#09090b";
    ctx.fillRect(x - 28 * s, y - 20 * s, 56 * s, 16 * s);
    ctx.strokeStyle = "#e11d48";
    ctx.strokeRect(x - 28 * s, y - 20 * s, 56 * s, 16 * s);

    // 타임라인 클립 블록들 (비디오 트랙, 오디오 트랙)
    ctx.fillStyle = "#38bdf8"; // 비디오 1
    ctx.fillRect(x - 23 * s, y - 15 * s, 18 * s, 4 * s);
    ctx.fillStyle = "#a855f7"; // 비디오 2
    ctx.fillRect(x - 3 * s, y - 15 * s, 15 * s, 4 * s);
    ctx.fillStyle = "#10b981"; // 오디오 BGM
    ctx.fillRect(x - 23 * s, y - 9 * s, 36 * s, 3.5 * s);

    // 재생 헤드(Playhead) 레드 라인
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 3 * s, y - 18 * s, 2 * s, 13 * s);

    // DaVinci Resolve 스타일 3구 트랙볼 색보정 콘솔 (데스크 위)
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x - 20 * s, y + 2 * s, 40 * s, 8 * s);
    [-13, 0, 13].forEach((ballX) => {
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(x + ballX * s, y + 6 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  };


  // 15. 워크스페이스별 코너 & 벽면 환경 장식 (Ambience Decor - 고밀도 미니룸 클러터 소품 렌더러)
  const drawRoomAmbienceDecor = (
    ctx: CanvasRenderingContext2D,
    wsId: string,
    startX: number,
    startY: number,
    cols: number,
    rows: number,
    tileSize: number,
    s: number,
    time: number
  ) => {
    const itemW = 22 * s;
    const itemH = 22 * s;

    // 분과별 앵커 좌표 계산
    const q1X = startX;
    const q1Y = startY;
    const q2X = startX + 10 * tileSize;
    const q2Y = startY;
    const q3X = startX;
    const q3Y = startY + 7 * tileSize;
    const q4X = startX + 10 * tileSize;
    const q4Y = startY + 7 * tileSize;

    if (wsId === "clinic") {
      // 🏥 한의원 전체 미니룸 인테리어 소품군 (4개 방 빈틈없이 도트로 채우기)

      // [1] 진료실/문진실 (좌상단)
      // 1-1. 대형 분재 소나무 화분
      pixelAssetManager.drawTile(ctx, "indoor", 1, 9, q1X + 0.6 * tileSize, q1Y + 2.3 * tileSize, 26 * s, 32 * s);
      // 1-2. 백자 청동 향로 (은은한 연기 피어오름)
      const incX = q1X + 2.4 * tileSize;
      const incY = q1Y + 2.5 * tileSize;
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath(); ctx.arc(incX, incY, 5 * s, 0, Math.PI); ctx.fill();
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(incX - 1.5 * s, incY - 6 * s, 3 * s, 6 * s);
      const smokeAnim = (time * 0.02) % 15;
      ctx.fillStyle = "rgba(226, 232, 240, 0.5)";
      ctx.beginPath();
      ctx.arc(incX + Math.sin(time * 0.005) * 3 * s, incY - 8 * s - smokeAnim * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
      // 1-3. 3단 원목 한의학 서가 (황색/갈색/붉은색 의서들 가득)
      const bkX = q1X + 0.6 * tileSize;
      const bkY = q1Y + 4.2 * tileSize;
      ctx.fillStyle = "#451a03";
      ctx.fillRect(bkX, bkY, 26 * s, 48 * s);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(bkX + 2 * s, bkY + 2 * s, 22 * s, 44 * s);
      for (let sh = 0; sh < 3; sh++) {
        const sy = bkY + 4 * s + sh * 14 * s;
        ctx.fillStyle = "#451a03";
        ctx.fillRect(bkX + 2 * s, sy + 11 * s, 22 * s, 2 * s);
        const bookColors = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6"];
        for (let b = 0; b < 5; b++) {
          ctx.fillStyle = bookColors[(b + sh) % bookColors.length];
          ctx.fillRect(bkX + 4 * s + b * 4 * s, sy, 3 * s, 10 * s);
        }
      }
      // 1-4. 환자 대기용 전통 평상 벤치 (비단 보료 방석)
      const bchX = q1X + 6.8 * tileSize;
      const bchY = q1Y + 2.4 * tileSize;
      ctx.fillStyle = "#5c2b0c";
      ctx.fillRect(bchX, bchY, 34 * s, 16 * s);
      ctx.fillStyle = "#065f46";
      ctx.fillRect(bchX + 3 * s, bchY + 2 * s, 13 * s, 12 * s);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(bchX + 18 * s, bchY + 2 * s, 13 * s, 12 * s);
      // 1-5. 원목 다도 티 테이블 (도자기 주전자, 찻잔 2개)
      const teaX = q1X + 7.0 * tileSize;
      const teaY = q1Y + 4.8 * tileSize;
      ctx.fillStyle = "#78350f";
      ctx.fillRect(teaX, teaY, 26 * s, 18 * s);
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath(); ctx.arc(teaX + 8 * s, teaY + 9 * s, 4 * s, 0, Math.PI * 2); ctx.fill(); // 주전자
      ctx.beginPath(); ctx.arc(teaX + 18 * s, teaY + 7 * s, 2.5 * s, 0, Math.PI * 2); ctx.fill(); // 찻잔 1
      ctx.beginPath(); ctx.arc(teaX + 18 * s, teaY + 13 * s, 2.5 * s, 0, Math.PI * 2); ctx.fill(); // 찻잔 2

      // [2] 장서각/의서 검색실 (우상단)
      // 2-1. 거대 4단 고서 서가 2세트 (고문서들과 스크롤 꽉 참)
      const rShelfX = q2X + 7.8 * tileSize;
      const rShelfY = q2Y + 2.3 * tileSize;
      ctx.fillStyle = "#3b1e08";
      ctx.fillRect(rShelfX, rShelfY, 32 * s, 54 * s);
      ctx.fillStyle = "#5c2b0c";
      ctx.fillRect(rShelfX + 2 * s, rShelfY + 2 * s, 28 * s, 50 * s);
      for (let sh = 0; sh < 3; sh++) {
        const sy = rShelfY + 4 * s + sh * 16 * s;
        ctx.fillStyle = "#3b1e08";
        ctx.fillRect(rShelfX + 2 * s, sy + 13 * s, 28 * s, 2 * s);
        for (let b = 0; b < 6; b++) {
          ctx.fillStyle = b % 2 === 0 ? "#fef08a" : "#ca8a04";
          ctx.fillRect(rShelfX + 4 * s + b * 4.2 * s, sy + 2 * s, 3.5 * s, 10 * s);
        }
      }
      // 2-2. 서가용 이동식 나무 사다리
      ctx.fillStyle = "#a16207";
      ctx.fillRect(rShelfX - 6 * s, rShelfY + 6 * s, 3 * s, 48 * s);
      ctx.fillRect(rShelfX - 14 * s, rShelfY + 6 * s, 3 * s, 48 * s);
      for (let ld = 0; ld < 4; ld++) {
        ctx.fillRect(rShelfX - 14 * s, rShelfY + 14 * s + ld * 10 * s, 10 * s, 2 * s);
      }
      // 2-3. 거대 서책 두루마리 함 (두루마리 10여 개)
      pixelAssetManager.drawTile(ctx, "rpg", 33, 14, q2X + 1.2 * tileSize, q2Y + 4.8 * tileSize, itemW, itemH);
      // 2-4. 앤틱 황동 등잔대 (따스한 불꽃 깜빡임)
      const lampX = q2X + 1.2 * tileSize;
      const lampY = q2Y + 2.3 * tileSize;
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(lampX - 1.5 * s, lampY, 3 * s, 18 * s);
      ctx.beginPath();
      ctx.arc(lampX, lampY - 2 * s, 5 * s + Math.sin(time * 0.01) * 1.5 * s, 0, Math.PI * 2);
      ctx.fillStyle = "#fde047";
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
      // 2-5. 황동 앤틱 지구본 & 청자 도자기
      pixelAssetManager.drawTile(ctx, "indoor", 5, 8, q2X + 7.8 * tileSize, q2Y + 5.0 * tileSize, itemW, itemH);

      // [3] 치료실 (좌하단)
      // 3-1. 수건 온장고 & 멸균기 타워
      const towX = q3X + 0.6 * tileSize;
      const towY = q3Y + 3.2 * tileSize;
      ctx.fillStyle = "#334155";
      ctx.fillRect(towX, towY, 24 * s, 34 * s);
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(towX + 2 * s, towY + 2 * s, 20 * s, 14 * s);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(towX + 2 * s, towY + 18 * s, 20 * s, 14 * s);
      // 3-2. 한방 물리치료 침구 트롤리 카트 & 알코올병
      const medCartX = q3X + 7.0 * tileSize;
      const medCartY = q3Y + 3.2 * tileSize;
      ctx.fillStyle = "#64748b";
      ctx.fillRect(medCartX, medCartY, 20 * s, 28 * s);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(medCartX + 3 * s, medCartY + 3 * s, 6 * s, 8 * s);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(medCartX + 11 * s, medCartY + 3 * s, 6 * s, 8 * s);
      // 3-3. 환자용 전통 비단 슬리퍼 2켤레
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(q3X + 6.8 * tileSize, q3Y + 5.6 * tileSize, 6 * s, 4 * s);
      ctx.fillRect(q3X + 6.8 * tileSize + 8 * s, q3Y + 5.6 * tileSize, 6 * s, 4 * s);
      ctx.fillStyle = "#10b981";
      ctx.fillRect(q3X + 6.8 * tileSize + 1 * s, q3Y + 5.6 * tileSize, 4 * s, 2 * s);
      ctx.fillRect(q3X + 6.8 * tileSize + 9 * s, q3Y + 5.6 * tileSize, 4 * s, 2 * s);
      // 3-4. 청결 옹기 항아리 (약초수 보관)
      pixelAssetManager.drawTile(ctx, "rpg", 28, 12, q3X + 0.6 * tileSize, q3Y + 5.2 * tileSize, itemW, itemH);

      // [4] 처방/탕전실 백초당 (우하단)
      // 4-1. 거대 100칸 황금 손잡이 한약장 (우측 벽면 라인)
      const herbCabX = q4X + 7.8 * tileSize;
      const herbCabY = q4Y + 2.4 * tileSize;
      ctx.fillStyle = "#451a03";
      ctx.fillRect(herbCabX, herbCabY, 32 * s, 54 * s);
      for (let cr = 0; cr < 5; cr++) {
        for (let cc = 0; cc < 3; cc++) {
          const dx = herbCabX + 3 * s + cc * 9 * s;
          const dy = herbCabY + 3 * s + cr * 10 * s;
          ctx.fillStyle = "#78350f";
          ctx.fillRect(dx, dy, 7.5 * s, 8 * s);
          ctx.fillStyle = "#facc15";
          ctx.fillRect(dx + 2.5 * s, dy + 3 * s, 2.5 * s, 2 * s); // 황금 손잡이
        }
      }
      // 4-2. 약초 건조 대나무 채반 (인삼, 붉은 대추, 당귀)
      const trayX = q4X + 1.0 * tileSize;
      const trayY = q4Y + 4.8 * tileSize;
      ctx.fillStyle = "#b45309";
      ctx.beginPath(); ctx.arc(trayX + 10 * s, trayY + 10 * s, 12 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d97706";
      ctx.beginPath(); ctx.arc(trayX + 10 * s, trayY + 10 * s, 10 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ef4444"; ctx.fillRect(trayX + 7 * s, trayY + 7 * s, 3 * s, 3 * s); // 대추
      ctx.fillStyle = "#fef08a"; ctx.fillRect(trayX + 9 * s, trayY + 11 * s, 4 * s, 2 * s); // 인삼
      // 4-3. 한약 배송 박스 탑 3단 (송장 라벨 부착)
      const boxX = q4X + 6.8 * tileSize;
      const boxY = q4Y + 5.0 * tileSize;
      ctx.fillStyle = "#d97706";
      ctx.fillRect(boxX, boxY, 20 * s, 12 * s);
      ctx.fillRect(boxX + 2 * s, boxY - 10 * s, 16 * s, 10 * s);
      ctx.fillStyle = "#fef3c7";
      ctx.fillRect(boxX + 4 * s, boxY + 3 * s, 8 * s, 5 * s); // 송장
      ctx.fillRect(boxX + 5 * s, boxY - 7 * s, 6 * s, 4 * s);

    } else if (wsId === "trading") {
      // 📈 트레이딩룸 전체 미니룸 인테리어 소품군

      // [1] 국내주식 코너 (좌상단)
      // 1-1. 캐논 오피스 대형 복합기 & 프린터 (종이 배출 애니메이션)
      const prnX = q1X + 0.6 * tileSize;
      const prnY = q1Y + 2.3 * tileSize;
      ctx.fillStyle = "#334155";
      ctx.fillRect(prnX, prnY, 22 * s, 28 * s);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(prnX + 2 * s, prnY + 2 * s, 18 * s, 12 * s);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(prnX + 4 * s, prnY + 16 * s, 14 * s, 3 * s);
      const paperShift = (time * 0.01) % 6;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(prnX + 5 * s, prnY + 18 * s + paperShift * s, 12 * s, 5 * s);
      // 1-2. 구겨진 서류 휴지통
      ctx.fillStyle = "#475569";
      ctx.fillRect(prnX + 26 * s, prnY + 14 * s, 8 * s, 12 * s);
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(prnX + 27 * s, prnY + 11 * s, 6 * s, 4 * s);
      // 1-3. 3단 메탈 서류 캐비닛
      const cabX = q1X + 0.6 * tileSize;
      const cabY = q1Y + 4.4 * tileSize;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(cabX, cabY, 22 * s, 42 * s);
      ctx.strokeStyle = "#475569";
      ctx.strokeRect(cabX, cabY, 22 * s, 42 * s);
      for (let d = 0; d < 3; d++) {
        ctx.fillStyle = "#334155";
        ctx.fillRect(cabX + 2 * s, cabY + 3 * s + d * 13 * s, 18 * s, 10 * s);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(cabX + 8 * s, cabY + 7 * s + d * 13 * s, 6 * s, 2 * s);
      }
      // 1-4. 캔커피 & 에너지드링크 캔
      ctx.fillStyle = "#ef4444"; ctx.fillRect(q1X + 7.0 * tileSize, q1Y + 5.2 * tileSize, 3 * s, 6 * s);
      ctx.fillStyle = "#3b82f6"; ctx.fillRect(q1X + 7.0 * tileSize + 4 * s, q1Y + 5.2 * tileSize, 3 * s, 6 * s);

      // [2] 해외주식 코너 (우상단)
      // 2-1. 오피스 미니 탕비실 바 (원두 에스프레소 머신 + 냉온수기 + 머그컵 걸이)
      const barX = q2X + 7.6 * tileSize;
      const barY = q2Y + 2.3 * tileSize;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(barX, barY, 28 * s, 36 * s);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, 28 * s, 36 * s);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(barX + 2 * s, barY + 2 * s, 12 * s, 14 * s);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(barX + 4 * s, barY + 6 * s, 8 * s, 6 * s);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(barX + 16 * s, barY + 4 * s, 4 * s, 4 * s);
      ctx.fillRect(barX + 22 * s, barY + 4 * s, 4 * s, 4 * s);
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(barX + 3 * s, barY + 18 * s, 10 * s, 16 * s);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(barX + 5 * s, barY + 20 * s, 6 * s, 4 * s);
      // 피자 박스
      ctx.fillStyle = "#d97706";
      ctx.fillRect(barX + 15 * s, barY + 20 * s, 11 * s, 9 * s);
      ctx.strokeStyle = "#92400e";
      ctx.strokeRect(barX + 15 * s, barY + 20 * s, 11 * s, 9 * s);
      // 2-2. 2U 서버 랙 타워 (그린/블루 연산 LED 점멸)
      const srvX = q2X + 7.8 * tileSize;
      const srvY = q2Y + 4.8 * tileSize;
      ctx.fillStyle = "#09090b";
      ctx.fillRect(srvX, srvY, 24 * s, 32 * s);
      ctx.strokeStyle = "#38bdf8";
      ctx.strokeRect(srvX, srvY, 24 * s, 32 * s);
      for (let u = 0; u < 4; u++) {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(srvX + 2 * s, srvY + 2 * s + u * 7.5 * s, 20 * s, 6 * s);
        ctx.fillStyle = (time * 0.005 + u) % 2 < 1 ? "#22c55e" : "#0284c7";
        ctx.fillRect(srvX + 17 * s, srvY + 4 * s + u * 7.5 * s, 3 * s, 2 * s);
      }
      // 2-3. 몬스테라 오피스 공기정화 화분
      pixelAssetManager.drawTile(ctx, "indoor", 1, 9, q2X + 1.2 * tileSize, q2Y + 2.3 * tileSize, 24 * s, 30 * s);

      // [3] 선물옵션 코너 (좌하단)
      // 3-1. 수랭식 고성능 연산 서버 랙 타워 & 네트워크 UPS 랙
      pixelAssetManager.drawTile(ctx, "city", 19, 10, q3X + 0.6 * tileSize, q3Y + 3.2 * tileSize, 24 * s, 32 * s);
      // 3-2. 비상 FIX 붉은 전화기 선반
      const phnX = q3X + 2.4 * tileSize;
      const phnY = q3Y + 3.4 * tileSize;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(phnX, phnY, 14 * s, 16 * s);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(phnX + 2 * s, phnY + 2 * s, 10 * s, 5 * s);
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(phnX + 3 * s, phnY + 9 * s, 3 * s, 3 * s);
      // 3-3. 공학용 계산기 & 퀀트 수식 노트
      const noteX = q3X + 6.8 * tileSize;
      const noteY = q3Y + 5.2 * tileSize;
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(noteX, noteY, 14 * s, 10 * s);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(noteX + 16 * s, noteY, 10 * s, 14 * s);

      // [4] 코인/크립토 코너 (우하단)
      // 4-1. GPU 오픈 채굴 랙 (6개 그래픽카드 쿨러 팬 & 연산 LED)
      const rigX = q4X + 7.6 * tileSize;
      const rigY = q4Y + 2.4 * tileSize;
      ctx.fillStyle = "#09090b";
      ctx.fillRect(rigX, rigY, 28 * s, 36 * s);
      ctx.strokeStyle = "#818cf8";
      ctx.strokeRect(rigX, rigY, 28 * s, 36 * s);
      for (let g = 0; g < 3; g++) {
        const gy = rigY + 3 * s + g * 10.5 * s;
        ctx.fillStyle = "#1e1b4b";
        ctx.fillRect(rigX + 2 * s, gy, 24 * s, 8.5 * s);
        const fanH = (time * 0.15 + g * 50) % 360;
        ctx.fillStyle = `hsl(${fanH}, 100%, 65%)`;
        ctx.beginPath();
        ctx.arc(rigX + 7 * s, gy + 4.2 * s, 3 * s, 0, Math.PI * 2);
        ctx.arc(rigX + 17 * s, gy + 4.2 * s, 3 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      // 4-2. 하드웨어 월렛 금고 & 몬스테라 화분
      pixelAssetManager.drawTile(ctx, "indoor", 1, 9, q4X + 1.0 * tileSize, q4Y + 5.0 * tileSize, 24 * s, 30 * s);
      // 4-3. 에너지 드링크 캔 탑 & 피자 박스
      ctx.fillStyle = "#22c55e"; ctx.fillRect(q4X + 6.8 * tileSize, q4Y + 5.2 * tileSize, 4 * s, 8 * s);
      ctx.fillStyle = "#eab308"; ctx.fillRect(q4X + 6.8 * tileSize + 5 * s, q4Y + 5.2 * tileSize, 4 * s, 8 * s);

    } else if (wsId === "music_studio" || wsId === "music") {
      // 🎵 음악작업실 전체 미니룸 인테리어 소품군
      // [1] 작곡실 코너 (좌상단)
      const gStX = q1X + 0.6 * tileSize;
      const gStY = q1Y + 2.3 * tileSize;
      ctx.fillStyle = "#475569";
      ctx.fillRect(gStX + 2 * s, gStY + 22 * s, 20 * s, 3 * s);
      ctx.fillStyle = "#e11d48"; ctx.fillRect(gStX + 3 * s, gStY + 8 * s, 6 * s, 12 * s);
      ctx.fillStyle = "#cbd5e1"; ctx.fillRect(gStX + 5 * s, gStY, 2 * s, 9 * s);
      ctx.fillStyle = "#d97706"; ctx.fillRect(gStX + 12 * s, gStY + 6 * s, 8 * s, 14 * s);
      ctx.fillStyle = "#cbd5e1"; ctx.fillRect(gStX + 15 * s, gStY, 2 * s, 7 * s);
      pixelAssetManager.drawTile(ctx, "indoor", 11, 8, q1X + 2.4 * tileSize, q1Y + 2.4 * tileSize, itemW, itemH);

      // [2] 보컬부스 코너 (우상단)
      pixelAssetManager.drawTile(ctx, "city", 19, 10, q2X + 8.0 * tileSize, q2Y + 2.3 * tileSize, itemW, itemH);
      pixelAssetManager.drawTile(ctx, "indoor", 12, 5, q2X + 1.0 * tileSize, q2Y + 2.3 * tileSize, itemW, itemH);

      // [3] 믹싱룸 코너 (좌하단)
      pixelAssetManager.drawTile(ctx, "city", 19, 10, q3X + 0.6 * tileSize, q3Y + 3.4 * tileSize, 24 * s, 30 * s);

      // [4] 마스터링 라운지 코너 (우하단)
      const reelX = q4X + 7.8 * tileSize;
      const reelY = q4Y + 2.4 * tileSize;
      ctx.fillStyle = "#1e1b4b";
      ctx.fillRect(reelX, reelY, 26 * s, 32 * s);
      ctx.strokeStyle = "#a855f7";
      ctx.strokeRect(reelX, reelY, 26 * s, 32 * s);
      const reelAng = time * 0.005;
      [reelX + 7 * s, reelX + 19 * s].forEach((rx, idx) => {
        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath(); ctx.arc(rx, reelY + 9 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#475569";
        ctx.beginPath();
        ctx.moveTo(rx - Math.cos(reelAng + idx) * 4 * s, reelY + 9 * s - Math.sin(reelAng + idx) * 4 * s);
        ctx.lineTo(rx + Math.cos(reelAng + idx) * 4 * s, reelY + 9 * s + Math.sin(reelAng + idx) * 4 * s);
        ctx.stroke();
      });
      pixelAssetManager.drawTile(ctx, "indoor", 1, 9, q4X + 1.0 * tileSize, q4Y + 5.0 * tileSize, itemW, itemH);

    } else {
      // 🎬 영상작업실 전체 미니룸 인테리어 소품군
      pixelAssetManager.drawTile(ctx, "city", 14, 10, q1X + 0.6 * tileSize, q1Y + 2.3 * tileSize, 26 * s, 30 * s);
      pixelAssetManager.drawTile(ctx, "indoor", 9, 8, q1X + 2.5 * tileSize, q1Y + 2.4 * tileSize, 20 * s, 20 * s);
      pixelAssetManager.drawTile(ctx, "indoor", 5, 8, q2X + 8.0 * tileSize, q2Y + 2.3 * tileSize, itemW, itemH);
      pixelAssetManager.drawTile(ctx, "city", 19, 10, q2X + 1.0 * tileSize, q2Y + 2.3 * tileSize, itemW, itemH);
      pixelAssetManager.drawTile(ctx, "indoor", 11, 8, q3X + 0.6 * tileSize, q3Y + 3.4 * tileSize, 24 * s, 30 * s);
      pixelAssetManager.drawTile(ctx, "city", 13, 11, q3X + 2.5 * tileSize, q3Y + 3.4 * tileSize, 20 * s, 20 * s);
      pixelAssetManager.drawTile(ctx, "city", 13, 11, q4X + 8.0 * tileSize, q4Y + 2.4 * tileSize, itemW, itemH);
      pixelAssetManager.drawTile(ctx, "indoor", 5, 8, q4X + 1.0 * tileSize, q4Y + 5.0 * tileSize, itemW, itemH);
    }
  };

  // 16. ★ 실제 미니홈피 스타일 룸 벽면 & 바닥 & 카펫 & 파티션 렌더러
  const drawMiniroomWallsAndFloors = (
    ctx: CanvasRenderingContext2D,
    wsId: string,
    startX: number,
    startY: number,
    cols: number,
    rows: number,
    tileSize: number,
    scale: number,
    time: number
  ) => {
    const roomWidth = cols * tileSize;
    const roomHeight = rows * tileSize;
    const centerX = startX + 10 * tileSize;
    const centerY = startY + 7 * tileSize;
    const wallHeight = 2.1 * tileSize; // 2.5D 입체 벽면 높이
    const botWallH = 1.9 * tileSize;  // 하단 2개 방 북쪽 벽면 높이

    // A. 4개 방의 고유한 바닥재 (Flooring) 렌더링 - 밋밋한 타일이 아닌 살아있는 도트 바닥 인테리어!
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = startX + c * tileSize;
        const ty = startY + r * tileSize;
        const isAlt = (r + c) % 2 === 0;

        if (wsId === "clinic") {
          // 한의원: 따스한 꿀색 온돌 대청마루 (Honey Oak Parquet with Planks & Nails)
          ctx.fillStyle = isAlt ? "#78350f" : "#92400e";
          ctx.fillRect(tx, ty, tileSize, tileSize);
          // 나무 널빤지 가로 틈새 & 나무못
          ctx.fillStyle = "#451a03";
          ctx.fillRect(tx, ty + tileSize - 2 * scale, tileSize, 2 * scale);
          ctx.fillRect(tx + (isAlt ? 8 : 28) * scale, ty, 2 * scale, tileSize - 2 * scale);
          ctx.fillStyle = "rgba(254, 240, 138, 0.08)";
          ctx.fillRect(tx, ty, tileSize, 2 * scale);
        } else if (wsId === "trading") {
          // 트레이딩룸: 다크 인디고 & 챠콜 모던 오피스 카펫 (Modern Cross-weave Carpet)
          ctx.fillStyle = isAlt ? "#1e293b" : "#334155";
          ctx.fillRect(tx, ty, tileSize, tileSize);
          ctx.fillStyle = "rgba(56, 189, 248, 0.06)";
          ctx.fillRect(tx + 4 * scale, ty + 4 * scale, tileSize - 8 * scale, tileSize - 8 * scale);
          ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
          ctx.strokeRect(tx, ty, tileSize, tileSize);
        } else if (wsId === "music_studio" || wsId === "music") {
          // 음악작업실: 클래식 체리우드 & 버건디 스튜디오 마루 (Dark Burgundy Cherrywood)
          ctx.fillStyle = isAlt ? "#3b0764" : "#4c0519";
          ctx.fillRect(tx, ty, tileSize, tileSize);
          ctx.fillStyle = "#2e1065";
          ctx.fillRect(tx, ty + tileSize - 2 * scale, tileSize, 2 * scale);
          ctx.fillStyle = "rgba(251, 113, 133, 0.06)";
          ctx.fillRect(tx, ty, tileSize, 2 * scale);
        } else {
          // 영상작업실: 다크 인더스트리얼 슬레이트 & 세이프티 그리드 플로어
          ctx.fillStyle = isAlt ? "#18181b" : "#27272a";
          ctx.fillRect(tx, ty, tileSize, tileSize);
          ctx.strokeStyle = "rgba(225, 29, 72, 0.08)";
          ctx.strokeRect(tx + 2 * scale, ty + 2 * scale, tileSize - 4 * scale, tileSize - 4 * scale);
        }
      }
    }

    // B. 가구 발치에 아늑하게 깔리는 전용 미니홈피 러그 (Cozy Accent Rugs - 가구 발치 크기 맞춤!)
    const rugW = 4.4 * tileSize;
    const rugH = 2.8 * tileSize;

    const rugCoords = [
      { x: startX + 2.3 * tileSize, y: startY + 2.8 * tileSize }, // 좌상단
      { x: centerX + 2.3 * tileSize, y: startY + 2.8 * tileSize }, // 우상단
      { x: startX + 2.3 * tileSize, y: centerY + 2.3 * tileSize }, // 좌하단
      { x: centerX + 2.3 * tileSize, y: centerY + 2.3 * tileSize }, // 우하단
    ];

    rugCoords.forEach(({ x: rx, y: ry }, idx) => {
      ctx.save();
      if (wsId === "clinic") {
        // 비단 옥빛 보료 러그 (황금 스티치 & 태슬)
        const rugColors = ["#064e3b", "#78350f", "#065f46", "#451a03"];
        const borderColors = ["#34d399", "#fbbf24", "#10b981", "#d97706"];
        ctx.fillStyle = rugColors[idx];
        ctx.fillRect(rx, ry, rugW, rugH);
        ctx.strokeStyle = borderColors[idx];
        ctx.lineWidth = 2 * scale;
        ctx.strokeRect(rx, ry, rugW, rugH);
        // 안쪽 보료 전통 격자 문양
        ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
        ctx.fillRect(rx + 6 * scale, ry + 6 * scale, rugW - 12 * scale, rugH - 12 * scale);
        ctx.strokeStyle = borderColors[idx];
        ctx.strokeRect(rx + 8 * scale, ry + 8 * scale, rugW - 16 * scale, rugH - 16 * scale);
        // 양쪽 모서리 프린지 태슬
        for (let f = 0; f < rugW; f += 8 * scale) {
          ctx.fillStyle = borderColors[idx];
          ctx.fillRect(rx + f, ry - 2 * scale, 3 * scale, 2 * scale);
          ctx.fillRect(rx + f, ry + rugH, 3 * scale, 2 * scale);
        }
      } else if (wsId === "trading") {
        // 프리미엄 네이비 & 차콜 오피스 러그 (스티치 보더 & 쉐브론 패턴)
        const borderColors = ["#38bdf8", "#60a5fa", "#818cf8", "#a78bfa"];
        ctx.fillStyle = "#0c1322";
        ctx.fillRect(rx, ry, rugW, rugH);
        ctx.strokeStyle = borderColors[idx];
        ctx.lineWidth = 1.5 * scale;
        ctx.strokeRect(rx, ry, rugW, rugH);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.18)";
        for (let gx = rx + 14 * scale; gx < rx + rugW; gx += 14 * scale) {
          ctx.beginPath(); ctx.moveTo(gx, ry); ctx.lineTo(gx, ry + rugH); ctx.stroke();
        }
      } else if (wsId === "music_studio" || wsId === "music") {
        // 클래식 버건디 페르시안 에스닉 러그
        const rugColors = ["#4c0519", "#3b0764", "#450a0a", "#2e1065"];
        const borderColors = ["#fb7185", "#c084fc", "#f43f5e", "#a855f7"];
        ctx.fillStyle = rugColors[idx];
        ctx.fillRect(rx, ry, rugW, rugH);
        ctx.strokeStyle = borderColors[idx];
        ctx.lineWidth = 2 * scale;
        ctx.strokeRect(rx, ry, rugW, rugH);
        ctx.strokeStyle = "rgba(254, 240, 138, 0.25)";
        ctx.strokeRect(rx + 8 * scale, ry + 8 * scale, rugW - 16 * scale, rugH - 16 * scale);
      } else {
        // 인더스트리얼 테크 스튜디오 펠트 매트 & 옐로우 세이프티 보더
        ctx.fillStyle = "#18181b";
        ctx.fillRect(rx, ry, rugW, rugH);
        ctx.strokeStyle = "#e11d48";
        ctx.lineWidth = 1.5 * scale;
        ctx.strokeRect(rx, ry, rugW, rugH);
      }
      ctx.restore();
    });

    // C. 2.5D 입체 벽면 (Walls - 상단 2개 방 + 하단 2개 방 완벽 구현!)
    const wall1W = 10 * tileSize;
    const wall2W = 10 * tileSize;

    // ==========================================
    // 1) 상단 2개 방 상단 벽체 (Top Tier Walls)
    // ==========================================

    // [1-1] 좌상단 방 상단 벽
    ctx.save();
    if (wsId === "clinic") {
      ctx.fillStyle = "#3e2723";
      ctx.fillRect(startX, startY, wall1W, wallHeight);
      ctx.fillStyle = "#271406";
      ctx.fillRect(startX, startY, wall1W, 6 * scale);
      ctx.fillRect(startX, startY + wallHeight - 5 * scale, wall1W, 5 * scale);
      for (let p = 0; p < 4; p++) {
        ctx.fillStyle = "#1f0f04";
        ctx.fillRect(startX + p * 2.5 * tileSize, startY, 5 * scale, wallHeight);
      }
      // 한옥 창문: 대나무 숲 실루엣 & 은은한 달빛
      const winX = startX + 1.2 * tileSize;
      const winY = startY + 10 * scale;
      const winW = 60 * scale;
      const winH = 45 * scale;
      ctx.fillStyle = "#064e3b";
      ctx.fillRect(winX, winY, winW, winH);
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 1.5 * scale;
      ctx.strokeRect(winX, winY, winW, winH);
      ctx.beginPath();
      ctx.moveTo(winX + winW / 2, winY); ctx.lineTo(winX + winW / 2, winY + winH);
      ctx.moveTo(winX, winY + winH / 2); ctx.lineTo(winX + winW, winY + winH / 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(254, 240, 138, 0.4)";
      ctx.beginPath(); ctx.arc(winX + winW * 0.7, winY + winH * 0.4, 10 * scale, 0, Math.PI * 2); ctx.fill();

      // 산수화 동양화 족자
      const scrX = startX + 6.5 * tileSize;
      ctx.fillStyle = "#fef3c7";
      ctx.fillRect(scrX, startY + 8 * scale, 32 * scale, 50 * scale);
      ctx.strokeStyle = "#78350f";
      ctx.strokeRect(scrX, startY + 8 * scale, 32 * scale, 50 * scale);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(scrX + 6 * scale, startY + 22 * scale, 20 * scale, 18 * scale);
    } else if (wsId === "trading") {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(startX, startY, wall1W, wallHeight);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(startX, startY, wall1W, 6 * scale);
      ctx.fillRect(startX, startY + wallHeight - 5 * scale, wall1W, 5 * scale);
    } else if (wsId === "music_studio" || wsId === "music") {
      ctx.fillStyle = "#2e1065";
      ctx.fillRect(startX, startY, wall1W, wallHeight);
      ctx.fillStyle = "#1e1b4b";
      ctx.fillRect(startX, startY, wall1W, 6 * scale);
      ctx.fillRect(startX, startY + wallHeight - 5 * scale, wall1W, 5 * scale);

      for (let px = startX + 10 * scale; px < startX + wall1W - 20 * scale; px += 18 * scale) {
        ctx.fillStyle = "#4c1d95";
        ctx.fillRect(px, startY + 12 * scale, 14 * scale, 28 * scale);
      }
      ctx.fillStyle = "#f43f5e";
      ctx.shadowColor = "#f43f5e";
      ctx.shadowBlur = 8;
      ctx.fillRect(startX + 1.5 * tileSize, startY + 4 * scale, 5 * tileSize, 2 * scale);
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = "#27272a";
      ctx.fillRect(startX, startY, wall1W, wallHeight);
      ctx.fillStyle = "#18181b";
      ctx.fillRect(startX, startY, wall1W, 6 * scale);
      ctx.fillRect(startX, startY + wallHeight - 5 * scale, wall1W, 5 * scale);

      [startX + 1.5 * tileSize, startX + 5.5 * tileSize].forEach((fx, fi) => {
        ctx.fillStyle = "#09090b";
        ctx.fillRect(fx, startY + 10 * scale, 34 * scale, 46 * scale);
        ctx.strokeStyle = "#e11d48";
        ctx.strokeRect(fx, startY + 10 * scale, 34 * scale, 46 * scale);
        ctx.fillStyle = fi === 0 ? "#38bdf8" : "#f59e0b";
        ctx.fillRect(fx + 4 * scale, startY + 14 * scale, 26 * scale, 24 * scale);
      });
    }
    ctx.restore();

    // [1-2] 우상단 방 상단 벽
    ctx.save();
    if (wsId === "clinic") {
      ctx.fillStyle = "#3e2723";
      ctx.fillRect(centerX, startY, wall2W, wallHeight);
      ctx.fillStyle = "#271406";
      ctx.fillRect(centerX, startY, wall2W, 6 * scale);
      ctx.fillRect(centerX, startY + wallHeight - 5 * scale, wall2W, 5 * scale);
      for (let p = 0; p < 4; p++) {
        ctx.fillStyle = "#1f0f04";
        ctx.fillRect(centerX + p * 2.5 * tileSize, startY, 5 * scale, wallHeight);
      }
      const tabX = centerX + 2.5 * tileSize;
      const tabY = startY + 12 * scale;
      ctx.fillStyle = "#78350f";
      ctx.fillRect(tabX, tabY, 80 * scale, 26 * scale);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.5 * scale;
      ctx.strokeRect(tabX, tabY, 80 * scale, 26 * scale);
      ctx.fillStyle = "#fef08a";
      ctx.font = `bold ${Math.floor(8 * scale)}px serif`;
      ctx.textAlign = "center";
      ctx.fillText("東 醫 寶 鑑", tabX + 40 * scale, tabY + 16 * scale);
    } else if (wsId === "trading") {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(centerX, startY, wall2W, wallHeight);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(centerX, startY, wall2W, 6 * scale);
      ctx.fillRect(centerX, startY + wallHeight - 5 * scale, wall2W, 5 * scale);

      const clkX = centerX + 1.0 * tileSize;
      const clkY = startY + 10 * scale;
      const clkW = wall2W - 2.0 * tileSize;
      const clkH = 34 * scale;
      ctx.fillStyle = "#020617";
      ctx.fillRect(clkX, clkY, clkW, clkH);
      ctx.strokeStyle = "#0284c7";
      ctx.strokeRect(clkX, clkY, clkW, clkH);
      ctx.fillStyle = "#38bdf8";
      ctx.font = `bold ${Math.floor(5.5 * scale)}px monospace`;
      ctx.textAlign = "center";
      ctx.fillText("[NYC 09:30]  [LON 14:30]  [TYO 23:30]  [SEOUL 10:30]", clkX + clkW / 2, clkY + 20 * scale);
    } else if (wsId === "music_studio" || wsId === "music") {
      ctx.fillStyle = "#2e1065";
      ctx.fillRect(centerX, startY, wall2W, wallHeight);
      ctx.fillStyle = "#1e1b4b";
      ctx.fillRect(centerX, startY, wall2W, 6 * scale);
      ctx.fillRect(centerX, startY + wallHeight - 5 * scale, wall2W, 5 * scale);

      [-25, 0, 25].forEach((rxOffset, i) => {
        const dX = centerX + 5 * tileSize + rxOffset * 1.5 * scale;
        const dY = startY + 25 * scale;
        ctx.fillStyle = "#09090b";
        ctx.fillRect(dX - 14 * scale, dY - 14 * scale, 28 * scale, 28 * scale);
        ctx.strokeStyle = i % 2 === 0 ? "#facc15" : "#e2e8f0";
        ctx.strokeRect(dX - 14 * scale, dY - 14 * scale, 28 * scale, 28 * scale);
        ctx.fillStyle = i % 2 === 0 ? "#eab308" : "#94a3b8";
        ctx.beginPath(); ctx.arc(dX, dY, 10 * scale, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#000000";
        ctx.beginPath(); ctx.arc(dX, dY, 3 * scale, 0, Math.PI * 2); ctx.fill();
      });
    } else {
      ctx.fillStyle = "#27272a";
      ctx.fillRect(centerX, startY, wall2W, wallHeight);
      ctx.fillStyle = "#18181b";
      ctx.fillRect(centerX, startY, wall2W, 6 * scale);
      ctx.fillRect(centerX, startY + wallHeight - 5 * scale, wall2W, 5 * scale);

      const fanX = centerX + 4 * tileSize;
      const fanY = startY + 16 * scale;
      ctx.fillStyle = "#09090b";
      ctx.fillRect(fanX, fanY, 44 * scale, 24 * scale);
      ctx.strokeStyle = "#22c55e";
      ctx.strokeRect(fanX, fanY, 44 * scale, 24 * scale);
      ctx.fillStyle = "#22c55e";
      ctx.font = `bold ${Math.floor(4 * scale)}px monospace`;
      ctx.fillText("5090 CLUSTER [98%]", fanX + 4 * scale, fanY + 14 * scale);
    }
    ctx.restore();

    // ==========================================
    // 2) 하단 2개 방 상단 벽체 (Bottom Tier Walls - 하단 방도 완벽한 미니룸 벽체 보유!)
    // ==========================================

    // [2-1] 좌하단 방 상단 벽 (치료실 / 선물옵션)
    ctx.save();
    if (wsId === "clinic") {
      // 치료실 벽체 (소나무 루버 & 14경락 전신 침구도)
      ctx.fillStyle = "#2e1a0e";
      ctx.fillRect(startX, centerY, wall1W, botWallH);
      ctx.fillStyle = "#1f0f04";
      ctx.fillRect(startX, centerY, wall1W, 5 * scale);
      ctx.fillRect(startX, centerY + botWallH - 4 * scale, wall1W, 4 * scale);

      // 14경락 전신 침구도 대형 벽걸이 차트 (혈자리 붉은 점들)
      const chartX = startX + 1.2 * tileSize;
      const chartY = centerY + 8 * scale;
      const chartW = 70 * scale;
      const chartH = botWallH - 14 * scale;
      ctx.fillStyle = "#fef3c7";
      ctx.fillRect(chartX, chartY, chartW, chartH);
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1.5 * scale;
      ctx.strokeRect(chartX, chartY, chartW, chartH);
      ctx.fillStyle = "#78350f";
      ctx.font = `bold ${Math.floor(6 * scale)}px sans-serif`;
      ctx.fillText("十四經絡 人體圖", chartX + 8 * scale, chartY + 12 * scale);
      // 인체 실루엣 & 혈자리 점들
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(chartX + 28 * scale, chartY + 16 * scale, 14 * scale, 32 * scale);
      ctx.fillStyle = "#ef4444";
      for (let dot = 0; dot < 6; dot++) {
        ctx.fillRect(chartX + 30 * scale + (dot % 2) * 8 * scale, chartY + 18 * scale + dot * 5 * scale, 2 * scale, 2 * scale);
      }

      // 멸균 소독기 온장고 (파란 UV 라이트)
      const uvX = startX + 6.8 * tileSize;
      const uvY = centerY + 8 * scale;
      ctx.fillStyle = "#334155";
      ctx.fillRect(uvX, uvY, 32 * scale, botWallH - 14 * scale);
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(uvX + 3 * scale, uvY + 4 * scale, 26 * scale, 14 * scale);
      ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
      ctx.fillRect(uvX + 5 * scale, uvY + 6 * scale, 22 * scale, 10 * scale);
    } else if (wsId === "trading") {
      // 선물옵션실 벽체 (FIX 초고속 네트워크 & 레이턴시 미터)
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(startX, centerY, wall1W, botWallH);
      ctx.fillStyle = "#020617";
      ctx.fillRect(startX, centerY, wall1W, 5 * scale);
      ctx.fillRect(startX, centerY + botWallH - 4 * scale, wall1W, 4 * scale);

      // FIX 네트워크 레이턴시 패널 (0.8ms LED)
      const fixX = startX + 1.0 * tileSize;
      const fixY = centerY + 8 * scale;
      ctx.fillStyle = "#020617";
      ctx.fillRect(fixX, fixY, 80 * scale, botWallH - 14 * scale);
      ctx.strokeStyle = "#22c55e";
      ctx.strokeRect(fixX, fixY, 80 * scale, botWallH - 14 * scale);
      ctx.fillStyle = "#22c55e";
      ctx.font = `bold ${Math.floor(5.5 * scale)}px monospace`;
      ctx.fillText("FIX LATENCY: 0.8ms [OK]", fixX + 6 * scale, fixY + 16 * scale);
      ctx.fillStyle = "#38bdf8";
      ctx.fillText("DMA DIRECT HIGH-FREQ", fixX + 6 * scale, fixY + 28 * scale);
    } else if (wsId === "music_studio" || wsId === "music") {
      ctx.fillStyle = "#1e1b4b";
      ctx.fillRect(startX, centerY, wall1W, botWallH);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(startX, centerY, wall1W, 5 * scale);
      ctx.fillRect(startX, centerY + botWallH - 4 * scale, wall1W, 4 * scale);
      for (let p = startX + 10 * scale; p < startX + wall1W - 20 * scale; p += 16 * scale) {
        ctx.fillStyle = "#312e81";
        ctx.fillRect(p, centerY + 8 * scale, 12 * scale, botWallH - 16 * scale);
      }
    } else {
      ctx.fillStyle = "#18181b";
      ctx.fillRect(startX, centerY, wall1W, botWallH);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(startX, centerY, wall1W, 5 * scale);
      ctx.fillRect(startX, centerY + botWallH - 4 * scale, wall1W, 4 * scale);
      ctx.fillStyle = "#e11d48";
      ctx.font = `bold ${Math.floor(5 * scale)}px monospace`;
      ctx.fillText("TIMELINE PLAYBACK 4K UHD 60P", startX + 1.5 * tileSize, centerY + 20 * scale);
    }
    ctx.restore();

    // [2-2] 우하단 방 상단 벽 (탕전실 / 크립토)
    ctx.save();
    if (wsId === "clinic") {
      // 탕전실 벽체 (내열 세라믹 타일 + 대형 배기 환풍기 + 매달린 약재 건조대)
      ctx.fillStyle = "#38200d";
      ctx.fillRect(centerX, centerY, wall2W, botWallH);
      ctx.fillStyle = "#1f0f04";
      ctx.fillRect(centerX, centerY, wall2W, 5 * scale);
      ctx.fillRect(centerX, centerY + botWallH - 4 * scale, wall2W, 4 * scale);

      // 대형 배기 환풍기 (회전 팬)
      const fanX = centerX + 1.2 * tileSize;
      const fanY = centerY + 8 * scale;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(fanX, fanY, 32 * scale, 32 * scale);
      ctx.strokeStyle = "#64748b";
      ctx.strokeRect(fanX, fanY, 32 * scale, 32 * scale);
      ctx.fillStyle = "#475569";
      ctx.beginPath();
      ctx.arc(fanX + 16 * scale, fanY + 16 * scale, 12 * scale, 0, Math.PI * 2);
      ctx.fill();
      const fAng = time * 0.01;
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2 * scale;
      for (let b = 0; b < 3; b++) {
        const bA = fAng + (b * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(fanX + 16 * scale, fanY + 16 * scale);
        ctx.lineTo(fanX + 16 * scale + Math.cos(bA) * 10 * scale, fanY + 16 * scale + Math.sin(bA) * 10 * scale);
        ctx.stroke();
      }

      // 매달린 한약재 건조 다발 (당귀, 인삼, 황기)
      const hX = centerX + 5.5 * tileSize;
      const hY = centerY + 8 * scale;
      ctx.fillStyle = "#78350f";
      ctx.fillRect(hX, hY, 40 * scale, 2 * scale);
      [0, 14, 28].forEach((hx, hi) => {
        ctx.fillStyle = hi === 1 ? "#ef4444" : "#fef08a";
        ctx.fillRect(hX + hx * scale + 4 * scale, hY + 4 * scale, 6 * scale, 18 * scale);
      });
    } else if (wsId === "trading") {
      // 크립토실 벽체 (비트코인/이더리움 네온사인 & 김치프리미엄 전광판)
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(centerX, centerY, wall2W, botWallH);
      ctx.fillStyle = "#020617";
      ctx.fillRect(centerX, centerY, wall2W, 5 * scale);
      ctx.fillRect(centerX, centerY + botWallH - 4 * scale, wall2W, 4 * scale);

      // 비트코인 ₿ / 이더리움 ♦ 네온사인
      const neonX = centerX + 1.2 * tileSize;
      const neonY = centerY + 10 * scale;
      ctx.fillStyle = "#f59e0b";
      ctx.font = `bold ${Math.floor(12 * scale)}px sans-serif`;
      ctx.fillText("₿", neonX, neonY + 14 * scale);
      ctx.fillStyle = "#818cf8";
      ctx.fillText("♦", neonX + 18 * scale, neonY + 14 * scale);

      // 김프 & 가스비 실시간 전광판
      const kpX = centerX + 3.0 * tileSize;
      const kpY = centerY + 8 * scale;
      ctx.fillStyle = "#020617";
      ctx.fillRect(kpX, kpY, 86 * scale, botWallH - 14 * scale);
      ctx.strokeStyle = "#818cf8";
      ctx.strokeRect(kpX, kpY, 86 * scale, botWallH - 14 * scale);
      ctx.fillStyle = "#38bdf8";
      ctx.font = `bold ${Math.floor(5.5 * scale)}px monospace`;
      ctx.fillText("K-PREMIUM: +1.84%", kpX + 6 * scale, kpY + 14 * scale);
      ctx.fillStyle = "#22c55e";
      ctx.fillText("GAS: 18 GWEI [LOW]", kpX + 6 * scale, kpY + 26 * scale);
    } else if (wsId === "music_studio" || wsId === "music") {
      ctx.fillStyle = "#1e1b4b";
      ctx.fillRect(centerX, centerY, wall2W, botWallH);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(centerX, centerY, wall2W, 5 * scale);
      ctx.fillRect(centerX, centerY + botWallH - 4 * scale, wall2W, 4 * scale);
      ctx.fillStyle = "#ef4444";
      ctx.font = `bold ${Math.floor(6 * scale)}px monospace`;
      ctx.fillText("● ON AIR", centerX + 3 * tileSize, centerY + 20 * scale);
    } else {
      ctx.fillStyle = "#18181b";
      ctx.fillRect(centerX, centerY, wall2W, botWallH);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(centerX, centerY, wall2W, 5 * scale);
      ctx.fillRect(centerX, centerY + botWallH - 4 * scale, wall2W, 4 * scale);
      ctx.fillStyle = "#38bdf8";
      ctx.font = `bold ${Math.floor(5 * scale)}px monospace`;
      ctx.fillText("COLOR GRADE: REC.709 D65", centerX + 2 * tileSize, centerY + 20 * scale);
    }
    ctx.restore();

    // D. 4개 방 분할 하프 글래스 파티션 벽 (Half Glass Office Partition Walls)
    ctx.save();
    ctx.fillStyle = "#334155";
    ctx.fillRect(startX, centerY - 2 * scale, roomWidth, 4 * scale);
    ctx.fillStyle = "rgba(56, 189, 248, 0.2)";
    ctx.fillRect(startX, centerY - 8 * scale, roomWidth, 6 * scale);

    ctx.fillStyle = "#334155";
    ctx.fillRect(centerX - 2 * scale, startY + wallHeight, 4 * scale, roomHeight - wallHeight);
    ctx.fillStyle = "rgba(56, 189, 248, 0.2)";
    ctx.fillRect(centerX - 6 * scale, startY + wallHeight, 4 * scale, roomHeight - wallHeight);
    ctx.restore();
  };

  // ==========================================
  // 메인 Canvas 렌더링 루프
  // ==========================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let lastTime = performance.now();

    const render = (time: number) => {
      const dt = Math.min((time - lastTime) / 1000, 0.1);
      lastTime = time;

      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      // 캔버스 배경 클리어
      ctx.fillStyle = "#08090f";
      ctx.fillRect(0, 0, rect.width, rect.height);

      // 룸 전체 그리드 크기 및 중심 계산
      const tileSize = 44 * scale;
      const [cols, rows] = config.grid_size;
      const roomWidth = cols * tileSize;
      const roomHeight = rows * tileSize;
      const startX = (rect.width - roomWidth) / 2 + offset.x;
      const startY = (rect.height - roomHeight) / 2 + offset.y + 14;

      const centerX = startX + 10 * tileSize;
      const centerY = startY + 7 * tileSize;
      const circlePodRadius = 2.45 * tileSize;

      // 1. ★ 실제 미니홈피 스타일 룸 벽면 & 바닥 & 카펫 & 파티션 렌더링
      const effectiveTheme = config.interiorTheme || config.workspace_id;
      drawMiniroomWallsAndFloors(ctx, effectiveTheme, startX, startY, cols, rows, tileSize, scale, time);

      // 2. 전체 공간 4등분 사분면 콤팩트 명판 렌더링 (보고실 스타일 + 해당 에이전트 컬러 투명 틴트)
      const zones = config.zones || [];
      const nonLeaderZones = zones.filter((z) => !z.isLeaderZone);

      const hexToRgba = (hex: string, alpha: number) => {
        const clean = (hex || "#38bdf8").replace("#", "");
        if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      };

      nonLeaderZones.forEach((zone) => {
        const [minX, minY, maxX, maxY] = zone.bounds;
        const zx = startX + minX * tileSize;
        const zy = startY + minY * tileSize;
        const zw = (maxX - minX + 1) * tileSize;

        // 해당 구역 소속 에이전트 컬러 우선 매칭 (없으면 zone.color)
        const zoneAgent = config.agents.find(
          (a) =>
            !a.isLeader &&
            a.coords[0] >= minX &&
            a.coords[0] <= maxX &&
            a.coords[1] >= minY &&
            a.coords[1] <= maxY
        );
        const accentColor = zoneAgent?.color || zone.color || "#38bdf8";

        ctx.save();
        ctx.font = `600 ${Math.floor(9.5 * scale)}px "Segoe UI", -apple-system, sans-serif`;
        const textW = ctx.measureText(zone.name).width;
        const badgeH = 18 * scale;
        const badgeW = Math.max(62 * scale, textW + 22 * scale);
        const isRightSide = minX >= 10;
        const badgeX = isRightSide ? zx + zw - badgeW - 8 * scale : zx + 8 * scale;
        const badgeY = zy + 6 * scale;

        // 다크 글래스 베이스 + 에이전트 컬러 반투명 틴트
        ctx.beginPath();
        ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 6 * scale);
        ctx.fillStyle = "rgba(10, 15, 28, 0.78)";
        ctx.fill();
        ctx.fillStyle = hexToRgba(accentColor, 0.16);
        ctx.fill();

        ctx.strokeStyle = hexToRgba(accentColor, 0.5);
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = "rgba(241, 245, 249, 0.95)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(zone.name, badgeX + badgeW / 2, badgeY + badgeH / 2);
        ctx.restore();
      });

      // 4. ★ 정중앙 원형 보고실 (Briefing Room: 중앙 책상 1개 + 상석 CIO + 맞은편 보고석)
      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, circlePodRadius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.fill();

      // 원형 글래스 테두리 링
      ctx.beginPath();
      ctx.arc(centerX, centerY, circlePodRadius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = 1.8;
      ctx.shadowColor = "rgba(56, 189, 248, 0.25)";
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 4방향 출입구 게이트
      [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].forEach((gateAngle) => {
        const gx = centerX + Math.cos(gateAngle) * circlePodRadius;
        const gy = centerY + Math.sin(gateAngle) * circlePodRadius;
        ctx.beginPath();
        ctx.arc(gx, gy, 7 * scale, 0, Math.PI * 2);
        ctx.fillStyle = "#0f172a";
        ctx.fill();
      });

      // 중앙 단일 회의 책상 (의자 + 노트북 실루엣 포함)
      const deskW = circlePodRadius * 1.12;
      const deskH = circlePodRadius * 0.44;
      const deskX = centerX - deskW / 2;
      const deskY = centerY - deskH / 2 + 2 * scale;

      const chairPositions: Array<[number, number, boolean]> = [
        [centerX, deskY - 9 * scale, true],
        [centerX - deskW * 0.3, deskY + deskH + 9 * scale, false],
        [centerX, deskY + deskH + 10 * scale, false],
        [centerX + deskW * 0.3, deskY + deskH + 9 * scale, false],
      ];
      chairPositions.forEach(([cx, cy, isCioChair]) => {
        ctx.beginPath();
        ctx.arc(cx, cy, (isCioChair ? 6.5 : 5.5) * scale, 0, Math.PI * 2);
        ctx.fillStyle = isCioChair ? "rgba(56, 189, 248, 0.28)" : "rgba(148, 163, 184, 0.2)";
        ctx.fill();
        ctx.strokeStyle = isCioChair ? "rgba(56, 189, 248, 0.65)" : "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.roundRect(deskX, deskY, deskW, deskH, 8 * scale);
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
      ctx.fillRect(centerX - 8 * scale, deskY + 4 * scale, 16 * scale, 5 * scale);

      // 보고실 상단 명판
      const podBadgeW = 76 * scale;
      const podBadgeH = 18 * scale;
      const podBadgeY = centerY - circlePodRadius - 12 * scale;
      ctx.fillStyle = "rgba(10, 15, 28, 0.82)";
      ctx.beginPath();
      ctx.roundRect(centerX - podBadgeW / 2, podBadgeY, podBadgeW, podBadgeH, 6 * scale);
      ctx.fill();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `600 ${Math.floor(9.5 * scale)}px "Segoe UI", -apple-system, sans-serif`;
      ctx.fillStyle = "#bae6fd";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("보고실", centerX, podBadgeY + podBadgeH / 2);
      ctx.restore();

      // ==========================================
      // 4.5. 각 워크스페이스 코너 & 벽면 환경 장식 렌더링
      // ==========================================
      drawRoomAmbienceDecor(ctx, effectiveTheme, startX, startY, cols, rows, tileSize, scale, time);

      // ==========================================
      // 5. 각 워크스페이스별 특화된 도트 가구 & 설비 렌더링
      // ==========================================
      config.stations.forEach((st) => {
        // 보고실 원형 내부 스테이션은 오피스 가구(서랍·프린터·큰 모니터) 중복 렌더링 제외
        if (Math.hypot(st.coords[0] - 10, st.coords[1] - 7) < 2.8) return;
        const sx = startX + st.coords[0] * tileSize;
        const sy = startY + st.coords[1] * tileSize;

        ctx.save();

        // 1) 한의원 가구들
        if (st.id === "therapy_bed") {
          drawPixelTherapyBed(ctx, sx, sy, scale);
        } else if (st.id === "herb_pot") {
          drawPixelHerbPharmacy(ctx, sx, sy, scale, time);
        } else if (st.id === "diag_desk") {
          drawPixelDiagnosisDesk(ctx, sx, sy, scale);
        } else if (st.id === "rag_shelf") {
          drawPixelArchiveShelves(ctx, sx, sy, scale, time);
        }
        // 2) 트레이딩룸 가구들
        else if (st.id === "kr_desk") {
          drawPixelKrTraderDesk(ctx, sx, sy, scale);
        } else if (st.id === "us_desk") {
          drawPixelUsTraderDesk(ctx, sx, sy, scale);
        } else if (st.id === "deriv_desk") {
          drawPixelDerivativesDesk(ctx, sx, sy, scale, time);
        } else if (st.id === "crypto_desk") {
          drawPixelCryptoDesk(ctx, sx, sy, scale, time);
        }
        // 3) 음악작업실 가구들
        else if (st.id === "synth_desk") {
          drawPixelSynthDesk(ctx, sx, sy, scale);
        } else if (st.id === "mic_booth") {
          drawPixelVocalBooth(ctx, sx, sy, scale, time);
        } else if (st.id === "mix_console") {
          drawPixelMixerConsole(ctx, sx, sy, scale, time);
        } else if (st.id === "master_rack") {
          drawPixelMixerConsole(ctx, sx, sy, scale, time);
        }
        // 4) 영상작업실 가구들
        else if (st.id === "render_cluster" || st.id === "h3_cluster") {
          drawPixelRenderFarm(ctx, sx, sy, scale, time);
        } else if (st.id === "story_table") {
          drawPixelStoryboardTable(ctx, sx, sy, scale);
        } else if (st.id === "edit_desk") {
          drawPixelEditTimelineDesk(ctx, sx, sy, scale);
        } else if (st.id === "color_suite") {
          drawPixelEditTimelineDesk(ctx, sx, sy, scale);
        }
        // 5) 커스텀 가구 fallback
        else {
          drawPixelKrTraderDesk(ctx, sx, sy, scale);
        }

        // 공통 스테이션 이름 라벨 (팀장석 제외)
        if (!st.id.includes("leader") && !st.id.includes("cio") && !st.id.includes("prod") && !st.id.includes("dir_console")) {
          ctx.font = `bold ${Math.floor(9 * scale)}px sans-serif`;
          ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
          ctx.textAlign = "center";
          ctx.fillText(st.name.split(" ")[0], sx, sy + 22 * scale);
        }

        ctx.restore();
      });

      // ==========================================
      // 6. 에이전트 미니미 물리 보간 및 렌더링
      // ==========================================
      setAgentsVisualState((prev) => {
        return prev.map((av) => {
          const speed = 2.4 * dt;
          const dx = av.targetX - av.currentX;
          const dy = av.targetY - av.currentY;
          const dist = Math.hypot(dx, dy);

          let newX = av.currentX;
          let newY = av.currentY;
          let stepPhase = av.stepPhase;

          if (dist > 0.05) {
            newX += (dx / dist) * Math.min(speed, dist);
            newY += (dy / dist) * Math.min(speed, dist);
            stepPhase += dt * 10;
          }

          const bob = Math.sin(time * 0.005 + av.id.length) * 2;

          return {
            ...av,
            currentX: newX,
            currentY: newY,
            bobOffset: bob,
            stepPhase,
          };
        });
      });

      // 에이전트 그리기
      agentsVisualState.forEach((av) => {
        const agentData = config.agents.find((a) => a.agent_id === av.id);
        if (!agentData) return;

        const isSelected = selectedAgentId === av.id;
        const isHovered = hoveredAgentId === av.id;
        const isLeader = agentData.isLeader;

        const px = startX + av.currentX * tileSize + tileSize / 2;
        const py = startY + av.currentY * tileSize + tileSize / 2 + av.bobOffset;

        // 그림자
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(px, py + 14 * scale, 12 * scale, 5 * scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
        ctx.fill();
        ctx.restore();

        // 팀장 골드 오라 또는 선택 링
        if (isLeader) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 24 * scale, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(245, 158, 11, 0.5)";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          const starAngle = (time * 0.0025) % (Math.PI * 2);
          const starX = px + Math.cos(starAngle) * 24 * scale;
          const starY = py + Math.sin(starAngle) * 24 * scale;
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(starX - 2, starY - 2, 4, 4);
          ctx.restore();
        }

        if (isSelected) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 23 * scale, 0, Math.PI * 2);
          ctx.strokeStyle = "#FF617F";
          ctx.lineWidth = 2.5;
          ctx.shadowColor = "#FF617F";
          ctx.shadowBlur = 10;
          ctx.stroke();

          const ringAngle = (time * 0.0035) % (Math.PI * 2);
          const dotX = px + Math.cos(ringAngle) * 23 * scale;
          const dotY = py + Math.sin(ringAngle) * 23 * scale;
          ctx.beginPath();
          ctx.arc(dotX, dotY, 3.5 * scale, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.restore();
        } else if (isHovered) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, 21 * scale, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        }

        // 도트 미니미 캐릭터 바디
        ctx.save();
        const isMoving = Math.hypot(av.targetX - av.currentX, av.targetY - av.currentY) > 0.05;
        const footSwing = isMoving ? Math.sin(av.stepPhase) * 3 * scale : 0;

        // 발
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(px - 6 * scale - footSwing, py + 10 * scale, 4 * scale, 4 * scale);
        ctx.fillRect(px + 2 * scale + footSwing, py + 10 * scale, 4 * scale, 4 * scale);

        // 몸통
        ctx.fillStyle = isLeader ? "#d97706" : agentData.color || "#856292";
        ctx.fillRect(px - 8 * scale, py - 4 * scale, 16 * scale, 14 * scale);

        // 벨트 / 단추
        ctx.fillStyle = isLeader ? "#fef08a" : "#ffffff";
        ctx.fillRect(px - 1 * scale, py - 1 * scale, 2 * scale, 3 * scale);

        // 머리
        ctx.fillStyle = "#ffd1b3";
        ctx.fillRect(px - 7 * scale, py - 16 * scale, 14 * scale, 12 * scale);

        // 머리카락
        ctx.fillStyle = isLeader ? "#451a03" : "#2d1a38";
        ctx.fillRect(px - 8 * scale, py - 18 * scale, 16 * scale, 5 * scale);
        ctx.fillRect(px - 8 * scale, py - 16 * scale, 3 * scale, 7 * scale);
        ctx.fillRect(px + 5 * scale, py - 16 * scale, 3 * scale, 7 * scale);

        // 눈동자
        const eyeOffsetX = av.facing === "left" ? -2 * scale : 2 * scale;
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(px - 4 * scale + eyeOffsetX, py - 12 * scale, 2 * scale, 3 * scale);
        ctx.fillRect(px + 2 * scale + eyeOffsetX, py - 12 * scale, 2 * scale, 3 * scale);

        // 팀장 왕관
        if (isLeader) {
          ctx.fillStyle = "#facc15";
          ctx.fillRect(px - 5 * scale, py - 23 * scale, 10 * scale, 4 * scale);
          ctx.fillRect(px - 6 * scale, py - 25 * scale, 2 * scale, 3 * scale);
          ctx.fillRect(px - 1 * scale, py - 26 * scale, 2 * scale, 4 * scale);
          ctx.fillRect(px + 4 * scale, py - 25 * scale, 2 * scale, 3 * scale);
        }
        ctx.restore();

        // 상태 뱃지
        const stateColorMap: Record<AgentState, string> = {
          IDLE: "#94a3b8",
          THINKING: "#38bdf8",
          TOOL_CALL: "#fb923c",
          WORKING: "#34d399",
          DONE: "#a78bfa",
          ERROR: "#f87171",
        };
        const badgeColor = stateColorMap[agentData.state] || "#94a3b8";

        ctx.save();
        const badgeY = isLeader ? py - 32 * scale : py - 26 * scale;
        ctx.beginPath();
        ctx.arc(px, badgeY, 4 * scale, 0, Math.PI * 2);
        ctx.fillStyle = badgeColor;
        ctx.shadowColor = badgeColor;
        ctx.shadowBlur = 6;
        ctx.fill();

        if (
          agentData.state === "THINKING" ||
          agentData.state === "TOOL_CALL" ||
          agentData.state === "WORKING"
        ) {
          const pulseR = 4 * scale + (Math.sin(time * 0.008) + 1) * 3 * scale;
          ctx.beginPath();
          ctx.arc(px, badgeY, pulseR, 0, Math.PI * 2);
          ctx.strokeStyle = badgeColor;
          ctx.lineWidth = 1;
          ctx.stroke();
        } else if (agentData.state === "IDLE") {
          // 잠자는 코골이 애니메이션: 콧방울 + 떠오르는 Z z z
          const breath = (Math.sin(time * 0.0032 + px * 0.1) + 1) * 0.5;
          // 콧방울 (snoring bubble)
          const bubR = (2.2 + breath * 2.6) * scale;
          ctx.beginPath();
          ctx.arc(px + 6 * scale, py - 8 * scale, bubR, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
          ctx.fill();
          ctx.strokeStyle = "rgba(224, 242, 254, 0.9)";
          ctx.lineWidth = 0.8;
          ctx.stroke();

          // 떠오르는 Z z z 3단계 파티클
          const zChars = ["z", "z", "Z"];
          for (let zi = 0; zi < 3; zi++) {
            const phase = ((time * 0.00055 + zi * 0.33 + px * 0.01) % 1);
            const zx = px + (8 + Math.sin(phase * Math.PI * 2) * 3 + zi * 3) * scale;
            const zy = py - (18 + phase * 22) * scale;
            const alpha = phase < 0.2 ? phase / 0.2 : Math.max(0, 1 - (phase - 0.2) / 0.8);
            ctx.font = `bold ${Math.floor((8 + zi * 2) * scale)}px monospace`;
            ctx.fillStyle = `rgba(186, 230, 253, ${alpha.toFixed(2)})`;
            ctx.textAlign = "center";
            ctx.fillText(zChars[zi], zx, zy);
          }
        }
        ctx.restore();

        // 에이전트 이름표 라벨 (모던 글래스 필 · 이모지 제거)
        ctx.save();
        ctx.font = `600 ${Math.floor(10 * scale)}px "Segoe UI", -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const nameText = agentData.name.split(" ")[0];
        const textMetrics = ctx.measureText(nameText);
        const nameBgW = textMetrics.width + 16;
        const nameBgH = 16 * scale;
        const pillX = px - nameBgW / 2;
        const pillY = py + 15 * scale;

        ctx.fillStyle = isLeader ? "rgba(15, 23, 42, 0.88)" : "rgba(10, 15, 28, 0.82)";
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, nameBgW, nameBgH, 6 * scale);
        ctx.fill();
        ctx.strokeStyle = isLeader ? "rgba(56, 189, 248, 0.55)" : isSelected ? "rgba(255, 97, 127, 0.7)" : "rgba(255, 255, 255, 0.12)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = isLeader ? "#bae6fd" : isSelected ? "#fda4af" : "rgba(241, 245, 249, 0.95)";
        ctx.fillText(nameText, px, pillY + nameBgH / 2);
        ctx.restore();

        // 실시간 말풍선 (IDLE 수면 상태일 때는 zzZ  zzZ 표시)
        const bubbleRawText = agentData.state === "IDLE" ? "zzZ  zzZ" : agentData.status_message;
        if (bubbleRawText) {
          ctx.save();
          ctx.font = `500 ${Math.floor(10 * scale)}px sans-serif`;
          const msgMetrics = ctx.measureText(bubbleRawText);
          const bubbleW = Math.min(240, msgMetrics.width + 16);
          const bubbleH = 22 * scale;
          const bubbleX = px - bubbleW / 2;
          const bubbleY = isLeader ? py - 60 * scale : py - 54 * scale;

          ctx.fillStyle = "rgba(18, 18, 28, 0.95)";
          ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.roundRect(bubbleX, bubbleY, bubbleW, bubbleH, 6);
          ctx.fill();

          ctx.strokeStyle = isLeader ? "#f59e0b" : isSelected ? "#FF617F" : config.themeColor;
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // 꼬리
          ctx.beginPath();
          ctx.moveTo(px - 4, bubbleY + bubbleH);
          ctx.lineTo(px, bubbleY + bubbleH + 5);
          ctx.lineTo(px + 4, bubbleY + bubbleH);
          ctx.fillStyle = "rgba(18, 18, 28, 0.95)";
          ctx.fill();
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.fillStyle = agentData.state === "IDLE" ? "#bae6fd" : isLeader ? "#fef3c7" : "#ffffff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          let displayText = bubbleRawText;
          if (msgMetrics.width > bubbleW - 16) {
            displayText = displayText.slice(0, 18) + "...";
          }
          ctx.fillText(displayText, px, bubbleY + bubbleH / 2);
          ctx.restore();
        }
      });

      // 외곽 프레임 (세련된 글래스 헤어라인)
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.strokeRect(startX, startY, roomWidth, roomHeight);

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [config, selectedAgentId, scale, offset, hoveredAgentId, agentsVisualState]);

  // 마우스 클릭 시 에이전트 선택
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const tileSize = 44 * scale;
    const [cols, rows] = config.grid_size;
    const roomWidth = cols * tileSize;
    const roomHeight = rows * tileSize;
    const startX = (rect.width - roomWidth) / 2 + offset.x;
    const startY = (rect.height - roomHeight) / 2 + offset.y + 14;

    for (const av of agentsVisualState) {
      const px = startX + av.currentX * tileSize + tileSize / 2;
      const py = startY + av.currentY * tileSize + tileSize / 2 + av.bobOffset;
      const dist = Math.hypot(clickX - px, clickY - py);
      if (dist < 26 * scale) {
        onSelectAgent(av.id);
        return;
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanning) {
      setOffset({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const moveX = e.clientX - rect.left;
    const moveY = e.clientY - rect.top;

    const tileSize = 44 * scale;
    const [cols, rows] = config.grid_size;
    const roomWidth = cols * tileSize;
    const roomHeight = rows * tileSize;
    const startX = (rect.width - roomWidth) / 2 + offset.x;
    const startY = (rect.height - roomHeight) / 2 + offset.y + 14;

    let foundId: string | null = null;
    for (const av of agentsVisualState) {
      const px = startX + av.currentX * tileSize + tileSize / 2;
      const py = startY + av.currentY * tileSize + tileSize / 2 + av.bobOffset;
      if (Math.hypot(moveX - px, moveY - py) < 26 * scale) {
        foundId = av.id;
        break;
      }
    }
    setHoveredAgentId(foundId);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || e.shiftKey) {
      setIsPanning(true);
      setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  const handleResetView = () => {
    const canvas = canvasRef.current;
    const [cols] = config.grid_size || [20, 14];
    if (canvas && canvas.clientWidth > 0) {
      const availW = Math.max(200, canvas.clientWidth - 24);
      const fitScale = Math.min(2.0, Math.max(0.4, availW / (cols * 44)));
      setScale(Number(fitScale.toFixed(3)));
    } else {
      setScale(0.95);
    }
    setOffset({ x: 0, y: 0 });
  };

  const renderBookPositions = (
    positions?: Array<{ code: string; name: string; ret_pct?: number; last_px?: number; entry_px?: number; unreal_pnl?: number; qty?: number; origin?: string }>,
    showOrigin = false
  ) => {
    if (!positions || positions.length === 0) {
      return <span className="text-slate-500 text-[11.5px]">현금대기</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-x-[10px] gap-y-[2px]">
        {positions.map((p, idx) => {
          const r = typeof p.ret_pct === "number" ? p.ret_pct : 0;
          const entryPx = Number(p.entry_px || 0);
          const lastPx = Number(p.last_px || entryPx);
          const pnl =
            typeof p.unreal_pnl === "number"
              ? p.unreal_pnl
              : Math.round((lastPx - entryPx) * Number(p.qty || 0));
          const signVal = pnl !== 0 ? pnl : r;
          const posColor = signVal > 0 ? "text-red-400" : signVal < 0 ? "text-sky-400" : "text-slate-300";
          const orig = showOrigin && p.origin === "보유" ? "보유" : "";
          return (
            <span key={p.code || idx} className="inline-flex items-center gap-[5px] text-[12px]">
              <span className="text-slate-200 font-semibold">{p.name}</span>
              {orig ? (
                <span className="px-[5px] py-[0.5px] rounded-full text-[9.5px] font-bold border bg-amber-500/15 border-amber-400/35 text-amber-200">
                  {orig}
                </span>
              ) : null}
              {entryPx > 0 ? (
                <span className="text-slate-400 text-[11px]">
                  진입 {entryPx.toLocaleString()}
                  {lastPx > 0 ? `→${lastPx.toLocaleString()}` : ""}
                </span>
              ) : null}
              <span className={`font-bold ${posColor}`}>
                {pnl > 0 ? "+" : ""}
                {Math.round(pnl).toLocaleString()}원 ({r > 0 ? "+" : ""}
                {r.toFixed(2)}%)
              </span>
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-[#08090f] overflow-hidden select-none flex flex-col"
    >
      {/* 1행: 좌측 현재 시각(LIVE) + 우측 일시정지/줌 컨트롤 (동일 레벨) */}
      <div className="shrink-0 px-[12px] pt-[8px] pb-[4px] flex items-center justify-between gap-[8px] z-20">
        {config.workspace_id === "nss_alpha_desk" && dualBook ? (
          <div className="inline-flex items-center gap-[7px] bg-slate-950/75 backdrop-blur-xl px-[11px] py-[5px] rounded-[10px] border border-white/[0.09] shadow-lg font-mono tabular-nums">
            <span className="w-[7px] h-[7px] rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
            <span className="text-[11px] font-extrabold tracking-widest text-emerald-300">LIVE</span>
            <span className="text-[12px] font-semibold text-slate-200">{dualBook.mtmTime}</span>
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-[6px] bg-slate-950/70 backdrop-blur-xl px-[10px] py-[5px] rounded-[10px] border border-white/[0.09] shadow-lg shrink-0">
          {onToggleSimulate && (
            <button
              onClick={onToggleSimulate}
              className={`px-[8px] py-[3px] rounded-[6px] text-[10.5px] font-semibold transition-all flex items-center gap-[5px] ${isSimulating
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                : "bg-white/5 text-slate-400 hover:text-white"
                }`}
              title="시뮬레이션 토글"
            >
              {isSimulating ? (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
              ) : (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20" /></svg>
              )}
              <span>{isSimulating ? "일시정지" : "재생"}</span>
            </button>
          )}

          <div className="h-[12px] w-[1px] bg-white/10 mx-[2px]" />

          <button
            onClick={() => setScale((s) => Math.min(1.6, s + 0.1))}
            className="w-[26px] h-[26px] rounded-[6px] bg-white/5 hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center text-[12px] font-bold transition-colors"
            title="확대 (+)"
          >
            +
          </button>
          <button
            onClick={() => setScale((s) => Math.max(0.5, s - 0.1))}
            className="w-[26px] h-[26px] rounded-[6px] bg-white/5 hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center text-[12px] font-bold transition-colors"
            title="축소 (-)"
          >
            -
          </button>
          <button
            onClick={handleResetView}
            className="px-[8px] py-[3px] rounded-[6px] bg-white/5 hover:bg-white/15 text-white/70 hover:text-white text-[11px] font-mono transition-colors"
            title="화면 뷰 초기화"
          >
            100%
          </button>
        </div>
      </div>

      {/* 2행: 일시정지 바 아래 ~ 워크룸 사이 고정형 듀얼북 전광판 (DAY 50% | SWING 50%) */}
      {config.workspace_id === "nss_alpha_desk" && dualBook && (
        <div
          className="shrink-0 mx-[12px] mb-[4px] rounded-[10px] border grid grid-cols-2 divide-x divide-white/[0.08] font-mono tabular-nums overflow-hidden z-20"
          style={{
            background:
              "repeating-linear-gradient(0deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 1px, transparent 1px, transparent 3px), linear-gradient(180deg, #070b16 0%, #050811 100%)",
            borderColor: "var(--zena-pink-border, rgba(52, 211, 153, 0.4))",
            boxShadow:
              "inset 0 0 18px rgba(0,0,0,0.6), 0 0 12px var(--zena-pink-glow, rgba(16, 185, 129, 0.14))",
          }}
        >
          {/* 좌측 50%: DAY BOOK */}
          <div className="px-[14px] py-[7px] flex flex-wrap items-center justify-between gap-x-[12px] gap-y-[3px] min-w-0">
            <div className="flex items-center gap-[8px] shrink-0">
              <span className="px-[6px] py-[1px] rounded bg-sky-500/15 border border-sky-400/35 text-sky-300 text-[11px] font-bold tracking-wider">
                DAY
              </span>
              <span
                className={`text-[15px] font-extrabold tracking-tight ${
                  dualBook.day.retPct > 0
                    ? "text-red-400"
                    : dualBook.day.retPct < 0
                    ? "text-sky-400"
                    : "text-slate-300"
                }`}
                style={{
                  textShadow:
                    dualBook.day.retPct > 0
                      ? "0 0 10px rgba(248,113,113,0.45)"
                      : dualBook.day.retPct < 0
                      ? "0 0 10px rgba(56,189,248,0.45)"
                      : "none",
                }}
              >
                {dualBook.day.retPct > 0 ? "+" : ""}
                {dualBook.day.retPct.toFixed(2)}%
              </span>
            </div>
            <div className="min-w-0">{renderBookPositions(dualBook.day.positions)}</div>
          </div>

          {/* 우측 50%: SWING BOOK */}
          <div className="px-[14px] py-[7px] flex flex-wrap items-center justify-between gap-x-[12px] gap-y-[3px] min-w-0">
            <div className="flex items-center gap-[8px] shrink-0">
              <span className="px-[6px] py-[1px] rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-bold tracking-wider">
                SWING
              </span>
              <span
                className={`text-[15px] font-extrabold tracking-tight ${
                  dualBook.swing.retPct > 0
                    ? "text-red-400"
                    : dualBook.swing.retPct < 0
                    ? "text-sky-400"
                    : "text-slate-300"
                }`}
                style={{
                  textShadow:
                    dualBook.swing.retPct > 0
                      ? "0 0 10px rgba(248,113,113,0.45)"
                      : dualBook.swing.retPct < 0
                      ? "0 0 10px rgba(56,189,248,0.45)"
                      : "none",
                }}
              >
                {dualBook.swing.retPct > 0 ? "+" : ""}
                {dualBook.swing.retPct.toFixed(2)}%
              </span>
            </div>
            <div className="min-w-0">{renderBookPositions(dualBook.swing.positions, true)}</div>
          </div>
        </div>
      )}

      {/* 메인 2D Canvas 래퍼 */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className={`w-full h-full flex-1 ${isPanning ? "cursor-grabbing" : hoveredAgentId ? "cursor-pointer" : "cursor-default"
            }`}
        />

        {/* 하단 미니멀 컨트롤 힌트 */}
        <div className="absolute bottom-[8px] left-[14px] right-[14px] pointer-events-none flex items-center justify-between text-[10px] text-slate-500 font-mono">
          <span>클릭: 상세 · Shift+드래그: 이동</span>
          <span>보고실 · 4분과</span>
        </div>
      </div>
    </div>
  );
};

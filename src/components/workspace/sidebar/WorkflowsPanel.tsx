import React, { useState } from "react";
import { WorkstationWorkflow } from "@/types/workspace";
import { IconCpu, IconPlay, IconPlus, IconTerminal, IconX } from "./SidebarIcons";
import { PreviewBanner, SidebarEmptyState, SidebarPanelHeader } from "./SidebarPrimitives";

type Props = {
  workflows: WorkstationWorkflow[];
  nodeStatus?: "online" | "offline";
  onTriggerWorkflow: (id: string) => void;
  onViewLogs?: (wf: WorkstationWorkflow) => void;
  onCreateWorkflow?: (data: {
    name: string;
    description: string;
    dockerImage: string;
    vramUsage: string;
  }) => void;
};

export const WorkflowsPanel = ({
  workflows,
  nodeStatus = "offline",
  onTriggerWorkflow,
  onViewLogs,
  onCreateWorkflow,
}: Props) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newWfName, setNewWfName] = useState("");
  const [newWfDesc, setNewWfDesc] = useState("");
  const [newWfImage, setNewWfImage] = useState("");
  const [newWfVram, setNewWfVram] = useState("~16GB");

  const isOnline = nodeStatus === "online";

  return (
    <div className="flex flex-col h-full bg-transparent relative">
      <SidebarPanelHeader
        title="5090 워크플로우"
        subtitle="RTX 5090 32GB · Docker 작업 제어"
        action={
          <div className="flex items-center gap-1.5">
            <span
              className={`px-[6px] py-[2px] border text-[9.5px] font-mono font-semibold rounded-[6px] flex items-center gap-[4px] ${
                isOnline
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                  : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)]"
              }`}
            >
              <span
                className={`w-[5px] h-[5px] rounded-full ${
                  isOnline ? "bg-emerald-400 animate-pulse" : "bg-[var(--dsh-text-muted)]"
                }`}
              />
              {isOnline ? "ONLINE" : "PREVIEW"}
            </span>
            {onCreateWorkflow && (
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="h-[26px] px-[8px] rounded-[7px] text-[11px] font-semibold flex items-center gap-1 transition-all active:scale-95 cursor-pointer hover:brightness-110"
                style={{
                  border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
                  backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                  color: "var(--zena-pink, #ff5c8a)",
                }}
              >
                <IconPlus size={12} />
                <span>등록</span>
              </button>
            )}
          </div>
        }
      />

      {!isOnline && (
        <PreviewBanner text="5090 Runner 미연결 상태 · 프리뷰(시뮬레이션) 모드로 표시됩니다." />
      )}

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[8px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {workflows.length === 0 ? (
          <SidebarEmptyState
            icon={<IconCpu size={18} />}
            title="등록된 워크플로우가 없습니다"
            description="우측 상단 등록 버튼으로 새 5090 도커 작업을 추가할 수 있습니다."
          />
        ) : (
          workflows.map((wf) => {
            const isRunning = wf.status === "running";
            const isCompleted = wf.status === "completed";

            return (
              <div
                key={wf.id}
                className="p-[12px] rounded-[12px] bg-[var(--dsh-card-bg)] border border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)] transition-all flex flex-col gap-[8px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-[13px] text-[var(--dsh-text-primary)] leading-snug">
                    {wf.name}
                  </span>
                  <span
                    className={`font-mono text-[9.5px] px-[7px] py-[2px] rounded-full font-semibold border shrink-0 ${
                      isRunning
                        ? "bg-amber-500/10 text-amber-400 border-amber-500/30 animate-pulse"
                        : isCompleted
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                        : "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border-[var(--dsh-border-subtle)]"
                    }`}
                  >
                    {wf.status.toUpperCase()}
                  </span>
                </div>

                <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-relaxed">
                  {wf.description}
                </p>

                <div className="p-[8px] rounded-[8px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[10.5px] font-mono text-[var(--dsh-text-secondary)] flex flex-col gap-[3px]">
                  <div className="truncate">Image: {wf.dockerImage}</div>
                  <div className="flex items-center gap-1.5 truncate">
                    <IconCpu size={11} className="shrink-0 text-[var(--dsh-text-muted)]" />
                    <span className="truncate">
                      {wf.targetGpu} {wf.vramUsage ? `(${wf.vramUsage})` : ""}
                    </span>
                  </div>
                  {wf.containerId && (
                    <div className="truncate text-[var(--dsh-text-muted)]">
                      CID: {wf.containerId}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-[6px] border-t border-[var(--dsh-border-subtle)]">
                  <button
                    type="button"
                    onClick={() => onViewLogs?.(wf)}
                    className="h-[28px] px-[8px] rounded-[7px] text-[11px] font-medium text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="우측 캔버스에서 도커 실행 로그 보기"
                  >
                    <IconTerminal size={12} />
                    <span>로그 보기</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onTriggerWorkflow(wf.id)}
                    disabled={isRunning}
                    className={`h-[28px] px-[10px] rounded-[7px] text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
                      isRunning
                        ? "bg-[var(--dsh-surface-subtle)] text-[var(--dsh-text-muted)] border border-[var(--dsh-border-subtle)] cursor-not-allowed"
                        : "cursor-pointer active:scale-95 hover:brightness-110"
                    }`}
                    style={
                      !isRunning
                        ? {
                            backgroundColor: "var(--zena-pink-bg, rgba(255,92,138,0.12))",
                            border: "1px solid var(--zena-pink-border, rgba(255,92,138,0.45))",
                            color: "var(--zena-pink, #ff5c8a)",
                          }
                        : undefined
                    }
                  >
                    <IconPlay size={11} />
                    <span>{isRunning ? "실행 중..." : "론칭"}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {isModalOpen && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-30 p-[14px] flex flex-col justify-center">
          <div className="bg-[var(--dsh-sidebar-bg)] border border-[var(--dsh-border)] rounded-[14px] p-[16px] flex flex-col gap-[10px] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--dsh-border-subtle)] pb-[8px]">
              <span className="font-bold text-[13px] text-[var(--dsh-text-primary)]">
                새 5090 도커 작업 등록
              </span>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-[24px] h-[24px] rounded-[6px] flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)]"
              >
                <IconX size={13} />
              </button>
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                작업 이름
              </label>
              <input
                type="text"
                placeholder="예: XGBoost 고속 특징 추출기"
                value={newWfName}
                onChange={(e) => setNewWfName(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                설명
              </label>
              <input
                type="text"
                placeholder="예: 틱데이터 호가창 불균형 피처 생성"
                value={newWfDesc}
                onChange={(e) => setNewWfDesc(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                Docker 이미지
              </label>
              <input
                type="text"
                placeholder="예: custom/xgboost-cuda:latest"
                value={newWfImage}
                onChange={(e) => setNewWfImage(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex flex-col gap-[4px]">
              <label className="text-[10.5px] font-medium text-[var(--dsh-text-secondary)]">
                예상 VRAM 점유량
              </label>
              <input
                type="text"
                placeholder="~16GB"
                value={newWfVram}
                onChange={(e) => setNewWfVram(e.target.value)}
                className="px-[10px] py-[7px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] rounded-[8px] text-[12px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] focus:outline-none focus:border-[var(--zena-pink-border)]"
              />
            </div>

            <div className="flex items-center justify-end gap-[6px] pt-[6px]">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="h-[30px] px-[12px] rounded-[8px] bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] text-[11.5px] font-medium"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newWfName.trim() || !newWfImage.trim()) {
                    alert("작업 이름과 Docker 이미지는 필수입니다.");
                    return;
                  }
                  onCreateWorkflow?.({
                    name: newWfName.trim(),
                    description: newWfDesc.trim(),
                    dockerImage: newWfImage.trim(),
                    vramUsage: newWfVram.trim(),
                  });
                  setIsModalOpen(false);
                  setNewWfName("");
                  setNewWfDesc("");
                  setNewWfImage("");
                }}
                className="h-[30px] px-[14px] rounded-[8px] font-semibold text-[11.5px] text-white"
                style={{ backgroundColor: "var(--zena-pink, #ff5c8a)" }}
              >
                등록 완료
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

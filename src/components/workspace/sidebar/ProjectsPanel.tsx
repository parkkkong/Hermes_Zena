import React, { useCallback, useEffect, useState } from "react";
import { Artifact, ProjectCard, ProjectCardStatus } from "@/types/workspace";
import { IconProjects, IconRefresh, IconX } from "./SidebarIcons";
import { SidebarEmptyState, SidebarPanelHeader } from "./SidebarPrimitives";

const COLUMN_DEFS: Array<{ status: ProjectCardStatus; label: string; dotClass: string }> = [
  { status: "in_progress", label: "진행중", dotClass: "bg-amber-400" },
  { status: "upcoming", label: "예정", dotClass: "bg-sky-400" },
  { status: "done", label: "완료", dotClass: "bg-emerald-400" },
];

type ToastState = { message: string } | null;

type Props = {
  /** 카드 클릭 시 agy 실행과 동시에, 프로젝트 브리핑(목표·진행·다음 할 일)을 아티팩트 캔버스에 띄운다 */
  onOpenBrief?: (artifact: Artifact) => void;
};

export const ProjectsPanel = ({ onOpenBrief }: Props) => {
  const [projects, setProjects] = useState<ProjectCard[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  const fetchProjects = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/projects/dashboard");
      const data = await res.json();
      setProjects(data.projects || []);
      if (data.warning) {
        setToast({ message: data.warning });
      }
    } catch (error) {
      console.error("[ProjectsPanel] 현황 조회 실패:", error);
      setToast({ message: "프로젝트 현황을 불러오지 못했습니다." });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleDismiss = async (project: ProjectCard, e: React.MouseEvent) => {
    e.stopPropagation();
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    try {
      const res = await fetch("/api/projects/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        setToast({ message: data.error || "카드 해제에 실패했습니다." });
        fetchProjects(); // 실패했으면 목록을 되돌린다
      }
    } catch (error) {
      console.error("[ProjectsPanel] 카드 해제 실패:", error);
      setToast({ message: "카드 해제 요청을 보내지 못했습니다." });
      fetchProjects();
    }
  };

  const handleLaunch = async (project: ProjectCard) => {
    if (!project.hasFolderPath) {
      setToast({ message: `"${project.id}" 폴더 경로가 아직 설정 안 됐습니다. data/project-folders.json을 채워주세요.` });
      return;
    }
    try {
      const res = await fetch("/api/projects/launch-agy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ message: data.error || "agy 실행에 실패했습니다." });
        return;
      }
      setToast({ message: `"${project.id}" agy를 열고 있어요...` });
    } catch (error) {
      console.error("[ProjectsPanel] agy 실행 실패:", error);
      setToast({ message: "agy 실행 요청을 보내지 못했습니다." });
    }
  };

  const handleOpenBrief = async (project: ProjectCard) => {
    if (!onOpenBrief) return;
    try {
      const res = await fetch(`/api/projects/brief?projectId=${encodeURIComponent(project.id)}`);
      const data = await res.json();
      if (!res.ok) {
        setToast({ message: data.error || "프로젝트 브리핑을 불러오지 못했습니다." });
        return;
      }
      onOpenBrief({
        id: `project-brief-${project.id}`,
        title: data.title,
        type: "html",
        content: data.html,
        createdAt: new Date().toISOString(),
        metadata: { description: "프로젝트 현황 브리핑" },
      });
    } catch (error) {
      console.error("[ProjectsPanel] 브리핑 조회 실패:", error);
      setToast({ message: "프로젝트 브리핑 요청을 보내지 못했습니다." });
    }
  };

  const handleCardClick = (project: ProjectCard) => {
    handleLaunch(project);
    handleOpenBrief(project);
  };

  return (
    <div className="flex flex-col h-full bg-transparent">
      <SidebarPanelHeader
        title="프로젝트 현황"
        count={projects.length}
        subtitle="ZenOS 위키 볼트 dashboard.md 기준"
        action={
          <button
            type="button"
            onClick={fetchProjects}
            className="h-[28px] px-[9px] rounded-[8px] text-[11px] font-medium bg-[var(--dsh-surface-subtle)] hover:bg-[var(--dsh-surface-hover)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] hover:text-[var(--dsh-text-primary)] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            title="볼트 dashboard.md 다시 읽기"
          >
            <IconRefresh size={12} className={isLoading ? "animate-spin" : ""} />
            <span>새로고침</span>
          </button>
        }
      />

      {toast && (
        <div className="mx-[12px] mt-[10px] px-[10px] py-[8px] rounded-[10px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[11px] text-[var(--dsh-text-secondary)] leading-snug">
          {toast.message}
        </div>
      )}

      <div
        className="flex-1 overflow-y-auto scroll-hidden p-[10px] flex flex-col gap-[14px]"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {projects.length === 0 ? (
          <SidebarEmptyState
            icon={<IconProjects size={18} />}
            title="프로젝트 현황이 없습니다"
            description="볼트의 dashboard.md 표에 행이 생기면 여기 표시됩니다."
          />
        ) : (
          COLUMN_DEFS.map((col) => {
            const items = projects.filter((p) => p.status === col.status);
            return (
              <div key={col.status} className="flex flex-col gap-[6px]">
                <div className="flex items-center gap-[6px] px-[2px]">
                  <span className={`w-[6px] h-[6px] rounded-full ${col.dotClass}`} />
                  <span className="text-[11px] font-semibold text-[var(--dsh-text-secondary)]">
                    {col.label}
                  </span>
                  <span className="font-mono text-[9.5px] text-[var(--dsh-text-muted)]">
                    {items.length}
                  </span>
                </div>

                {items.length === 0 ? (
                  <div className="text-[11px] text-[var(--dsh-text-muted)] px-[2px] pb-[2px]">
                    없음
                  </div>
                ) : (
                  items.map((project) => (
                    <div
                      key={project.id}
                      onClick={() => handleCardClick(project)}
                      className="p-[10px] rounded-[11px] border bg-[var(--dsh-card-bg)] border-[var(--dsh-border-subtle)] hover:border-[var(--dsh-border)] cursor-pointer transition-all flex flex-col gap-[6px]"
                      title={project.hasFolderPath ? "클릭하면 agy로 폴더를 열고, 오른쪽에 프로젝트 브리핑을 띄웁니다" : "폴더 경로 미설정 — 클릭하면 브리핑만 띄웁니다"}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[12.5px] text-[var(--dsh-text-primary)] truncate">
                          {project.id}
                        </span>
                        <div className="flex items-center gap-[4px] shrink-0">
                          {!project.hasFolderPath && (
                            <span className="font-mono text-[9px] px-[5px] py-[0.5px] rounded-[4px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)]">
                              경로 미설정
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleDismiss(project, e)}
                            className="w-[18px] h-[18px] rounded-full flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors cursor-pointer"
                            title="카드 해제 (볼트 대시보드에서 다시 추적되면 자동으로 돌아옵니다)"
                          >
                            <IconX size={11} />
                          </button>
                        </div>
                      </div>

                      <p className="text-[11px] text-[var(--dsh-text-secondary)] leading-snug line-clamp-2">
                        {project.stage}
                      </p>

                      {project.progress !== null && (
                        <div className="h-[4px] rounded-full bg-[var(--dsh-surface-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--zena-pink,#ff5c8a)]"
                            style={{ width: `${project.progress}%` }}
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-[5px] flex-wrap text-[10px] text-[var(--dsh-text-muted)]">
                        <span className="truncate">{project.blocker}</span>
                        <span>·</span>
                        <span className="font-mono shrink-0">{project.updatedAt}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

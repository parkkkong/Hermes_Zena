import { useContext, useCallback } from "react";
import { ViewerContext } from "../features/vrmViewer/viewerContext";
import { buildUrl } from "@/utils/buildUrl";
import { VrmDb } from "@/utils/vrmDb";

export default function VrmViewer({ 
  isControlsLocked = true,
  avatarOpacity = 1.0
}: { 
  isControlsLocked?: boolean;
  avatarOpacity?: number;
}) {
  const { viewer } = useContext(ViewerContext);

  const canvasRef = useCallback(
    async (canvas: HTMLCanvasElement) => {
      if (canvas) {
        viewer.setup(canvas);

        // 마지막 저장된 VRM 불러오기 시도
        try {
          console.log("[VrmViewer] VrmDb.loadVrm() 시도...");
          const savedVrm = await VrmDb.loadVrm();
          if (savedVrm && savedVrm.size > 0) {
            console.log("[VrmViewer] 저장된 VRM 발견 (크기:", savedVrm.size, ")");
            const url = window.URL.createObjectURL(savedVrm);
            viewer.loadVrm(url);
          } else {
            console.log("[VrmViewer] 저장된 VRM 없음. 커스텀 모델 로드:", buildUrl("/custom.vrm"));
            viewer.loadVrm(buildUrl("/custom.vrm"));
          }
        } catch (e) {
          console.error("[VrmViewer] VRM 복구 실패:", e);
          viewer.loadVrm(buildUrl("/custom.vrm"));
        }

        // Drag and DropでVRM를差し替え
        canvas.addEventListener("dragover", function (event) {
          event.preventDefault();
        });

        canvas.addEventListener("drop", async function (event) {
          event.preventDefault();

          const files = event.dataTransfer?.files;
          if (!files) return;

          const file = files[0];
          if (!file) return;

          const file_type = file.name.split(".").pop();
          if (file_type === "vrm") {
            const blob = new Blob([file], { type: "application/octet-stream" });
            
            // IndexedDB에 저장
            await VrmDb.saveVrm(blob);
            
            const url = window.URL.createObjectURL(blob);
            viewer.loadVrm(url);
          }
        });
      }
    },
    [viewer]
  );

  return (
    <div className={"absolute top-0 left-0 w-full h-full z-0 pointer-events-none"}>
      <canvas 
        ref={canvasRef} 
        className={"h-full w-full block pointer-events-auto transition-opacity duration-200"}
        style={{ 
          opacity: avatarOpacity,
          WebkitAppRegion: isControlsLocked ? 'drag' : 'no-drag' 
        } as any}
      ></canvas>
    </div>
  );
}

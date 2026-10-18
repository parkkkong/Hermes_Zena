import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { WorkspaceConfig } from "@/types/workspace";

const DATA_DIR = path.join(process.cwd(), "data");
const CUSTOM_WORKSPACES_FILE = path.join(DATA_DIR, "custom_workspaces.json");

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CUSTOM_WORKSPACES_FILE)) {
    fs.writeFileSync(CUSTOM_WORKSPACES_FILE, JSON.stringify([], null, 2), "utf-8");
  }
}

function readCustomWorkspaces(): WorkspaceConfig[] {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(CUSTOM_WORKSPACES_FILE, "utf-8");
    return JSON.parse(raw) as WorkspaceConfig[];
  } catch (err) {
    console.error("Failed to read custom_workspaces.json:", err);
    return [];
  }
}

function writeCustomWorkspaces(workspaces: WorkspaceConfig[]) {
  ensureDataFile();
  fs.writeFileSync(CUSTOM_WORKSPACES_FILE, JSON.stringify(workspaces, null, 2), "utf-8");
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (req.method === "GET") {
      const list = readCustomWorkspaces();
      return res.status(200).json({ success: true, workspaces: list });
    }

    if (req.method === "POST") {
      const newWs = req.body as WorkspaceConfig;
      if (!newWs || !newWs.workspace_id || !newWs.title) {
        return res.status(400).json({ success: false, message: "Invalid workspace configuration" });
      }

      const list = readCustomWorkspaces();
      const existingIdx = list.findIndex((w) => w.workspace_id === newWs.workspace_id);
      if (existingIdx >= 0) {
        list[existingIdx] = newWs;
      } else {
        list.push(newWs);
      }
      writeCustomWorkspaces(list);

      return res.status(200).json({
        success: true,
        message: `Workspace '${newWs.title}' successfully deployed to Hermes runtime`,
        workspace: newWs,
      });
    }

    if (req.method === "DELETE") {
      const { id } = req.query;
      if (!id || typeof id !== "string") {
        return res.status(400).json({ success: false, message: "Missing workspace id" });
      }

      const list = readCustomWorkspaces();
      const filtered = list.filter((w) => w.workspace_id !== id);
      writeCustomWorkspaces(filtered);

      return res.status(200).json({ success: true, message: `Workspace '${id}' deleted` });
    }

    return res.status(405).json({ message: "Method not allowed" });
  } catch (err: any) {
    console.error("API Error in /api/workspace/custom:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

import type { NextApiRequest, NextApiResponse } from "next";
import { readZenosNodes } from "@/server/zenosRegistry";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const { nodes, warning } = readZenosNodes();
  return res.status(200).json({ nodes, warning });
}

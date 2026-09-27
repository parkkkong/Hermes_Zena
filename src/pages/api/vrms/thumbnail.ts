import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

function extractThumbnailBuffer(filePath: string): { buffer: Buffer; mime: string } | null {
  try {
    const fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(12);
    fs.readSync(fd, header, 0, 12, 0);
    const magic = header.readUInt32LE(0);
    if (magic !== 0x46546c67) {
      fs.closeSync(fd);
      return null;
    }

    const chunk0Header = Buffer.alloc(8);
    fs.readSync(fd, chunk0Header, 0, 8, 12);
    const jsonLength = chunk0Header.readUInt32LE(0);

    const jsonBuf = Buffer.alloc(jsonLength);
    fs.readSync(fd, jsonBuf, 0, jsonLength, 20);
    const json = JSON.parse(jsonBuf.toString("utf-8"));

    let imageIndex: number | null = null;
    if (json.extensions?.VRM?.meta?.texture != null) {
      const texIndex = json.extensions.VRM.meta.texture;
      imageIndex = json.textures?.[texIndex]?.source ?? null;
    } else if (json.extensions?.VRMC_vrm?.meta?.thumbnailImage != null) {
      imageIndex = json.extensions.VRMC_vrm.meta.thumbnailImage;
    }

    if (imageIndex == null || !json.images?.[imageIndex]) {
      fs.closeSync(fd);
      return null;
    }

    const imgInfo = json.images[imageIndex];
    const bufferView = json.bufferViews?.[imgInfo.bufferView];
    if (!bufferView) {
      fs.closeSync(fd);
      return null;
    }

    const chunk1Offset = 20 + jsonLength;
    const binStart = chunk1Offset + 8;
    const imgStart = binStart + (bufferView.byteOffset || 0);
    const imgLen = bufferView.byteLength;

    const imgBuf = Buffer.alloc(imgLen);
    fs.readSync(fd, imgBuf, 0, imgLen, imgStart);
    fs.closeSync(fd);

    const mime = imgInfo.mimeType || "image/png";
    return { buffer: imgBuf, mime };
  } catch (err) {
    return null;
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const { name } = req.query;
  if (!name || typeof name !== "string") {
    return res.status(400).json({ error: "Missing or invalid 'name' query parameter" });
  }

  // 보안: 디렉토리 트래버설 방지
  const safeName = path.basename(name);
  const filePath = path.join(process.cwd(), "public", "models", safeName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "VRM file not found" });
  }

  const thumb = extractThumbnailBuffer(filePath);
  if (!thumb) {
    return res.status(404).json({ error: "Thumbnail not found in VRM" });
  }

  res.setHeader("Content-Type", thumb.mime);
  res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  return res.status(200).send(thumb.buffer);
}

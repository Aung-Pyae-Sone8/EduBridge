import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

export function thumbnailPath(id: string) {
  return `/api/platform/courses/thumbnails/${id}`;
}

export async function prepareThumbnail(encoded?: string, url?: string | null) {
  if (encoded === undefined) return;
  if (url != null)
    throw new BadRequestException('Provide only one course image.');
  const bytes = Buffer.from(encoded, 'base64');
  try {
    const image = sharp(bytes, { limitInputPixels: 4096 * 4096 });
    const { format } = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error();
    const resized = await image
      .rotate()
      .resize(960, 540, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
    return { id: randomUUID(), image: new Uint8Array(resized) };
  } catch {
    throw new BadRequestException('Choose a valid JPEG, PNG, or WebP image.');
  }
}

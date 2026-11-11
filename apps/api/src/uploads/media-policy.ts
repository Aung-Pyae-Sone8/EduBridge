import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

const MiB = 1024 * 1024;
export const media = {
  'video/mp4': { kind: 'VIDEO', max: 100 * MiB, disposition: 'inline' },
  'application/pdf': { kind: 'PDF', max: 15 * MiB, disposition: 'attachment' },
  'text/vtt': { kind: 'CAPTIONS', max: 256 * 1024, disposition: 'attachment' },
} as const;
export type MediaType = keyof typeof media;
export const isMediaType = (value: string): value is MediaType =>
  Object.hasOwn(media, value);
export const resourceKind = (value: string) =>
  isMediaType(value) ? media[value].kind : undefined;

export function uploadHeaders(
  type?: string,
  length?: string,
  encoding?: string,
) {
  const contentType = type?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!isMediaType(contentType) || (encoding && encoding !== 'identity')) {
    throw new UnsupportedMediaTypeException(
      'Upload an unencoded MP4, PDF, or WebVTT file',
    );
  }
  const size = Number(length);
  if (
    !length ||
    !/^\d+$/.test(length) ||
    !Number.isSafeInteger(size) ||
    size < 1
  ) {
    throw new BadRequestException('A positive Content-Length is required');
  }
  if (size > media[contentType].max)
    throw new PayloadTooLargeException('File exceeds the media size limit');
  return { contentType, size };
}

const mp4Brands = new Set([
  'isom',
  'iso2',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'dash',
  'MSNV',
  'M4V ',
]);
export function validateSignature(
  type: MediaType,
  head: Buffer,
  tail: Buffer,
  size: number,
) {
  let matches = false;
  if (type === 'application/pdf') {
    matches =
      /^%PDF-[12]\.\d/.test(head.toString('latin1')) &&
      /%%EOF\s*$/.test(tail.toString('latin1'));
  } else if (type === 'video/mp4' && head.length >= 16) {
    const boxSize = head.readUInt32BE(0);
    matches =
      head.toString('latin1', 4, 8) === 'ftyp' &&
      boxSize >= 16 &&
      boxSize <= size &&
      mp4Brands.has(head.toString('latin1', 8, 12));
  } else if (type === 'text/vtt') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(head);
      matches =
        /^WEBVTT(?:[ \t][^\r\n]*)?\r?\n/.test(text) && !text.includes('\0');
    } catch {
      // A malformed UTF-8 sequence is not valid WebVTT.
    }
  }
  if (!matches)
    throw new UnsupportedMediaTypeException(
      'File bytes do not match the declared media type',
    );
}

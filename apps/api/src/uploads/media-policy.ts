import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  isLessonMediaType as isMediaType,
  lessonMedia as media,
  type LessonMediaType as MediaType,
} from '@edubridge/shared-types';

export { isMediaType, media, type MediaType };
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
      'Upload an unencoded MP4, WebM, MOV, PDF, or WebVTT file',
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
function isoVideoType(
  head: Buffer,
  size: number,
): 'video/mp4' | 'video/quicktime' | undefined {
  if (head.length < 16 || head.toString('latin1', 4, 8) !== 'ftyp')
    return undefined;
  const boxSize = head.readUInt32BE(0);
  if (boxSize < 16 || boxSize > size || boxSize % 4 !== 0) return undefined;
  const majorBrand = head.toString('latin1', 8, 12);
  if (majorBrand === 'qt  ') return 'video/quicktime';
  if (mp4Brands.has(majorBrand)) return 'video/mp4';
  for (
    let offset = 16;
    offset + 4 <= Math.min(head.length, boxSize);
    offset += 4
  ) {
    if (mp4Brands.has(head.toString('latin1', offset, offset + 4)))
      return 'video/mp4';
  }
  return undefined;
}

function ebmlWidth(byte: number = 0) {
  return Math.clz32(byte) - 23;
}

function ebmlPayload(head: Buffer, offset: number, limit: number) {
  const width = ebmlWidth(head[offset]);
  const start = offset + width;
  if (width > 8 || start > limit) return undefined;
  let length = head.readUInt8(offset) & (0xff >>> width);
  for (let index = offset + 1; index < start; index++)
    length = length * 256 + head.readUInt8(index);
  const end = start + length;
  if (length === 2 ** (7 * width) - 1 || end > limit) return undefined;
  return { start, end };
}

function matchesWebM(head: Buffer) {
  if (head.length < 5 || head.readUInt32BE(0) !== 0x1a45dfa3) return false;
  const header = ebmlPayload(head, 4, head.length);
  if (!header) return false;
  for (let offset = header.start; offset < header.end;) {
    const width = ebmlWidth(head[offset]);
    if (width > 4 || offset + width >= header.end) return false;
    const element = ebmlPayload(head, offset + width, header.end);
    if (!element) return false;
    if (width === 2 && head.readUInt16BE(offset) === 0x4282)
      return head.toString('latin1', element.start, element.end) === 'webm';
    offset = element.end;
  }
  return false;
}

export function validateSignature(
  type: MediaType,
  head: Buffer,
  tail: Buffer,
  size: number,
): MediaType {
  if (media[type].kind === 'VIDEO') {
    const detected =
      isoVideoType(head, size) ??
      (matchesWebM(head) ? 'video/webm' : undefined);
    if (detected) return detected;
  } else if (type === 'application/pdf') {
    if (
      /^%PDF-[12]\.\d/.test(head.toString('latin1')) &&
      /%%EOF\s*$/.test(tail.toString('latin1'))
    )
      return type;
  } else if (type === 'text/vtt') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(head);
      if (/^WEBVTT(?:[ \t][^\r\n]*)?\r?\n/.test(text) && !text.includes('\0'))
        return type;
    } catch {
      // A malformed UTF-8 sequence is not valid WebVTT.
    }
  }
  throw new UnsupportedMediaTypeException(
    'File bytes do not match the declared media type',
  );
}

export type ServiceHealth = {
  status: 'ok';
  service: 'api' | 'web';
};

const MiB = 1024 * 1024;
export const lessonVideoMaxBytes = 300 * MiB;
export const lessonMedia = {
  'video/mp4': {
    extension: '.mp4',
    kind: 'VIDEO',
    max: lessonVideoMaxBytes,
    disposition: 'inline',
  },
  'video/webm': {
    extension: '.webm',
    kind: 'VIDEO',
    max: lessonVideoMaxBytes,
    disposition: 'inline',
  },
  'video/quicktime': {
    extension: '.mov',
    kind: 'VIDEO',
    max: lessonVideoMaxBytes,
    disposition: 'inline',
  },
  'application/pdf': {
    extension: '.pdf',
    kind: 'PDF',
    max: 15 * MiB,
    disposition: 'attachment',
  },
  'text/vtt': {
    extension: '.vtt',
    kind: 'CAPTIONS',
    max: 256 * 1024,
    disposition: 'attachment',
  },
} as const;
export type LessonMediaType = keyof typeof lessonMedia;
export const lessonMediaTypes = Object.keys(lessonMedia) as LessonMediaType[];
export const isLessonMediaType = (value: string): value is LessonMediaType =>
  Object.hasOwn(lessonMedia, value);

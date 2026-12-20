export const passwordPolicy = {
  minLength: 8,
  maxLength: 128,
  requiredCharacters:
    /^(?=.*\p{Lu})(?=.*\p{Ll})(?=.*\p{Nd})(?=.*[\p{P}\p{S}])/su,
  message:
    'Use 8–128 characters with at least one uppercase letter, one lowercase letter, one number, and one special character (such as !, @, or #).',
} as const;

export type ServiceHealth = {
  status: 'ok';
  service: 'api' | 'web';
};

const MiB = 1024 * 1024;
export const lessonFormats = ['VIDEO', 'DOCUMENT'] as const;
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

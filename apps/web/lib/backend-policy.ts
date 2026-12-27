import { dashboard, type Role } from './contracts';

export const accessCookie = 'edubridge_access';
export const refreshCookie = 'edubridge_refresh';
const uuid =
  '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export type BackendRoute =
  | 'thumbnail'
  | 'public'
  | 'private'
  | 'login'
  | 'refresh'
  | 'logout'
  | 'upload'
  | 'media-upload';
export function backendRoute(
  method: string,
  path: string,
): BackendRoute | undefined {
  if (method === 'GET') {
    if (new RegExp(`^courses/thumbnails/${uuid}$`, 'i').test(path)) return 'thumbnail';
    if (
      ['courses', 'categories', 'topics'].includes(path) ||
      new RegExp(
        `^courses/${uuid}(?:/previews/${uuid}(?:/resources/${uuid}/download)?)?$`,
        'i',
      ).test(path)
    )
      return 'public';
    if (
      [
        'me',
        'me/enrollments',
        'me/learning-dashboard',
        'me/notifications',
        'me/certificates',
        'instructor/courses',
        'admin/courses',
        'admin/users',
        'admin/analytics/learning',
      ].includes(path) ||
      new RegExp(
        `^(?:(?:instructor|admin)/courses/${uuid}|courses/${uuid}/(?:enrollment|lessons/${uuid}(?:/resources/${uuid}/download)?))$`,
        'i',
      ).test(path)
    )
      return 'private';
  }
  const course = `courses/${uuid}`;
  const quiz = `${course}/quizzes/${uuid}/attempts`;
  const assignment = `${course}/assignments/${uuid}`;
  const progress = `${course}/lessons/${uuid}/progress`;
  const matches = (pattern: string) =>
    new RegExp(`^(?:${pattern})$`, 'i').test(path);
  const owned = `instructor/${course}`;
  const lesson = `${owned}/lessons/${uuid}`;
  const assessment = `${owned}/(?:quizzes|assignments)`;
  const submissions = `${owned}/assignments/${uuid}/submissions`;
  const management: Record<string, string> = {
    GET: `${owned}/(?:analytics|enrollments)|${lesson}(?:/resources/${uuid}/download)?|admin/${course}/lessons/${uuid}(?:/resources/${uuid}/download)?|${assessment}|${owned}/quizzes/${uuid}(?:/attempts(?:/${uuid})?)?|${submissions}(?:/${uuid}/download)?|admin/(?:reports|analytics/overview)`,
    POST: `instructor/courses|${owned}/(?:submit|publish|unpublish|archive|sections|sections/${uuid}/lessons)|${lesson}/resources|${assessment}|admin/${course}/(?:hide|restore)|admin/(?:users/instructors|categories)|${course}(?:/lessons/${uuid})?/reports`,
    PATCH: `${owned}|${owned}/sections/${uuid}|${lesson}|admin/(?:users/${uuid}/status|categories/${uuid}|reports/${uuid})`,
    PUT: `${owned}/sections/(?:order|${uuid}/lessons/order)|${assessment}/${uuid}|${submissions}/${uuid}/grade|${owned}/quizzes/${uuid}/attempts/${uuid}/grade`,
    DELETE: `${owned}/sections/${uuid}|${lesson}(?:/resources/${uuid})?|${assessment}/${uuid}|admin/categories/${uuid}`,
  };
  if (management[method] && matches(management[method])) return 'private';
  if (method === 'POST' && path === 'uploads') return 'media-upload';
  if (
    method === 'GET' &&
    matches(
      `${course}/(?:resume|quizzes|assignments)|${progress}|${quiz}(?:/${uuid})?|${assignment}(?:/submission/download)?`,
    )
  )
    return 'private';
  if (
    method === 'PUT' &&
    matches(`${progress}|${quiz}/${uuid}/submission|${assignment}/submission`)
  )
    return 'private';
  if (method === 'PATCH' && matches(`me/notifications/${uuid}/read`))
    return 'private';
  if (method === 'POST' && matches(`${quiz}|${course}/certificate`))
    return 'private';
  if (method === 'POST' && matches(`${assignment}/uploads`)) return 'upload';
  if (method === 'POST') {
    if (path === 'auth/login') return 'login';
    if (path === 'auth/refresh') return 'refresh';
    if (path === 'auth/logout') return 'logout';
    if (
      /^auth\/(register|verify-email|resend-verification|forgot-password|reset-password|accept-invitation)$/.test(
        path,
      )
    )
      return 'public';
    if (
      new RegExp(
        `^(?:courses/${uuid}/enrollment|admin/courses/${uuid}/(?:approve|reject))$`,
        'i',
      ).test(path)
    )
      return 'private';
  }
  if (method === 'PATCH' && path === 'me') return 'private';
  if (
    method === 'PUT' &&
    new RegExp(`^courses/${uuid}/lessons/${uuid}/completion$`, 'i').test(path)
  )
    return 'private';
  return undefined;
}

export function safeReturnTo(value: string | null | undefined, role: Role) {
  const home = dashboard(role);
  if (
    !value?.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\p{Cc}]/u.test(value)
  )
    return home;
  const url = new URL(value, 'https://edubridge.invalid');
  if (url.origin !== 'https://edubridge.invalid') return home;
  if (
    url.pathname === home ||
    url.pathname.startsWith(`${home}/`) ||
    url.pathname === '/courses' ||
    new RegExp(`^/courses/${uuid}$`, 'i').test(url.pathname)
  )
    return url.pathname + url.search;
  return home;
}

export function platformBase(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    const path = url.pathname.replace(/\/+$/, '');
    return `${url.origin}${path.endsWith('/api/v1') ? path : `${path}/api/v1`}`;
  } catch {
    return null;
  }
}

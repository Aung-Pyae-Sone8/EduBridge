import { dashboard, type Role } from './contracts';

export const dashboardSections = {
  STUDENT: [
    { key: 'overview', title: 'Overview', path: '' },
    { key: 'learning', title: 'My courses', path: '/learning' },
    { key: 'topics', title: 'Learning progress', path: '/topics' },
    {
      key: 'recommendations',
      title: 'Recommended courses',
      path: '/recommendations',
    },
    { key: 'notifications', title: 'Notifications', path: '/notifications' },
    { key: 'certificates', title: 'Certificates', path: '/certificates' },
    { key: 'account', title: 'Student profile', path: '/account' },
  ],
  INSTRUCTOR: [
    { key: 'overview', title: 'Overview', path: '' },
    { key: 'courses', title: 'My courses', path: '/courses' },
    { key: 'create', title: 'Create course', path: '/create' },
    { key: 'account', title: 'Instructor profile', path: '/account' },
  ],
  ADMIN: [
    { key: 'overview', title: 'Overview', path: '' },
    { key: 'reviews', title: 'Course approval', path: '/reviews' },
    { key: 'moderation', title: 'Course moderation', path: '/moderation' },
    { key: 'users', title: 'User management', path: '/users' },
    { key: 'instructors', title: 'Instructors', path: '/instructors' },
    { key: 'categories', title: 'Categories', path: '/categories' },
    { key: 'reports', title: 'Reported content', path: '/reports' },
    { key: 'analytics', title: 'Platform analytics', path: '/analytics' },
    { key: 'account', title: 'Account settings', path: '/account' },
  ],
} as const;

export type DashboardScreen = (typeof dashboardSections)[Role][number]['key'];
export function dashboardLocation(role: Role, parts: string[]) {
  const path = parts.length ? `/${parts[0]}` : '';
  const section = dashboardSections[role].find(
    (section) => section.path === path,
  );
  if (!section || parts.length > 3) return null;
  const [, id, tab] = parts;
  if (parts.length > 1) {
    if (
      !id ||
      !['courses', 'reviews', 'moderation'].includes(section.key) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id,
      )
    )
      return null;
    if (
      parts.length === 3 &&
      (role !== 'INSTRUCTOR' ||
        section.key !== 'courses' ||
        !tab ||
        ![
          'edit',
          'sections',
          'quizzes',
          'assignments',
          'enrollments',
          'analytics',
        ].includes(tab))
    )
      return null;
  }
  return { screen: section.key, title: section.title, id, tab };
}
export function activeSection(role: Role, pathname: string) {
  const home = dashboard(role);
  return dashboardSections[role].find(({ path }) =>
    path
      ? pathname === home + path || pathname.startsWith(home + path + '/')
      : pathname === home,
  );
}

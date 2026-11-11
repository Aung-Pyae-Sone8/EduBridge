import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { backendFetch, readViewer } from './backend';
import { accessCookie, refreshCookie } from './backend-policy';
import { dashboard, type Role, type Viewer } from './contracts';

export async function checkDashboard(
  expected: Role,
): Promise<Viewer | undefined> {
  const session = await cookies();
  const access = session.get(accessCookie)?.value;
  const refresh = session.has(refreshCookie);
  if (!access && !refresh) redirect(`/login?next=${dashboard(expected)}`);
  if (!access) return undefined;
  let viewer: Viewer | undefined;
  try {
    const response = await backendFetch('me', { access });
    if (response.ok) viewer = await readViewer(response);
  } catch {
    // The client gate can retry a temporarily unavailable API.
  }
  if (viewer && viewer.role.code !== expected)
    redirect(dashboard(viewer.role.code));
  return viewer;
}

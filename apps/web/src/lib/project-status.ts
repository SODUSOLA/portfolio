import type { ProjectStatus } from '@portfolio/shared';

/** How a project's status is worded on the page. */
export const STATUS_LABEL: Record<ProjectStatus, string> = {
  live: 'Live',
  completed: 'Completed',
  'in-progress': 'In progress',
  'hackathon-build': 'Hackathon',
  'demo-down': 'Demo offline',
};

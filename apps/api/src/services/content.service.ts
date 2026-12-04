import type {
  Achievement,
  Certification,
  ChangelogRelease,
  Content,
  ExperienceEntry,
  FollowAlong,
  ManualPost,
  Profile,
  Project,
  SkillCategory,
  Track,
} from '@portfolio/shared';
import { UNRELEASED, filterByTrack, projectsForTrack } from '@portfolio/shared';

/**
 * Newest release first, by version number. Not by date: a date may be only a year, and the version
 * is what states the order. Each part is compared as a number, so 4.10.0 comes before 4.9.0.
 * What is not yet released goes above them all.
 */
function newestFirst(releases: ChangelogRelease[]): ChangelogRelease[] {
  const parts = (release: ChangelogRelease) =>
    release.version === UNRELEASED
      ? [Number.MAX_SAFE_INTEGER, 0, 0]
      : release.version.split('.').map(Number);
  return [...releases].sort((a, b) => {
    const [left, right] = [parts(a), parts(b)];
    return right[0]! - left[0]! || right[1]! - left[1]! || right[2]! - left[2]!;
  });
}

/**
 * Business logic for static content. The JSON is already validated, and apart from the changelog
 * its array order is the display order, so the rules here are the track filter, the featured
 * ordering and the release ordering. Routes never touch the repository directly.
 */
export function createContentService(content: Content) {
  // Sorted once: the content cannot change while the process runs.
  const changelog = newestFirst(content.changelog);

  return {
    getProfile: (): Profile => content.profile,

    // The track rules live in @portfolio/shared so the web app applies the exact same ones.
    getProjects: (track?: Track): Project[] => projectsForTrack(content.projects, track),

    getExperience: (track?: Track): ExperienceEntry[] => filterByTrack(content.experience, track),
    getSkills: (track?: Track): SkillCategory[] => filterByTrack(content.skills, track),
    getAchievements: (track?: Track): Achievement[] => filterByTrack(content.achievements, track),
    getCertifications: (track?: Track): Certification[] =>
      filterByTrack(content.certifications, track),

    getChangelog: (track?: Track): ChangelogRelease[] => filterByTrack(changelog, track),
    getFollowAlongs: (track?: Track): FollowAlong[] => filterByTrack(content.followalongs, track),

    /** Hand-kept LinkedIn, X and Reddit links. The posts service merges them with Medium. */
    getManualPosts: (): ManualPost[] => content.posts,
  };
}

export type ContentService = ReturnType<typeof createContentService>;

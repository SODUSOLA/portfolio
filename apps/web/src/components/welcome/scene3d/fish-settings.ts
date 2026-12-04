import type { SkillCategory } from '@portfolio/shared';
import { FISH_PICKS } from '../fish-layout';
import type { GlassQuality } from './tanks';

/**
 * The fish in the glass letters (Amendment 4, module 5): which skills swim, what kind of fish each
 * is, how many and how big. Each one looks like its skill's logo (step 9b, `logos.ts`).
 *
 * This is plain data with no three.js in it, so it can be read and edited without touching the
 * scene. Everything is keyed by the skill's name as written in `content/skills.json`; a skill that
 * is not in the portfolio's own skills list never gets a fish (see `planFish`), so a fish cannot
 * claim something the portfolio does not say.
 *
 * To change who swims, edit `FISH_PICKS` (in `../fish-layout.ts`, shared with the 2D welcome) and
 * give the skill an entry below. To change how a fish looks or behaves, edit its entry.
 */

/**
 *  - `hero`: big and slow.
 *  - `school`: small, swims in a group.
 *  - `rare`: an occasional special fish (certifications, achievements). None yet.
 */
export type FishType = 'hero' | 'school' | 'rare';

export interface FishSetting {
  type: FishType;
  /** How many of this fish swim on a desktop. Tablets get fewer (see `countFor`). */
  count: number;
  /** Size, as a multiple of a school fish. */
  size: number;
  /** The skill whose fish comes out when this one is clicked or tapped (module 11). */
  spawns?: string;
  /**
   * False for a fish that is not in the tanks at the start and only appears when another fish
   * spawns it.
   */
  swims?: boolean;
  /**
   * The line the tooltip shows under the name, in Daniel's own words. Left out until he writes it:
   * the tooltip then shows only the name, and nothing is invented here.
   */
  description?: string;
}

/**
 * The number of fish of each school: the same for all, on purpose. A bigger school would read as
 * "better at this", which is a claim about skill that the fish should not make.
 */
export const SCHOOL_COUNT = 3;
/** The most of any one spawned skill the visitor can call out. */
export const SPAWN_LIMIT = 3;

const school: FishSetting = { type: 'school', count: SCHOOL_COUNT, size: 1 };
const spawnOnly: FishSetting = { ...school, count: 0, swims: false };

// TODO(Daniel): add `description` (your own wording) to any entry below for the tooltips.
export const FISH_SETTINGS: Readonly<Record<string, FishSetting>> = {
  Python: { type: 'hero', count: 1, size: 1.25, spawns: 'NumPy' },
  TypeScript: school,
  JavaScript: { ...school, spawns: 'Node.js' },
  Java: school,
  SQL: school,
  Bash: school,
  R: school,
  PostgreSQL: school,
  Redis: school,
  Docker: school,
  Linux: school,
  Pandas: school,
  React: school,
  // These two start out of the tanks: Python and JavaScript call them out on click.
  'Node.js': spawnOnly,
  NumPy: spawnOnly,
};

/** A fish kind that is going to be drawn: its setting plus its name. */
export interface FishKind extends FishSetting {
  name: string;
  /** What comes out when one is clicked, if the skills content has that skill too. */
  child?: FishKind;
}

/** How many of a kind to draw at this screen quality: tablets get about 60% as many. */
export function countFor(kind: FishSetting, quality: GlassQuality): number {
  if (kind.count <= 0) return 0;
  return quality === 'high' ? kind.count : Math.max(1, Math.round(kind.count * 0.6));
}

/**
 * The fish kinds that swim at the start: every pick that has a setting and is in the skills
 * content, in the order of `FISH_PICKS`. Each swims as its logo (`logos.ts`). One that spawns
 * another carries it as `child`, if that skill is in the content too.
 */
export function planFish(skills: SkillCategory[]): FishKind[] {
  const known = new Set(skills.flatMap((category) => category.skills));
  const plan: FishKind[] = [];
  for (const name of FISH_PICKS) {
    const setting = FISH_SETTINGS[name];
    if (!setting || setting.swims === false || !known.has(name)) continue;
    const kind: FishKind = { ...setting, name };
    const childSetting = setting.spawns ? FISH_SETTINGS[setting.spawns] : undefined;
    if (childSetting && known.has(setting.spawns!)) {
      kind.child = { ...childSetting, name: setting.spawns! };
    }
    plan.push(kind);
  }
  return plan;
}

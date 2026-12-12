import { MEMBER_COLORS, type MemberColor } from '../../data/roster';

/**
 * Fill under white text in a team color (buttons, banners): the 700 step, 4.5:1 or more against white for every
 * member color. `solid` is too light for it (green 2.3:1, yellow 1.9:1); team-colored text on white uses `ink`.
 */
export const TEAM_FILL: Record<MemberColor, string> = {
  red: '#B91C1C',
  orange: '#C2410C',
  amber: '#A16207',
  green: '#15803D',
  teal: '#0F766E',
  blue: '#1D4ED8',
  violet: '#6D28D9',
  pink: '#BE185D',
  slate: '#334155',
};

/** solid, soft and ink of a team color plus `fill` for white text */
export const teamColors = (color: MemberColor) => ({ ...MEMBER_COLORS[color], fill: TEAM_FILL[color] });

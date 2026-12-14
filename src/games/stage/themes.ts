import type { GameId } from '../registry';
import type { StageTheme } from './StageBackdrop';

/** One corner of the same night market per game: its sky, its light, its awnings */
export const STAGE_THEMES: Record<GameId, StageTheme> = {
  race: {
    sky: ['#0E1740', '#263A7A', '#E0785A'],
    ground: ['#3A2A55', '#1A1233'],
    glow: '#FFB25E',
    awnings: ['#E5484D', '#F59E0B', '#0EA5E9', '#22A06B'],
  },
  marble: {
    sky: ['#0B1038', '#232A70', '#6D3FA0'],
    ground: ['#2A2560', '#110D30'],
    glow: '#7C8CFF',
    awnings: ['#8B5CF6', '#EC4899', '#0EA5E9', '#F59E0B'],
  },
  bomb: {
    sky: ['#170A20', '#43163A', '#B5402F'],
    ground: ['#4A1F2E', '#1B0B18'],
    glow: '#FF7A3D',
    awnings: ['#DC2626', '#7C2D12', '#F97316', '#B91C1C'],
  },
  ladder: {
    sky: ['#08222E', '#0F4A55', '#2F8F86'],
    ground: ['#133E47', '#071E26'],
    glow: '#5EEAD4',
    awnings: ['#0D9488', '#F59E0B', '#E5484D', '#0EA5E9'],
  },
  sumo: {
    sky: ['#1A0F2E', '#472050', '#C2574B'],
    ground: ['#4A2A3C', '#1D0F22'],
    glow: '#FFC46B',
    awnings: ['#E5484D', '#1D4ED8', '#F59E0B', '#15803D'],
  },
  wheel: {
    sky: ['#140B3A', '#3C1D78', '#B23A8E'],
    ground: ['#38205E', '#150B2E'],
    glow: '#FFD35C',
    awnings: ['#F59E0B', '#EC4899', '#8B5CF6', '#E5484D'],
  },
  yut: {
    sky: ['#0B1C33', '#1F4468', '#D08A4A'],
    ground: ['#3B3A2E', '#171A1C'],
    glow: '#FFCE7A',
    awnings: ['#B45309', '#15803D', '#B91C1C', '#1D4ED8'],
  },
  rps: {
    sky: ['#081B45', '#1D3C93', '#C04E7F'],
    ground: ['#263063', '#0D1230'],
    glow: '#8FB4FF',
    awnings: ['#0EA5E9', '#E5484D', '#F59E0B', '#8B5CF6'],
  },
  cups: {
    sky: ['#0A2418', '#14532D', '#A8783A'],
    ground: ['#1F4A33', '#0A2015'],
    glow: '#FFD98A',
    awnings: ['#E11D48', '#F59E0B', '#16A34A', '#E11D48'],
  },
  chosung: {
    sky: ['#101445', '#2E3192', '#A4508B'],
    ground: ['#2E2C66', '#121131'],
    glow: '#FFD27A',
    awnings: ['#4F46E5', '#F59E0B', '#EC4899', '#0EA5E9'],
  },
  photo: {
    sky: ['#101445', '#2E3192', '#A4508B'],
    ground: ['#2E2C66', '#121131'],
    glow: '#FFD27A',
    awnings: ['#0EA5E9', '#EC4899', '#F59E0B', '#4F46E5'],
  },
};

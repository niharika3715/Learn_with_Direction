import { DIFFICULTIES, type Difficulty } from "../types/learning";

export const INITIAL_ABILITY = 60;
const ABILITY_SMOOTHING = 0.5;
const EASY_BELOW = 45;
const HARD_FROM = 75;

export const difficultyRank = (d: Difficulty): number => DIFFICULTIES.indexOf(d);

/** Moving estimate of learner level from the latest overall score (0-100). */
export function updateAbility(ability: number, overall: number): number {
  return Math.round(ability * (1 - ABILITY_SMOOTHING) + overall * ABILITY_SMOOTHING);
}

export function targetDifficulty(ability: number): Difficulty {
  if (ability < EASY_BELOW) return "easy";
  if (ability >= HARD_FROM) return "hard";
  return "medium";
}

/** Moves at most one level per answer toward the target, so one outlier cannot jump easy -> hard. */
export function adaptDifficulty(current: Difficulty, ability: number): Difficulty {
  const diff = difficultyRank(targetDifficulty(ability)) - difficultyRank(current);
  return DIFFICULTIES[difficultyRank(current) + Math.sign(diff)] ?? current;
}

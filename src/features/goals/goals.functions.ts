import { requireSessionUserId } from '#/lib/auth/session';
import { createServerFn } from '@tanstack/react-start';
import {
  createSavingGoalSchema,
  deleteSavingGoalSchema,
  updateSavingGoalSchema,
} from './goals.schema';
import {
  createSavingGoal,
  deleteSavingGoal,
  getGoalsPageData,
  updateSavingGoal,
} from './goals.server';

export const getGoalsData = createServerFn({ method: 'GET' }).handler(
  async () => {
    const userId = await requireSessionUserId();
    return getGoalsPageData(userId);
  },
);

export const postSavingGoal = createServerFn({ method: 'POST' })
  .validator(createSavingGoalSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return createSavingGoal(userId, data);
  });

export const patchSavingGoal = createServerFn({ method: 'POST' })
  .validator(updateSavingGoalSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return updateSavingGoal(userId, data);
  });

export const deleteSavingGoalById = createServerFn({ method: 'POST' })
  .validator(deleteSavingGoalSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return deleteSavingGoal(userId, data);
  });

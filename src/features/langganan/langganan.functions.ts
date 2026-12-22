import { requireSessionUserId } from '#/lib/auth/session';
import { createServerFn } from '@tanstack/react-start';
import {
  createLanggananSchema,
  deleteLanggananSchema,
  payLanggananSchema,
  pushSubscriptionEndpointSchema,
  pushSubscriptionSchema,
  setLanggananStatusSchema,
  updateLanggananSchema,
} from './langganan.schema';
import {
  createLangganan,
  deleteLangganan,
  deleteLanggananPushSubscription,
  getLanggananPageData,
  isLanggananPushSubscriptionActive,
  payLangganan,
  saveLanggananPushSubscription,
  setLanggananStatus,
  updateLangganan,
} from './langganan.server';

export const getLanggananData = createServerFn({ method: 'GET' }).handler(
  async () => {
    const userId = await requireSessionUserId();
    return getLanggananPageData(userId);
  },
);

export const postLangganan = createServerFn({ method: 'POST' })
  .validator(createLanggananSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return createLangganan(userId, data);
  });

export const patchLangganan = createServerFn({ method: 'POST' })
  .validator(updateLanggananSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return updateLangganan(userId, data);
  });

export const patchLanggananStatus = createServerFn({ method: 'POST' })
  .validator(setLanggananStatusSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return setLanggananStatus(userId, data);
  });

export const postLanggananPayment = createServerFn({ method: 'POST' })
  .validator(payLanggananSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return payLangganan(userId, data);
  });

export const deleteLanggananById = createServerFn({ method: 'POST' })
  .validator(deleteLanggananSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return deleteLangganan(userId, data);
  });

export const checkLanggananPushSubscription = createServerFn({ method: 'POST' })
  .validator(pushSubscriptionEndpointSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return isLanggananPushSubscriptionActive(userId, data.endpoint);
  });

export const postLanggananPushSubscription = createServerFn({ method: 'POST' })
  .validator(pushSubscriptionSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return saveLanggananPushSubscription(userId, data);
  });

export const deleteLanggananPushSubscriptionByEndpoint = createServerFn({
  method: 'POST',
})
  .validator(pushSubscriptionEndpointSchema)
  .handler(async ({ data }) => {
    const userId = await requireSessionUserId();
    return deleteLanggananPushSubscription(userId, data);
  });

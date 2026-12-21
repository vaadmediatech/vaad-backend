import {
  DEPLOYMENT_STAGES,
  DEPLOYMENT_STATUS_LABELS,
  DeploymentStatusEnum,
  OrderStatusEnum,
} from '../enum/order.enum';

/** A tracker row: done, or the stage the campaign is at now. */
export enum DeploymentStageStateEnum {
  COMPLETED = 'COMPLETED',
  CURRENT = 'CURRENT',
}

/** The button on the current row. */
export enum DeploymentStageActionEnum {
  /** Complete: POST /orders/admins/bookings/{id}/deployment/complete. */
  COMPLETE = 'COMPLETE',
  /** Give report: open the Campaign Report page. */
  GIVE_REPORT = 'GIVE_REPORT',
}

export const GO_LIVE_NEEDS_IMAGE =
  'Add at least one campaign image before going live';

export type DeploymentTrackerStage = {
  status: DeploymentStatusEnum;
  label: string;
  state: DeploymentStageStateEnum;
  date: Date | null;
  action: DeploymentStageActionEnum | null;
  nextStatus: DeploymentStatusEnum | null;
  blockedReason: string | null;
};

export type DeploymentTracker = {
  available: boolean;
  currentStatus: DeploymentStatusEnum | null;
  stages: DeploymentTrackerStage[];
};

type TrackerBooking = {
  status?: OrderStatusEnum;
  deploymentStatus?: DeploymentStatusEnum | null;
  deploymentHistory?: { status: DeploymentStatusEnum; at: Date }[] | null;
};

/** The stage after this one, or null at the last. */
export function nextDeploymentStage(
  current: DeploymentStatusEnum,
): DeploymentStatusEnum | null {
  const index = DEPLOYMENT_STAGES.indexOf(current);
  return index >= 0 && index < DEPLOYMENT_STAGES.length - 1
    ? DEPLOYMENT_STAGES[index + 1]
    : null;
}

/**
 * The Campaign deployment tracker on the booking details page.
 * - available is false until the booking is confirmed (the empty state).
 * - stages lists the stages reached so far, oldest first: earlier ones
 *   COMPLETED, the current one CURRENT with its button (action). Expired
 *   is the end: COMPLETED, no button.
 * - date is when the stage was reached (null for stages reached before
 *   dates were kept). If a stage was set more than once, the last time.
 * - Completing Installation Ongoing makes the campaign Live, which needs a
 *   campaign image: blockedReason says so while there is none.
 */
export function deploymentTrackerOf(
  booking: TrackerBooking,
  hasCampaignImage: boolean,
): DeploymentTracker {
  const current = booking.deploymentStatus ?? null;
  const currentIndex = current ? DEPLOYMENT_STAGES.indexOf(current) : -1;
  if (
    booking.status !== OrderStatusEnum.CONFIRMED ||
    !current ||
    currentIndex < 0
  ) {
    return { available: false, currentStatus: null, stages: [] };
  }

  const reachedAt = new Map<DeploymentStatusEnum, Date>();
  for (const entry of booking.deploymentHistory ?? []) {
    reachedAt.set(entry.status, entry.at);
  }
  const ended = current === DeploymentStatusEnum.COMPLETED;

  // A campaign that expired at its end date may have skipped stages: list
  // only those it reached. Without history (older campaigns), list all.
  let reached = DEPLOYMENT_STAGES.slice(0, currentIndex + 1);
  if (ended && reachedAt.size > 0) {
    reached = reached.filter(
      (status) => status === current || reachedAt.has(status),
    );
  }

  const stages = reached.map((status): DeploymentTrackerStage => {
    const isCurrent = status === current && !ended;
    const next = nextDeploymentStage(status);
    let action: DeploymentStageActionEnum | null = null;
    let blockedReason: string | null = null;

    if (isCurrent) {
      action =
        status === DeploymentStatusEnum.LIVE
          ? DeploymentStageActionEnum.GIVE_REPORT
          : DeploymentStageActionEnum.COMPLETE;
      if (next === DeploymentStatusEnum.LIVE && !hasCampaignImage) {
        blockedReason = GO_LIVE_NEEDS_IMAGE;
      }
    }

    return {
      status,
      label: DEPLOYMENT_STATUS_LABELS[status],
      state: isCurrent
        ? DeploymentStageStateEnum.CURRENT
        : DeploymentStageStateEnum.COMPLETED,
      date: reachedAt.get(status) ?? null,
      action,
      nextStatus: isCurrent ? next : null,
      blockedReason,
    };
  });

  return { available: true, currentStatus: current, stages };
}

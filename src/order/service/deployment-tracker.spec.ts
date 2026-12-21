import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';
import {
  DeploymentStageActionEnum,
  DeploymentStageStateEnum,
  deploymentTrackerOf,
  GO_LIVE_NEEDS_IMAGE,
  nextDeploymentStage,
} from './deployment-tracker';

const at = (day: number) => new Date(Date.UTC(2026, 4, day, 9));

describe('deploymentTrackerOf', () => {
  it('is not available before the booking is confirmed', () => {
    expect(
      deploymentTrackerOf({ status: OrderStatusEnum.RESERVED }, false),
    ).toEqual({ available: false, currentStatus: null, stages: [] });
    expect(
      deploymentTrackerOf(
        {
          status: OrderStatusEnum.CANCELLED,
          deploymentStatus: DeploymentStatusEnum.LIVE,
        },
        true,
      ).available,
    ).toBe(false);
  });

  it('starts at Production Ongoing with Complete', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.AWAITING_DEPLOYMENT,
        deploymentHistory: [
          { status: DeploymentStatusEnum.AWAITING_DEPLOYMENT, at: at(28) },
        ],
      },
      false,
    );

    expect(tracker.available).toBe(true);
    expect(tracker.stages).toEqual([
      {
        status: DeploymentStatusEnum.AWAITING_DEPLOYMENT,
        label: 'Production Ongoing',
        state: DeploymentStageStateEnum.CURRENT,
        date: at(28),
        action: DeploymentStageActionEnum.COMPLETE,
        nextStatus: DeploymentStatusEnum.DISPATCH_TO_SITE,
        blockedReason: null,
      },
    ]);
  });

  it('lists the stages reached, with earlier ones completed', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
        deploymentHistory: [
          { status: DeploymentStatusEnum.AWAITING_DEPLOYMENT, at: at(1) },
          { status: DeploymentStatusEnum.DISPATCH_TO_SITE, at: at(2) },
          { status: DeploymentStatusEnum.INSTALLATION_ONGOING, at: at(3) },
        ],
      },
      false,
    );

    expect(tracker.stages.map((s) => [s.label, s.state])).toEqual([
      ['Production Ongoing', DeploymentStageStateEnum.COMPLETED],
      ['Dispatch to site', DeploymentStageStateEnum.COMPLETED],
      ['Installation Ongoing', DeploymentStageStateEnum.CURRENT],
    ]);
    expect(tracker.stages[0].action).toBeNull();
    // Completing it goes Live, which needs a campaign image.
    expect(tracker.stages[2].blockedReason).toBe(GO_LIVE_NEEDS_IMAGE);
  });

  it('lets Installation Ongoing complete once there is an image', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
      },
      true,
    );

    expect(tracker.stages[2].blockedReason).toBeNull();
  });

  it('shows Give report at Live', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.LIVE,
      },
      true,
    );

    expect(tracker.stages[3]).toMatchObject({
      label: 'Live',
      state: DeploymentStageStateEnum.CURRENT,
      action: DeploymentStageActionEnum.GIVE_REPORT,
      nextStatus: DeploymentStatusEnum.MONITORING,
    });
  });

  it('ends at Expired, every stage completed and no button', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.COMPLETED,
      },
      true,
    );

    expect(tracker.stages).toHaveLength(6);
    expect(tracker.stages[5].label).toBe('Expired');
    expect(
      tracker.stages.every(
        (s) => s.state === DeploymentStageStateEnum.COMPLETED && !s.action,
      ),
    ).toBe(true);
  });

  it('lists only the stages reached when a campaign expired early', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.COMPLETED,
        deploymentHistory: [
          { status: DeploymentStatusEnum.AWAITING_DEPLOYMENT, at: at(1) },
          { status: DeploymentStatusEnum.DISPATCH_TO_SITE, at: at(2) },
          // Expired automatically at its end date.
          { status: DeploymentStatusEnum.COMPLETED, at: at(30) },
        ],
      },
      false,
    );

    expect(tracker.stages.map((s) => s.label)).toEqual([
      'Production Ongoing',
      'Dispatch to site',
      'Expired',
    ]);
    expect(tracker.stages[2].date).toEqual(at(30));
  });

  it('dates each stage by the last time it was reached, null if unknown', () => {
    const tracker = deploymentTrackerOf(
      {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.DISPATCH_TO_SITE,
        deploymentHistory: [
          { status: DeploymentStatusEnum.DISPATCH_TO_SITE, at: at(1) },
          { status: DeploymentStatusEnum.DISPATCH_TO_SITE, at: at(5) },
        ],
      },
      false,
    );

    expect(tracker.stages[0].date).toBeNull();
    expect(tracker.stages[1].date).toEqual(at(5));
  });
});

describe('nextDeploymentStage', () => {
  it('follows the design order and stops at Expired', () => {
    expect(nextDeploymentStage(DeploymentStatusEnum.LIVE)).toBe(
      DeploymentStatusEnum.MONITORING,
    );
    expect(nextDeploymentStage(DeploymentStatusEnum.MONITORING)).toBe(
      DeploymentStatusEnum.COMPLETED,
    );
    expect(nextDeploymentStage(DeploymentStatusEnum.COMPLETED)).toBeNull();
  });
});

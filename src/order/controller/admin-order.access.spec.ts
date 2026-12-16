import {
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { AdminOrderController } from './admin-order.controller';
import { OrderService } from '../service/order.service';
import { AdminBookingService } from '../service/admin-booking.service';
import { CampaignReportService } from '../service/campaign-report.service';

// Stands in for TokenMiddleware: "Bearer <role>" puts that role on the
// request the same way the real middleware does (res.locals.tokenData).
function fakeTokenMiddleware(req: Request, res: Response, next: NextFunction) {
  const role = req.headers.authorization?.replace(/^Bearer /, '');
  if (role) {
    res.locals.tokenData = { identifier: 'test', data: { role } };
  }
  next();
}

const orderService = {
  getBookingTotals: jest.fn().mockResolvedValue({ groups: [] }),
  getWeeklyBookingComparison: jest.fn().mockResolvedValue({ thisWeek: {} }),
};

@Module({
  controllers: [AdminOrderController],
  providers: [
    { provide: OrderService, useValue: orderService },
    { provide: AdminBookingService, useValue: {} },
    { provide: CampaignReportService, useValue: {} },
  ],
})
class TestOrderModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(fakeTokenMiddleware).forRoutes('*');
  }
}

describe('Admin booking analytics access (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TestOrderModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => jest.clearAllMocks());

  const routes = [
    {
      path: '/orders/admins/bookings/totals',
      service: orderService.getBookingTotals,
    },
    {
      path: '/orders/admins/bookings/weekly-comparison',
      service: orderService.getWeeklyBookingComparison,
    },
  ];

  describe.each(routes)('GET $path', ({ path, service }) => {
    it.each([
      ['a customer', RolesEnum.USER],
      ['a media partner', RolesEnum.MEDIA_PARTNER],
      ['an unknown role', 'something-else'],
    ])('returns 403 for %s without querying', async (_label, role) => {
      const res = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${role}`);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Admin access required');
      expect(service).not.toHaveBeenCalled();
    });

    it('returns 403 with no token data', async () => {
      const res = await request(app.getHttpServer()).get(path);
      expect(res.status).toBe(403);
      expect(service).not.toHaveBeenCalled();
    });

    it('returns 200 for an admin', async () => {
      const res = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${RolesEnum.ADMIN}`);
      expect(res.status).toBe(200);
      expect(service).toHaveBeenCalledTimes(1);
    });
  });
});

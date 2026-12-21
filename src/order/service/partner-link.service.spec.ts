import { Model, Types } from 'mongoose';
import { MediaPartnerId } from 'src/media-partner-id/schema/media-partner-id.schema';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import { PartnerLinkService } from './partner-link.service';

const chain = <T>(value: T) => ({
  select: () => ({ lean: () => ({ exec: () => Promise.resolve(value) }) }),
});

function build(
  assigned: { mediaPartnerId: Types.ObjectId } | null,
  partner: { _id: Types.ObjectId } | null,
) {
  const ids = { findOne: jest.fn().mockReturnValue(chain(assigned)) };
  const partners = { findOne: jest.fn().mockReturnValue(chain(partner)) };
  const service = new PartnerLinkService(
    ids as unknown as Model<MediaPartnerId>,
    partners as unknown as Model<MediaPartner>,
  );
  return { service, ids, partners };
}

describe('PartnerLinkService.accountIdOf', () => {
  it('finds the partner a code is assigned to', async () => {
    const account = new Types.ObjectId();
    const { service, ids, partners } = build(
      { mediaPartnerId: account },
      { _id: account },
    );

    await expect(service.accountIdOf(' vaad-mp-0049 ')).resolves.toBe(account);
    expect(ids.findOne.mock.calls[0][0].code).toBe('VAAD-MP-0049');
    // Deleted partners have no page to open.
    expect(partners.findOne).toHaveBeenCalledWith({
      _id: account,
      deletedAt: null,
    });
  });

  it("falls back to an older partner's own partnerId field", async () => {
    const account = new Types.ObjectId();
    const { service, partners } = build(null, { _id: account });

    await expect(service.accountIdOf('MP-OLD-1')).resolves.toBe(account);
    expect(partners.findOne).toHaveBeenCalledWith({
      partnerId: 'MP-OLD-1',
      deletedAt: null,
    });
  });

  it('is null for no code, an unknown code or a deleted partner', async () => {
    await expect(build(null, null).service.accountIdOf(null)).resolves.toBe(
      null,
    );
    await expect(build(null, null).service.accountIdOf('NOPE')).resolves.toBe(
      null,
    );
    await expect(
      build({ mediaPartnerId: new Types.ObjectId() }, null).service.accountIdOf(
        'VAAD-MP-0049',
      ),
    ).resolves.toBeNull();
  });
});

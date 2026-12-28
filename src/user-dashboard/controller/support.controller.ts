import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiOk } from '@app/util/swagger/api-docs.decorators';
import { supportContactsExample } from '../docs/user-booking.examples';

/** The social links on Help & Support, in the design's order. */
const SOCIALS = [
  { platform: 'INSTAGRAM', key: 'SUPPORT_INSTAGRAM_URL' },
  { platform: 'FACEBOOK', key: 'SUPPORT_FACEBOOK_URL' },
  { platform: 'LINKEDIN', key: 'SUPPORT_LINKEDIN_URL' },
] as const;

/** Help & Support > Contact Our Support Team. */
@ApiTags('Help & Support')
@Controller('support')
export class SupportController {
  constructor(private readonly config: ConfigService) {}

  @Get('contacts')
  @ApiOperation({
    summary: 'Contact Our Support Team',
    description:
      'No login needed. Call Us: callUs.link (tel:). WhatsApp: whatsapp.link opens a chat (the copy icon copies whatsapp.number). Email Us: email.link (mailto:). Social Media: socials, one icon per platform. Set with SUPPORT_PHONE, SUPPORT_WHATSAPP, SUPPORT_EMAIL, SUPPORT_INSTAGRAM_URL, SUPPORT_FACEBOOK_URL and SUPPORT_LINKEDIN_URL; a contact that is not set is null (or left out of socials): hide that row.',
  })
  @ApiOk('The contacts', supportContactsExample)
  contacts() {
    const value = (key: string) => this.config.get<string>(key)?.trim() || null;
    const digits = (text: string) => text.replace(/[^\d+]/g, '');

    const phone = value('SUPPORT_PHONE');
    const whatsapp = value('SUPPORT_WHATSAPP') ?? phone;
    const email = value('SUPPORT_EMAIL');
    return {
      callUs: phone ? { phone, link: `tel:${digits(phone)}` } : null,
      whatsapp: whatsapp
        ? {
            number: whatsapp,
            link: `https://wa.me/${digits(whatsapp).replace(/^\+/, '')}`,
          }
        : null,
      email: email ? { address: email, link: `mailto:${email}` } : null,
      socials: SOCIALS.flatMap(({ platform, key }) => {
        const url = value(key);
        return url ? [{ platform, url }] : [];
      }),
    };
  }
}

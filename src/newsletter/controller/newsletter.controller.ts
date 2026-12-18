import { Body, Controller, Post } from '@nestjs/common';
import { NewsletterService } from '../service/newsletter.service';
import { JoinNewsletterDTO } from '../dto/newsletter.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiBadRequest,
  ApiCreated,
} from '@app/util/swagger/api-docs.decorators';

const subscriber = {
  _id: '6b2a31c09e1d4a3b2c1d0f20',
  email: 'ada@example.com',
  active: true,
  createdAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-18T10:00:00.000Z',
  __v: 0,
};

@ApiTags('Newsletters')
@Controller('newsletters')
export class NewsletterController {
  constructor(private readonly newsletterService: NewsletterService) {}

  @Post('join')
  @ApiOperation({
    summary: 'Subscribe to the newsletter',
    description:
      'No login needed. The email is saved in lower case. Joining twice is fine: it returns the same subscriber.',
  })
  @ApiCreated('The subscriber', subscriber)
  @ApiBadRequest('email must be an email')
  joinNewsletter(@Body() { email }: JoinNewsletterDTO) {
    return this.newsletterService.joinNewsletter(email);
  }

  @Post('leave')
  @ApiOperation({
    summary: 'Unsubscribe from the newsletter',
    description:
      'No login needed. Removes the email. Returns the removed subscriber, or an empty body (null) if the email was not subscribed.',
  })
  @ApiCreated('The removed subscriber (or null)', subscriber)
  @ApiBadRequest('email must be an email')
  leaveNewsletter(@Body() { email }: JoinNewsletterDTO) {
    return this.newsletterService.leaveNewsletter(email);
  }
}

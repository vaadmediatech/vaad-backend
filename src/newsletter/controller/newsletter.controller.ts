import { Body, Controller, Post } from '@nestjs/common';
import { NewsletterService } from '../service/newsletter.service';
import { JoinNewsletterDTO } from '../dto/newsletter.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiBadRequest,
  ApiCreated,
} from '@app/util/swagger/api-docs.decorators';
import {
  subscriberExample,
  unsubscribedExample,
} from '../docs/newsletter.examples';

@ApiTags('Newsletters')
@Controller('newsletters')
export class NewsletterController {
  constructor(private readonly newsletterService: NewsletterService) {}

  @Post('join')
  @ApiOperation({
    summary: 'Subscribe to the newsletter',
    description:
      'No login needed. The email is saved in lower case. Joining twice is fine: it returns the same subscriber. Someone who unsubscribed is active again, with a new subscribedAt.',
  })
  @ApiCreated('The subscriber', subscriberExample)
  @ApiBadRequest('email must be an email')
  joinNewsletter(@Body() { email }: JoinNewsletterDTO) {
    return this.newsletterService.joinNewsletter(email);
  }

  @Post('leave')
  @ApiOperation({
    summary: 'Unsubscribe from the newsletter',
    description:
      'No login needed. Sets active to false: the admin Subscribers page shows them as Expired. Returns the subscriber, or an empty body (null) if the email was never subscribed.',
  })
  @ApiCreated('The subscriber, now inactive (or null)', unsubscribedExample)
  @ApiBadRequest('email must be an email')
  leaveNewsletter(@Body() { email }: JoinNewsletterDTO) {
    return this.newsletterService.leaveNewsletter(email);
  }
}

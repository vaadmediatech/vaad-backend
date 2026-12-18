import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('App Health')
@Controller()
export class AppController {
  constructor() {}

  @Get()
  @ApiOperation({
    summary: 'Health check',
    description:
      'No login needed. Answers 200 with a short text while the server is up (use it for uptime checks).',
  })
  @ApiOkResponse({
    description: 'The server is up',
    content: {
      'text/html': {
        schema: { type: 'string' },
        example: 'Welcome to VAAD backend',
      },
    },
  })
  getHello() {
    return 'Welcome to VAAD backend';
  }
}

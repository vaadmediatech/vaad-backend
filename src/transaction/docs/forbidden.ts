import { ApiForbiddenResponse } from '@nestjs/swagger';

/** 403 for a customer checking someone else's payment. */
export const ForbiddenResponse = () =>
  ApiForbiddenResponse({
    description: 'The payment belongs to another customer.',
    schema: {
      type: 'object',
      example: {
        statusCode: 403,
        message: 'This payment belongs to someone else',
        error: 'Forbidden',
      },
    },
  });

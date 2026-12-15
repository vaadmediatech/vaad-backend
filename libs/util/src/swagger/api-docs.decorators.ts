import { applyDecorators } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

/**
 * Swagger-only helpers: they describe what the API already does and change
 * no behaviour. Errors use Nest's default body: { statusCode, message, error }.
 */
function errorBody(statusCode: number, error: string, message: unknown) {
  return { type: 'object', example: { statusCode, message, error } };
}

function list(cases: string[]) {
  return cases.map((text) => `- ${text}`).join('\n');
}

/** Needs `Authorization: Bearer <accessToken>` (the token middleware). */
export const ApiAuth = () =>
  applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      description: 'No token, or the token is invalid or expired.',
      schema: errorBody(401, 'Unauthorized', 'Invalid token'),
    }),
  );

/** Needs a token from POST /auth/admins/login. */
export const ApiAdminAuth = () =>
  applyDecorators(
    ApiAuth(),
    ApiForbiddenResponse({
      description: 'Signed in, but not as an admin.',
      schema: errorBody(403, 'Forbidden', 'Admin access required'),
    }),
  );

/** The 403 alone, for admin routes in a controller marked with ApiAuth. */
export const ApiAdminOnly = () =>
  ApiForbiddenResponse({
    description: 'Signed in, but not as an admin.',
    schema: errorBody(403, 'Forbidden', 'Admin access required'),
  });

function exampleSchema(example: unknown) {
  return { type: Array.isArray(example) ? 'array' : 'object', example };
}

/** 200 with an example body. */
export const ApiOk = (description: string, example: unknown) =>
  ApiOkResponse({ description, schema: exampleSchema(example) });

/** 201 with an example body. */
export const ApiCreated = (description: string, example: unknown) =>
  ApiCreatedResponse({ description, schema: exampleSchema(example) });

/** 200 with several named examples, e.g. one per state. */
export const ApiOkExamples = (
  description: string,
  examples: Record<string, { summary: string; value: unknown }>,
) => ApiOkResponse({ description, examples });

/** 201 with several named examples, e.g. one per payment type. */
export const ApiCreatedExamples = (
  description: string,
  examples: Record<string, { summary: string; value: unknown }>,
) => ApiCreatedResponse({ description, examples });

/**
 * 400. A route has one 400 entry, so every case goes in its description;
 * the example shows the first. Leave cases empty for validation only.
 */
export const ApiBadRequest = (...cases: string[]) =>
  ApiBadRequestResponse({
    description: cases.length
      ? `The body or query failed validation (message is then a list), or:\n${list(cases)}`
      : 'The body or query failed validation; message lists each problem.',
    schema: errorBody(
      400,
      'Bad Request',
      cases.length ? cases[0] : ['field must be a valid value'],
    ),
  });

/** 404 with the message(s) the route sends; the example shows the first. */
export const ApiNotFound = (...messages: string[]) =>
  ApiNotFoundResponse({
    description: messages.length > 1 ? list(messages) : messages[0],
    schema: errorBody(404, 'Not Found', messages[0]),
  });

/** 409, one entry per route like ApiBadRequest. */
export const ApiConflict = (...cases: string[]) =>
  ApiConflictResponse({
    description: list(cases),
    schema: errorBody(409, 'Conflict', cases[0]),
  });

/** Paystack errors: 502 when Paystack refuses, 503 when keys are missing. */
export const ApiPaymentErrors = () =>
  applyDecorators(
    ApiBadGatewayResponse({
      description: 'Paystack did not accept the payment request.',
      schema: errorBody(
        502,
        'Bad Gateway',
        'Unable to initialize payment. Please try again later',
      ),
    }),
    ApiServiceUnavailableResponse({
      description: 'Paystack keys are not set on the server.',
      schema: errorBody(
        503,
        'Service Unavailable',
        'Payment service is not configured',
      ),
    }),
  );

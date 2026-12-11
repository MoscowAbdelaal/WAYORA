import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import {
  PaymentCheckoutDto,
  PaymentViewDto,
  StartPaymentDto,
} from './dto/payment.dto';
import { PaymentService } from './payment.service';
import { RefundExecutionService } from './refund-execution.service';
import { RefundService } from './refund.service';
import { StripeTestGateway } from './stripe-test-gateway';

@ApiTags('Payments')
@ApiServiceUnavailableResponse({
  description: 'Test Stripe configuration or payment storage is unavailable.',
})
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentService,
    private readonly refunds: RefundExecutionService,
    private readonly stripe: StripeTestGateway,
  ) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary:
      'Create or resume Stripe-hosted test Checkout for an active hold (PAY-01)',
  })
  @ApiOkResponse({ type: PaymentCheckoutDto })
  @ApiBadRequestResponse({
    description: 'Invalid booking reference or extraneous payment input.',
  })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse({
    description: 'Booking does not exist or belongs to a different customer.',
  })
  @ApiConflictResponse({
    description:
      'Hold has closed, payment has settled, or acceptance is missing or stale.',
  })
  start(@Req() request: AuthenticatedRequest, @Body() input: StartPaymentDto) {
    return this.payments.start(request.authUser, input);
  }

  @Post(':id/retry')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Resume Stripe-hosted Checkout while the hold is active (PAY-01)',
  })
  @ApiOkResponse({ type: PaymentCheckoutDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  retry(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.payments.retry(request.authUser, id);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @Authorize(UserRole.RegisteredUser, UserRole.Administrator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Read webhook-verified payment and refund status (PAY-01)',
  })
  @ApiOkResponse({ type: PaymentViewDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  get(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.payments.get(request.authUser, id);
  }

  @Post(':id/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Authorize(UserRole.RegisteredUser, UserRole.Administrator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary:
      'Reconcile the owner’s pending Checkout Session with Stripe (PAY-01)',
  })
  @ApiOkResponse({ type: PaymentViewDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiServiceUnavailableResponse({
    description: 'Stripe payment verification is temporarily unavailable.',
  })
  verify(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.payments.verifyCheckout(request.authUser, id);
  }

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Verify and handle a Stripe test-mode webhook (PAY-01)',
  })
  @ApiOkResponse({
    description: 'The event was handled or is outside this integration.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid signature, live-mode event, or mismatched amount.',
  })
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    const event = this.stripe.verify(request.rawBody, signature);
    switch (event.type) {
      case 'payment_intent.created':
      case 'payment_intent.succeeded':
      case 'payment_intent.payment_failed':
      case 'payment_intent.canceled':
        await this.payments.handleIntent(event.data.object, event.type);
        break;
      case 'checkout.session.completed':
        await this.payments.handleCheckoutSession(event.data.object);
        break;
      case 'refund.created':
      case 'refund.updated':
      case 'refund.failed':
        await this.refunds.handleRefund(event.data.object);
        break;
    }
    return { received: true };
  }
}

@ApiTags('Refunds')
@Authorize(UserRole.RegisteredUser, UserRole.Administrator)
@ApiCookieAuth('accessCookie')
@Controller('refunds')
export class RefundsController {
  constructor(private readonly refunds: RefundService) {}

  @Get(':id')
  @ApiOperation({
    summary:
      'Read refund status for the owner or an administrator (PAY-01/PAY-03)',
  })
  @ApiOkResponse({
    description:
      'Refund amount, currency, booking reference and current status.',
  })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  get(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.refunds.get(request.authUser, id);
  }
}

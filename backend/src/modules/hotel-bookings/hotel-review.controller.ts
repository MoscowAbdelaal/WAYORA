import { Body, Controller, Delete, Param, Patch, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { DeleteHotelReviewResponseDto, HotelReviewReplyResponseDto, HotelReviewResponseDto, ReplyToHotelReviewDto, UpdateHotelReviewDto } from './dto/hotel-review.dto';
import { HotelReviewService } from './hotel-review.service';

@ApiTags('Hotel Bookings')
@Controller('reviews')
export class HotelReviewController {
  constructor(private readonly reviews: HotelReviewService) {}

  @Post(':id/reply')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Reply to a review for your assigned hotel (HTL-26, hotel moderators only)',
    description:
      'The hotel moderator assigned to the reviewed hotel can save one reply. The review id comes from the path. ' +
      'The hotel is taken from that review and from the moderator account stored on the server. A client hotel id is rejected. ' +
      'The reply text is required, trimmed, and at most 1000 characters. A missing or malformed review returns 404. ' +
      'A review for another hotel returns 403. A second reply returns 409. The saved reply is also returned with the public review.',
  })
  @ApiParam({ name: 'id', description: 'Review id.' })
  @ApiCreatedResponse({ type: HotelReviewReplyResponseDto })
  @ApiBadRequestResponse({ description: 'The reply is missing, blank, longer than 1000 characters, or the body contains an unknown field.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the hotel moderator assigned to this hotel may reply.' })
  @ApiNotFoundResponse({ description: 'Review not found.' })
  @ApiConflictResponse({ description: 'This review already has a reply.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reviews are unavailable because the database is not configured.' })
  reply(
    @Req() request: AuthenticatedRequest,
    @Param('id') reviewId: string,
    @Body() dto: ReplyToHotelReviewDto,
  ): Promise<HotelReviewReplyResponseDto> {
    return this.reviews.reply(request.authUser, reviewId, dto);
  }

  @Patch(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Edit the rating and review for a completed reservation (HTL-23)',
    description:
      'The session user can change the rating, the review text, or both on their own review. A rating is a whole number ' +
      'from 1 to 5. Review text is optional and cannot exceed 1000 characters. Another user\'s review returns 404. ' +
      'The hotel average is recalculated from the reviews.',
  })
  @ApiParam({ name: 'id', description: 'Review id.' })
  @ApiOkResponse({ type: HotelReviewResponseDto })
  @ApiBadRequestResponse({ description: 'The rating is not a whole number from 1 to 5, the review is longer than 1000 characters, or neither field was sent.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only a registered user may edit a review.' })
  @ApiNotFoundResponse({ description: 'Review not found, or it belongs to another user.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reviews are unavailable because the database is not configured.' })
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id') reviewId: string,
    @Body() dto: UpdateHotelReviewDto,
  ): Promise<HotelReviewResponseDto> {
    return this.reviews.update(request.authUser, reviewId, dto);
  }

  @Delete(':id')
  @Authorize(UserRole.RegisteredUser, UserRole.Administrator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Delete a hotel review (HTL-23)',
    description:
      'The review owner or an administrator can delete the review. Another user receives 404. ' +
      'The hotel average is recalculated from the reviews that remain.',
  })
  @ApiParam({ name: 'id', description: 'Review id.' })
  @ApiOkResponse({ type: DeleteHotelReviewResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the review owner or an administrator may delete a review.' })
  @ApiNotFoundResponse({ description: 'Review not found, or it belongs to another user.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reviews are unavailable because the database is not configured.' })
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id') reviewId: string,
  ): Promise<DeleteHotelReviewResponseDto> {
    return this.reviews.remove(request.authUser, reviewId);
  }
}

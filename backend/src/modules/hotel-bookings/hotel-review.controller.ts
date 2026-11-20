import { Body, Controller, Delete, Param, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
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
import { DeleteHotelReviewResponseDto, HotelReviewResponseDto, UpdateHotelReviewDto } from './dto/hotel-review.dto';
import { HotelReviewService } from './hotel-review.service';

@ApiTags('Hotel Bookings')
@Controller('reviews')
export class HotelReviewController {
  constructor(private readonly reviews: HotelReviewService) {}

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

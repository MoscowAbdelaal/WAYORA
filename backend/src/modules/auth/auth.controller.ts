import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a guest account (ACC-01)' })
  @ApiCreatedResponse({
    description: 'Account created. Password and other authentication secrets are omitted.',
    schema: {
      example: {
        id: '6712f8a64ed426807929a123',
        name: 'Amina Hassan',
        email: 'amina@example.com',
        termsAndPrivacyConsent: true,
        createdAt: '2026-10-31T10:00:00.000Z',
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid fields. The message array identifies the rejected field and rule.',
    schema: {
      example: {
        statusCode: 400,
        message: ['password must be longer than or equal to 8 characters'],
        error: 'Bad Request',
      },
    },
  })
  @ApiConflictResponse({
    description: 'The email address is already registered.',
    schema: {
      example: {
        statusCode: 409,
        message: 'Email is already registered',
        error: [{ field: 'email', messages: ['email must be unique'] }],
      },
    },
  })
  @ApiServiceUnavailableResponse({
    description: 'Registration requires a configured database connection.',
  })
  register(@Body() input: RegisterDto) {
    return this.authService.register(input);
  }
}

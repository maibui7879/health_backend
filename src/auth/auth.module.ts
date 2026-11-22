import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { PasswordResetOtp } from './entities/password-reset-otp.entity';
import { RegistrationOtp } from './entities/registration-otp.entity';
import { User } from '../users/entities/user.entity';
import { MailService } from '../common/mail/mail.service';
import { AccessTokenStrategy } from './strategies/access-token.strategy';
import { RefreshTokenStrategy } from './strategies/refresh-token.strategy';
import { RolesGuard } from './guards/roles.guard';
import { LoginThrottleGuard } from './guards/login-throttle.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, PasswordResetOtp, RegistrationOtp]),
    PassportModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET ?? 'development-secret',
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    MailService,
    AccessTokenStrategy,
    RefreshTokenStrategy,
    RolesGuard,
    LoginThrottleGuard,
  ],
  exports: [AccessTokenStrategy, RefreshTokenStrategy, RolesGuard],
})
export class AuthModule {}

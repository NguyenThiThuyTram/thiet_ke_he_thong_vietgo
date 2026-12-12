import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { EnvService } from '../../config/env.service.js';

@Module({
  imports: [JwtModule.registerAsync({
    global: true,
    inject: [EnvService],
    useFactory: (env: EnvService) => ({
      secret: env.jwtSecret,
      signOptions: { expiresIn: '1h', issuer: 'vietgo', audience: 'vietgo-api' },
    }),
  })],
  controllers: [AuthController],
  exports: [JwtModule],
})
export class AuthFoundationModule {}

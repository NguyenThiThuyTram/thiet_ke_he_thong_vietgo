import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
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
  exports: [JwtModule],
})
export class AuthFoundationModule {}

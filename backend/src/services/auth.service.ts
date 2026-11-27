import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Role, User } from '@prisma/client';
import { env } from '../config/env';
import { conflict, unauthorized } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { AuditService } from './audit.service';

const BCRYPT_COST = 12;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: Date;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function signToken(user: Pick<User, 'id' | 'role'>): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

export class AuthService {
  static async register(input: { name: string; email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw conflict('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const user = await prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        passwordHash,
        role: Role.CUSTOMER,
      },
    });

    AuditService.log(user.id, 'REGISTER', 'User', user.id);
    const token = signToken(user);
    return { user: toPublicUser(user), token };
  }

  static async login(input: { email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw unauthorized('Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw unauthorized('Invalid email or password');
    }

    AuditService.log(user.id, 'LOGIN', 'User', user.id);
    const token = signToken(user);
    return { user: toPublicUser(user), token };
  }

  static async logout(userId: string) {
    AuditService.log(userId, 'LOGOUT', 'User', userId);
    return { message: 'Signed out successfully' };
  }

  static async me(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw unauthorized('User account no longer exists');
    }
    return { user: toPublicUser(user) };
  }
}

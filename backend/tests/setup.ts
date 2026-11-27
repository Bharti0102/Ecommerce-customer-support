import path from 'path';
import dotenv from 'dotenv';
import { afterAll } from 'vitest';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = '';

import { prisma } from '../src/lib/prisma';

afterAll(async () => {
  await prisma.$disconnect();
});

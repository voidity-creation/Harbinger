import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { DbService } from '../db/db.service';
import { AuthUser, Role } from './auth.types';

interface UserRow {
  user_id: string;
  full_name: string;
  password_hash: string;
  user_type: Role;
  holder_id: string | null;
}

@Injectable()
export class AuthService {
  constructor(private readonly db: DbService, private readonly jwt: JwtService) {}

  /** Checks email + password against the users table and returns a signed token. */
  async login(email: string, password: string) {
    const rows = await this.db.query<UserRow>(
      `SELECT user_id, full_name, password_hash, user_type, holder_id
         FROM users WHERE lower(email) = lower($1)`,
      [email],
    );
    const row = rows[0];
    // Same message for "no such user" and "wrong password", so attackers can't discover which emails exist
    if (!row || !(await bcrypt.compare(password, row.password_hash))) {
      throw new UnauthorizedException('Wrong email or password');
    }
    const user: AuthUser = {
      userId: Number(row.user_id),
      name: row.full_name,
      role: row.user_type,
      holderId: row.holder_id === null ? null : Number(row.holder_id),
    };
    const token = await this.jwt.signAsync(user);
    return { token, user: { id: user.userId, name: user.name, role: user.role, holderId: user.holderId } };
  }
}

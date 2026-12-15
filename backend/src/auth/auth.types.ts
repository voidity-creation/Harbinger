export type Role = 'regulator' | 'trader' | 'admin';

/** What is stored inside the login token (JWT) and attached to every authenticated request. */
export interface AuthUser {
  userId: number;
  name: string;
  role: Role;
  holderId: number | null; // only traders have one
}

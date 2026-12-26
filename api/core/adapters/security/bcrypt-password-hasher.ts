import bcrypt from "bcryptjs";
import type { PasswordHasherPort } from "../../application/ports/password-hasher";

export class BcryptPasswordHasher implements PasswordHasherPort {
  constructor(private readonly cost = 10) {}

  hash(password: string) {
    return bcrypt.hash(password, this.cost);
  }

  verify(password: string, hash: string) {
    return bcrypt.compare(password, hash);
  }
}

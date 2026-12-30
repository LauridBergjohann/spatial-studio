import { betterAuth } from 'better-auth';
import { options } from '../src/lib/server/auth.ts';

// Only imported by the local CLI and the isolated test runner.
export async function provision(email: string, password: string) {
  const setup = betterAuth({
    ...options,
    emailAndPassword: { ...options.emailAndPassword, disableSignUp: false, autoSignIn: false }
  });
  await setup.api.signUpEmail({ body: { email, password, name: 'Eigentümer' } });
}

export const authFlowTitle = {
  login: 'Sign in',
  register: 'Create an account',
  'verify-email': 'Verify your email',
  'resend-verification': 'Request another code',
  'forgot-password': 'Forgot password',
  'reset-password': 'Reset password',
  'accept-invitation': 'Accept instructor invitation',
} as const;
export type AuthFlow = keyof typeof authFlowTitle;
export function authFlow(value: string): value is AuthFlow {
  return Object.hasOwn(authFlowTitle, value);
}

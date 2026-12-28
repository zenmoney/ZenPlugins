interface LoginInput {
  name: string
  type: string
}

type LoginStep =
  | { kind: 'submit', params: { skip: 'true' } }
  | { kind: 'otp', field: string }

export function getLoginStep (execution: string | null, inputs: LoginInput[]): LoginStep | undefined {
  // Both optional registrations provide a way to continue without setting up quick login.
  const skip = inputs.find(input => input.name === 'skip')
  if ((execution === 'pin-register' && skip?.type === 'hidden') ||
      (execution === 'custom-webauthn-register' && skip != null)) {
    return { kind: 'submit', params: { skip: 'true' } }
  }

  // The bank also sends a hidden fsitecode on pages that never request an OTP.
  const names = inputs
    .filter(input => ['text', 'tel', 'number', 'password'].includes(input.type))
    .map(input => input.name)
  for (const candidate of ['otp', 'code', 'smscode', 'sms_code', 'totp', 'token', 'verificationcode', 'verify_code']) {
    const field = names.find(name => name.toLowerCase() === candidate)
    if (field != null) {
      return { kind: 'otp', field }
    }
  }
  const field = names.find(name => /otp|code|sms|token/i.test(name))
  return field == null ? undefined : { kind: 'otp', field }
}

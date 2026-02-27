import { http } from './http';

// Password reset API calls (OTP request/verify and reset)

export type ForgotPasswordRequest = {
  email: string;
};

export type VerifyOtpRequest = {
  email: string;
  otp: string;
};

export type ResetPasswordRequest = {
  email: string;
  otp: string;
  newPassword: string;
  confirmPassword: string;
};

export async function requestOtp(payload: ForgotPasswordRequest): Promise<{ message: string }> {
  return http<{ message: string }>('/api/auth/forgot-password/request-otp', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyOtp(payload: VerifyOtpRequest): Promise<{ message: string }> {
  return http<{ message: string }>('/api/auth/forgot-password/verify-otp', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resetPassword(payload: ResetPasswordRequest): Promise<{ message: string }> {
  return http<{ message: string }>('/api/auth/forgot-password/reset', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

import { http } from './http';

// Auth API calls (login, current user)

/**
 * User data transfer object representing a user in the system.
 * 
 * This type defines the user information returned by the authentication endpoints.
 * It contains essential user data needed for UI rendering and authorization checks.
 * 
 * @interface UserDto
 */
export type UserDto = {
  /** Unique user identifier (UUID) */
  id: string;
  
  /** User email address */
  email: string;
  
  /** Login username */
  username: string;
  
  /** User role in system */
  role: string;
};

/**
 * Login request payload for user authentication.
 * 
 * This interface defines the data required for user login.
 * The 'identifier' field accepts either email or username for flexibility.
 * 
 * @interface LoginRequest
 */
export type LoginRequest = {
  /** Email or username for login */
  identifier: string;
  
  /** User password */
  password: string;
};

/**
 * Login response containing JWT token and user information.
 * Or a 2FA pending response if 2FA is enabled.
 */
export type LoginResponse = {
  accessToken: string;
  expiresAtUtc: string;
  user: UserDto;
};

/**
 * 2FA pending response when two-factor authentication is required.
 */
export type TwoFactorPendingResponse = {
  requiresTwoFactor: true;
  userId: string;
  message: string;
};

/**
 * 2FA verify request payload.
 */
export type TwoFactorVerifyRequest = {
  userId: string;
  code: string;
};

/**
 * 2FA enable request payload.
 */
export type TwoFactorEnableRequest = {
  code: string;
};

/**
 * Authenticate user and receive JWT token.
 * @example
 * const result = await login({ identifier: 'admin@yms.com', password: 'Admin123!' });
 */
export async function login(payload: LoginRequest): Promise<LoginResponse> {
  return http<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Get current authenticated user profile.
 */
export async function me(): Promise<UserDto> {
  return http<UserDto>('/api/auth/me');
}

/**
 * Verify 2FA code and complete login.
 */
export async function verifyTwoFactor(payload: TwoFactorVerifyRequest): Promise<LoginResponse> {
  return http<LoginResponse>('/api/auth/2fa/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Get 2FA status for current user.
 */
export async function getTwoFactorStatus(): Promise<{ isEnabled: boolean; secret: string | null; qrCodeUri: string }> {
  return http('/api/auth/2fa/status');
}

/**
 * Enable 2FA for current user.
 */
export async function enableTwoFactor(payload: TwoFactorEnableRequest): Promise<{ message: string }> {
  return http('/api/auth/2fa/enable', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Disable 2FA for current user.
 */
export async function disableTwoFactor(): Promise<{ message: string }> {
  return http('/api/auth/2fa/disable', {
    method: 'POST',
  });
}

/**
 * Send 2FA verification code to user's email.
 */
export async function sendTwoFactorCode(): Promise<{ message: string }> {
  return http('/api/auth/2fa/send-code', {
    method: 'POST',
  });
}

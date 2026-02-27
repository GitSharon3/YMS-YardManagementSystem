import { http } from './http';

// Profile API calls (current user profile read/update)

export type MyProfileDto = {
  /** Unique user identifier */
  id: string;
  
  /** User full name */
  fullName: string;
  
  /** User email address */
  email: string;
  
  /** Login username */
  username: string;
  
  /** Contact phone number */
  phone: string;
  
  /** User role in system */
  role: string;
  
  /** Account active status */
  isActive: boolean;
  
  /** Last login timestamp (UTC) */
  lastLogin: string | null;
  
  /** Account creation timestamp (UTC) */
  createdAt: string;
  
  /** Last profile update timestamp (UTC) */
  updatedAt: string | null;
};

export type UpdateMyProfileDto = {
  /** Updated full name */
  fullName?: string;
  
  /** Updated email address */
  email?: string;
  
  /** Updated username */
  username?: string;
  
  /** Updated phone number */
  phone?: string;

  /** Current password (required when changing password) */
  oldPassword?: string;
  
  /** Updated password */
  password?: string;
};

/**
 * Get current user profile.
 */
export async function getMyProfile(): Promise<MyProfileDto> {
  return http<MyProfileDto>('/api/users/me');
}

/**
 * Update current user profile.
 */
export async function updateMyProfile(payload: UpdateMyProfileDto): Promise<MyProfileDto> {
  return http<MyProfileDto>('/api/users/me', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

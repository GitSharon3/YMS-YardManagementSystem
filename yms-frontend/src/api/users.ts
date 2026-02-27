import { getAccessToken } from '../auth/token';

// Users API calls (admin CRUD + pagination headers)
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string | undefined;

/**
 * Users API for user management and administrative operations.
 * Integrates with UsersController.cs for user CRUD and admin functions.
 */

export type UserRole = 'Admin' | 'YardManager' | 'YardJockey' | 'GateSecurity' | 'Driver' | 'ViewOnly' | 'Operator';

export type UserDto = {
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

export type CreateUserDto = {
  /** User full name */
  fullName: string;
  
  /** User email address */
  email: string;
  
  /** Login username */
  username: string;
  
  /** Contact phone number */
  phone: string;
  
  /** User role */
  role: string;
  
  /** User password */
  password: string;
  
  /** User active status */
  isActive: boolean;
};

export type UpdateUserDto = {
  /** Updated full name */
  fullName?: string;
  
  /** Updated email address */
  email?: string;
  
  /** Updated username */
  username?: string;
  
  /** Updated phone number */
  phone?: string;
  
  /** Updated user role */
  role?: string;
  
  /** Updated password */
  password?: string;
};

export type UserStatusDto = {
  /** User active status */
  isActive: boolean;
};

export type PagedResult<T> = {
  /** Paged items */
  items: T[];
  
  /** Total item count */
  totalCount: number;
  
  /** Current page number */
  page: number;
  
  /** Page size */
  pageSize: number;
  
  /** Total pages available */
  totalPages: number;
};

async function requestResponse(path: string, init?: RequestInit): Promise<Response> {
  const base = API_BASE_URL ?? '';
  const token = getAccessToken();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    let message: string | undefined;
    try {
      const parsed = JSON.parse(text) as { message?: string };
      message = parsed?.message;
    } catch {
      // ignore parse errors
    }
    throw new Error(message || text || `Request failed (${res.status})`);
  }
  return res;
}

/**
 * Internal request helper for JSON endpoints.
 * Note: Separate from `src/api/http.ts` because `getUsers()` also needs
 * access to response headers for pagination.
 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await requestResponse(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Parse pagination header from response.
 */
function parseIntHeader(headers: Headers, key: string): number {
  const v = headers.get(key);
  const n = v ? Number.parseInt(v, 10) : 0;
  return Number.isFinite(n) ? n : 0;
}

/**
 * List users with pagination support.
 * @example
 * const users = await getUsers({ page: 1, pageSize: 20 });
 */
export async function getUsers(params?: {
  page?: number;
  pageSize?: number;
  search?: string;
  isActive?: boolean;
  role?: string;
}): Promise<PagedResult<UserDto>> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params?.search) qs.set('search', params.search);
  if (params?.isActive !== undefined) qs.set('isActive', String(params.isActive));
  if (params?.role) qs.set('role', params.role);

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await requestResponse(`/api/users${suffix}`);
  const body = (await res.json() as any) ?? {};
  const items: UserDto[] = Array.isArray(body)
    ? (body as UserDto[])
    : ((body?.items ?? body?.data ?? body?.users) as UserDto[] | undefined) ?? [];
  
  // Read pagination from response headers
  const headerTotalCount = parseIntHeader(res.headers, 'X-Total-Count');
  const headerPage = parseIntHeader(res.headers, 'X-Page');
  const headerPageSize = parseIntHeader(res.headers, 'X-Page-Size');

  const effectivePageSize = headerPageSize > 0 ? headerPageSize : (params?.pageSize ?? items.length);
  const effectiveTotalCount = headerTotalCount > 0 ? headerTotalCount : items.length;
  const effectivePage = headerPage > 0 ? headerPage : (params?.page ?? 1);
  const totalPages = effectivePageSize > 0 ? Math.max(1, Math.ceil(effectiveTotalCount / effectivePageSize)) : 1;

  return {
    items,
    totalCount: effectiveTotalCount,
    page: effectivePage,
    pageSize: effectivePageSize,
    totalPages,
  };
}

/**
 * Get a specific user by ID.
 */
export async function getUser(id: string): Promise<UserDto> {
  return request<UserDto>(`/api/users/${encodeURIComponent(id)}`);
}

/**
 * Create a new user account.
 */
export async function createUser(payload: CreateUserDto): Promise<UserDto> {
  return request<UserDto>('/api/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Update an existing user.
 */
export async function updateUser(id: string, payload: UpdateUserDto): Promise<UserDto> {
  return request<UserDto>(`/api/users/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Delete a user by ID.
 */
export async function deleteUser(id: string): Promise<void> {
  await request<void>(`/api/users/${id}`, {
    method: 'DELETE',
  });
}

/**
 * Update user status (activate/deactivate).
 */
export async function updateUserStatus(id: string, isActive: boolean): Promise<UserDto> {
  return request<UserDto>(`/api/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

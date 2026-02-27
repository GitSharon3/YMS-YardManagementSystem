import { http } from './http';

// Yards API calls (list/create yards)

export type Yard = {
  /** Unique yard identifier */
  id: string;
  
  /** Yard display name */
  name: string;
  
  /** Yard address */
  address?: string | null;
  
  /** Creation timestamp (UTC) */
  createdAtUtc: string;
};

export type CreateYardRequest = {
  /** Yard display name */
  name: string;
  
  /** Yard address */
  address?: string | null;
};

/**
 * List all yards.
 */
export async function getYards(): Promise<Yard[]> {
  return http<Yard[]>('/api/yards');
}

/**
 * Create a new yard.
 */
export async function createYard(payload: CreateYardRequest): Promise<Yard> {
  return http<Yard>('/api/yards', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

import { http } from './http';

// Yard sections API calls (list yard areas/sections)

export type YardSectionListItemDto = {
  /** Section identifier */
  id: string;
  
  /** Parent yard identifier */
  yardId: string;
  
  /** Parent yard name */
  yardName: string;
  
  /** Section display name */
  name: string;
  
  /** Section capacity */
  capacity: number;
};

/**
 * List yard sections with optional yard filtering.
 * @example
 * const sections = await getYardSections({ yardId: 'yard-123' });
 */
export async function getYardSections(params?: { yardId?: string }): Promise<YardSectionListItemDto[]> {
  const qs = new URLSearchParams();
  if (params?.yardId) qs.set('yardId', params.yardId);

  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return http<YardSectionListItemDto[]>(`/api/yard-sections${suffix}`);
}

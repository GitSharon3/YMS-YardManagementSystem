/**
 * Vehicle Management Page Component
 * 
 * This component provides a comprehensive interface for managing vehicles in the YMS system.
 * It includes functionality for viewing, creating, editing, deleting vehicles, and managing driver assignments.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '../../auth/AuthContext';
import { hasVehiclePermission } from '../../auth/permissions';
import * as vehiclesApi from '../../api/vehicles';
import * as usersApi from '../../api/users';
import * as appointmentsApi from '../../api/appointments';
import * as profileApi from '../../api/profile';
import { DashboardCard } from '../Dashboard/components/DashboardCard';

import './VehiclesPage.css';

// Type aliases for API DTOs for cleaner code
type Vehicle = vehiclesApi.VehicleDto;
type DriverUser = usersApi.UserDto;

// Supported vehicle types in the system
export type VehicleType = 'ContainerTruck' | 'FlatbedTruck' | 'ReeferTruck' | 'TankerTruck' | 'BoxTruck';

const CARRIER_OPTIONS = [
  'Nepal Transport Pvt. Ltd.',
  'ABC Carriers',
  'Himalayan Logistics',
  'Everest Freight Services',
  'Sagarmatha Trucking Co.',
  'Pokhara Cargo Lines',
  'Kathmandu Express',
  'FastMove Logistics',
  'Rapid Transporters',
  'Prime Haulage',
];

// Form data structure for creating a new vehicle
export type VehicleCreateForm = {
  trailerNumber: string;
  type: VehicleType;
  licensePlate: string;
  carrierName: string;
};

// Form data structure for editing an existing vehicle
export type VehicleEditForm = {
  trailerNumber: string;
  type: VehicleType;
  licensePlate: string;
  carrierName: string;
};

/**
 * Formats a vehicle number to the standard VEH-XXXXX format
 * 
 * @param vehicleNumber - The raw vehicle number string
 * @returns Formatted vehicle ID (e.g., "VEH-00001") or "—" if empty
 * 
 * @example
 * formatVehicleId("1") -> "VEH-00001"
 * formatVehicleId("VEH-123") -> "VEH-00123"
 * formatVehicleId("") -> "—"
 */
function formatVehicleId(vehicleNumber: string): string {
  const raw = (vehicleNumber || '').trim();
  if (!raw) return '—';

  // Only format when the source value is actually a numeric vehicle ID.
  // Do NOT extract digits from arbitrary strings like license plates (e.g. "BA 2 KHA 4567"),
  // otherwise multiple different vehicles will incorrectly display as the same VEH-00002.
  if (/^VEH-\d+$/i.test(raw)) return raw.toUpperCase();
  if (/^\d+$/i.test(raw)) return `VEH-${String(Number(raw)).padStart(5, '0')}`;

  return raw;
}

/**
 * Extracts the numeric sequence from a vehicle number
 * 
 * @param vehicleNumber - The vehicle number string
 * @returns The numeric sequence as a number, or null if not found
 * 
 * @example
 * extractVehicleSequence("VEH-00123") -> 123
 * extractVehicleSequence("123") -> 123
 * extractVehicleSequence("ABC") -> null
 */
function extractVehicleSequence(vehicleNumber: string): number | null {
  const raw = (vehicleNumber || '').trim();
  if (!raw) return null;
  if (/^VEH-\d+$/i.test(raw))
  {
    const n = Number(raw.replace(/[^0-9]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (/^\d+$/i.test(raw))
  {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Generates the next vehicle ID based on existing vehicles
 * 
 * @param vehicles - Array of existing vehicles
 * @returns The next vehicle ID in VEH-XXXXX format
 * 
 * @example
 * // If vehicles have IDs VEH-00001, VEH-00002
 * nextVehicleId(vehicles) -> "VEH-00003"
 */
function nextVehicleId(vehicles: Vehicle[]): string {
  const max = vehicles
    .map((v) => extractVehicleSequence(v.vehicleNumber))
    .filter((n): n is number => typeof n === 'number')
    .reduce((a, b) => Math.max(a, b), 0);
  return `VEH-${String(max + 1).padStart(5, '0')}`;
}

/**
 * Modal shell component for consistent modal dialog layout
 * 
 * @param title - Modal title displayed in the header
 * @param children - Modal content to be rendered in the body
 * @param onClose - Callback function when modal should close
 */
function ModalShell({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="vehModalOverlay" role="dialog" aria-modal="true">
      <div className="vehModal">
        <div className="vehModalHeader">
          <div className="vehModalTitle">{title}</div>
          <button className="vehIconBtn" onClick={onClose} aria-label="Close" type="button">
            ✕
          </button>
        </div>
        <div className="vehModalBody">{children}</div>
      </div>
    </div>
  );
}

/**
 * Utility function to safely convert string to lowercase
 * 
 * @param v - Input string that may be null or undefined
 * @returns Lowercase trimmed string or empty string if input is falsy
 */
function safeLower(v: string | null | undefined) {
  return (v ?? '').trim().toLowerCase();
}

/**
 * Extracts and formats user-friendly error messages from API responses
 * 
 * @param err - Error object from API call
 * @returns Formatted error message string
 * 
 * Handles various error formats:
 * - Error objects with message property
 * - JSON strings with validation errors
 * - Network errors
 */
function prettyErrorMessage(err: unknown): string {
  const fallback = err instanceof Error ? err.message : 'Request failed';
  const raw = err instanceof Error ? err.message : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  try {
    const parsed = JSON.parse(trimmed) as { title?: string; detail?: string; message?: string; errors?: Record<string, string[]> };
    const msg = parsed.message || parsed.detail || parsed.title;
    if (msg) {
      const extra = parsed.errors
        ? Object.entries(parsed.errors)
            .flatMap(([, v]) => v)
            .filter(Boolean)
            .join(' ')
        : '';
      return [msg, extra].filter(Boolean).join(' ');
    }
  } catch {
    // ignore parse errors - return fallback message
  }

  return fallback;
}

/**
 * Fetches all active driver users from the API with pagination
 * 
 * @returns Promise resolving to array of driver users
 * 
 * This function handles pagination automatically to retrieve all drivers,
 * not just the first page. It includes safety limits to prevent infinite loops.
 */
async function fetchAllDriverUsers(): Promise<DriverUser[]> {
  const pageSize = 100;
  let page = 1;
  const all: DriverUser[] = [];

  while (true) {
    const res = await usersApi.getUsers({ page, pageSize, role: 'Driver', isActive: true, search: undefined });
    all.push(...res.items);
    
    // Stop if we've reached the last page
    if (page >= (res.totalPages || 0)) break;
    
    // Stop if we got fewer items than page size (indicates last page)
    if (res.items.length < pageSize) break;
    
    page += 1;
    
    // Safety limit to prevent infinite loops
    if (page > 50) break;
  }

  return all;
}

/**
 * Main Vehicles Page Component
 * 
 * Manages the complete vehicle lifecycle including CRUD operations,
 * driver assignments, filtering, and search functionality.
 */
export function VehiclesPage() {
  // Authentication and authorization
  const { user } = useAuth();
  const role = user?.role ?? '';

  // Permission checks for different operations
  const canView = hasVehiclePermission(role, 'vehicles.view');
  const canManage = hasVehiclePermission(role, 'vehicles.assign');

  // Core data state
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);           // All vehicles from API
  const [driverUsers, setDriverUsers] = useState<DriverUser[]>([]);  // All available drivers
  const [loading, setLoading] = useState(false);                    // Loading state for data fetch
  const [error, setError] = useState<string | null>(null);          // Global error state

  // UI state for filtering and searching
  const [search, setSearch] = useState('');                          // Search query string
  const [typeFilter, setTypeFilter] = useState<'All' | VehicleType>('All'); // Vehicle type filter

  // Create vehicle modal state
  const [createOpen, setCreateOpen] = useState(false);               // Modal visibility
  const [createBusy, setCreateBusy] = useState(false);               // Form submission state
  const [createError, setCreateError] = useState<string | null>(null); // Form validation errors
  const [createVehicleId, setCreateVehicleId] = useState('');        // Auto-generated vehicle ID
  const [createDriverUserId, setCreateDriverUserId] = useState('');  // Selected driver user id (empty = unassigned)
  const [form, setForm] = useState<VehicleCreateForm>({             // Create form data
    trailerNumber: '',
    type: 'ContainerTruck',
    licensePlate: '',
    carrierName: '',
  });

  // Edit vehicle modal state
  const [editOpen, setEditOpen] = useState(false);                   // Modal visibility
  const [editBusy, setEditBusy] = useState(false);                   // Form submission state
  const [editError, setEditError] = useState<string | null>(null);   // Form validation errors
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null); // Vehicle being edited
  const [editForm, setEditForm] = useState<VehicleEditForm>({ trailerNumber: '', type: 'ContainerTruck', licensePlate: '', carrierName: '' }); // Edit form data
  const [editDriverUserId, setEditDriverUserId] = useState('');      // Selected driver user id (empty = unassigned)

  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(true);

  const [driverAppointments, setDriverAppointments] = useState<appointmentsApi.AppointmentDto[]>([]);
  const [driverAppointmentsLoading, setDriverAppointmentsLoading] = useState(false);
  const [driverAppointmentsError, setDriverAppointmentsError] = useState<string | null>(null);

  // Link driver modal state
  const [linkOpen, setLinkOpen] = useState(false);                   // Modal visibility
  const [linkBusy, setLinkBusy] = useState(false);                   // Form submission state
  const [linkError, setLinkError] = useState<string | null>(null);   // Form validation errors
  const [linkVehicle, setLinkVehicle] = useState<Vehicle | null>(null); // Vehicle being linked
  const [linkDriverUserId, setLinkDriverUserId] = useState('');      // Selected driver ID

  // Delete vehicle modal state
  const [deleteOpen, setDeleteOpen] = useState(false);               // Modal visibility
  const [deleteBusy, setDeleteBusy] = useState(false);               // Deletion progress state
  const [deleteError, setDeleteError] = useState<string | null>(null); // Deletion error state
  const [deleteVehicle, setDeleteVehicle] = useState<Vehicle | null>(null); // Vehicle being deleted

  const isAdmin = role === 'Admin';
  const isDriver = role === 'Driver';

  // For drivers, fetch their own profile to show driver details
  const [currentUserProfile, setCurrentUserProfile] = useState<profileApi.MyProfileDto | null>(null);

  /**
   * Refreshes vehicles and driver data from the API
   * 
   * Fetches both vehicles and drivers in parallel for optimal performance.
   * Updates loading states and handles errors appropriately.
   * Note: Driver users are only fetched for Admin (Users API is Admin-only)
   */
  async function refresh() {
    if (!canView) return;

    setLoading(true);
    setError(null);
    try {
      // Fetch vehicles - all authorized roles can access
      const v = await vehiclesApi.getVehicles({ take: 250 });
      setVehicles(v);

      // Only Admin can access Users API to fetch driver details
      if (isAdmin) {
        const d = await fetchAllDriverUsers();
        setDriverUsers(d);
      } else if (isDriver) {
        // Drivers can fetch their own profile via /api/users/me
        try {
          const profile = await profileApi.getMyProfile();
          setCurrentUserProfile(profile);
        } catch {
          setCurrentUserProfile(null);
        }
      } else {
        // Non-admin, non-driver users - clear driver list
        setDriverUsers([]);
      }
    } catch (e) {
      setError(prettyErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  // Load data on component mount and when permissions change
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView]);

  

  /**
   * Utility function to format cell text for display
   * 
   * @param v - Input value that may be null or undefined
   * @returns Trimmed string or empty string if input is falsy
   */
  function cellText(v: string | null | undefined): string {
    const t = (v ?? '').trim();
    return t;
  }

  /**
   * Memoized filtered vehicles based on search query and type filter
   * 
   * Filters vehicles by:
   * - Vehicle type (if not "All")
   * - Search query across vehicle ID, license plate, trailer number, type, and driver name
   */
  const filtered = useMemo(() => {
    const q = safeLower(search);

    return vehicles
      // Filter by vehicle type
      .filter((v) => {
        if (typeFilter === 'All') return true;
        return String(v.type || '').trim() === typeFilter;
      })
      // Filter by search query
      .filter((v) => {
        if (!q) return true;
        // Search across multiple fields for comprehensive results
        const hay = [v.vehicleNumber, v.licensePlate ?? '', v.trailerNumber ?? '', v.type, v.driverName ?? ''].join(' ');
        return safeLower(hay).includes(q);
      });
  }, [search, typeFilter, vehicles]);

  /**
   * Memoized sorted driver options for dropdown selects
   * 
   * Sorts drivers alphabetically by full name or username for better UX.
   */
  const driverOptions = useMemo(() => {
    return driverUsers
      .slice()
      .sort((a, b) => {
        const an = (a.fullName || a.username || '').trim();
        const bn = (b.fullName || b.username || '').trim();
        return an.localeCompare(bn);
      });
  }, [driverUsers]);

  const selectedVehicle = useMemo(() => {
    if (!selectedVehicleId) return null;
    return vehicles.find((v) => v.id === selectedVehicleId) ?? null;
  }, [selectedVehicleId, vehicles]);

  const selectedDriverUser = useMemo(() => {
    const driverUserId = selectedVehicle?.driverUserId;
    if (!driverUserId) return null;
    
    // First try to find in the driverUsers list (for Admin)
    const fromDriverList = driverUsers.find((u) => u.id === driverUserId);
    if (fromDriverList) return fromDriverList;
    
    // For drivers viewing their own vehicle, use currentUserProfile if IDs match
    if (isDriver && currentUserProfile && currentUserProfile.id === driverUserId) {
      return {
        id: currentUserProfile.id,
        username: currentUserProfile.username,
        fullName: currentUserProfile.fullName,
        email: currentUserProfile.email,
        phone: currentUserProfile.phone,
        isActive: currentUserProfile.isActive,
      } as DriverUser;
    }
    
    return null;
  }, [driverUsers, selectedVehicle?.driverUserId, isDriver, currentUserProfile]);

  useEffect(() => {
    async function loadDriverAppointments() {
      setDriverAppointmentsError(null);

      const vehicleId = selectedVehicle?.id;
      if (!vehicleId) {
        setDriverAppointments([]);
        return;
      }

      setDriverAppointmentsLoading(true);
      try {
        const appts = await appointmentsApi.getAppointments({ vehicleId, take: 25 });
        setDriverAppointments(appts);
      } catch (e) {
        setDriverAppointmentsError(prettyErrorMessage(e));
        setDriverAppointments([]);
      } finally {
        setDriverAppointmentsLoading(false);
      }
    }

    void loadDriverAppointments();
  }, [selectedVehicle?.id]);

  /**
   * Handles submission of the create vehicle form
   * 
   * Validates required fields, creates the vehicle via API,
   * and updates the local state with the new vehicle.
   */
  async function submitCreate() {
    setCreateError(null);

    // Validate required license plate field
    if (!form.licensePlate.trim()) {
      setCreateError('License plate is required.');
      return;
    }

    setCreateBusy(true);
    try {
      // Prepare payload for API call
      const payload: vehiclesApi.CreateVehicleDto = {
        vehicleNumber: createVehicleId.trim(),
        trailerNumber: form.trailerNumber.trim() ? form.trailerNumber.trim() : null,
        type: form.type,
        driverId: null,  // Initially unassigned
        carrierName: form.carrierName.trim() ? form.carrierName.trim() : undefined,
        licensePlate: form.licensePlate.trim(),
      };

      // Create vehicle via API
      let created = await vehiclesApi.createVehicle(payload);

      const normalizedDriverUserId = createDriverUserId.trim() ? createDriverUserId.trim() : null;
      if (isAdmin && normalizedDriverUserId) {
        created = await vehiclesApi.updateVehicleDriverUser(created.id, {
          userId: normalizedDriverUserId,
        });
      }

      // Update local state with new vehicle (add to beginning of list)
      setVehicles((prev) => [created, ...prev]);
      
      // Close modal and reset form
      setCreateOpen(false);
      setCreateDriverUserId('');
      setForm({ trailerNumber: '', type: 'ContainerTruck', licensePlate: '', carrierName: '' });
    } catch (e) {
      setCreateError(prettyErrorMessage(e));
    } finally {
      setCreateBusy(false);
    }
  }

  /**
   * Opens the create vehicle modal and initializes form state
   * 
   * Generates the next vehicle ID and resets the form to default values.
   */
  function openCreate() {
    setCreateError(null);
    setCreateVehicleId(nextVehicleId(vehicles));  // Auto-generate next ID
    setForm({ trailerNumber: '', type: 'ContainerTruck', licensePlate: '', carrierName: '' });
    setCreateDriverUserId('');
    setCreateOpen(true);
  }

  /**
   * Opens the edit vehicle modal and populates form with vehicle data
   * 
   * @param v - Vehicle to edit
   */
  function openEdit(v: Vehicle) {
    setEditVehicle(v);
    setEditError(null);
    setEditDriverUserId(v.driverUserId ?? '');
    // Populate form with existing vehicle data
    setEditForm({
      trailerNumber: v.trailerNumber ?? '',
      type: (v.type as VehicleType) || 'ContainerTruck',
      licensePlate: v.licensePlate ?? '',
      carrierName: v.carrierName ?? '',
    });
    setEditOpen(true);
  }

  /**
   * Handles submission of the edit vehicle form
   * 
   * Validates required fields, updates the vehicle via API,
   * and updates the local state with the modified vehicle.
   */
  async function submitEdit() {
    if (!editVehicle) return;
    setEditError(null);

    // Validate required license plate field
    if (!editForm.licensePlate.trim()) {
      setEditError('License plate is required.');
      return;
    }

    setEditBusy(true);
    try {
      // Update vehicle via API
      let updated = await vehiclesApi.updateVehicle(editVehicle.id, {
        trailerNumber: editForm.trailerNumber.trim() ? editForm.trailerNumber.trim() : null,
        type: editForm.type,
        licensePlate: editForm.licensePlate.trim(),
        carrierName: editForm.carrierName.trim() ? editForm.carrierName.trim() : undefined,
      });

      const normalizedDriverUserId = editDriverUserId.trim() ? editDriverUserId.trim() : null;
      if (normalizedDriverUserId !== (editVehicle.driverUserId ?? null))
      {
        updated = await vehiclesApi.updateVehicleDriverUser(editVehicle.id, {
          userId: normalizedDriverUserId,
        });
      }
      
      // Update local state with modified vehicle
      setVehicles((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      
      // Close modal and reset state
      setEditOpen(false);
      setEditVehicle(null);
    } catch (e) {
      setEditError(prettyErrorMessage(e));
    } finally {
      setEditBusy(false);
    }
  }

  function onSelectVehicle(v: Vehicle) {
    setSelectedVehicleId(v.id);
    setDetailsOpen(true);
  }

  /**
   * Opens the link driver modal for vehicle assignment
   * 
   * @param v - Vehicle to link driver to
   */
  function openLink(v: Vehicle) {
    setLinkVehicle(v);
    setLinkDriverUserId(v.driverUserId ?? '');
    setLinkError(null);
    setLinkOpen(true);
  }

  /**
   * Opens the delete vehicle confirmation modal
   * 
   * @param v - Vehicle to delete
   */
  function openDelete(v: Vehicle) {
    setDeleteVehicle(v);
    setDeleteError(null);
    setDeleteOpen(true);
  }

  /**
   * Handles vehicle deletion after confirmation
   * 
   * Deletes the vehicle via API and updates local state.
   */
  async function submitDelete() {
    if (!deleteVehicle) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      // Delete vehicle via API
      await vehiclesApi.deleteVehicle(deleteVehicle.id);
      
      // Remove vehicle from local state
      setVehicles((prev) => prev.filter((v) => v.id !== deleteVehicle.id));
      
      // Close modal and reset state
      setDeleteOpen(false);
      setDeleteVehicle(null);
    } catch (e) {
      setDeleteError(prettyErrorMessage(e));
    } finally {
      setDeleteBusy(false);
    }
  }

  /**
   * Handles driver assignment/unassignment to a vehicle
   * 
   * Updates the vehicle's driver assignment via API and local state.
   * Can assign a driver or remove assignment (empty selection).
   */
  async function submitLink() {
    if (!linkVehicle) return;

    setLinkError(null);
    setLinkBusy(true);
    try {
      // Update vehicle driver assignment via API
      const updated = await vehiclesApi.updateVehicleDriverUser(linkVehicle.id, {
        userId: linkDriverUserId.trim() ? linkDriverUserId.trim() : null,  // null = unassign
      });
      
      // Update local state with modified vehicle
      setVehicles((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      
      // Close modal and reset state
      setLinkOpen(false);
      setLinkVehicle(null);
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'Failed to link driver');
    } finally {
      setLinkBusy(false);
    }
  }

  if (!canView) {
    return (
      <div className="ymsPage">
        <div className="ymsPageHeader">
          <div>
            <div className="ymsPageTitle">Vehicles</div>
            <div className="ymsPageSub">You do not have access to Vehicles.</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ymsPage">
      <div className="ymsPageHeader">
        <div>
          <div className="ymsPageTitle">Vehicles</div>
          <div className="ymsPageSub">{loading ? 'Loading vehicles…' : ''}</div>
        </div>
        <div className="vehHeaderActions">
          <div className="vehHeaderRight">
            <div className="vehFilters" aria-label="Vehicle filters">
              <select className="vehSelect vehSelectSmall" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'All' | VehicleType)}>
                <option value="All">All Types</option>
                <option value="ContainerTruck">Container Truck</option>
                <option value="FlatbedTruck">Flatbed Truck</option>
                <option value="ReeferTruck">Reefer Truck</option>
                <option value="TankerTruck">Tanker Truck</option>
                <option value="BoxTruck">Box Truck</option>
              </select>
            </div>

            {canManage ? (
              <button className="vehBtn vehBtnPrimary" onClick={openCreate} type="button">
                Add Vehicle
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {error ? <div className="ymsError">{error}</div> : null}

      <div className="vehSearchWrapper">
        <label className="vehSearchWrap">
          <span className="vehSearchIcon" aria-hidden>
            ⌕
          </span>
          <input
            className="vehSearch"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Vehicle ID, license plate, driver, or trailer…"
          />
          {search ? (
            <button className="vehSearchClear" onClick={() => setSearch('')} type="button" aria-label="Clear search">
              ✕
            </button>
          ) : null}
        </label>
      </div>

      <div className="vehLayout">
        <DashboardCard title="Vehicle List" description={loading ? 'Loading vehicles…' : `${filtered.length} vehicles`}>
          <div className="vehTable">
              <div className="vehTableHeader vehTableCols vehTableColsVehicles">
                <div>Vehicle ID</div>
                <div>License Plate</div>
                <div>Trailer</div>
                <div>Carrier</div>
                <div>Type</div>
                <div>Assigned Driver</div>
              </div>

              {loading ? (
                <div className="vehSkeletonContainer">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="vehSkeletonRow" style={{ animationDelay: `${i * 100}ms` }}>
                      <div className="vehSkeletonCell vehSkeletonId" />
                      <div className="vehSkeletonCell vehSkeletonPlate" />
                      <div className="vehSkeletonCell vehSkeletonTrailer" />
                      <div className="vehSkeletonCell vehSkeletonCarrier" />
                      <div className="vehSkeletonCell vehSkeletonType" />
                      <div className="vehSkeletonCell vehSkeletonDriver" />
                    </div>
                  ))}
                </div>
              ) : (
                filtered.map((v, index) => (
                  <div
                    key={v.id}
                    className={selectedVehicleId === v.id ? 'vehTableRow vehTableCols vehTableColsVehicles selected' : 'vehTableRow vehTableCols vehTableColsVehicles'}
                    onClick={() => onSelectVehicle(v)}
                    role="button"
                    tabIndex={0}
                    style={{ animationDelay: `${index * 40}ms` }}
                  >
                    <div className="vehStrong" data-label="Vehicle ID">{formatVehicleId(v.vehicleNumber)}</div>
                    <div data-label="License Plate" className={cellText(v.licensePlate) ? 'vehCellText' : 'vehCellMuted'}>{cellText(v.licensePlate) ? cellText(v.licensePlate) : '—'}</div>
                    <div data-label="Trailer" className={cellText(v.trailerNumber) ? 'vehCellText' : 'vehCellMuted'}>{cellText(v.trailerNumber) ? cellText(v.trailerNumber) : '—'}</div>
                    <div data-label="Carrier" className={cellText(v.carrierName) ? 'vehCellText' : 'vehCellMuted'}>{cellText(v.carrierName) ? cellText(v.carrierName) : '—'}</div>
                    <div data-label="Type"><span className={`vehTypeBadge vehType${v.type}`}>{v.type}</span></div>
                    <div data-label="Assigned Driver">
                      {v.driverName ? <span className="vehDriverName">{v.driverName}</span> : <span className="vehNotAssigned">Not Assigned</span>}
                    </div>
                  </div>
                ))
              )}

              {!loading && filtered.length === 0 ? (
                <div className="vehEmptyState">
                  <div className="vehEmptyIcon">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8"/>
                      <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                  </div>
                  <div className="vehEmptyTitle">No vehicles found</div>
                  <div className="vehEmptySub">Try adjusting your search, or add a vehicle to get started.</div>
                </div>
              ) : null}
            </div>
          </DashboardCard>

        <aside className={detailsOpen ? 'vehDetails open' : 'vehDetails'}>
          <div className="vehDetailsHeader">
            <div className="vehDetailsTitle">Details</div>
            <div className="vehDetailsActions">
              <button className="vehBtn" type="button" onClick={() => setDetailsOpen((v) => !v)}>
                {detailsOpen ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {detailsOpen ? (
            <div className="vehDetailsScroll">
              <div className="vehSideStack">
              <DashboardCard
                title="Vehicle Details"
                description={selectedVehicle ? 'Selected vehicle information' : ''}
                actions={
                  selectedVehicle && canManage ? (
                    <div className="vehCardHeaderActions">
                      <button
                        className="vehIconBtn vehActionIcon vehActionPrimary"
                        type="button"
                        aria-label="Edit vehicle"
                        title="Edit"
                        onClick={() => openEdit(selectedVehicle)}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </button>
                      {isAdmin ? (
                        <button
                          className="vehIconBtn vehActionIcon"
                          type="button"
                          aria-label="Link driver"
                          title="Link Driver"
                          onClick={() => openLink(selectedVehicle)}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M10 13a5 5 0 0 1 0-7l1-1a5 5 0 0 1 7 7l-1 1" />
                            <path d="M14 11a5 5 0 0 1 0 7l-1 1a5 5 0 0 1-7-7l1-1" />
                          </svg>
                        </button>
                      ) : null}
                      <button
                        className="vehIconBtn vehActionIcon vehActionDanger"
                        type="button"
                        aria-label="Delete vehicle"
                        title="Delete"
                        onClick={() => openDelete(selectedVehicle)}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="M19 6l-1 14H6L5 6" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                        </svg>
                      </button>
                    </div>
                  ) : null
                }
              >
                {selectedVehicle ? (
                  <div className="vehDetailsBody vehAnimatedCard">
                    <div className="vehDetailsGrid">
                      <div className="vehDetailsField">
                        <div className="vehDetailsLabel">Vehicle ID</div>
                        <div className="vehDetailsValue">{formatVehicleId(selectedVehicle.vehicleNumber)}</div>
                      </div>
                      <div className="vehDetailsField">
                        <div className="vehDetailsLabel">License Plate</div>
                        <div className="vehDetailsValue">{selectedVehicle.licensePlate ?? '—'}</div>
                      </div>
                      <div className="vehDetailsField">
                        <div className="vehDetailsLabel">Trailer</div>
                        <div className="vehDetailsValue">{selectedVehicle.trailerNumber ?? '—'}</div>
                      </div>
                      <div className="vehDetailsField">
                        <div className="vehDetailsLabel">Carrier</div>
                        <div className="vehDetailsValue">{selectedVehicle.carrierName ?? '—'}</div>
                      </div>
                      <div className="vehDetailsField">
                        <div className="vehDetailsLabel">Type</div>
                        <div className="vehDetailsValue vehTypeBadge">{selectedVehicle.type}</div>
                      </div>
                      <div className="vehDetailsField">
                        <div className="vehDetailsLabel">Driver</div>
                        <div className="vehDetailsValue">{selectedVehicle.driverName ?? <span className="vehUnassignedBadge">Not Assigned</span>}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="vehSelectPrompt">
                    <div className="vehSelectPromptIcon">
                      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/>
                        <circle cx="7" cy="17" r="2"/>
                        <path d="M9 17h6"/>
                        <circle cx="17" cy="17" r="2"/>
                      </svg>
                    </div>
                    <div className="vehSelectPromptText">Select a vehicle from the list to view details</div>
                    <div className="vehSelectPromptSub">Click on any vehicle row to see complete information</div>
                  </div>
                )}
              </DashboardCard>

              {selectedVehicle ? (
              <DashboardCard
                title="Driver Details"
                description={
                  selectedVehicle
                    ? selectedVehicle.driverUserId
                      ? 'Assigned driver information'
                      : 'No driver assigned to this vehicle'
                    : ''
                }
              >
                {selectedVehicle ? (
                  selectedVehicle.driverUserId ? (
                    selectedDriverUser ? (
                      <div className="vehDriverCard vehAnimatedCard">
                        <div className="vehDriverHeader">
                          <div className="vehDriverAvatar" aria-hidden>
                            {(selectedDriverUser.fullName || selectedDriverUser.username || 'D').trim().slice(0, 1).toUpperCase()}
                          </div>
                          <div className="vehDriverHeaderText">
                            <div className="vehDriverFullName">{selectedDriverUser.fullName || selectedDriverUser.username}</div>
                            <div className="vehDriverMeta">Contact Details</div>
                          </div>
                          <div className={selectedDriverUser.isActive ? 'vehDriverStatus verified' : 'vehDriverStatus'}>
                            {selectedDriverUser.isActive ? 'Verified' : 'Unverified'}
                          </div>
                        </div>

                        <div className="vehDriverGrid">
                          <div className="vehDriverField">
                            <div className="vehDriverLabel">Email</div>
                            <div className="vehDriverValue">{selectedDriverUser.email || '—'}</div>
                          </div>
                          <div className="vehDriverField">
                            <div className="vehDriverLabel">Phone</div>
                            <div className="vehDriverValue">{selectedDriverUser.phone || '—'}</div>
                          </div>
                        </div>

                      </div>
                    ) : (
                      <div className="vehDetailsEmpty">Driver profile not found in the active drivers list.</div>
                    )
                  ) : (
                    <div className="vehNoDriverState">
                      <div className="vehNoDriverIcon">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="8" r="4"/>
                          <path d="M4 20c0-4 4-6 8-6s8 2 8 6"/>
                        </svg>
                      </div>
                      <div className="vehNoDriverText">No driver assigned to this vehicle.</div>
                      {canManage && isAdmin && (
                        <button className="vehBtn vehBtnPrimary" onClick={() => openLink(selectedVehicle)}>
                          Assign Driver
                        </button>
                      )}
                    </div>
                  )
                ) : null}
              </DashboardCard>
              ) : null}

              {selectedVehicle ? (
              <DashboardCard
                title="Linked Appointments"
                description={selectedVehicle ? 'Appointments linked to this vehicle' : ''}
              >
                {selectedVehicle ? (
                  <div className="vehDetailsBody vehAnimatedCard">
                    {driverAppointmentsError ? <div className="vehApptsError">{driverAppointmentsError}</div> : null}

                    <div className="vehApptsList">
                      {driverAppointmentsLoading ? (
                        <div className="vehLoadingState">
                          <div className="vehLoadingSpinner" />
                          <span>Loading appointments…</span>
                        </div>
                      ) : driverAppointments.length ? (
                        driverAppointments.slice(0, 8).map((a, index) => (
                          <div key={a.id} className="vehApptItem" style={{ animationDelay: `${index * 50}ms` }}>
                            <div className="vehApptTop">
                              <div className="vehApptCode">{a.code}</div>
                              <div className={a.status === 'Completed' ? 'vehApptStatus done' : a.status === 'Missed' ? 'vehApptStatus missed' : 'vehApptStatus'}>{a.status}</div>
                            </div>
                            <div className="vehApptMeta">{new Date(a.scheduledStartUtc).toLocaleString()} – {new Date(a.scheduledEndUtc).toLocaleString()}</div>
                            <div className="vehApptMeta">{a.type}</div>
                          </div>
                        ))
                      ) : (
                        <div className="vehNoApptsState">
                          <div className="vehNoApptsIcon">
                            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                              <line x1="16" y1="2" x2="16" y2="6"/>
                              <line x1="8" y1="2" x2="8" y2="6"/>
                              <line x1="3" y1="10" x2="21" y2="10"/>
                            </svg>
                          </div>
                          <div className="vehNoApptsText">No appointments found for this vehicle.</div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </DashboardCard>
              ) : null}
              </div>
            </div>
          ) : null}
        </aside>
      </div>

      {createOpen ? (
        <ModalShell title="Add Vehicle" onClose={() => setCreateOpen(false)}>
          {createError ? <div className="ymsError">{createError}</div> : null}

          <div className="vehForm">
            <label className="vehField">
              <div className="vehLabel">Vehicle ID</div>
              <input className="vehInput" value={createVehicleId} disabled />
            </label>

            <label className="vehField">
              <div className="vehLabel">License Plate</div>
              <input className="vehInput" value={form.licensePlate} onChange={(e) => setForm({ ...form, licensePlate: e.target.value })} placeholder="BA 2 KHA 1234" />
            </label>

            <label className="vehField">
              <div className="vehLabel">Trailer Number (optional)</div>
              <input className="vehInput" value={form.trailerNumber} onChange={(e) => setForm({ ...form, trailerNumber: e.target.value })} placeholder="TR-00918" />
            </label>

            <label className="vehField">
              <div className="vehLabel">Carrier</div>
              <select className="vehSelect" value={form.carrierName} onChange={(e) => setForm({ ...form, carrierName: e.target.value })}>
                <option value="">Select carrier</option>
                {CARRIER_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="vehField">
              <div className="vehLabel">Type</div>
              <select className="vehSelect" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as VehicleType })}>
                <option value="ContainerTruck">Container Truck</option>
                <option value="FlatbedTruck">Flatbed Truck</option>
                <option value="ReeferTruck">Reefer Truck</option>
                <option value="TankerTruck">Tanker Truck</option>
                <option value="BoxTruck">Box Truck</option>
              </select>
            </label>

            {isAdmin ? (
              <label className="vehField">
                <div className="vehLabel">Driver</div>
                <select className="vehSelect" value={createDriverUserId} onChange={(e) => setCreateDriverUserId(e.target.value)}>
                  <option value="">No driver</option>
                  {driverOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName || u.username}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <div className="vehModalActions">
            <button className="vehBtn" onClick={() => setCreateOpen(false)} type="button" disabled={createBusy}>
              Cancel
            </button>
            <button className="vehBtn vehBtnPrimary" onClick={submitCreate} type="button" disabled={createBusy}>
              {createBusy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </ModalShell>
      ) : null}

      {editOpen && editVehicle ? (
        <ModalShell title={`Edit Vehicle • ${formatVehicleId(editVehicle.vehicleNumber)}`} onClose={() => setEditOpen(false)}>
          {editError ? <div className="ymsError">{editError}</div> : null}

          <div className="vehForm">
            <label className="vehField">
              <div className="vehLabel">Vehicle ID</div>
              <input className="vehInput" value={formatVehicleId(editVehicle.vehicleNumber)} disabled />
            </label>

            <label className="vehField">
              <div className="vehLabel">License Plate</div>
              <input className="vehInput" value={editForm.licensePlate} onChange={(e) => setEditForm({ ...editForm, licensePlate: e.target.value })} />
            </label>

            <label className="vehField">
              <div className="vehLabel">Trailer Number (optional)</div>
              <input className="vehInput" value={editForm.trailerNumber} onChange={(e) => setEditForm({ ...editForm, trailerNumber: e.target.value })} />
            </label>

            <label className="vehField">
              <div className="vehLabel">Carrier</div>
              <select className="vehSelect" value={editForm.carrierName} onChange={(e) => setEditForm({ ...editForm, carrierName: e.target.value })}>
                <option value="">Select carrier</option>
                {CARRIER_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="vehField">
              <div className="vehLabel">Type</div>
              <select className="vehSelect" value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value as VehicleType })}>
                <option value="ContainerTruck">Container Truck</option>
                <option value="FlatbedTruck">Flatbed Truck</option>
                <option value="ReeferTruck">Reefer Truck</option>
                <option value="TankerTruck">Tanker Truck</option>
                <option value="BoxTruck">Box Truck</option>
              </select>
            </label>

            {isAdmin ? (
              <label className="vehField">
                <div className="vehLabel">Driver</div>
                <select className="vehSelect" value={editDriverUserId} onChange={(e) => setEditDriverUserId(e.target.value)}>
                  <option value="">No driver</option>
                  {driverOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName || u.username}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <div className="vehModalActions">
            <button className="vehBtn" onClick={() => setEditOpen(false)} type="button" disabled={editBusy}>
              Cancel
            </button>
            <button className="vehBtn vehBtnPrimary" onClick={submitEdit} type="button" disabled={editBusy}>
              {editBusy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </ModalShell>
      ) : null}

      {linkOpen && linkVehicle ? (
        <ModalShell title={`Link Driver • ${linkVehicle.vehicleNumber}`} onClose={() => setLinkOpen(false)}>
          {linkError ? <div className="ymsError">{linkError}</div> : null}

          <label className="vehField">
            <div className="vehLabel">Driver</div>
            <select className="vehSelect" value={linkDriverUserId} onChange={(e) => setLinkDriverUserId(e.target.value)}>
              <option value="">No driver</option>
              {driverOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName || u.username}
                </option>
              ))}
            </select>
          </label>

          <div className="vehModalActions">
            <button className="vehBtn" onClick={() => setLinkOpen(false)} type="button" disabled={linkBusy}>
              Cancel
            </button>
            <button className="vehBtn vehBtnPrimary" onClick={submitLink} type="button" disabled={linkBusy}>
              {linkBusy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </ModalShell>
      ) : null}

      {deleteOpen && deleteVehicle ? (
        <ModalShell title={`Delete Vehicle • ${deleteVehicle.vehicleNumber}`} onClose={() => setDeleteOpen(false)}>
          {deleteError ? <div className="ymsError">{deleteError}</div> : null}

          <div className="vehConfirmText">
            This will permanently remove the vehicle from the system. This action cannot be undone.
          </div>

          <div className="vehModalActions">
            <button className="vehBtn" onClick={() => setDeleteOpen(false)} type="button" disabled={deleteBusy}>
              Cancel
            </button>
            <button className="vehBtn vehBtnDanger" onClick={submitDelete} type="button" disabled={deleteBusy}>
              {deleteBusy ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </ModalShell>
      ) : null}

    </div>
  );
}

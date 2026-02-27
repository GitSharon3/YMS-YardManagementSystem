 import { useEffect, useMemo, useState } from 'react';
 
 import type { DockBoardDockDto } from '../../../api/dockManagement';
 import { DashboardCard } from '../../Dashboard/components/DashboardCard';
 import { StatCard } from '../../Dashboard/components/StatCard';
 
 type SnapshotKpis = {
   totalInYard: number;
   checkedIn: number;
   checkedOut: number;
   inYardSlot: number;
   inDock: number;
   exitedFromDock: number;
 };
 
 type Paged<T> = {
   items: T[];
   page: number;
   pageSize: number;
   total: number;
   totalPages: number;
 };
 
 function fmtUtcDate(utc: string | null | undefined) {
   if (!utc) return '—';
   const d = new Date(utc);
   if (!Number.isFinite(d.getTime())) return '—';
   return d.toLocaleDateString([], { year: 'numeric', month: '2-digit', day: '2-digit' });
 }
 
 function paginate<T>(items: T[], page: number, pageSize: number): Paged<T> {
   const total = items.length;
   const totalPages = Math.max(1, Math.ceil(total / pageSize));
   const safePage = Math.max(1, Math.min(page, totalPages));
   const start = (safePage - 1) * pageSize;
   const sliced = items.slice(start, start + pageSize);
   return { items: sliced, page: safePage, pageSize, total, totalPages };
 }
 
 /**
  * Snapshot UI renderer.
  *
  * Important design decision:
  * - All snapshot *business logic* (filtering / KPI derivation / PDF HTML generation)
  *   stays in `ReportsAnalytics.tsx`.
  * - This component is a view layer with local pagination state.
  */
 export function CurrentSnapshotReport(props: {
   snapshotKpis: SnapshotKpis;
 
   filteredCheckedInTrucks: Array<{
     appointmentId: string;
     appointmentCode?: string | null;
     truckId: string;
     driverName: string;
     appointmentStatus: string;
     scheduledStartUtc: string;
     scheduledEndUtc: string;
     location: string;
   }>;
 
   readyForDockExit: DockBoardDockDto[];
 
   filteredYardSlots: Array<{
     id: string;
     name: string;
     isOccupied: boolean;
     occupiedVehicleNumber?: string | null;
   }>;
 
   filteredDockBoard: DockBoardDockDto[];
 
   // Any time this string changes we reset pagination to page 1.
   resetKey: string;
 
   pageSize?: number;
 }) {
   const pageSize = props.pageSize ?? 5;
 
   // Pagination state is intentionally local to keep the parent page lighter.
   const [checkedInPage, setCheckedInPage] = useState(1);
   const [readyForExitPage, setReadyForExitPage] = useState(1);
   const [yardSlotsPage, setYardSlotsPage] = useState(1);
   const [docksPage, setDocksPage] = useState(1);
 
   // Reset pagination when search/range/time changes.
   useEffect(() => {
     setCheckedInPage(1);
     setReadyForExitPage(1);
     setYardSlotsPage(1);
     setDocksPage(1);
   }, [props.resetKey]);
 
   const pagedCheckedIn = useMemo(
     () => paginate(props.filteredCheckedInTrucks, checkedInPage, pageSize),
     [checkedInPage, pageSize, props.filteredCheckedInTrucks]
   );
 
   const pagedReadyForExit = useMemo(
     () => paginate(props.readyForDockExit, readyForExitPage, pageSize),
     [pageSize, props.readyForDockExit, readyForExitPage]
   );
 
   const pagedYardSlots = useMemo(
     () => paginate(props.filteredYardSlots, yardSlotsPage, pageSize),
     [pageSize, props.filteredYardSlots, yardSlotsPage]
   );
 
   const pagedDocks = useMemo(
     () => paginate(props.filteredDockBoard, docksPage, pageSize),
     [docksPage, pageSize, props.filteredDockBoard]
   );
 
   return (
     <>
       <div className="kpiGrid">
         <StatCard label="Total In Yard" value={props.snapshotKpis.totalInYard} subtitle="In slot or dock" />
         <StatCard label="Checked In" value={props.snapshotKpis.checkedIn} subtitle="Appointments (checked in)" />
         <StatCard label="Checked Out" value={props.snapshotKpis.checkedOut} subtitle="Appointments (checked out)" />
         <StatCard label="In Yard Slot" value={props.snapshotKpis.inYardSlot} subtitle="Vehicles parked in yard" />
         <StatCard label="In Dock" value={props.snapshotKpis.inDock} subtitle="Vehicles currently docked" />
         <StatCard label="Exited from Dock" value={props.snapshotKpis.exitedFromDock} subtitle="total" />
       </div>
 
       <div className="reportsSnapshotGrid">
         <div className="reportsSnapshotLeft">
           <DashboardCard title="Trucks" description="Checked-in and checked-out overview.">
             <div className="reportsStack">
               <div className="reportsSubCard">
                 <div className="reportsSubHeader">
                   <div className="reportsSubTitle">Checked-in</div>
                 </div>
                 <div className="reportsTableWrap">
                   <div className="reportsPager">
                     <button
                       className="reportsPagerBtn"
                       type="button"
                       onClick={() => setCheckedInPage((x) => Math.max(1, x - 1))}
                       disabled={pagedCheckedIn.page <= 1}
                     >
                       Prev
                     </button>
                     <div className="reportsPagerMeta">
                       Page {pagedCheckedIn.page} of {pagedCheckedIn.totalPages}
                     </div>
                     <button
                       className="reportsPagerBtn"
                       type="button"
                       onClick={() => setCheckedInPage((x) => Math.min(pagedCheckedIn.totalPages, x + 1))}
                       disabled={pagedCheckedIn.page >= pagedCheckedIn.totalPages}
                     >
                       Next
                     </button>
                   </div>
 
                   <div className="reportsTableHeader reportsColsCheckedIn">
                     <div>Appointment</div>
                     <div>Truck</div>
                     <div>Driver</div>
                     <div>Status</div>
                     <div>Scheduled</div>
                     <div>Location</div>
                   </div>
 
                   {props.filteredCheckedInTrucks.length === 0 ? (
                     <div className="reportsEmpty">No checked-in trucks.</div>
                   ) : (
                     pagedCheckedIn.items.map((t) => (
                       <div key={t.appointmentId} className="reportsTableRow reportsColsCheckedIn">
                         <div className="reportsStrong" data-label="Appointment">{t.appointmentCode ?? t.appointmentId}</div>
                         <div data-label="Truck">{t.truckId}</div>
                         <div data-label="Driver">{t.driverName}</div>
                         <div data-label="Status">{t.appointmentStatus}</div>
                         <div data-label="Scheduled">{fmtUtcDate(t.scheduledStartUtc)}</div>
                         <div data-label="Location">{t.location}</div>
                       </div>
                     ))
                   )}
                 </div>
               </div>
 
               <div className="reportsSubCard">
                 <div className="reportsSubHeader">
                   <div className="reportsSubTitle">Ready for dock exit</div>
                 </div>
                 <div className="reportsTableWrap">
                   <div className="reportsPager">
                     <button
                       className="reportsPagerBtn"
                       type="button"
                       onClick={() => setReadyForExitPage((x) => Math.max(1, x - 1))}
                       disabled={pagedReadyForExit.page <= 1}
                     >
                       Prev
                     </button>
                     <div className="reportsPagerMeta">
                       Page {pagedReadyForExit.page} of {pagedReadyForExit.totalPages}
                     </div>
                     <button
                       className="reportsPagerBtn"
                       type="button"
                       onClick={() => setReadyForExitPage((x) => Math.min(pagedReadyForExit.totalPages, x + 1))}
                       disabled={pagedReadyForExit.page >= pagedReadyForExit.totalPages}
                     >
                       Next
                     </button>
                   </div>
 
                   <div className="reportsTableHeader reportsColsApptLite">
                     <div>Dock</div>
                     <div>Vehicle</div>
                     <div>Driver</div>
                     <div>Start</div>
                     <div>Completed</div>
                   </div>
 
                   {props.readyForDockExit.length === 0 ? (
                     <div className="reportsEmpty">No vehicles ready for dock exit.</div>
                   ) : (
                     pagedReadyForExit.items.map((d) => (
                       <div key={d.dockId} className="reportsTableRow reportsColsApptLite">
                         <div className="reportsStrong" data-label="Dock">{d.dockName}</div>
                         <div data-label="Vehicle">{d.vehicleNumber ?? '—'}</div>
                         <div data-label="Driver">{d.driverName ?? '—'}</div>
                         <div data-label="Start">{fmtUtcDate(d.session?.startedAtUtc ?? null)}</div>
                         <div data-label="Completed">{fmtUtcDate(d.session?.completedAtUtc ?? null)}</div>
                       </div>
                     ))
                   )}
                 </div>
               </div>
             </div>
           </DashboardCard>
         </div>
 
         <div className="reportsSnapshotRight">
           <div className="reportsStack">
             <DashboardCard title="Yard Slots" description="Slot occupancy overview.">
               <div className="reportsTableWrap">
                 <div className="reportsPager">
                   <button
                     className="reportsPagerBtn"
                     type="button"
                     onClick={() => setYardSlotsPage((x) => Math.max(1, x - 1))}
                     disabled={pagedYardSlots.page <= 1}
                   >
                     Prev
                   </button>
                   <div className="reportsPagerMeta">
                     Page {pagedYardSlots.page} of {pagedYardSlots.totalPages}
                   </div>
                   <button
                     className="reportsPagerBtn"
                     type="button"
                     onClick={() => setYardSlotsPage((x) => Math.min(pagedYardSlots.totalPages, x + 1))}
                     disabled={pagedYardSlots.page >= pagedYardSlots.totalPages}
                   >
                     Next
                   </button>
                 </div>
 
                 <div className="reportsTableHeader reportsColsSlots">
                   <div>Slot</div>
                   <div>Occupied</div>
                   <div>Vehicle</div>
                 </div>
 
                 {props.filteredYardSlots.length === 0 ? (
                   <div className="reportsEmpty">All yard slots are available.</div>
                 ) : (
                   pagedYardSlots.items.map((s) => (
                     <div key={s.id} className="reportsTableRow reportsColsSlots">
                       <div className="reportsStrong" data-label="Slot">{s.name}</div>
                       <div data-label="Occupied">
                         <span className={s.isOccupied ? 'reportsPill occ' : 'reportsPill avail'}>
                           {s.isOccupied ? 'OCCUPIED' : 'AVAILABLE'}
                         </span>
                       </div>
                       <div data-label="Vehicle">{s.occupiedVehicleNumber}</div>
                     </div>
                   ))
                 )}
               </div>
             </DashboardCard>
 
             <DashboardCard title="Docks" description="Dock board overview.">
               <div className="reportsTableWrap">
                 <div className="reportsPager">
                   <button
                     className="reportsPagerBtn"
                     type="button"
                     onClick={() => setDocksPage((x) => Math.max(1, x - 1))}
                     disabled={pagedDocks.page <= 1}
                   >
                     Prev
                   </button>
                   <div className="reportsPagerMeta">
                     Page {pagedDocks.page} of {pagedDocks.totalPages}
                   </div>
                   <button
                     className="reportsPagerBtn"
                     type="button"
                     onClick={() => setDocksPage((x) => Math.min(pagedDocks.totalPages, x + 1))}
                     disabled={pagedDocks.page >= pagedDocks.totalPages}
                   >
                     Next
                   </button>
                 </div>
 
                 <div className="reportsTableHeader reportsColsDocks">
                   <div>Dock</div>
                   <div>Occupied</div>
                   <div>Vehicle</div>
                   <div>Driver</div>
                   <div>Status</div>
                 </div>
 
                 {props.filteredDockBoard.length === 0 ? (
                   <div className="reportsEmpty">All docks are available.</div>
                 ) : (
                   pagedDocks.items.map((d) => (
                     <div key={d.dockId} className="reportsTableRow reportsColsDocks">
                       <div className="reportsStrong" data-label="Dock">{d.dockName}</div>
                       <div data-label="Occupied">
                         <span className={d.isOccupied ? 'reportsPill occ' : 'reportsPill avail'}>
                           {d.isOccupied ? 'OCCUPIED' : 'AVAILABLE'}
                         </span>
                       </div>
                       <div data-label="Vehicle">{d.vehicleNumber ?? ''}</div>
                       <div data-label="Driver">{d.driverName ?? ''}</div>
                       <div data-label="Status">{d.session?.status ?? ''}</div>
                     </div>
                   ))
                 )}
               </div>
             </DashboardCard>
           </div>
         </div>
       </div>
     </>
   );
 }


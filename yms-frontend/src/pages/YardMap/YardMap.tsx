import { useState, useCallback, useEffect, useRef } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { motion, AnimatePresence } from 'framer-motion';
import type { YardSlotDto, DockSlotDto } from '../../api/yardTasks';
import type { GateDto } from '../../api/gates';
import { getYardTasksOverview } from '../../api/yardTasks';
import { getGates } from '../../api/gates';
import './YardMap.css';

export type DockStatus = 'Available' | 'Occupied' | 'Reserved' | 'Maintenance';
export type SlotStatus = 'Available' | 'Occupied' | 'Reserved';
export type GateStatus = 'Open' | 'Closed' | 'Busy';

export interface Dock {
  id: string;
  name: string;
  status: DockStatus;
  vehicleNumber?: string;
  driverName?: string;
  assignedTime?: string;
  lastUpdated?: string;
}

export interface YardSlot {
  id: string;
  name: string;
  row: string;
  status: SlotStatus;
  vehicleNumber?: string;
  driverName?: string;
  assignedTime?: string;
  lastUpdated?: string;
}

export interface Gate {
  id: string;
  name: 'North' | 'South' | 'East' | 'West';
  status: GateStatus;
  currentVehicleNumber?: string;
  currentDriverName?: string;
  lastActivityAt?: string;
  todayEntryCount?: number;
  todayExitCount?: number;
  lastUpdated?: string;
  upcomingAppointments?: Array<{
    appointmentId: string;
    appointmentCode?: string | null;
    truckId: string;
    driverName: string;
    scheduledStartUtc: string;
    scheduledEndUtc: string;
    status: string;
  }>;
}

export interface YardMapData {
  docks: Dock[];
  slots: YardSlot[];
  gates: Gate[];
}

interface YardMapProps {
  data?: YardMapData;
  onDockClick?: (dock: Dock) => void;
  onSlotClick?: (slot: YardSlot) => void;
  onGateClick?: (gate: Gate) => void;
  compact?: boolean;
}

const statusColors: Record<DockStatus | SlotStatus | GateStatus, string> = {
  Available: '#10b981',
  Occupied: '#ef4444',
  Reserved: '#f59e0b',
  Maintenance: '#64748b',
  Open: '#10b981',
  Closed: '#ef4444',
  Busy: '#f59e0b',
};

const getStatusLabel = (status: DockStatus | SlotStatus | GateStatus): string => {
  const labels: Record<string, string> = {
    Available: 'Available',
    Occupied: 'Occupied',
    Reserved: 'Reserved',
    Open: 'Open',
    Closed: 'Closed',
    Busy: 'Busy',
  };
  return labels[status] || status;
};

// Map backend DockSlotDto to frontend Dock type
function mapDockSlotDto(dto: DockSlotDto): Dock {
  return {
    id: dto.id,
    name: dto.name,
    status: dto.status as DockStatus,
    vehicleNumber: dto.occupiedVehicleNumber || undefined,
    driverName: dto.driverName || undefined,
    assignedTime: dto.assignedAtUtc ? new Date(dto.assignedAtUtc).toLocaleString() : undefined,
    lastUpdated: dto.lastUpdated ? new Date(dto.lastUpdated).toLocaleString() : new Date().toLocaleString(),
  };
}

// Map backend YardSlotDto to frontend YardSlot type
function mapYardSlotDto(dto: YardSlotDto): YardSlot {
  const row = dto.name.charAt(0);
  return {
    id: dto.id,
    name: dto.name,
    row,
    status: dto.isOccupied ? 'Occupied' : 'Available',
    vehicleNumber: dto.occupiedVehicleNumber || undefined,
    driverName: dto.driverName || undefined,
    assignedTime: dto.assignedAtUtc ? new Date(dto.assignedAtUtc).toLocaleString() : undefined,
    lastUpdated: dto.lastUpdated ? new Date(dto.lastUpdated).toLocaleString() : new Date().toLocaleString(),
  };
}

// Map backend GateDto to frontend Gate type
function mapGateDto(dto: GateDto): Gate {
  return {
    id: dto.id,
    name: dto.name as Gate['name'],
    status: dto.status as GateStatus,
    currentVehicleNumber: dto.currentVehicleNumber || undefined,
    currentDriverName: dto.currentDriverName || undefined,
    lastActivityAt: dto.lastActivityAt ? new Date(dto.lastActivityAt).toLocaleString() : undefined,
    todayEntryCount: dto.todayEntryCount,
    todayExitCount: dto.todayExitCount,
    lastUpdated: new Date().toLocaleString(),
    upcomingAppointments: dto.upcomingAppointments.map(a => ({
      appointmentId: a.appointmentId,
      appointmentCode: a.appointmentCode,
      truckId: a.truckId,
      driverName: a.driverName,
      scheduledStartUtc: new Date(a.scheduledStartUtc).toLocaleString(),
      scheduledEndUtc: new Date(a.scheduledEndUtc).toLocaleString(),
      status: a.status,
    })),
  };
}

function DockIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="8" width="20" height="12" rx="2" />
      <path d="M6 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="12" x2="10" y2="16" />
      <line x1="14" y1="12" x2="14" y2="16" />
    </svg>
  );
}

function SlotIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
      <path d="M15 3v18" />
    </svg>
  );
}

function GateIcon({ position }: { position: 'North' | 'South' | 'East' | 'West' }) {
  const rotation = {
    North: 0,
    South: 180,
    East: -90,
    West: 90,
  }[position];

  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ transform: `rotate(${rotation}deg)` }}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

function TruckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 3h15v13H1z" />
      <path d="M16 8h4l3 3v5h-7V8z" />
      <circle cx="5.5" cy="18.5" r="2.5" />
      <circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
  );
}

export function YardMap({
  data,
  onDockClick,
  onSlotClick,
  onGateClick,
  compact = false,
}: YardMapProps) {
  const [selectedItem, setSelectedItem] = useState<Dock | YardSlot | Gate | null>(null);
  const [hoveredItem, setHoveredItem] = useState<Dock | YardSlot | Gate | null>(null);
  const [yardData, setYardData] = useState<{ docks: Dock[]; slots: YardSlot[]; gates: Gate[] } | null>(null);
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState<string | null>(null);
  const transformWrapperRef = useRef<any>(null);

  useEffect(() => {
    if (data) {
      setYardData({ docks: data.docks, slots: data.slots, gates: data.gates });
      setLoading(false);
      return;
    }

    async function fetchData() {
      try {
        setLoading(true);
        setError(null);
        const [overview, gates] = await Promise.all([
          getYardTasksOverview(),
          getGates()
        ]);
        
        const mappedDocks: Dock[] = overview.docks.map(mapDockSlotDto);
        const mappedSlots: YardSlot[] = overview.yardSlots.map(mapYardSlotDto);
        const mappedGates: Gate[] = gates.map(mapGateDto);
        
        setYardData({ docks: mappedDocks, slots: mappedSlots, gates: mappedGates });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load yard data');
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [data]);

  const docks: Dock[] = yardData?.docks || [];
  const slots: YardSlot[] = yardData?.slots || [];
  const gates: Gate[] = yardData?.gates || [];

  const handleDockClick = useCallback((dock: Dock) => {
    setSelectedItem(dock);
    onDockClick?.(dock);
  }, [onDockClick]);

  const handleSlotClick = useCallback((slot: YardSlot) => {
    setSelectedItem(slot);
    onSlotClick?.(slot);
  }, [onSlotClick]);

  const handleGateClick = useCallback((gate: Gate) => {
    setSelectedItem(gate);
    onGateClick?.(gate);
  }, [onGateClick]);

  const closePanel = useCallback(() => {
    setSelectedItem(null);
  }, []);

  const dockCount = docks.length;
  const slotCount = slots.length;
  const gateCount = gates.length;

  // SVG dimensions - larger for better visibility
  const svgWidth = 1600;
  const svgHeight = 1000;
  const yardPadding = 100;
  const yardWidth = svgWidth - yardPadding * 2;
  const yardHeight = svgHeight - yardPadding * 2;

  return (
    <div className={`yard-map-container ${compact ? 'yard-map-compact' : ''}`}>
      {!compact && (
        <div className="yard-map-header">
          <div className="yard-map-summary">
            <span className="summary-item">
              <span className="summary-icon dock-icon"><DockIcon /></span>
              {dockCount} Docks
            </span>
            <span className="summary-divider">•</span>
            <span className="summary-item">
              <span className="summary-icon slot-icon"><SlotIcon /></span>
              {slotCount} Yard Slots
            </span>
            <span className="summary-divider">•</span>
            <span className="summary-item">
              <span className="summary-icon gate-icon"><GateIcon position="North" /></span>
              {gateCount} Gates
            </span>
            <span className="summary-divider">•</span>
            <span className="summary-item live">● Real-time Updates</span>
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="yard-map-loading">
          <div className="loading-spinner" />
          <span>Loading yard data...</span>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="yard-map-error">
          <span className="error-icon">⚠️</span>
          <span>{error}</span>
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}

      <div className="yard-map-content" style={{ opacity: loading ? 0.5 : 1, minHeight: compact ? '180px' : '400px' }}>
        <TransformWrapper
          ref={transformWrapperRef}
          initialScale={compact ? 0.8 : 0.85}
          minScale={compact ? 0.4 : 0.4}
          maxScale={compact ? 2 : 3}
          centerOnInit
          wheel={{ step: 0.1 }}
          panning={{ disabled: false }}
        >
          <div className={`yard-zoom-controls ${compact ? 'yard-zoom-controls-compact' : ''}`}>
            <button
              type="button"
              className="yard-zoom-btn"
              onClick={() => transformWrapperRef.current?.zoomIn?.()}
              aria-label="Zoom in"
            >
              +
            </button>
            <button
              type="button"
              className="yard-zoom-btn"
              onClick={() => transformWrapperRef.current?.zoomOut?.()}
              aria-label="Zoom out"
            >
              -
            </button>
          </div>

          <TransformComponent wrapperClass="yard-map-wrapper" contentClass="yard-map-svg-container">
            <svg 
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              preserveAspectRatio="xMidYMid meet"
              className="yard-map-svg"
              style={{ 
                maxWidth: compact ? '100%' : '100%', 
                maxHeight: compact ? '100%' : '100%',
                width: compact ? 'auto' : '100%',
                height: compact ? 'auto' : '100%'
              }}
            >
              <defs>
                <filter id="boundaryShadow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="6" stdDeviation="12" floodOpacity="0.2" />
                </filter>
                <linearGradient id="yardBg" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="100%" stopColor="#f1f5f9" />
                </linearGradient>
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" strokeWidth="0.5"/>
                </pattern>
              </defs>
              {/* Background grid */}
              <rect x={yardPadding} y={yardPadding} width={yardWidth} height={yardHeight} fill="url(#grid)" opacity="0.5" />

              {/* Yard boundary */}
              <rect 
                x={yardPadding} 
                y={yardPadding} 
                width={yardWidth} 
                height={yardHeight} 
                rx="20" 
                fill="url(#yardBg)" 
                stroke="#94a3b8" 
                strokeWidth="3" 
                filter="url(#boundaryShadow)" 
              />

              <text x={svgWidth / 2} y={yardPadding - 20} textAnchor="middle" className="yard-label"></text>

              <g className="gates">
                {gates.map((gate) => (
                  <g
                    key={gate.id}
                    className="gate-marker"
                    onClick={() => handleGateClick(gate)}
                    onMouseEnter={() => setHoveredItem(gate)}
                    onMouseLeave={() => setHoveredItem(null)}
                  >
                    {gate.name === 'North' && (
                      <g transform={`translate(${svgWidth / 2}, ${yardPadding})`}>
                        <circle cx="0" cy="0" r="35" fill={statusColors[gate.status]} fillOpacity="0.2" stroke={statusColors[gate.status]} strokeWidth="3" />
                        <g transform="scale(1.5)"><GateIcon position="North" /></g>
                        <text y="-55" textAnchor="middle" className="gate-label">{gate.name}</text>
                      </g>
                    )}
                    {gate.name === 'South' && (
                      <g transform={`translate(${svgWidth / 2}, ${svgHeight - yardPadding})`}>
                        <circle cx="0" cy="0" r="35" fill={statusColors[gate.status]} fillOpacity="0.2" stroke={statusColors[gate.status]} strokeWidth="3" />
                        <g transform="scale(1.5)"><GateIcon position="South" /></g>
                        <text y="55" textAnchor="middle" className="gate-label">{gate.name}</text>
                      </g>
                    )}
                    {gate.name === 'East' && (
                      <g transform={`translate(${svgWidth - yardPadding}, ${svgHeight / 2})`}>
                        <circle cx="0" cy="0" r="35" fill={statusColors[gate.status]} fillOpacity="0.2" stroke={statusColors[gate.status]} strokeWidth="3" />
                        <g transform="scale(1.5)"><GateIcon position="East" /></g>
                        <text x="50" y="5" className="gate-label">{gate.name}</text>
                      </g>
                    )}
                    {gate.name === 'West' && (
                      <g transform={`translate(${yardPadding}, ${svgHeight / 2})`}>
                        <circle cx="0" cy="0" r="35" fill={statusColors[gate.status]} fillOpacity="0.2" stroke={statusColors[gate.status]} strokeWidth="3" />
                        <g transform="scale(1.5)"><GateIcon position="West" /></g>
                        <text x="-50" y="5" textAnchor="end" className="gate-label">{gate.name}</text>
                      </g>
                    )}
                  </g>
                ))}
              </g>

              {/* Docks Section */}
              <g className="docks">
                <text x={svgWidth / 2} y={yardPadding + 1000} textAnchor="middle" className="section-label"></text>
                <g transform={`translate(${yardPadding + 150}, ${yardPadding + 80})`}>
                  {docks.map((dock, index) => {
                    const dockWidth = 120;
                    const dockHeight = 80;
                    const dockGap = 20;
                    const docksPerRow = 5;
                    const row = Math.floor(index / docksPerRow);
                    const col = index % docksPerRow;
                    const x = col * (dockWidth + dockGap);
                    const y = row * (dockHeight + 30);
                    
                    return (
                      <g
                        key={dock.id}
                        className="dock-marker"
                        transform={`translate(${x}, ${y})`}
                        onClick={() => handleDockClick(dock)}
                        onMouseEnter={() => setHoveredItem(dock)}
                        onMouseLeave={() => setHoveredItem(null)}
                      >
                        <motion.rect
                          width={dockWidth}
                          height={dockHeight}
                          rx="10"
                          fill={statusColors[dock.status]}
                          fillOpacity={0.15}
                          stroke={statusColors[dock.status]}
                          strokeWidth="3"
                          whileHover={{ scale: 1.03 }}
                          transition={{ duration: 0.2 }}
                        />
                        <text x={dockWidth / 2} y={dockHeight / 2 + 5} textAnchor="middle" className="dock-name">{dock.name}</text>
                        {dock.vehicleNumber && (
                          <g transform={`translate(${dockWidth / 2 - 30}, ${dockHeight - 20})`}>
                            <TruckIcon />
                            <text x="20" y="-5" className="vehicle-label">{dock.vehicleNumber}</text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              </g>

              {/* Slots Section */}
              <g className="slots">
                <text x={svgWidth / 2} y={yardPadding + 320} textAnchor="middle" className="section-label">YARD PARKING SLOTS</text>
                {['A', 'B', 'C'].map((row, rowIndex) => (
                  <g key={row} className="slot-row" transform={`translate(${yardPadding + 130}, ${yardPadding + 350 + rowIndex * 140})`}>
                    {slots.filter(s => s.row === row).map((slot, index) => {
                      const slotWidth = 100;
                      const slotHeight = 80;
                      const slotGap = 15;
                      const x = index * (slotWidth + slotGap);
                      
                      return (
                        <g
                          key={slot.id}
                          className="slot-marker"
                          transform={`translate(${x}, 0)`}
                          onClick={() => handleSlotClick(slot)}
                          onMouseEnter={() => setHoveredItem(slot)}
                          onMouseLeave={() => setHoveredItem(null)}
                        >
                          <motion.rect
                            width={slotWidth}
                            height={slotHeight}
                            rx="8"
                            fill={statusColors[slot.status]}
                            fillOpacity={0.15}
                            stroke={statusColors[slot.status]}
                            strokeWidth="3"
                            whileHover={{ scale: 1.03 }}
                            transition={{ duration: 0.2 }}
                          />
                          <text x={slotWidth / 2} y={slotHeight / 2 + 5} textAnchor="middle" className="slot-name">{slot.name}</text>
                          {slot.vehicleNumber && (
                            <g transform={`translate(${slotWidth / 2 - 25}, ${slotHeight - 20})`}>
                              <TruckIcon />
                              <text x="18" y="-5" className="vehicle-label">{slot.vehicleNumber}</text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </g>
                ))}
              </g>
            </svg>
          </TransformComponent>
        </TransformWrapper>

        <AnimatePresence>
          {hoveredItem && !selectedItem && (
            <motion.div
              className="yard-tooltip"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
            >
              {/* Docks and Slots - show with status */}
              {'name' in hoveredItem && 'status' in hoveredItem && !('currentVehicleNumber' in hoveredItem) && (
                <>
                  <strong>{hoveredItem.name}</strong>
                  <span>Status: {getStatusLabel(hoveredItem.status)}</span>
                  {'vehicleNumber' in hoveredItem && hoveredItem.vehicleNumber && (
                    <span>Vehicle: {hoveredItem.vehicleNumber}</span>
                  )}
                  {'driverName' in hoveredItem && hoveredItem.driverName && (
                    <span>Driver: {hoveredItem.driverName}</span>
                  )}
                </>
              )}
              {/* Gates - show without status */}
              {'currentVehicleNumber' in hoveredItem && (
                <>
                  <strong>{hoveredItem.name}</strong>
                  {'currentVehicleNumber' in hoveredItem && hoveredItem.currentVehicleNumber && (
                    <span>Vehicle: {hoveredItem.currentVehicleNumber}</span>
                  )}
                  {'currentDriverName' in hoveredItem && hoveredItem.currentDriverName && (
                    <span>Driver: {hoveredItem.currentDriverName}</span>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!compact && (
        <>
          <div className="yard-map-legend">
            <div className="legend-item">
              <span className="legend-color" style={{ backgroundColor: '#10b981' }} />
              <span>Available</span>
            </div>
            <div className="legend-item">
              <span className="legend-color" style={{ backgroundColor: '#ef4444' }} />
              <span>Occupied</span>
            </div>
            <div className="legend-item">
              <span className="legend-color" style={{ backgroundColor: '#f59e0b' }} />
              <span>Reserved</span>
            </div>
            
            <div className="legend-divider" />
            <div className="legend-item">
              <DockIcon />
              <span>Dock</span>
            </div>
            <div className="legend-item">
              <SlotIcon />
              <span>Slot</span>
            </div>
            <div className="legend-item">
              <GateIcon position="North" />
              <span>Gate</span>
            </div>
          </div>

          <AnimatePresence>
            {selectedItem && (
              <motion.div
                className="yard-detail-panel"
                initial={{ x: 400, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 400, opacity: 0 }}
                transition={{ type: 'spring', damping: 25 }}
              >
                <div className="panel-header">
                  <h3>{selectedItem.name}</h3>
                  <button className="close-btn" onClick={closePanel}>×</button>
                </div>
                <div className="panel-content">
                  <div className="detail-row">
                    <span className="detail-label">Type</span>
                    <span className="detail-value">
                      {'row' in selectedItem ? 'Yard Slot' : 'vehicleNumber' in selectedItem ? 'Dock' : 'Gate'}
                    </span>
                  </div>
                  {/* Only show Status for Docks and Slots, not Gates */}
                  {(!('currentVehicleNumber' in selectedItem) && !('currentDriverName' in selectedItem)) && (
                    <div className="detail-row">
                      <span className="detail-label">Status</span>
                      <span
                        className="detail-value status-badge"
                        style={{ backgroundColor: statusColors[selectedItem.status], color: '#fff' }}
                      >
                        {getStatusLabel(selectedItem.status)}
                      </span>
                    </div>
                  )}
                  {'vehicleNumber' in selectedItem && selectedItem.vehicleNumber && (
                    <div className="detail-row">
                      <span className="detail-label">Vehicle Number</span>
                      <span className="detail-value">{selectedItem.vehicleNumber}</span>
                    </div>
                  )}
                  {'driverName' in selectedItem && selectedItem.driverName && (
                    <div className="detail-row">
                      <span className="detail-label">Driver</span>
                      <span className="detail-value">{selectedItem.driverName}</span>
                    </div>
                  )}
            
                  {'assignedTime' in selectedItem && selectedItem.assignedTime && (
                    <div className="detail-row">
                      <span className="detail-label">Assigned At</span>
                      <span className="detail-value">{selectedItem.assignedTime}</span>
                    </div>
                  )}
                  {'lastActivityAt' in selectedItem && selectedItem.lastActivityAt && (
                    <div className="detail-row">
                      <span className="detail-label">Last Activity</span>
                      <span className="detail-value">{selectedItem.lastActivityAt}</span>
                    </div>
                  )}
                  {'todayEntryCount' in selectedItem && (
                    <div className="detail-row">
                      <span className="detail-label">Today's Entries</span>
                      <span className="detail-value">{selectedItem.todayEntryCount}</span>
                    </div>
                  )}
                  {'todayExitCount' in selectedItem && (
                    <div className="detail-row">
                      <span className="detail-label">Today's Exits</span>
                      <span className="detail-value">{selectedItem.todayExitCount}</span>
                    </div>
                  )}
                  {'upcomingAppointments' in selectedItem && selectedItem.upcomingAppointments && selectedItem.upcomingAppointments.length > 0 && (
                    <div className="detail-section">
                      <div className="detail-section-title">Upcoming Appointments ({selectedItem.upcomingAppointments.length})</div>
                      {selectedItem.upcomingAppointments.map((appt) => (
                          <div key={appt.appointmentId} className="appointment-card">
                            <div className="appointment-header">
                              <span className="appointment-code">{appt.appointmentCode || appt.appointmentId.substring(0, 8)}</span>
                              <span className="appointment-status" data-status={appt.status}>{appt.status}</span>
                            </div>
                            <div className="appointment-info">
                              <span>Truck: {appt.truckId}</span>
                              <span>Driver: {appt.driverName}</span>
                              <span>Scheduled: {appt.scheduledStartUtc}</span>
                            </div>
                          </div>
                        ))
                      }
                    </div>
                  )}
                  {'lastUpdated' in selectedItem && selectedItem.lastUpdated && (
                    <div className="detail-row">
                      <span className="detail-label">Last Updated</span>
                      <span className="detail-value">{selectedItem.lastUpdated}</span>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}


export function YardMapPage() {
  return <YardMap />;
}

export default YardMap;
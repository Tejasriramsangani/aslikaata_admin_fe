/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  AlertCircle,
  Clock,
  List,
  MapPin,
  Navigation,
  User,
  X,
} from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import { loadGoogleMaps, GoogleMap, GoogleMarker, GoogleInfoWindow } from '../../lib/google-maps';
import { hasPin, directionsUrl } from '../../lib/maps';

export interface MapPickupOrder {
  id: string;
  pickupCode: string;
  status: string;
  customerName: string;
  phone: string;
  address: string;
  pincode: string;
  scheduledDate: string;
  preferredSlot: string;
  timeSlotId: string;
  weightLabel: string;
  categories: string[];
  assignment?: {
    employeeProfileId?: string;
    employeeName?: string;
    employeeCode?: string;
    vehicleType?: string;
    vehicleNumber?: string;
  } | null;
  latitude?: number;
  longitude?: number;
  isOverdue?: boolean;
}

interface DispatchMapViewProps {
  orders: MapPickupOrder[];
  selectedOrderId: string | null;
  onSelectOrder: (order: MapPickupOrder) => void;
  onSwitchToList: () => void;
  selectedDate: string;
  onViewTimeline?: (orderId: string) => void;
}

// Vijayawada Geographic Center Coordinates
const VIJAYAWADA_CENTER = { lat: 16.5062, lng: 80.648 };

export const DispatchMapView: React.FC<DispatchMapViewProps> = ({
  orders,
  selectedOrderId,
  onSelectOrder,
  onSwitchToList,
  selectedDate,
  onViewTimeline,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [googleMap, setGoogleMap] = useState<GoogleMap | null>(null);
  const [mapServiceStatus, setMapServiceStatus] = useState<'LOADING' | 'READY' | 'FALLBACK'>('LOADING');
  const [mapError, setMapError] = useState('');
  const [dismissedPinId, setDismissedPinId] = useState<string | null>(null);
  const [clickedPinOrder, setClickedPinOrder] = useState<MapPickupOrder | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  const activePinOrder = useMemo(() => {
    const current = clickedPinOrder || (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null);
    if (current && current.id === dismissedPinId) return null;
    return current;
  }, [clickedPinOrder, selectedOrderId, orders, dismissedPinId]);

  const markersRef = useRef<Map<string, GoogleMarker>>(new Map());
  const infoWindowRef = useRef<GoogleInfoWindow | null>(null);

  // Filter orders with valid GPS coordinates
  const geoOrders = useMemo(() => {
    return orders.filter((o) => hasPin(o.latitude, o.longitude));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (filterStatus === 'ALL') return orders;
    if (filterStatus === 'UNASSIGNED') {
      return orders.filter(
        (o) => ['REQUESTED', 'SCHEDULED'].includes(o.status) && !o.assignment?.employeeProfileId,
      );
    }
    if (filterStatus === 'ASSIGNED') {
      return orders.filter((o) => o.status === 'ASSIGNED');
    }
    if (filterStatus === 'IN_PROGRESS') {
      return orders.filter((o) =>
        ['ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS', 'MEASURED', 'SUMMARY_READY'].includes(
          o.status,
        ),
      );
    }
    if (filterStatus === 'COMPLETED') {
      return orders.filter((o) => o.status === 'COMPLETED');
    }
    return orders;
  }, [orders, filterStatus]);

  // Try initializing Google Maps JS
  useEffect(() => {
    let active = true;
    loadGoogleMaps()
      .then((maps) => {
        if (!active || !mapContainerRef.current) return;
        try {
          const mapInstance = new maps.Map(mapContainerRef.current, {
            center: VIJAYAWADA_CENTER,
            zoom: 13,
            disableDefaultUI: false,
          });
          infoWindowRef.current = new maps.InfoWindow();
          setGoogleMap(mapInstance);
          setMapServiceStatus('READY');
        } catch (err: any) {
          setMapError(err?.message || 'Failed to initialize Google Maps.');
          setMapServiceStatus('FALLBACK');
        }
      })
      .catch((err) => {
        if (!active) return;
        setMapError(err?.message || 'Google Maps browser key unavailable. Using visual geographic canvas.');
        setMapServiceStatus('FALLBACK');
      });

    return () => {
      active = false;
    };
  }, []);

  // Update Google Maps markers when orders or filters change
  useEffect(() => {
    if (mapServiceStatus !== 'READY' || !googleMap || !window.google?.maps) return;

    // Clear existing markers
    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current.clear();

    const maps = window.google.maps;

    filteredOrders.forEach((order) => {
      if (!hasPin(order.latitude, order.longitude)) return;

      const marker = new maps.Marker({
        map: googleMap,
        position: { lat: order.latitude!, lng: order.longitude! },
        title: `${order.pickupCode} - ${order.customerName}`,
      });

      marker.addListener('click', () => {
        setDismissedPinId(null);
        setClickedPinOrder(order);
        onSelectOrder(order);
      });

      markersRef.current.set(order.id, marker);
    });
  }, [mapServiceStatus, googleMap, filteredOrders, onSelectOrder]);

  // Color helper for pins
  const getPinColor = (status: string, isOverdue?: boolean) => {
    if (isOverdue) return '#e11d48'; // Rose red for overdue
    if (status === 'COMPLETED') return '#059669'; // Emerald green
    if (status === 'ASSIGNED') return '#2563eb'; // Blue
    if (['ON_THE_WAY', 'ARRIVED', 'VERIFIED', 'IN_PROGRESS'].includes(status)) return '#7c3aed'; // Purple/Indigo
    return '#d97706'; // Amber for unassigned
  };

  return (
    <div className="space-y-3">
      {/* Map Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Geographic Dispatch Map · Vijayawada</h2>
            <p className="text-[11px] text-slate-500">
              Plotting {geoOrders.length} verified pickup coordinates on {selectedDate}
              {mapServiceStatus === 'FALLBACK' && mapError && (
                <span className="text-amber-700 ml-1">· ({mapError})</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter Buttons */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-bold">
            <button
              type="button"
              onClick={() => setFilterStatus('ALL')}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                filterStatus === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('UNASSIGNED')}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                filterStatus === 'UNASSIGNED' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unassigned
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('ASSIGNED')}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                filterStatus === 'ASSIGNED' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Assigned
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('IN_PROGRESS')}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                filterStatus === 'IN_PROGRESS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              In Progress
            </button>
          </div>

          <Button
            type="button"
            onClick={onSwitchToList}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs"
          >
            <List className="w-3.5 h-3.5 text-emerald-700" />
            <span>Switch to List View</span>
          </Button>
        </div>
      </div>

      {/* Map Canvas Area */}
      <div className="relative rounded-xl border border-slate-200 bg-slate-950 overflow-hidden shadow-xs min-h-[520px] flex flex-col">
        {mapServiceStatus === 'READY' ? (
          // Live Google Maps Container
          <div ref={mapContainerRef} className="w-full h-[540px]" />
        ) : (
          // Visual Interactive Geographic Fallback Canvas
          <div className="relative w-full h-[540px] bg-[#0c1524] text-white overflow-hidden flex flex-col select-none">
            {/* SVG Background Grid & Landmarks */}
            <svg
              className="absolute inset-0 w-full h-full object-cover opacity-80"
              viewBox="0 0 800 540"
              preserveAspectRatio="xMidYMid slice"
            >
              <defs>
                <pattern id="geoGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#16253b" strokeWidth="0.8" />
                </pattern>
                {/* River Krishna Simulation */}
                <linearGradient id="riverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#0369a1" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0.2" />
                </linearGradient>
              </defs>

              <rect width="100%" height="100%" fill="#0a1220" />
              <rect width="100%" height="100%" fill="url(#geoGrid)" />

              {/* Krishna River Path */}
              <path
                d="M 0 460 Q 250 420, 420 380 T 800 350 L 800 420 Q 420 440, 0 520 Z"
                fill="url(#riverGrad)"
              />
              <text x="360" y="415" fill="#38bdf8" fontSize="10" opacity="0.6" fontWeight="bold">
                Krishna River Basin
              </text>

              {/* Vijayawada Core Hubs */}
              <circle cx="400" cy="270" r="4" fill="#10b981" opacity="0.5" />
              <text x="410" y="274" fill="#94a3b8" fontSize="10">
                Benz Circle (16.5062° N, 80.6480° E)
              </text>

              <circle cx="310" cy="220" r="4" fill="#10b981" opacity="0.5" />
              <text x="320" y="224" fill="#94a3b8" fontSize="10">
                Governorpet / MG Road
              </text>

              <circle cx="210" cy="180" r="4" fill="#10b981" opacity="0.5" />
              <text x="220" y="184" fill="#94a3b8" fontSize="10">
                One Town / Prakasham Barrage
              </text>

              <circle cx="560" cy="190" r="4" fill="#10b981" opacity="0.5" />
              <text x="570" y="194" fill="#94a3b8" fontSize="10">
                Ramavarappadu Ring
              </text>
            </svg>

            {/* Notice strip for Visual Fallback */}
            <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between bg-slate-900/90 backdrop-blur-sm border border-slate-700/60 rounded-lg px-3 py-1.5 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  Visual Geographic Canvas (Live GPS Coordinates active). Google Maps JS key optional.
                </span>
              </span>
              <span className="text-[10px] font-mono text-emerald-400">
                {geoOrders.length} Coordinates Plotted
              </span>
            </div>

            {/* Plotted Interactive Pins on the Visual Canvas */}
            <div className="absolute inset-0 pt-10 pb-8 px-8 flex items-center justify-center">
              <div className="relative w-full h-full max-w-4xl max-h-[460px]">
                {filteredOrders.map((order, idx) => {
                  const hasGps = hasPin(order.latitude, order.longitude);

                  // Calculate relative offset around Vijayawada center (lat: 16.5062, lng: 80.648)
                  // Normalizes coordinates to percentage within SVG bounds
                  const latOffset = hasGps ? (order.latitude! - 16.5062) * 2000 : ((idx % 5) - 2) * 45;
                  const lngOffset = hasGps ? (order.longitude! - 80.648) * 2000 : (((idx * 3) % 7) - 3) * 60;

                  const leftPercent = Math.max(8, Math.min(92, 50 + lngOffset));
                  const topPercent = Math.max(12, Math.min(88, 50 - latOffset));

                  const isSelected = selectedOrderId === order.id || activePinOrder?.id === order.id;
                  const pinColor = getPinColor(order.status, order.isOverdue);

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => {
                        setDismissedPinId(null);
                        setClickedPinOrder(order);
                        onSelectOrder(order);
                      }}
                      style={{ left: `${leftPercent}%`, top: `${topPercent}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-full cursor-pointer transition-transform group focus:outline-none ${
                        isSelected ? 'scale-125 z-20' : 'hover:scale-110 z-10'
                      }`}
                      title={`${order.pickupCode} · ${order.customerName}`}
                    >
                      {/* Pin Icon with Glow */}
                      <div className="relative flex flex-col items-center">
                        <div
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white shadow-lg flex items-center gap-1 border ${
                            isSelected ? 'ring-2 ring-white' : ''
                          }`}
                          style={{ backgroundColor: pinColor, borderColor: 'rgba(255,255,255,0.4)' }}
                        >
                          <span>{order.pickupCode}</span>
                        </div>
                        <div
                          className="w-2.5 h-2.5 rotate-45 -mt-1 shadow-md"
                          style={{ backgroundColor: pinColor }}
                        />
                        <div className="w-1.5 h-1.5 rounded-full bg-white/60 -mt-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Selected Pickup Detail Info Window (Bottom Overlay Card) */}
        {activePinOrder && (
          <div className="absolute bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-20 w-auto sm:w-96 rounded-xl bg-white text-slate-900 border border-slate-200 shadow-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-emerald-800">
                    {activePinOrder.pickupCode}
                  </span>
                  {activePinOrder.isOverdue && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 uppercase">
                      Overdue
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">
                  {activePinOrder.customerName}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge status={activePinOrder.status} className="text-[10px] font-bold uppercase" />
                <button
                  type="button"
                  onClick={() => {
                    setDismissedPinId(activePinOrder?.id || null);
                    setClickedPinOrder(null);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <Clock className="w-3.5 h-3.5 text-emerald-700" />
                <span>{activePinOrder.scheduledDate}</span>
                <span>·</span>
                <span>{activePinOrder.preferredSlot}</span>
              </div>

              <div className="flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="line-clamp-2">
                  {activePinOrder.address} · PIN {activePinOrder.pincode}
                </span>
              </div>

              {activePinOrder.assignment?.employeeName ? (
                <div className="flex items-center gap-1.5 bg-emerald-50 text-emerald-900 px-2 py-1 rounded-md font-semibold text-[11px]">
                  <User className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    Assigned: {activePinOrder.assignment.employeeName} ({activePinOrder.assignment.employeeCode || '—'})
                  </span>
                  {activePinOrder.assignment.vehicleNumber && (
                    <span className="font-mono text-[10px] text-slate-600 ml-auto bg-white px-1 py-0.5 rounded border border-slate-200">
                      {activePinOrder.assignment.vehicleNumber}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-amber-800 font-semibold bg-amber-50 px-2 py-1 rounded-md text-[11px]">
                  Awaiting employee assignment
                </div>
              )}
            </div>

            {/* Quick Actions Strip */}
            <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
              <a
                href={directionsUrl({
                  latitude: activePinOrder.latitude,
                  longitude: activePinOrder.longitude,
                  address: activePinOrder.address,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 cursor-pointer shadow-xs"
              >
                <Navigation className="w-3.5 h-3.5 text-amber-400" />
                <span>Directions ↗</span>
              </a>

              {onViewTimeline && (
                <button
                  type="button"
                  onClick={() => onViewTimeline(activePinOrder.id)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer shadow-xs"
                >
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Timeline ↗</span>
                </button>
              )}

              <Button
                type="button"
                onClick={() => {
                  onSelectOrder(activePinOrder);
                  onSwitchToList();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-brand text-white font-bold text-xs hover:bg-[var(--brand-hover)] cursor-pointer shadow-xs"
              >
                <span>Select</span>
              </Button>
            </div>
          </div>
        )}

        {/* Map Legend Overlay */}
        <div className="absolute top-12 right-4 z-10 rounded-lg bg-slate-900/90 backdrop-blur-sm border border-slate-700/60 p-2.5 text-[11px] text-slate-300 space-y-1.5 shadow-md hidden sm:block">
          <div className="font-bold text-white uppercase tracking-wider text-[10px]">Status Legend</div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
            <span>Unassigned</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
            <span>Assigned</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-600 shrink-0" />
            <span>In Progress</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" />
            <span>Completed</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0" />
            <span>Overdue</span>
          </div>
        </div>
      </div>
    </div>
  );
};

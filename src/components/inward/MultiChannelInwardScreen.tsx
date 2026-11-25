"use client";

import { Button, DialogSurface } from '../ui';
import { useAdminNav } from '../../context/AdminNavContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { adminApiClient } from '../../lib/api-client';
import { useUrlTab } from '../../lib/use-url-tab';
import { YardInventoryManagementScreen } from './YardInventoryManagementScreen';
import { YardSupplierManagementScreen } from './YardSupplierManagementScreen';
import {
  PackagePlus,
  Scale,
  Receipt,
  Truck,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Printer,
  QrCode,
  DollarSign,
  User,
  Layers,
  X,
  Sparkles,
  Building2,
  Check,
  Percent,
  Trash2,
} from 'lucide-react';

export type InwardChannel = 'DOORSTEP_PICKUP' | 'YARD_WALK_IN' | 'B2B_COMMERCIAL';
export type PaymentMethod = 'CASH' | 'UPI_INSTANT' | 'NEFT_RTGS';
export type InwardStatus = 'RECEIVED_VERIFIED' | 'PENDING_WEIGHBRIDGE_TARE' | 'SHORTAGE_FLAGGED';
type SellerType = InwardVoucherRecord['sellerType'];
type PosSellerType = Extract<SellerType, 'HOUSEHOLD' | 'LOCAL_KABADIS' | 'TRADESMAN'>;
type ApiReference = string | { _id?: string; id?: string; name?: string } | null | undefined;
interface ApiInwardItem {
  productId?: ApiReference;
  id?: string;
  categoryName?: string;
  productName?: string;
  name?: string;
  ratePerKgRupees?: number | string;
  ratePerKg?: number | string;
  grossWeightKg?: number | string;
  grossWeightGrams?: number;
  deductionKg?: number | string;
  deductionGrams?: number;
  deductionReason?: string;
  netWeightKg?: number | string;
  netWeightGrams?: number;
  lineTotalRupees?: number | string;
  lineTotal?: number;
}
interface ApiInwardVoucher {
  _id?: string;
  id?: string;
  voucherNumber?: string;
  pickupCode?: string;
  channel?: InwardChannel;
  timestamp?: string;
  createdAt?: string | number | Date;
  divisionId?: ApiReference;
  divisionName?: string;
  sellerName?: string;
  sellerPhone?: string;
  sellerType?: SellerType;
  vehicleReg?: string;
  assignedCollectorName?: string;
  truckGrossWeightKg?: number;
  truckTareWeightKg?: number;
  gstin?: string;
  eWayBillNumber?: string;
  items?: ApiInwardItem[];
  totalGrossKg?: number;
  totalDeductionKg?: number;
  totalNetKg?: number;
  grandTotalRupees?: number;
  totalAmountPaise?: number;
  paidAmountPaise?: number;
  pendingPaymentPaise?: number;
  outstandingPayablePaise?: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: InwardVoucherRecord['paymentStatus'];
  operatorName?: string;
  status?: string;
  reconciliationNotes?: string;
  mobile?: string;
  orderMeta?: { customerName?: string; customerPhone?: string };
  addressSnapshot?: { name?: string };
  assignment?: { employeeName?: string; driverName?: string; vehicleNumber?: string };
  estimatedWeightSnapshot?: { maxGrams?: number; minGrams?: number };
  totals?: { grossWeightGrams?: number; wastageGrams?: number; netWeightGrams?: number; totalAmount?: number };
  settlementPreference?: PaymentMethod;
}
interface ApiReconciliation {
  _id?: string;
  id?: string;
  date?: string;
  vehicleReg?: string;
  collectorCode?: string;
  collectorName?: string;
  routeDivision?: string;
  expectedFieldPickupsCount?: number;
  reportedFieldTotalKg?: number;
  physicalYardScaleKg?: number;
  weightVarianceKg?: number;
  variancePercentage?: number;
  status: YardReconciliationRecord['status'];
  verifiedAt?: string;
  supervisorName?: string;
  auditNotes?: string;
}
interface ApiCatalogProduct extends CatalogProductPricing {
  _id?: string;
  id?: string;
  name?: string;
  emoji?: string;
  activeRate?: CatalogProductPricing['activeRate'] & { ratePerKgRupees?: number; ratePerKg?: number };
}
interface ApiCatalogCategory { name?: string; products?: ApiCatalogProduct[] }

const referenceId = (reference: ApiReference) => typeof reference === 'string' ? reference : reference?._id || reference?.id;
const referenceName = (reference: ApiReference) => typeof reference === 'object' && reference ? reference.name : undefined;
const isPosSellerType = (value: string): value is PosSellerType => ['HOUSEHOLD', 'LOCAL_KABADIS', 'TRADESMAN'].includes(value);
const inwardStatus = (value?: string): InwardStatus => value === 'RECEIVED_VERIFIED' || value === 'SHORTAGE_FLAGGED' || value === 'PENDING_WEIGHBRIDGE_TARE'
  ? value
  : 'PENDING_WEIGHBRIDGE_TARE';

type CatalogProductPricing = {
  pricingModel?: string | null;
  activeRate?: { pricingModel?: string | null } | null;
};

const isKgPricedProduct = (product: CatalogProductPricing) =>
  (product.pricingModel || product.activeRate?.pricingModel || 'FIXED_PER_KG') === 'FIXED_PER_KG';

const parsePosSuppliers = (value: unknown): { id: string; name: string; phone?: string; supplierType: string }[] => {
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items)) return [];
  return value.items.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const supplier = entry as Record<string, unknown>;
    if (typeof supplier._id !== 'string' || typeof supplier.name !== 'string' || typeof supplier.supplierType !== 'string') return [];
    return [{ id: supplier._id, name: supplier.name, phone: typeof supplier.phone === 'string' ? supplier.phone : undefined, supplierType: supplier.supplierType }];
  });
};

export interface InwardItemRow {
  productId: string;
  categoryName: string;
  productName: string;
  ratePerKgRupees: number;
  grossWeightKg: number;
  deductionKg: number;
  deductionReason: string;
  netWeightKg: number;
  lineTotalRupees: number;
  negotiatedRatePaise?: number;
  rateOverrideReason?: string;
}

const normalizeInwardItems = (items: ApiInwardItem[] = []): InwardItemRow[] => items.map((item) => ({
  productId: referenceId(item.productId) || item.id || '',
  categoryName: item.categoryName || '—',
  productName: item.productName || item.name || '—',
  ratePerKgRupees: Number(item.ratePerKgRupees ?? (item.ratePerKg != null ? Number(item.ratePerKg) / 100 : 0)),
  grossWeightKg: Number(item.grossWeightKg ?? (item.grossWeightGrams != null ? item.grossWeightGrams / 1000 : 0)),
  deductionKg: Number(item.deductionKg ?? (item.deductionGrams != null ? item.deductionGrams / 1000 : 0)),
  deductionReason: item.deductionReason || 'None',
  netWeightKg: Number(item.netWeightKg ?? (item.netWeightGrams != null ? item.netWeightGrams / 1000 : 0)),
  lineTotalRupees: Number(item.lineTotalRupees ?? (item.lineTotal != null ? item.lineTotal / 100 : 0)),
}));

export interface InwardVoucherRecord {
  id: string;
  voucherNumber: string; // e.g. YRD-20261012-084, AKP-20261012-019, B2B-20261012-005
  purchaseRequestId?: string;
  initialPaymentAmountPaise?: number;
  initialPaymentReference?: string;
  supplierId?: string;
  channel: InwardChannel;
  timestamp: string;
  divisionId: string;
  divisionName: string;
  sellerName: string;
  sellerPhone: string;
  sellerType: 'HOUSEHOLD' | 'LOCAL_KABADIS' | 'TRADESMAN' | 'CORPORATE_B2B' | 'FIELD_PICKER';
  // Logistics
  vehicleReg?: string;
  assignedCollectorName?: string;
  truckGrossWeightKg?: number;
  truckTareWeightKg?: number;
  gstin?: string;
  eWayBillNumber?: string;
  // Items
  items: InwardItemRow[];
  totalGrossKg: number;
  totalDeductionKg: number;
  totalNetKg: number;
  grandTotalRupees: number;
  paidAmountPaise?: number;
  pendingPaymentPaise?: number;
  outstandingPayablePaise?: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' | 'PENDING_RECONCILIATION';
  operatorName: string;
  status: InwardStatus;
  reconciliationNotes?: string;
}

export interface YardReconciliationRecord {
  id: string;
  date: string;
  vehicleReg: string;
  collectorCode: string;
  collectorName: string;
  routeDivision: string;
  expectedFieldPickupsCount: number;
  reportedFieldTotalKg: number; // Sum of customer app scale readings
  physicalYardScaleKg: number; // Dumped on yard floor industrial platform scale
  weightVarianceKg: number; // Physical - Reported
  variancePercentage: number;
  status: 'PERFECT_MATCH' | 'ACCEPTABLE_TOLERANCE' | 'WEIGHT_SHORTAGE_FLAGGED';
  verifiedAt: string;
  supervisorName: string;
  auditNotes?: string;
}

// First entry is the default tab (kept out of the URL).
const INWARD_TABS = {
  LEDGER: 'ledger',
  WALK_IN_POS: 'yard-counter-pos',
  B2B_WEIGHBRIDGE: 'b2b-weighbridge',
  RECONCILER: 'route-reconciler',
  YARD_MANAGEMENT: 'yard-management',
  SUPPLIERS: 'suppliers',
} as const;

export const DEDUCTION_REASONS = [
  'Moisture / Water Dampness',
  'Dust & Sand Contamination',
  'Cardboard Core / Bind Wire',
  'Heavy Rust & Non-Metallic Attachments',
  'Plastic Caps / Labels Contamination',
];

export const MultiChannelInwardScreen: React.FC = () => {
  const { selectedDivisionId } = useAdminNav();
  const { admin } = useAdminAuth();
  const purchaseRequestIdRef = useRef<string | null>(null);
  // Active tab lives in the URL (?tab=walk-in-pos) so reload / Back keep the screen.
  const [activeTab, setActiveTab] = useUrlTab(INWARD_TABS);
  const [vouchers, setVouchers] = useState<InwardVoucherRecord[]>([]);
  const [reconciliations, setReconciliations] = useState<YardReconciliationRecord[]>([]);
  const [posProducts, setPosProducts] = useState<{ id: string; cat: string; name: string; rate: number; icon: string }[]>([]);
  const [posSuppliers, setPosSuppliers] = useState<{ id: string; name: string; phone?: string; supplierType: string }[]>([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedScrapId, setSelectedScrapId] = useState('');
  const [b2bSelectedProduct, setB2bSelectedProduct] = useState('');
  const [loadError, setLoadError] = useState('');

  // Filters
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Dynamic live vouchers and reconciliations integration from backend
  useEffect(() => {
    const fetchLiveInwardData = async () => {
      setLoadError('');
      try {
        const [vouchRes, recRes, pickRes, catalogRes] = await Promise.all([
          adminApiClient.get('/admin/operations/inward-vouchers'),
          adminApiClient.get('/admin/operations/yard-reconciliations'),
          adminApiClient.get('/admin/operations/inward-pickups'),
          adminApiClient.get('/catalog'),
        ]);
        if (!vouchRes.success || !recRes.success || !pickRes.success || !catalogRes.success) {
          setLoadError('Some inward data could not be loaded. Please retry.');
        }

        let combinedVouchers: InwardVoucherRecord[] = [];

        if (vouchRes.success && Array.isArray(vouchRes.data)) {
          combinedVouchers = vouchRes.data.map((v: ApiInwardVoucher) => ({
            id: v._id || v.id || '',
            voucherNumber: v.voucherNumber || '',
            channel: v.channel || 'YARD_WALK_IN',
            timestamp: v.timestamp || new Date(v.createdAt || Date.now()).toLocaleTimeString(),
            divisionId: referenceId(v.divisionId) || '—',
            divisionName: v.divisionName || '—',
            sellerName: v.sellerName || '—',
            sellerPhone: v.sellerPhone || '',
            sellerType: v.sellerType || 'LOCAL_KABADIS',
            vehicleReg: v.vehicleReg,
            assignedCollectorName: v.assignedCollectorName,
            truckGrossWeightKg: v.truckGrossWeightKg,
            truckTareWeightKg: v.truckTareWeightKg,
            gstin: v.gstin,
            eWayBillNumber: v.eWayBillNumber,
            items: normalizeInwardItems(v.items),
            totalGrossKg: Number(v.totalGrossKg || 0),
            totalDeductionKg: Number(v.totalDeductionKg || 0),
            totalNetKg: Number(v.totalNetKg || 0),
            grandTotalRupees: Number(v.grandTotalRupees || 0),
            paidAmountPaise: Number(v.paidAmountPaise || 0),
            pendingPaymentPaise: Number(v.pendingPaymentPaise || 0),
            outstandingPayablePaise: Number(v.outstandingPayablePaise || 0),
            paymentMethod: v.paymentMethod || 'CASH',
            paymentStatus: v.paymentStatus || 'PAID',
            operatorName: v.operatorName || '—',
            status: inwardStatus(v.status),
            reconciliationNotes: v.reconciliationNotes,
          }));
        }

        if (pickRes.success && Array.isArray(pickRes.data)) {
          const liveDoorstep: InwardVoucherRecord[] = pickRes.data.map((p: ApiInwardVoucher, idx: number) => {
            const estMaxKg = p.estimatedWeightSnapshot?.maxGrams != null
              ? p.estimatedWeightSnapshot.maxGrams / 1000 : 0;
            const estMinKg = p.estimatedWeightSnapshot?.minGrams != null
              ? p.estimatedWeightSnapshot.minGrams / 1000 : 0;
            const operator =
              p.assignment?.employeeName ||
              p.assignment?.driverName ||
              p.assignment?.vehicleNumber ||
              '—';
            return {
              id: p._id || p.id || `live_pick_${idx}`,
              voucherNumber: p.pickupCode || p._id || p.id || '—',
              channel: 'DOORSTEP_PICKUP' as const,
              timestamp: new Date(p.createdAt || Date.now()).toLocaleTimeString(),
              divisionId: referenceId(p.divisionId) || '—',
              divisionName: referenceName(p.divisionId) || p.divisionName || '—',
              sellerName: p.addressSnapshot?.name || p.orderMeta?.customerName || '—',
              sellerPhone: p.mobile || p.orderMeta?.customerPhone || '—',
              sellerType: 'HOUSEHOLD' as const,
              vehicleReg: p.assignment?.vehicleNumber || undefined,
              assignedCollectorName: operator !== '—' ? operator : undefined,
              items: normalizeInwardItems(p.items),
              totalGrossKg: Number(p.totals?.grossWeightGrams != null
                ? p.totals.grossWeightGrams / 1000
                : estMaxKg),
              totalDeductionKg: Number(p.totals?.wastageGrams != null
                ? p.totals.wastageGrams / 1000 : 0),
              totalNetKg: Number(p.totals?.netWeightGrams != null
                ? p.totals.netWeightGrams / 1000
                : estMinKg || estMaxKg),
              grandTotalRupees: Number(p.totals?.totalAmount != null
                ? p.totals.totalAmount / 100
                : p.totalAmountPaise != null ? p.totalAmountPaise / 100 : 0),
              paymentMethod: (p.settlementPreference || p.paymentMethod || 'CASH') as PaymentMethod,
              paymentStatus: p.status === 'COMPLETED' ? 'PAID' : 'PENDING_RECONCILIATION',
              operatorName: operator,
              status: p.status === 'COMPLETED' ? 'RECEIVED_VERIFIED' : 'PENDING_WEIGHBRIDGE_TARE',
            };
          });
          combinedVouchers = [...liveDoorstep, ...combinedVouchers];
        }

        setVouchers(combinedVouchers);

        if (recRes.success && Array.isArray(recRes.data)) {
          setReconciliations(
            recRes.data.map((r: ApiReconciliation) => ({
              id: r._id || r.id || '',
              date: r.date || '',
              vehicleReg: r.vehicleReg || '',
              collectorCode: r.collectorCode || 'AKP-EMP',
              collectorName: r.collectorName || '',
              routeDivision: r.routeDivision || 'Vijayawada Central',
              expectedFieldPickupsCount: r.expectedFieldPickupsCount || 0,
              reportedFieldTotalKg: r.reportedFieldTotalKg || 0,
              physicalYardScaleKg: r.physicalYardScaleKg || 0,
              weightVarianceKg: r.weightVarianceKg || 0,
              variancePercentage: r.variancePercentage || 0,
              status: r.status,
              verifiedAt: r.verifiedAt || 'Today',
              supervisorName: r.supervisorName || 'Yard Supervisor',
              auditNotes: r.auditNotes,
            })),
          );
        }
        if (catalogRes.success && Array.isArray(catalogRes.data)) {
          const products = catalogRes.data.flatMap((category: ApiCatalogCategory) =>
            (category.products || []).filter(isKgPricedProduct).map((product: ApiCatalogProduct) => ({
              id: product._id || product.id || '',
              cat: category.name || '—',
              name: product.name || '—',
              rate: Number(product.activeRate?.ratePerKgRupees ??
                (product.activeRate?.ratePerKg != null ? product.activeRate.ratePerKg / 100 : 0)),
              icon: product.emoji || '📦',
            })),
          );
          setPosProducts(products);
          setSelectedScrapId(products[0]?.id || '');
          setB2bSelectedProduct(products[0]?.id || '');
        }
      } catch (err) {
        console.error('Failed to load inward operations data:', err);
        setLoadError('Unable to load inward ledger data. Please retry.');
      }
    };

    fetchLiveInwardData();
  }, [selectedDivisionId]);

  // Thermal Slip Modal State
  const [thermalSlipRecord, setThermalSlipRecord] = useState<InwardVoucherRecord | null>(null);

  // --- Walk-in POS Desk Form State ---
  const [posCustomerName, setPosCustomerName] = useState('');
  const [posCustomerPhone, setPosCustomerPhone] = useState('');
  const [posCustomerType, setPosCustomerType] = useState<'HOUSEHOLD' | 'LOCAL_KABADIS' | 'TRADESMAN'>('LOCAL_KABADIS');
  const [posPaymentMethod, setPosPaymentMethod] = useState<PaymentMethod>('CASH');
  const [posInitialPaymentAmountRupees, setPosInitialPaymentAmountRupees] = useState('');
  const [posInitialPaymentReference, setPosInitialPaymentReference] = useState('');

  // Multi-item Cart for POS
  const [posCart, setPosCart] = useState<InwardItemRow[]>([]);

  // Current line item input state
  const [currentGrossWeight, setCurrentGrossWeight] = useState<number>(0);
  const [currentDeductionKg, setCurrentDeductionKg] = useState<number>(0);
  const [currentDeductionReason, setCurrentDeductionReason] = useState(DEDUCTION_REASONS[0]);
  const [negotiatedRateRupees, setNegotiatedRateRupees] = useState('');
  const [rateOverrideReason, setRateOverrideReason] = useState('');

  // --- B2B Weighbridge State ---
  const [isB2BModalOpen, setIsB2BModalOpen] = useState(false);
  const [b2bCompanyName, setB2bCompanyName] = useState('');
  const [b2bPhone, setB2bPhone] = useState('');
  const [b2bGst, setB2bGst] = useState('');
  const [b2bEWayBill, setB2bEWayBill] = useState('');
  const [b2bVehicleReg, setB2bVehicleReg] = useState('');
  const [b2bGrossKg, setB2bGrossKg] = useState<number>(0);
  const [b2bTareKg, setB2bTareKg] = useState<number>(0);
  const [b2bContractRate, setB2bContractRate] = useState<number>(0);

  useEffect(() => {
    if (selectedDivisionId === 'all') {
      queueMicrotask(() => { setPosSuppliers([]); setSelectedSupplierId(''); });
      return;
    }
    adminApiClient.get('/admin/operations/yard-suppliers?status=ACTIVE&limit=100').then((res) => {
      if (res.success) {
        const suppliers = parsePosSuppliers(res.data);
        setPosSuppliers(suppliers);
        setSelectedSupplierId((current) => current && suppliers.some((supplier) => supplier.id === current) ? current : '');
      }
    });
  }, [selectedDivisionId]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // KPIs
  const metrics = useMemo(() => {
    const totalVouchersCount = vouchers.length;
    const totalGrossKg = vouchers.reduce((acc, v) => acc + v.totalGrossKg, 0);
    const totalDeductionKg = vouchers.reduce((acc, v) => acc + v.totalDeductionKg, 0);
    const totalNetKg = vouchers.reduce((acc, v) => acc + v.totalNetKg, 0);
    const totalPayoutRupees = vouchers.reduce((acc, v) => acc + (v.paidAmountPaise !== undefined ? v.paidAmountPaise / 100 : v.paymentStatus === 'PAID' ? v.grandTotalRupees : 0), 0);

    const doorstepNetKg = vouchers.filter((v) => v.channel === 'DOORSTEP_PICKUP').reduce((acc, v) => acc + v.totalNetKg, 0);
    const walkInNetKg = vouchers.filter((v) => v.channel === 'YARD_WALK_IN').reduce((acc, v) => acc + v.totalNetKg, 0);
    const b2bNetKg = vouchers.filter((v) => v.channel === 'B2B_COMMERCIAL').reduce((acc, v) => acc + v.totalNetKg, 0);

    const wastagePercent = totalGrossKg > 0 ? ((totalDeductionKg / totalGrossKg) * 100).toFixed(1) : '0.0';

    return {
      totalVouchersCount,
      totalNetKg: totalNetKg.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
      totalGrossKg: totalGrossKg.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
      totalDeductionKg: totalDeductionKg.toLocaleString('en-IN', { maximumFractionDigits: 1 }),
      wastagePercent,
      totalPayoutRupees: `₹${Math.round(totalPayoutRupees).toLocaleString('en-IN')}`,
      doorstepNetKg: Math.round(doorstepNetKg).toLocaleString('en-IN'),
      walkInNetKg: Math.round(walkInNetKg).toLocaleString('en-IN'),
      b2bNetKg: Math.round(b2bNetKg).toLocaleString('en-IN'),
    };
  }, [vouchers]);

  // POS Cart Calculations
  const posCartSummary = useMemo(() => {
    const totalGross = posCart.reduce((acc, i) => acc + i.grossWeightKg, 0);
    const totalDeductions = posCart.reduce((acc, i) => acc + i.deductionKg, 0);
    const totalNet = posCart.reduce((acc, i) => acc + i.netWeightKg, 0);
    const totalPayable = posCart.reduce((acc, i) => acc + i.lineTotalRupees, 0);
    return { totalGross, totalDeductions, totalNet, totalPayable };
  }, [posCart]);

  // Add Item to POS Cart
  const handleAddItemToPosCart = () => {
    if (currentGrossWeight <= 0) {
      alert('Please enter a valid scale gross weight greater than 0.');
      return;
    }
    const scrapMeta = posProducts.find((s) => s.id === selectedScrapId);
    if (!scrapMeta) return;
    const deduction = Math.max(0, currentDeductionKg);
    const net = Math.max(0, currentGrossWeight - deduction);
    const negotiatedRatePaise = admin?.role === 'SUPER_ADMIN' && negotiatedRateRupees.trim() ? Math.round(Number(negotiatedRateRupees) * 100) : undefined;
    const effectiveRate = negotiatedRatePaise === undefined ? scrapMeta.rate : negotiatedRatePaise / 100;
    if (negotiatedRatePaise !== undefined && (!Number.isSafeInteger(negotiatedRatePaise) || negotiatedRatePaise < 0 || !rateOverrideReason.trim())) {
      alert('Enter a valid negotiated rate and mandatory reason.'); return;
    }
    const lineTotal = net * effectiveRate;

    const newItem: InwardItemRow = {
      productId: scrapMeta.id,
      categoryName: scrapMeta.cat,
      productName: scrapMeta.name,
      ratePerKgRupees: effectiveRate,
      negotiatedRatePaise,
      rateOverrideReason: negotiatedRatePaise === undefined ? undefined : rateOverrideReason.trim(),
      grossWeightKg: currentGrossWeight,
      deductionKg: deduction,
      deductionReason: deduction > 0 ? currentDeductionReason : 'None',
      netWeightKg: net,
      lineTotalRupees: lineTotal,
    };

    setPosCart((prev) => [...prev, newItem]);
    setCurrentGrossWeight(0);
    setCurrentDeductionKg(0);
    setNegotiatedRateRupees(''); setRateOverrideReason('');
    showToast(`Added ${scrapMeta.name} (${net} kg) to intake bill`);
  };

  const handleRemovePosCartItem = (index: number) => {
    setPosCart((prev) => prev.filter((_, i) => i !== index));
  };

  // Submit POS Yard Walk-in Intake
  const handleSubmitPosVoucher = () => {
    if (posCart.length === 0) {
      alert('Add at least one scrap item to complete intake.');
      return;
    }
    if (!posCustomerName.trim() && !selectedSupplierId) {
      alert('Please enter customer / seller name.');
      return;
    }
    const initialAmountPaise = posInitialPaymentAmountRupees.trim() ? Number(posInitialPaymentAmountRupees) * 100 : undefined;
    if (initialAmountPaise !== undefined && (!Number.isSafeInteger(initialAmountPaise) || initialAmountPaise < 0)) {
      alert('Initial payment must be a non-negative amount with no more than two decimal places.');
      return;
    }
    const effectiveInitialPayment = initialAmountPaise ?? Math.round(posCartSummary.totalPayable * 100);
    if (posPaymentMethod !== 'CASH' && effectiveInitialPayment > 0 && posInitialPaymentReference.trim().length < 3) {
      alert('Enter the UPI or bank reference. The electronic payment will remain pending until it is reconciled.');
      return;
    }

    // Keep the request ID while a submit is being retried so duplicate taps or
    // a lost response cannot post a second purchase/inward transaction.
    purchaseRequestIdRef.current ??= crypto.randomUUID();

    const newVoucher: InwardVoucherRecord = {
      id: `inv_${Date.now()}`,
      voucherNumber: '',
      channel: 'YARD_WALK_IN',
      timestamp: 'Just now',
      divisionId: '—',
      divisionName: '—',
      sellerName: posCustomerName.trim(),
      supplierId: selectedSupplierId || undefined,
      sellerPhone: posCustomerPhone.trim(),
      sellerType: posCustomerType,
      items: [...posCart],
      totalGrossKg: posCartSummary.totalGross,
      totalDeductionKg: posCartSummary.totalDeductions,
      totalNetKg: posCartSummary.totalNet,
      grandTotalRupees: posCartSummary.totalPayable,
      paymentMethod: posPaymentMethod,
      initialPaymentAmountPaise: initialAmountPaise,
      initialPaymentReference: posInitialPaymentReference.trim() || undefined,
      purchaseRequestId: purchaseRequestIdRef.current,
      paymentStatus: 'PAID',
      operatorName: 'Gate Weighmaster Desk',
      status: 'RECEIVED_VERIFIED',
    };

    const { id: _id, voucherNumber: _voucherNumber, ...payload } = newVoucher;
    adminApiClient
      .post('/admin/operations/inward-vouchers', payload)
      .then((res) => {
        if (res.success && res.data) {
          const saved = { ...newVoucher, ...res.data, id: res.data._id || res.data.id };
          setVouchers((prev) => [saved, ...prev]);
          setThermalSlipRecord(saved);
          setPosCustomerName(''); setSelectedSupplierId('');
          setPosCustomerPhone('');
          setPosInitialPaymentAmountRupees('');
          setPosInitialPaymentReference('');
          setPosCart([]);
          purchaseRequestIdRef.current = null;
          showToast(`Walk-in inward ${saved.voucherNumber || saved.id} created.`);
        } else {
          showToast(res.error || 'Failed to save walk-in voucher.');
        }
      })
      .catch((err) => showToast(err.message || 'Failed to save walk-in voucher.'));
  };

  // Submit B2B Weighbridge Entry
  const handleSubmitB2bWeighbridge = async () => {
    const netKg = b2bGrossKg - b2bTareKg;
    if (netKg <= 0) {
      alert('Gross weight must be strictly higher than tare vehicle weight.');
      return;
    }
    const scrapMeta = posProducts.find((s) => s.id === b2bSelectedProduct);
    if (!scrapMeta) return;
    const totalPayable = netKg * b2bContractRate;
    const newVoucher: InwardVoucherRecord = {
      id: `inv_b2b_${Date.now()}`,
      voucherNumber: '',
      channel: 'B2B_COMMERCIAL',
      timestamp: 'Just now',
      divisionId: '—',
      divisionName: '—',
      sellerName: b2bCompanyName.trim(),
      sellerPhone: b2bPhone.trim(),
      sellerType: 'CORPORATE_B2B',
      vehicleReg: b2bVehicleReg.toUpperCase().trim(),
      assignedCollectorName: 'Heavy Weighbridge Scale #1',
      truckGrossWeightKg: b2bGrossKg,
      truckTareWeightKg: b2bTareKg,
      gstin: b2bGst.trim().toUpperCase(),
      eWayBillNumber: b2bEWayBill.trim(),
      items: [
        {
          productId: scrapMeta.id,
          categoryName: scrapMeta.cat,
          productName: scrapMeta.name,
          ratePerKgRupees: b2bContractRate,
          grossWeightKg: netKg,
          deductionKg: 0,
          deductionReason: 'Certified B2B Weighbridge Tare Net',
          netWeightKg: netKg,
          lineTotalRupees: totalPayable,
        },
      ],
      totalGrossKg: netKg,
      totalDeductionKg: 0,
      totalNetKg: netKg,
      grandTotalRupees: totalPayable,
      paymentMethod: 'NEFT_RTGS',
      paymentStatus: 'PAID',
      operatorName: 'Weighbridge Senior Operator',
      status: 'RECEIVED_VERIFIED',
    };

    // Persist to MongoDB
    try {
      const { id: _id, voucherNumber: _voucherNumber, ...payload } = newVoucher;
      const res = await adminApiClient.post('/admin/operations/inward-vouchers', payload);
      if (res.success && res.data) {
        const saved = { ...newVoucher, ...res.data, id: res.data._id || res.data.id };
        setVouchers((prev) => [saved, ...prev]);
        setIsB2BModalOpen(false);
        setThermalSlipRecord(saved);
        showToast(`B2B weighbridge ticket ${saved.voucherNumber || saved.id} recorded (${netKg} kg net).`);
      } else {
        showToast(res.error || 'Failed to save B2B voucher.');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to save B2B voucher.');
    }
  };

  // Reconcile / Sign-off Route Dump
  const handleSignOffReconciliation = async (recId: string) => {
    const res = await adminApiClient.patch(`/admin/operations/yard-reconciliations/${recId}/sign-off`, {
      notes: 'Supervisor physically inspected dump & verified weight on platform scale.',
    });
    if (!res.success) return showToast(res.error || 'Failed to sign off reconciliation.');

    setReconciliations((prev) =>
      prev.map((r) =>
        r.id === recId
          ? {
              ...r,
              status: 'PERFECT_MATCH',
              auditNotes: 'Supervisor physically inspected dump & verified weight on platform scale.',
            }
          : r,
      ),
    );
    showToast('Route dump physically verified and released into sorting bays. (Updated in MongoDB)');
  };

  // Filtered Vouchers
  const filteredVouchers = useMemo(() => {
    return vouchers.filter((v) => {
      if (channelFilter !== 'ALL' && v.channel !== channelFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          v.voucherNumber.toLowerCase().includes(q) ||
          v.sellerName.toLowerCase().includes(q) ||
          v.sellerPhone.includes(q) ||
          (v.vehicleReg && v.vehicleReg.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [vouchers, channelFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-8 z-50 flex items-center gap-3 px-5 py-3 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-sm border border-emerald-500/40 animate-in fade-in slide-in-from-top-4 duration-200">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Screen Title & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-brand">
              <PackagePlus className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Scrap Inward Receiving & Yard Gate Desk
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  Multi-Channel Intake
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Unified intake for Doorstep Fleet Pickups, Yard Walk-in POS, B2B Weighbridge & Daily Route Dump Reconciler
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() => setActiveTab('WALK_IN_POS')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'WALK_IN_POS'
                ? 'bg-brand text-white shadow-sm '
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Receipt className="w-4 h-4 text-emerald-500" />
            Yard Counter POS
          </Button>

          <Button
            onClick={() => setIsB2BModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-all shadow-sm cursor-pointer"
          >
            <Truck className="w-4 h-4 text-amber-400" />
            + B2B Truck Weighbridge
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="panel p-4">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Today Inward Net</span>
            <Scale className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-mono text-lg font-semibold text-slate-900">{metrics.totalNetKg} <span className="text-xs text-slate-500 font-semibold">kg</span></div>
          <div className="text-[11px] text-slate-400 mt-0.5">Gross: {metrics.totalGrossKg} kg</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Payout Disbursed</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
      <div className="text-lg font-bold text-emerald-700">{metrics.totalPayoutRupees}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Recorded as paid; excludes pending reconciliation</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Wastage / Moisture</span>
            <Percent className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg font-bold text-amber-700">{metrics.totalDeductionKg} <span className="text-xs font-semibold">kg</span></div>
          <div className="text-[11px] text-amber-600/80 mt-0.5">{metrics.wastagePercent}% weight deduction</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Doorstep Route</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-lg font-bold text-blue-700">{metrics.doorstepNetKg} <span className="text-xs font-semibold">kg</span></div>
          <div className="text-[11px] text-slate-400 mt-0.5">Field pickers intake</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Yard Walk-ins</span>
            <Receipt className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-lg font-bold text-purple-700">{metrics.walkInNetKg} <span className="text-xs font-semibold">kg</span></div>
          <div className="text-[11px] text-slate-400 mt-0.5">Counter POS intake</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">B2B Heavy Weighbridge</span>
            <Building2 className="w-4 h-4 text-slate-700" />
          </div>
          <div className="font-mono text-lg font-semibold text-slate-900">{metrics.b2bNetKg} <span className="text-xs font-semibold">kg</span></div>
          <div className="text-[11px] text-slate-400 mt-0.5">Industrial cleanout</div>
        </div>
      </div>

      {/* Sub-Tabs Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-1">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <Button
            onClick={() => setActiveTab('LEDGER')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'LEDGER'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Inward Intake Ledger ({vouchers.length})
          </Button>

          <Button
            onClick={() => setActiveTab('WALK_IN_POS')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'WALK_IN_POS'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Yard Gate Walk-in POS
          </Button>

          <Button
            onClick={() => setActiveTab('B2B_WEIGHBRIDGE')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'B2B_WEIGHBRIDGE'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            B2B Weighbridge Desk
          </Button>

          <Button
            onClick={() => setActiveTab('RECONCILER')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'RECONCILER'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Daily Route Reconciler ({reconciliations.length})
          </Button>

          <Button
            onClick={() => setActiveTab('YARD_MANAGEMENT')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'YARD_MANAGEMENT'
                ? 'bg-brand text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Yard &amp; Inventory
          </Button>

          <Button
            onClick={() => setActiveTab('SUPPLIERS')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeTab === 'SUPPLIERS' ? 'bg-brand text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'}`}
          >
            <User className="w-3.5 h-3.5" />
            Suppliers &amp; Payments
          </Button>
        </div>
      </div>

      {/* TAB 1: UNIFIED INWARD INTAKE LEDGER */}
      {activeTab === 'LEDGER' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-md bg-white border border-slate-200/80 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                Channel:
              </span>
              {(['ALL', 'YARD_WALK_IN', 'DOORSTEP_PICKUP', 'B2B_COMMERCIAL'] as const).map((channel) => (
                <Button
                  key={channel}
                  onClick={() => setChannelFilter(channel)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    channelFilter === channel
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {channel === 'ALL'
                    ? 'All Channels'
                    : channel === 'YARD_WALK_IN'
                    ? 'Yard Walk-ins'
                    : channel === 'DOORSTEP_PICKUP'
                    ? 'Doorstep Pickups'
                    : 'B2B Bulk'}
                </Button>
              ))}
            </div>

            <div className="relative min-w-[280px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input aria-label="Search voucher #, seller, vehicle or phone..."
                type="text"
                placeholder="Search voucher #, seller, vehicle or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Vouchers Table */}
          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Voucher & Channel</th>
                    <th className="py-3 px-4">Seller / Client Details</th>
                    <th className="py-3 px-4">Division & Logistics</th>
                    <th className="py-3 px-4 text-right">Gross Wt (kg)</th>
                    <th className="py-3 px-4 text-right">Deduction (kg)</th>
                    <th className="py-3 px-4 text-right">Net Billable (kg)</th>
                    <th className="py-3 px-4 text-right">Total Payout</th>
                    <th className="py-3 px-4 text-center">Payment</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredVouchers.map((voucher) => (
                    <tr key={voucher.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{voucher.voucherNumber}</span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-extrabold tracking-wide ${
                              voucher.channel === 'YARD_WALK_IN'
                                ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                : voucher.channel === 'DOORSTEP_PICKUP'
                                ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {voucher.channel === 'YARD_WALK_IN'
                              ? 'Yard Walk-in'
                              : voucher.channel === 'DOORSTEP_PICKUP'
                              ? 'Doorstep Pickup'
                              : 'B2B Commercial'}
                          </span>
                          <span className="text-[11px] text-slate-400">{voucher.timestamp}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{voucher.sellerName}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>{voucher.sellerPhone}</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                            {voucher.sellerType}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-700">{voucher.divisionName}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {voucher.vehicleReg ? (
                            <span className="font-bold text-slate-700">{voucher.vehicleReg}</span>
                          ) : (
                            <span>Counter Gate Floor Scale</span>
                          )}
                          {voucher.assignedCollectorName && (
                            <span className="text-slate-400 block">{voucher.assignedCollectorName}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-semibold text-slate-600">
                        {voucher.totalGrossKg.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {voucher.totalDeductionKg > 0 ? (
                          <span className="font-bold text-amber-700">
                            -{voucher.totalDeductionKg.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                          </span>
                        ) : (
                          <span className="text-slate-400">0.0</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                        {voucher.totalNetKg.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </td>

                      <td className="data-value py-3.5 px-4 text-right font-bold text-emerald-700 text-sm">
                        ₹{Math.round(voucher.grandTotalRupees).toLocaleString('en-IN')}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            voucher.paymentMethod === 'CASH'
                              ? 'bg-amber-100 text-amber-800'
                              : voucher.paymentMethod === 'UPI_INSTANT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {voucher.paymentMethod}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <Button
                          onClick={() => setThermalSlipRecord(voucher)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-brand hover:text-white text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 mx-auto"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Receipt
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {filteredVouchers.length === 0 && (
                    <tr><td colSpan={9} className="py-10 text-center text-slate-400">
                      {loadError || 'No inward vouchers available.'}
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: YARD GATE WALK-IN POS DESK */}
      {activeTab === 'WALK_IN_POS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Rapid Intake Entry Builder (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            {/* Customer Details Box */}
            <div className="p-5 rounded-md bg-white border border-slate-200/80 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-emerald-600" />
                  <h3 className="font-bold text-slate-900 text-lg">1. Customer / Seller Details</h3>
                </div>
                <span className="text-[11px] font-bold text-slate-400 uppercase">Yard Counter Floor</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-3">
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Existing supplier profile</label>
                  <select value={selectedSupplierId} onChange={(e) => setSelectedSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800">
                    <option value="">Create or match from seller details</option>
                    {posSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.phone ? ` · ${supplier.phone}` : ''}</option>)}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">When selected, saved supplier identity is used on the voucher. New seller details are matched by phone or normalized name.</p>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Seller Name *</label>
                  <input aria-label="e.g. B. Subba Rao"
                    type="text"
                    placeholder="e.g. B. Subba Rao"
                    value={posCustomerName}
                    onChange={(e) => setPosCustomerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Mobile Phone</label>
                  <input aria-label="e.g. 9848012345"
                    type="text"
                    placeholder="e.g. 9848012345"
                    value={posCustomerPhone}
                    onChange={(e) => setPosCustomerPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Seller Type</label>
                  <select
                    value={posCustomerType}
                    onChange={(e) => { if (isPosSellerType(e.target.value)) setPosCustomerType(e.target.value); }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="LOCAL_KABADIS">Local Kabadi / Aggregator</option>
                    <option value="HOUSEHOLD">Walk-in Household</option>
                    <option value="TRADESMAN">Plumber / Electrician</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scrap Weighing & Line Item Builder */}
            <div className="p-5 rounded-md bg-white border border-slate-200/80 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-emerald-600" />
                  <h3 className="font-bold text-slate-900 text-lg">2. Weighing & Deduction Entry</h3>
                </div>
                <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Live Rate Engine Active
                </span>
              </div>

              {/* Scrap Item Selector */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1.5">
                  Select Scrap Product (Active Buying Rates Applied)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {posProducts.map((scrap) => {
                    const isSelected = selectedScrapId === scrap.id;
                    return (
                      <Button
                        key={scrap.id}
                        type="button"
                        onClick={() => setSelectedScrapId(scrap.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/80 border-emerald-500 ring-2 ring-emerald-500/20'
                            : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">{scrap.icon}</span>
                          <span className="font-bold text-xs text-slate-800 truncate">{scrap.name}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-[11px] text-slate-400 uppercase font-semibold">{scrap.cat}</span>
                          <span className="text-xs font-bold text-emerald-700">
                            ₹{scrap.rate.toFixed(1)}
                            <span className="text-[11px] text-slate-400 font-normal">/kg</span>
                          </span>
                        </div>
                      </Button>
                    );
                  })}
                </div>
              </div>

              {/* Weighing Inputs: Gross, Deduction, Reason */}
              <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                    Gross Weight on Scale (kg) *
                  </label>
                  <div className="relative">
                    <input aria-label="0.0"
                      type="number"
                      step="0.1"
                      placeholder="0.0"
                      value={currentGrossWeight || ''}
                      onChange={(e) => setCurrentGrossWeight(parseFloat(e.target.value) || 0)}
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-white border border-slate-300 font-sans font-bold text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-slate-400 absolute right-3 top-1/2 -translate-y-1/2">kg</span>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                    Deduction / Moisture (kg)
                  </label>
                  <div className="relative">
                    <input aria-label="0.0"
                      type="number"
                      step="0.1"
                      placeholder="0.0"
                      value={currentDeductionKg || ''}
                      onChange={(e) => setCurrentDeductionKg(parseFloat(e.target.value) || 0)}
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-white border border-slate-300 font-sans font-bold text-sm text-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <span className="text-xs font-bold text-slate-400 absolute right-3 top-1/2 -translate-y-1/2">kg</span>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Deduction Reason</label>
                  <select
                    value={currentDeductionReason}
                    onChange={(e) => setCurrentDeductionReason(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {DEDUCTION_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {reason}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {admin?.role === 'SUPER_ADMIN' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                  <label className="text-[11px] font-bold text-amber-900">Negotiated rate (₹/kg; blank uses published rate)
                    <input type="number" min="0" step="0.01" value={negotiatedRateRupees} onChange={(e) => setNegotiatedRateRupees(e.target.value)} className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm" />
                  </label>
                  <label className="text-[11px] font-bold text-amber-900">Required reason
                    <input maxLength={500} value={rateOverrideReason} onChange={(e) => setRateOverrideReason(e.target.value)} disabled={!negotiatedRateRupees} className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100" />
                  </label>
                  <p className="sm:col-span-2 text-[11px] text-amber-800">The backend rechecks the authorized role and configured deviation cap. Published and negotiated rates are retained in the voucher and audit trail.</p>
                </div>
              )}

              {/* Quick Math Preview for Line Item */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
                <div className="text-xs text-emerald-900">
                  <span className="font-semibold">Calculated Net: </span>
                  <span className="data-value font-mono font-bold text-sm">
                    {Math.max(0, currentGrossWeight - currentDeductionKg).toFixed(1)} kg
                  </span>
                  <span className="text-slate-400 mx-2">×</span>
                  <span className="data-value font-semibold">
                    ₹{(posProducts.find((s) => s.id === selectedScrapId)?.rate || 0).toFixed(1)}/kg
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[11px] font-bold text-slate-400 uppercase block">Line Total</span>
                  <span className="font-mono font-bold text-base text-emerald-800">
                    ₹
                    {Math.round(
                      Math.max(0, currentGrossWeight - currentDeductionKg) *
                        (posProducts.find((s) => s.id === selectedScrapId)?.rate || 0)
                    ).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <Button
                type="button"
                onClick={handleAddItemToPosCart}
                className="w-full py-2.5 rounded-xl bg-brand text-white font-bold text-xs hover:bg-[var(--brand-hover)] transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Item to Inward Slip
              </Button>
            </div>
          </div>

          {/* Right Column: Live Inward Bill & Instant Payout (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-5 rounded-md bg-white border border-slate-200/80 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-brand" />
                  <h3 className="font-bold text-slate-900 text-lg">Active Inward Voucher</h3>
                </div>
                <span className="text-xs font-mono font-bold text-slate-400">
                  {posCart.length} item{posCart.length !== 1 ? 's' : ''}
                </span>
              </div>

              {/* Items List */}
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {posCart.length === 0 ? (
                  <div className="text-center py-8 text-slate-400 text-xs">
                    No scrap items added yet. Select a product and weight on the left.
                  </div>
                ) : (
                  posCart.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-slate-900 text-xs">{item.productName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          <span className="data-value">{item.netWeightKg} kg</span>
                          <span className="text-slate-300 mx-1">@</span>
                          <span className="data-value">₹{item.ratePerKgRupees}/kg</span>
                          {item.deductionKg > 0 && (
                            <span className="text-amber-600 ml-1.5 text-[11px]">(-{item.deductionKg}kg ded)</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="data-value font-mono font-bold text-slate-900 text-xs">
                          ₹{Math.round(item.lineTotalRupees).toLocaleString('en-IN')}
                        </span>
                        <Button aria-label="Delete"
                          onClick={() => handleRemovePosCartItem(idx)}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Voucher Grand Totals */}
              <div className="p-3.5 rounded-xl bg-slate-100/70 border border-slate-200 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span className="data-value">Gross Weight:</span>
                  <span className="data-value font-mono font-bold">{posCartSummary.totalGross.toFixed(1)} kg</span>
                </div>
                <div className="flex justify-between text-amber-700">
                  <span>Total Deduction:</span>
                  <span className="data-value font-mono font-bold">-{posCartSummary.totalDeductions.toFixed(1)} kg</span>
                </div>
                <div className="flex justify-between text-slate-900 font-bold border-t border-slate-200 pt-1.5">
                  <span className="data-value">Net Billable Weight:</span>
                  <span className="data-value font-mono text-emerald-800">{posCartSummary.totalNet.toFixed(1)} kg</span>
                </div>
                <div className="flex justify-between text-slate-900 font-bold text-base border-t border-slate-200 pt-2">
                  <span>Total Payable:</span>
                  <span className="font-mono text-emerald-700">
                    ₹{Math.round(posCartSummary.totalPayable).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Payment Mode Selector */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1.5">
                  Disbursement Payout Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    onClick={() => setPosPaymentMethod('CASH')}
                    className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer font-bold text-xs ${
                      posPaymentMethod === 'CASH'
                        ? 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-500/20'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    💵 Cash from Drawer
                  </Button>

                  <Button
                    type="button"
                    onClick={() => setPosPaymentMethod('UPI_INSTANT')}
                    className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer font-bold text-xs ${
                      posPaymentMethod === 'UPI_INSTANT'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-500/20'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    📱 Instant UPI Transfer
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setPosPaymentMethod('NEFT_RTGS')}
                    className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer font-bold text-xs ${posPaymentMethod === 'NEFT_RTGS' ? 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-500/20' : 'bg-slate-50 border-slate-200 text-slate-600'}`}
                  >
                    Bank Transfer
                  </Button>
                </div>
                <label className="mt-3 block text-[11px] font-bold text-slate-600">Initial payment amount in rupees (leave blank for full purchase amount)
                  <input aria-label="Initial payment amount" type="number" min="0" step="0.01" value={posInitialPaymentAmountRupees} onChange={(e) => setPosInitialPaymentAmountRupees(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                {posPaymentMethod !== 'CASH' && <label className="mt-3 block text-[11px] font-bold text-slate-600">UPI / bank payment reference
                  <input aria-label="Initial electronic payment reference" required={posInitialPaymentAmountRupees.trim() === '' || Number(posInitialPaymentAmountRupees) > 0} minLength={3} maxLength={120} value={posInitialPaymentReference} onChange={(e) => setPosInitialPaymentReference(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <span className="mt-1 block font-normal text-amber-700">Reference capture is not proof of payment. This amount remains pending reconciliation.</span>
                </label>}
                <p className="mt-1 text-[11px] text-slate-500">Partial cash leaves an outstanding balance. UPI and bank transfers remain pending until an Accountant verifies reconciliation.</p>
              </div>

              {/* Submit Button */}
              <Button
                type="button"
                onClick={handleSubmitPosVoucher}
                className="w-full py-3 rounded-xl bg-brand text-white font-extrabold text-xs hover:bg-[var(--brand-hover)] transition-all flex items-center justify-center gap-2 shadow-sm  cursor-pointer"
              >
                <Check className="w-4 h-4 text-emerald-400" />
                Record Purchase & Print Inward Slip
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: B2B COMMERCIAL & WEIGHBRIDGE ENTRY DESK */}
      {activeTab === 'B2B_WEIGHBRIDGE' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 panel p-4">
            <div>
              <h3 className="font-bold text-slate-900 text-lg">Industrial & Commercial Heavy Weighbridge</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Full-truck axle weighing with automatic Tare deduction, GST compliance & e-Way bill audit
              </p>
            </div>
            <Button
              onClick={() => setIsB2BModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-brand text-white font-bold text-xs hover:bg-[var(--brand-hover)] transition-all flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Truck className="w-4 h-4 text-amber-400" />
              New Truck Weighbridge Entry
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="panel p-4">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Gross Truck Weighbridge</span>
              <div className="text-2xl font-bold text-slate-900 mt-1">100 T Platform</div>
              <p className="text-xs text-slate-400 mt-1">Certified Pitless Electronic Scale (±5 kg tolerance)</p>
            </div>

            <div className="panel p-4">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Standard Formula</span>
              <div className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 p-2 rounded-lg mt-1 border border-emerald-200">
                Net Bulk Scrap = Gross Truck Wt - Tare Empty Truck Wt
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Auto-calculated upon second axle weigh-out</p>
            </div>

            <div className="panel p-4">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Tax & Invoicing</span>
              <div className="text-xs font-semibold text-slate-700 mt-1">
                Reverse Charge 18% GST • 0.1% TDS Under Sec 194Q
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Commercial B2B purchase bills generated automatically</p>
            </div>
          </div>

          {/* B2B Filtered Table */}
          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Ticket & Company</th>
                    <th className="py-3 px-4">Truck Reg & e-Way Bill</th>
                    <th className="py-3 px-4 text-right">Gross Truck (kg)</th>
                    <th className="py-3 px-4 text-right">Tare Empty (kg)</th>
                    <th className="py-3 px-4 text-right">Net Scrap (kg)</th>
                    <th className="py-3 px-4 text-right">Invoice Total</th>
                    <th className="py-3 px-4 text-center">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {vouchers
                    .filter((v) => v.channel === 'B2B_COMMERCIAL')
                    .map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{v.sellerName}</div>
                          <div className="text-[11px] text-slate-400">
                            {v.voucherNumber} • {v.timestamp}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-800">{v.vehicleReg}</div>
                          <div className="text-[11px] font-mono text-slate-400">e-Way: {v.eWayBillNumber}</div>
                        </td>

                        <td className="data-value py-3.5 px-4 text-right font-mono text-slate-600">
                          {v.truckGrossWeightKg?.toLocaleString('en-IN')} kg
                        </td>

                        <td className="data-value py-3.5 px-4 text-right font-mono text-amber-700">
                          {v.truckTareWeightKg?.toLocaleString('en-IN')} kg
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                          {v.totalNetKg.toLocaleString('en-IN')} kg
                        </td>

                        <td className="data-value py-3.5 px-4 text-right font-mono font-bold text-emerald-700 text-sm">
                          ₹{Math.round(v.grandTotalRupees).toLocaleString('en-IN')}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <Button
                            onClick={() => setThermalSlipRecord(v)}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-brand hover:text-white text-[11px] font-bold transition-all cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Weigh-Slip
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DAILY INWARD RECONCILER */}
      {activeTab === 'RECONCILER' && (
        <div className="space-y-4">
          <div className="panel p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-lg">Evening Shift Scrap Dump Reconciler</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compares sum of Doorstep App Digital Scale Vouchers against Yard Floor Platform Scale gross weight
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Perfect (&lt;0.5%)
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 ml-2"></span> Tolerance (&lt;1.5%)
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 ml-2"></span> Shortage Flagged
            </div>
          </div>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Vehicle & Picker</th>
                    <th className="py-3 px-4">Division Route</th>
                    <th className="py-3 px-4 text-center">Pickups Done</th>
                    <th className="py-3 px-4 text-right">Reported App Wt (kg)</th>
                    <th className="py-3 px-4 text-right">Physical Yard Wt (kg)</th>
                    <th className="py-3 px-4 text-right">Variance</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Audit Notes & Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {reconciliations.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{rec.collectorName}</div>
                        <div className="text-[11px] text-slate-400">
                          {rec.collectorCode} • <span className="font-bold text-slate-700">{rec.vehicleReg}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600 font-medium">{rec.routeDivision}</td>

                      <td className="py-3.5 px-4 text-center">
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                          {rec.expectedFieldPickupsCount} stops
                        </span>
                      </td>

                      <td className="data-value py-3.5 px-4 text-right font-mono font-semibold text-slate-600">
                        {rec.reportedFieldTotalKg.toFixed(1)} kg
                      </td>

                      <td className="data-value py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                        {rec.physicalYardScaleKg.toFixed(1)} kg
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <span
                          className={`font-mono font-bold ${
                            rec.weightVarianceKg < -5
                              ? 'text-rose-600'
                              : rec.weightVarianceKg < 0
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                          }`}
                        >
                          {rec.weightVarianceKg > 0 ? '+' : ''}
                          {rec.weightVarianceKg.toFixed(1)} kg ({rec.variancePercentage}%)
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                            rec.status === 'PERFECT_MATCH'
                              ? 'bg-emerald-100 text-emerald-800'
                              : rec.status === 'ACCEPTABLE_TOLERANCE'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {rec.status === 'PERFECT_MATCH' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {rec.status.replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-[11px] text-slate-500 max-w-xs">{rec.auditNotes}</div>
                        {rec.status !== 'PERFECT_MATCH' && (
                          <Button
                            onClick={() => handleSignOffReconciliation(rec.id)}
                            className="mt-1.5 px-2.5 py-1 rounded-lg bg-brand text-white text-[11px] font-bold hover:bg-[var(--brand-hover)] transition-all cursor-pointer"
                          >
                            Sign-off & Accept Dump
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'YARD_MANAGEMENT' && <YardInventoryManagementScreen />}
      {activeTab === 'SUPPLIERS' && <YardSupplierManagementScreen />}

      {/* --- MODAL 1: 3-INCH ESC/POS THERMAL RECEIPT VOUCHER PREVIEW --- */}
      {thermalSlipRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60  p-4">
          <DialogSurface onClose={() => setThermalSlipRecord(null)} label="Multi Channel Inward" className="w-full max-w-md bg-white rounded-md shadow-sm border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-xs">Thermal 3-Inch Slip Preview (80mm)</span>
              </div>
              <Button aria-label="Close"
                onClick={() => setThermalSlipRecord(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Thermal Printable Content (Styled exactly like an ESC/POS 80mm thermal receipt) */}
            <div className="p-6 overflow-y-auto bg-slate-100/50 flex justify-center">
              <div className="w-[320px] bg-white p-5 rounded-md shadow-sm border border-slate-300 font-mono text-[11px] text-slate-800 leading-tight space-y-3">
                {/* Receipt Header */}
                <div className="text-center space-y-0.5 border-b border-dashed border-slate-400 pb-3">
                  <div className="font-bold text-sm tracking-widest uppercase">ASLI KAATA</div>
                  <div className="text-[11px] text-slate-600">Smart Scrap Recycling & ERP</div>
                  <div className="text-[11px] text-slate-500">Vijayawada Central Yard • AP</div>
                  <div className="text-[11px] text-slate-500">Helpline: +91 91212 88492</div>
                </div>

                {/* Metadata */}
                <div className="space-y-1 text-[11px] border-b border-dashed border-slate-400 pb-2">
                  <div className="flex justify-between">
                    <span>VOUCHER:</span>
                    <span className="font-bold">{thermalSlipRecord.voucherNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>DATE/TIME:</span>
                    <span>{thermalSlipRecord.timestamp}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SELLER:</span>
                    <span className="font-bold">{thermalSlipRecord.sellerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>PHONE:</span>
                    <span>{thermalSlipRecord.sellerPhone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TYPE:</span>
                    <span>{thermalSlipRecord.sellerType}</span>
                  </div>
                </div>

                {/* Items Table */}
                <div className="border-b border-dashed border-slate-400 pb-2 space-y-1.5">
                  <div className="flex justify-between font-bold text-[11px] text-slate-900 border-b border-slate-300 pb-1">
                    <span>ITEM / RATE</span>
                    <span>NET WT</span>
                    <span>AMT (₹)</span>
                  </div>

                  {thermalSlipRecord.items.map((item, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex justify-between font-semibold">
                        <span className="truncate max-w-[140px]">{item.productName}</span>
                        <span className="data-value">{item.netWeightKg} kg</span>
                        <span className="data-value">{Math.round(item.lineTotalRupees)}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex justify-between">
                        <span className="data-value">@₹{item.ratePerKgRupees}/kg</span>
                        {item.deductionKg > 0 && <span>(Ded: {item.deductionKg}kg {item.deductionReason})</span>}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Totals Summary */}
                <div className="space-y-1 text-[11px] border-b border-dashed border-slate-400 pb-2">
                  <div className="flex justify-between">
                    <span>Gross Wt:</span>
                    <span className="data-value">{thermalSlipRecord.totalGrossKg.toFixed(1)} kg</span>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>Deductions:</span>
                    <span className="data-value">-{thermalSlipRecord.totalDeductionKg.toFixed(1)} kg</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Net Billable:</span>
                    <span className="data-value">{thermalSlipRecord.totalNetKg.toFixed(1)} kg</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-300">
                    <span>TOTAL DISBURSED:</span>
                    <span className="data-value">₹{Math.round(thermalSlipRecord.grandTotalRupees).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>PAYMENT METHOD:</span>
                    <span className="font-bold">{thermalSlipRecord.paymentMethod} (PAID)</span>
                  </div>
                </div>

                {/* Footer with QR Stamp */}
                <div className="text-center pt-1 space-y-1">
                  <div className="inline-block p-1 border border-slate-300 rounded bg-slate-50">
                    <QrCode className="w-12 h-12 text-slate-800 mx-auto" />
                  </div>
                  <div className="text-[11px] text-slate-400 uppercase">
                    Scan to Verify Digital Audit Record • ASLI KAATA
                  </div>
                  <div className="text-[11px] font-bold text-slate-700">Thank You For Recycling With Us!</div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-4 bg-white border-t border-slate-200 flex items-center gap-3">
              <Button
                onClick={() => {
                  window.print();
                  showToast('Sent print job to default receipt printer.');
                }}
                className="flex-1 py-2.5 rounded-xl bg-brand text-white font-bold text-xs hover:bg-[var(--brand-hover)] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <Printer className="w-4 h-4" />
                Print Thermal Slip
              </Button>

              <Button
                onClick={() => setThermalSlipRecord(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 transition-all cursor-pointer"
              >
                Close
              </Button>
            </div>
          </DialogSurface>
        </div>
      )}

      {/* --- MODAL 2: B2B TRUCK WEIGHBRIDGE INTAKE MODAL --- */}
      {isB2BModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60  p-4">
          <DialogSurface onClose={() => setIsB2BModalOpen(false)} label="Industrial Truck Weighbridge Entry" className="w-full max-w-lg bg-white rounded-md shadow-sm border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 bg-brand text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-lg">Industrial Truck Weighbridge Entry</h3>
              </div>
              <Button aria-label="Close"
                onClick={() => setIsB2BModalOpen(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Company / Seller *</label>
                  <input
                    type="text"
                    value={b2bCompanyName}
                    onChange={(e) => setB2bCompanyName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Vehicle Reg Plate *</label>
                  <input
                    type="text"
                    value={b2bVehicleReg}
                    onChange={(e) => setB2bVehicleReg(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">GSTIN Number</label>
                  <input
                    type="text"
                    value={b2bGst}
                    onChange={(e) => setB2bGst(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-sans text-slate-800 uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">GST e-Way Bill #</label>
                  <input
                    type="text"
                    value={b2bEWayBill}
                    onChange={(e) => setB2bEWayBill(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-sans text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Weighbridge Axle Scales */}
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
                <span className="text-[11px] font-bold text-slate-500 uppercase block">
                  Weighbridge Axle Scale Readings (kg)
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">1. Gross Truck Weight</label>
                    <input
                      type="number"
                      value={b2bGrossKg}
                      onChange={(e) => setB2bGrossKg(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-sans font-bold text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">2. Tare Empty Weight</label>
                    <input
                      type="number"
                      value={b2bTareKg}
                      onChange={(e) => setB2bTareKg(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-sans font-bold text-sm text-amber-700"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between items-center">
                  <span className="font-bold text-emerald-900">Net Bulk Scrap Weight:</span>
                  <span className="font-mono font-bold text-base text-emerald-800">
                    {Math.max(0, b2bGrossKg - b2bTareKg).toLocaleString('en-IN')} kg
                  </span>
                </div>
              </div>

              {/* Product and Commercial Rate */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Scrap Grade</label>
                  <select
                    value={b2bSelectedProduct}
                    onChange={(e) => setB2bSelectedProduct(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-800"
                  >
                    {posProducts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Contract Rate (₹/kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={b2bContractRate}
                    onChange={(e) => setB2bContractRate(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-sans font-bold text-slate-800"
                  />
                </div>
              </div>

              {/* Total Calculation */}
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 flex justify-between items-center font-bold">
                <span>Calculated Total Value:</span>
                <span className="font-mono font-bold text-base text-emerald-800">
                  ₹{Math.round(Math.max(0, b2bGrossKg - b2bTareKg) * b2bContractRate).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button
                onClick={() => setIsB2BModalOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-600 font-bold text-xs hover:bg-slate-200 transition-all cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmitB2bWeighbridge}
                className="px-5 py-2 rounded-xl bg-brand text-white font-bold text-xs hover:bg-[var(--brand-hover)] transition-all cursor-pointer shadow-sm"
              >
                Record Weighbridge Entry
              </Button>
            </div>
          </DialogSurface>
        </div>
      )}
    </div>
  );
};

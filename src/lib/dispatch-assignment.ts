export type DispatchCapabilityState = 'loading' | 'allowed' | 'restricted' | 'error';

interface AssignmentInputs {
  capability: DispatchCapabilityState;
  capabilityError?: string;
  busy: boolean;
  pickup?: { id: string; status: string; assignment?: { employeeProfileId?: string } | null } | null;
  employeeId?: string | null;
  employeeEligible: boolean;
  vehicleSelected: boolean;
  availabilityMatches: boolean;
  availabilityError?: string;
  slot?: { isAvailable: boolean; reasons: string[] };
}

export interface AssignableEmployee {
  eligible: boolean;
  onDuty: boolean;
  remainingCapacity: number;
  divisionId?: string | null;
  /** Informational only; the backend does not require a live employee session for admin assignment. */
  loggedIn?: boolean;
}

export interface ManualAssignmentInputs {
  capability: DispatchCapabilityState;
  capabilityError?: string;
  optionsLoading: boolean;
  optionsError?: string;
  busy: boolean;
  pickup?: { id: string; status: string; assignment?: { employeeProfileId?: string } | null } | null;
  employeeId?: string | null;
  employeeEligible: boolean;
  vehicleSelected: boolean;
  vehicleEligible: boolean;
}

export interface ManualEmployeeOption {
  id: string; name: string; code: string; designation?: string; eligible: boolean;
  onDuty: boolean; reason?: string | null; profileStatus?: string; accountStatus?: string;
  assignmentStatus?: string; divisionId?: string | null;
  dailyAssignedCount?: number; dailyCapacity?: number; availableCapacity?: number;
}

export interface ManualVehicleOption {
  id: string; name: string; registrationNumber: string; vehicleType: string;
  capacityKg: number; status: string; eligible: boolean; reason?: string | null;
  divisionId?: string | null;
}

/** Manual assignment intentionally relies on persisted eligibility, not workload or telemetry reports. */
export function manualAssignmentDisabledReason(input: ManualAssignmentInputs): string | null {
  if (input.busy) return 'Assignment is being submitted. Please wait.';
  if (input.capability === 'loading') return 'Checking backend assignment permission…';
  if (input.capability === 'error') return `Could not verify assignment permission. ${input.capabilityError || 'Refresh and try again.'}`;
  if (input.capability === 'restricted') return 'Manual assignment is disabled by the backend safety policy.';
  if (!input.pickup) return 'Select a pickup to assign.';
  if (!['REQUESTED', 'SCHEDULED'].includes(input.pickup.status) || input.pickup.assignment?.employeeProfileId) return 'This pickup is no longer available for assignment. Refresh and try again.';
  if (input.optionsLoading) return 'Loading organization-wide employee and vehicle options…';
  if (input.optionsError) return `Could not load assignment options. ${input.optionsError}`;
  if (!input.employeeId) return 'Select an employee.';
  if (!input.employeeEligible) return 'Select an approved, on-duty employee with an active account and no conflicting pickup.';
  if (!input.vehicleSelected) return 'Select a vehicle.';
  if (!input.vehicleEligible) return 'Select an active, available vehicle with sufficient capacity for the pickup estimate.';
  return null;
}

export function isEmployeeAssignableForPickup(
  employee: AssignableEmployee | null | undefined,
): boolean {
  return Boolean(employee?.eligible && employee.onDuty && employee.remainingCapacity > 0);
}

/** One eligibility decision drives both the CTA and the submit guard. */
export function assignmentDisabledReason(input: AssignmentInputs): string | null {
  if (input.busy) return 'Assignment is being submitted. Please wait.';
  if (input.capability === 'loading') return 'Checking backend assignment permission…';
  if (input.capability === 'error') return `Could not verify backend assignment permission. ${input.capabilityError || 'Refresh dispatch and try again.'}`;
  if (input.capability === 'restricted') return 'Assignment is disabled by the backend safety policy. An authorized operator must review dispatch capability before this pickup can be assigned.';
  if (!input.pickup) return 'Select a pickup to assign.';
  if (!['REQUESTED', 'SCHEDULED'].includes(input.pickup.status) || input.pickup.assignment?.employeeProfileId) return 'This pickup is no longer available for assignment. Refresh dispatch to see its current status.';
  if (!input.employeeId) return 'Select an available employee.';
  if (!input.employeeEligible) return 'The selected employee is not eligible, off duty, or already assigned in this time slot. Select another employee.';
  if (!input.vehicleSelected) return 'Select a vehicle.';
  if (input.availabilityError) return `Could not verify employee availability. ${input.availabilityError}`;
  if (!input.availabilityMatches) return 'Checking employee availability for this pickup and scheduled date…';
  if (!input.slot) return 'The pickup’s time slot is missing from verified availability. Refresh dispatch or reschedule the pickup.';
  if (!input.slot.isAvailable) return `Employee or slot unavailable${input.slot.reasons.length ? `: ${input.slot.reasons.map(reason => reason.replaceAll('_', ' ').toLowerCase()).join(', ')}` : '. Select another employee or reschedule.'}`;
  return null;
}

export function availabilityMatchesPickup(report: {employee: {id: string}; date: string; excludedPickupId: string | null} | null, employeeId: string | null, date: string, pickupId: string | undefined): boolean {
  return Boolean(report && report.employee.id === employeeId && report.date === date && report.excludedPickupId === (pickupId || null));
}

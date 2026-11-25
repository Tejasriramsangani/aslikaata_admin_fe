import { expect, test } from '@playwright/test';
import { isEmployeeAssignableForPickup, manualAssignmentDisabledReason } from '../src/lib/dispatch-assignment';

const eligibleEmployee = {
  eligible: true,
  onDuty: true,
  remainingCapacity: 2,
  divisionId: 'location-a',
};

test('manual assignment does not require the employee to be currently logged in', () => {
  expect(isEmployeeAssignableForPickup({ ...eligibleEmployee, loggedIn: false })).toBe(true);
});

test('manual assignment allows eligible employees regardless of pickup location while enforcing duty and capacity', () => {
  expect(isEmployeeAssignableForPickup({ ...eligibleEmployee, onDuty: false })).toBe(false);
  expect(isEmployeeAssignableForPickup({ ...eligibleEmployee, eligible: false })).toBe(false);
  expect(isEmployeeAssignableForPickup({ ...eligibleEmployee, remainingCapacity: 0 })).toBe(false);
  expect(isEmployeeAssignableForPickup({ ...eligibleEmployee, divisionId: 'location-b' })).toBe(true);
});

test('manual assignment enables confirmation with eligible organization-wide selections without telemetry reports', () => {
  expect(manualAssignmentDisabledReason({
    capability: 'allowed',
    optionsLoading: false,
    busy: false,
    pickup: { id: 'pickup-1', status: 'SCHEDULED' },
    employeeId: 'employee-1',
    employeeEligible: true,
    vehicleSelected: true,
    vehicleEligible: true,
  })).toBeNull();
});

test('manual assignment clearly blocks missing choices and a disabled backend permission', () => {
  const base = {
    capability: 'allowed' as const,
    optionsLoading: false,
    busy: false,
    pickup: { id: 'pickup-1', status: 'SCHEDULED' },
    employeeId: '',
    employeeEligible: false,
    vehicleSelected: false,
    vehicleEligible: false,
  };
  expect(manualAssignmentDisabledReason(base)).toMatch(/Select an employee/);
  expect(manualAssignmentDisabledReason({ ...base, capability: 'restricted' })).toMatch(/backend safety policy/);
});

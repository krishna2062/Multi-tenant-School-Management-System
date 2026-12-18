import type { SchoolSettingsDto } from '../types/auth';

/**
 * Preserves the verified reference identity from https://shreebordwar.velocitydigital.com.np/
 * without merging conflicting school names. Updated dynamically via SchoolSettings API once connected.
 */
export const DEFAULT_SCHOOL_SETTINGS: SchoolSettingsDto = {
  id: 'default-school-settings',
  schoolName: 'Nightangel Higher Secondary School',
  portalTitle: 'Digital Administration Desk',
  tagline: 'School Management & Academic Operations',
  address: 'School Campus Address (Configurable in School Settings)',
  phone: '—',
  email: '—',
  currencyCode: 'NPR',
  dateCalendarMode: 'AD',
  activeSessionName: 'Pending Session Setup',
};

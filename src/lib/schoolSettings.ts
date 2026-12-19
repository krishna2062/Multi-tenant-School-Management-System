import type { SchoolSettingsDto } from '../types/auth';

/**
 * Preserves the verified reference identity from https://shreebordwar.velocitydigital.com.np/
 * without merging conflicting school names. Updated dynamically via SchoolSettings API once connected.
 */
export const DEFAULT_SCHOOL_SETTINGS: SchoolSettingsDto = {
  id: 'default-school-settings',
  schoolName: 'School Management Platform',
  portalTitle: 'School Portal',
  tagline: 'Academic & School Operations',
  logoUrl: null,
  panNo: '',
  billPrefix: 'BILL',
  billFormat: 'standard',
  resultFormat: 'standard',
  resultHeaderNote: '',
  principalName: '',
  address: '',
  phone: '',
  email: '',
  currencyCode: 'NPR',
  dateCalendarMode: 'AD',
  activeSessionName: 'Active Session',
};

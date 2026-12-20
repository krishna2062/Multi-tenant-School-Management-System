import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Award,
  Download,
  Eye,
  FileBadge,
  FolderKanban,
  GraduationCap,
  History,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FilterPanel } from '../../components/tables/FilterPanel';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { AlumniHistoricalProfileModal } from '../../components/common/AlumniHistoricalProfileModal';
import { LifecycleTransitionModal } from '../../components/common/LifecycleTransitionModal';
import {
  CERTIFICATE_TYPE_LABELS,
  PrintableCertificateModal,
} from '../../components/print/PrintableCertificateModal';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { downloadCsv } from '../../lib/csvExport';
import { formatDateByMode } from '../../lib/formatters';
import { alumniService } from '../../services/alumniService';
import { examsService } from '../../services/examsService';
import { studentsService } from '../../services/studentsService';
import type {
  AcademicHistoryRecordDto,
  AlumniStatsDto,
  AlumniStudentDto,
  BatchProgressionDto,
  CertificateDetailDto,
  CertificateDocumentType,
  ExaminationDto,
  StudentBatchDto,
  StudentCertificateDto,
  StudentDto,
  StudentLifecycleStatus,
} from '../../types/domain';
import { useAuth } from '../auth/AuthContext';

const FORMER_STATUS_CHIPS: StudentLifecycleStatus[] = [
  'Graduated',
  'Passed Out',
  'Transferred',
  'Dropped Out',
  'Discontinued',
  'Completed Academic Level',
];

const CERT_TYPES = Object.keys(CERTIFICATE_TYPE_LABELS) as CertificateDocumentType[];

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'Active':
    case 'Valid':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Graduated':
    case 'Passed Out':
    case 'Completed Academic Level':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Transferred':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Dropped Out':
    case 'Discontinued':
    case 'Revoked':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Superseded':
    case 'Archived':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

/* ============================================================================
 * 1. ALUMNI & FORMER STUDENTS PAGE (/admin/alumni)
 * ============================================================================ */

export function AdminAlumniPage() {
  const { schoolSettings } = useAuth();
  const mode = schoolSettings.dateCalendarMode || 'AD';
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(10);

  const [stats, setStats] = useState<AlumniStatsDto | null>(null);
  const [batches, setBatches] = useState<StudentBatchDto[]>([]);
  const [rows, setRows] = useState<AlumniStudentDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showReports, setShowReports] = useState(false);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [batchId, setBatchId] = useState('');
  const [batchYear, setBatchYear] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [className, setClassName] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [passedOutYear, setPassedOutYear] = useState('');
  const [graduationYear, setGraduationYear] = useState('');
  const [sortBy, setSortBy] = useState('leavingDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [recordStudentId, setRecordStudentId] = useState<string | null>(null);
  const [lifecycleTarget, setLifecycleTarget] = useState<AlumniStudentDto | null>(null);
  const [certTarget, setCertTarget] = useState<AlumniStudentDto | null>(null);
  const [certDocType, setCertDocType] = useState<CertificateDocumentType>('CharacterCertificate');
  const [certRemarks, setCertRemarks] = useState('');
  const [issuingCert, setIssuingCert] = useState(false);
  const [previewCert, setPreviewCert] = useState<CertificateDetailDto | null>(null);

  const loadMeta = useCallback(async () => {
    try {
      const [statsRes, batchRes] = await Promise.all([
        alumniService.getStats({
          batchYear: batchYear.trim() || undefined,
          academicYear: academicYear.trim() || undefined,
        }),
        alumniService.listBatches(),
      ]);
      setStats(statsRes);
      setBatches(batchRes);
    } catch {
      // Meta errors surfaced via main list or silent retry
    }
  }, [batchYear, academicYear]);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await alumniService.listStudents({
        page,
        pageSize,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        batchId: batchId || undefined,
        batchYear: batchYear.trim() || undefined,
        academicYear: academicYear.trim() || undefined,
        className: className.trim() || undefined,
        sectionName: sectionName.trim() || undefined,
        passedOutYear: passedOutYear.trim() || undefined,
        graduationYear: graduationYear.trim() || undefined,
        sortBy,
        sortDir,
      });
      setRows(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setApiError((err as { message?: string })?.message || 'Failed to load alumni directory.');
    } finally {
      setLoading(false);
    }
  }, [
    page,
    pageSize,
    debouncedSearch,
    statusFilter,
    batchId,
    batchYear,
    academicYear,
    className,
    sectionName,
    passedOutYear,
    graduationYear,
    sortBy,
    sortDir,
  ]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const resetAllFilters = () => {
    setSearch('');
    setStatusFilter('');
    setBatchId('');
    setBatchYear('');
    setAcademicYear('');
    setClassName('');
    setSectionName('');
    setPassedOutYear('');
    setGraduationYear('');
    setSortBy('leavingDate');
    setSortDir('desc');
    resetPage();
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await alumniService.exportStudents({
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        batchId: batchId || undefined,
        batchYear: batchYear.trim() || undefined,
        academicYear: academicYear.trim() || undefined,
        className: className.trim() || undefined,
        sectionName: sectionName.trim() || undefined,
        passedOutYear: passedOutYear.trim() || undefined,
        graduationYear: graduationYear.trim() || undefined,
        sortBy,
        sortDir,
      });
      const headers = [
        'Admission No',
        'Registration No',
        'Full Name',
        'Status',
        'Batch',
        'Admission Year',
        'Last Class',
        'Last Section',
        'Last Academic Year',
        'Passed Out Year',
        'Graduation Year',
        'Leaving Date',
        'Leaving Reason',
        'Transfer To School',
        'TC No',
        'Final Result',
        'Guardian',
        'Guardian Phone',
      ];
      const csvRows = res.items.map((item) => [
        item.admissionNo,
        item.registrationNo,
        item.fullName,
        item.status,
        item.batchName,
        item.admissionYear,
        item.lastClassName,
        item.lastSectionName,
        item.lastAcademicYear,
        item.passedOutYear,
        item.graduationYear,
        item.leavingDate,
        item.leavingReason,
        item.transferToSchool,
        item.transferCertificateNo,
        item.finalResultSummary,
        item.guardianName,
        item.guardianPhone,
      ]);
      downloadCsv(`alumni-records-${new Date().toISOString().slice(0, 10)}.csv`, headers, csvRows);
      pushToast({
        variant: 'success',
        title: 'Export Ready',
        description: `Downloaded ${res.count} alumni & former student record(s).`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Export Failed',
        description: (err as { message?: string })?.message || 'Could not export records.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleQuickIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certTarget) return;
    setIssuingCert(true);
    try {
      const issued = await alumniService.issueCertificate({
        studentId: certTarget.id,
        documentType: certDocType,
        academicYear: certTarget.lastAcademicYear || undefined,
        className: certTarget.lastClassName || certTarget.className,
        remarks: certRemarks.trim() || undefined,
      });
      setCertTarget(null);
      setCertRemarks('');
      setPreviewCert(issued);
      void loadMeta();
      pushToast({
        variant: 'success',
        title: 'Certificate Issued',
        description: `${CERTIFICATE_TYPE_LABELS[certDocType]} (${issued.certificateNo}) generated.`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Issuance Failed',
        description: (err as { message?: string })?.message || 'Could not issue document.',
      });
    } finally {
      setIssuingCert(false);
    }
  };

  const columns: DataColumn<AlumniStudentDto>[] = [
    {
      key: 'student',
      header: 'Student',
      render: (s) => (
        <button
          type="button"
          onClick={() => setRecordStudentId(s.id)}
          className="group flex items-center gap-2.5 text-left"
        >
          <Avatar src={s.photoUrl} name={s.fullName} size="sm" />
          <div>
            <p className="font-semibold text-[#0a3b54] group-hover:underline">{s.fullName}</p>
            <p className="font-mono text-[11px] text-slate-500">
              {s.admissionNo}
              {s.registrationNo ? ` · Reg ${s.registrationNo}` : ''}
            </p>
          </div>
        </button>
      ),
    },
    {
      key: 'batch',
      header: 'Admission / Batch',
      render: (s) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{s.batchName || '—'}</p>
          <p className="text-slate-500">Adm Year: {s.admissionYear ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'lastClass',
      header: 'Last Studied',
      render: (s) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">
            {s.lastClassName}
            {s.lastSectionName ? ` · ${s.lastSectionName}` : ''}
          </p>
          <p className="text-slate-500">
            {s.lastAcademicYear || '—'}
            {s.passedOutYear ? ` · Passed ${s.passedOutYear}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status & Portal',
      render: (s) => (
        <div className="space-y-1">
          <span
            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(s.status)}`}
          >
            {s.status}
          </span>
          {s.portalUsername && (
            <p className={`text-[10px] font-medium ${s.portalIsActive ? 'text-emerald-700' : 'text-slate-500'}`}>
              Login: {s.portalIsActive ? 'Active' : 'Disabled'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'leavingDate',
      header: 'Leaving Date',
      render: (s) => (
        <span className="text-xs text-slate-700">
          {s.leavingDate ? formatDateByMode(s.leavingDate, mode) : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRecordStudentId(s.id)}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <Eye className="h-3 w-3" />
            Record
          </button>
          <button
            type="button"
            onClick={() => setLifecycleTarget(s)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3 w-3" />
            Status
          </button>
          <button
            type="button"
            onClick={() => {
              setCertDocType(
                s.status === 'Transferred'
                  ? 'TransferCertificate'
                  : s.status === 'Graduated'
                    ? 'GraduationCertificate'
                    : 'CharacterCertificate',
              );
              setCertTarget(s);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-100"
          >
            <FileBadge className="h-3 w-3" />
            Certificate
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Alumni & Former Students"
      subtitle="Permanent registry of graduated, passed out, transferred, dropped out, and discontinued students"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowReports((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Archive className="h-4 w-4" />
            {showReports ? 'Hide Breakdown Reports' : 'View Reports'}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a3b54] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      }
    >
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total Former Students"
          value={String(stats?.counts.formerTotal ?? 0)}
          helperText={`${stats?.counts.active ?? 0} currently active`}
          icon={<Archive className="h-5 w-5" />}
        />
        <StatCard
          label="Graduated"
          value={String(stats?.counts.graduated ?? 0)}
          helperText="Completed full program"
          icon={<GraduationCap className="h-5 w-5" />}
        />
        <StatCard
          label="Passed Out"
          value={String(stats?.counts.passedOut ?? 0)}
          helperText={`${stats?.counts.completedLevel ?? 0} completed level`}
          icon={<Award className="h-5 w-5" />}
        />
        <StatCard
          label="Transferred Out"
          value={String(stats?.counts.transferred ?? 0)}
          helperText="With TC archive"
          icon={<ArrowUpRight className="h-5 w-5" />}
        />
        <StatCard
          label="Certificates Issued"
          value={String(stats?.certificates.totalIssued ?? 0)}
          helperText={`${stats?.certificates.validCount ?? 0} valid · ${stats?.certificates.reissuedCount ?? 0} reissued`}
          icon={<FileBadge className="h-5 w-5" />}
        />
      </div>

      {/* Expandable Breakdown Reports */}
      {showReports && stats && (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
              Batch-Wise Cohort Summary
            </h3>
            {stats.byBatch.length === 0 ? (
              <p className="text-xs text-slate-500">No batch statistics available yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5">Batch</th>
                      <th className="px-2.5 py-1.5 text-center">Total</th>
                      <th className="px-2.5 py-1.5 text-center">Active</th>
                      <th className="px-2.5 py-1.5 text-center">Grad</th>
                      <th className="px-2.5 py-1.5 text-center">Left</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.byBatch.map((b) => (
                      <tr key={b.label}>
                        <td className="px-2.5 py-1.5 font-medium text-slate-800">{b.label}</td>
                        <td className="px-2.5 py-1.5 text-center font-mono">{b.total}</td>
                        <td className="px-2.5 py-1.5 text-center text-emerald-700">{b.active}</td>
                        <td className="px-2.5 py-1.5 text-center text-blue-700">{b.graduated}</td>
                        <td className="px-2.5 py-1.5 text-center text-amber-700">
                          {b.transferred + b.discontinued}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
              Passed Out &amp; Class Completion
            </h3>
            {stats.classCompletion.length === 0 && stats.passedOutByYear.length === 0 ? (
              <p className="text-xs text-slate-500">No completion records yet.</p>
            ) : (
              <div className="space-y-3">
                {stats.passedOutByYear.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {stats.passedOutByYear.map((y) => (
                      <span
                        key={y.year}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800"
                      >
                        {y.year}: <strong>{y.count}</strong>
                      </span>
                    ))}
                  </div>
                )}
                {stats.classCompletion.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-2.5 py-1.5">Class</th>
                          <th className="px-2.5 py-1.5 text-center">Grad</th>
                          <th className="px-2.5 py-1.5 text-center">Transf</th>
                          <th className="px-2.5 py-1.5 text-center">Disc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.classCompletion.map((c) => (
                          <tr key={c.className}>
                            <td className="px-2.5 py-1.5 font-medium">{c.className}</td>
                            <td className="px-2.5 py-1.5 text-center">{c.graduated}</td>
                            <td className="px-2.5 py-1.5 text-center">{c.transferred}</td>
                            <td className="px-2.5 py-1.5 text-center">{c.discontinued}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
              Official Certificates by Type
            </h3>
            {stats.certificates.byType.length === 0 ? (
              <p className="text-xs text-slate-500">No certificates issued yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5">Document</th>
                      <th className="px-2.5 py-1.5 text-center">Valid</th>
                      <th className="px-2.5 py-1.5 text-center">Reissued</th>
                      <th className="px-2.5 py-1.5 text-center">Revoked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.certificates.byType.map((c) => (
                      <tr key={c.documentType}>
                        <td className="px-2.5 py-1.5 font-medium">
                          {CERTIFICATE_TYPE_LABELS[c.documentType] || c.documentType}
                        </td>
                        <td className="px-2.5 py-1.5 text-center text-emerald-700">{c.validCount}</td>
                        <td className="px-2.5 py-1.5 text-center text-slate-600">{c.supersededCount}</td>
                        <td className="px-2.5 py-1.5 text-center text-rose-700">{c.revokedCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Quick Status Chips + Multi-filter Panel */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('');
              resetPage();
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === ''
                ? 'border-[#0a3b54] bg-[#0a3b54] text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            All Former ({stats?.counts.formerTotal ?? 0})
          </button>
          {FORMER_STATUS_CHIPS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                resetPage();
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? 'border-[#3b82f6] bg-[#3b82f6] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SearchBar
            value={search}
            onChange={(val) => {
              setSearch(val);
              resetPage();
            }}
            placeholder="Search name, admission no, reg. no, guardian, or TC number..."
          />
          <FilterPanel
            filters={[
              {
                id: 'batch',
                label: 'Batch',
                value: batchId,
                onChange: (val) => {
                  setBatchId(val);
                  resetPage();
                },
                options: batches.map((b) => ({ value: b.id, label: `${b.name} (${b.admissionYear})` })),
              },
              {
                id: 'sortBy',
                label: 'Sort By',
                value: sortBy,
                onChange: (val) => setSortBy(val || 'leavingDate'),
                options: [
                  { value: 'leavingDate', label: 'Leaving Date' },
                  { value: 'name', label: 'Student Name' },
                  { value: 'admissionNo', label: 'Admission No' },
                  { value: 'passedOutYear', label: 'Passed Out Year' },
                  { value: 'admissionYear', label: 'Admission Year' },
                ],
              },
              {
                id: 'sortDir',
                label: 'Order',
                value: sortDir,
                onChange: (val) => setSortDir((val as 'asc' | 'desc') || 'desc'),
                options: [
                  { value: 'desc', label: 'Newest / Z-A' },
                  { value: 'asc', label: 'Oldest / A-Z' },
                ],
              },
            ]}
            onReset={resetAllFilters}
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="number"
            value={batchYear}
            onChange={(e) => {
              setBatchYear(e.target.value);
              resetPage();
            }}
            placeholder="Batch Year (e.g. 2022)"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          />
          <input
            type="text"
            value={academicYear}
            onChange={(e) => {
              setAcademicYear(e.target.value);
              resetPage();
            }}
            placeholder="Academic Year"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          />
          <input
            type="text"
            value={className}
            onChange={(e) => {
              setClassName(e.target.value);
              resetPage();
            }}
            placeholder="Last Class"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          />
          <input
            type="text"
            value={sectionName}
            onChange={(e) => {
              setSectionName(e.target.value);
              resetPage();
            }}
            placeholder="Section"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          />
          <input
            type="number"
            value={passedOutYear}
            onChange={(e) => {
              setPassedOutYear(e.target.value);
              resetPage();
            }}
            placeholder="Passed Out Year"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          />
          <input
            type="number"
            value={graduationYear}
            onChange={(e) => {
              setGraduationYear(e.target.value);
              resetPage();
            }}
            placeholder="Graduation Year"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadStudents()}
        emptyTitle="No former or alumni students match these filters"
        emptyDescription="When active students are marked Graduated, Passed Out, Transferred, Dropped Out, or Discontinued, they appear permanently here."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <AlumniHistoricalProfileModal
        studentId={recordStudentId}
        open={Boolean(recordStudentId)}
        onClose={() => setRecordStudentId(null)}
        onUpdated={() => {
          void loadStudents();
          void loadMeta();
        }}
      />

      <LifecycleTransitionModal
        open={Boolean(lifecycleTarget)}
        onClose={() => setLifecycleTarget(null)}
        student={
          lifecycleTarget
            ? {
                id: lifecycleTarget.id,
                fullName: lifecycleTarget.fullName,
                admissionNo: lifecycleTarget.admissionNo,
                registrationNo: lifecycleTarget.registrationNo,
                status: lifecycleTarget.status,
                className: lifecycleTarget.lastClassName || lifecycleTarget.className,
                sectionName: lifecycleTarget.lastSectionName || lifecycleTarget.sectionName,
                lastAcademicYear: lifecycleTarget.lastAcademicYear,
              }
            : null
        }
        onSuccess={(r) => {
          pushToast({
            variant: 'success',
            title: 'Lifecycle Updated',
            description: `Student marked ${r.status}${r.portalAccessDisabled ? ' (portal login deactivated).' : '.'}`,
          });
          void loadStudents();
          void loadMeta();
        }}
        onError={(msg) => pushToast({ variant: 'error', title: 'Update Failed', description: msg })}
      />

      <FormModal
        isOpen={Boolean(certTarget)}
        onClose={() => setCertTarget(null)}
        title={`Issue Official Certificate · ${certTarget?.fullName ?? ''}`}
        subtitle="Uses only verified, published examination records from the database."
      >
        <form onSubmit={(e) => void handleQuickIssueCert(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Document Type</label>
            <select
              value={certDocType}
              onChange={(e) => setCertDocType(e.target.value as CertificateDocumentType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              {CERT_TYPES.map((k) => (
                <option key={k} value={k}>
                  {CERTIFICATE_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Remarks (Optional)</label>
            <input
              type="text"
              value={certRemarks}
              onChange={(e) => setCertRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCertTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={issuingCert}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {issuingCert ? 'Issuing...' : 'Issue & Preview'}
            </button>
          </div>
        </form>
      </FormModal>

      <PrintableCertificateModal
        open={Boolean(previewCert)}
        onClose={() => setPreviewCert(null)}
        certificate={previewCert}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

/* ============================================================================
 * 2. STUDENT ACADEMIC HISTORY & PROMOTION PAGE (/admin/student-history)
 * ============================================================================ */

export function AdminStudentHistoryPage() {
  const { schoolSettings } = useAuth();
  const mode = schoolSettings.dateCalendarMode || 'AD';
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(12);

  const [rows, setRows] = useState<AcademicHistoryRecordDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [batches, setBatches] = useState<StudentBatchDto[]>([]);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [academicYear, setAcademicYear] = useState('');
  const [className, setClassName] = useState('');
  const [batchId, setBatchId] = useState('');
  const [enrollmentType, setEnrollmentType] = useState('');
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  // Promote Students Modal State
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [activeStudents, setActiveStudents] = useState<StudentDto[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [promoteSearch, setPromoteSearch] = useState('');
  const [prevAcademicYear, setPrevAcademicYear] = useState(schoolSettings.activeSessionName || '');
  const [newAcademicYear, setNewAcademicYear] = useState('');
  const [targetClassName, setTargetClassName] = useState('');
  const [targetSectionName, setTargetSectionName] = useState('A');
  const [promotionDate, setPromotionDate] = useState(new Date().toISOString().slice(0, 10));
  const [promoting, setPromoting] = useState(false);

  // Add/Snapshot History Modal State
  const [addOpen, setAddOpen] = useState(false);
  const [allStudentOptions, setAllStudentOptions] = useState<AlumniStudentDto[]>([]);
  const [snapStudentId, setSnapStudentId] = useState('');
  const [snapYear, setSnapYear] = useState(schoolSettings.activeSessionName || String(new Date().getFullYear()));
  const [snapClass, setSnapClass] = useState('');
  const [snapSection, setSnapSection] = useState('');
  const [snapType, setSnapType] = useState('Enrolled');
  const [snapAuto, setSnapAuto] = useState(true);
  const [snapLock, setSnapLock] = useState(false);
  const [snapRemarks, setSnapRemarks] = useState('');
  const [savingSnap, setSavingSnap] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await alumniService.listAcademicHistory({
        page,
        pageSize,
        search: debouncedSearch || undefined,
        academicYear: academicYear.trim() || undefined,
        className: className.trim() || undefined,
        batchId: batchId || undefined,
        enrollmentType: enrollmentType || undefined,
      });
      setRows(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setApiError((err as { message?: string })?.message || 'Failed to load academic history.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, debouncedSearch, academicYear, className, batchId, enrollmentType]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    void alumniService
      .listBatches()
      .then(setBatches)
      .catch(() => {});
  }, []);

  const openPromoteModal = async () => {
    setPromoteOpen(true);
    setSelectedStudentIds([]);
    setPrevAcademicYear(schoolSettings.activeSessionName || String(new Date().getFullYear()));
    try {
      const res = await studentsService.listStudents({ page: 1, pageSize: 200, status: 'Active' });
      setActiveStudents(res.items);
    } catch {
      setActiveStudents([]);
    }
  };

  const openAddSnapshotModal = async () => {
    setAddOpen(true);
    try {
      const res = await alumniService.listStudents({
        page: 1,
        pageSize: 200,
        includeActive: true,
        sortBy: 'name',
        sortDir: 'asc',
      });
      setAllStudentOptions(res.items);
    } catch {
      setAllStudentOptions([]);
    }
  };

  const filteredActiveStudents = useMemo(() => {
    const q = promoteSearch.trim().toLowerCase();
    if (!q) return activeStudents;
    return activeStudents.filter((s) =>
      `${s.firstName} ${s.lastName} ${s.admissionNo} ${s.className} ${s.sectionName}`.toLowerCase().includes(q),
    );
  }, [activeStudents, promoteSearch]);

  const handleToggleLock = async (record: AcademicHistoryRecordDto) => {
    try {
      await alumniService.setHistoryLock(record.id, !record.isLocked);
      pushToast({
        variant: 'success',
        title: record.isLocked ? 'Record Unlocked' : 'Record Locked',
        description: `${record.academicYear} · ${record.className} history updated.`,
      });
      void loadHistory();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Lock Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const handlePromoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStudentIds.length === 0) {
      pushToast({ variant: 'error', title: 'Select Students', description: 'Pick at least one student to promote.' });
      return;
    }
    setPromoting(true);
    try {
      const res = await alumniService.promoteStudents({
        studentIds: selectedStudentIds,
        previousAcademicYear: prevAcademicYear.trim(),
        newAcademicYear: newAcademicYear.trim() || undefined,
        targetClassName: targetClassName.trim(),
        targetSectionName: targetSectionName.trim() || undefined,
        promotionDate,
      });
      setPromoteOpen(false);
      pushToast({
        variant: 'success',
        title: 'Promotion Complete',
        description: `Promoted ${res.promotedCount} student(s) to ${res.targetClassName} · ${res.targetSectionName}. Previous class history locked permanently.`,
      });
      void loadHistory();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Promotion Failed',
        description: (err as { message?: string })?.message || 'Could not promote selected students.',
      });
    } finally {
      setPromoting(false);
    }
  };

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapStudentId) return;
    setSavingSnap(true);
    try {
      await alumniService.addAcademicHistory(snapStudentId, {
        academicYear: snapYear.trim(),
        className: snapClass.trim() || undefined,
        sectionName: snapSection.trim() || undefined,
        enrollmentType: snapType,
        autoSnapshot: snapAuto,
        isLocked: snapLock,
        remarks: snapRemarks.trim() || undefined,
      });
      setAddOpen(false);
      setSnapRemarks('');
      pushToast({
        variant: 'success',
        title: 'History Record Saved',
        description: 'Academic history entry permanently recorded.',
      });
      void loadHistory();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message || 'Could not save academic history.',
      });
    } finally {
      setSavingSnap(false);
    }
  };

  const columns: DataColumn<AcademicHistoryRecordDto>[] = [
    {
      key: 'student',
      header: 'Student',
      render: (r) => (
        <button
          type="button"
          onClick={() => r.studentId && setProfileStudentId(r.studentId)}
          className="group flex items-center gap-2.5 text-left"
        >
          <Avatar src={r.photoUrl} name={r.studentName || 'Student'} size="sm" />
          <div>
            <p className="font-semibold text-[#0a3b54] group-hover:underline">{r.studentName || '—'}</p>
            <p className="font-mono text-[11px] text-slate-500">{r.admissionNo || '—'}</p>
          </div>
        </button>
      ),
    },
    {
      key: 'yearClass',
      header: 'Academic Year / Class',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-800">{r.academicYear}</p>
          <p className="text-slate-600">
            {r.className}
            {r.sectionName ? ` · ${r.sectionName}` : ''}
            {r.rollNo ? ` (Roll ${r.rollNo})` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Event',
      render: (r) => (
        <div className="text-xs">
          <span className="font-medium text-slate-800">{r.enrollmentType}</span>
          {r.promotedToClass && (
            <p className="text-[11px] text-emerald-700">→ {r.promotedToClass}</p>
          )}
        </div>
      ),
    },
    {
      key: 'result',
      header: 'Performance',
      render: (r) => (
        <div className="text-xs">
          {r.percentage !== null ? (
            <p className="font-semibold text-slate-800">
              {r.percentage}% · {r.grade || '—'} {r.gpa !== null ? `(GPA ${r.gpa})` : ''}
            </p>
          ) : (
            <p className="text-slate-400">No published marks</p>
          )}
          <p className="text-slate-500">
            Attendance: {r.attendanceRate !== null ? `${r.attendanceRate}%` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'lock',
      header: 'Integrity Lock',
      render: (r) => (
        <button
          type="button"
          onClick={() => void handleToggleLock(r)}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
            r.isLocked
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          {r.isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
          {r.isLocked ? 'Locked' : 'Open'}
        </button>
      ),
    },
    {
      key: 'recorded',
      header: 'Recorded',
      render: (r) => (
        <span className="text-xs text-slate-600">
          {formatDateByMode(r.promotionDate || r.createdAt, mode)}
        </span>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Student Academic History & Promotions"
      subtitle="Permanent class-wise academic history archive and safe bulk student promotion"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void openAddSnapshotModal()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            Add / Snapshot Record
          </button>
          <button
            type="button"
            onClick={() => void openPromoteModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
          >
            <ArrowUpRight className="h-4 w-4" />
            Promote Students
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search student name, admission no, or class..."
        />
        <FilterPanel
          filters={[
            {
              id: 'batch',
              label: 'Batch',
              value: batchId,
              onChange: (val) => {
                setBatchId(val);
                resetPage();
              },
              options: batches.map((b) => ({ value: b.id, label: b.name })),
            },
            {
              id: 'enrollmentType',
              label: 'Event Type',
              value: enrollmentType,
              onChange: (val) => {
                setEnrollmentType(val);
                resetPage();
              },
              options: [
                { value: 'Admitted', label: 'Admitted' },
                { value: 'Enrolled', label: 'Enrolled' },
                { value: 'Promoted', label: 'Promoted' },
                { value: 'Completed', label: 'Completed' },
                { value: 'Graduated', label: 'Graduated' },
                { value: 'Transferred', label: 'Transferred' },
                { value: 'Dropped Out', label: 'Dropped Out' },
                { value: 'Discontinued', label: 'Discontinued' },
              ],
            },
          ]}
          onReset={() => {
            setSearch('');
            setAcademicYear('');
            setClassName('');
            setBatchId('');
            setEnrollmentType('');
            resetPage();
          }}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-lg">
        <input
          type="text"
          value={academicYear}
          onChange={(e) => {
            setAcademicYear(e.target.value);
            resetPage();
          }}
          placeholder="Filter by Academic Year"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
        />
        <input
          type="text"
          value={className}
          onChange={(e) => {
            setClassName(e.target.value);
            resetPage();
          }}
          placeholder="Filter by Class Name"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadHistory()}
        emptyTitle="No academic history entries yet"
        emptyDescription="History entries are created automatically during admission, promotions, and lifecycle updates, or via manual snapshot."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      {/* Bulk Promotion Modal */}
      <FormModal
        isOpen={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        title="Promote Active Students"
        subtitle="Archives and locks each student's current class history before moving them to the new class."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handlePromoteSubmit(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Previous Academic Year *</label>
              <input
                required
                type="text"
                value={prevAcademicYear}
                onChange={(e) => setPrevAcademicYear(e.target.value)}
                placeholder="e.g. 2081/2082"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">New Academic Year</label>
              <input
                type="text"
                value={newAcademicYear}
                onChange={(e) => setNewAcademicYear(e.target.value)}
                placeholder="e.g. 2082/2083"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Promotion Date *</label>
              <input
                required
                type="date"
                value={promotionDate}
                onChange={(e) => setPromotionDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Target Class *</label>
              <input
                required
                type="text"
                value={targetClassName}
                onChange={(e) => setTargetClassName(e.target.value)}
                placeholder="e.g. Grade 10"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Target Section</label>
              <input
                type="text"
                value={targetSectionName}
                onChange={(e) => setTargetSectionName(e.target.value)}
                placeholder="A"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                Select Students ({selectedStudentIds.length} selected)
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={promoteSearch}
                  onChange={(e) => setPromoteSearch(e.target.value)}
                  placeholder="Filter active students..."
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setSelectedStudentIds(filteredActiveStudents.map((s) => s.id))}
                  className="text-xs font-semibold text-[#3b82f6] hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStudentIds([])}
                  className="text-xs font-medium text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {filteredActiveStudents.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">No active students found.</p>
              ) : (
                filteredActiveStudents.map((s) => {
                  const checked = selectedStudentIds.includes(s.id);
                  return (
                    <label key={s.id} className="flex cursor-pointer items-center justify-between px-3 py-2 text-xs hover:bg-slate-50">
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedStudentIds((prev) =>
                              e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                            )
                          }
                          className="h-4 w-4 accent-[#0a3b54]"
                        />
                        <span className="font-medium text-slate-900">
                          {s.firstName} {s.lastName}
                        </span>
                        <span className="font-mono text-slate-500">{s.admissionNo}</span>
                      </span>
                      <span className="text-slate-500">
                        {s.className} · {s.sectionName} (Roll {s.rollNo})
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setPromoteOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={promoting || selectedStudentIds.length === 0}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {promoting ? 'Promoting...' : `Promote ${selectedStudentIds.length} Student(s)`}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Add / Snapshot History Modal */}
      <FormModal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add / Snapshot Academic History"
        subtitle="Record a permanent academic year entry with optional live marks & attendance snapshot."
      >
        <form onSubmit={(e) => void handleSaveSnapshot(e)} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Student *</label>
            <select
              required
              value={snapStudentId}
              onChange={(e) => {
                const id = e.target.value;
                setSnapStudentId(id);
                const found = allStudentOptions.find((s) => s.id === id);
                if (found) {
                  setSnapClass(found.lastClassName || found.className);
                  setSnapSection(found.lastSectionName || found.sectionName);
                }
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">Select student...</option>
              {allStudentOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.admissionNo}) — {s.status}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Academic Year *</label>
              <input
                required
                type="text"
                value={snapYear}
                onChange={(e) => setSnapYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Enrollment Event</label>
              <select
                value={snapType}
                onChange={(e) => setSnapType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Enrolled">Enrolled</option>
                <option value="Admitted">Admitted</option>
                <option value="Promoted">Promoted</option>
                <option value="Completed">Completed</option>
                <option value="Graduated">Graduated</option>
                <option value="Transferred">Transferred</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Class Name</label>
              <input
                type="text"
                value={snapClass}
                onChange={(e) => setSnapClass(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Section</label>
              <input
                type="text"
                value={snapSection}
                onChange={(e) => setSnapSection(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Remarks</label>
            <input
              type="text"
              value={snapRemarks}
              onChange={(e) => setSnapRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={snapAuto}
              onChange={(e) => setSnapAuto(e.target.checked)}
              className="h-4 w-4 accent-[#0a3b54]"
            />
            Auto-snapshot verified subjects, published exam marks &amp; attendance
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={snapLock}
              onChange={(e) => setSnapLock(e.target.checked)}
              className="h-4 w-4 accent-[#0a3b54]"
            />
            Lock record immediately after saving
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSnap}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {savingSnap ? 'Saving...' : 'Save History Entry'}
            </button>
          </div>
        </form>
      </FormModal>

      <AlumniHistoricalProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
        onUpdated={() => void loadHistory()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

/* ============================================================================
 * 3. CERTIFICATES & TRANSCRIPTS PAGE (/admin/certificates)
 * ============================================================================ */

export function AdminCertificatesPage() {
  const { schoolSettings } = useAuth();
  const mode = schoolSettings.dateCalendarMode || 'AD';
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(12);

  const [rows, setRows] = useState<StudentCertificateDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [documentType, setDocumentType] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [academicYear, setAcademicYear] = useState('');

  const [previewCert, setPreviewCert] = useState<CertificateDetailDto | null>(null);

  // Issue Modal State
  const [issueOpen, setIssueOpen] = useState(false);
  const [students, setStudents] = useState<AlumniStudentDto[]>([]);
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [studentId, setStudentId] = useState('');
  const [newDocType, setNewDocType] = useState<CertificateDocumentType>('AcademicTranscript');
  const [examinationId, setExaminationId] = useState('');
  const [certificateNo, setCertificateNo] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [certYear, setCertYear] = useState(schoolSettings.activeSessionName || '');
  const [remarks, setRemarks] = useState('');
  const [issuing, setIssuing] = useState(false);

  // Reissue Modal State
  const [reissueTarget, setReissueTarget] = useState<StudentCertificateDto | null>(null);
  const [reissueReason, setReissueReason] = useState('');
  const [reissueCertNo, setReissueCertNo] = useState('');
  const [reissuing, setReissuing] = useState(false);

  const loadCertificates = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await alumniService.listCertificates({
        page,
        pageSize,
        search: debouncedSearch || undefined,
        documentType: documentType || undefined,
        verificationStatus: verificationStatus || undefined,
        academicYear: academicYear.trim() || undefined,
      });
      setRows(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setApiError((err as { message?: string })?.message || 'Failed to load certificates.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, debouncedSearch, documentType, verificationStatus, academicYear]);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  const openIssueModal = async () => {
    setIssueOpen(true);
    setCertificateNo('');
    setRemarks('');
    setExaminationId('');
    setIssueDate(new Date().toISOString().slice(0, 10));
    try {
      const [stuRes, examRes] = await Promise.all([
        alumniService.listStudents({
          page: 1,
          pageSize: 200,
          includeActive: true,
          sortBy: 'name',
          sortDir: 'asc',
        }),
        examsService.listExaminations(),
      ]);
      setStudents(stuRes.items);
      setExams(examRes);
    } catch {
      // keep empty lists
    }
  };

  const handleOpenPreview = async (certId: string) => {
    try {
      const detail = await alumniService.getCertificate(certId);
      setPreviewCert(detail);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Preview Failed',
        description: (err as { message?: string })?.message || 'Could not load certificate details.',
      });
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) return;
    setIssuing(true);
    try {
      const issued = await alumniService.issueCertificate({
        studentId,
        documentType: newDocType,
        certificateNo: certificateNo.trim() || undefined,
        academicYear: certYear.trim() || undefined,
        examinationId: newDocType === 'ClassMarksheet' && examinationId ? examinationId : undefined,
        issueDate,
        remarks: remarks.trim() || undefined,
      });
      setIssueOpen(false);
      setPreviewCert(issued);
      void loadCertificates();
      pushToast({
        variant: 'success',
        title: 'Official Document Issued',
        description: `${CERTIFICATE_TYPE_LABELS[newDocType]} (${issued.certificateNo}) is ready to print.`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Issuance Blocked',
        description: (err as { message?: string })?.message || 'Could not issue official document.',
      });
    } finally {
      setIssuing(false);
    }
  };

  const handleReissue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reissueTarget) return;
    setReissuing(true);
    try {
      const next = await alumniService.reissueCertificate(reissueTarget.id, {
        reason: reissueReason.trim(),
        certificateNo: reissueCertNo.trim() || undefined,
      });
      setReissueTarget(null);
      setReissueReason('');
      setReissueCertNo('');
      setPreviewCert(next);
      void loadCertificates();
      pushToast({
        variant: 'success',
        title: 'Certificate Reissued',
        description: `Original marked Superseded. New document: ${next.certificateNo}.`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Reissue Failed',
        description: (err as { message?: string })?.message || 'Could not reissue certificate.',
      });
    } finally {
      setReissuing(false);
    }
  };

  const handleToggleStatus = async (cert: StudentCertificateDto) => {
    const nextStatus = cert.verificationStatus === 'Revoked' ? 'Valid' : 'Revoked';
    try {
      await alumniService.updateCertificateStatus(
        cert.id,
        nextStatus,
        nextStatus === 'Revoked' ? 'Revoked by School Admin' : 'Restored by School Admin',
      );
      pushToast({
        variant: 'success',
        title: `Certificate ${nextStatus}`,
        description: `${cert.certificateNo} status changed to ${nextStatus}.`,
      });
      void loadCertificates();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const columns: DataColumn<StudentCertificateDto>[] = [
    {
      key: 'certNo',
      header: 'Certificate No',
      render: (c) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{c.certificateNo}</p>
          {c.reissuedFromId && (
            <p className="text-[10px] text-amber-700">Reissued copy</p>
          )}
        </div>
      ),
    },
    {
      key: 'student',
      header: 'Student',
      render: (c) => (
        <div className="flex items-center gap-2">
          <Avatar src={c.photoUrl} name={c.studentName || 'Student'} size="sm" />
          <div>
            <p className="text-xs font-semibold text-slate-900">{c.studentName || '—'}</p>
            <p className="font-mono text-[11px] text-slate-500">{c.admissionNo || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'documentType',
      header: 'Document Type',
      render: (c) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{CERTIFICATE_TYPE_LABELS[c.documentType]}</p>
          <p className="text-slate-500">
            {c.className || '—'} {c.academicYear ? `· ${c.academicYear}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'issueDate',
      header: 'Issued',
      render: (c) => (
        <div className="text-xs">
          <p className="text-slate-800">{formatDateByMode(c.issueDate, mode)}</p>
          <p className="text-[11px] text-slate-500">by {c.issuedByName}</p>
        </div>
      ),
    },
    {
      key: 'verificationStatus',
      header: 'Status',
      render: (c) => (
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(c.verificationStatus)}`}>
          {c.verificationStatus}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (c) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleOpenPreview(c.id)}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <Printer className="h-3 w-3" />
            Preview / Print
          </button>
          {c.verificationStatus === 'Valid' && (
            <button
              type="button"
              onClick={() => {
                setReissueTarget(c);
                setReissueReason('');
                setReissueCertNo('');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Reissue
            </button>
          )}
          {c.verificationStatus !== 'Superseded' && (
            <button
              type="button"
              onClick={() => void handleToggleStatus(c)}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                c.verificationStatus === 'Revoked'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              {c.verificationStatus === 'Revoked' ? (
                <>
                  <ShieldCheck className="h-3 w-3" /> Restore
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3 w-3" /> Revoke
                </>
              )}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Certificates & Official Transcripts"
      subtitle="Issue, verify, print, and reissue official academic documents from verified school records"
      actions={
        <button
          type="button"
          onClick={() => void openIssueModal()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Issue Official Document
        </button>
      }
    >
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search certificate no, student name, or admission no..."
        />
        <FilterPanel
          filters={[
            {
              id: 'documentType',
              label: 'Document Type',
              value: documentType,
              onChange: (val) => {
                setDocumentType(val);
                resetPage();
              },
              options: CERT_TYPES.map((k) => ({ value: k, label: CERTIFICATE_TYPE_LABELS[k] })),
            },
            {
              id: 'verificationStatus',
              label: 'Status',
              value: verificationStatus,
              onChange: (val) => {
                setVerificationStatus(val);
                resetPage();
              },
              options: [
                { value: 'Valid', label: 'Valid' },
                { value: 'Superseded', label: 'Superseded' },
                { value: 'Revoked', label: 'Revoked' },
              ],
            },
          ]}
          onReset={() => {
            setSearch('');
            setDocumentType('');
            setVerificationStatus('');
            setAcademicYear('');
            resetPage();
          }}
        />
      </div>

      <div className="max-w-xs">
        <input
          type="text"
          value={academicYear}
          onChange={(e) => {
            setAcademicYear(e.target.value);
            resetPage();
          }}
          placeholder="Filter by Academic Year"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#3b82f6] focus:outline-none"
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadCertificates()}
        emptyTitle="No official certificates issued yet"
        emptyDescription="Generate verified academic transcripts, marksheets, character, transfer, provisional, or graduation certificates."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      {/* Issue Modal */}
      <FormModal
        isOpen={issueOpen}
        onClose={() => setIssueOpen(false)}
        title="Issue Official Academic Document"
        subtitle="Transcripts and marksheets strictly require verified published exam results."
      >
        <form onSubmit={(e) => void handleIssue(e)} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Student (Active or Former) *</label>
            <select
              required
              value={studentId}
              onChange={(e) => {
                setStudentId(e.target.value);
                const found = students.find((s) => s.id === e.target.value);
                if (found?.lastAcademicYear) setCertYear(found.lastAcademicYear);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">Select student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.admissionNo}) — {s.status}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Document Type *</label>
              <select
                value={newDocType}
                onChange={(e) => setNewDocType(e.target.value as CertificateDocumentType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {CERT_TYPES.map((k) => (
                  <option key={k} value={k}>
                    {CERTIFICATE_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Issue Date *</label>
              <input
                required
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            {newDocType === 'ClassMarksheet' && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Select Examination (Optional)</label>
                <select
                  value={examinationId}
                  onChange={(e) => setExaminationId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">All published examinations</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.examType})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Custom Certificate No</label>
              <input
                type="text"
                value={certificateNo}
                onChange={(e) => setCertificateNo(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Academic Year</label>
              <input
                type="text"
                value={certYear}
                onChange={(e) => setCertYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Remarks</label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIssueOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={issuing}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {issuing ? 'Generating...' : 'Issue & Preview'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Reissue Modal */}
      <FormModal
        isOpen={Boolean(reissueTarget)}
        onClose={() => setReissueTarget(null)}
        title={`Reissue Certificate · ${reissueTarget?.certificateNo ?? ''}`}
        subtitle="The previous copy is permanently preserved and marked Superseded."
      >
        <form onSubmit={(e) => void handleReissue(e)} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Reissue Reason *</label>
            <input
              required
              type="text"
              value={reissueReason}
              onChange={(e) => setReissueReason(e.target.value)}
              placeholder="e.g. Lost original copy / spelling correction"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">New Certificate No (Optional)</label>
            <input
              type="text"
              value={reissueCertNo}
              onChange={(e) => setReissueCertNo(e.target.value)}
              placeholder="Auto-generated if blank"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReissueTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reissuing}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {reissuing ? 'Reissuing...' : 'Confirm Reissue'}
            </button>
          </div>
        </form>
      </FormModal>

      <PrintableCertificateModal
        open={Boolean(previewCert)}
        onClose={() => setPreviewCert(null)}
        certificate={previewCert}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

/* ============================================================================
 * 4. BATCH & COHORT MANAGEMENT PAGE (/admin/batches)
 * ============================================================================ */

export function AdminBatchesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [batches, setBatches] = useState<StudentBatchDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StudentBatchDto | null>(null);
  const [batchCode, setBatchCode] = useState('');
  const [name, setName] = useState('');
  const [admissionYear, setAdmissionYear] = useState(String(new Date().getFullYear()));
  const [expectedGraduationYear, setExpectedGraduationYear] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'Active' | 'Completed' | 'Archived'>('Active');
  const [saving, setSaving] = useState(false);

  const [assignBatch, setAssignBatch] = useState<StudentBatchDto | null>(null);
  const [allStudents, setAllStudents] = useState<AlumniStudentDto[]>([]);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignIds, setAssignIds] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);

  const [progression, setProgression] = useState<BatchProgressionDto | null>(null);
  const [progressionOpen, setProgressionOpen] = useState(false);
  const [loadingProg, setLoadingProg] = useState(false);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const list = await alumniService.listBatches();
      setBatches(list);
    } catch (err) {
      setBatches([]);
      setApiError((err as { message?: string })?.message || 'Failed to load student batches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const openCreate = () => {
    setEditing(null);
    setBatchCode('');
    setName('');
    setAdmissionYear(String(new Date().getFullYear()));
    setExpectedGraduationYear('');
    setDescription('');
    setStatus('Active');
    setFormOpen(true);
  };

  const openEdit = (b: StudentBatchDto) => {
    setEditing(b);
    setBatchCode(b.batchCode);
    setName(b.name);
    setAdmissionYear(String(b.admissionYear));
    setExpectedGraduationYear(b.expectedGraduationYear ? String(b.expectedGraduationYear) : '');
    setDescription(b.description || '');
    setStatus(b.status);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        batchCode: batchCode.trim() || undefined,
        name: name.trim(),
        admissionYear: Number(admissionYear),
        expectedGraduationYear: expectedGraduationYear ? Number(expectedGraduationYear) : null,
        description: description.trim() || undefined,
        status,
      };
      if (editing) {
        await alumniService.updateBatch(editing.id, payload);
        pushToast({ variant: 'success', title: 'Batch Updated', description: `${payload.name} saved.` });
      } else {
        await alumniService.createBatch(payload);
        pushToast({ variant: 'success', title: 'Batch Created', description: `${payload.name} created.` });
      }
      setFormOpen(false);
      void loadBatches();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message || 'Could not save batch.',
      });
    } finally {
      setSaving(false);
    }
  };

  const openAssignModal = async (b: StudentBatchDto) => {
    setAssignBatch(b);
    setAssignIds([]);
    setAssignSearch('');
    try {
      const res = await alumniService.listStudents({
        page: 1,
        pageSize: 200,
        includeActive: true,
        sortBy: 'name',
        sortDir: 'asc',
      });
      setAllStudents(res.items);
    } catch {
      setAllStudents([]);
    }
  };

  const filteredAssignStudents = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    if (!q) return allStudents;
    return allStudents.filter((s) =>
      `${s.fullName} ${s.admissionNo} ${s.className} ${s.batchName || ''}`.toLowerCase().includes(q),
    );
  }, [allStudents, assignSearch]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignBatch || assignIds.length === 0) return;
    setAssigning(true);
    try {
      const res = await alumniService.assignStudentsToBatch(assignBatch.id, assignIds);
      setAssignBatch(null);
      pushToast({
        variant: 'success',
        title: 'Students Assigned',
        description: `Assigned ${res.updatedCount} student(s) to ${assignBatch.name}.`,
      });
      void loadBatches();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Assignment Failed',
        description: (err as { message?: string })?.message || 'Could not assign students.',
      });
    } finally {
      setAssigning(false);
    }
  };

  const openProgression = async (b: StudentBatchDto) => {
    setProgressionOpen(true);
    setProgression(null);
    setLoadingProg(true);
    try {
      const res = await alumniService.getBatchProgression(b.id);
      setProgression(res);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Load Failed',
        description: (err as { message?: string })?.message || 'Could not load cohort progression.',
      });
      setProgressionOpen(false);
    } finally {
      setLoadingProg(false);
    }
  };

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Batch & Cohort Management"
      subtitle="Track admission cohorts from enrollment through year-by-year progression to graduation"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Create Batch / Cohort
        </button>
      }
    >
      {apiError && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <span>{apiError}</span>
          <button type="button" onClick={() => void loadBatches()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading batches...
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <FolderKanban className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">No student batches created yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Create admission cohorts (e.g., Batch 2022–2026) to track progression and graduation rates.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
          >
            Create First Batch
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {batches.map((b) => (
            <div key={b.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] font-semibold text-slate-500">{b.batchCode}</p>
                    <h3 className="text-base font-bold text-slate-900">{b.name}</h3>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(b.status)}`}>
                    {b.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Admission Year: <strong className="text-slate-700">{b.admissionYear}</strong>
                  {b.expectedGraduationYear ? (
                    <> · Expected Graduation: <strong className="text-slate-700">{b.expectedGraduationYear}</strong></>
                  ) : null}
                </p>
                {b.description && <p className="mt-2 text-xs text-slate-600">{b.description}</p>}

                <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-[10px] text-slate-500">Total</p>
                    <p className="font-mono font-bold text-slate-900">{b.totalStudents}</p>
                  </div>
                  <div className="rounded-lg bg-emerald-50 p-2">
                    <p className="text-[10px] text-emerald-700">Active</p>
                    <p className="font-mono font-bold text-emerald-800">{b.activeStudents}</p>
                  </div>
                  <div className="rounded-lg bg-blue-50 p-2">
                    <p className="text-[10px] text-blue-700">Grad</p>
                    <p className="font-mono font-bold text-blue-800">{b.graduatedStudents}</p>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-2">
                    <p className="text-[10px] text-amber-700">Left</p>
                    <p className="font-mono font-bold text-amber-800">
                      {b.transferredStudents + b.discontinuedStudents}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => void openProgression(b)}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <History className="h-3.5 w-3.5" />
                  Progression
                </button>
                <button
                  type="button"
                  onClick={() => void openAssignModal(b)}
                  className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-100"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Assign Students
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(b)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Batch Modal */}
      <FormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Batch · ${editing.batchCode}` : 'Create Student Batch / Cohort'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Batch Name *</label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Batch 2022–2026"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Batch Code</label>
              <input
                type="text"
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Admission Year *</label>
              <input
                required
                type="number"
                value={admissionYear}
                onChange={(e) => setAdmissionYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Expected Graduation Year</label>
              <input
                type="number"
                value={expectedGraduationYear}
                onChange={(e) => setExpectedGraduationYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Cohort Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Active' | 'Completed' | 'Archived')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Active">Active</option>
                <option value="Completed">Completed</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Batch'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Assign Students Modal */}
      <FormModal
        isOpen={Boolean(assignBatch)}
        onClose={() => setAssignBatch(null)}
        title={`Assign Students to ${assignBatch?.name ?? ''}`}
        subtitle="Select active or former students to link with this admission cohort."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleAssignSubmit(e)} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={assignSearch}
              onChange={(e) => setAssignSearch(e.target.value)}
              placeholder="Search student name, admission no, or current batch..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <span className="shrink-0 text-xs font-semibold text-slate-600">
              {assignIds.length} selected
            </span>
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
            {filteredAssignStudents.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-500">No students found.</p>
            ) : (
              filteredAssignStudents.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center justify-between px-3 py-2 text-xs hover:bg-slate-50">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={assignIds.includes(s.id)}
                      onChange={(e) =>
                        setAssignIds((prev) =>
                          e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                        )
                      }
                      className="h-4 w-4 accent-[#0a3b54]"
                    />
                    <span className="font-medium text-slate-900">{s.fullName}</span>
                    <span className="font-mono text-slate-500">{s.admissionNo}</span>
                  </span>
                  <span className="text-slate-500">
                    {s.className} {s.batchName ? `· ${s.batchName}` : ''}
                  </span>
                </label>
              ))
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignBatch(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={assigning || assignIds.length === 0}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {assigning ? 'Assigning...' : `Assign ${assignIds.length} Student(s)`}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Progression Modal */}
      <FormModal
        isOpen={progressionOpen}
        onClose={() => setProgressionOpen(false)}
        title={progression ? `Cohort Progression · ${progression.batch.name}` : 'Cohort Progression'}
        subtitle={
          progression
            ? `${progression.batch.batchCode} · Admission Year ${progression.batch.admissionYear} · ${progression.students.length} student(s)`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {loadingProg ? (
          <div className="py-10 text-center text-xs text-slate-500">Loading cohort progression...</div>
        ) : !progression || progression.students.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            <Users className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            No students are assigned to this batch yet.
          </div>
        ) : (
          <div className="max-h-[65vh] space-y-2.5 overflow-y-auto pr-1">
            {progression.students.map((st) => (
              <div key={st.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={st.photoUrl} name={st.fullName} size="sm" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">{st.fullName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {st.admissionNo}
                        {st.registrationNo ? ` · Reg ${st.registrationNo}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600">Current/Last: {st.lastClassName || st.currentClass}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(st.status)}`}>
                      {st.status}
                    </span>
                  </div>
                </div>
                {st.progression.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {st.progression.map((step, i) => (
                      <span
                        key={`${st.id}-${step.academicYear}-${step.className}-${i}`}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                      >
                        <strong>{step.academicYear}</strong>: {step.className}
                        {step.sectionName ? ` · ${step.sectionName}` : ''}
                        {step.grade ? ` (${step.grade})` : ''}
                        <span className="ml-1 text-slate-400">[{step.enrollmentType}]</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </FormModal>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

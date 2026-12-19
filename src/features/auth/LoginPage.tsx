import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, Eye, EyeOff, HelpCircle, Lock, User, X } from 'lucide-react';
import { ROLE_PORTALS } from '../../lib/rbac';
import { getLastRoute, isSafeRoleRoute, peekPendingReturnPath } from '../../lib/routeMemory';
import { useAuth } from './AuthContext';
import classroomSlide from '../../assets/images/campus_slider_classroom_1797508768721.jpg';
import administrationSlide from '../../assets/images/campus_slider_administration_1797508765170.jpg';
import courtyardSlide from '../../assets/images/campus_slider_courtyard_1797508768184.jpg';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
  keepSignedIn: z.boolean(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const SLIDES = [
  {
    src: classroomSlide,
    alt: 'School library and study hall',
  },
  {
    src: administrationSlide,
    alt: 'School administration desk workspace',
  },
  {
    src: courtyardSlide,
    alt: 'School campus courtyard',
  },
];

export function LoginPage() {
  const { schoolSettings, login, user, isAuthenticated } = useAuth();
  const location = useLocation();
  const fromPath =
    (location.state as { from?: string } | null)?.from ?? peekPendingReturnPath();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: '',
      password: '',
      keepSignedIn: false,
    },
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      await login(values, fromPath);
    } catch (err) {
      const message =
        (err as { message?: string })?.message ||
        'Invalid username or password, or the authentication server is unavailable.';
      setServerError(message);
    }
  };

  if (isAuthenticated && user) {
    const target = isSafeRoleRoute(fromPath, user.role)
      ? fromPath
      : getLastRoute(user.role) || ROLE_PORTALS[user.role].homePath;
    return <Navigate to={target} replace />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] p-4">
      <div className="flex w-full max-w-[420px] flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_20px_35px_-8px_rgba(0,0,0,0.2)] md:max-w-[580px] md:rounded-[24px] md:shadow-[0_25px_40px_-12px_rgba(0,0,0,0.25)] lg:min-h-[580px] lg:max-w-[1100px] lg:flex-row">
        {/* Right Slider Pane: hidden on mobile <= 768px, stacked on top at md, right side at lg */}
        <div className="relative order-first hidden h-[220px] w-full overflow-hidden bg-[#0b1c2b] md:block lg:order-last lg:h-auto lg:flex-[1.2_1_55%]">
          {SLIDES.map((slide, idx) => (
            <img
              key={slide.src}
              src={slide.src}
              alt={slide.alt}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ease-in-out ${
                idx === currentSlide ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ))}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0a3b54]/15 via-transparent to-transparent"
          />
        </div>

        {/* Left Navy Login Pane (#0a3b54) */}
        <div className="flex flex-1 flex-col justify-center bg-[#0a3b54] px-7 py-8 text-white sm:px-8 sm:py-10 lg:flex-[1_1_45%]">
          <div className="mb-8 text-center">
            {schoolSettings.logoUrl ? (
              <div className="mx-auto mb-4 flex h-[80px] w-[80px] items-center justify-center overflow-hidden rounded-full border-2 border-white/20 bg-white p-1.5 shadow-[0_8px_20px_-6px_rgba(0,0,0,0.3)]">
                <img
                  src={schoolSettings.logoUrl}
                  alt={schoolSettings.schoolName}
                  className="h-full w-full rounded-full object-contain"
                />
              </div>
            ) : (
              <div className="mx-auto mb-4 flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#0f4b6b] shadow-[0_8px_20px_-6px_rgba(0,0,0,0.3)] transition-transform duration-200">
                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="text-[#7ab7f0]"
                >
                  <path
                    d="M12 3L2 8.5L12 14L22 8.5L12 3Z"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M6 11V16.5C6 18.2 8.7 20 12 20C15.3 20 18 18.2 18 16.5V11"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            )}

            <h1 className="text-[1.35rem] font-semibold tracking-[-0.02em] text-white">
              {schoolSettings.schoolName}
            </h1>
            {schoolSettings.portalTitle &&
              schoolSettings.portalTitle.toLowerCase() !== schoolSettings.schoolName.toLowerCase() && (
                <p className="mt-1 text-[0.8rem] font-medium tracking-[0.06em] text-[#7ab7f0] uppercase">
                  {schoolSettings.portalTitle}
                </p>
              )}
            <div className="mx-auto mt-3 h-[3px] w-[50px] rounded-[3px] bg-[#3b82f6] opacity-75" />
          </div>

          {serverError && (
            <div
              role="alert"
              className="mb-5 flex items-center gap-2.5 rounded-[12px] border border-[#fecaca] bg-[#fee2e2] px-4 py-3 text-[0.88rem] leading-[1.4] text-[#991b1b]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          <p className="mb-6 text-center text-[0.95rem] text-[#94a3b8]">
            Enter your account details below.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} noValidate autoComplete="off">
            <div className="mb-5">
              <label
                htmlFor="username"
                className="mb-2 block text-[0.7rem] font-semibold tracking-[0.06em] text-[#cbd5e1] uppercase"
              >
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-[15px] h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  placeholder="Enter Username"
                  {...register('username')}
                  className="w-full rounded-[12px] border border-[#334155] bg-[#1e293b] py-[0.9rem] pr-4 pl-[2.8rem] text-[0.95rem] text-white transition-colors placeholder:font-light placeholder:text-[#64748b] focus:border-[#3b82f6] focus:bg-[#0f172a] focus:outline-none focus:ring-3 focus:ring-[#3b82f6]/20"
                />
              </div>
              {errors.username && (
                <p className="mt-1.5 text-xs text-red-300" role="alert">
                  {errors.username.message}
                </p>
              )}
            </div>

            <div className="mb-4">
              <label
                htmlFor="password"
                className="mb-2 block text-[0.7rem] font-semibold tracking-[0.06em] text-[#cbd5e1] uppercase"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-[15px] h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter Password"
                  {...register('password')}
                  className="w-full rounded-[12px] border border-[#334155] bg-[#1e293b] py-[0.9rem] pr-11 pl-[2.8rem] text-[0.95rem] text-white transition-colors placeholder:font-light placeholder:text-[#64748b] focus:border-[#3b82f6] focus:bg-[#0f172a] focus:outline-none focus:ring-3 focus:ring-[#3b82f6]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-[#94a3b8] transition-colors hover:text-white focus:outline-none focus:ring-2 focus:ring-[#3b82f6]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1.5 text-xs text-red-300" role="alert">
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#cbd5e1]">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  {...register('keepSignedIn')}
                  className="h-4 w-4 rounded border-slate-500 accent-[#3b82f6]"
                />
                <span>Keep me signed in</span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotHelp(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#7ab7f0] transition-colors hover:text-white hover:underline"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-1 w-full rounded-[12px] border border-white/5 bg-[#3b82f6] py-[0.9rem] text-base font-semibold tracking-[0.02em] text-white transition-all duration-150 hover:bg-[#2563eb] active:scale-[0.98] disabled:opacity-60"
            >
              {isSubmitting ? 'Signing in...' : 'Login'}
            </button>
          </form>
        </div>
      </div>

      {showForgotHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Password reset help"
          onClick={() => setShowForgotHelp(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 text-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-[#0a3b54]">
                  <HelpCircle className="h-4 w-4" />
                </div>
                <h2 className="text-base font-semibold">Reset Your Password</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotHelp(false)}
                aria-label="Close help dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs leading-relaxed text-slate-600">
              <p>
                Accounts on this portal are managed directly by your institution for security.
              </p>
              <ul className="list-disc space-y-1 pl-4 text-slate-700">
                <li>
                  <strong>Students, Parents, Teachers, HR, Accounts & Exam Staff:</strong>{' '}
                  Please contact your <strong>School Admin</strong> to issue a temporary password
                  reset.
                </li>
                <li>
                  <strong>School Admin:</strong> Please contact the <strong>Super Admin</strong>{' '}
                  to reset your administrator login.
                </li>
              </ul>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                After signing in with a temporary password, you will be prompted to create a new
                personal password right away.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForgotHelp(false)}
              className="mt-5 w-full rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082f44]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

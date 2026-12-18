import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import type { SelectOption } from '../../types/common';

interface BaseFieldProps {
  label: string;
  id: string;
  error?: { message?: string };
  hint?: string;
  required?: boolean;
}

export function FormField({
  label,
  id,
  error,
  hint,
  required,
  registration,
  ...rest
}: BaseFieldProps &
  InputHTMLAttributes<HTMLInputElement> & {
    registration: UseFormRegisterReturn;
  }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      <input
        id={id}
        {...registration}
        {...rest}
        aria-invalid={Boolean(error)}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
            : 'border-slate-300 focus:border-[#3b82f6] focus:ring-blue-100'
        }`}
      />
      {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
      {error && (
        <p className="text-xs font-medium text-red-600" role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}

export function SelectField({
  label,
  id,
  error,
  options,
  placeholder = 'Select an option',
  required,
  registration,
  ...rest
}: BaseFieldProps &
  SelectHTMLAttributes<HTMLSelectElement> & {
    options: SelectOption[];
    placeholder?: string;
    registration: UseFormRegisterReturn;
  }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      <select
        id={id}
        {...registration}
        {...rest}
        aria-invalid={Boolean(error)}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
            : 'border-slate-300 focus:border-[#3b82f6] focus:ring-blue-100'
        }`}
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <p className="text-xs font-medium text-red-600" role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}

export function TextareaField({
  label,
  id,
  error,
  required,
  registration,
  ...rest
}: BaseFieldProps &
  TextareaHTMLAttributes<HTMLTextAreaElement> & {
    registration: UseFormRegisterReturn;
  }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      <textarea
        id={id}
        {...registration}
        {...rest}
        aria-invalid={Boolean(error)}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
            : 'border-slate-300 focus:border-[#3b82f6] focus:ring-blue-100'
        }`}
      />
      {error && (
        <p className="text-xs font-medium text-red-600" role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}

export function DatePickerField({
  label,
  id,
  error,
  required,
  registration,
  ...rest
}: BaseFieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
    registration: UseFormRegisterReturn;
  }) {
  return (
    <FormField
      id={id}
      label={label}
      type="date"
      error={error}
      required={required}
      registration={registration}
      {...rest}
    />
  );
}

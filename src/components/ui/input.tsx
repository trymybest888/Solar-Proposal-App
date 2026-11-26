import { cn } from "@/lib/utils";

/** label มาตรฐานของฟอร์ม (แสดงดอกจันเมื่อเป็นฟิลด์บังคับ) */
export function Label({
  htmlFor,
  children,
  required,
}: {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-medium text-slate-700">
      {children}
      {required ? <span className="ml-0.5 text-red-600">*</span> : null}
    </label>
  );
}

export function Input({
  className,
  invalid,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        "h-9 w-full rounded-lg border bg-white px-2.5 text-sm text-slate-900 shadow-sm transition-colors",
        "placeholder:text-slate-400 focus:ring-2 focus:ring-offset-0 focus:outline-none",
        invalid
          ? "border-red-400 focus:border-red-500 focus:ring-red-200"
          : "border-slate-300 focus:border-brand-400 focus:ring-brand-200",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  invalid,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={cn(
        "h-9 w-full rounded-lg border bg-white px-2 text-sm text-slate-900 shadow-sm transition-colors",
        "focus:ring-2 focus:ring-offset-0 focus:outline-none",
        invalid
          ? "border-red-400 focus:border-red-500 focus:ring-red-200"
          : "border-slate-300 focus:border-brand-400 focus:ring-brand-200",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-red-600">{message}</p>;
}

/** กลุ่มฟิลด์: label + input + คำใบ้ + ข้อความ error */
export function FormField({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      <div className="mt-1">{children}</div>
      {error ? <FieldError message={error} /> : null}
      {!error && hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

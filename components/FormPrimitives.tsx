"use client";

import React from "react";

export function inputClassName(hasError: boolean): string {
  return `w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 ${
    hasError
      ? "border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-200"
      : "border-slate-200 bg-white focus:border-indigo-500 focus:ring-indigo-100"
  }`;
}

interface SectionCardProps {
  letter: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function SectionCard({ letter, title, subtitle, children }: SectionCardProps) {
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm shadow-slate-200/50 sm:p-7">
      <div className="mb-6 flex items-start gap-3.5 border-b border-slate-100 pb-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-xs">
          {letter}
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

interface FieldWrapperProps {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

export function FieldWrapper({
  id,
  label,
  required,
  error,
  hint,
  className = "",
  children,
}: FieldWrapperProps) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

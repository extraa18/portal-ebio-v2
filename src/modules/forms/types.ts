import type { ServiceType } from "@/types";

export type FormFieldType =
  | "text"
  | "textarea"
  | "tel"
  | "nrp"
  | "date"
  | "time"
  | "url"
  | "radio-tiles"
  | "multi-tiles"
  | "checkbox"
  | "url-list";

export interface FormOptionItem {
  value: string;
  label: string;
  active?: boolean;
}

export interface FormFieldConfig {
  name: string;
  label: string;
  type: FormFieldType;
  step: number;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /** Settings key in `public.settings` supplying dynamic options (editable in Admin Panel) */
  dynamicOptionsKey?: string;
  staticOptions?: FormOptionItem[];
  /** Mandatory explicit PII marker for 6-month payload anonymization (DEC-009 / F-11) */
  isPii: boolean;
  /** Mandatory explicit decision whether non-PII metadata is safe on public /lacak/[code] (F-11) */
  publicSummary: boolean;
  /** Cross-form browser memory key (localStorage) for faster repeat submissions */
  rememberKey?: string;
  dateRule?: "not-past" | "any";
  /** Non-blocking warning threshold in Mon-Fri working days (e.g. 3 for Surat/Desain) */
  tightDeadlineWorkingDays?: number;
  tightDeadlineMessage?: string;
  /** Disables & makes field optional when another field matches a value */
  disabledWhen?: { field: string; equals: boolean | string };
  minLength?: number;
  maxLength?: number;
  autoComplete?: string;
  colSpan?: 1 | 2;
  /** Grouping section heading in formatted WhatsApp & Telegram messages */
  messageSection?: string;
  messageLabel?: string;
  hideInMessage?: boolean;
}

export interface FormStepConfig {
  title: string;
  description: string;
}

export interface ServiceFormConfig {
  service: Exclude<ServiceType, "inventaris">;
  slug: string;
  prefix: "SRT" | "DSN" | "KSL";
  title: string;
  unit: string;
  subtitle: string;
  submitLabel: string;
  titleField: string;
  departmentField?: string;
  dueDateField?: string;
  requesterNameField: string;
  requesterContactField: string;
  steps: FormStepConfig[];
  fields: FormFieldConfig[];
}

export type DynamicOptionsMap = Record<string, FormOptionItem[]>;

/**
 * Unified display model used by all 3 credential views:
 * - Card (summary): flat DisplayField[]
 * - Preview (acceptance modal): flat + structured DisplayField[]
 * - Detail (detail modal): grouped DisplaySection[]
 */

export interface DisplayFieldItem {
  label: string;
  value: string;
  /** Individual entries behind `value` when it is a joined list (e.g. power actions). */
  values?: string[];
  /** Every attribute of an object that is not a power (e.g. a compliant credential), in the order it is shown. */
  entries?: DisplayField[];
}

export interface DisplayField {
  label: string;
  value: string;
  /** The claim has no data: `value` is blank and the view shows a translated text instead. */
  empty?: boolean;
  /** For array-of-objects claims (e.g. powers), each item rendered as label/value. */
  structured?: DisplayFieldItem[];
}

export interface DisplaySection {
  section: string;
  fields: DisplayField[];
}
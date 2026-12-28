//todo these models will have to be updated to differientiate models by credential type

export interface VerifiableCredential {
  '@context': string[];
  id: string;
  type?: ExtendedCredentialType[];  
  lifeCycleStatus: LifeCycleStatus; 
  name?: string;
  description?: string;
  issuer: Issuer;
  validFrom: string;
  validUntil: string;
  credentialSubject: CredentialSubject;
  credentialStatus: CredentialStatus;
  credentialEncoded?: string;
  credentialFormat?: string;
  /** Server custody: id of the key of this attestation; with passkey custody, the id its salt is stored under. */
  holder_key_id?: string;
}

// Must match credential_configuration_id / vct advertised by the issuer metadata endpoint
export const CREDENTIAL_TYPES_ARRAY = [
  'LEARCredentialEmployee',
  'LEARCredentialMachine',
  'gx:LabelCredential',
  'learcredential.employee.w3c.4',
  'learcredential.employee.sd.1',
  'learcredential.machine.w3c.3',
  'learcredential.machine.sd.1',
  'gx.labelcredential.w3c.2',
  'urn:es.cgcom:doctorid:1',
  'eu.europa.ec.eudi.pid.1',
] as const;
export type CredentialType = typeof CREDENTIAL_TYPES_ARRAY[number];
export type ExtendedCredentialType =  'VerifiableCredential' | CredentialType;

export interface Issuer {
  id: string;
  organization?: string;
  organizationIdentifier?: string;
  country?: string;
  commonName?: string;
  serialNumber?: string;
}

export type CredentialSubject =
  | EmployeeCredentialSubject
  | LabelCredentialSubject
  | MachineCredentialSubject
  | DoctorIdCredentialSubject;


export interface LabelCredentialSubject {
  id: string;
  'gx:labelLevel': string;
  'gx:engineVersion': string;
  'gx:rulesVersion': string;
  'gx:compliantCredentials': CompliantCredentials[];
  'gx:validatedCriteria': string[];
}

export interface CompliantCredentials {
  id: string;
  type: string;
  'gx:digestSRI': string;
}

export interface MachineCredentialSubject {
  mandate: Mandate;
}

export interface EmployeeCredentialSubject  {
  mandate: Mandate;
}

export interface Mandate {
  id: string;
  mandatee: Mandatee;
  mandator: Mandator;
  power: Power[];
}

export interface Mandatee {
  id: string;
  employeeId?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  domain?: string;
  ipAddress?: string;
}

export interface Mandator {
  id?: string;
  organizationIdentifier: string;
  organization: string;
  commonName: string;
  email?: string;
  serialNumber: string;
  country: string;
}

export interface Power {
  id: string;
  type: string;
  domain: string;
  function: string;
  action: string | string[];
}

export interface CredentialStatus {
  id: string;
  type: string;
  statusPurpose: string;
  statusListIndex: string;
  statusListCredential: string;
}

export const LifeCycleStatuses = [
  'VALID',
  'ISSUED',
  'REVOKED',
  'EXPIRED',
] as const;

export type LifeCycleStatus = typeof LifeCycleStatuses[number];

export interface DoctorIdCredentialSubject {
  firstName: string;
  lastName: string;
  registrationNumber: string;
  nationalId: string;
  provincialBoard: string;
  specialty: string;
  email: string;
  country: string;
}


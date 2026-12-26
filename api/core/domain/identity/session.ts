export type IdentityClientType = "WEB" | "MOBILE" | "INTEGRATION";

export interface IdentityPrincipal {
  id: string;
  email: string;
  role: string;
  platformId?: string;
  municipalityId: string;
  secretariaIds: string[];
  unidadeIds: string[];
  clientType: IdentityClientType;
  scopes: string[];
  clientId?: string;
  tokenId?: string;
  authType?: "DEMO" | "LOCAL" | "INTEGRATION";
  mustChangePassword?: boolean;
  authVersion?: number;
  isPlatformAdmin?: boolean;
  credentialMunicipalityId?: string;
}

export interface IssuedIdentitySession {
  principal: IdentityPrincipal;
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
}

export interface DemoUserCredentials {
  email: string;
  password: string;
  role: string;
  clientType: "WEB" | "MOBILE";
}

export interface IntegrationClientCredentials {
  clientId: string;
  clientSecret: string;
}

export interface LoginAttemptStatus {
  allowed: boolean;
  retryAfterSeconds: number;
}

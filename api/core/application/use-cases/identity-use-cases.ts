import type {
  IdentityPrincipal,
  IdentityProvider,
} from "../ports/identity-provider";
import type {
  DemoUserCredentials,
  IntegrationClientCredentials,
} from "../../domain/identity/session";
import type { IdentityOperationsPort } from "../ports/identity-operations";
import type { InstitutionalIdentityOperationsPort } from "../ports/institutional-identity-store";
import type { OwnProfileUpdateInput } from "../ports/institutional-identity-store";

/** Casos de uso de identidade: a camada HTTP conhece esta aplicação, não o adapter. */
export class IdentityUseCases implements IdentityOperationsPort {
  constructor(
    private readonly identity: IdentityProvider,
    private readonly institutional?: InstitutionalIdentityOperationsPort,
  ) {}

  authenticateDemoUser(credentials: DemoUserCredentials) {
    return this.identity.authenticateDemoUser(credentials);
  }

  switchDemoUserRole(principal: IdentityPrincipal, role: string) {
    return this.identity.switchDemoUserRole(principal, role);
  }

  authenticateIntegrationClient(credentials: IntegrationClientCredentials) {
    return this.identity.authenticateIntegrationClient(credentials);
  }

  verifyAccessToken(token: string) {
    return this.identity.verifyAccessToken(token).then(async (principal) => {
      if (!principal || principal.authType !== "LOCAL") return principal;
      if (
        !this.institutional ||
        !(await this.institutional.isSessionCurrent(principal))
      )
        return null;
      return principal;
    });
  }

  revokeAccessToken(token: string) {
    return this.identity.revokeAccessToken(token);
  }

  revokeInstitutionalSession(principal: IdentityPrincipal) {
    if (!this.institutional || principal.authType !== "LOCAL")
      return Promise.resolve(false);
    return this.institutional.revokeSession(principal);
  }

  listInstitutionalUsers(municipalityId: string) {
    if (!this.institutional) return Promise.resolve([]);
    return this.institutional.listUsers(municipalityId);
  }

  configureInstitutionalEmail(
    actor: IdentityPrincipal,
    config: Parameters<
      InstitutionalIdentityOperationsPort["configureEmail"]
    >[1],
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.configureEmail(actor, config);
  }

  institutionalAppUrl(municipalityId: string) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.institutionalAppUrl(municipalityId);
  }

  configureInstitutionalAppUrl(actor: IdentityPrincipal, appUrl: string) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.configureInstitutionalAppUrl(actor, appUrl);
  }

  reissueInstitutionalTemporaryPassword(
    actor: IdentityPrincipal,
    userId: string,
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.reissueTemporaryPassword(actor, userId);
  }

  createInstitutionalUser(
    actor: IdentityPrincipal,
    input: Parameters<InstitutionalIdentityOperationsPort["createUser"]>[1],
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.createUser(actor, input);
  }

  updateInstitutionalUser(
    actor: IdentityPrincipal,
    userId: string,
    input: Parameters<InstitutionalIdentityOperationsPort["updateUser"]>[2],
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.updateUser(actor, userId, input);
  }

  setInstitutionalUserStatus(
    actor: IdentityPrincipal,
    userId: string,
    status: "ATIVO" | "INATIVO",
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.setUserStatus(actor, userId, status);
  }

  async authenticateInstitutionalUserByHost(
    input: Parameters<
      InstitutionalIdentityOperationsPort["authenticateByHost"]
    >[0],
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    const attempt =
      await this.institutional.authenticateByHostWithDiagnostics(input);
    if (!attempt.principal)
      return { session: null, failureReason: attempt.failureReason };
    return {
      session: await this.identity.issueSession(attempt.principal),
      failureReason: null,
    };
  }

  async changeFirstAccessPassword(
    input: Parameters<
      InstitutionalIdentityOperationsPort["changeFirstAccessPassword"]
    >[0],
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    const changed = await this.institutional.changeFirstAccessPassword(input);
    if (!changed) return null;
    const next = {
      ...input.principal,
      mustChangePassword: false,
      authVersion: (input.principal.authVersion ?? 0) + 1,
    };
    return this.identity.issueSession(next);
  }

  async getOwnInstitutionalProfile(principal: IdentityPrincipal) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    return this.institutional.getOwnProfile(principal);
  }

  async updateOwnInstitutionalProfile(
    principal: IdentityPrincipal,
    input: OwnProfileUpdateInput,
  ) {
    if (!this.institutional) throw new Error("INSTITUTIONAL_AUTH_UNAVAILABLE");
    const profile = await this.institutional.updateOwnProfile(principal, input);
    const session = await this.identity.issueSession({
      ...principal,
      authVersion: profile.authVersion,
    });
    return {
      name: profile.name,
      avatarReference: profile.avatarReference,
      session,
    };
  }
}

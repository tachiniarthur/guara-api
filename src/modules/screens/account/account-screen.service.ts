import { Injectable } from "@nestjs/common";
import { PlanLimitsService } from "@/common/plans";
import { Database } from "@/infra/database";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { ConnectionsService } from "@/modules/connections/connections.service";
import { InvestorProfileService } from "@/modules/investor-profile/investor-profile.service";
import { InboxService } from "@/modules/notifications/inbox.service";
import { UsersService } from "@/modules/users/users.service";
import type { ProfileScreenResponse, ShellResponse } from "@/shared/schemas";
import { toProfileScreen, toShell } from "./account-screen.mapper";

/** Quem está logado: o resumo do menu e a tela "Meu perfil". */
@Injectable()
export class AccountScreenService {
  constructor(
    private readonly database: Database,
    private readonly plans: PlanLimitsService,
    private readonly users: UsersService,
    private readonly connections: ConnectionsService,
    private readonly accounts: AccountsService,
    private readonly investorProfile: InvestorProfileService,
    private readonly inbox: InboxService,
  ) {}

  async getShell(userId: string): Promise<ShellResponse> {
    const [user, currentPlan, connections, unread] = await Promise.all([
      this.users.getMe(userId),
      this.plans.current(userId),
      this.database.withUser(userId, (tx) => this.connections.list(tx, userId)),
      this.inbox.unreadCount(userId),
    ]);
    return toShell({
      user,
      plan: currentPlan?.plan ?? null,
      connectionCount: connections.length,
      unreadNotifications: unread.count,
    });
  }

  async getProfile(userId: string, now = new Date()): Promise<ProfileScreenResponse> {
    const [user, currentPlan] = await Promise.all([
      this.users.getMe(userId),
      this.plans.current(userId, now),
    ]);
    // Sem plano, a pessoa só vê os dados da conta: o resto é bloqueado como nas outras rotas.
    if (!currentPlan) {
      return toProfileScreen({ user, plan: null, investor: null, banks: [], accounts: [] }, now);
    }
    const [{ profile }, banks] = await Promise.all([
      this.investorProfile.getCurrent(userId),
      this.database.withUser(userId, async (tx) => ({
        connections: await this.connections.list(tx, userId),
        balances: await this.accounts.balances(tx, userId),
      })),
    ]);
    return toProfileScreen(
      {
        user,
        plan: currentPlan.plan,
        investor: profile,
        banks: banks.connections,
        accounts: banks.balances?.accounts ?? [],
      },
      now,
    );
  }
}

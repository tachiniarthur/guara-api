import { Module } from "@nestjs/common";
import { OnboardingModule } from "@/modules/onboarding/onboarding.module";
import { InvestorProfileController } from "./investor-profile.controller";
import { InvestorProfileRepository } from "./investor-profile.repository";
import { InvestorProfileService } from "./investor-profile.service";

/** Questionário de suitability, perfil atual e alocação-alvo. */
@Module({
  imports: [OnboardingModule],
  controllers: [InvestorProfileController],
  providers: [InvestorProfileService, InvestorProfileRepository],
  exports: [InvestorProfileService],
})
export class InvestorProfileModule {}

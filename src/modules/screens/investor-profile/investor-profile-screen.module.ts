import { Module } from "@nestjs/common";
import { InvestorProfileModule } from "@/modules/investor-profile/investor-profile.module";
import { InvestorProfileScreenController } from "./investor-profile-screen.controller";
import { InvestorProfileScreenService } from "./investor-profile-screen.service";

@Module({
  imports: [InvestorProfileModule],
  controllers: [InvestorProfileScreenController],
  providers: [InvestorProfileScreenService],
})
export class InvestorProfileScreenModule {}

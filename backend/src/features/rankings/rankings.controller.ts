import { Controller, Get, Inject, Query, Req, UseGuards } from "@nestjs/common";
import { SessionGuard } from "../../shared/guards/session.guard";
import { RankingsService } from "./rankings.service";
import { parseRankingQuery } from "./rankings.dto";
@Controller("rankings")
@UseGuards(SessionGuard)
export class RankingsController {
  constructor(@Inject(RankingsService) private rankings: RankingsService) {}
  @Get("readers") readers(@Req() r: any, @Query() q: unknown) {
    return this.rankings.getBoard(
      r.principal,
      "readers",
      parseRankingQuery("readers", q),
    );
  }
  @Get("authors") authors(@Req() r: any, @Query() q: unknown) {
    return this.rankings.getBoard(
      r.principal,
      "authors",
      parseRankingQuery("authors", q),
    );
  }
  @Get("works") works(@Req() r: any, @Query() q: unknown) {
    return this.rankings.getBoard(
      r.principal,
      "works",
      parseRankingQuery("works", q),
    );
  }
}

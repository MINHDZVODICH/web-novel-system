import { Controller, Get, Inject, Query } from "@nestjs/common";
import { CatalogHomeService } from "./home.service";
@Controller("home")
export class HomeController {
  constructor(@Inject(CatalogHomeService) private home: CatalogHomeService) {}
  @Get() get(@Query() q: unknown) {
    return this.home.get(q);
  }
}

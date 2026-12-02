import { Module } from "@nestjs/common";
import { ListsController } from "./lists.controller";
import { ListsLoader } from "./lists.loader";
import { ListsService } from "./lists.service";

@Module({
  controllers: [ListsController],
  providers: [ListsLoader, ListsService],
  exports: [ListsService],
})
export class ListsModule {}

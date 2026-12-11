import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';

/** Global: tickets, fleet, incidents and reports all store files in R2. */
@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}

import { WorkObjectCleanupWorker } from "./work-object-cleanup.worker";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  SQSClient,
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from "@aws-sdk/client-sqs";
import { AppModule } from "../../app.module";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import { MediaReconcileService } from "./media-reconcile.service";
import { MediaCleanupService } from "./media-cleanup.service";
import { MediaResultConsumer } from "./media-result-consumer";
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule.register(), {
    logger: false,
  });
  const config = app.get<AppConfig>(APP_CONFIG);
  if (!config.mediaResultQueueUrl)
    throw new Error("MEDIA_RESULT_QUEUE_URL is required");
  const sqs = new SQSClient({ region: config.awsRegion, maxAttempts: 2 }),
    consumer = app.get(MediaResultConsumer);
  let stopping = false;
  process.on("SIGINT", () => {
    stopping = true;
  });
  process.on("SIGTERM", () => {
    stopping = true;
  });
  try {
    while (!stopping) {
      await app.get(MediaReconcileService).sweep(20);
      await app.get(MediaCleanupService).sweep(20);
      await app.get(WorkObjectCleanupWorker).runOnce({ limit: 20 });
      const response = await sqs.send(
        new ReceiveMessageCommand({
          QueueUrl: config.mediaResultQueueUrl,
          MaxNumberOfMessages: 10,
          WaitTimeSeconds: 20,
          VisibilityTimeout: 120,
        }),
      );
      for (const message of response.Messages || []) {
        if (!message.Body || !message.ReceiptHandle) continue;
        try {
          await consumer.processMessage(message.Body, async () => {
            await sqs.send(
              new DeleteMessageCommand({
                QueueUrl: config.mediaResultQueueUrl,
                ReceiptHandle: message.ReceiptHandle,
              }),
            );
          });
        } catch {
          console.error(
            "Media result failed; message retained for retry or DLQ.",
          );
        }
      }
    }
  } finally {
    await app.close();
  }
}
main().catch(() => {
  console.error("Media worker unavailable. Check server configuration.");
  process.exitCode = 1;
});

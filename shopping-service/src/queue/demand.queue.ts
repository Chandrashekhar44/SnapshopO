import { Queue } from "bullmq";
import { queueConnection } from "../redis";

export const demandQueue = new Queue("demandQueue", {
  connection: queueConnection,
  defaultJobOptions: {
    removeOnComplete: {
      age: 3600,
      count: 100,
    },
    removeOnFail: {
      age: 86400,
      count: 500,
    },
  },
});
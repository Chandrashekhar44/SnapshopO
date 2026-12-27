import { Worker } from "bullmq";
import { queueConnection } from "../redis";
import prisma from "../prisma";
import { notificationQueue } from "./notification.queue";

console.log("🔥 ORDER WORKER FILE LOADED");

console.log(
  "ORDER WORKER PID",
  process.pid
);

const worker = new Worker(
  "orderQueue",

  async (job) => {
    console.log(
      "🔥 ORDER WORKER RECEIVED JOB:",
      job.id,
      job.data
    );

    const {
      orderId,
      name,
      quantity,
      unitPrice,
      totalPrice,
      buyerId,
      buyerName,
      buyerPhone,
      sellerId,
    } = job.data;

    if (!orderId || !buyerId || !name || !sellerId) {
      throw new Error("Invalid job data");
    }

    const buyer = await prisma.buyer.findUnique({
      where: {
        id: buyerId,
      },
    });

    if (!buyer) {
      throw new Error(
        `Buyer ${buyerId} not found`
      );
    }

    const seller = await prisma.seller.findUnique({
      where: {
        id: sellerId,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!seller) {
      throw new Error(
        `Seller ${sellerId} not found`
      );
    }

    // Create notification job
    const notificationJob =
      await notificationQueue.add(
        "notification",
        {
          type: "ORDER",
          sellerUserId: seller.userId,
          orderId,
          productName: name,
          quantity: quantity ?? 1,
          unitPrice: unitPrice ?? null,
          totalPrice: totalPrice ?? null,
          buyerName: buyerName ?? "A customer",
          buyerPhone: buyerPhone ?? null,
        },
        {
          jobId: `order-${orderId}`,
        }
      );

    console.log(
      "📨 ORDER NOTIFICATION JOB CREATED:",
      {
        jobId: notificationJob.id,
        orderId,
        sellerUserId: seller.userId,
      }
    );

    console.log(
      `✅ Order ${orderId} processed`
    );

    return {
      orderId,
      sellerId: seller.id,
    };
  },

  {
    connection: queueConnection,
    concurrency: 2,
    drainDelay: 120,
    stalledInterval: 600000,
  }
);

worker.on("ready", () => {
  console.log("🟢 ORDER WORKER READY");
});

worker.on("completed", (job) => {
  console.log(
    "✅ ORDER JOB COMPLETED:",
    job.id
  );
});

worker.on("failed", (job, error) => {
  console.error(
    "❌ ORDER JOB FAILED:",
    job?.id,
    error
  );
});

worker.on("error", (error) => {
  console.error(
    "❌ ORDER WORKER ERROR:",
    error
  );
});

export default worker;
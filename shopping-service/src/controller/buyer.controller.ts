import { Request, Response } from "express";
import { OrderStatus } from "@prisma/client";
import prisma from "../prisma";

export const getBuyerOrders = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id as number | undefined;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const buyer = await prisma.buyer.findUnique({
      where: { userId },
      select: { id: true },
    });

    if (!buyer) {
      return res.status(403).json({ message: "Only buyers can view orders" });
    }

    const statusParam = (req.query.status as string | undefined)?.toUpperCase();

    if (
      statusParam &&
      !Object.values(OrderStatus).includes(statusParam as OrderStatus)
    ) {
      return res.status(400).json({
        message: `Invalid status. Use one of: ${Object.values(OrderStatus).join(", ")}`,
      });
    }

    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 10, 1),
      50
    );

    const where = {
      buyerId: buyer.id,
      ...(statusParam ? { status: statusParam as OrderStatus } : {}),
    };

    const [orders, total, grouped] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          quantity: true,
          price: true,
          status: true,
          createdAt: true,
          requestId: true,
          Seller: {
            select: {
              id: true,
              shopName: true,
              shopAddress: true,
            },
          },
          Request: {
            select: {
              id: true,
              productName: true,
              category: true,
            },
          },
          Conversation: {
            select: { id: true },
          },
        },
      }),

      prisma.order.count({ where }),

      prisma.order.groupBy({
        by: ["status"],
        where: { buyerId: buyer.id },
        _count: { _all: true },
      }),
    ]);

    const counts: Record<string, number> = { ALL: 0 };
    for (const s of Object.values(OrderStatus)) counts[s] = 0;

    for (const g of grouped) {
      counts[g.status] = g._count._all;
      counts.ALL += g._count._all;
    }

    return res.status(200).json({
      orders,
      counts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("getBuyerOrders error:", error);
    return res.status(500).json({ message: "Failed to fetch orders" });
  }
};
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getBuyerOrders = void 0;
const client_1 = require("@prisma/client");
const prisma_1 = __importDefault(require("../prisma"));
const getBuyerOrders = async (req, res) => {
    try {
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ message: "Unauthorized" });
        }
        const buyer = await prisma_1.default.buyer.findUnique({
            where: { userId },
            select: { id: true },
        });
        if (!buyer) {
            return res.status(403).json({ message: "Only buyers can view orders" });
        }
        const statusParam = req.query.status?.toUpperCase();
        if (statusParam &&
            !Object.values(client_1.OrderStatus).includes(statusParam)) {
            return res.status(400).json({
                message: `Invalid status. Use one of: ${Object.values(client_1.OrderStatus).join(", ")}`,
            });
        }
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
        const where = {
            buyerId: buyer.id,
            ...(statusParam ? { status: statusParam } : {}),
        };
        const [orders, total, grouped] = await Promise.all([
            prisma_1.default.order.findMany({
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
            prisma_1.default.order.count({ where }),
            prisma_1.default.order.groupBy({
                by: ["status"],
                where: { buyerId: buyer.id },
                _count: { _all: true },
            }),
        ]);
        const counts = { ALL: 0 };
        for (const s of Object.values(client_1.OrderStatus))
            counts[s] = 0;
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
    }
    catch (error) {
        console.error("getBuyerOrders error:", error);
        return res.status(500).json({ message: "Failed to fetch orders" });
    }
};
exports.getBuyerOrders = getBuyerOrders;

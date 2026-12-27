"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.completedOrders = exports.fulfillOrders = exports.getSellerDashboardStats = void 0;
const prisma_1 = __importDefault(require("../prisma"));
const ApiError_1 = __importDefault(require("../utils/ApiError"));
const getSellerDashboardStats = async (req, res) => {
    try {
        const userId = req.user.id;
        const seller = await prisma_1.default.seller.findUnique({
            where: { userId }
        });
        if (!seller) {
            return res.status(404).json({
                message: "Seller not found"
            });
        }
        // const cacheKey = `seller:stats:v2:${seller.id}`;
        // const cachedStats = await client.get(cacheKey);
        // if (cachedStats) {
        //   console.log("Returning dashboard stats from Redis");
        //   return res.status(200).json(JSON.parse(cachedStats));
        // }
        const [activeOrders, activeListings, completedOrderData, newOrders, completedOrders] = await Promise.all([
            prisma_1.default.order.findMany({
                where: {
                    sellerId: seller.id,
                    status: {
                        in: ["PENDING", "ACCEPTED", "PACKED", "SHIPPED"],
                    },
                },
                select: {
                    id: true,
                    name: true,
                    price: true,
                    quantity: true,
                    status: true,
                    createdAt: true,
                    buyerId: true,
                    requestId: true,
                    Buyer: {
                        select: {
                            id: true,
                            User: {
                                select: {
                                    id: true,
                                    username: true,
                                },
                            },
                        },
                    },
                },
                orderBy: {
                    createdAt: "desc",
                },
            }),
            prisma_1.default.product.count({
                where: { sellerId: seller.id },
            }),
            prisma_1.default.order.findMany({
                where: {
                    sellerId: seller.id,
                    status: "COMPLETED",
                },
                select: {
                    price: true,
                    quantity: true,
                },
            }),
            prisma_1.default.order.count({
                where: {
                    sellerId: seller.id,
                    status: { in: ["PENDING", "ACCEPTED"] },
                },
            }),
            prisma_1.default.order.count({
                where: {
                    sellerId: seller.id,
                    status: "COMPLETED",
                },
            }),
        ]);
        const totalRevenue = completedOrderData.reduce((sum, order) => sum + (order.price ?? 0), 0);
        const stats = {
            totalRevenue,
            activeListings,
            activeOrders,
            newOrders,
            completedOrders
        };
        // await client.set(
        //   cacheKey,
        //   JSON.stringify(stats),
        //   "EX",
        //   300
        // );
        return res.status(200).json(stats);
    }
    catch (error) {
        console.error("Seller dashboard stats error:", error);
        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
exports.getSellerDashboardStats = getSellerDashboardStats;
const fulfillOrders = async (req, res) => {
    try {
        const userId = req.user.id;
        const seller = await prisma_1.default.seller.findUnique({
            where: {
                userId,
            },
        });
        if (!seller) {
            return res.status(404).json({
                message: "Seller not found",
            });
        }
        console.log("User ID:", userId);
        console.log("Seller ID:", seller.id);
        const pending = await prisma_1.default.order.findMany({
            where: {
                sellerId: seller.id,
                status: "ACCEPTED",
            },
            include: {
                Buyer: {
                    include: {
                        User: {
                            select: {
                                username: true,
                            },
                        },
                    },
                },
            },
        });
        console.log("Orders:", pending);
        return res.status(200).json(pending);
    }
    catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Internal server error",
        });
    }
};
exports.fulfillOrders = fulfillOrders;
const completedOrders = async (req, res) => {
    try {
        const userId = req.user.id;
        if (!userId) {
            throw new ApiError_1.default(400, "UserId not found");
        }
        const seller = await prisma_1.default.seller.findUnique({
            where: {
                userId,
            },
        });
        if (!seller) {
            throw new ApiError_1.default(404, "Seller not found");
        }
        const completed = await prisma_1.default.order.findMany({
            where: {
                sellerId: seller.id,
                status: { in: ["COMPLETED", "CANCELLED"] },
            },
            include: {
                Buyer: {
                    include: {
                        User: {
                            select: {
                                username: true,
                            },
                        },
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
        });
        return res.status(200).json(completed);
    }
    catch (error) {
        console.error("COMPLETED ORDERS ERROR:", error);
        return res.status(500).json({
            message: "Internal server error",
        });
    }
};
exports.completedOrders = completedOrders;

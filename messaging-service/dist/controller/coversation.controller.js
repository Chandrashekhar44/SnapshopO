"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getConversationMessages = exports.findOrCreateConversation = exports.getUserThreads = void 0;
const client_1 = require("../prisma/client");
const getUserThreads = async (req, res) => {
    try {
        const userId = Number(req.params.sellerId);
        if (!req.user || req.user.id !== userId) {
            return res.status(403).json({
                message: "Forbidden",
            });
        }
        const conversations = await client_1.prisma.conversation.findMany({
            where: {
                members: {
                    some: {
                        userId,
                    },
                },
            },
            include: {
                messages: {
                    orderBy: {
                        createdAt: "asc",
                    },
                },
                members: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                username: true,
                                email: true,
                                Seller: {
                                    select: {
                                        id: true,
                                        shopName: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
            orderBy: {
                updatedAt: "desc",
            },
        });
        const threads = conversations.map((c) => {
            const otherUser = c.members.find((m) => m.userId !== userId)?.user;
            const unread = c.messages.filter((m) => !m.seen &&
                m.senderId !== userId).length;
            return {
                id: c.id,
                conversationId: c.id,
                name: c.isGroup
                    ? c.name
                    : otherUser?.username ??
                        "Unknown User",
                initials: (c.isGroup
                    ? c.name
                    : otherUser?.username)
                    ?.charAt(0)
                    .toUpperCase() ?? "U",
                preview: c.messages.length > 0
                    ? c.messages[c.messages.length - 1].text
                    : "",
                time: new Date(c.updatedAt).toLocaleTimeString(),
                unread,
                online: false,
                distanceLabel: "Nearby",
                sellerId: c.isGroup ? null : otherUser?.Seller?.id ?? null,
                members: c.members.map((m) => ({
                    id: m.user.id,
                    username: m.user.username,
                    sellerId: m.user.Seller?.id ?? null,
                })),
                messages: c.messages.map((m) => ({
                    id: m.id,
                    text: m.text,
                    senderId: m.senderId,
                    seen: m.seen,
                    role: m.senderId === userId ? "me" : "other",
                    time: new Date(m.createdAt).toLocaleTimeString(),
                })),
            };
        });
        return res.json(threads);
    }
    catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Failed to fetch conversations",
        });
    }
};
exports.getUserThreads = getUserThreads;
const findOrCreateConversation = async (req, res) => {
    try {
        const user1Id = Number(req.query.buyerId);
        const user2Id = Number(req.query.sellerId);
        if (!user1Id || !user2Id) {
            return res.status(400).json({
                message: "user1Id and user2Id are required",
            });
        }
        if (!req.user ||
            (req.user.id !== user1Id && req.user.id !== user2Id)) {
            return res.status(403).json({
                message: "Forbidden",
            });
        }
        const existingConversations = await client_1.prisma.conversation.findMany({
            where: {
                isGroup: false,
                members: {
                    some: {
                        userId: user1Id,
                    },
                },
            },
            include: {
                members: true,
                messages: {
                    orderBy: {
                        createdAt: "asc",
                    },
                },
            },
        });
        let conversation = existingConversations.find((c) => {
            const memberIds = c.members.map((m) => m.userId);
            return (memberIds.length === 2 &&
                memberIds.includes(user1Id) &&
                memberIds.includes(user2Id));
        });
        if (!conversation) {
            conversation =
                await client_1.prisma.conversation.create({
                    data: {
                        isGroup: false,
                        members: {
                            create: [
                                {
                                    userId: user1Id,
                                },
                                {
                                    userId: user2Id,
                                },
                            ],
                        },
                    },
                    include: {
                        members: true,
                        messages: {
                            orderBy: {
                                createdAt: "asc",
                            },
                        },
                    },
                });
        }
        return res.json(conversation);
    }
    catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Failed to find or create conversation",
        });
    }
};
exports.findOrCreateConversation = findOrCreateConversation;
const getConversationMessages = async (req, res) => {
    try {
        const conversationId = Number(req.params.id);
        const userId = Number(req.user?.id);
        if (!Number.isInteger(conversationId) || !Number.isInteger(userId)) {
            return res.status(400).json({
                message: "Invalid conversation ID",
            });
        }
        const membership = await client_1.prisma.conversationMember.findUnique({
            where: {
                conversationId_userId: {
                    conversationId,
                    userId,
                },
            },
            select: { id: true },
        });
        if (!membership) {
            return res.status(403).json({
                message: "Forbidden",
            });
        }
        console.log("M", userId);
        console.log("Marked seen:", conversationId, userId);
        await client_1.prisma.message.updateMany({
            where: {
                conversationId,
                senderId: {
                    not: userId,
                },
                seen: false,
            },
            data: {
                seen: true,
            },
        });
        const messages = await client_1.prisma.message.findMany({
            where: {
                conversationId,
            },
            include: {
                sender: {
                    select: {
                        id: true,
                        username: true,
                    },
                },
            },
            orderBy: {
                createdAt: "asc",
            },
        });
        return res.json(messages);
    }
    catch (error) {
        console.error(error);
        return res.status(500).json({
            message: "Failed to fetch messages",
        });
    }
};
exports.getConversationMessages = getConversationMessages;

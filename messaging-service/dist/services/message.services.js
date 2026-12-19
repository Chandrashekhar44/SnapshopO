"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.directChatHandler = exports.negotiationHandler = void 0;
const negotiationHandler = (io, socket) => {
    socket.on("join_order_room", ({ orderId }) => {
        if (!orderId)
            return;
        socket.join(`order:${orderId}`);
        console.log(`${socket.user.id} joined order:${orderId}`);
        io.to(`order:${orderId}`).emit("user_joined_order_room", {
            userId: socket.user.id,
        });
    });
    socket.on("send_bid_message", (data) => {
        if (!data?.orderId || !data?.text)
            return;
        const { orderId, text, price, } = data;
        io.to(`order:${orderId}`).emit("receive_bid_message", {
            senderId: socket.user.id,
            text,
            price,
            createdAt: new Date(),
        });
    });
    socket.on("select_seller", ({ sellerId, orderId }) => {
        if (!sellerId || !orderId)
            return;
        io.to(`user:${sellerId}`).emit("seller_selected", {
            orderId,
        });
        io.to(`order:${orderId}`).emit("order_closed", {
            sellerId,
        });
    });
};
exports.negotiationHandler = negotiationHandler;
const client_1 = require("../prisma/client");
async function isConversationMember(conversationId, userId) {
    if (!Number.isInteger(conversationId) || !Number.isInteger(userId)) {
        return false;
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
    return Boolean(membership);
}
const directChatHandler = (io, socket) => {
    socket.on("join_conversation", async ({ conversationId }, ack) => {
        const convId = Number(conversationId);
        const userId = Number(socket.user?.id);
        const allowed = await isConversationMember(convId, userId);
        if (!allowed) {
            socket.emit("socket_error", {
                message: "Unauthorized conversation access",
            });
            ack?.({ ok: false, error: "Unauthorized conversation access" });
            return;
        }
        socket.join(`conversation:${convId}`);
        console.log(`${userId} joined conversation:${convId}`);
        ack?.({ ok: true });
    });
    socket.on("send_private_message", async (data, ack) => {
        console.log("SOCKET RECEIVED FULL", data);
        const convId = Number(data?.conversationId);
        const userId = Number(socket.user?.id);
        const text = typeof data?.text === "string" ? data.text.trim() : "";
        const clientTempId = typeof data?.clientTempId === "string" ? data.clientTempId : undefined;
        if (!text || !Number.isInteger(convId) || convId <= 0) {
            ack?.({ ok: false, clientTempId, error: "Invalid message payload" });
            return;
        }
        try {
            const members = await client_1.prisma.conversationMember.findMany({
                where: { conversationId: convId },
                select: { userId: true },
            });
            const allowed = members.some((m) => m.userId === userId);
            if (!allowed) {
                socket.emit("socket_error", {
                    message: "Unauthorized conversation access",
                });
                ack?.({ ok: false, clientTempId, error: "Unauthorized conversation access" });
                return;
            }
            // Ensure sender is always in the conversation room (handles brand-new conversations)
            socket.join(`conversation:${convId}`);
            const [message] = await Promise.all([
                client_1.prisma.message.create({
                    data: {
                        conversationId: convId,
                        senderId: userId,
                        text,
                    },
                }),
                client_1.prisma.conversation.update({
                    where: { id: convId },
                    data: { lastMessage: text },
                }),
            ]);
            const payload = {
                id: message.id,
                conversationId: message.conversationId,
                senderId: message.senderId,
                text: message.text,
                createdAt: message.createdAt,
                seen: message.seen,
                clientTempId,
            };
            // Emit to the conversation room AND every member's personal room
            // Socket.IO deduplicates sockets that belong to multiple target rooms
            const targetRooms = [
                `conversation:${convId}`,
                ...members.map((m) => `user:${m.userId}`),
            ];
            io.to(targetRooms).emit("receive_private_message", payload);
            ack?.({ ok: true, message: payload, clientTempId });
        }
        catch (error) {
            console.error("Error saving message:", error);
            ack?.({ ok: false, clientTempId, error: "Failed to save message" });
        }
    });
};
exports.directChatHandler = directChatHandler;

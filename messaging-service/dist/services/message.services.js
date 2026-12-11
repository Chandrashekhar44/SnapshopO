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
    socket.on("join_conversation", async ({ conversationId }) => {
        const convId = Number(conversationId);
        const userId = Number(socket.user?.id);
        const allowed = await isConversationMember(convId, userId);
        if (!allowed) {
            socket.emit("socket_error", {
                message: "Unauthorized conversation access",
            });
            return;
        }
        socket.join(`conversation:${convId}`);
        console.log(`${userId} joined conversation:${convId}`);
    });
    socket.on("send_private_message", async (data) => {
        console.log("SOCKET RECEIVED FULL", data);
        const convId = Number(data?.conversationId);
        const userId = Number(socket.user?.id);
        const text = typeof data?.text === "string" ? data.text.trim() : "";
        if (!text)
            return;
        try {
            const allowed = await isConversationMember(convId, userId);
            if (!allowed) {
                socket.emit("socket_error", {
                    message: "Unauthorized conversation access",
                });
                return;
            }
            const message = await client_1.prisma.message.create({
                data: {
                    conversationId: convId,
                    senderId: userId,
                    text,
                },
            });
            console.log("socketwalaId", userId);
            await client_1.prisma.conversation.update({
                where: {
                    id: convId,
                },
                data: {
                    lastMessage: text,
                },
            });
            io.to(`conversation:${convId}`).emit("receive_private_message", {
                id: message.id,
                conversationId: message.conversationId,
                senderId: message.senderId,
                text: message.text,
                createdAt: message.createdAt,
                seen: message.seen,
            });
        }
        catch (error) {
            console.error("Error saving message:", error);
        }
    });
};
exports.directChatHandler = directChatHandler;

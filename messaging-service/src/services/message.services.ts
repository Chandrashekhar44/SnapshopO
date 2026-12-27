import { Server, Socket } from "socket.io";


export const negotiationHandler = (
  io: Server,
  socket: Socket
) => {

  socket.on(
    "join_order_room",
    ({ orderId }) => {
      if (!orderId) return;

      socket.join(
        `order:${orderId}`
      );

      console.log(
        `${socket.user.id} joined order:${orderId}`
      );

      io.to(
        `order:${orderId}`
      ).emit(
        "user_joined_order_room",
        {
          userId: socket.user.id,
        }
      );
    }
  );

  socket.on(
    "send_bid_message",
    (data) => {
      if (!data?.orderId || !data?.text) return;

      const {
        orderId,
        text,
        price,
      } = data;

      io.to(
        `order:${orderId}`
      ).emit(
        "receive_bid_message",
        {
          senderId: socket.user.id,
          text,
          price,
          createdAt: new Date(),
        }
      );
    }
  );

  socket.on(
    "select_seller",
    ({ sellerId, orderId }) => {
      if (!sellerId || !orderId) return;

      io.to(
        `user:${sellerId}`
      ).emit(
        "seller_selected",
        {
          orderId,
        }
      );

      io.to(
        `order:${orderId}`
      ).emit(
        "order_closed",
        {
          sellerId,
        }
      );
    }
  );
};



import { prisma } from "../prisma/client";

async function isConversationMember(
  conversationId: number,
  userId: number
): Promise<boolean> {
  if (!Number.isInteger(conversationId) || !Number.isInteger(userId)) {
    return false;
  }

  const membership = await prisma.conversationMember.findUnique({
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

export const directChatHandler = (
  io: Server,
  socket: Socket
) => {

  socket.on(
    "join_conversation",
    async ({ conversationId }, ack?: (res: { ok: boolean; error?: string }) => void) => {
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
    }
  );

  
socket.on("send_private_message", async (data, ack?) => {
  const convId = Number(data?.conversationId);
  const userId = Number(socket.user?.id);
  const text =
    typeof data?.text === "string" ? data.text.trim() : "";

  const rawClientTempId = data?.clientTempId;

  if (
    rawClientTempId !== undefined &&
    (
      typeof rawClientTempId !== "string" ||
      rawClientTempId.trim().length === 0 ||
      rawClientTempId.length > 128
    )
  ) {
    ack?.({ ok: false, error: "Invalid clientTempId" });
    return;
  }

  const clientTempId =
    typeof rawClientTempId === "string"
      ? rawClientTempId
      : undefined;

  if (
    !text ||
    !Number.isInteger(convId) ||
    convId <= 0 ||
    !Number.isInteger(userId) ||
    userId <= 0
  ) {
    ack?.({
      ok: false,
      clientTempId,
      error: "Invalid message payload",
    });
    return;
  }

  try {
    const members = await prisma.conversationMember.findMany({
      where: { conversationId: convId },
      select: { userId: true },
    });

    const allowed = members.some(
      (member) => member.userId === userId
    );

    if (!allowed) {
      socket.emit("socket_error", {
        message: "Unauthorized conversation access",
      });

      ack?.({
        ok: false,
        clientTempId,
        error: "Unauthorized conversation access",
      });
      return;
    }

    socket.join(`conversation:${convId}`);

    let message;

    if (clientTempId) {
      const uniqueWhere = {
        conversationId: convId,
        senderId: userId,
        clientTempId,
      };

      try {
        message = await prisma.$transaction(async (tx) => {
          const existing = await tx.message.findFirst({
            where: uniqueWhere,
          });

          if (existing) {
            return existing;
          }

          const created = await tx.message.create({
            data: {
              conversationId: convId,
              senderId: userId,
              text,
              clientTempId,
            },
          });

          await tx.conversation.update({
            where: { id: convId },
            data: { lastMessage: text },
          });

          return created;
        });
      } catch (error: any) {
        if (error?.code !== "P2002") {
          throw error;
        }

        message = await prisma.message.findFirst({
          where: uniqueWhere,
        });

        if (!message) {
          throw error;
        }
      }
    } else {
      message = await prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: {
            conversationId: convId,
            senderId: userId,
            text,
          },
        });

        await tx.conversation.update({
          where: { id: convId },
          data: { lastMessage: text },
        });

        return created;
      });
    }

    const payload = {
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      text: message.text,
      createdAt: message.createdAt,
      seen: message.seen,
      clientTempId,
    };

    const targetRooms = [
      `conversation:${convId}`,
      ...members.map((member) => `user:${member.userId}`),
    ];

    io.to(targetRooms).emit(
      "receive_private_message",
      payload
    );

    ack?.({
      ok: true,
      message: payload,
      clientTempId,
    });
  } catch (error) {
    console.error("Error saving message:", error);

    ack?.({
      ok: false,
      clientTempId,
      error: "Failed to save message",
    });
  }
});

};
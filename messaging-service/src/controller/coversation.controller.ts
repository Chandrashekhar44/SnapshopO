
import { Request, Response } from "express";
import { prisma } from "../prisma/client";

const parseId = (value: unknown): number | null => {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  return id;
};

export const getUserThreads = async (
  req: Request,
  res: Response
) => {
  try {
    const userId = parseId(req.params.sellerId);
    const authenticatedUserId = parseId(req.user?.id);

    if (!userId) {
      return res.status(400).json({
        message: "Invalid seller ID",
      });
    }

    if (!authenticatedUserId || authenticatedUserId !== userId) {
      return res.status(403).json({
        message: "Forbidden",
      });
    }

    const conversations = await prisma.conversation.findMany({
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
      const otherUser = c.members.find(
        (m) => m.userId !== userId
      )?.user;

      const unread = c.messages.filter(
        (m) => !m.seen && m.senderId !== userId
      ).length;

      const name = c.isGroup
        ? c.name
        : otherUser?.username ?? "Unknown User";

      const lastMessage = c.messages[c.messages.length - 1];

      return {
        id: c.id,
        conversationId: c.id,

        name,

        initials: name?.charAt(0).toUpperCase() ?? "U",

        preview: lastMessage?.text ?? "",

        time: new Date(c.updatedAt).toLocaleTimeString(),

        unread,

        online: false,

        distanceLabel: "Nearby",

        sellerId: c.isGroup
          ? null
          : otherUser?.Seller?.id ?? null,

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

    return res.status(200).json(threads);
  } catch (error) {
    console.error("GET USER THREADS ERROR:", error);

    return res.status(500).json({
      message: "Failed to fetch conversations",
    });
  }
};

export const findOrCreateConversation = async (
  req: Request,
  res: Response
) => {
  try {
    const buyerId = parseId(req.query.buyerId);
    const sellerId = parseId(req.query.sellerId);
    const authenticatedUserId = parseId(req.user?.id);

    if (!buyerId || !sellerId) {
      return res.status(400).json({
        message: "Valid buyerId and sellerId are required",
      });
    }

    if (buyerId === sellerId) {
      return res.status(400).json({
        message: "Buyer and seller cannot be the same user",
      });
    }

    if (
      !authenticatedUserId ||
      (authenticatedUserId !== buyerId &&
        authenticatedUserId !== sellerId)
    ) {
      return res.status(403).json({
        message: "Forbidden",
      });
    }

    const existingConversations =
      await prisma.conversation.findMany({
        where: {
          isGroup: false,
          members: {
            some: {
              userId: buyerId,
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

    const existingConversation = existingConversations.find(
      (conversation) => {
        const memberIds = conversation.members.map(
          (member) => member.userId
        );

        return (
          memberIds.length === 2 &&
          memberIds.includes(buyerId) &&
          memberIds.includes(sellerId)
        );
      }
    );

    if (existingConversation) {
      return res.status(200).json(existingConversation);
    }

    const conversation = await prisma.conversation.create({
      data: {
        isGroup: false,
        members: {
          create: [
            {
              userId: buyerId,
            },
            {
              userId: sellerId,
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

    return res.status(201).json(conversation);
  } catch (error) {
    console.error("FIND OR CREATE CONVERSATION ERROR:", error);

    if (error && typeof error === "object" && "code" in error) {
      console.error("PRISMA ERROR CODE:", error.code);

      if ("meta" in error) {
        console.error("PRISMA ERROR META:", error.meta);
      }
    }

    return res.status(500).json({
      message: "Failed to find or create conversation",
    });
  }
};

export const getConversationMessages = async (
  req: Request,
  res: Response
) => {
  try {
    const conversationId = parseId(req.params.id);
    const userId = parseId(req.user?.id);

    if (!conversationId || !userId) {
      return res.status(400).json({
        message: "Invalid conversation ID or user ID",
      });
    }

    const membership = await prisma.conversationMember.findUnique({
      where: {
        conversationId_userId: {
          conversationId,
          userId,
        },
      },
      select: {
        id: true,
      },
    });

    if (!membership) {
      return res.status(403).json({
        message: "Forbidden",
      });
    }

    await prisma.message.updateMany({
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

    const messages = await prisma.message.findMany({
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

    return res.status(200).json(messages);
  } catch (error) {
    console.error("GET CONVERSATION MESSAGES ERROR:", error);

    return res.status(500).json({
      message: "Failed to fetch messages",
    });
  }
};

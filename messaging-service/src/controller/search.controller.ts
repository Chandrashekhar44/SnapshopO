
import { Request, Response } from "express";
import { prisma } from "../prisma/client";
import ApiError from "../utils/ApiError";
import asyncHandler from "../utils/asyncHandler";
import ApiResponse from "../utils/ApiResponse";

export const searchUsers = asyncHandler(
  async (req: Request, res: Response) => {
    const search = String(req.query.search || "").trim();

    const requestedPage = Number(req.query.page) || 1;
    const requestedLimit = Number(req.query.limit) || 10;

    if (!search) {
      throw new ApiError(
        400,
        "Search query is required"
      );
    }

    if (
      !Number.isInteger(requestedPage) ||
      requestedPage < 1 ||
      !Number.isInteger(requestedLimit) ||
      requestedLimit < 1
    ) {
      throw new ApiError(
        400,
        "Invalid pagination parameters"
      );
    }

    const page = requestedPage;
    const limit = Math.min(requestedLimit, 50);
    const skip = (page - 1) * limit;

    const where = {
      OR: [
        {
          username: {
            contains: search,
            mode: "insensitive" as const,
          },
        },
        {
          email: {
            contains: search,
            mode: "insensitive" as const,
          },
        },
      ],
    };

    const [users, totalUsers] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          createdAt: true,
        },
        skip,
        take: limit,
        orderBy: {
          createdAt: "desc",
        },
      }),

      prisma.user.count({
        where,
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(
        200,
        {
          users,
          pagination: {
            total: totalUsers,
            page,
            limit,
            totalPages: Math.ceil(totalUsers / limit),
          },
        },
        "Users fetched successfully"
      )
    );
  }
);

import asynchandler from '../utils/asyncHandler';
import ApiError from '../utils/ApiError';
import {generateSessionId} from '../utils/userFunction';
import {prisma} from '../index';
import ApiResponse from '../utils/ApiResponse'
import bcrypt from 'bcryptjs';
import {generateAccessToken} from '../utils/userFunction'
import { generateRefreshToken } from '../utils/userFunction';
import {client} from "../config/redis.config";
import jwt from 'jsonwebtoken'
import { deleteRefreshSession, getRefreshSession, saveRefreshSession } from '../utils/session';
import { accessCookieOptions, refreshCookieOptions } from '../config/cookies';
import crypto from "crypto";





interface RefreshPayload extends jwt.JwtPayload {
  id: number;
  sessionId: string;
}


const hashToken = (token: string) => {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
};


export const refreshTokenHandler = asynchandler(async (req, res) => {

  const refreshToken = req.cookies?.refreshToken;


  if (!refreshToken) {
    console.log("No refresh token found in cookies");
    throw new ApiError(401, "Unauthorized");
  }

 

  let decoded: RefreshPayload;

  try {

    decoded = jwt.verify(
      refreshToken,
      process.env.REFRESH_TOKEN_SECRET!
    ) as RefreshPayload;


  } catch (error) {
    console.log("JWT verification failed");
    console.log(error);

    throw new ApiError(
      401,
      "Refresh token expired or invalid"
    );
  }


  console.log("3. Checking session in Redis...");

  const storedHash = await getRefreshSession(
    decoded.id,
    decoded.sessionId
  );

  console.log("Stored hash exists:", !!storedHash);

  if (!storedHash) {
    console.log("Session not found in Redis");

    throw new ApiError(
      401,
      "Session not found"
    );
  }


  console.log("4. Comparing refresh token hash...");

  const incomingHash = hashToken(refreshToken);

  console.log(
    "Incoming Hash:",
    incomingHash.substring(0, 20) + "..."
  );

  console.log(
    "Stored Hash:",
    storedHash.substring(0, 20) + "..."
  );


  if (incomingHash !== storedHash) {
    console.log("Hash mismatch - deleting session");

    await deleteRefreshSession(
      decoded.id,
      decoded.sessionId
    );

    throw new ApiError(
      401,
      "Invalid session"
    );
  }




  const user = await prisma.user.findUnique({
    where: {
      id: decoded.id,
    },
  });

  console.log("User found:", !!user);

  if (!user) {
    console.log("User does not exist, deleting session");

    await deleteRefreshSession(
      decoded.id,
      decoded.sessionId
    );

    throw new ApiError(
      401,
      "User not found"
    );
  }

  console.log("User:", {
    id: user.id,
    email: user.email,
    role: user.role,
  });


  console.log("6. Rotating refresh session...");

  await deleteRefreshSession(
    user.id,
    decoded.sessionId
  );

  console.log("Old session deleted");


  const newSessionId = generateSessionId();



  const newRefreshToken = generateRefreshToken(
    user,
    newSessionId
  );

  const newHash = hashToken(newRefreshToken);


  await saveRefreshSession(
    user.id,
    newSessionId,
    newHash
  );


  const newAccessToken = generateAccessToken(user);




  return res
    .status(200)
    .cookie(
      "accessToken",
      newAccessToken,
      accessCookieOptions
    )
    .cookie(
      "refreshToken",
      newRefreshToken,
      refreshCookieOptions
    )
    .json(
      new ApiResponse(
        200,
        {},
        "Token refreshed successfully"
      )
    );
});

export const signup = asynchandler(async (req, res) => {
  const {
    username,
    email,
    address,
    password,
    category,
    role,
    latitude,
    longitude,
    phone,
  } = req.body;

  if (!username || !email || !address || !password || !category || !role) {
    throw new ApiError(400, "All fields are required");
  }

  if (latitude == null || longitude == null) {
    throw new ApiError(400, "Enable location access");
  }

  const trimmedPhone = typeof phone === "string" ? phone.trim() : "";
  if (trimmedPhone && trimmedPhone.replace(/\D/g, "").length < 7) {
    throw new ApiError(400, "Enter a valid mobile number");
  }

  const existedUser = await prisma.user.findFirst({
    where: {
      OR: [{ email }, { username }],
    },
  });

  if (existedUser) {
    throw new ApiError(400, "User already exists");
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const runSignupTx = async (includeUserPhone: boolean) =>
    prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          username,
          email,
          address,
          password: hashedPassword,
          category,
          role,
          latitude,
          longitude,
          ...(includeUserPhone && trimmedPhone ? { phone: trimmedPhone } : {}),
        },
      });

      if (role === "SELLER") {
        await tx.seller.create({
          data: {
            shopName: createdUser.username,
            shopAddress: createdUser.address,
            latitude: createdUser.latitude,
            longitude: createdUser.longitude,
            shopCategory: createdUser.category,
            userId: createdUser.id,
            ...(trimmedPhone ? { phone: trimmedPhone } : {}),
          },
        });
      }

      if (role === "BUYER") {
        await tx.buyer.create({
          data: {
            userId: createdUser.id,
            latitude: createdUser.latitude,
            longitude: createdUser.longitude,
          },
        });
      }

      return createdUser;
    });

  let user;
  try {
    user = await runSignupTx(true);
  } catch (err: any) {
    if (err?.code === "P2022") {
      user = await runSignupTx(false);
    } else {
      throw err;
    }
  }

  const createdUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      username: true,
      email: true,
      createdAt: true,
      role:true
    },
  });

  return res.status(201).json(
    new ApiResponse(201, createdUser, "User created successfully")
  );
});



export const loginUser = asynchandler(async (req, res) => {
    const { identifier, password } = req.body;

    if (!identifier || !password) {
        throw new ApiError(400, "All fields are required");
    }

    const normalizedIdentifier = identifier.trim();


    const user = await prisma.user.findFirst({
        where: {
            OR: [
                {
                    email: {
                        equals: normalizedIdentifier,
                        mode: "insensitive"
                    }
                },
                {
                    username: {
                        equals: normalizedIdentifier,
                        mode: "insensitive"
                    }
                }
            ]
        }
    });

    if (!user) {
        throw new ApiError(400, "User not found");
    }

    const isPasswordValid = await bcrypt.compare(password,user.password );


    if (!isPasswordValid) {
        throw new ApiError(400, "Invalid password");
    }

    const accessToken =  generateAccessToken(user);
    const sessionId = generateSessionId();
    const refreshToken =  generateRefreshToken(user,sessionId);

    const hashedRefreshToken = hashToken(refreshToken);

    await saveRefreshSession(
    user.id,
    sessionId,
    hashedRefreshToken
);
    const safeUser = {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role
};


    

  return res
           .status(200)
           .cookie("accessToken", accessToken, accessCookieOptions)
           .cookie("refreshToken", refreshToken, refreshCookieOptions)
           .json( new ApiResponse(200,safeUser,
                                 "Login successful")
);
})



export const logoutUser = asynchandler(async (req, res) => {
  if (!req.user?.id) {
    throw new ApiError(401, "Unauthorized");
  }

  const refreshToken = req.cookies?.refreshToken;

  if (refreshToken) {
    try {
      const decoded = jwt.verify(
        refreshToken,
        process.env.REFRESH_TOKEN_SECRET!,
        { ignoreExpiration: true }
      ) as RefreshPayload;

      if (
        decoded.id === req.user.id &&
        typeof decoded.sessionId === "string"
      ) {
        await deleteRefreshSession(
          decoded.id,
          decoded.sessionId
        );
      }
    } catch (error) {
      console.log("Refresh session could not be verified during logout");
    }
  }

  console.log(req.user.username, "logged out successfully");

  return res
    .clearCookie("accessToken", accessCookieOptions)
    .clearCookie("refreshToken", refreshCookieOptions)
    .status(200)
    .json(
      new ApiResponse(
        200,
        {},
        "User logged out successfully"
      )
    );
});



export const getCurrentUser = asynchandler(async(req,res)=>{
   const {id} = req.params;
   if(!id || isNaN(Number(id))){
    throw new ApiError(404,"Invalid userid or user not found")
   }
   const cachekey = `user:${id}`
   const cachedData = await client.get(cachekey);
   if(cachedData){
    const parsed = JSON.parse(cachedData);
    return res.status(200).json(new ApiResponse(200,parsed,"Fetched cache data successfully"))
   }

   const currUser = await prisma.user.findUnique({
    where:{
        id: Number(id)
    }
   })

   if(!currUser){
    throw new ApiError(400,"User not found")
   }
   const responseData = {
  username: currUser.username,
  email: currUser.email,
  address: currUser.address,
  category: currUser.category,
  profileImage:currUser.profileImage
};

   if(responseData){
    await client.set(cachekey,JSON.stringify(responseData),"EX",60)
   }
   

   return res.status(200).json(new ApiResponse(200,
    responseData,"Fetched current user successfully"))

})



export const getMe = asynchandler(async (req, res) => {
  if (!req.user) {
    throw new ApiError(401, "Unauthorized");
  }

  return res.status(200).json(
    new ApiResponse(
      200,
      req.user,
      "User fetched successfully"
    )
  );
});


export const checkAvailability = asynchandler(async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    throw new ApiError(401, "Unauthorized");
  }

  const rawUsername =
    typeof req.query.username === "string" ? req.query.username.trim() : "";
  const rawEmail =
    typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";

  if (!rawUsername && !rawEmail) {
    throw new ApiError(400, "Provide a username or email to check");
  }

  const result: {
    username?: { available: boolean; isCurrent: boolean; message: string };
    email?: { available: boolean; isCurrent: boolean; message: string };
  } = {};

  if (rawUsername) {
    if (req.user?.username && rawUsername === req.user.username) {
      result.username = {
        available: true,
        isCurrent: true,
        message: "This is your current username",
      };
    } else if (rawUsername.length < 3) {
      result.username = {
        available: false,
        isCurrent: false,
        message: "Username must be at least 3 characters",
      };
    } else {
      const existing = await prisma.user.findFirst({
        where: {
          username: rawUsername,
          NOT: { id: userId },
        },
        select: { id: true },
      });
      result.username = existing
        ? {
            available: false,
            isCurrent: false,
            message: "This username is already taken",
          }
        : {
            available: true,
            isCurrent: false,
            message: "Username is available",
          };
    }
  }

  if (rawEmail) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (req.user?.email && rawEmail === req.user.email.toLowerCase()) {
      result.email = {
        available: true,
        isCurrent: true,
        message: "This is your current email",
      };
    } else if (!emailRegex.test(rawEmail)) {
      result.email = {
        available: false,
        isCurrent: false,
        message: "Enter a valid email address",
      };
    } else {
      const existing = await prisma.user.findFirst({
        where: {
          email: rawEmail,
          NOT: { id: userId },
        },
        select: { id: true },
      });
      result.email = existing
        ? {
            available: false,
            isCurrent: false,
            message: "An account with this email already exists",
          }
        : {
            available: true,
            isCurrent: false,
            message: "Email is available",
          };
    }
  }

  return res
    .status(200)
    .json(new ApiResponse(200, result, "Availability checked"));
});

export const updateHandler = asynchandler(async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    throw new ApiError(401, "Unauthorized");
  }

  const { username, email, address, category, latitude, longitude } = req.body;

  const data: {
    username?: string;
    email?: string;
    address?: string;
    category?: string;
    latitude?: number;
    longitude?: number;
  } = {};

  if (typeof username === "string") {
    const trimmed = username.trim();
    if (!trimmed) throw new ApiError(400, "Username cannot be empty");
    data.username = trimmed;
  }

  if (typeof email === "string") {
    const trimmed = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      throw new ApiError(400, "Enter a valid email address");
    }
    data.email = trimmed;
  }

  if (typeof address === "string") {
    const trimmed = address.trim();
    if (!trimmed) throw new ApiError(400, "Address cannot be empty");
    data.address = trimmed;
  }

  if (typeof category === "string") {
    const trimmed = category.trim();
    if (!trimmed) throw new ApiError(400, "Category cannot be empty");
    data.category = trimmed;
  }

  if (latitude !== undefined || longitude !== undefined) {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new ApiError(400, "Invalid location coordinates");
    }
    data.latitude = lat;
    data.longitude = lng;
  }

  if (Object.keys(data).length === 0) {
    throw new ApiError(400, "At least one field is required to update");
  }

  if (data.username || data.email) {
    const orConditions: Array<{ username?: string; email?: string }> = [];
    if (data.username) orConditions.push({ username: data.username });
    if (data.email) orConditions.push({ email: data.email });

    const conflict = await prisma.user.findFirst({
      where: {
        OR: orConditions,
        NOT: { id: userId },
      },
      select: { username: true, email: true },
    });

    if (conflict) {
      if (data.email && conflict.email === data.email) {
        throw new ApiError(409, "An account with this email already exists");
      }
      throw new ApiError(409, "This username is already taken");
    }
  }

  const prevUsername = req.user?.username;

  const updatedUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        profileImage: true,
        address: true,
        category: true,
        latitude: true,
        longitude: true,
        createdAt: true,
      },
    });

    if (user.role === "BUYER") {
      if (data.latitude !== undefined && data.longitude !== undefined) {
        await tx.buyer.updateMany({
          where: { userId },
          data: { latitude: data.latitude, longitude: data.longitude },
        });
      }
    } else if (user.role === "SELLER") {
      const sellerData: {
        latitude?: number;
        longitude?: number;
        shopAddress?: string;
        shopCategory?: string;
        shopName?: string;
      } = {};

      if (data.latitude !== undefined && data.longitude !== undefined) {
        sellerData.latitude = data.latitude;
        sellerData.longitude = data.longitude;
      }
      if (data.address !== undefined) {
        sellerData.shopAddress = data.address;
      }
      if (data.category !== undefined) {
        sellerData.shopCategory = data.category;
      }
      if (data.username !== undefined) {
        const existingSeller = await tx.seller.findUnique({
          where: { userId },
          select: { shopName: true },
        });
        // Sync shopName if it was still using the previous username
        if (existingSeller && prevUsername && existingSeller.shopName === prevUsername) {
          sellerData.shopName = data.username;
        }
      }

      if (Object.keys(sellerData).length > 0) {
        await tx.seller.updateMany({
          where: { userId },
          data: sellerData,
        });
      }
    }

    return user;
  });

  await client.del(`user:${userId}`).catch(() => {});

  return res.status(200).json(
    new ApiResponse(200, updatedUser, "Profile updated successfully")
  );
});

export const removeProfileImage = asynchandler(async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    throw new ApiError(401, "Unauthorized");
  }

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: { profileImage: null },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      profileImage: true,
      address: true,
      category: true,
      latitude: true,
      longitude: true,
      createdAt: true,
    },
  });

  await client.del(`user:${userId}`).catch(() => {});

  return res.status(200).json(
    new ApiResponse(200, updatedUser, "Profile photo removed")
  );
});

export const deleteAccount = asynchandler(async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    throw new ApiError(401, "Unauthorized");
  }

  const { password } = req.body ?? {};
  if (!password || typeof password !== "string") {
    throw new ApiError(400, "Password is required to delete your account");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      Buyer: { select: { id: true } },
      Seller: { select: { id: true } },
    },
  });

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw new ApiError(400, "Incorrect password");
  }

  await prisma.$transaction(async (tx) => {
    if (user.Seller) {
      const sellerId = user.Seller.id;
      await tx.order.updateMany({
        where: { sellerId },
        data: { sellerId: null },
      });
      await tx.request.updateMany({
        where: { acceptedSellerId: sellerId },
        data: { acceptedSellerId: null },
      });
      await tx.product.deleteMany({ where: { sellerId } });
      await tx.seller.delete({ where: { id: sellerId } });
    }

    if (user.Buyer) {
      const buyerId = user.Buyer.id;
      const buyerOrders = await tx.order.findMany({
        where: { buyerId },
        select: { id: true },
      });
      const orderIds = buyerOrders.map((o) => o.id);

      const buyerRequests = await tx.request.findMany({
        where: { buyerId },
        select: { id: true },
      });
      const requestIds = buyerRequests.map((r) => r.id);

      if (requestIds.length > 0) {
        await tx.notification.deleteMany({
          where: { requestId: { in: requestIds } },
        });
      }
      if (orderIds.length > 0) {
        await tx.conversation.deleteMany({
          where: { orderId: { in: orderIds } },
        });
      }

      await tx.order.deleteMany({ where: { buyerId } });
      await tx.request.deleteMany({ where: { buyerId } });
      await tx.buyer.delete({ where: { id: buyerId } });
    }

    await tx.notification.deleteMany({ where: { userId } });
    await tx.message.deleteMany({ where: { senderId: userId } });
    await tx.conversationMember.deleteMany({ where: { userId } });
    await tx.deviceToken.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });

  await client.del(`user:${userId}`).catch(() => {});
  const refreshKeys = await client.keys(`refresh:${userId}:*`).catch(() => []);
  if (refreshKeys.length > 0) {
    await client.del(...refreshKeys).catch(() => {});
  }

  return res
    .clearCookie("accessToken", accessCookieOptions)
    .clearCookie("refreshToken", refreshCookieOptions)
    .status(200)
    .json(new ApiResponse(200, {}, "Account deleted successfully"));
});

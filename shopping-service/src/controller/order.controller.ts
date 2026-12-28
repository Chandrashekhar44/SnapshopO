import { prisma } from "..";
import { notificationQueue } from "../queue/notification.queue";
import { orderQueue } from "../queue/order.queue";
import { client } from "../redis";
import ApiError from "../utils/ApiError";
import ApiResponse from "../utils/ApiResponse";
import asynchandler from "../utils/asyncHandler";
import { Prisma } from "@prisma/client";
import { tokenize } from "../search-service/tokenizer";
import { demandQueue } from "../queue/demand.queue";

interface ProductSearchResult {
  id: number;
  name: string;
  sellerId: number;
  category: string;
  images: string;
  price: number;
  distance_meters?: number;
}

const DEFAULT_RADIUS_KM = 5;
const MAX_RADIUS_KM = 50;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;



export const search = asynchandler(async (req, res) => {
  const {
    query,
    page = "1",
    limit = "20",
    category,
    minPrice,
    maxPrice,
    sort = "relevance",
  } = req.query;

  if (typeof query !== "string" || !query.trim()) {
    throw new ApiError(400, "Search query is required");
  }

  const pageNumber = Number(page);
  const limitNumber = Number(limit);

  if (
    !Number.isInteger(pageNumber) ||
    pageNumber < 1 ||
    !Number.isInteger(limitNumber) ||
    limitNumber < 1 ||
    limitNumber > 50
  ) {
    throw new ApiError(400, "Invalid pagination parameters");
  }

  const min = minPrice !== undefined ? Number(minPrice) : undefined;
  const max = maxPrice !== undefined ? Number(maxPrice) : undefined;

  if (
    (min !== undefined && (!Number.isFinite(min) || min < 0)) ||
    (max !== undefined && (!Number.isFinite(max) || max < 0)) ||
    (min !== undefined && max !== undefined && min > max)
  ) {
    throw new ApiError(400, "Invalid price range");
  }

  const allowedSorts = ["relevance", "price-low", "price-high"];

  if (!allowedSorts.includes(String(sort))) {
    throw new ApiError(400, "Invalid sorting option");
  }

  const words = query.trim().toLowerCase().split(/\s+/);

  // Base search: all products matching the search query.
  const baseWhere: any = {
    OR: words.map((word) => ({
      OR: [
        { name: { contains: word, mode: "insensitive" } },
        { category: { contains: word, mode: "insensitive" } },
        { description: { contains: word, mode: "insensitive" } },
      ],
    })),
  };

  // Apply selected filters.
  const whereCondition: any = {
    ...baseWhere,
  };

  if (typeof category === "string" && category !== "All") {
    whereCondition.category = {
      equals: category,
      mode: "insensitive",
    };
  }

  if (min !== undefined || max !== undefined) {
    whereCondition.price = {};

    if (min !== undefined) {
      whereCondition.price.gte = min;
    }

    if (max !== undefined) {
      whereCondition.price.lte = max;
    }
  }

  let orderBy: any = { createdAt: "desc" };

  if (sort === "price-low") {
    orderBy = [{ price: "asc" }, { createdAt: "desc" }];
  }

  if (sort === "price-high") {
    orderBy = [{ price: "desc" }, { createdAt: "desc" }];
  }

  const skip = (pageNumber - 1) * limitNumber;

  const [products, total, categoryResults, priceAggregate] =
    await Promise.all([
      prisma.product.findMany({
        where: whereCondition,
        skip,
        take: limitNumber,
        orderBy,
        select: {
          id: true,
          name: true,
          price: true,
          category: true,
          description: true,
          images: true,
          createdAt: true,
          Seller: {
            select: {
              id: true,
              shopName: true,
              shopAddress: true,
              shopCategory: true,
              latitude: true,
              longitude: true,
            },
          },
        },
      }),

      prisma.product.count({
        where: whereCondition,
      }),

      // Categories available across the complete search result,
      // not just the current page.
      prisma.product.findMany({
        where: baseWhere,
        distinct: ["category"],
        select: {
          category: true,
        },
        orderBy: {
          category: "asc",
        },
      }),

      // Maximum price across the complete search result.
      prisma.product.aggregate({
        where: baseWhere,
        _max: {
          price: true,
        },
      }),
    ]);

  const totalPages = Math.ceil(total / limitNumber);

  return res.status(200).json({
    success: true,
    data: products,
    categories: categoryResults.map((item) => item.category),
    maxAvailablePrice: priceAggregate._max.price ?? 0,
    pagination: {
      totalProducts: total,
      currentPage: pageNumber,
      limit: limitNumber,
      totalPages,
      hasNextPage: pageNumber < totalPages,
    },
  });
});


export const searchProduct = asynchandler(async (req, res) => {
  const { query, category } = req.query;
  const userId = req.user.id;

  const buyer = await prisma.buyer.findUnique({
    where: {
      userId,
    },
  });

  if (!buyer) {
    throw new ApiError(404, "Buyer profile not found");
  }

  const buyerId = buyer.id;

  const limit = 50;
  const radius = 5;

  if (!query || typeof query !== "string") {
    throw new ApiError(400, "Query parameter is required");
  }

  const latitude = req.user?.latitude;
  const longitude = req.user?.longitude;

  if (latitude == null || longitude == null) {
    throw new ApiError(400, "User location is not set");
  }
  const searchRadiusKm = Math.min(Number(radius) || DEFAULT_RADIUS_KM, MAX_RADIUS_KM);
  const searchRadiusMeters = searchRadiusKm * 1000;
  const resultLimit = Math.min(Number(limit) || DEFAULT_LIMIT, MAX_LIMIT);

  const words = tokenize(query);

  if (words.length === 0) {
    return res.json([]);
  }
  console.log("words", words);

  const matches = await prisma.searchIndex.groupBy({
    by: ["productId"],
    where: { keyword: { in: words } },
    _count: { keyword: true },
  });

  if (matches.length === 0) {
    const request = await prisma.request.create({
      data: {
        buyerId,
        productName: query,
        category: category ? String(category) : "",
        status: "PENDING",
      },
    });
    console.log(request);
    console.log(request.id);

    await demandQueue.add(
      "product-demand",
      {
        requestId: request.id,
        buyerId,
        category,
        productName: query,
        latitude,
        longitude,
      },
      {
        jobId: `buyer-request-${request.id}`,
      }
    );

    return res.status(200).json({
      source: "seller-demand",
      requestId: request.id,
      radiusKm: searchRadiusKm,
      category: category ? String(category) : "All Categories",
      productName: query,
      message: "No matching product found locally. Nearby sellers have been notified.",
      products: [],
    });
  }

  console.log("matches", matches);

  const relevanceByProductId = new Map(
    matches.map((m) => [m.productId, m._count.keyword])
  );
  const productIds = [...relevanceByProductId.keys()];
  console.log("productIds", productIds);

  const products = await prisma.$queryRaw<
    Array<{
      id: number;
      name: string;
      sellerId: number;
      category: string;
      images: string;
      price: number;
      distance_meters: number;
    }>
  >`
SELECT

    p.id,
    p.name,
    p.category,
    p."images",
    p.price,
    p."sellerId",

    ST_Distance(

        ST_SetSRID(
            ST_MakePoint(
                s.longitude,
                s.latitude
            ),
            4326
        )::geography,

        ST_SetSRID(
            ST_MakePoint(
                ${Number(longitude)},
                ${Number(latitude)}
            ),
            4326
        )::geography

    ) AS distance_meters


FROM "Product" p

JOIN "Seller" s
ON p."sellerId" = s.id


WHERE

p.id IN (${Prisma.join(productIds)})


AND

ST_DWithin(

    ST_SetSRID(
        ST_MakePoint(
            s.longitude,
            s.latitude
        ),
        4326
    )::geography,


    ST_SetSRID(
        ST_MakePoint(
            ${Number(longitude)},
            ${Number(latitude)}
        ),
        4326
    )::geography,

    ${searchRadiusMeters}

)

`;

  console.log("before", products);

  const results = products.map((product) => ({
    ...product,
    relevance: relevanceByProductId.get(product.id) ?? 0,
  }));

  console.log("after", results);

  if (results.length > 0) {
    return res.status(200).json({
      source: "nearby-products",
      results,
    });
  }

  const request = await prisma.request.create({
    data: {
      buyerId,
      productName: query,
      category: category ? String(category) : "",
      status: "PENDING",
    },
  });

  await demandQueue.add(
    "product-demand",
    {
      requestId: request.id,
      buyerId,
      category,
      productName: query,
      latitude,
      longitude,
    },
    {
      jobId: `buyer-request-${request.id}`,
    }
  );

  console.log(results);

  return res.status(200).json({
    source: "seller-demand",
    requestId: request.id,
    radiusKm: searchRadiusKm,
    category: category ? String(category) : "All Categories",
    productName: query,
    message: "No nearby product found. Nearby sellers have been notified.",
    products: [],
  });
});

export const getProduct = asynchandler(async (req, res) => {
  const { id } = req.params;
  if (!id) {
    throw new ApiError(404, "Missing Product ID");
  }
  const product = await prisma.product.findUnique({
    where: {
      id: Number(id),
    },
    include: {
      Seller: true,
    },
  });

  if (!product) {
    throw new ApiError(404, "No product found ");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, product, "Product fetcehd successfully"));
});



export const placeOrder = asynchandler(async (req, res) => {
  const { productId, quantity } = req.body;

  const userId = req.user.id;

  const qty = Number(quantity);

  if (!productId || !Number.isInteger(qty) || qty <= 0) {
    throw new ApiError(400, "Product ID and valid quantity are required");
  }

  const buyer = await prisma.buyer.findUnique({
    where: {
      userId,
    },
    include: {
      User: {
        select: {
          username: true,
        },
      },
    },
  });

  if (!buyer) {
    throw new ApiError(404, "Only buyer accounts can place orders");
  }

  let buyerPhone: string | null = null;
  try {
    const userRow = await (prisma.user as any).findUnique({
      where: { id: userId },
      select: { phone: true },
    });
    buyerPhone = userRow?.phone ?? null;
  } catch (err: any) {
    if (err?.code !== "P2022") throw err;
  }

  const product = await prisma.product.findUnique({
    where: {
      id: Number(productId),
    },
    include: {
      Seller: {
        select: {
          id: true,
          userId: true,
          shopName: true,
        },
      },
    },
  });

  if (!product) {
    throw new ApiError(404, "Product not found");
  }

  const seller = product.Seller;

  if (!seller) {
    throw new ApiError(404, "Seller not found for this product");
  }

  const totalPrice = Number(product.price) * qty;

  const order = await prisma.order.create({
    data: {
      buyerId: buyer.id,
      sellerId: seller.id,
      name: product.name,
      quantity: qty,
      price: totalPrice,
      status: "PENDING",
    },
  });

  await orderQueue.add(
    "processOrder",
    {
      orderId: order.id,
      name: product.name,
      quantity: qty,
      unitPrice: product.price,
      totalPrice,
      buyerId: buyer.id,
      buyerName: buyer.User?.username ?? "Customer",
      buyerPhone,
      sellerId: seller.id,
    },
    {
      jobId: `order-${order.id}`,
      attempts: 1,
      removeOnComplete: true,
      removeOnFail: false,
    }
  );

  await client.del(`orders:${seller.id}:first`, `seller:stats:v2:${seller.id}`);

  return res.status(201).json({
    success: true,
    message: "Order placed successfully",

    order: {
      id: order.id,
      productId: product.id,
      name: product.name,
      quantity: order.quantity,
      price: order.price,
      status: order.status,
      sellerId: seller.id,
      shopName: seller.shopName,
      createdAt: order.createdAt,
    },
  });
});

export const confirmOrder = asynchandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const { acceptance } = req.body;

  if (!id || isNaN(Number(id))) throw new ApiError(400, "Invalid order id");

  if (!["Accepted", "Rejected"].includes(acceptance)) {
    throw new ApiError(400, "Invalid acceptance value");
  }

  const seller = await prisma.seller.findUnique({
    where: { userId },
  });

  if (!seller) {
    throw new ApiError(404, "Seller profile not found");
  }

  const newStatus = acceptance === "Accepted" ? "ACCEPTED" : "CANCELLED";

  
  const result = await prisma.order.updateMany({
    where: {
      id: Number(id),
      sellerId: seller.id,
      status: "PENDING",
    },
    data: {
      status: newStatus,
    },
  });

  if (result.count === 0) {
    throw new ApiError(409, "Order not found or already processed");
  }

  const updatedOrder = await prisma.order.findUnique({
    where: { id: Number(id) },
  });

  if (!updatedOrder) {
    throw new ApiError(404, "Order not found");
  }

  const buyer = await prisma.buyer.findUnique({
    where: { id: updatedOrder.buyerId },
  });

  if (buyer) {
    const notificationType =
      acceptance === "Accepted" ? "ORDER_ACCEPTED" : "ORDER_REJECTED";

    await notificationQueue.add(
      "notifyBuyer",
      {
        type: notificationType,
        orderId: updatedOrder.id,
        userId: buyer.userId,
        message:
          acceptance === "Accepted"
            ? "Your order has been accepted"
            : "Your order has been rejected",
      },
      {
        jobId: `order-status-${updatedOrder.id}-${acceptance.toLowerCase()}`,
      }
    );
  }

  await client.del(`orders:${seller.id}:first`);

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedOrder,
        acceptance === "Accepted" ? "Order accepted" : "Order rejected"
      )
    );
});

export const listOrders = asynchandler(async (req, res) => {
  const userId = req.user?.id;

  if (!userId) {
    throw new ApiError(404, "OwnerId not found");
  }

  const seller = await prisma.seller.findUnique({
    where: { userId },
  });

  if (!seller) {
    throw new ApiError(404, "Seller profile not found");
  }

  const cursor = req.query.cursor ? Number(req.query.cursor) : undefined;

  const key = cursor
    ? `orders:${seller.id}:${cursor}`
    : `orders:${seller.id}:first`;

  const cachedData = await client.get(key);

  if (cachedData) {
    return res
      .status(200)
      .json(new ApiResponse(200, JSON.parse(cachedData), "Fetched from cache"));
  }

  const orders = await prisma.order.findMany({
    where: {
      sellerId: seller.id,
    },
    orderBy: {
      id: "desc",
    },
    take: 10,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const responseData = {
    orders,
    nextCursor: orders.length ? orders[orders.length - 1].id : null,
  };

  if (orders.length > 0) {
    await client.setex(key, 100, JSON.stringify(responseData));
  }

  return res
    .status(200)
    .json(new ApiResponse(200, responseData, "Fetched orders successfully"));
});

export const cancelOrder = asynchandler(async (req, res) => {
  const { orderId } = req.params;

  const id = Number(orderId);

  if (!id || isNaN(id)) {
    throw new ApiError(400, "Invalid Order ID");
  }

  const userId = req.user.id;

  const buyer = await prisma.buyer.findUnique({
    where: { userId },
  });

  if (!buyer) {
    throw new ApiError(404, "Buyer not found");
  }

  const order = await prisma.order.findUnique({
    where: { id },
  });

  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (order.buyerId !== buyer.id) {
    throw new ApiError(403, "Unauthorized");
  }

  if (order.status !== "PENDING") {
    throw new ApiError(409, "Order cannot be cancelled after processing");
  }

  const cancelledOrder = await prisma.order.update({
    where: { id },
    data: { status: "CANCELLED" },
  });

  if (order.sellerId) {
    await client.del(`orders:${order.sellerId}:first`);
  }

  return res
    .status(200)
    .json(new ApiResponse(200, cancelledOrder, "Order cancelled successfully"));
});

export const updateOrderStatus = asynchandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const userId = req.user?.id;

  const orderId = Number(id);

  if (!orderId || isNaN(orderId)) {
    throw new ApiError(400, "Invalid Order ID");
  }

  const ALLOWED_STATUSES = ["ACCEPTED", "PACKED", "SHIPPED", "COMPLETED", "CANCELLED"] as const;

  if (!ALLOWED_STATUSES.includes(status)) {
    throw new ApiError(
      400,
      `Status must be one of: ${ALLOWED_STATUSES.join(", ")}`
    );
  }

  const seller = await prisma.seller.findUnique({
    where: { userId },
  });

  if (!seller) {
    throw new ApiError(404, "Seller profile not found");
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      sellerId: seller.id,
    },
    include: {
      Buyer: {
        select: {
          userId: true,
        },
      },
    },
  });

  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (order.status === "COMPLETED" || order.status === "CANCELLED") {
    throw new ApiError(400, "Order is already finished");
  }

  if (order.status === "PENDING" && !["ACCEPTED", "CANCELLED"].includes(status)) {
    throw new ApiError(400, "Pending orders must be accepted or cancelled first");
  }

  const updatedOrder = await prisma.order.update({
    where: { id: orderId },
    data: { status },
  });

  if (order.Buyer?.userId && (status === "ACCEPTED" || status === "CANCELLED")) {
    const isAccepted = status === "ACCEPTED";
    await notificationQueue.add(
      "notification",
      {
        type: isAccepted ? "ORDER_ACCEPTED" : "ORDER_REJECTED",
        userId: order.Buyer.userId,
        orderId: order.id,
        message: isAccepted
          ? `${seller.shopName} accepted your order for ${order.name} (Qty: ${order.quantity})`
          : `${seller.shopName} declined your order for ${order.name}`,
      },
      {
        jobId: `order-status-${order.id}-${status}`,
      }
    ).catch((e) => console.error("Failed to queue buyer status notification:", e));
  }

  await client.del(`seller:stats:v2:${seller.id}`, `orders:${seller.id}:first`);

  return res
    .status(200)
    .json(
      new ApiResponse(200, updatedOrder, `Order marked as ${status.toLowerCase()}`)
    );
});
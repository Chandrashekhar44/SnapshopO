"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateMyShop = exports.getMyShop = exports.getShopById = exports.getShopByUserId = exports.getShopCategories = exports.getNearbyShops = void 0;
const client_1 = require("@prisma/client");
const __1 = require("..");
const ApiError_1 = __importDefault(require("../utils/ApiError"));
const ApiResponse_1 = __importDefault(require("../utils/ApiResponse"));
const asyncHandler_1 = __importDefault(require("../utils/asyncHandler"));
const DEFAULT_RADIUS_KM = 5;
const MIN_RADIUS_KM = 0.5;
const MAX_RADIUS_KM = 50;
const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 50;
const EMPTY_CONTACT = {
    bio: null,
    phone: null,
    whatsapp: null,
    instagram: null,
    openingHours: null,
    bannerImage: null,
};
function parseCoordinate(value) {
    if (value === undefined || value === null || value === "")
        return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}
function isValidLatLng(lat, lng) {
    return (lat !== null &&
        lng !== null &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180);
}
/**
 * Loads optional storefront/contact columns added to Seller.
 * Falls back gracefully to nulls if the database has not been migrated via `prisma db push` yet.
 */
async function loadOptionalContacts(sellerIds) {
    const map = new Map();
    if (sellerIds.length === 0)
        return map;
    try {
        const rows = await __1.prisma.seller.findMany({
            where: { id: { in: sellerIds } },
            select: {
                id: true,
                bio: true,
                phone: true,
                whatsapp: true,
                instagram: true,
                openingHours: true,
                bannerImage: true,
            },
        });
        for (const row of rows) {
            map.set(row.id, {
                bio: row.bio ?? null,
                phone: row.phone ?? null,
                whatsapp: row.whatsapp ?? null,
                instagram: row.instagram ?? null,
                openingHours: row.openingHours ?? null,
                bannerImage: row.bannerImage ?? null,
            });
        }
    }
    catch (err) {
        // P2022 = column does not exist yet in the live database
        if (err?.code !== "P2022") {
            throw err;
        }
    }
    return map;
}
exports.getNearbyShops = (0, asyncHandler_1.default)(async (req, res) => {
    const queryLat = parseCoordinate(req.query.lat);
    const queryLng = parseCoordinate(req.query.lng);
    const savedLat = parseCoordinate(req.user?.latitude);
    const savedLng = parseCoordinate(req.user?.longitude);
    let latitude = null;
    let longitude = null;
    let locationSource = null;
    if (isValidLatLng(queryLat, queryLng)) {
        latitude = queryLat;
        longitude = queryLng;
        locationSource = "gps";
    }
    else if (isValidLatLng(savedLat, savedLng)) {
        latitude = savedLat;
        longitude = savedLng;
        locationSource = "profile";
    }
    if (latitude === null || longitude === null || locationSource === null) {
        throw new ApiError_1.default(400, "Location is required to search nearby shops. Enable GPS or save your location in your profile.");
    }
    const rawRadius = Number(req.query.radius);
    const radiusKm = Number.isFinite(rawRadius) && rawRadius > 0
        ? Math.min(Math.max(rawRadius, MIN_RADIUS_KM), MAX_RADIUS_KM)
        : DEFAULT_RADIUS_KM;
    const radiusMeters = radiusKm * 1000;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.floor(rawLimit), MAX_LIMIT)
        : DEFAULT_LIMIT;
    const searchQuery = typeof req.query.query === "string" ? req.query.query.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const sort = typeof req.query.sort === "string" ? req.query.sort.trim() : "distance";
    const filters = [
        client_1.Prisma.sql `s.latitude IS NOT NULL AND s.longitude IS NOT NULL`,
        client_1.Prisma.sql `ST_DWithin(
      ST_SetSRID(ST_MakePoint(s.longitude, s.latitude), 4326)::geography,
      ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography,
      ${radiusMeters}
    )`,
    ];
    if (category && category.toLowerCase() !== "all" && category.toLowerCase() !== "all categories") {
        filters.push(client_1.Prisma.sql `LOWER(s."shopCategory") = LOWER(${category})`);
    }
    if (searchQuery) {
        const pattern = `%${searchQuery}%`;
        filters.push(client_1.Prisma.sql `(
        s."shopName" ILIKE ${pattern}
        OR s."shopCategory" ILIKE ${pattern}
        OR s."shopAddress" ILIKE ${pattern}
        OR EXISTS (
          SELECT 1 FROM "Product" sp
          WHERE sp."sellerId" = s.id AND sp.name ILIKE ${pattern}
        )
      )`);
    }
    const orderBySql = sort === "products"
        ? client_1.Prisma.sql `"productCount" DESC, distance_meters ASC`
        : sort === "newest"
            ? client_1.Prisma.sql `s."createdAt" DESC, distance_meters ASC`
            : client_1.Prisma.sql `distance_meters ASC`;
    const rows = await __1.prisma.$queryRaw `
    SELECT
      s.id,
      s."userId",
      s."shopName",
      s."shopAddress",
      s."shopCategory",
      s.latitude,
      s.longitude,
      s."createdAt",
      u.username AS "ownerUsername",
      u.email AS "ownerEmail",
      u."profileImage" AS "ownerProfileImage",
      COALESCE(p_agg.product_count, 0)::int AS "productCount",
      COALESCE(o_agg.order_count, 0)::int AS "orderCount",
      ST_Distance(
        ST_SetSRID(ST_MakePoint(s.longitude, s.latitude), 4326)::geography,
        ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography
      ) AS distance_meters
    FROM "Seller" s
    JOIN "User" u ON u.id = s."userId"
    LEFT JOIN (
      SELECT "sellerId", COUNT(*)::int AS product_count
      FROM "Product"
      GROUP BY "sellerId"
    ) p_agg ON p_agg."sellerId" = s.id
    LEFT JOIN (
      SELECT "sellerId", COUNT(*)::int AS order_count
      FROM "Order"
      WHERE "sellerId" IS NOT NULL
      GROUP BY "sellerId"
    ) o_agg ON o_agg."sellerId" = s.id
    WHERE ${client_1.Prisma.join(filters, " AND ")}
    ORDER BY ${orderBySql}
    LIMIT ${limit}
  `;
    const sellerIds = rows.map((r) => r.id);
    const [contactsMap, previewProducts] = await Promise.all([
        loadOptionalContacts(sellerIds),
        sellerIds.length > 0
            ? __1.prisma.product.findMany({
                where: { sellerId: { in: sellerIds } },
                orderBy: { createdAt: "desc" },
                select: {
                    id: true,
                    name: true,
                    price: true,
                    images: true,
                    sellerId: true,
                },
            })
            : Promise.resolve([]),
    ]);
    const previewsBySeller = new Map();
    for (const prod of previewProducts) {
        const existing = previewsBySeller.get(prod.sellerId) ?? [];
        if (existing.length < 3) {
            existing.push({
                id: prod.id,
                name: prod.name,
                price: prod.price,
                image: prod.images?.[0] ?? null,
            });
            previewsBySeller.set(prod.sellerId, existing);
        }
    }
    const shops = rows.map((row) => {
        const contact = contactsMap.get(row.id) ?? EMPTY_CONTACT;
        return {
            id: row.id,
            userId: row.userId,
            shopName: row.shopName,
            shopAddress: row.shopAddress,
            shopCategory: row.shopCategory,
            latitude: row.latitude,
            longitude: row.longitude,
            createdAt: row.createdAt,
            distance_meters: Number(row.distance_meters),
            productCount: Number(row.productCount),
            orderCount: Number(row.orderCount),
            owner: {
                id: row.userId,
                username: row.ownerUsername,
                email: row.ownerEmail,
                profileImage: row.ownerProfileImage,
            },
            ...contact,
            previewProducts: previewsBySeller.get(row.id) ?? [],
        };
    });
    return res.status(200).json(new ApiResponse_1.default(200, {
        shops,
        meta: {
            latitude,
            longitude,
            radiusKm,
            total: shops.length,
            locationSource,
        },
    }, shops.length > 0
        ? `Found ${shops.length} shop${shops.length === 1 ? "" : "s"} within ${radiusKm} km`
        : `No shops found within ${radiusKm} km`));
});
exports.getShopCategories = (0, asyncHandler_1.default)(async (_req, res) => {
    const rows = await __1.prisma.seller.findMany({
        distinct: ["shopCategory"],
        select: { shopCategory: true },
        orderBy: { shopCategory: "asc" },
    });
    const categories = rows
        .map((r) => r.shopCategory?.trim())
        .filter((c) => Boolean(c));
    return res
        .status(200)
        .json(new ApiResponse_1.default(200, categories, "Shop categories fetched successfully"));
});
exports.getShopByUserId = (0, asyncHandler_1.default)(async (req, res) => {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
        throw new ApiError_1.default(400, "Invalid user ID");
    }
    const seller = await __1.prisma.seller.findUnique({
        where: { userId },
        select: {
            id: true,
            userId: true,
            shopName: true,
        },
    });
    if (!seller) {
        throw new ApiError_1.default(404, "This user does not have a shop");
    }
    return res
        .status(200)
        .json(new ApiResponse_1.default(200, seller, "Shop resolved successfully"));
});
exports.getShopById = (0, asyncHandler_1.default)(async (req, res) => {
    const sellerId = Number(req.params.sellerId);
    if (!Number.isInteger(sellerId) || sellerId <= 0) {
        throw new ApiError_1.default(400, "Invalid shop ID");
    }
    const seller = await __1.prisma.seller.findUnique({
        where: { id: sellerId },
        select: {
            id: true,
            userId: true,
            shopName: true,
            shopAddress: true,
            shopCategory: true,
            latitude: true,
            longitude: true,
            createdAt: true,
            User: {
                select: {
                    id: true,
                    username: true,
                    email: true,
                    profileImage: true,
                },
            },
        },
    });
    if (!seller) {
        throw new ApiError_1.default(404, "Shop not found");
    }
    const productSearch = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const productCategory = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const sort = typeof req.query.sort === "string" ? req.query.sort.trim() : "newest";
    const productWhere = { sellerId };
    if (productCategory && productCategory.toLowerCase() !== "all") {
        productWhere.category = {
            equals: productCategory,
            mode: "insensitive",
        };
    }
    if (productSearch) {
        productWhere.OR = [
            { name: { contains: productSearch, mode: "insensitive" } },
            { category: { contains: productSearch, mode: "insensitive" } },
        ];
    }
    const orderBy = sort === "price-asc"
        ? { price: "asc" }
        : sort === "price-desc"
            ? { price: "desc" }
            : { createdAt: "desc" };
    const [contactsMap, products, allCategories, totalProducts, totalOrders, completedOrders,] = await Promise.all([
        loadOptionalContacts([seller.id]),
        __1.prisma.product.findMany({
            where: productWhere,
            orderBy,
            select: {
                id: true,
                name: true,
                price: true,
                category: true,
                images: true,
                createdAt: true,
            },
        }),
        __1.prisma.product.findMany({
            where: { sellerId },
            distinct: ["category"],
            select: { category: true },
            orderBy: { category: "asc" },
        }),
        __1.prisma.product.count({ where: { sellerId } }),
        __1.prisma.order.count({ where: { sellerId } }),
        __1.prisma.order.count({ where: { sellerId, status: "COMPLETED" } }),
    ]);
    const queryLat = parseCoordinate(req.query.lat);
    const queryLng = parseCoordinate(req.query.lng);
    const savedLat = parseCoordinate(req.user?.latitude);
    const savedLng = parseCoordinate(req.user?.longitude);
    let viewerLat = null;
    let viewerLng = null;
    if (isValidLatLng(queryLat, queryLng)) {
        viewerLat = queryLat;
        viewerLng = queryLng;
    }
    else if (isValidLatLng(savedLat, savedLng)) {
        viewerLat = savedLat;
        viewerLng = savedLng;
    }
    let distanceMeters = null;
    if (viewerLat !== null &&
        viewerLng !== null &&
        isValidLatLng(seller.latitude, seller.longitude)) {
        const distRows = await __1.prisma.$queryRaw `
      SELECT ST_Distance(
        ST_SetSRID(ST_MakePoint(${seller.longitude}, ${seller.latitude}), 4326)::geography,
        ST_SetSRID(ST_MakePoint(${viewerLng}, ${viewerLat}), 4326)::geography
      ) AS distance_meters
    `;
        distanceMeters =
            distRows[0]?.distance_meters != null
                ? Number(distRows[0].distance_meters)
                : null;
    }
    const contact = contactsMap.get(seller.id) ?? EMPTY_CONTACT;
    return res.status(200).json(new ApiResponse_1.default(200, {
        shop: {
            id: seller.id,
            userId: seller.userId,
            shopName: seller.shopName,
            shopAddress: seller.shopAddress,
            shopCategory: seller.shopCategory,
            latitude: seller.latitude,
            longitude: seller.longitude,
            createdAt: seller.createdAt,
            distance_meters: distanceMeters,
            owner: {
                id: seller.User.id,
                username: seller.User.username,
                email: seller.User.email,
                profileImage: seller.User.profileImage,
            },
            ...contact,
        },
        stats: {
            productCount: totalProducts,
            orderCount: totalOrders,
            completedOrderCount: completedOrders,
            categories: allCategories
                .map((c) => c.category?.trim())
                .filter((c) => Boolean(c)),
        },
        products,
    }, "Shop details fetched successfully"));
});
exports.getMyShop = (0, asyncHandler_1.default)(async (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
        throw new ApiError_1.default(401, "Unauthorized");
    }
    const seller = await __1.prisma.seller.findUnique({
        where: { userId },
        select: {
            id: true,
            userId: true,
            shopName: true,
            shopAddress: true,
            shopCategory: true,
            latitude: true,
            longitude: true,
            createdAt: true,
        },
    });
    if (!seller) {
        throw new ApiError_1.default(404, "Seller shop not found");
    }
    const [contactsMap, productCount, activeOrderCount] = await Promise.all([
        loadOptionalContacts([seller.id]),
        __1.prisma.product.count({ where: { sellerId: seller.id } }),
        __1.prisma.order.count({
            where: {
                sellerId: seller.id,
                status: { in: ["PENDING", "ACCEPTED", "PACKED", "SHIPPED"] },
            },
        }),
    ]);
    const contact = contactsMap.get(seller.id) ?? EMPTY_CONTACT;
    return res.status(200).json(new ApiResponse_1.default(200, {
        ...seller,
        ...contact,
        productCount,
        activeOrderCount,
    }, "Your shop details fetched successfully"));
});
exports.updateMyShop = (0, asyncHandler_1.default)(async (req, res) => {
    const userId = req.user?.id;
    if (!userId) {
        throw new ApiError_1.default(401, "Unauthorized");
    }
    const seller = await __1.prisma.seller.findUnique({
        where: { userId },
        select: { id: true },
    });
    if (!seller) {
        throw new ApiError_1.default(404, "Seller shop not found");
    }
    const { shopName, shopAddress, shopCategory, bio, phone, whatsapp, instagram, openingHours, bannerImage, } = req.body ?? {};
    const coreData = {};
    if (typeof shopName === "string") {
        const trimmed = shopName.trim();
        if (!trimmed)
            throw new ApiError_1.default(400, "Shop name cannot be empty");
        coreData.shopName = trimmed;
    }
    if (typeof shopAddress === "string") {
        const trimmed = shopAddress.trim();
        if (!trimmed)
            throw new ApiError_1.default(400, "Shop address cannot be empty");
        coreData.shopAddress = trimmed;
    }
    if (typeof shopCategory === "string") {
        const trimmed = shopCategory.trim();
        if (!trimmed)
            throw new ApiError_1.default(400, "Shop category cannot be empty");
        coreData.shopCategory = trimmed;
    }
    const normalizeOptional = (val) => {
        if (val === undefined)
            return undefined;
        if (val === null)
            return null;
        if (typeof val !== "string")
            return undefined;
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
    };
    const optionalData = {};
    const bioVal = normalizeOptional(bio);
    const phoneVal = normalizeOptional(phone);
    const whatsappVal = normalizeOptional(whatsapp);
    const instagramVal = normalizeOptional(instagram);
    const hoursVal = normalizeOptional(openingHours);
    const bannerVal = normalizeOptional(bannerImage);
    if (bioVal !== undefined)
        optionalData.bio = bioVal;
    if (phoneVal !== undefined)
        optionalData.phone = phoneVal;
    if (whatsappVal !== undefined)
        optionalData.whatsapp = whatsappVal;
    if (instagramVal !== undefined)
        optionalData.instagram = instagramVal;
    if (hoursVal !== undefined)
        optionalData.openingHours = hoursVal;
    if (bannerVal !== undefined)
        optionalData.bannerImage = bannerVal;
    if (Object.keys(coreData).length === 0 && Object.keys(optionalData).length === 0) {
        throw new ApiError_1.default(400, "At least one field is required to update");
    }
    let optionalSkipped = false;
    const userSyncData = {};
    if (coreData.shopAddress !== undefined)
        userSyncData.address = coreData.shopAddress;
    if (coreData.shopCategory !== undefined)
        userSyncData.category = coreData.shopCategory;
    if (optionalData.phone !== undefined)
        userSyncData.phone = optionalData.phone;
    try {
        await __1.prisma.$transaction(async (tx) => {
            await tx.seller.update({
                where: { id: seller.id },
                data: {
                    ...coreData,
                    ...optionalData,
                },
            });
            if (Object.keys(userSyncData).length > 0) {
                await tx.user.update({
                    where: { id: userId },
                    data: userSyncData,
                });
            }
        });
    }
    catch (err) {
        // P2022 = optional columns not pushed to DB yet
        if (err?.code === "P2022") {
            optionalSkipped = Object.keys(optionalData).length > 0;
            await __1.prisma.$transaction(async (tx) => {
                if (Object.keys(coreData).length > 0) {
                    await tx.seller.update({
                        where: { id: seller.id },
                        data: coreData,
                    });
                }
                const safeUserSync = {};
                if (userSyncData.address !== undefined)
                    safeUserSync.address = userSyncData.address;
                if (userSyncData.category !== undefined)
                    safeUserSync.category = userSyncData.category;
                if (Object.keys(safeUserSync).length > 0) {
                    await tx.user.update({
                        where: { id: userId },
                        data: safeUserSync,
                    });
                }
            });
        }
        else {
            throw err;
        }
    }
    const [updatedSeller, contactsMap, productCount, activeOrderCount] = await Promise.all([
        __1.prisma.seller.findUnique({
            where: { id: seller.id },
            select: {
                id: true,
                userId: true,
                shopName: true,
                shopAddress: true,
                shopCategory: true,
                latitude: true,
                longitude: true,
                createdAt: true,
            },
        }),
        loadOptionalContacts([seller.id]),
        __1.prisma.product.count({ where: { sellerId: seller.id } }),
        __1.prisma.order.count({
            where: {
                sellerId: seller.id,
                status: { in: ["PENDING", "ACCEPTED", "PACKED", "SHIPPED"] },
            },
        }),
    ]);
    const contact = contactsMap.get(seller.id) ?? EMPTY_CONTACT;
    return res.status(200).json(new ApiResponse_1.default(200, {
        ...updatedSeller,
        ...contact,
        productCount,
        activeOrderCount,
    }, optionalSkipped
        ? "Core shop details updated. Some optional fields require a database sync."
        : "Shop details updated successfully"));
});

import { authMiddleware } from "../middleware/shopping.middleware";
import { Router } from "express";
import { cancelOrder, confirmOrder, getProduct, listOrders, placeOrder, search, searchProduct, updateOrderStatus } from "../controller/order.controller";
import { createProduct, deleteProduct, seedListings, uploadImage, uploadProfileImage } from "../controller/seller.controller";
import { upload } from "../configure/multer.configure";
import { saveDeviceToken } from "../controller/deviceToken.controller";
import { completedOrders, fulfillOrders, getSellerDashboardStats } from "../controller/dashboard.controller";
import { getBuyerOrders } from "../controller/buyer.controller";
import {
  getMyShop,
  getNearbyShops,
  getShopById,
  getShopByUserId,
  getShopCategories,
  updateMyShop,
} from "../controller/shop.controller";

const router = Router();
router.use(authMiddleware)

router.get("/buy/product-search",search);
router.get("/nearby-shops", getNearbyShops);
router.get("/shops/categories", getShopCategories);
router.get("/shop/me", getMyShop);
router.patch("/shop/me", updateMyShop);
router.get("/shop/by-user/:userId", getShopByUserId);
router.get("/shop/:sellerId", getShopById);
router.post("/place-order",placeOrder);
router.patch("/confirm-order/:id",confirmOrder);
router.get("/my-orders",listOrders);
router.post("/cancel-order/:orderId", cancelOrder);
router.post("/sell/adding-product",createProduct)
router.post(
  "/uploadImage",
  upload.array("images", 5),
  uploadImage
);
router.get("/product/:id",getProduct)
router.get("/request-order",searchProduct)
router.post("/device-token",saveDeviceToken)
router.get("/stats",getSellerDashboardStats);
router.get("/pendingOrder-stats",fulfillOrders)
router.get("/completedOrders",completedOrders)
router.get("/seedListings",seedListings);
router.post(
  "/uploadProfileImage",
  upload.single("profile_picture"),
  uploadProfileImage
);
router.delete("/product/:productId", deleteProduct);
router.get("/buyer-stats",getBuyerOrders);

router.patch("/orders/:id/status", updateOrderStatus); 
export default router;
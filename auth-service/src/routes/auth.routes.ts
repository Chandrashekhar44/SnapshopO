import { Router } from "express";
import {
  checkAvailability,
  deleteAccount,
  getMe,
  loginUser,
  logoutUser,
  refreshTokenHandler,
  removeProfileImage,
  signup,
  updateHandler,
} from "../controllers/auth.controller";
import { authMiddleware } from "../middleware/auth.middleware";
import { passwordChange } from "../controllers/password.controller";

const router = Router();

router.post("/login", loginUser);
router.post("/register", signup);
router.post("/logout", authMiddleware, logoutUser);
router.post("/refresh-token", refreshTokenHandler);
router.get("/me", authMiddleware, getMe);
router.get("/check-availability", authMiddleware, checkAvailability);
router.patch("/update-info", authMiddleware, updateHandler);
router.delete("/profile-image", authMiddleware, removeProfileImage);
router.patch("/change-password", authMiddleware, passwordChange);
router.delete("/delete-account", authMiddleware, deleteAccount);

export default router;
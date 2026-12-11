"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
exports.env = {
    PORT: process.env.PORT || 4000,
    AUTH_SERVICE: process.env.AUTH_SERVICE,
    SHOP_SERVICE: process.env.SHOP_SERVICE,
    MESSAGE_SERVICE: process.env.MESSAGE_SERVICE,
    NOTIFICATION_SERVICE: process.env.NOTIFICATION_SERVICE,
    FRONTEND_URL: process.env.FRONTEND_URL,
};

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const morgan_1 = __importDefault(require("morgan"));
const gateway_route_1 = __importDefault(require("./routes/gateway.route"));
const service_config_1 = require("./config/service.config");
const ratelimit_middleware_1 = require("./middleware/ratelimit.middleware");
const errorHandler_utils_1 = require("./utils/errorHandler.utils");
const app = (0, express_1.default)();
app.use((0, helmet_1.default)());
app.use((0, cors_1.default)({
    origin: service_config_1.env.FRONTEND_URL,
    credentials: true,
}));
app.use(express_1.default.json({
    limit: "10kb",
}));
app.use(express_1.default.urlencoded({
    extended: true,
    limit: "10kb",
}));
app.use((0, morgan_1.default)("combined"));
app.use(ratelimit_middleware_1.limiter);
app.get("/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "API Gateway healthy",
    });
});
app.use("/", gateway_route_1.default);
app.use(errorHandler_utils_1.errorHandler);
exports.default = app;

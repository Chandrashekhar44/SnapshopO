"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createServiceProxy = void 0;
const http_proxy_middleware_1 = require("http-proxy-middleware");
const createServiceProxy = (target, basePath) => {
    return (0, http_proxy_middleware_1.createProxyMiddleware)({
        target,
        changeOrigin: true,
        pathRewrite: (path) => {
            return basePath + path;
        },
        on: {
            proxyReq: (proxyReq, req) => {
                (0, http_proxy_middleware_1.fixRequestBody)(proxyReq, req);
                console.log(`[Gateway] ${req.method} ${req.url} -> ${target}${proxyReq.path}`);
            },
            error: (err, req, res) => {
                console.error(`[Gateway Error] ${target}:`, err.message);
                if (res &&
                    typeof res.status === "function" &&
                    !res.headersSent) {
                    res.status(503).json({
                        success: false,
                        message: "Service temporarily unavailable",
                    });
                }
            },
        },
    });
};
exports.createServiceProxy = createServiceProxy;

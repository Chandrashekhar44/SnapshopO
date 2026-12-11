"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSocketProxy = void 0;
const http_proxy_middleware_1 = require("http-proxy-middleware");
const createSocketProxy = (target) => {
    return (0, http_proxy_middleware_1.createProxyMiddleware)({
        target,
        changeOrigin: true,
        ws: true,
        pathRewrite: (path) => {
            if (path.startsWith("/socket.io")) {
                return path;
            }
            return `/socket.io${path}`;
        },
        on: {
            error: (err) => {
                console.error("[Socket Gateway Error]", err.message);
            },
        },
    });
};
exports.createSocketProxy = createSocketProxy;

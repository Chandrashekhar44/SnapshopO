import {
  createProxyMiddleware,
  fixRequestBody,
} from "http-proxy-middleware";

export const createServiceProxy = (
  target: string,
  basePath: string
) => {
  return createProxyMiddleware({
    target,
    changeOrigin: true,

    pathRewrite: (path) => {
      return basePath + path;
    },

    on: {
      proxyReq: (proxyReq, req) => {
        fixRequestBody(proxyReq, req);

        console.log(
          `[Gateway] ${req.method} ${req.url} -> ${target}${proxyReq.path}`
        );
      },

      proxyRes: (proxyRes) => {
        // Gateway's cors() middleware is the single source of truth for CORS headers
        delete proxyRes.headers["access-control-allow-origin"];
        delete proxyRes.headers["access-control-allow-credentials"];
        delete proxyRes.headers["access-control-allow-methods"];
        delete proxyRes.headers["access-control-allow-headers"];
      },

      error: (err, req, res: any) => {
        console.error(
          `[Gateway Error] ${target}:`,
          err.message
        );

        if (
          res &&
          typeof res.status === "function" &&
          !res.headersSent
        ) {
          res.status(503).json({
            success: false,
            message: "Service temporarily unavailable",
          });
        }
      },
    },
  });
};
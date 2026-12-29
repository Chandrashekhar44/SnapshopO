import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import gatewayRoutes from "./routes/gateway.route";
import { env } from "./config/service.config";
import { limiter } from "./middleware/ratelimit.middleware";
import { errorHandler } from "./utils/errorHandler.utils";

const app = express();


app.use(helmet());

const envOrigins = (process.env.CORS_ORIGIN || process.env.FRONTEND_URL || "")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = Array.from(
  new Set([
    "http://localhost:3000",
    "https://snapshop-pearl-ten.vercel.app",
    ...envOrigins,
  ])
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error(`CORS blocked: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(
  express.json({
    limit: "10kb",
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "10kb",
  })
);

app.use(morgan("combined"));

app.use(limiter);

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "API Gateway healthy",
  });
});

app.use("/", gatewayRoutes);

app.use(errorHandler);

export default app;

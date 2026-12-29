import express, { Request, Response, NextFunction } from "express";
import http from "http";
import cors from "cors";
import cookieParser from "cookie-parser";

import { initSocket } from "./socket/socket.js";
import "./config/firebase.js";
import "./workers/notification.worker.js"

import notificationRouter from "./router/router.js";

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

const app = express();

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: [
      "GET",
      "POST",
      "PATCH",
      "PUT",
      "DELETE",
      "OPTIONS",
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

app.use(express.json());

app.use(cookieParser());

app.use(
  "/api/notifications",
  notificationRouter
);

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  const statusCode = err?.statusCode || 500;
  const message = err?.message || "Internal Server Error";
  res.status(statusCode).json({
    success: false,
    message,
  });
});

const server = http.createServer(app);

initSocket(server);

server.listen(5005, () => {
  console.log(
    "Notification service running on 5005"
  );
});
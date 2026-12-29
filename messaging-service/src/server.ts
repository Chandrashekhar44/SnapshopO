import "dotenv/config";
import http from "http";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";

import { setupSocket } from "./config/socket";
import router from "./routes/conversation.routes";
import cookieParser from "cookie-parser";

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

app.use(cookieParser())

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());


app.use("/api/messages", router);

app.get("/", (req, res) => {
  res.send("Server is running!");
});

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  const statusCode = err?.statusCode || 500;
  const message = err?.message || "Internal Server Error";
  res.status(statusCode).json({
    success: false,
    message,
  });
});


const server = http.createServer(app);


setupSocket(server);


const PORT = 5004;
server.listen(PORT, () => {
  console.log(
    `Server running on port ${PORT}`
  );
});
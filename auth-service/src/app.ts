import express, { Express, Request, Response, NextFunction } from "express";
import authRoutes from "./routes/auth.routes";
import cors from "cors";
import cookieParser from "cookie-parser";

const allowedOrigins = (
  process.env.CORS_ORIGIN ||
  process.env.FRONTEND_URL ||
  "https://snapshop-pearl-ten.vercel.app/"
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const corsOrigin =
  allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins;

const app: Express = express();

app.use(cookieParser())

app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
  })
);

app.use(express.json());

app.use("/api/auth", authRoutes);

app.get("/", (req, res) => {
  res.send("server is running");
});

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  const statusCode = err?.statusCode || 500;
  const message = err?.message || "Internal Server Error";
  res.status(statusCode).json({
    success: false,
    message,
  });
});

export default app;
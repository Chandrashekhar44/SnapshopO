
import express, { Express, Request, Response, NextFunction } from "express"
import shoppingRoutes from "./routes/shopping.routes"
import cookieParser from "cookie-parser";
import cors from "cors";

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

const app:Express = express();

app.use(
    cors({
        origin: corsOrigin,
        credentials:true
    })
)

app.use(express.json());
app.use(cookieParser());   
app.use("/api/products",shoppingRoutes);

app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    const statusCode = err?.statusCode || 500;
    const message = err?.message || "Internal Server Error";
    res.status(statusCode).json({
        success: false,
        message,
    });
});

export default app;
import { Server, Socket } from "socket.io";
import { socketAuth } from "../socket/middleware/socketAuth";
import { negotiationHandler, directChatHandler } from "../services/message.services";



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

export const setupSocket = (server: any) => {
  const io = new Server(server, {
    cors: { origin: allowedOrigins, credentials: true },
  });

  io.use(socketAuth);

  io.on("connection", (socket: Socket) => {
    console.log(`User Connected: ${socket.user.id}`);

    socket.join(`user:${socket.user.id}`);

    negotiationHandler(io, socket);
    directChatHandler(io, socket);

    socket.on("disconnect", () => {
      console.log(`User Disconnected: ${socket.user?.id || "unknown"}`);
    });
  });

  return io;
};